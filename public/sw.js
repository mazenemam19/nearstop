// NearStop service worker: keeps the app shell and the timetable files so the last result still opens offline.
// Live status (/api) and map tiles are never cached here: stale data must not look live.
const SHELL = 'nearstop-shell-v1';
const DATA = 'nearstop-data-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== SHELL && key !== DATA) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(cacheName, request, key) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/maplibre-gl-')) event.respondWith(cacheFirst(SHELL, req));
  else if (url.pathname.startsWith('/data/')) event.respondWith(networkFirst(DATA, req, req));
  else if (req.mode === 'navigate') event.respondWith(networkFirst(SHELL, req, new Request(url.origin + '/')));
});
