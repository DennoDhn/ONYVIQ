import { canAssignRole, canSomewhere, mayDecideCase, seniority, type Permission } from '../../src/domain/permissions';
import { nextCase, type CaseEvent } from '../../src/domain/stateMachines';
import { excerpt } from '../../src/domain/text';
import type { AuditEvent, CasePriority, Id, ModerationActionKind, ModerationCase, ReportCategory, Role, Scope } from '../../src/domain/types';
import { hiddenRooms, isSealed, needsClearance, roomScope, SEALED_SQL } from './access';
import { audit, refuse, requirePermission } from './audit';
import { blank, publishIds } from './chat';
import { codeHash, readableCode } from './crypto';
import type { Ctx } from './ctx';
import { mailToken, tokenKey } from './account';
import { isUniqueViolation, type Q, type Row } from './db';
import { AppError, conflict, forbidden, invalid, notFound } from './errors';
import { templates } from './mailTemplates';
import { mailMac, validAddress } from './outbox';
import { note, noteMeasure, ring } from './notices';
import { loadGrants, may, type Me } from './session';
import { roomChanged } from './rooms';
import { throttle } from './throttle';
import { admit, endAreaMembership, grantRoom } from './trust';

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

export type ReportObject = { type: 'event' | 'listing' | 'traffic'; id: Id };
const OBJECT: Record<ReportObject['type'], string> = {
  event: `select coalesce(created_by, host_id) as author, title || E'\\n' || description as text, room_id from community_events where id = $1 and status = 'approved'`,
  listing: `select author_id as author, title || E'\\n' || body as text, null as room_id from listings where id = $1 and status = 'active'`,
  traffic: `select author_id as author, place || E'\\n' || details as text, null as room_id from traffic_reports where id = $1 and status = 'active'`,
};
/** Three different people about the same thing: it moves up, and the case says so. */
const MANY = 3;

export async function report(c: Ctx, me: Me, input: { category: ReportCategory; subjectId?: Id; messageId?: Id; object?: ReportObject; note?: string }): Promise<{ number: number }> {
  if (input.object) {
    const o = await c.db.one(OBJECT[input.object.type], [input.object.id]);
    if (!o || (o.room_id && (await hiddenRooms(c.db, me)).includes(o.room_id))) throw notFound('Diesen Eintrag gibt es nicht mehr.');
    if (!o.author) throw notFound('Dieses Profil gibt es nicht.');
    return file(c, me, { ...input, subjectId: o.author, text: o.text });
  }
  if (!input.subjectId) throw invalid('Bitte wähle, wen oder was du melden möchtest.');
  return file(c, me, { ...input, subjectId: input.subjectId });
}

async function file(c: Ctx, me: Me, input: { category: ReportCategory; subjectId: Id; messageId?: Id; object?: ReportObject; text?: string; note?: string }): Promise<{ number: number }> {
  const alias = input.subjectId.startsWith('a:');
  if (alias && !input.messageId) throw invalid('Ein Pseudonym lässt sich nur mit einer Nachricht melden.');
  if (!alias) {
    if (input.subjectId === me.id) throw invalid('Dich selbst kannst du nicht melden.');
    const subject = await c.people.get(input.subjectId);
    if (!subject || subject.deleted) throw notFound('Dieses Profil gibt es nicht.');
  }
  await throttle(c.db, `report:${me.id}`, 20, 86_400, 'Du hast heute schon viele Meldungen gesendet. Bei Gefahr wende dich bitte an 110 oder 112.');
  let msg: Row | undefined;
  if (input.messageId) {
    // Only what the reporter can see themselves, and only the one message.
    msg = await c.db.one(
      `select m.* from messages m where m.id = $1 and case when $5 then m.alias_id::text = $2 else m.author_id::text = $2 and m.alias_id is null end and m.channel_id <> all($4)
         and (m.channel_id not like 'dm:%' or exists (select 1 from conversations v where v.channel_id = m.channel_id and $3 in (v.user_a, v.user_b)))`,
      [input.messageId, alias ? input.subjectId.slice(2) : input.subjectId, me.id, await hiddenRooms(c.db, me), alias],
    );
    if (!msg) throw notFound('Diese Nachricht gibt es nicht.');
    if (msg.author_id === me.id) throw invalid('Dich selbst kannst du nicht melden.');
    if (!msg.author_id) throw notFound('Dieses Profil gibt es nicht.');
  }
  const subjectId: Id = msg?.author_id ?? input.subjectId;
  const priority = PRIORITY[input.category];
  try {
    const row = await c.db.tx(async (q) => {
      const r = (await q.one(
        `insert into cases (category, priority, status, reporter_id, subject_id, message_id, channel_id, excerpt, note, object_type, object_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id, number`,
        [input.category, priority, priority === 'critical' ? 'escalated' : 'open', me.id, subjectId, msg?.id ?? null, msg?.channel_id ?? null, msg ? excerpt(msg.text, 2000) || null : input.text ? excerpt(input.text, 2000) : null, input.note?.trim().slice(0, 500) || null, input.object?.type ?? null, input.object?.id ?? null],
      ))!;
      await q.run(`insert into case_events (case_id, actor_id, text) values ($1, $2, 'Meldung eingegangen')`, [r.id, me.id]);
      const about = msg ? ['message_id', msg.id] : input.object ? ['object_id', input.object.id] : ['subject_id', subjectId];
      const others = await q.rows(`select id, status, reporter_id from cases where ${about[0]} = $1 and status <> 'resolved' and created_at > now() - interval '7 days'${msg || input.object ? '' : ' and message_id is null and object_id is null'}`, [about[1]]);
      const people = new Set(others.map((x) => x.reporter_id)).size;
      if (people >= MANY) {
        await q.run(`update cases set priority = 'high' where id = any($1) and priority in ('low', 'normal')`, [others.map((x) => x.id)]);
        await q.run(`insert into case_events (case_id, text) values ($1, $2)`, [r.id, `Von ${people} Personen gemeldet`]);
      }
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

const caseScope = (id?: Id): Scope => ({ kind: 'case', id });

/**
 * Cases from a protected room belong to the people assigned to it. Everybody else on the team
 * learns only how many are waiting there. `rm` is the room of the case.
 */
const CASES = `select k.*, to_jsonb(rm) as room, ${SEALED_SQL} as sealed from cases k left join rooms rm on rm.id = k.channel_id`;
function caseFilter(me: Me): { sql: string; args: [boolean, Id[], Id[]] } {
  const of = (kind: 'room' | 'area') => me.actor.grants.filter((g) => g.scope.kind === kind && g.scope.id && may(me, 'report.read', { scope: { ...g.scope, sealed: true } })).map((g) => g.scope.id!);
  return { sql: `(($1 and ${SEALED_SQL} is not true) or rm.id = any($2) or rm.area_id = any($3))`, args: [may(me, 'report.read', { scope: caseScope() }), of('room'), of('area')] };
}
/** The scope that decides about one case. */
const scopeOf = (me: Me, r: Row): Scope => {
  if (!r.room) return caseScope(r.id);
  const room = roomScope(r.room);
  return room.sealed || (!may(me, 'report.read', { scope: caseScope(r.id) }) && may(me, 'report.read', { scope: room })) ? room : caseScope(r.id);
};
async function loadCase(c: Ctx, me: Me, id: Id, permission: Permission, entry: Omit<Parameters<typeof requirePermission>[3], 'scope'>): Promise<Row & { scope: Scope }> {
  const r = await c.db.one(`${CASES} where k.id = $1`, [id]);
  const scope = r ? scopeOf(me, r) : caseScope(id);
  await requirePermission(c.db, me, permission, { ...entry, scope });
  if (!r || r.subject_id === me.id) throw notFound('Diesen Fall gibt es nicht.');
  return { ...r, scope };
}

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
    object: r.object_type ? { type: r.object_type, id: r.object_id } : undefined,
    note: r.note ?? undefined,
    assigneeId: r.assignee_id ?? undefined,
    action: r.action ?? undefined,
    reason: r.reason ?? undefined,
    createdAt: r.created_at,
    conflict: r.reporter_id === me.id || undefined,
    sealed: r.sealed || undefined,
    timeline: events.filter((e) => e.case_id === r.id).map((e) => ({ at: e.at, actorId: e.actor_id ?? 'system', text: e.text })),
  }));
}

export async function listCases(c: Ctx, me: Me, all: boolean) {
  if (!canSomewhere(me.actor, 'report.read')) await requirePermission(c.db, me, 'report.read', { scope: caseScope(), action: 'case.list', objectType: 'case', objectId: '*' });
  const f = caseFilter(me);
  // Team members never see cases about themselves, not even that they exist.
  const rows = await c.db.rows(
    `${CASES} where ${f.sql} and k.subject_id <> $4 and ($5 or k.status <> 'resolved')
      order by k.status = 'resolved', array_position(array['critical', 'high', 'normal', 'low'], k.priority), k.created_at limit 200`,
    [...f.args, me.id, all],
  );
  // For the senior team: that something is waiting elsewhere, without any detail.
  const elsewhere = may(me, 'report.handle.escalated', { scope: caseScope() }) ? (await c.db.one(`select count(*) as n from cases k join rooms rm on rm.id = k.channel_id where k.status <> 'resolved' and ${SEALED_SQL} and not ${f.sql} and k.subject_id <> $4`, [...f.args, me.id]))!.n : 0;
  const cases = await toCases(c.db, rows, me);
  return { cases, elsewhere: elsewhere as number, people: await c.people.views(cases.flatMap((x) => [x.subjectId, x.reporterId, ...(x.assigneeId ? [x.assigneeId] : []), ...x.timeline.map((t) => t.actorId)]).filter((x) => x !== 'system')) };
}

export async function openCaseCount(c: Ctx, me: Me): Promise<number | undefined> {
  if (!canSomewhere(me.actor, 'report.read')) return undefined;
  const f = caseFilter(me);
  return (await c.db.one(`select count(*) as n from cases k left join rooms rm on rm.id = k.channel_id where k.status <> 'resolved' and ${f.sql} and k.subject_id <> $4`, [...f.args, me.id]))!.n;
}

async function lockCase(q: Q, me: Me, id: Id): Promise<Row> {
  const r = await q.one('select * from cases where id = $1 for update', [id]);
  if (!r || r.subject_id === me.id) throw notFound('Diesen Fall gibt es nicht.');
  return r;
}

const caseLike = (r: Row) => ({ reporterId: r.reporter_id, subjectId: r.subject_id, status: r.status });

export async function transition(c: Ctx, me: Me, id: Id, event: Exclude<CaseEvent, 'resolve'>) {
  const permission: Permission = event === 'assign' ? 'report.assign' : event === 'escalate' ? 'report.escalate' : 'report.resolve';
  const base = { action: `case.${event}`, objectType: 'case', objectId: id, caseId: id };
  const current = await loadCase(c, me, id, permission, base);
  const entry = { ...base, permission, scope: current.scope };
  // Handing a case upwards is always possible; taking it is not.
  const d = event === 'escalate' ? { allowed: current.reporter_id !== me.id, reason: 'Du bist an diesem Fall beteiligt' } : mayDecideCase(me.actor, caseLike(current), await loadGrants(c.db, current.subject_id), current.scope);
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
  const base = { action: `case.resolve.${input.action}`, objectType: 'case', objectId: id, caseId: id, reason: input.reason };
  const current = await loadCase(c, me, id, 'report.resolve', base);
  // Whoever looks after single rooms decides about those rooms. What concerns the whole account needs a role for the whole platform.
  const wide = input.action === 'timeout' || input.action === 'restrict' || input.action === 'suspend';
  const entry = { ...base, permission, scope: current.scope };
  await requirePermission(c.db, me, permission, entry, { scope: wide ? caseScope(id) : current.scope });
  const sealed = isSealed(current.room ?? { requires: [] }) ? (current.channel_id as Id) : null;
  const d = mayDecideCase(me.actor, caseLike(current), await loadGrants(c.db, current.subject_id), current.scope);
  if (!d.allowed) await refuse(c.db, me, entry, d.reason);
  if (input.action === 'room-ban' && (!current.channel_id || current.channel_id.startsWith('dm:') || current.channel_id === 'global')) throw invalid('Eine Raumsperre braucht eine Meldung aus einem Raum.');
  if (input.action === 'remove-message' && !current.message_id && !current.object_id) throw invalid('Zu dieser Meldung gehört keine Nachricht.');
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
    // Something other than a message disappears from its list in the same way.
    if ((input.action === 'remove-message' || input.removeMessage) && r.object_id) await removeObject(q, me, { type: r.object_type, id: r.object_id }, input.reason);
    if (input.action !== 'none') {
      const kind = input.action === 'remove-message' ? 'removal' : input.action;
      const hours = input.action === 'timeout' ? (input.hours ?? 24) : input.action === 'room-ban' ? input.hours : undefined;
      await q.run(
        `insert into sanctions (user_id, kind, room_id, case_id, reason, created_by, expires_at, sealed_room) values ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7), $8)`,
        [r.subject_id, kind, input.action === 'room-ban' ? r.channel_id : null, id, input.reason, me.id, hours ?? null, sealed],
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
  if (current.object_id) c.hub.toAll({ t: current.object_type === 'traffic' ? 'traffic' : 'events' });
  if (removed) await publishIds(c, current.channel_id, [current.message_id]);
  if (input.action !== 'none') applySanction(c, current.subject_id, input.action, current.channel_id);
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

async function removeObject(q: Q, me: Me, o: ReportObject, reason: string) {
  if (o.type === 'traffic') await q.run(`update traffic_reports set status = 'removed', updated_at = now() where id = $1`, [o.id]);
  else if (o.type === 'listing') await q.run(`update listings set status = 'rejected', reason = $2, decided_by = case when author_id = $3 then decided_by else $3 end, updated_at = now() where id = $1`, [o.id, reason.slice(0, 300), me.id]);
  else {
    const e = await q.one(`update community_events set status = 'cancelled', note = $2, decided_by = $3 where id = $1 and status <> 'cancelled' returning title`, [o.id, '', me.id]);
    if (e) for (const u of await q.rows('select user_id from event_guests where event_id = $1 union select user_id from event_reminders where event_id = $1', [o.id])) await note(q, u.user_id, { kind: 'event', text: `„${e.title}“ wurde abgesagt.`, url: '/termine' });
  }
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
  const s = await c.db.one(`select s.*, to_jsonb(rm) as room from sanctions s left join rooms rm on rm.id = s.sealed_room where s.id = $1`, [id]);
  const permission: Permission = s?.kind === 'suspend' ? 'user.suspend' : 'user.timeout';
  const entry = { permission, scope: s?.room ? roomScope(s.room) : caseScope(s?.case_id ?? undefined), action: 'sanction.revoke', objectType: 'sanction', objectId: id, reason };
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

/** Objections against decisions from protected rooms go to their senior moderators or to those who decide about complaints. */
const mayReview = (me: Me, room: Row | null) => (room ? may(me, 'report.handle.escalated', { scope: roomScope(room) }) || may(me, 'trust.appeal') : may(me, 'report.handle.escalated', { scope: caseScope() }));

export async function listAppeals(c: Ctx, me: Me) {
  if (!canSomewhere(me.actor, 'report.handle.escalated')) await requirePermission(c.db, me, 'report.handle.escalated', { scope: caseScope(), action: 'appeal.list', objectType: 'appeal', objectId: '*' });
  const rows = (await c.db.rows(
    `select to_jsonb(rm) as room, a.id, a.text, a.created_at, s.id as sanction_id, s.kind, s.reason, s.user_id, s.created_by, s.created_at as sanctioned_at from appeals a join sanctions s on s.id = a.sanction_id left join rooms rm on rm.id = s.sealed_room
      where a.status = 'open' and s.user_id <> $1 order by a.created_at limit 100`,
    [me.id],
  )).filter((r) => mayReview(me, r.room));
  return {
    appeals: rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at, kind: r.kind, reason: r.reason, userId: r.user_id, decidedBy: r.created_by, sanctionedAt: r.sanctioned_at, own: r.created_by === me.id })),
    people: await c.people.views(rows.flatMap((r) => [r.user_id, r.created_by]).filter(Boolean)),
  };
}

export async function decideAppeal(c: Ctx, me: Me, id: Id, overturn: boolean, answer: string) {
  const a = await c.db.one('select a.*, s.user_id, s.created_by, to_jsonb(rm) as room from appeals a join sanctions s on s.id = a.sanction_id left join rooms rm on rm.id = s.sealed_room where a.id = $1', [id]);
  const entry = { permission: 'report.handle.escalated' as const, scope: a?.room ? roomScope(a.room) : caseScope(), action: overturn ? 'appeal.overturn' : 'appeal.uphold', objectType: 'appeal', objectId: id, reason: answer };
  if (!a || !mayReview(me, a.room)) await requirePermission(c.db, me, 'report.handle.escalated', entry);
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

/** Why somebody was dealt with in a protected room stays with those who may read there. */
const reasonFor = (me: Me, s: Row): string => (s.room && !may(me, 'report.read', { scope: roomScope(s.room) }) ? 'Entscheidung aus einem geschützten Raum' : s.reason);

export async function findAccounts(c: Ctx, me: Me, query: string, filter: AccountFilter = 'all', offset = 0, id?: Id) {
  const entry = { action: 'user.search', objectType: 'account', objectId: '*' };
  await requirePermission(c.db, me, 'user.warn', entry);
  // Moderation sees what it needs to decide; the state of roles and security only those who manage them.
  const full = may(me, 'user.suspend');
  const rows = await c.db.rows(
    `select u.id, u.status, u.created_at, u.role_checked_at, (u.totp_enabled_at is not null or exists (select 1 from passkeys k where k.user_id = u.id)) as mfa from users u join profiles p on p.user_id = u.id
      where u.status <> 'deleted' and ($1 = '' or p.nick ilike $2) and ($5::uuid is null or u.id = $5) and ${FILTER[filter]} order by ${filter === 'new' ? 'u.created_at desc' : 'p.nick'} limit $3 offset $4`,
    [query, `%${query.replace(/[\\%_]/g, '\\$&')}%`, ACCOUNT_PAGE + 1, offset, id ?? null],
  );
  const more = rows.length > ACCOUNT_PAGE;
  rows.length = Math.min(rows.length, ACCOUNT_PAGE);
  const ids = rows.map((r) => r.id);
  const grants = await c.db.rows('select * from role_grants where user_id = any($1) and revoked_at is null', [ids]);
  const sanctions = await c.db.rows('select s.*, to_jsonb(rm) as room from sanctions s left join rooms rm on rm.id = s.sealed_room where user_id = any($1) and revoked_at is null and (expires_at is null or expires_at > now()) order by created_at desc', [ids]);
  return {
    // No e-mail address and no private data: not needed for these tasks.
    accounts: rows.map((r) => ({
      id: r.id as Id,
      status: r.status as string,
      createdAt: r.created_at as number,
      roleChecked: full ? !!r.role_checked_at : undefined,
      mfa: full ? (r.mfa as boolean) : undefined,
      grants: grants.filter((g) => g.user_id === r.id).map((g) => ({ id: g.id as Id, role: g.role as Role, scopeKind: g.scope_kind as string, scopeId: (g.scope_id ?? undefined) as Id | undefined })),
      sanctions: sanctions.filter((s) => s.user_id === r.id).map((s) => ({ id: s.id as Id, kind: s.kind as string, reason: reasonFor(me, s), createdAt: s.created_at as number, expiresAt: (s.expires_at ?? undefined) as number | undefined })),
    })),
    people: await c.people.views(ids),
    more,
  };
}

/** Course of an account: decisions, reports about it and recognition. Never messages or addresses. */
export async function accountHistory(c: Ctx, me: Me, userId: Id) {
  await requirePermission(c.db, me, 'user.warn', { action: 'user.history', objectType: 'account', objectId: userId });
  if (userId === me.id) throw forbidden('Über dich selbst entscheidet eine andere Person.');
  const [sanctions, cases, profile, awards] = await Promise.all([
    c.db.rows('select s.*, a.status as appeal, to_jsonb(rm) as room from sanctions s left join appeals a on a.sanction_id = s.id left join rooms rm on rm.id = s.sealed_room where s.user_id = $1 order by s.created_at desc limit 50', [userId]),
    c.db.rows('select k.number, k.category, k.status, k.action, k.created_at from cases k left join rooms rm on rm.id = k.channel_id where k.subject_id = $1 and k.reporter_id <> $2 and ' + SEALED_SQL + ' is not true order by k.created_at desc limit 50', [userId, me.id]),
    c.db.one('select titles, rank from profiles where user_id = $1', [userId]),
    c.db.rows(`select a.id, a.name, a.kind, u.granted_at from awards a left join user_awards u on u.award_id = a.id and u.user_id = $1 where u.user_id is not null or (a.active and a.id <> 'founder') order by a.kind desc, a.position, a.name`, [userId]),
  ]);
  if (!profile) throw notFound('Dieses Profil gibt es nicht.');
  return {
    sanctions: sanctions.map((s) => ({ id: s.id as Id, kind: s.kind as string, reason: reasonFor(me, s), by: (s.created_by ?? undefined) as Id | undefined, createdAt: s.created_at as number, expiresAt: (s.expires_at ?? undefined) as number | undefined, revokedAt: (s.revoked_at ?? undefined) as number | undefined, appeal: (s.appeal ?? undefined) as string | undefined })),
    cases: cases.map((r) => ({ number: r.number as number, category: r.category as ReportCategory, status: r.status as string, action: (r.action ?? undefined) as ModerationActionKind | undefined, createdAt: r.created_at as number })),
    titles: profile.titles as string[],
    legend: profile.rank === 'legacy',
    awards: awards.map((r) => ({ id: r.id as string, name: r.name as string, kind: r.kind as 'title' | 'badge', at: (r.granted_at ?? undefined) as number | undefined })),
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
  await c.mail.post({ key: tokenKey(token), kind: 'reset', to: u.email, userId, hours: 1, content: templates.reset(url, true) });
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

export async function grantRole(c: Ctx, me: Me, userId: Id, role: Role, at: { roomId?: Id; areaId?: Id }, reason: string) {
  const { roomId, areaId } = at;
  const where = roomId ?? areaId;
  const entry = { permission: 'role.assign' as const, action: 'role.grant', objectType: 'account', objectId: userId, reason, diff: [{ field: 'role', after: where ? `${role} (${where})` : role }] };
  await requirePermission(c.db, me, 'role.assign', entry);
  const target = await c.db.one(`select role_checked_at from users where id = $1 and status = 'active'`, [userId]);
  if (!target) throw notFound('Dieses Profil gibt es nicht.');
  const d = canAssignRole(me.actor, userId, role, !!target.role_checked_at);
  if (!d.allowed) await refuse(c.db, me, entry, d.reason);
  if (role === 'member') throw invalid('Mitglied ist jede Person automatisch.');
  if (seniority([{ role }]) >= seniority(me.actor.grants) && !me.actor.grants.some((g) => g.role === 'owner')) await refuse(c.db, me, entry, 'Nur niedrigere Rollen als die eigene');
  await assertBelow(c, me, userId, entry);
  if (role === 'host' && !roomId) throw invalid('Ein Host braucht einen Raum.');
  if (roomId && areaId) throw invalid('Eine Rolle gilt für einen Raum oder einen Bereich.');
  if (roomId && !['host', 'moderator', 'senior-moderator'].includes(role)) throw invalid('Diese Rolle gibt es nicht für einzelne Räume.');
  if (areaId && !['moderator', 'senior-moderator', 'trustreviewer'].includes(role)) throw invalid('Diese Rolle gibt es nicht für geschützte Bereiche.');
  const room = roomId ? await c.db.one('select * from rooms where id = $1', [roomId]) : undefined;
  if (roomId && !room) throw notFound('Diesen Raum gibt es nicht.');
  if (areaId && !(await c.db.one('select 1 from areas where id = $1', [areaId]))) throw notFound('Diesen Bereich gibt es nicht.');
  if (room?.area_id) throw invalid('In geschützten Bereichen gelten Rollen für den ganzen Bereich.');
  try {
    await c.db.tx(async (q) => {
      await q.run('insert into role_grants (user_id, role, scope_kind, scope_id, granted_by) values ($1, $2, $3, $4, $5)', [userId, role, areaId ? 'area' : roomId ? 'room' : 'global', where ?? null, me.id]);
      if (role === 'host') {
        await q.run('update rooms set host_id = $2 where id = $1', [roomId, userId]);
        await q.run('insert into room_members (room_id, user_id) values ($1, $2) on conflict do nothing', [roomId, userId]);
      }
      // Nobody can look after a room they may not enter. Reviewing applications needs no such access.
      if (room && needsClearance(room.kind)) await grantRoom(q, room.id, userId, me.id, 'assignment', null);
      if (areaId && role !== 'trustreviewer') {
        if (await q.one(`select 1 from area_members where area_id = $1 and user_id = $2 and status = 'excluded'`, [areaId, userId])) throw conflict('Diese Person ist aus dem Bereich ausgeschlossen.');
        await admit(q, areaId, userId, null);
      }
      await note(q, userId, { kind: 'role', text: 'Du hast eine neue Aufgabe im Team. Sie wirkt mit zweitem Faktor oder Passkey.', url: '/council' });
      await audit(q, me, entry);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Diese Rolle ist schon vergeben.');
    throw e;
  }
  await rolesChanged(c, userId);
  if (role === 'host') await roomChanged(c, roomId!);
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
    // The access that came with the task goes with it.
    const left = await q.one('select 1 from role_grants where user_id = $1 and scope_kind = $2 and scope_id = $3 and revoked_at is null limit 1', [g.user_id, g.scope_kind, g.scope_id]);
    if (!left && g.scope_kind === 'room') await q.run(`update room_access set revoked_at = now(), revoked_by = nullif($3::uuid, user_id) where room_id = $1 and user_id = $2 and via = 'assignment' and revoked_at is null`, [g.scope_id, g.user_id, me.id]);
    if (!left && g.scope_kind === 'area' && g.role !== 'trustreviewer') await endAreaMembership(q, g.scope_id, g.user_id, false);
    await audit(q, me, entry);
  });
  c.hub.recheck(g.user_id);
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

/** One personal invitation by mail. The address is used for this mail only and not kept. */
export async function mailInvite(c: Ctx, me: Me, to: string, code: string, days: number) {
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if (!validAddress(to)) throw invalid('Bitte gib eine gültige E-Mail-Adresse an.', { fields: { email: 'Bitte gib eine gültige E-Mail-Adresse an.' } });
  await throttle(c.db, `invite-mail:${me.id}`, 20, 86_400, 'Heute sind keine weiteren Einladungen per E-Mail möglich.');
  await throttle(c.db, `invite-to:${mailMac(c, to).toString('base64url')}`, 2, 30 * 86_400, 'An diese Adresse ging schon eine Einladung.');
  await c.mail.post({ key: tokenKey(code), kind: 'invite', to, hours: days * 24, content: templates.invite(code, `${c.cfg.APP_ORIGIN}/#/join/${code}`, days) });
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
