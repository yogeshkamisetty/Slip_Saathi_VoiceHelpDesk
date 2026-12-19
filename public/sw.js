// Slip Saathi Offline-First Service Worker (App Shell + Lazy Language Audio Cache)
const SHELL_CACHE = "slip-saathi-shell-v4";
const AUDIO_CACHE = "slip-saathi-audio-v1";

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.png",
  "/logo.png",
  "/logo.svg",
  "/sample-passbook.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== AUDIO_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "PRELOAD_AUDIO_URLS" && Array.isArray(data.urls)) {
    const urls = data.urls.filter((u) => typeof u === "string" && u.length > 0);
    const CONCURRENCY = 4;
    event.waitUntil(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        let cursor = 0;
        const worker = async () => {
          while (cursor < urls.length) {
            const url = urls[cursor++];
            try {
              const match = await cache.match(url);
              if (!match) {
                const res = await fetch(url);
                if (res.ok) await cache.put(url, res);
              }
            } catch {
              // Skip unavailable clips gracefully
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker()),
        );
      }),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache /api calls if remote mode is ever enabled
  if (url.pathname.startsWith("/api/")) return;

  // Lazy cache-first for pre-baked MP3 audio clips
  if (url.pathname.includes("/audio/") && url.pathname.endsWith(".mp3")) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) {
          cache.put(req, fresh.clone());
        }
        return fresh;
      }),
    );
    return;
  }

  // SPA navigation fallback to cached index.html when offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("/index.html").then((hit) => hit || Response.error())),
    );
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    }),
  );
});
