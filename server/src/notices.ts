import type { Id, Message, Notice, NoticeKind } from '../../src/domain/types';
import { excerpt } from '../../src/domain/text';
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
}

/** Writes a notice, inside the transaction of the decision it reports. Call `ring` afterwards. */
export const note = (q: Q, userId: Id, n: NewNotice) =>
  q.run('insert into notices (user_id, kind, actor_id, message_id, text, url) values ($1, $2, $3, $4, $5, $6)', [userId, n.kind, n.actorId ?? null, n.messageId ?? null, (n.text ?? '').slice(0, 400), n.url ?? '']);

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
export async function onMessage(c: Ctx, m: Message, ch: Channel) {
  if (!ch.room || m.kind !== 'user') return;
  const replied = m.replyTo?.authorId;
  const targets = new Set([...m.mentions, ...(replied && replied !== 'system' ? [replied] : [])]);
  targets.delete(m.authorId);
  if (!targets.size) return;
  const ignored = new Set((await c.db.rows('select user_id from blocks where target_id = $1 and user_id = any($2) union select user_id from mutes where target_id = $1 and user_id = any($2)', [m.authorId, [...targets]])).map((r) => r.user_id as Id));
  for (const [id, p] of await c.people.load([...targets].slice(0, 10))) {
    if (p.deleted || ignored.has(id) || !p.prefs.notifyMentions) continue;
    await note(c.db, id, { kind: m.mentions.includes(id) ? 'mention' : 'reply', actorId: m.authorId, messageId: m.id });
    ring(c, id, ch.id);
  }
}

const VISIBLE = `n.user_id = $1
    and (n.message_id is null or (m.deleted is null and m.channel_id <> all($2)))
    and (n.actor_id is null or not exists (select 1 from blocks b where b.user_id = $1 and b.target_id = n.actor_id))`;
const FROM = 'from notices n left join messages m on m.id = n.message_id';

export async function list(c: Ctx, me: Me, before?: number) {
  const rows = await c.db.rows(
    `select n.*, m.text as message_text, m.channel_id ${FROM} where ${VISIBLE} and ($3::bigint is null or n.id < $3) order by n.id desc limit 41`,
    [me.id, [...me.bannedRooms], before ?? null],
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

export const unseen = async (c: Ctx, me: Me): Promise<number> => (await c.db.one(`select count(*) as n from (select 1 ${FROM} where ${VISIBLE} and n.seen_at is null limit 100) x`, [me.id, [...me.bannedRooms]]))!.n;

/** Marks everything up to one entry, or everything from one chat that is on screen right now. */
export async function seen(c: Ctx, me: Me, upTo: { id?: number; channelId?: Id }) {
  if (upTo.channelId) await c.db.run('update notices n set seen_at = now() from messages m where m.id = n.message_id and n.user_id = $1 and m.channel_id = $2 and n.seen_at is null', [me.id, upTo.channelId]);
  else await c.db.run('update notices set seen_at = now() where user_id = $1 and seen_at is null and id <= $2', [me.id, upTo.id ?? 0]);
  const n = await unseen(c, me);
  // Other devices of the same person clear their mark as well.
  c.hub.toUser(me.id, { t: 'notices', n });
  return { unseen: n };
}
