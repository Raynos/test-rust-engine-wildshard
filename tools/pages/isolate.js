// The service worker of the online page. It does three things.
//
// It answers the page's address with the real page, page.html, and gives that and its workers the two headers
// for shared memory, which GitHub Pages can't send. On the first visit the page loads once more for that
// (`first.html`).
//
// And on that first visit it begins the download before the second load, so that the line never waits for
// it: it asks for everything in BEGIN at once, and gives each answer, as far as it has come, to the first
// one who asks for the same address. Then it forgets it. Nothing is fetched twice.
//
// And it keeps the page's own files, each under its name and its content's hash. The page says in its first
// lines which ones it goes with (`online.ts`). So a later visit asks the network for the page alone, 10 KB,
// and never gets a file of another release: without this, each file stays in the browser for its own 10 minutes.
// The world's own file is kept the same way. The zones aren't: the engine keeps those on disk itself.
//
// When the server asks for a pause (status 429 or 503), a page that was here before opens from what is kept. The page's
// own files wait here behind one pause for all, and the page hears of it. So do the four small files of the world that
// inhabitants and feet need, and the heroes. The engine sees to the world's other files itself.
const BEGIN = []; // `online.ts` puts the addresses here
/** The start picture of an upright phone. The page says that it is one: a service worker can't see the screen. */
const TALL = "", WIDE = "loading.webp";
/** What stands there while the server refuses the page and none is kept: `wait.html`. */
const WAIT = "";
/** Bytes that wait here for somebody to take them. Beyond that the browser holds the line back. */
const MOST = 16 << 20;
/** Milliseconds after which nobody will come any more, and the memory is given back. */
const PATIENCE = 20_000;
/** Milliseconds without a byte after which a file on its way counts as lost, and whoever waits asks for it anew. */
const QUIET = 5000;
/** Milliseconds that a new service worker leaves to the one before it. */
const AFTER = 30_000;

const KEPT = "page-files", DATA = /^data\/(world(-[\da-f]+)?\.(wsworld|kinds|traits|map)|[\w-]+\.(wshero|floor)|music-[\w-]+\.m4a)$/, OWN = /^(menu\/)?[\w-]+\.(js|css|wasm|webp)$/;
/** Every other file of the world but those that the engine keeps itself. This worker is still in control when the page of the next release
 *  comes, and that may go with files of a kind that nobody has thought of yet: release 50's knew no floors, so they came twice. So what
 *  stands in the page's list is kept, whatever it is called, and what doesn't is passed on. */
const BESIDE = /^data\/(?!.*\.(wshard|tables|bin)$)[\w.-]+$/;
/** They wait like the page's own. */
const SMALL = /^data\/[\w-]+\.(winds|water|carries|ways|wshero)$/;
/** Where a file is kept, and where the list of the page that was opened last is. */
const place = (name, hash) => new URL(`kept/${hash}/${name}`, self.registration.scope).href, LIST = ["list", "last"], PAGE = ["page", "last"];
/** The one page without the headers for shared memory, for a phone that changes its graphics. The menu goes there only if the
 *  answer has this mark: a service worker from before would give it the whole page under that name. */
const FRESH = "fresh.html", MARK = "x-fresh";
const sleep = (ms) => new Promise((go) => setTimeout(go, ms));
/** Hashes by name, of the page that was opened last. */
let goesWith = null;
const lastList = () => caches.open(KEPT).then((c) => c.match(place(...LIST))).then((r) => r?.json()).catch(() => null);

/** Reads the list out of the page while that is on its way. What an older page went with is thrown away. */
async function learn(page) {
  const text = await page.text(), said = /id="files">([^<]*)</.exec(text)?.[1], list = said ? JSON.parse(said) : null;
  const store = async () => {
    const c = await caches.open(KEPT), wanted = new Set(Object.entries(list).map(([name, hash]) => place(name, hash)));
    await c.put(place(...LIST), new Response(said));
    await c.put(place(...PAGE), new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } }));
    for (const last of [LIST, PAGE]) wanted.add(place(...last));
    for (const old of await c.keys()) if (!wanted.has(old.url)) await c.delete(old);
  };
  return { list, stored: list ? store().catch(() => {}) : null };
}

/** Keeps a file, if it is the one that the page goes with. `moved` is told whenever something of it comes. */
async function keep(name, hash, copy, moved) {
  const reader = copy.body.getReader(), parts = [];
  for (let part; !(part = await reader.read()).done; moved()) parts.push(part.value);
  const bytes = await new Blob(parts).arrayBuffer(), is = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes), 0, 8);
  if ([...is].map((b) => b.toString(16).padStart(2, "0")).join("") !== hash) return;
  const c = await caches.open(KEPT);
  await c.put(place(name, hash), new Response(bytes, { headers: { "content-type": copy.headers.get("content-type") ?? "" } }));
}

/** The browser has to come here each time, and not take what a page before this one was given. */
function ours(r) {
  const answer = isolated(r, r.body);
  answer.headers.set("Cache-Control", "no-cache");
  return answer;
}

const refuses = (r) => [429, 503].includes(r.status), STEPS = [5, 10, 20, 40];
const tell = async (slower) => { for (const page of await self.clients.matchAll({ includeUncontrolled: true })) page.postMessage({ slower }); };
/** While the server has asked for a pause: ends when it answers again. */
let pause = null;
/** Asks until the server doesn't refuse. All wait for the same pause, and then the one that began it goes ahead. */
async function patiently(ask, first = null) {
  while (pause && !first) await pause;
  let r = first ?? await ask(), over;
  if (!refuses(r)) return r;
  if (pause) return patiently(ask);
  pause = new Promise((go) => { over = go; });
  try {
    for (let turn = 0; refuses(r); turn++) {
      const wait = Math.max(Number(r.headers.get("retry-after")) || 0, STEPS[Math.min(turn, 3)] * (0.8 + Math.random() * 0.4));
      void tell(wait);
      await sleep(wait * 1000);
      r = await ask();
    }
    return r;
  } finally {
    pause = null;
    over();
    void tell(0);
  }
}

/** Files on their way into the cache, by name, and when something of each came last. */
const coming = new Map();
/** Waits until a file is in the cache. One that has stopped coming is given up: while it hangs, Chrome and Firefox
 *  let nobody else ask for the same address. */
async function arrived(name) {
  for (let file; (file = coming.get(name)); await Promise.race([file.stored, sleep(500)])) {
    if (Date.now() - file.at < QUIET) continue;
    file.stop();
    return void coming.delete(name);
  }
}

/** Files that somebody has asked for and that haven't begun to come. */
const asking = new Map();
/** One of the page's own files: what has begun already, or what is kept here, or from the network. */
async function own(name, request, taken, stop) {
  const hash = (await (goesWith ??= lastList()))?.[name];
  // Only the engine asks for the world, and again only when it has given up the first answer.
  if (!hash || DATA.test(name)) return ownNow(name, hash, request, taken, stop);
  // Two may ask for the same picture, and the second one waits until the first one has it.
  for (let other; !taken && (other = asking.get(name));) if (await Promise.race([other, sleep(QUIET).then(() => "late")])) break;
  let begins;
  const mine = new Promise((go) => { begins = go; });
  asking.set(name, mine);
  try {
    if (!taken) await arrived(name);
    return await ownNow(name, hash, request, taken, stop);
  } finally {
    if (asking.get(name) === mine) asking.delete(name);
    begins();
  }
}

async function ownNow(name, hash, request, taken, stop) {
  const kept = hash && !taken && await caches.open(KEPT).then((c) => c.match(place(name, hash))).catch(() => null);
  if (kept) return { answer: ours(kept) };
  // What the browser itself remembers may be from the last release: with `no-cache` it asks if that still holds.
  const line = new AbortController(), first = taken && await taken, ask = () => get(request.url, hash ? "no-cache" : request.cache, line.signal);
  const r = OWN.test(name) || SMALL.test(name) ? await patiently(ask, first) : first ?? await ask();
  if (!hash || !r.ok) return { answer: ours(r) };
  const file = { at: Date.now(), stop: stop ?? (() => line.abort()) };
  file.stored = keep(name, hash, r.clone(), () => { file.at = Date.now(); }).catch(() => {}).finally(() => { if (coming.get(name) === file) coming.delete(name); });
  coming.set(name, file);
  return { answer: ours(r), stored: file.stored };
}

/** That page. The menu asks for it first, so it's here when the browser goes there. If it isn't all the same, the browser goes on
 *  to the page itself. */
async function fresh(request) {
  const goes = request.mode === "navigate", { scope } = self.registration;
  const r = await get(new URL(FRESH, scope).href, goes ? "force-cache" : "no-cache").catch(() => null);
  if (goes && !r?.ok) return Response.redirect(new URL(`./${new URL(request.url).search}`, scope).href);
  if (!r?.ok) return new Response(null, { status: 404 });
  return new Response(r.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", [MARK]: "1" } });
}

/** By address, without what stands behind a question mark: what was asked for and nobody has taken yet. */
const begun = new Map(), bare = (url) => url.replace(/\?.*/, "");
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
  const take = async () => {
    taken = true;
    const r = await answer;
    if (refuses(r)) return r;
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
  };
  begun.set(bare(url), Object.assign(take, { stop: forget }));
  setTimeout(() => {
    if (taken) return;
    begun.delete(bare(url));
    forget();
  }, PATIENCE);
  return all;
}

let all = Promise.resolve(), stands = false;
self.addEventListener("install", (e) => {
  // The one before is still giving a page its files. Firefox ends it at once when the next one takes over: a file
  // on its way then ends too early, without an error, or comes from the browser's cache and the last release.
  if (self.registration.active) e.waitUntil(sleep(AFTER).then(() => self.skipWaiting()));
  else self.skipWaiting();
  // Only on the very first visit: later the page finds its world on disk, and asks for what is new itself.
  if (!self.registration.active) all = Promise.all(BEGIN.map((name) => begin(new URL(stands && bare(name) === WIDE ? TALL : name, self.registration.scope).href)));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data === "begin tall" && TALL) {
    // The page may say so before the download begins, or just after: then nobody will take the wide one.
    stands = true;
    const address = (name) => new URL(name, self.registration.scope).href, wide = begun.get(address(WIDE));
    if (wide) {
      begun.delete(address(WIDE));
      wide.stop();
      all = Promise.all([all, begin(address(TALL))]);
    }
  }
  if (e.data === "begin" || e.data === "begin tall") e.waitUntil(all);
  // A page that has shared memory and no service worker: `loading.js`.
  if (e.data === "take over") e.waitUntil(self.clients.claim());
});

/** Asked anew by address. When a page is loaded again, Safari asks for the worker's script with a condition of
 *  its own ("only if it changed"), and the answer to that, 304 without a body, can't be passed on: the worker
 *  then never starts, and its error has no words. This way the browser's own cache sees to it. */
const get = (url, cache, signal) => fetch(url, { cache: cache === "only-if-cached" ? "default" : cache, signal });

self.addEventListener("fetch", (e) => {
  const { request } = e, page = request.mode === "navigate", scope = self.registration.scope;
  if (bare(request.url) === new URL(FRESH, scope).href) return e.respondWith(fresh(request));
  const url = page ? new URL("page.html", scope).href : request.url;
  // `no-store` is how the menu looks at the start of a file that somebody else needs whole.
  const plain = request.method === "GET" && !request.headers.has("range") && (page || request.cache !== "no-store");
  const take = plain && begun.get(bare(url));
  if (take) begun.delete(bare(url));
  const taken = take ? take().catch(() => fetch(url)) : null;
  if (page) {
    // The browser may still have the page of the last release, for ten minutes, and the zones are of the new one by
    // then: they don't fit together, and in Safari loading again gives the same page. So the server is always asked
    // whether it still holds. Without a line there is what the browser has.
    const newest = (address) => get(address, "no-cache").catch(() => get(address, "force-cache"));
    // An online page from before, or after, may have no page.html: then the address itself is the page.
    const asked = taken ?? newest(url).then((r) => (r.ok || refuses(r) ? r : newest(request.url)));
    // What is kept goes with the files that are kept.
    const before = () => caches.open(KEPT).then((c) => c.match(place(...PAGE))).catch(() => null);
    const wait = () => new Response(WAIT, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    const answer = asked.then(async (r) => (refuses(r) ? await before() ?? wait() : r));
    const both = answer.then((r) => ({ copy: r.ok ? r.clone() : null, answer: r.status === 0 ? r : isolated(r, r.body) }));
    const learned = both.then(({ copy }) => copy && learn(copy)).catch(() => null);
    goesWith = learned.then((l) => l?.list ?? null);
    e.waitUntil(learned.then((l) => l?.stored));
    return e.respondWith(both.then((b) => b.answer));
  }
  // The page's addresses end in ?v= and the hash, but others ask for a file by its bare name.
  const name = url.startsWith(scope) ? bare(url).slice(scope.length) : "";
  if (plain && (OWN.test(name) || DATA.test(name) || SMALL.test(name) || BESIDE.test(name))) {
    const file = own(name, request, taken, take?.stop);
    e.waitUntil(file.then((f) => f.stored).catch(() => {}));
    return e.respondWith(file.then((f) => f.answer));
  }
  if (taken) return e.respondWith(taken);
  // Only the page and its workers need the headers. Everything else goes straight to the network.
  if (!["worker", "sharedworker"].includes(request.destination)) return;
  e.respondWith(get(url, request.cache).then((r) => (r.status === 0 ? r : isolated(r, r.body))));
});
