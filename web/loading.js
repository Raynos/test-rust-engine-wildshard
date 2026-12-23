// The loading screen: every phase of the start with its real numbers, from the first moment until
// the picture round the start is whole. Then it takes itself out of the page and never comes back,
// except to say in plain words why the engine stopped. `web/README.md` describes it.
//
// It only listens. The drawing worker and the zone loader send what they did, `page.rs` passes that
// on, and the counts of the moment come from shared memory. A plain script, not a module, so that
// it stands on the screen before the engine's own files are asked for.
(() => {
  const PAINT_MS = 100, QUIET_MS = 1000, LINES = 12;
  /** While the line is gone, so often it is tried again. */
  const AGAIN_MS = 10_000;
  const PAGE = 16_384;                                          // bytes of a page, and of a texture tile
  /** Where on the bar the files begin and end, by the time they take on a laptop. */
  const FILES_FROM = 0.05, FILES_TO = 0.55;
  /** The picture after the files took so long on that laptop, in milliseconds. */
  const PICTURE_MS = 14_000;
  const BEGAN = "loading-began", LAST = "loading-last";
  /** Without anything new for so long, the player can copy what we know, while it goes on. */
  const SILENT_MS = 30_000;
  /** After so long the page loads itself again, once in each tab. */
  const STUCK_MS = 60_000, AGAIN = "loading-again";

  if (document.documentElement.className === "bare") {
    document.getElementById("loading").remove();
    return;
  }
  const query = new URLSearchParams(location.search);
  const root = document.getElementById("loading");
  const el = (name) => root.querySelector(`[data-el=${name}]`);
  const build = document.querySelector("meta[name=build]").content.replace("@build@", "unknown");
  const mac = /Mac/.test(navigator.platform);
  // Chrome on an iPhone is Safari inside, and an iPad calls itself a Mac.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (mac && navigator.maxTouchPoints > 1);
  const chrome = !ios && /Chrome\//.test(navigator.userAgent);

  const count = (n) => Math.round(n).toLocaleString("en");
  const mb = (bytes) => `${bytes < 1e8 ? (bytes / 1e6).toFixed(1) : count(bytes / 1e6)} MB`;
  const took = (ms) => (ms < 10_000 ? `${(ms / 1000).toFixed(2)} s` : `${(ms / 1000).toFixed(1)} s`);
  const rate = (perSecond) => (perSecond >= 1e7 ? `${count(perSecond / 1e6)} MB/s` : `${(perSecond / 1e6).toFixed(1)} MB/s`);
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const make = (tag, className = "", text = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (text, run) => {
    const b = make("button", "", text);
    b.type = "button";
    b.addEventListener("click", () => run(b));
    return b;
  };
  /** `all-pine-hollow` is Pine Hollow. */
  const title = (file) => file.replace(/^all-/, "").replace(/\.travel$/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

  // The first visit to the online page loads it twice, for shared memory. It counts as one start.
  let earlier = 0;
  try {
    const began = Number(sessionStorage.getItem(BEGAN));
    if (began && Date.now() - began < 60_000) earlier = Math.max(0, performance.timeOrigin - began);
    if (crossOriginIsolated) sessionStorage.removeItem(BEGAN);
    else if (!began) sessionStorage.setItem(BEGAN, String(performance.timeOrigin));
  } catch { /* no storage: the clock starts again */ }
  /** Milliseconds since the page was opened. */
  const clock = () => performance.now() + earlier;

  let news = 0;
  /** The newest lines, last first, the oldest ones in order, and when and why the card was lost. */
  const log = [], oldest = [], losses = [];
  const note = (text, at = clock()) => {
    news = clock();
    log.unshift([at, text]);
    if (oldest.length < 8) oldest.push(log[0]);
    if (log.length > 60) log.pop();
  };

  /** What each worker said last about where it is, and when. Only for the report. It is a sign of life,
   *  but nothing has come by it. */
  const heard = new Map();
  let alive = 0;
  const at = (text) => {
    alive = clock();
    heard.set(String(text).split(":")[0], [alive, text]);
  };

  /** One line of the table. Its time counts while it runs; what it says comes from the engine. */
  class Phase {
    constructor(name, waits = "") {
      Object.assign(this, { name, waits, state: "wait", part: 0, fact: "", from: 0, to: 0, heard: 0 });
      this.node = make("div", "row");
      this.cells = Array.from({ length: 5 }, () => this.node.appendChild(make("span")));
      this.cells[3].dataset.clock = this.cells[4].dataset.clock = "";
      set(this.cells[1], name);
    }
    start(at = clock()) {
      if (this.state === "wait") [this.state, this.from, this.heard] = ["on", at, at];
      return this;
    }
    /** `part` of it is done, 0 to 1. It never goes back. */
    at(part, fact) {
      if (this.state === "done") return this;
      this.start().part = Math.max(this.part, Math.min(1, part || 0));
      if (fact !== undefined && fact !== this.fact) [this.fact, this.heard] = [fact, clock()];
      return this;
    }
    done(fact) {
      if (this.state === "done") return this;
      this.at(1, fact);
      [this.state, this.to] = ["done", clock()];
      return this;
    }
    ran(now) { return this.state === "wait" ? 0 : (this.to || now) - this.from; }
    paint(now) {
      if (this.node.dataset.state !== this.state) this.node.dataset.state = this.state;
      const [mark, , fact, from, time] = this.cells;
      set(mark, { wait: "·", on: "▸", done: "✓" }[this.state]);
      const quiet = now - this.heard;
      const waits = this.state === "wait" ? this.waits && `waits for ${this.waits}`
        : this.state === "on" && quiet > QUIET_MS ? `${this.fact ? `${this.fact}, ` : ""}quiet ${(quiet / 1000).toFixed(1)} s` : this.fact;
      set(fact, waits);
      set(from, this.state === "wait" ? "" : (this.from / 1000).toFixed(2));
      set(time, this.state === "wait" ? "" : took(this.ran(now)));
    }
  }

  /** A kind of zone: its file comes, and is unpacked. */
  class Zone extends Phase {
    constructor(file) {
      super(title(file));
      Object.assign(this, { file, size: 0, got: 0, wire: 0, cached: false, trouble: "", unpacks: false });
      this.node.classList.add("zone");
      this.bar = make("div", "bar");
      this.bar.append(make("i"));
      this.cells[2].replaceWith(this.bar);
      delete this.cells[3].dataset.clock;
    }
    paint(now) {
      if (this.node.dataset.state !== this.state) this.node.dataset.state = this.state;
      const [mark, , , size, time] = this.cells;
      set(mark, { wait: "·", on: "▸", done: "✓" }[this.state]);
      this.bar.firstChild.style.transform = `scaleX(${(this.size ? this.got / this.size : 0).toFixed(4)})`;
      set(size, this.state === "on" && !this.unpacks && this.size ? `${(this.got / 1e6).toFixed(1)} of ${mb(this.size)}` : this.size || this.got ? mb(this.size || this.got) : "");
      if (!this.speed) this.node.insertBefore(this.speed = make("span"), time);
      set(this.speed, this.state === "wait" ? "" : this.cached ? "from cache" : this.unpacks && this.state === "on" ? "unpacking" : this.got && this.wire ? rate(this.got / (this.wire / 1000)) : "");
      set(time, this.state === "wait" ? "" : took(this.ran(now)));
    }
  }

  /** Not the page with made-up shaders, which `mode` asks for. */
  const real = query.has("world") || query.has("zone") || !query.has("mode");
  const p = {
    share: new Phase("Shared memory"),
    engine: new Phase("Engine code"),
    card: new Phase("Graphics card", "the engine"),
    pools: new Phase("Memory on the card", "the card"),
    own: new Phase("Engine's own shaders", "memory"),
    world: new Phase("World file", "the card"),
    lay: new Phase("World laid out", "the zones"),
    fill: new Phase("Tables to the card", "the zones"),
    frame: new Phase("First frame", "the world"),
    shaders: new Phase("Zone shaders", "the world"),
    shapes: new Phase("Shapes around you", "the first frame"),
    tiles: new Phase("Textures around you", "the first frame"),
    calm: new Phase("Everything in place", "all of these"),
  };
  const first = [p.share, p.engine, p.card, p.pools, p.own, ...(real ? [p.world] : [])];
  const last = real ? [p.lay, p.fill, p.frame, p.shaders, p.shapes, p.tiles, p.calm] : [p.frame, p.shaders, p.calm];

  let zones = [], shaderNames = [], pools = [], slowest = [0, ""], cardName = "", numbers = null;
  let gone = false, faulty = false, shown = 0, finish = 0, timer = 0, offered = false, asked = false, broke = false;
  let jobsSeen = 0, toldAt = 0, topRate = 0, frames = 0, lastFrame = 0, pause = 0, back = false, sentToCard = 0, ended = 0, corner = null, machine = "", saved = 0, silent = false;
  const coming = [];                        // [time, groups to come], once a second
  const reads = [];                         // [time, bytes of all files], for the speed

  // ---- what stands on the screen -------------------------------------------------------------

  function panel(...parts) {
    const box = make("section");
    box.append(...parts.flat());
    el("cols").append(box);
  }
  function heading(name, clocked = true) {
    const h = make("h2", "", name), fact = make("span");
    if (clocked) fact.dataset.clock = "";
    h.append(fact);
    h.fact = fact;
    return h;
  }
  function pairs(names) {
    const box = make("div", "pairs"), cells = {};
    for (const [key, name] of Object.entries(names)) {
      const line = make("div");
      line.append(make("span", "", name), cells[key] = make("span", "", "–"));
      box.append(line);
    }
    return [box, cells];
  }
  const heads = {
    start: heading("Start"), picture: heading("First picture"), zones: heading("Zones", false), shaders: heading("Shaders", false),
    memory: heading("Memory on the card", false), now: heading("Numbers now", false), log: heading("Last events", false),
  };
  const [shaderBox, shader] = pairs({ now: "making now", waiting: "waiting", slow: "slowest", failed: "failed" });
  const [poolBox, pool] = pairs({ a: "–", b: "–", c: "–", d: "–", rest: "the rest", all: "all" });
  const [nowBox, now_] = pairs({
    frames: "frames drawn", longest: "longest frame", pages: "shape pages", tiles: "texture tiles", waiting: "groups to come", lists: "draw lists",
    card: "card memory", sent: "sent to the card", wasm: "engine memory", pause: "longest stop",
  });
  const lines = make("div", "log");
  lines.style.setProperty("--lines", LINES);
  for (let i = 0; i < LINES; i++) {
    const line = make("div");
    line.append(make("b"), make("span"));
    lines.append(line);
  }
  const zoneBox = make("div");
  zoneBox.append(make("div", "row", ""));
  panel(heads.start, first.map((s) => s.node), heads.picture, last.map((s) => s.node));
  panel(...(real ? [heads.zones, zoneBox] : []), heads.shaders, shaderBox, heads.memory, poolBox);
  panel(heads.now, nowBox, heads.log, lines);
  set(heads.log.fact, "seconds since opening");
  set(el("build"), `Build ${build}`);
  const worldName = !real ? "Test world" : query.get("zone") ? query.get("zone").split(",").map(title).join(", ")
    : !query.get("world") || query.get("world") === "world" ? "The world" : query.get("world") === "all" ? "All zones" : title(query.get("world"));
  set(el("world"), worldName);

  // ---- what the engine says ------------------------------------------------------------------

  const reading = () => zones.find((z) => z.state !== "done");
  const got = () => zones.reduce((sum, z) => sum + z.got, 0);
  /** Nothing until the size of every file is known: a part must never pass for the whole. */
  const total = () => (zones.every((z) => z.size) ? zones.reduce((sum, z) => sum + z.size, 0) : 0);
  const partOf = (v) => (v.of ? `${count(v.n)} of ${count(v.of)}` : v.n ? count(v.n) : "");

  /** Learns the sizes before the files come, so that the bars have an end. */
  async function measure(zone) {
    // Some servers pack files for the way, and then name the packed length. Never when a part is asked for.
    const ask = { method: "HEAD", headers: { Range: "bytes=0-0" }, cache: "no-store" };
    const answer = await fetch(`./data/${zone.file}.wshard`, ask).catch(() => null);
    const head = answer?.ok && answer.headers;
    const size = head && Number(head.get("content-range")?.split("/")[1] ?? head.get("content-length"));
    if (!zone.size && size >= zone.got && size > 1 && !head.get("content-encoding")) zone.size = size;
  }

  /** The zone loader, on a port of its own: the drawing worker may be busy. */
  const LOADER = {
    at,
    world(bytes) {
      p.world.at(0.5, mb(bytes));
      note(`World file read, ${mb(bytes)}`);
    },
    kinds(names) {
      p.world.done(`${p.world.fact ? `${p.world.fact}, ` : ""}${names.length} kinds of zone`);
      zones = names.map((n) => new Zone(n));
      zoneBox.replaceChildren(...zones.map((z) => z.node));
      zones.forEach(measure);
      zones[0]?.start();
      reads.push([performance.now(), 0]);
    },
    bytes(bytes, zone) {
      if (broke) mended();
      news = clock();
      // How long the world file is, nobody has said. So the bar only creeps.
      if (!zones.length) p.world.at(Math.min(0.45, bytes / 3e7), mb(bytes));
      if (!zone) return;
      zone.got = bytes;
      if (bytes > zone.size) zone.size = 0;
      zone.wire = clock() - zone.from;
      zone.trouble = "";
      reads.push([performance.now(), got()]);
    },
    fetched({ bytes, cached }, zone) {
      if (!zone) return;
      LOADER.bytes(bytes, zone);
      [zone.size, zone.cached, zone.unpacks] = [bytes, cached, true];
      note(`${zone.name}: ${mb(bytes)} ${cached ? "from the cache" : "read"} in ${took(zone.wire)}`);
    },
    opened({ shaders }, zone) {
      if (!zone) return;
      note(`${zone.name} unpacked in ${took(clock() - zone.from - zone.wire)}, ${shaders.length} shader groups`);
      shaderNames.push(...shaders.map((s) => `${zone.name}: ${s}`));
      zone.done();
      // Nothing came while it was unpacked, so that time says nothing about the speed.
      reads.splice(0, reads.length, [performance.now(), got()]);
      const next = reading();
      if (next) next.start();
      else p.lay.start();
    },
    /** The download broke. The loader goes on by itself after `wait` ms, or when asked if that is 0. */
    broken({ why, wait }, zone) {
      const what = zone ? `${zone.name} broke off at ${mb(zone.got)}` : "The world file broke off";
      if (zone) zone.trouble = wait ? `${what}. It goes on in ${took(wait)}.` : `${what}. It goes on as soon as the line is back.`;
      note(`${what}: ${why}`);
      if (wait) return;
      [broke, waits] = [true, true];
      offer("The download broke off. It goes on where it stopped, by itself, as soon as the line is back.", "Try now", goOn);
    },
  };
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data }) => { if (!gone && !faulty) LOADER[data.step]?.(data.value, zones[data.zone] ?? reading()); };
  function goOn() {
    waits = false;
    channel.port1.postMessage("again");
    if (broke) return;                       // what is said about it stays until something comes
    el("keys").replaceChildren();
    [offered, asked] = [false, false];
  }
  function mended() {
    el("keys").replaceChildren();
    [broke, waits, offered, asked] = [false, false, false, false];
  }
  // A phone that is locked, or changes its network, ends every download. So the page asks again by itself:
  // when it is seen again, when the browser is back on the net, and every now and then.
  let waits = false;
  /** `news`: something happened that may have brought the line back, so also when nothing has come for a while. */
  const lineBack = (news) => {
    if (!gone && !faulty && !document.hidden && (waits || (news && asked))) goOn();
  };
  document.addEventListener("visibilitychange", () => lineBack(true));
  for (const name of ["online", "pageshow"]) addEventListener(name, () => lineBack(true));
  const asking = setInterval(() => (gone || faulty ? clearInterval(asking) : lineBack(false)), AGAIN_MS);

  /** The drawing worker. Most of its start goes in small pieces: number `n` of `of`. */
  const WORKER = {
    at,
    card(name) {
      p.card.done(cardName = name);
      p.pools.start();
      note(`Graphics card open: ${name}`);
    },
    memory(bytes) {
      p.pools.done(`${count(pools.length)} pools, ${mb(bytes)}`);
      p.own.start();
      note(`Memory on the card is set aside: ${mb(bytes)}`);
    },
    laid({ zones, blocks }) {
      p.lay.done(`${count(zones)} zones, ${count(blocks)} blocks of zones`);
      p.fill.start();
      note(`World laid out: ${count(zones)} zones`);
    },
    piece: (v) => PIECES[v.what]?.(v),
  };
  /** Adds memory to the pool of this name, and says how much there is by now. */
  function grow(name, bytes) {
    const old = pools.find((pool) => pool[1] === name);
    if (old) old[0] += bytes;
    else pools.push([bytes, name]);
    pools.sort((a, b) => b[0] - a[0]);
    return mb(pools.reduce((sum, [size]) => sum + size, 0));
  }
  const PIECES = {
    // The pools take about as long as the tiles after them.
    pool({ name, n, of, bytes, ms }) {
      p.pools.at(n / of / 2, `${n} of ${of + 1} pools, ${grow(name, bytes)}`);
      note(`Memory for ${name}: ${mb(bytes)}, ${count(ms)} ms`);
    },
    tiles({ n, of, bytes, ms }) {
      p.pools.at(0.5 + n / of / 2, `textures ${n} of ${of}, ${grow("textures", bytes)}`);
      note(`Memory for textures, ${n} of ${of}: ${mb(bytes)}, ${count(ms)} ms`);
    },
    pipeline({ name, n, of, ms }) {
      p.own.at(n / of, `${n} of ${of}, ${name}`);
      if (ms > slowest[0]) slowest = [ms, name];
      note(`Engine shader ${n} of ${of}, ${name}: ${count(ms)} ms`);
    },
    fill({ name, n, of, bytes, ms }) {
      sentToCard += bytes;
      const what = name === "world" ? "the world's own" : title(name);
      p.fill.at(n / of, `${n} of ${of}, ${mb(sentToCard)}, ${what}`);
      note(`To the card: ${mb(bytes)} of ${what}, ${count(ms)} ms`);
    },
  };

  /** All the drawing worker says, from `page.rs`. */
  function hear(data) {
    if (typeof data.error === "string") return hear.fail(data.error);
    if (typeof data.machine === "string") machine = data.machine;
    if (data.sharp) corner?.remove();
    if (typeof data.lost === "string") {
      back = true;
      const why = data.lost.trim().replace(/:$/, "") || "the browser gave no reason";
      losses.push(`after ${took(clock())}: ${why}`); send("lost", report());
      note(`The graphics card went away: ${why}`);
    }
    if (gone || faulty) return;
    if (typeof data.step === "string") WORKER[data.step]?.(data.value);
    if (typeof data.card === "string") {
      p.card.done(cardName = data.card);
      p.pools.done();
      p.own.done(p.own.fact.replace(/, .*/, ""));
      if (real) p.world.start();
      else p.frame.start();
      note("Engine's own shaders ready");
    }
    if (typeof data.zones === "string") {
      p.lay.done();
      p.fill.done();
      p.frame.start();
      note("The world stands, drawing starts");
    }
    if (data.ready) {
      leave();
      if (data.sharp === false) sharpen();
    }
  }

  /** Counts from shared memory, and shaders finished since the last look. */
  function look() {
    const n = numbers = hear.counts?.() ?? null;
    if (!n) return;
    for (const [which, ms, ok] of hear.jobs?.(jobsSeen) ?? []) {
      jobsSeen++;
      const name = shaderNames[which] ?? "one of the test world's";
      if (ms > slowest[0]) slowest = [ms, name];
      note(`Shader ${count(jobsSeen)}${shaderNames.length ? ` of ${count(shaderNames.length)}` : ""}, ${name}: ${ok ? `${count(ms)} ms` : "failed"}`);
    }
    if (!n.frames) return;
    if (p.frame.state !== "done") note(`First frame drawn, ${count(n.lists)} draw lists`);
    back = false;
    p.lay.done();
    p.fill.done();
    p.frame.done(`${count(n.width)} x ${count(n.height)} points`);
    const all = n.shaders + n.waiting + n.compiling + n.warming;
    if (all) p.shaders.at(n.shaders / all, `${count(n.shaders)} of ${count(all)}, ${count(n.compiling)} at once`);
    if (all && n.shaders === all) p.shaders.done(`${count(all)}`);
    if (real) {
      const here = n.pages + n.coming;
      if (clock() - toldAt >= 1000 && p.shapes.state !== "done") {
        toldAt = clock();
        coming.push([toldAt, n.coming]);
        note(`Around you: ${count(n.pages)} pages, ${count(n.tiles)} tiles, ${count(n.coming)} groups to come`);
      }
      // The first groups come fast and the last ones slowly.
      p.shapes.at(here ? (n.pages / here) ** 4 : 0, `${count(n.pages)} pages, ${mb(n.pages * PAGE)}`);
      p.tiles.at(here ? (n.pages / here) ** 4 : 0, `${count(n.tiles)} tiles, ${mb(n.tiles * PAGE)}`);
      if (n.pages && !n.coming) {
        p.shapes.done();
        p.tiles.done();
      }
    }
    if (last.slice(0, -1).every((s) => s.state === "done")) p.calm.start().at(0, "watching that nothing more comes");
  }

  // ---- numbers made from those ---------------------------------------------------------------

  /** Bytes a second over the last two seconds, or longer when little comes. */
  function speed() {
    const now = performance.now();
    while (reads.length > 2 && now - reads[1][0] > 2000) reads.shift();
    const [a, b] = [reads[0], reads.at(-1)];
    return a && now - a[0] > 300 && now - b[0] < 2000 ? (b[1] - a[1]) / ((now - a[0]) / 1000) : 0;
  }

  const share = (list) => list.reduce((sum, s) => sum + (s.state === "done" ? 1 : s.part * 0.95), 0) / list.length;
  function done() {
    if (!real) return (share(first) + share(last)) / 2;
    if (!zones.length) return share(first) * FILES_FROM;
    if (zones.every((z) => z.state === "done")) return FILES_TO + (1 - FILES_TO) * (0.25 * share(last.slice(0, 4)) + 0.75 * p.shapes.part);
    // Before every size is known, nobody can say which part of it is here, and the bar can't go back.
    return FILES_FROM + (FILES_TO - FILES_FROM) * (total() ? got() / total() : 0);
  }

  /** Milliseconds left, or nothing while there is too little to judge by. */
  function left(now) {
    if (!real || !total()) return null;
    const zone = reading();
    if (zone) {
      // By all the time the files took so far, with the unpacking.
      const since = now - zones[0].from;
      if (since < 4000 || got() < 2e6 || zone.trouble) return null;
      return since * (total() - got()) / got() + PICTURE_MS;
    }
    // At first the groups to come only grow. Once they fall, the last second says how fast.
    const since = now - p.lay.from, [was, is] = [coming.at(-2), coming.at(-1)];
    if (since < PICTURE_MS * 0.6) return PICTURE_MS - since;
    return was && is[1] < was[1] * 0.95 ? is[1] / (was[1] - is[1]) * (is[0] - was[0]) + 1000 - (now - is[0]) : null;
  }

  // ---- painting ------------------------------------------------------------------------------

  function paint() {
    if (gone || faulty) return;
    look();
    const now = clock(), n = numbers ?? {};
    for (const s of [...first, ...zones, ...last]) s.paint(now);
    shown = Math.max(shown, Math.min(0.999, done()));
    el("bar").style.transform = `scaleX(${shown.toFixed(4)})`;
    set(el("share"), (Math.floor(shown * 1000) / 10).toFixed(1));
    const tenths = Math.floor(now / 100);
    set(el("clock"), `${String(Math.floor(tenths / 600)).padStart(2, "0")}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`);
    if (zones.length) set(el("bytes"), `${(got() / 1e6).toFixed(1)}${total() ? ` of ${count(total() / 1e6)}` : ""} MB`);
    const zone = reading(), fast = zone ? speed() : 0;
    if (zones.length) set(el("speed"), !zone ? "all here" : zone.unpacks ? "unpacking" : rate(fast || (now - zone.from < 1000 ? topRate : 0)));
    if (fast) topRate = fast;
    const rest = left(now);
    if (rest === null) {
      finish = 0;
      set(el("left"), "–");
    } else {
      // Follows a new guess slowly, and otherwise counts down with the clock.
      const target = now + rest;
      finish = finish ? finish + (target - finish) * 0.06 : target;
      const s = Math.max(0, Math.round((finish - now) / 1000));
      set(el("left"), s < 2 ? "a moment" : s < 100 ? `about ${s} s` : `about ${Math.round(s / 60)} min`);
    }
    const span = (list) => {
      const began = list.filter((s) => s.state !== "wait");
      return began.length ? took(Math.max(...began.map((s) => s.to || now)) - Math.min(...began.map((s) => s.from))) : "";
    };
    set(heads.start.fact, span(first));
    set(heads.picture.fact, span(last));
    if (zones.length) set(heads.zones.fact, `${zones.filter((z) => z.state === "done").length} of ${zones.length} kinds`);
    paintNumbers(n);
    for (let i = 0; i < LINES; i++) {
      const [at, text] = log[i] ?? [0, ""], [time, what] = lines.children[i].children;
      set(time, text && (at / 1000).toFixed(3));
      set(what, text);
    }
    const trouble = zones.find((z) => z.trouble)?.trouble;
    const busy = [...first, ...zones, ...last].filter((s) => s.state === "on").map((s) => s.name);
    set(el("now"), trouble ?? (back ? "The graphics card went away. The engine opens it again." : busy.length ? `Now: ${busy.join(", ")}` : ""));
    offers(now, n);
    remember(now);
    stuck(now);
  }

  function paintNumbers(n) {
    const all = shaderNames.length;
    set(heads.shaders.fact, all ? `${count(jobsSeen)} of ${count(all)}` : "");
    set(shader.now, n.making >= 0 && n.compiling ? shaderNames[n.making] ?? "a test shader" : "–");
    set(shader.waiting, n.frames ? count(n.waiting) : "–");
    set(shader.slow, slowest[0] ? `${count(slowest[0])} ms, ${slowest[1]}` : "–");
    set(shader.failed, n.frames ? count(n.failed) : "–");
    ["a", "b", "c", "d"].forEach((key, i) => {
      const [bytes, name] = pools[i] ?? [0, "–"];
      set(pool[key].previousSibling, name);
      set(pool[key], bytes ? mb(bytes) : "–");
    });
    const sum = (list) => list.reduce((s, [bytes]) => s + bytes, 0);
    if (pools.length > 4) set(pool.rest, mb(sum(pools.slice(4))));
    if (pools.length) set(pool.all, mb(sum(pools)));
    if (n.poolBytes) set(pool.all, mb(n.poolBytes));
    set(heads.memory.fact, cardName);
    set(now_.frames, count(n.frames ?? 0));
    if (n.longest) set(now_.longest, `${count(n.longest)} ms`);
    if (n.frames) {
      set(now_.pages, count(n.pages));
      set(now_.tiles, count(n.tiles));
      set(now_.waiting, count(n.coming));
      set(now_.lists, count(n.lists));
    }
    if (n.poolBytes) set(now_.card, mb(n.poolBytes + n.targetBytes));
    else if (pools.length) set(now_.card, mb(sum(pools)));
    if (n.sentBytes || sentToCard) set(now_.sent, mb(Math.max(n.sentBytes ?? 0, sentToCard)));
    if (n.wasmBytes) set(now_.wasm, mb(n.wasmBytes));
    set(now_.pause, `${count(pause)} ms`);
  }

  function offer(text, name, run) {
    el("keys").replaceChildren(button(name, run), make("span", "", text));
  }

  /** Words of the engine's own that say nothing to a person. */
  const PLAIN = [[/\bBlocked\b/, "A shader was in use when the graphics card went away, so the engine doesn't use it again."]];
  const plain = (error) => {
    const said = PLAIN.find(([sign]) => sign.test(error));
    return said ? `${said[1]} (${error})` : error;
  };

  /** What the page holds, as far as the browser says. */
  function memory() {
    const n = hear.counts?.() ?? numbers ?? {}, heap = performance.memory?.usedJSHeapSize;
    const card = n.poolBytes ? n.poolBytes + n.targetBytes : pools.reduce((s, [bytes]) => s + bytes, 0);
    return [card && `${mb(card)} on the card`, n.wasmBytes && `${mb(n.wasmBytes)} in the drawing worker`, heap && `${mb(heap)} in the page's scripts`].filter(Boolean).join(", ") || "not known";
  }

  /** Everything that helps to find out what went wrong, as text. */
  function report(error) {
    const line = ([at, text]) => `${(at / 1000).toFixed(3).padStart(8)} ${text}`;
    const latest = log.slice(0, 8), start = oldest.filter((l) => !latest.includes(l));
    const running = [...first, ...zones, ...last].filter((s) => s.state === "on").map((s) => s.name);
    return [`build    ${build}`, `card     ${cardName || "not opened"}`, `address  ${location.href}`, `browser  ${navigator.userAgent}`,
      `window   ${innerWidth} x ${innerHeight} at ${devicePixelRatio}`,
      `time     ${new Date().toISOString()}, after ${took(clock())}`, `doing    ${gone ? "flying" : running.join(", ") || "starting"}`,
      `quiet    ${took(clock() - news)} since anything new`, ...[...heard.values()].map(([when, text]) => `heard    ${text}, ${took(clock() - when)} ago`),
      `memory   ${memory()}`,
      `lost     ${losses.length ? `the graphics card, ${losses.length === 1 ? "once" : `${losses.length} times`}` : "nothing"}`, ...losses.slice(-4).map((l) => `         ${l}`),
      ...(error ? [`error    ${plain(error)}`] : []),
      "latest first:", ...latest.map(line), ...(start.length ? ["how it began:", ...start.map(line)] : []),
      ...(machine ? [machine.trim()] : [])].join("\n");
  }

  // Our own collector, tools/reports. It keeps the text and nothing about who sent it.
  const REPORTS = "https://wildshard-engine2-reports.wildshard.workers.dev/";
  const sent = new Set();
  /** Sends a report once for each kind, and gives its number, or "" if it didn't get there. On this
   *  computer nothing is sent, or our tests would fill it. */
  async function send(kind, text) {
    if (sent.has(kind) || ["127.0.0.1", "localhost"].includes(location.hostname)) return "";
    sent.add(kind);
    try {
      const answer = await fetch(`${REPORTS}?kind=${kind}`, { method: "POST", body: text.slice(0, 60_000), headers: { "content-type": "text/plain" } });
      return answer.ok ? await answer.text() : "";
    } catch { return ""; }
  }

  /** Kept while it loads, so that the next visit knows of a tab or a browser that died. */
  function remember(now) {
    if (now - saved < 1000) return;
    saved = now;
    try { localStorage.setItem(LAST, JSON.stringify({ at: Date.now(), share: shown, text: report() })); } catch { /* no storage */ }
  }
  function forget() {
    try { localStorage.removeItem(LAST); } catch { /* no storage */ }
  }
  function askAboutLast() {
    let old = null;
    try { old = JSON.parse(sessionStorage.getItem(AGAIN)); } catch { /* no storage */ }
    if (old?.text) {
      try { sessionStorage.setItem(AGAIN, "true"); } catch { /* no storage */ }
      note(`Loaded again: it stood still for ${STUCK_MS / 1000} s at ${Math.floor(old.share * 100)} %`);
      return void send("again", `The page stood still at ${Math.floor(old.share * 100)} % and loaded itself again.\n${old.text}`);
    }
    try { old = JSON.parse(localStorage.getItem(LAST)); } catch { /* no storage, or not ours */ }
    // Younger than that, and it is another tab that is still loading.
    if (!old?.text || Date.now() - old.at < 3000) return;
    send("died", `The page before this one stopped at ${Math.floor(old.share * 100)} % and said nothing.\n${old.text}`);
    offer(`Last time this page stopped at ${Math.floor(old.share * 100)} %. The details help us find out why.`, "Copy details", (b) => copy(b, old.text));
  }

  /** Nothing new for a minute: loads the page again, where that may help and nobody can fly yet. */
  let still = 0, newest = 0, ticked = 0;
  function stuck(now) {
    // Only time counts in which the page was seen and awake, so not that of a locked phone.
    still = news === newest ? still + (document.hidden ? 0 : Math.min(now - ticked, 1000)) : 0;
    [newest, ticked] = [news, now];
    if (still < STUCK_MS || broke || offered || navigator.onLine === false) return;
    try {
      if (sessionStorage.getItem(AGAIN)) return;
      sessionStorage.setItem(AGAIN, JSON.stringify({ share: shown, text: report() }));
    } catch { return; }                      // no storage: nobody could tell that it was done once
    location.reload();
  }

  function offers(now, n) {
    if (silent !== (now - Math.max(news, alive) > SILENT_MS)) {
      silent = !silent;
      if (silent) {
        offer("Nothing new for 30 s. It may still go on. The details help us find out why.", "Copy details", (b) => copy(b, report()));
        send("silent", report());
      }
      else el("keys").replaceChildren();
    }
    const zone = reading();
    const still = zone ? performance.now() - (reads.at(-1)?.[0] ?? 0) : 0;
    if (zone && !zone.trouble && !zone.unpacks && still > 8000 && !asked) {
      asked = true;
      offer(`Nothing more of ${zone.name} has come for 8 s. You can ask the server again; what is here stays.`, "Ask again", goOn);
    } else if (asked && zone && still < 1000) {
      asked = false;
      el("keys").replaceChildren();
    } else if (!offered && n.frames && p.shaders.state === "done") {
      // Every zone shows its far look from the first frame on, and now with its own shaders.
      offered = true;
      offer("There is a picture already. What is missing comes while you fly.", "Start now", leave);
    }
  }

  // ---- the end, one way or the other ---------------------------------------------------------

  /** For good: nothing of it stays, no timer either. */
  function leave() {
    if (gone || faulty) return;
    gone = true;
    forget();
    ended = clock();
    clearInterval(timer);
    channel.port1.close();
    // In one step: a fade would have the card draw both pictures, just when it has most to do.
    root.remove();
  }

  /** You can fly already. A line in the corner says what still comes, until the worker says `sharp`. */
  function sharpen() {
    if (navigator.webdriver) return;
    corner = make("div");
    corner.id = "sharpening";
    document.body.append(corner);
    const tick = setInterval(() => {
      if (!corner.isConnected) return clearInterval(tick);
      const n = hear.counts?.();
      if (n) set(corner, `Sharpening: ${count(n.coming)} groups to come`);
    }, PAINT_MS);
  }

  const RELOAD = "Open this page again.";
  /** What has WebGPU, as of December 2026: Safari from iOS 26 and macOS 26 on. */
  const BROWSER = ios ? "On an iPhone or iPad it needs iOS 26 or newer. Look in Settings, General, Software Update."
    : mac ? "Open this page in a new version of Chrome, or in Safari on macOS 26 or newer." : "Open this page in a new version of Chrome or Edge.";
  const CLOSE = `Close other tabs and ${ios ? "apps" : "programs"} that draw a lot.`;
  const QUIT = !chrome ? CLOSE : mac ? "Quit Chrome completely (Cmd+Q). Closing the window is not enough." : "Close every Chrome window. Closing this one is not enough.";
  /** A sign in what the engine says, a title, and what helps. The first that fits is taken. */
  const FAULTS = [
    [/graphics process crashed|no graphics card is available/i, "This page gets no graphics card", !chrome ? ["The browser gives this page no graphics card, and doesn't say why.", CLOSE, RELOAD] : [
      "Either Chrome's graphics process crashed, or graphics acceleration is off. Chrome doesn't say which.",
      `${QUIT} Then open this page again.`,
      "If it says the same again: Chrome's Settings, System, switch on graphics acceleration. The address chrome://gpu shows what Chrome thinks of the card."]],
    [/refused to open/, "The graphics card didn't open", [QUIT, RELOAD]],
    [/\bBlocked\b/, "The graphics card went away, and a part of the picture didn't come back", ["The engine opened the card again, but it doesn't use the shader again that was running then.", RELOAD, "If it happens again, copy the details and send them to us."]],
    [/graphics card was lost/, "The graphics card went away again and again", ["Close other pages and programs that draw a lot.", RELOAD]],
    [/isn't secure/, "This address isn't safe enough for WebGPU", ["Browsers give the graphics card only to addresses that begin with https. Open this page that way."]],
    [/has no WebGPU/, "This browser can't draw this world", ["The engine needs WebGPU, and this browser has none, or it is switched off.", BROWSER]],
    [/ASTC/, "This graphics card can't show this world", ["The world's textures need a card that reads ASTC. Every Mac with an Apple chip can, and no Mac with an Intel chip.", "Nothing you set here changes that. Open this page on another computer."]],
    // Both only come after the engine has tried its smallest size by itself.
    [/the pools need/, "This graphics chip can't open the world yet", ["The world needs larger pieces of graphics memory than this chip gives. That is so on many phones, and nothing you set here changes it.", "Open this page on a computer."]],
    [/no room for the pools/, "This graphics card has too little room", ["The world needs more memory than this card or this browser gives.", "Close other programs and pages that draw a lot."]],
    [/^(?!.*(HTTP status|MIME)).*(CompileError|WebAssembly)/i, "This browser is too old", ["It can't read the engine's code.", BROWSER]],
    [/has changed since this world was made/, "The files don't fit together", ["A zone was made again after the world file. Open this page again; if that doesn't help, make the world file again."]],
    [/wshard.*status 404/, "A zone file is missing", ["The world names a zone that isn't on the server. Make that zone, or make the world file again without it."]],
    [/wsworld.*status 404/, "The world file is missing", ["Look at the world's name in the address."]],
    [/shared memory/i, "This page can't get shared memory", ["The engine needs memory that all its parts share, and the browser gave none.", "Open it in a normal window, not in a private one.", BROWSER]],
    [/can't use .*=/, "The address has a mistake", ["The page doesn't know one of the options in the address. Take it out, or correct it."]],
    [/status \d+|HTTP status|fetch|network|load failed|\.js\b/i, "The server doesn't answer", ["Look at your connection, or whether the server still runs.", RELOAD]],
  ];

  /** Shows why it stopped, on this same screen, also when that happens in flight. */
  hear.fail = (error) => {
    if (faulty) return;
    faulty = true;
    clearInterval(timer);
    const why = (error?.name === "CompileError" ? "CompileError: " : "") + String(error?.message ?? error);
    const [, name, help] = FAULTS.find(([sign]) => sign.test(why)) ?? [0, "The engine stopped", ["Open this page again.", "If it stops again, copy the details and send them to us."]];
    const text = report(why);
    forget();
    document.getElementById("menu")?.remove();
    const box = make("section", "fault"), list = make("ol"), keys = make("div", "keys");
    list.append(...help.map((h) => make("li", "", h)));
    keys.append(button("Try again", () => location.reload()));
    keys.append(button("Copy details", (b) => copy(b, text)));
    const told = make("p", "told", "");
    box.append(make("h1", "", name), list, keys, told, make("pre", "", text));
    send("fault", text).then((number) => { if (number) told.textContent = `We have this report. Its number is ${number}.`; });
    for (const part of [root.querySelector(".top"), root.querySelector(".bar.all"), el("keys"), el("cols")]) part.remove();
    root.querySelector("footer").before(box);
    root.setAttribute("role", "alert");
    set(el("now"), "Stopped");
    if (!root.isConnected) document.body.append(root);
  };

  async function copy(b, text) {
    try {
      await navigator.clipboard.writeText(text);
      set(b, "Copied");
    } catch {
      // The browser doesn't let us. Then the player copies what is marked.
      let pre = root.querySelector("pre");
      if (!pre) b.after(pre = make("pre", "", text));
      getSelection().selectAllChildren(pre);
      set(b, `Press ${mac ? "Cmd" : "Ctrl"}+C`);
    }
  }

  /** The engine's code is here and runs. */
  hear.engineHere = () => {
    const files = performance.getEntriesByType("resource").filter((e) => /client(_bg)?\.(js|wasm)(\?|$)/.test(e.name));
    const size = files.reduce((sum, e) => sum + e.encodedBodySize, 0);
    const cached = files.length > 0 && files.every((e) => e.transferSize <= 300);
    p.engine.done(size ? `${mb(size)}${cached ? ", from cache" : ""}` : "");
    p.card.start();
    note(`Engine code here${size ? `, ${mb(size)}` : ""}`);
  };

  /** For test tools: when each part of the start began and ended, in ms since the page was opened. */
  hear.phases = () => {
    const files = { from: zones[0]?.from ?? 0, to: zones.every((z) => z.to) ? Math.max(0, ...zones.map((z) => z.to)) : 0 };
    const parts = { "engine code": p.engine, device: p.card, pools: p.pools, "engine pipelines": p.own, "world file": p.world, files, layout: p.lay, tables: p.fill,
      "first frame": p.frame, shaders: p.shaders, shapes: p.shapes, textures: p.tiles, "first picture": { from: last[0].from, to: ended } };
    for (const z of zones) parts[`file ${z.file}`] = z;
    return Object.entries(parts).filter(([, s]) => s.from).map(([name, s]) => ({ name, from_ms: Math.round(s.from), to_ms: s.to || ended ? Math.round(s.to || ended) : null }));
  };
  /** The same numbers as on the screen, for the menu. */
  hear.progress = () => ({ share: gone ? 1 : shown, got: got(), total: total(), trouble: zones.find((z) => z.trouble)?.trouble ?? "", ready: gone, early: offered && !gone && !faulty, fault: faulty });
  /** Starts early if "Start now" is on offer, and says whether one can fly. For PLAY in the menu. */
  hear.begin = () => {
    if (offered) leave();
    return gone;
  };
  hear.port = channel.port2;
  window.loadingScreen = hear;
  // While it covers the picture, nobody steers what they can't see.
  for (const name of ["keydown", "wheel"]) addEventListener(name, (e) => { if (root.isConnected) e.stopImmediatePropagation(); }, { capture: true, passive: true });
  root.addEventListener("mousemove", (e) => e.stopPropagation());

  p.share.start(0);
  if (crossOriginIsolated) {
    p.share.done(earlier ? "set up, page opened twice" : "on");
    p.engine.start(earlier);
    if (earlier) note("Shared memory is on");
  } else {
    p.share.at(0.3, "setting up shared memory, once");
    note("Setting up shared memory");
    if (!navigator.serviceWorker) setTimeout(() => hear.fail("this browser gives no shared memory"));
    else setTimeout(() => hear.fail("no shared memory after 15 s"), 15_000);
  }
  // The longest time in which this page showed no new picture.
  requestAnimationFrame(function step(t) {
    if (gone || faulty) return;
    if (lastFrame && !document.hidden) pause = Math.max(pause, t - lastFrame);
    [lastFrame, frames] = [t, frames + 1];
    requestAnimationFrame(step);
  });
  askAboutLast();
  // Whoever leaves on purpose has no question about it.
  addEventListener("pagehide", forget);
  timer = setInterval(paint, PAINT_MS);
  paint();
})();
