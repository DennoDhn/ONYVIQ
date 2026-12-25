import { useState, type ReactNode } from 'react';
import { CheckCircle2, ClipboardList, FlaskConical, Gauge, KeyRound, LogOut, RotateCcw, Trash2, XCircle } from 'lucide-react';
import type { Id, MessageImage, PublicProfile, Room } from '../../../domain/types';
import { canAssignRole, decide } from '../../../domain/permissions';
import { GLOBAL_ROOM_ID, hasCouncil, permit, roomById, toast, useApp } from '../../../state/core';
import { navigate } from '../../../app/router';
import { BUILD } from '../../../app/build';
import { Button, DemoTag, Section } from '../../../design/components/primitives';
import { audit, resetDemo, setRoomSlowMode, signOut } from '../actions';
import { SCENARIOS, useDemo } from '../state';
import { DemoStudio, useStudio } from './DemoStudio';
import { Welcome } from './Welcome';

/** Everything the interface shows only in the demo. Same names as `adapters/api/ui`. */

export const TEXT = {
  lead: 'Demo',
  simulated: 'simuliert',
  searchHint: 'Durchsucht den geladenen Verlauf dieses Chats (Demo).',
  searchLabel: 'Im geladenen Verlauf suchen',
  attachImage: 'Demo-Bild anhängen',
  imageAttached: 'Demo-Bild angehängt',
  reportPlaceholder: 'Bitte keine privaten Daten eingeben (Demo).',
  reportNote: 'In dieser Demo werden Meldungen nur lokal simuliert.',
  rulesNote: 'Demo-Fassung. Verbindliche Regeln, Impressum und Datenschutzerklärung folgen vor einem echten Betrieb.',
  pulse: 'Kompakter Überblick. Alle Werte sind simuliert.',
  eventsNote: 'Fiktive Beispiel-Veranstaltungen.',
  nickNote: '',
  noCases: 'Melde im Chat eine Nachricht, um hier einen Demo-Fall zu erzeugen.',
  auditNote: 'Lokales Demo-Protokoll in diesem Browser. Es ist nicht manipulationssicher und beweist nichts über einen echten Betrieb.',
  rightsNote: 'Im echten Betrieb prüft der Server jede Anfrage.',
};

const openStudio = () => useStudio.setState({ open: true });

export function Entry() {
  const phase = useApp((s) => s.phase);
  return phase === 'loading' ? null : <Welcome />;
}

export function TopBar() {
  const council = useApp(hasCouncil);
  return (
    <div className="demobar" role="region" aria-label="Hinweis">
      <span className="demobar__dot" aria-hidden="true" />
      <span className="demobar__text">
        <strong>Demo</strong>
        <span className="demobar__long"> · Fiktive Personen und Inhalte, keine echten Nutzer</span>
      </span>
      {council && (
        <button className="demobar__btn demobar__council" onClick={() => navigate('/council')}>
          Council
        </button>
      )}
      <button className="demobar__btn" onClick={openStudio}>
        Studio
      </button>
    </div>
  );
}

export const Extras = () => <DemoStudio />;
export const InstallNote = () => <p className="hint">Die App startet danach auch offline. Die Demo-Inhalte bleiben lokal.</p>;

export const RailExtra = () => (
  <button className="rail__studio" onClick={openStudio}>
    <FlaskConical size={16} aria-hidden="true" />
    <span>Demo Studio</span>
  </button>
);

export const extraMenu = (): { label: string; icon: ReactNode; onClick: () => void }[] => [{ label: 'Demo Studio', icon: <FlaskConical size={19} aria-hidden="true" />, onClick: openStudio }];

export const PersonNote = ({ profile }: { profile: PublicProfile }) => <DemoTag>{profile.portrait ? 'Fiktive Person · KI-generiertes Bild' : 'Fiktives Demo-Profil'}</DemoTag>;

const DEMO_IMAGES: MessageImage[] = [
  { src: 'demo/weser-sunset.svg', alt: 'Illustration: Sonnenuntergang über einem Fluss (fiktives Demo-Bild)', width: 1200, height: 800 },
  { src: 'demo/harbour-night.svg', alt: 'Illustration: Hafen bei Nacht mit Lichtern (fiktives Demo-Bild)', width: 1200, height: 800 },
  { src: 'demo/coffee-table.svg', alt: 'Illustration: Kaffeetasse auf einem Holztisch (fiktives Demo-Bild)', width: 1200, height: 900 },
];
export const ImagePicker = ({ onPick }: { channelId: Id; onPick: (img: MessageImage) => void; onClose: () => void }) => (
  <div className="image-pick" role="dialog" aria-label="Demo-Bild auswählen">
    <p className="image-pick__note">Nur fiktive, lokal mitgelieferte Demo-Bilder. Es wird nichts hochgeladen.</p>
    <div className="image-pick__grid">
      {DEMO_IMAGES.map((img) => (
        <button key={img.src} className="image-pick__item" onClick={() => onPick(img)}>
          <img src={img.src} alt={img.alt} />
        </button>
      ))}
    </div>
  </div>
);

/** Joining and managing rooms is part of the live build. */
export const RoomAdmin = null as null | ((p: { room: Room; onClose: () => void }) => ReactNode);

export const NotifyExtra = () => <p className="hint">In der Demo gibt es keine echten Push-Nachrichten. Die Schalter wirken auf Ton, Vibration und kurze Hinweise in der App.</p>;

export function AccountSection() {
  const [confirmReset, setConfirmReset] = useState(false);
  return (
        <Section title="Demo" id="sec-demo">
          <div className="row-wrap">
            <Button icon={<FlaskConical size={16} />} onClick={openStudio}>
              Demo Studio
            </Button>
            <Button
              icon={<LogOut size={16} />}
              onClick={() => {
                void signOut();
                navigate('/welcome');
              }}
            >
              Persona wechseln
            </Button>
            {confirmReset ? (
              <>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Abbrechen
                </Button>
                <Button
                  variant="danger"
                  icon={<Trash2 size={16} />}
                  onClick={() => {
                    resetDemo();
                    navigate('/welcome');
                    toast('Demo zurückgesetzt. Alle lokalen Daten wurden entfernt.', 'positive');
                  }}
                >
                  Wirklich zurücksetzen
                </Button>
              </>
            ) : (
              <Button variant="ghost" icon={<RotateCcw size={16} />} onClick={() => setConfirmReset(true)}>
                Demo zurücksetzen
              </Button>
            )}
          </div>
          <p className="hint num">
            Version {BUILD.version} · {BUILD.commit} · Gespeichert wird nur lokal in diesem Browser: Einstellungen, Favoriten, Demo-Profilwahl.
          </p>
        </Section>
  );
}

/* ----------------------------------------------------------------- council */

export const CouncilNote = () => <DemoTag>Simulation – keine echte Sicherheitsgrenze</DemoTag>;
export const councilTabs = () => [{ value: 'ops', label: 'Betrieb', on: true, render: () => <Ops /> }];

export function PolicyProbe() {
  const actor = useApp((s) => s.actor);
  const [results, setResults] = useState<{ label: string; allowed: boolean; reason: string }[]>([]);
  const probes: { label: string; run: () => { allowed: boolean; reason: string } }[] = [
    { label: 'Eigene Rolle auf „Administrator“ setzen', run: () => (actor ? canAssignRole(actor, actor.id, 'administrator', true) : { allowed: false, reason: '—' }) },
    { label: 'Artikel in Signal veröffentlichen', run: () => permit('article.publish') },
    { label: 'Feature Flags ändern', run: () => permit('flags.manage') },
    { label: 'Raum „Der Stammtisch“ bearbeiten (eigener Scope)', run: () => permit('room.update.own', { scope: { kind: 'room', id: 'r-stammtisch' }, ownerId: roomById('r-stammtisch')?.hostId }) },
    { label: 'Fremden Raum „Motor Lounge“ bearbeiten', run: () => permit('room.update', { scope: { kind: 'room', id: 'r-motor' } }) },
    { label: 'Account sperren', run: () => permit('user.suspend', { scope: { kind: 'case', id: 'probe' } }) },
    { label: 'Besondere Rolle ohne gesonderte Rollenprüfung nutzen', run: () => (actor ? decide({ ...actor, roleChecked: false }, 'report.read', { scope: { kind: 'case' } }) : { allowed: false, reason: '—' }) },
    { label: 'Eingeschränktes Konto: Nachricht senden', run: () => (actor ? decide({ ...actor, restricted: true }, 'message.send') : { allowed: false, reason: '—' }) },
  ];
  return (
    <>
      <h2 className="field-label">
        <KeyRound size={14} aria-hidden="true" /> Policy-Test mit deiner aktuellen Demo-Rolle
      </h2>
      <Button
        onClick={() => {
          const r = probes.map((p) => ({ label: p.label, ...p.run() }));
          setResults(r);
          for (const x of r)
            audit({ permission: 'policy.probe', scope: { kind: 'global' }, action: 'policy.probe', objectType: 'probe', objectId: x.label, outcome: x.allowed ? 'success' : 'denied', reason: x.reason });
        }}
      >
        Direkte Aufrufe testen
      </Button>
      {results.length > 0 && (
        <ul className="probe-list">
          {results.map((r) => (
            <li key={r.label} className={r.allowed ? 'is-allowed' : 'is-denied'}>
              {r.allowed ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
              <span>{r.label}</span>
              <span className="muted small">{r.allowed ? 'erlaubt' : `verweigert · ${r.reason}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Ops() {
  const gid = GLOBAL_ROOM_ID;
  const slow = useApp((s) => roomById(gid, s)?.policy.slowModeSeconds ?? 0);
  const demo = useDemo();
  const cases = useApp((s) => s.cases);
  const open = cases.filter((c) => c.status !== 'resolved').length;
  return (
    <>
      <div className="ops-grid">
        <div className="ops-card">
          <span className="ops-card__label caps">
            <ClipboardList size={13} /> Offene Meldungen
          </span>
          <span className="ops-card__value num">{open}</span>
          <span className="ops-card__note">Demo-Daten</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">Simulierte Anwesenheit</span>
          <span className="ops-card__value num">{(SCENARIOS[demo.scenario].presence + 1).toLocaleString('de-DE')}</span>
          <span className="ops-card__note">Illustrativ · keine echte Messung</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">
            <Gauge size={13} /> Verarbeitet (lokal gemessen)
          </span>
          <span className="ops-card__value num">{demo.metrics.processedPerSec} / s</span>
          <span className="ops-card__note num">Ø Batch {demo.metrics.avgBatchMs.toFixed(2)} ms · dieser Browser</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">Gerenderte Zeilen</span>
          <span className="ops-card__value num">{demo.metrics.renderedRows}</span>
          <span className="ops-card__note num">von {demo.metrics.totalHeld.toLocaleString('de-DE')} geladenen Nachrichten</span>
        </div>
      </div>
      <h2 className="field-label">Slow Mode im Global Chat</h2>
      <p className="hint">Kritische Eingriffe werden protokolliert. Wirkung: begrenzt die Schreibfrequenz für alle Mitglieder dieses Raums.</p>
      <div className="row-wrap">
        {[0, 5, 15, 30].map((s) => (
          <button key={s} className={`chip ${slow === s ? 'is-on' : ''}`} aria-pressed={slow === s} onClick={() => void setRoomSlowMode(gid, s)}>
            {s ? `${s} s` : 'Aus'}
          </button>
        ))}
      </div>
    </>
  );
}
