import { useEffect, useMemo } from 'react';
import { FlaskConical, Globe2, Layers, MessageCircle, Radio, Shield, UserRound } from 'lucide-react';
import { navigate, useRoute } from './router';
import { FLAGS } from './flags';
import { platform, useInstall } from './pwa';
import { permit, useApp, useMe, usePersona } from '../state/store';
import { ui, useUi } from '../state/ui';
import { Brand } from '../design/Logo';
import { EclipseMaterial, EclipseNavEdge } from '../design/eclipse/Eclipse';
import { installFx } from '../design/eclipse/fx';
import { Avatar, Button, EmptyState } from '../design/components/primitives';
import { Sheet } from '../design/components/Sheet';
import { Toasts } from '../design/components/Toasts';
import { GlobalScreen } from '../modules/global/GlobalScreen';
import { RoomsScreen } from '../modules/lounges/RoomsScreen';
import { PrivateScreen } from '../modules/private/PrivateScreen';
import { ProfileScreen } from '../modules/identity/ProfileScreen';
import { CouncilScreen } from '../modules/council/CouncilScreen';
import { GlobalOverlays } from '../modules/identity/Overlays';
import { DemoStudio } from '../modules/demo/DemoStudio';
import { Welcome } from '../modules/onboarding/Welcome';

function useSignatureFx() {
  useEffect(() => installFx(), []);
}

function useApplyPreferences() {
  const prefs = useApp((s) => s.prefs);
  useEffect(() => {
    const root = document.documentElement;
    const switching = root.dataset.theme && root.dataset.theme !== prefs.theme;
    const calm = prefs.motion === 'reduced' || (prefs.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (switching && !calm && doc.startViewTransition) doc.startViewTransition(() => (root.dataset.theme = prefs.theme));
    else root.dataset.theme = prefs.theme;
    root.dataset.motion = prefs.motion;
    root.dataset.fx = prefs.fx;
    root.dataset.ovMetal = prefs.theme === 'obsidian' ? 'champagne' : 'platinum';
    root.dataset.density = prefs.density;
    root.style.setProperty('--font-scale', String(prefs.fontScale));
    const bg = getComputedStyle(root).getPropertyValue('--surface-1').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#090B0E');
  }, [prefs.theme, prefs.motion, prefs.fx, prefs.density, prefs.fontScale]);
}

function usePrivateBadge() {
  const conversations = useApp((s) => s.conversations);
  const meId = useApp((s) => s.personaId);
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
  { id: 'global', label: 'Global', icon: Globe2, path: '/global', on: true },
  { id: 'signal', label: 'Signal', icon: Radio, path: '/signal', on: FLAGS.signal },
  { id: 'rooms', label: 'Räume', icon: Layers, path: '/rooms', on: FLAGS.rooms },
  { id: 'private', label: 'Privat', icon: MessageCircle, path: '/private', on: FLAGS.private },
  { id: 'profile', label: 'Profil', icon: UserRound, path: '/profile', on: true },
] as const;
const NAV = NAV_ALL.filter((n) => n.on);

export function App() {
  useApplyPreferences();
  useSignatureFx();
  const route = useRoute();
  const persona = usePersona();
  const ready = useApp((s) => s.ready);

  useEffect(() => {
    if (!ready) return;
    if (!persona && route.parts[0] !== 'welcome') navigate('/welcome');
    else if (persona && (route.parts.length === 0 || route.parts[0] === 'welcome')) navigate('/global');
  }, [persona, route.parts, ready]);

  if (!ready) return null;
  if (!persona || route.parts[0] === 'welcome') {
    return (
      <>
        <Welcome />
        <Toasts />
      </>
    );
  }
  return <Shell />;
}

function Shell() {
  const route = useRoute();
  const section = route.parts[0] ?? 'global';
  const detail = route.parts[1];
  const composerFocused = useUi((s) => s.composerFocused);
  const councilAccess = useApp(() => FLAGS.council && permit('council.access').allowed);
  const badge = usePrivateBadge();
  const me = useMe();
  const persona = usePersona();

  let screen: React.ReactNode;
  switch (section) {
    case 'rooms':
      screen = FLAGS.rooms ? <RoomsScreen roomId={detail} /> : <GlobalScreen />;
      break;
    case 'private':
      screen = FLAGS.private ? <PrivateScreen conversationId={detail} /> : <GlobalScreen />;
      break;
    case 'profile':
      screen = <ProfileScreen />;
      break;
    case 'council':
      screen = <CouncilScreen tab={detail} />;
      break;
    case 'signal':
      // Prepared slot only: no feed in v0.5. With the flag off the route shows Global.
      screen = FLAGS.signal ? (
        <div className="screen screen--page">
          <div className="page">
            <EmptyState title="ONYVIQ Signal">In Vorbereitung. Beispiele werden ausdrücklich als fiktiv gekennzeichnet und nicht indexiert.</EmptyState>
          </div>
        </div>
      ) : (
        <GlobalScreen />
      );
      break;
    default:
      screen = <GlobalScreen />;
  }
  const nested = (section === 'rooms' || section === 'private') && !!detail;
  const isGlobal = !['rooms', 'private', 'profile', 'council'].includes(section) && !(section === 'signal' && FLAGS.signal);
  const navIndex = Math.max(
    0,
    NAV.findIndex((n) => section === n.id || (n.id === 'profile' && section === 'council')),
  );

  return (
    <div className={`app grain ${nested ? 'is-nested' : ''} ${composerFocused ? 'is-typing' : ''} ${isGlobal ? 'is-global' : ''}`}>
      <DemoBar />
      <div className="app__body">
        <nav className="rail" aria-label="Hauptnavigation">
          <button className="rail__brand" onClick={() => navigate('/global')} aria-label="ONYVIQ – zum Global Chat">
            <Brand size={30} />
          </button>
          <ul className="rail__nav">
            {NAV.map((n) => {
              const Icon = n.icon;
              const active = section === n.id || (n.id === 'global' && !NAV.some((x) => x.id === section) && section !== 'council');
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
            {FLAGS.demoStudio && (
              <button className="rail__studio" onClick={() => ui.setStudio(true)}>
                <FlaskConical size={16} aria-hidden="true" />
                <span>Demo Studio</span>
              </button>
            )}
            {me && (
              <button className="rail__me" onClick={() => navigate('/profile')}>
                <Avatar profile={me} size={32} presence={me.presence} />
                <span className="rail__me-text">
                  <span className="truncate">{me.nick}</span>
                  <small className="truncate">{persona?.label}</small>
                </span>
              </button>
            )}
          </div>
        </nav>
        <main className="app__main" id="main">
          {screen}
        </main>
      </div>
      <nav className="tabbar" aria-label="Hauptnavigation" style={{ ['--i' as string]: navIndex, ['--nav-n' as string]: NAV.length }}>
        <EclipseMaterial kind="titanium" angle={-20} />
        <EclipseNavEdge />
        <span className="tabbar__glow" aria-hidden="true" />
        {NAV.map((n) => {
          const Icon = n.icon;
          const active = section === n.id || (n.id === 'profile' && section === 'council') || (n.id === 'global' && !NAV.some((x) => x.id === section) && section !== 'council');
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
      <GlobalOverlays />
      <DemoStudio />
      <InstallHelp />
      <UpdatePrompt />
      <Toasts />
    </div>
  );
}

function DemoBar() {
  const councilAccess = useApp(() => FLAGS.council && permit('council.access').allowed);
  return (
    <div className="demobar" role="note">
      <span className="demobar__dot" aria-hidden="true" />
      <span className="demobar__text">
        <strong>Demo</strong>
        <span className="demobar__long"> · Fiktive Personen und Inhalte, keine echten Nutzer</span>
      </span>
      {councilAccess && (
        <button className="demobar__btn demobar__council" onClick={() => navigate('/council')}>
          Council
        </button>
      )}
      <button className="demobar__btn" onClick={() => ui.setStudio(true)}>
        Studio
      </button>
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
      <p className="hint">Die App-Shell funktioniert danach auch offline. Die Demo-Inhalte bleiben lokal.</p>
    </Sheet>
  );
}

function UpdatePrompt() {
  const { updateReady, update } = useInstall();
  if (!updateReady) return null;
  return (
    <div className="update-bar" role="status">
      <span>Eine neue Version von ONYVIQ ist bereit.</span>
      <Button size="sm" variant="primary" onClick={update}>
        Aktualisieren
      </Button>
    </div>
  );
}
