import { Suspense, useMemo, useState } from 'react';
import { Info, Lightbulb, Lock, LogOut, MoreHorizontal, Settings2, Star } from 'lucide-react';
import type { Room } from '../../domain/types';
import { permit, proposeRoom, setMembership, slowModeFor, toggleFavoriteRoom, useApp, useRoom, writeBlock } from '../../state/store';
import { navigate } from '../../app/router';
import { NoticeBell, RoomAdmin } from '#adapter/ui';
import { Sheet } from '../../design/components/Sheet';
import { Button, EmptyState, IconButton } from '../../design/components/primitives';
import { ChatView } from '../global/ChatView';
import { EclipseHeader, EclipseSegmented } from '../../design/eclipse/Eclipse';
import { RoomEmblem, Subline } from '../global/parts';

type Tab = 'lounges' | 'topics' | 'favorites';

export function RoomsScreen({ roomId }: { roomId?: string }) {
  const room = useRoom(roomId ?? '');
  const valid = room && room.category !== 'global';
  return (
    <div className={`screen screen--split ${roomId ? 'has-detail' : ''}`}>
      <RoomList activeId={valid ? room.id : undefined} />
      <div className="split-detail">
        {roomId && !valid ? (
          <EmptyState icon={<Lock size={22} />} title="Raum nicht verfügbar" action={<Button onClick={() => navigate('/rooms')}>Zur Raumliste</Button>}>
            Dieser Raum existiert nicht (mehr) oder ist nicht zugänglich.
          </EmptyState>
        ) : valid ? (
          <RoomChat room={room} />
        ) : (
          <EmptyState icon={<RoomEmblem room={{ hue: 40, glyph: '◇', category: 'lounge' }} size={44} />} title="Wähle einen Raum">
            Lounges sind Themenräume mit eigener Atmosphäre – auf derselben Chat-Engine wie Global.
          </EmptyState>
        )}
      </div>
    </div>
  );
}

function RoomList({ activeId }: { activeId?: string }) {
  const favorites = useApp((s) => s.favoritesRooms);
  const [tab, setTab] = useState<Tab>('lounges');
  const [proposeOpen, setProposeOpen] = useState(false);
  const all = useApp((s) => s.rooms);
  const rooms = useMemo(() => all.filter((r) => r.category !== 'global'), [all]);
  const shown = useMemo(() => {
    if (tab === 'favorites') return rooms.filter((r) => favorites.includes(r.id));
    return rooms.filter((r) => (tab === 'lounges' ? r.category === 'lounge' : r.category === 'topic'));
  }, [tab, rooms, favorites]);

  return (
    <section className="split-list" aria-label="Räume">
      <EclipseHeader
        className="ec-page"
        top={
          <>
            <h1 className="page-head__title ec-page__title">Räume</h1>
            {NoticeBell && <NoticeBell />}
            <IconButton label="Raum vorschlagen" icon={<Lightbulb size={21} strokeWidth={1.6} />} onClick={() => setProposeOpen(true)} />
          </>
        }
      />
      <div className="split-list__tabs">
        <EclipseSegmented<Tab>
          label="Raumtyp"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'lounges', label: 'Lounges' },
            { value: 'topics', label: 'Themen' },
            { value: 'favorites', label: 'Favoriten' },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={<Star size={22} />} title={tab === 'favorites' ? 'Noch keine Favoriten' : 'Hier gibt es noch keine Räume'}>
          {tab === 'favorites' ? 'Markiere Räume mit dem Stern, um sie hier schnell wiederzufinden.' : 'Schlage einen Raum vor, wenn dir ein Thema fehlt.'}
        </EmptyState>
      ) : (
        <ul className="room-list">
          {shown.map((r) => (
            <RoomItem key={r.id} room={r} active={r.id === activeId} favorite={favorites.includes(r.id)} />
          ))}
        </ul>
      )}
      <ProposeSheet open={proposeOpen} onClose={() => setProposeOpen(false)} />
    </section>
  );
}

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

function RoomItem({ room, active, favorite }: { room: Room; active: boolean; favorite: boolean }) {
  const closed = room.status !== 'active';
  const event = useApp((s) => s.events.find((e) => e.roomId === room.id));
  const online = useApp((s) => s.online[room.id]);
  return (
    <li className={`room-item ${active ? 'is-active' : ''} ${closed ? 'is-closed' : ''}`}>
      <button className="room-item__main" onClick={() => navigate(`/rooms/${room.id}`)} aria-current={active ? 'page' : undefined}>
        <RoomEmblem room={room} size={44} />
        <span className="room-item__text">
          <span className="room-item__name truncate">{room.name}</span>
          <span className="room-item__desc truncate">{room.description}</span>
          <span className="room-item__meta">
            {closed ? (
              <span className="room-item__closed">
                <Lock size={11} aria-hidden="true" /> Geschlossen · Archiv
              </span>
            ) : (
              <>
                {online !== undefined && (
                  <span>
                    <span className="num">{online}</span>&nbsp;online
                  </span>
                )}
                {room.joined === false && <span>Beitritt möglich</span>}
                {event && (
                  <span className="room-item__event">
                    · <span className="num">{timeFmt.format(event.startsAt)}</span> {event.title}
                  </span>
                )}
              </>
            )}
          </span>
        </span>
      </button>
      <button className={`room-item__fav ${favorite ? 'is-on' : ''}`} aria-pressed={favorite} aria-label={favorite ? `${room.name} aus Favoriten entfernen` : `${room.name} zu Favoriten`} onClick={() => toggleFavoriteRoom(room.id)}>
        <Star size={17} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </li>
  );
}

function RoomChat({ room }: { room: Room }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const slow = useApp((s) => slowModeFor(room.id, s));
  const favorite = useApp((s) => s.favoritesRooms.includes(room.id));
  const online = useApp((s) => s.online[room.id]);
  const blocked = useApp((s) => writeBlock(room.id, s));
  const banned = useApp((s) => s.bannedRooms.includes(room.id));
  const mayManage = useApp((s) => permit('room.update', { scope: { kind: 'room', id: room.id } }, s).allowed || permit('room.update.own', { scope: { kind: 'room', id: room.id }, ownerId: room.hostId }, s).allowed);
  const closed = room.status !== 'active';
  return (
    <>
      <ChatView
        channelId={room.id}
        kind="room"
        title={room.name}
        subtitle={<Subline channelId={room.id} presence={closed ? undefined : online} extra={closed ? 'Archivierter Raum' : undefined} />}
        emblem={<RoomEmblem room={room} size={38} />}
        onBack={() => navigate('/rooms')}
        onTitle={() => setInfoOpen(true)}
        titleLabel={`${room.name} – Rauminfo öffnen`}
        placeholder={`Nachricht in ${room.name}`}
        maxLength={room.policy.maxLength}
        slowModeSeconds={slow}
        composerDisabled={blocked}
        footer={
          !closed && !banned && room.joined === false ? (
            <div className="conv-gate">
              <p>Du liest mit. Tritt dem Raum bei, um mitzuschreiben.</p>
              <div className="conv-gate__actions">
                <Button variant="primary" onClick={() => void setMembership(room.id, true)}>
                  Raum beitreten
                </Button>
              </div>
            </div>
          ) : undefined
        }
        banner={room.announcement && !closed ? <div className="banner banner--accent">{room.announcement}</div> : undefined}
        actions={<IconButton label="Mehr zum Raum" icon={<MoreHorizontal size={19} />} onClick={() => setMenuOpen(true)} />}
      />
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={room.name} size="sm">
        <ul className="menu">
          <li>
            <button className="menu__item" aria-pressed={favorite} onClick={() => (toggleFavoriteRoom(room.id), setMenuOpen(false))}>
              <Star size={18} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} /> {favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
            </button>
          </li>
          <li>
            <button className="menu__item" onClick={() => (setMenuOpen(false), setInfoOpen(true))}>
              <Info size={18} aria-hidden="true" /> Rauminfo und Regeln
            </button>
          </li>
          {room.joined && RoomAdmin !== null && (
            <li>
              <button className="menu__item" onClick={() => (void setMembership(room.id, false), setMenuOpen(false))}>
                <LogOut size={18} aria-hidden="true" /> Raum verlassen
              </button>
            </li>
          )}
          {mayManage && RoomAdmin !== null && (
            <li>
              <button className="menu__item" onClick={() => (setMenuOpen(false), setAdminOpen(true))}>
                <Settings2 size={18} aria-hidden="true" /> Raum verwalten
              </button>
            </li>
          )}
        </ul>
      </Sheet>
      <RoomInfo room={room} open={infoOpen} onClose={() => setInfoOpen(false)} />
      {RoomAdmin !== null && adminOpen && (
        <Suspense fallback={null}>
          <RoomAdmin room={room} onClose={() => setAdminOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

function RoomInfo({ room, open, onClose }: { room: Room; open: boolean; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const slow = useApp((s) => slowModeFor(room.id, s));
  const host = room.hostId ? profiles[room.hostId] : undefined;
  return (
    <Sheet open={open} onClose={onClose} title={room.name} subtitle={room.description}>
      <dl className="facts">
        <div>
          <dt>Zugang</dt>
          <dd>Alle Mitglieder (18+)</dd>
        </div>
        <div>
          <dt>Inhalte</dt>
          <dd>Nur Text und Emojis</dd>
        </div>
        <div>
          <dt>Slow Mode</dt>
          <dd className="num">{slow ? `${slow} Sekunden` : 'Aus'}</dd>
        </div>
        {host && (
          <div>
            <dt>Host</dt>
            <dd>{host.nick}</dd>
          </div>
        )}
        <div>
          <dt>Status</dt>
          <dd>{room.status === 'active' ? 'Aktiv' : 'Geschlossen'}</dd>
        </div>
      </dl>
      {room.rules.length > 0 && (
        <>
          <h3 className="field-label">Raumregeln</h3>
          <ul className="rules-list">
            {room.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}
      <p className="hint">Die globalen Community-Regeln gelten in jedem Raum und können von Hosts nicht überschrieben werden.</p>
    </Sheet>
  );
}

function ProposeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = !busy && name.trim().length >= 3 && desc.trim().length >= 10;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Raum vorschlagen"
      subtitle="Vorschläge gehen privat an das Community-Team. Räume werden nicht automatisch veröffentlicht."
      initialFocus="input"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={async () => {
              setBusy(true);
              const done = await proposeRoom(name, desc);
              setBusy(false);
              if (!done) return;
              setName('');
              setDesc('');
              onClose();
            }}
          >
            Einreichen
          </Button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="z. B. Brettspielabend" />
      </label>
      <label className="field">
        <span className="field-label">Worum soll es gehen?</span>
        <textarea className="input input--area" value={desc} maxLength={280} onChange={(e) => setDesc(e.target.value)} placeholder="Kurz beschreiben, für wen der Raum gedacht ist." />
        <span className="hint num">{desc.length}/280</span>
      </label>
    </Sheet>
  );
}
