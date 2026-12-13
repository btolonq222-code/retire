// Offline support: network first (so updates show right away), cache as fallback when offline.
const CACHE = 'dwz-v1';
const CORE = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // only this site and Google Fonts
  if (url.origin !== location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        // the page is cached under one key, so share links (#s=...) and ?query still open offline
        caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? './' : req, copy));
      }
      return res;
    }).catch(() => caches.match(req.mode === 'navigate' ? './' : req))
  );
});
