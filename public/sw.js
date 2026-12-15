// Service worker: lets the installed app open without signal, and shows push
// notifications. Written by hand, no build step.
//
// Pages: network first, so an online phone always gets the latest; the copy
// kept on the phone is used only when the network fails. Pages hold no
// personal data (screens load it in the browser, through the signed-in
// session), so a kept page is the same for everyone.
// Scripts, styles and fonts under /_next/static: their names change with every
// build, so a kept copy is always right: cache first.
// Nothing else is touched: /api routes and the database are never cached here.

const VERSION = "v1";
const PAGES = `pages-${VERSION}`;
const STATIC = `static-${VERSION}`;
const SHELL = ["/home", "/add", "/expenses", "/balance", "/insights", "/plan", "/activity", "/settings", "/offline"];

const sameOrigin = (url) => url.origin === self.location.origin;
const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");
const isRsc = (req, url) => req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");

/** Keep a page and every script and style it names, so it can open offline. */
async function keepPage(path) {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await (await caches.open(PAGES)).put(path, res);
  const assets = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || []);
  const cache = await caches.open(STATIC);
  await Promise.all([...assets].map(async (a) => {
    if (await cache.match(a)) return;
    try {
      const r = await fetch(a);
      if (r.ok) await cache.put(a, r);
    } catch {
      /* a missing asset only matters offline; the page still opens online */
    }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all(SHELL.map((p) => keepPage(p).catch(() => {}))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (![PAGES, STATIC].includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!sameOrigin(url) || url.pathname.startsWith("/api/")) return;

  if (isStatic(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // In-app navigation data: try the network; offline, fail fast so the app
  // falls back to a full page load, which the branch below serves.
  if (isRsc(req, url)) {
    event.respondWith(fetch(req).catch(() => Response.error()));
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && !url.search) (await caches.open(PAGES)).put(url.pathname, res.clone());
        return res;
      } catch {
        const cache = await caches.open(PAGES);
        return (await cache.match(url.pathname)) || (await cache.match("/offline")) || Response.error();
      }
    })());
  }
});

/* ---------------------------------------------------------- notifications --- */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }
  event.waitUntil(self.registration.showNotification(data.title || "Something changed", {
    body: data.body || "",
    tag: data.tag,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/activity" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/activity", self.location.origin);
  if (!sameOrigin(target)) return;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of open) {
      if (sameOrigin(new URL(c.url))) {
        await c.focus();
        return c.navigate(target.href);
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
