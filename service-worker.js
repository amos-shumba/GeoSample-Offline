
const CACHE_NAME = "geosample-identity-v11";

const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./database.js",
  "./qrcode.min.js",
  "./app.js",
  "./manifest.json"
];

/* =====================================
   INSTALL NEW APPLICATION CACHE
===================================== */
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
  );

  self.skipWaiting();
});

/* =====================================
   ACTIVATE NEW VERSION
===================================== */
self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name =>
            name.startsWith("geosample-identity-") &&
            name !== CACHE_NAME
          )
          .map(name => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

/* =====================================
   SERVE APPLICATION FILES
===================================== */
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const requestURL = new URL(event.request.url);

  if (requestURL.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(event.request);

        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === "basic"
        ) {
          const cache = await caches.open(CACHE_NAME);

          await cache.put(
            event.request,
            networkResponse.clone()
          );
        }

        return networkResponse;

      } catch (error) {
        const cachedResponse = await caches.match(event.request);

        if (cachedResponse) {
          return cachedResponse;
        }

        if (event.request.mode === "navigate") {
          const cachedPage = await caches.match("./index.html");

          if (cachedPage) return cachedPage;
        }

        return new Response("Resource unavailable offline.", {
          status: 503,
          headers: {
            "Content-Type": "text/plain"
          }
        });
      }
    })()
  );
});
