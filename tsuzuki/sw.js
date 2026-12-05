// Tsuzuki Service Worker — Offline-First, schlicht.
// CACHE wird beim Deploy neu gestempelt (Version). Ohne neuen Namen
// bekämen installierte Apps nie neuen Code (Cache-First).
const CACHE = 'tsuzuki-20261205-211440';
const ASSETS = [
  'index.html', 'core.js', 'app.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'icon-512-monochrome.png'
];
self.addEventListener('install', e => {
  // cache:'reload' umgeht den HTTP-Cache (GitHub Pages: max-age=600) —
  // sonst würde ein neuer Worker womöglich die alten Dateien einlagern.
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Nur eigene alte Caches räumen: Der Cache-Speicher gehört dem ganzen Origin
  // (mbraeutig.github.io), und dort wohnen auch andere Apps mit eigenen Caches.
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith('tsuzuki-') && k !== CACHE).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Ausdrücklich frische Abrufe („App neu laden“: Verbindungsprüfung mit ?frisch=,
  // cache:'reload' für den HTTP-Cache) gehen am Cache vorbei und landen nicht
  // darin — sonst legten sie den gerade geleerten Cache gleich wieder an.
  const fresh = e.request.cache === 'reload' || e.request.cache === 'no-store' ||
    new URL(e.request.url).search !== '';
  e.respondWith(
    (fresh ? Promise.resolve(null) : caches.match(e.request)).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok && !fresh) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() =>
      // Offline-Rückfall auf die App-Seite nur beim Seitenaufruf — ein Bild
      // oder Skript bekommt kein HTML untergeschoben, sondern einen Fehler.
      e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()
    ))
  );
});
