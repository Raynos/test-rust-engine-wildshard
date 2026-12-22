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
  // Once only, so a browser that refuses doesn't reload for ever. Where storage is refused, the window's
  // name lives through a load as well.
  const tried = "isolated-by-reload";
  const mark = {
    get: () => { try { return !!sessionStorage.getItem(tried); } catch { return window.name === tried; } },
    set: () => { try { sessionStorage.setItem(tried, "1"); } catch { window.name = tried; } },
    clear: () => { try { sessionStorage.removeItem(tried); } catch { if (window.name === tried) window.name = ""; } },
  };
  /** The loading screen says it, with a button to try again. */
  const refused = (why) => {
    mark.clear();
    const say = () => window.loadingScreen?.fail?.(`this browser gives no shared memory: ${why}`);
    if (document.readyState === "complete") say();
    else addEventListener("load", say, { once: true });
  };
  if (crossOriginIsolated) {
    mark.clear();
  } else if (!navigator.serviceWorker) {
    refused("it has no service workers");
  } else {
    navigator.serviceWorker.register("isolate.js").then(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((done) => {
          navigator.serviceWorker.addEventListener("controllerchange", done, { once: true });
          setTimeout(done, 3000);
        });
      }
      if (mark.get()) return refused("loading the page again didn't help");
      mark.set();
      location.reload();
    }).catch((e) => refused(String(e?.message ?? e)));
  }
}
