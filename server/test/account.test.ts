import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { totp } from '../src/crypto';
import { housekeeping } from '../src/housekeeping';
import { befriend, Client, PASSWORD, pause, setup, type Harness } from './harness';

let t: Harness;
beforeAll(async () => void (t = await setup({ SMTP_URL: 'smtp://x', MAIL_FROM: 'x@example.org' })));
afterAll(() => t.stop());

describe('registration', () => {
  it('needs an invitation and uses it up', async () => {
    const { code } = await t.invite(1);
    const c = t.client();
    expect((await c.post('register', Client.form('Ohne', undefined))).body.fields.invite).toBeTruthy();
    expect((await c.post('register', Client.form('Falsch', 'AAAA-BBBB-CCCC'))).body.fields.invite).toBeTruthy();
    expect((await c.post('register', Client.form('Erste', code.toLowerCase().replaceAll('-', ' ')))).status).toBe(200);
    expect((await t.client().post('register', Client.form('Zweite', code))).body.fields.invite).toBeTruthy();
  });
  it('does not burn an invitation when the sign-up fails', async () => {
    const { code } = await t.invite(1);
    expect((await t.client().post('register', Client.form('Er_ste', code))).body.fields.nick).toBeTruthy();
    expect((await t.client().post('register', Client.form('Dritte', code))).status).toBe(200);
  });
  it('refuses minors and stores nothing', async () => {
    const { code } = await t.invite();
    const y = new Date().getFullYear() - 17;
    const r = await t.client().post('register', Client.form('Jung', code, { birthDate: `${y}-01-01` }));
    expect([r.status, r.body.error]).toEqual([403, 'under_age']);
    expect(await t.sql("select 1 from users where email_key = 'jung@example.org'")).toHaveLength(0);
  });
  it('refuses weak passwords, impersonation and look-alike nicknames', async () => {
    const { code } = await t.invite();
    const f = async (nick: string, o = {}) => (await t.client().post('register', Client.form(nick, code, o))).body.fields;
    expect((await f('Kurz', { password: '1234567890' })).password).toBeTruthy();
    expect((await f('Аdmin', { email: 'a1@example.org' })).nick).toBeTruthy();
    expect((await f('3rste', { email: 'a2@example.org' })).nick).toBeTruthy();
    expect((await f('Neu', { email: 'ERSTE@example.org' })).email).toBeTruthy();
  });
  it('keeps no birth date, no name and no readable secret', async () => {
    const cols = (await t.sql("select column_name from information_schema.columns where table_name in ('users', 'profiles', 'sessions')")).map((r) => r.column_name).join();
    expect(cols).not.toMatch(/birth|first_name|last_name|(^|,)ip/);
    const [u] = await t.sql("select password_hash from users where email_key = 'erste@example.org'");
    expect(u!.password_hash).toContain('$argon2id$');
  });
  it('assigns one nickname only once under parallel requests', async () => {
    const { code } = await t.invite();
    const all = await Promise.all([1, 2, 3, 4].map((n) => t.client().post('register', Client.form('Rennen', code, { email: `r${n}@example.org` }))));
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
  });
});

describe('sign-in and sessions', () => {
  it('signs in, lists devices and ends another session at once', async () => {
    const a = await t.member('Sitzung');
    const b = t.client();
    expect((await b.post('login', { email: 'SITZUNG@example.org', password: PASSWORD })).status).toBe(200);
    const live = await b.live('global');
    const sessions = (await a.get('sessions')).body;
    expect(sessions).toHaveLength(2);
    await a.del(`sessions/${sessions.find((s: { current: boolean }) => !s.current).id}`);
    await live.until(() => live.closed === 4401);
    expect((await b.get('bootstrap')).status).toBe(401);
    expect((await a.get('bootstrap')).status).toBe(200);
  });
  it('answers unknown address and wrong password alike and locks guessing', async () => {
    await t.member('Ziel');
    const c = t.client();
    const known = await c.post('login', { email: 'ziel@example.org', password: 'falsch-falsch' });
    const unknown = await c.post('login', { email: 'niemand@example.org', password: 'falsch-falsch' });
    expect(known.body).toEqual(unknown.body);
    let last = known;
    for (let i = 0; i < 11; i++) last = await c.post('login', { email: 'ziel@example.org', password: 'falsch-falsch' });
    expect(last.status).toBe(429);
    await t.restart();
    expect((await c.post('login', { email: 'ziel@example.org', password: PASSWORD })).status).toBe(429);
    await t.sql("delete from throttle where key like 'login%'");
  });
  it('refuses requests from other sites', async () => {
    const a = await t.member('Herkunft');
    expect((await a.call('POST', 'messages', { channelId: 'global', clientId: '12345678', text: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await a.call('POST', 'logout', {}, { origin: '' })).status).toBe(403);
    expect(a.cookie).toBeTruthy();
  });
  it('resets a password by mail without revealing accounts', async () => {
    const a = await t.member('Vergessen');
    t.mails.length = 0;
    const yes = await t.client().post('password/forgot', { email: 'vergessen@example.org' });
    const no = await t.client().post('password/forgot', { email: 'gibtsnicht@example.org' });
    expect(yes.body).toEqual(no.body);
    await pause(50);
    await vi.waitFor(() => expect(t.mails).toHaveLength(1), { timeout: 5000 });
    const token = /reset\/([\w-]+)/.exec(t.mails[0]!.text)![1]!;
    expect((await t.client().post('password/reset', { token, password: '1234567890' })).status).toBe(400);
    expect((await t.client().post('password/reset', { token, password: 'neuer-langer-satz' })).status).toBe(200);
    expect((await t.client().post('password/reset', { token, password: 'noch-ein-langer-satz' })).status).toBe(400);
    expect((await a.get('bootstrap')).status).toBe(401);
    expect((await t.client().post('login', { email: 'vergessen@example.org', password: 'neuer-langer-satz' })).status).toBe(200);
  });
  it('confirms an e-mail address once', async () => {
    t.mails.length = 0;
    const a = await t.member('Postfach');
    const token = /verify\/([\w-]+)/.exec(t.mails.at(-1)!.text)![1]!;
    expect((await t.client().post('verify', { token })).status).toBe(200);
    expect((await t.client().post('verify', { token })).status).toBe(400);
    expect((await a.get('bootstrap')).body.me.emailVerified).toBe(true);
  });
  it('protects an account with a second factor and single-use codes', async () => {
    const a = await t.member('Faktor');
    expect((await a.post('2fa/start', { password: 'falsch' })).status).toBe(403);
    const { secret } = (await a.post('2fa/start', { password: PASSWORD })).body;
    const step = Math.floor(Date.now() / 30_000);
    const { recovery } = (await a.post('2fa/enable', { code: totp(secret, step) })).body;
    expect(recovery).toHaveLength(8);
    const login = (code?: string) => t.client().post('login', { email: 'faktor@example.org', password: PASSWORD, code });
    expect((await login()).body.error).toBe('code_required');
    expect((await login(totp(secret, step))).body.error).toBe('wrong_code');
    expect((await login(totp(secret, step + 1))).status).toBe(200);
    expect((await login(recovery[0])).status).toBe(200);
    expect((await login(recovery[0])).body.error).toBe('wrong_code');
    const [u] = await t.sql('select totp_secret from users where id = $1', [a.id]);
    expect(u!.totp_secret).not.toContain(secret);
  });
});

describe('team rights need the second factor', () => {
  it('withholds Council access from a session without it', async () => {
    const s = await setup({ REQUIRE_TEAM_MFA: 'true' });
    const mod = await s.team('Waechter', 'moderator');
    await s.sql('update sessions set mfa = false where user_id = $1', [mod.id]);
    const r = await mod.get('council/cases');
    expect([r.status, r.body.error]).toEqual([403, 'mfa_required']);
    expect((await mod.get('bootstrap')).body.me.mfaNeeded).toBe(true);
    await s.sql('update sessions set mfa = true where user_id = $1', [mod.id]);
    expect((await mod.get('council/cases')).status).toBe(200);
    await s.stop();
  });
});

describe('profile and privacy settings', () => {
  it('hides presence, invisible status and hidden interests from others', async () => {
    const a = await t.member('Sichtbar');
    const b = await t.member('Schaut');
    const live = await a.live('global');
    const seen = async () => (await b.get(`people/${a.id}`)).body;
    expect((await seen()).presence).toBe('online');
    await a.patch('prefs', { showPresence: false });
    expect((await seen()).presence).toBe('offline');
    await a.patch('prefs', { showPresence: true });
    await a.patch('profile', { presence: 'invisible' });
    expect((await seen()).presence).toBe('offline');
    expect((await a.get('bootstrap')).body.profile.presence).toBe('invisible');
    await a.patch('profile', { presence: 'open', interestsVisible: false });
    expect(await seen()).toMatchObject({ presence: 'open', interests: [] });
    live.close();
    await vi.waitFor(async () => expect((await seen()).presence).toBe('offline'), { timeout: 5000 });
    expect(JSON.stringify(await seen())).not.toMatch(/example\.org|prefs|email/);
  });
  it('limits nickname changes and refuses taken names', async () => {
    const a = await t.member('Wechsel');
    expect((await a.patch('profile', { nick: 'S1chtbar' })).status).toBe(400);
    expect((await a.patch('profile', { nick: 'Wechsel.Neu' })).status).toBe(200);
    expect((await a.patch('profile', { nick: 'Wechsel.Drei' })).body.error).toBe('nick_cooldown');
    expect((await a.patch('profile', { title: 'founder' })).status).toBe(403);
  });
});

describe('export and deletion', () => {
  it('exports own data only', async () => {
    const a = await t.member('Export');
    const b = await t.member('Andere');
    const conv = await befriend(a, b);
    await a.say(`dm:${conv}`, 'von mir');
    await b.say(`dm:${conv}`, 'von der anderen');
    const text = JSON.stringify((await a.get('export')).body);
    expect(text).toContain('von mir');
    expect(text).not.toContain('von der anderen');
    expect(text).not.toMatch(/argon2|token/);
  });
  it('waits, can be undone, then erases everywhere and survives an old backup', async () => {
    const a = await t.member('Abschied');
    const b = await t.member('Bleibt');
    const msg = (await a.say('global', 'Das soll weg')).body;
    await b.say('global', 'Antwort darauf', { replyToId: msg.id });
    expect((await a.post('account/delete', { password: 'falsch' })).status).toBe(403);
    expect((await a.post('account/delete', { password: PASSWORD })).status).toBe(200);
    expect((await t.client().get('bootstrap')).status).toBe(401);
    const again = t.client();
    await again.post('login', { email: 'abschied@example.org', password: PASSWORD });
    expect((await again.get('bootstrap')).body.locked).toBe(true);
    expect((await again.say('global', 'geht nicht')).status).toBe(403);
    await again.post('account/keep');
    expect((await again.get('bootstrap')).body.locked).toBe(false);
    await again.post('account/delete', { password: PASSWORD });
    await housekeeping(t.app.ctx);
    expect((await t.sql('select status from users where id = $1', [a.id]))[0]!.status).toBe('deletion_pending');
    await t.sql("update users set deletion_at = now() - interval '1 minute' where id = $1", [a.id]);
    await housekeeping(t.app.ctx);
    const [u] = await t.sql('select * from users where id = $1', [a.id]);
    expect(u).toMatchObject({ status: 'deleted', email: null, password_hash: null });
    const page = JSON.stringify((await b.get('channels/global/messages')).body);
    expect(page).not.toMatch(/Das soll weg|Abschied/);
    expect(page).toContain('Nachricht gelöscht');
    // An older backup comes back: the deletion list outside the database is applied again.
    await t.sql(`update users set status = 'active', email = 'abschied@example.org', email_key = 'abschied@example.org', password_hash = 'x', adult_confirmed_at = now() where id = $1`, [a.id]);
    const { reapplyErasures } = await import('../src/privacy');
    expect(await reapplyErasures(t.app.ctx)).toBe(1);
    expect((await t.sql('select status from users where id = $1', [a.id]))[0]!.status).toBe('deleted');
  });
  it('does not let a suspended person start over by deleting the account', async () => {
    const a = await t.member('Gesperrt');
    await t.sql("insert into sanctions (user_id, kind, reason) values ($1, 'suspend', 'Schwerer Verstoß')", [a.id]);
    expect((await a.post('account/delete', { password: PASSWORD })).status).toBe(200);
    await t.sql("update users set deletion_at = now() - interval '1 minute' where id = $1", [a.id]);
    await housekeeping(t.app.ctx);
    const r = await t.client().post('register', Client.form('Neustart', (await t.invite()).code, { email: 'gesperrt@example.org' }));
    expect(r.body.error).toBe('barred');
    expect(JSON.stringify(await t.sql("select encode(email_mac, 'escape') as e from barred_identities"))).not.toContain('gesperrt');
  });
});
