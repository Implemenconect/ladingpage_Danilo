// Service worker: makes the portal installable and keeps it usable on weak mobile connections.
// Strategy: network-first for pages and public API (fresh content), cache-first for static assets.
const VERSION = 'pv-v4';
const SHELL = ['/', '/assets/css/site.css', '/assets/js/app.js', '/assets/js/lib.js', '/assets/js/icons.js', '/assets/favicon.png', '/assets/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Never cache the admin panel, admin API, protocol tracking or previews.
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin') || url.pathname.startsWith('/api/tickets') || url.searchParams.has('preview')) return;

  // Uploads and vendor files never change in place, so cache-first is safe; app code stays network-first.
  const isStatic = /^\/(uploads|vendor)\//.test(url.pathname);
  if (isStatic) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  const fallback = () => caches.match(e.request).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()));
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; }
    // The portal answers every page with HTML; an error page here comes from the proxy while the
    // site restarts (seconds). Show the saved copy instead, if there is one.
    if (e.request.mode === 'navigate') return fallback().then((hit) => hit || res);
    return res;
  }).catch(fallback));
});
