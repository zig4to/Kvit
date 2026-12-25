/* Kvit — service worker.
   Potreben, da je aplikacijo mogoče namestiti kot PWA (Android Chrome zahteva
   registriran SW s "fetch" poslušalcem), poskrbi pa tudi za osnovno delovanje
   brez povezave.

   Strategija:
   - nespremenljiva sredstva /_next/static/* (hash v imenu) — predpomnilnik najprej;
   - vse ostalo (strani, RSC, ikone) — mreža najprej, predpomnilnik le kot rezerva.
   Ob spremembi te datoteke povečaj VERZIJA. */

const VERZIJA = "v2";
const CACHE = "kvit-" + VERZIJA;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase in tuje zahteve prepusti brskalniku

  // Nespremenljiva sredstva: iz predpomnilnika takoj, sicer prenesi in shrani.
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res && res.ok) {
              const kopija = res.clone();
              caches.open(CACHE).then((c) => c.put(req, kopija));
            }
            return res;
          })
      )
    );
    return;
  }

  // Ostalo: najprej mreža (svež odgovor), ob izpadu predpomnjena različica.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && req.mode === "navigate") {
          const kopija = res.clone();
          caches.open(CACHE).then((c) => c.put(req, kopija));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req)
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("/") : Response.error()))
      )
  );
});

// Obvestila (Web Push, 0028): strežnik pošlje { title, body, url, tag }.
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || "Kvit", {
      body: d.body || "",
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: d.tag,
      data: { url: d.url || "/" },
    })
  );
});

// Tap na obvestilo: obstoječe okno Kvita v ospredje (in na naslov), sicer novo.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "focus" in c) {
          return c.focus().then((w) => (w && "navigate" in w ? w.navigate(url) : w));
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
