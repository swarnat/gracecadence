const cacheName = "gemeinde-shell-v3";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll([
          "/manifest.webmanifest",
          "/icon-192.png",
          "/icon-512.png",
          "/offline.html",
        ]),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("gemeinde-shell-") && key !== cacheName,
            )
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/health"
  )
    return;
  if (event.request.mode === "navigate") {
    const offline = async () =>
      (await caches.match("/offline.html")) || Response.error();
    event.respondWith(
      self.navigator.onLine
        ? fetch(event.request, { cache: "no-store" }).catch(offline)
        : offline(),
    );
  } else if (url.pathname === "/icon-192.png") {
    event.respondWith(
      fetch(event.request).catch(
        async () => (await caches.match("/icon-192.png")) || Response.error(),
      ),
    );
  }
});
/** Shows the neutral text of a message; repeating it replaces the first one. */
self.addEventListener("push", (event) => {
  const { id, path, text } = event.data?.json() ?? {};
  event.waitUntil(
    self.registration.showNotification("Gemeindeplanung", {
      body: text,
      tag: id,
      icon: "/icon-192.png",
      data: { path },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const address = new URL(
    event.notification.data?.path ?? "/",
    self.location.origin,
  ).href;
  const open = async () => {
    const [page] = await self.clients.matchAll({ type: "window" });
    if (!page) return self.clients.openWindow(address);
    await page.focus();
    return page.navigate(address);
  };
  event.waitUntil(open());
});
