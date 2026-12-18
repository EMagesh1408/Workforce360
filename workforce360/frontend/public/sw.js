/* Workforce360 service worker.
   - Page navigations: network-first, cached app shell as offline fallback (so updates show immediately)
   - Hashed static assets/fonts/icons: cache-first (instant repeat loads)
   - /api: never cached (always live data)
   Bump VERSION when this file's strategy changes. */
const CACHE = 'workforce360-v1';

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
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(new URL('/index.html', self.location.origin), copy));
        return res;
      }).catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(new URL('/index.html', self.location.origin))) || Response.error();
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
