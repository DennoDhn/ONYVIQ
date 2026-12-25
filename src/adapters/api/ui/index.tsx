import { lazy, useEffect, useRef, type ReactNode } from 'react';
import { ImagePlus } from 'lucide-react';
import type { Id, MessageImage, PublicProfile } from '../../../domain/types';
import { useApp } from '../../../state/core';
import { navigate } from '../../../app/router';
import { Button } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { uploadImage } from '../actions';
import { useAccount } from '../state';
import { SanctionCard } from './parts';

/** Everything the interface shows only when it talks to a server. Same names as `adapters/demo/ui`. */
const account = () => import('./Account');
/** Loaded when shown: the entry only before signing in, the account inside the profile, room care only for hosts and the team. */
export const Entry = lazy(() => import('./Entry').then((m) => ({ default: m.Entry })));
export const AccountSection = lazy(() => account().then((m) => ({ default: m.AccountSection })));
export const NotifyExtra = lazy(() => account().then((m) => ({ default: m.NotifyExtra })));
export const RoomAdmin = lazy(() => import('./council').then((m) => ({ default: m.RoomAdmin })));

export const TEXT = {
  lead: undefined as string | undefined,
  simulated: '',
  searchHint: 'Durchsucht den gespeicherten Verlauf dieses Chats.',
  searchLabel: 'Im Verlauf suchen',
  attachImage: 'Bild anhängen',
  imageAttached: 'Bild angehängt',
  reportPlaceholder: 'Was sollte das Team wissen?',
  reportNote: '',
  rulesNote: 'Die Nutzungsbedingungen gelten zusätzlich.',
  pulse: 'Kompakter Überblick.',
  eventsNote: '',
  nickNote: ' Danach ist eine weitere Änderung erst nach 14 Tagen möglich.',
  noCases: 'Neue Meldungen erscheinen hier automatisch.',
  auditNote: 'Das Protokoll liegt auf dem Server. Einträge können in der App weder geändert noch gelöscht werden.',
  rightsNote: 'Der Server prüft jede Anfrage.',
};

const ENV: Record<string, string> = { alpha: 'Geschlossene Alpha', development: 'Entwicklung', test: 'Test' };

/** Says which stage this is; production shows nothing. Team members without a second factor are told what is missing. */
export function TopBar() {
  const env = useAccount((s) => ENV[s.env]);
  const mfa = useAccount((s) => s.account?.mfaNeeded);
  if (!env && !mfa) return null;
  return (
    <div className="demobar" role="region" aria-label="Hinweis">
      <span className="demobar__dot" aria-hidden="true" />
      <span className="demobar__text">
        <strong>{env ?? 'Team'}</strong>
      </span>
      {mfa && (
        <button className="demobar__btn" onClick={() => navigate('/profile')}>
          Zweiter Faktor fehlt
        </button>
      )}
    </div>
  );
}

/** New decisions about the own account are shown once, right away. */
export function Extras() {
  const fresh = useAccount((s) => s.account?.sanctions.filter((x) => (x.kind === 'warn' || x.kind === 'removal') && !x.appeal)[0]);
  if (!fresh) return null;
  return (
    <Sheet open onClose={() => {}} kind="dialog" size="sm" title="Nachricht vom Team" initialFocus="button">
      <SanctionCard s={fresh} />
    </Sheet>
  );
}

export const InstallNote = () => <p className="hint">Die App startet danach wie jede andere. Zum Lesen und Schreiben braucht sie eine Verbindung.</p>;
export const RailExtra = () => null;
export const PersonNote = (_p: { profile: PublicProfile }): ReactNode => null;
export const extraMenu = (): { label: string; icon: ReactNode; onClick: () => void }[] => [];

export function ImagePicker({ channelId, onPick, onClose }: { channelId: Id; onPick: (img: MessageImage) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const online = useApp((s) => s.link === 'online');
  useEffect(() => {
    const el = input.current;
    el?.addEventListener('cancel', onClose);
    return () => el?.removeEventListener('cancel', onClose);
  }, [onClose]);
  return (
    <div className="image-pick" role="dialog" aria-label="Bild auswählen">
      <p className="image-pick__note">Das Bild wird auf deinem Gerät verkleinert. Standort und Kameradaten werden entfernt.</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          const img = file && (await uploadImage(channelId.slice(3), file));
          if (img) onPick(img);
        }}
      />
      <Button icon={<ImagePlus size={16} />} disabled={!online} onClick={() => input.current?.click()}>
        Bild wählen
      </Button>
    </div>
  );
}
