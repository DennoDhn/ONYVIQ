import { useState, type ComponentType, type ReactNode } from 'react';
import { Refresh } from '../../../design/icons';
import { Flask, LogOut, Trash } from '../../../design/icons/more';
import type { Id, MessageImage, PublicProfile, Room } from '../../../domain/types';
import { hasCouncil, toast, useApp } from '../../../state/core';
import { navigate } from '../../../app/router';
import { BUILD } from '../../../app/build';
import { Button, DemoTag, Section } from '../../../design/components/primitives';
import { resetDemo, signOut } from '../actions';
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

export const RailExtra = () => (
  <button className="rail__studio" onClick={openStudio}>
    <Flask size={16} aria-hidden="true" />
    <span>Demo Studio</span>
  </button>
);

export const extraMenu = (): { label: string; icon: ReactNode; onClick: () => void }[] => [{ label: 'Demo Studio', icon: <Flask size={19} aria-hidden="true" />, onClick: openStudio }];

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

/** Notices, games and the basis of a rank need a server. */
export const SCREENS: Record<string, ComponentType<{ detail?: string }>> = {};
export const NoticeBell = null as null | ((p: { rail?: boolean; active?: boolean }) => ReactNode);
/** Protected areas and checks of age or identity exist only with a server. */
export const AreaEntry = null as null | (() => ReactNode);
export const MoreSection = null as null | (() => ReactNode);
export const RankBasis = null as null | (() => ReactNode);
export const Games = null as null | ((p: { conversationId: Id; open: boolean; onOpen: () => void; onClose: () => void }) => ReactNode);

export const BotFeedback = null as null | ((p: { what: 'ticket' | 'moderation' | 'idea' | 'bug' | 'mine'; onDone: () => void; onLeave: (path: string) => void }) => ReactNode);

export const NotifyExtra = () => <p className="hint">In der Demo gibt es keine echten Push-Nachrichten. Die Schalter wirken auf Ton, Vibration und kurze Hinweise in der App.</p>;

export function useNeedsMfa() { return false; }

export function AccountSection() {
  const [confirmReset, setConfirmReset] = useState(false);
  return (
        <Section title="Demo" id="sec-demo">
          <div className="row-wrap">
            <Button icon={<Flask size={16} />} onClick={openStudio}>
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
                  icon={<Trash size={16} />}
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
              <Button variant="ghost" icon={<Refresh size={16} />} onClick={() => setConfirmReset(true)}>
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
