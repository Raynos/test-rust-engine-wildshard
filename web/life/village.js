// The inhabitants of a page that has no server. `build.sh` puts the glue code of `crates/life` in front of this file.
// It plays the server for `crates/client/src/live.rs`: the same messages in the same shared memory as `live.js`, but
// they come from the WebAssembly beside it, and nothing here asks the network for anything but this page's own files.
//
// Whatever goes wrong here ends this worker, and the world is as empty as it would be without it. Why, it says
// once: the page puts that in the console and in a report.

self.onmessage = async ({ data: first }) => {
  const { counters, times, lengths, mine, news, name, place, says, ask, hello, eyes, world, began, every, seed, phone } = first;
  // As in live.rs. WANTED: so many there should be. THERE: so many there are, and -1 when this has ended.
  const CAME = 0, SAID = 1, STOP = 2, CALLED = 3, WANTED = 4, THERE = 5, places = times.length, say = mine.length / says;

  const zones = [], waits = [];
  /** Zones and solid shapes, as the page has them. */
  self.onmessage = ({ data }) => (data.zone ? zones : waits).push(data);
  const end = (why) => {
    if (why) self.postMessage(String(why));
    Atomics.store(counters, THERE, -1);
    self.close();
  };
  const file = async (path, kind) => {
    const got = await fetch(path);
    if (!got.ok) throw new Error(`${path}: ${got.status}`);
    return got[kind]();
  };
  let village;
  /** Zones whose own texts are here too, and what the page is told of a kind that it shall bring again. */
  const ready = [], FORGOTTEN = -1;
  const again = (kind) => self.postMessage([kind, FORGOTTEN]);
  /** What a zone says besides its file, and its ways. Where it has none nobody lives. */
  const learn = async (zone) => {
    try {
      const [walk, ways] = await Promise.all([file(`./data/${zone.zone}.walk`, "text"), file(`./data/${zone.zone}.wsways`, "arrayBuffer")]);
      ready.push({ ...zone, walk, ways: new Uint8Array(ways) });
    } catch (e) {
      // Without a line it is worth another try, and else not.
      if (!/: 4\d\d$/.test(e.message)) setTimeout(again, 5000, zone.kind);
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
      again(numbers.get(left));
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
