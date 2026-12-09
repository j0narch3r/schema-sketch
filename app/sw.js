// Makes the hosted app load with no connection after the first visit.
// Network first, so a new version shows on the next online load; the cache is the offline fallback.
// ponytail: one cache, never pruned. Bump CACHE and delete old ones in "activate" if files are renamed often.
const CACHE = "schema-sketch-1";
const FILES = ["./", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "parser.js", "vendor/dagre.min.js", "sample_schemas/samples.js",
  "vendor/fonts/plex-sans.woff2", "vendor/fonts/plex-mono-400.woff2", "vendor/fonts/plex-mono-600.woff2"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
