// The inhabitants of a page that has no server. `build.sh` puts the glue code of `crates/life` in front of this file.
// It plays the server for `crates/client/src/live.rs`: the same messages in the same shared memory as `live.js`, but
// they come from the WebAssembly beside it, and nothing here asks the network for anything but this page's own files.
//
// While the line is gone or the server refuses, this waits and asks again. Whatever else goes wrong here ends this
// worker, and the world is as empty as it would be without it. Why, it says once: the page puts that in the console
// and in a report.

self.onmessage = async ({ data: first }) => {
  const { counters, times, lengths, mine, news, name, place, says, ask, hello, eyes, world, made, began, every, seed, phone } = first;
  // As in live.rs. WANTED: so many there should be. THERE: so many there are, and -2 when this has ended.
  const CAME = 0, SAID = 1, STOP = 2, CALLED = 3, WANTED = 4, THERE = 5, places = times.length, say = mine.length / says;

  const zones = [], waits = [];
  /** Zones and solid shapes, as the page has them. */
  self.onmessage = ({ data }) => (data.zone ? zones : waits).push(data);
  const end = (why) => {
    if (why) self.postMessage(String(why));
    Atomics.store(counters, THERE, -2);
    self.close();
  };
  const sleep = (ms) => new Promise((go) => setTimeout(go, ms));
  /** Seconds until a file is asked for again: after the line broke, and after the server refused. The last one stays. */
  const BREAKS = [1, 2, 4, 8, 15, 30], REFUSED = [5, 10, 20, 40];
  const file = async (path, kind) => {
    for (let times = 0; !Atomics.load(counters, STOP); times++) {
      const got = await fetch(path).catch(() => null);
      if (got && !got.ok && got.status !== 429 && got.status < 500) throw new Error(`${path}: ${got.status}`);
      const all = got?.ok ? await got[kind]().catch(() => null) : null;
      if (all !== null) return all;
      const steps = [429, 503].includes(got?.status) ? REFUSED : BREAKS, asked = Math.min(Number(got?.headers.get("retry-after")) || 0, 600);
      await sleep(Math.max(asked, steps[Math.min(times, steps.length - 1)] * (0.8 + Math.random() * 0.4)) * 1000);
    }
    end();                                                   // a real server answers by now, and nobody waits for these
    return new Promise(() => {});
  };
  let village;
  /** Zones whose own texts are here too, and what the page is told of a kind that it shall bring again. */
  const ready = [], FORGOTTEN = -1;
  let without = 0;
  /** What a zone says besides its file, and its ways. Where it has no ways nobody lives, and the first of those is told. */
  const learn = async (zone) => {
    try {
      const [walk, ways] = await Promise.all([file(`./data/${zone.zone}${made}.walk`, "text").catch(() => ""), file(`./data/${zone.zone}${made}.wsways`, "arrayBuffer")]);
      ready.push({ ...zone, walk, ways: new Uint8Array(ways) });
    } catch (e) {
      if (!without++) self.postMessage(String(e));
    }
  };
  /** The page's number of each zone, by the number here. */
  const numbers = new Map();
  /** What the page was asked for: its number of the zone, which shape, and when. */
  const open = new Map();
  try {
    const [code, plan] = await Promise.all([file("./life_bg.wasm", "arrayBuffer"), file(`./data/${world}.wsworld`, "arrayBuffer")]);
    await wasm_bindgen({ module_or_path: code });
    village = new wasm_bindgen.Village(new Uint8Array(plan), began, seed);
    if (phone) village.only_boards();
    village.hear(hello);
  } catch (e) {
    return end(e);
  }

  const now = () => performance.timeOrigin + performance.now() - began;
  let called = 0, said = 0, asks = 0, asked = 0, last = -Infinity, drew = 0, draws = 0;
  const tick = () => {
    if (Atomics.load(counters, STOP)) return end();
    const at = now();
    // A page that nobody sees draws nothing and says nothing. It stands still, and so do they: else their server would
    // take it for gone after 10 s, for good. The clock goes on, as a server's would.
    const n = Atomics.load(counters, SAID);
    if (n !== draws) [draws, drew] = [n, at];
    if (at - last < every * 0.5 || at - drew > 2000) return;
    last = at;
    zones.splice(0).forEach(learn);
    for (const { zone, root, movers, keys, kind, walk, ways } of ready.splice(0, 1)) {
      const number = village.open(zone, root, walk, movers, keys, ways);
      if (number >= 0) numbers.set(number, kind);
    }
    const left = village.close();
    if (left >= 0) {
      self.postMessage([numbers.get(left), FORGOTTEN]);
      numbers.delete(left);
    }
    // The page may have lost its card, and with it what it was asked. "It can't be had" would hold for good.
    for (const ask of open.values()) if (at - ask[2] > 10_000) {
      ask[2] = at;
      self.postMessage([ask[0], ask[1]]);
    }
    for (const { kind, what, words } of waits.splice(0)) {
      if (!open.delete(`${kind} ${what}`)) continue;
      for (const [number, k] of numbers) if (k === kind) village.bring(number, what, words && new Uint32Array(words.slice().buffer));
    }
    village.should_be(Atomics.load(counters, WANTED));

    const names = Atomics.load(counters, CALLED);
    if (names !== called) {
      called = names;
      village.hear(name.slice(1, 1 + name[0]));
    }
    // What time is it? Often at first.
    if (at >= asks) {
      asks = at + (asked++ < 10 ? 100 : 1000);
      const word = new DataView(new ArrayBuffer(9));
      word.setUint8(0, ask);
      word.setFloat64(1, performance.timeOrigin + performance.now(), true);
      village.hear(new Uint8Array(word.buffer));
    }
    if (n !== said) {
      said = n;
      const from = ((n >>> 0) % says) * say + 1;
      village.hear(mine.slice(from, from + mine[from - 1]));
    }

    // Not `at`: a zone that was opened in this tick took its time, and the page's clock would jump back by that.
    village.go(now(), new Int32Array([eyes[0], eyes[1]]), eyes.slice(2, 8));
    for (let word; (word = village.tell()); ) {
      const came = Atomics.load(counters, CAME), to = (came >>> 0) % places;
      news.set(word, to * place);
      lengths[to] = word.byteLength;
      times[to] = performance.timeOrigin + performance.now();
      Atomics.store(counters, CAME, came + 1);
    }
    for (let want; (want = village.wants()); ) {
      const kind = numbers.get(want[0]);
      if (kind === undefined) village.bring(want[0], want[1], undefined);
      else {
        open.set(`${kind} ${want[1]}`, [kind, want[1], at]);
        self.postMessage([kind, want[1]]);
      }
    }
    Atomics.store(counters, THERE, village.people());
  };
  setInterval(() => {
    try {
      tick();
    } catch (e) {
      end(e);
    }
  }, every);
};
