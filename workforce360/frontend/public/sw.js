/* Workforce360 service worker.
   - Page navigations: network-first, cached app shell as offline fallback (so updates show immediately)
   - Hashed static assets/fonts: cache-first (instant repeat loads)
   - Unhashed files (manifest, icons, favicon): network-first, so icon/manifest
     updates are never stuck behind a stale cache-first copy
   - /api: never cached (always live data)
   Only successful responses are ever cached (a cached 500 error page must
   never become the offline app shell).
   Bump VERSION when this file's strategy changes. */
const CACHE = 'workforce360-v4';

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // live data only

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(new URL('/index.html', self.location.origin), copy));
        }
        return res;
      }).catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(new URL('/index.html', self.location.origin))) || Response.error();
      })
    );
    return;
  }

  // Unhashed, changeable files: network-first with cache as offline fallback.
  const isUnhashed = url.pathname === '/manifest.webmanifest' || url.pathname === '/sw.js'
    || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/favicon')
    || url.pathname === '/apple-touch-icon.png';
  if (isUnhashed) {
    event.respondWith(
      fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      }).catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(request)) || Response.error();
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => hit || fetch(request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
      }
      return res;
    }))
  );
});
