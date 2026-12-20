// Offline support: the app shell is cached, and the app's own files once loaded (the map library too).
// Place data, routes and the map background come from the network (browser cache, plus the app's own short cache).
const V = 'etapes-v3';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'src/app.js', 'src/util.js', 'src/geo.js', 'src/theme.js', 'src/hours.js', 'src/osm.js', 'src/routing.js', 'src/optimize.js', 'src/transit.js',
  'vendor/leaflet/leaflet-src.esm.js', 'vendor/leaflet/leaflet.css', 'vendor/opening_hours.mjs'];

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // network first so updates arrive, cache when offline
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
