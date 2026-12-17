import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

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
  offlineReady: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let state: PwaState = {
  canPrompt: false,
  installed: typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true),
  updateReady: false,
  offlineReady: false,
};
const listeners = new Set<() => void>();
function patch(p: Partial<PwaState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  patch({ canPrompt: true });
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  patch({ canPrompt: false, installed: true });
});

let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
export function initPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  updateSW = registerSW({
    onNeedRefresh: () => patch({ updateReady: true }),
    onOfflineReady: () => patch({ offlineReady: true }),
  });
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
      const choice = await deferred.userChoice;
      deferred = null;
      patch({ canPrompt: false, installed: choice.outcome === 'accepted' ? state.installed : state.installed });
    },
    update: () => updateSW?.(true),
  };
}

export const platform = (() => {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
})();
