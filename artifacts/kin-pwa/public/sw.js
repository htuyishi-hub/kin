/* KINN PWA worker. Never cache API, auth, Supabase, LiveKit, or member data. */
const CACHE_NAME = "kinn-static-v1";
const APP_ROOT = "/";
const STATIC_PREFIXES = ["/assets/", "/_expo/static/"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(APP_ROOT)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("kinn-static-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});


self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof payload.title === "string" && payload.title.trim()
    ? payload.title.trim()
    : "KINN";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "You have a new update.",
    icon: "/pwa-icon.png",
    badge: "/pwa-icon.png",
    tag: typeof payload.tag === "string" ? payload.tag : "kinn-update",
    renotify: true,
    // Supported browsers (notably Android Chromium) can vibrate for web push.
    // The OS/browser still controls whether vibration and notification sound are enabled.
    vibrate: [250, 120, 250],
    data: { url: typeof payload.url === "string" ? payload.url : "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = typeof event.notification.data?.url === "string"
    ? event.notification.data.url
    : "/";
  const target = new URL(rawUrl, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        if ("navigate" in client && client.url !== target.href) await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.includes("/rest/v1/") || url.pathname.includes("/storage/v1/")) return;

  if (request.mode === "navigate" && url.pathname.startsWith(APP_ROOT)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(APP_ROOT)) || Response.error()));
    return;
  }

  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    })());
  }
});
