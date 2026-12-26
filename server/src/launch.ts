import { instant, LAUNCH_DEFAULTS, LAUNCH_FEATURE_IDS, LOCAL_TIME, localLabel, type LaunchCheck, type LaunchDesk, type LaunchFeatureId, type LaunchFigures, type LaunchSettings, type LaunchView } from '../../src/domain/launch';
import { REGIONS, COUNTRIES } from '../../src/domain/regions';
import { canSomewhere } from '../../src/domain/permissions';
import type { Id } from '../../src/domain/types';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { AppError, conflict, invalid } from './errors';
import { few, groups } from './insights';
import { templates } from './mailTemplates';
import { note, ring } from './notices';
import type { Me } from './session';
import { berlinDay, count } from './stats';

/**
 * The way from the closed alpha to the open community. The date on the page never opens anything:
 * that is always a decision of a person, and it is refused while a requirement is missing.
 */

interface Confirmed {
  by: string;
  at: number;
  note: string;
}
interface Stored extends LaunchSettings {
  openedAt: number | null;
  confirmed: Record<string, Confirmed>;
}
/** Mails one public registration causes: the link and the confirmation, and one more for whoever orders the newsletter. */
const mailsEach = (c: Ctx) => (c.modules.on('newsletter') ? 3 : 2);
/** Share of the daily mails that registrations may use; the rest stays free for forgotten passwords and the team. */
const MAIL_SHARE = 0.9;

export class Launch {
  state: Stored = { ...LAUNCH_DEFAULTS, openedAt: null, confirmed: {} };
  /** Which limit is reached. Kept here because every visitor of the start page asks. */
  private reached: 'total' | 'day' | null = null;

  constructor(private c: () => Ctx) {}

  async load() {
    const v = (await this.c().db.one(`select value from settings where key = 'launch'`))?.value as Partial<Stored> | undefined;
    this.state = { ...LAUNCH_DEFAULTS, openedAt: null, confirmed: {}, ...v };
    await this.refresh();
  }
  async refresh() {
    this.reached = await this.limit(this.c().db);
  }

  get dayLimit() {
    const mails = this.c().cfg.MAIL_DAILY_LIMIT;
    return this.state.limitDay || (mails ? Math.max(1, Math.floor((mails * MAIL_SHARE) / mailsEach(this.c()))) : 0);
  }
  async limit(q: Q): Promise<'total' | 'day' | null> {
    const n = (await q.one(`select count(*) as all, count(*) filter (where preregistered_at >= ($1::date)::timestamp at time zone 'Europe/Berlin') as today from users where preregistered_at is not null`, [berlinDay()]))!;
    if (this.state.limitTotal && n.all >= this.state.limitTotal) return 'total';
    return this.dayLimit && n.today >= this.dayLimit ? 'day' : null;
  }

  campaignRuns(at = Date.now()) {
    const from = instant(this.state.campaignFrom);
    const to = instant(this.state.campaignTo);
    if (to === null && this.state.openedAt) return false;
    return (from === null || at >= from) && (to === null || at < to);
  }
  /** Asked again for every registration: a switch in the database never replaces what the configuration has to say. */
  registrationOpen() {
    return this.state.registration && this.state.mode !== 'alpha' && !this.state.maintenance && missing(this.c(), 'registration').length === 0;
  }
  communityOpen() {
    return this.state.mode === 'open' && missing(this.c(), 'release').length === 0;
  }

  view(): LaunchView {
    const c = this.c();
    const s = this.state;
    const off: Partial<Record<LaunchFeatureId, boolean>> = { rooms: !c.modules.on('communities'), modbot: !(c.modules.on('modbot') && c.modbot.settings.active), traffic: !c.modules.on('traffic'), market: !c.modules.on('market'), games: !c.modules.on('games') };
    return {
      mode: s.mode,
      maintenance: s.maintenance ? s.maintenanceText : null,
      registration: !this.registrationOpen() ? 'closed' : this.reached === 'total' ? 'full' : this.reached === 'day' ? 'tomorrow' : 'open',
      startsAt: s.startsAt,
      countdown: s.countdown,
      founding: this.campaignRuns(),
      later: LAUNCH_FEATURE_IDS.filter((f) => off[f] || s.later.includes(f)),
    };
  }

  /** Why somebody who is signed in does not get into the community right now. */
  gate(me: Me): 'maintenance' | 'waiting' | null {
    if (canSomewhere(me.actor, 'council.access')) return null;
    if (this.state.maintenance) return 'maintenance';
    return me.row.waiting_since ? 'waiting' : null;
  }
}

/* ----------------------------------------------------------- requirements */

const MANUAL: Record<string, Pick<LaunchCheck, 'level' | 'label' | 'text'>> = {
  'mail-test': { level: 'registration', label: 'Bestätigungsmail kommt an', text: 'Auf dem echten Server mit einem Einladungscode ein Testkonto angelegt, Mail bekommen, Link geöffnet, Adresse bestätigt.' },
  'team-ready': { level: 'release', label: 'Moderation ist besetzt', text: 'Es steht fest, wer in den ersten Tagen wann Meldungen bearbeitet.' },
  'backup-restored': { level: 'release', label: 'Sicherung ist zurückgespielt worden', text: 'Eine Sicherung vom echten Server wurde an anderer Stelle wiederhergestellt.' },
  'live-tested': { level: 'release', label: 'Probelauf auf dem echten Server', text: 'Anmelden, schreiben, private Nachricht, Meldung und Support mit Testkonten.' },
  'alerts-tested': { level: 'advice', label: 'Warnung von außen ist angekommen', text: 'Eine Überwachung außerhalb des Servers hat probeweise Alarm geschlagen.' },
  'security-external': { level: 'advice', label: 'Externe Sicherheitsprüfung', text: 'Durch eine unabhängige Stelle. Eigene Tests ersetzen sie nicht.' },
  'iphone-tested': { level: 'advice', label: 'Auf echten Geräten geprüft', text: 'Darunter Safari auf einem iPhone (BUG-001).' },
};
export const MANUAL_CHECKS = Object.keys(MANUAL);

export function checks(c: Ctx): LaunchCheck[] {
  const { cfg } = c;
  const own = (url: string) => !!url && !url.includes('entwurf-');
  const auto = (id: string, level: LaunchCheck['level'], label: string, text: string, ok: boolean): LaunchCheck => ({ id, level, label, text, ok, manual: false });
  return [
    auto('legal-pages', 'registration', 'Impressum, Datenschutz, Nutzungsbedingungen', 'IMPRINT_URL, PRIVACY_URL und TERMS_URL zeigen auf die eigenen Seiten.', own(cfg.IMPRINT_URL) && own(cfg.PRIVACY_URL) && own(cfg.TERMS_URL)),
    auto('legal-approved', 'registration', 'Rechtliche Freigabe der Vorregistrierung', 'Vom Betreiber dokumentiert und mit PREREGISTRATION_APPROVED=true eingetragen.', cfg.PREREGISTRATION_APPROVED),
    auto('mail-live', 'registration', 'E-Mails gehen an echte Empfänger', 'RESEND_API_KEY ist gesetzt und MAIL_MODE=live.', c.mail.enabled && cfg.MAIL_MODE === 'live'),
    ...Object.entries(MANUAL).map(([id, m]): LaunchCheck => {
      const done = c.launch.state.confirmed[id];
      return { id, ...m, ok: !!done, manual: true, by: done?.by, at: done?.at, note: done?.note };
    }),
    auto('public-approved', 'release', 'Freigabe des öffentlichen Betriebs', 'Vom Betreiber dokumentiert und mit PUBLIC_RELEASE_APPROVED=true eingetragen.', cfg.PUBLIC_RELEASE_APPROVED),
    auto('mail-reports', 'advice', 'Zustellberichte von Resend', 'Der Webhook ist eingerichtet (RESEND_WEBHOOK_SECRET).', !!cfg.RESEND_WEBHOOK_SECRET),
    auto('mail-plan', 'advice', 'Mailtarif reicht für den Start', `Zurzeit ${cfg.MAIL_DAILY_LIMIT || 'unbegrenzt viele'} Mails am Tag. Alle Wartenden an einem Tag zu benachrichtigen braucht eine Mail je Konto.`, !cfg.MAIL_DAILY_LIMIT || cfg.MAIL_DAILY_LIMIT >= Math.max(200, c.launch.state.limitTotal)),
  ];
}
/** Opening the community needs everything a registration needs, and more. */
export const missing = (c: Ctx, level: 'registration' | 'release') => checks(c).filter((x) => !x.ok && (x.level === 'registration' || x.level === level));

/* ---------------------------------------------------------- registration */

/** Inside the transaction that creates the account. The lock keeps the limits exact when many register at once. */
export async function admit(c: Ctx, q: Q) {
  if (!c.launch.registrationOpen()) throw new AppError(403, 'registration_closed', 'Die Vorregistrierung ist gerade nicht geöffnet.');
  await q.run('select pg_advisory_xact_lock(727111)');
  const full = await c.launch.limit(q);
  if (full) throw new AppError(403, 'registration_full', full === 'day' ? 'Für heute sind alle Plätze vergeben. Morgen geht es weiter.' : 'Alle Plätze der Vorregistrierung sind vergeben.');
}
export const markWaiting = (c: Ctx, q: Q, userId: Id) => q.run('update users set waiting_since = now(), preregistered_at = now(), founding = $2 where id = $1', [userId, c.launch.campaignRuns() ? 'campaign' : null]);

/** The address of somebody who waits was confirmed. Repeating it changes nothing. */
export async function confirmed(c: Ctx, userId: Id) {
  const u = await c.db.one('select id, email, founding from users where id = $1 and waiting_since is not null and email_verified_at is not null', [userId]);
  if (!u) return;
  if (c.launch.communityOpen()) return void (await release(c, [userId]));
  const s = c.launch.state;
  await c.mail.post({ key: `prelaunch-confirmed:${userId}`, kind: 'prelaunch-confirmed', to: u.email, userId, hours: 72, content: templates.prelaunchConfirmed(localLabel(s.startsAt), u.founding === 'campaign' || u.founding === 'operator', c.cfg.APP_ORIGIN) });
}

/* ---------------------------------------------------------------- access */

const READY = `waiting_since is not null and email_verified_at is not null and status = 'active'`;
async function release(c: Ctx, ids: Id[] | null, limit = 100_000): Promise<number> {
  const rows = await c.db.rows(`update users set waiting_since = null, released_at = now() where id in (select id from users where ${READY} and ($1::uuid[] is null or id = any($1)) order by preregistered_at, id limit $2 for update skip locked) returning id`, [ids, limit]);
  for (const r of rows) c.people.invalidate(r.id);
  return rows.length;
}

/** Everything that follows from the state. Runs each minute and may stop anywhere: the next run goes on. */
export async function tick(c: Ctx) {
  await c.launch.refresh();
  if (c.launch.communityOpen()) await release(c, null);
  await startMails(c);
  await grantFounding(c);
}

async function startMails(c: Ctx) {
  if (!c.mail.enabled) return;
  const rows = await c.db.rows(`select id, email, founding from users where released_at is not null and start_mailed_at is null and status = 'active' order by released_at, preregistered_at limit 200`);
  for (const u of rows)
    await c.db.tx(async (q) => {
      // Behind links and passwords. Kept long enough for a small mail plan to get through the whole list.
      await c.mail.add(q, { key: `community-start:${u.id}`, kind: 'community-start', to: u.email, userId: u.id, priority: 4, hours: 240, content: templates.communityStart(u.founding === 'campaign' || u.founding === 'operator', c.cfg.APP_ORIGIN) });
      await q.run('update users set start_mailed_at = now() where id = $1', [u.id]);
    });
  if (rows.length) void c.mail.kick();
}

const FOUNDING_AWARDS = ['founding-member', 'founding-seal'];
export async function grantFounding(c: Ctx): Promise<number> {
  const { openedAt, rewardsAt } = c.launch.state;
  const from = instant(rewardsAt);
  if (!openedAt || !c.launch.communityOpen() || (from !== null && Date.now() < from)) return 0;
  const rows = await c.db.rows(`select id from users where founding in ('campaign', 'operator') and founding_granted_at is null and waiting_since is null and email_verified_at is not null and status = 'active' limit 500`);
  let n = 0;
  for (const u of rows) {
    const done = await c.db.tx(async (q) => {
      // The mark decides, not the awards: taken back once means gone, and two runs at the same time give one reward.
      if (!(await q.run('update users set founding_granted_at = now() where id = $1 and founding_granted_at is null', [u.id]))) return false;
      await q.run('insert into user_awards (user_id, award_id) select $1, id from awards where id = any($2) on conflict do nothing', [u.id, FOUNDING_AWARDS]);
      await note(q, u.id, { kind: 'rank', text: 'Du gehörst zu den Gründungsmitgliedern. Titel, Siegel, Profilrahmen und Namensfarbe liegen für dich bereit.', url: '/fortschritt' });
      return true;
    });
    if (!done) continue;
    n++;
    c.people.invalidate(u.id);
    c.hub.toUser(u.id, { t: 'me' });
    ring(c, u.id);
  }
  return n;
}

/* --------------------------------------------------------------- council */

const need = (c: Ctx, me: Me, action: string, reason?: string, diff?: { field: string; before?: string; after?: string }[]) => requirePermission(c.db, me, 'flags.manage', { action, objectType: 'launch', objectId: '*', reason, diff });

export async function figures(c: Ctx): Promise<LaunchFigures> {
  const k = c.cfg.INSIGHTS_MIN_GROUP;
  const day = (col: string) => `to_char(${col} at time zone 'Europe/Berlin', 'YYYY-MM-DD')`;
  const [sums, course, regions, interests, visits, opened, mails] = await Promise.all([
    c.db.one(`select count(*) as registered, count(*) filter (where email_verified_at is not null) as confirmed, count(*) filter (where waiting_since is not null) as waiting, count(*) filter (where released_at is not null) as released,
        count(*) filter (where s.user_id is not null) as newsletter, count(*) filter (where r.user_id is null) as without_region
      from users u left join newsletter_subscribers s on s.user_id = u.id and s.status = 'active' left join user_regions r on r.user_id = u.id where preregistered_at is not null and u.status = 'active'`),
    c.db.rows(`select ${day('preregistered_at')} as day, count(*) as registered, count(*) filter (where email_verified_at is not null) as confirmed from users where preregistered_at > now() - interval '60 days' and status = 'active' group by 1 order by 1`),
    c.db.rows(`select r.country, r.region, count(*) as n from user_regions r join users u on u.id = r.user_id where u.preregistered_at is not null and u.status = 'active' group by 1, 2`),
    c.db.rows(`select i as name, count(*) as n from users u join profiles p on p.user_id = u.id, unnest(p.interests) i where u.preregistered_at is not null and u.status = 'active' group by 1`),
    c.db.rows(`select day::text as day, sum(value)::float8 as n from metrics_daily where metric = 'app.landing' and day > current_date - 30 group by 1 order by 1`),
    c.db.one(`select coalesce(sum(value), 0)::float8 as n from metrics_daily where metric = 'app.register-open' and day > current_date - 30`),
    c.db.one(`select count(*) filter (where status in ('queued', 'sending')) as waiting, count(*) filter (where status in ('failed', 'bounced', 'complained', 'suppressed')) as failed from mail_outbox where kind in ('prelaunch-verify', 'prelaunch-confirmed', 'community-start') and created_at > now() - interval '30 days'`),
  ]);
  const f = (await c.db.one(`select count(*) filter (where founding in ('campaign', 'operator') and email_verified_at is not null) as founders, count(*) filter (where founding_granted_at is not null) as granted, count(*) filter (where founding = 'excluded') as excluded from users where status = 'active'`))!;
  return {
    visits: visits.map((r) => ({ day: r.day, n: r.n })),
    opened: opened!.n,
    registered: sums!.registered,
    confirmed: sums!.confirmed,
    waiting: sums!.waiting,
    released: sums!.released,
    newsletter: sums!.newsletter,
    founders: f.founders,
    granted: f.granted,
    excluded: f.excluded,
    course: course.map((r) => ({ day: r.day, registered: r.registered, confirmed: r.confirmed })),
    regions: groups(regions.map((r) => ({ name: r.region ? REGIONS[r.region]!.name : (COUNTRIES[r.country] ?? r.country), n: r.n })), k),
    interests: groups(interests.map((r) => ({ name: r.name, n: r.n })), k),
    withoutRegion: few(sums!.without_region, k),
    mail: { waiting: mails!.waiting, failed: mails!.failed },
  };
}

export async function desk(c: Ctx, me: Me): Promise<LaunchDesk> {
  await requirePermission(c.db, me, 'insights.read', { action: 'launch.read', objectType: 'launch', objectId: '*' });
  await c.stats.flush(c).catch(() => {});
  await c.launch.refresh();
  const { openedAt, confirmed: _, ...settings } = c.launch.state;
  return { settings, view: c.launch.view(), openedAt, dayLimit: c.launch.dayLimit, mailLimit: c.cfg.MAIL_DAILY_LIMIT, checks: checks(c), manage: canSomewhere(me.actor, 'flags.manage'), figures: await figures(c) };
}

async function store(q: Q, me: Me, next: Stored) {
  await q.run(`insert into settings (key, value, updated_by) values ('launch', $1, $2) on conflict (key) do update set value = $1, updated_by = $2, updated_at = now()`, [JSON.stringify(next), me.id]);
}
const shown = (v: unknown) => (Array.isArray(v) ? v.join(', ') || 'keine' : v === true ? 'an' : v === false ? 'aus' : v === '' ? 'leer' : String(v));

export async function save(c: Ctx, me: Me, patch: Partial<LaunchSettings>, reason: string): Promise<LaunchDesk> {
  const before = c.launch.state;
  const next: Stored = { ...before, ...patch };
  const diff = (Object.keys(patch) as (keyof LaunchSettings)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(next[k])).map((k) => ({ field: k, before: shown(before[k]), after: shown(next[k]) }));
  await need(c, me, 'launch.update', reason, diff);
  for (const k of ['startsAt', 'campaignFrom', 'campaignTo', 'rewardsAt'] as const) if (!LOCAL_TIME.test(next[k])) throw invalid('Bitte prüfe die Angaben.', { fields: { [k]: 'Dieses Datum ist unvollständig.' } });
  if (next.campaignFrom && next.campaignTo && instant(next.campaignFrom)! >= instant(next.campaignTo)!) throw invalid('Bitte prüfe die Angaben.', { fields: { campaignTo: 'Das Ende liegt vor dem Beginn.' } });
  if (next.maintenance && next.maintenanceText.trim().length < 10) throw invalid('Bitte prüfe die Angaben.', { fields: { maintenanceText: 'Bitte schreibe, was gerade geschieht.' } });
  if (!diff.length) return desk(c, me);
  const stop = (level: 'registration' | 'release', what: string) => {
    const open = missing(c, level);
    if (open.length) throw conflict(`${what} Es fehlt noch: ${open.map((x) => x.label).join('; ')}.`);
  };
  // Asked for every change that keeps or makes it open, so an open switch cannot outlive its requirements unnoticed.
  if (patch.registration && !before.registration) stop('registration', 'Die Vorregistrierung lässt sich noch nicht öffnen.');
  if (next.registration && next.mode === 'alpha') throw conflict('In der geschlossenen Alpha gibt es keine öffentliche Vorregistrierung. Schalte zuerst auf Pre-Release.');
  if (next.mode === 'open' && before.mode !== 'open') {
    stop('release', 'Die Community lässt sich noch nicht öffnen.');
    next.openedAt ??= Date.now();
  }
  await c.db.tx(async (q) => {
    await store(q, me, next);
    await audit(q, me, { permission: 'flags.manage', action: next.mode !== before.mode ? `launch.${next.mode}` : 'launch.update', objectType: 'launch', objectId: '*', reason, diff });
  });
  await c.launch.load();
  if (next.maintenance && !before.maintenance) c.hub.closeWhere(() => true, 4403, 'maintenance');
  else c.hub.toAll({ t: 'config' });
  await tick(c);
  return desk(c, me);
}

export async function confirmCheck(c: Ctx, me: Me, id: string, on: boolean, text: string): Promise<LaunchDesk> {
  await need(c, me, on ? 'launch.confirm' : 'launch.unconfirm', text, [{ field: id, after: on ? 'bestätigt' : 'offen' }]);
  const list = { ...c.launch.state.confirmed };
  if (on) list[id] = { by: me.row.nick, at: Date.now(), note: text };
  else delete list[id];
  await c.db.tx(async (q) => {
    await store(q, me, { ...c.launch.state, confirmed: list });
    await audit(q, me, { permission: 'flags.manage', action: on ? 'launch.confirm' : 'launch.unconfirm', objectType: 'launch', objectId: id, reason: text });
  });
  await c.launch.load();
  c.hub.toAll({ t: 'config' });
  return desk(c, me);
}

/** Lets a number of waiting people in, the first ones first. Needs the same requirements as opening for all. */
export async function releaseSome(c: Ctx, me: Me, n: number, reason: string): Promise<{ released: number }> {
  await need(c, me, 'launch.release', reason);
  const open = missing(c, 'release');
  if (open.length) throw conflict(`Der Zugang lässt sich noch nicht freigeben. Es fehlt noch: ${open.map((x) => x.label).join('; ')}.`);
  const released = await release(c, null, n);
  await audit(c.db, me, { permission: 'flags.manage', action: 'launch.release', objectType: 'launch', objectId: '*', reason, diff: [{ field: 'released', after: String(released) }] });
  count(c, 'launch.released', '');
  await startMails(c);
  return { released };
}

/** Accounts from before the campaign, or with a doubt: a person decides. */
export async function setFounding(c: Ctx, me: Me, userId: Id, on: boolean, reason: string) {
  await need(c, me, on ? 'launch.founding' : 'launch.founding-out', reason);
  const n = await c.db.run(`update users set founding = $2 where id = $1 and status = 'active' and founding_granted_at is null and founding is distinct from $2`, [userId, on ? 'operator' : 'excluded']);
  if (!n) throw invalid('Daran ändert sich nichts. Wurde die Auszeichnung schon vergeben, lässt sie sich unter „Anerkennung“ zurücknehmen.');
  await audit(c.db, me, { permission: 'flags.manage', action: on ? 'launch.founding' : 'launch.founding-out', objectType: 'account', objectId: userId, reason });
  await grantFounding(c);
}

export async function founders(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'user.manage', { action: 'launch.founders', objectType: 'launch', objectId: '*' });
  // Everybody who registered in public, and the accounts from before, for the decision of the operator.
  return (await c.db.rows(`select u.id, p.nick, u.created_at, u.preregistered_at, u.email_verified_at, u.founding, u.founding_granted_at, u.waiting_since from users u join profiles p on p.user_id = u.id where u.status = 'active' order by u.founding is null, u.created_at desc limit 500`)).map((r: Row) => ({
    id: r.id as Id, nick: r.nick as string, createdAt: r.created_at as number, preregistered: !!r.preregistered_at, confirmed: !!r.email_verified_at, waiting: !!r.waiting_since, founding: (r.founding ?? null) as 'campaign' | 'operator' | 'excluded' | null, grantedAt: (r.founding_granted_at ?? undefined) as number | undefined,
  }));
}

/* -------------------------------------------------------------- rollback */

const HOLD = 'Vorregistrierung: Der Zugang folgt zum Start der Community.';
/** Versions before 0.11 know no waiting accounts and would let them in. A suspension is what they understand. */
export const holdWaiting = (q: Q) => q.run(`insert into sanctions (user_id, kind, reason) select id, 'suspend', $1 from users u where waiting_since is not null and status = 'active' and not exists (select 1 from sanctions s where s.user_id = u.id and s.reason = $1 and s.revoked_at is null)`, [HOLD]);
export const liftHold = (q: Q) => q.run(`delete from sanctions where kind = 'suspend' and created_by is null and reason = $1`, [HOLD]);
