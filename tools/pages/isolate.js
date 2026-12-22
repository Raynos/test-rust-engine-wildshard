// The service worker of the online page. It does two things.
//
// It answers the page's address with the real page, page.html, and gives that and its workers the two headers
// for shared memory, which GitHub Pages can't send. On the first visit the page loads once more for that
// (`first.html`).
//
// And on that first visit it begins the download before the second load, so that the line never waits for
// it: it asks for everything in BEGIN at once, and gives each answer, as far as it has come, to the first
// one who asks for the same address. Then it forgets it. Nothing is fetched twice, and nothing is kept.
const BEGIN = []; // `online.ts` puts the addresses here
/** Bytes that wait here for somebody to take them. Beyond that the browser holds the line back. */
const MOST = 16 << 20;
/** Milliseconds after which nobody will come any more, and the memory is given back. */
const PATIENCE = 20_000;

/** By address: what was asked for and nobody has taken yet. */
const begun = new Map();
let waiting = 0;

/** The same answer with the headers for shared memory. */
function isolated(r, body) {
  const headers = new Headers(r.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  // The bytes are unpacked by now.
  for (const name of ["content-encoding", "content-length"]) headers.delete(name);
  return new Response([204, 205, 304].includes(r.status) ? null : body, { status: r.status, statusText: r.statusText, headers });
}

function begin(url) {
  const stop = new AbortController(), parts = [];
  let over = false, wrong = null, taken = false, wake = () => {}, room = () => {};
  const forget = () => {
    stop.abort();
    waiting -= parts.splice(0).reduce((n, p) => n + p.length, 0);
    room();
  };
  const answer = fetch(url, { signal: stop.signal });
  const all = answer.then(async (r) => {
    if (!r.ok || !r.body) throw new Error(`status ${r.status}`);
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      waiting += value.length;
      wake();
      while (waiting > MOST) await new Promise((go) => { room = go; });
    }
  }).catch((e) => { wrong = e; }).finally(() => { over = true; wake(); });
  begun.set(url, async () => {
    taken = true;
    const r = await answer;
    if (!r.ok) return fetch(url);
    return isolated(r, new ReadableStream({
      async pull(to) {
        while (!parts.length && !over) await new Promise((go) => { wake = go; });
        const part = parts.shift();
        if (!part) return wrong ? to.error(wrong) : to.close();
        waiting -= part.length;
        to.enqueue(part);
        if (waiting <= MOST) room();
      },
      cancel: forget,
    }));
  });
  setTimeout(() => {
    if (taken) return;
    begun.delete(url);
    forget();
  }, PATIENCE);
  return all;
}

let all = Promise.resolve();
self.addEventListener("install", () => {
  self.skipWaiting();
  // Only on the very first visit: later the page finds its world on disk, and asks for what is new itself.
  if (!self.registration.active) all = Promise.all(BEGIN.map((name) => begin(new URL(name, self.registration.scope).href)));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => { if (e.data === "begin") e.waitUntil(all); });

self.addEventListener("fetch", (e) => {
  const { request } = e, page = request.mode === "navigate";
  const url = page ? new URL("page.html", self.registration.scope).href : request.url;
  // `no-store` is how the menu looks at the start of a file that somebody else needs whole.
  const take = request.method === "GET" && !request.headers.has("range") && (page || request.cache !== "no-store") && begun.get(url);
  if (take) {
    begun.delete(url);
    return e.respondWith(take().catch(() => fetch(url)));
  }
  // Only the page and its workers need the headers. Everything else goes straight to the network.
  if (!page && !["worker", "sharedworker"].includes(request.destination)) return;
  // Asked anew by address. When a page is loaded again, Safari asks for the worker's script with a condition
  // of its own ("only if it changed"), and the answer to that, 304 without a body, can't be passed on: the
  // worker then never starts, and its error has no words. This way the browser's own cache sees to it.
  const get = (from) => fetch(from, { cache: request.cache === "only-if-cached" ? "default" : request.cache });
  // An online page from before, or after, may have no page.html: then the address itself is the page.
  const answer = get(url).then((r) => (page && !r.ok ? get(request.url) : r));
  e.respondWith(answer.then((r) => (r.status === 0 ? r : isolated(r, r.body))));
});
