// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
// Network first, cache as a safety net: updates arrive at once and the app still opens offline.
// Data is not cached here; sync.js keeps it on the device.
const CACHE = 'unplug-v32';
const SHELL = [
  '/', '/styles.css', '/js/app.js', '/js/android.js', '/js/compat.js', '/js/core.js', '/js/i18n.js', '/js/rack.js', '/js/sync.js', '/js/theme.js', '/js/widgets.js', '/manifest.webmanifest',
  '/fonts/B612-Regular.ttf', '/fonts/B612-Bold.ttf', '/icons/icon.svg', '/icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok && !res.redirected && SHELL.includes(key)) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
      }
      return res; // redirects to an access proxy's login page pass straight through
    } catch (err) {
      const hit = await caches.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});
