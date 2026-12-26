import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Message } from '../../src/domain/types';
import { housekeeping } from '../src/housekeeping';
import { admin, befriend, pause, setup, type Client, type Harness } from './harness';

let t: Harness;
let anna: Client;
let bela: Client;
beforeAll(async () => {
  t = await setup();
  anna = await t.member('Anna');
  bela = await t.member('Bela');
});
afterAll(() => t.stop());

describe('two people in the Global Chat', () => {
  it('delivers messages, edits, reactions and deletions live to the other session', async () => {
    const [la, lb] = [await anna.live('global'), await bela.live('global')];
    const sent = (await anna.say('global', 'Guten Abend @Bela')).body as Message;
    expect(sent).toMatchObject({ authorId: anna.id, mentions: [bela.id], delivery: 'sent' });
    const e = await lb.waitText('Guten Abend @Bela');
    expect(e.people[0]).toMatchObject({ id: anna.id, nick: 'Anna' });
    const reply = (await bela.say('global', 'Hallo Anna', { replyToId: sent.id })).body as Message;
    expect(reply.replyTo).toMatchObject({ messageId: sent.id, excerpt: 'Guten Abend @Bela' });
    await la.waitText('Hallo Anna');
    await bela.put(`messages/${sent.id}/reactions`, { kind: 'like', on: true });
    await la.until(() => la.messages().some((m) => m.id === sent.id && m.reactions.like?.includes(bela.id)));
    await anna.patch(`messages/${sent.id}`, { text: 'Guten Morgen' });
    await lb.until(() => lb.messages().some((m) => m.id === sent.id && m.text === 'Guten Morgen' && m.editedAt));
    await anna.del(`messages/${sent.id}`);
    await lb.until(() => lb.messages().some((m) => m.id === sent.id && m.deleted === 'author' && m.text === ''));
    const [row] = await t.sql('select text from messages where id = $1', [sent.id]);
    expect(row!.text).toBe('');
    la.close();
    lb.close();
  });

  it('refuses to touch the words of someone else', async () => {
    const m = (await anna.say('global', 'Meins')).body;
    expect((await bela.patch(`messages/${m.id}`, { text: 'Deins' })).status).toBe(403);
    expect((await bela.del(`messages/${m.id}`)).status).toBe(403);
    expect((await bela.post(`messages/${m.id}/remove`, { reason: 'gefällt mir nicht' })).status).toBe(403);
    expect(await t.sql(`select 1 from audit_events where action = 'message.remove' and outcome = 'denied' and actor_id = $1`, [bela.id])).toHaveLength(1);
  });

  it('stores a repeated request once, also when sent in parallel', async () => {
    const clientId = randomUUID();
    const all = await Promise.all([1, 2, 3, 4].map(() => anna.say('global', 'Nur einmal', { clientId })));
    const ids = new Set(all.filter((r) => r.status === 200).map((r) => r.body.id));
    expect(ids.size).toBe(1);
    expect(await t.sql('select 1 from messages where client_id = $1', [clientId])).toHaveLength(1);
    expect((await anna.say('global', 'Nur einmal', { clientId })).body.id).toBe([...ids][0]);
  });

  it('keeps order and counters gapless with many writers at once', async () => {
    const people = await Promise.all(['Wa', 'Wb', 'Wc', 'Wd', 'We', 'Wf', 'Wg', 'Wh'].map((n) => t.member(`${n}riter`)));
    const live = await bela.live('global');
    const rs = await Promise.all(people.flatMap((p, i) => [0, 1, 2, 3].map((n) => p.say('global', `parallel ${i}-${n}`))));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    await live.until(() => new Set(live.messages().filter((m) => m.text.startsWith('parallel')).map((m) => m.id)).size === 32);
    const [c] = await t.sql("select last_seq, last_rev, (select count(*)::int from messages where channel_id = 'global') as n, (select max(seq) from messages where channel_id = 'global') as max from channels where id = 'global'");
    expect(Number(c!.last_seq)).toBe(c!.n);
    expect(c!.max).toBe(c!.last_seq);
    live.close();
  });
});

describe('limits decided by the server', () => {
  it('refuses empty, long, repeated and flooding messages', async () => {
    const c = await t.member('Grenze');
    expect((await c.say('global', '   ')).status).toBe(400);
    expect((await c.say('global', 'wort '.repeat(120))).body.message).toContain('500');
    expect((await c.say('global', 'a'.repeat(50))).status).toBe(400);
    expect((await c.say('global', '👨‍👩‍👧 Familie')).body.text).toBe('👨‍👩‍👧 Familie');
    expect((await c.say('global', '👨‍👩‍👧 Familie')).status).toBe(400);
    const burst = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => c.say('global', `Schwall ${n}`)));
    expect(burst.filter((r) => r.status === 200)).toHaveLength(4);
    expect(burst.find((r) => r.status === 429)!.body.waitMs).toBeGreaterThan(0);
  });
  it('enforces slow mode, except for the team', async () => {
    const mod = await t.team('Ordner', 'moderator');
    const c = await t.member('Langsam');
    expect((await c.patch('rooms/r-tech', { slowModeSeconds: 30, reason: 'einfach so mal' })).status).toBe(403);
    for (const x of [c, mod]) await x.put('rooms/r-tech/member', { on: true });
    expect((await mod.patch('rooms/r-tech', { slowModeSeconds: 30, reason: 'Aktivitätsspitze' })).status).toBe(200);
    const first = (await c.say('r-tech', 'eins')).body;
    const second = await c.say('r-tech', 'zwei');
    expect([second.status, second.body.error]).toEqual([429, 'slow_mode']);
    expect((await c.patch(`messages/${first.id}`, { text: 'eins, korrigiert' })).status).toBe(200);
    await t.restart();
    expect((await c.say('r-tech', 'zwei')).body.error).toBe('slow_mode');
    await mod.say('r-tech', 'Team eins');
    expect((await mod.say('r-tech', 'Team zwei')).status).toBe(200);
  });
  it('holds back links from new accounts', async () => {
    const c = await t.member('Neuling', { fresh: true });
    expect((await c.say('global', 'schau https://example.org/x')).body.error).toBe('newcomer_link');
    expect((await c.say('global', 'ohne Link geht es')).status).toBe(200);
  });
});

describe('history, search and resuming', () => {
  it('pages through the past without gaps and finds old messages', async () => {
    await t.sql(`insert into messages (channel_id, seq, rev, author_id, text, created_at) select 'r-music', g, g, $1, case when g = 7 then 'Eine seltene Schallplatte' else 'Zeile ' || g end, now() - make_interval(mins => 400 - g) from generate_series(1, 300) g`, [anna.id]);
    await t.sql("update channels set last_seq = 300, last_rev = 300 where id = 'r-music'");
    const seen: number[] = [];
    let before: number | undefined;
    for (;;) {
      const { items, more } = (await bela.get(`channels/r-music/messages${before ? `?before=${before}` : ''}`)).body;
      seen.unshift(...items.map((m: Message) => m.seq));
      before = items[0].seq;
      if (!more) break;
    }
    expect(seen).toEqual(Array.from({ length: 300 }, (_, i) => i + 1));
    const found = (await bela.get('channels/r-music/search?q=Schallplatten')).body.items;
    expect(found.map((m: Message) => m.seq)).toEqual([7]);
    const jump = (await bela.get('channels/r-music/messages?before=241&until=7')).body.items;
    // The same jump by id, as search results and quotes use it.
    const byId = (await bela.get(`channels/r-music/messages?before=241&message=${jump[0].id}`)).body.items;
    expect(byId.map((m: Message) => m.seq)).toEqual(jump.map((m: Message) => m.seq));
    const gone = await bela.get(`channels/r-music/messages?before=241&message=${randomUUID()}`);
    expect(gone.status).toBe(200);
    expect(jump[0].seq).toBeLessThanOrEqual(7);
    expect(jump.at(-1).seq).toBe(240);
    expect((await bela.get('channels/r-music/search?q=%25%25')).body.items).toEqual([]);
  });
  it('finds rare words far back, newest first, and never from other or deleted messages', async () => {
    await t.sql("insert into channels (id, kind, last_seq, last_rev) values ('r-archiv', 'room', 6000, 6000)");
    await t.sql("insert into rooms select (jsonb_populate_record(r, '{\"id\": \"r-archiv\", \"slug\": \"archiv\", \"name\": \"Archiv\"}')).* from rooms r where id = 'r-tech'");
    await t.sql(
      `insert into messages (channel_id, seq, rev, author_id, text, deleted) select 'r-archiv', g, g, $1,
         case when g = 60 then '' when g in (50, 70, 5900) then 'Der Leuchtturmwärter grüßt' else 'Zeile ' || g end, case when g = 60 then 'author' end from generate_series(1, 6000) g`,
      [anna.id],
    );
    await t.sql("insert into messages (channel_id, seq, rev, author_id, text) values ('global', 900001, 900001, $1, 'Leuchtturmwärter anderswo')", [anna.id]);
    const find = async (q: string) => (await bela.get(`channels/r-archiv/search?q=${encodeURIComponent(q)}`)).body.items.map((m: Message) => m.seq);
    expect(await find('Leuchtturmwärter')).toEqual([5900, 70, 50]);
    expect(await find('chtturmwärt')).toEqual([5900]);
    expect(await find('Zeile')).toHaveLength(50);
    await t.sql("delete from messages where channel_id = 'global' and seq = 900001");
  });
  it('names every change it merged, so that nobody asks for a gap that is none', async () => {
    const live = await bela.live('global');
    const m = (await anna.say('global', 'Viele auf einmal')).body as Message;
    await live.waitText('Viele auf einmal');
    const crowd = await Promise.all(['Ra', 'Rb', 'Rc', 'Rd', 'Re', 'Rf'].map((n) => t.member(`${n}eagiert`)));
    await Promise.all(crowd.map((p) => p.put(`messages/${m.id}/reactions`, { kind: 'like', on: true })));
    const events = () => live.events.filter((e) => e.t === 'msgs');
    const missing = () => {
      const known = new Set(events().flatMap((e) => e.revs ?? e.items.map((x: Message) => x.rev)));
      return [0, 1, 2, 3, 4, 5, 6].map((k) => m.rev! + k).filter((rev) => !known.has(rev));
    };
    await live.until(() => !missing().length);
    expect(live.messages().some((x) => x.id === m.id && x.reactions.like?.length === 6)).toBe(true);
    expect(events().some((e) => e.revs?.length > e.items.length)).toBe(true);
    live.close();
  });
  it('names a change even if a later one to the same message was stored before it was read', async () => {
    const live = await bela.live('global');
    const m = (await anna.say('global', 'Gleich zweimal')).body as Message;
    const crowd = await Promise.all(['Sa', 'Sb', 'Sc'].map((n) => t.member(`${n}chnell`)));
    // Reading waits until all of them are stored: each reader finds the newest state only.
    const rows = t.ctx.db.rows.bind(t.ctx.db);
    const slow = vi.spyOn(t.ctx.db, 'rows').mockImplementation(async (...a: Parameters<typeof rows>) => {
      await pause(200);
      return rows(...a);
    });
    await Promise.all(crowd.map((p) => p.put(`messages/${m.id}/reactions`, { kind: 'like', on: true }))).finally(() => slow.mockRestore());
    const named = () => live.events.filter((e) => e.t === 'msgs').flatMap((e) => e.revs ?? e.items.map((x: Message) => x.rev));
    await live.until(() => [1, 2, 3].every((k) => named().includes(m.rev! + k)));
    live.close();
  });
  it('gives up a line whose stream could not be opened, instead of leaving it silent', async () => {
    const live = await bela.live();
    const failing = vi.spyOn(t.ctx.db, 'one').mockRejectedValue(new Error('timeout exceeded when trying to connect'));
    live.send({ t: 'sub', c: 'global' });
    await live.until(() => live.closed !== null).finally(() => failing.mockRestore());
    expect(live.closed).toBe(1013);
  });
  it('closes the gap after a connection loss, including edits and deletions', async () => {
    const anna = await t.member('Karla');
    const live = await bela.live('global');
    const keep = (await anna.say('global', 'vorher A')).body;
    const drop = (await anna.say('global', 'vorher B')).body;
    await live.waitText('vorher B');
    const rev = Math.max(...live.messages().map((m) => m.rev));
    // Subscribing says how far the stream is, so that nothing is missed in between.
    const second = await bela.live('global');
    expect(second.events.find((e) => e.t === 'subscribed')).toMatchObject({ c: 'global', rev });
    second.close();
    live.ws.terminate();
    await anna.patch(`messages/${keep.id}`, { text: 'geändert während offline' });
    await anna.del(`messages/${drop.id}`);
    await anna.say('global', 'neu während offline');
    const r = (await bela.get(`channels/global/changes?since=${rev}`)).body;
    expect(r.items.map((m: Message) => m.deleted ?? m.text)).toEqual(['geändert während offline', 'author', 'neu während offline']);
    expect(r.reset).toBeUndefined();
    expect((await bela.get('channels/global/changes?since=999999')).body.reset).toBe(true);
  });
  it('keeps everything across a service restart and accepts a retry of an unanswered request', async () => {
    const anna = await t.member('Lotte');
    const live = await bela.live('global');
    const clientId = randomUUID();
    const first = (await anna.say('global', 'übersteht den Neustart', { clientId })).body;
    await t.restart();
    await live.until(() => live.closed === 1012);
    expect((await anna.say('global', 'übersteht den Neustart', { clientId })).body.id).toBe(first.id);
    expect((await bela.get('channels/global/messages')).body.items.at(-1).id).toBe(first.id);
  });
  it('recovers when the database drops all connections', async () => {
    await admin((c) => c.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()', [t.db.name]));
    await pause(100);
    expect((await anna.get('bootstrap')).status).toBe(200);
    expect((await anna.call('GET', '/readyz')).status).toBe(200);
  });
  it('removes old room messages but keeps reported ones until the case is decided', async () => {
    await t.sql("update messages set created_at = now() - interval '100 days' where channel_id = 'r-music' and seq <= 20");
    const [m] = await t.sql("select id from messages where channel_id = 'r-music' and seq = 7");
    expect((await bela.post('reports', { category: 'other', subjectId: anna.id, messageId: m!.id })).status).toBe(200);
    await housekeeping(t.app.ctx);
    expect((await t.sql("select seq from messages where channel_id = 'r-music' and seq <= 20")).map((r) => Number(r.seq))).toEqual([7]);
  });
});

describe('live connection', () => {
  it('needs a session and the right origin', async () => {
    const { WebSocket } = await import('ws');
    const attempt = (headers: Record<string, string>) =>
      new Promise<number>((res) => {
        const ws = new WebSocket(`ws://127.0.0.1:${t.port}/api/live`, { headers });
        ws.on('unexpected-response', (_r, a) => res(a.statusCode!));
        ws.on('open', () => (ws.close(), res(101)));
        ws.on('error', () => {});
      });
    expect(await attempt({ origin: 'http://localhost' })).toBe(401);
    expect(await attempt({ origin: 'https://evil.example', cookie: anna.cookie })).toBe(403);
    expect(await attempt({ origin: 'http://localhost', cookie: anna.cookie })).toBe(101);
  });
  it('shows typing only to people in the room and hides invisible ones', async () => {
    const [la, lb] = [await anna.live('global'), await bela.live('global')];
    la.send({ t: 'typing', c: 'global', on: true });
    await lb.wait((e) => e.t === 'typing' && e.users.includes(anna.id));
    await anna.patch('profile', { presence: 'invisible' });
    la.send({ t: 'typing', c: 'global', on: false });
    await lb.wait((e) => e.t === 'typing' && !e.users.length);
    lb.events.length = 0;
    la.send({ t: 'typing', c: 'global', on: true });
    await pause(1300);
    expect(lb.events.some((e) => e.t === 'typing' && e.users.includes(anna.id))).toBe(false);
    await anna.patch('profile', { presence: 'online' });
    la.close();
    lb.close();
  });
  it('closes connections that flood or send rubbish', async () => {
    const a = await anna.live();
    a.ws.send('{nope');
    await a.until(() => a.closed === 4400);
    const b = await anna.live();
    for (let i = 0; i < 80; i++) b.send({ t: 'ping' });
    await b.until(() => b.closed === 4029);
  });
  it('limits tabs per person', async () => {
    const c = await t.member('Tabs');
    const all: Awaited<ReturnType<Client['live']>>[] = [];
    for (let i = 0; i < 7; i++) all.push(await c.live());
    await all[0]!.until(() => all[0]!.closed === 4008);
    expect(all.filter((l) => l.closed === null)).toHaveLength(6);
    all.forEach((l) => l.close());
  });
});

describe('rooms', () => {
  it('needs membership to write and refuses closed rooms', async () => {
    const c = await t.member('Raumgast');
    expect((await c.say('r-midnight', 'hallo')).body.error).toBe('not_member');
    await c.put('rooms/r-midnight/member', { on: true });
    expect((await c.say('r-midnight', 'hallo')).status).toBe(200);
    const boss = await t.team('Chefin', 'administrator');
    const live = await c.live('r-midnight');
    expect((await boss.patch('rooms/r-midnight', { status: 'closed', reason: 'Raum wird überarbeitet' })).status).toBe(200);
    expect((await live.wait((e) => e.t === 'room')).room.status).toBe('closed');
    expect((await c.say('r-midnight', 'noch da?')).body.error).toBe('room_closed');
    expect((await c.get('channels/r-midnight/messages')).status).toBe(200);
    live.close();
  });
  it('lets a host care for the own room only', async () => {
    const host = await t.team('Gastgeber', 'host', 'r-stammtisch');
    expect((await host.patch('rooms/r-stammtisch', { announcement: 'Heute um acht', slowModeSeconds: 5, reason: 'Ankündigung zum Abend' })).status).toBe(200);
    expect((await host.patch('rooms/r-tech', { announcement: 'fremd', reason: 'nicht mein Raum' })).status).toBe(403);
    expect((await host.patch('rooms/r-stammtisch', { status: 'closed', reason: 'mag nicht mehr' })).status).toBe(403);
  });
  it('turns an approved proposal into a room', async () => {
    const c = await t.member('Ideen');
    await c.post('proposals', { name: 'Brettspiele & Käse', description: 'Für alle, die gern am Tisch spielen.' });
    const boss = await t.team('Zweite', 'administrator');
    const live = await c.live();
    const [p] = (await boss.get('council/proposals')).body.proposals;
    expect((await boss.post(`council/proposals/${p.id}`, { approve: true, category: 'topic', answer: 'Schöne Idee, gern!' })).status).toBe(200);
    expect((await live.wait((e) => e.t === 'room')).room).toMatchObject({ id: 'r-brettspiele-kase', name: 'Brettspiele & Käse' });
    live.close();
  });
});

describe('private conversations', () => {
  it('starts with consent, stays between two people and shows reading only with permission', async () => {
    const [a, b, x] = [await t.member('Ina'), await t.member('Jan'), await t.member('Fremd')];
    const live = await b.live();
    const conv = (await a.post('conversations', { peerId: b.id, note: 'Lust zu schreiben?' })).body;
    expect(conv).toMatchObject({ state: 'pending', peerId: b.id });
    expect((await live.wait((e) => e.t === 'conv')).conversation).toMatchObject({ requestNote: 'Lust zu schreiben?', peerId: a.id });
    const dm = `dm:${conv.id}`;
    expect((await a.say(dm, 'zu früh')).body.error).toBe('not_accepted');
    expect((await a.post(`conversations/${conv.id}/respond`, { accept: true })).status).toBe(403);
    await b.post(`conversations/${conv.id}/respond`, { accept: true });
    const m = (await a.say(dm, 'streng privat')).body;
    await live.waitText('streng privat');
    for (const r of [await x.get(`channels/${dm}/messages`), await x.get(`channels/${dm}/search?q=privat`), await x.say(dm, 'ich auch'), await x.del(`messages/${m.id}`), await x.put(`messages/${m.id}/saved`, { on: true }), await x.put(`messages/${m.id}/reactions`, { kind: 'like', on: true })]) expect(r.status).toBe(404);
    const view = async (c: Client) => (await c.get('bootstrap')).body.conversations.find((v: { id: string }) => v.id === conv.id);
    expect((await view(b)).unread).toBe(1);
    await b.post(`conversations/${conv.id}/read`, { seq: m.seq });
    expect((await view(b)).unread).toBe(0);
    expect((await view(a)).peerReadSeq).toBe(m.seq);
    await b.patch('prefs', { readReceipts: false });
    expect((await view(a)).peerReadSeq).toBeUndefined();
    live.close();
  });
  it('respects who may ask', async () => {
    const [a, b] = [await t.member('Fragt'), await t.member('Waehlt')];
    await b.patch('prefs', { allowRequests: 'nobody' });
    expect((await a.post('conversations', { peerId: b.id })).body.error).toBe('requests_closed');
    await b.patch('prefs', { allowRequests: 'shared-interest' });
    await b.patch('profile', { interests: ['photos'] });
    expect((await a.post('conversations', { peerId: b.id })).body.error).toBe('requests_closed');
    await a.patch('profile', { interests: ['photos', 'talk'] });
    const conv = (await a.post('conversations', { peerId: b.id })).body;
    expect(conv.state).toBe('pending');
    await b.patch('prefs', { allowRequests: 'nobody' });
    expect((await b.get('bootstrap')).body.conversations[0].state).toBe('ended');
  });
  it('accepts a refusal as final for a while', async () => {
    const [a, b] = [await t.member('Hofft'), await t.member('Lehntab')];
    const { id } = (await a.post('conversations', { peerId: b.id })).body;
    await b.post(`conversations/${id}/respond`, { accept: false });
    expect((await a.post('conversations', { peerId: b.id })).body.error).toBe('declined');
    expect((await b.post('conversations', { peerId: a.id })).body.state).toBe('pending');
  });
  it('makes blocking effective in both directions and leaves no dead end', async () => {
    const [a, b] = [await t.member('Blocker'), await t.member('Geblockt')];
    const id = await befriend(a, b);
    await a.put(`people/${b.id}/block`, { on: true });
    for (const c of [a, b]) expect((await c.say(`dm:${id}`, 'noch da?')).body.error).toBe('closed');
    const state = async (c: Client) => (await c.get('bootstrap')).body.conversations[0].state;
    expect(await state(a)).toBe('blocked');
    expect(await state(b)).toBe('closed');
    await a.put(`people/${b.id}/block`, { on: false });
    expect(await state(b)).toBe('ended');
    expect((await b.post('conversations', { peerId: a.id })).body.state).toBe('pending');
    // While blocked, a request reveals nothing and does not arrive.
    const [c, d] = [await t.member('Dicht'), await t.member('Ahnungslos')];
    await c.put(`people/${d.id}/block`, { on: true });
    expect((await d.post('conversations', { peerId: c.id })).body.state).toBe('pending');
    expect((await c.get('bootstrap')).body.conversations[0].state).toBe('blocked');
  });
  it('creates one conversation when both ask at the same moment', async () => {
    const [a, b] = [await t.member('Gleich1x'), await t.member('Zeitig2y')];
    const rs = await Promise.all([a.post('conversations', { peerId: b.id }), b.post('conversations', { peerId: a.id }), a.post('conversations', { peerId: b.id })]);
    expect(new Set(rs.map((r) => r.body.id)).size).toBe(1);
  });
});
