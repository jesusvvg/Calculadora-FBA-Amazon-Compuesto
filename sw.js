var CACHE = "fba-calc-motor-scoring-v1-20261218-purchase-costs-80";
var ASSETS = [
  "./",
  "./index.html",
  "./disk-persistence.js",
  "./amazon-plan-expenses.js?v=65",
  "./jev-v1.js",
  "./jev-phase2.js",
  "./jev-phase3.js",
  "./jev-phase4-market.js",
  "./jev-phase5-rotation-risk.js",
  "./jev-phase6-engine.js",
  "./operations-v1.js",
  "./operations-v1.js?v=80",
  "./jev-financial-sync.js?v=62",
  "./jev-observer-contract.js",
  "./jev-observer-adapter.js",
  "./jev-observer-panel.js",
  "./data-tools.js?v=75",
  "./fba-verification.js?v=1",
  "./scanner-bridge.js?v=3",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== CACHE && k.startsWith("fba-calc-motor-scoring-v1-")) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).pathname.startsWith("/api/")) return;

  e.respondWith(
    fetch(e.request, {cache:"no-store"}).then(function (res) {
      if(res.ok){var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });}
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (r) {
        return r || (e.request.mode === "navigate" ? caches.match("./index.html") : Response.error());
      });
    })
  );
});
