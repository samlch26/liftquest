// Keeps the app opening with poor gym signal.
const SHELL = 'lq-shell-v4', PHOTOS = 'lq-photos-v1';
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'supabase.js', 'exercises.js', 'store.js', 'game.js', 'app.js', 'manifest.json', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'raw.githubusercontent.com') {
    // Photos never change: use the saved copy first.
    e.respondWith(caches.open(PHOTOS).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; })));
  } else if (url.origin === location.origin) {
    // App files: newest version when online, saved copy otherwise. Database calls are never cached.
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
