// GitHub Pages can't send the two headers that give a page shared memory. This file is both the
// page's script and the service worker that adds them. The page loads once more after the first visit.
if (typeof document === "undefined") {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
  self.addEventListener("fetch", (e) => {
    // Only the page and its workers need the headers. Everything else goes straight to the network.
    if (!["document", "worker", "sharedworker"].includes(e.request.destination)) return;
    e.respondWith(
      fetch(e.request).then((r) => {
        if (r.status === 0) return r;
        const headers = new Headers(r.headers);
        headers.set("Cross-Origin-Opener-Policy", "same-origin");
        headers.set("Cross-Origin-Embedder-Policy", "require-corp");
        headers.set("Cross-Origin-Resource-Policy", "same-origin");
        return new Response(r.body, { status: r.status, statusText: r.statusText, headers });
      }),
    );
  });
} else {
  // There is one world, and the engine opens it by itself. Links from before name one: that is only
  // taken away, and without a load. `loads.ts` checks that no address loads the page more than twice.
  const link = new URL(location.href);
  if (link.searchParams.has("world")) {
    link.searchParams.delete("world");
    history.replaceState(history.state, "", link);
  }
  const tried = "isolated-by-reload";
  if (crossOriginIsolated) {
    sessionStorage.removeItem(tried);
  } else if (!navigator.serviceWorker) {
    document.title = "This browser can't run the demo";
  } else {
    navigator.serviceWorker.register("isolate.js").then(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((done) => {
          navigator.serviceWorker.addEventListener("controllerchange", done, { once: true });
          setTimeout(done, 3000);
        });
      }
      // Once only, so a browser that refuses doesn't reload for ever.
      if (sessionStorage.getItem(tried)) return;
      sessionStorage.setItem(tried, "1");
      location.reload();
    });
  }
}
