/* Games Night service worker — offline caching.
 * Bump VERSION to force clients to drop old caches. */
const VERSION = "v6";
const CACHE = `gamesnight-${VERSION}`;
const PRECACHE = [
  "/",
  "/games/truth-or-dare",
  "/games/higher-or-lower",
  "/games/guess-my-pick",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/api/prompts/truth-or-dare",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Network fetch that gives up after `ms`, so a stalled connection can't hang a page change. */
function fetchWithTimeout(request, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(request, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetchWithTimeout(request, 8000);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const home = await cache.match("/");
      if (home) return home;
    }
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache admin, or live room data (it's polled every second).
  if (
    url.pathname.startsWith("/api/admin") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/api/rooms") ||
    url.pathname.startsWith("/api/hilo") ||
    url.pathname.startsWith("/api/pick") ||
    // Live match / room pages are unique per code — always straight from the network.
    /^\/games\/[^/]+\/(m|room)\//.test(url.pathname)
  )
    return;

  // Hashed build assets never change — serve from cache.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Pages, RSC payloads, public API data: fresh when online, cached when offline.
  if (
    request.mode === "navigate" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/games/") ||
    url.pathname === "/" ||
    /\.(png|svg|ico|webmanifest)$/.test(url.pathname)
  ) {
    event.respondWith(networkFirst(request));
  }
});
