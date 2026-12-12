/* vhouse service worker: installable app shell, offline fallback and cached static assets.
   Pages and API data always come from the network, so members never see someone else's or stale state. */
const VERSION = "vhouse-v1";
const STATIC = `${VERSION}-static`;
const IMAGES = `${VERSION}-images`;
const OFFLINE = "/offline";
const PRECACHE = [OFFLINE, "/pwa/icon-any-192.png", "/pwa/icon-maskable-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
}

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(cacheName)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(event, cacheName, limit) {
  const cached = await caches.match(event.request);
  const network = fetch(event.request).then(async (response) => {
    if (response.ok) {
      await (await caches.open(cacheName)).put(event.request, response.clone());
      await trim(cacheName, limit);
    }
    return response;
  });
  if (cached) {
    event.waitUntil(network.catch(() => undefined));
    return cached;
  }
  return network;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return (await event.preloadResponse) || await fetch(request);
      } catch {
        return (await caches.match(OFFLINE)) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (/^\/api\/projects\/[^/]+\/images\/[^/]+$/.test(url.pathname) || /^\/api\/makers\/[^/]+\/avatar$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, IMAGES, 150));
    return;
  }
  if (/^\/(pwa|brand|previews|sections|auth|demo|setup-examples)\//.test(url.pathname) || url.pathname === "/grain.png") {
    event.respondWith(staleWhileRevalidate(event, STATIC, 300));
  }
});
