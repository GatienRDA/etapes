// Offline support: the app shell is cached; map tiles are cached as they are viewed (up to 400).
// Place data and routes always come from the network (the app keeps its own short cache).
const V = 'etapes-v2';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'src/app.js', 'src/util.js', 'src/geo.js', 'src/theme.js', 'src/hours.js', 'src/osm.js', 'src/routing.js', 'src/optimize.js', 'src/transit.js',
  'vendor/leaflet/leaflet-src.esm.js', 'vendor/leaflet/leaflet.css', 'vendor/opening_hours.mjs'];
const TILES = 'etapes-tiles';

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // network first so updates arrive, cache when offline
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (u.hostname.endsWith('basemaps.cartocdn.com')) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) { c.put(e.request, r.clone()); c.keys().then(k => { if (k.length > 400) c.delete(k[0]); }); }
      return r;
    }));
  }
});
