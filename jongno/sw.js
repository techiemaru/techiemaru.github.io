// Offline support for https://techiemaru.com/jongno/ (no server, nothing is sent anywhere).
// - Pages: network first, so a new deploy shows up at once; the saved copy is used when offline.
// - Build files (/_next/static, hashed) and photos: saved copy first, they never change.
// - On install, the pages people need on the street are saved ahead of time with their CSS/JS.
// Bump VERSION to drop every saved copy (e.g. after changing this file's strategy).
const VERSION = "v1";
const CACHE = `jongno-${VERSION}`;
const BASE = "/jongno/";
const CORE = ["", "map/", "yajang/", "food/", "courses/", "tips/"];
const CORE_PAGES = [BASE, ...["ko", "en"].flatMap((l) => CORE.map((p) => `${BASE}${l}/${p}`))];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const assets = new Set();
      for (const url of CORE_PAGES) {
        try {
          const res = await fetch(url, { cache: "no-cache" });
          if (!res.ok) continue;
          const html = await res.clone().text();
          await cache.put(url, res);
          for (const m of html.matchAll(/["'](\/jongno\/_next\/static\/[^"'\s?]+)/g)) assets.add(m[1]);
        } catch {
          // Offline during install: whatever is visited later is still saved.
        }
      }
      await Promise.all([...assets].map((a) => cache.add(a).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("jongno-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;

  const immutable = url.pathname.startsWith(`${BASE}_next/static/`) || url.pathname.startsWith(`${BASE}photos/`);
  event.respondWith(immutable ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    // Page links carry no query, but RSC fetches for client navigation do: match without it.
    const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    throw err;
  }
}
