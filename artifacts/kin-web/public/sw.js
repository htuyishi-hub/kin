const CACHE_NAME = 'kin-v1';

// Resolve URLs relative to the SW's own scope so the cache works
// regardless of what base path the app is deployed under.
const BASE = self.registration.scope; // e.g. "https://example.com/kin-web/"

const SHELL = [
  BASE,
  BASE + 'manifest.json',
  BASE + 'icons/icon-192.png',
  BASE + 'icons/icon-512.png',
];

// ── Install: pre-cache shell ─────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

// ── Activate: delete old caches ──────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ── Push: display private, concise notifications ──────────────────────
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim()
    : 'KINN';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : 'You have a new update.',
    icon: BASE + 'icons/icon-192.png',
    badge: BASE + 'icons/icon-192.png',
    vibrate: [180, 90, 180],
    tag: typeof payload.tag === 'string' ? payload.tag : 'kinn-update',
    renotify: true,
    data: {
      url: typeof payload.url === 'string' ? payload.url : '/',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ── Notification click: return to the relevant KINN screen ───────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(
    typeof event.notification.data?.url === 'string'
      ? event.notification.data.url
      : '/',
    self.location.origin,
  );
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        if ('navigate' in client && client.url !== target.href) {
          await client.navigate(target.href);
        }
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});

// ── Fetch: network-first, fall back to cache ─────────────────────────
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Never cache cross-origin or Supabase requests
  if (url.origin !== self.location.origin) return;
  if (url.hostname.includes('supabase.co')) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
