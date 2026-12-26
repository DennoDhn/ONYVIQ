import { ui } from '../../state/ui';
import type { Step } from '../../domain/modRules';
import type { CommunityEvent, Conversation, GameMatch, Id, Message, PublicProfile, Room } from '../../domain/types';
import {
  GLOBAL_ROOM_ID,
  emptyChannel,
  isDirect,
  mergeMessages,
  patchChannel,
  prependMessages,
  putChannel,
  setMaxHeld,
  signedOutState,
  updateMessage,
  upsertProfiles,
  useApp,
} from '../../state/core';
import { feedback } from '../../app/feedback';
import { counted } from '../../app/pwa';
import { startCounting } from './count';
import { ApiError, api, messageOf, sessionHooks } from './client';
import { useAccount, type Bootstrap, type ServerFeatures } from './state';

/**
 * Connection to the server: one session, one socket, and streams that resume.
 *
 * Every stream has a gapless change counter (`rev`). The client remembers the last counter up to
 * which it has everything and asks for the rest after any interruption, so a lost connection can
 * delay messages but never lose, duplicate or reorder them.
 */

const get = useApp.getState;
const set = useApp.setState;
setMaxHeld(2000);

export interface Page {
  items: Message[];
  people: PublicProfile[];
  rev: number;
  more: boolean;
  reset?: boolean;
}

/* ----------------------------------------------------------------- session */

const PREFS_KEY = 'onyviq.prefs';

/** Look and feel survive the time before the server answers. No account data is kept here. */
export function loadDevicePrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as unknown;
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
}
export function saveDevicePrefs() {
  const { theme, density, fontScale, motion, fx } = get().prefs;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, density, fontScale, motion, fx }));
  } catch {
    /* storage unavailable */
  }
}

const ROLE_ORDER = ['owner', 'administrator', 'senior-moderator', 'moderator', 'editor', 'supporter', 'host'];
const ROLE_NAME: Record<string, string> = { owner: 'Owner', administrator: 'Administration', 'senior-moderator': 'Senior-Moderation', moderator: 'Moderation', editor: 'Redaktion', supporter: 'Support', host: 'Host' };

export function applyBootstrap(b: Bootstrap) {
  const a = b.me;
  const roles = a.grants.map((g) => g.role as string);
  useAccount.setState({ account: a, env: b.features?.env ?? useAccount.getState().env, areas: b.areas ?? [], gate: b.gate ?? null, waiting: b.waiting ?? null });
  const base = {
    phase: b.locked ? ('locked' as const) : ('in' as const),
    me: b.profile,
    actor: { id: a.id, grants: a.grants, roleChecked: a.roleChecked, suspended: (b.locked && !b.gate) || undefined, restricted: a.restricted || undefined },
    roleLabel: ROLE_NAME[ROLE_ORDER.find((r) => roles.includes(r)) ?? ''] ?? 'Mitglied',
    prefs: a.prefs,
    pausedUntil: a.timeoutUntil,
  };
  if (b.locked) return set(b.features ? { ...base, features: b.features } : base);
  // Whatever is no longer readable leaves this device as well.
  for (const c of [...streams.keys()]) if (!isDirect(c) && !b.rooms!.some((r) => r.id === c && !r.gate)) dropStream(c);
  set({
    ...base,
    rooms: b.rooms!,
    bannedRooms: b.bannedRooms!,
    favoritesRooms: b.favorites!,
    saved: b.saved!,
    blocked: b.blocked!,
    muted: [...b.muted!, ...get().muted.filter((x) => x.startsWith('a:'))],
    features: b.features!,
    events: b.events!,
    reminders: b.reminders!,
    notices: b.notices!,
    conversations: Object.fromEntries(b.conversations!.map((c) => [c.id, { ...c, peerTyping: get().conversations[c.id]?.peerTyping ?? false }])),
  });
  upsertProfiles([...b.people!, publicSelf(b)]);
  saveDevicePrefs();
}

/** The own entry in people lists shows what others see. */
const publicSelf = (b: Bootstrap): PublicProfile => {
  const { titles: _titles, ...p } = b.profile;
  const hidden = p.presence === 'invisible' || !b.me.prefs.showPresence;
  return { ...p, presence: hidden ? 'offline' : p.presence, interests: p.interestsVisible ? p.interests : [] };
};

let refreshing: Promise<void> | null = null;
/** Loads who is signed in and everything around it. Concurrent calls share one request. */
export function refresh(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const b = await api<Bootstrap>('GET', '/bootstrap');
      const before = get().me?.id;
      if (before && before !== b.me.id) forget();
      applyBootstrap(b);
      if (!b.locked) startLive();
      else stopLive();
    } catch (e) {
      if (e instanceof ApiError && e.transient && get().phase === 'loading') set({ phase: 'unreachable', link: navigator.onLine ? 'connecting' : 'offline' });
      if (e instanceof ApiError && e.transient) retryLater();
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

let retryTimer: ReturnType<typeof setTimeout> | undefined;
function retryLater() {
  clearTimeout(retryTimer);
  if (get().phase === 'unreachable') retryTimer = setTimeout(() => void boot(), 4000);
}

/** App and server belong together: a difference is offered as an update (app/pwa.ts). */
function announceVersion(version?: string) {
  if (version && version !== 'dev') window.dispatchEvent(new CustomEvent('onyviq:server-version', { detail: version }));
}

export async function boot() {
  try {
    const c = await api<ServerFeatures>('GET', '/config');
    useAccount.setState({ env: c.env, serverVersion: c.version ?? null });
    announceVersion(c.version);
    set({ features: c });
  } catch {
    /* the session request below reports the problem */
  }
  await refresh();
  startCounting();
}

/** Removes everything personal from memory and from this browser. */
export function forget() {
  stopLive();
  streams.clear();
  readUpTo.clear();
  outbox = [];
  saveOutbox();
  useAccount.setState({ account: null, gate: null, waiting: null, games: {}, areas: [] });
  set({ ...signedOutState(), rooms: [], online: {}, events: [] });
  window.dispatchEvent(new Event('onyviq:forget'));
}

export function signedOut() {
  forget();
  set({ phase: 'guest' });
}
sessionHooks.onSignedOut = () => {
  if (get().phase !== 'guest') signedOut();
};
sessionHooks.onLocked = () => {
  if (get().phase !== 'locked') void refresh();
};

/* ------------------------------------------------------------------ socket */

type ServerEvent =
  | { t: 'ready'; version: string }
  | { t: 'refused'; c: Id; message: string }
  | { t: 'msgs'; c: Id; items: Message[]; people: PublicProfile[]; revs?: number[] }
  | { t: 'typing'; c: Id; users: Id[] }
  | { t: 'count'; c: Id; online: number }
  | { t: 'people'; people: PublicProfile[] }
  | { t: 'conv'; conversation: Conversation; people: PublicProfile[] }
  | { t: 'room'; room: Room & { access?: boolean; door?: true } }
  | { t: 'closed'; c: Id }
  | { t: 'config' }
  | { t: 'notice'; c?: Id }
  | { t: 'notices'; n: number }
  | { t: 'game'; match: GameMatch }
  | { t: 'modbot'; c: Id; message: Id; step: Step; text: string }
  | { t: 'events' | 'signal' | 'desk' | 'traffic' | 'dash' }
  | { t: 'subscribed'; c: Id; rev?: number }
  | { t: 'me' | 'case' | 'pong' };

const PING_MS = 25_000;
const DEAD_MS = 45_000;

let ws: WebSocket | null = null;
let wanted = false;
let attempt = 0;
let heard = 0;
let everReady = false;
let connectTimer: ReturnType<typeof setTimeout> | undefined;
let beat: ReturnType<typeof setInterval> | undefined;
/** Rooms on screen. Global stays subscribed, so mentions arrive everywhere. */
const open = new Map<Id, number>([[GLOBAL_ROOM_ID, 1]]);

const emit = (e: object) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(e));
};

export function startLive() {
  if (wanted) return;
  wanted = true;
  attempt = 0;
  restoreOutbox();
  connect();
}

export function stopLive() {
  wanted = false;
  everReady = false;
  clearTimeout(connectTimer);
  clearInterval(beat);
  const old = ws;
  ws = null;
  old?.close();
}

function connect() {
  clearTimeout(connectTimer);
  if (!wanted || ws) return;
  if (!navigator.onLine) return set({ link: 'offline' });
  set({ link: 'connecting' });
  const sock = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`);
  ws = sock;
  heard = Date.now();
  sock.onmessage = (e) => {
    if (ws !== sock) return;
    heard = Date.now();
    try {
      handle(JSON.parse(String(e.data)) as ServerEvent);
    } catch (err) {
      console.error('Ereignis nicht verarbeitet', err);
    }
  };
  sock.onclose = (e) => {
    if (ws !== sock) return;
    ws = null;
    lost(e.code);
  };
  clearInterval(beat);
  beat = setInterval(() => {
    if (Date.now() - heard > DEAD_MS) drop();
    else emit({ t: 'ping' });
  }, PING_MS);
}

/** Gives up on a socket that no longer answers, without waiting for the browser to notice. */
function drop() {
  const old = ws;
  ws = null;
  old?.close();
  lost(1006);
}

function lost(code: number) {
  clearInterval(beat);
  if (!wanted) return;
  set((s) => ({
    link: navigator.onLine ? 'connecting' : 'offline',
    linkNote: code === 4008 ? 'ONYVIQ ist in zu vielen Tabs geöffnet. Dieser Tab ist pausiert.' : null,
    channels: Object.fromEntries(Object.entries(s.channels).map(([k, c]) => [k, c.typing.length ? { ...c, typing: [] } : c])),
  }));
  // A connection that was up and broke, and one that never came up although the device is online.
  if (navigator.onLine && !document.hidden && code === 1006) {
    if (attempt === 0 && everReady) counted('live-lost');
    if (attempt === 3) counted('live-failed');
  }
  if (code === 4008) return; // Only a deliberate return to this tab reconnects it.
  // 4401/4403: the server ended the session. A failed handshake (1006) can mean the same thing.
  if (code === 4401 || code === 4403 || (code === 1006 && attempt % 4 === 1)) void refresh();
  if (!wanted) return;
  const base = code === 4000 ? 200 : Math.min(30_000, 500 * 2 ** attempt);
  attempt++;
  connectTimer = setTimeout(connect, base / 2 + Math.random() * base);
}

/** Back online or back in the foreground: do not wait for the next planned attempt. */
export function wake() {
  if (!wanted) {
    if (get().phase === 'unreachable') void boot();
    return;
  }
  if (!ws) {
    attempt = 0;
    connect();
  } else if (Date.now() - heard > 10_000) {
    // Phones freeze sockets in the background. Ask, and replace it quickly if nothing answers.
    const asked = Date.now();
    emit({ t: 'ping' });
    setTimeout(() => ws && heard < asked && drop(), 4000);
  }
}

export function watchDevice() {
  window.addEventListener('online', wake);
  window.addEventListener('offline', () => {
    if (ws) drop();
    set({ link: 'offline' });
  });
  document.addEventListener('visibilitychange', () => {
    emit({ t: 'visible', on: !document.hidden });
    if (!document.hidden) wake();
  });
  window.addEventListener('pageshow', (e) => e.persisted && wake());
}

const typingTimers = new Map<Id, ReturnType<typeof setTimeout>>();
let caseTimer: ReturnType<typeof setTimeout> | undefined;
let meTimer: ReturnType<typeof setTimeout> | undefined;
let eventsTimer: ReturnType<typeof setTimeout> | undefined;
export const caseListeners = new Set<() => void>();

let soonTimer: ReturnType<typeof setTimeout> | undefined;
/** For news that reach everybody at the same moment: spreads the requests over a few seconds. */
function refreshSoon() {
  soonTimer ??= setTimeout(() => {
    soonTimer = undefined;
    void refresh().then(() => window.dispatchEvent(new Event('onyviq:structure')));
  }, Math.random() * 6000);
}

/** Whoever has just sent something is no longer writing it. */
function stoppedTyping(c: Id, items: Message[]) {
  const s = get();
  if (isDirect(c)) {
    const id = c.slice(3);
    const conv = s.conversations[id];
    if (conv?.peerTyping && items.some((m) => m.authorId === conv.peerId)) set({ conversations: { ...s.conversations, [id]: { ...conv, peerTyping: false } } });
  } else {
    const typing = s.channels[c]?.typing ?? [];
    const left = typing.filter((u) => !items.some((m) => m.authorId === u));
    if (left.length !== typing.length) patchChannel(c, { typing: left });
  }
}

function handle(e: ServerEvent) {
  switch (e.t) {
    case 'ready': {
      attempt = 0;
      set({ link: 'online', linkNote: null });
      announceVersion(e.version);
      useAccount.setState({ serverVersion: e.version });
      for (const c of open.keys()) emit({ t: 'sub', c });
      if (document.hidden) emit({ t: 'visible', on: false });
      if (everReady) void refresh();
      everReady = true;
      for (const c of streams.keys()) void catchUp(c);
      void flush();
      break;
    }
    case 'subscribed': {
      const st = streams.get(e.c);
      if (!st) break;
      st.seen = Math.max(st.seen, e.rev ?? 0);
      settle(e.c, st);
      break;
    }
    case 'refused':
      set((s) => ({ channelErrors: { ...s.channelErrors, [e.c]: e.message } }));
      break;
    case 'msgs':
      receive(e.c, e.items, e.people, e.revs);
      stoppedTyping(e.c, e.items);
      break;
    case 'typing': {
      const users = e.users.filter((u) => u !== get().me?.id);
      const show = (on: Id[]) => {
        if (isDirect(e.c)) {
          const id = e.c.slice(3);
          set((s) => (s.conversations[id] ? { conversations: { ...s.conversations, [id]: { ...s.conversations[id], peerTyping: on.length > 0 } } } : {}));
        } else patchChannel(e.c, { typing: on });
      };
      show(users);
      clearTimeout(typingTimers.get(e.c));
      if (users.length) typingTimers.set(e.c, setTimeout(() => show([]), 7000));
      break;
    }
    case 'count':
      set((s) => ({ online: { ...s.online, [e.c]: e.online } }));
      break;
    case 'people':
      upsertProfiles(e.people);
      break;
    case 'conv': {
      const before = get().conversations[e.conversation.id];
      upsertProfiles(e.people.filter((p) => p.id !== get().me?.id));
      set((s) => ({ conversations: { ...s.conversations, [e.conversation.id]: { ...e.conversation, peerTyping: before?.peerTyping ?? false } } }));
      if (e.conversation.state === 'pending' && before?.state !== 'pending' && e.conversation.requestedBy !== get().me?.id) feedback('request');
      break;
    }
    case 'room': {
      const { access, door, ...news } = e.room;
      // A door sign says that something changed, not what this person may see: that comes from the server.
      if (access || door) refreshSoon();
      if (door) break;
      set((s) => {
        const held = s.rooms.find((r) => r.id === news.id);
        const room = { ...news, joined: held?.joined ?? news.category === 'global', notify: held?.notify };
        return { rooms: held ? s.rooms.map((r) => (r.id === room.id ? room : r)) : [...s.rooms, room] };
      });
      break;
    }
    case 'closed':
      dropStream(e.c, 'Dein Zugang zu diesem Raum ist beendet.');
      clearTimeout(meTimer);
      meTimer = setTimeout(() => void refresh(), 300);
      break;
    case 'config':
      refreshSoon();
      break;
    case 'notice':
      if (e.c && viewing(e.c)) {
        seeNotices(e.c);
        feedback('mention', location.hash.slice(1));
      } else {
        set((s) => ({ notices: s.notices + 1 }));
        if (e.c) feedback('mention', '/notices');
      }
      break;
    case 'notices':
      set({ notices: e.n });
      break;
    case 'events':
      window.dispatchEvent(new Event('onyviq:events'));
      // Everybody gets this at once: spread the requests over a few seconds.
      clearTimeout(eventsTimer);
      eventsTimer = setTimeout(() => void api<{ events: CommunityEvent[]; reminders: Id[] }>('GET', '/events').then(set, () => {}), Math.random() * 8000);
      break;
    case 'modbot':
      ui.setHint(e.c, { text: e.text, step: e.step, messageId: e.message });
      break;
    case 'traffic':
    case 'dash':
    case 'desk':
      window.dispatchEvent(new Event(`onyviq:${e.t}`));
      break;
    case 'signal':
      window.dispatchEvent(new Event('onyviq:signal'));
      break;
    case 'game':
      useAccount.setState((s) => ({ games: { ...s.games, [e.match.conversationId]: e.match } }));
      break;
    case 'me':
      clearTimeout(meTimer);
      meTimer = setTimeout(() => void refresh(), 300);
      break;
    case 'case':
      clearTimeout(caseTimer);
      caseTimer = setTimeout(() => caseListeners.forEach((l) => l()), 500);
      break;
  }
}

/* ----------------------------------------------------------------- streams */

interface Stream {
  /** Everything up to this change counter is known. */
  rev: number;
  /** The highest change counter heard of. Above `rev`, something is missing. */
  seen: number;
  ahead: Set<number>;
  /** Arrived while the first page was still loading. */
  early: Message[] | null;
  gap?: ReturnType<typeof setTimeout>;
  busy: boolean;
  used: number;
}
const streams = new Map<Id, Stream>();
const MAX_STREAMS = 8;

function advance(st: Stream, revs: number[]) {
  for (const r of revs) if (r > st.rev) st.ahead.add(r);
  st.seen = Math.max(st.seen, ...revs);
  while (st.ahead.delete(st.rev + 1)) st.rev++;
}

/** Closes a gap a moment later, not everybody at the same time. While a request is under way, its end looks again. */
function settle(c: Id, st: Stream, wait = 500 + Math.random() * 500) {
  clearTimeout(st.gap);
  if (st.seen > st.rev && !st.busy) st.gap = setTimeout(() => void catchUp(c), wait);
}

function dropStream(c: Id, why?: string) {
  streams.delete(c);
  set((s) => ({
    channels: Object.fromEntries(Object.entries(s.channels).filter(([k]) => k !== c)),
    ...(why ? { channelErrors: { ...s.channelErrors, [c]: why }, saved: s.saved.filter((x) => x.channelId !== c) } : {}),
  }));
}

/**
 * Posts written under the own pseudonym come from the server like those of anybody else. Here they
 * are recognised as own ones again, with the name that others see.
 */
export function asOwn(c: Id, items: Message[]): Message[] {
  const self = get().rooms.find((r) => r.id === c)?.self;
  const me = get().me?.id;
  if (!self || !me) return items;
  const own = (id: Id) => (id === self.id ? me : id);
  return items.map((m) => ({
    ...m,
    authorId: own(m.authorId),
    alias: m.authorId === self.id ? self.nick : undefined,
    mentions: m.mentions.map(own),
    replyTo: m.replyTo && { ...m.replyTo, authorId: own(m.replyTo.authorId) },
    reactions: Object.fromEntries(Object.entries(m.reactions).map(([k, users]) => [k, users.map(own)])),
  }));
}

/** Applies changed messages, wherever they came from, and closes gaps a moment later. */
export function receive(c: Id, raw: Message[], people: PublicProfile[] = [], revs = raw.map((m) => m.rev ?? 0)) {
  const items = asOwn(c, raw);
  upsertProfiles(people.filter((p) => p.id !== get().me?.id));
  const st = streams.get(c);
  if (st?.early) st.early.push(...items);
  else if (st) {
    advance(st, revs);
    settle(c, st);
    mergeMessages(c, items);
  }
  if (isDirect(c)) touchConversation(c, items);
  const gone = items.filter((m) => m.deleted).map((m) => m.id);
  if (gone.length && get().saved.some((s) => gone.includes(s.messageId))) set((s) => ({ saved: s.saved.filter((x) => !gone.includes(x.messageId)) }));
}

/** What is on screen does not have to wait in the notices. */
function seeNotices(c: Id) {
  void api('POST', '/notices/seen', { channelId: c }).catch(() => {});
}

/** Global is always subscribed; only a second count means that it is on screen. */
const viewing = (c: Id) => !document.hidden && (open.get(c) ?? 0) > (c === GLOBAL_ROOM_ID ? 1 : 0);

/** Keeps the inbox current from messages alone: preview, order and unread count. */
function touchConversation(c: Id, items: Message[]) {
  const id = c.slice(3);
  const s = get();
  const conv = s.conversations[id];
  if (!conv) return;
  let { last, unread, lastActivity, peerTyping } = conv;
  let fresh = false;
  for (const m of [...items].sort((a, b) => a.seq - b.seq)) {
    if (last && m.id === last.id) last = m;
    else if (!last || m.seq > last.seq) {
      last = m;
      lastActivity = m.createdAt;
      if (m.kind === 'user' && m.authorId === conv.peerId) {
        peerTyping = false;
        fresh = true;
        unread++;
      }
    }
  }
  if (viewing(c)) unread = 0;
  set((st) => ({ conversations: { ...st.conversations, [id]: { ...conv, last, unread, lastActivity, peerTyping } } }));
  if (fresh) {
    if (!conv.muted) feedback('private');
    if (viewing(c)) markRead(id);
  }
}

const readUpTo = new Map<Id, number>();
export function markRead(id: Id) {
  const c = get().conversations[id];
  const seq = c?.last?.seq ?? 0;
  if (!c || document.hidden) return;
  if (c.unread) set((s) => ({ conversations: { ...s.conversations, [id]: { ...c, unread: 0 } } }));
  if (!seq || (readUpTo.get(id) ?? 0) >= seq || c.last?.authorId === get().me?.id) return;
  readUpTo.set(id, seq);
  api('POST', `/conversations/${id}/read`, { seq }).catch(() => readUpTo.delete(id));
}

async function load(c: Id) {
  const st: Stream = { rev: 0, seen: 0, ahead: new Set(), early: [], busy: true, used: Date.now() };
  streams.set(c, st);
  set((s) => ({ channelErrors: Object.fromEntries(Object.entries(s.channelErrors).filter(([k]) => k !== c)) }));
  try {
    const p = await api<Page>('GET', `/channels/${encodeURIComponent(c)}/messages`);
    if (streams.get(c) !== st) return;
    upsertProfiles(p.people);
    show(c, p);
    const early = st.early ?? [];
    st.early = null;
    st.rev = p.rev;
    st.busy = false;
    showOutbox(c);
    if (early.length) receive(c, early);
    settle(c, st);
  } catch (e) {
    if (streams.get(c) !== st) return;
    streams.delete(c);
    set((s) => ({ channelErrors: { ...s.channelErrors, [c]: messageOf(e) } }));
    // The room has changed a moment ago: fetch its door instead of leaving an error.
    if (e instanceof ApiError && e.code === 'no_access') void refresh();
    if (e instanceof ApiError && e.transient && open.has(c)) setTimeout(() => open.has(c) && !streams.has(c) && get().phase === 'in' && void load(c), 5000);
  }
}

function show(c: Id, page: Page) {
  const p = { ...page, items: asOwn(c, page.items) };
  putChannel(c, { ...emptyChannel(), ids: p.items.map((m) => m.id), byId: Object.fromEntries(p.items.map((m) => [m.id, m])), minSeq: p.items[0]?.seq ?? 0, historyLeft: p.more ? 1 : 0 });
}

/** Fetches whatever changed since the last known state of a stream. */
async function catchUp(c: Id) {
  const st = streams.get(c);
  if (!st || st.busy) return;
  st.busy = true;
  clearTimeout(st.gap);
  const { seen } = st;
  try {
    const p = await api<Page>('GET', `/channels/${encodeURIComponent(c)}/changes?since=${st.rev}`);
    if (streams.get(c) !== st) return;
    st.busy = false;
    // The answer is newer than all that was heard of before the question.
    if (st.seen === seen) st.seen = p.rev;
    if (p.reset) {
      // Too much happened: start again from the newest page. Unsent messages stay.
      upsertProfiles(p.people);
      show(c, p);
      st.rev = p.rev;
      st.ahead.clear();
      showOutbox(c);
      // What arrived during the request is not on this page.
      return settle(c, st, 0);
    }
    st.rev = Math.max(st.rev, p.rev);
    for (const r of [...st.ahead]) if (r <= st.rev) st.ahead.delete(r);
    receive(c, p.items, p.people);
  } catch (e) {
    st.busy = false;
    if (streams.get(c) !== st) return;
    // The server is there but could not answer: again, or a quiet room would stay behind. Without a connection the next one asks.
    if (e instanceof ApiError && (e.transient || e.status === 429) && get().link === 'online') {
      st.gap = setTimeout(() => void catchUp(c), 3000);
      return;
    }
    // Access was withdrawn: the stream must not stay readable.
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
      dropStream(c, e.message);
    }
  }
}

export function openChannel(c: Id): () => void {
  const n = open.get(c) ?? 0;
  open.set(c, n + 1);
  if (!isDirect(c) && n === 0) emit({ t: 'sub', c });
  if (get().notices && !isDirect(c)) seeNotices(c);
  const st = streams.get(c);
  if (!st) void load(c);
  else {
    st.used = Date.now();
    if (n === 0 || isDirect(c)) void catchUp(c);
  }
  // Rooms visited earlier are kept for a quick return, but not without limit.
  for (const [k] of [...streams].filter(([k]) => !open.has(k)).sort((a, b) => a[1].used - b[1].used).slice(0, Math.max(0, streams.size - MAX_STREAMS))) {
    dropStream(k);
  }
  return () => {
    const left = (open.get(c) ?? 1) - 1;
    if (left > 0) return void open.set(c, left);
    open.delete(c);
    if (!isDirect(c)) emit({ t: 'unsub', c });
  };
}

export async function loadOlder(c: Id) {
  const ch = get().channels[c];
  if (!ch || ch.loadingOlder || ch.historyLeft <= 0) return;
  patchChannel(c, { loadingOlder: true });
  try {
    const p = await api<Page>('GET', `/channels/${encodeURIComponent(c)}/messages?before=${ch.minSeq}`);
    upsertProfiles(p.people);
    prependMessages(c, asOwn(c, p.items), p.more ? 1 : 0);
  } catch {
    patchChannel(c, { loadingOlder: false });
  }
}

/** Loads back to one message, so the list can jump to it. */
export async function reveal(c: Id, messageId: Id): Promise<boolean> {
  const ch = get().channels[c];
  if (!ch) return false;
  if (ch.byId[messageId]) return true;
  patchChannel(c, { loadingOlder: true });
  try {
    const p = await api<Page>('GET', `/channels/${encodeURIComponent(c)}/messages?before=${ch.minSeq}&message=${messageId}`);
    upsertProfiles(p.people);
    prependMessages(c, asOwn(c, p.items), p.more ? 1 : 0);
    return p.items.some((m) => m.id === messageId);
  } catch {
    patchChannel(c, { loadingOlder: false });
    return false;
  }
}

/* ------------------------------------------------------------------ outbox */

export interface Outgoing {
  clientId: Id;
  message: Message;
  /** `held`: refused or too old, waits for a decision by the person. */
  held?: string;
}

const OUTBOX_KEY = 'onyviq.outbox';
const STALE_MS = 5 * 60_000;
let outbox: Outgoing[] = [];
let sending = false;
let sendTimer: ReturnType<typeof setTimeout> | undefined;

function saveOutbox() {
  try {
    if (outbox.length) sessionStorage.setItem(OUTBOX_KEY, JSON.stringify({ user: get().me?.id, items: outbox }));
    else sessionStorage.removeItem(OUTBOX_KEY);
  } catch {
    /* storage unavailable: unsent messages live only as long as this page */
  }
}

function restoreOutbox() {
  if (outbox.length) return;
  try {
    const raw = JSON.parse(sessionStorage.getItem(OUTBOX_KEY) ?? 'null') as { user?: Id; items?: Outgoing[] } | null;
    if (raw?.user === get().me?.id && Array.isArray(raw?.items)) outbox = raw.items.filter((x) => x?.message?.text !== undefined && typeof x.clientId === 'string').slice(0, 50);
    else sessionStorage.removeItem(OUTBOX_KEY);
  } catch {
    outbox = [];
  }
  for (const x of outbox) if (Date.now() - x.message.createdAt > STALE_MS) x.held ??= 'Diese Nachricht konnte vorhin nicht gesendet werden.';
}

const localView = (x: Outgoing): Message => ({ ...x.message, delivery: x.held ? 'failed' : 'pending', failReason: x.held });

function showOutbox(c: Id) {
  mergeMessages(c, outbox.filter((x) => x.message.channelId === c).map(localView));
}

export function enqueue(m: Message) {
  outbox.push({ clientId: m.clientId!, message: m });
  saveOutbox();
  mergeMessages(m.channelId, [m]);
  void flush();
}

export function retry(c: Id, id: Id) {
  const x = outbox.find((o) => o.message.id === id);
  if (!x) return;
  delete x.held;
  updateMessage(c, id, { delivery: 'pending', failReason: undefined });
  saveOutbox();
  void flush();
}

export function discard(id: Id) {
  outbox = outbox.filter((o) => o.message.id !== id);
  saveOutbox();
}

/** Sends one after the other, so messages arrive in the order they were written. */
export async function flush() {
  if (sending || get().link !== 'online') return;
  sending = true;
  clearTimeout(sendTimer);
  try {
    for (;;) {
      const x = outbox.find((o) => !o.held);
      if (!x) return;
      const m = x.message;
      try {
        // The same key on every attempt: a repeated request never creates a second message.
        const sent = await api<Message>('POST', '/messages', { channelId: m.channelId, clientId: x.clientId, text: m.text, replyToId: m.replyTo?.messageId, mediaId: m.image?.mediaId, alias: get().rooms.find((r) => r.id === m.channelId)?.self ? !!m.alias : undefined });
        discard(m.id);
        receive(m.channelId, [sent]);
      } catch (e) {
        if (!outbox.includes(x)) continue; // signed out or discarded meanwhile
        const err = e instanceof ApiError ? e : new ApiError(0, 'network', messageOf(e));
        if (err.status === 429 && (err.waitMs ?? 0) <= 60_000) {
          sendTimer = setTimeout(() => void flush(), (err.waitMs ?? 2000) + 100);
          return;
        }
        if (err.transient) {
          sendTimer = setTimeout(() => void flush(), 3000);
          return;
        }
        if (err.status === 401) return;
        x.held = err.message;
        updateMessage(m.channelId, m.id, { delivery: 'failed', failReason: err.message });
        saveOutbox();
      }
    }
  } finally {
    sending = false;
  }
}


export const sendTypingState = (c: Id, on: boolean) => emit({ t: 'typing', c, on });
