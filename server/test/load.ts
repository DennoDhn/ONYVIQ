/**
 * Load measurement: the bundled server on one CPU core, many real WebSocket clients, real PostgreSQL.
 *   npm run load -- [connections] [messages per second] [seconds]
 * Numbers come from this machine. They are a comparison, not a promise for another server.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import pg from 'pg';
import { WebSocket } from 'ws';
import { createDatabase } from './harness';
import { migrate } from '../src/migrate';

const [connections = 300, rate = 5, seconds = 20] = process.argv.slice(2).map(Number);
const PORT = 4390;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (list: number[], p: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor((p / 100) * list.length))] ?? NaN;
const cpuSeconds = (pid: number) => {
  const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]!.split(' ');
  return (Number(f[11]) + Number(f[12])) / 100;
};

const db = await createDatabase();
await migrate(db.ownerUrl, 'server/migrations', { appRole: 'onyviq_test_app' });
const pin = availableParallelism() > 1 ? ['taskset', '-c', '0'] : [];
const args = [...pin, process.execPath, '--max-old-space-size=256', 'dist-server/main.mjs'];
const server = spawn(args[0]!, args.slice(1), {
  env: { APP_ENV: 'test', APP_ORIGIN: base, PORT: String(PORT), DATABASE_URL: db.appUrl, APP_SECRET: 'x'.repeat(48), MAX_CONNECTIONS: '20000', LOG_LEVEL: 'error', NODE_ENV: 'production' },
  stdio: ['ignore', 'inherit', 'inherit'],
});
try {
  for (let i = 0; i < 60 && !(await fetch(`${base}/readyz`).catch(() => null))?.ok; i++) await sleep(200);

  // Accounts and sessions straight into the database: password hashing is measured separately.
  const tokens = Array.from({ length: connections }, () => randomBytes(32).toString('base64url'));
  const c = new pg.Client({ connectionString: db.ownerUrl });
  await c.connect();
  await c.query(
    `with n as (select i, gen_random_uuid() as id from generate_series(1, $1::int) i),
      u as (insert into users (id, email, email_key, password_hash, adult_confirmed_at, created_at) select id, 'l' || i || '@example.org', 'l' || i || '@example.org', 'x', now(), now() - interval '9 days' from n returning id),
      p as (insert into profiles (user_id, nick, nick_key) select id, 'Last' || i, 'last' || i from n)
     insert into sessions (token_hash, user_id, expires_at) select h, n.id, now() + interval '1 day' from n join unnest($2::bytea[]) with ordinality t(h, o) on t.o = n.i`,
    [connections, tokens.map((t) => createHash('sha256').update(t).digest())],
  );
  await c.end();
  const metrics = async () => (await (await fetch(`${base}/internal/metrics`)).json()) as Record<string, number>;
  const idle = await metrics();

  const sent = new Map<string, number>();
  const delays: number[] = [];
  let received = 0;
  const sockets: WebSocket[] = [];
  const headers = (i: number) => ({ cookie: `onyviq=${tokens[i]}`, origin: base, 'x-forwarded-for': `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` });
  const t0 = Date.now();
  for (let i = 0; i < connections; i += 25)
    await Promise.all(
      Array.from({ length: Math.min(25, connections - i) }, (_, k) =>
        new Promise<void>((done, fail) => {
          const ws = new WebSocket(`${base.replace('http', 'ws')}/api/live`, { headers: headers(i + k) });
          sockets.push(ws);
          ws.on('error', fail);
          ws.on('message', (raw) => {
            const now = performance.now();
            const e = JSON.parse(String(raw)) as { t: string; items?: { text: string }[] };
            if (e.t === 'ready') ws.send(JSON.stringify({ t: 'sub', c: 'global' }));
            else if (e.t === 'subscribed') done();
            else if (e.t === 'msgs')
              for (const m of e.items!) {
                const at = sent.get(m.text);
                if (at === undefined) continue;
                received++;
                if (received % 7 === 0) delays.push(now - at);
              }
          });
        }),
      ),
    );
  const connectMs = Date.now() - t0;
  await sleep(1500);
  const open = await metrics();

  const cpu0 = cpuSeconds(server.pid!);
  const start = performance.now();
  const accepted: number[] = [];
  let refused = 0;
  const pending: Promise<void>[] = [];
  for (let n = 0; n < rate * seconds; n++) {
    await sleep(Math.max(0, start + (n * 1000) / rate - performance.now()));
    const text = `Nachricht ${n} ${randomUUID()}`;
    const at = performance.now();
    sent.set(text, at);
    pending.push(
      fetch(`${base}/api/messages`, { method: 'POST', headers: { ...headers(n % connections), 'content-type': 'application/json' }, body: JSON.stringify({ channelId: 'global', clientId: randomUUID(), text }) }).then(async (r) => {
        await r.text();
        if (r.ok) accepted.push(performance.now() - at);
        else refused++;
      }),
    );
  }
  await Promise.all(pending);
  const wall = (performance.now() - start) / 1000;
  const cpu = cpuSeconds(server.pid!) - cpu0;
  await sleep(1500);
  const busy = await metrics();
  const pss = execFileSync('bash', ['-c', `awk '/^Pss:/ {s += $2} END {print int(s / 1024)}' /proc/${server.pid}/smaps_rollup`], { encoding: 'utf8' }).trim();
  console.log(
    JSON.stringify(
      {
        connections,
        messagesPerSecond: rate,
        seconds,
        accepted: accepted.length,
        refused,
        deliveries: received,
        expectedDeliveries: accepted.length * connections,
        deliveryMs: { p50: Math.round(q(delays, 50)), p95: Math.round(q(delays, 95)), p99: Math.round(q(delays, 99)) },
        acceptMs: { p50: Math.round(q(accepted, 50)), p95: Math.round(q(accepted, 95)) },
        serverCpuPercentOfOneCore: Math.round((cpu / wall) * 100),
        rssMb: { idle: idle.rssMb, connected: open.rssMb, afterLoad: busy.rssMb, pss: Number(pss) },
        loopP99Ms: busy.loopP99Ms,
        connectMs,
      },
      null,
      1,
    ),
  );
  for (const s of sockets) s.terminate();
} finally {
  server.kill('SIGTERM');
  await new Promise((r) => server.once('exit', r));
  await db.drop();
}
