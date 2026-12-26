/* vhouse service worker: installable app shell, offline fallback and cached static assets.
   Pages and API data always come from the network, so members never see someone else's or stale state. */
const VERSION = "vhouse-v2";
const STATIC = `${VERSION}-static`;
const IMAGES = `${VERSION}-images`;
const OFFLINE = "/offline";
const PRECACHE = [OFFLINE, "/pwa/icon-any-192.png", "/pwa/icon-maskable-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("vhouse-") && !key.startsWith(VERSION)) await caches.delete(key);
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


// Device push is separate from the normal inbox and never contains private
// account data. Even malformed payloads show a generic notice; iOS Web Push
// requires a user-visible notification for each delivered push.
const inboxPath = /^\/(en|fa|ru)\/notifications(?:#notification-([A-Za-z0-9_-]{1,120}))?$/;
const pushFallback = {
  en: ["New V-House notification", "Open V-House to see your new notification."],
  fa: ["اعلان جدید V-House", "برای دیدن اعلان جدید، V-House را باز کنید."],
  ru: ["Новое уведомление V-House", "Откройте V-House, чтобы посмотреть новое уведомление."],
};
function safeInboxPath(value) {
  return typeof value === "string" && inboxPath.test(value) ? value : null;
}
function deviceNotice(data) {
  const lang = typeof data?.locale === "string" && Object.hasOwn(pushFallback, data.locale) ? data.locale : "en";
  const fallback = { title: pushFallback[lang][0], body: pushFallback[lang][1], lang,
    href: "/" + lang + "/notifications", tag: "vhouse-notice-generic" };
  const href = safeInboxPath(data?.href);
  const match = href && inboxPath.exec(href);
  if (data?.v !== 1 || !match?.[2] || match[1] !== lang || data.tag !== "vhouse-notice-" + match[2] ||
      typeof data.title !== "string" || typeof data.body !== "string" || !data.title.trim() || !data.body.trim() ||
      data.title.length > 160 || data.body.length > 480 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(data.title + data.body)) return fallback;
  return { title: data.title, body: data.body, lang, href, tag: data.tag };
}

let badgeGeneration = 0;
async function setBadge(count) {
  try {
    if (Number.isSafeInteger(count) && count > 0) await self.navigator.setAppBadge?.(count);
    else await self.navigator.clearAppBadge?.();
  } catch { /* OS badges are optional. */ }
}
async function refreshBadge() {
  const generation = ++badgeGeneration;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("/api/hub/notifications/unread-count", { credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal });
    const result = response.ok ? await response.json() : null;
    if (generation === badgeGeneration) await setBadge(result?.badgeEnabled === true ? result.unreadCount : 0);
  } catch { if (generation === badgeGeneration) await setBadge(0); }
  finally { clearTimeout(timer); }
}
async function tellWindows(type, except) {
  for (const client of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
    if (client.id !== except && new URL(client.url).origin === self.location.origin) client.postMessage({ type });
  }
}

self.addEventListener("push", event => {
  event.waitUntil((async () => {
    let payload;
    try { payload = event.data?.json(); } catch { /* Generic fallback. */ }
    const notice = deviceNotice(payload);
    await self.registration.showNotification(notice.title, {
      body: notice.body, lang: notice.lang, dir: notice.lang === "fa" ? "rtl" : "ltr",
      tag: notice.tag, renotify: false, icon: "/pwa/icon-any-192.png",
      data: { href: notice.href },
    });
    await Promise.all([refreshBadge(), tellWindows("vhouse:notification-incoming")]);
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const href = safeInboxPath(event.notification.data?.href) || "/en/notifications";
    const target = new URL(href, self.location.origin);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Reuse an existing inbox only. Do not replace a tab with an unsaved
    // project, draft or OAuth flow merely because a notice was clicked.
    const inbox = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === target.origin && (/^\/(?:en\/|fa\/|ru\/)?notifications\/?$/).test(url.pathname);
    });
    if (inbox) {
      const navigated = await inbox.navigate(target.href).catch(() => null);
      if (navigated) { await navigated.focus(); return; }
    }
    await self.clients.openWindow(target.href);
  })());
});

async function previousIdentity(subscription) {
  const data = subscription?.toJSON();
  if (!data?.endpoint || !data.keys?.p256dh || !data.keys?.auth) return null;
  const canonical = new URL(data.endpoint).href + "\n" + data.keys.p256dh.replace(/=+$/, "") + "\n" + data.keys.auth.replace(/=+$/, "");
  const bytes = await self.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

self.addEventListener("pushsubscriptionchange", event => {
  event.waitUntil((async () => {
    const previousEndpoint = event.oldSubscription?.endpoint;
    if (previousEndpoint) try {
      // A vendor-provided rotation may update only an already enrolled
      // session. If no new subscription was supplied, revoke the old one.
      // Never manufacture a new permission or transfer an account here.
      const previousFingerprint = await previousIdentity(event.oldSubscription);
      if (previousFingerprint) await fetch("/api/hub/notification-push/subscription", {
        method: event.newSubscription ? "PATCH" : "DELETE",
        credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(event.newSubscription ? { previousEndpoint, previousFingerprint, subscription: event.newSubscription.toJSON() } : { previousEndpoint, previousFingerprint }),
      });
    } catch { /* The settings screen can recover an unregistered device. */ }
    await Promise.all([refreshBadge(), tellWindows("vhouse:notification-device-changed")]);
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "vhouse:session-changed") return;
  event.waitUntil((async () => {
    // A logout/account switch may race a previous badge fetch. Invalidate
    // its response immediately and let authenticated foreground tabs refresh.
    badgeGeneration++;
    await setBadge(0);
    await tellWindows("vhouse:session-sync", event.source?.id);
  })());
});
