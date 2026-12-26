import { BUILD } from '../../app/build';
import { useApp } from '../../state/core';

/**
 * Counts that something happened: event, rough screen size, version. No name, no address of a page,
 * no mark on the device. The server only keeps sums per day (docs/INSIGHTS.md).
 * Whoever objects in the profile or in the browser (Global Privacy Control) sends nothing.
 */
const sent = new Set<string>();
/** These may happen again in one visit; everything else counts once. */
const REPEATED = new Set(['live-lost']);

const size = () => {
  const w = Math.min(innerWidth, 9999);
  return w < 380 ? 'xs' : w < 640 ? 's' : w < 900 ? 'm' : w < 1400 ? 'l' : 'xl';
};

function send(event: string) {
  if (!REPEATED.has(event) && sent.has(event)) return;
  const s = useApp.getState();
  if (!s.features.statistics || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl || (s.phase === 'in' && s.prefs.statistics === false)) return;
  sent.add(event);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  void fetch('/api/count', {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ event, screen: size(), touch: matchMedia('(pointer: coarse)').matches, standalone, version: BUILD.version }),
  }).catch(() => {});
}

/** What happens before the server has said whether it counts at all waits here. */
let waiting: string[] | null = [];
export function startCounting() {
  const list = waiting ?? [];
  waiting = null;
  send('start');
  list.forEach(send);
}
const note = (event: string) => (waiting ? void waiting.push(event) : send(event));

export function watchCounts() {
  window.addEventListener('onyviq:count', (e) => note((e as CustomEvent<string>).detail));
  // A page that is wider than the screen is a fault on phones, and nobody reports it.
  let t: ReturnType<typeof setTimeout>;
  const measure = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!document.hidden && (window.visualViewport?.scale ?? 1) < 1.05 && document.documentElement.scrollWidth > document.documentElement.clientWidth + 2) note('overflow');
    }, 2000);
  };
  window.addEventListener('hashchange', measure);
  window.addEventListener('resize', measure);
}
