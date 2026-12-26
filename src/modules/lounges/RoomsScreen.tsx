import { Glyph } from '../../design/icons/glyphs';
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Search, X } from '../../design/icons';
import { BellPlus, IdeaIcon, Lock, Star } from '../../design/icons/more';
import type { Room, Topic } from '../../domain/types';
import { kindOf, matches, recommend, relevance, ROOM_KIND } from '../../domain/rooms';
import { useApp, useRoom } from '../../state/store';
import { useCommunities } from '../../state/communities';
import { useRecent } from '../../state/recent';
import { loadCommunities } from '#adapter/communities';
import { navigate } from '../../app/router';
import { AreaEntry, NoticeBell } from '#adapter/ui';
import { Button, EmptyState, IconButton } from '../../design/components/primitives';
import { EclipseHeader, EclipseSegmented } from '../../design/eclipse/Eclipse';
import { RoomEmblem } from '../global/parts';
import { ui, useUi } from '../../state/ui';
import { ApplySheet } from './ApplySheet';
import { RoomItem } from './RoomItem';
import { RoomView } from './RoomView';
import { WorldView } from './WorldView';
import './rooms.css';

type Tab = 'discover' | 'mine' | 'favorites';
type Order = 'topic' | 'active' | 'new' | 'name';
type Only = 'all' | 'open' | 'joined' | 'free';
/** More rooms are drawn on request: several hundred at once would be slow and nobody reads them. */
const STEP = 30;

/** `/rooms/<room>` shows a room, `/rooms/t-<world>` a theme world. */
export function RoomsScreen({ roomId }: { roomId?: string }) {
  const room = useRoom(roomId ?? '');
  const isWorld = !!roomId?.startsWith('t-');
  const world = useCommunities((s) => (isWorld ? s.topics.find((t) => t.id === roomId) : undefined));
  const loaded = useCommunities((s) => s.loaded);
  const communities = useApp((s) => s.features.communities);
  useEffect(() => void loadCommunities(), [communities]);
  const valid = room && room.category !== 'global';
  return (
    <div className={`screen screen--split ${roomId ? 'has-detail' : ''}`}>
      <RoomList activeId={roomId} />
      <div className="split-detail">
        {valid ? (
          <RoomView key={room.id} room={room} />
        ) : world ? (
          <WorldView key={world.id} world={world} />
        ) : isWorld && !loaded ? (
          <div className="screen screen--center" role="status" aria-label="Wird geladen" />
        ) : roomId ? (
          <EmptyState icon={<Lock size={22} />} title={isWorld ? 'Themenwelt nicht verfügbar' : 'Raum nicht verfügbar'} action={<Button onClick={() => navigate('/rooms')}>Zur Raumliste</Button>}>
            {isWorld ? 'Diese Themenwelt gibt es nicht (mehr).' : 'Dieser Raum existiert nicht (mehr) oder ist nicht zugänglich.'}
          </EmptyState>
        ) : (
          <EmptyState icon={<RoomEmblem room={{ hue: 40, glyph: '◇', category: 'lounge' }} size={44} />} title="Wähle eine Themenwelt oder einen Raum">
            Jeder Raum hat ein Thema, eigene Regeln und Menschen, die sich darum kümmern.
          </EmptyState>
        )}
      </div>
    </div>
  );
}

function RoomList({ activeId }: { activeId?: string }) {
  const favorites = useApp((s) => s.favoritesRooms);
  const interests = useApp((s) => s.me?.interests);
  const all = useApp((s) => s.rooms);
  const { topics, follows, activity, near } = useCommunities();
  const recentIds = useRecent((s) => s.ids);
  const [order, setOrder] = useState<Order>('topic');
  const [only, setOnly] = useState<Only>('all');
  const [shown, setShown] = useState(STEP);
  const [tab, setTab] = useState<Tab>('discover');
  const [query, setQuery] = useState('');
  const applying = useUi((s) => s.applying);
  const { setApplying } = ui;
  // Rooms of a protected area are listed only inside of it.
  const rooms = useMemo(() => all.filter((r) => r.category !== 'global' && !r.areaId), [all]);
  const byTopic = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const worlds = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of rooms) {
      const t = r.status === 'active' && r.topicId ? byTopic.get(r.topicId) : undefined;
      if (t) count.set(t.parentId ?? t.id, (count.get(t.parentId ?? t.id) ?? 0) + 1);
    }
    return topics.filter((t) => !t.parentId && !t.areaId).map((t) => ({ topic: t, rooms: count.get(t.id) ?? 0 }));
  }, [topics, rooms, byTopic]);
  const suggestions = useMemo(() => recommend(rooms, topics, follows, interests ?? [], 3, near), [rooms, topics, follows, interests, near]);

  const q = query.trim();
  const found = useMemo(() => {
    if (!q) return null;
    const path = (r: Room) => {
      const t = r.topicId ? byTopic.get(r.topicId) : undefined;
      return [t?.name, t?.parentId && byTopic.get(t.parentId)?.name].filter(Boolean).join(' ');
    };
    return {
      rooms: rooms.filter((r) => matches(q, r.name, r.description, path(r), ROOM_KIND[kindOf(r)].label)).sort((a, b) => relevance(q, a.name) - relevance(q, b.name)),
      topics: topics.filter((t) => !t.areaId && matches(q, t.name, t.description)),
    };
  }, [q, rooms, topics, byTopic]);

  const busy = useMemo(() => rooms.filter((r) => r.status === 'active' && (activity[r.id] ?? 0) >= 2).sort((a, b) => activity[b.id]! - activity[a.id]!).slice(0, 4), [rooms, activity]);
  const recent = recentIds.map((id) => rooms.find((r) => r.id === id)).filter((r): r is Room => !!r && !r.gate && r.id !== activeId).slice(0, 4);
  const overview = useMemo(() => {
    const pass = rooms.filter((r) => (only === 'all' ? true : only === 'joined' ? r.joined : only === 'open' ? kindOf(r) === 'open' && r.status === 'active' : !r.joined && !r.gate && r.status === 'active'));
    const by: Record<Order, (a: Room, b: Room) => number> = {
      topic: () => 0,
      active: (a, b) => (activity[b.id] ?? 0) - (activity[a.id] ?? 0),
      new: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
    };
    return pass.sort(by[order]);
  }, [rooms, only, order, activity]);

  const list = (rs: Room[], note?: (r: Room) => string | undefined) => (
    <ul className="room-list">
      {rs.map((r) => (
        <RoomItem key={r.id} room={r} active={r.id === activeId} favorite={favorites.includes(r.id)} note={note?.(r)} />
      ))}
    </ul>
  );
  const joined = rooms.filter((r) => r.joined || r.gate?.request?.status === 'open');
  const mine = joined.filter((r) => r.notify !== 'none');
  const quiet = joined.filter((r) => r.notify === 'none');
  const starred = rooms.filter((r) => favorites.includes(r.id));

  return (
    <section className="split-list" aria-label="Räume">
      <EclipseHeader
        className="ec-page"
        top={
          <>
            <h1 className="page-head__title ec-page__title">Räume</h1>
            {NoticeBell && <NoticeBell />}
            <IconButton label="Eigenen Raum beantragen" icon={<IdeaIcon size={21} strokeWidth={1.6} />} onClick={() => setApplying(true)} />
          </>
        }
      />
      <div className="room-search">
        <Search size={17} aria-hidden="true" />
        <input className="room-search__input" type="search" value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Räume und Themen suchen" aria-label="Räume und Themen suchen" />
        {query && (
          <button className="room-search__clear" aria-label="Suche leeren" onClick={() => setQuery('')}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {found ? (
        <div className="room-found" role="status" aria-live="polite">
          {!found.rooms.length && !found.topics.length ? (
            <EmptyState icon={<Search size={22} />} title="Nichts gefunden" action={<Button onClick={() => setApplying(true)}>Raum beantragen</Button>}>
              Zu „{q}“ gibt es noch keinen Raum und kein Thema.
            </EmptyState>
          ) : (
            <>
              {found.rooms.length > 0 && <h2 className="caps list-label">Räume</h2>}
              {list(found.rooms.slice(0, STEP))}
              {found.rooms.length > STEP && <p className="hint list-label">{found.rooms.length - STEP} weitere Treffer. Gib noch ein Wort ein.</p>}
              {found.topics.length > 0 && <h2 className="caps list-label">Themen</h2>}
              <ul className="room-list">
                {found.topics.map((t) => (
                  <WorldItem key={t.id} topic={t} note={t.parentId ? byTopic.get(t.parentId)?.name : t.description} to={t.parentId ?? t.id} />
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="split-list__tabs">
            <EclipseSegmented<Tab>
              label="Ansicht"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'discover', label: 'Entdecken' },
                { value: 'mine', label: 'Meine' },
                { value: 'favorites', label: 'Favoriten' },
              ]}
            />
          </div>
          {tab === 'favorites' ? (
            starred.length ? (
              list(starred)
            ) : (
              <EmptyState icon={<Star size={22} />} title="Noch keine Favoriten">
                Markiere Räume mit dem Stern, um sie hier schnell wiederzufinden.
              </EmptyState>
            )
          ) : tab === 'mine' ? (
            joined.length ? (
              <>
                {list(mine)}
                {quiet.length > 0 && (
                  <>
                    <h2 className="caps list-label">Stummgeschaltet</h2>
                    {list(quiet)}
                  </>
                )}
              </>
            ) : (
              <EmptyState icon={<BellPlus size={22} />} title="Noch kein Raum" action={<Button onClick={() => setTab('discover')}>Räume entdecken</Button>}>
                Hier stehen die Räume, denen du beigetreten bist.
              </EmptyState>
            )
          ) : (
            <>
              {recent.length > 0 && rooms.length > 6 && (
                <nav className="room-recent" aria-label="Zuletzt besucht">
                  <h2 className="caps list-label">Zuletzt besucht</h2>
                  <div className="room-recent__row">
                    {recent.map((r) => (
                      <button key={r.id} className="chip" onClick={() => navigate(`/rooms/${r.id}`)}>
                        {r.name}
                      </button>
                    ))}
                  </div>
                </nav>
              )}
              {suggestions.length > 0 && (
                <>
                  <h2 className="caps list-label">Für dich</h2>
                  <ul className="room-list">
                    {suggestions.map((s) => (
                      <RoomItem key={s.room.id} room={s.room} active={s.room.id === activeId} favorite={favorites.includes(s.room.id)} note={s.because} />
                    ))}
                  </ul>
                </>
              )}
              {busy.length > 0 && (
                <>
                  <h2 className="caps list-label">Gerade aktiv</h2>
                  {list(busy, (r) => (activity[r.id] === 3 ? 'Heute wird hier viel geschrieben' : 'Heute wird hier geschrieben'))}
                </>
              )}
              {AreaEntry && <AreaEntry />}
              {worlds.length > 0 && (
                <>
                  <h2 className="caps list-label">Themenwelten</h2>
                  <ul className="world-grid">
                    {worlds
                      .filter((w) => w.rooms)
                      .map(({ topic: t, rooms: n }) => (
                        <li key={t.id}>
                          <button style={{ ['--hue' as string]: t.hue }} className={`world-card ${t.id === activeId ? 'is-active' : ''}`} aria-current={t.id === activeId ? 'page' : undefined} onClick={() => navigate(`/rooms/${t.id}`)}>
                            <span className="world-card__mark" aria-hidden="true">
                              <Glyph char={t.glyph} size={84} />
                            </span>
                            <span className="world-card__name">{t.name}</span>
                            <span className="world-card__count num">{n === 1 ? '1 Raum' : `${n} Räume`}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                  {worlds.some((w) => !w.rooms) && (
                    <div className="world-more">
                      <p className="hint">Noch ohne Raum. Folge einem Thema, dann erfährst du, sobald einer entsteht.</p>
                      <div className="chips">
                        {worlds
                          .filter((w) => !w.rooms)
                          .map(({ topic: t }) => (
                            <button key={t.id} className="chip" onClick={() => navigate(`/rooms/${t.id}`)}>
                              {t.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              )}
              <h2 className="caps list-label">Alle Räume</h2>
              {rooms.length > 6 && (
                <div className="room-filter">
                  <select className="input input--sm" aria-label="Räume filtern" value={only} onChange={(e) => (setOnly(e.target.value as Only), setShown(STEP))}>
                    <option value="all">Alle</option>
                    <option value="free">Noch nicht dabei</option>
                    <option value="joined">Beigetreten</option>
                    <option value="open">Offene Räume</option>
                  </select>
                  <select className="input input--sm" aria-label="Räume sortieren" value={order} onChange={(e) => (setOrder(e.target.value as Order), setShown(STEP))}>
                    <option value="topic">Empfohlene Reihenfolge</option>
                    <option value="active">Aktivste zuerst</option>
                    {rooms.some((r) => r.createdAt) && <option value="new">Neueste zuerst</option>}
                    <option value="name">Von A bis Z</option>
                  </select>
                </div>
              )}
              {!rooms.length ? <p className="hint list-label">Es gibt noch keine Räume.</p> : !overview.length ? <p className="hint list-label">Kein Raum passt zu diesem Filter.</p> : list(overview.slice(0, shown))}
              {overview.length > shown && (
                <div className="room-more">
                  <Button variant="ghost" onClick={() => setShown(shown + STEP)}>
                    Weitere {Math.min(STEP, overview.length - shown)} von {overview.length - shown} anzeigen
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {applying && <ApplySheet onClose={() => setApplying(false)} />}
    </section>
  );
}

function WorldItem({ topic, note, to }: { topic: Topic; note?: string; to: string }) {
  return (
    <li className="room-item">
      <button className="room-item__main" onClick={() => navigate(`/rooms/${to}`)}>
        <RoomEmblem room={{ hue: topic.hue, glyph: topic.glyph, category: 'topic' }} size={44} />
        <span className="room-item__text">
          <span className="room-item__name truncate">{topic.name}</span>
          <span className="room-item__desc truncate">{note}</span>
        </span>
        <ChevronRight size={18} className="room-item__go" aria-hidden="true" />
      </button>
    </li>
  );
}
