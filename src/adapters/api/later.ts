import type { AuditEvent, Conversation, Id, Message, MessageImage, ModerationActionKind, ModerationCase, PublicProfile, ReportCategory, Requirement, RoomKind, UserPreferences } from '../../domain/types';
import type { ModbotInfo, OwnReport } from '../../domain/modbot';
import type { Quiet } from '../../domain/quiet';
import { validateNick } from '../../domain/text';
import { ACTION_LABEL, toast, upsertProfiles, useApp, type MePatch } from '../../state/core';
import type { ReportTarget } from '../../state/ui';
import { latest } from '../../state/latest';
import { attempt, ok, people } from './actions';
import { ApiError, api, messageOf } from './client';
import { asOwn, caseListeners, markRead, refresh, signedOut } from './live';

/**
 * Actions of the screens that open after the start: profile, rooms, private chats, council.
 * Their own file, so that a phone does not load them before the chat appears.
 */

const set = useApp.setState;
const get = useApp.getState;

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

/** Searches the whole retained history on the server. */
export async function searchMessages(channelId: Id, query: string): Promise<Message[]> {
  const r = await api<{ items: Message[]; people: PublicProfile[] }>('GET', `/channels/${encodeURIComponent(channelId)}/search?q=${encodeURIComponent(query)}`);
  upsertProfiles(r.people.filter((p) => p.id !== get().me?.id));
  return asOwn(channelId, r.items);
}

/* ------------------------------------------------------------------ people */

export async function toggleBlock(userId: Id) {
  const on = !get().blocked.includes(userId);
  if (!(await ok(() => api('PUT', `/people/${userId}/block`, { on })))) return;
  set((s) => ({ blocked: on ? [...s.blocked.filter((x) => x !== userId), userId] : s.blocked.filter((x) => x !== userId) }));
  const nick = get().profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist blockiert. Ihr könnt euch nicht mehr schreiben.` : `${nick} ist nicht mehr blockiert`, on ? 'positive' : 'neutral');
}

/** Number of the case, or nothing when it did not arrive. */
export async function report(input: ReportTarget & { category: ReportCategory; note?: string }): Promise<number | undefined> {
  const { object: o } = input;
  const body = { category: input.category, subjectId: input.subjectId, messageId: input.messageId, object: o && { type: o.type, id: o.id }, note: input.note?.trim() || undefined };
  return (await attempt(() => api<{ number: number }>('POST', '/reports', body)))?.number;
}

/** Somebody whose name begins like this, for the choice of a person. */
export async function searchPeople(q: string): Promise<PublicProfile[]> {
  const list = await api<PublicProfile[]>('GET', `/people?q=${encodeURIComponent(q)}`).catch(() => []);
  return list.filter((p) => p.id !== get().me?.id);
}

/* ------------------------------------------------------ ModBOT, quiet time */

export const loadModbot = (): Promise<ModbotInfo | null> => api<ModbotInfo>('GET', '/modbot').catch(() => null);
/** Sums only: a name from a fixed list, never what somebody typed. */
export const countModbot = (kind: 'open' | 'command' | 'help' | 'missed' | 'left' | 'went' | 'quiet', key = '') => void api('POST', '/modbot/count', { kind, key }).catch(() => {});
export const myReports = () => attempt(() => api<OwnReport[]>('GET', '/reports/mine'));

export async function setQuiet(q: (Omit<Quiet, 'until'> & { hours: number }) | null): Promise<boolean> {
  const r = await attempt(() => api<{ quiet: Quiet | null }>(q ? 'PUT' : 'DELETE', '/quiet', q ?? undefined));
  if (r) set((s) => (s.me ? { me: { ...s.me, quiet: r.quiet } } : {}));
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

let showAll = false;
const newestCases = latest();
export async function loadCases(all = showAll): Promise<void> {
  showAll = all;
  const current = newestCases();
  const r = await attempt(() => api<{ cases: ModerationCase[]; elsewhere: number; people: PublicProfile[] }>('GET', `/council/cases?all=${all ? 1 : 0}`));
  if (!r || !current()) return;
  people(r.people);
  set({ cases: r.cases, casesElsewhere: r.elsewhere });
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
const newestAudit = latest();
export async function loadAudit({ more, q, outcome }: AuditFilter = {}): Promise<{ more: boolean; searched: boolean }> {
  const current = newestAudit();
  const last = get().audit.at(-1)?.id;
  const query = new URLSearchParams({ ...(more && last ? { before: last } : {}), ...(q ? { q } : {}), ...(outcome ? { outcome } : {}) });
  const r = await attempt(() => api<{ items: AuditEvent[]; more: boolean; people: PublicProfile[] }>('GET', `/council/audit?${query}`));
  if (!r || !current()) return { more: false, searched: true };
  people(r.people);
  set((s) => ({ audit: more ? [...s.audit, ...r.items] : r.items }));
  return { more: r.more, searched: true };
}
