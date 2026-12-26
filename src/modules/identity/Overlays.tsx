import { Suspense, lazy, useEffect, useState } from 'react';
import { AwardGlyph } from '../../design/icons/awards';
import { EventsIcon, PrivateChat } from '../../design/icons';
import { BellRing, ExternalLink, Flag, ShieldBan, VolumeX } from '../../design/icons/more';
import { RANK_META } from '../../domain/reputation';
import { roomById, toggleMute, useApp, useMe, GLOBAL_ROOM_ID } from '../../state/store';
import { requestContact, toggleBlock, toggleReminder, loadProfile } from '#adapter/later';
import { ui, useUi } from '../../state/ui';
import { navigate } from '../../app/router';
import { PersonNote, TEXT } from '#adapter/ui';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, PresenceLabel, RankMark, TeamBadge, TitleTag } from '../../design/components/primitives';
import { CommunityRules } from './CommunityRules';
import { INTEREST_LABEL } from './labels';
import { RoomEmblem } from '../global/parts';

const ReportFlow = lazy(() => import('../modbot/Report').then(async (m) => (await import('../modbot/modbot.css'), { default: m.ReportFlow })));

export function GlobalOverlays() {
  return (
    <>
      <ProfileSheet />
      <ReportDialog />
      <LinkDialog />
      <RulesSheet />
      <PulseSheet />
    </>
  );
}

/* ------------------------------------------------------------ profile card */

function ProfileSheet() {
  const id = useUi((s) => s.profileId);
  const profile = useApp((s) => (id ? s.profiles[id] : undefined));
  const me = useMe();
  const plain = useApp((s) => s.prefs.reduceOthersCosmetics);
  const blocked = useApp((s) => (id ? s.blocked.includes(id) : false));
  const muted = useApp((s) => (id ? s.muted.includes(id) : false));
  const conv = useApp((s) => (id ? Object.values(s.conversations).find((c) => c.peerId === id) : undefined));
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const missing = !!id && !profile;
  useEffect(() => {
    if (id && missing) void loadProfile(id);
  }, [id, missing]);
  if (!id) return null;
  const self = id === me?.id;
  const close = () => {
    ui.closeProfile();
    setAsking(false);
    setNote('');
  };
  if (!profile || !me) {
    return (
      <Sheet open onClose={close} title="Profil nicht verfügbar" size="sm">
        <p className="hint">Dieses Profil ist nicht sichtbar.</p>
      </Sheet>
    );
  }
  if (profile.alias) {
    return (
      <Sheet open onClose={close} title={profile.nick} subtitle="Pseudonym in einem geschützten Bereich" size="sm">
        <p className="hint">Hinter diesem Namen steht ein Mitglied des Bereichs. Profil und Kontakt bleiben verborgen. Zum Melden tippe auf den Beitrag selbst; das zuständige Team kann ihn zuordnen.</p>
        <Button block variant="ghost" icon={<VolumeX size={16} />} onClick={() => (void toggleMute(profile.id), close())}>
          {muted ? 'Wieder einblenden' : 'Vorerst ausblenden'}
        </Button>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={close} title={<span className="sr-only">Profil von {profile.nick}</span>} size="sm" className="profile-sheet">
      <div className="profile-card">
        {!plain && profile.look?.sheet ? <div className="sheet-look" data-sheet={profile.look.sheet} aria-hidden="true" /> : <div className="profile-card__halo" aria-hidden="true" style={{ ['--hue' as string]: profile.hue }} />}
        <Avatar profile={profile} size={88} presence={profile.presence} plain={plain && !self} live />
        <h2 className={`profile-card__nick ${plain ? '' : 'has-tint'}`} data-tint={profile.look?.tint}>{profile.nick}</h2>
        <div className="profile-card__badges">
          {profile.teamBadge && <TeamBadge kind={profile.teamBadge} />}
          {profile.rank && <RankMark rank={profile.rank} withLabel />}
          <TitleTag of={profile} />
        </div>
        {profile.level && (
          <span className="level-mark num">
            Level <b>{profile.level}</b>
          </span>
        )}
        {profile.badges && profile.badges.length > 0 && (
          <ul className="badges" aria-label="Abzeichen">
            {profile.badges.map((b) => (
              <li key={b.id}>
                <AwardGlyph glyph={b.glyph} size={18} /> {b.name}
              </li>
            ))}
          </ul>
        )}
        <PresenceLabel state={profile.presence} />
        {profile.bio && <p className="profile-card__bio">{profile.bio}</p>}
        {profile.interestsVisible && profile.interests.length > 0 && (
          <div className="profile-card__interests" aria-label="Interessen">
            {profile.interests.map((i) => (
              <span key={i} className="interest">
                {INTEREST_LABEL[i]}
              </span>
            ))}
          </div>
        )}
        {profile.rank && <p className="profile-card__rank-note">{RANK_META[profile.rank].description}</p>}
        <PersonNote profile={profile} />
      </div>

      {!self && (
        <div className="profile-actions">
          {!blocked && (
            <>
              {conv && (conv.state === 'accepted' || conv.state === 'pending') ? (
                <Button
                  variant="primary"
                  block
                  icon={<PrivateChat size={17} />}
                  onClick={() => {
                    navigate(`/private/${conv.id}`);
                    close();
                  }}
                >
                  {conv.state === 'accepted' ? 'Nachricht schreiben' : 'Zum Gespräch'}
                </Button>
              ) : asking ? (
                <div className="request-form">
                  <label className="field">
                    <span className="field-label">Kurze Nachricht zur Anfrage (optional)</span>
                    <textarea className="input input--area" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Hallo! Ich fand deinen Beitrag spannend …" data-autofocus />
                  </label>
                  <div className="row-end">
                    <Button variant="ghost" onClick={() => setAsking(false)}>
                      Abbrechen
                    </Button>
                    <Button
                      variant="primary"
                      onClick={async () => {
                        const cid = await requestContact(profile.id, note);
                        if (cid) {
                          navigate(`/private/${cid}`);
                          close();
                        }
                      }}
                    >
                      Anfrage senden
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="primary" block icon={<PrivateChat size={17} />} onClick={() => setAsking(true)}>
                  Nachrichtenanfrage senden
                </Button>
              )}
            </>
          )}
          <div className="profile-actions__row">
            <Button variant="ghost" icon={<VolumeX size={16} />} onClick={() => toggleMute(profile.id)}>
              {muted ? 'Stumm aufheben' : 'Stummschalten'}
            </Button>
            <Button variant="ghost" icon={<ShieldBan size={16} />} onClick={() => toggleBlock(profile.id)}>
              {blocked ? 'Freigeben' : 'Blockieren'}
            </Button>
            <Button
              variant="ghost"
              className="btn--danger-text"
              icon={<Flag size={16} />}
              onClick={() => {
                ui.closeProfile();
                ui.openReport({ subjectId: profile.id });
              }}
            >
              Melden
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ report */

/** ModBOT takes over when it is there. Reporting never depends on it. */
function ReportDialog() {
  const target = useUi((s) => s.report);
  const modbot = useApp((s) => s.features.modbot);
  if (!target || modbot) return null;
  return (
    <Sheet open onClose={ui.closeReport} size="sm" title="Melden" subtitle="Vertraulich. Ein Mensch aus dem Team prüft es.">
      <Suspense fallback={null}>
        <ReportFlow target={target} onClose={ui.closeReport} />
      </Suspense>
    </Sheet>
  );
}

/* --------------------------------------------------------------- external link */

function LinkDialog() {
  const href = useUi((s) => s.link);
  if (!href) return null;
  let host = href;
  try {
    host = new URL(href).host;
  } catch {
    /* keep raw */
  }
  return (
    <Sheet
      open
      onClose={() => ui.openLink(null)}
      kind="dialog"
      size="sm"
      title="Externen Link öffnen?"
      subtitle="Links werden ohne Vorschau angezeigt. Öffne nur Seiten, denen du vertraust."
      footer={
        <>
          <Button variant="ghost" onClick={() => ui.openLink(null)}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            icon={<ExternalLink size={16} />}
            onClick={() => {
              window.open(href, '_blank', 'noopener,noreferrer');
              ui.openLink(null);
            }}
          >
            Öffnen
          </Button>
        </>
      }
    >
      <p className="link-preview">
        <strong>{host}</strong>
        <span className="truncate">{href}</span>
      </p>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- rules */

function RulesSheet() {
  const open = useUi((s) => s.rules);
  return (
    <Sheet open={open} onClose={() => ui.setRules(false)} title="Community-Regeln" subtitle="Kurz, klar und für alle gleich.">
      <CommunityRules />
      <p className="hint">{TEXT.rulesNote}</p>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- pulse */

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

function PulseSheet() {
  const open = useUi((s) => s.pulse);
  const favorites = useApp((s) => s.favoritesRooms);
  const online = useApp((s) => s.online);
  const rooms = useApp((s) => s.rooms);
  const reminders = useApp((s) => s.reminders);
  const gid = GLOBAL_ROOM_ID;
  const favRooms = favorites.map((id) => rooms.find((r) => r.id === id)).filter((r) => r && r.status === 'active');
  const events = useApp((s) => s.events);
  const count = (id: string) => (online[id] === undefined ? '' : `${online[id].toLocaleString('de-DE')} online`);
  const global = rooms.find((r) => r.id === gid);
  if (!global) return null;
  return (
    <Sheet open={open} onClose={() => ui.setPulse(false)} title="Pulse" subtitle={TEXT.pulse}>
      <h3 className="field-label">Aktivität</h3>
      <ul className="pulse-list">
        <li className="pulse-row">
          <RoomEmblem room={global} size={32} />
          <span className="pulse-row__name">Global</span>
          <span className="pulse-row__value num">{count(gid)}</span>
        </li>
        {favRooms.map((r) => (
          <li key={r!.id}>
            <button
              className="pulse-row pulse-row--btn"
              onClick={() => {
                navigate(`/rooms/${r!.id}`);
                ui.setPulse(false);
              }}
            >
              <RoomEmblem room={r!} size={32} />
              <span className="pulse-row__name">{r!.name}</span>
              <span className="pulse-row__value num">{count(r!.id)}</span>
            </button>
          </li>
        ))}
      </ul>
      {favRooms.length === 0 && <p className="hint">Favorisiere Räume, um sie hier zu sehen.</p>}
      {events.length > 0 && <>
      <div className="divider" />
      <h3 className="field-label">
        <EventsIcon size={14} aria-hidden="true" /> Community-Veranstaltungen
      </h3>
      <ul className="event-list">
        {events.map((e) => {
          const on = reminders.includes(e.id);
          return (
            <li key={e.id} className="event">
              <div className="event__when num">{timeFmt.format(e.startsAt)}</div>
              <div className="event__title">{e.title}</div>
              <div className="event__desc">{e.description}</div>
              <div className="event__meta">
                {roomById(e.roomId)?.name} · Host {e.hostNick}
              </div>
              <Button size="sm" variant={on ? 'secondary' : 'ghost'} icon={<BellRing size={14} />} onClick={() => toggleReminder(e.id)} aria-pressed={on}>
                {on ? 'Erinnerung aktiv' : 'Erinnern'}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="hint">{TEXT.eventsNote}</p>
      </>}
    </Sheet>
  );
}
