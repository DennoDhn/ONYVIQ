import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { instant, localLabel } from '../../src/domain/launch';
import { holdWaiting, tick } from '../src/launch';
import { Client, setup, type Harness } from './harness';

let t: Harness;
let owner: Client;
const why = { reason: 'Test der Startsteuerung' };
const LEGAL = { IMPRINT_URL: 'https://example.org/impressum', PRIVACY_URL: 'https://example.org/datenschutz', TERMS_URL: 'https://example.org/bedingungen', PREREGISTRATION_APPROVED: true, PUBLIC_RELEASE_APPROVED: true, FEATURE_NEWSLETTER: 'true' } as unknown as Record<string, string>;
const confirm = async (id: string, on = true) => expect((await owner.put(`council/launch/checks/${id}`, { on, ...why })).status).toBe(200);
const set = (patch: object) => owner.put('council/launch', { ...patch, ...why });
const guest = async (nick: string, over: object = {}) => {
  const c = t.client();
  const r = await c.post('register', Client.form(nick, undefined, over as Record<string, unknown>));
  if (r.status === 200) c.id = (await c.get('bootstrap')).body.me.id;
  return Object.assign(c, { answer: r });
};
const lastTo = (nick: string, kind: string) => t.mails.filter((m) => m.to === `${nick.toLowerCase()}@example.org` && m.kind === kind).at(-1);
const verify = async (nick: string) => expect((await t.client().post('verify', { token: /verify\/([\w-]+)/.exec(lastTo(nick, 'prelaunch-verify')!.text)![1] })).status).toBe(200);

beforeAll(async () => {
  t = await setup({ SMTP_URL: 'smtp://x', MAIL_FROM: 'x@example.org', MAIL_DAILY_LIMIT: '0' });
  owner = await t.team('Leitung', 'owner');
});
afterAll(() => t.stop());

describe('before anything is released', () => {
  it('starts in the closed alpha: nothing public, no way around an invitation', async () => {
    const f = (await t.client().get('config')).body.launch;
    expect(f).toMatchObject({ mode: 'alpha', registration: 'closed', maintenance: null, startsAt: '2026-12-28' });
    expect((await guest('Frueh')).answer.body.fields.invite).toBeTruthy();
  });
  it('shows the page without requirements, but never the form', async () => {
    expect((await set({ mode: 'prelaunch' })).status).toBe(200);
    const r = await set({ registration: true });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('Impressum');
    expect(r.body.message).toContain('Rechtliche Freigabe');
    expect((await t.client().get('config')).body.launch).toMatchObject({ mode: 'prelaunch', registration: 'closed' });
  });
  it('ignores a switch in the database while the configuration does not agree', async () => {
    await t.sql(`update settings set value = value || '{"registration": true, "mode": "open"}' where key = 'launch'`);
    await t.restart();
    expect((await t.client().get('config')).body.launch.registration).toBe('closed');
    expect((await guest('Umweg')).answer.status).not.toBe(200);
    await t.sql(`update settings set value = value || '{"registration": false, "mode": "prelaunch"}' where key = 'launch'`);
    await t.restart(LEGAL);
  });
  it('is changed by the owner only, and everything is written down', async () => {
    const m = await t.member('Neugier');
    expect((await m.get('council/launch')).status).toBe(403);
    expect((await m.put('council/launch', { mode: 'open', ...why })).status).toBe(403);
    const analyst = await t.team('Zahlen', 'analyst');
    expect((await analyst.get('council/launch')).body.manage).toBe(false);
    expect((await analyst.put('council/launch', { registration: true, ...why })).status).toBe(403);
    expect((await t.sql(`select 1 from audit_events where object_type = 'launch' and outcome = 'denied'`)).length).toBeGreaterThan(1);
  });
});

describe('public pre-registration', () => {
  it('opens once every requirement is met', async () => {
    expect((await set({ registration: true })).body.message).toContain('Bestätigungsmail');
    await confirm('mail-test');
    expect((await set({ registration: true })).status).toBe(200);
    expect((await t.client().get('config')).body.launch).toMatchObject({ registration: 'open', founding: true });
  });
  it('creates a waiting account that cannot see, write or receive anything in the community', async () => {
    const c = await guest('Warten', { region: { country: 'DE', region: 'DE-SH' }, newsletter: true });
    expect(c.answer.status).toBe(200);
    const b = (await c.get('bootstrap')).body;
    expect(b).toMatchObject({ locked: true, gate: 'waiting', waiting: { founding: true } });
    expect(b.rooms).toBeUndefined();
    expect(b.people).toBeUndefined();
    for (const [m, p, body] of [['GET', 'channels/global/messages'], ['GET', 'people?q=Neu'], ['GET', 'events'], ['GET', 'dashboard'], ['GET', 'notices'], ['GET', 'rooms/activity'], ['GET', 'communities'], ['GET', 'recognition'], ['PUT', 'look', {}], ['GET', 'modbot'], ['GET', 'council/launch'], ['POST', 'reports', {}]] as [string, string, object?][]) {
      const r = await c.call(m, p, body);
      expect([p, r.status, r.body.error]).toEqual([p, 403, 'locked']);
    }
    expect((await c.say('global', 'Hallo?')).status).toBe(403);
    await expect(c.live()).rejects.toThrow();
    const m = await t.member('Drinnen');
    expect((await m.get('people?q=Warten')).body).toEqual([]);
    expect((await m.get(`people/${c.id}`)).status).toBe(404);
    expect((await m.post('conversations', { peerId: c.id, note: 'Hallo!' })).status).toBe(404);
  });
  it('lets the waiting manage their own things', async () => {
    const c = t.client();
    await c.post('login', { email: 'warten@example.org', password: 'kupfer-regen-tasse' });
    expect((await c.get('region')).body.region).toMatchObject({ country: 'DE', region: 'DE-SH' });
    expect((await c.put('region', { country: 'AT' })).status).toBe(200);
    expect((await c.get('newsletter')).body).toMatchObject({ status: 'pending', topics: ['news'] });
    expect((await c.patch('profile', { interests: ['talk'] })).status).toBe(200);
    expect((await c.get('sessions')).status).toBe(200);
    expect((await c.get('export')).body.konto.gruendungskampagne).toBe('campaign');
    expect((await c.post('verify/send')).status).toBe(200);
    expect(lastTo('Warten', 'prelaunch-verify')!.text).toContain('28. Dezember 2026');
  });
  it('confirms the address once and tells what comes next', async () => {
    await verify('Warten');
    expect(lastTo('Warten', 'prelaunch-confirmed')!.text).toContain('Gründungsmitglied');
    expect((await t.sql(`select waiting_since from users where email_key = 'warten@example.org'`))[0]!.waiting_since).toBeTruthy();
    expect(t.mails.filter((m) => m.kind === 'prelaunch-confirmed')).toHaveLength(1);
  });
  it('keeps invitations, testers and the team as they were', async () => {
    const m = await t.member('Eingeladen');
    expect((await m.get('bootstrap')).body.locked).toBe(false);
    expect((await owner.get('bootstrap')).body.locked).toBe(false);
    expect((await m.get('channels/global/messages')).status).toBe(200);
    expect((await t.sql(`select founding from users where id = $1`, [m.id]))[0]!.founding).toBeNull();
  });
  it('refuses minors, programs and wrong regions', async () => {
    expect((await guest('Jung', { birthDate: `${new Date().getFullYear() - 17}-01-01` })).answer.body.error).toBe('under_age');
    expect((await guest('Automat', { homepage: 'https://example.org' })).answer.status).toBe(400);
    expect((await guest('Woanders', { region: { country: 'QQ' } })).answer.body.fields.country).toBeTruthy();
    expect(await t.sql(`select 1 from users where email_key in ('jung@example.org', 'automat@example.org', 'woanders@example.org')`)).toHaveLength(0);
  });
  it('holds the limits, also when many register at once', async () => {
    const n = (await t.sql('select count(*)::int as n from users where preregistered_at is not null'))[0]!.n as number;
    await set({ limitTotal: n + 2 });
    const all = await Promise.all(['Eins', 'Zwei', 'Drei', 'Vier', 'Fuenf'].map((x) => guest(`Platz${x}`)));
    expect(all.filter((x) => x.answer.status === 200)).toHaveLength(2);
    expect(all.find((x) => x.answer.status !== 200)!.answer.body.error).toBe('registration_full');
    await tick(t.ctx);
    expect((await t.client().get('config')).body.launch.registration).toBe('full');
    await set({ limitTotal: 0, limitDay: n + 2 });
    expect((await t.client().get('config')).body.launch.registration).toBe('tomorrow');
    await set({ limitDay: 0 });
    expect((await t.client().get('config')).body.launch.registration).toBe('open');
  });
  it('derives the limit of a day from the mail plan', async () => {
    t.ctx.cfg.MAIL_DAILY_LIMIT = 100;
    expect(t.ctx.launch.dayLimit).toBe(30);
    t.ctx.cfg.MAIL_DAILY_LIMIT = 0;
    expect(t.ctx.launch.dayLimit).toBe(0);
  });
  it('counts only who registers within the campaign', async () => {
    await set({ campaignFrom: '2026-01-01T00:00', campaignTo: '2026-01-02T00:00' });
    const c = await guest('Spaeter');
    expect((await c.get('bootstrap')).body.waiting.founding).toBe(false);
    expect((await set({ campaignFrom: '2026-02-01T00:00', campaignTo: '2026-01-02T00:00' })).body.fields.campaignTo).toBeTruthy();
    expect((await set({ campaignFrom: '2026-02-30T99:00' })).body.fields.campaignFrom).toBeTruthy();
    await set({ campaignFrom: '', campaignTo: '' });
  });
});

describe('maintenance', () => {
  it('sends everybody out except the team, at once', async () => {
    const m = await t.member('Mitglied');
    const live = await m.live('global');
    expect((await set({ maintenance: true })).status).toBe(400);
    await set({ maintenance: true, maintenanceText: 'Wir spielen eine neue Version ein.' });
    await live.until(() => live.closed !== null);
    expect(live.closed).toBe(4403);
    expect((await m.get('bootstrap')).body).toMatchObject({ locked: true, gate: 'maintenance' });
    expect((await m.get('channels/global/messages')).status).toBe(403);
    expect((await owner.get('channels/global/messages')).status).toBe(200);
    expect((await guest('Wartung')).answer.status).not.toBe(200);
    expect((await t.client().get('config')).body.launch.maintenance).toContain('neue Version');
    await set({ maintenance: false });
    expect((await m.get('channels/global/messages')).status).toBe(200);
  });
});

describe('opening the community', () => {
  it('is no matter of the date, and refused while something is missing', async () => {
    await set({ startsAt: '2026-01-01' });
    await tick(t.ctx);
    const c = t.client();
    await c.post('login', { email: 'warten@example.org', password: 'kupfer-regen-tasse' });
    expect((await c.get('bootstrap')).body.gate).toBe('waiting');
    const r = await set({ mode: 'open' });
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('Moderation ist besetzt');
    expect((await owner.post('council/launch/release', { n: 5, ...why })).status).toBe(409);
    for (const id of ['team-ready', 'backup-restored', 'live-tested']) await confirm(id);
  });
  it('lets a first group in, the first ones first, and only with a confirmed address', async () => {
    await guest('Zweiter');
    await verify('Zweiter');
    const r = await owner.post('council/launch/release', { n: 1, ...why });
    expect(r.body.released).toBe(1);
    const c = t.client();
    await c.post('login', { email: 'warten@example.org', password: 'kupfer-regen-tasse' });
    expect((await c.get('bootstrap')).body.locked).toBe(false);
    expect((await c.say('global', 'Endlich drin')).status).toBe(200);
    expect(lastTo('Warten', 'community-start')).toBeTruthy();
    expect(lastTo('Zweiter', 'community-start')).toBeUndefined();
    // The rewards belong to the official start.
    expect(await t.sql(`select 1 from user_awards where award_id = 'founding-member'`)).toHaveLength(0);
  });
  it('opens for all who confirmed, writes to each once and gives the rewards once', async () => {
    await set({ rewardsAt: '2099-01-01T00:00' });
    expect((await set({ mode: 'open' })).status).toBe(200);
    expect(lastTo('Zweiter', 'community-start')).toBeTruthy();
    expect(await t.sql(`select 1 from user_awards where award_id = 'founding-member'`)).toHaveLength(0);
    expect((await t.sql(`select count(*)::int as n from users where waiting_since is not null and email_verified_at is null`))[0]!.n).toBeGreaterThan(0);
    await set({ rewardsAt: '' });
    await Promise.all([tick(t.ctx), tick(t.ctx)]);
    await t.restart();
    await tick(t.ctx);
    const held = await t.sql(`select p.nick, count(*)::int as n from user_awards a join profiles p on p.user_id = a.user_id where award_id like 'founding%' group by 1 order by 1`);
    expect(held).toEqual([{ nick: 'Warten', n: 2 }, { nick: 'Zweiter', n: 2 }]);
    expect(t.mails.filter((m) => m.kind === 'community-start')).toHaveLength(2);
    expect((await t.sql(`select count(*)::int as n from notices where text like 'Du gehörst zu den Gründungsmitgliedern%'`))[0]!.n).toBe(2);
  });
  it('lets later confirmations in right away', async () => {
    const c = t.client();
    const [u] = await t.sql(`select email from users where waiting_since is not null and founding = 'campaign' limit 1`);
    const nick = (u!.email as string).split('@')[0]!;
    await c.post('login', { email: u!.email, password: 'kupfer-regen-tasse' });
    await verify(nick);
    expect((await c.get('bootstrap')).body.locked).toBe(false);
    await tick(t.ctx);
    expect((await c.get('recognition')).body.awards.filter((a: { id: string; at?: number }) => a.id.startsWith('founding') && a.at)).toHaveLength(2);
  });
  it('gives frame and colour to founding members only, and no rights', async () => {
    const c = t.client();
    await c.post('login', { email: 'warten@example.org', password: 'kupfer-regen-tasse' });
    const look = { frame: 'gruendung', tint: 'morgenlicht', title: 'founding-member', badges: ['founding-seal'] };
    expect((await c.put('look', look)).body.look).toMatchObject(look);
    const m = await t.member('Ohne');
    expect((await m.put('look', look)).body.look).toEqual({});
    const b = (await c.get('bootstrap')).body;
    expect(b.me.grants).toEqual([]);
    expect(b.council).toBe(false);
    expect((await owner.post(`council/accounts/${m.id}/recognition`, { title: 'founding-member', reason: 'Bitte einfach so' })).status).not.toBe(200);
  });
  it('leaves earlier accounts to the operator, and does not return what was taken back', async () => {
    const m = await t.member('Alttester');
    await tick(t.ctx);
    expect(await t.sql(`select 1 from user_awards where user_id = $1 and award_id = 'founding-member'`, [m.id])).toHaveLength(0);
    expect((await owner.put(`council/launch/founders/${m.id}`, { on: true, ...why })).status).toBe(200);
    // The address of an account from before is not confirmed by itself.
    await t.sql('update users set email_verified_at = now() where id = $1', [m.id]);
    await tick(t.ctx);
    expect(await t.sql(`select 1 from user_awards where user_id = $1 and award_id like 'founding%'`, [m.id])).toHaveLength(2);
    expect((await owner.post(`council/accounts/${m.id}/recognition/correct`, { award: 'founding-member', reason: 'Doppeltes Konto der Person' })).status).toBe(200);
    await tick(t.ctx);
    expect(await t.sql(`select 1 from user_awards where user_id = $1 and award_id = 'founding-member'`, [m.id])).toHaveLength(0);
    expect((await owner.put(`council/launch/founders/${m.id}`, { on: false, ...why })).status).toBe(400);
  });
  it('shows figures without small groups', async () => {
    const f = (await owner.get('council/launch')).body.figures;
    expect(f.registered).toBeGreaterThan(4);
    expect(f.confirmed).toBe(3);
    expect(f.granted).toBe(4);
    expect(f.regions.items).toEqual([]);
  });
});

describe('going back to a version without waiting accounts', () => {
  it('holds them by a suspension and lifts it at the next start', async () => {
    await set({ mode: 'prelaunch' });
    const c = await guest('Rueckfall');
    expect(await holdWaiting(t.ctx.db)).toBeGreaterThan(0);
    expect(await holdWaiting(t.ctx.db)).toBe(0);
    expect((await c.get('bootstrap')).body.me.suspended).toBe(true);
    await t.restart();
    expect((await c.get('bootstrap')).body).toMatchObject({ gate: 'waiting', me: { suspended: false } });
  });
});

describe('German time', () => {
  it('reads dates as Berlin, in winter and summer', () => {
    expect(new Date(instant('2026-12-28')!).toISOString()).toBe('2026-12-27T23:00:00.000Z');
    expect(new Date(instant('2026-07-01T18:30')!).toISOString()).toBe('2026-07-01T16:30:00.000Z');
    expect(localLabel('2026-12-28')).toBe('Montag, 28. Dezember 2026');
    expect(localLabel('2026-12-28T18:00')).toBe('Montag, 28. Dezember 2026, 18:00 Uhr');
    expect(instant('')).toBeNull();
  });
});
