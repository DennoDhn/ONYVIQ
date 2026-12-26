import { Suspense, lazy, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { Bell, ChevronRight, ImagePlus, SafeZoneIcon } from '../../../design/icons';
import type { Id, MessageImage, PublicProfile } from '../../../domain/types';
import { useApp } from '../../../state/core';
import { useUi } from '../../../state/ui';
import { navigate, useRoute } from '../../../app/router';
import { Button, IconButton } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt } from '../actions';
import { useAccount } from '../state';

/** Everything the interface shows only when it talks to a server. Same names as `adapters/demo/ui`. */
const account = () => import('./Account');
/** Loaded when shown: the entry only before signing in, the account inside the profile, room care only for hosts and the team. */
export const Entry = lazy(() => import('./Entry').then((m) => ({ default: m.Entry })));
export const AccountSection = lazy(() => account().then((m) => ({ default: m.AccountSection })));
export const MoreSection = lazy(() => account().then((m) => ({ default: m.MoreSection })));
export const NotifyExtra = lazy(() => account().then((m) => ({ default: m.NotifyExtra })));
export const RoomAdmin = lazy(() => import('./councilRooms').then((m) => ({ default: m.RoomAdmin })));

export const Games = lazy(() => import('./Games').then((m) => ({ default: m.Games })));
export const BotFeedback = lazy(() => import('./BotFeedback').then((m) => ({ default: m.BotFeedback })));
const SanctionCard = lazy(() => import('./parts').then((m) => ({ default: m.SanctionCard })));
const TermsSheet = lazy(() => import('./Welcome').then((m) => ({ default: m.TermsSheet })));
const OnboardingSheet = lazy(() => import('./Onboarding').then((m) => ({ default: m.OnboardingSheet })));
/** Screens that exist only with a server. */
export const SCREENS: Record<string, ComponentType<{ detail?: string }>> = {
  notices: lazy(() => import('./Notices').then((m) => ({ default: m.NoticesScreen }))),
  access: lazy(() => import('./Access').then((m) => ({ default: m.AccessScreen }))),
  'safe-zone': lazy(() => import('./SafeZone').then((m) => ({ default: m.SafeZoneScreen }))),
  support: lazy(() => import('./Support').then((m) => ({ default: m.SupportScreen }))),
  wishes: lazy(() => import('./Wishes').then((m) => ({ default: m.WishesScreen }))),
  newsletter: lazy(() => import('./Newsletter').then((m) => ({ default: m.NewsletterScreen }))),
  mein: lazy(() => import('./Mein').then((m) => ({ default: m.MeinScreen }))),
  fortschritt: lazy(() => import('./Fortschritt').then((m) => ({ default: m.FortschrittScreen }))),
  verkehr: lazy(() => import('./Verkehr').then((m) => ({ default: m.VerkehrScreen }))),
  termine: lazy(() => import('./Termine').then((m) => ({ default: m.TermineScreen }))),
  markt: lazy(() => import('./Markt').then((m) => ({ default: m.MarktScreen }))),
  signal: lazy(() => import('./Signal').then((m) => ({ default: m.SignalScreen }))),
};

/** Way into a protected area. Only there while one is open. */
export function AreaEntry() {
  const area = useAccount((s) => s.areas[0]);
  if (!area) return null;
  return (
    <button className="area-entry" onClick={() => navigate(`/${area.id}`)}>
      <SafeZoneIcon size={22} strokeWidth={1.6} aria-hidden="true" />
      <span>
        <strong>{area.name}</strong>
        <small>{area.state === 'member' ? 'Du gehörst dazu' : area.state === 'pending' ? 'Dein Antrag wird geprüft' : 'Eigener Bereich mit persönlicher Aufnahme'}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

/** How to the notices: a bell with the number of new ones. */
export function NoticeBell({ rail, active }: { rail?: boolean; active?: boolean }) {
  const n = useApp((s) => s.notices);
  const label = n ? `Mitteilungen, ${n} neu` : 'Mitteilungen';
  const go = () => navigate('/notices');
  if (!rail) return <IconButton className="bell" label={label} icon={<Bell size={21} strokeWidth={1.6} />} badge={n} onClick={go} />;
  return (
    <li>
      <button className={`rail__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} aria-label={label} onClick={go}>
        <Bell size={19} aria-hidden="true" />
        <span>Mitteilungen</span>
        {n > 0 && <span className="rail__badge num">{n > 99 ? '99+' : n}</span>}
      </button>
    </li>
  );
}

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
export function useNeedsMfa() {
  return useAccount((s) => !!s.account?.mfaNeeded);
}

export function TopBar() {
  const stage = useAccount((s) => ENV[s.env]);
  const mode = useApp((s) => s.features.launch?.mode);
  // The first stage has a name of its own; afterwards the team still sees that the public page is running ahead.
  const env = stage === ENV.alpha && mode && mode !== 'alpha' ? (mode === 'open' ? undefined : 'Pre-Release') : stage;
  const mfa = useAccount((s) => s.account?.mfaNeeded);
  if (!env && !mfa) return null;
  return (
    <div className="demobar" role="region" aria-label="Hinweis">
      <span className="demobar__dot" aria-hidden="true" />
      <span className="demobar__text">
        <strong>{env ?? 'Team'}</strong>
      </span>
      {mfa && (
        <button className="demobar__btn" onClick={() => navigate('/profile/mfa')}>
          Zweiter Faktor fehlt
        </button>
      )}
    </div>
  );
}

/** New decisions about the own account are shown once, right away. */
export function Extras() {
  const fresh = useAccount((s) => s.account?.sanctions.filter((x) => (x.kind === 'warn' || x.kind === 'removal') && !x.appeal)[0]);
  const welcome = useAccount((s) => s.account?.welcome);
  const again = useUi((s) => s.onboarding);
  const termsDue = useAccount((s) => s.account?.termsDue);
  // Own data stays reachable without agreeing: the profile holds export and deletion.
  const inProfile = useRoute().parts[0] === 'profile';
  if (termsDue && inProfile) return null;
  if (!fresh)
    return termsDue || welcome || again ? (
      <Suspense fallback={null}>
        {termsDue ? <TermsSheet /> : <OnboardingSheet />}
      </Suspense>
    ) : null;
  return (
    <Sheet open onClose={() => {}} kind="dialog" size="sm" title="Nachricht vom Team" initialFocus="button">
      <Suspense fallback={null}>
        <SanctionCard s={fresh} />
      </Suspense>
    </Sheet>
  );
}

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
          const img = file && (await attempt(async () => (await import('../later')).uploadImage(channelId.slice(3), file)));
          if (img) onPick(img);
        }}
      />
      <Button icon={<ImagePlus size={16} />} disabled={!online} onClick={() => input.current?.click()}>
        Bild wählen
      </Button>
    </div>
  );
}
