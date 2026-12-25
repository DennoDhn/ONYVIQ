import { refusesContacts } from './areas';
import { randomUUID } from 'node:crypto';
import type { Conversation, Id, Message } from '../../src/domain/types';
import { normalizeInput } from '../../src/domain/text';
import { loadMessages, peerOf } from './chat';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { forbidden, invalid, notFound } from './errors';
import { assertMayWrite, isNewcomerRow, type Me } from './session';
import { throttle } from './throttle';

const DECLINE_COOLDOWN_DAYS = 30;

const SELECT = `select c.*, me.favorite, me.archived, me.muted, me.images_allowed, me.image_consent_asked, me.read_seq,
    you.images_allowed as peer_allows, you.image_consent_asked as peer_asked, you.read_seq as peer_read,
    mp.prefs as my_prefs, yp.prefs as peer_prefs,
    exists (select 1 from blocks b where b.user_id = $1 and b.target_id = you.user_id) as i_block,
    exists (select 1 from blocks b where b.user_id = you.user_id and b.target_id = $1) as they_block,
    (select count(*) from messages m where m.channel_id = c.channel_id and m.seq > me.read_seq and m.author_id = you.user_id and m.deleted is null) as unread,
    (select m.id from messages m where m.channel_id = c.channel_id order by m.seq desc limit 1) as last_id
  from conversations c
  join conversation_members me on me.conversation_id = c.id and me.user_id = $1
  join conversation_members you on you.conversation_id = c.id and you.user_id <> $1
  join profiles mp on mp.user_id = me.user_id join profiles yp on yp.user_id = you.user_id`;

export interface ConversationOut extends Conversation {
  last?: Message;
  /** Peer has read up to this sequence number. Only set when both share read receipts. */
  peerReadSeq?: number;
}

function view(r: Row, meId: Id): ConversationOut {
  const wantsImages = r.my_prefs?.receiveImages === true;
  // Being blocked is never spelled out: an accepted contact just looks closed, a request just stays open.
  const state: Conversation['state'] = r.i_block ? 'blocked' : r.they_block && r.state === 'accepted' ? 'closed' : r.state;
  return {
    id: r.id,
    peerId: peerOf(r, meId),
    state,
    requestedBy: r.requested_by,
    requestNote: r.note ?? undefined,
    favorite: r.favorite,
    archived: r.archived,
    muted: r.muted,
    imagesAllowed: r.images_allowed,
    peerAllowsImages: r.peer_allows && r.peer_prefs?.receiveImages === true && !r.they_block,
    imageOffer: (r.peer_asked && !r.images_allowed && wantsImages && state === 'accepted') || undefined,
    imageConsentAsked: r.image_consent_asked || undefined,
    unread: r.i_block ? 0 : r.unread,
    peerTyping: false,
    createdAt: r.created_at,
    lastActivity: r.last_activity,
    peerReadSeq: r.my_prefs?.readReceipts !== false && r.peer_prefs?.readReceipts !== false ? r.peer_read : undefined,
  };
}

export async function listConversations(q: Q, meId: Id): Promise<ConversationOut[]> {
  const rows = await q.rows(`${SELECT} order by c.last_activity desc limit 300`, [meId]);
  const last = new Map((await loadMessages(q, rows.map((r) => r.last_id).filter(Boolean))).map((m) => [m.id, m]));
  return rows.map((r) => ({ ...view(r, meId), last: last.get(r.last_id) }));
}

export async function getConversation(q: Q, meId: Id, id: Id): Promise<ConversationOut> {
  const r = await q.one(`${SELECT} where c.id = $2`, [meId, id]);
  if (!r) throw notFound('Dieses Gespräch gibt es nicht.');
  return { ...view(r, meId), last: r.last_id ? (await loadMessages(q, [r.last_id]))[0] : undefined };
}

/** Sends each participant their own view of the conversation. */
export async function pushConversation(c: Ctx, id: Id) {
  const r = await c.db.one('select user_a, user_b from conversations where id = $1', [id]);
  if (!r) return;
  const people = await c.people.views([r.user_a, r.user_b]);
  for (const u of [r.user_a, r.user_b] as Id[]) if (c.hub.isOnline(u)) c.hub.toUser(u, { t: 'conv', conversation: await getConversation(c.db, u, id), people });
}

export async function requestContact(c: Ctx, me: Me, peerId: Id, rawNote: string | undefined): Promise<ConversationOut> {
  assertMayWrite(me);
  if (peerId === me.id) throw invalid('Das bist du selbst.');
  const peer = await c.people.get(peerId);
  if (!peer || peer.deleted) throw notFound('Dieses Profil gibt es nicht.');
  const note = normalizeInput(rawNote ?? '').slice(0, 200) || null;
  if (note && /https?:\/\/|www\.|[\w.]+@[\w-]+\.\w/i.test(note)) throw invalid('Bitte keine Links oder Adressen in der Anfrage.');
  const [a, b] = me.id < peerId ? [me.id, peerId] : [peerId, me.id];
  const existing = await c.db.one('select * from conversations where user_a = $1 and user_b = $2', [a, b]);
  if (existing && (existing.state === 'accepted' || existing.state === 'pending')) return getConversation(c.db, me.id, existing.id);
  if (await c.db.one('select 1 from blocks where user_id = $1 and target_id = $2', [me.id, peerId])) throw forbidden('Du hast diese Person blockiert.', 'blocked');
  if (existing?.state === 'declined' && existing.requested_by === me.id && Date.now() - existing.requested_at < DECLINE_COOLDOWN_DAYS * 86_400_000) {
    throw forbidden('Diese Person hat deine Anfrage abgelehnt. Bitte respektiere das.', 'declined');
  }
  const mine = await c.people.get(me.id);
  if (peer.prefs.allowRequests === 'nobody' || (await refusesContacts(c, peerId)) || (peer.prefs.allowRequests === 'shared-interest' && !peer.interests.some((i) => mine!.interests.includes(i)))) {
    throw forbidden(`${peer.nick} nimmt zurzeit keine Anfrage von dir an.`, 'requests_closed');
  }
  await throttle(c.db, `request:${me.id}`, isNewcomerRow(me.row) ? 5 : 20, 86_400, 'Für heute hast du genug Anfragen gesendet. Morgen geht es weiter.');
  const id = await c.db.tx(async (q) => {
    const newId = randomUUID();
    const row = await q.one(
      `insert into conversations (id, channel_id, user_a, user_b, requested_by, note) values ($5::uuid, 'dm:' || $5::text, $1, $2, $3, $4)
       on conflict (user_a, user_b) do update set state = 'pending', requested_by = $3, note = $4, requested_at = now(), last_activity = now()
         where conversations.state in ('declined', 'ended')
       returning id`,
      [a, b, me.id, note, newId],
    );
    if (!row) return (await q.one('select id from conversations where user_a = $1 and user_b = $2', [a, b]))!.id as Id;
    if (row.id === newId) {
      await q.run(`insert into channels (id, kind) values ($1, 'direct')`, [`dm:${newId}`]);
      await q.run('insert into conversation_members (conversation_id, user_id) values ($1, $2), ($1, $3)', [row.id, a, b]);
    } else await q.run('update conversation_members set images_allowed = false, image_consent_asked = false, archived = false where conversation_id = $1', [row.id]);
    return row.id as Id;
  });
  const blockedByPeer = await c.db.one('select 1 from blocks where user_id = $1 and target_id = $2', [peerId, me.id]);
  if (!blockedByPeer) {
    await pushConversation(c, id);
    void c.push.onRequest(peerId).catch(() => {});
  }
  return getConversation(c.db, me.id, id);
}

export async function respond(c: Ctx, me: Me, id: Id, accept: boolean): Promise<ConversationOut> {
  if (accept) assertMayWrite(me);
  await c.db.tx(async (q) => {
    const r = await q.one('select * from conversations where id = $1 and (user_a = $2 or user_b = $2) for update', [id, me.id]);
    if (!r) throw notFound('Dieses Gespräch gibt es nicht.');
    if (r.requested_by === me.id) throw forbidden('Über deine eigene Anfrage entscheidet die andere Person.');
    if (r.state !== 'pending') return;
    await q.run('update conversations set state = $2, last_activity = now() where id = $1', [id, accept ? 'accepted' : 'declined']);
    if (accept) {
      const { last_rev, last_seq } = (await q.one('update channels set last_rev = last_rev + 1, last_seq = last_seq + 1 where id = $1 returning last_rev, last_seq', [r.channel_id]))!;
      await q.run(`insert into messages (channel_id, seq, rev, kind, text) values ($1, $2, $3, 'system', 'Anfrage angenommen. Ihr könnt jetzt privat schreiben.')`, [r.channel_id, last_seq, last_rev]);
    }
  });
  await pushConversation(c, id);
  return getConversation(c.db, me.id, id);
}

export interface Flags {
  favorite?: boolean;
  archived?: boolean;
  muted?: boolean;
  imagesAllowed?: boolean;
  askImages?: true;
}

export async function patchFlags(c: Ctx, me: Me, id: Id, f: Flags): Promise<ConversationOut> {
  const cur = await getConversation(c.db, me.id, id);
  if ((f.imagesAllowed !== undefined || f.askImages) && !c.modules.on('private-images')) throw forbidden('Private Bilder sind nicht freigeschaltet.', 'feature_off');
  if (f.askImages && cur.state !== 'accepted') throw forbidden('Erst nach angenommener Anfrage möglich.');
  await c.db.run(
    `update conversation_members set favorite = coalesce($3, favorite), archived = coalesce($4, archived), muted = coalesce($5, muted),
       images_allowed = coalesce($6, images_allowed), image_consent_asked = coalesce($7, image_consent_asked) where conversation_id = $1 and user_id = $2`,
    [id, me.id, f.favorite ?? null, f.archived ?? null, f.muted ?? null, f.imagesAllowed ?? null, f.askImages ?? null],
  );
  // A refusal also settles the question, so it can be asked again later.
  if (f.imagesAllowed !== undefined) await c.db.run('update conversation_members set image_consent_asked = false where conversation_id = $1 and user_id <> $2', [id, me.id]);
  await pushConversation(c, id);
  return getConversation(c.db, me.id, id);
}

export async function markRead(c: Ctx, me: Me, id: Id, seq: number) {
  const n = await c.db.run(
    `update conversation_members m set read_seq = least($3, ch.last_seq) from conversations c join channels ch on ch.id = c.channel_id
      where c.id = m.conversation_id and m.conversation_id = $1 and m.user_id = $2 and m.read_seq < least($3, ch.last_seq)`,
    [id, me.id, seq],
  );
  if (n) await pushConversation(c, id);
}

export async function setBlock(c: Ctx, me: Me, targetId: Id, on: boolean) {
  if (targetId === me.id) throw invalid('Das bist du selbst.');
  if (!(await c.people.get(targetId))) throw notFound('Dieses Profil gibt es nicht.');
  const conv = await c.db.tx(async (q) => {
    const [a, b] = me.id < targetId ? [me.id, targetId] : [targetId, me.id];
    const row = await q.one('select id, state from conversations where user_a = $1 and user_b = $2 for update', [a, b]);
    if (on) await q.run('insert into blocks (user_id, target_id) values ($1, $2) on conflict do nothing', [me.id, targetId]);
    else {
      const n = await q.run('delete from blocks where user_id = $1 and target_id = $2', [me.id, targetId]);
      // Contact does not silently resume: both need a new request.
      if (n && row) await q.run(`update conversations set state = 'ended' where id = $1`, [row.id]);
    }
    return row;
  });
  if (conv) await pushConversation(c, conv.id);
}

export async function setMute(c: Ctx, me: Me, targetId: Id, on: boolean) {
  if (targetId === me.id) throw invalid('Das bist du selbst.');
  if (!(await c.people.get(targetId))) throw notFound('Dieses Profil gibt es nicht.');
  await c.db.run(on ? 'insert into mutes (user_id, target_id) values ($1, $2) on conflict do nothing' : 'delete from mutes where user_id = $1 and target_id = $2', [me.id, targetId]);
}
