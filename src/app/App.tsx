import { Suspense, lazy, useEffect, useMemo } from 'react';
import { CouncilIcon, EventsIcon, GlobalChat, MarketIcon, MineIcon, ModBotIcon, PrivateChat, ProfileIcon, RoomsIcon, SignalIcon, TrafficIcon } from '../design/icons';
import { entry as start, navigate, useRoute } from './router';
import { useInstall } from './pwa';
import { hasCouncil, useApp, useMe } from '../state/store';
import { ui, useUi } from '../state/ui';
import { Brand } from '../design/Logo';
import { EclipseMaterial, EclipseNavEdge } from '../design/eclipse/Eclipse';
import { installFx } from '../design/eclipse/fx';
import { Avatar, Button } from '../design/components/primitives';
import { Sheet } from '../design/components/Sheet';
import { Toasts } from '../design/components/Toasts';
import { GlobalScreen } from '../modules/global/GlobalScreen';
import { Entry, Extras, NoticeBell, RailExtra, SCREENS, TopBar } from '#adapter/ui';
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
const ModBot = lazy(() => import('../modules/modbot/ModBot').then((m) => ({ default: m.ModBot })));
const InstallGuide = lazy(() => import('./InstallGuide').then((m) => ({ default: m.InstallGuide })));
/** Only the team sees it, so nobody else loads it. */
const CouncilScreen = lazy(() => import('../modules/council/CouncilScreen').then((m) => ({ default: m.CouncilScreen })));

function usePreload() {
  useEffect(() => {
    const t = setTimeout(() => void Promise.allSettled([rooms(), privat(), profile(), import('../modules/global/EmojiPanel'), import('../modules/modbot/SlashMenu'), import('../modules/modbot/ModBot')]), 1200);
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

/** Five places on a phone. The rail of a desktop has room for the screens behind "Mein" as well. */
const NAV_ALL = [
  { id: 'global', label: 'Global', icon: GlobalChat, path: '/global' },
  { id: 'rooms', label: 'Räume', icon: RoomsIcon, path: '/rooms' },
  { id: 'mein', label: 'Mein', long: 'Mein ONYVIQ', icon: MineIcon, path: '/mein' },
  { id: 'private', label: 'Privat', icon: PrivateChat, path: '/private' },
  { id: 'profile', label: 'Profil', icon: ProfileIcon, path: '/profile' },
];
const NAV = NAV_ALL.filter((n) => n.id !== 'mein' || SCREENS.mein);
const RAIL_MORE = [
  { id: 'termine', label: 'Termine', icon: EventsIcon, path: '/termine' },
  { id: 'verkehr', label: 'Verkehr', icon: TrafficIcon, path: '/verkehr', feature: 'traffic' },
  { id: 'markt', label: 'Markt', icon: MarketIcon, path: '/markt', feature: 'market' },
  { id: 'signal', label: 'Signal', icon: SignalIcon, path: '/signal', feature: 'signal' },
] as { id: string; label: string; long?: string; icon: typeof EventsIcon; path: string; feature?: 'traffic' | 'market' | 'signal' }[];
/** Screens that belong to one of the five places. */
const HOME_OF: Record<string, string> = { council: 'profile', support: 'profile', wishes: 'profile', newsletter: 'profile', 'safe-zone': 'rooms', fortschritt: 'mein', verkehr: 'mein', termine: 'mein', markt: 'mein', signal: 'mein' };

export function App() {
  useApplyPreferences();
  useSignatureFx();
  const route = useRoute();
  const phase = useApp((s) => s.phase);
  const startAtMine = useApp((s) => s.prefs.startAtMine);
  // Links from an e-mail work whether or not someone is signed in.
  const linked = ['verify', 'reset', 'email'].includes(route.parts[0] ?? '') || (route.parts[0] === 'newsletter' && !!route.parts[1]);

  useEffect(() => {
    if (linked) return;
    const entry = route.parts[0] === 'welcome' || route.parts[0] === 'join';
    if (phase === 'guest' && !entry) {
      if (['rooms', 'support', 'wishes', 'newsletter', 'notices', 'mein', 'termine', 'verkehr', 'markt', 'fortschritt'].includes(route.parts[0] ?? '')) start.target = route.path;
      navigate('/welcome');
    } else if (phase === 'in' && (route.parts.length === 0 || entry)) {
      navigate(start.target === '/global' && startAtMine && SCREENS.mein ? '/mein' : start.target);
      start.target = '/global';
    }
  }, [phase, route.parts, route.path, linked, startAtMine]);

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
  const bot = useUi((s) => s.bot !== 'closed' || !!s.report);
  const RAIL = [...NAV.slice(0, -1), ...RAIL_MORE.filter((n) => SCREENS[n.id] && (!n.feature || features[n.feature])), ...NAV.slice(-1)] as typeof RAIL_MORE;

  // Give unavailable routes an explicit way back.
  const off = (section === 'signal' && !features.signal) || (section === 'verkehr' && !features.traffic) || (section === 'markt' && !features.market) || (section === 'safe-zone' && !features.safeZone) || (section === 'support' && !features.support) || (section === 'wishes' && !features.wishes) || (section === 'newsletter' && !features.newsletter);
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
      screen = Extra ? <Extra key={route.path} detail={detail} /> : section === 'global' ? <GlobalScreen /> : (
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
    NAV.findIndex((n) => (HOME_OF[section] ?? section) === n.id),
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
            {RAIL.map((n) => {
              const Icon = n.icon;
              const active = section === n.id || (n.id === 'global' && isGlobal) || (n.id === 'rooms' && section === 'safe-zone');
              return (
                <li key={n.id}>
                  <button className={`rail__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => navigate(n.path)}>
                    <Icon size={19} aria-hidden="true" />
                    <span>{n.long ?? n.label}</span>
                    {n.id === 'private' && badge > 0 && <span className="rail__badge num">{badge > 99 ? '99+' : badge}</span>}
                  </button>
                </li>
              );
            })}
            {NoticeBell && <NoticeBell rail active={section === 'notices'} />}
            {features.modbot && (
              <li>
                <button className="rail__item" aria-haspopup="dialog" onClick={() => ui.askBot({ command: 'mod' })}>
                  <ModBotIcon size={19} aria-hidden="true" />
                  <span>ModBOT</span>
                </button>
              </li>
            )}
            {councilAccess && (
              <li className="rail__sep">
                <button className={`rail__item ${section === 'council' ? 'is-active' : ''}`} aria-current={section === 'council' ? 'page' : undefined} onClick={() => navigate('/council')}>
                  <CouncilIcon size={19} aria-hidden="true" />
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
          const active = (HOME_OF[section] ?? section) === n.id || (n.id === 'global' && isGlobal);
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
      {features.modbot && bot && (
        <Suspense fallback={null}>
          <ModBot />
        </Suspense>
      )}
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
    <Sheet open={open} onClose={() => ui.setInstallHelp(false)} title="ONYVIQ als App" subtitle="Eigenes Symbol, eigenes Fenster, ohne App-Store.">
      <Suspense fallback={null}>
        <InstallGuide />
      </Suspense>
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
