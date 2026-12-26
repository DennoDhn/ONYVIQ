/**
 * The whole system inside the limits of a small server: PostgreSQL, nginx with TLS and ONYVIQ share one CPU
 * and a fixed amount of memory (Linux control groups v1, needs root). The configuration files are the ones from deploy/.
 *   npm run load:system -- [connections] [messages per second] [seconds] [memory MB] [out.json]
 * Not included: the operating system itself, real networks, the speed of another processor or disk.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import pg from 'pg';
import { WebSocket } from 'ws';
import { EXPORT_AREA_IDS } from '../../src/domain/exportAreas';
import { hashPassword } from '../src/crypto';
import { HOST, PORT, address, openBox, q, sleep } from './box';

const [connections = 200, rate = 5, seconds = 60, memoryMb = 800] = process.argv.slice(2, 6).map(Number);
const out = process.argv[6];
const PASSWORD = 'kupfer-regen-tasse';
const box = await openBox(memoryMb);
const { memory, cpuSeconds, metrics } = box;

try {
  const tokens = Array.from({ length: connections }, () => randomBytes(32).toString('base64url'));
  const c = new pg.Client({ connectionString: box.url('postgres') });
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
  // Two years of figures, several hundred rooms, and one person with rights for the evaluation.
  await c.query(`insert into channels (id, kind) select 'load-' || i, 'room' from generate_series(1, 300) i`);
  await c.query(`insert into rooms (id, slug, name, description, kind, category, position) select 'load-' || i, 'load-' || i, (array['Garten','Reisen','Kochen','Filme','Bücher','Musik','Technik','Sport'])[1 + i % 8] || ' ' || i, 'Synthetischer Raum', 'open', 'lounge', 100 + i from generate_series(1, 300) i`);
  await c.query(`insert into metrics_daily (day, metric, dim, value) select current_date - d, m, dim, 20 + d % 7 from generate_series(1, 729) d, (values ('visit','guest'),('visit','member'),('active.day',''),('active.week',''),('active.month',''),('messages.open',''),('register.done',''),('http.ms','25'),('http.ms','50'),('visit.os','Windows'),('visit.browser','Chrome 140'),('visit.device','phone')) x(m, dim)`);
  await c.query(`insert into metrics_daily (day, metric, dim, value) select current_date - d, m, 'load-' || i, 5 + i % 9 from generate_series(1, 90) d, generate_series(1, 300) i, unnest(array['room.messages','room.writers']) m`);
  await c.query(`insert into wishes (user_id, kind, title, body, status) select id, 'feature', 'Wunsch ' || row_number() over (), 'x', 'open' from users limit 200`);
  const [analyst] = (await c.query(`update users set role_checked_at = now() where id = (select id from users where email = 'l1@example.org') returning id`)).rows as { id: string }[];
  await c.query(`insert into role_grants (user_id, role, scope_kind) values ($1, 'administrator', 'global')`, [analyst!.id]);
  await c.query('update sessions set mfa = true where user_id = $1', [analyst!.id]);
  // Everything of 0.10 filled as after a busy season: reports, dates, offers, own dashboards, hints of ModBOT.
  await c.query(`insert into user_dashboards (user_id, layout) select id, '{"tiles":["global","rooms","dates","market","traffic","progress"],"links":["/termine"]}' from users`);
  await c.query(`insert into user_regions (user_id, country, region) select id, 'DE', (array['DE-SH','DE-HH','DE-BY'])[1 + (random() * 2)::int] from users on conflict do nothing`);
  await c.query(`insert into traffic_reports (kind, region, place, author_id, expires_at) select 'jam', (array['DE-SH','DE-HH','DE-BY'])[1 + i % 3], 'A' || i || ' Lastfahrt', (select id from users limit 1), now() + interval '5 hours' from generate_series(1, 300) i`);
  await c.query(`insert into community_events (title, starts_at, ends_at, status, created_by, audience, region, place) select 'Treffen ' || i, now() + i * interval '3 hours', now() + (i * 3 + 2) * interval '1 hour', 'approved', (select id from users limit 1), 'community', 'DE-SH', 'Marktplatz' from generate_series(1, 400) i`);
  await c.query(`insert into listings (kind, category, title, body, region, status, author_id, starts_at, expires_at) select 'offer', 'haushalt', 'Angebot ' || i, 'Synthetischer Eintrag für die Messung', 'DE-SH', 'active', (select id from users limit 1), now() - i * interval '1 hour', now() + interval '20 days' from generate_series(1, 2000) i`);
  await c.query('vacuum analyze');
  await c.end();

  await box.open();

  /* ------------------------------------------------------------- visitors */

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

  const assets = readdirSync('dist-live/assets').filter((f) => /^index.*\.(js|css)$/.test(f)).map((f) => `/assets/${f}`);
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
  const thr0 = box.throttled();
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
  const news: Record<string, number[]> = { dashboard: [], traffic: [], events: [], market: [] };
  const looks = setInterval(() => {
    const i = (visitor * 3) % connections;
    for (const [what, path] of [['dashboard', 'dashboard'], ['traffic', 'traffic'], ['events', 'events/all?show=next'], ['market', 'market?show=market']] as const) add(http(i, 'GET', `/api/${path}`).then((r) => count(r, news[what]!, what)));
  }, 1000);
  const signins = setInterval(() => { const i = (visitor * 7) % connections; add(http(i, 'POST', '/api/login', { email: `l${i + 1}@example.org`, password: PASSWORD }).then((r) => count(r, logins, 'login'))); }, 2000);
  // At the same time each opening of the app is counted, and every ten seconds the team looks at figures and builds a full export.
  const beacons = setInterval(() => add(http(visitor % connections, 'POST', '/api/count', { event: 'start', screen: 'xs', touch: true, version: '0.9.0' }).then((r) => count(r, [], 'count'))), 200);
  const desk: Record<string, number[]> = { insights: [], operation: [], advice: [], export: [] };
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(Date.now());
  const from = new Date(Date.now() - 89 * 86_400_000).toISOString().slice(0, 10);
  let round = 0;
  const evaluation = setInterval(() => add((async () => {
    for (const [what, path] of [['insights', 'insights?days=90'], ['operation', 'operation'], ['advice', 'advice']] as const) count(await http(0, 'GET', `/api/council/${path}`), desk[what]!, what);
    // At most twelve an hour are allowed.
    if (round++ < 10) count(await http(0, 'POST', '/api/council/exports', { areas: EXPORT_AREA_IDS, from, to: today }), desk.export!, 'export');
  })()), 10_000);
  let expected = 0;
  for (let n = 0; n < rate * seconds; n++) {
    await sleep(Math.max(0, begin + (n * 1000) / rate - performance.now()));
    const text = `Nachricht ${n} ${randomUUID()}`;
    sent.set(text, performance.now());
    if (sent.size > 5000) sent.delete(sent.keys().next().value!);
    add(http(n % connections, 'POST', '/api/messages', { channelId: 'global', clientId: randomUUID(), text }).then((r) => { if (r.status === 200) expected += connections; count(r, accepted, 'send'); }));
  }
  for (const t of [visits, signins, looks, watch, peaks, beacons, evaluation]) clearInterval(t);
  const wall = (performance.now() - begin) / 1000;
  const cpu = cpuSeconds() - cpu0;
  const thr1 = box.throttled();
  await Promise.all(pending);
  await sleep(2000);
  const after = { ...memory(), serverMb: (await metrics()).rssMb };
  const deliveries = received;

  /* ------------------------------------------------------------- restart */

  const alive = sockets.size;
  const down = Date.now();
  await box.stopServer();
  const stopMs = Date.now() - down;
  box.start();
  // Like the app: everybody tries again after a random time.
  const back = Array.from({ length: connections }, async (_, i) => { for (let k = 0; k < 8 && !sockets.has(i); k++) { await sleep(300 + Math.random() * Math.min(8000, 1000 * 2 ** k)); if (!sockets.has(i)) await connect(i); } });
  await box.ready();
  const readyMs = Date.now() - down;
  while (sockets.size < connections * 0.95 && Date.now() - down < 60_000) await sleep(50);
  const back95Ms = Date.now() - down;
  await Promise.all(back);
  const restart = { stopMs, readyMs, back95Ms, connectedBefore: alive, connectedAfter: sockets.size, ...memory() };

  const result = {
    limits: { cpu: Number(process.env.BOX_CPUS ?? 2), memoryMb, swapMb: 0 },
    connections, messagesPerSecond: rate, seconds, connectMs,
    sent: accepted.length, deliveries, expectedDeliveries: expected, failed,
    deliveryMs: { p50: q(delays, 50), p95: q(delays, 95), p99: q(delays, 99) },
    acceptMs: { p50: q(accepted, 50), p95: q(accepted, 95) },
    openAppMs: { n: pages.length, p50: q(pages, 50), p95: q(pages, 95) },
    signInMs: { n: logins.length, p50: q(logins, 50), p95: q(logins, 95) },
    newPartsMs: Object.fromEntries(Object.entries(news).map(([k, v]) => [k, { n: v.length, p50: q(v, 50), p95: q(v, 95) }])),
    evaluationMs: Object.fromEntries(Object.entries(desk).map(([k, v]) => [k, { n: v.length, p50: q(v, 50), max: Math.round(Math.max(0, ...v)) }])),
    cpuPercent: Math.round((cpu / wall) * 100),
    throttledPercent: Math.round((((thr1.nr_throttled ?? 0) - (thr0.nr_throttled ?? 0)) / Math.max(1, (thr1.nr_periods ?? 0) - (thr0.nr_periods ?? 0))) * 100),
    memoryMb: { idle, connected, after, peakWithoutCache: peak },
    timesAtLimit: box.timesAtLimit(), killedForMemory: box.killedForMemory(),
    restart,
    ...(seconds > 300 ? { course } : {}),
  };
  console.log(JSON.stringify(result, null, 1));
  if (out) writeFileSync(out, JSON.stringify(result, null, 1));
  for (const s of sockets.values()) s.terminate();
  for (const a of agents.values()) a.destroy();
} finally {
  await box.close();
}
process.exit(0);
