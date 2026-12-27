// Starts a worker whose script the browser refuses to start as a worker. Safari deletes the service worker of a page that nobody has
// touched, some 5 s after its first start. Without it GitHub's server sends no headers for shared memory, and such a page may only
// start workers that have them. A worker from a blob has those of the page, and it may read the script as any other file.
// `live.rs` and `makers.js` put `address`, the script's own, in front of this.
const early = [], real = self.fetch;
// A blob's address leads nowhere, so what the script asks for goes out from its own.
self.fetch = (what, ...more) => real(typeof what === "string" ? new URL(what, address) : what, ...more);
self.onmessage = (e) => early.push(e);
real(address).then(async (r) => {
  if (!r.ok) throw new Error(`status ${r.status}`);
  (0, eval)(`${await r.text()}\n//# sourceURL=${address}`);
  // The script takes only the first message there, and puts another function in its place.
  for (const e of early) self.onmessage(e);
}).catch((e) => setTimeout(() => { throw e; })); // as an error of the worker, which the page hears
