// Asayu device test: a service worker only so the page can be installed.
// It caches nothing and never touches caches: the origin is shared with Carry, Minamo and other apps.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => event.respondWith(fetch(event.request)));
