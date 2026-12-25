import type { Id, Requirement, RoomKind, Scope } from '../../src/domain/types';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import type { Me } from './session';

/**
 * Who may see and read which room. One rule for everything: streams, search, notices, events,
 * saved messages, room lists and live connections all come here.
 */

/** What the current configuration accepts. Travels with the person, so no path can forget it. */
export interface View {
  /** Proofs count only while their provider is in use. */
  providers: string[];
  areas: boolean;
}
export type Viewer = Pick<Me, 'id' | 'bannedRooms' | 'view'>;

/** Reading needs an individual clearance. */
export const needsClearance = (kind: RoomKind) => kind === 'invite' || kind === 'protected' || kind === 'private';
/** Content that platform-wide roles do not see. */
export const isSealed = (r: Row) => !!r.area_id || needsClearance(r.kind) || r.kind === 'verified';
/** The same as `isSealed`, for a joined `rooms rm`. */
export const SEALED_SQL = `(rm.area_id is not null or rm.kind in ('invite', 'protected', 'private', 'verified'))`;
/** Every member may read here: no need to look anybody up. */
export const isOpen = (r: Row) => !isSealed(r) && !r.requires.length;
export const roomScope = (r: Row): Scope => ({ kind: 'room', id: r.id, ...(r.area_id ? { area: r.area_id } : {}), ...(isSealed(r) ? { sealed: true as const } : {}) });

/** Columns for `rooms r`; `$1` is the person, `$2` the accepted providers. */
const ACCESS = `r.*,
    exists (select 1 from room_members rm where rm.room_id = r.id and rm.user_id = $1) as joined,
    (select coalesce(extract(epoch from a.expires_at) * 1000, 1e15)::float8 from room_access a where a.room_id = r.id and a.user_id = $1 and a.revoked_at is null and (a.expires_at is null or a.expires_at > now())) as cleared_until,
    case when r.area_id is null then null else (select coalesce(extract(epoch from am.expires_at) * 1000, 1e15)::float8 from area_members am join areas ar on ar.id = am.area_id and ar.status = 'open'
        where am.area_id = r.area_id and am.user_id = $1 and am.status = 'active' and (am.expires_at is null or am.expires_at > now())) end as area_until,
    case when r.area_id is null then null else (select jsonb_build_object('id', 'a:' || al.id, 'nick', al.name, 'on', am.use_alias) from area_aliases al join area_members am on am.area_id = al.area_id and am.user_id = al.user_id where al.area_id = r.area_id and al.user_id = $1) end as my_alias,
    case when r.area_id is null then true else exists (select 1 from area_members am where am.area_id = r.area_id and am.user_id = $1 and am.confirmed_at is not null) end as settled,
    case when cardinality(r.requires || coalesce((select ar.requires from areas ar where ar.id = r.area_id), '{}')) = 0 then '{}' else r.requires || coalesce((select ar.requires from areas ar where ar.id = r.area_id), '{}') end as needs,
    case when cardinality(r.requires) = 0 and r.area_id is null then null else (select jsonb_object_agg(p.kind, floor(extract(epoch from p.valid_until) * 1000)) from trust_proofs p
        where p.user_id = $1 and p.revoked_at is null and p.valid_until > now() and p.provider = any($2)) end as proofs,
    case when 'email' = any(r.requires || coalesce((select ar.requires from areas ar where ar.id = r.area_id), '{}')) then exists (select 1 from users u where u.id = $1 and u.email_verified_at is not null) else true end as email_ok`;

export interface Verdict {
  /** The person may know that the room exists. */
  visible: boolean;
  read: boolean;
  missing: Requirement[];
  /** Reading ends at this time without any further decision. */
  until: number;
}

const time = (v: unknown): number => Number(v ?? 0);

export function judge(me: Viewer, r: Row): Verdict {
  const none = { visible: false, read: false, missing: [], until: 0 };
  let until = Infinity;
  if (r.area_id) {
    const end = time(r.area_until);
    if (!me.view.areas || !end) return none;
    until = Math.min(until, end);
  }
  const cleared = time(r.cleared_until);
  if (r.kind === 'private' && !cleared) return none;
  const missing: Requirement[] = [];
  for (const k of new Set(r.needs as Requirement[])) {
    const end = k === 'email' ? (r.email_ok ? Infinity : 0) : time(r.proofs?.[k]);
    if (!end) missing.push(k);
    until = Math.min(until, end);
  }
  if (needsClearance(r.kind)) until = Math.min(until, cleared);
  const read = !missing.length && until > Date.now();
  return { visible: true, read, missing, until: read ? until : 0 };
}

/** For open rooms nothing has to be looked up. The same columns as above, with what `judge` expects of them. */
const OPEN = `r.*, exists (select 1 from room_members rm where rm.room_id = r.id and rm.user_id = $1) as joined,
    null as cleared_until, null as area_until, null as my_alias, true as settled, '{}'::text[] as needs, null as proofs, true as email_ok`;

/**
 * Rooms with everything `judge` needs. Most rooms are open and are read with every message, and
 * planning the full question costs the database more than answering it: so it is asked only for the others.
 */
async function load(q: Q, me: Viewer, where: string, args: unknown[] = []): Promise<Row[]> {
  const rows = await q.rows(`select ${OPEN} from rooms r where ${where}`, [me.id, ...args]);
  const shut = rows.filter((r) => !isOpen(r)).map((r) => r.id as Id);
  if (!shut.length) return rows;
  const full = new Map((await q.rows(`select ${ACCESS} from rooms r where r.id = any($3)`, [me.id, me.view.providers, shut])).map((r) => [r.id as Id, r]));
  return rows.flatMap((r) => (isOpen(r) ? [r] : (full.get(r.id) ?? [])));
}

export const accessRow = async (q: Q, me: Viewer, roomId: Id, lock = ''): Promise<Row | undefined> => (await load(q, me, `r.id = $2${lock}`, [roomId]))[0];
/** All rooms this person may know about, each with the verdict, and those whose content stays hidden: one question for both. */
export async function survey(q: Q, me: Viewer): Promise<{ rooms: { row: Row; verdict: Verdict }[]; hidden: Id[] }> {
  const rows = await load(q, me, 'true order by r.position, r.name');
  const all = rows.map((row) => ({ row, verdict: judge(me, row) }));
  return { rooms: all.filter((x) => x.verdict.visible), hidden: [...me.bannedRooms, ...all.filter((x) => !x.verdict.read).map((x) => x.row.id as Id)] };
}

/** Rooms whose content must not show up anywhere for this person. For use in `channel_id <> all(...)`. */
export async function hiddenRooms(q: Q, me: Viewer): Promise<Id[]> {
  const rows = await load(q, me, `r.kind <> 'open' or r.area_id is not null or cardinality(r.requires) > 0`);
  return [...me.bannedRooms, ...rows.filter((r) => !judge(me, r).read).map((r) => r.id as Id)];
}

/** Of these people, who may read this room right now. */
export async function readers(c: Ctx, roomId: Id, userIds: Id[]): Promise<Set<Id>> {
  const out = new Set<Id>();
  const banned = new Set((await c.db.rows(`select user_id from sanctions where kind = 'room-ban' and room_id = $1 and user_id = any($2) and revoked_at is null and (expires_at is null or expires_at > now())`, [roomId, userIds])).map((r) => r.user_id as Id));
  for (const id of userIds) if (!banned.has(id) && (await mayRead(c, id, [roomId])).has(roomId)) out.add(id);
  return out;
}

/** For open connections: the rooms among these that a person may read, and until when. */
export async function mayRead(c: Ctx, userId: Id, rooms: Id[]): Promise<Map<Id, number>> {
  const me: Viewer = { id: userId, bannedRooms: new Set(), view: view(c) };
  const rows = await load(c.db, me, 'r.id = any($2)', [rooms]);
  return new Map(rows.map((r) => [r.id as Id, judge(me, r).until] as const).filter(([, until]) => until > Date.now()));
}

export const view = (c: Pick<Ctx, 'modules' | 'proofs'>): View => ({ providers: c.modules.on('trust') ? c.proofs.accepted() : [], areas: c.modules.on('safe-zone') });
