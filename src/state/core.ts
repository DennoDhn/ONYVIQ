import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type {
  AuditEvent,
  CommunityEvent,
  Conversation,
  Id,
  Interest,
  Message,
  MessageImage,
  ModerationActionKind,
  ModerationCase,
  PresenceState,
  PublicProfile,
  Role,
  Room,
  SavedMessage,
  TitleId,
  UserPreferences,
} from '../domain/types';
import type { LaunchView } from '../domain/launch';
import { canSomewhere, decide, type Actor, type Permission, type Resource } from '../domain/permissions';
import { LIMITS, extractMentionNicks, validateMessage, validationMessage } from '../domain/text';
import { DEFAULT_SEND_POLICY, checkSend } from '../domain/rateLimit';
import { DEFAULT_PREFS } from '../domain/prefs';
import { roomScope } from '../domain/rooms';
import { uid } from '../domain/random';
import { quietNow, type Quiet } from '../domain/quiet';

/**
 * State shared by both builds. It knows neither the demo world nor the server: the adapter
 * selected at build time (`#adapter`) fills it and carries out every action.
 */

export const GLOBAL_ROOM_ID = 'global';
export const dmChannel = (conversationId: Id) => `dm:${conversationId}`;
export const isDirect = (channelId: Id) => channelId.startsWith('dm:');

/* ------------------------------------------------------------------ types */

export interface ChannelState {
  ids: Id[];
  byId: Record<Id, Message>;
  /** Next sequence number for new messages. */
  seq: number;
  /** Lowest sequence number currently held. */
  minSeq: number;
  /** Older messages that can still be loaded (the live server only says whether there are any). */
  historyLeft: number;
  loadingOlder: boolean;
  typing: Id[];
}

export interface Toast {
  id: Id;
  text: string;
  tone: 'neutral' | 'positive' | 'danger';
  action?: { label: string; run: () => void };
}

export interface MyProfile extends PublicProfile {
  /** Titles this person may show. */
  titles: TitleId[];
  level?: number;
  /** A quiet time that is running, only known to oneself. */
  quiet?: Quiet | null;
}

export interface MePatch {
  presence?: PresenceState;
  interests?: Interest[];
  interestsVisible?: boolean;
  title?: TitleId | null;
  bio?: string;
  nick?: string;
}

export interface Features {
  registration: 'closed' | 'invite' | 'open';
  /** Start page, pre-registration, maintenance. Absent in the demo. */
  launch?: LaunchView;
  mail: boolean;
  privateImages: boolean;
  signal: boolean;
  games: boolean;
  /** Theme worlds, following topics, applying for rooms. */
  communities: boolean;
  /** There is a service that can check age or identity. */
  trust: boolean;
  safeZone: boolean;
  /** Requests to the team, proposals, newsletter, statistics. Absent in the demo. */
  support?: boolean;
  wishes?: boolean;
  newsletter?: boolean;
  statistics?: boolean;
  modbot?: boolean;
  /** Rooms without ModBOT. */
  modbotOff?: Id[];
  traffic?: boolean;
  market?: boolean;
  ads?: boolean;
  pushKey: string | null;
  imprint: string | null;
  privacy: string | null;
  terms: string | null;
}

/** `unreachable`: the server never answered, so nothing can be shown yet. */
export type Phase = 'loading' | 'guest' | 'in' | 'locked' | 'unreachable';
export type Link = 'online' | 'connecting' | 'offline';

export interface AppState {
  phase: Phase;
  me: MyProfile | null;
  actor: Actor | null;
  roleLabel: string;
  prefs: UserPreferences;
  profiles: Record<Id, PublicProfile>;
  channels: Record<Id, ChannelState>;
  /** Why a stream could not be loaded. */
  channelErrors: Record<Id, string>;
  conversations: Record<Id, Conversation>;
  rooms: Room[];
  bannedRooms: Id[];
  /** People currently in a room, where known. */
  online: Record<Id, number>;
  events: CommunityEvent[];
  favoritesRooms: Id[];
  saved: SavedMessage[];
  blocked: Id[];
  muted: Id[];
  reminders: Id[];
  /** Notices nobody has looked at yet. */
  notices: number;
  sendLog: Record<Id, number[]>;
  recentOwn: Record<Id, string[]>;
  /** End of a writing pause. */
  pausedUntil: number | null;
  cases: ModerationCase[];
  /** Reports in protected rooms this team member may not see: only how many. */
  casesElsewhere?: number;
  audit: AuditEvent[];
  link: Link;
  linkNote: string | null;
  /** Many messages per second: offer to hold the stream. */
  busy: boolean;
  features: Features;
  toasts: Toast[];
}

export const NO_FEATURES: Features = { registration: 'closed', mail: false, privateImages: false, signal: false, games: false, communities: false, trust: false, safeZone: false, pushKey: null, imprint: null, privacy: null, terms: null };

/** Everything that belongs to one person. Applied on sign-out, so nothing leaks to the next one. */
export const signedOutState = () => ({
  me: null,
  actor: null,
  roleLabel: '',
  profiles: {},
  channels: {},
  channelErrors: {},
  conversations: {},
  bannedRooms: [],
  favoritesRooms: [],
  saved: [],
  blocked: [],
  muted: [],
  reminders: [],
  notices: 0,
  sendLog: {},
  recentOwn: {},
  pausedUntil: null,
  cases: [],
  audit: [],
});

export const useApp = create<AppState>(() => ({
  phase: 'loading',
  ...signedOutState(),
  prefs: DEFAULT_PREFS,
  rooms: [],
  online: {},
  events: [],
  link: 'connecting',
  linkNote: null,
  busy: false,
  features: NO_FEATURES,
  toasts: [],
}));

const set = useApp.setState;
const get = useApp.getState;

/**
 * Lebendig is the default on capable devices. Ruhig is suggested where the device signals
 * limited resources (data saver, little memory). Reduced motion overrides both anyway.
 */
export function deviceFx(): UserPreferences['fx'] {
  if (typeof navigator === 'undefined') return 'vivid';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return 'calm';
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return 'calm';
  return 'vivid';
}

export function emptyChannel(): ChannelState {
  return { ids: [], byId: {}, seq: 1, minSeq: 1, historyLeft: 0, loadingOlder: false, typing: [] };
}

/* ---------------------------------------------------------------- selectors */

export const useMe = () => useApp((s) => s.me);

/** The quiet time that applies right now. Ends by itself, also on a device that is offline. */
export function useQuiet(): Quiet | null {
  const q = useApp((s) => s.me?.quiet);
  const [, tick] = useState(0);
  useEffect(() => {
    const left = (q?.until ?? 0) - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.min(left + 50, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [q?.until]);
  return quietNow(q);
}
export const roomById = (id: Id, s: AppState = get()): Room | undefined => s.rooms.find((r) => r.id === id);
export const useRoom = (id: Id) => useApp((s) => roomById(id, s));

export function permit(permission: Permission, resource: Resource = {}, s: AppState = get()) {
  if (!s.actor) return { allowed: false, reason: 'Nicht angemeldet' };
  return decide(s.actor, permission, resource);
}

/** Whether the Council is shown at all. A room host counts too; each step is checked again. */
export const hasCouncil = (s: AppState = get()) => !!s.actor && canSomewhere(s.actor, 'council.access');

const ROLE_LABEL: Record<Role, string> = {
  member: 'Mitglied',
  supporter: 'Support',
  scout: 'Scout',
  host: 'Host',
  eventmanager: 'Veranstaltungen',
  reporter: 'Reporter',
  journalist: 'Journalist',
  photographer: 'Fotograf',
  editor: 'Redaktion',
  moderator: 'Moderation',
  'senior-moderator': 'Senior-Moderation',
  trustreviewer: 'Zugangsprüfung',
  communitymanager: 'Community-Management',
  factchecker: 'Faktenprüfung',
  mailagent: 'Postbearbeitung',
  privacyofficer: 'Datenschutz',
  securityofficer: 'Sicherheit',
  newseditor: 'Newsletter-Redaktion',
  analyst: 'Auswertung',
  administrator: 'Administration',
  owner: 'Owner',
} as Record<Role, string>;
export const roleLabel = (r: Role) => ROLE_LABEL[r] ?? r;

/** Slow mode as it applies to the signed-in person: the team is exempt, as on the server. */
export function slowModeFor(roomId: Id, s: AppState = get()): number {
  const room = roomById(roomId, s);
  if (!room || permit('room.slowmode', { scope: roomScope(room) }, s).allowed) return 0;
  return room.policy.slowModeSeconds;
}

const untilFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Why this person cannot write here right now; undefined when they can. */
export function writeBlock(channelId: Id, s: AppState = get()): string | undefined {
  const d = permit('message.send', {}, s);
  if (!d.allowed) return d.reason;
  if (s.pausedUntil && s.pausedUntil > Date.now()) return `Schreibpause bis ${untilFmt.format(s.pausedUntil)}`;
  if (isDirect(channelId)) {
    const c = Object.values(s.conversations).find((x) => dmChannel(x.id) === channelId);
    if (c && (c.state !== 'accepted' || s.blocked.includes(c.peerId))) return 'In diesem Gespräch kann gerade nicht geschrieben werden.';
    return undefined;
  }
  const room = roomById(channelId, s);
  if (!room) return 'Diesen Raum gibt es nicht.';
  if (s.bannedRooms.includes(channelId)) return 'Du bist für diesen Raum gesperrt.';
  if (room.gate) return 'Für diesen Raum fehlt dir der Zugang.';
  if (room.status !== 'active' || (room.closesAt && room.closesAt < Date.now())) return 'Dieser Raum ist geschlossen. Nur Lesen möglich.';
  if (room.opensAt && room.opensAt > Date.now()) return `Dieser Raum öffnet am ${untilFmt.format(room.opensAt)}.`;
  if (room.settled === false) return 'Lege zuerst deine Einstellungen für diesen Bereich fest.';
  if (room.joined === false) return 'Tritt dem Raum bei, um mitzuschreiben.';
  return undefined;
}

export interface SendOptions {
  replyToId?: Id;
  image?: MessageImage;
}

/** Every rule that can be checked before sending. The live server checks all of them again. */
export function checkOutgoing(channelId: Id, text: string, image?: MessageImage, s: AppState = get()): { message: string; waitMs?: number } | null {
  const blocked = writeBlock(channelId, s);
  if (blocked) return { message: blocked };
  const direct = isDirect(channelId);
  if (image) {
    const c = Object.values(s.conversations).find((x) => dmChannel(x.id) === channelId);
    if (!direct) return { message: 'Bilder sind nur in privaten Gesprächen möglich.' };
    if (!c?.peerAllowsImages) return { message: 'Diese Person hat Bildern nicht zugestimmt.' };
  }
  if (!image || text.trim()) {
    const issue = validateMessage(text, { maxLength: direct ? LIMITS.directMaxLength : roomById(channelId, s)!.policy.maxLength, recentOwnTexts: s.recentOwn[channelId] });
    if (issue) return { message: validationMessage(issue) };
  }
  const check = checkSend(s.sendLog[channelId] ?? [], Date.now(), { ...DEFAULT_SEND_POLICY, slowModeSeconds: direct ? 0 : slowModeFor(channelId, s) });
  if (!check.ok) {
    return { waitMs: check.waitMs, message: check.reason === 'slow-mode' ? 'Slow Mode ist aktiv. Gleich kannst du wieder schreiben.' : 'Kurz durchatmen – du hast gerade viele Nachrichten gesendet.' };
  }
  return null;
}

export function noteSent(channelId: Id, text: string) {
  set((st) => ({
    sendLog: { ...st.sendLog, [channelId]: [...(st.sendLog[channelId] ?? []).filter((t) => Date.now() - t < 60_000), Date.now()] },
    recentOwn: text ? { ...st.recentOwn, [channelId]: [text, ...(st.recentOwn[channelId] ?? [])].slice(0, 3) } : st.recentOwn,
  }));
}

export function resolveMentions(text: string): Id[] {
  const nicks = extractMentionNicks(text).map((n) => n.toLowerCase());
  if (!nicks.length) return [];
  return Object.values(get().profiles)
    .filter((p) => nicks.includes(p.nick.toLowerCase()))
    .map((p) => p.id);
}

export const ACTION_LABEL: Record<ModerationActionKind, string> = {
  none: 'Keine Maßnahme erforderlich',
  warn: 'Verwarnung',
  'remove-message': 'Nachricht entfernen',
  timeout: 'Schreibpause',
  'room-ban': 'Raumsperre',
  restrict: 'Account einschränken bis zur Klärung',
  suspend: 'Account sperren',
};

/* ------------------------------------------------------------------- toasts */

export function toast(text: string, tone: Toast['tone'] = 'neutral', action?: Toast['action']) {
  const id = uid('t');
  set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text).slice(-2), { id, text, tone, action }] }));
  setTimeout(() => dismissToast(id), action || text.length > 60 ? 6000 : 3200);
}
export function dismissToast(id: Id) {
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/* ----------------------------------------------------------------- channels */

let maxHeld = 5000;
export const setMaxHeld = (n: number) => (maxHeld = n);

export function upsertProfiles(list: PublicProfile[]) {
  set((s) => {
    const changed = list.filter((p) => JSON.stringify(s.profiles[p.id]) !== JSON.stringify(p));
    if (!changed.length) return {};
    return { profiles: { ...s.profiles, ...Object.fromEntries(changed.map((p) => [p.id, p])) } };
  });
}

export function putChannel(channelId: Id, ch: ChannelState) {
  set((s) => ({ channels: { ...s.channels, [channelId]: ch } }));
}

/** Batched append. One state update per flush, regardless of message count. */
export function appendMessages(channelId: Id, messages: Message[]) {
  if (!messages.length) return;
  set((s) => {
    const ch = s.channels[channelId] ?? emptyChannel();
    const byId = { ...ch.byId };
    let ids = ch.ids;
    const fresh: Id[] = [];
    for (const m of messages) {
      if (byId[m.id]) continue; // dedupe
      byId[m.id] = m;
      fresh.push(m.id);
    }
    if (!fresh.length) return {};
    ids = ids.concat(fresh);
    let minSeq = ch.minSeq;
    let historyLeft = ch.historyLeft;
    if (ids.length > maxHeld) {
      const drop = ids.length - maxHeld;
      for (const id of ids.slice(0, drop)) delete byId[id];
      ids = ids.slice(drop);
      minSeq = byId[ids[0]!]!.seq;
      historyLeft += drop;
    }
    const maxSeq = Math.max(ch.seq, ...messages.map((m) => m.seq + 1));
    return { channels: { ...s.channels, [channelId]: { ...ch, ids, byId, seq: maxSeq, minSeq, historyLeft } } };
  });
}

export function prependMessages(channelId: Id, messages: Message[], historyLeft: number) {
  set((s) => {
    const ch = s.channels[channelId] ?? emptyChannel();
    const byId = { ...ch.byId };
    const fresh: Id[] = [];
    for (const m of messages) {
      if (byId[m.id]) continue;
      byId[m.id] = m;
      fresh.push(m.id);
    }
    const minSeq = messages.length ? Math.min(ch.minSeq, ...messages.map((m) => m.seq)) : ch.minSeq;
    return { channels: { ...s.channels, [channelId]: { ...ch, ids: fresh.concat(ch.ids), byId, minSeq, historyLeft, loadingOlder: false } } };
  });
}

export function patchChannel(channelId: Id, patch: Partial<ChannelState>) {
  set((s) => {
    const ch = s.channels[channelId];
    if (!ch) return {};
    return { channels: { ...s.channels, [channelId]: { ...ch, ...patch } } };
  });
}

export function updateMessage(channelId: Id, id: Id, patch: Partial<Message> | ((m: Message) => Partial<Message>)) {
  set((s) => {
    const ch = s.channels[channelId];
    const m = ch?.byId[id];
    if (!ch || !m) return {};
    const p = typeof patch === 'function' ? patch(m) : patch;
    return { channels: { ...s.channels, [channelId]: { ...ch, byId: { ...ch.byId, [id]: { ...m, ...p } } } } };
  });
}

export function findByClientId(channelId: Id, clientId: Id): Message | undefined {
  const ch = get().channels[channelId];
  if (!ch) return undefined;
  for (let i = ch.ids.length - 1; i >= Math.max(0, ch.ids.length - 200); i--) {
    const m = ch.byId[ch.ids[i]!];
    if (m?.clientId === clientId) return m;
  }
  return undefined;
}

/**
 * Applies the server's version of messages: edits replace, own optimistic copies are swapped for
 * the stored message, new ones are inserted by sequence number. Order never depends on arrival.
 */
export function mergeMessages(channelId: Id, items: Message[]) {
  if (!items.length) return;
  set((s) => {
    const ch = s.channels[channelId];
    if (!ch) return {};
    const byId = { ...ch.byId };
    let ids = ch.ids;
    let resort = false;
    for (const m of items) {
      const held = byId[m.id];
      if (held) {
        if ((m.rev ?? 0) >= (held.rev ?? 0)) byId[m.id] = m;
      } else if (m.seq < ch.minSeq && ch.historyLeft > 0) {
        continue; // Older than what is loaded: comes with its own page.
      } else {
        const local = m.clientId ? `local:${m.clientId}` : '';
        if (local && byId[local]) {
          delete byId[local];
          ids = ids.filter((x) => x !== local);
        }
        byId[m.id] = m;
        ids = ids.concat(m.id);
        resort = true;
      }
      // A deleted message must not live on as a quote.
      if (m.deleted) {
        for (const id of ids) {
          const x = byId[id]!;
          if (x.replyTo?.messageId === m.id) byId[id] = { ...x, replyTo: { ...x.replyTo, excerpt: 'Nachricht gelöscht' } };
        }
      }
    }
    if (resort) ids = [...ids].sort((a, b) => byId[a]!.seq - byId[b]!.seq || byId[a]!.createdAt - byId[b]!.createdAt);
    let { minSeq, historyLeft } = ch;
    if (ids.length > maxHeld) {
      for (const id of ids.slice(0, ids.length - maxHeld)) delete byId[id];
      ids = ids.slice(-maxHeld);
      minSeq = byId[ids[0]!]!.seq;
      historyLeft = Math.max(1, historyLeft);
    }
    return { channels: { ...s.channels, [channelId]: { ...ch, ids, byId, minSeq, historyLeft } } };
  });
}

export function dropMessage(channelId: Id, id: Id) {
  set((s) => {
    const ch = s.channels[channelId];
    if (!ch?.byId[id]) return {};
    const { [id]: _gone, ...byId } = ch.byId;
    return { channels: { ...s.channels, [channelId]: { ...ch, byId, ids: ch.ids.filter((x) => x !== id) } } };
  });
}
