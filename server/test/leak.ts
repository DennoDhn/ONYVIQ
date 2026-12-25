/**
 * Looks for memory that is never given back: repeats one thing many times against a real server process, forces a
 * clean-up and reads what is still held. A leak grows with every round, a cache only at first.
 *   npm run leak -- [cycles per round]        needs npm run build:server and PostgreSQL (TEST_DATABASE_URL)
 */
import { spawn } from 'node:child_process';
import { createHash, createSign, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { WebSocket } from 'ws';
import { hashPassword } from '../src/crypto';
import { migrate } from '../src/migrate';
import { PASSWORD, admin, createDatabase, pause } from './harness';

const N = Number(process.argv[2] ?? 600);
const PORT = 4395;
const ORIGIN = 'http://localhost';
const dir = mkdtempSync('/tmp/onyviq-leak-');
const db = await createDatabase();
await migrate(db.ownerUrl, 'server/migrations', { appRole: 'onyviq_test_app' });

const USERS = 200;
const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const ids = await admin(async (c) => {
  const { rows } = await c.query(
    `with u as (insert into users (email, email_key, password_hash, adult_confirmed_at, terms_version, created_at) select 'l' || i || '@example.org', 'l' || i || '@example.org', $2, now(), 'alpha-1', now() - interval '9 days' from generate_series(1, $1::int) i returning id, email)
     insert into profiles (user_id, nick, nick_key) select id, 'Leck' || substring(email from 'l(\\d+)@'), 'leck' || substring(email from 'l(\\d+)@') from u returning user_id, nick`,
    [USERS, await hashPassword(PASSWORD)],
  );
  const list = (rows as { user_id: string; nick: string }[]).sort((a, b) => Number(a.nick.slice(4)) - Number(b.nick.slice(4))).map((r) => r.user_id);
  await c.query(`update users set role_checked_at = now() where id = $1`, [list[0]]);
  await c.query(`insert into role_grants (user_id, role) values ($1, 'administrator')`, [list[0]]);
  return list;
}, db.ownerUrl);

writeFileSync(`${dir}/probe.mjs`, `import { writeFileSync } from 'node:fs';
process.on('SIGUSR2', () => { for (let i = 0; i < 3; i++) globalThis.gc(); const m = process.memoryUsage(); writeFileSync('${dir}/mem', JSON.stringify(m)); });`);
const server = spawn(process.execPath, ['--expose-gc', '--max-old-space-size=256', '--import', `${dir}/probe.mjs`, 'dist-server/main.mjs'], {
  env: { PATH: process.env.PATH, APP_ENV: 'test', APP_ORIGIN: ORIGIN, PORT: String(PORT), DATABASE_URL: db.appUrl, APP_SECRET: 'x'.repeat(48), LOG_LEVEL: 'error', ERASURE_LOG: `${dir}/erasures`, MALLOC_MMAP_THRESHOLD_: '1048576' },
  stdio: 'inherit',
});
for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${PORT}/readyz`).catch(() => null))?.ok; i++) await pause(100);

const failures: Record<string, number> = {};
async function call(i: number, method: string, path: string, body?: unknown, cookie = '') {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/${path}`, { method, headers: { origin: ORIGIN, 'x-forwarded-for': `10.0.${i >> 8}.${i & 255}`, cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (r.status !== 200) failures[`${method} ${path.replace(/[0-9a-f-]{36}/g, ':id')} ${r.status} ${text.slice(0, 80)}`] = (failures[`${method} ${path.replace(/[0-9a-f-]{36}/g, ':id')} ${r.status} ${text.slice(0, 80)}`] ?? 0) + 1;
  return { cookie: r.headers.get('set-cookie')?.split(';')[0] ?? cookie, body: (() => { try { return JSON.parse(text); } catch { return {}; } })() }; // prettier-ignore
}
const password = (i: number) => call(i, 'POST', 'login', { email: `l${(i % USERS) + 1}@example.org`, password: PASSWORD });
const open = (cookie: string, ...subs: string[]) =>
  new Promise<WebSocket>((done, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/live`, { headers: { origin: ORIGIN, cookie } });
    let left = subs.length;
    ws.on('error', fail);
    ws.on('close', () => fail(new Error('closed')));
    ws.on('message', (d) => {
      const e = JSON.parse(String(d));
      if (e.t === 'ready') subs.forEach((c) => ws.send(JSON.stringify({ t: 'sub', c })));
      if (e.t === 'subscribed' && !--left) done(ws);
    });
  });

const cred = randomBytes(32);
async function passkey(i: number) {
  const { challenge } = (await call(i, 'POST', 'passkeys/login/start')).body;
  const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN, crossOrigin: false }));
  const auth = Buffer.concat([createHash('sha256').update('localhost').digest(), Buffer.from([5, 0, 0, 0, 0])]);
  const signature = createSign('sha256').update(Buffer.concat([auth, createHash('sha256').update(clientData).digest()])).sign(key.privateKey);
  return call(i, 'POST', 'passkeys/login', { id: cred.toString('base64url'), clientDataJSON: clientData.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') });
}
{
  const s = await password(0);
  const { challenge } = (await call(0, 'POST', 'passkeys/start', { password: PASSWORD }, s.cookie)).body;
  const len = Buffer.alloc(2);
  len.writeUInt16BE(32);
  const auth = Buffer.concat([createHash('sha256').update('localhost').digest(), Buffer.from([0x45, 0, 0, 0, 0]), Buffer.alloc(16), len, cred]);
  await call(0, 'POST', 'passkeys', { id: cred.toString('base64url'), clientDataJSON: Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge, origin: ORIGIN, crossOrigin: false })).toString('base64url'), authenticatorData: auth.toString('base64url'), publicKey: key.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), algorithm: -7, label: 'Test' }, s.cookie);
}
const cookies: string[] = [];
for (let i = 0; i < USERS; i++) cookies.push((await password(i)).cookie);
const boss = (await passkey(0)).cookie;

const rooms = ((await call(1, 'GET', 'bootstrap', undefined, cookies[1])).body.rooms as { id: string; kind: string }[]).filter((r) => r.kind === 'open' && r.id !== 'global').map((r) => r.id);
const things: Record<string, { n: number; run: (i: number) => Promise<unknown> }> = {
  'Anmelden mit Passwort, abmelden': { n: N, run: async (i) => call(i, 'POST', 'logout', {}, (await password(i)).cookie) },
  'Anmelden mit Passkey, abmelden': { n: N, run: async (i) => call(i, 'POST', 'logout', {}, (await passkey(i)).cookie) },
  'Falsches Passwort': { n: N / 2, run: (i) => fetch(`http://127.0.0.1:${PORT}/api/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': `10.1.${i >> 8}.${i & 255}` }, body: JSON.stringify({ email: `l${(i % USERS) + 1}@example.org`, password: 'falsch-falsch-falsch' }) }).then((r) => r.text()) },
  'Verbinden, Leitung reißt ab': { n: N * 2, run: async (i) => (await open(cookies[i % USERS]!, 'global')).terminate() },
  'Verbinden, Räume wechseln, trennen': { n: N, run: async (i) => { const ws = await open(cookies[i % USERS]!, 'global', rooms[i % rooms.length]!, rooms[(i + 1) % rooms.length]!); ws.send(JSON.stringify({ t: 'typing', c: 'global', on: true })); ws.close(); } }, // prettier-ignore
  'Verbunden, Sitzung wird beendet': { n: N / 2, run: async (i) => { const s = await password(i); await open(s.cookie, 'global'); await call(i, 'POST', 'logout', {}, s.cookie); } }, // prettier-ignore
  'App öffnen, schreiben, reagieren': { n: N * 2, run: async (i) => { const c = cookies[i % USERS]!; await call(i, 'GET', 'bootstrap', undefined, c); const m = (await call(i, 'POST', 'messages', { channelId: 'global', clientId: randomUUID(), text: `Hallo ${i} ${randomUUID()}` }, c)).body; if (m.id) await call(i, 'PUT', `messages/${m.id}/reactions`, { kind: 'like', on: true }, cookies[(i + 1) % USERS]!); } }, // prettier-ignore
  'Verwarnen, Schreibpause, aufheben': { n: N / 3, run: async (i) => { const u = ids[1 + (i % (USERS - 1))]!; await call(i, 'POST', `council/accounts/${u}/sanctions`, { action: 'warn', reason: 'Prüflauf Speicher' }, boss); const h = (await call(i, 'GET', `council/accounts/${u}/history`, undefined, boss)).body; if (h.sanctions?.[0]) await call(i, 'POST', `council/sanctions/${h.sanctions[0].id}/revoke`, { reason: 'Prüflauf Speicher' }, boss); } }, // prettier-ignore
};

async function held() {
  await pause(1200);
  rmSync(`${dir}/mem`, { force: true });
  server.kill('SIGUSR2');
  for (let i = 0; i < 100; i++) {
    await pause(50);
    try {
      const m = JSON.parse(readFileSync(`${dir}/mem`, 'utf8')) as NodeJS.MemoryUsage;
      return { js: m.heapUsed / 1048576, other: m.external / 1048576, rss: m.rss / 1048576 };
    } catch { /* not written yet */ }
  }
  throw new Error('no answer from the server');
}
const forget = () => admin((c) => c.query('delete from throttle'), db.ownerUrl);
const only = process.argv[3];
console.log('Vorgang | Wiederholungen je Runde | JS-Speicher MB: Start, nach Runde 1 bis 4 | gesamt MB');
for (const [name, t] of Object.entries(things)) {
  if (only && !name.includes(only)) continue;
  const m = [await held()];
  for (let round = 0; round < 4; round++) {
    for (let done = 0; done < t.n; done += 100) {
      await forget();
      const last = Math.min(100, t.n - done);
      let next = 0;
      // Few at a time: the question is what stays, not how fast it goes.
      await Promise.all(Array.from({ length: 4 }, async () => { while (next < last) await t.run(round * t.n + done + next++).catch((e: Error) => void (failures[e.message] = (failures[e.message] ?? 0) + 1)); })); // prettier-ignore
    }
    m.push(await held());
  }
  console.log(`${name} | ${t.n} | ${m.map((x) => x.js.toFixed(1)).join(' ')} | ${m.map((x) => x.rss.toFixed(0)).join(' ')}`);
}
if (Object.keys(failures).length) console.log('Abgelehnt:', failures);
server.kill('SIGTERM');
await new Promise((r) => server.once('exit', r));
await db.drop();
rmSync(dir, { recursive: true, force: true });
process.exit(0);
