import { isCommand } from '../../src/domain/commands';
import type { Id, Message, ReactionKind } from '../../src/domain/types';
import { DEFAULT_SEND_POLICY, checkSend } from '../../src/domain/rateLimit';
import { LIMITS, excerpt, extractMentionNicks, nickKey, normalizeInput, tokenize, validateMessage, validationMessage } from '../../src/domain/text';
import { accessRow, isSealed, judge, roomScope, type Viewer } from './access';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { isUniqueViolation, type Q, type Row } from './db';
import { onMessage as onModbot } from './modbot';
import { noteMeasure, onMessage, ring } from './notices';
import { AppError, conflict, forbidden, invalid, limited, notFound } from './errors';
import { assertMayWrite, isNewcomerRow, may, type Me } from './session';

/* ---------------------------------------------------------------- mapping */

const SELECT = `select m.*, r.author_id as r_author, r.alias_id as r_alias, r.text as r_text, r.deleted as r_deleted, x.width, x.height,
    (select jsonb_object_agg(kind, users) from (select kind, jsonb_agg(coalesce('a:' || alias_id, user_id::text) order by user_id) as users from reactions where message_id = m.id group by kind) k) as reactions
  from messages m left join messages r on r.id = m.reply_to left join media x on x.id = m.media_id and x.removed_at is null`;

/** Under a pseudonym only that leaves the server: the account behind it is in no answer and no event. */
const shown = (author: Id | null, alias: Id | null): Id => (alias ? `a:${alias}` : (author ?? 'system'));

const toMessage = (r: Row): Message => ({
  id: r.id,
  clientId: r.client_id ?? undefined,
  channelId: r.channel_id,
  kind: r.kind,
  authorId: shown(r.author_id, r.alias_id),
  text: r.text,
  createdAt: r.created_at,
  editedAt: r.edited_at ?? undefined,
  deleted: r.deleted ?? undefined,
  // Always derived from the current original: a deleted message does not live on as a quote.
  replyTo: r.reply_to ? { messageId: r.reply_to, authorId: shown(r.r_author, r.r_alias), excerpt: r.r_deleted ? 'Nachricht gelöscht' : excerpt(r.r_text ?? '') } : undefined,
  mentions: r.mentions,
  reactions: r.reactions ?? {},
  delivery: 'sent',
  image: r.media_id && r.width ? { src: `api/media/${r.media_id}`, alt: 'Privates Bild', width: r.width, height: r.height } : undefined,
  seq: r.seq,
  rev: r.rev,
});

export const loadMessages = async (q: Q, ids: Id[]) => (await q.rows(`${SELECT} where m.id = any($1)`, [ids])).map(toMessage);

const peopleOf = (items: Message[]) => new Set(items.flatMap((m) => [m.authorId, ...(m.replyTo ? [m.replyTo.authorId] : [])]).filter((x) => x !== 'system'));

/* ----------------------------------------------------------------- access */

export interface Channel {
  id: Id;
  room?: Row;
  /** End of the right to read, without any further decision. */
  until?: number;
  conv?: Row;
  users?: Id[];
}

const ID = /^(?:global|r-[a-z0-9-]{1,40}|dm:[0-9a-f-]{36})$/;

/** The only gate to a stream. Unknown and foreign conversations look the same from outside. */
export async function openChannel(q: Q, me: Viewer, id: Id, lock = false): Promise<Channel> {
  if (!ID.test(id)) throw notFound('Diesen Raum gibt es nicht.');
  if (id.startsWith('dm:')) {
    const conv = await q.one(`select * from conversations where channel_id = $1 and (user_a = $2 or user_b = $2)${lock ? ' for share' : ''}`, [id, me.id]);
    if (!conv) throw notFound('Dieses Gespräch gibt es nicht.');
    return { id, conv, users: [conv.user_a, conv.user_b] };
  }
  const room = await accessRow(q, me, id, lock ? ' for share of r' : '');
  const v = room && judge(me, room);
  if (!room || !v!.visible) throw notFound('Diesen Raum gibt es nicht.');
  if (me.bannedRooms.has(id)) throw forbidden('Du bist für diesen Raum gesperrt.', 'room_ban');
  if (!v!.read) throw forbidden(v!.missing.length ? 'Für diesen Raum fehlt dir ein Nachweis.' : 'Für diesen Raum fehlt dir der Zugang.', 'no_access');
  return { id, room, until: v!.until };
}

export const peerOf = (conv: Row, meId: Id): Id => (conv.user_a === meId ? conv.user_b : conv.user_a);

async function assertWritable(q: Q, me: Me, ch: Channel) {
  assertMayWrite(me);
  if (ch.room) {
    if (ch.room.status !== 'active') throw forbidden('Dieser Raum ist geschlossen.', 'room_closed');
    if (ch.room.opens_at && ch.room.opens_at > Date.now()) throw forbidden('Dieser Raum öffnet erst noch.', 'room_closed');
    if (ch.room.closes_at && ch.room.closes_at <= Date.now()) throw forbidden('Dieser Raum ist beendet.', 'room_closed');
    if (!ch.room.settled) throw forbidden('Lege zuerst fest, wie du in diesem Bereich auftreten möchtest.', 'not_settled');
    if (ch.room.category !== 'global' && !ch.room.joined) throw forbidden('Tritt dem Raum bei, um mitzuschreiben.', 'not_member');
    return;
  }
  if (ch.conv!.state !== 'accepted') throw forbidden('Ihr könnt erst nach angenommener Anfrage schreiben.', 'not_accepted');
  const peer = peerOf(ch.conv!, me.id);
  if (await q.one('select 1 from blocks where (user_id = $1 and target_id = $2) or (user_id = $2 and target_id = $1)', [me.id, peer])) {
    throw forbidden('In diesem Gespräch kann gerade nicht geschrieben werden.', 'closed');
  }
}

/* ------------------------------------------------------------------ spam */

const recent = new Map<Id, { sends: number[]; texts: string[] }>();

/** Runs without any await between check and record, so parallel requests cannot slip through. */
function checkFlood(me: Me, text: string, isImage: boolean): () => void {
  const now = Date.now();
  const r = recent.get(me.id) ?? { sends: [], texts: [] };
  const check = checkSend(r.sends, now, DEFAULT_SEND_POLICY);
  if (!check.ok) throw limited('Kurz durchatmen – du hast gerade viele Nachrichten gesendet.', check.waitMs);
  if (!isImage && r.texts.some((t) => t.toLowerCase() === text.toLowerCase())) throw invalid(validationMessage({ code: 'duplicate' }));
  const next = { sends: [...r.sends.filter((t) => now - t < DEFAULT_SEND_POLICY.windowMs), now], texts: isImage ? r.texts : [text, ...r.texts].slice(0, 3) };
  recent.delete(me.id);
  recent.set(me.id, next);
  if (recent.size > 5000) recent.delete(recent.keys().next().value!);
  // A message that was not stored must not count against its author.
  return () => recent.set(me.id, r);
}

async function mentionIds(q: Q, text: string, ch: Channel): Promise<Id[]> {
  const nicks = extractMentionNicks(text);
  if (!nicks.length || ch.conv) return [];
  const wanted = new Set(nicks.map((n) => n.toLowerCase()));
  return (await q.rows('select user_id, nick from profiles where nick_key = any($1)', [nicks.map(nickKey)])).filter((r) => wanted.has(r.nick.toLowerCase())).map((r) => r.user_id);
}

/* ---------------------------------------------------------------- writing */

const nextRev = async (q: Q, channelId: Id, withSeq = false) =>
  (await q.one(`update channels set last_rev = last_rev + 1${withSeq ? ', last_seq = last_seq + 1' : ''} where id = $1 returning last_rev, last_seq`, [channelId]))!;

/** `rev`: the change that led here. The message may have been changed again before it is read, then nothing else would name it. */
async function publish(c: Ctx, ch: Channel, ids: Id[], rev?: number): Promise<Message[]> {
  const items = await loadMessages(c.db, ids);
  c.hub.messages(ch.id, items, await c.people.views(peopleOf(items)), ch.users, rev);
  return items;
}

/** Commands for ModBOT are private. The app never sends them; should one arrive anyway, it stops here. */
function refuseCommand(c: Ctx, text: string) {
  if (c.modules.on('modbot') && isCommand(text)) throw new AppError(400, 'command', 'Das ist ein Befehl für ModBOT. Er wurde nicht gesendet.');
}

export interface SendInput {
  channelId: Id;
  clientId: string;
  text: string;
  replyToId?: Id;
  mediaId?: Id;
  /** Whether the person wrote this under their pseudonym. */
  alias?: boolean;
}

export async function send(c: Ctx, me: Me, input: SendInput): Promise<Message> {
  // A retry after a lost answer returns the stored message instead of a second one.
  const prior = await c.db.one('select id, channel_id from messages where author_id = $1 and client_id = $2', [me.id, input.clientId]);
  if (prior) {
    if (prior.channel_id !== input.channelId) throw conflict('Diese Kennung wurde schon verwendet.');
    return (await loadMessages(c.db, [prior.id]))[0]!;
  }
  const text = normalizeInput(input.text);
  refuseCommand(c, text);
  const ch = await openChannel(c.db, me, input.channelId);
  await assertWritable(c.db, me, ch);
  const max = ch.room ? ch.room.max_length : LIMITS.directMaxLength;
  if (!input.mediaId || text) {
    const issue = validateMessage(text, { maxLength: max });
    if (issue) throw invalid(validationMessage(issue));
  }
  if (ch.room && isNewcomerRow(me.row) && !me.actor.roleChecked && tokenize(text).some((t) => t.type === 'link')) throw forbidden('Links kannst du ab dem zweiten Tag teilen.', 'newcomer_link');
  if (input.mediaId && ch.room) throw invalid('Bilder sind nur in privaten Gesprächen möglich.');
  const undo = checkFlood(me, text, !!input.mediaId);
  let id: Id;
  let rev: number;
  try {
    ({ id, rev } = await c.db.tx(async (q) => {
      const cur = await openChannel(q, me, input.channelId, true);
      await assertWritable(q, me, cur);
      // Written under a pseudonym, sent later: it must never appear under the account name instead.
      if (input.alias !== undefined && cur.room && input.alias !== !!cur.room.my_alias?.on) throw forbidden('Deine Einstellung zum Pseudonym hat sich geändert. Bitte schreib die Nachricht neu.', 'alias_changed');
      const { last_rev, last_seq } = await nextRev(q, ch.id, true);
      if (cur.room && cur.room.slow_mode > 0 && !may(me, 'room.slowmode', { scope: roomScope(cur.room) })) {
        const last = await q.one('select created_at from messages where author_id = $1 and channel_id = $2 order by created_at desc limit 1', [me.id, ch.id]);
        const wait = last ? last.created_at + cur.room.slow_mode * 1000 - Date.now() : 0;
        if (wait > 0) throw limited('Slow Mode ist aktiv. Gleich kannst du wieder schreiben.', wait, 'slow_mode');
      }
      if (input.replyToId && !(await q.one('select 1 from messages where id = $1 and channel_id = $2 and deleted is null', [input.replyToId, ch.id]))) throw invalid('Die Nachricht, auf die du antwortest, gibt es nicht mehr.');
      if (input.mediaId) await assertMediaAllowed(q, me, cur.conv!, input.mediaId);
      const row = await q.one(
        `insert into messages (channel_id, seq, rev, author_id, client_id, text, reply_to, mentions, media_id, alias_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [ch.id, last_seq, last_rev, me.id, input.clientId, text, input.replyToId ?? null, await mentionIds(q, text, ch), input.mediaId ?? null, cur.room?.my_alias?.on ? cur.room.my_alias.id.slice(2) : null],
      );
      if (cur.conv) {
        await q.run('update conversations set last_activity = now() where id = $1', [cur.conv.id]);
        await q.run('update conversation_members set archived = false, read_seq = case when user_id = $2 then $3 else read_seq end where conversation_id = $1', [cur.conv.id, me.id, last_seq]);
      }
      return { id: row!.id as Id, rev: last_rev as number };
    }));
  } catch (e) {
    undo();
    if (isUniqueViolation(e, 'messages_client_idx')) return send(c, me, input);
    throw e;
  }
  c.counters.messages++;
  const [msg] = await publish(c, ch, [id], rev);
  void onMessage(c, msg!, ch, me.id).catch((e: Error) => c.log.warn({ err: e.message }, 'notice failed'));
  void onModbot(c, msg!, ch, me.id).catch((e: Error) => c.log.warn({ err: e.message }, 'modbot failed'));
  if (ch.conv) void c.push.onPrivate(msg!, ch).catch((e: Error) => c.log.warn({ err: e.message }, 'push failed'));
  return msg!;
}

async function assertMediaAllowed(q: Q, me: Me, conv: Row, mediaId: Id) {
  const m = await q.one('select 1 from media where id = $1 and owner_id = $2 and conversation_id = $3 and removed_at is null and not exists (select 1 from messages where media_id = $1)', [mediaId, me.id, conv.id]);
  if (!m) throw invalid('Dieses Bild kann nicht gesendet werden.');
  await assertImageConsent(q, conv, peerOf(conv, me.id));
}

export async function assertImageConsent(q: Q, conv: Row, recipient: Id) {
  const ok = await q.one(
    `select 1 from conversation_members m join profiles p on p.user_id = m.user_id
      where m.conversation_id = $1 and m.user_id = $2 and m.images_allowed and coalesce((p.prefs->>'receiveImages')::boolean, false)`,
    [conv.id, recipient],
  );
  if (!ok) throw forbidden('Diese Person hat Bildern nicht zugestimmt.', 'no_consent');
}

async function ownMessage(q: Q, me: Me, id: Id) {
  const m = await q.one('select * from messages where id = $1', [id]);
  if (!m) throw notFound('Diese Nachricht gibt es nicht.');
  const ch = await openChannel(q, me, m.channel_id);
  return { m, ch };
}

export async function edit(c: Ctx, me: Me, id: Id, raw: string): Promise<Message> {
  const { m, ch } = await ownMessage(c.db, me, id);
  if (!may(me, 'message.edit.own', { ownerId: m.author_id })) throw forbidden('Nur eigene Nachrichten lassen sich bearbeiten.');
  await assertWritable(c.db, me, ch);
  if (m.deleted) throw conflict('Diese Nachricht wurde gelöscht.');
  const text = normalizeInput(raw);
  refuseCommand(c, text);
  const issue = validateMessage(text, { maxLength: ch.room ? ch.room.max_length : LIMITS.directMaxLength });
  if (issue) throw invalid(validationMessage(issue));
  if (ch.room && isNewcomerRow(me.row) && tokenize(text).some((t) => t.type === 'link')) throw forbidden('Links kannst du ab dem zweiten Tag teilen.', 'newcomer_link');
  let rev: number | undefined;
  if (text !== m.text) {
    rev = await c.db.tx(async (q) => {
      const { last_rev } = await nextRev(q, ch.id);
      const n = await q.run('update messages set text = $2, edited_at = now(), rev = $3, mentions = $4 where id = $1 and deleted is null', [id, text, last_rev, await mentionIds(q, text, ch)]);
      if (!n) throw conflict('Diese Nachricht wurde gelöscht.');
      return last_rev as number;
    });
  }
  return (await publish(c, ch, [id], rev))[0]!;
}

/** Empties a message for good. Copies in quotes and bookmarks are derived, so they vanish too. */
export async function blank(q: Q, messageId: Id, channelId: Id, by: 'author' | 'moderation'): Promise<number> {
  const { last_rev } = await nextRev(q, channelId);
  const row = await q.one('select media_id from messages where id = $1', [messageId]);
  await q.run(`update messages set text = '', media_id = null, mentions = '{}', deleted = $2, rev = $3 where id = $1`, [messageId, by, last_rev]);
  await q.run('delete from reactions where message_id = $1', [messageId]);
  await q.run('delete from saved_messages where message_id = $1', [messageId]);
  if (row?.media_id) await q.run('update media set removed_at = now() where id = $1', [row.media_id]);
  return last_rev;
}

export async function remove(c: Ctx, me: Me, id: Id) {
  const { m, ch } = await ownMessage(c.db, me, id);
  // Withdrawing own words stays possible during a writing pause or restriction.
  if (m.author_id !== me.id) throw forbidden('Nur eigene Nachrichten lassen sich löschen.');
  if (m.deleted) return;
  const rev = await c.db.tx((q) => blank(q, id, ch.id, 'author'));
  await publish(c, ch, [id], rev);
}

/** Team removal in rooms, outside of a case. Private messages are only reachable through a report. */
export async function removeByTeam(c: Ctx, me: Me, id: Id, reason: string) {
  const m = await c.db.one('select id, channel_id, author_id, deleted from messages where id = $1', [id]);
  const room = m && (await c.db.one('select * from rooms where id = $1', [m.channel_id]));
  const scope = room ? roomScope(room) : { kind: 'room' as const, id: 'unknown' };
  await requirePermission(c.db, me, 'message.remove', { scope, action: 'message.remove', objectType: 'message', objectId: id });
  if (!m || m.channel_id.startsWith('dm:')) throw notFound('Diese Nachricht gibt es nicht.');
  if (m.deleted) return;
  const rev = await c.db.tx(async (q) => {
    const used = await blank(q, id, m.channel_id, 'moderation');
    if (m.author_id) await q.run(`insert into sanctions (user_id, kind, reason, created_by, sealed_room) values ($1, 'removal', $2, $3, $4)`, [m.author_id, reason, me.id, isSealed(room!) ? room!.id : null]);
    if (m.author_id) await noteMeasure(q, m.author_id, 'removal', reason);
    await audit(q, me, { permission: 'message.remove', scope, action: 'message.remove', objectType: 'message', objectId: id, reason });
    return used;
  });
  await publish(c, { id: m.channel_id }, [id], rev);
  if (m.author_id) {
    c.hub.toUser(m.author_id, { t: 'me' });
    ring(c, m.author_id);
  }
}

export async function publishIds(c: Ctx, channelId: Id, ids: Id[]) {
  const conv = channelId.startsWith('dm:') ? await c.db.one('select user_a, user_b from conversations where channel_id = $1', [channelId]) : undefined;
  await publish(c, { id: channelId, users: conv ? [conv.user_a, conv.user_b] : undefined }, ids);
}

export async function react(c: Ctx, me: Me, id: Id, kind: ReactionKind, on: boolean): Promise<Message> {
  const { m, ch } = await ownMessage(c.db, me, id);
  await assertWritable(c.db, me, ch);
  if (m.deleted) throw conflict('Diese Nachricht wurde gelöscht.');
  const rev = await c.db.tx(async (q) => {
    const { last_rev } = await nextRev(q, ch.id);
    if (on) await q.run('insert into reactions (message_id, user_id, kind, alias_id) values ($1, $2, $3, $4) on conflict do nothing', [id, me.id, kind, ch.room?.my_alias?.on ? ch.room.my_alias.id.slice(2) : null]);
    else await q.run('delete from reactions where message_id = $1 and user_id = $2 and kind = $3', [id, me.id, kind]);
    // The revision is used up either way, keeping the counter gapless.
    await q.run('update messages set rev = $2 where id = $1', [id, last_rev]);
    return last_rev as number;
  });
  return (await publish(c, ch, [id], rev))[0]!;
}

/* ---------------------------------------------------------------- reading */

export interface PageOut {
  items: Message[];
  people: Awaited<ReturnType<Ctx['people']['views']>>;
  rev: number;
  more: boolean;
  /** Too much changed while away: replace the held messages with this page. */
  reset?: boolean;
}

const PAGE = 60;
const JUMP_MAX = 600;

export async function history(c: Ctx, me: Me, channelId: Id, before?: number, until?: number): Promise<PageOut> {
  const ch = await openChannel(c.db, me, channelId);
  // Revision first: anything committed in between arrives again instead of getting lost.
  const { last_rev } = (await c.db.one('select last_rev from channels where id = $1', [ch.id]))!;
  // `until`: everything down to one message in a single step, to open a search result. Bounded.
  const size = until !== undefined && before !== undefined ? Math.min(JUMP_MAX, Math.max(PAGE, before - until + 10)) : PAGE;
  const rows = await c.db.rows(`${SELECT} where m.channel_id = $1 and ($2::bigint is null or m.seq < $2) order by m.seq desc limit $3`, [ch.id, before ?? null, size + 1]);
  const items = rows.slice(0, size).reverse().map(toMessage);
  return { items, people: await c.people.views(peopleOf(items)), rev: last_rev, more: rows.length > size };
}

/** Position of a message, so a client can load down to it. Rights are checked by `history`. */
export async function seqOf(c: Ctx, channelId: Id, messageId: Id): Promise<number | undefined> {
  return (await c.db.one('select seq from messages where id = $1 and channel_id = $2', [messageId, channelId]))?.seq;
}

export async function changes(c: Ctx, me: Me, channelId: Id, since: number): Promise<PageOut> {
  const ch = await openChannel(c.db, me, channelId);
  const { last_rev } = (await c.db.one('select last_rev from channels where id = $1', [ch.id]))!;
  if (last_rev < since || last_rev - since > 200) return { ...(await history(c, me, channelId)), reset: true };
  const items = (await c.db.rows(`${SELECT} where m.channel_id = $1 and m.rev > $2 order by m.rev`, [ch.id, since])).map(toMessage);
  return { items, people: await c.people.views(peopleOf(items)), rev: last_rev, more: false };
}

/** Messages searched word by word, including parts of words. Older ones are found by whole words. */
const RECENT = 5000;

/** Full-text plus substring search over the retained history of one stream. */
export async function search(c: Ctx, me: Me, channelId: Id, query: string): Promise<{ items: Message[]; people: PageOut['people'] }> {
  const ch = await openChannel(c.db, me, channelId);
  const like = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const recent = Number((await c.db.one('select last_seq from channels where id = $1', [ch.id]))!.last_seq) - RECENT;
  // Newest first, over a bounded stretch: finds common words at once and parts of words as well.
  const rows = await c.db.rows(
    `${SELECT} where m.channel_id = $1 and m.seq > $4::bigint and m.deleted is null and m.kind = 'user'
       and (to_tsvector('german', m.text) @@ websearch_to_tsquery('german', $2) or m.text ilike $3)
     order by m.seq desc limit 50`,
    [ch.id, query, like, recent],
  );
  // Rare words: the index over everything older. Collected first, so it is always the index that is used.
  if (rows.length < 50 && recent > 0)
    rows.push(
      ...(await c.db.rows(
        `with hits as materialized (
           select h.id, h.seq from messages h where to_tsvector('german', h.text) @@ websearch_to_tsquery('german', $2) and h.deleted is null and h.channel_id = $1 and h.seq <= $3::bigint and h.kind = 'user'
         ) ${SELECT} where m.id in (select id from hits order by seq desc limit $4) order by m.seq desc`,
        [ch.id, query, recent, 50 - rows.length],
      )),
    );
  const items = rows.map(toMessage);
  return { items, people: await c.people.views(peopleOf(items)) };
}
