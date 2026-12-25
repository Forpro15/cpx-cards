const CACHE = "kmle-841c517988";
const FILES = ["./", "index.html", "style.css?v=841c517988", "app.js?v=841c517988", "vault.json", "deck.enc?v=239c754edb", "manifest.webmanifest", "icon-192.png", "apple-touch-icon.png"];
const IMAGES = Array.from({ length: 82 }, (_, i) => `img/${i}.enc?v=239c754edb`);
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("kmle-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
  caches.open(CACHE).then(async c => { for (const f of IMAGES) if (!(await c.match(f))) await c.add(f).catch(() => {}); });   // 사진은 뒤에서 천천히
})()));
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const save = x => { if (x.ok) { const y = x.clone(); caches.open(CACHE).then(c => c.put(r.mode === "navigate" ? "index.html" : r, y)); } return x; };
  if (r.mode === "navigate" || u.pathname.endsWith("vault.json")) return e.respondWith(fetch(r).then(save).catch(() => caches.match(r.mode === "navigate" ? "index.html" : "vault.json")));
  e.respondWith(caches.match(r).then(h => h || fetch(r).then(save)));
});
