// Service Worker der PWA (SPEC.md §9.7): macht Kiesel offline nutzbar.
// Betrifft nur Dateien der App selbst (gleicher Ursprung) – keine fremden Adressen, keine Daten.
// Netz zuerst, damit Updates ankommen; ohne Netz aus dem Cache. Offline klappt ab dem zweiten
// Öffnen, wenn alle Dateien einmal geladen wurden.
//
// Auf derselben Origin können weitere Apps liegen (GitHub Pages): nur eigene Caches (`kiesel-…`)
// anfassen, Pfade relativ zum Scope. scripts/deploy-pages.ts ersetzt `kiesel-v1` durch eine
// Kennung des Bundles; so löscht jede neue Version die Dateien der alten.

const CACHE = 'kiesel-be9e7a068cef';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => keys.filter((key) => key.startsWith('kiesel-') && key !== CACHE))
      .then((old) => Promise.all(old.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { cacheName: CACHE });
        if (cached) return cached;
        // Offline auf einer Unterseite (z. B. …/rueckblick): die App-Hülle ausliefern.
        if (request.mode === 'navigate') {
          return (await caches.match(self.registration.scope, { cacheName: CACHE })) ?? Response.error();
        }
        return Response.error();
      }),
  );
});
