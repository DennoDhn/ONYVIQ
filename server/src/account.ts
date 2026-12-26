import { quietNow } from '../../src/domain/quiet';
import { isUnderAge, isWeakPassword, validateEmail, PASSWORD_MAX, PASSWORD_MIN, UNDER_AGE_MESSAGE, validateAccount, type AccountInput } from '../../src/domain/registration';
import { sanitizePrefs } from '../../src/domain/prefs';
import { nickKey, normalizeInput, validateNick } from '../../src/domain/text';
import type { Id, Interest, PresenceState, TitleId, UserPreferences } from '../../src/domain/types';
import { canSomewhere } from '../../src/domain/permissions';
import { survey } from './access';
import * as areas from './areas';
import { listRooms } from './rooms';
import { openCaseCount } from './council';
import { base32, burnPassword, codeHash, hashPassword, matchTotp, newToken, readableCode, sha256, verifyPassword } from './crypto';
import type { Ctx } from './ctx';
import { isUniqueViolation, type Q, type Row } from './db';
import { upcoming } from './events';
import { listConversations, pushConversation } from './direct';
import { AppError, conflict, forbidden, invalid, notFound } from './errors';
import { storeRegion } from './personal';
import { order } from './newsletter';
import { admit, confirmed, markWaiting } from './launch';
import { localLabel } from '../../src/domain/launch';
import { checkRegion, type UserRegion } from '../../src/domain/regions';
import { templates } from './mailTemplates';
import { mailMac } from './outbox';
import { note, ring, unseen } from './notices';
import { createSession, type Me } from './session';
import { clearThrottle, throttle } from './throttle';
import { randomBytes, randomInt } from 'node:crypto';

/** Tells a person before they fill in the whole form that a code no longer works. */
export async function checkInvite(c: Ctx, code: string, ip: string): Promise<{ valid: boolean }> {
  await throttle(c.db, `invite:${c.keys.pseudonym('ip', ip).toString('base64url')}`, 20, 3600);
  return { valid: !!(await c.db.one('select 1 from invites where code_hash = $1 and revoked_at is null and expires_at > now() and uses < max_uses', [codeHash(code)])) };
}

export const emailKey = (email: string) => email.trim().toLowerCase().normalize('NFKC');

/* ----------------------------------------------------------- registration */

export interface RegisterInput extends AccountInput {
  invite?: string;
  interests: Interest[];
  region?: UserRegion;
  /** Orders the newsletter as well. It starts only after its own confirmation. */
  newsletter?: boolean;
  /** Not visible to people. Whoever fills it in is a program. */
  homepage?: string;
}

export async function register(c: Ctx, input: RegisterInput, ip: string, ua?: string): Promise<string> {
  // A code opens the community as before. Without one the public pre-registration applies, if it is open.
  const code = c.cfg.REGISTRATION === 'invite' ? input.invite?.trim() : undefined;
  const waits = !code && c.cfg.REGISTRATION !== 'open' && c.launch.registrationOpen();
  if (c.cfg.REGISTRATION === 'closed' && !waits) throw forbidden('Neue Konten sind gerade nicht möglich.', 'registration_closed');
  if (input.homepage) throw invalid('Bitte prüfe deine Angaben.');
  const ipKey = c.keys.pseudonym('ip', ip).toString('base64url');
  await throttle(c.db, `register:${ipKey}`, 20, 3600);
  // Under 18: a clear refusal, nothing is stored.
  if (isUnderAge(input)) throw new AppError(403, 'under_age', UNDER_AGE_MESSAGE, { fields: { birthDate: UNDER_AGE_MESSAGE } });
  const fields: Record<string, string> = { ...validateAccount(input) };
  if (c.cfg.REGISTRATION === 'invite' && !code && !waits) fields.invite = 'Bitte gib deinen Einladungscode ein.';
  if (input.region) Object.assign(fields, checkRegion(input.region));
  if (Object.keys(fields).length) throw invalid('Bitte prüfe deine Angaben.', { fields });
  const key = emailKey(input.email);
  if (await c.db.one('select 1 from barred_identities where email_mac = $1 and expires_at > now()', [c.keys.pseudonym('email', key)])) throw forbidden('Eine Registrierung ist nicht möglich.', 'barred');
  const passwordHash = await hashPassword(input.password);
  const nick = input.nick.trim();
  try {
    const { token, userId } = await c.db.tx(async (q) => {
      if (waits) await admit(c, q);
      if (code) {
        const used = await q.run('update invites set uses = uses + 1 where code_hash = $1 and revoked_at is null and expires_at > now() and uses < max_uses', [codeHash(code)]);
        if (!used) throw invalid('Der Einladungscode ist ungültig oder verbraucht.', { fields: { invite: 'Der Einladungscode ist ungültig oder verbraucht.' } });
      }
      const id = await insertAccount(q, { email: input.email.trim(), key, passwordHash, nick, interests: input.interests, terms: c.cfg.TERMS_VERSION });
      if (waits) await markWaiting(c, q, id);
      if (input.region) await storeRegion(q, id, input.region);
      return { token: await createSession(q, id, ua, false), userId: id };
    });
    await sendVerification(c, userId, input.email.trim());
    if (waits) void c.launch.refresh();
    if (input.newsletter) await order(c, { id: userId, row: { email: input.email.trim() } }, ['news'], 'preregistration').catch((e: Error) => c.log.warn({ err: e.message }, 'newsletter not ordered'));
    return token;
  } catch (e) {
    if (isUniqueViolation(e, 'users_email_key_key')) throw invalid('Mit dieser E-Mail-Adresse gibt es schon ein Konto.', { fields: { email: 'Mit dieser E-Mail-Adresse gibt es schon ein Konto.' } });
    if (isUniqueViolation(e, 'profiles_nick_key_key')) throw invalid('Dieser Nickname ist vergeben.', { fields: { nick: 'Dieser oder ein sehr ähnlicher Nickname ist schon vergeben.' } });
    throw e;
  }
}

export async function insertAccount(q: Q, a: { email: string; key: string; passwordHash: string; nick: string; interests: Interest[]; terms: string }): Promise<Id> {
  const u = (await q.one('insert into users (email, email_key, password_hash, adult_confirmed_at, terms_version, terms_accepted_at) values ($1, $2, $3, now(), $4, now()) returning id', [a.email, a.key, a.passwordHash, a.terms]))!;
  await q.run('insert into profiles (user_id, nick, nick_key, interests, hue) values ($1, $2, $3, $4, $5)', [u.id, a.nick, nickKey(a.nick), a.interests, randomInt(360)]);
  await q.run(`insert into user_awards (user_id, award_id) select p.user_id, a.id from profiles p join awards a on a.id = any(p.titles) where p.user_id = $1`, [u.id]);
  await q.run(`insert into room_favorites (user_id, room_id) select $1, id from rooms where id = 'r-stammtisch'`, [u.id]);
  return u.id;
}

export async function nickAvailable(c: Ctx, nick: string, selfId?: Id): Promise<{ available: boolean; message?: string }> {
  const issue = validateNick(nick);
  if (issue) return { available: false, message: issue };
  const taken = await c.db.one('select user_id from profiles where nick_key = $1', [nickKey(nick.trim())]);
  return taken && taken.user_id !== selfId ? { available: false, message: 'Dieser oder ein sehr ähnlicher Nickname ist schon vergeben.' } : { available: true };
}

/* ------------------------------------------------------------ mail tokens */

export async function mailToken(q: Q, userId: Id, purpose: 'verify' | 'reset' | 'email', hours: number, value?: string) {
  const token = newToken();
  await q.run('delete from email_tokens where user_id = $1 and purpose = $2', [userId, purpose]);
  await q.run('insert into email_tokens (token_hash, user_id, purpose, expires_at, value) values ($1, $2, $3, now() + make_interval(hours => $4), $5)', [sha256(token), userId, purpose, hours, value ?? null]);
  return token;
}
/** One key per link: asking again gives a new link and so a new mail, repeating the same one does not. */
export const tokenKey = (token: string) => `token:${sha256(token).toString('base64url').slice(0, 32)}`;

export async function sendVerification(c: Ctx, userId: Id, email: string) {
  if (!c.mail.enabled) return;
  await throttle(c.db, `verify:${userId}`, 5, 86_400);
  const token = await mailToken(c.db, userId, 'verify', 48);
  const url = `${c.cfg.APP_ORIGIN}/#/verify/${token}`;
  const waits = !!(await c.db.one('select 1 from users where id = $1 and waiting_since is not null', [userId]));
  await c.mail.post({ key: tokenKey(token), kind: waits ? 'prelaunch-verify' : 'verify', to: email, userId, hours: 48, content: waits ? templates.prelaunchVerify(url, localLabel(c.launch.state.startsAt)) : templates.verify(url) });
}

/** Tells the owner of an account by mail as well: whoever took over a session cannot remove that. */
export async function securityMail(c: Ctx, userId: Id, what: string) {
  const u = await c.db.one('select email from users where id = $1 and email is not null', [userId]);
  if (u) await c.mail.post({ key: `security:${userId}:${Date.now()}`, kind: 'security', to: u.email, userId, content: templates.security(what, c.cfg.APP_ORIGIN) });
}

const takeToken = (q: Q, token: string, purpose: string) =>
  q.one('update email_tokens set used_at = now() where token_hash = $1 and purpose = $2 and used_at is null and expires_at > now() returning user_id', [sha256(token), purpose]);

export async function verifyEmail(c: Ctx, token: string) {
  const r = await takeToken(c.db, token, 'verify');
  if (!r) throw invalid('Dieser Link ist abgelaufen oder wurde schon benutzt.');
  await c.db.run('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [r.user_id]);
  await confirmed(c, r.user_id);
  c.hub.toUser(r.user_id, { t: 'me' });
}

/** Always answers the same, whether or not the address is known. */
export async function requestReset(c: Ctx, email: string, ip: string) {
  await throttle(c.db, `reset-ip:${c.keys.pseudonym('ip', ip).toString('base64url')}`, 20, 3600);
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet. Bitte wende dich an das Team.');
  const key = emailKey(email);
  await throttle(c.db, `reset:${c.keys.pseudonym('email', key).toString('base64url')}`, 3, 3600);
  const u = await c.db.one(`select id, email from users where email_key = $1 and status <> 'deleted'`, [key]);
  if (!u) return;
  const token = await mailToken(c.db, u.id, 'reset', 1);
  // Not awaited: the time an answer takes must not tell whether the address is known.
  void c.mail.post({ key: tokenKey(token), kind: 'reset', to: u.email, userId: u.id, hours: 1, content: templates.reset(`${c.cfg.APP_ORIGIN}/#/reset/${token}`) });
}

/* ------------------------------------------------------ change of address */

/** The new address counts only after it was confirmed from its own inbox. The old one is told right away. */
export async function requestEmailChange(c: Ctx, me: Me, input: { password: string; email: string }): Promise<{ sent: true }> {
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet. Bitte wende dich an das Team.');
  await confirmPassword(c, me, input.password);
  const email = input.email.trim();
  const key = emailKey(email);
  const bad = validateEmail(email);
  if (bad) throw invalid(bad, { fields: { email: bad } });
  if (key === me.row.email_key) throw invalid('Das ist schon deine Adresse.', { fields: { email: 'Das ist schon deine Adresse.' } });
  await throttle(c.db, `email-change:${me.id}`, 3, 86_400, 'Heute sind keine weiteren Änderungen möglich.');
  const token = newToken();
  const taken = await c.db.one('select 1 from users where email_key = $1', [key]);
  const barred = await c.db.one('select 1 from barred_identities where email_mac = $1 and expires_at > now()', [c.keys.pseudonym('email', key)]);
  // Never tells whether somebody else uses the address: the answer is the same, only no mail arrives.
  if (!taken && !barred) {
    const link = await mailToken(c.db, me.id, 'email', 24, email);
    await c.mail.post({ key: tokenKey(link), kind: 'email-confirm', to: email, userId: me.id, hours: 24, content: templates.emailConfirm(`${c.cfg.APP_ORIGIN}/#/email/${link}`) });
  }
  await c.mail.post({ key: `email-requested:${tokenKey(token)}`, kind: 'email-requested', to: me.row.email, userId: me.id, content: templates.emailRequested(c.cfg.APP_ORIGIN) });
  return { sent: true };
}

export async function confirmEmailChange(c: Ctx, token: string) {
  const gone = () => invalid('Dieser Link ist abgelaufen oder wurde schon benutzt.');
  const done = await c.db
    .tx(async (q) => {
      const t = await q.one(`update email_tokens set used_at = now() where token_hash = $1 and purpose = 'email' and used_at is null and expires_at > now() returning user_id, value`, [sha256(token)]);
      if (!t?.value) throw gone();
      const old = (await q.one(`select email from users where id = $1 and status <> 'deleted' for update`, [t.user_id]))?.email as string | undefined;
      if (!old) throw gone();
      await q.run('update users set email = $2, email_key = $3, email_verified_at = now() where id = $1', [t.user_id, t.value, emailKey(t.value)]);
      // Links sent to the old address end here.
      await q.run('delete from email_tokens where user_id = $1', [t.user_id]);
      await note(q, t.user_id, { kind: 'security', text: 'Deine E-Mail-Adresse wurde geändert. Das warst nicht du? Ändere sofort dein Passwort.', url: '/profile' });
      // The newsletter was agreed to for the old address. It does not move along.
      await q.run('delete from newsletter_subscribers where user_id = $1', [t.user_id]);
      return { userId: t.user_id as Id, old };
    })
    .catch((e: unknown) => {
      if (isUniqueViolation(e)) throw gone();
      throw e;
    });
  ring(c, done.userId);
  await confirmed(c, done.userId);
  c.hub.toUser(done.userId, { t: 'me' });
  await c.mail.post({ key: `email-changed:${tokenKey(token)}`, kind: 'email-changed', to: done.old, userId: done.userId, content: templates.emailChanged(c.cfg.APP_ORIGIN) });
}

function assertPassword(password: string, context: string[]) {
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) throw invalid(`Das Passwort braucht ${PASSWORD_MIN} bis ${PASSWORD_MAX} Zeichen.`, { fields: { password: `Mindestens ${PASSWORD_MIN} Zeichen.` } });
  if (isWeakPassword(password, context)) throw invalid('Dieses Passwort ist zu leicht zu erraten.', { fields: { password: 'Dieses Passwort ist zu leicht zu erraten.' } });
}

export async function setPassword(c: Ctx, userId: Id, password: string, keepSession?: Id) {
  const u = await c.db.one('select u.email, p.nick from users u join profiles p on p.user_id = u.id where u.id = $1', [userId]);
  assertPassword(password, [u!.email, u!.nick]);
  const hash = await hashPassword(password);
  await c.db.tx(async (q) => {
    await q.run('update users set password_hash = $2 where id = $1', [userId, hash]);
    await q.run('delete from sessions where user_id = $1 and id is distinct from $2', [userId, keepSession ?? null]);
    await q.run('delete from email_tokens where user_id = $1', [userId]);
    await note(q, userId, { kind: 'security', text: 'Dein Passwort wurde geändert. Das warst nicht du? Setze es zurück und prüfe deine Passkeys.', url: '/profile' });
  });
  ring(c, userId);
  c.hub.closeWhere((x) => x.userId === userId && x.sessionId !== keepSession);
  await c.mail.post({ key: `password:${userId}:${Date.now()}`, kind: 'password-changed', to: u!.email, userId, content: templates.passwordChanged(c.cfg.APP_ORIGIN) });
}

export async function resetPassword(c: Ctx, token: string, password: string) {
  const known = await c.db.one(`select user_id from email_tokens where token_hash = $1 and purpose = 'reset' and used_at is null and expires_at > now()`, [sha256(token)]);
  if (!known) throw invalid('Dieser Link ist abgelaufen oder wurde schon benutzt.');
  const u = await c.db.one('select u.email, p.nick from users u join profiles p on p.user_id = u.id where u.id = $1', [known.user_id]);
  assertPassword(password, [u!.email, u!.nick]);
  if (!(await takeToken(c.db, token, 'reset'))) throw invalid('Dieser Link ist abgelaufen oder wurde schon benutzt.');
  await setPassword(c, known.user_id, password);
  await c.db.run('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [known.user_id]);
  await confirmed(c, known.user_id);
}

/* ----------------------------------------------------------------- sign-in */

export async function login(c: Ctx, input: { email: string; password: string; code?: string }, ip: string, ua?: string): Promise<string> {
  const key = emailKey(input.email);
  const account = c.keys.pseudonym('email', key).toString('base64url');
  const from = c.keys.pseudonym('ip', ip).toString('base64url');
  const pair = `login:${account}:${from}`;
  await throttle(c.db, `login-ip:${from}`, 60, 900);
  await throttle(c.db, `login:${account}`, 100, 900);
  await throttle(c.db, pair, 10, 900, 'Zu viele Anmeldeversuche. Bitte warte eine Viertelstunde.');
  const u = await c.db.one(`select * from users where email_key = $1 and status <> 'deleted'`, [key]);
  const wrong = () => new AppError(401, 'wrong_credentials', 'E-Mail oder Passwort stimmt nicht.');
  if (!u) {
    await burnPassword(input.password);
    throw wrong();
  }
  if (!(await verifyPassword(input.password, u.password_hash))) throw wrong();
  let mfa = false;
  if (u.totp_enabled_at) {
    if (!input.code) throw new AppError(401, 'code_required', 'Bitte gib den Code aus deiner Authenticator-App ein.');
    if (!(await spendSecondFactor(c, u, input.code))) throw new AppError(401, 'wrong_code', 'Der Code stimmt nicht.');
    mfa = true;
  }
  await clearThrottle(c.db, pair);
  return createSession(c.db, u.id, ua, mfa);
}

/** Each time step and each recovery code works once, also for parallel requests. */
async function spendSecondFactor(c: Ctx, u: Row, code: string): Promise<boolean> {
  const digits = code.replace(/\s/g, '');
  if (/^\d{6}$/.test(digits)) {
    const step = matchTotp(c.keys.open(u.totp_secret), digits, u.totp_last_step ?? 0);
    return step !== null && (await c.db.run('update users set totp_last_step = $2 where id = $1 and coalesce(totp_last_step, 0) < $2', [u.id, step])) === 1;
  }
  const h = codeHash(code).toString('base64url');
  return (await c.db.run('update users set recovery_hashes = array_remove(recovery_hashes, $2) where id = $1 and $2 = any(recovery_hashes)', [u.id, h])) === 1;
}

export async function confirmPassword(c: Ctx, me: Me, password: string) {
  await throttle(c.db, `confirm:${me.id}`, 10, 900);
  if (!(await verifyPassword(password, me.row.password_hash))) throw new AppError(403, 'wrong_password', 'Das Passwort stimmt nicht.', { fields: { current: 'Das Passwort stimmt nicht.' } });
  await clearThrottle(c.db, `confirm:${me.id}`);
}

export async function startTotp(c: Ctx, me: Me, password: string) {
  await confirmPassword(c, me, password);
  if (me.row.totp_enabled_at) throw conflict('Die Zwei-Faktor-Anmeldung ist schon aktiv.');
  const secret = base32(randomBytes(20));
  await c.db.run('update users set totp_secret = $2, totp_last_step = null where id = $1', [me.id, c.keys.seal(secret)]);
  return { secret, uri: `otpauth://totp/ONYVIQ:${encodeURIComponent(me.row.nick)}?secret=${secret}&issuer=ONYVIQ` };
}

export async function enableTotp(c: Ctx, me: Me, code: string): Promise<{ recovery: string[] }> {
  if (me.row.totp_enabled_at) throw conflict('Die Zwei-Faktor-Anmeldung ist schon aktiv.');
  if (!me.row.totp_secret) throw invalid('Bitte beginne die Einrichtung neu.');
  await throttle(c.db, `totp:${me.id}`, 10, 900);
  if (!(await spendSecondFactor(c, me.row, code))) throw invalid('Der Code stimmt nicht.', { fields: { code: 'Der Code stimmt nicht.' } });
  const recovery = Array.from({ length: 8 }, () => readableCode());
  await c.db.tx(async (q) => {
    await q.run('update users set totp_enabled_at = now(), recovery_hashes = $2 where id = $1', [me.id, recovery.map((r) => codeHash(r).toString('base64url'))]);
    await q.run('update sessions set mfa = true where id = $1', [me.sessionId]);
    // Other devices signed in without the second factor.
    await q.run('delete from sessions where user_id = $1 and id <> $2', [me.id, me.sessionId]);
    await note(q, me.id, { kind: 'security', text: 'Zweiter Faktor eingeschaltet.', url: '/profile' });
  });
  ring(c, me.id);
  c.hub.closeWhere((x) => x.userId === me.id && x.sessionId !== me.sessionId);
  c.hub.closeWhere((x) => x.sessionId === me.sessionId, 4000, 'rights changed');
  await securityMail(c, me.id, 'Der zweite Faktor wurde eingeschaltet.');
  return { recovery };
}

export async function disableTotp(c: Ctx, me: Me, password: string) {
  await confirmPassword(c, me, password);
  await c.db.tx(async (q) => {
    await q.run(`update users set totp_enabled_at = null, totp_secret = null, recovery_hashes = '{}' where id = $1`, [me.id]);
    // Sessions opened with a passkey keep their second factor.
    await q.run('update sessions set mfa = false where user_id = $1 and passkey_id is null', [me.id]);
    await note(q, me.id, { kind: 'security', text: 'Zweiter Faktor ausgeschaltet. Das warst nicht du? Ändere sofort dein Passwort.', url: '/profile' });
  });
  ring(c, me.id);
  c.hub.closeWhere((x) => x.userId === me.id, 4000, 'rights changed');
  await securityMail(c, me.id, 'Der zweite Faktor wurde ausgeschaltet.');
}

/* ---------------------------------------------------------------- profile */

export interface ProfilePatch {
  nick?: string;
  presence?: Exclude<PresenceState, 'offline'>;
  interests?: Interest[];
  interestsVisible?: boolean;
  title?: TitleId | null;
  bio?: string;
}

const NICK_CHANGE_DAYS = 14;

export async function patchProfile(c: Ctx, me: Me, p: ProfilePatch) {
  if (me.actor.restricted && (p.nick !== undefined || p.bio !== undefined)) throw forbidden('Konto vorübergehend eingeschränkt (Prüfung läuft)');
  const cur = (await c.db.one('select * from profiles where user_id = $1', [me.id]))!;
  if (p.title && !cur.titles.includes(p.title)) throw forbidden('Diesen Titel hast du noch nicht.');
  let nick: string | null = null;
  if (p.nick !== undefined && p.nick.trim() !== cur.nick) {
    nick = p.nick.trim();
    const issue = validateNick(nick);
    if (issue) throw invalid(issue, { fields: { nick: issue } });
    const next = (cur.nick_changed_at ?? 0) + NICK_CHANGE_DAYS * 86_400_000;
    if (next > Date.now()) throw forbidden(`Den Nickname kannst du ab dem ${new Date(next).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })} wieder ändern.`, 'nick_cooldown');
  }
  try {
    await c.db.run(
      `update profiles set nick = coalesce($2, nick), nick_key = coalesce($3, nick_key), nick_changed_at = case when $2::text is null then nick_changed_at else now() end,
         presence = coalesce($4, presence), interests = coalesce($5, interests), interests_visible = coalesce($6, interests_visible),
         title = case when $7 then $8 else title end, look = case when not $7 then look when $8::text is null then look - 'title' else jsonb_set(look, '{title}', to_jsonb($8::text)) end, bio = coalesce($9, bio) where user_id = $1`,
      [me.id, nick, nick && nickKey(nick), p.presence ?? null, p.interests ?? null, p.interestsVisible ?? null, p.title !== undefined, p.title ?? null, p.bio === undefined ? null : normalizeInput(p.bio).slice(0, 160)],
    );
  } catch (e) {
    if (isUniqueViolation(e)) throw invalid('Dieser Nickname ist vergeben.', { fields: { nick: 'Dieser oder ein sehr ähnlicher Nickname ist schon vergeben.' } });
    throw e;
  }
  profileChanged(c, me.id);
}

function profileChanged(c: Ctx, id: Id) {
  c.people.invalidate(id);
  c.hub.presenceChanged(id);
  c.hub.toUser(id, { t: 'me' });
}

export async function patchPrefs(c: Ctx, me: Me, patch: Partial<UserPreferences>) {
  const before = sanitizePrefs(me.row.prefs);
  const next = sanitizePrefs(patch, before);
  await c.db.run('update profiles set prefs = $2 where user_id = $1', [me.id, JSON.stringify(next)]);
  c.people.invalidate(me.id);
  // Objecting also takes back the days already noted.
  if (!next.statistics && before.statistics) await c.db.run('delete from active_days where who = $1', [c.keys.pseudonym('active', me.id)]);
  if (next.showPresence !== before.showPresence) c.hub.presenceChanged(me.id);
  if (next.allowRequests === 'nobody' && before.allowRequests !== 'nobody') {
    // Fully off also withdraws what is still waiting for an answer.
    const rows = await c.db.rows(`update conversations set state = 'ended' where state = 'pending' and requested_by <> $1 and (user_a = $1 or user_b = $1) returning id`, [me.id]);
    for (const r of rows) await pushConversation(c, r.id);
  }
  return next;
}

/* -------------------------------------------------------------- bootstrap */

export async function bootstrap(c: Ctx, me: Me) {
  const locked = me.actor.suspended;
  const base = {
    me: {
      id: me.id,
      email: me.row.email as string,
      emailVerified: !!me.row.email_verified_at,
      createdAt: me.row.created_at as number,
      sessionId: me.sessionId,
      grants: me.actor.grants,
      roleChecked: me.actor.roleChecked,
      /** Team roles exist but this session has no second factor yet. */
      mfaNeeded: !!me.row.role_checked_at && !me.actor.roleChecked && me.actor.grants.length > 0,
      mfa: !!me.row.totp_enabled_at,
      welcome: !me.row.welcomed_at,
      /** The terms changed since this person agreed. */
      termsDue: me.row.terms_version !== c.cfg.TERMS_VERSION,
      suspended: me.sanctions.some((s) => s.kind === 'suspend'),
      restricted: !!me.actor.restricted,
      timeoutUntil: me.timeoutUntil,
      deletionAt: (me.row.status === 'deletion_pending' ? me.row.deletion_at : null) as number | null,
      sanctions: me.sanctions,
      prefs: sanitizePrefs(me.row.prefs),
      /** Mails to this address come back. Without that hint a forgotten password would be a dead end. */
      mailProblem: c.mail.enabled && !!(await c.db.one('select 1 from mail_suppressions where mac = $1', [mailMac(c, me.row.email)])),
    },
    profile: await ownProfile(c, me.id),
    serverTime: Date.now(),
  };
  if (locked) return { ...base, locked: true as const };
  const gate = c.launch.gate(me);
  if (gate) return { ...base, locked: true as const, gate, features: features(c), waiting: me.row.waiting_since ? { since: me.row.preregistered_at as number, founding: ['campaign', 'operator'].includes(me.row.founding) } : undefined };
  const seen = await survey(c.db, me);
  const [rooms, favorites, saved, blocks, mutes, conversations, openCases, events, notices, areaList] = await Promise.all([
    listRooms(c, me, seen.rooms),
    c.db.rows('select room_id from room_favorites where user_id = $1', [me.id]),
    listSaved(c, me, seen.hidden),
    c.db.rows('select target_id from blocks where user_id = $1', [me.id]),
    c.db.rows('select target_id from mutes where user_id = $1', [me.id]),
    listConversations(c.db, me.id),
    openCaseCount(c, me),
    upcoming(c, me, seen.hidden),
    unseen(c, me, seen.hidden),
    areas.list(c, me),
  ]);
  const blocked = blocks.map((r) => r.target_id as Id);
  const muted = mutes.map((r) => r.target_id as Id);
  const hosts = rooms.map((r) => r.hostId).filter((x): x is Id => !!x);
  return {
    ...base,
    locked: false as const,
    rooms,
    areas: areaList,
    bannedRooms: [...me.bannedRooms],
    favorites: favorites.map((r) => r.room_id as Id),
    saved,
    blocked,
    muted,
    conversations,
    openCases,
    ...events,
    notices,
    people: await c.people.views([...blocked, ...muted, ...hosts, ...conversations.map((x) => x.peerId)]),
    features: features(c),
    council: canSomewhere(me.actor, 'council.access'),
  };
}

export const features = (c: Ctx) => ({
  env: c.cfg.APP_ENV,
  registration: c.cfg.REGISTRATION,
  launch: c.launch.view(),
  mail: c.mail.enabled,
  privateImages: c.modules.on('private-images'),
  signal: c.modules.on('signal'),
  games: c.modules.on('games'),
  modbot: c.modules.on('modbot') && c.modbot.settings.active,
  modbotOff: [...c.modbot.rooms].filter(([, r]) => !r.active).map(([id]) => id),
  traffic: c.modules.on('traffic'),
  market: c.modules.on('market'),
  ads: c.modules.on('market') && c.modules.on('ads'),
  communities: c.modules.on('communities'),
  support: c.modules.on('support'),
  wishes: c.modules.on('wishes'),
  newsletter: c.modules.on('newsletter') && c.mail.enabled,
  statistics: c.modules.on('insights'),
  /** True only when there is a service that can really check something. */
  trust: c.modules.on('trust') && c.proofs.accepted().length > 0,
  safeZone: c.modules.on('safe-zone') && c.areasOpen,
  pushKey: c.cfg.VAPID_PUBLIC_KEY || null,
  imprint: c.cfg.IMPRINT_URL || null,
  privacy: c.cfg.PRIVACY_URL || null,
  terms: c.cfg.TERMS_URL || null,
});

/** The person's own view: their chosen status and hidden interests included. */
async function ownProfile(c: Ctx, id: Id) {
  const p = (await c.people.get(id))!;
  const { titles } = (await c.db.one('select titles from profiles where user_id = $1', [id]))!;
  // The own rank and level are always known to oneself, whatever others are shown.
  return { ...c.people.publicView(p), presence: p.presence, interests: p.interests, rank: p.rank, titles: titles as TitleId[], quiet: quietNow(p.quiet) };
}

const listSaved = async (c: Ctx, me: Me, hidden: Id[]) =>
  (
    await c.db.rows(
      `select s.message_id, s.saved_at, m.channel_id, m.text, coalesce(al.name, p.nick) as nick from saved_messages s join messages m on m.id = s.message_id left join profiles p on p.user_id = m.author_id left join area_aliases al on al.id = m.alias_id
        where s.user_id = $1 and m.deleted is null and m.channel_id <> all($2)
          and (m.channel_id not like 'dm:%' or exists (select 1 from conversations v where v.channel_id = m.channel_id and $1 in (v.user_a, v.user_b)))
        order by s.saved_at desc limit 200`,
      [me.id, hidden],
    )
  ).map((r) => ({ messageId: r.message_id as Id, channelId: r.channel_id as Id, authorNick: (r.nick ?? 'Unbekannt') as string, text: r.text as string, savedAt: r.saved_at as number }));

export async function getProfile(c: Ctx, id: Id) {
  const p = await c.people.get(id);
  if (!p || p.deleted) throw notFound('Dieses Profil ist nicht sichtbar.');
  return c.people.publicView(p);
}
