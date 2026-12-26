import type { Id, Message, Notice, NoticeKind } from '../../src/domain/types';
import { DEFAULT_PREFS } from '../../src/domain/prefs';
import { quietNow } from '../../src/domain/quiet';
import { excerpt } from '../../src/domain/text';
import { hiddenRooms, isOpen, readers } from './access';
import type { Channel } from './chat';
import type { Ctx } from './ctx';
import type { Q } from './db';
import type { Me } from './session';

/** What happened while someone was away, or what the team decided. Kept until it is old, never pushed around as text. */

export interface NewNotice {
  kind: NoticeKind;
  text?: string;
  url?: string;
  actorId?: Id;
  messageId?: Id;
  /** Not sent to people who switched this kind off. Without it a notice always arrives. */
  optional?: 'notifyEvents' | 'notifyTraffic' | 'notifyProgress';
  /** Room the notice is about: it disappears with the access. */
  roomId?: Id;
}

/** Writes a notice, inside the transaction of the decision it reports. Call `ring` afterwards. */
export const note = (q: Q, userId: Id, n: NewNotice) =>
  q.run(
    `insert into notices (user_id, kind, actor_id, message_id, text, url, room_id) select $1, $2, $3, $4, $5, $6, $7
      where $8::text is null or exists (select 1 from profiles where user_id = $1 and coalesce((prefs->>$8)::boolean, $9))`,
    [userId, n.kind, n.actorId ?? null, n.messageId ?? null, (n.text ?? '').slice(0, 400), n.url ?? '', n.roomId ?? null, n.optional ?? null, n.optional ? DEFAULT_PREFS[n.optional] : true],
  );

const MEASURE: Record<string, string> = { warn: 'Verwarnung', removal: 'Eine Nachricht von dir wurde entfernt', timeout: 'Schreibpause', 'room-ban': 'Raumsperre', restrict: 'Konto eingeschränkt', suspend: 'Konto gesperrt' };
/** Every measure against an account can be read again later, with the way to object in the profile. */
export const noteMeasure = (q: Q, userId: Id, kind: string, reason: string) => note(q, userId, { kind: 'sanction', text: `${MEASURE[kind]}: ${reason}`, url: '/profile' });

export const ring = (c: Ctx, userId: Id, channelId?: Id) => c.hub.toUser(userId, { t: 'notice', c: channelId });

/** Both in one step, for events without a transaction of their own. */
export async function tell(c: Ctx, userId: Id, n: NewNotice) {
  await note(c.db, userId, n);
  ring(c, userId);
}

/** Mentions and answers in rooms. Private messages have their own counter. */
export async function onMessage(c: Ctx, m: Message, ch: Channel, authorId: Id) {
  if (!ch.room || m.kind !== 'user') return;
  const replied = m.replyTo && (await c.db.one('select author_id from messages where id = $1', [m.replyTo.messageId]))?.author_id;
  const targets = new Set([...m.mentions, ...(replied ? [replied as Id] : [])]);
  targets.delete(authorId);
  await onRoomNews(c, ch, authorId);
  if (!targets.size) return;
  const quiet = new Set((await c.db.rows(`select user_id from room_members where room_id = $1 and notify = 'none' and user_id = any($2)`, [ch.id, [...targets]])).map((r) => r.user_id as Id));
  const ignored = new Set((await c.db.rows('select user_id from blocks where target_id = $1 and user_id = any($2) union select user_id from mutes where target_id = $1 and user_id = any($2)', [authorId, [...targets]])).map((r) => r.user_id as Id));
  const some = [...targets].slice(0, 10);
  // Nobody hears about a room they may not read, not even that somebody wrote their name there.
  const allowed = isOpen(ch.room) ? new Set(some) : await readers(c, ch.id, some);
  for (const [id, p] of await c.people.load(some)) {
    if (p.deleted || (p.quiet && quietNow(p.quiet)?.people.includes(authorId)) || ignored.has(id) || quiet.has(id) || !allowed.has(id) || !p.prefs.notifyMentions) continue;
    await note(c.db, id, { kind: m.mentions.includes(id) ? 'mention' : 'reply', actorId: m.authorId === authorId ? authorId : undefined, messageId: m.id, roomId: ch.id });
    ring(c, id, ch.id);
    // The address of a protected room does not travel through a push service.
    void c.push.notify(id, 'mention', m.authorId === authorId ? authorId : undefined, isOpen(ch.room) ? (ch.id === 'global' ? '#/global' : `#/rooms/${ch.id}`) : '#/notices').catch((e: Error) => c.log.warn({ err: e.message }, 'push failed'));
  }
}

const lastNews = new Map<Id, number>();
/** For those who want to know about everything in a room: one notice until they look, never one per message. */
async function onRoomNews(c: Ctx, ch: Channel, authorId: Id) {
  if (ch.id === 'global' || Date.now() - (lastNews.get(ch.id) ?? 0) < 60_000) return;
  lastNews.set(ch.id, Date.now());
  if (lastNews.size > 500) lastNews.delete(lastNews.keys().next().value!);
  const rows = await c.db.rows(
    `select m.user_id from room_members m where m.room_id = $1 and m.notify = 'all' and m.user_id <> $2
       and not exists (select 1 from notices n where n.user_id = m.user_id and n.room_id = $1 and n.kind = 'room' and n.message_id is null and n.seen_at is null) limit 500`,
    [ch.id, authorId],
  );
  const wait = rows.map((r) => r.user_id as Id).filter((u) => !c.hub.isIn(u, ch.id));
  if (!wait.length) return;
  const allowed = isOpen(ch.room!) ? new Set(wait) : await readers(c, ch.id, wait);
  for (const u of allowed) {
    await note(c.db, u, { kind: 'room', text: ch.room!.area_id ? 'Neues in einem deiner Räume' : `Neues in ${ch.room!.name}`, url: `/rooms/${ch.id}`, roomId: ch.id });
    ring(c, u);
  }
}

const VISIBLE = `n.user_id = $1
    and (n.room_id is null or n.room_id <> all($2)) and (n.message_id is null or (m.deleted is null and m.channel_id <> all($2)))
    and (n.actor_id is null or not exists (select 1 from blocks b where b.user_id = $1 and b.target_id = n.actor_id))`;
const FROM = 'from notices n left join messages m on m.id = n.message_id';

export async function list(c: Ctx, me: Me, before?: number) {
  const rows = await c.db.rows(
    `select n.*, m.text as message_text, m.channel_id ${FROM} where ${VISIBLE} and ($3::bigint is null or n.id < $3) order by n.id desc limit 41`,
    [me.id, await hiddenRooms(c.db, me), before ?? null],
  );
  const items: Notice[] = rows.slice(0, 40).map((r) => ({
    id: r.id,
    kind: r.kind,
    actorId: r.actor_id ?? undefined,
    text: r.message_text !== null ? excerpt(r.message_text, 160) : r.text,
    url: r.message_id ? (r.channel_id === 'global' ? '/global' : `/rooms/${r.channel_id}`) : r.url || undefined,
    channelId: r.channel_id ?? undefined,
    messageId: r.message_id ?? undefined,
    at: r.created_at,
    seen: !!r.seen_at,
  }));
  return { items, more: rows.length > 40, people: await c.people.views(items.map((i) => i.actorId).filter((x): x is Id => !!x)) };
}

export const unseen = async (c: Ctx, me: Me, hidden?: Id[]): Promise<number> => (await c.db.one(`select count(*) as n from (select 1 ${FROM} where ${VISIBLE} and n.seen_at is null limit 100) x`, [me.id, hidden ?? (await hiddenRooms(c.db, me))]))!.n;

/** Marks everything up to one entry, or everything from one chat that is on screen right now. */
export async function seen(c: Ctx, me: Me, upTo: { id?: number; channelId?: Id }) {
  if (upTo.channelId) await c.db.run('update notices set seen_at = now() where user_id = $1 and seen_at is null and (room_id = $2 or message_id in (select m.id from messages m join notices n on n.message_id = m.id where n.user_id = $1 and n.seen_at is null and m.channel_id = $2))', [me.id, upTo.channelId]);
  else await c.db.run('update notices set seen_at = now() where user_id = $1 and seen_at is null and id <= $2', [me.id, upTo.id ?? 0]);
  const n = await unseen(c, me);
  // Other devices of the same person clear their mark as well.
  c.hub.toUser(me.id, { t: 'notices', n });
  return { unseen: n };
}
