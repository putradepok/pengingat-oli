const CACHE_NAME = "oil-tracker-v1";

const urlsToCache = [
  "/oil-reminder-app/",
  "/oil-reminder-app/index.html",
  "/oil-reminder-app/style.css",
  "/oil-reminder-app/app.js",
  "/oil-reminder-app/manifest.json",
  "/oil-reminder-app/icons/icon-192.png",
  "/oil-reminder-app/icons/icon-512.png"
];

// install service worker
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log("Cache dibuka");
        return cache.addAll(urlsToCache);
      })
  );
});

// activate (hapus cache lama)
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cache => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        })
      );
    })
  );
});

// fetch (ambil dari cache dulu)
self.addEventListener("fetch", event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        return response || fetch(event.request);
      })
  );
});