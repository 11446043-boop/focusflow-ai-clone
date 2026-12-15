const name = "focusflow-static-v1";
const safe = ["/offline.html", "/mark.svg", "/icon192.png", "/icon512.png"];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(name).then((c) => c.addAll(safe))),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    u.pathname.startsWith("/api/")
  )
    return;
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (safe.includes(u.pathname) && !u.search)
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
