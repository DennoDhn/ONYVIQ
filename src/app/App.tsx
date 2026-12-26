import { Suspense, lazy, useEffect, useMemo } from 'react';
import { Globe2, Layers, MessageCircle, Radio, Shield, UserRound } from 'lucide-react';
import { entry as start, navigate, useRoute } from './router';
import { platform, useInstall } from './pwa';
import { hasCouncil, useApp, useMe } from '../state/store';
import { ui, useUi } from '../state/ui';
import { Brand } from '../design/Logo';
import { EclipseMaterial, EclipseNavEdge } from '../design/eclipse/Eclipse';
import { installFx } from '../design/eclipse/fx';
import { Avatar, Button } from '../design/components/primitives';
import { Sheet } from '../design/components/Sheet';
import { Toasts } from '../design/components/Toasts';
import { GlobalScreen } from '../modules/global/GlobalScreen';
import { Entry, Extras, InstallNote, NoticeBell, RailExtra, SCREENS, TopBar } from '#adapter/ui';
import { ErrorBoundary } from './ErrorBoundary';
import { ConnectionBar } from './ConnectionBar';

/** The start loads only the Global Chat. Everything else follows right after, so changing screens does not wait. */
const rooms = () => import('../modules/lounges/RoomsScreen');
const privat = () => import('../modules/private/PrivateScreen');
const profile = () => import('../modules/identity/ProfileScreen');
const RoomsScreen = lazy(() => rooms().then((m) => ({ default: m.RoomsScreen })));
const PrivateScreen = lazy(() => privat().then((m) => ({ default: m.PrivateScreen })));
const ProfileScreen = lazy(() => profile().then((m) => ({ default: m.ProfileScreen })));
const GlobalOverlays = lazy(() => import('../modules/identity/Overlays').then((m) => ({ default: m.GlobalOverlays })));
/** Only the team sees it, so nobody else loads it. */
const CouncilScreen = lazy(() => import('../modules/council/CouncilScreen').then((m) => ({ default: m.CouncilScreen })));

function usePreload() {
  useEffect(() => {
    const t = setTimeout(() => void Promise.allSettled([rooms(), privat(), profile(), import('../modules/global/EmojiPanel')]), 1200);
    return () => clearTimeout(t);
  }, []);
}

function useSignatureFx() {
  useEffect(() => installFx(), []);
}

function useApplyPreferences() {
  const prefs = useApp((s) => s.prefs);
  useEffect(() => {
    const root = document.documentElement;
    const switching = root.dataset.theme && root.dataset.theme !== prefs.theme;
    const calm = prefs.motion === 'reduced' || (prefs.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    // The colour of the system bar belongs to the theme and changes with it, not before.
    const paint = () => {
      root.dataset.theme = prefs.theme;
      const bg = getComputedStyle(root).getPropertyValue('--surface-1').trim();
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#090B0E');
    };
    // A second change or a hidden tab skips the first transition. That is no fault.
    if (switching && !calm && doc.startViewTransition) doc.startViewTransition(paint).ready.catch(() => {});
    else paint();
    root.dataset.motion = prefs.motion;
    root.dataset.fx = prefs.fx;
    root.dataset.ovMetal = prefs.theme === 'obsidian' ? 'champagne' : 'platinum';
    root.dataset.density = prefs.density;
    root.style.setProperty('--font-scale', String(prefs.fontScale));
  }, [prefs.theme, prefs.motion, prefs.fx, prefs.density, prefs.fontScale]);
}

function usePrivateBadge() {
  const conversations = useApp((s) => s.conversations);
  const meId = useApp((s) => s.me?.id);
  const blocked = useApp((s) => s.blocked);
  return useMemo(() => {
    let n = 0;
    for (const c of Object.values(conversations)) {
      if (blocked.includes(c.peerId) || c.archived) continue;
      if (c.state === 'pending' && c.requestedBy !== meId) n++;
      else if (!c.muted) n += c.unread;
    }
    return n;
  }, [conversations, meId, blocked]);
}

/** Main navigation: Global · Signal · Räume · Privat · Profil. Signal stays hidden until its flag is on. */
const NAV_ALL = [
  { id: 'global', label: 'Global', icon: Globe2, path: '/global' },
  { id: 'signal', label: 'Signal', icon: Radio, path: '/signal' },
  { id: 'rooms', label: 'Räume', icon: Layers, path: '/rooms' },
  { id: 'private', label: 'Privat', icon: MessageCircle, path: '/private' },
  { id: 'profile', label: 'Profil', icon: UserRound, path: '/profile' },
] as const;
const NAV_WITHOUT_SIGNAL = NAV_ALL.filter((n) => n.id !== 'signal');

export function App() {
  useApplyPreferences();
  useSignatureFx();
  const route = useRoute();
  const phase = useApp((s) => s.phase);
  // Links from an e-mail work whether or not someone is signed in.
  const linked = route.parts[0] === 'verify' || route.parts[0] === 'reset';

  useEffect(() => {
    if (linked) return;
    const entry = route.parts[0] === 'welcome' || route.parts[0] === 'join';
    if (phase === 'guest' && !entry) {
      if (route.parts[0] === 'rooms') start.target = route.path;
      navigate('/welcome');
    } else if (phase === 'in' && (route.parts.length === 0 || entry)) {
      navigate(start.target);
      start.target = '/global';
    }
  }, [phase, route.parts, route.path, linked]);

  if (phase === 'loading' && !linked) return <div className="welcome grain" aria-busy="true" />;
  if (phase !== 'in' || linked || route.parts[0] === 'welcome') {
    return (
      <>
        <Suspense fallback={null}>
          <Entry />
        </Suspense>
        <UpdatePrompt />
        <Toasts />
      </>
    );
  }
  return <Shell />;
}

function Shell() {
  usePreload();
  const route = useRoute();
  const section = route.parts[0] ?? 'global';
  const detail = route.parts[1];
  const composerFocused = useUi((s) => s.composerFocused);
  const councilAccess = useApp(hasCouncil);
  const badge = usePrivateBadge();
  const me = useMe();
  const label = useApp((s) => s.roleLabel);
  const features = useApp((s) => s.features);
  const signal = features.signal;
  const NAV = signal ? NAV_ALL : NAV_WITHOUT_SIGNAL;

  // Give unavailable routes an explicit way back.
  const off = (section === 'signal' && !signal) || (section === 'safe-zone' && !features.safeZone);
  const Extra = off ? undefined : SCREENS[section];
  const Access = SCREENS.access;

  let screen: React.ReactNode;
  switch (section) {
    case 'rooms':
      screen = <RoomsScreen roomId={detail} />;
      break;
    case 'private':
      screen = <PrivateScreen conversationId={detail} />;
      break;
    case 'profile':
      screen = detail === 'zugang' && Access ? <Access /> : <ProfileScreen />;
      break;
    case 'council':
      screen = <CouncilScreen tab={detail} />;
      break;
    default:
      screen = Extra ? <Extra detail={detail} /> : section === 'global' ? <GlobalScreen /> : (
        <div className="screen screen--center">
          <h1>{off ? 'Dieser Bereich ist deaktiviert' : 'Seite nicht gefunden'}</h1>
          <a className="text-link" href="#/global">Zum Global Chat</a>
        </div>
      );
  }
  const nested = (section === 'rooms' || section === 'private') && !!detail;
  const isGlobal = !['rooms', 'private', 'profile', 'council'].includes(section) && !Extra;
  const navIndex = Math.max(
    0,
    NAV.findIndex((n) => section === n.id || (n.id === 'profile' && section === 'council') || (n.id === 'rooms' && section === 'safe-zone')),
  );

  return (
    <div className={`app grain ${nested ? 'is-nested' : ''} ${composerFocused ? 'is-typing' : ''} ${isGlobal ? 'is-global' : ''}`}>
      <TopBar />
      <div className="app__body">
        <nav className="rail" aria-label="Hauptnavigation">
          <button className="rail__brand" onClick={() => navigate('/global')} aria-label="ONYVIQ – zum Global Chat">
            <Brand size={30} />
          </button>
          <ul className="rail__nav">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = section === n.id || (n.id === 'global' && isGlobal) || (n.id === 'rooms' && section === 'safe-zone');
              return (
                <li key={n.id}>
                  <button className={`rail__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => navigate(n.path)}>
                    <Icon size={19} aria-hidden="true" />
                    <span>{n.label}</span>
                    {n.id === 'private' && badge > 0 && <span className="rail__badge num">{badge > 99 ? '99+' : badge}</span>}
                  </button>
                </li>
              );
            })}
            {NoticeBell && <NoticeBell rail active={section === 'notices'} />}
            {councilAccess && (
              <li className="rail__sep">
                <button className={`rail__item ${section === 'council' ? 'is-active' : ''}`} aria-current={section === 'council' ? 'page' : undefined} onClick={() => navigate('/council')}>
                  <Shield size={19} aria-hidden="true" />
                  <span>Council</span>
                </button>
              </li>
            )}
          </ul>
          <div className="rail__foot">
            <RailExtra />
            {me && (
              <button className="rail__me" onClick={() => navigate('/profile')}>
                <Avatar profile={me} size={32} presence={me.presence} />
                <span className="rail__me-text">
                  <span className="truncate">{me.nick}</span>
                  <small className="truncate">{label}</small>
                </span>
              </button>
            )}
          </div>
        </nav>
        <main className="app__main" id="main">
          <ConnectionBar />
          <ErrorBoundary resetKey={route.path} screen>
            <Suspense fallback={<div className="screen screen--center" role="status" aria-label="Wird geladen" />}>{screen}</Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <nav className="tabbar" aria-label="Hauptnavigation" style={{ ['--i' as string]: navIndex, ['--nav-n' as string]: NAV.length }}>
        <EclipseMaterial kind="titanium" angle={-20} />
        <EclipseNavEdge />
        <span className="tabbar__glow" aria-hidden="true" />
        {NAV.map((n) => {
          const Icon = n.icon;
          const active = section === n.id || (n.id === 'profile' && section === 'council') || (n.id === 'global' && isGlobal) || (n.id === 'rooms' && section === 'safe-zone');
          return (
            <button key={n.id} className={`tabbar__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => navigate(n.path)}>
              <span className="tabbar__icon">
                <Icon size={21} aria-hidden="true" />
                {n.id === 'private' && badge > 0 && <span className="tabbar__badge num">{badge > 9 ? '9+' : badge}</span>}
              </span>
              <span className="tabbar__label">{n.label}</span>
            </button>
          );
        })}
      </nav>
      <Suspense fallback={null}>
        <GlobalOverlays />
      </Suspense>
      <Extras />
      <InstallHelp />
      <UpdatePrompt />
      <Toasts />
    </div>
  );
}

function InstallHelp() {
  const open = useUi((s) => s.installHelp);
  return (
    <Sheet open={open} onClose={() => ui.setInstallHelp(false)} title="ONYVIQ als App" subtitle="So legst du ONYVIQ auf deinen Home-Bildschirm.">
      {platform === 'ios' ? (
        <ol className="steps">
          <li>Öffne diese Seite in Safari.</li>
          <li>Tippe auf „Teilen“ (Quadrat mit Pfeil).</li>
          <li>Wähle „Zum Home-Bildschirm“ und bestätige.</li>
        </ol>
      ) : platform === 'android' ? (
        <ol className="steps">
          <li>Öffne das Browser-Menü (⋮).</li>
          <li>Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.</li>
        </ol>
      ) : (
        <ol className="steps">
          <li>In Chrome oder Edge: Installieren-Symbol in der Adressleiste.</li>
          <li>Alternativ: Browser-Menü → „ONYVIQ installieren“.</li>
        </ol>
      )}
      <InstallNote />
    </Sheet>
  );
}

function UpdatePrompt() {
  const { updateReady, updating, update } = useInstall();
  if (!updateReady) return null;
  return (
    <div className="update-bar" role="status">
      <span>Eine neue Version von ONYVIQ ist bereit.</span>
      <Button size="sm" variant="primary" onClick={update} disabled={updating}>
        {updating ? 'Wird geladen …' : 'Aktualisieren'}
      </Button>
    </div>
  );
}
