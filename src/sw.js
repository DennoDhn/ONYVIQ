/*
 * Service worker of ONYVIQ. It keeps app files only, never answers of the server.
 *
 * - The page itself comes from the network whenever there is one, so opening the app always shows the released version.
 *   Without a network, or when it takes too long, the stored page starts.
 * - Files under /assets/ carry a hash of their content in the name and never change: stored copy first.
 * - A new version takes over at once but reloads nothing. The files of the version before stay until no
 *   open page needs them, so a page that is still open keeps working.
 */
const FILES = self.__WB_MANIFEST;
const SCOPE = new URL(self.registration.scope).pathname;
const KNOWN = new Set(FILES.map((f) => SCOPE + f.url));
const INDEX = SCOPE + 'index.html';
const PREFIX = 'onyviq-shell';
/** The page names every other file by its hash, so its own hash stands for the whole version. */
const CACHE = `${PREFIX}-v3-${FILES.find((f) => f.url === 'index.html').revision}`;
const PORTRAITS = 'onyviq-portraits';
const PATIENCE = 3500;
const ANY = { ignoreVary: true, ignoreSearch: true };

if (import.meta.env.VITE_APP_MODE === 'live') self.importScripts('push.js');

const isAsset = (path) => path.startsWith(SCOPE + 'assets/');
const others = async () => (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const left = [...KNOWN];
      const worker = async () => {
        for (let path = left.shift(); path; path = left.shift()) {
          const stored = isAsset(path) ? await caches.match(path, ANY) : undefined;
          const res = stored ?? (await fetch(path, { cache: isAsset(path) ? 'default' : 'reload', credentials: 'same-origin' }));
          if (!res.ok) throw new Error(`${path}: ${res.status}`);
          await cache.put(path, res);
        }
      };
      // A few at a time: nginx limits how many one address may ask for at once.
      await Promise.all([worker(), worker(), worker(), worker()]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = await others();
      // Oldest first: only the version right before this one may still be needed.
      await Promise.all(old.slice(0, -1).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

/** A page says which start file it runs. The answer: does it belong to a version before this one? */
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'onyviq:page') return;
  event.waitUntil(
    (async () => {
      const current = KNOWN.has(event.data.entry);
      const outdated = !current && !!(await caches.match(event.data.entry, ANY));
      event.ports[0]?.postMessage({ outdated });
      if (!current) return;
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (pages.length <= 1) await Promise.all((await others()).map((k) => caches.delete(k)));
    })(),
  );
});

const stored = async (path) => (await (await caches.open(CACHE)).match(path, ANY)) ?? caches.match(path, ANY);

async function page(request, path) {
  const fallback = () => stored(KNOWN.has(path) ? path : INDEX);
  let timer;
  const network = fetch(request);
  try {
    const res = await Promise.race([network, new Promise((_, no) => (timer = setTimeout(no, PATIENCE, new Error('slow'))))]);
    if (res.status < 500) return res;
    return (await fallback()) ?? res;
  } catch {
    return (await fallback()) ?? network;
  } finally {
    clearTimeout(timer);
  }
}

async function portrait(request) {
  const cache = await caches.open(PORTRAITS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    const copy = res.clone();
    void cache.put(request, copy).then(async () => {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, -40).map((k) => cache.delete(k)));
    }).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  const path = url.pathname;
  // The server is never answered from a cache: no private data in it, and no stale replies.
  if (/^(api|healthz|readyz|legal)(\/|$)/.test(path.slice(SCOPE.length))) return;
  if (request.mode === 'navigate') event.respondWith(page(request, path));
  else if (/\/assets\/p\d\d-(192|300)-[\w-]+\.webp$/.test(path)) event.respondWith(portrait(request));
  else if (KNOWN.has(path) || isAsset(path)) event.respondWith(stored(path).then((hit) => hit ?? fetch(request)));
});
