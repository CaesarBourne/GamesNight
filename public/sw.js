/* Games Night service worker — offline caching + lock-screen turn alerts (Web Push).
 * Bump VERSION to force clients to drop old caches. */
const VERSION = "v7";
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
    url.pathname.startsWith("/api/push") ||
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

/* ── Push: "your turn" alerts ───────────────────────────── */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Games Night", {
      body: data.body || "It's your turn!",
      tag: data.tag || "games-night",
      renotify: true, // buzz again even if an older alert for this game is still showing
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      vibrate: [250, 120, 250, 120, 400],
      data: { url: data.url || "/" },
    }),
  );
});

// Tapping the alert opens the game (or brings an open tab of it to the front).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).pathname === url.pathname);
      if (open) return open.focus();
      return self.clients.openWindow(url.href);
    }),
  );
});
