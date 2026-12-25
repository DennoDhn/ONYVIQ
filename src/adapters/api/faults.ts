import { BUILD } from '../../app/build';
import { ApiError } from './client';

/**
 * Tells the server that something in the app broke: message, position in our own files, version.
 * No person, no address, no page content; the server removes anything that could be personal again.
 */
let left = 10;

function report(e: unknown) {
  // A request that failed is not a fault of the app, and other people's extensions are none of our business.
  if (!(e instanceof Error) || e instanceof ApiError || e.name === 'AbortError' || left <= 0) return;
  const place = /([\w.-]+\.js:\d+:\d+)/.exec(e.stack ?? '')?.[1];
  if (!place) return;
  left--;
  void fetch('/api/faults', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: `${e.name}: ${e.message}`.slice(0, 500), place, version: BUILD.version }) }).catch(() => {});
}

export function watchFaults() {
  window.addEventListener('error', (e) => report(e.error));
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
  window.addEventListener('onyviq:fault', (e) => report((e as CustomEvent).detail));
}
