import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { housekeeping } from '../src/housekeeping';
import { sendReminders } from '../src/events';
import { recordFault, scrub } from '../src/monitor';
import { updateReputation } from '../src/reputation';
import { PASSWORD, setup, type Client, type Harness } from './harness';

let t: Harness;
let owner: Client;
let mod: Client;
let senior: Client;
beforeAll(async () => {
  t = await setup();
  owner = await t.team('ChefinO', 'owner');
  mod = await t.team('WacheM', 'moderator');
  senior = await t.team('SeniorS', 'senior-moderator');
});
afterAll(() => t.stop());

const notices = async (c: Client) => (await c.get('notices')).body.items as { id: number; kind: string; text: string; url?: string; seen: boolean; actorId?: string }[];
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('nicht eingetreten');
};

describe('notices', () => {
  it('mentions and answers wait until the person looks', async () => {
    const [a, b] = [await t.member('NoteA'), await t.member('NoteB')];
    const live = await b.live();
    const m = (await a.say('global', 'Hallo @NoteB, bist du da?')).body;
    await live.until(() => live.events.some((e) => e.t === 'notice' && e.c === 'global'));
    const mine = (await b.say('global', 'Ja, bin da!')).body;
    await a.say('global', 'Schön, dich zu lesen', { replyToId: mine.id });
    await until(async () => (await notices(b)).length === 2);
    const list = await notices(b);
    expect(list.map((n) => n.kind)).toEqual(['reply', 'mention']);
    expect(list[1]).toMatchObject({ text: 'Hallo @NoteB, bist du da?', url: '/global', actorId: a.id, seen: false });
    expect((await b.get('bootstrap')).body.notices).toBe(2);
    expect((await b.post('notices/seen', { id: list[1]!.id })).body.unseen).toBe(1);
    expect((await b.post('notices/seen', { channelId: 'global' })).body.unseen).toBe(0);
    // A deleted message takes its notice along; the text lives nowhere else.
    await a.del(`messages/${m.id}`);
    expect((await notices(b)).map((n) => n.kind)).toEqual(['reply']);
  });

  it('nothing from people someone blocked or muted, nothing when switched off, nothing about oneself', async () => {
    const [a, b, c, d] = [await t.member('QuietA'), await t.member('QuietB'), await t.member('QuietC'), await t.member('QuietD')];
    await b.put(`people/${a.id}/block`, { on: true });
    await c.put(`people/${a.id}/mute`, { on: true });
    await d.patch('prefs', { notifyMentions: false });
    await a.say('global', '@QuietA @QuietB @QuietC @QuietD hallo zusammen');
    await new Promise((r) => setTimeout(r, 200));
    for (const x of [a, b, c, d]) expect(await notices(x)).toEqual([]);
  });

  it('the reporter learns the outcome without details, and nobody reads the notices of others', async () => {
    const [r, s] = [await t.member('ReportR'), await t.member('ReportS')];
    const n = (await r.post('reports', { category: 'spam', subjectId: s.id })).body.number;
    const c = (await mod.get('council/cases')).body.cases.find((x: { number: number }) => x.number === n);
    await mod.post(`council/cases/${c.id}/transition`, { event: 'assign' });
    expect((await mod.post(`council/cases/${c.id}/resolve`, { action: 'warn', reason: 'Werbung trotz Hinweis' })).status).toBe(200);
    const [x] = await notices(r);
    expect(x).toMatchObject({ kind: 'report' });
    expect(x!.text).toContain(`Nr. ${n}`);
    expect(x!.text).not.toMatch(/Werbung|Verwarn|ReportS/);
    await s.post('notices/seen', { id: 1e9 });
    expect((await notices(r))[0]!.seen).toBe(false);
  });

  it('a proposal gets its answer, and a good one counts as contribution', async () => {
    const [p, q] = [await t.member('PropP'), await t.member('PropQ')];
    await p.post('proposals', { name: 'Garten & Balkon', description: 'Alles, was wächst und blüht.' });
    await q.post('proposals', { name: 'Noch ein Raum', description: 'Ohne eigenes Thema, einfach so.' });
    const { proposals } = (await owner.get('council/proposals')).body;
    const id = (n: string) => proposals.find((x: { name: string }) => x.name === n).id;
    await owner.post(`council/proposals/${id('Garten & Balkon')}`, { approve: true, category: 'topic', answer: 'Schöne Idee, viel Freude!' });
    await owner.post(`council/proposals/${id('Noch ein Raum')}`, { approve: false, answer: 'Dafür gibt es den Stammtisch.' });
    expect((await notices(p))[0]).toMatchObject({ kind: 'proposal', url: '/rooms/r-garten-balkon' });
    expect((await notices(q))[0]!.text).toContain('Dafür gibt es den Stammtisch.');
    expect((await p.get('recognition')).body).toMatchObject({ reviewed: 1, score: 8, rank: 'member', next: { rank: 'regular', at: 40 } });
    expect((await q.get('recognition')).body.reviewed).toBe(0);
  });

  it('old notices are removed', async () => {
    const a = await t.member('OldNote');
    await t.sql(`insert into notices (user_id, kind, text, created_at) values ($1, 'role', 'alt', now() - interval '61 days'), ($1, 'role', 'neu', now())`, [a.id]);
    await housekeeping(t.app.ctx);
    expect((await notices(a)).filter((n) => n.kind === 'role').map((n) => n.text)).toEqual(['neu']);
  });
});

describe('recognition', () => {
  it('messages alone never raise a rank; thanks from different people do; ranks change no right', async () => {
    const star = await t.member('RankStar');
    const loud = await t.member('RankLoud');
    await t.sql(`insert into messages (channel_id, seq, rev, author_id, text) select 'r-tech', 100000 + g, 100000 + g, $1, 'Nachricht ' || g from generate_series(1, 3000) g`, [loud.id]);
    const ids = (await t.sql(`insert into messages (channel_id, seq, rev, author_id, text, created_at) select 'r-tech', 200000 + g, 200000 + g, $1, 'Hilfe ' || g, now() - interval '1 day' * (g % 3) + interval '1 minute' from generate_series(1, 6) g returning id`, [star.id])).map((r) => r.id);
    const friend = await t.member('RankFriend');
    await t.sql(`update users set created_at = now() - interval '30 days' where id = $1`, [friend.id]);
    await friend.put('rooms/r-tech/member', { on: true });
    for (const id of ids) await friend.put(`messages/${id}/reactions`, { kind: 'helpful', on: true });
    await t.sql(`insert into reactions select $1, user_id, 'helpful' from profiles where user_id = $2`, [ids[0], loud.id]); // younger than a week: ignored
    const r1 = await t.sql(`select count(*)::int as n from reactions where message_id = any($1)`, [ids]);
    expect(r1[0]!.n).toBeGreaterThan(1);
    // Thanks from somebody who never takes part do not count: an empty second account is worth nothing.
    await updateReputation(t.app.ctx);
    expect((await star.get('recognition')).body.people).toBe(0);
    await t.sql(`insert into user_progress (user_id, days) values ($1, 2) on conflict (user_id) do update set days = 2`, [friend.id]);
    await updateReputation(t.app.ctx);
    const one = (await star.get('recognition')).body;
    // One friend, however eager, is capped.
    expect(one.people).toBe(1);
    expect(one.score).toBeLessThanOrEqual(12);
    expect(one.rank).toBe('member');

    await t.sql(`insert into reputation_events (user_id, kind, source, day) select $1, 'helpful-thanks', gen_random_uuid()::text, current_date from generate_series(1, 15)`, [star.id]);
    const before = (await star.get('bootstrap')).body.me.grants;
    await updateReputation(t.app.ctx);
    const after = (await star.get('bootstrap')).body;
    expect(after.profile.rank).toBe('regular');
    expect(after.me.grants).toEqual(before);
    expect((await star.get('council/cases')).status).toBe(403);
    expect((await notices(star))[0]).toMatchObject({ kind: 'rank' });
    expect((await loud.get('bootstrap')).body.profile.rank).toBe('member');
    // Twice in a row changes nothing.
    expect(await updateReputation(t.app.ctx)).toBe(0);

    // A decision against the account weighs more than thanks; lifting it restores the rank.
    await t.sql(`insert into sanctions (user_id, kind, reason) values ($1, 'warn', 'Beleidigung im Chat')`, [star.id]);
    await updateReputation(t.app.ctx);
    expect((await star.get('bootstrap')).body.profile.rank).toBe('member');
    await t.sql('update sanctions set revoked_at = now() where user_id = $1', [star.id]);
    await updateReputation(t.app.ctx);
    expect((await star.get('bootstrap')).body.profile.rank).toBe('regular');
  });

  it('titles come from the team, with a reason, never for oneself, never the reserved one', async () => {
    const a = await t.member('TitleA');
    expect((await mod.post(`council/accounts/${a.id}/recognition`, { title: 'pioneer', reason: 'War von Anfang an dabei' })).status).toBe(403);
    expect((await owner.post(`council/accounts/${owner.id}/recognition`, { title: 'pioneer', reason: 'Weil ich es kann' })).status).toBe(403);
    expect((await owner.post(`council/accounts/${a.id}/recognition`, { title: 'founder', reason: 'War von Anfang an dabei' })).status).toBe(400);
    expect((await owner.post(`council/accounts/${a.id}/recognition`, { title: 'pioneer', reason: 'War von Anfang an dabei' })).status).toBe(200);
    expect((await a.patch('profile', { title: 'pioneer' })).status).toBe(200);
    expect((await owner.post(`council/accounts/${a.id}/recognition`, { reason: 'Hat den Neuen geholfen' })).status).toBe(200);
    expect((await a.get('recognition')).body.reviewed).toBe(1);
  });
});

describe('community events', () => {
  const soon = () => Date.now() + 10 * 60_000;
  it('a host suggests for the own room, the team approves, reminders arrive once', async () => {
    const host = await t.team('HostH', 'host', 'r-music');
    const guest = await t.member('GuestG');
    const e = { title: 'Platte des Monats', roomId: 'r-music', startsAt: soon(), hours: 2 };
    expect((await guest.post('council/events', e)).status).toBe(403);
    expect((await host.post('council/events', { ...e, roomId: 'r-tech' })).status).toBe(403);
    expect((await host.post('council/events', { ...e, startsAt: Date.now() - 1000 })).status).toBe(400);
    const { id, status } = (await host.post('council/events', e)).body;
    expect(status).toBe('submitted');
    expect((await guest.get('events')).body.events).toEqual([]);
    expect((await guest.put(`events/${id}/reminder`, { on: true })).status).toBe(404);
    expect((await host.post(`council/events/${id}`, { approve: true, reason: 'Ich gebe es selbst frei' })).status).toBe(403);
    expect((await owner.post(`council/events/${id}`, { approve: true, reason: 'Passt gut in den Raum' })).status).toBe(200);
    expect((await guest.get('bootstrap')).body.events).toMatchObject([{ id, title: 'Platte des Monats', hostNick: 'HostH', roomId: 'r-music' }]);
    expect((await guest.put(`events/${id}/reminder`, { on: true })).status).toBe(200);
    expect(await sendReminders(t.app.ctx)).toBe(1);
    await t.restart();
    expect(await sendReminders(t.app.ctx)).toBe(0);
    expect((await notices(guest)).filter((n) => n.kind === 'event')).toHaveLength(1);
    // Hosting counts once it has taken place.
    await t.sql(`update community_events set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' where id = $1`, [id]);
    await updateReputation(t.app.ctx);
    expect((await host.get('recognition')).body.hosted).toBe(1);
  });
  it('calling off tells everybody who wanted to come', async () => {
    const guest = await t.member('GuestX');
    const { id } = (await owner.post('council/events', { title: 'Offene Runde', roomId: 'global', startsAt: soon() })).body;
    await guest.put(`events/${id}/reminder`, { on: true });
    expect((await guest.post(`council/events/${id}`, { approve: false, reason: 'Ich will das nicht' })).status).toBe(403);
    await owner.post(`council/events/${id}`, { approve: false, reason: 'Krankheitsbedingt abgesagt' });
    expect((await notices(guest))[0]!.text).toContain('abgesagt');
    expect((await guest.get('events')).body.events).toEqual([]);
  });
});

describe('faults', () => {
  it('are counted without anything personal', async () => {
    expect(scrub(`Fehler bei max@example.org auf https://onyviq.example/#/private/1 "geheimer Text" 550e8400-e29b-41d4-a716-446655440000 token=abcdefghijklmnopqrstuvwxyz012345 4711`)).toBe('Fehler bei <mail> auf <url> <text> <id> token=<key> <n>');
    const c = t.client();
    for (let i = 0; i < 3; i++) expect((await c.post('faults', { message: `TypeError: x is undefined ${1000 + i}`, place: 'index-ab.js:1:200', version: '0.7.0' })).status).toBe(200);
    const [r] = await t.sql(`select * from error_reports where source = 'app' and message like 'TypeError%'`);
    expect(r).toMatchObject({ count: 3, place: 'index-ab.js:1:200' });
    expect(Object.keys(r!)).toEqual(['day', 'source', 'fingerprint', 'message', 'place', 'version', 'count', 'first_at', 'last_at']);
    const status = (await owner.get('council/status')).body;
    expect(status.faults.find((f: { message: string }) => f.message.startsWith('TypeError'))).toMatchObject({ count: 3, source: 'app' });
    expect((await mod.get('council/status')).status).toBe(403);
  });
  it('a flood cannot fill the table', async () => {
    for (let i = 0; i < 320; i++) await recordFault(t.app.ctx, 'app', { message: `Flut ${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10) % 10]}${'abcdefghij'[Math.floor(i / 100)]}` });
    expect((await t.sql(`select count(*)::int as n from error_reports where source = 'app'`))[0]!.n).toBeLessThanOrEqual(300);
    const c = t.client();
    let stored = 0;
    for (let i = 0; i < 40; i++) stored += (await c.post('faults', { message: 'Flut aaa' })).status === 200 ? 1 : 0;
    expect((await t.sql(`select count from error_reports where message = 'Flut aaa'`))[0]!.count).toBeLessThan(25);
    expect(stored).toBeGreaterThan(0);
  });
});

describe('administration', () => {
  it('finds accounts by group; moderation sees less than administration', async () => {
    const all = (await owner.get('council/accounts')).body;
    expect(all.accounts.length).toBeGreaterThan(10);
    const team = (await owner.get('council/accounts?filter=team')).body.accounts;
    expect(team.every((a: { grants: unknown[] }) => a.grants.length)).toBe(true);
    const seen = (await mod.get('council/accounts?q=SeniorS')).body.accounts[0];
    expect((await mod.get(`council/accounts?id=${seen.id}`)).body.accounts).toEqual([seen]);
    expect(seen.mfa).toBeUndefined();
    expect(JSON.stringify(all)).not.toMatch(/example\.org/);
    expect((await (await t.member('Neugier')).get('council/accounts')).status).toBe(403);
  });
  it('pages through many accounts', async () => {
    await t.sql(`with u as (insert into users (email, email_key, password_hash, adult_confirmed_at, terms_version, terms_accepted_at) select 'm' || g || '@x.example', 'm' || g || '@x.example', 'x', now(), 'x', now() from generate_series(1, 60) g returning id, email) insert into profiles (user_id, nick, nick_key) select id, 'viele' || split_part(split_part(email, '@', 1), 'm', 2), 'viele' || email from u`);
    const p1 = (await owner.get('council/accounts?q=viele')).body;
    const p2 = (await owner.get('council/accounts?q=viele&offset=50')).body;
    expect([p1.accounts.length, p1.more, p2.accounts.length, p2.more]).toEqual([50, true, 10, false]);
  });
  it('shows the course of an account, but never one about oneself', async () => {
    const s = await t.member('CourseS');
    await senior.post(`council/accounts/${s.id}/sanctions`, { action: 'warn', reason: 'Beleidigung im Chat' });
    const h = (await mod.get(`council/accounts/${s.id}/history`)).body;
    expect(h.sanctions).toMatchObject([{ kind: 'warn', by: senior.id }]);
    expect((await mod.get(`council/accounts/${mod.id}/history`)).status).toBe(403);
    // A report against a team member stays invisible to them, also through the back door.
    const r = await t.member('CourseR');
    await r.post('reports', { category: 'other', subjectId: mod.id });
    expect((await senior.get(`council/accounts/${mod.id}/history`)).body.cases).toHaveLength(1);
  });
  it('password link: only for lower roles, works once, never replaces the second factor, tells the person', async () => {
    const u = await t.member('LostPw');
    expect((await senior.post(`council/accounts/${u.id}/password-link`, { reason: 'Passwort vergessen' })).status).toBe(403);
    expect((await owner.post(`council/accounts/${owner.id}/password-link`, { reason: 'Passwort vergessen' })).status).toBe(403);
    const { url } = (await owner.post(`council/accounts/${u.id}/password-link`, { reason: 'Passwort vergessen' })).body;
    const token = url.split('/').at(-1);
    expect((await notices(u))[0]).toMatchObject({ kind: 'security' });
    const c = t.client();
    expect((await c.post('password/reset', { token, password: 'neues-langes-passwort' })).status).toBe(200);
    expect((await c.post('password/reset', { token, password: 'neues-langes-passwort' })).status).toBe(400);
    expect((await c.post('login', { email: 'lostpw@example.org', password: 'neues-langes-passwort' })).status).toBe(200);
    expect((await t.sql(`select outcome, reason from audit_events where action = 'account.password-link' and object_id = $1 and outcome = 'success'`, [u.id]))).toHaveLength(1);
  });
  it('second factor reset ends all sessions and keeps the password', async () => {
    const u = await t.member('LostPhone');
    await t.sql(`update users set totp_enabled_at = now(), totp_secret = 'x' where id = $1`, [u.id]);
    expect((await owner.post(`council/accounts/${u.id}/reset-2fa`, { reason: 'Handy verloren, am Telefon geprüft' })).status).toBe(200);
    expect((await u.get('bootstrap')).status).toBe(401);
    expect((await u.post('login', { email: 'lostphone@example.org', password: PASSWORD })).status).toBe(200);
  });
  it('audit is searchable by person, action and outcome', async () => {
    expect((await owner.get('council/audit?q=password-link')).body.items.every((e: { action: string }) => e.action.includes('password-link'))).toBe(true);
    expect((await owner.get('council/audit?outcome=denied&q=SeniorS')).body.items.length).toBeGreaterThan(0);
    expect((await owner.get(`council/audit?q=${encodeURIComponent("%'; drop table")}`)).body.items).toEqual([]);
  });
  it('order, area and length of rooms are for the administration', async () => {
    const host = await t.team('HostL', 'host', 'r-midnight');
    expect((await host.patch('rooms/r-midnight', { announcement: 'Heute ab 22 Uhr', reason: 'Ankündigung' })).status).toBe(200);
    expect((await host.patch('rooms/r-midnight', { maxLength: 1500, reason: 'Ich brauche Platz' })).status).toBe(403);
    expect((await owner.patch('rooms/r-midnight', { maxLength: 1500, position: 5, category: 'topic', reason: 'Neue Ordnung' })).status).toBe(200);
    expect((await owner.patch('rooms/global', { position: 5, reason: 'Neue Ordnung' })).status).toBe(400);
    expect((await t.sql(`select max_length, position, category from rooms where id = 'r-midnight'`))[0]).toEqual({ max_length: 1500, position: 5, category: 'topic' });
  });
});

describe('first steps', () => {
  it('invitation can be checked beforehand, the welcome appears once', async () => {
    const c = t.client();
    expect((await c.post('invite', { code: 'FALSCH' })).body).toEqual({ valid: false });
    const { code } = await t.invite(1);
    expect((await c.post('invite', { code: code.toLowerCase() })).body).toEqual({ valid: true });
    const n = await t.member('Frisch', { fresh: true });
    expect((await n.get('bootstrap')).body.me.welcome).toBe(true);
    await n.post('welcomed');
    expect((await n.get('bootstrap')).body.me.welcome).toBe(false);
  });
  it('the export contains everything new', async () => {
    const n = await t.member('ExportN');
    const x = (await n.get('export')).body;
    for (const k of ['passkeys', 'mitteilungen', 'anerkennung', 'erinnerungen', 'spiele', 'signalBeitraege']) expect(x).toHaveProperty(k);
  });
});

describe('terms', () => {
  it('a new version asks everybody once, and the answer is recorded', async () => {
    const m = await t.member('BedingungX');
    expect((await m.get('bootstrap')).body.me.termsDue).toBe(false);
    await t.sql(`update users set terms_version = 'alpha-0', terms_accepted_at = now() - interval '1 year' where id = $1`, [m.id]);
    expect((await m.get('bootstrap')).body.me.termsDue).toBe(true);
    expect((await m.post('terms')).status).toBe(200);
    expect((await m.get('bootstrap')).body.me.termsDue).toBe(false);
    expect((await t.sql(`select terms_version, terms_accepted_at > now() - interval '1 minute' as fresh from users where id = $1`, [m.id]))[0]).toEqual({ terms_version: 'alpha-1', fresh: true });
  });
});
