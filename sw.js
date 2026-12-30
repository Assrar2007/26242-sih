// App-shell cache. Bump CACHE_VERSION whenever a cached file changes; the page
// then shows "A new version is ready" and the user chooses when to reload.
const CACHE_VERSION = "v8";
const CACHE_NAME = `kaushal-setu-shell-${CACHE_VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./icon.svg",
  "./src/main.js",
  "./src/data.js",
  "./src/domain.js",
  "./src/core/agreement.js",
  "./src/core/cases.js",
  "./src/core/intake.js",
  "./src/core/matching.js",
  "./src/core/portability.js",
  "./src/core/scoring.js",
  "./src/core/storage.js",
  "./src/core/sync.js",
  "./src/ui/app.js",
  "./src/ui/html.js",
  "./src/ui/views/assess.js",
  "./src/ui/views/cases.js",
  "./src/ui/views/data.js",
  "./src/ui/views/intake.js",
  "./src/ui/views/match.js",
  "./src/ui/views/quality.js",
  "./src/ui/views/review.js",
  "./src/ui/views/workspace.js"
];

self.addEventListener("install", event => {
  // No automatic skipWaiting: an update waits until the page asks for it.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("kaushal-setu-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.match("./index.html").then(cached => cached || fetch(request)));
    return;
  }
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
