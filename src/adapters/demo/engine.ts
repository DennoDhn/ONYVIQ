import type { AgeBand, Conversation, Id, Message, PublicProfile, ReactionKind } from '../../domain/types';
import { createRng, hashString, uid } from '../../domain/random';
import { excerpt } from '../../domain/text';
import {
  ADULT_LINES,
  ADULT_REPLIES,
  BOT_COUNT,
  DM_REPLIES,
  RESPONSES_TO_ME,
  SEED,
  SYSTEM_WELCOME,
  YOUTH_LINES,
  YOUTH_REPLIES,
  YOUTH_RESPONSES_TO_ME,
  botProfile,
  globalRoomId,
  personaProfile,
} from './seed';
import {
  SCENARIOS,
  allPersonas,
  appendMessages,
  bandOf,
  currentPersona,
  dmChannel,
  emptyChannel,
  engineHooks,
  flushPending,
  meProfile,
  patchChannel,
  patchConversation,
  prependMessages,
  putChannel,
  toggleReaction,
  updateMessage,
  upsertProfiles,
  useApp,
  audit,
} from '../../state/store';

/**
 * Local demo simulation. Everything here is fictional and runs only in this browser tab.
 * - Bounded subscriptions: only the band's Global room and the currently open room receive live traffic.
 * - Events are buffered and flushed in batches (one store update per channel per flush).
 * - Generation pauses while the tab is hidden or the demo is paused, so no background CPU is burnt.
 */

const REACTION_KINDS: ReactionKind[] = ['like', 'like', 'sympathy', 'funny', 'helpful', 'respect'];
const FLUSH_MS = 100;
const HISTORY_INITIAL = { global: 360, room: 80, dm: 14 } as const;
const HISTORY_TOTAL = { global: 3200, room: 400, dm: 60 } as const;
const PAGE = 120;

const rng = createRng(SEED);

function writersFor(band: AgeBand): number {
  if (band === 'youth') return BOT_COUNT.youth;
  return Math.max(SCENARIOS[useApp.getState().demo.scenario].writers, 9);
}

function botId(band: AgeBand, index: number) {
  return `b-${band}-${index}`;
}

function ensureBots(band: AgeBand, count: number) {
  const profiles = useApp.getState().profiles;
  const missing: PublicProfile[] = [];
  const seen = new Set(Object.values(profiles).map((p) => p.nick.toLowerCase()));
  for (let i = 0; i < count; i++) {
    const id = botId(band, i);
    if (profiles[id]) continue;
    const p = botProfile(band, i);
    if (seen.has(p.nick.toLowerCase())) p.nick = `${p.nick}${i}`;
    seen.add(p.nick.toLowerCase());
    missing.push(p);
  }
  if (missing.length) upsertProfiles(missing);
}

function lineFor(band: AgeBand, r = rng) {
  return band === 'adult' ? r.pick(ADULT_LINES) : r.pick(YOUTH_LINES);
}

function makeMessage(channelId: Id, seq: number, authorId: Id, text: string, createdAt: number, extra: Partial<Message> = {}): Message {
  return { id: `${channelId}:${seq}`, channelId, kind: 'user', authorId, text, createdAt, mentions: [], reactions: {}, seq, ...extra };
}

/** Deterministic history page for a channel, newest first going backwards from `beforeSeq`/`beforeTime`. */
function generateHistory(channelId: Id, band: AgeBand, count: number, beforeSeq: number, beforeTime: number, writers: number, gapRange: [number, number]): Message[] {
  const r = createRng(hashString(channelId) ^ (beforeSeq * 2654435761));
  const out: Message[] = [];
  let t = beforeTime;
  for (let i = 1; i <= count; i++) {
    t -= r.int(gapRange[0], gapRange[1]) * 1000;
    const seq = beforeSeq - i;
    const author = botId(band, r.int(0, writers - 1));
    out.push(makeMessage(channelId, seq, author, lineFor(band, r), t));
  }
  out.reverse();
  // Replies and reactions inside the page.
  for (let i = 3; i < out.length; i++) {
    const m = out[i]!;
    if (r.chance(0.16)) {
      const target = out[i - r.int(1, 3)]!;
      if (target.authorId !== m.authorId) {
        const profiles = useApp.getState().profiles;
        const nick = profiles[target.authorId]?.nick ?? '';
        const tpl = band === 'adult' ? r.pick(ADULT_REPLIES) : r.pick(YOUTH_REPLIES);
        out[i] = { ...m, text: tpl.replace('{nick}', nick), replyTo: { messageId: target.id, authorId: target.authorId, excerpt: excerpt(target.text) } };
      }
    }
    if (r.chance(0.22)) {
      const kind = r.pick(REACTION_KINDS);
      const n = r.int(1, 6);
      out[i] = { ...out[i]!, reactions: { [kind]: Array.from({ length: n }, (_, k) => botId(band, (i + k * 7) % writers)) } };
    }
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

  init() {
    engineHooks.onPersonaStart = () => this.restart();
    engineHooks.onOwnMessage = (cid, m) => this.onOwnMessage(cid, m);
    engineHooks.onRequestSent = (id) => this.onRequestSent(id);
    engineHooks.onRequestAccepted = (id) => this.onRequestAccepted(id);
    engineHooks.ensureChannel = (id) => this.ensureChannel(id);
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('online', () => this.reconnect());
    if (currentPersona()) this.restart();
    useApp.setState({ ready: true });
  }

  /* ----------------------------------------------------------- lifecycle */

  restart() {
    this.stop();
    const persona = currentPersona();
    if (!persona) return;
    const band = persona.band;
    ensureBots(band, Math.max(writersFor(band), band === 'adult' ? BOT_COUNT.adult : BOT_COUNT.youth));
    upsertProfiles(allPersonas(useApp.getState().custom).filter((p) => p.band === band).map(personaProfile));
    const me = meProfile();
    if (me) upsertProfiles([me]);
    this.ensureChannel(globalRoomId(band));
    if (band === 'adult') this.seedConversations();
    this.seedModeration(band);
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
    useApp.setState((s) => ({ demo: { ...s.demo, metrics: { ...s.demo.metrics, hidden } } }));
    if (!hidden && this.started) this.scheduleNext();
  }

  reconnect() {
    useApp.setState((s) => ({ demo: { ...s.demo, offline: false } }));
    flushPending();
  }

  focusRoom(roomId: Id | null) {
    this.focusedRoom = roomId;
    if (roomId) this.ensureChannel(roomId);
  }

  /* ------------------------------------------------------------- channels */

  ensureChannel(channelId: Id) {
    const s = useApp.getState();
    if (s.channels[channelId]) return;
    const band = bandOf(s);
    const isGlobal = channelId === globalRoomId(band);
    const isDm = channelId.startsWith('dm:');
    if (isDm) {
      putChannel(channelId, emptyChannel());
      return;
    }
    const writers = isGlobal ? Math.min(writersFor(band), 64) : 18;
    const kind = isGlobal ? 'global' : 'room';
    const now = Date.now();
    const base = 1_000_000;
    const hist = generateHistory(channelId, band, HISTORY_INITIAL[kind], base, now - 15_000, writers, isGlobal ? [8, 70] : [40, 600]);
    const room = channelId;
    if (isGlobal) {
      hist.push({ ...makeMessage(room, base, 'system', SYSTEM_WELCOME[band], now - 10_000), kind: 'system' });
    }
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
    const band = bandOf(s);
    const isDm = channelId.startsWith('dm:');
    const first = ch.ids.length ? ch.byId[ch.ids[0]!] : undefined;
    const beforeTime = first?.createdAt ?? Date.now();
    this.later(() => {
      const count = Math.min(PAGE, ch.historyLeft);
      let page: Message[];
      if (isDm) {
        const conv = Object.values(useApp.getState().conversations).find((c) => dmChannel(c.id) === channelId);
        page = conv ? this.dmHistory(channelId, conv, count, ch.minSeq, beforeTime) : [];
      } else {
        const isGlobal = channelId === globalRoomId(band);
        page = generateHistory(channelId, band, count, ch.minSeq, beforeTime, isGlobal ? Math.min(writersFor(band), 64) : 18, isGlobal ? [8, 70] : [40, 600]);
      }
      prependMessages(channelId, page, ch.historyLeft - count);
    }, 450 + rng.int(0, 300));
  }

  /* ------------------------------------------------------------ generation */

  private currentRate(): number {
    const { demo } = useApp.getState();
    if (Date.now() < demo.burstUntil) return 100;
    return demo.rateOverride ?? SCENARIOS[demo.scenario].rate;
  }

  private scheduleNext() {
    clearTimeout(this.genTimer);
    const { demo, personaId } = useApp.getState();
    if (!personaId || !demo.running || document.hidden) return;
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
    const band = bandOf(s);
    const gid = globalRoomId(band);
    // 85% of traffic to Global, the rest to the focused room (if any).
    const target = this.focusedRoom && this.focusedRoom !== gid && rng.chance(0.3) ? this.focusedRoom : gid;
    const ch = s.channels[target];
    if (!ch) return;
    const writers = target === gid ? writersFor(band) : 18;
    ensureBots(band, writers);
    const authorId = botId(band, rng.int(0, writers - 1));
    const buffered = this.buffer.get(target) ?? [];
    const seq = this.nextSeq(target);
    let msg = makeMessage(target, seq, authorId, lineFor(band), Date.now());
    // Occasional reply to a recent message.
    if (rng.chance(0.18) && ch.ids.length > 5) {
      const target2 = ch.byId[ch.ids[ch.ids.length - rng.int(1, 5)]!];
      if (target2 && target2.kind === 'user' && target2.authorId !== authorId && !target2.deleted) {
        const nick = s.profiles[target2.authorId]?.nick ?? '';
        const tpl = band === 'adult' ? rng.pick(ADULT_REPLIES) : rng.pick(YOUTH_REPLIES);
        msg = { ...msg, text: tpl.replace('{nick}', nick), replyTo: { messageId: target2.id, authorId: target2.authorId, excerpt: excerpt(target2.text) } };
      }
    }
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
    useApp.setState({
      demo: { ...s.demo, metrics: { ...s.demo.metrics, processedPerSec: this.processed.length, avgBatchMs: avg, maxBatchMs: max, totalHeld, renderedRows: this.rendered } },
    });
    this.batchMs = this.batchMs.slice(-10);
  }

  /** Reactions, typing indicators and presence changes. Calm by design. */
  private ambient() {
    const s = useApp.getState();
    if (!s.demo.running || document.hidden || !s.personaId) return;
    const band = bandOf(s);
    const gid = globalRoomId(band);
    const ch = s.channels[gid];
    if (ch && ch.ids.length && rng.chance(0.55)) {
      const m = ch.byId[ch.ids[ch.ids.length - rng.int(1, Math.min(12, ch.ids.length))]!];
      if (m && m.kind === 'user' && !m.deleted) toggleReaction(gid, m.id, rng.pick(REACTION_KINDS), botId(band, rng.int(0, writersFor(band) - 1)));
    }
    if (rng.chance(0.35)) {
      const n = rng.int(1, 3);
      const typing = Array.from({ length: n }, () => botId(band, rng.int(0, writersFor(band) - 1)));
      patchChannel(gid, { typing });
      this.later(() => patchChannel(gid, { typing: [] }), rng.int(1800, 3400));
    }
    if (rng.chance(0.2)) {
      const id = botId(band, rng.int(0, Math.min(writersFor(band), 64) - 1));
      const p = s.profiles[id];
      if (p) upsertProfiles([{ ...p, presence: rng.pick(['online', 'online', 'open', 'away', 'dnd'] as const) }]);
    }
  }

  /* ----------------------------------------------------- reacting to the user */

  private onOwnMessage(channelId: Id, m: Message) {
    const s = useApp.getState();
    const me = meProfile(s);
    if (!me) return;
    const band = bandOf(s);
    if (channelId.startsWith('dm:')) return this.dmReply(channelId, m);
    // Someone reacts, one or two people answer.
    this.later(() => toggleReaction(channelId, m.id, rng.pick(REACTION_KINDS), botId(band, rng.int(0, 20))), rng.int(1200, 3500));
    if (!rng.chance(0.75)) return;
    const responder = botId(band, rng.int(0, Math.min(writersFor(band), 40) - 1));
    this.later(() => patchChannel(channelId, { typing: [responder] }), 900);
    this.later(() => {
      patchChannel(channelId, { typing: [] });
      const ch = useApp.getState().channels[channelId];
      if (!ch) return;
      const tpl = band === 'adult' ? rng.pick(RESPONSES_TO_ME) : rng.pick(YOUTH_RESPONSES_TO_ME);
      const text = tpl.replace('{me}', `@${me.nick}`);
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

  private dmHistory(channelId: Id, conv: Conversation, count: number, beforeSeq: number, beforeTime: number): Message[] {
    const me = currentPersona();
    if (!me) return [];
    const r = createRng(hashString(channelId) ^ beforeSeq);
    const lines = [
      'Hey, wie geht’s dir?', 'Ganz gut, danke! Und dir?', 'Bin gerade vom Spaziergang zurück.', 'Schön! Wo warst du unterwegs?', 'Unten am Fluss, war richtig windig.',
      'Hast du die Empfehlung aus der Midnight Lounge schon gehört?', 'Ja, die Platte ist wirklich großartig.', 'Wollen wir am Dienstag beim Stammtisch vorbeischauen?', 'Gern, ich bin dabei.',
      'Danke nochmal für den Tipp gestern 🙏', 'Gerne doch!', 'Ich lese gerade ein spannendes Buch über Leuchttürme.', 'Klingt nach dir 😄',
    ];
    const out: Message[] = [];
    let t = beforeTime;
    for (let i = 1; i <= count; i++) {
      t -= r.int(60, 3600) * 1000;
      const mine = r.chance(0.45);
      out.push(makeMessage(channelId, beforeSeq - i, mine ? me.id : conv.peerId, r.pick(lines), t, { delivery: mine ? 'read' : undefined }));
    }
    return out.reverse();
  }

  private seedConversations() {
    const s = useApp.getState();
    const me = currentPersona(s);
    if (!me) return;
    const now = Date.now();
    const specs: { peer: number; state: Conversation['state']; requestedBy: 'me' | 'peer'; unread: number; note?: string; image?: boolean; minutesAgo: number }[] = [
      { peer: 2, state: 'accepted', requestedBy: 'peer', unread: 2, minutesAgo: 4 },
      { peer: 7, state: 'accepted', requestedBy: 'me', unread: 0, image: true, minutesAgo: 55 },
      { peer: 11, state: 'accepted', requestedBy: 'peer', unread: 0, minutesAgo: 60 * 20 },
      { peer: 15, state: 'pending', requestedBy: 'peer', unread: 0, note: 'Hi! Ich mochte deinen Beitrag über alte Platten. Lust zu schreiben?', minutesAgo: 12 },
      { peer: 23, state: 'pending', requestedBy: 'peer', unread: 0, note: 'Hallo, ich bin neu in Bremen-Nord und suche Tipps 🙂', minutesAgo: 90 },
    ];
    const conversations: Record<Id, Conversation> = {};
    for (const spec of specs) {
      const peerId = botId('adult', spec.peer);
      if (s.blocked.includes(peerId)) continue;
      const id = `conv-${spec.peer}`;
      const flags = s.convFlags[peerId];
      const conv: Conversation = {
        id,
        peerId,
        state: spec.state,
        requestedBy: spec.requestedBy === 'me' ? me.id : peerId,
        requestNote: spec.note,
        favorite: flags?.favorite ?? spec.peer === 2,
        archived: flags?.archived ?? false,
        muted: flags?.muted ?? false,
        unread: spec.unread,
        peerTyping: false,
        createdAt: now - spec.minutesAgo * 60_000 - 86_400_000,
        lastActivity: now - spec.minutesAgo * 60_000,
      };
      conversations[id] = conv;
      const cid = dmChannel(id);
      const base = 10_000;
      let msgs: Message[] = [];
      if (spec.state === 'accepted') {
        msgs = this.dmHistory(cid, conv, HISTORY_INITIAL.dm, base, conv.lastActivity);
        const last = msgs[msgs.length - 1];
        if (last) last.createdAt = conv.lastActivity;
        if (spec.image) {
          msgs.push(
            makeMessage(cid, base, conv.peerId, 'Sonnenuntergang von gestern Abend 🌅', conv.lastActivity + 1000, {
              image: { src: 'demo/weser-sunset.svg', alt: 'Illustration: Sonnenuntergang über einem Fluss (fiktives Demo-Bild)', width: 1200, height: 800 },
            }),
          );
        }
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
        historyLeft: spec.state === 'accepted' ? HISTORY_TOTAL.dm - HISTORY_INITIAL.dm : 0,
        loadingOlder: false,
        typing: [],
      });
    }
    useApp.setState({ conversations });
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
      appendMessages(channelId, [makeMessage(channelId, this.nextSeq(channelId), conv.peerId, rng.pick(DM_REPLIES), Date.now())]);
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

  /* ------------------------------------------------------------ moderation */

  private seedModeration(band: AgeBand) {
    const now = Date.now();
    const p = (i: number) => botId(band, i);
    useApp.setState({
      cases: [
        {
          id: 'case-demo-1', category: 'spam', priority: 'normal', status: 'open', band, reporterId: p(4), subjectId: p(31),
          excerpt: 'Beispieltext einer gemeldeten Werbenachricht (fiktiv).', createdAt: now - 18 * 60_000,
          timeline: [{ at: now - 18 * 60_000, actorId: p(4), text: 'Meldung eingegangen' }],
        },
        {
          id: 'case-demo-2', category: 'unwanted-contact', priority: 'high', status: 'assigned', band, reporterId: p(9), subjectId: p(27),
          note: 'Wiederholte Anfragen nach Ablehnung (fiktiver Demo-Fall).', assigneeId: p(5), createdAt: now - 3 * 3600_000,
          timeline: [
            { at: now - 3 * 3600_000, actorId: p(9), text: 'Meldung eingegangen' },
            { at: now - 2.5 * 3600_000, actorId: p(5), text: 'Fall übernommen' },
          ],
        },
        {
          id: 'case-demo-3', category: 'other', priority: 'low', status: 'resolved', band, reporterId: p(12), subjectId: p(40), action: 'none', reason: 'Missverständnis, kein Regelverstoß.',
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
    audit({ actorId: 'demo-owner', permission: 'role.assign', scope: { kind: 'global' }, action: 'role.grant', objectType: 'account', objectId: 'p-selin', outcome: 'success', reason: 'Probezeit erfolgreich abgeschlossen (fiktiv).', diff: [{ field: 'roles', before: 'member, moderator', after: 'member, moderator, senior-moderator' }] });
  }

  /* ------------------------------------------------------------- controls */

  setRunning(running: boolean) {
    useApp.setState((s) => ({ demo: { ...s.demo, running } }));
    if (running) this.scheduleNext();
    else clearTimeout(this.genTimer);
  }

  setScenario(scenario: keyof typeof SCENARIOS) {
    useApp.setState((s) => ({ demo: { ...s.demo, scenario, rateOverride: null } }));
    ensureBots(bandOf(), writersFor(bandOf()));
    this.scheduleNext();
  }

  setRate(rate: number | null) {
    useApp.setState((s) => ({ demo: { ...s.demo, rateOverride: rate } }));
    this.scheduleNext();
  }

  burst(seconds = 3) {
    useApp.setState((s) => ({ demo: { ...s.demo, burstUntil: Date.now() + seconds * 1000 } }));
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
