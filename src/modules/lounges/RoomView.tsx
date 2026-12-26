import { Suspense, useEffect, useState } from 'react';
import { Check, ChevronLeft, Info, More, X } from '../../design/icons';
import { EyeOff, Lock, LogOut, Sliders, Star, Users } from '../../design/icons/more';
import type { Room, RoomNotify } from '../../domain/types';
import { kindOf, ROOM_KIND, roomScope } from '../../domain/rooms';
import { REQUIREMENT_LABEL } from '../../domain/trust';
import { permit, slowModeFor, useApp, writeBlock } from '../../state/store';
import { setMembership, toggleFavoriteRoom } from '#adapter/later';
import { inviteToRoom, removeFromRoom, requestRoom, roomMembers, setRoomNotify, type RoomMembers } from '#adapter/communities';
import { visited } from '../../state/recent';
import { navigate } from '../../app/router';
import { RoomAdmin } from '#adapter/ui';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, IconButton, Segmented } from '../../design/components/primitives';
import { ChatView } from '../global/ChatView';
import { RoomEmblem, Subline } from '../global/parts';

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' });
const home = (room: Room) => (room.areaId ? `/${room.areaId}` : '/rooms');

export function RoomView({ room }: { room: Room }) {
  useEffect(() => {
    if (!room.gate && !room.areaId) visited(room.id);
  }, [room.id, room.gate, room.areaId]);
  return room.gate ? <RoomGate room={room} /> : <RoomChat room={room} />;
}

/* -------------------------------------------------------------------- gate */

/** The door of a room that cannot be read yet: says why, and what leads in. */
function RoomGate({ room }: { room: Room }) {
  const gate = room.gate!;
  const kind = kindOf(room);
  const trust = useApp((s) => s.features.trust);
  const banned = useApp((s) => s.bannedRooms.includes(room.id));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const needsProof = gate.missing.length > 0;
  return (
    <div className="gate">
      <IconButton label="Zurück" icon={<ChevronLeft size={22} />} onClick={() => navigate(home(room))} className="chat-head__back gate__back" />
      <div className="gate__inner">
        <RoomEmblem room={room} size={64} />
        <h1 className="gate__title">{room.name}</h1>
        <p className="gate__text">{room.description}</p>
        <p className="gate__kind">
          <Lock size={14} aria-hidden="true" /> {ROOM_KIND[kind].label}. {ROOM_KIND[kind].hint}
        </p>
        {!!room.requires?.length && (
          <ul className="need-list" aria-label="Voraussetzungen">
            {room.requires.map((r) => (
              <li key={r} className={gate.missing.includes(r) ? '' : 'is-done'}>
                {gate.missing.includes(r) ? <X size={16} aria-label="fehlt" /> : <Check size={16} aria-label="erfüllt" />} {REQUIREMENT_LABEL[r]}
              </li>
            ))}
          </ul>
        )}
        {banned ? (
          <p className="banner">Du bist für diesen Raum gesperrt.</p>
        ) : room.status !== 'active' ? (
          <p className="banner">Dieser Raum ist geschlossen.</p>
        ) : needsProof ? (
          !trust && gate.missing.some((m) => m !== 'email') ? (
            <p className="banner">Für diesen Nachweis ist noch kein Verfahren eingerichtet. Bis dahin bleibt der Raum zu.</p>
          ) : (
            <Button variant="primary" onClick={() => navigate('/profile/zugang')}>
              Nachweise ansehen
            </Button>
          )
        ) : gate.request?.status === 'open' ? (
          <div className="banner banner--accent" role="status">
            <span>Deine Anfrage vom {dateFmt.format(gate.request.at)} wird geprüft. Du bekommst eine Mitteilung.</span>
          </div>
        ) : gate.request?.status === 'rejected' ? (
          <div className="gate__decision">
            <p>
              <strong>Deine Anfrage wurde abgelehnt.</strong> {gate.request.reason}
            </p>
            <Button onClick={() => navigate('/profile/zugang')}>Entscheidung und Beschwerde</Button>
          </div>
        ) : kind === 'protected' ? (
          <form
            className="gate__form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              await requestRoom(room.id, note);
              setBusy(false);
            }}
          >
            <label className="field">
              <span className="field-label">Ein paar Worte dazu (freiwillig)</span>
              <textarea className="input input--area" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              <span className="hint">Das liest nur, wer über den Zugang entscheidet. Bitte keine Gesundheitsdaten oder Ausweise.</span>
            </label>
            <Button variant="primary" block type="submit" disabled={busy}>
              Zugang anfragen
            </Button>
          </form>
        ) : (
          <p className="hint">Eine Einladung bekommst du von den Raumverantwortlichen.</p>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- chat */

function RoomChat({ room }: { room: Room }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const slow = useApp((s) => slowModeFor(room.id, s));
  const favorite = useApp((s) => s.favoritesRooms.includes(room.id));
  const online = useApp((s) => s.online[room.id]);
  const blocked = useApp((s) => writeBlock(room.id, s));
  const banned = useApp((s) => s.bannedRooms.includes(room.id));
  const res = { scope: roomScope(room), ownerId: room.hostId };
  const mayManage = useApp((s) => permit('room.update', { scope: { ...res.scope, sealed: undefined } }, s).allowed || permit('room.update.own', res, s).allowed);
  const mayMembers = useApp((s) => permit('room.members', res, s).allowed || permit('room.members.own', res, s).allowed);
  const closed = room.status !== 'active';
  const live = RoomAdmin !== null;
  const banner = room.opensAt && room.opensAt > Date.now() ? `Öffnet am ${dateFmt.format(room.opensAt)}` : room.closesAt && !closed ? `Raum auf Zeit, bis ${dateFmt.format(room.closesAt)}${room.announcement ? `. ${room.announcement}` : ''}` : room.announcement;
  return (
    <>
      <ChatView
        channelId={room.id}
        kind="room"
        title={room.name}
        subtitle={<Subline channelId={room.id} presence={closed ? undefined : online} extra={closed ? 'Archivierter Raum' : undefined} />}
        emblem={<RoomEmblem room={room} size={38} />}
        onBack={() => navigate(home(room))}
        onTitle={() => setInfoOpen(true)}
        titleLabel={`${room.name} – Rauminfo öffnen`}
        placeholder={room.self?.on ? `Als ${room.self.nick} schreiben` : `Nachricht in ${room.name}`}
        maxLength={room.policy.maxLength}
        slowModeSeconds={slow}
        composerDisabled={blocked}
        footer={
          room.settled === false ? (
            <div className="conv-gate">
              <p>Bevor du schreibst: Entscheide, unter welchem Namen du hier auftrittst.</p>
              <div className="conv-gate__actions">
                <Button variant="primary" onClick={() => navigate(home(room))}>
                  Einstellungen öffnen
                </Button>
              </div>
            </div>
          ) : !closed && !banned && room.joined === false ? (
            <div className="conv-gate">
              {room.consent ? (
                <>
                  <p>Zum Mitschreiben gelten diese Regeln:</p>
                  <ul className="rules-list conv-gate__rules">
                    {room.rules.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Du liest mit. Tritt dem Raum bei, um mitzuschreiben.</p>
              )}
              <div className="conv-gate__actions">
                <Button variant="primary" onClick={() => void setMembership(room.id, true, room.consent)}>
                  {room.consent ? 'Regeln akzeptieren und beitreten' : 'Raum beitreten'}
                </Button>
              </div>
            </div>
          ) : undefined
        }
        banner={banner && !closed ? <div className="banner banner--accent">{banner}</div> : undefined}
        actions={
          <>
            {room.areaId && <IconButton label="Schnell verlassen" icon={<EyeOff size={19} />} onClick={quickLeave} />}
            <IconButton label="Mehr zum Raum" icon={<More size={19} />} onClick={() => setMenuOpen(true)} />
          </>
        }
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
          {mayMembers && live && (
            <li>
              <button className="menu__item" onClick={() => (setMenuOpen(false), setMembersOpen(true))}>
                <Users size={18} aria-hidden="true" /> Mitglieder{room.kind === 'invite' || room.kind === 'private' || room.kind === 'protected' ? ' und Einladungen' : ''}
              </button>
            </li>
          )}
          {room.joined && live && (
            <li>
              <button className="menu__item" onClick={() => (void setMembership(room.id, false), setMenuOpen(false))}>
                <LogOut size={18} aria-hidden="true" /> Raum verlassen
              </button>
            </li>
          )}
          {mayManage && live && (
            <li>
              <button className="menu__item" onClick={() => (setMenuOpen(false), setAdminOpen(true))}>
                <Sliders size={18} aria-hidden="true" /> Raum verwalten
              </button>
            </li>
          )}
        </ul>
        {room.joined && (
          <div className="setting-block">
            <span className="field-label">Benachrichtigungen</span>
            <Segmented<RoomNotify>
              size="sm"
              label="Benachrichtigungen aus diesem Raum"
              value={room.notify ?? 'mentions'}
              onChange={(n) => void setRoomNotify(room.id, n)}
              options={[
                { value: 'all', label: 'Alles' },
                { value: 'mentions', label: 'Erwähnungen' },
                { value: 'none', label: 'Nichts' },
              ]}
            />
          </div>
        )}
      </Sheet>
      <RoomInfo room={room} open={infoOpen} onClose={() => setInfoOpen(false)} />
      {membersOpen && <MembersSheet room={room} onClose={() => setMembersOpen(false)} />}
      {RoomAdmin !== null && adminOpen && (
        <Suspense fallback={null}>
          <RoomAdmin room={room} onClose={() => setAdminOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Leaves the protected area at once, without a step back into it. */
export function quickLeave() {
  history.replaceState(null, '', '#/global');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function RoomInfo({ room, open, onClose }: { room: Room; open: boolean; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const slow = useApp((s) => slowModeFor(room.id, s));
  const host = room.hostId ? profiles[room.hostId] : undefined;
  const kind = ROOM_KIND[kindOf(room)];
  return (
    <Sheet open={open} onClose={onClose} title={room.name} subtitle={room.description}>
      <dl className="facts">
        <div>
          <dt>Zugang</dt>
          <dd>{kind.label}</dd>
        </div>
        {!!room.requires?.length && (
          <div>
            <dt>Voraussetzungen</dt>
            <dd>{room.requires.map((r) => REQUIREMENT_LABEL[r]).join(', ')}</dd>
          </div>
        )}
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
            <dt>Verantwortlich</dt>
            <dd>{host.nick}</dd>
          </div>
        )}
        {room.closesAt && (
          <div>
            <dt>Ende</dt>
            <dd>{dateFmt.format(room.closesAt)}</dd>
          </div>
        )}
        <div>
          <dt>Status</dt>
          <dd>{room.status === 'active' ? 'Aktiv' : 'Geschlossen'}</dd>
        </div>
      </dl>
      <p className="hint">{kind.hint}</p>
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
      <p className="hint">Die globalen Community-Regeln gelten in jedem Raum und können von Verantwortlichen nicht überschrieben werden.</p>
    </Sheet>
  );
}

/* ----------------------------------------------------------------- members */

function MembersSheet({ room, onClose }: { room: Room; onClose: () => void }) {
  const [data, setData] = useState<RoomMembers | undefined>();
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const profiles = useApp((s) => s.profiles);
  const meId = useApp((s) => s.me?.id);
  const load = () => roomMembers(room.id).then(setData);
  useEffect(() => {
    void roomMembers(room.id).then(setData);
  }, [room.id]);
  return (
    <Sheet open onClose={onClose} title="Mitglieder" subtitle={room.name}>
      {data?.clearance && !room.areaId && (
        <form
          className="row-wrap"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            if (await inviteToRoom(room.id, nick)) setNick('');
            await load();
            setBusy(false);
          }}
        >
          <input className="input input--sm" value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)} placeholder="Nickname" aria-label="Nickname der Person" />
          <Button type="submit" variant="primary" disabled={busy || nick.trim().length < 3}>
            Einladen
          </Button>
        </form>
      )}
      {!data ? (
        <p className="hint" role="status">
          Wird geladen …
        </p>
      ) : !data.members.length ? (
        <p className="hint">Noch niemand.</p>
      ) : (
        <ul className="blocklist">
          {data.members.map((m) => (
            <li key={m.userId}>
              <span className="facts__person truncate">
                <Avatar profile={profiles[m.userId]} size={26} plain /> {m.userId === meId ? 'Du' : (profiles[m.userId]?.nick ?? 'Unbekannt')}
                {!m.joined && <small className="hint">· eingeladen</small>}
                {m.until && <small className="hint num">· bis {dateFmt.format(m.until)}</small>}
              </span>
              {m.userId !== meId && (
                <Button size="sm" variant="ghost" onClick={() => (setRemoving(m.userId), setReason(''))}>
                  Entfernen
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <form
          className="reg-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const done = await removeFromRoom(room.id, removing, reason.trim());
            setBusy(false);
            if (done) setRemoving(null);
            await load();
          }}
        >
          <label className="field">
            <span className="field-label">Warum soll {profiles[removing]?.nick ?? 'die Person'} den Raum verlassen?</span>
            <textarea className="input input--area" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            <span className="hint">Die Person sieht deine Begründung und kann sich beschweren.</span>
          </label>
          <div className="row-end">
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Abbrechen
            </Button>
            <Button variant="danger" type="submit" disabled={busy || reason.trim().length < 8}>
              Entfernen
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
