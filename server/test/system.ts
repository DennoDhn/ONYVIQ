/**
 * The whole system inside the limits of a small server: PostgreSQL, nginx with TLS and ONYVIQ share one CPU
 * and a fixed amount of memory (Linux control groups v1, needs root). The configuration files are the ones from deploy/.
 *   npm run load:system -- [connections] [messages per second] [seconds] [memory MB] [out.json]
 * Not included: the operating system itself, real networks, the speed of another processor or disk.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import pg from 'pg';
import { WebSocket } from 'ws';
import { hashPassword } from '../src/crypto';
import { migrate } from '../src/migrate';

const [connections = 200, rate = 5, seconds = 60, memoryMb = 800] = process.argv.slice(2, 6).map(Number);
const out = process.argv[6];
const PG = '/usr/lib/postgresql/16/bin';
const HOST = 'onyviq.localhost';
const PORT = 8443;
const API = 4391;
const PASSWORD = 'kupfer-regen-tasse';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (list: number[], p: number) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor((p / 100) * list.length))] ?? NaN);

/* ------------------------------------------------------------ the small box */

const groups = { memory: '/sys/fs/cgroup/memory/onyviq-box', cpu: '/sys/fs/cgroup/cpu/onyviq-box', acct: '/sys/fs/cgroup/cpuacct/onyviq-box' };
for (const g of new Set(Object.values(groups))) mkdirSync(g, { recursive: true });
writeFileSync(`${groups.memory}/memory.limit_in_bytes`, String(memoryMb * 1024 * 1024));
writeFileSync(`${groups.cpu}/cpu.cfs_period_us`, '100000');
writeFileSync(`${groups.cpu}/cpu.cfs_quota_us`, '100000');
const enter = Object.values(groups).map((g) => `echo $$ > ${g}/cgroup.procs`).join('; ');
const boxed = (cmd: string, env: Record<string, string> = {}) => spawn('bash', ['-c', `${enter}; exec ${cmd}`], { env: { PATH: process.env.PATH!, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
const stat = (file: string) => Object.fromEntries(readFileSync(file, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, v]) => [k!, Number(v)]));
const memory = () => {
  const s = stat(`${groups.memory}/memory.stat`);
  const mb = (n = 0) => Math.round(n / 1048576);
  return { processes: mb(s.total_rss), shared: mb(s.total_shmem), cache: mb(s.total_cache), used: mb(Number(readFileSync(`${groups.memory}/memory.usage_in_bytes`, 'utf8'))) };
};
const cpuSeconds = () => Number(readFileSync(`${groups.acct}/cpuacct.usage`, 'utf8')) / 1e9;

const dir = mkdtempSync('/tmp/onyviq-box-');
chmodSync(dir, 0o755);
const run = (cmd: string) => execFileSync('bash', ['-c', cmd], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
const owned = `${dir}/pg`;
let server: ChildProcess | undefined;
let nginx: ChildProcess | undefined;
let database: ChildProcess | undefined;

try {
  run(`install -d -o postgres -g postgres ${owned} && su postgres -s /bin/bash -c "${PG}/initdb -D ${owned}/data --locale=C.UTF-8 -A trust >/dev/null"`);
  run(`cp deploy/config/postgresql.conf ${owned}/data/onyviq.conf && echo "include 'onyviq.conf'" >> ${owned}/data/postgresql.conf && echo "unix_socket_directories = '${owned}'" >> ${owned}/data/postgresql.conf`);
  database = boxed(`setpriv --reuid=postgres --regid=postgres --init-groups ${PG}/postgres -D ${owned}/data`);
  const url = (user: string) => `postgres://${user}@/onyviq?host=${owned}`;
  for (let i = 0; i < 50; i++) if (run(`${PG}/pg_isready -q -h ${owned} && echo ok || true`).trim() === 'ok') break; else await sleep(200);
  run(`psql -q -h ${owned} -U postgres -c "create role onyviq login" -c "create database onyviq"`);
  await migrate(url('postgres'), 'server/migrations', { appRole: 'onyviq' });

  const tokens = Array.from({ length: connections }, () => randomBytes(32).toString('base64url'));
  const c = new pg.Client({ connectionString: url('postgres') });
  await c.connect();
  await c.query(
    `with n as (select i, gen_random_uuid() as id from generate_series(1, $1::int) i),
      u as (insert into users (id, email, email_key, password_hash, adult_confirmed_at, terms_version, created_at) select id, 'l' || i || '@example.org', 'l' || i || '@example.org', $3, now(), 'alpha-1', now() - interval '9 days' from n returning id),
      p as (insert into profiles (user_id, nick, nick_key) select id, 'Last' || i, 'last' || i from n)
     insert into sessions (token_hash, user_id, expires_at) select h, n.id, now() + interval '1 day' from n join unnest($2::bytea[]) with ordinality t(h, o) on t.o = n.i`,
    [connections, tokens.map((t) => createHash('sha256').update(t).digest()), await hashPassword(PASSWORD)],
  );
  // A history of 200,000 messages, so that the database does not simply fit into its cache.
  await c.query(`insert into messages (channel_id, seq, rev, author_id, text, created_at) select 'global', i, i, (select id from users order by id limit 1), 'Verlauf ' || i || ' ' || md5(i::text) || ' ' || md5((i * 7)::text), now() - (200001 - i) * interval '20 seconds' from generate_series(1, 200000) i`);
  await c.query(`update channels set last_seq = 200000, last_rev = 200000 where id = 'global'`);
  await c.query('vacuum analyze');
  await c.end();

  run(`openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=${HOST} -keyout ${dir}/privkey.pem -out ${dir}/fullchain.pem 2>/dev/null`);
  cpSync('dist-live', `${dir}/web`, { recursive: true });
  for (const f of ['proxy', 'headers']) cpSync(`deploy/nginx/${f}.conf`, `${dir}/snippets/onyviq-${f}.conf`, { recursive: true });
  let site = readFileSync('deploy/nginx/site.conf', 'utf8');
  for (const [from, to] of [[/@DOMAIN@/g, HOST], [/@CERT@/g, dir], [/^\s*listen \[::\].*$/gm, ''], [/listen 443/g, `listen ${PORT}`], [/listen 80 /g, 'listen 8480 '], [/127\.0\.0\.1:3000/g, `127.0.0.1:${API}`], [/\/opt\/onyviq\/current\/web/g, `${dir}/web`], [/include snippets/g, `include ${dir}/snippets`], [/\/var\/log\/nginx/g, dir]] as [RegExp, string][]) site = site.replace(from, to);
  writeFileSync(`${dir}/nginx.conf`, `user www-data;\nworker_processes 1;\npid ${dir}/nginx.pid;\nerror_log ${dir}/error.log;\nworker_rlimit_nofile 8192;\nevents { worker_connections 2048; }\nhttp {\ninclude /etc/nginx/mime.types;\nsendfile on;\ngzip on;\n${site}\n}\n`);
  nginx = boxed(`nginx -c ${dir}/nginx.conf -g 'daemon off;'`);

  const startServer = () =>
    boxed(`${process.execPath} --max-old-space-size=256 --enable-source-maps dist-server/main.mjs`, {
      APP_ENV: 'alpha', NODE_ENV: 'production', APP_ORIGIN: `https://${HOST}:${PORT}`, PORT: String(API), DATABASE_URL: url('onyviq'), APP_SECRET: 'x'.repeat(48), LOG_LEVEL: 'error', MAX_CONNECTIONS: '2000', ERASURE_LOG: `${dir}/erasures.log`,
    });
  const ready = async () => { const t = Date.now(); for (let i = 0; i < 300; i++) { if ((await fetch(`http://127.0.0.1:${API}/readyz`).catch(() => null))?.ok) return Date.now() - t; await sleep(50); } throw new Error('server does not answer'); };
  server = startServer();
  await ready();
  const metrics = async () => (await (await fetch(`http://127.0.0.1:${API}/internal/metrics`)).json()) as Record<string, number>;

  /* ------------------------------------------------------------- visitors */

  // Every visitor has an own address, as limits per address would see them.
  const address = (i: number) => `127.${10 + (i >> 16)}.${(i >> 8) & 255}.${(i & 253) + 1}`;
  const agents = new Map<number, https.Agent>();
  const agent = (i: number) => agents.get(i) ?? (agents.set(i, new https.Agent({ keepAlive: true, maxSockets: 4, localAddress: address(i), rejectUnauthorized: false, servername: HOST })), agents.get(i)!);
  const head = (i: number) => ({ host: `${HOST}:${PORT}`, origin: `https://${HOST}:${PORT}`, cookie: `__Host-onyviq=${tokens[i]}`, 'accept-encoding': 'gzip' });
  const http = (i: number, method: string, path: string, body?: unknown) =>
    new Promise<{ status: number; ms: number }>((done) => {
      const t = performance.now();
      const r = https.request({ host: '127.0.0.1', port: PORT, method, path, agent: agent(i), headers: { ...head(i), ...(body ? { 'content-type': 'application/json' } : {}) } }, (res) => {
        res.on('data', () => {});
        res.on('end', () => done({ status: res.statusCode!, ms: performance.now() - t }));
      });
      r.on('error', () => done({ status: 0, ms: performance.now() - t }));
      r.end(body ? JSON.stringify(body) : undefined);
    });

  const sent = new Map<string, number>();
  const delays: number[] = [];
  let received = 0;
  const sockets = new Map<number, WebSocket>();
  const connect = (i: number) =>
    new Promise<void>((done) => {
      const ws = new WebSocket(`wss://127.0.0.1:${PORT}/api/live`, { headers: head(i), agent: undefined, localAddress: address(i), rejectUnauthorized: false, servername: HOST } as object);
      ws.on('error', () => {});
      ws.on('close', () => {
        if (sockets.get(i) === ws) sockets.delete(i);
        done();
      });
      ws.on('message', (raw) => {
        const now = performance.now();
        const e = JSON.parse(String(raw)) as { t: string; items?: { text: string }[] };
        if (e.t === 'ready') ws.send(JSON.stringify({ t: 'sub', c: 'global' }));
        else if (e.t === 'subscribed') {
          sockets.set(i, ws);
          done();
        }
        if (e.t === 'msgs')
          for (const m of e.items!) {
            const at = sent.get(m.text);
            if (at === undefined) continue;
            received++;
            if (received % 11 === 0 && delays.length < 2_000_000) delays.push(now - at);
          }
      });
      setTimeout(done, 15_000);
    });
  const idle = { ...memory(), serverMb: (await metrics()).rssMb };
  const t0 = Date.now();
  for (let i = 0; i < connections; i += 20) await Promise.all(Array.from({ length: Math.min(20, connections - i) }, (_, k) => connect(i + k)));
  const connectMs = Date.now() - t0;
  await sleep(1000);
  const connected = { count: sockets.size, ...memory(), serverMb: (await metrics()).rssMb };

  const assets = readdirSync(`${dir}/web/assets`).filter((f) => /^index.*\.(js|css)$/.test(f)).map((f) => `/assets/${f}`);
  const accepted: number[] = [];
  const pages: number[] = [];
  const logins: number[] = [];
  const failed: Record<string, number> = {};
  const count = (r: { status: number; ms: number }, list: number[], what: string) => {
    if (r.status === 200) list.push(r.ms);
    else failed[`${what} ${r.status}`] = (failed[`${what} ${r.status}`] ?? 0) + 1;
  };
  const course: (ReturnType<typeof memory> & { minute: number; serverMb?: number })[] = [];
  const pending = new Set<Promise<unknown>>();
  const add = (p: Promise<unknown>) => (pending.add(p), void p.finally(() => pending.delete(p)));

  const cpu0 = cpuSeconds();
  const thr0 = stat(`${groups.cpu}/cpu.stat`);
  const begin = performance.now();
  let peak = 0;
  const every = Math.max(1000, (seconds * 1000) / 60);
  const watch = setInterval(async () => {
    const m = memory();
    course.push({ minute: Math.round((performance.now() - begin) / 6000) / 10, ...m, serverMb: (await metrics().catch(() => null))?.rssMb });
  }, every);
  const peaks = setInterval(() => (peak = Math.max(peak, memory().processes + memory().shared)), 250);
  // Beside the chat: every second somebody opens the app, every two seconds somebody signs in.
  let visitor = 0;
  const visits = setInterval(() => {
    const i = visitor++ % connections;
    add((async () => { const t = performance.now(); const rs = [await http(i, 'GET', '/'), ...(await Promise.all(assets.map((a) => http(i, 'GET', a)))), await http(i, 'GET', '/api/bootstrap'), await http(i, 'GET', '/api/channels/global/messages')]; const bad = rs.find((r) => r.status !== 200); count(bad ?? { status: 200, ms: performance.now() - t }, pages, 'open'); })());
  }, 1000);
  const signins = setInterval(() => { const i = (visitor * 7) % connections; add(http(i, 'POST', '/api/login', { email: `l${i + 1}@example.org`, password: PASSWORD }).then((r) => count(r, logins, 'login'))); }, 2000);
  let expected = 0;
  for (let n = 0; n < rate * seconds; n++) {
    await sleep(Math.max(0, begin + (n * 1000) / rate - performance.now()));
    const text = `Nachricht ${n} ${randomUUID()}`;
    sent.set(text, performance.now());
    if (sent.size > 5000) sent.delete(sent.keys().next().value!);
    add(http(n % connections, 'POST', '/api/messages', { channelId: 'global', clientId: randomUUID(), text }).then((r) => { if (r.status === 200) expected += connections; count(r, accepted, 'send'); }));
  }
  for (const t of [visits, signins, watch, peaks]) clearInterval(t);
  const wall = (performance.now() - begin) / 1000;
  const cpu = cpuSeconds() - cpu0;
  const thr1 = stat(`${groups.cpu}/cpu.stat`);
  await Promise.all(pending);
  await sleep(2000);
  const after = { ...memory(), serverMb: (await metrics()).rssMb };
  const deliveries = received;

  /* ------------------------------------------------------------- restart */

  const alive = sockets.size;
  const down = Date.now();
  server.kill('SIGTERM');
  await new Promise((r) => server!.once('exit', r));
  const stopMs = Date.now() - down;
  server = startServer();
  // Like the app: everybody tries again after a random time.
  const back = Array.from({ length: connections }, async (_, i) => { for (let k = 0; k < 8 && !sockets.has(i); k++) { await sleep(300 + Math.random() * Math.min(8000, 1000 * 2 ** k)); if (!sockets.has(i)) await connect(i); } });
  await ready();
  const readyMs = Date.now() - down;
  while (sockets.size < connections * 0.95 && Date.now() - down < 60_000) await sleep(50);
  const back95Ms = Date.now() - down;
  await Promise.all(back);
  const restart = { stopMs, readyMs, back95Ms, connectedBefore: alive, connectedAfter: sockets.size, ...memory() };

  const oom = readFileSync(`${groups.memory}/memory.oom_control`, 'utf8').match(/oom_kill (\d+)/)?.[1];
  const result = {
    limits: { cpu: 1, memoryMb, swapMb: 0 },
    connections, messagesPerSecond: rate, seconds, connectMs,
    sent: accepted.length, deliveries, expectedDeliveries: expected, failed,
    deliveryMs: { p50: q(delays, 50), p95: q(delays, 95), p99: q(delays, 99) },
    acceptMs: { p50: q(accepted, 50), p95: q(accepted, 95) },
    openAppMs: { n: pages.length, p50: q(pages, 50), p95: q(pages, 95) },
    signInMs: { n: logins.length, p50: q(logins, 50), p95: q(logins, 95) },
    cpuPercent: Math.round((cpu / wall) * 100),
    throttledPercent: Math.round((((thr1.nr_throttled ?? 0) - (thr0.nr_throttled ?? 0)) / Math.max(1, (thr1.nr_periods ?? 0) - (thr0.nr_periods ?? 0))) * 100),
    memoryMb: { idle, connected, after, peakWithoutCache: peak },
    timesAtLimit: Number(readFileSync(`${groups.memory}/memory.failcnt`, 'utf8')), killedForMemory: Number(oom ?? 0),
    restart,
    ...(seconds > 300 ? { course } : {}),
  };
  console.log(JSON.stringify(result, null, 1));
  if (out) writeFileSync(out, JSON.stringify(result, null, 1));
  for (const s of sockets.values()) s.terminate();
  for (const a of agents.values()) a.destroy();
} finally {
  const stop = async (p?: ChildProcess, s: NodeJS.Signals = 'SIGTERM') => { if (!p || p.exitCode !== null) return; p.kill(s); await Promise.race([new Promise((r) => p.once('exit', r)), sleep(8000)]); };
  await stop(server);
  await stop(nginx);
  await stop(database, 'SIGINT');
  await sleep(300);
  for (const g of new Set(Object.values(groups))) try { rmdirSync(g); } catch { /* still in use */ }
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
