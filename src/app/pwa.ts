import { useSyncExternalStore } from 'react';
import { BUILD } from './build';

/**
 * PWA lifecycle: install prompt (where the platform offers one), installed detection,
 * and controlled updates. We never claim an installation happened when only a hint was shown.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  canPrompt: boolean;
  installed: boolean;
  updateReady: boolean;
  updating: boolean;
}

/** Counted without any mark on the device. The adapter decides whether anything is sent; the demo sends nothing. */
export const counted = (event: string): void => void window.dispatchEvent(new CustomEvent('onyviq:count', { detail: event }));

let deferred: BeforeInstallPromptEvent | null = null;
let state: PwaState = {
  canPrompt: false,
  installed: typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true),
  updateReady: false,
  updating: false,
};
const listeners = new Set<() => void>();
function patch(p: Partial<PwaState>) {
  if (p.updateReady && !state.updateReady) counted('update-shown');
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  counted('install-offer');
  patch({ canPrompt: true });
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  counted('install-done');
  patch({ canPrompt: false, installed: true });
});

/** The start file of this page. Its name carries a hash, so it stands for exactly one version. */
const ENTRY = new URL(document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src ?? location.href).pathname;
/** Remembers which difference to the server a reload has already been tried for. */
const TRIED = 'onyviq.update';
let registration: ServiceWorkerRegistration | undefined;
let serverVersion: string | undefined;
const difference = () => `${BUILD.version}>${serverVersion}`;

/** Asks the active service worker whether this page is older than the files it holds. */
function askWorker() {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = (e: MessageEvent<{ outdated: boolean }>) => {
    if (e.data.outdated) patch({ updateReady: true });
    port1.close();
  };
  navigator.serviceWorker.controller?.postMessage({ type: 'onyviq:page', entry: ENTRY }, [port2]);
}

/**
 * Updates: a new version is noticed and offered, never forced. Nothing here reloads a page by itself,
 * so no draft, form or call in progress is lost and no reload can repeat itself.
 */
export function initPwa() {
  if (import.meta.env.DEV) return;
  try {
    if (sessionStorage.getItem(TRIED)?.endsWith(`>${BUILD.version}`)) {
      sessionStorage.removeItem(TRIED);
      counted('update-done');
    }
  } catch {
    /* ignore */
  }
  let last = Date.now();
  const check = (minGap: number) => {
    if (Date.now() - last < minGap || !navigator.onLine) return;
    last = Date.now();
    registration?.update().catch(() => {});
  };
  // The server says which version it runs: also covers browsers without a service worker.
  window.addEventListener('onyviq:server-version', (e) => {
    serverVersion = (e as CustomEvent<string>).detail;
    if (serverVersion === BUILD.version) return;
    check(0);
    let tried: string | null = null;
    try {
      tried = sessionStorage.getItem(TRIED);
    } catch {
      /* ignore */
    }
    if (tried !== difference()) patch({ updateReady: true });
  });
  // A part of this version is no longer on the server.
  window.addEventListener('vite:preloadError', () => patch({ updateReady: true }));
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', askWorker);
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' })
    .then((r) => {
      registration = r;
      // Not during the start, when it would compete with the chat.
      setTimeout(askWorker, 5000);
      // Installed apps are rarely restarted: look for a new version regularly and on return.
      setInterval(() => check(0), 60 * 60_000);
      document.addEventListener('visibilitychange', () => !document.hidden && check(5 * 60_000));
    })
    .catch(() => {
      // Private window or blocked: the app works without it.
      counted('sw-failed');
    });
}

/** Only ever called by a tap. Drafts and unsent messages are kept in the session storage. */
async function update() {
  if (state.updating) return;
  patch({ updating: true });
  try {
    sessionStorage.setItem(TRIED, difference());
  } catch {
    /* ignore */
  }
  // The stored files should be the new ones too, but nobody waits long for that.
  await Promise.race([registration?.update().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
  location.reload();
}

export function useInstall() {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
  return {
    ...s,
    prompt: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      patch({ canPrompt: false, installed: state.installed });
    },
    update,
  };
}
