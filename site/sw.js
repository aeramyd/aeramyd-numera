// Æramyd Numera service worker: cache-first offline app shell.
const VERSION = "1.3.0";
const CACHE = "numera-" + VERSION;
const SHELL = [
  "./",
  "apple-touch-icon.png",
  "css/app.css",
  "favicon.ico",
  "favicon.svg",
  "fonts/Inter-OFL.txt",
  "fonts/inter-latin-ext-wght-normal.woff2",
  "fonts/inter-latin-wght-normal.woff2",
  "icons/aeramyd-numera-icon.svg",
  "icons/aeramyd-numera-mark-for-dark-backgrounds.svg",
  "icons/aeramyd-numera-mark-for-light-backgrounds.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-192.png",
  "icons/maskable-512.png",
  "icons/og.png",
  "index.html",
  "js/assist.js",
  "js/chartpanel.js",
  "js/charts.js",
  "js/chartview.js",
  "js/chartxml.js",
  "js/config.js",
  "js/dates.js",
  "js/functions.js",
  "js/grid.js",
  "js/icons.js",
  "js/keys.js",
  "js/main.js",
  "js/model.js",
  "js/numfmt.js",
  "js/print.js",
  "js/store.js",
  "js/support.js",
  "js/ui.js",
  "js/xlsx.js",
  "manifest.webmanifest",
  "vendor/exceljs.min.js",
  "vendor/fflate.min.js",
  "vendor/hyperformula.min.js"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("numera-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); return res; })
        .catch(() => caches.match("./").then((r) => r || caches.match("index.html"))),
    );
    return;
  }
  // Support checkout settings: always the network first. It is not in the offline shell.
  if (url.pathname.endsWith("/config.js") && !url.pathname.endsWith("/js/config.js")) { e.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true }))); return; }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
