/**
 * A long, mixed day in the life of ONYVIQ inside the limits of the small server (see box.ts): people sign in with
 * password or passkey, write, change rooms, react, search, report, lose their connection, sign out and come back;
 * the team decides, new accounts arrive, some leave for good, the service restarts, is killed, and the database stands still in turn.
 *   npm run soak -- [minutes] [accounts] [memory MB] [out.json] [interruptions]
 * It checks that nobody misses a message and nothing confirmed gets lost, and records how everything develops.
 */
import { createHash, createSign, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import pg from 'pg';
import { WebSocket } from 'ws';
import { EXPORT_AREA_IDS } from '../../src/domain/exportAreas';
import { hashPassword } from '../src/crypto';
import { HOST, PORT, address, openBox, q, sleep } from './box';

const [minutes = 60, accounts = 400, memoryMb = 800] = process.argv.slice(2, 5).map(Number);
const out = process.argv[5];
const interruptions = Number(process.argv[6] ?? 4);
const PASSWORD = 'kupfer-regen-tasse';
const ORIGIN = `https://${HOST}:${PORT}`;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)]!;
const chance = (p: number) => Math.random() < p;
const inc = (o: Record<string, number>, k: string, n = 1) => (o[k] = (o[k] ?? 0) + n);

// Notes what is still held right after each full clean-up, without forcing one: the honest measure of a leak.
const box = await openBox(memoryMb, { log: true, env: { LOG_LEVEL: 'info' }, flags: (dir) => (writeFileSync(`${dir}/gc.mjs`, `import { PerformanceObserver, constants } from 'node:perf_hooks'; import { appendFileSync } from 'node:fs';
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR) appendFileSync('${dir}/held', process.pid + ' ' + Date.now() + ' ' + process.memoryUsage().heapUsed + '\\n'); }).observe({ entryTypes: ['gc'] });`), `--import ${dir}/gc.mjs`) }); // prettier-ignore
let code = 0;
try {
  const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = key.publicKey.export({ format: 'der', type: 'spki' });
  const db = new pg.Client({ connectionString: box.url('postgres') });
  await db.connect();
  const cred = (i: number) => createHash('sha256').update(`key${i}`).digest();
  await db.query(
    `with n as (select i, gen_random_uuid() as id from generate_series(1, $1::int) i),
      u as (insert into users (id, email, email_key, password_hash, adult_confirmed_at, terms_version, role_checked_at, created_at) select id, 'd' || i || '@example.org', 'd' || i || '@example.org', $2, now(), 'alpha-1', case when i <= 3 then now() end, now() - interval '9 days' from n returning id),
      p as (insert into profiles (user_id, nick, nick_key) select id, 'Dauer' || i, 'dauer' || i from n)
     insert into role_grants (user_id, role) select id, case i when 1 then 'administrator' else 'moderator' end from n where i <= 3`,
    [accounts, await hashPassword(PASSWORD)],
  );
  const ids = (await db.query(`select user_id from profiles order by substring(nick from 6)::int`)).rows.map((r) => r.user_id as string);
  // Every fourth person and the team have a passkey.
  for (let i = 0; i < accounts; i++) if (i < 3 || i % 4 === 0) await db.query('insert into passkeys (credential_id, user_id, public_key, algorithm, label) values ($1, $2, $3, -7, $4)', [cred(i), ids[i], spki, 'Dauerlauf']);
  await db.query(`insert into messages (channel_id, seq, rev, author_id, text, created_at) select 'global', i, i, $1, 'Verlauf ' || i || ' ' || md5(i::text) || ' ' || md5((i * 7)::text), now() - (200001 - i) * interval '20 seconds' from generate_series(1, 200000) i`, [ids[0]]);
  await db.query(`update channels set last_seq = 200000, last_rev = 200000 where id = 'global'`);
  await db.query(`insert into wishes (user_id, kind, title, body, status) select user_id, 'feature', 'Wunsch ' || nick, 'Dauerlauf', 'open' from profiles limit 40`);
  // Everything of 0.10 filled as after a busy season: reports, dates, offers, own dashboards, hints of ModBOT.
  await db.query(`insert into user_dashboards (user_id, layout) select id, '{"tiles":["global","rooms","dates","market","traffic","progress"],"links":["/termine"]}' from users`);
  await db.query(`insert into user_regions (user_id, country, region) select id, 'DE', (array['DE-SH','DE-HH','DE-BY'])[1 + (random() * 2)::int] from users on conflict do nothing`);
  await db.query(`insert into traffic_reports (kind, region, place, author_id, expires_at) select 'jam', (array['DE-SH','DE-HH','DE-BY'])[1 + i % 3], 'A' || i || ' Lastfahrt', (select id from users limit 1), now() + interval '5 hours' from generate_series(1, 300) i`);
  await db.query(`insert into community_events (title, starts_at, ends_at, status, created_by, audience, region, place) select 'Treffen ' || i, now() + i * interval '3 hours', now() + (i * 3 + 2) * interval '1 hour', 'approved', (select id from users limit 1), 'community', 'DE-SH', 'Marktplatz' from generate_series(1, 400) i`);
  await db.query(`insert into listings (kind, category, title, body, region, status, author_id, starts_at, expires_at) select 'offer', 'haushalt', 'Angebot ' || i, 'Synthetischer Eintrag für die Messung', 'DE-SH', 'active', (select id from users limit 1), now() - i * interval '1 hour', now() + interval '20 days' from generate_series(1, 2000) i`);
  await db.query('vacuum analyze');
  await box.open();
  const rooms = (await db.query(`select id from rooms where kind = 'open' and id <> 'global' and status = 'active' limit 8`)).rows.map((r) => r.id as string);

  /* -------------------------------------------------------------- people */

  const times: Record<string, number[]> = {};
  const statuses: Record<string, number> = {};
  const total: Record<string, number> = {};
  let serverDown = false;
  let over = false;

  interface Answer { status: number; body: any } // eslint-disable-line @typescript-eslint/no-explicit-any
  class Person {
    cookie = '';
    agent: https.Agent;
    constructor(readonly i: number, readonly email = `d${i + 1}@example.org`) { this.agent = this.line(); } // prettier-ignore
    line = () => new https.Agent({ keepAlive: true, maxSockets: 4, localAddress: address(this.i), rejectUnauthorized: false, servername: HOST });
    call(kind: string, method: string, path: string, body?: unknown): Promise<Answer> {
      return new Promise((done) => {
        const line = this.agent;
        const t = performance.now();
        const end = (status: number, text = '') => {
          if (status === 200) (times[serverDown ? `${kind} (Neustart)` : kind] ??= []).push(performance.now() - t);
          else if (!status && line !== this.agent) inc(statuses, `${kind} mit der Leitung abgerissen`);
          else inc(statuses, `${kind} ${status}${serverDown || status === 0 || status >= 500 ? (serverDown ? ' (Neustart)' : ' AUSSERHALB') : ''}`);
          let parsed = {};
          try { parsed = JSON.parse(text); } catch { /* page or empty */ } // prettier-ignore
          done({ status, body: parsed });
        };
        const r = https.request({ host: '127.0.0.1', port: PORT, method, path, agent: this.agent, timeout: 20_000, headers: { host: `${HOST}:${PORT}`, origin: ORIGIN, 'accept-encoding': 'identity', ...(this.cookie ? { cookie: this.cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) } }, (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (d) => (text += d));
          res.on('end', () => {
            const set = res.headers['set-cookie']?.[0]?.split(';')[0];
            if (set) this.cookie = set.endsWith('=') ? '' : set;
            end(res.statusCode!, text);
          });
          res.on('error', () => end(0));
        });
        r.on('timeout', () => r.destroy());
        r.on('error', () => end(0));
        r.end(body ? JSON.stringify(body) : undefined);
      }); // prettier-ignore
    }
    async signIn() {
      if (!this.cookie) {
        if (this.i < accounts && (this.i < 3 || (this.i % 4 === 0 && chance(0.7)))) {
          const { challenge } = (await this.call('passkey', 'POST', '/api/passkeys/login/start', {})).body;
          if (!challenge) return false;
          const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN, crossOrigin: false }));
          const auth = Buffer.concat([createHash('sha256').update(HOST).digest(), Buffer.from([5, 0, 0, 0, 0])]);
          const signature = createSign('sha256').update(Buffer.concat([auth, createHash('sha256').update(clientData).digest()])).sign(key.privateKey);
          await this.call('passkey', 'POST', '/api/passkeys/login', { id: cred(this.i).toString('base64url'), clientDataJSON: clientData.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') });
          inc(total, 'Anmeldungen mit Passkey');
        } else {
          await this.call('login', 'POST', '/api/login', { email: this.email, password: PASSWORD });
          inc(total, 'Anmeldungen mit Passwort');
        }
      }
      return !!this.cookie;
    }
    async signOut() {
      if ((await this.call('logout', 'POST', '/api/logout', {})).status === 200) inc(total, 'Abmeldungen');
      this.cookie = '';
    }
  }

  /** Everything in the global chat the server confirmed: who was there must have received it. */
  const confirmed: { text: string; at: number }[] = [];
  const stored: string[] = [];
  const delays: number[] = [];
  let checked = 0;
  let missed = 0;
  const lost: object[] = [];
  let twice = 0;
  let online = 0;
  const assets = readdirSync('dist-live/assets').filter((f) => /^index.*\.(js|css)$/.test(f)).map((f) => `/assets/${f}`);

  /** One visit: from opening the app until leaving it. */
  async function visit(me: Person, stay: number, peer?: string) {
    await me.call('open', 'GET', '/');
    await me.call('count', 'POST', '/api/count', { event: 'start', screen: 'xs', touch: true, version: '0.9.0' });
    if (chance(0.15)) for (const a of assets) await me.call('assets', 'GET', a);
    if (!(await me.signIn())) return;
    const boot = await me.call('bootstrap', 'GET', '/api/bootstrap');
    if (boot.status === 401) me.cookie = '';
    if (boot.status !== 200 || boot.body.locked) return;
    online++;
    inc(total, 'Besuche');
    const got = new Set<string>();
    let rev = 0;
    let seen = 0; // like the app: the highest counter heard of; above `rev` something is missing
    let busy = false;
    let gap: ReturnType<typeof setTimeout> | undefined;
    const ahead = new Set<number>();
    let room = '';
    let lastSeen = '';
    let ws: WebSocket | undefined;
    let left = false;
    let present = Infinity; // since when messages of the global chat must arrive
    const take = (items: { id: string; text: string; rev?: number }[], live: boolean) => {
      for (const m of items) {
        if (live && m.text.startsWith('G ') && got.has(m.text)) continue; // an edit or reaction sends it again
        got.add(m.text);
        if (m.text.startsWith('G ')) lastSeen = m.id;
        if (live && m.text.startsWith('G ') && chance(0.05)) { const c = Number(m.text.split(' ')[1]); if (c) delays.push(Date.now() - c); } // prettier-ignore
      }
    };
    const upToDate = () => ws?.readyState === 1 && !busy && seen <= rev;
    const settle = (wait = between(500, 1000)) => {
      clearTimeout(gap);
      if (seen > rev && !busy && ws && !left) gap = setTimeout(() => void page(), wait);
    };
    const page = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(gap);
      const before = seen;
      const r = rev ? await me.call('changes', 'GET', `/api/channels/global/changes?since=${rev}`) : await me.call('history', 'GET', '/api/channels/global/messages');
      busy = false;
      if (r.status !== 200) {
        if (ws && !left) gap = setTimeout(() => void page(), 3000);
        seen = Math.max(seen, rev + 1);
        return;
      }
      take(r.body.items, false);
      if (seen === before) seen = r.body.rev;
      if (r.body.reset) inc(total, 'Neu geladen statt nachgeholt');
      rev = Math.max(rev, r.body.rev);
      for (const x of [...ahead]) if (x <= rev) ahead.delete(x);
      while (ahead.delete(rev + 1)) rev++;
      settle(r.body.reset ? 0 : undefined);
    };
    const connect = async () => {
      for (let k = 0; !left && !over; k++) {
        const ok = await new Promise<boolean>((done) => {
          const s = new WebSocket(`wss://127.0.0.1:${PORT}/api/live`, { headers: { host: `${HOST}:${PORT}`, origin: ORIGIN, cookie: me.cookie }, localAddress: address(me.i), rejectUnauthorized: false, servername: HOST, handshakeTimeout: 10_000 } as object);
          s.on('error', () => {});
          s.on('close', () => {
            done(false);
            if (ws !== s || left || over) return;
            ws = undefined;
            inc(total, 'Wiederverbindungen');
            void connect();
          });
          s.on('message', (raw) => {
            const e = JSON.parse(String(raw));
            if (e.t === 'ready') for (const c of ['global', room].filter(Boolean)) s.send(JSON.stringify({ t: 'sub', c }));
            else if (e.t === 'subscribed' && e.c === 'global') { ws = s; seen = Math.max(seen, e.rev, rev + 1); done(true); } // prettier-ignore
            else if (e.t === 'msgs' && e.c === 'global') {
              take(e.items, true);
              for (const x of (e.revs ?? e.items.map((m: { rev: number }) => m.rev)) as number[]) { seen = Math.max(seen, x); if (x > rev) ahead.add(x); } // prettier-ignore
              if (rev) while (ahead.delete(rev + 1)) rev++;
              settle();
            }
          });
        });
        // Like the app: after every connection ask for what was missed meanwhile.
        if (ok) return page();
        await sleep(between(300, Math.min(8000, 1000 * 2 ** k)));
      }
    };
    const write = async (channelId: string, text: string, global = false) => {
      const clientId = randomUUID();
      for (let k = 0; k < 12; k++) {
        const r = await me.call('send', 'POST', '/api/messages', { channelId, clientId, text });
        if (r.status === 200) {
          stored.push(text);
          if (global) confirmed.push({ text, at: Date.now() });
          return inc(total, global ? 'Nachrichten global' : channelId.startsWith('dm:') ? 'Nachrichten privat' : 'Nachrichten in Räumen');
        }
        if (r.status !== 0 && r.status < 500 && r.status !== 429) return;
        await sleep(between(1000, 3000)); // the same message again, as the app does
      }
      inc(total, 'Nachrichten aufgegeben');
    };
    const start = Date.now();
    await connect();
    present = Date.now();
    const dm = (boot.body.conversations as { id: string; peerId: string; state: string }[]).find((c) => c.peerId === peer);
    if (dm?.state === 'incoming') await me.call('contact', 'POST', `/api/conversations/${dm.id}/respond`, { accept: true });
    while (!over && Date.now() - start < stay) {
      await sleep(between(3000, 15_000));
      const what = Math.random();
      if (what < 0.32) {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'typing', c: 'global', on: true }));
        await sleep(between(500, 2500));
        await write('global', `G ${Date.now()} ${chance(0.1) ? `@Dauer${1 + Math.floor(Math.random() * accounts)} ` : ''}${randomUUID()}`, true);
      } else if (what < 0.5) {
        const next = pick(rooms);
        if (ws?.readyState === 1) { if (room) ws.send(JSON.stringify({ t: 'unsub', c: room })); ws.send(JSON.stringify({ t: 'sub', c: next })); } // prettier-ignore
        room = next;
        inc(total, 'Raumwechsel');
        await me.call('history', 'GET', `/api/channels/${room}/messages`);
        if (chance(0.5)) { await me.call('room', 'PUT', `/api/rooms/${room}/member`, { on: true, accept: true }); await write(room, `R ${randomUUID()}`); } // prettier-ignore
      } else if (what < 0.62) {
        if (!dm && peer) await me.call('contact', 'POST', '/api/conversations', { peerId: peer });
        else if (dm?.state === 'accepted') await write(`dm:${dm.id}`, `D ${randomUUID()}`);
      } else if (what < 0.75) { if (lastSeen) await me.call('react', 'PUT', `/api/messages/${lastSeen}/reactions`, { kind: 'like', on: chance(0.8) }); } // prettier-ignore
      else if (what < 0.79) await me.call('notices', 'GET', '/api/notices');
      else if (what < 0.82) await me.call('dashboard', 'GET', '/api/dashboard');
      else if (what < 0.825) await me.call('traffic', 'GET', '/api/traffic');
      else if (what < 0.83) await me.call('events', 'GET', '/api/events/all?show=next');
      else if (what < 0.835) await me.call('market', 'GET', '/api/market?show=market');
      // Something a rule of ModBOT notices: a hint for one, later a line for the team.
      else if (what < 0.84) await write('global', `G ${Date.now()} ich weiß wo du wohnst ${randomUUID()}`, true);
      else if (what < 0.89) await me.call('search', 'GET', `/api/channels/global/search?q=${pick(['Verlauf', 'Hallo', randomBytes(2).toString('hex')])}`);
      else if (what < 0.895) { const w = pick(((await me.call('wishes', 'GET', '/api/wishes')).body.items as { id: string }[] | undefined) ?? []); if (w && (await me.call('vote', 'PUT', `/api/wishes/${w.id}/vote`, { on: chance(0.8) })).status === 200) inc(total, 'Stimmen'); } // prettier-ignore
      else if (what < 0.898) { if ((await me.call('ticket', 'POST', '/api/tickets', { category: 'technical', subject: 'Frage im Dauerlauf', body: `T ${randomUUID()}` })).status === 200) inc(total, 'Anfragen'); } // prettier-ignore
      else if (what < 0.902) await me.call('region', 'PUT', '/api/region', { country: 'DE', region: pick(['DE-HH', 'DE-NI', 'DE-BY']), city: pick(['Hamburg', 'Verden', 'Passau']) });
      else if (what < 0.92) await me.call('prefs', 'PATCH', '/api/prefs', { fx: pick(['calm', 'vivid']) });
      else if (what < 0.924 && lastSeen) { if ((await me.call('report', 'POST', '/api/reports', { category: 'spam', subjectId: pick(ids.filter((_, i) => i > 2 && i !== me.i)), note: 'Dauerlauf' })).status === 200) inc(total, 'Meldungen'); } // prettier-ignore
      else if (what < 0.97) { ws?.terminate(); inc(total, 'Leitung abgerissen'); me.agent.destroy(); me.agent = me.line(); } // prettier-ignore
      else { if (ws) ws.close(); await sleep(between(1000, 20_000)); } // the phone sleeps for a moment
    }
    // Leaving: catch up first, then compare with everything confirmed during the visit.
    const until = Date.now() - 3000;
    await sleep(1500);
    const due = confirmed.filter((m) => m.at > present && m.at < until);
    const lacking = () => due.filter((m) => !got.has(m.text));
    inc(total, 'Beim Gehen noch unterwegs', lacking().length);
    for (let k = 0; k < 120 && !upToDate(); k++) await sleep(500);
    if (!upToDate()) inc(total, 'Besuche ohne Abgleich');
    else {
      checked += due.length;
      // Far behind, the app reloads the newest page; the rest is found by scrolling back.
      for (let before = 0, k = 0; lacking().length && k < 40; k++) {
        const n = lacking().length;
        const r = await me.call('history', 'GET', `/api/channels/global/messages${before ? `?before=${before}` : ''}`);
        if (r.status !== 200) { await sleep(2000); continue; } // prettier-ignore
        take(r.body.items, false);
        inc(total, 'Durch Zurückblättern gefunden', n - lacking().length);
        before = r.body.items[0]?.seq;
        if (!r.body.more || r.body.items[0].createdAt < (lacking()[0]?.at ?? 0) - 60_000) break;
      }
      for (const m of lacking()) { missed++; if (lost.length < 50) lost.push({ ...m, noticed: Date.now(), rev, seen }); } // prettier-ignore
    }
    left = true;
    clearTimeout(gap);
    online--;
    if (chance(0.4)) await me.signOut();
    if (chance(0.5)) ws?.close();
    else ws?.terminate();
    me.agent.destroy();
    me.agent = me.line();
    me.agent = me.line();
  }

  const people = ids.map((_, i) => new Person(i));
  const lives = people.slice(3).map(async (me) => {
    await sleep(between(0, 240_000));
    // On average about a third of the accounts is there at the same time. Nobody signs in more often than the limits allow.
    while (!over) {
      await visit(me, between(40_000, 260_000), ids[(me.i ^ 1) < 3 || (me.i ^ 1) >= accounts ? 4 : me.i ^ 1]).catch((e: Error) => inc(statuses, `Prüfprogramm: ${e.message}`));
      await sleep(between(60_000, 480_000));
    }
  });

  /** The team: works on reports, warns, sets and lifts pauses. */
  const team = people.slice(1, 3).map(async (me) => {
    while (!over) {
      await sleep(between(8000, 20_000));
      if (!(await me.signIn())) continue;
      const r = await me.call('cases', 'GET', '/api/council/cases');
      if (r.status === 401) me.cookie = '';
      const c = (r.body.cases as { id: string; status: string; subjectId: string }[] | undefined)?.find((x) => x.status === 'open' || x.status === 'new');
      if (c) {
        await me.call('decide', 'POST', `/api/council/cases/${c.id}/transition`, { event: 'assign' });
        if ((await me.call('decide', 'POST', `/api/council/cases/${c.id}/resolve`, { action: pick(['none', 'warn', 'timeout']), hours: 1, reason: 'Dauerlauf' })).status === 200) inc(total, 'Entscheidungen');
      }
      const u = pick(ids.slice(3));
      const s = (await me.call('history of account', 'GET', `/api/council/accounts/${u}/history`)).body.sanctions as { id: string; kind: string; revokedAt?: number }[] | undefined;
      for (const x of s ?? []) if (!x.revokedAt && x.kind === 'timeout' && (await me.call('decide', 'POST', `/api/council/sanctions/${x.id}/revoke`, { reason: 'Dauerlauf' })).status === 200) inc(total, 'Aufhebungen');
      if (chance(0.1)) await me.signOut();
    }
  });
  /** The evaluation of 0.9 beside everything else: figures every minute, a full export every five. */
  const evaluation = (async () => {
    const boss = people[0]!;
    const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(Date.now());
    for (let n = 1; !over; n++) {
      await sleep(60_000);
      if (over || !(await boss.signIn())) continue;
      for (const what of ['insights', 'operation', 'advice', 'tickets/figures']) await boss.call(what, 'GET', `/api/council/${what}`);
      if (n % 5 === 0 && ((await boss.call('export', 'POST', '/api/council/exports', { areas: EXPORT_AREA_IDS, from: today(), to: today() })).body as { status?: string }).status === 'ready') inc(total, 'Exporte');
    }
  })();
  /** New people arrive through invitations; some of them ask to be deleted again. */
  const arrivals = (async () => {
    const boss = people[0]!;
    for (let n = 0; !over; n++) {
      await sleep(between(40_000, 80_000));
      if (!(await boss.signIn())) continue;
      const inv = await boss.call('invite', 'POST', '/api/council/invites', { label: 'Dauerlauf', maxUses: 1, days: 1 });
      if (inv.status === 401) boss.cookie = '';
      if (!inv.body.code) continue;
      const me = new Person(accounts + n, `neu${n}@example.org`);
      const r = await me.call('register', 'POST', '/api/register', { nick: `Neu${n}`, birthDate: '1990-04-02', email: me.email, password: PASSWORD, adultConfirmed: true, termsAccepted: true, invite: inv.body.code, interests: ['talk'] });
      if (r.status !== 200) continue;
      inc(total, 'Registrierungen');
      await visit(me, 30_000);
      if (chance(0.4) && (await me.signIn()) && (await me.call('delete', 'POST', '/api/account/delete', { password: PASSWORD })).status === 200) inc(total, 'Löschanträge');
    }
  })();

  /* ------------------------------------------------------------- measure */

  const begin = Date.now();
  const course: Record<string, unknown>[] = [];
  const size = async (): Promise<Record<string, string>> => (await db.query(`select pg_database_size('onyviq') as db, (select count(*) from messages) as messages, (select count(*) from sessions) as sessions, (select count(*) from pg_stat_activity where datname = 'onyviq' and pid <> pg_backend_pid()) as connections, (select sum(size) from pg_ls_waldir()) as wal`)).rows[0];
  const first = { size: await size(), logs: box.logs() };
  let cpu = box.cpuSeconds();
  let seenTimes: Record<string, number> = {};
  let clock = Date.now();
  // Time the host gave to others: tells a slow machine from a slow program.
  const stolen = () => Number(readFileSync('/proc/stat', 'utf8').split('\n')[0]!.trim().split(/\s+/)[8]) * 10;
  let steal = stolen();
  let waited = box.throttled().throttled_time ?? 0;
  let life = 0;
  const restarts: { minute: number; kind: string; backMs: number; people: number }[] = [];
  const held = () => { try { return readFileSync(`${box.dir}/held`, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)); } catch { return []; } }; // prettier-ignore
  const every = Math.max(20_000, (minutes * 60_000) / 90);
  const stopAt = begin + minutes * 60_000;
  // Spread over the run, in turn: an ordinary restart, a kill without warning, a database that stands still.
  const plan = Array.from({ length: interruptions }, (_, k) => ({ at: begin + ((k + 1) / (interruptions + 1)) * minutes * 60_000, kind: ['Neustart', 'Absturz', 'Stillstand der Datenbank'][k % 3]! }));
  while (Date.now() < stopAt) {
    await sleep(Math.min(every, Math.max(100, stopAt - Date.now())));
    const m = await box.metrics().catch(() => ({}) as Record<string, number>);
    const s = await size();
    const now = box.cpuSeconds();
    const p95 = (k: string) => q((times[k] ?? []).slice(seenTimes[k] ?? 0), 95);
    course.push({ minute: Math.round((Date.now() - begin) / 6000) / 10, life, serverMb: m.rssMb, heldMb: Math.round((held().at(-1)?.[2] ?? 0) / 104857.6) / 10, ...box.memory(), cpu: Math.round(((now - cpu) / (Date.now() - clock)) * 1e5), steal: Math.round(((stolen() - steal) / (Date.now() - clock)) * 100), throttled: Math.round(((box.throttled().throttled_time ?? 0) - waited) / 1e4 / (Date.now() - clock)), people: online, sockets: m.connections, db: Number(s.connections), sessions: Number(s.sessions), dbMb: Math.round(Number(s.db) / 104857.6) / 10, loopP99: m.loopP99Ms, sendP95: p95('send'), bootstrapP95: p95('bootstrap'), loginP95: p95('login') });
    seenTimes = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.length]));
    cpu = now;
    clock = Date.now();
    steal = stolen();
    waited = box.throttled().throttled_time ?? 0;
    if (process.stdout.isTTY || course.length % 5 === 0) console.log(JSON.stringify(course.at(-1)));
    if (out) writeFileSync(`${out}.course`, JSON.stringify({ course, total, statuses, missed, checked, restarts }));
    const next = plan[0];
    if (next && Date.now() >= next.at) {
      plan.shift();
      serverDown = true;
      const before = online;
      const t = Date.now();
      if (next.kind === 'Stillstand der Datenbank') {
        await box.freezeDatabase(10_000);
        await box.ready();
      } else {
        await box.stopServer(next.kind === 'Absturz' ? 'SIGKILL' : 'SIGTERM');
        if (next.kind === 'Absturz') await sleep(2000); // RestartSec of the service
        box.start();
        await box.ready();
        life++;
      }
      while (((await box.metrics().catch(() => ({ connections: 0 }))).connections ?? 0) < before * 0.9 && Date.now() - t < 60_000) await sleep(100);
      restarts.push({ minute: Math.round((t - begin) / 60_000), kind: next.kind, backMs: Date.now() - t, people: before });
      await sleep(3000);
      serverDown = false;
    }
  }
  const end = { size: await size(), logs: box.logs() };
  // People go on writing while the database answers, so only what was confirmed before the question counts.
  const asked = [...stored];
  const doubled = await db.query('select text, count(*) as n from messages where text = any($1) group by text', [asked]);
  const there = new Set(doubled.rows.map((r) => r.text as string));
  const absent = asked.filter((t) => !there.has(t));
  const confirmedMeanwhile = stored.length - asked.length;
  twice = doubled.rows.filter((r) => Number(r.n) > 1).length;
  const lines = readFileSync(`${box.dir}/server.log`, 'utf8').trim().split('\n');
  const loud: Record<string, number> = {};
  for (const l of lines) { let e: { level?: number; msg?: string; err?: string } = {}; try { e = JSON.parse(l); } catch { inc(loud, l.slice(0, 200)); continue; } if ((e.level ?? 0) >= 40) inc(loud, `${e.level} ${e.msg} ${e.err ?? ''}`.slice(0, 200)); } // prettier-ignore
  const added = asked.length;
  const result = {
    minutes, accounts, memoryMb, total,
    delivery: { checked, missed, lost, delayMs: { p50: q(delays, 50), p95: q(delays, 95), p99: q(delays, 99) } },
    stored: { confirmed: asked.length, found: there.size, absent, twice, confirmedMeanwhile },
    responseMs: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, { n: v.length, p50: q(v, 50), p95: q(v, 95), p99: q(v, 99) }])),
    refusedOrFailed: statuses, restarts, serverLog: loud,
    growth: { hours: minutes / 60, messages: added, dbMb: (Number(end.size.db) - Number(first.size.db)) / 1048576, dbBytesPerMessage: Math.round((Number(end.size.db) - Number(first.size.db)) / added), walMb: Number(end.size.wal) / 1048576, logs: Object.fromEntries(Object.entries(end.logs).map(([k, v]) => [k, v - (first.logs[k] ?? 0)])) },
    timesAtLimit: box.timesAtLimit(), killedForMemory: box.killedForMemory(), held: held(), course,
  }; // prettier-ignore
  if (out) writeFileSync(out, JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ...result, held: undefined, course: undefined }, null, 1));
  if (missed || twice || absent.length || result.killedForMemory || Object.keys(statuses).some((k) => k.includes('AUSSERHALB') || k.startsWith('Prüf'))) code = 1;
  over = true;
  await Promise.race([Promise.allSettled([...lives, ...team, arrivals, evaluation]), sleep(5000)]);
  await db.end();
} finally {
  await box.close();
}
process.exit(code);
