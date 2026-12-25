import type { Conversation, Id, Message, PublicProfile, ReactionKind } from '../../domain/types';
import { createRng, hashString, uid, type Rng } from '../../domain/random';
import { excerpt } from '../../domain/text';
import { BOT_COUNT, DM_REPLIES, DM_SCRIPTS, GLOBAL_ROOM_ID, RESPONSES_TO_ME, ROOM_PRESENCE, SEED, THREADS, botId, botProfile, demoEvents, personaProfile } from './seed';
import { appendMessages, dmChannel, emptyChannel, patchChannel, prependMessages, putChannel, updateMessage, upsertProfiles, useApp } from '../../state/core';
import { SCENARIOS, allPersonas, currentPersona, demoRooms, meProfile, publicMe, useDemo } from './state';
import { audit, engineHooks, flushPending, mayAsk, patchConversation, react, syncMe} from './actions';

/**
 * Local demo simulation. Everything here is fictional and runs only in this browser tab.
 * - Bounded subscriptions: only Global and the currently open room receive live traffic.
 * - Events are buffered and flushed in batches (one store update per channel per flush).
 * - Generation pauses while the tab is hidden or the demo is paused, so no background CPU is burnt.
 * - Conversation threads come from a shuffle bag: no thread repeats before the pool is used up,
 *   answers never appear without their question, and one person never answers themselves.
 */

const REACTION_KINDS: ReactionKind[] = ['like', 'like', 'sympathy', 'funny', 'helpful', 'respect'];
const FLUSH_MS = 100;
const HISTORY_INITIAL = { global: 360, room: 80 } as const;
const HISTORY_TOTAL = { global: 3200, room: 400 } as const;
const PAGE = 120;
/** Rooms other than Global are smaller: a fixed circle of recurring writers per room. */
const ROOM_WRITERS = 18;

const rng = createRng(SEED);

function writersFor(): number {
  return Math.max(SCENARIOS[useDemo.getState().scenario].writers, 9);
}

function ensureBots(count: number) {
  const profiles = useApp.getState().profiles;
  const missing: PublicProfile[] = [];
  const seen = new Set(Object.values(profiles).map((p) => p.nick.toLowerCase()));
  for (let i = 0; i < count; i++) {
    const id = botId(i);
    if (profiles[id]) continue;
    const p = botProfile(i);
    if (seen.has(p.nick.toLowerCase())) p.nick = `${p.nick}${i}`;
    seen.add(p.nick.toLowerCase());
    missing.push(p);
  }
  if (missing.length) upsertProfiles(missing);
}

function makeMessage(channelId: Id, seq: number, authorId: Id, text: string, createdAt: number, extra: Partial<Message> = {}): Message {
  return { id: `${channelId}:${seq}`, channelId, kind: 'user', authorId, text, createdAt, mentions: [], reactions: {}, seq, ...extra };
}

/* --------------------------------------------------------------- director */

interface ActiveThread {
  thread: number;
  pos: number;
  authors: Id[];
  opener?: { id: Id; authorId: Id; text: string };
}

/**
 * Plays conversation threads for one channel. Keeps at most two threads open at a time,
 * interleaves them like a real chat and draws new threads from a shuffle bag.
 */
/** Thread index of every scripted line, to recognise threads already on screen. */
const THREAD_OF_LINE = new Map<string, number>();
THREADS.forEach((th, i) => th.forEach((l) => THREAD_OF_LINE.set(l.t, i)));
/**
 * A thread that just ran is not drawn again before this many others have run (≈70 % of the
 * pool, so a conversation returns at the earliest after ~120 messages; the pool is finite).
 */
const RECENT_LOCK = Math.floor(THREADS.length * 0.7);

class Director {
  private bag: number[] = [];
  private active: ActiveThread[] = [];
  private recent: number[] = [];
  /** @param avoid threads already visible nearby (e.g. older pages must not repeat them) */
  constructor(
    private r: Rng,
    private avoid: ReadonlySet<number> = new Set(),
  ) {}

  private draw(): number {
    const busy = new Set(this.active.map((a) => a.thread));
    const recent = new Set(this.recent);
    // Drop entries that became busy or recent since the bag was filled.
    while (this.bag.length && (busy.has(this.bag[this.bag.length - 1]!) || recent.has(this.bag[this.bag.length - 1]!))) this.bag.pop();
    if (!this.bag.length) {
      const all = THREADS.map((_, i) => i).filter((i) => !busy.has(i));
      const fresh = all.filter((i) => !recent.has(i) && !this.avoid.has(i));
      const relaxed = all.filter((i) => !recent.has(i));
      this.bag = this.r.shuffle(fresh.length ? fresh : relaxed.length ? relaxed : all);
    }
    const t = this.bag.pop()!;
    this.recent.push(t);
    if (this.recent.length > RECENT_LOCK) this.recent.shift();
    return t;
  }

  /** Next line: text, author and the opener to reply to (if the line is an answer). */
  next(pickAuthor: (exclude: Id[]) => Id): { text: string; authorId: Id; replyTo?: ActiveThread['opener']; done: (msg: Message) => void } {
    const open = this.active.length === 0 || (this.active.length < 2 && this.r.chance(0.32));
    let a: ActiveThread;
    if (open) {
      a = { thread: this.draw(), pos: 0, authors: [] };
      this.active.push(a);
    } else {
      a = this.active[this.r.int(0, this.active.length - 1)]!;
    }
    const line = THREADS[a.thread]![a.pos]!;
    // The opener may come back later in the thread (e.g. to say thanks), nobody else twice.
    const exclude = a.pos === 0 ? [] : a.authors.slice(a.pos >= 2 ? 1 : 0);
    const backToOpener = a.pos >= 2 && !line.r && a.opener;
    const authorId = backToOpener ? a.opener!.authorId : pickAuthor(exclude);
    const replyTo = line.r ? a.opener : undefined;
    const done = (msg: Message) => {
      if (a.pos === 0) a.opener = { id: msg.id, authorId: msg.authorId, text: msg.text };
      a.authors.push(authorId);
      a.pos++;
      if (a.pos >= THREADS[a.thread]!.length) this.active = this.active.filter((x) => x !== a);
    };
    return { text: line.t, authorId, replyTo, done };
  }
}

/** People under a measure decided in the Council no longer write. */
function isSilenced(id: Id, channelId: Id): boolean {
  const m = useDemo.getState().silenced[id];
  return !!m && m.until > Date.now() && (m.rooms === 'all' || m.rooms.includes(channelId));
}

function pickWith(r: Rng, writers: number, base = 0, channelId?: Id) {
  return (exclude: Id[]) => {
    for (let i = 0; i < 12; i++) {
      const id = botId(base + r.int(0, writers - 1));
      if (!exclude.includes(id) && !(channelId && isSilenced(id, channelId))) return id;
    }
    return botId(base + r.int(0, writers - 1));
  };
}

/** Deterministic history page, generated forward so threads read in order. */
function generateHistory(channelId: Id, count: number, endSeq: number, endTime: number, writers: number, gapRange: [number, number], director?: Director): Message[] {
  const r = createRng(hashString(channelId) ^ (endSeq * 2654435761));
  const d = director ?? new Director(r);
  const gaps = Array.from({ length: count }, () => r.int(gapRange[0], gapRange[1]) * 1000);
  let t = endTime - gaps.reduce((x, y) => x + y, 0);
  const out: Message[] = [];
  const pick = pickWith(r, writers);
  for (let i = 0; i < count; i++) {
    t += gaps[i]!;
    const seq = endSeq - count + i;
    const step = d.next(pick);
    const msg = makeMessage(channelId, seq, step.authorId, step.text, t, step.replyTo ? { replyTo: { messageId: step.replyTo.id, authorId: step.replyTo.authorId, excerpt: excerpt(step.replyTo.text) } } : {});
    step.done(msg);
    if (r.chance(0.22)) {
      const kind = r.pick(REACTION_KINDS);
      const n = r.int(1, 6);
      msg.reactions = { [kind]: Array.from({ length: n }, (_, k) => botId((i + k * 7) % writers)) };
    }
    out.push(msg);
  }
  return out;
}

class DemoEngine {
  private buffer = new Map<Id, Message[]>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private flushTimer?: ReturnType<typeof setInterval>;
  private genTimer?: ReturnType<typeof setTimeout>;
  private ambientTimer?: ReturnType<typeof setInterval>;
  private metricsTimer?: ReturnType<typeof setInterval>;
  private focusedRoom: Id | null = null;
  private processed: number[] = [];
  private batchMs: number[] = [];
  private started = false;
  private issued = new Map<Id, number>();
  private directors = new Map<Id, Director>();
  private rendered = 0;

  /** The message list reports how many rows it currently renders (bounded DOM check). */
  reportRendered(n: number) {
    this.rendered = n;
  }

  /** Monotonic sequence per channel, independent of what is still buffered. */
  private nextSeq(channelId: Id): number {
    const ch = useApp.getState().channels[channelId];
    const n = Math.max(ch?.seq ?? 1, (this.issued.get(channelId) ?? 0) + 1);
    this.issued.set(channelId, n);
    return n;
  }

  private director(channelId: Id): Director {
    let d = this.directors.get(channelId);
    if (!d) {
      d = new Director(createRng(hashString(channelId) ^ SEED));
      this.directors.set(channelId, d);
    }
    return d;
  }

  init() {
    engineHooks.onPersonaStart = () => this.restart();
    engineHooks.onOwnMessage = (cid, m) => this.onOwnMessage(cid, m);
    engineHooks.onRequestSent = (id) => this.onRequestSent(id);
    engineHooks.onRequestAccepted = (id) => this.onRequestAccepted(id);
    engineHooks.onImagesAllowed = (id) => this.onImagesAllowed(id);
    engineHooks.onImageConsentAsked = (id) => this.onImageConsentAsked(id);
    engineHooks.onStop = () => this.stop();
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('online', () => this.reconnect());
    // A real connection loss is treated like the simulated one: nothing is reported as sent.
    window.addEventListener('offline', () => this.disconnect());
    if (!navigator.onLine) this.disconnect();
    useApp.setState({ rooms: demoRooms(), events: demoEvents(), link: 'online' });
    this.publishPresence();
    syncMe();
    if (currentPersona()) this.restart();
  }

  /* ----------------------------------------------------------- lifecycle */

  restart() {
    this.stop();
    const persona = currentPersona();
    if (!persona) return;
    ensureBots(Math.max(writersFor(), BOT_COUNT));
    upsertProfiles(allPersonas().map(personaProfile));
    const me = publicMe();
    if (me) upsertProfiles([me]);
    this.ensureChannel(GLOBAL_ROOM_ID);
    this.seedConversations();
    this.seedModeration();
    this.started = true;
    this.flushTimer = setInterval(() => this.flush(), FLUSH_MS);
    this.ambientTimer = setInterval(() => this.ambient(), 1400);
    this.metricsTimer = setInterval(() => this.publishMetrics(), 1000);
    this.scheduleNext();
  }

  stop() {
    clearInterval(this.flushTimer);
    clearInterval(this.ambientTimer);
    clearInterval(this.metricsTimer);
    clearTimeout(this.genTimer);
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.buffer.clear();
    this.issued.clear();
    this.directors.clear();
    this.started = false;
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers = this.timers.filter((x) => x !== t);
      fn();
    }, ms);
    this.timers.push(t);
  }

  private onVisibility() {
    const hidden = document.hidden;
    useDemo.setState((s) => ({ metrics: { ...s.metrics, hidden } }));
    if (!hidden && this.started) this.scheduleNext();
  }

  reconnect() {
    useDemo.setState({ offline: false });
    useApp.setState({ link: 'online', linkNote: null });
    flushPending();
  }

  disconnect(simulated = false) {
    useDemo.setState({ offline: true });
    useApp.setState({ link: 'offline', linkNote: simulated ? 'Offline (simuliert). Nachrichten werden gesendet, sobald die Verbindung zurück ist.' : null });
  }

  private publishPresence() {
    useApp.setState({ online: { ...ROOM_PRESENCE, [GLOBAL_ROOM_ID]: SCENARIOS[useDemo.getState().scenario].presence + 1 } });
  }

  focusRoom(roomId: Id | null) {
    this.focusedRoom = roomId && useApp.getState().rooms.find((r) => r.id === roomId)?.status === 'active' ? roomId : null;
    if (roomId) this.ensureChannel(roomId);
  }

  /* ------------------------------------------------------------- channels */

  ensureChannel(channelId: Id) {
    const s = useApp.getState();
    if (s.channels[channelId]) return;
    if (channelId.startsWith('dm:')) {
      putChannel(channelId, emptyChannel());
      return;
    }
    const isGlobal = channelId === GLOBAL_ROOM_ID;
    const writers = isGlobal ? Math.min(writersFor(), 64) : ROOM_WRITERS;
    const kind = isGlobal ? 'global' : 'room';
    const now = Date.now();
    const base = 1_000_000;
    // The live director continues where the visible history ends: no thread repeats across the seam.
    const hist = generateHistory(channelId, HISTORY_INITIAL[kind], base, now - 15_000, writers, isGlobal ? [8, 70] : [40, 600], this.director(channelId));
    putChannel(channelId, {
      ids: hist.map((m) => m.id),
      byId: Object.fromEntries(hist.map((m) => [m.id, m])),
      seq: base + 1,
      minSeq: hist[0]?.seq ?? base,
      historyLeft: HISTORY_TOTAL[kind] - HISTORY_INITIAL[kind],
      loadingOlder: false,
      typing: [],
    });
  }

  /** Paginated older history (simulated server latency, cursor = lowest seq). */
  loadOlder(channelId: Id) {
    const s = useApp.getState();
    const ch = s.channels[channelId];
    if (!ch || ch.loadingOlder || ch.historyLeft <= 0) return;
    patchChannel(channelId, { loadingOlder: true });
    const first = ch.ids.length ? ch.byId[ch.ids[0]!] : undefined;
    const beforeTime = first?.createdAt ?? Date.now();
    this.later(() => {
      const count = Math.min(PAGE, ch.historyLeft);
      const isGlobal = channelId === GLOBAL_ROOM_ID;
      // Threads already held in this channel are not told again further back in time.
      const held = new Set<number>();
      for (const id of useApp.getState().channels[channelId]?.ids ?? []) {
        const t = THREAD_OF_LINE.get(useApp.getState().channels[channelId]!.byId[id]?.text ?? '');
        if (t !== undefined) held.add(t);
      }
      const r = createRng(hashString(channelId) ^ (ch.minSeq * 2654435761));
      const page = generateHistory(channelId, count, ch.minSeq, beforeTime - 30_000, isGlobal ? Math.min(writersFor(), 64) : ROOM_WRITERS, isGlobal ? [8, 70] : [40, 600], new Director(r, held));
      prependMessages(channelId, page, ch.historyLeft - count);
    }, 450 + rng.int(0, 300));
  }

  /* ------------------------------------------------------------ generation */

  private currentRate(): number {
    const demo = useDemo.getState();
    if (Date.now() < demo.burstUntil) return 100;
    return demo.rateOverride ?? SCENARIOS[demo.scenario].rate;
  }

  private scheduleNext() {
    clearTimeout(this.genTimer);
    const demo = useDemo.getState();
    if (!demo.personaId || !demo.running || document.hidden) return;
    const rate = this.currentRate();
    if (rate >= 8) {
      // High rate: fixed 50ms tick with Poisson-ish counts.
      this.genTimer = setTimeout(() => {
        const expected = rate * 0.05;
        let n = Math.floor(expected);
        if (rng.next() < expected - n) n++;
        for (let i = 0; i < n; i++) this.generateOne();
        this.scheduleNext();
      }, 50);
    } else {
      const wait = Math.min(12_000, (-Math.log(1 - rng.next()) / rate) * 1000);
      this.genTimer = setTimeout(() => {
        this.generateOne();
        this.scheduleNext();
      }, wait);
    }
  }

  private generateOne() {
    const s = useApp.getState();
    // ~70 % of traffic to Global, the rest to the focused room (if any).
    const target = this.focusedRoom && this.focusedRoom !== GLOBAL_ROOM_ID && rng.chance(0.3) ? this.focusedRoom : GLOBAL_ROOM_ID;
    if (!s.channels[target]) return;
    const writers = target === GLOBAL_ROOM_ID ? writersFor() : ROOM_WRITERS;
    ensureBots(writers);
    const step = this.director(target).next(pickWith(rng, writers, 0, target));
    const msg = makeMessage(target, this.nextSeq(target), step.authorId, step.text, Date.now(), step.replyTo ? { replyTo: { messageId: step.replyTo.id, authorId: step.replyTo.authorId, excerpt: excerpt(step.replyTo.text) } } : {});
    step.done(msg);
    const buffered = this.buffer.get(target) ?? [];
    buffered.push(msg);
    this.buffer.set(target, buffered);
  }

  private flush() {
    if (!this.buffer.size) return;
    const t0 = performance.now();
    let n = 0;
    for (const [cid, msgs] of this.buffer) {
      n += msgs.length;
      appendMessages(cid, msgs);
    }
    this.buffer.clear();
    const dt = performance.now() - t0;
    const now = Date.now();
    for (let i = 0; i < n; i++) this.processed.push(now);
    this.batchMs.push(dt);
    if (this.batchMs.length > 50) this.batchMs.shift();
  }

  private publishMetrics() {
    const now = Date.now();
    this.processed = this.processed.filter((t) => now - t < 1000);
    const avg = this.batchMs.length ? this.batchMs.reduce((a, b) => a + b, 0) / this.batchMs.length : 0;
    const max = this.batchMs.length ? Math.max(...this.batchMs) : 0;
    const s = useApp.getState();
    const totalHeld = Object.values(s.channels).reduce((a, c) => a + c.ids.length, 0);
    useDemo.setState((d) => ({ metrics: { ...d.metrics, processedPerSec: this.processed.length, avgBatchMs: avg, maxBatchMs: max, totalHeld, renderedRows: this.rendered } }));
    const busy = this.currentRate() >= 1;
    if (busy !== s.busy) useApp.setState({ busy });
    this.batchMs = this.batchMs.slice(-10);
  }

  /** Reactions, typing indicators and presence changes. Calm by design. */
  private ambient() {
    const s = useApp.getState();
    if (!useDemo.getState().running || document.hidden || !s.me) return;
    const ch = s.channels[GLOBAL_ROOM_ID];
    const writers = writersFor();
    if (ch && ch.ids.length && rng.chance(0.55)) {
      const m = ch.byId[ch.ids[ch.ids.length - rng.int(1, Math.min(12, ch.ids.length))]!];
      if (m && m.kind === 'user' && !m.deleted) react(GLOBAL_ROOM_ID, m.id, rng.pick(REACTION_KINDS), botId(rng.int(0, writers - 1)));
    }
    if (rng.chance(0.35)) {
      const n = rng.int(1, 3);
      const typing = Array.from({ length: n }, () => botId(rng.int(0, writers - 1)));
      patchChannel(GLOBAL_ROOM_ID, { typing });
      this.later(() => patchChannel(GLOBAL_ROOM_ID, { typing: [] }), rng.int(1800, 3400));
    }
    if (rng.chance(0.2)) {
      const id = botId(rng.int(0, Math.min(writers, 64) - 1));
      const p = s.profiles[id];
      if (p) upsertProfiles([{ ...p, presence: rng.pick(['online', 'online', 'open', 'away', 'dnd'] as const) }]);
    }
  }

  /* ----------------------------------------------------- reacting to the user */

  private onOwnMessage(channelId: Id, m: Message) {
    const me = meProfile();
    if (!me) return;
    if (channelId.startsWith('dm:')) return this.dmReply(channelId, m);
    // Someone reacts, one person answers.
    this.later(() => react(channelId, m.id, rng.pick(REACTION_KINDS), botId(rng.int(0, 20))), rng.int(1200, 3500));
    if (!rng.chance(0.75)) return;
    const responder = botId(rng.int(0, Math.min(writersFor(), 40) - 1));
    if (isSilenced(responder, channelId)) return;
    this.later(() => patchChannel(channelId, { typing: [responder] }), 900);
    this.later(() => {
      patchChannel(channelId, { typing: [] });
      const ch = useApp.getState().channels[channelId];
      if (!ch) return;
      const text = rng.pick(RESPONSES_TO_ME).replace('{me}', `@${me.nick}`);
      const reply = makeMessage(channelId, this.nextSeq(channelId), responder, text, Date.now(), {
        mentions: [me.id],
        replyTo: m.deleted ? undefined : { messageId: m.id, authorId: m.authorId, excerpt: excerpt(m.text) },
      });
      const buf = this.buffer.get(channelId) ?? [];
      buf.push(reply);
      this.buffer.set(channelId, buf);
    }, rng.int(2600, 5200));
  }

  /* ---------------------------------------------------------- conversations */

  /** A scripted private conversation, played in order (peer first), ending at `endTime`. */
  private dmHistory(channelId: Id, conv: Conversation, script: string[], endSeq: number, endTime: number): Message[] {
    const me = currentPersona();
    if (!me) return [];
    const r = createRng(hashString(channelId));
    const gaps = script.map(() => r.int(40, 1500) * 1000);
    let t = endTime - gaps.reduce((a, b) => a + b, 0);
    return script.map((text, i) => {
      t += gaps[i]!;
      const mine = i % 2 === 1;
      return makeMessage(channelId, endSeq - script.length + i, mine ? me.id : conv.peerId, text, t, { delivery: mine ? 'read' : undefined });
    });
  }

  private seedConversations() {
    const s = useApp.getState();
    const me = currentPersona();
    if (!me) return;
    const now = Date.now();
    const specs: { peer: number; state: Conversation['state']; requestedBy: 'me' | 'peer'; unread: number; note?: string; script?: number; imageOffer?: boolean; imagesAllowed?: boolean; minutesAgo: number }[] = [
      { peer: 2, state: 'accepted', requestedBy: 'peer', unread: 2, script: 0, minutesAgo: 4 },
      { peer: 7, state: 'accepted', requestedBy: 'me', unread: 0, script: 1, imageOffer: true, minutesAgo: 55 },
      { peer: 11, state: 'accepted', requestedBy: 'peer', unread: 0, script: 2, minutesAgo: 60 * 20 },
      { peer: 15, state: 'pending', requestedBy: 'peer', unread: 0, note: 'Hi! Ich mochte deinen Beitrag über alte Platten. Lust zu schreiben?', minutesAgo: 12 },
      { peer: 23, state: 'pending', requestedBy: 'peer', unread: 0, note: 'Hallo, ich bin neu in Bremen-Nord und suche Tipps 🙂', minutesAgo: 90 },
    ];
    const conversations: Record<Id, Conversation> = {};
    for (const spec of specs) {
      const peerId = botId(spec.peer);
      if (s.blocked.includes(peerId)) continue;
      if (spec.state === 'pending' && !mayAsk(peerId)) continue;
      const id = `conv-${spec.peer}`;
      const flags = useDemo.getState().convFlags[peerId];
      const conv: Conversation = {
        id,
        peerId,
        state: spec.state,
        requestedBy: spec.requestedBy === 'me' ? me.id : peerId,
        requestNote: spec.note,
        favorite: flags?.favorite ?? spec.peer === 2,
        archived: flags?.archived ?? false,
        muted: flags?.muted ?? false,
        imagesAllowed: flags?.imagesAllowed ?? false,
        peerAllowsImages: spec.peer === 7,
        imageOffer: spec.imageOffer && !(flags?.imagesAllowed ?? false) && s.prefs.receiveImages ? true : undefined,
        unread: spec.unread,
        peerTyping: false,
        createdAt: now - spec.minutesAgo * 60_000 - 86_400_000,
        lastActivity: now - spec.minutesAgo * 60_000,
      };
      conversations[id] = conv;
      const cid = dmChannel(id);
      const base = 10_000;
      let msgs: Message[] = [];
      if (spec.state === 'accepted' && spec.script !== undefined) {
        msgs = this.dmHistory(cid, conv, DM_SCRIPTS[spec.script]!, base, conv.lastActivity);
        if (spec.imageOffer && conv.imagesAllowed) msgs.push(this.demoImageFrom(cid, base, conv, conv.lastActivity + 1000));
        if (spec.unread) {
          msgs.push(makeMessage(cid, base + 1, conv.peerId, 'Bist du heute Abend im Global Chat?', now - 5 * 60_000));
          msgs.push(makeMessage(cid, base + 2, conv.peerId, 'Ich hätte noch eine Frage zu der Platte 😊', now - 4 * 60_000));
        }
      }
      putChannel(cid, {
        ids: msgs.map((m) => m.id),
        byId: Object.fromEntries(msgs.map((m) => [m.id, m])),
        seq: base + 3,
        minSeq: msgs[0]?.seq ?? base,
        historyLeft: 0,
        loadingOlder: false,
        typing: [],
      });
    }
    useApp.setState({ conversations });
  }

  private demoImageFrom(cid: Id, seq: number, conv: Conversation, at: number): Message {
    return makeMessage(cid, seq, conv.peerId, 'Sonnenuntergang von gestern Abend 🌅', at, {
      image: { src: 'demo/weser-sunset.svg', alt: 'Illustration: Sonnenuntergang über einem Fluss (fiktives Demo-Bild)', width: 1200, height: 800 },
    });
  }

  private dmReply(channelId: Id, m: Message) {
    const conv = Object.values(useApp.getState().conversations).find((c) => dmChannel(c.id) === channelId);
    if (!conv || conv.state !== 'accepted') return;
    this.later(() => updateMessage(channelId, m.id, { delivery: 'delivered' }), 700);
    this.later(() => {
      const prefs = useApp.getState().prefs;
      if (prefs.readReceipts) updateMessage(channelId, m.id, { delivery: 'read' });
      patchConversation(conv.id, { peerTyping: true });
    }, 1800);
    this.later(() => {
      const viewing = typeof location !== 'undefined' && location.hash.includes(`/private/${conv.id}`) && !document.hidden;
      const current = useApp.getState().conversations[conv.id];
      patchConversation(conv.id, {
        peerTyping: false,
        lastActivity: Date.now(),
        ...(viewing ? {} : { unread: (current?.unread ?? 0) + 1 }),
      });
      const ch = useApp.getState().channels[channelId];
      if (!ch) return;
      const text = m.image ? 'Schönes Bild, danke fürs Teilen!' : rng.pick(DM_REPLIES);
      appendMessages(channelId, [makeMessage(channelId, this.nextSeq(channelId), conv.peerId, text, Date.now())]);
    }, rng.int(3600, 5600));
  }

  private onRequestSent(conversationId: Id) {
    this.later(() => {
      const c = useApp.getState().conversations[conversationId];
      if (!c || c.state !== 'pending') return;
      patchConversation(conversationId, { state: 'accepted', lastActivity: Date.now() });
      const cid = dmChannel(conversationId);
      appendMessages(cid, [
        { ...makeMessage(cid, this.nextSeq(cid), 'system', 'Anfrage angenommen. Ihr könnt jetzt privat schreiben.', Date.now()), kind: 'system' },
        makeMessage(cid, this.nextSeq(cid), c.peerId, 'Hey, danke für die Anfrage! 🙂', Date.now() + 1),
      ]);
    }, 3500);
  }

  private onRequestAccepted(conversationId: Id) {
    const c = useApp.getState().conversations[conversationId];
    if (!c) return;
    const cid = dmChannel(conversationId);
    appendMessages(cid, [{ ...makeMessage(cid, this.nextSeq(cid), 'system', 'Du hast die Anfrage angenommen. Ihr könnt jetzt privat schreiben.', Date.now()), kind: 'system' }]);
    if (c.requestNote) {
      appendMessages(cid, [makeMessage(cid, this.nextSeq(cid), c.peerId, c.requestNote, Date.now())]);
    }
  }

  /** The viewer allowed images from this person: the waiting demo image is delivered (covered). */
  private onImagesAllowed(conversationId: Id) {
    const c = useApp.getState().conversations[conversationId];
    if (!c) return;
    const cid = dmChannel(conversationId);
    this.later(() => {
      const cur = useApp.getState().conversations[conversationId];
      if (!cur?.imagesAllowed || !useApp.getState().prefs.receiveImages) return;
      appendMessages(cid, [this.demoImageFrom(cid, this.nextSeq(cid), cur, Date.now())]);
      patchConversation(conversationId, { lastActivity: Date.now() });
    }, 900);
  }

  /** The viewer asked the peer for consent to send images: the simulated peer agrees. */
  private onImageConsentAsked(conversationId: Id) {
    this.later(() => {
      const c = useApp.getState().conversations[conversationId];
      if (!c || c.state !== 'accepted') return;
      patchConversation(conversationId, { peerAllowsImages: true, imageConsentAsked: false });
      const cid = dmChannel(conversationId);
      appendMessages(cid, [{ ...makeMessage(cid, this.nextSeq(cid), 'system', 'Bilder an diese Person sind jetzt erlaubt (simulierte Zustimmung).', Date.now()), kind: 'system' }]);
    }, 2600);
  }

  /* ------------------------------------------------------------ moderation */

  private seedModeration() {
    const now = Date.now();
    const p = (i: number) => botId(i);
    useApp.setState({
      cases: [
        {
          id: 'case-demo-1', category: 'spam', priority: 'normal', status: 'open', reporterId: p(4), subjectId: p(31),
          excerpt: 'Beispieltext einer gemeldeten Werbenachricht (fiktiv).', createdAt: now - 18 * 60_000,
          timeline: [{ at: now - 18 * 60_000, actorId: p(4), text: 'Meldung eingegangen' }],
        },
        {
          id: 'case-demo-4', category: 'minor', priority: 'high', status: 'open', reporterId: p(9), subjectId: p(44),
          note: 'Hinweis: Person schreibt im Chat, sie gehe noch zur Schule (fiktiver Demo-Fall).', excerpt: 'Morgen muss ich wieder früh zur Schule, 9. Klasse ist anstrengend.', createdAt: now - 42 * 60_000,
          timeline: [{ at: now - 42 * 60_000, actorId: p(9), text: 'Meldung eingegangen: mutmaßlich minderjährig' }],
        },
        {
          id: 'case-demo-2', category: 'unwanted-contact', priority: 'high', status: 'assigned', reporterId: p(9), subjectId: p(27),
          note: 'Wiederholte Anfragen nach Ablehnung (fiktiver Demo-Fall).', assigneeId: p(5), createdAt: now - 3 * 3600_000,
          timeline: [
            { at: now - 3 * 3600_000, actorId: p(9), text: 'Meldung eingegangen' },
            { at: now - 2.5 * 3600_000, actorId: p(5), text: 'Fall übernommen' },
          ],
        },
        {
          id: 'case-demo-3', category: 'other', priority: 'low', status: 'resolved', reporterId: p(12), subjectId: p(40), action: 'none', reason: 'Missverständnis, kein Regelverstoß.',
          createdAt: now - 26 * 3600_000,
          timeline: [
            { at: now - 26 * 3600_000, actorId: p(12), text: 'Meldung eingegangen' },
            { at: now - 25 * 3600_000, actorId: p(5), text: 'Abgeschlossen: Keine Maßnahme erforderlich' },
          ],
        },
      ],
      audit: [],
    });
    audit({ actorId: p(5), permission: 'report.resolve', scope: { kind: 'case', id: 'case-demo-3' }, action: 'case.resolve.none', objectType: 'case', objectId: 'case-demo-3', caseId: 'case-demo-3', outcome: 'success', reason: 'Missverständnis, kein Regelverstoß.' });
    audit({ actorId: p(5), permission: 'report.assign', scope: { kind: 'case', id: 'case-demo-2' }, action: 'case.assign', objectType: 'case', objectId: 'case-demo-2', caseId: 'case-demo-2', outcome: 'success' });
    audit({ actorId: 'demo-owner', permission: 'role.assign', scope: { kind: 'global' }, action: 'role.grant', objectType: 'account', objectId: 'p-selin', outcome: 'success', reason: 'Gesonderte Rollenprüfung und Probezeit abgeschlossen (fiktiv).', diff: [{ field: 'roles', before: 'member, moderator', after: 'member, moderator, senior-moderator' }] });
  }

  /* ------------------------------------------------------------- controls */

  setRunning(running: boolean) {
    useDemo.setState({ running });
    if (running) this.scheduleNext();
    else clearTimeout(this.genTimer);
  }

  setScenario(scenario: keyof typeof SCENARIOS) {
    useDemo.setState({ scenario, rateOverride: null });
    this.publishPresence();
    useApp.setState((s) => ({ rooms: s.rooms.map((r) => (r.id === GLOBAL_ROOM_ID ? { ...r, policy: { ...r.policy, slowModeSeconds: SCENARIOS[scenario].slowMode } } : r)) }));
    ensureBots(writersFor());
    this.scheduleNext();
  }

  setRate(rate: number | null) {
    useDemo.setState({ rateOverride: rate });
    this.scheduleNext();
  }

  burst(seconds = 3) {
    useDemo.setState({ burstUntil: Date.now() + seconds * 1000 });
    this.scheduleNext();
    this.later(() => this.scheduleNext(), seconds * 1000 + 20);
  }

  clearChannel(channelId: Id) {
    this.issued.delete(channelId);
    putChannel(channelId, { ...emptyChannel(), seq: 2_000_000, minSeq: 2_000_000 });
  }

  inject(channelId: Id, text: string) {
    if (!useApp.getState().channels[channelId]) return;
    appendMessages(channelId, [{ ...makeMessage(channelId, this.nextSeq(channelId), 'system', text, Date.now()), id: uid('sys'), kind: 'system' }]);
  }
}

export const engine = new DemoEngine();
