import type { WebSocket } from 'ws';
import type { Id, Message, PublicProfile } from '../../src/domain/types';
import { Buckets } from './throttle';

export interface Conn {
  ws: WebSocket;
  userId: Id;
  sessionId: Id;
  /** Streams this connection receives, each with the time its right to read ends. */
  subs: Map<Id, number>;
  alive: boolean;
  visible: boolean;
  /** May see team events (open case counter). */
  team: boolean;
}

export type HubEvent =
  /** `revs`: every change these items contain, when several to one message were merged. */
  | { t: 'msgs'; c: Id; items: Message[]; people: PublicProfile[]; revs?: number[] }
  | { t: 'typing'; c: Id; users: Id[] }
  | { t: 'count'; c: Id; online: number }
  | { t: 'people'; people: PublicProfile[] }
  | { t: string; [k: string]: unknown };

interface Options {
  max: number;
  maxPerUser: number;
  onPresence: (ids: Id[]) => void;
  counters: { dropped: number };
  /** Which of these rooms a person may still read, and until when. */
  mayRead: (userId: Id, rooms: Id[]) => Promise<Map<Id, number>>;
}

const MAX_BUFFERED = 512 * 1024;
const FLUSH_MS = 30;

/** All live connections of this process. Knows nothing about rights: callers decide who may subscribe. */
export class Hub {
  private conns = new Set<Conn>();
  private byUser = new Map<Id, Set<Conn>>();
  private channels = new Map<Id, Set<Conn>>();
  private pending = new Map<Id, { items: Map<Id, Message>; revs: Set<number>; people: Map<Id, PublicProfile>; users?: Id[] }>();
  private flushTimer: NodeJS.Timeout | undefined;
  private typing = new Map<Id, Map<Id, number>>();
  private presenceDirty = new Set<Id>();
  private lastCount = new Map<Id, number>();
  private timers: NodeJS.Timeout[];
  readonly inbound = new Buckets(4, 40);

  constructor(private o: Options) {
    this.timers = [setInterval(() => this.heartbeat(), 30_000), setInterval(() => this.slowTick(), 3_000), setInterval(() => this.typingTick(), 1_000)];
    this.timers.forEach((t) => t.unref());
  }

  get size() {
    return this.conns.size;
  }
  get full() {
    return this.conns.size >= this.o.max;
  }
  get users() {
    return this.byUser.size;
  }
  isOnline = (id: Id) => this.byUser.has(id);
  /** At least one tab is in the foreground: no push notification needed. */
  isWatching(id: Id) {
    return [...(this.byUser.get(id) ?? [])].some((c) => c.visible);
  }

  add(ws: WebSocket, userId: Id, sessionId: Id, team: boolean): Conn {
    const conn: Conn = { ws, userId, sessionId, subs: new Map(), alive: true, visible: true, team };
    const mine = this.byUser.get(userId) ?? new Set();
    if (mine.size >= this.o.maxPerUser) {
      const oldest = mine.values().next().value!;
      oldest.ws.close(4008, 'too many tabs');
      this.remove(oldest);
    }
    if (!mine.size) this.presenceDirty.add(userId);
    mine.add(conn);
    this.byUser.set(userId, mine);
    this.conns.add(conn);
    return conn;
  }

  remove(conn: Conn) {
    if (!this.conns.delete(conn)) return;
    for (const c of [...conn.subs.keys()]) this.unsubscribe(conn, c);
    const mine = this.byUser.get(conn.userId);
    mine?.delete(conn);
    if (mine && !mine.size) {
      this.byUser.delete(conn.userId);
      this.presenceDirty.add(conn.userId);
    }
  }

  subscribe(conn: Conn, channelId: Id, until = Infinity) {
    conn.subs.set(channelId, until);
    let set = this.channels.get(channelId);
    if (!set) this.channels.set(channelId, (set = new Set()));
    set.add(conn);
    // The first ones in a room must not wait for the next tick to see a number.
    this.sendTo(conn, { t: 'count', c: channelId, online: this.lastCount.get(channelId) ?? this.onlineIn(channelId) });
  }

  unsubscribe(conn: Conn, channelId: Id) {
    conn.subs.delete(channelId);
    const set = this.channels.get(channelId);
    set?.delete(conn);
    if (set && !set.size) {
      this.channels.delete(channelId);
      this.lastCount.delete(channelId);
    }
  }

  unsubscribeUser(userId: Id, channelId: Id) {
    for (const c of this.byUser.get(userId) ?? []) this.unsubscribe(c, channelId);
  }

  isIn = (userId: Id, channelId: Id) => [...(this.byUser.get(userId) ?? [])].some((c) => c.visible && c.subs.has(channelId));

  /** Takes a stream away from a connection and says so: the app then drops what it holds. */
  private end(conn: Conn, channelId: Id) {
    this.unsubscribe(conn, channelId);
    this.sendTo(conn, { t: 'closed', c: channelId });
  }

  /** Rights changed for one person, one room or everybody: asks again for every open stream. */
  recheck(userId?: Id, channelId?: Id) {
    const list = userId ? (this.byUser.get(userId) ?? []) : channelId ? (this.channels.get(channelId) ?? []) : this.conns;
    const wanted = new Map<Id, Conn[]>();
    for (const c of list) if ([...c.subs.keys()].some((k) => k !== 'global' && (!channelId || k === channelId))) wanted.set(c.userId, [...(wanted.get(c.userId) ?? []), c]);
    return (this.rechecking = this.rechecking.then(async () => {
      for (const [user, conns] of wanted) {
        const rooms = [...new Set(conns.flatMap((c) => [...c.subs.keys()]))].filter((k) => k !== 'global');
        // Without an answer nobody keeps reading.
        const ok = await this.o.mayRead(user, rooms).catch(() => new Map<Id, number>());
        for (const c of conns)
          for (const k of rooms) {
            if (!c.subs.has(k)) continue;
            const until = ok.get(k);
            if (until) c.subs.set(k, until);
            else this.end(c, k);
          }
      }
    }));
  }
  private rechecking: Promise<void> = Promise.resolve();

  /* ------------------------------------------------------------- sending */

  sendTo(conn: Conn, e: HubEvent | string) {
    if (conn.ws.readyState !== conn.ws.OPEN) return;
    // A client that cannot keep up is dropped; it resumes from its last revision.
    if (conn.ws.bufferedAmount > MAX_BUFFERED) {
      this.o.counters.dropped++;
      conn.ws.terminate();
      this.remove(conn);
      return;
    }
    conn.ws.send(typeof e === 'string' ? e : JSON.stringify(e));
  }

  toUser(userId: Id, e: HubEvent) {
    const set = this.byUser.get(userId);
    if (!set) return;
    const s = JSON.stringify(e);
    for (const c of [...set]) this.sendTo(c, s);
  }

  toChannel(channelId: Id, e: HubEvent) {
    const set = this.channels.get(channelId);
    if (!set) return;
    const s = JSON.stringify(e);
    const now = Date.now();
    for (const c of [...set]) {
      // An access that has run out ends with the first message after it, without waiting for the hourly tidying.
      if (c.subs.get(channelId)! <= now) this.end(c, channelId);
      else this.sendTo(c, s);
    }
  }

  toAll(e: HubEvent, filter: (c: Conn) => boolean = () => true) {
    const s = JSON.stringify(e);
    for (const c of [...this.conns]) if (filter(c)) this.sendTo(c, s);
  }

  /** Changed messages of a stream. Bursts are merged into one frame. `users` = direct conversation. */
  messages(channelId: Id, items: Message[], people: PublicProfile[], users?: Id[], rev?: number) {
    const p = this.pending.get(channelId) ?? { items: new Map(), revs: new Set<number>(), people: new Map(), users };
    if (rev) p.revs.add(rev);
    for (const m of items) {
      if (m.rev) p.revs.add(m.rev);
      const held = p.items.get(m.id);
      if (!held || (m.rev ?? 0) >= (held.rev ?? 0)) p.items.set(m.id, m);
    }
    for (const x of people) p.people.set(x.id, x);
    this.pending.set(channelId, p);
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush() {
    this.flushTimer = undefined;
    for (const [c, p] of this.pending) {
      const e = { t: 'msgs', c, items: [...p.items.values()].sort((a, b) => (a.rev ?? 0) - (b.rev ?? 0)), people: [...p.people.values()], ...(p.revs.size > p.items.size ? { revs: [...p.revs] } : {}) } as HubEvent;
      if (p.users) for (const u of p.users) this.toUser(u, e);
      else this.toChannel(c, e);
      for (const m of p.items.values()) this.typing.get(c)?.delete(m.authorId);
    }
    this.pending.clear();
  }

  /* -------------------------------------------------- typing and presence */

  setTyping(channelId: Id, userId: Id, on: boolean) {
    let m = this.typing.get(channelId);
    if (!m) this.typing.set(channelId, (m = new Map()));
    if (on) m.set(userId, Date.now() + 6000);
    else m.delete(userId);
  }

  private typingShown = new Map<Id, string>();
  private typingTick() {
    const now = Date.now();
    for (const [c, m] of this.typing) {
      for (const [u, until] of m) if (until < now) m.delete(u);
      const users = [...m.keys()].slice(0, 5);
      const key = users.join();
      if (this.typingShown.get(c) !== key) {
        this.toChannel(c, { t: 'typing', c, users });
        this.typingShown.set(c, key);
      }
      if (!m.size) {
        this.typing.delete(c);
        this.typingShown.delete(c);
      }
    }
  }

  presenceChanged(userId: Id) {
    this.presenceDirty.add(userId);
  }

  private slowTick() {
    for (const [c, set] of this.channels) {
      const online = new Set([...set].map((x) => x.userId)).size;
      if (this.lastCount.get(c) !== online) {
        this.lastCount.set(c, online);
        this.toChannel(c, { t: 'count', c, online });
      }
    }
    if (this.presenceDirty.size) {
      const ids = [...this.presenceDirty].slice(0, 100);
      ids.forEach((i) => this.presenceDirty.delete(i));
      this.o.onPresence(ids);
    }
  }

  onlineIn(channelId: Id) {
    return new Set([...(this.channels.get(channelId) ?? [])].map((x) => x.userId)).size;
  }

  /* ------------------------------------------------------------ lifecycle */

  private heartbeat() {
    for (const c of [...this.conns]) {
      if (!c.alive) {
        c.ws.terminate();
        this.remove(c);
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }

  /** 4401 = sign in again. */
  closeWhere(pred: (c: Conn) => boolean, code = 4401, reason = 'session ended') {
    for (const c of [...this.conns]) {
      if (!pred(c)) continue;
      c.ws.close(code, reason);
      this.remove(c);
    }
  }

  sessionIds() {
    return [...new Set([...this.conns].map((c) => c.sessionId))];
  }

  shutdown() {
    this.timers.forEach(clearInterval);
    clearTimeout(this.flushTimer);
    if (this.pending.size) this.flush();
    this.closeWhere(() => true, 1012, 'restart');
  }
}
