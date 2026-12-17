import { useSyncExternalStore } from 'react';

/**
 * Minimal hash router. Hash routes work on GitHub Pages without a 404 fallback,
 * survive refresh and deep links, and keep the PWA scope simple.
 */
export interface Route {
  path: string;
  parts: string[];
}

function read(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const path = raw.split('?')[0] ?? '/';
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent) };
}

let current = read();
const listeners = new Set<() => void>();
window.addEventListener('hashchange', () => {
  current = read();
  listeners.forEach((l) => l());
});

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export { navigate } from './history';
