import { useState } from 'react';
import { BellRing, CalendarDays, ExternalLink, Flag, MessageCircle, ShieldBan, VolumeX } from 'lucide-react';
import type { ReportCategory } from '../../domain/types';
import { REPORT_CATEGORIES } from '../../domain/types';
import { RANK_META } from '../../domain/reputation';
import {
  SCENARIOS,
  bandOf,
  report,
  requestContact,
  roomById,
  toggleBlock,
  toggleMute,
  toggleReminder,
  useApp,
  usePersona,
} from '../../state/store';
import { ui, useUi } from '../../state/ui';
import { navigate } from '../../app/router';
import { EVENTS, eventStart, globalRoomId } from '../../adapters/demo/seed';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, DemoTag, PresenceLabel, RankMark, TeamBadge, TitleTag } from '../../design/components/primitives';
import { INTEREST_LABEL } from './labels';
import { RoomEmblem } from '../global/parts';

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
  const persona = usePersona();
  const blocked = useApp((s) => (id ? s.blocked.includes(id) : false));
  const muted = useApp((s) => (id ? s.muted.includes(id) : false));
  const conv = useApp((s) => (id ? Object.values(s.conversations).find((c) => c.peerId === id) : undefined));
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  if (!id) return null;
  const close = () => {
    ui.closeProfile();
    setAsking(false);
    setNote('');
  };
  // Age-band isolation: profiles of another band are never shown.
  if (!profile || !persona || profile.band !== persona.band) {
    return (
      <Sheet open onClose={close} title="Profil nicht verfügbar" size="sm">
        <p className="hint">Dieses Profil ist in deinem Bereich nicht sichtbar.</p>
      </Sheet>
    );
  }
  const self = profile.id === persona.id;
  const adult = persona.band === 'adult';
  return (
    <Sheet open onClose={close} title={<span className="sr-only">Profil von {profile.nick}</span>} size="sm" className="profile-sheet">
      <div className="profile-card">
        <div className="profile-card__halo" aria-hidden="true" style={{ ['--hue' as string]: profile.hue }} />
        <Avatar profile={profile} size={88} presence={profile.presence} live />
        <h2 className="profile-card__nick">{profile.nick}</h2>
        <div className="profile-card__badges">
          {profile.teamBadge && <TeamBadge kind={profile.teamBadge} />}
          {profile.rank && <RankMark rank={profile.rank} withLabel />}
          {profile.title && <TitleTag title={profile.title} />}
        </div>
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
        <DemoTag>Fiktives Demo-Profil</DemoTag>
      </div>

      {!self && (
        <div className="profile-actions">
          {adult && !blocked && (
            <>
              {conv ? (
                <Button
                  variant="primary"
                  block
                  icon={<MessageCircle size={17} />}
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
                      onClick={() => {
                        const cid = requestContact(profile.id, note);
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
                <Button variant="primary" block icon={<MessageCircle size={17} />} onClick={() => setAsking(true)}>
                  Nachrichtenanfrage senden
                </Button>
              )}
            </>
          )}
          {!adult && <p className="hint">Private Nachrichten sind im Jugendbereich deaktiviert.</p>}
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

function ReportDialog() {
  const target = useUi((s) => s.report);
  const subject = useApp((s) => (target ? s.profiles[target.subjectId] : undefined));
  const isBlocked = useApp((s) => (target ? s.blocked.includes(target.subjectId) : false));
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  if (!target) return null;
  const close = () => {
    ui.closeReport();
    setCategory(null);
    setNote('');
    setAlsoBlock(true);
  };
  return (
    <Sheet
      open
      onClose={close}
      kind="dialog"
      size="sm"
      title={`${subject?.nick ?? 'Person'} melden`}
      subtitle={target.messageId ? 'Die gemeldete Nachricht wird dem Team als Kontext übermittelt – nicht dein ganzer Verlauf.' : 'Das Team sieht nur den notwendigen Kontext.'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            disabled={!category}
            onClick={() => {
              if (!category) return;
              report({ category, subjectId: target.subjectId, messageId: target.messageId, channelId: target.channelId, note });
              if (alsoBlock && !isBlocked) toggleBlock(target.subjectId);
              close();
            }}
          >
            Meldung senden
          </Button>
        </>
      }
    >
      <fieldset className="radio-list">
        <legend className="field-label">Was ist passiert?</legend>
        {REPORT_CATEGORIES.map((c) => (
          <label key={c.id} className={`radio ${category === c.id ? 'is-on' : ''}`}>
            <input type="radio" name="report-cat" value={c.id} checked={category === c.id} onChange={() => setCategory(c.id)} />
            <span>{c.label}</span>
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span className="field-label">Ergänzung (optional)</span>
        <textarea className="input input--area" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Bitte keine privaten Daten eingeben (Demo)." />
      </label>
      {!isBlocked && (
        <label className="check">
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} />
          <span>Diese Person zusätzlich blockieren</span>
        </label>
      )}
      <p className="hint">Bei akuter Gefahr wende dich bitte sofort an den Notruf 110 oder 112. In dieser Demo werden Meldungen nur lokal simuliert.</p>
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
  const band = useApp(bandOf);
  return (
    <Sheet open={open} onClose={() => ui.setRules(false)} title="Community-Regeln" subtitle="Kurz, klar und für alle gleich.">
      <ol className="rules">
        <li>
          <strong>Respekt zuerst.</strong> Keine Beleidigungen, keine Belästigung, keine Hetze.
        </li>
        <li>
          <strong>Privates bleibt privat.</strong> Keine Telefonnummern, Adressen oder Daten anderer öffentlich teilen.
        </li>
        <li>
          <strong>Ein Nein ist ein Nein.</strong> Interessen oder Status sind keine Einladung. Abgelehnte Anfragen nicht wiederholen.
        </li>
        <li>
          <strong>Nur Text im Global Chat.</strong> Keine Bilder, Dateien, Sprach- oder Videonachrichten in öffentlichen Räumen.
        </li>
        <li>
          <strong>Kein Spam.</strong> Keine Werbung, Kettenbriefe, Spendenaufrufe oder Massen-Erwähnungen.
        </li>
        <li>
          <strong>Melden hilft.</strong> Melden und Blockieren gehen immer – auch gleichzeitig.
        </li>
        {band === 'youth' && (
          <li>
            <strong>Für 14- bis 17-Jährige:</strong> Triff dich nicht mit Unbekannten und gib keine Kontaktdaten weiter. Wenn dir etwas komisch vorkommt, melde es und sprich mit einer Vertrauensperson.
          </li>
        )}
      </ol>
      <p className="hint">Demo-Fassung. Verbindliche Regeln, Impressum und Datenschutzerklärung folgen vor einem echten Betrieb.</p>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- pulse */

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

function PulseSheet() {
  const open = useUi((s) => s.pulse);
  const band = useApp(bandOf);
  const favorites = useApp((s) => s.favoritesRooms);
  const scenario = useApp((s) => s.demo.scenario);
  const reminders = useApp((s) => s.reminders);
  const gid = globalRoomId(band);
  const favRooms = favorites.map((id) => roomById(id)).filter((r) => r && r.policy.band === band && r.status === 'active');
  const events = EVENTS.filter((e) => e.band === band);
  return (
    <Sheet open={open} onClose={() => ui.setPulse(false)} title="Pulse" subtitle="Kompakter Überblick. Alle Werte sind simuliert.">
      <h3 className="field-label">Aktivität</h3>
      <ul className="pulse-list">
        <li className="pulse-row">
          <RoomEmblem room={roomById(gid)!} size={32} />
          <span className="pulse-row__name">Global</span>
          <span className="pulse-row__value num">{(SCENARIOS[scenario].presence + 1).toLocaleString('de-DE')} online</span>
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
              <span className="pulse-row__value num">{r!.simulatedPresence} online</span>
            </button>
          </li>
        ))}
      </ul>
      {favRooms.length === 0 && <p className="hint">Favorisiere Räume, um sie hier zu sehen.</p>}
      <div className="divider" />
      <h3 className="field-label">
        <CalendarDays size={14} aria-hidden="true" /> Community-Veranstaltungen
      </h3>
      <ul className="event-list">
        {events.map((e) => {
          const on = reminders.includes(e.id);
          return (
            <li key={e.id} className="event">
              <div className="event__when num">{timeFmt.format(eventStart(e))}</div>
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
      <p className="hint">Fiktive Beispiele. Signal (regionale Redaktion) und Places folgen in späteren Ausbaustufen.</p>
    </Sheet>
  );
}
