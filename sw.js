const CACHE_NAME = "ntu-life-atlas-v12";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/tokens.css",
  "./css/app.css",
  "./css/deck.css",
  "./css/motion.css",
  "./js/config.js",
  "./js/state.js",
  "./js/map-engine.js",
  "./js/food-layer.js",
  "./js/toilet-layer.js",
  "./js/deck.js",
  "./js/motion.js",
  "./js/main.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        SHELL_ASSETS.map((url) =>
          fetch(url, { cache: "no-store" })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      ))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  const isCodeOrDoc = req.mode === "navigate" || /\.(html|css|js|json)$/i.test(url.pathname) || url.pathname.endsWith("/");

  // Always revalidate HTML/CSS/JS/JSON with server (bypasses iOS Safari stale HTTP cache)
  event.respondWith(
    fetch(isCodeOrDoc ? new Request(req, { cache: "no-cache" }) : req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
