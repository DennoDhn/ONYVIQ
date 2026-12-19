import { create } from 'zustand';
import { useMemo } from 'react';
import type {
  AuditEvent,
  CaseStatus,
  Conversation,
  Id,
  Interest,
  Message,
  MessageImage,
  ModerationActionKind,
  ModerationCase,
  PresenceState,
  PublicProfile,
  ReactionKind,
  ReportCategory,
  Room,
  SavedMessage,
  TitleId,
  UserPreferences,
} from '../domain/types';
import { decide, rolesOf, type Actor, type Permission } from '../domain/permissions';
import { excerpt, extractMentionNicks, normalizeInput } from '../domain/text';
import { nextCase, nextRequest } from '../domain/stateMachines';
import { uid } from '../domain/random';
import { GLOBAL_ROOM_ID, PERSONAS, ROOMS, personaProfile, type Persona } from '../adapters/demo/seed';
import { clearState, loadState, saveState } from '../adapters/demo/storage';
import { migratePersisted } from '../adapters/demo/migrate';
import { validateRegistration, type RegistrationErrors, type RegistrationInput } from '../domain/registration';

/* ------------------------------------------------------------------ types */

export interface ChannelState {
  ids: Id[];
  byId: Record<Id, Message>;
  /** Next sequence number for new messages. */
  seq: number;
  /** Lowest sequence number currently held. */
  minSeq: number;
  /** Simulated older history still available on the "server". */
  historyLeft: number;
  loadingOlder: boolean;
  typing: Id[];
}

export type Scenario = 'calm' | 'twenty' | 'fivehundred' | 'fivethousand';
export const SCENARIOS: Record<Scenario, { label: string; presence: number; rate: number; writers: number; slowMode: number }> = {
  calm: { label: 'Ruhig', presence: 9, rate: 0.12, writers: 9, slowMode: 0 },
  twenty: { label: '20 Personen', presence: 20, rate: 0.45, writers: 20, slowMode: 0 },
  fivehundred: { label: '500 Personen', presence: 500, rate: 3, writers: 120, slowMode: 0 },
  fivethousand: { label: '5.000 Personen', presence: 5000, rate: 12, writers: 300, slowMode: 5 },
};

export interface DemoState {
  running: boolean;
  scenario: Scenario;
  /** Load-test override in messages per second; null = scenario rate. */
  rateOverride: number | null;
  burstUntil: number;
  offline: boolean;
  failNext: boolean;
  metrics: { processedPerSec: number; avgBatchMs: number; maxBatchMs: number; renderedRows: number; totalHeld: number; hidden: boolean };
}

export interface Toast {
  id: Id;
  text: string;
  tone: 'neutral' | 'positive' | 'danger';
  action?: { label: string; run: () => void };
}

export interface Proposal {
  id: Id;
  name: string;
  description: string;
  state: 'submitted';
  at: number;
}

/**
 * A self-registered demo identity. Only the nickname, interests and the time of the 18+
 * self-declaration are kept. Names, e-mail, password and birth date are checked in memory
 * during the simulated registration and then discarded (never stored, never sent).
 */
export interface CustomPersona {
  nick: string;
  interests: Interest[];
  adultConfirmedAt: number;
}

interface MeOverrides {
  presence?: PresenceState;
  interests?: Interest[];
  interestsVisible?: boolean;
  title?: TitleId | null;
  bio?: string;
  nick?: string;
}

/**
 * Lebendig is the default on capable devices. Ruhig is suggested where the device signals
 * limited resources (data saver, little memory). Reduced motion overrides both anyway.
 */
function defaultFx(): UserPreferences['fx'] {
  if (typeof navigator === 'undefined') return 'vivid';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return 'calm';
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return 'calm';
  return 'vivid';
}

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'obsidian',
  density: 'classic',
  fontScale: 1,
  motion: 'system',
  fx: defaultFx(),
  sound: false,
  haptics: false,
  enter: 'auto',
  reduceOthersCosmetics: false,
  readReceipts: true,
  showPresence: true,
  allowRequests: 'everyone',
  receiveImages: true,
  notifyMentions: true,
  notifyPrivate: true,
  notifyRequests: true,
  quietHours: false,
};

interface Persisted {
  personaId: string | null;
  custom: CustomPersona | null;
  overrides: Record<string, MeOverrides>;
  prefs: UserPreferences;
  favoritesRooms: Id[];
  saved: SavedMessage[];
  blocked: Id[];
  muted: Id[];
  reminders: Id[];
  convFlags: Record<Id, ConvFlags>;
  seenIntro: boolean;
}

export type ConvFlags = Pick<Conversation, 'favorite' | 'archived' | 'muted' | 'imagesAllowed'>;

export interface AppState {
  ready: boolean;
  personaId: string | null;
  custom: CustomPersona | null;
  overrides: Record<string, MeOverrides>;
  prefs: UserPreferences;
  profiles: Record<Id, PublicProfile>;
  channels: Record<Id, ChannelState>;
  conversations: Record<Id, Conversation>;
  favoritesRooms: Id[];
  saved: SavedMessage[];
  blocked: Id[];
  muted: Id[];
  reminders: Id[];
  convFlags: Persisted['convFlags'];
  seenIntro: boolean;
  sendLog: Record<Id, number[]>;
  recentOwn: Record<Id, string[]>;
  cases: ModerationCase[];
  audit: AuditEvent[];
  proposals: Proposal[];
  roomSlowMode: Record<Id, number>;
  demo: DemoState;
  toasts: Toast[];
}

/* ------------------------------------------------------------- engine hooks */

/** The demo engine registers itself here, keeping the store free of timers. */
export const engineHooks = {
  onOwnMessage: (_channelId: Id, _message: Message) => {},
  onPersonaStart: () => {},
  onRequestSent: (_conversationId: Id) => {},
  onRequestAccepted: (_conversationId: Id) => {},
  onImagesAllowed: (_conversationId: Id) => {},
  onImageConsentAsked: (_conversationId: Id) => {},
  ensureChannel: (_channelId: Id) => {},
};

/* ------------------------------------------------------------------ helpers */

export function allPersonas(custom: CustomPersona | null): Persona[] {
  if (!custom) return PERSONAS;
  return [
    ...PERSONAS,
    {
      id: 'p-custom',
      nick: custom.nick,
      label: 'Eigene Demo-Identität',
      summary: 'Über die simulierte Registrierung angelegt (18+ per Selbstauskunft, nicht überprüft).',
      grants: [],
      roleChecked: false,
      rank: 'member',
      interests: custom.interests,
      hue: 46,
      bio: '',
    },
  ];
}

export function emptyChannel(): ChannelState {
  return { ids: [], byId: {}, seq: 1, minSeq: 1, historyLeft: 0, loadingOlder: false, typing: [] };
}

const persisted = loadState<Persisted>(migratePersisted);
const MAX_HELD = 5000;

const initialDemo: DemoState = {
  running: true,
  scenario: 'twenty',
  rateOverride: null,
  burstUntil: 0,
  offline: false,
  failNext: false,
  metrics: { processedPerSec: 0, avgBatchMs: 0, maxBatchMs: 0, renderedRows: 0, totalHeld: 0, hidden: false },
};

export const useApp = create<AppState>(() => ({
  ready: false,
  personaId: persisted?.personaId ?? null,
  custom: persisted?.custom ?? null,
  overrides: persisted?.overrides ?? {},
  prefs: { ...DEFAULT_PREFS, ...(persisted?.prefs ?? {}) },
  profiles: {},
  channels: {},
  conversations: {},
  favoritesRooms: persisted?.favoritesRooms ?? ['r-stammtisch'],
  saved: persisted?.saved ?? [],
  blocked: persisted?.blocked ?? [],
  muted: persisted?.muted ?? [],
  reminders: persisted?.reminders ?? [],
  convFlags: persisted?.convFlags ?? {},
  seenIntro: persisted?.seenIntro ?? false,
  sendLog: {},
  recentOwn: {},
  cases: [],
  audit: [],
  proposals: [],
  roomSlowMode: {},
  demo: initialDemo,
  toasts: [],
}));

const set = useApp.setState;
const get = useApp.getState;

/* -------------------------------------------------------------- persistence */

let persistTimer: ReturnType<typeof setTimeout> | undefined;
useApp.subscribe((s, prev) => {
  if (
    s.personaId === prev.personaId &&
    s.prefs === prev.prefs &&
    s.overrides === prev.overrides &&
    s.favoritesRooms === prev.favoritesRooms &&
    s.saved === prev.saved &&
    s.blocked === prev.blocked &&
    s.muted === prev.muted &&
    s.reminders === prev.reminders &&
    s.convFlags === prev.convFlags &&
    s.custom === prev.custom &&
    s.seenIntro === prev.seenIntro
  )
    return;
  // Throttle, not debounce: frequent changes must not postpone the write indefinitely.
  if (persistTimer === undefined) persistTimer = setTimeout(persistNow, 250);
});

function persistNow() {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  const st = get();
  saveState<Persisted>({
    personaId: st.personaId,
    custom: st.custom,
    overrides: st.overrides,
    prefs: st.prefs,
    favoritesRooms: st.favoritesRooms,
    saved: st.saved.slice(0, 200),
    blocked: st.blocked,
    muted: st.muted,
    reminders: st.reminders,
    convFlags: st.convFlags,
    seenIntro: st.seenIntro,
  });
}

if (typeof window !== 'undefined') {
  const flush = () => {
    if (persistTimer !== undefined) persistNow();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}

/* ---------------------------------------------------------------- selectors */

export function currentPersona(s: AppState = get()): Persona | null {
  return allPersonas(s.custom).find((p) => p.id === s.personaId) ?? null;
}

export function meProfile(s: AppState = get()): PublicProfile | null {
  const p = currentPersona(s);
  if (!p) return null;
  const base = personaProfile(p);
  const o = s.overrides[p.id] ?? {};
  return {
    ...base,
    nick: o.nick ?? base.nick,
    presence: o.presence ?? base.presence,
    interests: o.interests ?? base.interests,
    interestsVisible: o.interestsVisible ?? base.interestsVisible,
    title: o.title === null ? undefined : (o.title ?? base.title),
    bio: o.bio ?? base.bio,
  };
}

/** Stable hooks: derived objects are memoised on their inputs, never rebuilt per render. */
export function useMe(): PublicProfile | null {
  const personaId = useApp((s) => s.personaId);
  const custom = useApp((s) => s.custom);
  const overrides = useApp((s) => s.overrides);
  return useMemo(() => meProfile({ ...get(), personaId, custom, overrides }), [personaId, custom, overrides]);
}

export function usePersona(): Persona | null {
  const personaId = useApp((s) => s.personaId);
  const custom = useApp((s) => s.custom);
  return useMemo(() => allPersonas(custom).find((p) => p.id === personaId) ?? null, [personaId, custom]);
}

export function actorOf(s: AppState = get()): Actor | null {
  const p = currentPersona(s);
  if (!p) return null;
  return { id: p.id, roleChecked: p.roleChecked, grants: p.grants };
}

/** All rooms of the community (one adult community, no separate areas). */
export function allRooms(): Room[] {
  return ROOMS;
}

export function roomById(id: Id): Room | undefined {
  return ROOMS.find((r) => r.id === id);
}

export function permit(permission: Permission, resource: { scope?: { kind: 'global' | 'room' | 'case'; id?: Id }; ownerId?: Id } = {}) {
  const s = get();
  const actor = actorOf(s);
  if (!actor) return { allowed: false, reason: 'Nicht angemeldet' };
  return decide(actor, permission, resource);
}

/* ------------------------------------------------------------------- toasts */

export function toast(text: string, tone: Toast['tone'] = 'neutral', action?: Toast['action']) {
  const id = uid('t');
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone, action }] }));
  setTimeout(() => dismissToast(id), action ? 6000 : 3200);
}
export function dismissToast(id: Id) {
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/* -------------------------------------------------------------------- audit */

export function audit(entry: Omit<AuditEvent, 'id' | 'at' | 'actorId' | 'actorRoles' | 'simulated'> & { actorId?: Id }) {
  const s = get();
  const actor = actorOf(s);
  const ev: AuditEvent = {
    id: uid('aud'),
    at: new Date().toISOString(),
    actorId: entry.actorId ?? actor?.id ?? 'system',
    actorRoles: actor ? rolesOf(actor) : ['member'],
    simulated: true,
    ...entry,
  };
  set((st) => ({ audit: [ev, ...st.audit].slice(0, 500) }));
  return ev;
}

/* ------------------------------------------------------------------ session */

export function startPersona(personaId: string) {
  set({ personaId, channels: {}, conversations: {}, sendLog: {}, recentOwn: {}, cases: [], audit: [], seenIntro: true });
  engineHooks.onPersonaStart();
}

/**
 * Simulated registration. Validates in memory (18+, required fields) and keeps only the
 * nickname, interests and the time of the self-declaration. Nothing is sent anywhere.
 */
export function registerCustom(input: RegistrationInput, interests: Interest[]): { ok: true } | { ok: false; errors: RegistrationErrors } {
  const taken = PERSONAS.map((p) => p.nick);
  const errors = validateRegistration(input, taken);
  if (Object.keys(errors).length) return { ok: false, errors };
  set({ custom: { nick: input.nick.trim(), interests, adultConfirmedAt: Date.now() } });
  startPersona('p-custom');
  return { ok: true };
}

export function signOut() {
  set({ personaId: null, channels: {}, conversations: {} });
}

export function resetDemo() {
  clearState();
  set({
    personaId: null,
    custom: null,
    overrides: {},
    prefs: DEFAULT_PREFS,
    channels: {},
    conversations: {},
    favoritesRooms: ['r-stammtisch'],
    saved: [],
    blocked: [],
    muted: [],
    reminders: [],
    convFlags: {},
    seenIntro: false,
    sendLog: {},
    recentOwn: {},
    cases: [],
    audit: [],
    proposals: [],
    roomSlowMode: {},
    demo: initialDemo,
    toasts: [],
  });
}

export function setPrefs(patch: Partial<UserPreferences>) {
  set((s) => ({ prefs: { ...s.prefs, ...patch } }));
  const s = get();
  const me = currentPersona(s);
  // Turning contact requests fully off silently withdraws open incoming requests.
  if (patch.allowRequests === 'nobody' && me) {
    for (const c of Object.values(s.conversations)) {
      if (c.state === 'pending' && c.requestedBy !== me.id) patchConversation(c.id, { state: 'declined' });
    }
  }
  // Turning images off also withdraws pending image offers.
  if (patch.receiveImages === false) {
    for (const c of Object.values(s.conversations)) if (c.imageOffer) patchConversation(c.id, { imageOffer: false });
  }
}

export function setMe(patch: MeOverrides) {
  const p = currentPersona();
  if (!p) return;
  set((s) => ({ overrides: { ...s.overrides, [p.id]: { ...s.overrides[p.id], ...patch } } }));
  const me = meProfile();
  if (me) upsertProfiles([me]);
}

/* ----------------------------------------------------------------- channels */

export function upsertProfiles(list: PublicProfile[]) {
  set((s) => {
    const next = { ...s.profiles };
    for (const p of list) next[p.id] = p;
    return { profiles: next };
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
    if (ids.length > MAX_HELD) {
      const drop = ids.length - MAX_HELD;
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

/* ----------------------------------------------------------------- sending */

export interface SendOptions {
  replyToId?: Id;
  image?: MessageImage;
  clientId?: Id;
}

function resolveMentions(text: string): Id[] {
  const nicks = extractMentionNicks(text).map((n) => n.toLowerCase());
  if (!nicks.length) return [];
  const out: Id[] = [];
  for (const p of Object.values(get().profiles)) {
    if (nicks.includes(p.nick.toLowerCase())) out.push(p.id);
  }
  return out;
}

export function sendMessage(channelId: Id, rawText: string, opts: SendOptions = {}): Message | null {
  const s = get();
  const me = meProfile(s);
  if (!me) return null;
  const decision = permit('message.send');
  if (!decision.allowed) {
    toast(decision.reason, 'danger');
    return null;
  }
  const text = normalizeInput(rawText);
  const clientId = opts.clientId ?? uid('c');
  if (findByClientId(channelId, clientId)) return null; // idempotent
  const ch = s.channels[channelId] ?? emptyChannel();
  let replyTo: Message['replyTo'];
  if (opts.replyToId) {
    const target = ch.byId[opts.replyToId];
    if (target) replyTo = { messageId: target.id, authorId: target.authorId, excerpt: excerpt(target.deleted ? '' : target.text) };
  }
  const msg: Message = {
    id: `${channelId}:own:${clientId}`,
    clientId,
    channelId,
    kind: 'user',
    authorId: me.id,
    text,
    createdAt: Date.now(),
    mentions: resolveMentions(text),
    reactions: {},
    delivery: 'pending',
    replyTo,
    image: opts.image,
    seq: ch.seq,
  };
  appendMessages(channelId, [msg]);
  set((st) => ({
    sendLog: { ...st.sendLog, [channelId]: [...(st.sendLog[channelId] ?? []).filter((t) => Date.now() - t < 60_000), Date.now()] },
    recentOwn: { ...st.recentOwn, [channelId]: [text, ...(st.recentOwn[channelId] ?? [])].slice(0, 3) },
  }));
  deliver(channelId, msg.id);
  return msg;
}

/** Simulated transport. Honest states: pending while "offline", failed when the demo forces an error. */
function deliver(channelId: Id, id: Id) {
  const { demo } = get();
  if (demo.offline) return; // stays pending until reconnect
  if (demo.failNext) {
    set((s) => ({ demo: { ...s.demo, failNext: false } }));
    setTimeout(() => updateMessage(channelId, id, { delivery: 'failed' }), 650);
    return;
  }
  setTimeout(() => {
    updateMessage(channelId, id, { delivery: 'sent' });
    const m = get().channels[channelId]?.byId[id];
    if (m) engineHooks.onOwnMessage(channelId, m);
  }, 180 + Math.random() * 220);
}

export function retryMessage(channelId: Id, id: Id) {
  const m = get().channels[channelId]?.byId[id];
  if (!m || m.delivery !== 'failed') return;
  updateMessage(channelId, id, { delivery: 'pending' });
  deliver(channelId, id);
}

export function flushPending() {
  const { channels } = get();
  for (const [cid, ch] of Object.entries(channels)) {
    for (let i = ch.ids.length - 1; i >= Math.max(0, ch.ids.length - 300); i--) {
      const m = ch.byId[ch.ids[i]!];
      if (m?.delivery === 'pending') deliver(cid, m.id);
    }
  }
}

export function editMessage(channelId: Id, id: Id, text: string) {
  const m = get().channels[channelId]?.byId[id];
  const actor = actorOf();
  if (!m || !actor) return;
  const d = decide(actor, 'message.edit.own', { ownerId: m.authorId });
  if (!d.allowed) return toast(d.reason, 'danger');
  updateMessage(channelId, id, { text: normalizeInput(text), editedAt: Date.now(), mentions: resolveMentions(text) });
}

export function deleteMessage(channelId: Id, id: Id) {
  const m = get().channels[channelId]?.byId[id];
  const actor = actorOf();
  if (!m || !actor) return;
  const d = decide(actor, 'message.delete.own', { ownerId: m.authorId });
  if (!d.allowed) return toast(d.reason, 'danger');
  updateMessage(channelId, id, { deleted: 'author', text: '', reactions: {}, image: undefined });
}

export function toggleReaction(channelId: Id, id: Id, kind: ReactionKind, userId?: Id) {
  const actorId = userId ?? currentPersona()?.id;
  if (!actorId) return;
  updateMessage(channelId, id, (m) => {
    if (m.deleted) return {};
    const list = m.reactions[kind] ?? [];
    const on = list.includes(actorId);
    const next = on ? list.filter((x) => x !== actorId) : [...list, actorId];
    return { reactions: { ...m.reactions, [kind]: next } };
  });
}

export function toggleSave(channelId: Id, id: Id) {
  const s = get();
  const m = s.channels[channelId]?.byId[id];
  if (!m) return;
  if (s.saved.some((x) => x.messageId === id)) {
    set({ saved: s.saved.filter((x) => x.messageId !== id) });
    toast('Aus „Gespeichert“ entfernt');
  } else {
    const author = s.profiles[m.authorId]?.nick ?? 'Unbekannt';
    set({ saved: [{ messageId: id, channelId, authorNick: author, text: m.text, savedAt: Date.now() }, ...s.saved] });
    toast('Privat gespeichert', 'positive');
  }
}

/* --------------------------------------------------------- safety controls */

export function toggleBlock(userId: Id) {
  const s = get();
  const on = s.blocked.includes(userId);
  set({ blocked: on ? s.blocked.filter((x) => x !== userId) : [...s.blocked, userId] });
  const nick = s.profiles[userId]?.nick ?? 'Person';
  // Block also closes direct contact immediately.
  for (const c of Object.values(s.conversations)) {
    if (c.peerId === userId && !on) {
      const st = nextRequest(c.state, 'block');
      if (st) patchConversation(c.id, { state: st });
    } else if (c.peerId === userId && on && c.state === 'blocked') {
      patchConversation(c.id, { state: 'declined' });
    }
  }
  toast(on ? `${nick} ist nicht mehr blockiert` : `${nick} ist blockiert. Ihr seht euch gegenseitig nicht mehr.`, on ? 'neutral' : 'positive');
}

export function toggleMute(userId: Id) {
  const s = get();
  const on = s.muted.includes(userId);
  set({ muted: on ? s.muted.filter((x) => x !== userId) : [...s.muted, userId] });
  const nick = s.profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist wieder sichtbar` : `${nick} ist für dich stummgeschaltet`);
}

export function report(input: { category: ReportCategory; subjectId: Id; messageId?: Id; channelId?: Id; note?: string }) {
  const s = get();
  const actor = actorOf(s);
  if (!actor) return;
  const m = input.channelId && input.messageId ? s.channels[input.channelId]?.byId[input.messageId] : undefined;
  const priority =
    input.category === 'sexual' ? 'critical' : input.category === 'harassment' || input.category === 'fraud' || input.category === 'minor' || input.category === 'unwanted-images' ? 'high' : 'normal';
  const c: ModerationCase = {
    id: uid('case'),
    category: input.category,
    priority,
    status: priority === 'critical' ? 'escalated' : 'open',
    reporterId: actor.id,
    subjectId: input.subjectId,
    messageId: input.messageId,
    channelId: input.channelId,
    excerpt: m ? excerpt(m.text, 280) : undefined,
    note: input.note?.slice(0, 500),
    createdAt: Date.now(),
    timeline: [{ at: Date.now(), actorId: actor.id, text: 'Meldung eingegangen' }],
  };
  set((st) => ({ cases: [c, ...st.cases] }));
  toast('Danke. Deine Meldung ist eingegangen (Demo).', 'positive');
  return c;
}

/* ------------------------------------------------------------- moderation */

function guarded(permission: Permission, caseId: Id, action: string, fn: () => void, reason?: string): boolean {
  const d = permit(permission, { scope: { kind: 'case', id: caseId } });
  if (!d.allowed) {
    audit({ permission, scope: { kind: 'case', id: caseId }, action, objectType: 'case', objectId: caseId, outcome: 'denied', reason: d.reason });
    toast(`Nicht erlaubt: ${d.reason}`, 'danger');
    return false;
  }
  fn();
  audit({ permission, scope: { kind: 'case', id: caseId }, action, objectType: 'case', objectId: caseId, caseId, outcome: 'success', reason });
  return true;
}

function patchCase(id: Id, patch: Partial<ModerationCase>, line?: string) {
  const actor = actorOf();
  set((s) => ({
    cases: s.cases.map((c) =>
      c.id === id ? { ...c, ...patch, timeline: line ? [...c.timeline, { at: Date.now(), actorId: actor?.id ?? 'system', text: line }] : c.timeline } : c,
    ),
  }));
}

export function caseTransition(id: Id, event: 'assign' | 'start-review' | 'escalate' | 'reopen') {
  const c = get().cases.find((x) => x.id === id);
  if (!c) return;
  const next = nextCase(c.status, event);
  if (!next) return toast('Dieser Statuswechsel ist nicht vorgesehen.', 'danger');
  const perm: Permission = event === 'assign' ? 'report.assign' : event === 'escalate' ? 'report.escalate' : 'report.resolve';
  const me = currentPersona();
  const labels: Record<typeof event, string> = { assign: 'Fall übernommen', 'start-review': 'Prüfung begonnen', escalate: 'An Senior-Moderation eskaliert', reopen: 'Fall wieder geöffnet' };
  guarded(perm, id, `case.${event}`, () => patchCase(id, { status: next as CaseStatus, assigneeId: event === 'assign' ? me?.id : c.assigneeId }, labels[event]));
}

export const ACTION_LABEL: Record<ModerationActionKind, string> = {
  none: 'Keine Maßnahme erforderlich',
  warn: 'Verwarnung',
  'remove-message': 'Nachricht entfernen',
  timeout: 'Schreibpause (24 h)',
  'room-ban': 'Raumsperre',
  restrict: 'Account einschränken bis zur Klärung',
  suspend: 'Account sperren',
};

export function resolveCase(id: Id, action: ModerationActionKind, reason: string) {
  const c = get().cases.find((x) => x.id === id);
  if (!c) return;
  const next = nextCase(c.status, 'resolve');
  if (!next) return toast('Fall kann in diesem Status nicht abgeschlossen werden.', 'danger');
  const perm: Permission = action === 'suspend' ? 'user.suspend' : action === 'remove-message' ? 'message.remove' : action === 'warn' ? 'user.warn' : action === 'timeout' || action === 'restrict' ? 'user.timeout' : 'report.resolve';
  const ok = guarded(perm, id, `case.resolve.${action}`, () => {
    patchCase(id, { status: 'resolved', action, reason }, `Abgeschlossen: ${ACTION_LABEL[action]}`);
    if (action === 'remove-message' && c.channelId && c.messageId) {
      updateMessage(c.channelId, c.messageId, { deleted: 'moderation', text: '', reactions: {} });
    }
  }, reason);
  if (ok) toast(`Fall abgeschlossen · ${ACTION_LABEL[action]}`, 'positive');
}

export function setRoomSlowMode(roomId: Id, seconds: number) {
  const d = permit('room.slowmode', { scope: { kind: 'room', id: roomId } });
  if (!d.allowed) {
    audit({ permission: 'room.slowmode', scope: { kind: 'room', id: roomId }, action: 'room.slowmode', objectType: 'room', objectId: roomId, outcome: 'denied', reason: d.reason });
    return toast(`Nicht erlaubt: ${d.reason}`, 'danger');
  }
  const before = get().roomSlowMode[roomId] ?? roomById(roomId)?.policy.slowModeSeconds ?? 0;
  set((s) => ({ roomSlowMode: { ...s.roomSlowMode, [roomId]: seconds } }));
  audit({ permission: 'room.slowmode', scope: { kind: 'room', id: roomId }, action: 'room.slowmode', objectType: 'room', objectId: roomId, outcome: 'success', diff: [{ field: 'slowModeSeconds', before: String(before), after: String(seconds) }], reason: 'Aktivitätsspitze' });
  toast(seconds ? `Slow Mode: ${seconds} s` : 'Slow Mode aus', 'positive');
}

export function slowModeFor(roomId: Id, s: AppState = get()): number {
  const override = s.roomSlowMode[roomId];
  if (override !== undefined) return override;
  const base = roomById(roomId)?.policy.slowModeSeconds ?? 0;
  if (roomId === GLOBAL_ROOM_ID) return Math.max(base, SCENARIOS[s.demo.scenario].slowMode);
  return base;
}

/* --------------------------------------------------------------- rooms */

export function toggleFavoriteRoom(id: Id) {
  const s = get();
  const on = s.favoritesRooms.includes(id);
  set({ favoritesRooms: on ? s.favoritesRooms.filter((x) => x !== id) : [...s.favoritesRooms, id] });
  toast(on ? 'Aus Favoriten entfernt' : 'Zu Favoriten hinzugefügt', on ? 'neutral' : 'positive');
}

export function proposeRoom(name: string, description: string) {
  const d = permit('room.propose');
  if (!d.allowed) return toast(d.reason, 'danger');
  const p: Proposal = { id: uid('prop'), name: name.trim().slice(0, 40), description: description.trim().slice(0, 280), state: 'submitted', at: Date.now() };
  set((s) => ({ proposals: [p, ...s.proposals] }));
  toast('Vorschlag eingereicht. Das Team prüft ihn (Demo).', 'positive');
}

export function toggleReminder(eventId: Id) {
  const s = get();
  const on = s.reminders.includes(eventId);
  set({ reminders: on ? s.reminders.filter((x) => x !== eventId) : [...s.reminders, eventId] });
  toast(on ? 'Erinnerung entfernt' : 'Erinnerung gesetzt (nur lokal in der Demo)', on ? 'neutral' : 'positive');
}

/* ------------------------------------------------------------ conversations */

export const dmChannel = (conversationId: Id) => `dm:${conversationId}`;

export function patchConversation(id: Id, patch: Partial<Conversation>) {
  set((s) => {
    const c = s.conversations[id];
    if (!c) return {};
    const next = { ...c, ...patch };
    const flags = (['favorite', 'archived', 'muted', 'imagesAllowed'] as const).some((k) => k in patch)
      ? { ...s.convFlags, [`${c.peerId}`]: { favorite: next.favorite, archived: next.archived, muted: next.muted, imagesAllowed: next.imagesAllowed } }
      : s.convFlags;
    return { conversations: { ...s.conversations, [id]: next }, convFlags: flags };
  });
}

export function requestContact(peerId: Id, note?: string): Id | null {
  const s = get();
  const me = currentPersona(s);
  const peer = s.profiles[peerId];
  if (!me || !peer) return null;
  if (s.blocked.includes(peerId)) {
    toast('Du hast diese Person blockiert.', 'danger');
    return null;
  }
  const existing = Object.values(s.conversations).find((c) => c.peerId === peerId);
  if (existing) return existing.id;
  const id = uid('conv');
  const conv: Conversation = {
    id,
    peerId,
    state: 'pending',
    requestedBy: me.id,
    requestNote: note?.slice(0, 200),
    favorite: false,
    archived: false,
    muted: false,
    imagesAllowed: false,
    peerAllowsImages: false,
    unread: 0,
    peerTyping: false,
    createdAt: Date.now(),
    lastActivity: Date.now(),
  };
  set((st) => ({ conversations: { ...st.conversations, [id]: conv }, channels: { ...st.channels, [dmChannel(id)]: emptyChannel() } }));
  toast(`Anfrage an ${peer.nick} gesendet`, 'positive');
  engineHooks.onRequestSent(id);
  return id;
}

export function respondRequest(id: Id, decision: 'accept' | 'decline' | 'block') {
  const c = get().conversations[id];
  if (!c) return;
  const next = nextRequest(c.state, decision);
  if (!next) return;
  if (decision === 'block') {
    toggleBlock(c.peerId);
    return;
  }
  patchConversation(id, { state: next, lastActivity: Date.now() });
  if (decision === 'accept') {
    engineHooks.onRequestAccepted(id);
    toast('Anfrage angenommen', 'positive');
  } else toast('Anfrage abgelehnt. Die Person wird nicht benachrichtigt (Demo).');
}

export function markConversationRead(id: Id) {
  const c = get().conversations[id];
  if (c && c.unread) patchConversation(id, { unread: 0 });
}

/* ------------------------------------------------------------ image consent */

/**
 * Images in private conversations need the recipient's separate consent per person.
 * Received images are always shown covered first. In the demo, all images are fictional
 * files shipped with the app; nothing is uploaded.
 */
export function respondImageOffer(id: Id, allow: boolean) {
  const c = get().conversations[id];
  if (!c) return;
  patchConversation(id, { imageOffer: false, imagesAllowed: allow });
  if (allow) {
    toast('Bilder von dieser Person erlaubt. Sie werden zuerst verdeckt angezeigt.', 'positive');
    engineHooks.onImagesAllowed(id);
  } else toast('Abgelehnt. Diese Person kann dir keine Bilder senden.');
}

export function setImagesAllowed(id: Id, allow: boolean) {
  const c = get().conversations[id];
  if (!c) return;
  patchConversation(id, { imagesAllowed: allow, imageOffer: false });
  toast(allow ? 'Bilder von dieser Person erlaubt' : 'Bilder von dieser Person nicht mehr erlaubt', allow ? 'positive' : 'neutral');
}

export function askImageConsent(id: Id) {
  const c = get().conversations[id];
  if (!c || c.state !== 'accepted' || c.peerAllowsImages || c.imageConsentAsked) return;
  patchConversation(id, { imageConsentAsked: true });
  toast('Anfrage gesendet: Die Person entscheidet, ob sie Bilder von dir möchte.', 'positive');
  engineHooks.onImageConsentAsked(id);
}
