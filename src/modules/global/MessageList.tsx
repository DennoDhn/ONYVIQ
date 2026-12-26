import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref, type ReactNode } from 'react';
import { ArrowDown, AtSign, Pause, Play } from '../../design/icons';
import type { Density, Id, Message, PublicProfile } from '../../domain/types';
import { Button } from '../../design/components/primitives';
import { isDirect, useApp } from '../../state/core';
import { MessageRow, type RowAction } from './MessageRow';

/**
 * Bounded, anchored message list.
 *
 * - Only a window of the (filtered) list is rendered: ≤ LIVE_WINDOW rows while following live,
 *   ≤ MAX_RENDER rows while reading history. DOM size is independent of chat volume.
 * - While following, new messages scroll into view. Once the reader scrolls up, the window freezes:
 *   nothing below is appended, the viewport never moves, and a pill counts what is new.
 * - The reader's own scrolling (touch drag, wheel, keys, scrollbar) wins over following: while it
 *   lasts, arrivals keep the reader's position instead of snapping to the bottom, so scrolling up
 *   works even at high message rates.
 * - Every structural change (prepend, trim, density switch, resize) restores the first visible row
 *   to its previous offset, so the reading position survives.
 */

const LIVE_WINDOW = 90;
const MAX_RENDER = 300;
const STEP = 60;
const FOLLOW_EPS = 32;
const LEAVE_EPS = 96;

export interface MessageListHandle {
  jumpTo: (id: Id) => boolean;
  toLatest: () => void;
}

interface Props {
  list: Message[];
  byId: Record<Id, Message>;
  profiles: Record<Id, PublicProfile>;
  meId: Id;
  meNick: string;
  density: Density;
  blocked: Set<Id>;
  hiddenIds: Set<Id>;
  /** Nothing has arrived yet. */
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  channelId: Id;
  historyLeft: number;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onAction: (m: Message, a: RowAction) => void;
  reduceCosmetics: boolean;
  allowLinks: boolean;
  animate: boolean;
  emptyLabel: string;
  emptyAction?: ReactNode;
  onRendered?: (n: number) => void;
  handleRef?: Ref<MessageListHandle>;
  /** Show the reading-mode control (public rooms). */
  readingControl?: boolean;
}

const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
function dayLabel(t: number): string {
  const d = new Date(t);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Heute';
  if (d.toDateString() === y.toDateString()) return 'Gestern';
  return dayFmt.format(d);
}

export function MessageList(p: Props) {
  const { list } = p;
  const offline = useApp((s) => s.link !== 'online');
  const readSeq = useApp((s) => (isDirect(p.channelId) ? (s.conversations[p.channelId.slice(3)]?.peerReadSeq ?? 0) : 0));
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  const [startId, setStartId] = useState<Id | null>(null);
  const [endId, setEndId] = useState<Id | null>(null);
  const [highlight, setHighlight] = useState<Id | null>(null);
  /** The one row that takes part in the tab order. Arrow keys move it. */
  const [active, setActive] = useState<Id | null>(null);
  const anchor = useRef<{ id: Id; offset: number } | null>(null);
  const wantOlder = useRef(false);
  const seen = useRef(new Set<Id>());
  const pendingCenter = useRef<Id | null>(null);
  const userUntil = useRef(0);
  /** Where the list was last seen or put. */
  const lastTop = useRef(0);
  /** Heights of content and frame at that moment. */
  const lastSize = useRef('');
  const touchY = useRef<number | null>(null);
  const pressed = useRef<{ bar: boolean } | null>(null);
  const isTouch = useMemo(() => typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches, []);

  const indexOf = useCallback(
    (id: Id | null) => {
      if (!id) return -1;
      for (let i = list.length - 1; i >= 0; i--) if (list[i]!.id === id) return i;
      return -1;
    },
    [list],
  );

  // Resolve the rendered window.
  const n = list.length;
  let endIdx = n;
  let startIdx = Math.max(0, n - LIVE_WINDOW);
  if (!follow) {
    const e = indexOf(endId);
    endIdx = e >= 0 ? e + 1 : n;
    const s = indexOf(startId);
    startIdx = s >= 0 && s < endIdx ? s : Math.max(0, endIdx - LIVE_WINDOW);
  }
  const visible = list.slice(startIdx, endIdx);
  const newer = n - endIdx;
  const newerMentions = useMemo(() => {
    if (!newer) return 0;
    let c = 0;
    for (let i = endIdx; i < n; i++) if (list[i]!.mentions.includes(p.meId) || list[i]!.replyTo?.authorId === p.meId) c++;
    return c;
  }, [newer, endIdx, n, list, p.meId]);

  useEffect(() => p.onRendered?.(visible.length));

  /* ------------------------------------------------------------ anchoring */

  const captureAnchor = useCallback(() => {
    const sc = scroller.current;
    const ct = content.current;
    if (!sc || !ct) return;
    const top = sc.scrollTop;
    const rows = ct.children;
    // Binary search for the first row whose bottom is below the top edge.
    let lo = 0;
    let hi = rows.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const el = rows[mid] as HTMLElement;
      if (el.offsetTop + el.offsetHeight > top) {
        found = mid;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    if (found < 0) return;
    for (let i = found; i < rows.length; i++) {
      const el = rows[i] as HTMLElement;
      const id = el.dataset.id;
      if (id) {
        anchor.current = { id, offset: el.offsetTop - top };
        return;
      }
    }
  }, []);

  const restore = useCallback(() => {
    const sc = scroller.current;
    if (!sc) return;
    if (pendingCenter.current) {
      const el = sc.querySelector<HTMLElement>(`[data-id="${CSS.escape(pendingCenter.current)}"]`);
      pendingCenter.current = null;
      if (el) {
        sc.scrollTop = el.offsetTop - sc.clientHeight / 2 + el.offsetHeight / 2;
        captureAnchor();
        return;
      }
    }
    if (follow && !pressed.current && performance.now() >= userUntil.current) {
      sc.scrollTop = sc.scrollHeight;
      lastTop.current = sc.scrollTop;
      lastSize.current = `${sc.scrollHeight} ${sc.clientHeight}`;
      return;
    }
    const a = anchor.current;
    if (!a) return;
    const el = sc.querySelector<HTMLElement>(`[data-id="${CSS.escape(a.id)}"]`);
    if (el) sc.scrollTop = el.offsetTop - a.offset;
    lastTop.current = sc.scrollTop;
  }, [follow, captureAnchor]);

  const latestRestore = useRef(restore);
  useLayoutEffect(() => {
    latestRestore.current = restore;
    restore();
  });

  useEffect(() => {
    const sc = scroller.current;
    const ct = content.current;
    if (!sc || !ct || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => restore());
    ro.observe(sc);
    ro.observe(ct);
    return () => ro.disconnect();
  }, [restore]);

  // Remember which rows existed, to animate only genuinely new arrivals.
  useEffect(() => {
    for (const m of visible) seen.current.add(m.id);
    if (seen.current.size > 4000) seen.current = new Set(visible.map((m) => m.id));
  });

  // Extend the window once older history has arrived.
  useEffect(() => {
    if (!wantOlder.current || p.loadingOlder) return;
    const s = indexOf(startId);
    if (s > 0) {
      wantOlder.current = false;
      setStartId(list[Math.max(0, s - STEP)]!.id);
    } else if (follow && n > 0) {
      wantOlder.current = false;
    }
  }, [list, p.loadingOlder, startId, indexOf, follow, n]);

  /* -------------------------------------------------------------- scroll */

  const freeze = useCallback(() => {
    if (!n) return;
    setFollow(false);
    setEndId(list[endIdx - 1]?.id ?? null);
    setStartId(list[startIdx]?.id ?? null);
  }, [n, list, endIdx, startIdx]);

  const onScroll = () => {
    const sc = scroller.current;
    if (!sc) return;
    // The list keeps its place under a finger: that is not the reader leaving the end.
    if (pressed.current && !pressed.current.bar) return;
    captureAnchor();
    const dist = sc.scrollHeight - sc.scrollTop - sc.clientHeight;
    // When the frame grows or rows shrink, the browser itself moves the list up to its new end. Only an upward move
    // with everything else unchanged is a reader without a pointer, such as a screen reader.
    const size = `${sc.scrollHeight} ${sc.clientHeight}`;
    const up = sc.scrollTop < lastTop.current - 1 && size === lastSize.current;
    const reader = up || !!pressed.current || performance.now() < userUntil.current;
    lastTop.current = sc.scrollTop;
    lastSize.current = size;
    if (follow && dist > LEAVE_EPS) {
      // Only a reader leaves the end. A row or a keyboard can take the room just as well.
      if (reader) freeze();
      else restore();
      return;
    }
    if (!follow && dist < FOLLOW_EPS) {
      if (endIdx >= n) {
        setFollow(true);
        return;
      }
      // Continue reading downward through the frozen gap.
      const nextEnd = Math.min(n, endIdx + STEP);
      setEndId(list[nextEnd - 1]!.id);
      if (nextEnd - startIdx > MAX_RENDER) setStartId(list[nextEnd - MAX_RENDER]!.id);
    }
    if (sc.scrollTop < 240) {
      if (startIdx > 0) {
        const nextStart = Math.max(0, startIdx - STEP);
        setStartId(list[nextStart]!.id);
        if (endIdx - nextStart > MAX_RENDER) setEndId(list[nextStart + MAX_RENDER - 1]!.id);
      } else if (p.historyLeft > 0 && !p.loadingOlder) {
        wantOlder.current = true;
        setStartId(list[0]?.id ?? null);
        p.onLoadOlder();
      }
    }
  };

  // The reader's own scroll input holds the viewport for a moment (renewed while it continues).
  const hold = (ms: number) => {
    userUntil.current = Math.max(userUntil.current, performance.now() + ms);
  };
  const onTouchStart = (e: React.TouchEvent) => {
    touchY.current = e.touches[0]?.clientY ?? null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const y = e.touches[0]?.clientY;
    if (touchY.current !== null && y !== undefined && Math.abs(y - touchY.current) > 6) hold(700);
  };
  const onTouchEnd = () => {
    // Momentum scrolling continues after the finger lifts.
    if (performance.now() < userUntil.current) hold(900);
    touchY.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    if (e.deltaY < 0) hold(400);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-focus]');
    if (row && row === e.target && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const all = [...scroller.current!.querySelectorAll<HTMLElement>('[data-focus]')];
      const next = all[all.indexOf(row) + (e.key === 'ArrowUp' ? -1 : 1)];
      e.preventDefault();
      if (next) {
        hold(500);
        setActive(next.dataset.focus!);
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (e.key === 'PageUp' || e.key === 'ArrowUp' || e.key === 'Home') hold(500);
  };
  // While a button or finger is down nothing moves under it, or a press in a busy chat would hit nothing.
  const onPointerDown = (e: React.PointerEvent) => {
    // A press on the scroller itself (not on a row) is the scrollbar.
    const bar = e.pointerType === 'mouse' && e.target === e.currentTarget;
    const press = { bar };
    captureAnchor();
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (row) anchor.current = { id: row.dataset.id!, offset: row.offsetTop - scroller.current!.scrollTop };
    pressed.current = press;
    const end = () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (bar) hold(300);
      // The click comes right after the release.
      setTimeout(() => {
        if (pressed.current !== press) return; // already the next press
        pressed.current = null;
        latestRestore.current();
      });
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const toLatest = useCallback(() => {
    setFollow(true);
    setStartId(null);
    setEndId(null);
  }, []);

  useImperativeHandle(
    p.handleRef,
    () => ({
      jumpTo: (id: Id) => {
        const i = indexOf(id);
        if (i < 0) return false;
        setFollow(false);
        setStartId(list[Math.max(0, i - 40)]!.id);
        setEndId(list[Math.min(n - 1, i + 40)]!.id);
        pendingCenter.current = id;
        setHighlight(id);
        setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1800);
        return true;
      },
      toLatest,
    }),
    [indexOf, list, n, toLatest],
  );

  /* -------------------------------------------------------------- render */

  const rows: React.ReactNode[] = [];
  let prev: Message | undefined = startIdx > 0 ? list[startIdx - 1] : undefined;
  const animateBatch = p.animate && follow && visible.length > 0;
  let freshCount = 0;
  for (const m of visible) if (!seen.current.has(m.id)) freshCount++;

  if (startIdx === 0) {
    if (p.loadingOlder) {
      rows.push(
        <div className="list-skeleton" key="sk" aria-label="Ältere Nachrichten werden geladen" role="status">
          <span /> <span /> <span />
        </div>,
      );
    } else if (p.historyLeft <= 0 && n > 0) {
      rows.push(
        <div className="list-start" key="start">
          Beginn des Verlaufs
        </div>,
      );
    } else if (p.historyLeft > 0) {
      rows.push(
        <div className="list-start" key="more">
          <button className="list-start__btn" onClick={() => ((wantOlder.current = true), p.onLoadOlder())}>
            Ältere Nachrichten laden
          </button>
        </div>,
      );
    }
  }

  const last = visible.findLast((m) => m.kind === 'user')?.id;
  const tabRow = active && visible.some((m) => m.id === active) ? active : last;
  for (const m of visible) {
    if (!prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString()) {
      rows.push(
        <div className="day-sep" key={`d-${m.id}`} role="separator">
          <span>{dayLabel(m.createdAt)}</span>
        </div>,
      );
    }
    const own = m.authorId === p.meId;
    const grouped = !!prev && prev.kind === 'user' && m.kind === 'user' && prev.authorId === m.authorId && prev.alias === m.alias && m.createdAt - prev.createdAt < 3 * 60_000 && !m.replyTo;
    let replyState: 'ok' | 'blocked' | 'filtered' | 'missing' | 'deleted' | undefined;
    let replyAuthorNick: string | undefined;
    if (m.replyTo) {
      replyAuthorNick = p.byId[m.replyTo.messageId]?.alias ?? p.profiles[m.replyTo.authorId]?.nick;
      replyState = p.blocked.has(m.replyTo.authorId) ? 'blocked' : !p.byId[m.replyTo.messageId] ? 'missing' : p.byId[m.replyTo.messageId]?.deleted ? 'deleted' : p.hiddenIds.has(m.replyTo.messageId) ? 'filtered' : 'ok';
    }
    rows.push(
      <MessageRow
        key={m.clientId ? `${m.authorId}:${m.clientId}` : m.id}
        message={m}
        inTabOrder={m.id === tabRow}
        author={p.profiles[m.authorId]}
        meId={p.meId}
        meNick={p.meNick}
        density={p.density}
        grouped={grouped}
        own={own}
        mentionsMe={!own && (m.mentions.includes(p.meId) || m.replyTo?.authorId === p.meId)}
        replyAuthorNick={replyAuthorNick}
        replyState={replyState}
        replyInline={replyState === 'ok' && prev?.id === m.replyTo?.messageId}
        highlighted={highlight === m.id}
        animate={animateBatch && freshCount <= 3 && !seen.current.has(m.id)}
        reduceCosmetics={p.reduceCosmetics}
        allowLinks={p.allowLinks}
        quickTools={!isTouch}
        offline={offline}
        read={own && !!m.seq && m.seq <= readSeq}
        onAction={p.onAction}
      />,
    );
    prev = m;
  }

  return (
    <div className="mlist">
      <div
        className="mlist__scroller"
        ref={scroller}
        onScroll={onScroll}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        role="log"
        aria-live={follow ? 'polite' : 'off'}
        aria-relevant="additions"
        aria-label="Nachrichtenverlauf"
        tabIndex={-1}
      >
        {n === 0 && p.error ? (
          <div className="mlist__empty" role="alert">
            <p>{p.error}</p>
            <Button size="sm" onClick={p.onRetry}>
              Erneut versuchen
            </Button>
          </div>
        ) : n === 0 && p.loading ? (
          <div className="mlist__empty" aria-busy="true">
            <div className="list-skeleton" role="status" aria-label="Nachrichten werden geladen">
              <span /> <span /> <span />
            </div>
          </div>
        ) : n === 0 && !p.loadingOlder ? (
          <div className="mlist__empty">
            {p.emptyLabel}
            {p.emptyAction}
          </div>
        ) : (
          <div className={`mlist__content mlist__content--${p.density}`} ref={content}>
            {rows}
          </div>
        )}
      </div>

      <div className="mlist__floating" aria-live="polite">
        {!follow && newer > 0 && (
          <button className="pill pill--accent" onClick={toLatest}>
            <ArrowDown size={15} aria-hidden="true" />
            <span className="num">{newer > 999 ? '999+' : newer}</span>
            <span>{newer === 1 ? 'neue Nachricht' : 'neue Nachrichten'}</span>
            {newerMentions > 0 && (
              <span className="pill__mention num" aria-label={`${newerMentions} an dich`}>
                <AtSign size={12} aria-hidden="true" />
                {newerMentions}
              </span>
            )}
          </button>
        )}
        {!follow && newer === 0 && (
          <button className="pill" onClick={toLatest}>
            <ArrowDown size={15} aria-hidden="true" />
            <span>Zur neuesten Nachricht</span>
          </button>
        )}
      </div>
      <div className="mlist__corner">
          {p.readingControl && follow && n > 0 && (
            <button className="pill pill--ghost" onClick={freeze} aria-label="Lesemodus: Live-Verlauf anhalten" title="Live-Verlauf anhalten">
              <Pause size={14} aria-hidden="true" />
              <span className="pill__hide-sm">Anhalten</span>
            </button>
          )}
          {p.readingControl && !follow && (
            <span className="reading-badge" aria-hidden="true">
              <Play size={11} /> Lesemodus
            </span>
          )}
      </div>
    </div>
  );
}
