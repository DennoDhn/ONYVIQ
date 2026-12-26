import type { Permission } from '../../src/domain/permissions';
import type { Id, Requirement, Room, RoomGate, RoomKind, RoomNotify, Topic } from '../../src/domain/types';
import { accessRow, judge, needsClearance, roomScope, survey, type Verdict } from './access';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { note, ring } from './notices';
import { contribution } from './reputation';
import { assertMayWrite, may, type Me } from './session';
import { throttle } from './throttle';
import { regionTopics } from '../../src/domain/regions';
import { accessChanged, decision, grantRoom, tellAccess } from './trust';

/* ---------------------------------------------------------------- mapping */

const base = (r: Row): Room => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  description: r.description,
  category: r.category,
  status: r.status,
  policy: { slowModeSeconds: r.slow_mode, maxLength: r.max_length, textOnly: true },
  hue: r.hue,
  glyph: r.glyph,
  position: r.position,
  hostId: r.host_id ?? undefined,
  moderatorIds: [],
  rules: r.rules,
  announcement: r.announcement ?? undefined,
  kind: r.kind === 'open' ? undefined : r.kind,
  topicId: r.topic_id ?? undefined,
  areaId: r.area_id ?? undefined,
  requires: r.requires.length ? r.requires : undefined,
  consent: r.consent || undefined,
  opensAt: r.opens_at ?? undefined,
  closesAt: r.closes_at ?? undefined,
  createdAt: r.created_at,
});

export interface OwnState {
  notify?: RoomNotify;
  request?: RoomGate['request'];
}

/** As one person sees it. Whoever cannot read gets the door sign and nothing from inside. */
export function roomFor(r: Row, v: Verdict, own: OwnState = {}): Room {
  const room = base(r);
  if (v.read) return { ...room, joined: r.joined || r.category === 'global', notify: own.notify, self: r.my_alias ?? undefined, settled: r.settled ? undefined : false };
  return { ...room, announcement: undefined, hostId: undefined, joined: false, gate: { read: false, missing: v.missing, request: own.request } };
}

/** The room list of the start: everything the person may know about, without finished rooms they never used. */
export async function listRooms(c: Ctx, me: Me, all: Awaited<ReturnType<typeof survey>>['rooms']): Promise<Room[]> {
  const [members, requests, favorites] = await Promise.all([
    c.db.rows('select room_id, notify from room_members where user_id = $1', [me.id]),
    c.db.rows(
      `select target, 'open' as status, created_at, null as reason from access_requests where user_id = $1 and kind = 'room' and status = 'open'
       union all select * from (select distinct on (target) target, outcome, created_at, reason from access_decisions where user_id = $1 and kind = 'room' order by target, created_at desc) d where outcome = 'rejected' and created_at > now() - interval '30 days'`,
      [me.id],
    ),
    c.db.rows('select room_id from room_favorites where user_id = $1', [me.id]),
  ]);
  const mine = new Map(members.map((m) => [m.room_id as Id, m.notify as RoomNotify]));
  const fav = new Set(favorites.map((f) => f.room_id as Id));
  return all
    .filter(({ row }) => row.status !== 'archived' || mine.has(row.id) || fav.has(row.id) || row.host_id === me.id)
    .map(({ row, verdict }) => {
      const asked = requests.find((r) => r.target === row.id);
      return roomFor(row, verdict, { notify: mine.get(row.id), request: asked && { status: asked.status, at: asked.created_at, reason: asked.reason ?? undefined } });
    });
}

const toTopic = (r: Row): Topic => ({ id: r.id, parentId: r.parent_id ?? undefined, areaId: r.area_id ?? undefined, name: r.name, description: r.description, glyph: r.glyph, hue: r.hue, position: r.position, sensitive: r.sensitive || undefined });

/** Topics for the rooms page, loaded when somebody opens it. */
export async function communities(c: Ctx, me: Me) {
  if (!c.modules.on('communities')) return { topics: [], follows: [], near: [] };
  const [topics, follows, region] = await Promise.all([
    c.db.rows(
      `select t.* from topics t left join topics p on p.id = t.parent_id where t.status = 'active' and coalesce(p.status, 'active') = 'active'
         and (t.area_id is null or ($2 and exists (select 1 from area_members m join areas a on a.id = m.area_id and a.status = 'open' where m.area_id = t.area_id and m.user_id = $1 and m.status = 'active' and (m.expires_at is null or m.expires_at > now()))))
       order by t.position, t.name`,
      [me.id, me.view.areas],
    ),
    c.db.rows('select topic_id from topic_follows where user_id = $1', [me.id]),
    c.db.one('select country, region from user_regions where user_id = $1', [me.id]),
  ]);
  return { topics: topics.map(toTopic), follows: follows.map((f) => f.topic_id as Id), near: regionTopics(region && { country: region.country, region: region.region ?? undefined }) };
}

/** Following is a voluntary statement of interest. It steers suggestions and tells the team where rooms are wanted. */
export async function follow(c: Ctx, me: Me, id: Id, on: boolean) {
  if (!on) return void (await c.db.run('delete from topic_follows where user_id = $1 and topic_id = $2', [me.id, id]));
  if (!(await communities(c, me)).topics.some((t) => t.id === id)) throw notFound('Dieses Thema gibt es nicht.');
  await c.db.run('insert into topic_follows (user_id, topic_id) values ($1, $2) on conflict do nothing', [me.id, id]);
}

/* ------------------------------------------------------------- membership */

async function open(c: Ctx, me: Me, id: Id) {
  const r = await accessRow(c.db, me, id);
  const v = r && judge(me, r);
  if (!r || !v!.visible) throw notFound('Diesen Raum gibt es nicht.');
  if (me.bannedRooms.has(id)) throw forbidden('Du bist für diesen Raum gesperrt.', 'room_ban');
  if (!v!.read) throw forbidden('Für diesen Raum fehlt dir der Zugang.', 'no_access');
  return r;
}

export async function setMember(c: Ctx, me: Me, id: Id, on: boolean, accept = false) {
  if (id === 'global') throw notFound('Diesen Raum gibt es nicht.');
  if (!on) return void (await c.db.run('delete from room_members where room_id = $1 and user_id = $2', [id, me.id]));
  const room = await open(c, me, id);
  if (room.status !== 'active') throw forbidden('Dieser Raum ist geschlossen.', 'room_closed');
  assertMayWrite(me);
  if (room.consent && !accept) throw invalid('Bitte bestätige zuerst die Regeln des Raums.');
  await c.db.run('insert into room_members (room_id, user_id, consented_at) values ($1, $2, case when $3 then now() end) on conflict (room_id, user_id) do update set consented_at = coalesce(room_members.consented_at, excluded.consented_at)', [id, me.id, !!room.consent]);
}

export async function setFavorite(c: Ctx, me: Me, id: Id, on: boolean) {
  if (!on) return void (await c.db.run('delete from room_favorites where room_id = $1 and user_id = $2', [id, me.id]));
  await open(c, me, id);
  await c.db.run('insert into room_favorites (room_id, user_id) values ($1, $2) on conflict do nothing', [id, me.id]);
}

export async function setNotify(c: Ctx, me: Me, id: Id, notify: RoomNotify) {
  if (!(await c.db.run('update room_members set notify = $3 where room_id = $1 and user_id = $2', [id, me.id, notify]))) throw forbidden('Tritt dem Raum zuerst bei.', 'not_member');
}

/** Who is in charge: the host of this room, or moderators assigned to it or its area. */
async function inCharge(c: Ctx, me: Me, id: Id, action: string): Promise<Row> {
  const r = await c.db.one('select * from rooms where id = $1', [id]);
  const scope = r ? roomScope(r) : { kind: 'room' as const, id };
  if (r && may(me, 'room.members.own', { scope, ownerId: r.host_id })) return r;
  await requirePermission(c.db, me, 'room.members', { scope, action, objectType: 'room', objectId: id });
  if (!r) throw notFound('Diesen Raum gibt es nicht.');
  return r;
}

export async function members(c: Ctx, me: Me, id: Id) {
  const r = await inCharge(c, me, id, 'room.members');
  const rows = await c.db.rows(
    `select coalesce(m.user_id, a.user_id) as user_id, m.joined_at, a.via, a.expires_at from (select * from room_members where room_id = $1) m
       full join (select * from room_access where room_id = $1 and revoked_at is null and (expires_at is null or expires_at > now())) a on a.user_id = m.user_id
     order by m.joined_at desc nulls first limit 200`,
    [id],
  );
  // Within a protected area even its moderators see the pseudonym, not the account.
  const alias = new Map(r.area_id ? (await c.db.rows('select a.user_id, a.id from area_aliases a join area_members m on m.area_id = a.area_id and m.user_id = a.user_id and m.use_alias where a.area_id = $1', [r.area_id])).map((a) => [a.user_id as Id, `a:${a.id}`]) : []);
  for (const x of rows) x.user_id = alias.get(x.user_id) ?? x.user_id;
  return { members: rows.map((x) => ({ userId: x.user_id as Id, joined: !!x.joined_at, via: (x.via ?? undefined) as string | undefined, until: (x.expires_at ?? undefined) as number | undefined })), clearance: needsClearance(r.kind), people: await c.people.views(rows.map((x) => x.user_id)) };
}

/** An invitation opens the door; walking through it is up to the person. */
export async function inviteTo(c: Ctx, me: Me, id: Id, userId: Id) {
  const r = await inCharge(c, me, id, 'room.invite');
  if (!needsClearance(r.kind)) throw invalid('In diesen Raum kann jede Person ohne Einladung.');
  if (r.area_id) throw invalid('In Räume eines geschützten Bereichs führt nur der Antrag für den Bereich.');
  if (userId === me.id) throw forbidden('Dich selbst kannst du nicht einladen.');
  const p = await c.people.get(userId);
  if (!p || p.deleted) throw notFound('Dieses Profil gibt es nicht.');
  await throttle(c.db, `room-invite:${me.id}`, 60, 86_400, 'Für heute hast du genug Einladungen verschickt.');
  // Somebody who blocked the inviting person is left alone, and nobody is told.
  if (await c.db.one('select 1 from blocks where user_id = $1 and target_id = $2', [userId, me.id])) return;
  if (await c.db.one('select 1 from room_access where room_id = $1 and user_id = $2 and revoked_at is null and (expires_at is null or expires_at > now())', [id, userId])) throw conflict('Diese Person hat schon Zugang.');
  await c.db.tx(async (q) => {
    await grantRoom(q, id, userId, me.id, 'invite', null);
    await note(q, userId, { kind: 'room', actorId: me.id, text: `Einladung in den Raum „${r.name}“`, url: `/rooms/${id}`, roomId: id });
    await audit(q, me, { permission: 'room.members.own', scope: roomScope(r), action: 'room.invite', objectType: 'room', objectId: id });
  });
  accessChanged(c, userId);
}

export async function removeMember(c: Ctx, me: Me, id: Id, person: Id, reason: string) {
  const r = await inCharge(c, me, id, 'room.remove-member');
  const userId: Id = person.startsWith('a:') ? ((await c.db.one('select user_id from area_aliases where id = $1 and area_id = $2', [person.slice(2), r.area_id]))?.user_id ?? '') : person;
  if (!userId) throw notFound('Diese Person ist nicht im Raum.');
  const entry = { permission: 'room.members' as const, scope: roomScope(r), action: 'room.remove-member', objectType: 'room', objectId: id, reason };
  if (userId === me.id) await refuse(c.db, me, entry, 'Über dich selbst entscheidet eine andere Person');
  await c.db.tx(async (q) => {
    const n = (await q.run('delete from room_members where room_id = $1 and user_id = $2', [id, userId])) + (await q.run('update room_access set revoked_at = now(), revoked_by = $3 where room_id = $1 and user_id = $2 and revoked_at is null', [id, userId, me.id]));
    if (!n) throw notFound('Diese Person ist nicht im Raum.');
    await decision(q, { userId, kind: 'room', target: id, outcome: 'revoked', reason, by: me.id });
    await tellAccess(q, userId);
    await audit(q, me, entry);
  });
  accessChanged(c, userId);
}

/* --------------------------------------------------------- administration */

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
  kind?: RoomKind;
  topicId?: Id;
  requires?: Requirement[];
  consent?: boolean;
  opensAt?: number | null;
  closesAt?: number | null;
  permanent?: boolean;
}

/** A room that asks for proofs nobody can deliver would be a promise without a way in. */
function assertRequires(c: Ctx, kind: RoomKind, requires: Requirement[]) {
  if (kind === 'verified' && !requires.length) throw invalid('Ein Raum mit Nachweis braucht mindestens eine Voraussetzung.');
  for (const k of requires) if (k !== 'email' && !(c.modules.on('trust') && c.proofs.for(k))) throw conflict('Für diesen Nachweis ist noch kein Verfahren eingerichtet. Räume, die ihn verlangen, bleiben bis dahin geschlossen.');
  if (requires.includes('email') && !c.mail.enabled) throw conflict('Ohne E-Mail-Versand kann niemand eine Adresse bestätigen.');
}

export async function updateRoom(c: Ctx, me: Me, id: Id, p: RoomPatch, reason: string) {
  const room = await c.db.one('select * from rooms where id = $1', [id]);
  const scope = room ? roomScope(room) : { kind: 'room' as const, id };
  // Settings are no content: the administration sets up protected rooms without being able to read there.
  const outside = { ...scope, sealed: undefined };
  const own = room?.host_id === me.id;
  const entry = (permission: Permission, action: string) => ({ permission, scope, action, objectType: 'room', objectId: id, reason });
  const text = p.name !== undefined || p.description !== undefined || p.rules !== undefined || p.announcement !== undefined;
  const structure = p.kind !== undefined || p.topicId !== undefined || p.requires !== undefined || p.consent !== undefined || p.opensAt !== undefined || p.closesAt !== undefined || p.permanent !== undefined;
  const layout = structure || p.category !== undefined || p.position !== undefined || p.maxLength !== undefined;
  const editPermission: Permission = own && !may(me, 'room.update', { scope: outside }) ? 'room.update.own' : 'room.update';
  if (text) await requirePermission(c.db, me, editPermission, entry(editPermission, 'room.update'), { scope: outside, ownerId: room?.host_id });
  // Order, area, kind and length concern all rooms, so they are not a host's decision.
  if (layout) await requirePermission(c.db, me, 'room.update', entry('room.update', 'room.update'), { scope: outside });
  // A host may calm down their own room.
  const slowPermission: Permission = own && !may(me, 'room.slowmode', { scope: outside }) ? 'room.update.own' : 'room.slowmode';
  if (p.slowModeSeconds !== undefined) await requirePermission(c.db, me, slowPermission, entry(slowPermission, 'room.slowmode'), { scope: outside, ownerId: room?.host_id });
  if (p.status !== undefined) await requirePermission(c.db, me, 'room.close', entry('room.close', 'room.status'), { scope: outside });
  if (!room) throw notFound('Diesen Raum gibt es nicht.');
  if (id === 'global' && (structure || p.status !== undefined || p.name !== undefined || p.category !== undefined || p.position !== undefined)) throw invalid('Der Global Chat bleibt bestehen.');
  const kind = p.kind ?? (room.kind as RoomKind);
  if (p.kind !== undefined || p.requires !== undefined) assertRequires(c, kind, p.requires ?? room.requires);
  if (needsClearance(room.kind) && !needsClearance(kind) && (await c.db.one('select 1 from messages where channel_id = $1 limit 1', [id]))) throw conflict('In diesem Raum wurde im Vertrauen geschrieben. Er lässt sich nicht nachträglich öffnen. Lege stattdessen einen neuen Raum an.');
  const closes = p.closesAt !== undefined ? p.closesAt : (room.closes_at as number | null);
  const opens = p.opensAt !== undefined ? p.opensAt : (room.opens_at as number | null);
  assertPeriod(kind, opens, closes);
  if (p.topicId !== undefined && (await topicRow(c.db, p.topicId)).area_id !== room.area_id) throw conflict('Räume wechseln nicht zwischen offenen und geschützten Bereichen.');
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
      ['kind', room.kind, p.kind],
      ['topic', room.topic_id, p.topicId],
      ['requires', room.requires.join(' '), p.requires?.join(' ')],
      ['consent', room.consent, p.consent],
      ['opensAt', room.opens_at, p.opensAt],
      ['closesAt', room.closes_at, p.closesAt],
      ['permanent', room.permanent, p.permanent],
    ] as const
  )
    .filter(([, b, a]) => a !== undefined && a !== b)
    .map(([field, b, a]) => ({ field, before: String(b ?? ''), after: String(a ?? '') }));
  if (!diff.length && !p.rules) return;
  await c.db.tx(async (q) => {
    await q.run(
      `update rooms set name = coalesce($2, name), description = coalesce($3, description), rules = coalesce($4, rules),
         announcement = case when $5 then $6 else announcement end, slow_mode = coalesce($7, slow_mode), status = coalesce($8, status),
         category = coalesce($9, category), position = coalesce($10, position), max_length = coalesce($11, max_length),
         kind = $12, topic_id = coalesce($13, topic_id), requires = coalesce($14, requires), consent = coalesce($15, consent),
         opens_at = to_timestamp($16::float8 / 1000), closes_at = to_timestamp($17::float8 / 1000), permanent = coalesce($18, permanent),
         active_since = case when $8 = 'active' and status <> 'active' then now() else active_since end where id = $1`,
      [id, p.name ?? null, p.description ?? null, p.rules ?? null, p.announcement !== undefined, p.announcement || null, p.slowModeSeconds ?? null, p.status ?? null, p.category ?? null, p.position ?? null, p.maxLength ?? null, kind, p.topicId ?? null, p.requires ?? null, p.consent ?? null, opens, closes, p.permanent ?? null],
    );
    await audit(q, me, { ...entry(layout ? 'room.update' : text ? editPermission : p.status !== undefined ? 'room.close' : slowPermission, p.status !== undefined ? 'room.status' : text || layout ? 'room.update' : 'room.slowmode'), diff });
  });
  if (p.kind !== undefined || p.requires !== undefined) c.hub.recheck(undefined, id);
  await roomChanged(c, id, p.kind !== undefined || p.requires !== undefined);
}

function assertPeriod(kind: RoomKind, opens: number | null, closes: number | null) {
  if (kind === 'event' && !closes) throw invalid('Ein Raum auf Zeit braucht ein Ende.');
  if (closes && opens && closes <= opens) throw invalid('Das Ende muss nach dem Beginn liegen.');
}

/**
 * Tells the apps about a new or changed room. Public rooms go to everybody; about the others only
 * those hear something who may know them.
 */
export async function roomChanged(c: Ctx, id: Id, access = false) {
  const r = (await c.db.one('select * from rooms where id = $1', [id]))!;
  const restricted = !!r.area_id || r.kind === 'private' || r.kind === 'invite' || r.kind === 'protected' || r.requires.length > 0;
  if (!restricted) return c.hub.toAll({ t: 'room', room: { ...base(r), access } });
  if (!r.area_id && r.kind !== 'private') c.hub.toAll({ t: 'room', room: { ...base(r), announcement: undefined, hostId: undefined, door: true } });
  // Those inside load the full picture themselves.
  const inside = (await c.db.rows(r.area_id ? `select user_id from area_members where area_id = $1 and status = 'active'` : 'select user_id from room_access where room_id = $1 and revoked_at is null', [r.area_id ?? id])).map((x) => x.user_id as Id);
  for (const u of inside) c.hub.toUser(u, { t: 'me' });
}

/* -------------------------------------------------------------- proposals */

export async function propose(c: Ctx, me: Me, p: { name: string; description: string; topicId?: Id; kind?: RoomKind }) {
  if (!may(me, 'room.propose')) throw forbidden();
  if (p.topicId && !(await communities(c, me)).topics.some((t) => t.id === p.topicId)) throw notFound('Dieses Thema gibt es nicht.');
  await throttle(c.db, `propose:${me.id}`, 3, 86_400, 'Heute hast du schon mehrere Räume beantragt.');
  await c.db.run('insert into room_proposals (user_id, name, description, topic_id, kind) values ($1, $2, $3, $4, $5)', [me.id, p.name, p.description, p.topicId ?? null, p.kind ?? 'open']);
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

export async function listProposals(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'room.create', { action: 'room.proposals', objectType: 'proposal', objectId: '*' });
  const rows = await c.db.rows(`select p.*, t.name as topic from room_proposals p left join topics t on t.id = p.topic_id where p.status = 'submitted' order by p.created_at limit 100`);
  return { proposals: rows.map((r) => ({ id: r.id, name: r.name, description: r.description, userId: r.user_id, at: r.created_at, topicId: r.topic_id ?? undefined, topic: r.topic ?? undefined, kind: r.kind, own: r.user_id === me.id })), people: await c.people.views(rows.map((r) => r.user_id)) };
}

export interface NewRoom {
  name: string;
  description: string;
  category?: 'lounge' | 'topic';
  topicId?: Id;
  templateId?: Id;
  kind?: RoomKind;
  opensAt?: number;
  closesAt?: number;
}

export async function decideProposal(c: Ctx, me: Me, id: Id, approve: boolean, o: Pick<NewRoom, 'category' | 'topicId' | 'templateId' | 'kind' | 'closesAt'>, answer: string) {
  const entry = { permission: 'room.create' as const, action: approve ? 'room.approve' : 'room.reject', objectType: 'proposal', objectId: id, reason: answer };
  await requirePermission(c.db, me, 'room.create', entry);
  const p0 = await c.db.one('select user_id from room_proposals where id = $1', [id]);
  if (p0?.user_id === me.id) await refuse(c.db, me, entry, 'Über eigene Anträge entscheidet eine andere Person');
  let proposer: Id | null = null;
  const roomId = await c.db.tx(async (q) => {
    const p = await q.one(`select * from room_proposals where id = $1 and status = 'submitted' for update`, [id]);
    if (!p) throw notFound('Dieser Vorschlag ist schon erledigt.');
    let created: Id | null = null;
    if (approve) {
      created = await insertRoom(c, q, { kind: p.kind, ...o, topicId: o.topicId ?? p.topic_id ?? undefined, name: p.name, description: p.description });
      // Whoever asked for a closed room can at least enter it.
      if (needsClearance((await q.one('select kind from rooms where id = $1', [created]))!.kind)) await grantRoom(q, created, p.user_id, me.id, 'assignment', null);
    }
    await q.run('update room_proposals set status = $2, room_id = $3, answer = $4, decided_by = $5, decided_at = now() where id = $1', [id, approve ? 'approved' : 'rejected', created, answer, me.id]);
    if (approve) await contribution(q, p.user_id, `proposal:${id}`, me.id, 'Raumvorschlag umgesetzt');
    await note(q, p.user_id, { kind: 'proposal', text: `${approve ? `Dein Raum „${p.name}“ ist eröffnet.` : `Dein Antrag „${p.name}“ wird nicht umgesetzt.`} ${answer}`, url: created ? `/rooms/${created}` : '/rooms' });
    proposer = p.user_id;
    await audit(q, me, entry);
    return created;
  });
  if (roomId) await opened(c, roomId);
  if (proposer) accessChanged(c, proposer);
}

const topicRow = async (q: Q, id: Id) => {
  const t = await q.one('select * from topics where id = $1', [id]);
  if (!t) throw notFound('Dieses Thema gibt es nicht.');
  return t;
};

async function insertRoom(c: Ctx, q: Q, n: NewRoom): Promise<Id> {
  const topic = n.topicId ? await topicRow(q, n.topicId) : undefined;
  const tpl = await q.one('select * from room_templates where id = $1', [n.templateId ?? topic?.template_id ?? 'offen']);
  if (!tpl) throw notFound('Diese Vorlage gibt es nicht.');
  const kind = n.kind && n.kind !== 'open' ? n.kind : (tpl.kind as RoomKind);
  assertRequires(c, kind, tpl.requires);
  assertPeriod(kind, n.opensAt ?? null, n.closesAt ?? null);
  const slugBase = n.name.toLowerCase().normalize('NFD').replace(/ß/g, 'ss').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'raum';
  const { count } = (await q.one('select count(*) as count from rooms'))!;
  const slug = (await q.one('select 1 from rooms where slug = $1 or id = $2', [slugBase, `r-${slugBase}`])) ? `${slugBase}-${count + 1}` : slugBase;
  const id = `r-${slug}`;
  await q.run(`insert into channels (id, kind) values ($1, 'room')`, [id]);
  await q.run(
    `insert into rooms (id, slug, name, description, category, hue, glyph, kind, topic_id, area_id, requires, rules, consent, slow_mode, max_length, opens_at, closes_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, to_timestamp($16::float8 / 1000), to_timestamp($17::float8 / 1000))`,
    [id, slug, n.name, n.description, n.category ?? 'topic', topic?.hue ?? (count * 67 + 30) % 360, topic?.glyph ?? [...n.name][0]!.toUpperCase(), kind, topic?.id ?? null, topic?.area_id ?? null, tpl.requires, tpl.rules, tpl.consent, tpl.slow_mode, tpl.max_length, n.opensAt ?? null, n.closesAt ?? null],
  );
  return id;
}

/** A new room: the apps learn about it, and those who were waiting for the topic get a notice. */
async function opened(c: Ctx, id: Id) {
  await roomChanged(c, id, true);
  const r = (await c.db.one('select id, name, kind, topic_id from rooms where id = $1', [id]))!;
  if (!r.topic_id || r.kind === 'private') return;
  const waiting = (await c.db.rows('select user_id from topic_follows where topic_id = $1 limit 2000', [r.topic_id])).map((x) => x.user_id as Id);
  if (!waiting.length) return;
  await c.db.run(`insert into notices (user_id, kind, text, url, room_id) select f.user_id, 'room', $2, $3, $4 from topic_follows f where f.topic_id = $1`, [r.topic_id, `Neuer Raum zu einem deiner Themen: ${r.name}`, `/rooms/${id}`, id]);
  waiting.forEach((u) => ring(c, u));
}

export async function createRoom(c: Ctx, me: Me, n: NewRoom) {
  const entry = { permission: 'room.create' as const, action: 'room.create', objectType: 'room', objectId: n.name };
  await requirePermission(c.db, me, 'room.create', entry);
  const id = await c.db.tx(async (q) => {
    const created = await insertRoom(c, q, n);
    await audit(q, me, { ...entry, objectId: created });
    return created;
  });
  await opened(c, id);
  return id;
}

/* ------------------------------------------------- structure, for the team */

export async function structure(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'room.create', { action: 'structure.read', objectType: 'structure', objectId: '*' });
  const [topics, templates, rooms] = await Promise.all([
    c.db.rows('select t.*, (select count(*) from topic_follows f where f.topic_id = t.id) as demand from topics t order by t.position, t.name'),
    c.db.rows('select * from room_templates order by position, name'),
    c.db.rows(
      `select r.*, (select count(*) from room_members m where m.room_id = r.id) as members, (select max(created_at) from messages m where m.channel_id = r.id) as last_at,
         (select count(*) from access_requests q where q.kind = 'room' and q.target = r.id and q.status = 'open') as waiting from rooms r order by r.position, r.name`,
    ),
  ]);
  return {
    topics: topics.map((t) => ({ ...toTopic(t), status: t.status as 'active' | 'hidden', templateId: t.template_id as Id, demand: t.demand as number })),
    templates: templates.map(toTemplate),
    // Names, settings and sizes. No content, and for rooms with clearance no names of people either.
    rooms: rooms.map((r) => ({ ...base(r), permanent: r.permanent as boolean, members: r.members as number, lastAt: (r.last_at ?? undefined) as number | undefined, waiting: r.waiting as number })),
    people: await c.people.views(rooms.map((r) => r.host_id).filter(Boolean)),
  };
}

export interface TemplateInput {
  name: string;
  description: string;
  kind: RoomKind;
  rules: string[];
  consent: boolean;
  requires: Requirement[];
  slowModeSeconds: number;
  maxLength: number;
}
const toTemplate = (t: Row) => ({ id: t.id as Id, name: t.name as string, description: t.description as string, kind: t.kind as RoomKind, rules: t.rules as string[], consent: t.consent as boolean, requires: t.requires as Requirement[], slowModeSeconds: t.slow_mode as number, maxLength: t.max_length as number });

const slugOf = (name: string) => name.toLowerCase().normalize('NFD').replace(/ß/g, 'ss').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'thema';

async function freeId(q: Q, table: 'topics' | 'room_templates', wanted: string) {
  for (let i = 1; i < 100; i++) {
    const id = i === 1 ? wanted : `${wanted}-${i}`;
    if (!(await q.one(`select 1 from ${table} where id = $1`, [id]))) return id;
  }
  throw conflict('Bitte wähle einen anderen Namen.');
}

export async function saveTemplate(c: Ctx, me: Me, id: Id | undefined, t: TemplateInput) {
  const entry = { permission: 'structure.manage' as const, action: id ? 'template.update' : 'template.create', objectType: 'template', objectId: id ?? t.name };
  await requirePermission(c.db, me, 'structure.manage', entry);
  if (t.kind === 'verified' && !t.requires.length) throw invalid('Ein Raum mit Nachweis braucht mindestens eine Voraussetzung.');
  return c.db.tx(async (q) => {
    const key = id ?? (await freeId(q, 'room_templates', slugOf(t.name)));
    const args = [key, t.name, t.description, t.kind, t.rules, t.consent, t.requires, t.slowModeSeconds, t.maxLength];
    const n = id
      ? await q.run('update room_templates set name = $2, description = $3, kind = $4, rules = $5, consent = $6, requires = $7, slow_mode = $8, max_length = $9 where id = $1', args)
      : await q.run('insert into room_templates (id, name, description, kind, rules, consent, requires, slow_mode, max_length) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)', args);
    if (!n) throw notFound('Diese Vorlage gibt es nicht.');
    await audit(q, me, { ...entry, objectId: key });
    return { id: key };
  });
}

export async function deleteTemplate(c: Ctx, me: Me, id: Id) {
  const entry = { permission: 'structure.manage' as const, action: 'template.delete', objectType: 'template', objectId: id };
  await requirePermission(c.db, me, 'structure.manage', entry);
  await c.db.tx(async (q) => {
    if (id === 'offen' || (await q.one('select 1 from topics where template_id = $1 limit 1', [id]))) throw conflict('Diese Vorlage wird noch von einem Thema verwendet.');
    if (!(await q.run('delete from room_templates where id = $1', [id]))) throw notFound('Diese Vorlage gibt es nicht.');
    await audit(q, me, entry);
  });
}

export interface TopicInput {
  name: string;
  description: string;
  parentId?: Id;
  glyph?: string;
  hue?: number;
  position?: number;
  status?: 'active' | 'hidden';
  sensitive?: boolean;
  templateId?: Id;
}

export async function saveTopic(c: Ctx, me: Me, id: Id | undefined, t: Partial<TopicInput>) {
  const entry = { permission: 'structure.manage' as const, action: id ? 'topic.update' : 'topic.create', objectType: 'topic', objectId: id ?? t.name ?? '?' };
  await requirePermission(c.db, me, 'structure.manage', entry);
  const out = await c.db.tx(async (q) => {
    const parent = t.parentId ? await topicRow(q, t.parentId) : undefined;
    if (parent?.parent_id) throw invalid('Themen haben höchstens zwei Ebenen.');
    if (t.templateId && !(await q.one('select 1 from room_templates where id = $1', [t.templateId]))) throw notFound('Diese Vorlage gibt es nicht.');
    if (id) {
      const cur = await topicRow(q, id);
      if (t.parentId !== undefined && t.parentId !== cur.parent_id) {
        if (!cur.parent_id || t.parentId === id) throw invalid('Eine Themenwelt bleibt auf der obersten Ebene.');
        if ((parent?.area_id ?? null) !== cur.area_id) throw conflict('Themen wechseln nicht zwischen offenen und geschützten Bereichen.');
      }
      await q.run(
        `update topics set name = coalesce($2, name), description = coalesce($3, description), parent_id = coalesce($4, parent_id), glyph = coalesce($5, glyph), hue = coalesce($6, hue),
           position = coalesce($7, position), status = coalesce($8, status), sensitive = coalesce($9, sensitive), template_id = coalesce($10, template_id) where id = $1`,
        [id, t.name ?? null, t.description ?? null, t.parentId ?? null, t.glyph ?? null, t.hue ?? null, t.position ?? null, t.status ?? null, t.sensitive ?? null, t.templateId ?? null],
      );
      await audit(q, me, { ...entry, diff: Object.entries(t).filter(([, v]) => v !== undefined).map(([field, v]) => ({ field, after: String(v) })) });
      return { id };
    }
    const key = await freeId(q, 'topics', `t-${slugOf(t.name!)}`);
    await q.run('insert into topics (id, parent_id, area_id, name, description, glyph, hue, position, status, sensitive, template_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)', [
      key,
      parent?.id ?? null,
      parent?.area_id ?? null,
      t.name,
      t.description ?? '',
      t.glyph ?? parent?.glyph ?? '◇',
      t.hue ?? parent?.hue ?? 40,
      t.position ?? 100,
      t.status ?? 'active',
      t.sensitive ?? parent?.sensitive ?? false,
      t.templateId ?? parent?.template_id ?? 'offen',
    ]);
    await audit(q, me, { ...entry, objectId: key });
    return { id: key };
  });
  c.hub.toAll({ t: 'config' });
  return out;
}

/** Only what nobody uses. Otherwise hide it. */
export async function deleteTopic(c: Ctx, me: Me, id: Id) {
  const entry = { permission: 'structure.manage' as const, action: 'topic.delete', objectType: 'topic', objectId: id };
  await requirePermission(c.db, me, 'structure.manage', entry);
  await c.db.tx(async (q) => {
    if (await q.one('select 1 from rooms where topic_id = $1 union all select 1 from topics where parent_id = $1 limit 1', [id])) throw conflict('Hier gibt es noch Räume oder Themen. Blende es stattdessen aus.');
    await q.run('update room_proposals set topic_id = null where topic_id = $1', [id]);
    if (!(await q.run('delete from topics where id = $1', [id]))) throw notFound('Dieses Thema gibt es nicht.');
    await audit(q, me, entry);
  });
  c.hub.toAll({ t: 'config' });
}

/* -------------------------------------------------------------- deadlines */

/** Closes rooms whose time is over and archives rooms that have gone quiet. Nothing is deleted. */
export async function tidyRooms(c: Ctx): Promise<number> {
  const over = await c.db.rows(`update rooms set status = 'archived' where status = 'active' and closes_at < now() returning id, name, host_id`);
  const quiet =
    c.cfg.ROOM_ARCHIVE_DAYS > 0
      ? await c.db.rows(
          `update rooms r set status = 'archived' where status = 'active' and not permanent and kind <> 'event' and active_since < now() - make_interval(days => $1)
             and not exists (select 1 from messages m where m.channel_id = r.id and m.created_at > now() - make_interval(days => $1)) returning id, name, host_id`,
          [c.cfg.ROOM_ARCHIVE_DAYS],
        )
      : [];
  for (const [list, action] of [[over, 'room.ended'], [quiet, 'room.archived']] as const)
    for (const r of list) {
      await audit(c.db, null, { permission: 'room.close', action, objectType: 'room', objectId: r.id });
      if (r.host_id) {
        await note(c.db, r.host_id, { kind: 'room', text: action === 'room.ended' ? `„${r.name}“ ist beendet und jetzt im Archiv.` : `„${r.name}“ war lange still und ist jetzt im Archiv. Das Team kann den Raum wieder öffnen.`, url: `/rooms/${r.id}`, roomId: r.id });
        ring(c, r.host_id);
      }
      await roomChanged(c, r.id);
    }
  return over.length + quiet.length;
}


let busyRooms: { at: number; list: { id: Id; level: 1 | 2 | 3 }[] } | undefined;
/** How lively open rooms were in the last day, in three steps. Protected rooms are not part of it. */
export async function activity(c: Ctx) {
  if (busyRooms && Date.now() - busyRooms.at < 60_000 && c.cfg.APP_ENV !== 'test') return busyRooms.list;
  const rows = await c.db.rows(
    `select m.channel_id as id, count(*) as n from messages m join rooms r on r.id = m.channel_id
      where m.created_at > now() - interval '24 hours' and m.kind = 'user' and r.kind in ('open', 'moderated') and r.area_id is null and r.status = 'active' group by m.channel_id`,
  );
  busyRooms = { at: Date.now(), list: rows.map((r) => ({ id: r.id as Id, level: r.n >= 50 ? 3 : r.n >= 10 ? 2 : 1 })) };
  return busyRooms.list;
}
