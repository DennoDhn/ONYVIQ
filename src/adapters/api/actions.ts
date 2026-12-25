import type { AuditEvent, Conversation, Id, Message, MessageImage, ModerationActionKind, ModerationCase, PublicProfile, ReactionKind, ReportCategory, Requirement, RoomKind, UserPreferences } from '../../domain/types';
import { excerpt, normalizeInput, validateNick } from '../../domain/text';
import { uid } from '../../domain/random';
import { ACTION_LABEL, checkOutgoing, dropMessage, noteSent, resolveMentions, roomById, toast, updateMessage, upsertProfiles, useApp, type MePatch, type SendOptions } from '../../state/core';
import { ApiError, api, messageOf } from './client';
import { asOwn, caseListeners, discard, enqueue, markRead, receive, refresh, retry, reveal, signedOut } from './live';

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

/* ----------------------------------------------------------------- account */

export async function signOut() {
  // Without the server the session would stay valid on it, so say so instead of pretending.
  if (await ok(() => api('POST', '/logout'))) signedOut();
}

let prefsQueue: Partial<UserPreferences> = {};
let prefsTimer: ReturnType<typeof setTimeout> | undefined;
export async function setPrefs(patch: Partial<UserPreferences>) {
  set((s) => ({ prefs: { ...s.prefs, ...patch } }));
  prefsQueue = { ...prefsQueue, ...patch };
  clearTimeout(prefsTimer);
  prefsTimer = setTimeout(async () => {
    const send = prefsQueue;
    prefsQueue = {};
    const saved = await attempt(() => api<UserPreferences>('PATCH', '/prefs', send));
    if (saved) set({ prefs: { ...saved, ...prefsQueue } });
    else void refresh(); // back to what the server really has
  }, 350);
}

export async function checkNick(nick: string): Promise<string | null> {
  const issue = validateNick(nick);
  if (issue) return issue;
  try {
    const r = await api<{ available: boolean; message?: string }>('GET', `/nick?nick=${encodeURIComponent(nick.trim())}`);
    return r.available ? null : (r.message ?? 'Dieser Nickname ist vergeben.');
  } catch (e) {
    return messageOf(e);
  }
}

let meQueue: MePatch = {};
let meTimer: ReturnType<typeof setTimeout> | undefined;

/** Returns a message when the change was refused. Text fields are sent after a short pause in typing. */
export async function setMe(patch: MePatch): Promise<string | null> {
  if (patch.nick !== undefined) {
    try {
      await api('PATCH', '/profile', { nick: patch.nick });
      await refresh();
      return null;
    } catch (e) {
      return e instanceof ApiError ? (e.fields.nick ?? e.message) : messageOf(e);
    }
  }
  set((s) => (s.me ? { me: { ...s.me, ...patch, title: patch.title === null ? undefined : (patch.title ?? s.me.title) } } : {}));
  meQueue = { ...meQueue, ...patch };
  clearTimeout(meTimer);
  meTimer = setTimeout(async () => {
    const send = meQueue;
    meQueue = {};
    if (!(await ok(() => api('PATCH', '/profile', send)))) void refresh();
  }, 'bio' in patch ? 900 : 200);
  return null;
}

export async function loadProfile(id: Id): Promise<void> {
  const p = await attempt(() => api<PublicProfile>('GET', `/people/${id}`));
  if (p && id !== get().me?.id) upsertProfiles([p]);
}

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

/** Searches the whole retained history on the server. */
export async function searchMessages(channelId: Id, query: string): Promise<Message[]> {
  const r = await api<{ items: Message[]; people: PublicProfile[] }>('GET', `/channels/${encodeURIComponent(channelId)}/search?q=${encodeURIComponent(query)}`);
  upsertProfiles(r.people.filter((p) => p.id !== get().me?.id));
  return asOwn(channelId, r.items);
}
export { reveal };

/* ------------------------------------------------------------------ people */

export async function toggleBlock(userId: Id) {
  const on = !get().blocked.includes(userId);
  if (!(await ok(() => api('PUT', `/people/${userId}/block`, { on })))) return;
  set((s) => ({ blocked: on ? [...s.blocked.filter((x) => x !== userId), userId] : s.blocked.filter((x) => x !== userId) }));
  const nick = get().profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist blockiert. Ihr könnt euch nicht mehr schreiben.` : `${nick} ist nicht mehr blockiert`, on ? 'positive' : 'neutral');
}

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

export async function report(input: { category: ReportCategory; subjectId: Id; messageId?: Id; channelId?: Id; note?: string }): Promise<boolean> {
  const r = await attempt(() => api<{ number: number }>('POST', '/reports', { category: input.category, subjectId: input.subjectId, messageId: input.messageId, note: input.note?.trim() || undefined }));
  if (r) toast(`Danke. Deine Meldung ist beim Team eingegangen (Nr. ${r.number}).`, 'positive');
  return !!r;
}

/* ------------------------------------------------------------------- rooms */

export async function toggleFavoriteRoom(id: Id) {
  const on = !get().favoritesRooms.includes(id);
  if (!(await ok(() => api('PUT', `/rooms/${encodeURIComponent(id)}/favorite`, { on })))) return;
  set((s) => ({ favoritesRooms: on ? [...s.favoritesRooms.filter((x) => x !== id), id] : s.favoritesRooms.filter((x) => x !== id) }));
}

/** `accept`: the rules of the room were shown and agreed to. */
export async function setMembership(roomId: Id, on: boolean, accept = false) {
  if (await ok(() => api('PUT', `/rooms/${encodeURIComponent(roomId)}/member`, { on, accept }))) set((s) => ({ rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, joined: on, notify: on ? 'mentions' : undefined } : r)) }));
}

export interface RoomPatch {
  name?: string;
  description?: string;
  rules?: string[];
  announcement?: string;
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
export const updateRoom = (roomId: Id, patch: RoomPatch, reason?: string) => ok(() => api('PATCH', `/rooms/${encodeURIComponent(roomId)}`, { ...patch, reason }));

export async function setRoomSlowMode(roomId: Id, seconds: number, reason = 'Aktivitätsspitze') {
  if (await updateRoom(roomId, { slowModeSeconds: seconds }, reason)) toast(seconds ? `Slow Mode: ${seconds} s` : 'Slow Mode aus', 'positive');
}

export async function toggleReminder(eventId: Id) {
  const on = !get().reminders.includes(eventId);
  if (!(await ok(() => api('PUT', `/events/${eventId}/reminder`, { on })))) return;
  set((s) => ({ reminders: on ? [...s.reminders, eventId] : s.reminders.filter((x) => x !== eventId) }));
  toast(on ? 'Wir erinnern dich 15 Minuten vorher' : 'Erinnerung aus', on ? 'positive' : 'neutral');
}

/* ----------------------------------------------------------- conversations */

const putConversation = (c: Conversation) => set((s) => ({ conversations: { ...s.conversations, [c.id]: { ...c, peerTyping: s.conversations[c.id]?.peerTyping ?? false } } }));

export async function setConversationFlags(id: Id, flags: { favorite?: boolean; archived?: boolean; muted?: boolean; imagesAllowed?: boolean; askImages?: true }) {
  const c = await attempt(() => api<Conversation>('PATCH', `/conversations/${id}`, flags));
  if (c) putConversation(c);
}

export async function requestContact(peerId: Id, note?: string): Promise<Id | null> {
  const before = Object.values(get().conversations).find((c) => c.peerId === peerId)?.state;
  const c = await attempt(() => api<Conversation>('POST', '/conversations', { peerId, note: note?.trim() || undefined }));
  if (!c) return null;
  putConversation(c);
  if (before !== c.state) toast('Anfrage gesendet', 'positive');
  return c.id;
}

export async function respondRequest(id: Id, accept: boolean) {
  const c = await attempt(() => api<Conversation>('POST', `/conversations/${id}/respond`, { accept }));
  if (!c) return;
  putConversation(c);
  toast(accept ? 'Anfrage angenommen' : 'Anfrage abgelehnt', accept ? 'positive' : 'neutral');
}

export async function markConversationRead(id: Id) {
  markRead(id);
}

export const setImagesAllowed = (id: Id, allow: boolean) => setConversationFlags(id, { imagesAllowed: allow });
export const askImageConsent = (id: Id) => setConversationFlags(id, { askImages: true });

/** Converts the picture on the device: smaller, and without location or camera data. */
export async function uploadImage(conversationId: Id, file: File): Promise<MessageImage | undefined> {
  return attempt(async () => {
    const bmp = await createImageBitmap(file).catch(() => {
      throw new Error('Dieses Bild kann nicht gelesen werden.');
    });
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Dieses Bild kann nicht gelesen werden.');
    const { id } = await api<{ id: Id }>('POST', `/conversations/${conversationId}/media`, blob);
    return { src: `/api/media/${id}`, alt: 'Bild', width: canvas.width, height: canvas.height, mediaId: id };
  });
}

/* ----------------------------------------------------------------- council */

export const people = (list: PublicProfile[]) => upsertProfiles(list.filter((p) => p.id !== get().me?.id));

let showAll = false;
export async function loadCases(all = showAll): Promise<void> {
  showAll = all;
  const r = await attempt(() => api<{ cases: ModerationCase[]; elsewhere: number; people: PublicProfile[] }>('GET', `/council/cases?all=${all ? 1 : 0}`));
  if (!r) return;
  people(r.people);
  set({ cases: r.cases, casesElsewhere: r.elsewhere, openCases: r.cases.filter((c) => c.status !== 'resolved').length });
}
caseListeners.add(() => void loadCases());

export async function caseTransition(id: Id, event: 'assign' | 'start-review' | 'escalate' | 'reopen') {
  await attempt(() => api('POST', `/council/cases/${id}/transition`, { event }));
  await loadCases(event === 'reopen' || showAll);
}

export interface Resolution {
  action: ModerationActionKind;
  reason: string;
  hours?: number;
  removeMessage?: boolean;
}
export async function resolveCase(id: Id, r: Resolution): Promise<boolean> {
  const done = await ok(() => api('POST', `/council/cases/${id}/resolve`, r));
  if (done) toast(`Fall abgeschlossen · ${ACTION_LABEL[r.action]}`, 'positive');
  await loadCases(true);
  return done;
}

export interface AuditFilter {
  more?: boolean;
  q?: string;
  outcome?: AuditEvent['outcome'];
}
/** `searched`: the server has already filtered the whole log. */
export async function loadAudit({ more, q, outcome }: AuditFilter = {}): Promise<{ more: boolean; searched: boolean }> {
  const last = get().audit.at(-1)?.id;
  const query = new URLSearchParams({ ...(more && last ? { before: last } : {}), ...(q ? { q } : {}), ...(outcome ? { outcome } : {}) });
  const r = await attempt(() => api<{ items: AuditEvent[]; more: boolean; people: PublicProfile[] }>('GET', `/council/audit?${query}`));
  if (!r) return { more: false, searched: true };
  people(r.people);
  set((s) => ({ audit: more ? [...s.audit, ...r.items] : r.items }));
  return { more: r.more, searched: true };
}

export const roomName = (id: Id) => roomById(id)?.name ?? id;
