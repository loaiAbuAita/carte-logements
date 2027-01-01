// Garde l'appli sur le téléphone : elle s'ouvre tout de suite, même sans réseau. Aucune donnée personnelle ici.
const VERSION = "c13a265acc", FICHIERS = ["./", "app.js", "config.js", "style.css", "manifest.webmanifest", "carte/maplibre-gl-csp.js", "carte/maplibre-gl-csp-worker.js", "carte/maplibre-gl.css", "icones/192.png", "icones/iphone.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
