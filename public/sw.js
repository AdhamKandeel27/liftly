/* Liftly service worker.
 *
 * Rules:
 * - Never touches /api/* or any non-GET request: data always comes from the
 *   network (and the app's own IndexedDB), never from this cache.
 * - Pages: network first, falling back to the cached app shell when offline.
 *   Pages contain no personal data (it lives in IndexedDB), and only real 200
 *   responses are cached, never the /unlock redirect.
 * - Hashed build assets: cache first (they are immutable).
 * - Public exercise images from Supabase Storage: stale-while-revalidate.
 */
const VERSION = "v1";
const PAGES = `liftly-pages-${VERSION}`;
const ASSETS = `liftly-assets-${VERSION}`;
const IMAGES = `liftly-images-${VERSION}`;
const SHELL = ["/", "/history", "/progress", "/program", "/settings", "/workout", "/run"];
const MAX_IMAGES = 80;

async function cachePages() {
  const cache = await caches.open(PAGES);
  const assets = await caches.open(ASSETS);
  const wanted = new Set(["/manifest.webmanifest", "/favicon.svg"]);
  await Promise.all(
    SHELL.map(async (path) => {
      try {
        const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
        if (!res.ok || res.redirected || res.type !== "basic") return; // locked: don't cache /unlock
        const html = await res.clone().text();
        for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) wanted.add(m[0]);
        await cache.put(path, res);
      } catch {
        /* offline during install: fill later */
      }
    }),
  );
  // So every page also works offline even if it was never opened.
  await Promise.all(
    [...wanted].map(async (u) => {
      try {
        if (await assets.match(u)) return;
        const res = await fetch(u);
        if (res.ok) await assets.put(u, res);
      } catch {
        /* ignore */
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(cachePages().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES, ASSETS, IMAGES]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "warm") event.waitUntil(cachePages());
});

async function trimImages() {
  const cache = await caches.open(IMAGES);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_IMAGES; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Public exercise images (cross-origin Supabase Storage).
  if (url.pathname.includes("/storage/v1/object/public/exercise-media/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGES);
        const cached = await cache.match(req);
        const network = fetch(req)
          .then(async (res) => {
            if (res.ok || res.type === "opaque") {
              await cache.put(req, res.clone());
              trimImages();
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })(),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cached
  if (url.pathname === "/unlock" || url.searchParams.has("key")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSETS);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })(),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES);
        try {
          const res = await fetch(req);
          // Cache only genuine page responses for the shell path (ignoring ?id=...).
          if (res.ok && !res.redirected && res.type === "basic" && SHELL.includes(url.pathname)) {
            await cache.put(url.pathname, res.clone());
          }
          return res;
        } catch {
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/")) ||
            new Response("<h1>Offline</h1><p>Open the app once online to install it.</p>", {
              status: 503,
              headers: { "Content-Type": "text/html" },
            })
          );
        }
      })(),
    );
  }
});
