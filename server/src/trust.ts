import type { AccessDecision, AccessKind, AccessRequest, TrustOverview } from '../../src/domain/trust';
import type { Id } from '../../src/domain/types';
import { accessRow, judge, roomScope } from './access';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { isUniqueViolation, type Q, type Row } from './db';
import { conflict, forbidden, invalid, notFound, AppError } from './errors';
import { note, ring } from './notices';
import type { ProofKind } from './proofs';
import { may, type Me } from './session';
import { throttle } from './throttle';

/**
 * ONYVIQ Trust. Six things that never imply each other: declared age, confirmed e-mail address,
 * proven adulthood, checked identity, clearance for a single room, role check. This file decides
 * about requests, clearances, their end, and complaints. Reading rights themselves: `access.ts`.
 */

const REAPPLY_DAYS = 30;
const DAY = 86_400_000;

/* -------------------------------------------------------------- decisions */

interface NewDecision {
  userId: Id;
  kind: AccessKind;
  target: string;
  outcome: 'granted' | 'rejected' | 'revoked' | 'excluded' | 'expired';
  reason: string;
  by: Id | null;
  days?: number | null;
}
/** What the person can read again later, and object to. */
export const decision = async (q: Q, d: NewDecision): Promise<Id> =>
  (await q.one('insert into access_decisions (user_id, kind, target, outcome, reason, decided_by, valid_until) values ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7)) returning id', [d.userId, d.kind, d.target, d.outcome, d.reason, d.by, d.days ?? null]))!.id;

/** Neutral on purpose: a notice may be read over somebody's shoulder. */
export const tellAccess = (q: Q, userId: Id, text = 'Zu deinen Zugängen gibt es eine Entscheidung.') => note(q, userId, { kind: 'access', text, url: '/profile/zugang' });

/** Takes effect on open connections at once, and lets the app load the new state. */
export function accessChanged(c: Ctx, userId: Id) {
  c.hub.recheck(userId);
  c.hub.toUser(userId, { t: 'me' });
  ring(c, userId);
}

export async function grantRoom(q: Q, roomId: Id, userId: Id, by: Id | null, via: 'request' | 'invite' | 'assignment', days: number | null) {
  await q.run('update room_access set revoked_at = now() where room_id = $1 and user_id = $2 and revoked_at is null', [roomId, userId]);
  await q.run('insert into room_access (room_id, user_id, via, granted_by, expires_at) values ($1, $2, $3, $4, now() + make_interval(days => $5))', [roomId, userId, via, by, days]);
}

export async function admit(q: Q, areaId: Id, userId: Id, days: number | null) {
  await q.run(
    `insert into area_members (area_id, user_id, status, expires_at) values ($1, $2, 'active', now() + make_interval(days => $3))
     on conflict (area_id, user_id) do update set status = 'active', since = now(), expires_at = excluded.expires_at, reminded_at = null`,
    [areaId, userId, days],
  );
}

/** Ends membership and clearances in every room of the area. Pseudonym and posts stay as they are. */
export async function endAreaMembership(q: Q, areaId: Id, userId: Id, excluded: boolean) {
  if (excluded) await q.run(`insert into area_members (area_id, user_id, status) values ($1, $2, 'excluded') on conflict (area_id, user_id) do update set status = 'excluded', expires_at = null`, [areaId, userId]);
  else await q.run(`delete from area_members where area_id = $1 and user_id = $2 and status = 'active'`, [areaId, userId]);
  await q.run('update room_access set revoked_at = now() where user_id = $2 and revoked_at is null and room_id in (select id from rooms where area_id = $1)', [areaId, userId]);
  await q.run('delete from room_members where user_id = $2 and room_id in (select id from rooms where area_id = $1)', [areaId, userId]);
  await q.run('delete from room_favorites where user_id = $2 and room_id in (select id from rooms where area_id = $1)', [areaId, userId]);
}

/* ------------------------------------------------------- the person's view */

const toDecision = (r: Row, names: Map<string, string>): AccessDecision => ({
  id: r.id,
  kind: r.kind,
  target: r.target,
  name: names.get(`${r.kind}:${r.target}`) ?? '',
  outcome: r.outcome,
  reason: r.reason,
  at: r.created_at,
  validUntil: r.valid_until ?? undefined,
  complaint: r.complaint_status ? { status: r.complaint_status, text: r.complaint, at: r.complaint_at, answer: r.complaint_answer ?? undefined } : undefined,
});

const PROOF_NAME: Record<ProofKind, string> = { adult: 'Volljährigkeit', identity: 'Identität' };

async function names(q: Q, list: { kind: string; target: string }[]): Promise<Map<string, string>> {
  const ids = [...new Set(list.map((x) => x.target))];
  const rows = await q.rows(`select 'room:' || id as k, name from rooms where id = any($1) union all select 'area:' || id, name from areas where id = any($1)`, [ids]);
  return new Map([...rows.map((r) => [r.k, r.name] as [string, string]), ...Object.entries(PROOF_NAME).map(([k, v]) => [`proof:${k}`, v] as [string, string])]);
}

export async function overview(c: Ctx, me: Me): Promise<TrustOverview> {
  const [proofs, requests, decisions, clearances, u, areas] = await Promise.all([
    c.db.rows('select kind, provider, created_at, valid_until from trust_proofs where user_id = $1 and revoked_at is null', [me.id]),
    c.db.rows(`select * from access_requests where user_id = $1 and status = 'open' order by created_at desc`, [me.id]),
    c.db.rows('select * from access_decisions where user_id = $1 order by created_at desc limit 40', [me.id]),
    c.db.rows('select a.room_id as target, a.created_at, a.expires_at, r.name from room_access a join rooms r on r.id = a.room_id where a.user_id = $1 and a.revoked_at is null and (a.expires_at is null or a.expires_at > now()) order by a.created_at desc', [me.id]),
    c.db.one('select adult_confirmed_at, email_verified_at, role_checked_at from users where id = $1', [me.id]),
    me.view.areas ? c.db.rows(`select a.id, a.name, m.since, m.expires_at from area_members m join areas a on a.id = m.area_id where m.user_id = $1 and m.status = 'active' and (m.expires_at is null or m.expires_at > now())`, [me.id]) : [],
  ]);
  const accepted = new Set(me.view.providers);
  const n = await names(c.db, [...requests, ...decisions] as { kind: string; target: string }[]);
  return {
    declaredAdult: u!.adult_confirmed_at ?? undefined,
    email: u!.email_verified_at ?? undefined,
    roleChecked: u!.role_checked_at ?? undefined,
    proofs: (['adult', 'identity'] as ProofKind[]).map((kind) => {
      const p = proofs.find((x) => x.kind === kind && accepted.has(x.provider));
      const provider = c.modules.on('trust') ? c.proofs.for(kind) : undefined;
      return { kind, name: PROOF_NAME[kind], available: !!provider, simulated: provider?.simulated || undefined, since: p?.created_at, validUntil: p && p.valid_until > Date.now() ? p.valid_until : undefined, expired: (!!p && p.valid_until <= Date.now()) || undefined };
    }),
    requests: requests.map((r) => ({ id: r.id, kind: r.kind, target: r.target, name: n.get(`${r.kind}:${r.target}`) ?? '', note: r.note, at: r.created_at })),
    clearances: [...clearances.map((r) => ({ kind: 'room' as const, target: r.target, name: r.name, since: r.created_at, until: r.expires_at ?? undefined })), ...areas.map((r) => ({ kind: 'area' as const, target: r.id, name: r.name, since: r.since, until: r.expires_at ?? undefined }))],
    decisions: decisions.map((d) => toDecision(d, n)),
  };
}

/* --------------------------------------------------------------- requests */

async function insertRequest(c: Ctx, me: Me, kind: AccessKind, target: string, text: string): Promise<Id> {
  const last = await c.db.one(`select outcome, created_at, complaint_status from access_decisions where user_id = $1 and kind = $2 and target = $3 order by created_at desc limit 1`, [me.id, kind, target]);
  if (last?.outcome === 'rejected' && last.complaint_status !== 'overturned' && Date.now() - last.created_at < REAPPLY_DAYS * DAY && kind !== 'proof') throw forbidden(`Über deine letzte Anfrage wurde gerade erst entschieden. Eine neue ist nach ${REAPPLY_DAYS} Tagen möglich. Mit der Entscheidung nicht einverstanden? Lege Beschwerde ein.`, 'recently_decided');
  await throttle(c.db, `access:${me.id}`, 20, 86_400, 'Für heute hast du genug Anfragen gestellt.');
  try {
    return (await c.db.one('insert into access_requests (user_id, kind, target, note) values ($1, $2, $3, $4) returning id', [me.id, kind, target, text]))!.id;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Dazu läuft schon eine Anfrage von dir.');
    throw e;
  }
}
const teamBell = (c: Ctx) => c.hub.toAll({ t: 'case' }, (x) => x.team);

export async function requestRoom(c: Ctx, me: Me, roomId: Id, text: string) {
  const r = await accessRow(c.db, me, roomId);
  const v = r && judge(me, r);
  if (!r || !v!.visible) throw notFound('Diesen Raum gibt es nicht.');
  if (me.bannedRooms.has(roomId)) throw forbidden('Du bist für diesen Raum gesperrt.', 'room_ban');
  if (r.kind !== 'protected') throw invalid(r.kind === 'invite' ? 'In diesen Raum führt nur eine Einladung.' : 'Dieser Raum braucht keine Anfrage.');
  if (r.status !== 'active') throw forbidden('Dieser Raum ist geschlossen.', 'room_closed');
  if (r.cleared_until) throw conflict('Du hast schon eine Freigabe für diesen Raum.');
  if (v!.missing.length) throw forbidden('Dafür fehlt dir noch ein Nachweis.', 'proof_missing');
  const id = await insertRequest(c, me, 'room', roomId, text);
  teamBell(c);
  if (r.host_id) {
    await note(c.db, r.host_id, { kind: 'access', text: `Neue Anfrage für ${r.name}`, url: '/council/access', roomId });
    ring(c, r.host_id);
  }
  return { id };
}

export async function withdraw(c: Ctx, me: Me, id: Id) {
  if (!(await c.db.run(`update access_requests set status = 'withdrawn', note = '', decided_at = now() where id = $1 and user_id = $2 and status = 'open'`, [id, me.id]))) throw notFound('Diese Anfrage ist schon erledigt.');
  c.hub.toUser(me.id, { t: 'me' });
}

/* ----------------------------------------------------------------- proofs */

export async function startProof(c: Ctx, me: Me, kind: ProofKind) {
  const provider = c.modules.on('trust') ? c.proofs.for(kind) : undefined;
  if (!provider) throw new AppError(503, 'no_provider', 'Dafür ist noch kein Verfahren eingerichtet.');
  await c.db.run(`update access_requests set status = 'withdrawn', decided_at = now() where user_id = $1 and kind = 'proof' and target = $2 and status = 'open'`, [me.id, kind]);
  const id = await insertRequest(c, me, 'proof', kind, '');
  const { redirect } = await provider.start({ requestId: id, kind, returnTo: `${c.cfg.APP_ORIGIN}/#/profile/zugang` });
  return { id, redirect, simulated: provider.simulated };
}

/** The result comes from the provider, never from the browser or from a member of the team. */
export async function finishProof(c: Ctx, me: Me, id: Id, token: string) {
  const r = await c.db.one(`select * from access_requests where id = $1 and user_id = $2 and kind = 'proof' and status = 'open'`, [id, me.id]);
  if (!r) throw notFound('Diese Prüfung ist schon beendet.');
  const provider = c.modules.on('trust') ? c.proofs.for(r.target) : undefined;
  if (!provider) throw new AppError(503, 'no_provider', 'Dafür ist noch kein Verfahren eingerichtet.');
  const result = await provider.finish({ requestId: id, kind: r.target, token }).catch(() => {
    throw invalid('Das Ergebnis der Prüfung konnte nicht bestätigt werden.');
  });
  const days = Math.min(Math.max(1, Math.floor(result.validDays)), c.cfg.PROOF_MAX_DAYS);
  await c.db.tx(async (q) => {
    const n = await q.run(`update access_requests set status = $2, decided_at = now() where id = $1 and status = 'open'`, [id, result.passed ? 'approved' : 'rejected']);
    if (!n) throw conflict('Diese Prüfung ist schon beendet.');
    if (result.passed) {
      await q.run('update trust_proofs set revoked_at = now() where user_id = $1 and kind = $2 and revoked_at is null', [me.id, r.target]);
      await q.run('insert into trust_proofs (user_id, kind, provider, reference, valid_until) values ($1, $2, $3, $4, now() + make_interval(days => $5))', [me.id, r.target, provider.id, result.reference.slice(0, 200), days]);
    }
    const d = await decision(q, { userId: me.id, kind: 'proof', target: r.target, outcome: result.passed ? 'granted' : 'rejected', reason: result.passed ? 'Nachweis erbracht.' : 'Die Prüfung wurde nicht bestanden.', by: null, days: result.passed ? days : null });
    await audit(q, null, { permission: 'trust.review', action: result.passed ? 'proof.passed' : 'proof.failed', objectType: 'decision', objectId: d });
  });
  accessChanged(c, me.id);
  return { passed: result.passed };
}

/* ---------------------------------------------------------------- council */

/** A person in charge of one room decides about that room; the trust office decides about the rest. */
async function mayDecide(c: Ctx, me: Me, kind: AccessKind, target: string): Promise<boolean> {
  if (may(me, 'trust.review')) return true;
  if (kind === 'area') return may(me, 'trust.review', { scope: { kind: 'area', id: target } });
  if (kind !== 'room') return false;
  const r = await c.db.one('select * from rooms where id = $1', [target]);
  return !!r && (may(me, 'trust.review', { scope: roomScope(r) }) || may(me, 'room.members.own', { scope: roomScope(r), ownerId: r.host_id }));
}

const LIST = { action: 'access.list', objectType: 'access', objectId: '*' };

export async function council(c: Ctx, me: Me) {
  const all = may(me, 'trust.review');
  const complaints = may(me, 'trust.appeal');
  const own = (await c.db.rows('select * from rooms where host_id = $1', [me.id])).filter((r) => may(me, 'room.members.own', { scope: roomScope(r), ownerId: r.host_id })).map((r) => r.id as Id);
  const areas = me.actor.grants.filter((g) => g.scope.kind === 'area' && may(me, 'trust.review', { scope: g.scope })).map((g) => g.scope.id!);
  if (!all && !complaints && !own.length && !areas.length) await requirePermission(c.db, me, 'trust.review', LIST);
  const mine = `(${all ? 'true' : 'false'} or (kind = 'room' and target = any($2)) or (kind = 'area' and target = any($3)) or (kind = 'room' and target in (select id from rooms where area_id = any($3))))`;
  // Nobody sees requests, grants or complaints about themselves here.
  const [requests, grants, objections] = await Promise.all([
    c.db.rows(`select * from access_requests where status = 'open' and kind <> 'proof' and user_id <> $1 and ${mine} order by created_at limit 100`, [me.id, own, areas]),
    c.db.rows(
      `select * from (
         select id::text, 'room' as kind, room_id as target, user_id, created_at, expires_at from room_access where revoked_at is null and (expires_at is null or expires_at > now())
         union all select area_id || '/' || user_id, 'area', area_id, user_id, since, expires_at from area_members where status = 'active' and (expires_at is null or expires_at > now())
         union all select id::text, 'proof', kind, user_id, created_at, valid_until from trust_proofs where revoked_at is null and valid_until > now()) x
       where user_id <> $1 and ${mine} order by created_at desc limit 200`,
      [me.id, own, areas],
    ),
    complaints ? c.db.rows(`select * from access_decisions where complaint_status = 'open' and user_id <> $1 order by complaint_at limit 100`, [me.id]) : [],
  ]);
  const n = await names(c.db, [...requests, ...grants, ...objections] as { kind: string; target: string }[]);
  const named = (r: Row) => n.get(`${r.kind}:${r.target}`) ?? r.target;
  return {
    requests: requests.map((r): AccessRequest => ({ id: r.id, kind: r.kind, target: r.target, name: named(r), userId: r.user_id, note: r.note, at: r.created_at })),
    grants: grants.map((r) => ({ id: r.id as string, kind: r.kind as AccessKind, target: r.target as string, name: named(r) as string, userId: r.user_id as Id, since: r.created_at as number, until: (r.expires_at ?? undefined) as number | undefined })),
    complaints: objections.map((r) => ({ ...toDecision(r, n), name: named(r), userId: r.user_id as Id, decidedBy: (r.decided_by ?? undefined) as Id | undefined, own: r.decided_by === me.id })),
    people: await c.people.views([...requests, ...grants, ...objections].flatMap((r) => [r.user_id, r.decided_by]).filter(Boolean)),
  };
}

export async function decide(c: Ctx, me: Me, id: Id, approve: boolean, reason: string, days?: number) {
  const r = await c.db.one('select * from access_requests where id = $1', [id]);
  const entry = { permission: 'trust.review' as const, action: approve ? 'access.grant' : 'access.reject', objectType: 'request', objectId: id };
  if (!r || !(await mayDecide(c, me, r.kind, r.target))) await requirePermission(c.db, me, 'trust.review', { ...entry, scope: { kind: 'case', sealed: true } });
  if (!r || r.kind === 'proof') throw notFound('Diese Anfrage gibt es nicht.');
  if (r.user_id === me.id) await refuse(c.db, me, entry, 'Über eigene Anfragen entscheidet eine andere Person');
  const area = r.kind === 'area' ? await c.db.one('select * from areas where id = $1', [r.target]) : undefined;
  const valid = days ?? (area ? area.member_days : null);
  await c.db.tx(async (q) => {
    if (!(await q.run(`update access_requests set status = $2, decided_by = $3, decided_at = now(), note = '' where id = $1 and status = 'open'`, [id, approve ? 'approved' : 'rejected', me.id]))) throw conflict('Darüber wurde schon entschieden.');
    if (approve && r.kind === 'room') await grantRoom(q, r.target, r.user_id, me.id, 'request', valid);
    if (approve && r.kind === 'area') {
      // An exclusion is only lifted by a successful complaint.
      if (await q.one(`select 1 from area_members where area_id = $1 and user_id = $2 and status = 'excluded'`, [r.target, r.user_id])) throw conflict('Diese Person ist ausgeschlossen. Das ändert nur eine erfolgreiche Beschwerde.');
      await admit(q, r.target, r.user_id, valid);
    }
    const d = await decision(q, { userId: r.user_id, kind: r.kind, target: r.target, outcome: approve ? 'granted' : 'rejected', reason, by: me.id, days: approve ? valid : null });
    await tellAccess(q, r.user_id);
    await audit(q, me, { ...entry, objectType: 'decision', objectId: d });
  });
  accessChanged(c, r.user_id);
  teamBell(c);
}

/** Withdraws a clearance, a membership or a proof. Works at once, also for people who are reading right now. */
export async function revoke(c: Ctx, me: Me, kind: AccessKind, userId: Id, target: string, reason: string, exclude = false) {
  const entry = { permission: 'trust.review' as const, action: exclude ? 'access.exclude' : 'access.revoke', objectType: 'access', objectId: kind };
  const area = kind === 'area' ? target : kind === 'room' ? ((await c.db.one('select area_id from rooms where id = $1', [target]))?.area_id as string | undefined) : undefined;
  const moderates = area ? may(me, 'room.members', { scope: { kind: 'area', id: area, sealed: true } }) : kind === 'room' && may(me, 'room.members', { scope: roomScope((await c.db.one('select * from rooms where id = $1', [target])) ?? { id: target, kind: 'private' }) });
  if (!moderates && !(await mayDecide(c, me, kind, target))) await requirePermission(c.db, me, 'trust.review', { ...entry, scope: { kind: 'case', sealed: true } });
  if (userId === me.id) await refuse(c.db, me, entry, 'Über dich selbst entscheidet eine andere Person');
  if (exclude && kind !== 'area') throw invalid('Ausschließen lässt sich nur aus einem geschützten Bereich.');
  await c.db.tx(async (q) => {
    let n: number;
    if (kind === 'room') {
      n = await q.run('update room_access set revoked_at = now(), revoked_by = $3 where room_id = $1 and user_id = $2 and revoked_at is null', [target, userId, me.id]);
      await q.run('delete from room_members where room_id = $1 and user_id = $2', [target, userId]);
    } else if (kind === 'proof') n = await q.run('update trust_proofs set revoked_at = now(), revoked_by = $3 where user_id = $1 and kind = $2 and revoked_at is null', [userId, target, me.id]);
    else {
      n = await q.run(`select 1 from area_members where area_id = $1 and user_id = $2 and status = 'active'`, [target, userId]);
      if (n) await endAreaMembership(q, target, userId, exclude);
    }
    if (!n) throw notFound('Diesen Zugang gibt es nicht mehr.');
    const d = await decision(q, { userId, kind, target, outcome: exclude ? 'excluded' : 'revoked', reason, by: me.id });
    await tellAccess(q, userId);
    await audit(q, me, { ...entry, objectType: 'decision', objectId: d });
  });
  accessChanged(c, userId);
}

/* ------------------------------------------------------------- complaints */

export async function complain(c: Ctx, me: Me, id: Id, text: string) {
  const n = await c.db.run(`update access_decisions set complaint = $3, complaint_at = now(), complaint_status = 'open' where id = $1 and user_id = $2 and outcome in ('rejected', 'revoked', 'excluded') and complaint_status is null`, [id, me.id, text]);
  if (!n) throw conflict('Dagegen ist keine Beschwerde (mehr) möglich.');
  teamBell(c);
}

export async function decideComplaint(c: Ctx, me: Me, id: Id, overturn: boolean, answer: string) {
  const entry = { permission: 'trust.appeal' as const, action: overturn ? 'complaint.overturn' : 'complaint.uphold', objectType: 'decision', objectId: id };
  await requirePermission(c.db, me, 'trust.appeal', entry);
  const d = await c.db.one('select * from access_decisions where id = $1', [id]);
  if (!d || d.complaint_status !== 'open' || d.user_id === me.id) throw notFound('Diese Beschwerde gibt es nicht.');
  if (d.decided_by === me.id) await refuse(c.db, me, entry, 'Über eine Beschwerde entscheidet eine andere Person');
  await c.db.tx(async (q) => {
    if (!(await q.run(`update access_decisions set complaint_status = $2, complaint_answer = $3, complaint_by = $4, complaint_done_at = now() where id = $1 and complaint_status = 'open'`, [id, overturn ? 'overturned' : 'upheld', answer, me.id]))) throw conflict('Darüber wurde schon entschieden.');
    if (overturn && d.kind === 'room') await grantRoom(q, d.target, d.user_id, me.id, 'request', null);
    if (overturn && d.kind === 'area') await admit(q, d.target, d.user_id, (await q.one('select member_days from areas where id = $1', [d.target]))!.member_days);
    // A proof is never replaced by a decision: the person may simply try again.
    await tellAccess(q, d.user_id, 'Deine Beschwerde wurde geprüft.');
    await audit(q, me, entry);
  });
  accessChanged(c, d.user_id);
}

/** Sizes for the operations page. */
export const figures = async (c: Ctx) =>
  (await c.db.one(
    `select (select count(*) from rooms where status = 'active') as "roomsActive", (select count(*) from rooms where status = 'archived') as "roomsArchived",
       (select count(*) from room_proposals where status = 'submitted') as proposals, (select count(*) from access_requests where status = 'open' and kind <> 'proof') as requests,
       (select count(*) from access_decisions where complaint_status = 'open') as complaints, (select count(*) from room_access where revoked_at is null) as clearances,
       (select extract(epoch from now() - min(created_at)) * 1000 from access_requests where status = 'open' and kind <> 'proof')::float8 as "oldestRequest"`,
  )) as Record<string, number | null>;

/* -------------------------------------------------------------- deadlines */

const SOON_DAYS = 21;

/** Ends what has run out, reminds in time, and forgets what is no longer needed. */
export async function tidyTrust(c: Ctx): Promise<number> {
  const { db } = c;
  let n = 0;
  for (const r of await db.rows('update room_access set revoked_at = now() where revoked_at is null and expires_at < now() returning user_id, room_id as target')) n += await expire(c, r, 'room');
  for (const r of await db.rows(`delete from area_members where status = 'active' and expires_at < now() returning user_id, area_id as target`)) {
    await db.tx((q) => endAreaMembership(q, r.target, r.user_id, false));
    n += await expire(c, r, 'area');
  }
  for (const r of await db.rows('update trust_proofs set revoked_at = now() where revoked_at is null and valid_until < now() returning user_id, kind as target')) n += await expire(c, r, 'proof');
  const soon = `now() + interval '${SOON_DAYS} days'`;
  const due = [
    ...(await db.rows(`update room_access set reminded_at = now() where revoked_at is null and reminded_at is null and expires_at < ${soon} and created_at < now() - interval '1 day' returning user_id`)),
    ...(await db.rows(`update area_members set reminded_at = now() where status = 'active' and reminded_at is null and expires_at < ${soon} and since < now() - interval '1 day' returning user_id`)),
    ...(await db.rows(`update trust_proofs set reminded_at = now() where revoked_at is null and reminded_at is null and valid_until < ${soon} and created_at < now() - interval '1 day' returning user_id`)),
  ];
  for (const u of new Set(due.map((r) => r.user_id as Id))) {
    await tellAccess(db, u, 'Ein Zugang oder Nachweis läuft bald ab. Du kannst ihn erneuern.');
    ring(c, u);
  }
  await db.run(`delete from access_requests where status <> 'open' and decided_at < now() - interval '30 days'`);
  await db.run(`delete from access_requests where kind = 'proof' and created_at < now() - interval '2 days' and status = 'open'`);
  await db.run(`delete from access_requests r where r.status = 'open' and r.kind = 'room' and not exists (select 1 from rooms x where x.id = r.target and x.status = 'active')`);
  // Decisions stay as long as they matter: complaints and exclusions first.
  await db.run(
    `delete from access_decisions d where created_at < now() - make_interval(days => $1) and complaint_status is distinct from 'open' and (valid_until is null or valid_until < now())
       and not (outcome = 'excluded' and exists (select 1 from area_members m where m.area_id = d.target and m.user_id = d.user_id and m.status = 'excluded'))`,
    [c.cfg.CASE_RETENTION_DAYS],
  );
  await db.run('delete from trust_proofs where revoked_at < now() - make_interval(days => $1)', [30]);
  await db.run('delete from room_access where revoked_at < now() - make_interval(days => $1)', [c.cfg.CASE_RETENTION_DAYS]);
  return n;
}

async function expire(c: Ctx, r: Row, kind: AccessKind) {
  await decision(c.db, { userId: r.user_id, kind, target: r.target, outcome: 'expired', reason: 'Die Frist ist abgelaufen.', by: null });
  await tellAccess(c.db, r.user_id, 'Ein Zugang oder Nachweis ist abgelaufen. Du kannst ihn erneuern.');
  accessChanged(c, r.user_id);
  return 1;
}

