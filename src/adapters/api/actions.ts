import type { Id, Message, PublicProfile, ReactionKind } from '../../domain/types';
import { excerpt, normalizeInput } from '../../domain/text';
import { uid } from '../../domain/random';
import { checkOutgoing, dropMessage, noteSent, resolveMentions, roomById, toast, updateMessage, upsertProfiles, useApp, type SendOptions } from '../../state/core';
import { ApiError, api, messageOf } from './client';
import { discard, enqueue, receive, retry, reveal } from './live';

const set = useApp.setState;
const get = useApp.getState;

/** Runs a request and shows the reason when it fails. Nothing is ever reported as done before the server confirmed it. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 401)) toast(messageOf(e), 'danger');
    return undefined;
  }
}
export const ok = async (fn: () => Promise<unknown>) => (await attempt(async () => (await fn(), true))) === true;

export async function findPerson(nick: string): Promise<Id | null> {
  const same = (p: PublicProfile) => p.nick.toLowerCase() === nick.toLowerCase();
  const held = Object.values(get().profiles).find(same);
  if (held) return held.id;
  const list = (await attempt(() => api<PublicProfile[]>('GET', `/people?q=${encodeURIComponent(nick)}`))) ?? [];
  upsertProfiles(list);
  return list.find(same)?.id ?? null;
}

/* ----------------------------------------------------------------- sending */

export function sendMessage(channelId: Id, rawText: string, opts: SendOptions = {}): string | null {
  const s = get();
  if (!s.me) return 'Nicht angemeldet';
  const text = normalizeInput(rawText);
  const refused = checkOutgoing(channelId, text, opts.image);
  if (refused) return refused.message;
  const target = opts.replyToId ? s.channels[channelId]?.byId[opts.replyToId] : undefined;
  const clientId = uid('c') + Date.now().toString(36);
  noteSent(channelId, text);
  const self = roomById(channelId)?.self;
  enqueue({
    id: `local:${clientId}`,
    clientId,
    channelId,
    kind: 'user',
    authorId: s.me.id,
    alias: self?.on ? self.nick : undefined,
    text,
    createdAt: Date.now(),
    mentions: resolveMentions(text),
    reactions: {},
    delivery: 'pending',
    replyTo: target && { messageId: target.id, authorId: target.authorId, excerpt: excerpt(target.deleted ? '' : target.text) },
    image: opts.image,
    // Unsent messages stay at the end until the server gives them their place.
    seq: Number.MAX_SAFE_INTEGER - 1,
  });
  return null;
}

export const retryMessage = retry;
export function discardMessage(channelId: Id, id: Id) {
  discard(id);
  dropMessage(channelId, id);
}

export async function editMessage(channelId: Id, id: Id, text: string): Promise<string | null> {
  try {
    receive(channelId, [await api<Message>('PATCH', `/messages/${id}`, { text: normalizeInput(text) })]);
    return null;
  } catch (e) {
    return messageOf(e);
  }
}

export async function deleteMessage(channelId: Id, id: Id) {
  if (id.startsWith('local:')) return discardMessage(channelId, id);
  const m = await attempt(() => api<Message | { ok: true }>('DELETE', `/messages/${id}`));
  if (m && 'id' in m) receive(channelId, [m]);
}

export async function removeByTeam(channelId: Id, id: Id, reason: string) {
  const m = await attempt(() => api<Message | { ok: true }>('POST', `/messages/${id}/remove`, { reason }));
  if (!m) return;
  if ('id' in m) receive(channelId, [m]);
  toast('Nachricht entfernt', 'positive');
}

export async function toggleReaction(channelId: Id, id: Id, kind: ReactionKind) {
  const me = get().me?.id;
  const m = get().channels[channelId]?.byId[id];
  if (!me || !m || id.startsWith('local:')) return;
  const on = !m.reactions[kind]?.includes(me);
  const apply = (want: boolean) =>
    updateMessage(channelId, id, (x) => {
      const others = (x.reactions[kind] ?? []).filter((u) => u !== me);
      return { reactions: { ...x.reactions, [kind]: want ? [...others, me] : others } };
    });
  apply(on);
  const r = await attempt(() => api<Message | { ok: true }>('PUT', `/messages/${id}/reactions`, { kind, on }));
  if (!r) apply(!on);
  else if ('id' in r) receive(channelId, [r]);
}

export async function toggleSave(channelId: Id, id: Id) {
  const on = !get().saved.some((x) => x.messageId === id);
  if (id.startsWith('local:') || !(await ok(() => api('PUT', `/messages/${id}/saved`, { on })))) return;
  const s = get();
  const m = s.channels[channelId]?.byId[id];
  if (!on) set({ saved: s.saved.filter((x) => x.messageId !== id) });
  else if (m) set({ saved: [{ messageId: id, channelId, authorNick: m.alias ?? s.profiles[m.authorId]?.nick ?? 'Unbekannt', text: m.text, savedAt: Date.now() }, ...s.saved] });
  toast(on ? 'Privat gespeichert' : 'Aus „Gespeichert“ entfernt', on ? 'positive' : 'neutral');
}

export { reveal };

/* ------------------------------------------------------------------ people */

export async function toggleMute(userId: Id) {
  const on = !get().muted.includes(userId);
  // Behind a pseudonym the server must not say who it is, so this stays on the device until the next start.
  if (userId.startsWith('a:')) {
    set((s) => ({ muted: on ? [...s.muted, userId] : s.muted.filter((x) => x !== userId) }));
    return toast(on ? 'Beiträge dieses Pseudonyms sind bis zum nächsten Start der App ausgeblendet' : 'Wieder sichtbar');
  }
  if (!(await ok(() => api('PUT', `/people/${userId}/mute`, { on })))) return;
  set((s) => ({ muted: on ? [...s.muted.filter((x) => x !== userId), userId] : s.muted.filter((x) => x !== userId) }));
  const nick = get().profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist für dich stummgeschaltet` : `${nick} ist wieder sichtbar`);
}

export const people = (list: PublicProfile[]) => upsertProfiles(list.filter((p) => p.id !== get().me?.id));

export const roomName = (id: Id) => roomById(id)?.name ?? id;
