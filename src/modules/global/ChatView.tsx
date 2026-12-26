import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Filter, More, Search } from '../../design/icons';
import type { Id, Interest, Message, MessageImage } from '../../domain/types';
import { INTERESTS } from '../../domain/types';
import { LIMITS } from '../../domain/text';
import {
  deleteMessage,
  discardMessage,
  editMessage,
  findPerson,
  loadOlder,
  openChannel,
  permit,
  removeByTeam,
  reportRendered,
  retryMessage,
  reveal,
  sendMessage,
  toast,
  roomById,
  toggleMute,
  toggleReaction,
  toggleSave,
  useApp,
  useMe,
  useQuiet,
} from '../../state/store';
import { roomScope } from '../../domain/rooms';
import { ui, useUi } from '../../state/ui';
import { Button, IconButton } from '../../design/components/primitives';
import { Sheet } from '../../design/components/Sheet';
import { LitLogoMark } from '../../design/Logo';
import { EclipseHeader, EclipseSegmented, EclipseWordmark } from '../../design/eclipse/Eclipse';
import { MessageList, type MessageListHandle } from './MessageList';
import { Composer } from './Composer';
import type { RowAction } from './MessageRow';
import { EMPTY_FILTER, filterCount, type ChatFilter } from './filter';
import { INTEREST_LABEL } from '../identity/labels';
import { NoticeBell } from '#adapter/ui';
import { NextEvent } from './parts';
import { BotHint } from './BotHint';

/** Not needed to show the chat, so they follow right after it. */
const sheets = () => import('./sheets');
const ActionsSheet = lazy(() => sheets().then((m) => ({ default: m.ActionsSheet })));
const SearchSheet = lazy(() => sheets().then((m) => ({ default: m.SearchSheet })));
const FilterSheet = lazy(() => sheets().then((m) => ({ default: m.FilterSheet })));

const filters = new Map<Id, ChatFilter>();
window.addEventListener('onyviq:forget', () => filters.clear());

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
  const fast = useApp((s) => s.busy);
  const saved = useApp((s) => s.saved);
  const failure = useApp((s) => s.channelErrors[p.channelId]);
  const me = useMe();
  const [filter, setFilterState] = useState<ChatFilter>(() => filters.get(p.channelId) ?? EMPTY_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionsId, setActionsId] = useState<Id | null>(null);
  const [jump, setJump] = useState<Id | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const listRef = useRef<MessageListHandle>(null);
  // Follows the live message: a sheet never offers actions for something already removed.
  const actionsFor = actionsId ? (channel?.byId[actionsId] ?? null) : null;
  const setActionsFor = (m: Message | null) => setActionsId(m?.id ?? null);
  const editingNow = editing && !channel?.byId[editing.id]?.deleted ? editing : null;

  useEffect(() => openChannel(p.channelId), [p.channelId]);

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
  const quiet = useQuiet();
  const modbot = useApp((s) => !!s.features.modbot);
  const rest = useUi((s) => s.restUntil);

  const all = useMemo(() => (channel ? channel.ids.map((id) => channel.byId[id]!).filter(Boolean) : []), [channel]);

  const { visible, hiddenIds } = useMemo(() => {
    const vis: Message[] = [];
    const hidden = new Set<Id>();
    const active = filterCount(filter) > 0;
    for (const m of all) {
      let ok = !(quiet?.noSystem && m.kind === 'system');
      if (m.kind === 'user' && m.authorId !== meId) {
        if (blocked.has(m.authorId) || muted.has(m.authorId) || quiet?.people.includes(m.authorId)) ok = false;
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
  }, [all, filter, blocked, muted, profiles, meId, quiet]);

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

  /** Jumps to a message, loading back to it first when necessary. */
  const goTo = useCallback(
    async (id: Id) => {
      if (listRef.current?.jumpTo(id)) return;
      if (useApp.getState().channels[p.channelId]?.byId[id]) return toast('Die Nachricht ist durch deine Ansicht ausgeblendet.');
      if (await reveal(p.channelId, id)) setJump(id);
      else toast('Die Nachricht ist nicht mehr verfügbar.');
    },
    [p.channelId],
  );
  useEffect(() => {
    if (jump && listRef.current?.jumpTo(jump)) setJump(null);
  }, [jump, visible]);

  // Coming from a notice: go to the message once this chat is there.
  const target = useUi((s) => (s.jump?.channelId === p.channelId ? s.jump.messageId : null));
  const ready = !!channel;
  useEffect(() => {
    if (!target || !ready) return;
    ui.jumpTo(null);
    void goTo(target);
  }, [target, ready, goTo]);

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
          void findPerson(a.nick).then((id) => (id ? ui.openProfile(id) : toast(`${a.nick} wurde nicht gefunden.`)));
          break;
        }
        case 'jump':
          void goTo(a.messageId);
          break;
        case 'retry':
          retryMessage(p.channelId, m.id);
          break;
        case 'discard':
          discardMessage(p.channelId, m.id);
          break;
        case 'link':
          ui.openLink(a.href);
          break;
      }
    },
    [p.channelId, goTo],
  );

  const onSend = (text: string, image?: MessageImage): string | null => {
    const refused = sendMessage(p.channelId, text, { replyToId: replyTo?.id, image });
    if (refused) return refused;
    setReplyTo(null);
    requestAnimationFrame(() => listRef.current?.toLatest());
    return null;
  };

  const fc = filterCount(filter);
  const interests: Interest[] = INTERESTS;
  const quickOptions: { value: Quick; label: string }[] = [
    { value: 'all', label: 'Alle' },
    { value: 'friends', label: 'Freundschaft' },
    { value: 'flirt', label: 'Flirt' },
  ];
  const onlyInterests = !filter.personal && filter.people.length === 0;
  const quick: Quick | null = !onlyInterests ? null : filter.interests.length === 0 ? 'all' : filter.interests.length === 1 && quickOptions.some((o) => o.value === filter.interests[0]) ? filter.interests[0]! : null;
  // The quick filter alone needs no extra bar: the plate already says what is shown.
  const showFilterBar = fc > 0 && !(p.hero && quick && quick !== 'all');
  const maxLength = p.maxLength ?? (p.kind === 'direct' ? LIMITS.directMaxLength : LIMITS.roomMaxLength);
  const mentionPool = recentAuthors;
  const room = p.kind === 'room' ? roomById(p.channelId) : undefined;
  const mayRemove = !!room && permit('message.remove', { scope: roomScope(room) }).allowed;

  return (
    <div className={`chat chat--${p.kind} ${quiet?.noReactions ? 'is-calm' : ''}`}>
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
                {NoticeBell && <NoticeBell />}
                <IconButton label="Suchen" icon={<Search size={22} strokeWidth={1.6} />} onClick={() => setSearchOpen(true)} />
                <IconButton label={fc ? `Filter (${fc} aktiv)` : 'Filter'} icon={<Filter size={20} strokeWidth={1.6} />} onClick={() => setFilterOpen(true)} active={fc > 0} badge={fc} />
                {p.menu && p.menu.length > 0 && <IconButton label="Mehr" icon={<More size={24} strokeWidth={1.8} />} onClick={() => setMoreOpen(true)} />}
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

      {p.banner}
      {p.kind === 'room' && <NextEvent channelId={p.channelId} />}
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
        meNick={(room?.self?.on ? room.self.nick : me?.nick) ?? ''}
        density={prefs.density}
        blocked={blocked}
        hiddenIds={hiddenIds}
        historyLeft={channel?.historyLeft ?? 0}
        loadingOlder={channel?.loadingOlder ?? false}
        channelId={p.channelId}
        loading={!channel}
        error={channel ? undefined : failure}
        onRetry={() => openChannel(p.channelId)()}
        onLoadOlder={() => void loadOlder(p.channelId)}
        onAction={onAction}
        reduceCosmetics={prefs.reduceOthersCosmetics}
        allowLinks
        animate={prefs.motion !== 'reduced'}
        emptyLabel={p.emptyLabel ?? (fc ? 'Keine Nachrichten passen zu deinem Filter.' : 'Noch keine Nachrichten. Schreib die erste!')}
        emptyAction={
          fc ? (
            <Button size="sm" onClick={() => setFilter(EMPTY_FILTER)}>
              Alle Nachrichten zeigen
            </Button>
          ) : p.footer || p.composerDisabled ? undefined : (
            <Button size="sm" onClick={() => document.querySelector<HTMLElement>('.composer__input')?.focus()}>
              Nachricht schreiben
            </Button>
          )
        }
        onRendered={reportRendered}
        handleRef={listRef}
        readingControl={p.kind === 'room' && fast}
      />

      <BotHint channelId={p.channelId} onShow={(id) => void goTo(id)} />
      {p.footer ?? (
        <Composer
          channelId={p.channelId}
          placeholder={p.placeholder}
          maxLength={maxLength}
          slowModeSeconds={p.slowModeSeconds ?? 0}
          replyTo={replyTo}
          replyNick={replyTo ? (replyTo.alias ?? profiles[replyTo.authorId]?.nick) : undefined}
          editing={editingNow}
          onCancelContext={() => {
            setReplyTo(null);
            setEditing(null);
          }}
          onSend={onSend}
          onEdit={async (text) => {
            if (!editingNow) return null;
            const refused = await editMessage(p.channelId, editingNow.id, text);
            if (!refused) setEditing(null);
            return refused;
          }}
          disabledReason={p.composerDisabled ?? (rest > Date.now() ? 'Du machst gerade eine Pause.' : undefined)}
          allowImages={!!p.allowImages}
          mentionPool={mentionPool}
        />
      )}

      <Suspense fallback={null}>
        <ActionsSheet
          key={actionsFor?.id}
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
          onDelete={() => actionsFor && void deleteMessage(p.channelId, actionsFor.id)}
          onDiscard={() => actionsFor && discardMessage(p.channelId, actionsFor.id)}
          onRemove={mayRemove ? (reason) => actionsFor && void removeByTeam(p.channelId, actionsFor.id, reason) : undefined}
          onProfile={() => actionsFor && ui.openProfile(actionsFor.authorId)}
          onMute={() => actionsFor && toggleMute(actionsFor.authorId)}
          onBlock={!modbot ? undefined : () => actionsFor && ui.askBot({ command: 'blockieren', personId: actionsFor.authorId, channelId: p.channelId })}
          onReport={() => actionsFor && ui.openReport({ subjectId: actionsFor.authorId, messageId: actionsFor.id, channelId: p.channelId })}
        />
        <SearchSheet
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          channelId={p.channelId}
          hidden={(id) => blocked.has(id) || muted.has(id)}
          profiles={profiles}
          saved={saved.filter((s) => s.channelId === p.channelId)}
          onJump={(id) => void goTo(id)}
        />
      </Suspense>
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
      <Suspense fallback={null}>{p.kind === 'room' && <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} filter={filter} onChange={setFilter} interests={interests} recentAuthors={recentAuthors} />}</Suspense>
    </div>
  );
}
