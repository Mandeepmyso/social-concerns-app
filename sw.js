// Keeps the app itself and pictures already seen, so it opens without internet.
const SHELL = "shell-v14", PICS = "pics-v1", MAX = 200;
const FILES = ["./", "styles.css", "app.js", "manifest.webmanifest", "data/videos.json", "data/start.json", "data/books.json", "icons/logo.png", "icons/icon-192.png",
  "fonts/Anton-Regular.woff2", ...["500", "700", "800"].flatMap(w => [`fonts/MuktaMahee-${w}.woff2`, `fonts/MuktaMaheeLatin-${w}.woff2`])];
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== SHELL && x !== PICS).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin === location.origin) {            // always ask the server, so page and code match; saved copy when offline
    e.respondWith(caches.open(SHELL).then(async c => {
      try { const r = await fetch(e.request.url, { cache: "no-cache" }); if (r.ok) c.put(e.request, r.clone()); return r; }
      catch { return (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? c.match("./") : Response.error()); }
    }));
  } else if (e.request.destination === "image" && /(blogger\.googleusercontent|bp\.blogspot|ytimg)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(PICS).then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok || r.type === "opaque") { await c.put(e.request, r.clone()).catch(() => {}); const k = await c.keys(); if (k.length > MAX) await c.delete(k[0]); }
      return r;
    }));
  }
});
