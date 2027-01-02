// Carry service worker: offline start, nothing else.
// Network first, cache as fallback: online always the newest version (no stale app after a
// deploy), offline the last version that was loaded. A slow network gets 3 seconds, then the
// cached version answers and the network response only updates the cache for the next start.
// Files with a content hash in their name never change, so they come from the cache first.
// Only registered in production builds.
const CACHE = 'carry';
const NETWORK_TIMEOUT = 3000;

// Build files with a content hash in their name, e.g. main-SWOATOGQ.js or styles-3EKIOEEX.css.
const HASHED = /\/[a-z]+-[A-Z0-9]{8}\.(?:js|css)$/;
// Same for the self-hosted fonts (referenced from the CSS, so not cleaned up by HASHED).
const IMMUTABLE = /-[A-Z0-9]{8}\.(?:js|css|woff2)$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (IMMUTABLE.test(new URL(request.url).pathname)) {
    event.respondWith(cacheFirst(event, request));
    return;
  }
  const network = fetch(request);
  // Stores whatever the network brings, even if the cache answered first.
  event.waitUntil(network.then((response) => store(request, response)).catch(() => {}));
  event.respondWith(networkFirst(request, network));
});

async function networkFirst(request, network) {
  // Offline: "?add=…" links must still find the cached app page.
  const cached = () => caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  const slow = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT)).then(cached);
  try {
    // The cache only wins after the timeout, and only if it has a copy (else keep waiting).
    return (await Promise.race([network, slow])) ?? (await network);
  } catch {
    return (await cached()) ?? Response.error();
  }
}

async function cacheFirst(event, request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  event.waitUntil(store(request, response));
  return response;
}

async function store(request, response) {
  // Opaque: cross-origin responses without CORS; still worth keeping for offline.
  if (!response.ok && response.type !== 'opaque') return;
  const copy = response.clone(); // now, before the page reads the body
  const cache = await caches.open(CACHE);
  if (request.mode !== 'navigate') {
    await cache.put(request, copy);
    return;
  }
  // A new app page replaces the cached one only together with its build files. Otherwise a deploy
  // that arrives in the background (slow network: the cached page answered) would leave a page
  // whose scripts are missing – offline a blank screen. If a file fails, the old page stays.
  // Stored without its query ("?add=…", a share): one copy of the page, read with ignoreSearch (step 96).
  const html = await copy.clone().text();
  const page = new URL(request.url);
  page.search = '';
  // Another page beside the app (praxis.html): only kept. It names none of the app's build files, so the
  // cleaning below would throw them all out – offline a blank Carry.
  if (!/\/(?:index\.html)?$/.test(page.pathname)) {
    await cache.put(page.href, copy);
    return;
  }
  await cacheBuildFiles(cache, html, page.href);
  await cache.put(page.href, copy);
  await removeOutdated(cache, html, page.pathname);
}

// The hashed files the page references: scripts, styles and the fonts in its inline CSS.
async function cacheBuildFiles(cache, html, pageUrl) {
  for (const name of new Set(html.match(/[\w./-]+-[A-Z0-9]{8}\.(?:js|css|woff2)/g))) {
    const url = new URL(name, pageUrl).href;
    if (await cache.match(url)) continue;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await cache.put(url, response);
  }
}

// After a deploy the old hashed files are never requested again: drop the ones the freshly
// loaded page no longer references, so the cache does not grow with every deploy. Copies of the
// page with a query (stored before step 96, one per share) go too: offline, such an old copy could
// answer with build files that are long gone – a blank page.
async function removeOutdated(cache, html, pagePath) {
  for (const cached of await cache.keys()) {
    const url = new URL(cached.url);
    const oldBuild = HASHED.test(url.pathname) && !html.includes(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));
    if (oldBuild || (url.pathname === pagePath && url.search)) await cache.delete(cached);
  }
}
