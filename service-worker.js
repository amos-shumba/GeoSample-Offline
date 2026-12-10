
const CACHE_NAME = "geosample-identity-v10";

const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./database.js",
  "./qrcode.min.js",
  "./app.js",
  "./manifest.json"
];

/* INSTALL NEW APPLICATION CACHE */
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
  );

  self.skipWaiting();
});

/* ACTIVATE NEW VERSION */
self.addEventListener("activate", event => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),

      caches.keys().then(cacheNames =>
        Promise.all(
          cacheNames
            .filter(name =>
              name.startsWith("geosample-identity-") &&
              name !== CACHE_NAME
            )
            .map(name => caches.delete(name))
        )
      )
    ])
  );
});

/* SERVE APPLICATION FILES */
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const requestURL = new URL(event.request.url);

  if (requestURL.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then(networkResponse => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === "basic"
        ) {
          const copy = networkResponse.clone();

          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, copy);
          });
        }

        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(event.request);

        if (cachedResponse) return cachedResponse;

        if (event.request.mode === "navigate") {
          return caches.match("./index.html");
        }

        return new Response("Resource unavailable offline.", {
          status: 503
        });
      })
  );
});
