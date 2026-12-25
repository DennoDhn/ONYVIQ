import { canAssignRole, mayDecideCase, seniority, type Permission } from '../../src/domain/permissions';
import { nextCase, type CaseEvent } from '../../src/domain/stateMachines';
import { excerpt } from '../../src/domain/text';
import type { AuditEvent, CasePriority, Id, ModerationActionKind, ModerationCase, ReportCategory, Role } from '../../src/domain/types';
import { audit, refuse, requirePermission } from './audit';
import { blank, publishIds, toRoom } from './chat';
import { codeHash, readableCode } from './crypto';
import type { Ctx } from './ctx';
import { mailToken } from './account';
import { isUniqueViolation, type Q, type Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { note, noteMeasure, ring } from './notices';
import { contribution } from './reputation';
import { loadGrants, may, type Me } from './session';
import { throttle } from './throttle';

/* ---------------------------------------------------------------- reports */

const PRIORITY: Record<ReportCategory, CasePriority> = {
  sexual: 'critical',
  minor: 'critical',
  harassment: 'high',
  fraud: 'high',
  'unwanted-images': 'high',
  privacy: 'high',
  spam: 'normal',
  'unwanted-contact': 'normal',
  other: 'normal',
};

export const ACTION_LABEL: Record<ModerationActionKind, string> = {
  none: 'Keine Maßnahme erforderlich',
  warn: 'Verwarnung',
  'remove-message': 'Nachricht entfernen',
  timeout: 'Schreibpause',
  'room-ban': 'Raumsperre',
  restrict: 'Account einschränken bis zur Klärung',
  suspend: 'Account sperren',
};

export async function report(c: Ctx, me: Me, input: { category: ReportCategory; subjectId: Id; messageId?: Id; note?: string }): Promise<{ number: number }> {
  if (input.subjectId === me.id) throw invalid('Dich selbst kannst du nicht melden.');
  const subject = await c.people.get(input.subjectId);
  if (!subject || subject.deleted) throw notFound('Dieses Profil gibt es nicht.');
  await throttle(c.db, `report:${me.id}`, 20, 86_400, 'Du hast heute schon viele Meldungen gesendet. Bei Gefahr wende dich bitte an 110 oder 112.');
  let msg: Row | undefined;
  if (input.messageId) {
    // Only what the reporter can see themselves, and only the one message.
    msg = await c.db.one(
      `select m.* from messages m where m.id = $1 and m.author_id = $2
         and (m.channel_id not like 'dm:%' or exists (select 1 from conversations v where v.channel_id = m.channel_id and $3 in (v.user_a, v.user_b)))`,
      [input.messageId, input.subjectId, me.id],
    );
    if (!msg) throw notFound('Diese Nachricht gibt es nicht.');
  }
  const priority = PRIORITY[input.category];
  try {
    const row = await c.db.tx(async (q) => {
      const r = (await q.one(
        `insert into cases (category, priority, status, reporter_id, subject_id, message_id, channel_id, excerpt, note) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id, number`,
        [input.category, priority, priority === 'critical' ? 'escalated' : 'open', me.id, input.subjectId, msg?.id ?? null, msg?.channel_id ?? null, msg ? excerpt(msg.text, 2000) || null : null, input.note?.trim().slice(0, 500) || null],
      ))!;
      await q.run(`insert into case_events (case_id, actor_id, text) values ($1, $2, 'Meldung eingegangen')`, [r.id, me.id]);
      return r;
    });
    c.hub.toAll({ t: 'case' }, (x) => x.team);
    void c.push.onCase(priority).catch(() => {});
    return { number: row.number };
  } catch (e) {
    if (isUniqueViolation(e, 'cases_dedupe_idx')) throw conflict('Das hast du schon gemeldet. Das Team kümmert sich darum.');
    throw e;
  }
}

/* ------------------------------------------------------------------ cases */

const caseScope = (id?: Id) => ({ kind: 'case' as const, id });

async function toCases(q: Q, rows: Row[], me: Me): Promise<(ModerationCase & { number: number })[]> {
  const events = await q.rows('select * from case_events where case_id = any($1) order by id', [rows.map((r) => r.id)]);
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    category: r.category,
    priority: r.priority,
    status: r.status,
    reporterId: r.reporter_id,
    subjectId: r.subject_id,
    messageId: r.message_id ?? undefined,
    channelId: r.channel_id ?? undefined,
    excerpt: r.excerpt ?? undefined,
    note: r.note ?? undefined,
    assigneeId: r.assignee_id ?? undefined,
    action: r.action ?? undefined,
    reason: r.reason ?? undefined,
    createdAt: r.created_at,
    conflict: r.reporter_id === me.id || undefined,
    timeline: events.filter((e) => e.case_id === r.id).map((e) => ({ at: e.at, actorId: e.actor_id ?? 'system', text: e.text })),
  }));
}

export async function listCases(c: Ctx, me: Me, all: boolean) {
  await requirePermission(c.db, me, 'report.read', { scope: caseScope(), action: 'case.list', objectType: 'case', objectId: '*' });
  // Team members never see cases about themselves, not even that they exist.
  const rows = await c.db.rows(
    `select * from cases where subject_id <> $1 and ($2 or status <> 'resolved')
      order by status = 'resolved', array_position(array['critical', 'high', 'normal', 'low'], priority), created_at limit 200`,
    [me.id, all],
  );
  const cases = await toCases(c.db, rows, me);
  return { cases, people: await c.people.views(cases.flatMap((x) => [x.subjectId, x.reporterId, ...(x.assigneeId ? [x.assigneeId] : []), ...x.timeline.map((t) => t.actorId)]).filter((x) => x !== 'system')) };
}

export const openCaseCount = async (c: Ctx, me: Me): Promise<number | undefined> =>
  may(me, 'report.read', { scope: caseScope() }) ? (await c.db.one(`select count(*) as n from cases where status <> 'resolved' and subject_id <> $1`, [me.id]))!.n : undefined;

async function lockCase(q: Q, me: Me, id: Id): Promise<Row> {
  const r = await q.one('select * from cases where id = $1 for update', [id]);
  if (!r || r.subject_id === me.id) throw notFound('Diesen Fall gibt es nicht.');
  return r;
}

const caseLike = (r: Row) => ({ reporterId: r.reporter_id, subjectId: r.subject_id, status: r.status });

export async function transition(c: Ctx, me: Me, id: Id, event: Exclude<CaseEvent, 'resolve'>) {
  const permission: Permission = event === 'assign' ? 'report.assign' : event === 'escalate' ? 'report.escalate' : 'report.resolve';
  const entry = { permission, scope: caseScope(id), action: `case.${event}`, objectType: 'case', objectId: id, caseId: id };
  await requirePermission(c.db, me, permission, entry);
  const current = await c.db.one('select * from cases where id = $1', [id]);
  if (!current || current.subject_id === me.id) throw notFound('Diesen Fall gibt es nicht.');
  // Handing a case upwards is always possible; taking it is not.
  const d = event === 'escalate' ? { allowed: current.reporter_id !== me.id, reason: 'Du bist an diesem Fall beteiligt' } : mayDecideCase(me.actor, caseLike(current), await loadGrants(c.db, current.subject_id));
  if (!d.allowed) await refuse(c.db, me, entry, d.reason);
  const text = { assign: 'Fall übernommen', 'start-review': 'Prüfung begonnen', escalate: 'An Senior-Moderation eskaliert', reopen: 'Fall wieder geöffnet' }[event];
  await c.db.tx(async (q) => {
    const r = await lockCase(q, me, id);
    const next = nextCase(r.status, event);
    if (!next || r.status !== current.status) throw conflict('Der Fall hat sich inzwischen geändert.');
    await q.run(`update cases set status = $2, assignee_id = case when $3 then $4::uuid when $2 = 'escalated' then null else assignee_id end, resolved_at = null where id = $1`, [id, next, event === 'assign', me.id]);
    await q.run('insert into case_events (case_id, actor_id, text) values ($1, $2, $3)', [id, me.id, text]);
    await audit(q, me, { ...entry, diff: [{ field: 'status', before: r.status, after: next }] });
  });
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

const ACTION_PERMISSION: Record<ModerationActionKind, Permission> = {
  none: 'report.resolve',
  warn: 'user.warn',
  'remove-message': 'message.remove',
  timeout: 'user.timeout',
  'room-ban': 'user.timeout',
  restrict: 'user.timeout',
  suspend: 'user.suspend',
};

export interface ResolveInput {
  action: ModerationActionKind;
  reason: string;
  hours?: number;
  removeMessage?: boolean;
}

export async function resolve(c: Ctx, me: Me, id: Id, input: ResolveInput) {
  const permission = ACTION_PERMISSION[input.action];
  const entry = { permission, scope: caseScope(id), action: `case.resolve.${input.action}`, objectType: 'case', objectId: id, caseId: id, reason: input.reason };
  await requirePermission(c.db, me, 'report.resolve', { ...entry });
  await requirePermission(c.db, me, permission, entry);
  const current = await c.db.one('select * from cases where id = $1', [id]);
  if (!current || current.subject_id === me.id) throw notFound('Diesen Fall gibt es nicht.');
  const d = mayDecideCase(me.actor, caseLike(current), await loadGrants(c.db, current.subject_id));
  if (!d.allowed) await refuse(c.db, me, entry, d.reason);
  if (input.action === 'room-ban' && (!current.channel_id || current.channel_id.startsWith('dm:') || current.channel_id === 'global')) throw invalid('Eine Raumsperre braucht eine Meldung aus einem Raum.');
  if (input.action === 'remove-message' && !current.message_id) throw invalid('Zu dieser Meldung gehört keine Nachricht.');
  const removed = await c.db.tx(async (q) => {
    const r = await lockCase(q, me, id);
    if (!nextCase(r.status, 'resolve') || r.status !== current.status) throw conflict('Der Fall hat sich inzwischen geändert.');
    let removedMessage = false;
    if ((input.action === 'remove-message' || input.removeMessage) && r.message_id) {
      const m = await q.one('select deleted from messages where id = $1', [r.message_id]);
      if (m && !m.deleted) {
        await blank(q, r.message_id, r.channel_id, 'moderation');
        removedMessage = true;
      }
    }
    if (input.action !== 'none') {
      const kind = input.action === 'remove-message' ? 'removal' : input.action;
      const hours = input.action === 'timeout' ? (input.hours ?? 24) : input.action === 'room-ban' ? input.hours : undefined;
      await q.run(
        `insert into sanctions (user_id, kind, room_id, case_id, reason, created_by, expires_at) values ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7))`,
        [r.subject_id, kind, input.action === 'room-ban' ? r.channel_id : null, id, input.reason, me.id, hours ?? null],
      );
      await noteMeasure(q, r.subject_id, kind, input.reason);
    }
    await q.run(`update cases set status = 'resolved', action = $2, reason = $3, resolved_at = now(), assignee_id = coalesce(assignee_id, $4) where id = $1`, [id, input.action, input.reason, me.id]);
    await q.run('insert into case_events (case_id, actor_id, text) values ($1, $2, $3)', [id, me.id, `Abgeschlossen: ${ACTION_LABEL[input.action]}`]);
    // The person who reported learns that it was looked at, not what happened to somebody else.
    await note(q, r.reporter_id, { kind: 'report', text: input.action === 'none' ? `Deine Meldung Nr. ${r.number} wurde geprüft. Wir haben keinen Verstoß festgestellt.` : `Deine Meldung Nr. ${r.number} wurde geprüft. Das Team hat gehandelt. Danke für deinen Hinweis.` });
    await audit(q, me, { ...entry, diff: [{ field: 'status', before: r.status, after: 'resolved' }] });
    return removedMessage;
  });
  ring(c, current.reporter_id);
  if (removed) await publishIds(c, current.channel_id, [current.message_id]);
  if (input.action !== 'none') applySanction(c, current.subject_id, input.action, current.channel_id);
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

/** Makes a decision effective on open connections right away. */
function applySanction(c: Ctx, userId: Id, action: ModerationActionKind, channelId?: Id) {
  if (action === 'suspend') c.hub.closeWhere((x) => x.userId === userId, 4403, 'suspended');
  else {
    if (action === 'room-ban' && channelId) c.hub.unsubscribeUser(userId, channelId);
    c.hub.toUser(userId, { t: 'me' });
    ring(c, userId);
  }
}

/* -------------------------------------------------------------- sanctions */

export async function revokeSanction(c: Ctx, me: Me, id: Id, reason: string) {
  const s = await c.db.one('select * from sanctions where id = $1', [id]);
  const permission: Permission = s?.kind === 'suspend' ? 'user.suspend' : 'user.timeout';
  const entry = { permission, scope: caseScope(s?.case_id ?? undefined), action: 'sanction.revoke', objectType: 'sanction', objectId: id, reason };
  await requirePermission(c.db, me, permission, entry);
  if (!s || s.revoked_at) throw notFound('Diese Maßnahme besteht nicht mehr.');
  if (s.user_id === me.id) await refuse(c.db, me, entry, 'Eigene Maßnahmen hebt eine andere Person auf');
  await c.db.tx(async (q) => {
    await q.run('update sanctions set revoked_at = now(), revoked_by = $2 where id = $1', [id, me.id]);
    await note(q, s.user_id, { kind: 'sanction', text: `Eine Maßnahme gegen dein Konto wurde aufgehoben: ${reason}` });
    await audit(q, me, entry);
  });
  ring(c, s.user_id);
  c.hub.toUser(s.user_id, { t: 'me' });
}

export async function appeal(c: Ctx, me: Me, sanctionId: Id, text: string) {
  const s = await c.db.one('select 1 from sanctions where id = $1 and user_id = $2 and revoked_at is null', [sanctionId, me.id]);
  if (!s) throw notFound('Diese Maßnahme besteht nicht mehr.');
  try {
    await c.db.run('insert into appeals (sanction_id, text) values ($1, $2)', [sanctionId, text]);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Zu dieser Entscheidung liegt schon ein Widerspruch vor.');
    throw e;
  }
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

export async function listAppeals(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'report.handle.escalated', { scope: caseScope(), action: 'appeal.list', objectType: 'appeal', objectId: '*' });
  const rows = await c.db.rows(
    `select a.id, a.text, a.created_at, s.id as sanction_id, s.kind, s.reason, s.user_id, s.created_by, s.created_at as sanctioned_at from appeals a join sanctions s on s.id = a.sanction_id
      where a.status = 'open' and s.user_id <> $1 order by a.created_at limit 100`,
    [me.id],
  );
  return {
    appeals: rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at, kind: r.kind, reason: r.reason, userId: r.user_id, decidedBy: r.created_by, sanctionedAt: r.sanctioned_at, own: r.created_by === me.id })),
    people: await c.people.views(rows.flatMap((r) => [r.user_id, r.created_by]).filter(Boolean)),
  };
}

export async function decideAppeal(c: Ctx, me: Me, id: Id, overturn: boolean, answer: string) {
  const a = await c.db.one('select a.*, s.user_id, s.created_by from appeals a join sanctions s on s.id = a.sanction_id where a.id = $1', [id]);
  const entry = { permission: 'report.handle.escalated' as const, scope: caseScope(), action: overturn ? 'appeal.overturn' : 'appeal.uphold', objectType: 'appeal', objectId: id, reason: answer };
  await requirePermission(c.db, me, 'report.handle.escalated', entry);
  if (!a || a.user_id === me.id) throw notFound('Diesen Widerspruch gibt es nicht.');
  // Four eyes: nobody reviews their own decision.
  if (a.created_by === me.id) await refuse(c.db, me, entry, 'Über einen Widerspruch entscheidet eine andere Person');
  await c.db.tx(async (q) => {
    const n = await q.run(`update appeals set status = $2, answer = $3, decided_by = $4, decided_at = now() where id = $1 and status = 'open'`, [id, overturn ? 'overturned' : 'upheld', answer, me.id]);
    if (!n) throw conflict('Darüber wurde schon entschieden.');
    if (overturn) await q.run('update sanctions set revoked_at = now(), revoked_by = $2 where id = $1', [a.sanction_id, me.id]);
    await note(q, a.user_id, { kind: 'appeal', text: `${overturn ? 'Dein Widerspruch hatte Erfolg. Die Maßnahme ist aufgehoben.' : 'Dein Widerspruch wurde geprüft. Die Entscheidung bleibt bestehen.'} ${answer}` });
    await audit(q, me, entry);
  });
  ring(c, a.user_id);
  c.hub.toUser(a.user_id, { t: 'me' });
}

/* ------------------------------------------------------- people and roles */

export type AccountFilter = 'all' | 'team' | 'sanctioned' | 'new';
const FILTER: Record<AccountFilter, string> = {
  all: 'true',
  team: 'exists (select 1 from role_grants g where g.user_id = u.id and g.revoked_at is null)',
  sanctioned: 'exists (select 1 from sanctions s where s.user_id = u.id and s.revoked_at is null and (s.expires_at is null or s.expires_at > now()))',
  new: `u.created_at > now() - interval '7 days'`,
};
const ACCOUNT_PAGE = 50;

export async function findAccounts(c: Ctx, me: Me, query: string, filter: AccountFilter = 'all', offset = 0) {
  const entry = { action: 'user.search', objectType: 'account', objectId: '*' };
  await requirePermission(c.db, me, 'user.warn', entry);
  // Moderation sees what it needs to decide; the state of roles and security only those who manage them.
  const full = may(me, 'user.suspend');
  const rows = await c.db.rows(
    `select u.id, u.status, u.created_at, u.role_checked_at, (u.totp_enabled_at is not null or exists (select 1 from passkeys k where k.user_id = u.id)) as mfa from users u join profiles p on p.user_id = u.id
      where u.status <> 'deleted' and ($1 = '' or p.nick ilike $2) and ${FILTER[filter]} order by ${filter === 'new' ? 'u.created_at desc' : 'p.nick'} limit $3 offset $4`,
    [query, `%${query.replace(/[\\%_]/g, '\\$&')}%`, ACCOUNT_PAGE + 1, offset],
  );
  const more = rows.length > ACCOUNT_PAGE;
  rows.length = Math.min(rows.length, ACCOUNT_PAGE);
  const ids = rows.map((r) => r.id);
  const grants = await c.db.rows('select * from role_grants where user_id = any($1) and revoked_at is null', [ids]);
  const sanctions = await c.db.rows('select * from sanctions where user_id = any($1) and revoked_at is null and (expires_at is null or expires_at > now()) order by created_at desc', [ids]);
  return {
    // No e-mail address and no private data: not needed for these tasks.
    accounts: rows.map((r) => ({
      id: r.id as Id,
      status: r.status as string,
      createdAt: r.created_at as number,
      roleChecked: full ? !!r.role_checked_at : undefined,
      mfa: full ? (r.mfa as boolean) : undefined,
      grants: grants.filter((g) => g.user_id === r.id).map((g) => ({ id: g.id as Id, role: g.role as Role, scopeKind: g.scope_kind as string, scopeId: (g.scope_id ?? undefined) as Id | undefined })),
      sanctions: sanctions.filter((s) => s.user_id === r.id).map((s) => ({ id: s.id as Id, kind: s.kind as string, reason: s.reason as string, createdAt: s.created_at as number, expiresAt: (s.expires_at ?? undefined) as number | undefined })),
    })),
    people: await c.people.views(ids),
    more,
  };
}

/** Course of an account: decisions, reports about it and recognition. Never messages or addresses. */
export async function accountHistory(c: Ctx, me: Me, userId: Id) {
  await requirePermission(c.db, me, 'user.warn', { action: 'user.history', objectType: 'account', objectId: userId });
  if (userId === me.id) throw forbidden('Über dich selbst entscheidet eine andere Person.');
  const [sanctions, cases, profile] = await Promise.all([
    c.db.rows('select s.*, a.status as appeal from sanctions s left join appeals a on a.sanction_id = s.id where s.user_id = $1 order by s.created_at desc limit 50', [userId]),
    c.db.rows('select number, category, status, action, created_at from cases where subject_id = $1 and reporter_id <> $2 order by created_at desc limit 50', [userId, me.id]),
    c.db.one('select titles from profiles where user_id = $1', [userId]),
  ]);
  if (!profile) throw notFound('Dieses Profil gibt es nicht.');
  return {
    sanctions: sanctions.map((s) => ({ id: s.id as Id, kind: s.kind as string, reason: s.reason as string, by: (s.created_by ?? undefined) as Id | undefined, createdAt: s.created_at as number, expiresAt: (s.expires_at ?? undefined) as number | undefined, revokedAt: (s.revoked_at ?? undefined) as number | undefined, appeal: (s.appeal ?? undefined) as string | undefined })),
    cases: cases.map((r) => ({ number: r.number as number, category: r.category as ReportCategory, status: r.status as string, action: (r.action ?? undefined) as ModerationActionKind | undefined, createdAt: r.created_at as number })),
    titles: profile.titles as string[],
    people: await c.people.views(sanctions.map((s) => s.created_by).filter(Boolean)),
  };
}

/** Lost phone: removes authenticator, recovery codes and passkeys. The password stays necessary. */
export async function resetSecondFactor(c: Ctx, me: Me, userId: Id, reason: string) {
  const entry = { permission: 'user.manage' as const, action: 'account.2fa-reset', objectType: 'account', objectId: userId, reason };
  await requirePermission(c.db, me, 'user.manage', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Für dich selbst: im eigenen Profil');
  await assertBelow(c, me, userId, entry);
  await c.db.tx(async (q) => {
    const n = await q.run(`update users set totp_enabled_at = null, totp_secret = null, totp_last_step = null, recovery_hashes = '{}' where id = $1 and status <> 'deleted'`, [userId]);
    if (!n) throw notFound('Dieses Profil gibt es nicht.');
    await q.run('delete from sessions where user_id = $1', [userId]);
    await q.run('delete from passkeys where user_id = $1', [userId]);
    await note(q, userId, { kind: 'security', text: 'Das Team hat deinen zweiten Faktor und deine Passkeys zurückgesetzt. Richte sie bitte neu ein.', url: '/profile' });
    await audit(q, me, entry);
  });
  c.hub.closeWhere((x) => x.userId === userId);
}

/**
 * Forgotten password. With mail the link goes to the person only; without mail the team passes it
 * on. It works once and for one hour, the second factor stays in force, and the person is told.
 */
export async function passwordLink(c: Ctx, me: Me, userId: Id, reason: string): Promise<{ url: string | null }> {
  const entry = { permission: 'user.manage' as const, action: 'account.password-link', objectType: 'account', objectId: userId, reason };
  await requirePermission(c.db, me, 'user.manage', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Für dich selbst: im eigenen Profil');
  await assertBelow(c, me, userId, entry);
  const u = await c.db.one(`select email from users where id = $1 and status <> 'deleted'`, [userId]);
  if (!u) throw notFound('Dieses Profil gibt es nicht.');
  const token = await c.db.tx(async (q) => {
    const t = await mailToken(q, userId, 'reset', 1);
    await note(q, userId, { kind: 'security', text: 'Das Team hat einen Link für ein neues Passwort erstellt. Du hast nicht darum gebeten? Melde dich beim Team.', url: '/profile' });
    await audit(q, me, entry);
    return t;
  });
  ring(c, userId);
  const url = `${c.cfg.APP_ORIGIN}/#/reset/${token}`;
  if (!c.mail.enabled) return { url };
  await c.mail.send(u.email, 'Neues Passwort festlegen', `Das Team hat dir einen Link für ein neues Passwort erstellt (1 Stunde gültig):\n${url}`);
  return { url: null };
}

export async function sanctionDirectly(c: Ctx, me: Me, userId: Id, action: 'warn' | 'timeout' | 'restrict' | 'suspend', reason: string, hours?: number) {
  const permission = ACTION_PERMISSION[action];
  const entry = { permission, action: `user.${action}`, objectType: 'account', objectId: userId, reason };
  await requirePermission(c.db, me, permission, entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Nicht gegen dich selbst');
  const grants = await loadGrants(c.db, userId);
  if (seniority(grants) > 0 && seniority(me.actor.grants) <= seniority(grants)) await refuse(c.db, me, entry, 'Teammitglieder prüft nur eine höhere Rolle');
  if (!(await c.people.get(userId))) throw notFound('Dieses Profil gibt es nicht.');
  await c.db.tx(async (q) => {
    await q.run('insert into sanctions (user_id, kind, reason, created_by, expires_at) values ($1, $2, $3, $4, now() + make_interval(hours => $5))', [userId, action, reason, me.id, action === 'timeout' ? (hours ?? 24) : null]);
    await noteMeasure(q, userId, action, reason);
    await audit(q, me, entry);
  });
  applySanction(c, userId, action);
}

/** The separate suitability check. It is recorded who confirmed it, never by the person themselves. */
export async function setRoleCheck(c: Ctx, me: Me, userId: Id, on: boolean, reason: string) {
  const entry = { permission: 'role.assign' as const, action: on ? 'role.check' : 'role.uncheck', objectType: 'account', objectId: userId, reason };
  await requirePermission(c.db, me, 'role.assign', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Keine Eigenzuweisung');
  await assertBelow(c, me, userId, entry);
  await c.db.tx(async (q) => {
    await q.run('update users set role_checked_at = case when $2 then now() end, role_checked_by = case when $2 then $3::uuid end where id = $1', [userId, on, me.id]);
    await audit(q, me, entry);
  });
  c.people.invalidate(userId);
  c.hub.toUser(userId, { t: 'me' });
}

async function assertBelow(c: Ctx, me: Me, userId: Id, entry: Parameters<typeof refuse>[2]) {
  if (seniority(await loadGrants(c.db, userId)) >= seniority(me.actor.grants) && !me.actor.grants.some((g) => g.role === 'owner')) await refuse(c.db, me, entry, 'Nur eine höhere Rolle darf das ändern');
}

export async function grantRole(c: Ctx, me: Me, userId: Id, role: Role, roomId: Id | undefined, reason: string) {
  const entry = { permission: 'role.assign' as const, action: 'role.grant', objectType: 'account', objectId: userId, reason, diff: [{ field: 'role', after: roomId ? `${role} (${roomId})` : role }] };
  await requirePermission(c.db, me, 'role.assign', entry);
  const target = await c.db.one(`select role_checked_at from users where id = $1 and status = 'active'`, [userId]);
  if (!target) throw notFound('Dieses Profil gibt es nicht.');
  const d = canAssignRole(me.actor, userId, role, !!target.role_checked_at);
  if (!d.allowed) await refuse(c.db, me, entry, d.reason);
  if (role === 'member') throw invalid('Mitglied ist jede Person automatisch.');
  if (seniority([{ role }]) >= seniority(me.actor.grants) && !me.actor.grants.some((g) => g.role === 'owner')) await refuse(c.db, me, entry, 'Nur niedrigere Rollen als die eigene');
  await assertBelow(c, me, userId, entry);
  if (role === 'host' && !roomId) throw invalid('Ein Host braucht einen Raum.');
  try {
    await c.db.tx(async (q) => {
      await q.run('insert into role_grants (user_id, role, scope_kind, scope_id, granted_by) values ($1, $2, $3, $4, $5)', [userId, role, roomId ? 'room' : 'global', roomId ?? null, me.id]);
      if (role === 'host') {
        const n = await q.run('update rooms set host_id = $2 where id = $1', [roomId, userId]);
        if (!n) throw notFound('Diesen Raum gibt es nicht.');
        await q.run('insert into room_members (room_id, user_id) values ($1, $2) on conflict do nothing', [roomId, userId]);
      }
      await note(q, userId, { kind: 'role', text: 'Du hast eine neue Aufgabe im Team. Sie wirkt mit zweitem Faktor oder Passkey.', url: '/council' });
      await audit(q, me, entry);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Diese Rolle ist schon vergeben.');
    throw e;
  }
  await rolesChanged(c, userId);
}

export async function revokeRole(c: Ctx, me: Me, grantId: Id, reason: string) {
  const g = await c.db.one('select * from role_grants where id = $1 and revoked_at is null', [grantId]);
  const entry = { permission: 'role.assign' as const, action: 'role.revoke', objectType: 'account', objectId: g?.user_id ?? grantId, reason, diff: [{ field: 'role', before: g?.role }] };
  await requirePermission(c.db, me, 'role.assign', entry);
  if (!g) throw notFound('Diese Rolle ist nicht mehr vergeben.');
  if (g.user_id !== me.id) await assertBelow(c, me, g.user_id, entry);
  await c.db.tx(async (q) => {
    if (g.role === 'owner') {
      await q.run('select pg_advisory_xact_lock(727101)');
      const { n } = (await q.one(`select count(*) as n from role_grants where role = 'owner' and revoked_at is null`))!;
      if (n <= 1) throw conflict('Die letzte Owner-Rolle kann nicht entzogen werden.');
    }
    await q.run('update role_grants set revoked_at = now(), revoked_by = $2 where id = $1', [grantId, me.id]);
    if (g.role === 'host') await q.run('update rooms set host_id = null where id = $1 and host_id = $2', [g.scope_id, g.user_id]);
    await audit(q, me, entry);
  });
  await rolesChanged(c, g.user_id);
}

async function rolesChanged(c: Ctx, userId: Id) {
  c.people.invalidate(userId);
  c.hub.presenceChanged(userId);
  // The team flag of open connections is decided at connect time.
  c.hub.closeWhere((x) => x.userId === userId, 4000, 'rights changed');
}

/* ---------------------------------------------------------------- invites */

export async function listInvites(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'invite.manage', { action: 'invite.list', objectType: 'invite', objectId: '*' });
  return (await c.db.rows('select * from invites order by created_at desc limit 100')).map((r) => ({ id: r.id, label: r.label, maxUses: r.max_uses, uses: r.uses, expiresAt: r.expires_at, revokedAt: r.revoked_at ?? undefined, createdAt: r.created_at }));
}

/** The code is shown once and stored only as a hash. */
export async function createInvite(q: Q, by: Me | null, label: string, maxUses: number, days: number): Promise<{ id: Id; code: string }> {
  const code = readableCode();
  const r = (await q.one('insert into invites (code_hash, label, max_uses, expires_at, created_by) values ($1, $2, $3, now() + make_interval(days => $4), $5) returning id', [codeHash(code), label, maxUses, days, by?.id ?? null]))!;
  await audit(q, by, { permission: 'invite.manage', action: 'invite.create', objectType: 'invite', objectId: r.id, diff: [{ field: 'maxUses', after: String(maxUses) }] });
  return { id: r.id, code };
}

export async function revokeInvite(c: Ctx, me: Me, id: Id) {
  const entry = { permission: 'invite.manage' as const, action: 'invite.revoke', objectType: 'invite', objectId: id };
  await requirePermission(c.db, me, 'invite.manage', entry);
  await c.db.tx(async (q) => {
    if (!(await q.run('update invites set revoked_at = now() where id = $1 and revoked_at is null', [id]))) throw notFound('Diese Einladung gilt nicht mehr.');
    await audit(q, me, entry);
  });
}

/* ------------------------------------------------------------------ audit */

export async function listAudit(c: Ctx, me: Me, o: { before?: number; q?: string; outcome?: 'success' | 'denied' | 'error' } = {}) {
  await requirePermission(c.db, me, 'audit.read', { action: 'audit.read', objectType: 'audit', objectId: '*' });
  const rows = await c.db.rows(
    `select * from audit_events where ($1::bigint is null or id < $1) and ($2::text is null or outcome = $2)
       and ($3::text is null or action ilike $3 or object_id ilike $3 or reason ilike $3 or actor_id in (select user_id from profiles where nick ilike $3))
     order by id desc limit 101`,
    [o.before ?? null, o.outcome ?? null, o.q ? `%${o.q.replace(/[\\%_]/g, '\\$&')}%` : null],
  );
  const items: AuditEvent[] = rows.slice(0, 100).map((r) => ({
    id: String(r.id),
    at: new Date(r.at).toISOString(),
    actorId: r.actor_id ?? 'system',
    actorRoles: r.actor_roles,
    permission: r.permission,
    scope: r.scope,
    action: r.action,
    objectType: r.object_type,
    objectId: r.object_id,
    caseId: r.case_id ?? undefined,
    reason: r.reason ?? undefined,
    outcome: r.outcome,
    diff: r.diff ?? undefined,
  }));
  return { items, more: rows.length > 100, people: await c.people.views(rows.map((r) => r.actor_id).filter(Boolean)) };
}

/* ------------------------------------------------------------------ rooms */

export interface RoomPatch {
  name?: string;
  description?: string;
  rules?: string[];
  announcement?: string | null;
  slowModeSeconds?: number;
  status?: 'active' | 'closed' | 'archived';
  category?: 'lounge' | 'topic';
  position?: number;
  maxLength?: number;
}

const ROOM_ROW = 'select r.*, true as joined from rooms r where id = $1';

export async function updateRoom(c: Ctx, me: Me, id: Id, p: RoomPatch, reason: string) {
  const room = await c.db.one(ROOM_ROW, [id]);
  const scope = { kind: 'room' as const, id };
  const own = room?.host_id === me.id;
  const entry = (permission: Permission, action: string) => ({ permission, scope, action, objectType: 'room', objectId: id, reason });
  const text = p.name !== undefined || p.description !== undefined || p.rules !== undefined || p.announcement !== undefined;
  const layout = p.category !== undefined || p.position !== undefined || p.maxLength !== undefined;
  const editPermission: Permission = own && !may(me, 'room.update', { scope }) ? 'room.update.own' : 'room.update';
  if (text) await requirePermission(c.db, me, editPermission, entry(editPermission, 'room.update'), { scope, ownerId: room?.host_id });
  // Order, area and length concern all rooms, so they are not a host's decision.
  if (layout) await requirePermission(c.db, me, 'room.update', entry('room.update', 'room.update'));
  // A host may calm down their own room.
  const slowPermission: Permission = own && !may(me, 'room.slowmode', { scope }) ? 'room.update.own' : 'room.slowmode';
  if (p.slowModeSeconds !== undefined) await requirePermission(c.db, me, slowPermission, entry(slowPermission, 'room.slowmode'), { scope, ownerId: room?.host_id });
  if (p.status !== undefined) await requirePermission(c.db, me, 'room.close', entry('room.close', 'room.status'));
  if (!room) throw notFound('Diesen Raum gibt es nicht.');
  if (id === 'global' && (p.status !== undefined || p.name !== undefined || p.category !== undefined || p.position !== undefined)) throw invalid('Der Global Chat bleibt bestehen.');
  const diff = (
    [
      ['name', room.name, p.name],
      ['description', room.description, p.description],
      ['announcement', room.announcement, p.announcement],
      ['rules', room.rules.length, p.rules && p.rules.length],
      ['slowModeSeconds', room.slow_mode, p.slowModeSeconds],
      ['status', room.status, p.status],
      ['category', room.category, p.category],
      ['position', room.position, p.position],
      ['maxLength', room.max_length, p.maxLength],
    ] as const
  )
    .filter(([, b, a]) => a !== undefined && a !== b)
    .map(([field, b, a]) => ({ field, before: String(b ?? ''), after: String(a ?? '') }));
  if (!diff.length && !p.rules) return;
  await c.db.tx(async (q) => {
    await q.run(
      `update rooms set name = coalesce($2, name), description = coalesce($3, description), rules = coalesce($4, rules),
         announcement = case when $5 then $6 else announcement end, slow_mode = coalesce($7, slow_mode), status = coalesce($8, status),
         category = coalesce($9, category), position = coalesce($10, position), max_length = coalesce($11, max_length) where id = $1`,
      [id, p.name ?? null, p.description ?? null, p.rules ?? null, p.announcement !== undefined, p.announcement || null, p.slowModeSeconds ?? null, p.status ?? null, p.category ?? null, p.position ?? null, p.maxLength ?? null],
    );
    await audit(q, me, { ...entry(layout ? 'room.update' : text ? editPermission : p.status !== undefined ? 'room.close' : slowPermission, p.status !== undefined ? 'room.status' : text || layout ? 'room.update' : 'room.slowmode'), diff });
  });
  await roomChanged(c, id);
}

async function roomChanged(c: Ctx, id: Id) {
  const { joined: _j, ...room } = toRoom((await c.db.one(ROOM_ROW, [id]))!);
  c.hub.toAll({ t: 'room', room });
}

export async function propose(c: Ctx, me: Me, name: string, description: string) {
  if (!may(me, 'room.propose')) throw forbidden();
  await throttle(c.db, `propose:${me.id}`, 3, 86_400, 'Heute hast du schon mehrere Räume vorgeschlagen.');
  await c.db.run('insert into room_proposals (user_id, name, description) values ($1, $2, $3)', [me.id, name, description]);
}

export async function listProposals(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'room.create', { action: 'room.proposals', objectType: 'proposal', objectId: '*' });
  const rows = await c.db.rows(`select * from room_proposals where status = 'submitted' order by created_at limit 100`);
  return { proposals: rows.map((r) => ({ id: r.id, name: r.name, description: r.description, userId: r.user_id, at: r.created_at })), people: await c.people.views(rows.map((r) => r.user_id)) };
}

export async function decideProposal(c: Ctx, me: Me, id: Id, approve: boolean, category: 'lounge' | 'topic', answer: string) {
  const entry = { permission: 'room.create' as const, action: approve ? 'room.approve' : 'room.reject', objectType: 'proposal', objectId: id, reason: answer };
  await requirePermission(c.db, me, 'room.create', entry);
  let proposer: Id | null = null;
  const roomId = await c.db.tx(async (q) => {
    const p = await q.one(`select * from room_proposals where id = $1 and status = 'submitted' for update`, [id]);
    if (!p) throw notFound('Dieser Vorschlag ist schon erledigt.');
    let created: Id | null = null;
    if (approve) created = await insertRoom(q, p.name, p.description, category);
    await q.run('update room_proposals set status = $2, room_id = $3, answer = $4, decided_by = $5, decided_at = now() where id = $1', [id, approve ? 'approved' : 'rejected', created, answer, me.id]);
    if (approve && p.user_id !== me.id) await contribution(q, p.user_id, `proposal:${id}`, me.id, 'Raumvorschlag umgesetzt');
    await note(q, p.user_id, { kind: 'proposal', text: `${approve ? `Dein Raum „${p.name}“ ist eröffnet.` : `Dein Vorschlag „${p.name}“ wird nicht umgesetzt.`} ${answer}`, url: created ? `/rooms/${created}` : '/rooms' });
    proposer = p.user_id;
    await audit(q, me, entry);
    return created;
  });
  if (proposer) ring(c, proposer);
  if (roomId) await roomChanged(c, roomId);
}

async function insertRoom(q: Q, name: string, description: string, category: 'lounge' | 'topic'): Promise<Id> {
  const base = name.toLowerCase().normalize('NFD').replace(/ß/g, 'ss').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'raum';
  const { n } = (await q.one('select count(*) as n from rooms'))!;
  const slug = (await q.one('select 1 from rooms where slug = $1 or id = $2', [base, `r-${base}`])) ? `${base}-${n + 1}` : base;
  const id = `r-${slug}`;
  await q.run(`insert into channels (id, kind) values ($1, 'room')`, [id]);
  await q.run('insert into rooms (id, slug, name, description, category, hue, glyph) values ($1, $2, $3, $4, $5, $6, $7)', [id, slug, name, description, category, (n * 67 + 30) % 360, [...name][0]!.toUpperCase()]);
  return id;
}

export async function createRoom(c: Ctx, me: Me, name: string, description: string, category: 'lounge' | 'topic') {
  const entry = { permission: 'room.create' as const, action: 'room.create', objectType: 'room', objectId: name };
  await requirePermission(c.db, me, 'room.create', entry);
  const id = await c.db.tx(async (q) => {
    const created = await insertRoom(q, name, description, category);
    await audit(q, me, { ...entry, objectId: created });
    return created;
  });
  await roomChanged(c, id);
  return id;
}
