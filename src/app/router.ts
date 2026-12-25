import { useSyncExternalStore } from 'react';

/**
 * Minimal hash router. Hash routes work on GitHub Pages without a 404 fallback,
 * survive refresh and deep links, and keep the PWA scope simple.
 */
export interface Route {
  path: string;
  parts: string[];
}

/** A mistyped or cut-off address must not break the app. */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const path = raw.split('?')[0] ?? '/';
  return { path, parts: path.split('/').filter(Boolean).map(decode) };
}

/** Where to go after signing in. Somebody who chose the rooms on the first page ends up in the rooms. */
export const entry = { target: '/global' };

let current = parseHash(location.hash);
const listeners = new Set<() => void>();
window.addEventListener('hashchange', () => {
  current = parseHash(location.hash);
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
