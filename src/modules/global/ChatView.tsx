import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Filter, MoreHorizontal, Search } from 'lucide-react';
import type { Id, Interest, Message, MessageImage } from '../../domain/types';
import { INTERESTS } from '../../domain/types';
import { LIMITS } from '../../domain/text';
import {
  SCENARIOS,
  deleteMessage,
  editMessage,
  retryMessage,
  sendMessage,
  toast,
  toggleMute,
  toggleReaction,
  toggleSave,
  useApp,
  useMe,
} from '../../state/store';
import { ui } from '../../state/ui';
import { engine } from '../../adapters/demo/engine';
import { IconButton } from '../../design/components/primitives';
import { Sheet } from '../../design/components/Sheet';
import { LitLogoMark } from '../../design/Logo';
import { EclipseHeader, EclipseSegmented, EclipseWordmark } from '../../design/eclipse/Eclipse';
import { MessageList, type MessageListHandle } from './MessageList';
import { Composer } from './Composer';
import type { RowAction } from './MessageRow';
import { ActionsSheet, EMPTY_FILTER, FilterSheet, SearchSheet, filterCount, type ChatFilter } from './sheets';
import { INTEREST_LABEL } from '../identity/labels';

const filters = new Map<Id, ChatFilter>();

interface Props {
  channelId: Id;
  kind: 'room' | 'direct';
  title: ReactNode;
  subtitle: ReactNode;
  emblem: ReactNode;
  onBack?: () => void;
  /** Makes the compact header's title a button (e.g. room info, peer profile). */
  onTitle?: () => void;
  titleLabel?: string;
  actions?: ReactNode;
  maxLength?: number;
  slowModeSeconds?: number;
  composerDisabled?: string;
  allowImages?: boolean;
  placeholder: string;
  banner?: ReactNode;
  emptyLabel?: string;
  /** Replaces the composer (e.g. pending request). */
  footer?: ReactNode;
  /** ECLIPSE hero header (Global Chat): brand row, large title, subline and quick filter. */
  hero?: { title: string; subline: ReactNode };
  /** Entries of the header's "more" menu (hero header only). */
  menu?: { label: string; icon: ReactNode; onClick: () => void }[];
}

type Quick = 'all' | Interest;

export function ChatView(p: Props) {
  const channel = useApp((s) => s.channels[p.channelId]);
  const profiles = useApp((s) => s.profiles);
  const blockedList = useApp((s) => s.blocked);
  const mutedList = useApp((s) => s.muted);
  const prefs = useApp((s) => s.prefs);
  // The explicit "Anhalten" control only appears when the stream is genuinely fast; scrolling
  // up always pauses on its own, and at calm rates the control would only cover text.
  const fast = useApp((s) => Date.now() < s.demo.burstUntil || (s.demo.rateOverride ?? SCENARIOS[s.demo.scenario].rate) >= 1);
  const saved = useApp((s) => s.saved);
  const offline = useApp((s) => s.demo.offline);
  const me = useMe();
  const [filter, setFilterState] = useState<ChatFilter>(() => filters.get(p.channelId) ?? EMPTY_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionsFor, setActionsFor] = useState<Message | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const listRef = useRef<MessageListHandle>(null);

  useEffect(() => {
    setFilterState(filters.get(p.channelId) ?? EMPTY_FILTER);
    setReplyTo(null);
    setEditing(null);
  }, [p.channelId]);

  const setFilter = (f: ChatFilter) => {
    filters.set(p.channelId, f);
    setFilterState(f);
  };

  const blocked = useMemo(() => new Set(blockedList), [blockedList]);
  const muted = useMemo(() => new Set(mutedList), [mutedList]);
  const meId = me?.id ?? '';

  const all = useMemo(() => (channel ? channel.ids.map((id) => channel.byId[id]!).filter(Boolean) : []), [channel]);

  const { visible, hiddenIds } = useMemo(() => {
    const vis: Message[] = [];
    const hidden = new Set<Id>();
    const active = filterCount(filter) > 0;
    for (const m of all) {
      let ok = true;
      if (m.kind === 'user' && m.authorId !== meId) {
        if (blocked.has(m.authorId) || muted.has(m.authorId)) ok = false;
        else if (active) {
          const a = profiles[m.authorId];
          if (filter.interests.length && !(a?.interestsVisible && a.interests.some((i) => filter.interests.includes(i)))) ok = false;
          if (ok && filter.personal && !(m.mentions.includes(meId) || m.replyTo?.authorId === meId)) ok = false;
          if (ok && filter.people.length && !filter.people.includes(m.authorId)) ok = false;
        }
      }
      if (ok) vis.push(m);
      else hidden.add(m.id);
    }
    return { visible: vis, hiddenIds: hidden };
  }, [all, filter, blocked, muted, profiles, meId]);

  const recentAuthors = useMemo(() => {
    const seen = new Set<Id>();
    const out = [];
    for (let i = all.length - 1; i >= 0 && out.length < 24; i--) {
      const id = all[i]!.authorId;
      if (seen.has(id) || id === meId || id === 'system' || blocked.has(id)) continue;
      seen.add(id);
      const prof = profiles[id];
      if (prof) out.push(prof);
    }
    return out;
  }, [all, profiles, meId, blocked]);

  const onRendered = useCallback((n: number) => engine.reportRendered(n), []);

  const onAction = useCallback(
    (m: Message, a: RowAction) => {
      switch (a.type) {
        case 'actions':
          setActionsFor(m);
          break;
        case 'reply':
          setEditing(null);
          setReplyTo(m);
          break;
        case 'react':
          toggleReaction(p.channelId, m.id, a.kind);
          break;
        case 'profile':
          if (a.userId !== 'system') ui.openProfile(a.userId);
          break;
        case 'mention': {
          const target = Object.values(useApp.getState().profiles).find((x) => x.nick.toLowerCase() === a.nick.toLowerCase());
          if (target) ui.openProfile(target.id);
          break;
        }
        case 'jump':
          if (!listRef.current?.jumpTo(a.messageId)) toast('Die Nachricht ist nicht im geladenen Verlauf oder ausgeblendet.');
          break;
        case 'retry':
          retryMessage(p.channelId, m.id);
          break;
        case 'link':
          ui.openLink(a.href);
          break;
      }
    },
    [p.channelId],
  );

  const onSend = (text: string, image?: MessageImage) => {
    sendMessage(p.channelId, text, { replyToId: replyTo?.id, image });
    setReplyTo(null);
    requestAnimationFrame(() => listRef.current?.toLatest());
  };

  const fc = filterCount(filter);
  const interests: Interest[] = INTERESTS;
  const quickOptions: { value: Quick; label: string }[] = [
    { value: 'all', label: 'Alle' },
    { value: 'friends', label: 'Freunde' },
    { value: 'flirt', label: 'Flirt' },
  ];
  const onlyInterests = !filter.personal && filter.people.length === 0;
  const quick: Quick | null = !onlyInterests ? null : filter.interests.length === 0 ? 'all' : filter.interests.length === 1 && quickOptions.some((o) => o.value === filter.interests[0]) ? filter.interests[0]! : null;
  // The quick filter alone needs no extra bar: the plate already says what is shown.
  const showFilterBar = fc > 0 && !(p.hero && quick && quick !== 'all');
  const maxLength = p.maxLength ?? (p.kind === 'direct' ? LIMITS.directMaxLength : LIMITS.roomMaxLength);
  const mentionPool = recentAuthors;

  return (
    <div className={`chat chat--${p.kind}`}>
      {p.hero ? (
        <EclipseHeader
          className="chat-head"
          top={
            <>
              <span className="ec-brand fx-sparkle">
                <LitLogoMark size={64} display={44} />
                <EclipseWordmark />
              </span>
              <div className="chat-head__actions">
                <IconButton label="Suchen" icon={<Search size={22} strokeWidth={1.6} />} onClick={() => setSearchOpen(true)} />
                <IconButton label={fc ? `Filter (${fc} aktiv)` : 'Filter'} icon={<Filter size={20} strokeWidth={1.6} />} onClick={() => setFilterOpen(true)} active={fc > 0} badge={fc} />
                {p.menu && p.menu.length > 0 && <IconButton label="Mehr" icon={<MoreHorizontal size={24} strokeWidth={1.8} />} onClick={() => setMoreOpen(true)} />}
              </div>
            </>
          }
        >
          <h1 className="ec-title">{p.hero.title}</h1>
          <div className="ec-sub">{p.hero.subline}</div>
          <EclipseSegmented<Quick>
            label="Schnellfilter nach Interesse"
            options={quickOptions}
            value={quick}
            onChange={(v) => setFilter({ ...filter, interests: v === 'all' ? [] : [v] })}
          />
        </EclipseHeader>
      ) : (
        <EclipseHeader
          className={`chat-head chat-head--${p.kind}`}
          top={
            <>
              {p.onBack && <IconButton label="Zurück" icon={<ChevronLeft size={22} />} onClick={p.onBack} className="chat-head__back" />}
              <div className="chat-head__emblem">{p.emblem}</div>
              <div className="chat-head__titles">
                <h1 className="chat-head__title">
                  {p.onTitle ? (
                    <button className="chat-head__title-btn" onClick={p.onTitle} aria-label={p.titleLabel}>
                      {p.title}
                    </button>
                  ) : (
                    <span className="chat-head__title-text">{p.title}</span>
                  )}
                </h1>
                <div className="chat-head__sub">{p.subtitle}</div>
              </div>
              <div className="chat-head__actions">
                <IconButton label="Suchen" icon={<Search size={19} />} onClick={() => setSearchOpen(true)} />
                {p.kind === 'room' && <IconButton label={fc ? `Filter (${fc} aktiv)` : 'Filter'} icon={<Filter size={18} />} onClick={() => setFilterOpen(true)} active={fc > 0} badge={fc} />}
                {p.actions}
              </div>
            </>
          }
        />
      )}

      {offline && (
        <div className="banner banner--warning" role="status">
          Offline (simuliert). Nachrichten werden gesendet, sobald die Verbindung zurück ist.
        </div>
      )}
      {p.banner}
      {showFilterBar && (
        <div className="filter-bar" role="status">
          <span className="filter-bar__label">
            Gefiltert: {[...filter.interests.map((i) => INTEREST_LABEL[i]), filter.personal ? 'An mich' : null, filter.people.length ? `${filter.people.length} Person${filter.people.length > 1 ? 'en' : ''}` : null].filter(Boolean).join(' · ')}
          </span>
          <span className="filter-bar__count num">
            {visible.length.toLocaleString('de-DE')} von {all.length.toLocaleString('de-DE')}
          </span>
          <button className="filter-bar__reset" onClick={() => setFilter(EMPTY_FILTER)} aria-label="Filter zurücksetzen">
            Alle
          </button>
        </div>
      )}

      <MessageList
        list={visible}
        byId={channel?.byId ?? {}}
        profiles={profiles}
        meId={meId}
        meNick={me?.nick ?? ''}
        density={prefs.density}
        blocked={blocked}
        hiddenIds={hiddenIds}
        historyLeft={channel?.historyLeft ?? 0}
        loadingOlder={channel?.loadingOlder ?? false}
        onLoadOlder={() => engine.loadOlder(p.channelId)}
        onAction={onAction}
        reduceCosmetics={prefs.reduceOthersCosmetics}
        allowLinks
        animate={prefs.motion !== 'reduced'}
        emptyLabel={p.emptyLabel ?? (fc ? 'Keine Nachrichten passen zu deinem Filter.' : 'Noch keine Nachrichten. Schreib die erste!')}
        onRendered={onRendered}
        handleRef={listRef}
        readingControl={p.kind === 'room' && fast}
      />

      {p.footer ?? (
        <Composer
          channelId={p.channelId}
          placeholder={p.placeholder}
          maxLength={maxLength}
          slowModeSeconds={p.slowModeSeconds ?? 0}
          replyTo={replyTo}
          replyNick={replyTo ? profiles[replyTo.authorId]?.nick : undefined}
          editing={editing}
          onCancelContext={() => {
            setReplyTo(null);
            setEditing(null);
          }}
          onSend={onSend}
          onEdit={(text) => {
            if (editing) editMessage(p.channelId, editing.id, text);
            setEditing(null);
          }}
          disabledReason={p.composerDisabled}
          allowImages={!!p.allowImages}
          mentionPool={mentionPool}
        />
      )}

      <ActionsSheet
        message={actionsFor}
        author={actionsFor ? profiles[actionsFor.authorId] : undefined}
        own={actionsFor?.authorId === meId}
        saved={!!actionsFor && saved.some((s) => s.messageId === actionsFor.id)}
        meId={meId}
        onClose={() => setActionsFor(null)}
        onReact={(k) => actionsFor && toggleReaction(p.channelId, actionsFor.id, k)}
        onReply={() => {
          setEditing(null);
          setReplyTo(actionsFor);
        }}
        onCopy={() => {
          if (!actionsFor) return;
          navigator.clipboard?.writeText(actionsFor.text).then(
            () => toast('Text kopiert', 'positive'),
            () => toast('Kopieren nicht möglich', 'danger'),
          );
        }}
        onSave={() => actionsFor && toggleSave(p.channelId, actionsFor.id)}
        onEdit={() => {
          setReplyTo(null);
          setEditing(actionsFor);
        }}
        onDelete={() => actionsFor && deleteMessage(p.channelId, actionsFor.id)}
        onProfile={() => actionsFor && ui.openProfile(actionsFor.authorId)}
        onMute={() => actionsFor && toggleMute(actionsFor.authorId)}
        onReport={() => actionsFor && ui.openReport({ subjectId: actionsFor.authorId, messageId: actionsFor.id, channelId: p.channelId })}
      />
      <SearchSheet
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        messages={visible}
        profiles={profiles}
        saved={saved.filter((s) => s.channelId === p.channelId)}
        onJump={(id) => {
          if (!listRef.current?.jumpTo(id)) toast('Die Nachricht ist nicht mehr im geladenen Verlauf.');
        }}
      />
      {p.menu && (
        <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Mehr" size="sm">
          <ul className="menu">
            {p.menu.map((m) => (
              <li key={m.label}>
                <button
                  className="menu__item"
                  onClick={() => {
                    setMoreOpen(false);
                    m.onClick();
                  }}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {p.kind === 'room' && <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} filter={filter} onChange={setFilter} interests={interests} recentAuthors={recentAuthors} />}
    </div>
  );
}
