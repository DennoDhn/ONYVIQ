import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { housekeeping } from '../src/housekeeping';
import { sendReminders } from '../src/events';
import { befriend, setup, type Client, type Harness } from './harness';

/** Room kinds, individual clearances, proofs, and that nothing leaks past them. */
let t: Harness;
let owner: Client;
let admin: Client;
let mod: Client;
let senior: Client;
let trust: Client;
const why = 'Begründung für den Test';
const text = 'Beschreibung für einen Raum im Test.';
const pushed: { payload: string }[] = [];
beforeAll(async () => {
  t = await setup({ FEATURE_TRUST: 'true', PROOF_PROVIDER: 'test', SMTP_URL: 'smtp://x', MAIL_FROM: 'x@example.org', VAPID_PUBLIC_KEY: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', VAPID_PRIVATE_KEY: 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls', VAPID_SUBJECT: 'mailto:x@example.org' }, { push: async (_s, payload) => void pushed.push({ payload }) });
  owner = await t.team('Olga', 'owner');
  admin = await t.team('Adam', 'administrator');
  mod = await t.team('Moda', 'moderator');
  senior = await t.team('Sena', 'senior-moderator');
  trust = await t.team('Vera', 'trustreviewer');
});
afterAll(() => t.stop());

const status = async (p: Promise<{ status: number }>) => (await p).status;
async function room(name: string, kind: string, o: object = {}): Promise<string> {
  const r = await owner.post('rooms', { name, description: text, topicId: 't-hobbys', kind, ...o });
  expect(r.body, name).toHaveProperty('id');
  return r.body.id;
}
const seen = async (c: Client, id: string) => (await c.get('bootstrap')).body.rooms.find((r: { id: string }) => r.id === id);
/** Every way to get at the content of a room. */
const ways = (c: Client, id: string, messageId: string): Record<string, Promise<{ status: number }>> => ({
  history: c.get(`channels/${id}/messages`),
  changes: c.get(`channels/${id}/changes?since=0`),
  search: c.get(`channels/${id}/search?q=geheim`),
  send: c.say(id, `Einbruch ${Math.random()}`),
  react: c.put(`messages/${messageId}/reactions`, { kind: 'respect', on: true }),
  save: c.put(`messages/${messageId}/saved`, { on: true }),
  report: c.post('reports', { category: 'spam', subjectId: owner.id, messageId }),
  edit: c.patch(`messages/${messageId}`, { text: 'anders' }),
  join: c.put(`rooms/${id}/member`, { on: true, accept: true }),
  favorite: c.put(`rooms/${id}/favorite`, { on: true }),
  members: c.get(`rooms/${id}/members`),
});
async function closedTo(c: Client, id: string, messageId: string) {
  for (const [way, answer] of Object.entries(ways(c, id, messageId))) expect((await answer).status, way).toBeGreaterThanOrEqual(400);
  const live = await c.live(id);
  expect(live.events.some((e) => e.t === 'refused')).toBe(true);
  live.close();
}

describe('room kinds', () => {
  it('open and moderated: everybody reads, rules are accepted before writing', async () => {
    const id = await room('Debatte Klima', 'moderated', { topicId: 't-politik' });
    const m = await t.member('Paula');
    expect(await seen(m, id)).toMatchObject({ kind: 'moderated', consent: true, topicId: 't-politik', joined: false });
    expect((await seen(m, id)).gate).toBeUndefined();
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
    expect(await status(m.put(`rooms/${id}/member`, { on: true }))).toBe(400);
    expect(await status(m.put(`rooms/${id}/member`, { on: true, accept: true }))).toBe(200);
    expect(await status(m.say(id, 'Sachlich gesagt'))).toBe(200);
    expect((await t.sql('select consented_at from room_members where user_id = $1 and room_id = $2', [m.id, id]))[0]!.consented_at).toBeTruthy();
  });

  it('private: not even its existence is told, neither to members nor to the team', async () => {
    const id = await room('Stille Runde', 'private');
    await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [id, owner.id]);
    await owner.put(`rooms/${id}/member`, { on: true });
    const msg = (await owner.say(id, 'streng geheim')).body;
    const outsider = await t.member('Aussen');
    for (const c of [outsider, mod, senior, admin]) {
      expect(await seen(c, id)).toBeUndefined();
      const r = await c.get(`channels/${id}/messages`);
      expect([r.status, r.body.message]).toEqual([404, 'Diesen Raum gibt es nicht.']);
      await closedTo(c, id, msg.id);
    }
    expect(await status(mod.post(`messages/${msg.id}/remove`, { reason: why }))).toBe(403);
    // Being invited opens it, and only then.
    const guest = await t.member('Gast');
    expect(await status(outsider.post(`rooms/${id}/invite`, { userId: guest.id }))).toBe(403);
    await t.sql('update rooms set host_id = $2 where id = $1', [id, owner.id]);
    await t.sql(`insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, 'host', 'room', $2)`, [owner.id, id]);
    const live = await guest.live('global');
    expect(await status(owner.post(`rooms/${id}/invite`, { userId: guest.id }))).toBe(200);
    await live.wait((e) => e.t === 'me');
    expect((await guest.get(`channels/${id}/messages`)).body.items[0].text).toBe('streng geheim');
    expect((await guest.get('notices')).body.items[0]).toMatchObject({ kind: 'room', url: `/rooms/${id}` });
    live.close();
    // Written in confidence stays that way.
    expect(await status(owner.patch(`rooms/${id}`, { kind: 'open', reason: why }))).toBe(409);
  });

  it('protected: request, decision, access, withdrawal while reading', async () => {
    const id = await room('Schutzraum', 'protected');
    await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [id, owner.id]);
    await owner.put(`rooms/${id}/member`, { on: true });
    await t.sql(`update rooms set announcement = 'Nur für uns', consent = false where id = $1`, [id]);
    const msg = (await owner.say(id, 'geheim im Schutzraum')).body;
    const m = await t.member('Bittsteller');
    expect(await seen(m, id)).toMatchObject({ gate: { read: false, missing: [] }, joined: false });
    expect((await seen(m, id)).announcement).toBeUndefined();
    await closedTo(m, id, msg.id);
    const asked = await m.post(`rooms/${id}/request`, { note: 'Ich möchte gern mitlesen.' });
    expect(asked.status).toBe(200);
    expect(await status(m.post(`rooms/${id}/request`, {}))).toBe(409);
    expect((await seen(m, id)).gate.request.status).toBe('open');
    // Moderators and administrators have no part in this decision.
    for (const c of [mod, senior, m]) expect(await status(c.get('council/access'))).toBe(403);
    expect(await status(admin.post(`council/access/requests/${asked.body.id}`, { approve: true, reason: why }))).toBe(403);
    expect((await admin.get('council/access')).body.requests).toEqual([]);
    const open = (await trust.get('council/access')).body.requests;
    expect(open.find((r: { userId: string }) => r.userId === m.id)).toMatchObject({ kind: 'room', target: id, note: 'Ich möchte gern mitlesen.' });
    expect(await status(trust.post(`council/access/requests/${asked.body.id}`, { approve: true, reason: why, days: 30 }))).toBe(200);
    expect(await status(trust.post(`council/access/requests/${asked.body.id}`, { approve: true, reason: why }))).toBe(409);
    // Whoever decides does not get in by that.
    expect(await status(trust.get(`channels/${id}/messages`))).toBe(403);
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
    await m.put(`messages/${msg.id}/saved`, { on: true });
    const live = await m.live(id);
    expect(await status(trust.post('council/access/revoke', { kind: 'room', userId: m.id, target: id, reason: 'Vertrauen missbraucht' }))).toBe(200);
    await live.wait((e) => e.t === 'closed' && e.c === id);
    await owner.say(id, 'geheim danach');
    await owner.say('global', 'Schluss');
    await new Promise((r) => setTimeout(r, 200));
    expect(live.messages().some((x) => x.channelId === id)).toBe(false);
    live.close();
    await closedTo(m, id, msg.id);
    const boot = (await m.get('bootstrap')).body;
    expect(JSON.stringify(boot.saved)).not.toContain('geheim');
    const own = (await m.get('trust')).body.decisions;
    expect(own[0]).toMatchObject({ outcome: 'revoked', reason: 'Vertrauen missbraucht' });
    // The general log knows that something was decided, not about whom or why.
    const log = JSON.stringify((await t.sql(`select * from audit_events where action like 'access.%' and outcome = 'success'`)));
    for (const secret of [m.id, 'Vertrauen missbraucht', id]) expect(log).not.toContain(secret);
  });

  it('a clearance ends by itself, also on an open connection and before the hourly run', async () => {
    const id = await room('Befristet', 'protected');
    const [m, writer] = [await t.member('Fristig'), await t.member('Schreibt')];
    for (const c of [m, writer]) await t.sql(`insert into room_access (room_id, user_id, via, expires_at) values ($1, $2, 'request', now() + interval '1 hour')`, [id, c.id]);
    await writer.put(`rooms/${id}/member`, { on: true, accept: true });
    await t.sql(`update room_access set expires_at = now() + interval '1200 milliseconds' where user_id = $1`, [m.id]);
    const live = await m.live(id);
    expect(await status(writer.say(id, 'noch zu sehen'))).toBe(200);
    await live.waitText('noch zu sehen');
    await new Promise((r) => setTimeout(r, 1300));
    await writer.say(id, 'zu spät');
    await live.wait((e) => e.t === 'closed');
    expect(live.messages().some((x) => x.text === 'zu spät')).toBe(false);
    live.close();
    expect(await status(m.get(`channels/${id}/messages`))).toBe(403);
    await housekeeping(t.app.ctx);
    expect((await m.get('trust')).body.decisions[0].outcome).toBe('expired');
    expect((await m.get('notices')).body.items.find((n: { kind: string }) => n.kind !== 'rank')).toMatchObject({ kind: 'access', url: '/profile/zugang' });
  });

  it('event rooms open and close on time and end in the archive', async () => {
    expect(await status(owner.post('rooms', { name: 'Ohne Ende', description: text, kind: 'event' }))).toBe(400);
    const id = await room('Quizabend', 'event', { opensAt: Date.now() + 3600_000, closesAt: Date.now() + 7200_000 });
    const m = await t.member('Quizfan');
    await m.put(`rooms/${id}/member`, { on: true });
    expect((await m.say(id, 'zu früh')).body.error).toBe('room_closed');
    await t.sql(`update rooms set opens_at = now() - interval '1 hour' where id = $1`, [id]);
    expect(await status(m.say(id, 'jetzt geht es'))).toBe(200);
    await t.sql(`update rooms set closes_at = now() - interval '1 minute' where id = $1`, [id]);
    expect((await m.say(id, 'zu spät')).body.error).toBe('room_closed');
    await housekeeping(t.app.ctx);
    expect((await seen(m, id)).status).toBe('archived');
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
    // Whoever was never there is not shown a finished room.
    expect(await seen(await t.member('Neuling'), id)).toBeUndefined();
  });

  it('quiet rooms go to the archive, permanent and lively ones stay', async () => {
    const [quiet, lively, kept] = [await room('Verlassen', 'open'), await room('Lebendig', 'open'), await room('Dauerhaft', 'open')];
    await t.sql(`update rooms set active_since = now() - interval '200 days' where id = any($1)`, [[quiet, lively, kept]]);
    await owner.patch(`rooms/${kept}`, { permanent: true, reason: why });
    await owner.put(`rooms/${lively}/member`, { on: true });
    await owner.say(lively, 'hier ist jemand');
    await housekeeping(t.app.ctx);
    const state = Object.fromEntries((await t.sql('select id, status from rooms')).map((r) => [r.id, r.status]));
    expect([state[quiet], state[lively], state[kept], state['r-midnight']]).toEqual(['archived', 'active', 'active', 'active']);
    await owner.patch(`rooms/${quiet}`, { status: 'active', reason: why });
    await housekeeping(t.app.ctx);
    expect((await t.sql('select status from rooms where id = $1', [quiet]))[0]!.status).toBe('active');
  });
});

describe('proofs', () => {
  it('each requirement stands for itself: e-mail, adulthood and identity do not replace each other', async () => {
    const adult = await room('Ab 18', 'verified', { templateId: (await owner.post('council/templates', { name: 'Nachweis 18', description: '', kind: 'verified', rules: [], consent: false, requires: ['adult'], slowModeSeconds: 0, maxLength: 500 })).body.id });
    const m = await t.member('Nachweis');
    expect((await seen(m, adult)).gate).toMatchObject({ read: false, missing: ['adult'] });
    expect(await status(m.get(`channels/${adult}/messages`))).toBe(403);
    const go = async (c: Client, kind: string, token: string) => c.post(`trust/proofs/${(await c.post('trust/proofs', { kind })).body.id}`, { token });
    // A checked identity opens nothing that asks for something else.
    expect((await go(m, 'identity', 'pass')).body.passed).toBe(true);
    expect((await seen(m, adult)).gate.missing).toEqual(['adult']);
    expect((await go(m, 'adult', 'nein')).body.passed).toBe(false);
    expect(await status(m.get(`channels/${adult}/messages`))).toBe(403);
    expect((await go(m, 'adult', 'pass')).body.passed).toBe(true);
    expect(await status(m.get(`channels/${adult}/messages`))).toBe(200);
    // ... and a proof is no clearance for a protected room.
    const prot = await room('Trotzdem zu', 'protected');
    expect(await status(m.get(`channels/${prot}/messages`))).toBe(403);
    // Only the result is stored.
    expect(Object.keys((await t.sql('select * from trust_proofs limit 1'))[0]!).sort()).toEqual(['created_at', 'id', 'kind', 'provider', 'reference', 'reminded_at', 'revoked_at', 'revoked_by', 'user_id', 'valid_until']);

    const live = await m.live(adult);
    await t.sql(`update trust_proofs set valid_until = now() - interval '1 second' where user_id = $1 and kind = 'adult'`, [m.id]);
    expect(await status(m.get(`channels/${adult}/messages`))).toBe(403);
    await housekeeping(t.app.ctx);
    await live.wait((e) => e.t === 'closed' && e.c === adult);
    live.close();
    expect((await m.get('trust')).body.proofs.find((p: { kind: string }) => p.kind === 'adult').validUntil).toBeUndefined();
  });

  it('a result belongs to one person and one check', async () => {
    const [a, b] = [await t.member('Erste'), await t.member('Zweite')];
    const { id } = (await a.post('trust/proofs', { kind: 'adult' })).body;
    expect(await status(b.post(`trust/proofs/${id}`, { token: 'pass' }))).toBe(404);
    expect(await status(a.post(`trust/proofs/${id}`, { token: 'pass' }))).toBe(200);
    expect(await status(a.post(`trust/proofs/${id}`, { token: 'pass' }))).toBe(404);
    // The team cannot replace a proof by a decision.
    const other = (await b.post('trust/proofs', { kind: 'adult' })).body.id;
    expect(await status(owner.post(`council/access/requests/${other}`, { approve: true, reason: why }))).toBe(404);
  });

  it('simulated results stop counting as soon as the provider is not in use', async () => {
    const m = await t.member('Simuliert');
    await m.post(`trust/proofs/${(await m.post('trust/proofs', { kind: 'adult' })).body.id}`, { token: 'pass' });
    const id = (await t.sql(`select id from rooms where name = 'Ab 18'`))[0]!.id;
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
    const live = await m.live(id);
    expect(await status(admin.put('council/modules/trust', { on: false, reason: why }))).toBe(403);
    expect(await status(owner.put('council/modules/trust', { on: false, reason: why }))).toBe(200);
    await live.wait((e) => e.t === 'closed');
    live.close();
    expect(await status(m.get(`channels/${id}/messages`))).toBe(403);
    expect((await m.post('trust/proofs', { kind: 'adult' })).body.error).toBe('no_provider');
    expect(await status(owner.patch('rooms/r-tech', { kind: 'verified', requires: ['adult'], reason: why }))).toBe(409);
    await owner.put('council/modules/trust', { on: true, reason: why });
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
  });

  it('e-mail as a requirement', async () => {
    await owner.patch('rooms/r-music', { requires: ['email'], reason: why });
    const m = await t.member('Postlos');
    expect((await seen(m, 'r-music')).gate.missing).toEqual(['email']);
    await t.sql('update users set email_verified_at = now() where id = $1', [m.id]);
    expect((await seen(m, 'r-music')).gate).toBeUndefined();
    await owner.patch('rooms/r-music', { requires: [], reason: why });
  });
});

describe('decisions and complaints', () => {
  it('no self-service, four eyes, a complaint can open the door', async () => {
    const id = await room('Beschwerderaum', 'protected');
    // Not even the trust office decides about its own request.
    const own = (await trust.post(`rooms/${id}/request`, {})).body.id;
    expect(await status(trust.post(`council/access/requests/${own}`, { approve: true, reason: why }))).toBe(403);
    expect((await trust.get('council/access')).body.requests.some((r: { id: string }) => r.id === own)).toBe(false);
    const m = await t.member('Abgelehnt');
    const req = (await m.post(`rooms/${id}/request`, { note: 'Bitte' })).body.id;
    await owner.post(`council/access/requests/${req}`, { approve: false, reason: 'Der Raum ist gerade voll' });
    expect((await seen(m, id)).gate.request).toMatchObject({ status: 'rejected', reason: 'Der Raum ist gerade voll' });
    expect((await m.post(`rooms/${id}/request`, {})).body.error).toBe('recently_decided');
    // The words of the applicant are gone with the decision.
    expect((await t.sql('select note from access_requests where id = $1', [req]))[0]!.note).toBe('');
    const d = (await m.get('trust')).body.decisions[0];
    const stranger = await t.member('Fremd');
    expect(await status(stranger.post(`trust/decisions/${d.id}/complaint`, { text: 'Das ist nicht mein Fall.' }))).toBe(409);
    expect(await status(m.post(`trust/decisions/${d.id}/complaint`, { text: 'Ich war schon früher dabei.' }))).toBe(200);
    expect(await status(m.post(`trust/decisions/${d.id}/complaint`, { text: 'Und noch einmal bitte.' }))).toBe(409);
    for (const c of [trust, mod, senior]) expect(await status(c.post(`council/access/complaints/${d.id}`, { overturn: true, answer: why }))).toBe(403);
    expect((await owner.get('council/access')).body.complaints.find((x: { id: string }) => x.id === d.id).own).toBe(true);
    expect(await status(owner.post(`council/access/complaints/${d.id}`, { overturn: true, answer: why }))).toBe(403);
    expect(await status(admin.post(`council/access/complaints/${d.id}`, { overturn: true, answer: 'Du hast recht, willkommen.' }))).toBe(200);
    expect(await status(m.get(`channels/${id}/messages`))).toBe(200);
    expect((await m.get('trust')).body.decisions.find((x: { id: string }) => x.id === d.id).complaint).toMatchObject({ status: 'overturned', answer: 'Du hast recht, willkommen.' });
  });

  it('the host decides about their own room only', async () => {
    const [a, b] = [await room('Raum A', 'protected'), await room('Raum B', 'protected')];
    const host = await t.team('Hosta', 'host', a);
    await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [a, host.id]);
    const m = await t.member('Fragend');
    const [ra, rb] = [(await m.post(`rooms/${a}/request`, {})).body.id, (await m.post(`rooms/${b}/request`, {})).body.id];
    const list = (await host.get('council/access')).body;
    expect(list.requests.map((r: { id: string }) => r.id)).toEqual([ra]);
    expect(list.grants.every((g: { target: string }) => g.target === a)).toBe(true);
    expect(await status(host.post(`council/access/requests/${rb}`, { approve: true, reason: why }))).toBe(403);
    expect(await status(host.post(`council/access/requests/${ra}`, { approve: true, reason: why }))).toBe(200);
    expect(await status(host.get(`rooms/${b}/members`))).toBe(403);
    expect((await host.get(`rooms/${a}/members`)).body.members.some((x: { userId: string }) => x.userId === m.id)).toBe(true);
    // Removal by the platform moderation needs an assignment for a protected room.
    expect(await status(mod.post(`rooms/${a}/members/${m.id}/remove`, { reason: why }))).toBe(403);
    expect(await status(host.post('council/access/revoke', { kind: 'room', userId: m.id, target: b, reason: why }))).toBe(403);
    expect(await status(host.post('council/access/revoke', { kind: 'room', userId: m.id, target: a, reason: why }))).toBe(200);
    expect(await status(m.get(`channels/${a}/messages`))).toBe(403);
  });
});

describe('nothing leaks past a closed door', () => {
  it('mentions, answers, notices, events, room news', async () => {
    const id = await room('Dichtes Haus', 'protected');
    const [inside, outside, lurker] = [await t.member('Innen'), await t.member('Draussen'), await t.member('Allesleser')];
    for (const c of [inside, lurker]) {
      await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [id, c.id]);
      await c.put(`rooms/${id}/member`, { on: true, accept: true });
    }
    for (const c of [outside, lurker]) await t.sql(`insert into push_subscriptions (user_id, session_id, endpoint, p256dh, auth, time_zone) select user_id, id, 'https://fcm.googleapis.com/' || user_id, 'x', 'y', 'Europe/Berlin' from sessions where user_id = $1`, [c.id]);
    await t.sql(`update profiles set prefs = prefs || '{"quietHours": false}' where user_id = any($1)`, [[outside.id, lurker.id]]);
    t.app.ctx.people.invalidate(outside.id);
    t.app.ctx.people.invalidate(lurker.id);
    await lurker.put(`rooms/${id}/notify`, { notify: 'all' });
    const before = pushed.length;
    await inside.say(id, '@Draussen weiss nichts davon, @Allesleser schon');
    await inside.say(id, 'und noch eine Zeile');
    await new Promise((r) => setTimeout(r, 300));
    expect((await outside.get('bootstrap')).body.notices).toBe(0);
    // One for the mention, one that something is new. Not one per message.
    await vi.waitFor(async () => expect((await lurker.get('notices')).body.items.map((n: { kind: string }) => n.kind).sort()).toEqual(['mention', 'room']), { timeout: 5000 });
    await vi.waitFor(() => expect(pushed.length).toBeGreaterThan(before), { timeout: 5000 });
    const texts = pushed.slice(before).map((p) => p.payload);
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('#/notices');
    expect(texts[0]).not.toContain(id);
    // Losing access takes the notices along.
    await t.sql('update room_access set revoked_at = now() where user_id = $1', [lurker.id]);
    expect((await lurker.get('notices')).body.items).toEqual([]);
    expect((await lurker.get('bootstrap')).body.notices).toBe(0);
    // Events belong to open rooms.
    expect(await status(owner.post('council/events', { title: 'Heimlich', description: '', roomId: id, startsAt: Date.now() + 3600_000 }))).toBe(404);
  });

  it('a room that becomes protected closes open connections and its events stay silent', async () => {
    const id = await room('Wird enger', 'open');
    const [m, reader] = [await t.member('Mitleser'), await t.member('Termin')];
    await owner.put(`rooms/${id}/member`, { on: true });
    await owner.say(id, 'harmlos');
    await owner.post('council/events', { title: 'Treffen', description: '', roomId: id, startsAt: Date.now() + 10 * 60_000 });
    const ev = (await reader.get('events')).body.events.find((e: { title: string }) => e.title === 'Treffen');
    await reader.put(`events/${ev.id}/reminder`, { on: true });
    const live = await m.live(id);
    const all = await m.live('global');
    await owner.patch(`rooms/${id}`, { kind: 'protected', announcement: 'Interner Hinweis', reason: why });
    await live.wait((e) => e.t === 'closed' && e.c === id);
    const door = await all.wait((e) => e.t === 'room' && e.room.id === id);
    expect(JSON.stringify(door)).not.toContain('Interner Hinweis');
    live.close();
    all.close();
    expect((await reader.get('events')).body.events.some((e: { title: string }) => e.title === 'Treffen')).toBe(false);
    await sendReminders(t.app.ctx);
    expect((await reader.get('notices')).body.items).toEqual([]);
  });

  it('cases from protected rooms go to their own moderators', async () => {
    const id = await room('Mit Aufsicht', 'protected');
    const [bad, rep] = [await t.member('Stoerer'), await t.member('Meldende')];
    for (const c of [bad, rep]) {
      await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [id, c.id]);
      await c.put(`rooms/${id}/member`, { on: true, accept: true });
    }
    const msg = (await bad.say(id, 'vertraulicher Angriff')).body;
    expect(await status(rep.post('reports', { category: 'harassment', subjectId: bad.id, messageId: msg.id }))).toBe(200);
    for (const c of [mod, senior, admin, owner]) expect(JSON.stringify((await c.get('council/cases')).body)).not.toContain('vertraulicher Angriff');
    expect((await senior.get('council/cases')).body.elsewhere).toBe(1);
    expect((await mod.get('council/cases')).body.elsewhere).toBe(0);
    const caseId = (await t.sql('select id from cases where message_id = $1', [msg.id]))[0]!.id;
    expect(await status(senior.post(`council/cases/${caseId}/transition`, { event: 'assign' }))).toBe(403);

    const guard = await t.member('Wache');
    await t.sql('update users set role_checked_at = now() where id = $1', [guard.id]);
    expect(await status(owner.post(`council/accounts/${guard.id}/roles`, { role: 'moderator', roomId: id, reason: why }))).toBe(200);
    await t.sql('update sessions set mfa = true where user_id = $1', [guard.id]);
    const list = (await guard.get('council/cases')).body.cases;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ sealed: true, excerpt: 'vertraulicher Angriff' });
    expect((await guard.get('bootstrap')).body.openCases).toBe(1);
    expect(await status(guard.post(`council/cases/${caseId}/transition`, { event: 'assign' }))).toBe(200);
    // A task for one room does not reach the whole account.
    for (const action of ['timeout', 'suspend']) expect(await status(guard.post(`council/cases/${caseId}/resolve`, { action, reason: why }))).toBe(403);
    expect(await status(guard.post(`council/cases/${caseId}/resolve`, { action: 'room-ban', reason: 'Angriff im Schutzraum', removeMessage: true }))).toBe(200);
    expect(await status(bad.get(`channels/${id}/messages`))).toBe(403);
    const seenBySenior = JSON.stringify((await senior.get(`council/accounts/${bad.id}/history`)).body) + JSON.stringify((await senior.get('council/accounts?q=Stoerer')).body);
    expect(seenBySenior).not.toContain('Angriff im Schutzraum');
    expect(seenBySenior).toContain('Entscheidung aus einem geschützten Raum');
    expect(JSON.stringify(await t.sql(`select * from audit_events where case_id = $1`, [caseId]))).not.toContain('Angriff im Schutzraum');
    // The person concerned knows the reason and can object.
    const s = (await bad.get('bootstrap')).body.me.sanctions[0];
    expect(s.reason).toBe('Angriff im Schutzraum');
    expect(await status(bad.post(`sanctions/${s.id}/appeal`, { text: 'So war es nicht gemeint.' }))).toBe(200);
    expect(JSON.stringify((await senior.get('council/appeals')).body)).not.toContain('So war es nicht gemeint');
    const ap = (await admin.get('council/appeals')).body.appeals.find((x: { text: string }) => x.text === 'So war es nicht gemeint.');
    expect(await status(senior.post(`council/appeals/${ap.id}`, { overturn: true, answer: why }))).toBe(403);
    expect(await status(admin.post(`council/appeals/${ap.id}`, { overturn: true, answer: why }))).toBe(200);
    expect(await status(bad.get(`channels/${id}/messages`))).toBe(200);
    // The task ends, and the access that came with it.
    const grant = (await owner.get('council/accounts?q=Wache')).body.accounts[0].grants[0].id;
    await owner.post(`council/roles/${grant}/revoke`, { reason: why });
    expect(await status(guard.get(`channels/${id}/messages`))).toBe(403);
    expect(await status(guard.get('council/cases'))).toBe(403);
  });
});

describe('structure', () => {
  it('topics, following, demand, activation from a template', async () => {
    const m = await t.member('Interessiert');
    const { topics, follows } = (await m.get('communities')).body;
    expect(topics.filter((x: { parentId?: string }) => !x.parentId)).toHaveLength(11);
    expect(follows).toEqual([]);
    expect(topics.some((x: { areaId?: string }) => x.areaId)).toBe(false);
    expect(await status(m.put('topics/t-motorraeder/follow', { on: true }))).toBe(200);
    expect(await status(m.put('topics/t-sz-gewalt/follow', { on: true }))).toBe(404);
    expect((await owner.get('council/structure')).body.topics.find((x: { id: string }) => x.id === 't-motorraeder').demand).toBe(1);
    const live = await m.live('global');
    const id = (await owner.post('rooms', { name: 'Motorräder', description: text, topicId: 't-motorraeder' })).body.id;
    expect(id).toBe('r-motorrader');
    await live.wait((e) => e.t === 'notice');
    expect((await m.get('notices')).body.items[0]).toMatchObject({ kind: 'room', text: 'Neuer Raum zu einem deiner Themen: Motorräder' });
    live.close();
    expect((await m.get('export')).body.gemerkteThemen[0].name).toBe('Motorräder');
  });

  it('managing the structure is a task of its own', async () => {
    for (const c of [mod, senior, trust]) expect(await status(c.post('council/topics', { name: 'Garten', parentId: 't-freizeit' }))).toBe(403);
    const { id } = (await admin.post('council/topics', { name: 'Garten', parentId: 't-freizeit' })).body;
    expect(id).toBe('t-garten');
    expect(await status(admin.post('council/topics', { name: 'Zu tief', parentId: id }))).toBe(400);
    expect(await status(admin.patch(`council/topics/${id}`, { status: 'hidden' }))).toBe(200);
    expect((await mod.get('communities')).body.topics.some((x: { id: string }) => x.id === id)).toBe(false);
    expect(await status(admin.del('council/topics/t-technik'))).toBe(409);
    expect(await status(admin.del(`council/topics/${id}`))).toBe(200);
    expect(await status(admin.del('council/templates/offen'))).toBe(409);
  });

  it('proposals carry topic and kind, nobody approves their own', async () => {
    const m = await t.member('Vorschlag');
    expect(await status(m.post('proposals', { name: 'Lesekreis', description: text, topicId: 't-hobbys', kind: 'private' }))).toBe(200);
    expect(await status(m.post('proposals', { name: 'Geheimbund', description: text, kind: 'verified' }))).toBe(400);
    await admin.post('proposals', { name: 'Adams Raum', description: text });
    const list = (await admin.get('council/proposals')).body.proposals;
    const own = list.find((p: { name: string }) => p.name === 'Adams Raum');
    expect(own.own).toBe(true);
    expect(await status(admin.post(`council/proposals/${own.id}`, { approve: true, answer: why }))).toBe(403);
    const p = list.find((x: { name: string }) => x.name === 'Lesekreis');
    expect(p).toMatchObject({ topicId: 't-hobbys', kind: 'private' });
    expect(await status(admin.post(`council/proposals/${p.id}`, { approve: true, answer: why }))).toBe(200);
    // The applicant is let in, the approving person is not.
    expect(await seen(m, 'r-lesekreis')).toMatchObject({ kind: 'private' });
    expect(await seen(admin, 'r-lesekreis')).toBeUndefined();
  });

  it('modules can be switched off at run time, never on against the configuration', async () => {
    expect(await status(owner.put('council/modules/games', { on: true, reason: why }))).toBe(409);
    await owner.put('council/modules/communities', { on: false, reason: why });
    expect((await mod.get('communities')).body.topics).toEqual([]);
    expect((await mod.get('bootstrap')).body.features.communities).toBe(false);
    await t.restart();
    expect((await mod.get('bootstrap')).body.features.communities).toBe(false);
    await owner.put('council/modules/communities', { on: true, reason: why });
    expect((await mod.get('communities')).body.topics.length).toBeGreaterThan(50);
  });
});

describe('data of a person', () => {
  it('export is complete, erasure leaves nothing of it', async () => {
    const id = await room('Datenraum', 'protected');
    const m = await t.member('Vergessen');
    await m.post(`rooms/${id}/request`, { note: 'persönliche Notiz' });
    await m.put('topics/t-psyche/follow', { on: true });
    await m.post(`trust/proofs/${(await m.post('trust/proofs', { kind: 'adult' })).body.id}`, { token: 'pass' });
    const e = (await m.get('export')).body;
    expect(e.zugaenge.antraege[0].note).toBe('persönliche Notiz');
    expect(e.zugaenge.nachweise[0].kind).toBe('adult');
    expect(e.gemerkteThemen).toHaveLength(1);
    await befriend(m, mod);
    const { eraseUser } = await import('../src/privacy');
    await eraseUser(t.app.ctx, m.id);
    for (const table of ['topic_follows', 'room_access', 'area_members', 'trust_proofs', 'access_requests', 'access_decisions']) expect(await t.sql(`select 1 from ${table} where user_id = $1`, [m.id]), table).toEqual([]);
  });

  it('decided requests are forgotten after a month, decisions after the retention time', async () => {
    const m = await t.member('Altfall');
    await t.sql(`insert into access_requests (user_id, kind, target, status, decided_at) values ($1, 'room', 'r-tech', 'rejected', now() - interval '31 days')`, [m.id]);
    await t.sql(`insert into access_decisions (user_id, kind, target, outcome, created_at) values ($1, 'room', 'r-tech', 'rejected', now() - interval '10 years')`, [m.id]);
    await housekeeping(t.app.ctx);
    expect(await t.sql('select 1 from access_requests where user_id = $1 union all select 1 from access_decisions where user_id = $1', [m.id])).toEqual([]);
  });
});
