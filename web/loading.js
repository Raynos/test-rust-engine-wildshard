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
  const PICTURE_MS = 7000;
  const BEGAN = "loading-began", LAST = "loading-last", LOST = "loading-lost", TAB = "loading-tab", KEPT = "loading-kept";
  /** After so long without anything new, no time is said. */
  const GROWS_MS = 5000;
  /** So often a phone writes down in flight what the next visit should know if the page is ended. */
  const FLIGHT_MS = 10_000;
  /** What a phone's last minute in flight was like is kept in so many rows, each over so long. */
  const ROWS = 12, ROW_MS = 5000;
  /** Without anything new for so long, the player can copy what we know, while it goes on. */
  const SILENT_MS = 30_000;
  /** How often the page looks whether its service worker is there, how long it waits for one to take over, and how often it asks for one. */
  const GUARD_LOOK_MS = 2000, GUARD_MS = 30_000, GUARD_TRIES = 5;
  /** After so long the page loads itself again, once in each tab. */
  /** A phone wakes up with all lost that was under way. What still gets something this long after that wasn't lost, and what is asked
   *  for again without anything coming for so long never will: then only a new start helps. */
  const LOST_MS = 2000, WAKES_MS = 8000, WOKE = "loading-woke";
  const STUCK_MS = 60_000, AGAIN = "loading-again", RELOADED = "loading-reloaded", NEWER = "loading-newer";

  if (document.documentElement.className === "bare") {
    document.getElementById("loading").remove();
    return;
  }
  // Nothing loads now: the menu removes the saved world, and PLAY loads the page again.
  if (window.held) return;
  const query = new URLSearchParams(location.search);
  const root = document.getElementById("loading");
  const el = (name) => root.querySelector(`[data-el=${name}]`);
  const art = root.querySelector("picture"), picture = art.innerHTML;
  const build = document.querySelector("meta[name=build]").content.replace("@build@", "unknown");
  const engine = (document.querySelector("meta[name=engine]")?.content ?? "").replace("@engine@", "unknown");
  const mac = /Mac/.test(navigator.platform);
  // Chrome on an iPhone is Safari inside.
  const ios = !!window.graphics?.apple;
  const chrome = !ios && /Chrome\//.test(navigator.userAgent);
  const android = /Android/.test(navigator.userAgent), phone = !!window.graphics?.phone, apps = phone ? "apps" : "programs";

  const count = (n) => Math.round(n).toLocaleString("en");
  const mb = (bytes) => `${bytes < 1e8 ? (bytes / 1e6).toFixed(1) : count(bytes / 1e6)} MB`;
  const took = (ms) => (ms < 10_000 ? `${(ms / 1000).toFixed(2)} s` : `${(ms / 1000).toFixed(1)} s`);
  const rate = (perSecond) => (perSecond >= 1e9 ? `${(perSecond / 1e9).toFixed(1)} GB/s` : perSecond >= 1e7 ? `${count(perSecond / 1e6)} MB/s` : `${(perSecond / 1e6).toFixed(1)} MB/s`);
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
  /** What the zones call themselves, by the names of their files. Online the page says it, and the menu reads the same. */
  const called = new Map();
  try {
    let zone = "";
    for (const line of (JSON.parse(document.getElementById("zones")?.textContent ?? "{}").traits ?? "").split("\n")) {
      const [what, ...words] = line.trim().split(/\s+/);
      if (what === "zone") zone = words[0];
      else if (what === "called" && zone) called.set(zone, words.join(" "));
    }
  } catch { /* not ours: then the file's name has to do */ }
  /** `all-old-mill` is Old Mill, and so is `old-mill-v2`, unless the zone calls itself something else. */
  const title = (file) => called.get(file) ?? file.replace(/^all-/, "").replace(/\.travel$|-v\d+$/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

  // The first visit to the online page loads it twice, for shared memory. It counts as one start.
  let earlier = 0;
  try {
    const began = Number(sessionStorage.getItem(BEGAN));
    if (began && Date.now() - began < 60_000) earlier = Math.max(0, performance.timeOrigin - began);
    if (crossOriginIsolated) {
      sessionStorage.removeItem(BEGAN);
      localStorage.setItem("isolated-at", String(Date.now())); // for `first.html`: it may load the page again
    } else if (!began) sessionStorage.setItem(BEGAN, String(performance.timeOrigin));
  } catch { /* no storage: the clock starts again */ }
  /** Milliseconds since the page was opened. */
  const clock = () => performance.now() + earlier;

  let news = 0;
  /** The newest lines, last first, the oldest ones in order, and when and why the card was lost. */
  const log = [], oldest = [], losses = [], today = new Date().toISOString().slice(0, 16);
  /** The same from earlier visits, with the time, in case a tab died of it. */
  let lostBefore = [];
  try { lostBefore = JSON.parse(localStorage.getItem(LOST)) ?? []; } catch { /* no storage, or not ours */ }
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
  /** When the phone woke up last, how often it did, and what the drawing worker did about its shaders. */
  let wokeAt = null, wakes = 0, helper = "", restarted = "", ownLooks = 0;
  const at = (text) => {
    alive = clock();
    heard.set(String(text).split(":")[0], [alive, text]);
  };

  /** One line of the table: how much of it is done, how fast, and how long it still takes. Many of them run
   *  at the same time. What a line says comes from the engine; speed and time left are made from that. */
  class Phase {
    constructor(name, waits = "", key = "", unit = "pieces") {
      Object.assign(this, { name, waits, key, unit, state: "wait", part: 0, fact: "", from: 0, to: 0, heard: 0, n: 0, of: 0, cached: false, trouble: "" });
      /** [time, how much was done], for the speed of the last seconds. */
      this.seen = [];
      this.node = make("div", "row");
      const [mark, what, bar, amount, speed, time] = ["span", "span", "div", "span", "span", "span"].map((tag) => this.node.appendChild(make(tag)));
      bar.className = "bar";
      bar.append(make("i"));
      Object.assign(this, { cells: { mark, fill: bar.firstChild, amount, speed, time } });
      time.dataset.clock = "";
      set(what, name);
    }
    start(at = clock()) {
      if (this.state === "wait") {
        [this.state, this.from, this.heard] = ["on", at, at];
        this.seen.push([at, this.n]);
      }
      return this;
    }
    /** `part` of it is done, 0 to 1. It never goes back. */
    at(part, fact) {
      if (this.state === "done") return this;
      this.start().part = Math.max(this.part, Math.min(1, part || 0));
      if (fact !== undefined && fact !== this.fact) [this.fact, this.heard] = [fact, clock()];
      return this;
    }
    /** So much of it is done: `n` of `of` in its unit. `of` is 0 while nobody knows the end. */
    amount(n, of = 0) {
      if (n !== this.n) {
        this.seen.push([this.heard = clock(), n]);
        if (this.seen.length > 80) this.seen.shift();
      }
      [this.n, this.of] = [n, of];
      return this;
    }
    done(fact) {
      if (this.state === "done") return this;
      this.at(1, fact);
      [this.state, this.to] = ["done", clock()];
      return this;
    }
    ran(now) { return this.state === "wait" ? 0 : (this.to || now) - this.from; }
    /** How much a second, over the last three seconds. */
    speed(now) {
      const { seen } = this;
      while (seen.length > 2 && now - seen[1][0] > 3000) seen.shift();
      const [a, b] = [seen[0], seen.at(-1)];
      return a && b[1] > a[1] && now - a[0] > 400 && now - b[0] < 3000 ? (b[1] - a[1]) / ((now - a[0]) / 1000) : 0;
    }
    /** Seconds to go at that speed, or null. */
    left(now) {
      const speed = this.of > this.n && this.speed(now);
      return speed ? (this.of - this.n) / speed : null;
    }
    much() {
      const { n, of } = this;
      if (this.unit === "bytes") return !n && !of ? "" : of && n < of ? `${n < 1e8 ? (n / 1e6).toFixed(1) : count(n / 1e6)} of ${mb(of)}` : mb(n);
      return of && n < of ? `${count(n)} of ${count(of)}` : n ? count(n) : "";
    }
    paint(now) {
      const { mark, fill, amount, speed, time } = this.cells, { state } = this, runs = state === "on", fast = runs ? this.speed(now) : 0;
      if (this.node.dataset.state !== state) this.node.dataset.state = state;
      set(mark, { wait: "·", on: "▸", done: "✓" }[state]);
      const wide = `scaleX(${(state === "done" ? 1 : this.of ? this.n / this.of : this.part).toFixed(4)})`;
      if (fill.style.transform !== wide) fill.style.transform = wide;
      set(amount, state === "wait" ? this.waits && `after ${this.waits}` : this.much() || this.fact);
      const quiet = now - this.heard;
      set(speed, this.partly ? "in part" : !runs ? (state === "done" && this.cached ? "from disk" : "")
        : this.trouble ? "broke off" : this.busy?.() || (fast ? this.unit === "bytes" ? rate(fast) : `${fast < 10 ? fast.toFixed(1) : count(fast)} a s`
          : quiet > QUIET_MS ? `quiet ${(quiet / 1000).toFixed(0)} s` : ""));
      const left = runs && fast && this.busy?.() !== "paused" ? this.left(now) : null;
      set(time, state === "wait" ? "" : left === null ? took(this.ran(now)) : left < 100 ? `${Math.max(1, Math.round(left))} s left` : `${Math.round(left / 60)} min`);
    }
    /** Whoever does the work says all of it in one message. Times are ms since the page was opened. */
    told({ state, done = 0, total = 0, unit, from, to, cached = false, why = "" }) {
      const was = this.state;
      Object.assign(this, { byPart: true, state: { waits: "wait", done: "done" }[state] ?? "on", cached, trouble: state === "failed" ? why || "no reason given" : "" });
      if (unit) this.unit = unit;
      if (this.state === "wait") return;
      if (was === "wait") this.seen.push([this.heard = clock(), done]);
      this.from = from || this.from || clock();
      this.to = this.state === "done" ? to || this.to || clock() : 0;
      this.amount(done, total);
      if (total) this.part = done / total;
    }
    /** For the menu and for test tools. */
    tell() {
      return { key: this.key, name: this.name, state: { wait: "waits", on: this.trouble ? "failed" : "runs", done: "done" }[this.state], done: this.n || this.part, total: this.of || (this.n ? 0 : 1), unit: this.unit, from: this.from, to: this.to };
    }
  }

  /** A kind of zone: its file comes, and is unpacked. */
  class Zone extends Phase {
    constructor(file) {
      super(title(file), "", `zone:${file}`, "bytes");
      Object.assign(this, { file, size: 0, got: 0, wire: 0, unpacks: false });
      this.node.classList.add("zone");
    }
    busy() { return much?.stopped ? "paused" : this.cached ? "from disk" : this.unpacks && !this.rest ? "unpacking" : ""; }
    paint(now) {
      if (this.byPart) return super.paint(now);
      if (this.rest) {
        // It is open, and the rest of its file is on its way to the disk.
        const [missing, all] = this.rest;
        this.amount(all - missing, all);
        if (missing) [this.state, this.to] = ["on", 0];
        else if (!this.to || this.state === "on") [this.state, this.to] = ["done", now];
      } else this.amount(this.got, this.size);
      super.paint(now);
    }
  }

  /** Many files in one line: what they are together. */
  class Sum extends Phase {
    constructor(name, key) { super(name, "", key, "bytes"); }
    is(got, all) {
      if (!all) return;
      this.start().amount(got, all).part = got / all;
      [this.state, this.to] = got < all ? ["on", 0] : ["done", this.to || clock()];
    }
  }

  /** Seconds in words. */
  const about = (s) => (s < 2 ? "a moment" : s < 100 ? `about ${Math.round(s)} s` : `about ${Math.round(s / 60)} min`);

  /** Not the page with made-up shaders, which `mode` asks for. */
  const real = query.has("world") || query.has("zone") || !query.has("mode");
  const p = {
    share: new Phase("Shared memory", "", "shared"),
    engine: new Phase("Engine code", "", "code"),
    card: new Phase("Graphics card", "the engine", "card"),
    pools: new Phase("Card memory", "the card", "memory", "bytes"),
    own: new Phase("Engine shaders", "memory", "own-shaders"),
    world: new Phase("World file", "", "world", "bytes"),
    /** Only where an earlier release left whole files. It has no line before that. */
    moves: new Phase("Moving zones", "", "moving", "bytes"),
    lay: new Phase("World laid out", "zones", "layout"),
    fill: new Phase("Tables to card", "zones", "unpack", "bytes"),
    frame: new Phase("First frame", "world", "frame"),
    shaders: new Phase("Zone shaders", "world", "shaders"),
    shapes: new Phase("Shapes near you", "first frame", "shapes", "bytes"),
    tiles: new Phase("Textures", "first frame", "textures", "bytes"),
    calm: new Phase("All in place", "all that", "whole"),
    /** Of the other kinds one needs what they look like from afar. */
    far: new Sum("Far away", "far"),
    other: new Sum("All the rest", "other"),
  };
  const first = [p.share, p.engine, p.card, p.pools, p.own];
  const last = real ? [p.lay, p.fill, p.frame, p.shaders, p.shapes, p.tiles, p.calm] : [p.frame, p.shaders, p.calm];

  /** All of them. Those that run do so side by side. */
  const every = () => [...first, ...(real ? [p.world] : []), ...(p.moves.state === "wait" ? [] : [p.moves]), ...zones, ...(real ? [p.far, p.other] : []), ...last];

  let zones = [], shaderNames = [], pools = [], slowest = [0, ""], cardName = "", takes = "", numbers = null;
  let gone = false, faulty = false, shown = 0, finish = 0, timer = 0, offered = false, asked = false;
  /** What broke off and waits for the server: a zone, or the world file. Only its own bytes end that. */
  const broken = new Map();
  let jobsSeen = 0, toldAt = 0, topRate = 0, frames = 0, lastFrame = 0, pause = 0, back = false, sentToCard = 0, ended = 0, corner = null, machine = "", saved = 0, flight = 0, silent = false;
  /** What of the world is still to come: `{missing, total, rate}`. Null where whole files are loaded first. */
  let rest = null, restTold = false, kindsKnown = false, cameWith = null, restRate = 0, restBroke = false;
  /** Since when bytes come without a break, when the speed was last told and how often, those of the last 4 s, and whether a time may be made from it. */
  let steady = { from: 0, last: -Infinity, times: 0, seen: [], is: false };
  /** What came over the line to open the zones, and when the first shader was asked for. */
  let overLine = 0, makesFrom = 0;
  /** This visit downloaded more than the world needs: `{stopped, came, needed, text}`. While it is `stopped`
   *  nothing comes, until the player lets it. */
  let much = null, hadBytes = 0, pausedBox = null;
  /** The server has asked us to ask less often, and until when that is. Null: it hasn't. All loaders wait together,
   *  and one small request finds out when it goes on, so nobody may ask again by hand. */
  let slower = null;
  /** Nobody can do anything about it, and nothing is wrong with the loaders. */
  const rests = () => much?.stopped || slower;
  /** Whose server it is, if the page was told. */
  const HOST = document.querySelector("meta[name=host]")?.content || "The server";
  /** One can fly, says the drawing worker, and whether all is sharp. */
  let fit = false, sharp = false, fitAt = 0;
  /** Nothing is left to wait for: all of the world is here, and the first view is sharp, also what it shows of zones further out: those open
   *  last, and only then it asks for more of them. Everybody waits for that, phones as well. Something in that view may be broken for good, so
   *  what is only not sharp yet holds nobody once nothing at all has got further for so long. It counted from the last file before, and let an
   *  iPhone 13 in with half of its shaders, as each took it 2 s. */
  const SHARP_MS = 30_000;
  let stood = 0, lookedAt = 0, further = 0, wentAnyway = false;
  /** The most there ever was of what the first view needs. What only comes and goes gets no further. */
  const most = { shaders: 0, pages: 0, tiles: 0, near: 0 };
  function gotFurther() {
    const n = numbers ?? {}, now = { shaders: (n.shaders ?? 0) + (n.failed ?? 0), pages: n.pages ?? 0, tiles: n.tiles ?? 0, near: near?.done ?? 0 };
    let is = further !== (further = rest?.further ?? 0);
    for (const [what, much] of Object.entries(now)) if (much > most[what]) [most[what], is] = [much, true];
    return is;
  }
  const enough = () => {
    const moved = gotFurther(), now = clock();
    if (!fit || lacks() || moved) stood = 0;
    // While a phone sleeps nothing can get further, and that is no reason to go in without it.
    else stood += Math.min(now - lookedAt, 1000);
    lookedAt = now;
    if (!fit || lacks()) return false;
    if (sharp && !further && rest?.stands !== false) return true;
    return wentAnyway = stood > SHARP_MS;
  };
  /** Shaders that were asked for, and how many of them are there: those that this start needs. All that the open zones have are many more. */
  const asksFor = () => {
    const { shaders = 0, waiting = 0, compiling = 0, warming = 0 } = numbers ?? {};
    return [shaders, shaders + waiting + compiling + warming];
  };
  /** `{done, total}` of the first view, or null where nobody counts it. */
  let near = null, earlyKey = null;
  const coming = [];                        // [time, groups to come], once a second
  const reads = [];                         // [time, bytes of all files], for the speed
  /** The slowest unpacking so far, in ms a byte: the loader says nothing while it unpacks. */
  let unpackMs = 0;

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
    start: heading("Graphics card"), picture: heading("First picture"), zones: heading("Needed now", false), shaders: heading("Shaders", false),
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
  const zoneBox = make("div", "zones"), awayBox = make("div", "away");
  /** What nobody waits for: a line each, or on a phone all names in one. */
  const away = { head: heading("Comes when you go there", false), list: make("div", "pairs"), line: make("p"), cells: new Map() };
  awayBox.append(away.head, away.list, away.line);
  awayBox.hidden = true;
  if (real) panel(heads.zones, p.world.node, zoneBox, p.far.node, p.other.node, awayBox);
  panel(heads.start, first.map((s) => s.node), heads.picture, last.map((s) => s.node));
  panel(heads.now, nowBox, heads.log, lines);
  panel(heads.shaders, shaderBox);
  panel(heads.memory, poolBox);
  set(heads.log.fact, "seconds since opening");
  set(el("build"), `Build ${build}`);
  const worldName = !real ? "Test world" : query.get("zone") ? query.get("zone").split(",").map(title).join(", ")
    : !query.get("world") || query.get("world") === "world" ? "The world" : query.get("world") === "all" ? "All zones" : title(query.get("world"));
  set(el("world"), worldName);

  // ---- what the engine says ------------------------------------------------------------------

  /** Kinds that nobody needs before the player comes near them have no line, and nobody waits for them. */
  const needed = () => zones.filter((z) => !z.later);
  /** The first file that hasn't opened yet. What comes of it later, nobody waits for. */
  const reading = () => zones.find((z) => z.state !== "done" && !z.opened);
  const got = () => (rest?.total ? rest.total - rest.missing : Math.max(hadBytes, zones.reduce((sum, z) => sum + z.got, 0)));
  /** Nothing until the size of every file is known: a part must never pass for the whole. And in parts nothing before the loader has said what
   *  is missing: until then only the beginning of each file counts, and all that lay on the disk looked like 440 MB still to download. */
  const total = () => (rest ? rest.total : inParts ? 0 : needed().every((z) => z.size) ? needed().reduce((sum, z) => sum + z.size, 0) : 0);
  /** Something is still to come. In parts nobody knows how much before the zones round the start are open. */
  const lacks = () => (rest ? !!rest.missing : inParts);
  /** Nothing is left to download. */
  const allHere = () => (rest ? !rest.missing : !inParts && total() > 0 && got() >= total());
  const partOf = (v) => (v.of ? `${count(v.n)} of ${count(v.of)}` : v.n ? count(v.n) : "");

  /** How long each zone's whole file is, by its name. Online the page says it, see `tools/pages/online.ts`. */
  const lengths = new Map();
  try {
    const { names, sizes = [] } = JSON.parse(document.getElementById("zones")?.textContent ?? '{"names":[]}');
    if (!query.has("zone") && (query.get("world") ?? "world") === "world") names.forEach((name, i) => { if (sizes[i] > 0) lengths.set(name, sizes[i]); });
  } catch { /* not ours: then the server is asked */ }

  // ---- all that comes, not only the zones around ---------------------------------------------------

  const HERE = `on this ${phone ? "phone" : "computer"}`;
  /** How long every file of this release is, by its name without folder and number. Online the page says it, see `tools/pages/online.ts`. */
  const weights = new Map(), hashes = new Map(), nameOf = (file) => file.replace(/^data\//, "").replace(/-\d{9}(?=\.\w+$)/, "");
  try {
    if (lengths.size) for (const [file, bytes] of Object.entries(JSON.parse(document.getElementById("weights").textContent))) weights.set(nameOf(file), bytes);
    for (const [file, hash] of Object.entries(JSON.parse(document.getElementById("files").textContent))) hashes.set(`${hash}/${file}`, nameOf(file));
  } catch { /* a page of one's own: then only the zones are counted */ }
  /** A zone may have a plainer file, `lean_`, and one more for iPhones, `phone_`. Which of them this device takes, the best first: `files_for` in
   *  `params.rs`. The page guesses it, and doesn't know a computer with little graphics memory. An engine that says it, `plainer`, is believed. */
  const VERSION = /^(lean|phone)_/, SAFARIS = /AppleWebKit\/(?!.*Chrome\/)/;
  let taken = [];
  const versionOf = (name) => VERSION.exec(name)?.[0] ?? "", plainName = (name) => name.replace(VERSION, "");
  /** The version of a file that this device asks for, "" for the one for everybody. */
  const takenOf = (name) => taken.find((v) => weights.has(v + name)) ?? "";
  const weigh = (name) => weights.get(takenOf(name) + name) ?? 0;
  const ofZone = (zone, what) => weigh([zone, what].join("."));
  /** Files that every visit loads before one can fly, beside the zones: the page, the engine, and the lists of the world. Which heroes and
   *  pictures of the menu come as well depends on the player, so they count as soon as they are here, and so do the winds and the water. */
  const ALWAYS = /^((?!maker|fresh|folk|life_)[\w-]+\.(js|css|wasm)|loading\.webp|world\.(wsworld|kinds|traits|map))$/;
  /** Only a page without the people's server loads these, to move the residents by itself: `web/life/folk.js`. Until they are here they are in
   *  no number. With 61.3 an iPhone at the people's address stopped at 486 of 490 MB, because it never asked for them. */
  const ALONE = /^(folk\.js|life_bg\.wasm|world\.ways)$/;
  /** This device never asks for it. */
  const never = (name) => versionOf(name) !== takenOf(plainName(name)) || name.endsWith(phone ? ".wslife" : ".wslite") || (!phone && /\.(floor|grain)$/.test(name));
  let others = [], always = new Set();
  function goBy(row) {
    taken = row;
    for (const name of lengths.keys()) lengths.set(name, ofZone(name, "wshard") || lengths.get(name));
    for (const z of zones) z.size &&= lengths.get(z.file) ?? z.size;
    others = [...weights.keys()].filter((name) => !/\.(wshard|tables)$/.test(name) && !never(name));
    always = new Set(others.filter((name) => ALWAYS.test(plainName(name))));
  }
  // One for iPhones only counts with a world file of its own.
  goBy((phone ? SAFARIS.test(navigator.userAgent) ? ["phone_", "lean_"] : ["lean_", "phone_"] : window.graphics?.low ? ["lean_"] : [])
    .filter((v) => v === "lean_" || weights.has("phone_world.wsworld")));
  /** What the service worker keeps by now, what it had before this visit, and when it was asked last. */
  let lies = null, hadBefore = null, askedAt = -Infinity;
  async function askWhatLies() {
    if (!weights.size || clock() - askedAt < 1000) return;
    askedAt = clock();
    try {
      const all = await caches.has("page-files") ? await (await caches.open("page-files")).keys() : [];
      lies = new Set(all.map((r) => hashes.get(decodeURIComponent(r.url.split("/kept/")[1] ?? ""))).filter(Boolean));
      // The first visit loads the page twice, and what has come since then came in this visit.
      hadBefore ??= earlier ? new Set() : lies;
    } catch { lies = null; }
  }
  /** Five numbers for each zone, from the loader (`visit` in `order.rs`): needed before one can fly, missing of that, here of the whole file, how
   *  much that has, and what came over the line. All but the last are without the zone's front and its tables. */
  let visit = null;
  /** All bytes that this visit needs before one can fly, and how many of those are here. `sure`: each zone has said what it needs. Null where
   *  the page doesn't know its files. */
  function truth() {
    if (!inParts || !weights.size || !kindsKnown) return null;
    const sum = { got: 0, all: 0, sure: !!visit, far: [0, 0], here: 0, world: 0 };
    zones.forEach((z, i) => {
      const [needs, missing, kept, pieces, came] = visit ? visit.slice(5 * i, 5 * i + 5) : [0, 0, 0, 0, 0];
      const whole = (lengths.get(z.file) ?? 0) + ofZone(z.file, "tables"), front = pieces ? Math.max(0, whole - pieces) : z.front ?? 0;
      const got = Math.max(came, needs - missing + front);
      // One that isn't open yet has said nothing. Of those around all comes, and that is known before.
      const all = pieces ? got + missing : z.later ? got : Math.max(got, whole);
      if (!pieces) sum.sure = false;
      z.truth = { got, all, whole, left: Math.max(0, whole - kept - front) };
      sum.got += got;
      sum.all += all;
      sum.world += whole;
      sum.here += whole - z.truth.left;
      if (z.later) sum.far = [sum.far[0] + got, sum.far[1] + all];
    });
    const has = (name) => (lies?.size ? lies.has(name) : always.has(name)), bytes = (list) => list.reduce((all, name) => all + weights.get(name), 0);
    const now = others.filter((name) => always.has(name) || (has(name) && hadBefore && !hadBefore.has(name)));
    sum.other = [bytes(now.filter(has)), bytes(now)];
    const counted = others.filter((name) => !ALONE.test(plainName(name)) || has(name));
    sum.after = bytes(counted.filter((name) => !now.includes(name) && !has(name)));
    sum.got += sum.other[0];
    sum.all += sum.other[1];
    sum.world += bytes(counted);
    sum.here += bytes(others.filter(has));
    return sum;
  }
  /** What is needed now, what comes when one goes there, and how much the whole world is. */
  function paintAll() {
    void askWhatLies();
    const all = truth();
    if (!all) return null;
    p.far.is(...all.far);
    p.other.is(...all.other);
    const far = zones.filter((z) => z.later && z.truth.whole).map((z) => [z.name, z.truth.left, z.truth.whole]), rows = [...far, ["People, voices, music", all.after, all.after]];
    const says = rows.map(([, left, whole]) => (left > whole * 0.02 ? mb(left) : HERE));
    for (const [i, [name]] of rows.entries()) {
      let cell = away.cells.get(name);
      if (!cell) {
        const line = make("div");
        line.append(make("span", "", name), cell = make("span"));
        away.list.append(line);
        away.cells.set(name, cell);
      }
      set(cell, says[i]);
    }
    const later = rows.reduce((sum, [, left]) => sum + left, 0);
    awayBox.hidden = !far.length;
    set(away.head.fact, mb(later));
    // A phone has one text in place of the list. No line of it ends between a number and its MB.
    set(away.line, `${rows.map(([name], i) => `${name} ${says[i].replaceAll(" ", "\u00a0")}`).join(", ")}.`);
    // What lies on the disk from an earlier visit the loader says only once the zones around are open.
    const more = visit ? ` ${mb(all.here)} of it are ${HERE}.${later > all.world * 0.01 ? ` ${mb(later)} come only when you go there.` : ""}` : "";
    set(el("whole"), `The whole world is ${mb(all.world)}.${more}`);
    return all;
  }

  /** Learns how long a whole file is before it comes, so that its bar has an end. */
  async function measure(zone) {
    // Some servers pack files for the way, and then name the packed length. Never when a part is asked for.
    const ask = { method: "HEAD", headers: { Range: "bytes=0-0" }, cache: "no-store" };
    const answer = await fetch(`./data/${zone.file}.wshard`, ask).catch(() => null);
    const head = answer?.ok && answer.headers;
    const size = head && Number(head.get("content-range")?.split("/")[1] ?? head.get("content-length"));
    if (!zone.size && size >= zone.got && size > 1 && !head.get("content-encoding")) zone.size = size;
  }

  // ---- the browser's store ---------------------------------------------------------------------

  /** Which world this page has. What is kept of another one says nothing about this one. */
  const worldHash = () => {
    // Its name there says what is in it: `tools/pages/names.ts`.
    try { return Object.entries(JSON.parse(document.getElementById("files").textContent)).find(([name]) => /^data\/world(-\w+)?\.wsworld$/.test(name))?.[1] ?? ""; } catch { return ""; }
  };
  /** Some browsers empty the store by themselves, and then all of the world comes again. So each visit writes down how much of it
   *  is kept, and the next one compares. It stands in two places: Safari empties `localStorage` along with the store, but not
   *  what the tab has in its history. `{world, bytes, touched, lost}`: `lost` is how often it was emptied. */
  let kept = null, compared = false, keeps = true, writtenAt = -Infinity, askedToKeep = false, emptied = "", isEmptied = false;
  /** What the browser says: whether it promises to keep it, how much it allows and how much there is. */
  let room = null, promise = "not asked";
  try { kept = JSON.parse(localStorage.getItem(KEPT)); } catch { /* no storage, or not ours */ }
  const inTab = !kept && history.state?.kept;
  kept ||= inTab || null;
  function write(to) {
    kept = to;
    try { history.replaceState({ ...history.state, kept: to }, ""); } catch { /* too often */ }
    try { if (to) localStorage.setItem(KEPT, JSON.stringify(to)); else localStorage.removeItem(KEPT); } catch { /* no storage */ }
  }
  async function askRoom() {
    const s = navigator.storage, [persisted, { quota, usage } = {}] = await Promise.all([s?.persisted?.(), s?.estimate?.()]);
    room = { persisted, quota, usage };
  }
  /** Asks the browser to keep it. Nobody waits for the answer. Firefox would put the question to the player, so it isn't asked. */
  async function askToKeep() {
    if (!room?.persisted && /AppleWebKit\//.test(navigator.userAgent) && navigator.storage?.persist) promise = (await navigator.storage.persist()) ? "yes" : "no";
    await askRoom();
  }
  /** Each time that the loader says how much is still to come. What it says first is what lay there before this visit. */
  function stored({ missing, total, zones: each }) {
    if (!keeps || !total) return;
    const bytes = total - missing, world = worldHash(), old = kept?.world === world ? kept : null;
    if (!compared) {
      compared = true;
      // So little that it can't be what was there. A browser may let go of a part, and then it isn't empty.
      if (old?.bytes > 5e7 && bytes < old.bytes / 4) {
        emptied = `${mb(old.bytes)} of the world lay in the store before, and ${mb(bytes)} now. ${inTab ? "All else that the page keeps was gone too" : "Only the store was emptied"}. Touched before: ${old.touched ? "yes" : "no"}`;
        write({ ...old, bytes, lost: (old.lost || 0) + 1 });
        note(emptied);
        void askRoom().catch(() => {}).then(() => send("emptied", `build ${build}, engine ${engine}\n${emptied}\n${storeSaid()}\nbrowser  ${browser}`));
      }
    }
    const now = clock(), first = !askedToKeep && each.some((n, i) => i % 2 === 0 && !n && each[i + 1]);
    if (first) {
      askedToKeep = true;
      askToKeep().catch(() => {});
    }
    if (!first && missing && now - writtenAt < 10_000) return;
    writtenAt = now;
    write({ world, bytes, touched: !!(old?.touched || navigator.userActivation?.hasBeenActive), lost: kept?.lost || 0 });
  }
  function storeSaid() {
    const size = (n) => (n >= 1e10 ? `${count(n / 1e9)} GB` : Number.isFinite(n) ? mb(n) : "unknown"), { persisted, quota, usage } = room ?? {};
    return `store    persisted ${persisted === undefined ? "unknown" : persisted ? "yes" : "no"}, asked ${promise}, quota ${size(quota)}, usage ${size(usage)}, world ${kept ? mb(kept.bytes) : "none"}, emptied ${kept?.lost || 0} times`;
  }
  /** The browser has deleted everything while the page runs. What the loader says it keeps is in no store any more, and the next visit
   *  shouldn't be surprised by that. */
  function wasEmptied() {
    emptied = `The browser deleted all that this page keeps, ${took(clock())} after its start. Touched before: ${navigator.userActivation?.hasBeenActive ? "yes" : "no"}`;
    [keeps, isEmptied] = [false, true];
    write({ world: worldHash(), touched: !!kept?.touched, bytes: 0, lost: (kept?.lost || 0) + 1 });
    note(emptied);
    void askRoom().catch(() => {}).then(() => send("emptied", `build ${build}, engine ${engine}\n${emptied}\n${storeSaid()}\nbrowser  ${browser}`));
  }
  /** Once somebody has touched the page, Safari keeps things. So all that is still open here goes into a new store, for the next visit:
   *  see `keep_again` in fetcher.rs. */
  async function keepAgain() {
    if (!isEmptied || !navigator.userActivation?.hasBeenActive) return;
    isEmptied = false;
    await askToKeep().catch(() => {});
    channel.port1.postMessage("afresh");
  }
  /** The player has removed the world by hand, so nobody has lost it. */
  hear.removed = () => write(null);
  askRoom().catch(() => {});

  let diskSays = "";
  /** What is wrong with the disk stays on the screen; a broken line shows as long as it is broken. */
  const hint = (text, passing = false) => {
    if (!passing) diskSays = text;
    if (text && el("hint").textContent !== text) note(text);
    set(el("hint"), text || diskSays);
  };
  /** Nothing of the world can be stored: a private tab, a full disk, or another tab has the store. Then nothing is loaded ahead, and the menu says so. */
  let noDisk = false;
  /** The files come in parts, and the loader says how much of each it needs before the start. */
  let inParts = false;
  /** What a zone that isn't open waits for, as `openings.rs` counts it. */
  const LATE = ["was being opened", "waited until one can fly", "waited for a loader"];
  /** Those that wait right now, and how long each did at the most, in seconds. */
  let lateNow = [];
  const lateMost = new Map();
  const lateSaid = () => [...lateMost].map(([text, s]) => `late     ${text} for ${took(s * 1000)}${lateNow.includes(text) ? " and still does" : ""}`);
  /** The zone loader, on a port of its own: the drawing worker may be busy. */
  const line = new Phase("The line");
  const LOADER = {
    at,
    parts() { inParts = true; },
    /** So much of it has to come before it opens. The bar shows the whole file where that is known. */
    size(bytes, zone) { if (zone) zone.size = lengths.get(zone.file) ?? bytes; },
    /** The whole world goes to the disk, or as much as the browser gives room for. */
    short(bytes) { keeps = false; hint(`This computer's disk has room for ${mb(bytes)} of the world. More of it loads again as you fly.`); },
    /** The answer to `keepAgain`. */
    afresh([blocks, seconds, why]) {
      keeps = !why;
      note(why ? `No new store: ${why}` : `A new store, ${count(blocks)} blocks copied in ${took(seconds * 1000)}`);
      guard += why ? `; no new store: ${why}` : `; a new store, ${count(blocks)} blocks in ${took(seconds * 1000)}`;
    },
    not_kept(why) {
      [keeps, noDisk] = [false, true];
      note(`The browser's store said no: ${why}`);
      hint("This browser keeps nothing on disk, so it downloads again every time. Perhaps this is a private window, or the page is open twice.");
    },
    /** One thing that runs, all of it in one message. */
    part(v) {
      news = clock();
      let s = every().find((s) => s.key === v.key);
      if (!s && v.key.startsWith("zone:")) {
        zones.push(s = new Zone(v.key.slice(5)));
        zoneBox.replaceChildren(...zones.map((z) => z.node));
      }
      s?.told(v);
      reads.push([performance.now(), got()]);
      // Until every kind is known, and how long its file is, a part would pass for the whole.
      if (restTold || !kindsKnown || !zones.every((z) => z.byPart && z.of)) return;
      const all = zones.reduce((sum, z) => sum + z.of, 0), here = zones.reduce((sum, z) => sum + z.n, 0);
      rest = { missing: all - here, total: all };
      goesAt(line.amount(zones.reduce((sum, z) => sum + (z.cached ? 0 : z.n), 0)).speed(clock()));
      if (enough()) leave();
    },
    /** Zones that have waited 10 s or more to be open: three numbers each, its place in the list, for what and for how many
     *  seconds. Empty once there are none. Only for the report, and no news. */
    late(all) {
      lateNow = [];
      for (let i = 0; i < all.length; i += 3) {
        const text = `${zones[all[i]]?.name ?? `zone ${all[i]}`} ${LATE[all[i + 1]]}`;
        lateNow.push(text);
        lateMost.set(text, Math.max(lateMost.get(text) ?? 0, all[i + 2]));
      }
    },
    /** What has to be here before one can fly early, in bytes: every zone in simple form, and what is seen
     *  from the start sharp enough. */
    near({ done, total }) {
      if (near?.done !== done) [news, near] = [clock(), { done, total }];
    },
    /** Zones are open, and the rest of their files comes by itself until all of it is there. */
    rest(all) {
      if (!all.total) return onlyNeeded();
      stored(all);
      [rest, restTold, visit] = [all, true, all.visit ?? null];
      truth();
      news = clock();
      if (all.rate) grewAt = clock();         // bytes come, though perhaps none of those that are counted
      if (all.rate && !much?.stopped) goesAt(all.rate);
      zones.forEach((z, i) => {
        if (!all.zones[2 * i + 1]) return;
        z.rest = visit && z.truth ? [Math.max(all.zones[2 * i], z.truth.all - z.truth.got), z.truth.all] : [all.zones[2 * i], all.zones[2 * i + 1]];
        if (z.later) [z.later] = [false, zoneBox.append(z.node)];
      });
      if (enough()) leave();
    },
    /** A visit may only download so much. The first message is a warning, and only for us. */
    too_much(v) {
      much = v;
      note(`${mb(v.came)} came, ${times(v)} what the world needs${v.stopped ? ". Downloading is paused" : ""}`);
      // Once in each visit. The files' names, how often and why: nothing about who or where.
      send("too-much", `build ${build}, engine ${engine}\n${v.text}`);
      if (!v.stopped) return;
      restRate = 0;
      sayPaused();
    },
    /** After `broken`, something came again. */
    flows() { hint("", true); },
    /** The server refused a request, and everybody waits for `wait` seconds. `requests`: so many were made before. */
    slower({ wait, requests, quiet }) {
      slower = clock() + wait * 1000;
      news = clock();
      const text = `${HOST} has asked us to slow down. It goes on by itself in about ${count(Math.ceil(wait))} s.`;
      if (gone) note(text); else hint(text, true);
      if (quiet) return;                     // before the engine is here nobody knows how many there were
      const made = requests ?? "a few";
      send("slower", `build ${build}, engine ${engine}\nThe server refused after ${made} requests for the world, ${took(clock())} after the page was opened. The first pause: ${wait.toFixed(1)} s`);
    },
    faster() {
      slower = null;
      news = clock();
      if (gone) note("The server answers again"); else hint("", true);
    },
    whole(_, zone) { if (zone) measure(zone); },
    world(bytes) {
      p.world.at(0.5).amount(bytes, bytes);
      note(`World file read, ${mb(bytes)}`);
    },
    /** Zones that an earlier release saved go to their new place, before any zone opens. */
    moving({ done, total }) {
      news = clock();
      if (p.moves.state === "wait") {
        p.world.done();
        p.world.node.after(p.moves.node);
        note(`Moving the saved zones, ${mb(total)}`);
      }
      p.moves.start().amount(done, total);
    },
    kinds(names) {
      p.world.done();
      if (p.moves.state === "on") p.moves.done();
      note(`The world has ${names.length} kinds of zone`);
      zones = names.map((n) => zones.find((z) => z.file === n) ?? new Zone(n));
      kindsKnown = true;
      for (const z of zones) z.size ||= lengths.get(z.file) ?? 0;
      zoneBox.replaceChildren(...zones.map((z) => z.node));
      if (!inParts) zones.filter((z) => !z.size).forEach(measure);
      mended("world");
      zones[0]?.start();
      reads.push([performance.now(), 0]);
    },
    /** Which of the kinds are needed at the start. The others open when the player comes near them. */
    first(kinds) {
      const now = new Set(kinds);
      zones.forEach((z, i) => { if (!now.has(i)) Object.assign(z, { later: true, opened: true, state: "done", from: clock(), to: clock() }); });
      if (needed().length === zones.length) return;
      note(`${needed().length} of them are near the start`);
      zoneBox.replaceChildren(...needed().map((z) => z.node));
      reading()?.start();
    },
    bytes(bytes, zone) {
      mended(zone?.file ?? "world");
      news = clock();
      // How long the world file is, nobody has said. So the bar only creeps.
      if (!zones.length) p.world.at(Math.min(0.45, bytes / 3e7)).amount(bytes);
      if (!zone) return;
      zone.got = bytes;
      if (bytes > zone.size) zone.size = 0;
      zone.start();
      if (zone.size) zone.part = Math.max(zone.part, bytes / zone.size);
      zone.wire = clock() - zone.from;
      zone.trouble = "";
      reads.push([performance.now(), got()]);
    },
    /** `size` is the whole file, `bytes` what it took to open it. */
    fetched({ bytes, cached, size = bytes }, zone) {
      if (!zone) return;
      LOADER.bytes(bytes, zone);
      zone.front = bytes;
      [zone.size, zone.cached, zone.unpacks] = [Math.max(size, lengths.get(zone.file) ?? 0), cached, true];
      if (!cached) overLine += bytes;
      note(`${zone.name}: ${mb(bytes)} ${cached ? "from the cache" : "read"} in ${took(zone.wire)}`);
    },
    opened({ shaders }, zone) {
      if (!zone) return;
      const ms = clock() - zone.from - zone.wire;
      if (zone.got) unpackMs = Math.max(unpackMs, ms / zone.got);
      note(`${zone.name} unpacked in ${took(ms)}, ${shaders.length} shader groups`);
      shaderNames.push(...shaders.map((s) => `${zone.name}: ${s}`));
      [zone.unpacks, zone.opened, zone.trouble] = [false, true, ""];
      mended(zone.file);
      zone.done();
      // Nothing came while it was unpacked, so that time says nothing about the speed.
      reads.splice(0, reads.length, [performance.now(), got()]);
      const next = reading();
      if (next) next.start();
      else p.lay.start();
    },
    /** The download broke. The loader goes on by itself after `wait` ms, or when asked if that is 0. */
    broken({ why, wait }, zone) {
      trouble(why, sortOf(why));
      // Open already, so this is about the rest of it, which sends no `bytes`.
      if (zone?.opened || zone?.state === "done") {
        note(`${zone.name} broke off: ${why}`);
        return hint("The download broke off. It goes on by itself as soon as the line is back.", true);
      }
      const what = zone ? `${zone.name} broke off at ${mb(zone.got)}` : "The world file broke off";
      if (zone) zone.trouble = wait ? `${what}. It goes on in ${took(wait)}.` : `${what}. It goes on as soon as the line is back.`;
      note(`${what}: ${why}`);
      if (wait) return;
      broken.set(zone?.file ?? "world", zone?.name);
      waits = true;
      sayBroken();
    },
    /** The server has another version of this file by now, or none, or sends no parts, or only empty
     *  answers. The loader gives up what is missing of it, and asks again now and then. */
    changed({ url: address, why }, zone) {
      const [its, name] = zoneOf(address, zone);
      trouble(address, "the server doesn't give this version");
      tellRefused(address, why);
      note(`The server no longer gives this version of ${name}`);
      // The loader doesn't count what it gave up, so by the numbers alone the zone would look complete.
      if (its) its.partly = true;
      // The world opens without a zone that isn't there: its far shape stands in its place.
      if (its && !its.opened) {
        [its.unpacks, its.opened, its.trouble] = [false, true, ""];
        mended(its.file);
        its.done();
        const next = reading();
        if (next) next.start(); else p.lay.start();
      }
      renewed.add(name);
      sayRenewed();
    },
    /** It gives that version again, so the rest of the file still comes. */
    back(address, zone) {
      const [its, name] = zoneOf(address, zone);
      if (its) its.partly = false;
      if (!renewed.delete(name)) return;
      note(`The server gives ${name} again`);
      // A panel that the player closed stays closed.
      if (!renewedBox?.isConnected) return;
      if (renewed.size || unread.size) sayRenewed(); else hide(renewedBox);
    },
    /** A piece of this file comes damaged each time, and the loader has given it up. The rest of the file is fine. */
    unread(address, zone) {
      const [its, name] = zoneOf(address, zone);
      tellRefused(address, "stays damaged");
      note(`A part of ${name} can't be read`);
      if (its) its.partly = true;
      unread.add(name);
      sayRenewed();
    },
    /** A loader died or stood still, and another one has taken over `what` it had. Nobody loses anything, so
     *  only the report says it. */
    left(what) {
      note(`A loader left ${what}, and another one took it over`);
      send("left", report());
    },
    /** The same, and it won't come back: the other one is new. */
    replaced(why) {
      note(`${why}: another one took over`);
      send("replaced", report());
    },
  };
  /** The zone and its name by the file's address: without a number, `zone` would be the one that is just being read. */
  function zoneOf(address, zone) {
    const file = String(address ?? "").split(/[?#]/)[0].split("/").at(-1).replace(/\.\w+$/, ""), its = zones.find((z) => z.file === file);
    return [its, its?.name ?? (file ? title(file) : zone?.name ?? "one zone")];
  }
  const both = (names) => names.join(", ").replace(/, ([^,]*)$/, " and $1");
  function sayBroken() {
    const names = [...new Set([...broken.values()].filter(Boolean))];
    offer(`The download${names.length ? ` of ${both(names)}` : ""} broke off. It goes on where it stopped, by itself, as soon as the line is back.`, "Try now", goOn);
  }
  const times = ({ came, needed }) => { const n = (came / needed).toFixed(1); return n === "2.0" ? "twice" : `${n} times`; };
  /** Without a disk the whole world never gets here, so nothing waits for it. */
  function onlyNeeded() {
    if (!rest || rest.total) hadBytes = got();
    [rest, restTold, news] = [{ missing: 0, total: 0 }, true, clock()];
    for (const z of zones) if (z.rest?.[0]) z.rest = [0, z.rest[1] - z.rest[0]];
    if (enough()) leave();
  }
  /** In flight the mouse is locked and can't click, so the button names its key. */
  const key = (b, letter) => { b.append(make("kbd", "", letter)); return b; };
  /** The place for them. Small ones lie under the menu. */
  const panels = make("div");
  panels.id = "panels";
  function notice(id) {
    const box = make("div", "panel");
    box.id = id;
    box.setAttribute("role", "alert");
    // A finger or a click on it doesn't steer.
    for (const name of ["pointerdown", "mousedown", "touchstart", "click"]) box.addEventListener(name, (e) => e.stopPropagation());
    return box;
  }
  function show(box) {
    if (!box.isConnected) panels.append(box);
    if (!panels.isConnected) document.body.append(panels);
    panels.classList.toggle("under", !panels.querySelector(".panel:not(.small)"));
  }
  function hide(box) {
    box?.remove();
    if (panels.firstChild) show(panels.firstChild);
    else panels.remove();
  }
  /** Asked for in flight: the next page goes on from there. Not after an error: the place itself may be what the engine can't bear. */
  const loadAgain = () => { window.states?.keepPlace(); location.reload(); };
  const renewed = new Set(), unread = new Set();
  let renewedBox = null;
  function sayRenewed() {
    hide(renewedBox);
    const box = renewedBox = notice("renewed"), keys = make("div", "keys"), names = [...renewed], it = names.length > 1 ? "them" : "it";
    keys.append(key(button("Reload", loadAgain), "R"), key(button("Close", () => hide(renewedBox)), "X"));
    // The Mac app says the same (`lacks` in `crates/app/src/ui.rs`), with other advice.
    const damaged = [...unread].filter((name) => !renewed.has(name));
    if (damaged.length) box.append(make("p", "", `A part of the world can't be read: ${both(damaged)}. Everything else goes on. Reload the page to load it afresh.`));
    // Most of the zones at once: that is an update, and ten names wouldn't say so.
    if (names.length) box.append(make("p", "", names.length > 3
      ? "A new version of the world is here. What has loaded stays, but the rest of this version is no longer there. Reload the page to get the new one."
      : `The server no longer gives this version of ${both(names)}, so the rest of ${it} is missing. The page asks for ${it} again now and then, and everything else goes on. Reload the page to load ${it} afresh.`));
    box.append(keys);
    show(box);
  }
  /** Lies over the menu, the loading screen and the flight: it has to be read wherever the player is. They can
   *  let one more world's size come, or close it and fly on with what is here. Then a small button stays. */
  function sayPaused() {
    hide(pausedBox);
    const box = pausedBox = notice("paused"), keys = make("div", "keys");
    keys.append(key(button("Keep going", keepGoing), "K"), button("Copy details", (b) => copy(b, report())), key(button("Close", closePaused), "X"));
    box.append(make("p", "", `This visit has downloaded ${mb(much.came)}, ${times(much)} what the world needs. Downloading is paused to save your data.`), keys);
    show(box);
  }
  function keepGoing() {
    if (!much?.stopped) return;
    much = { ...much, stopped: false };
    hide(pausedBox);
    note("The player lets more come");           // also news, or the wait would count as a standstill
    channel.port1.postMessage("more");
  }
  function closePaused() {
    pausedBox.classList.add("small");
    pausedBox.replaceChildren(key(button("Downloading is paused. Keep going", keepGoing), "K"));
    show(pausedBox);
  }
  /** A minute of flight with few pictures a second makes one report, or we'd never hear of a slow card. */
  const FEW = 25, LOOK_S = 5;
  let slowFor = 0, drawn = null;
  const watching = setInterval(() => {
    const n = !document.hidden && window.engine2?.canFly?.() ? hear.counts?.() : null, before = drawn;
    drawn = n?.frames ?? null;
    if (drawn === null || before === null) return void (slowFor = 0);
    slowFor = drawn - before < FEW * LOOK_S ? slowFor + LOOK_S : 0;
    if (slowFor < 60) return;
    clearInterval(watching);
    send("slow", details());
    if (builtIn()) sayWeaker();
  }, LOOK_S * 1000);
  /** Windows may give the browser the weaker of two graphics chips. Only Intel's names say for sure that one is built
   *  in: its cards have "hpg" in theirs. Once closed it never comes again. */
  const WEAKER = "engine2.weaker", builtIn = () => /Windows/.test(navigator.userAgent) && /^adapter intel (?!.*hpg)/m.test(machine);
  let weakerBox = null;
  function sayWeaker() {
    try { if (localStorage.getItem(WEAKER)) return; } catch { /* no storage */ }
    const box = weakerBox = notice("weaker"), keys = make("div", "keys"), name = /Edg\//.test(navigator.userAgent) ? "Edge" : "Chrome";
    keys.append(key(button("Close", closeWeaker), "X"));
    box.append(make("p", "", `The world runs slowly here. ${name} may be using the weaker of two graphics chips. You can try this: in the Windows Settings open System, Display, Graphics. Add ${name}, or choose it in the list, and set its Options to High performance. Then restart ${name}.`), keys);
    show(box);
    note("Said that the weaker of two graphics chips may be in use");
  }
  function closeWeaker() {
    hide(weakerBox);
    try { localStorage.setItem(WEAKER, "1"); } catch { /* it comes again next time */ }
  }
  /** Says whether the key was for the panel. The menu takes all keys while it is open, so it asks here first. */
  hear.pausedKey = (e) => {
    if (faulty || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return false;
    const open = (box) => box?.isConnected && !box.classList.contains("small"), run = {
      KeyK: much?.stopped && keepGoing, KeyR: open(renewedBox) && loadAgain,
      KeyX: open(pausedBox) ? closePaused : open(renewedBox) ? () => hide(renewedBox) : open(weakerBox) && closeWeaker }[e.code];
    if (!run) return false;
    run();
    return true;
  };
  addEventListener("keydown", hear.pausedKey, true);
  const muchSaid = () => [`loaded   ${mb(much.came)}, ${times(much)} the ${mb(much.needed)} the world needs${much.stopped ? ", so downloading is paused" : ""}`, ...String(much.text ?? "").trim().split("\n").map((l) => `         ${l}`)].join("\n");
  const channel = new MessageChannel(), reopened = { times: 0, ms: 0 };
  let unanswered = null;
  // Where they waited, by `tell_late` in loader.rs, and the second of the first ones.
  const lay = [0, 0, 0, 0, 0], LAY = ["a zone to open", "room", "the line", "the work on the answer", "a loader that was busy"];
  let layFrom = 0;
  channel.port1.onmessage = ({ data }) => {
    if (data.step === "reopened") return void (reopened.times++, reopened.ms += data.value);
    if (data.step === "waited") {
      layFrom ||= performance.now();
      return data.value.forEach((n, i) => { lay[i] += n; });
    }
    if (data.step === "stuck") {
      const first = !unanswered;
      unanswered = data.value;
      if (first && !faulty) setTimeout(() => send("stuck", report()), 1_000); // by then all have said where they waited
      return;
    }
    // Before this message: a file that the server gives again makes something missing once more.
    whole ||= gone && !lacks();
    // `flows` is about the whole line; a zone that isn't open yet says itself that it goes on.
    if (data.step === "flows") restBroke = false;
    if (data.step === "broken" && (gone || zones[data.zone]?.opened)) restBroke = true;
    if (gone && !faulty && ["rest", "part", "too_much", "changed", "unread", "back", "left", "replaced", "afresh", "slower", "faster"].includes(data.step)) LOADER[data.step](data.value, zones[data.zone]);
    if (!gone && !faulty) LOADER[data.step]?.(data.value, zones[data.zone] ?? reading());
  };
  // The service worker waits for the page's own files (`tools/pages/isolate.js`).
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (typeof data?.slower !== "number") return;
    if (data.slower) LOADER.slower({ wait: data.slower, quiet: true }); else if (slower) LOADER.faster();
  });
  navigator.serviceWorker?.startMessages();
  /** Safari deletes all that a page keeps while it runs, if nobody has ever touched its site: the service worker, the caches, the store
   *  and `localStorage`. Measured on an iPhone, some 5 s after the start. Online the headers for shared memory come from the service
   *  worker alone, so each worker that starts later is refused then, like that of the inhabitants. So the page looks whether its
   *  service worker is still there and asks for it anew, without a load and without a word on the screen. One touch, and Safari
   *  keeps everything from then on. */
  let guard = "", guarding = false, guarded = 0, hasGuard = false;
  async function looksAfter() {
    const all = navigator.serviceWorker, there = async () => !!(all.controller && (await all.getRegistration())?.active);
    if (guarding || guarded === GUARD_TRIES) return;
    guarding = true;
    try {
      if (await there()) return void (hasGuard = true);
      const from = clock(), number = (await all.getRegistrations()).length;
      guarded++;
      note(hasGuard ? "The browser has deleted the service worker, so the page asks for it anew" : "No service worker is in control, so the page asks for one");
      if (hasGuard) wasEmptied();
      hasGuard = false;
      await all.register("./isolate.js");
      // One that was there already takes over nobody by itself.
      void all.ready.then((r) => r.active?.postMessage("take over"));
      while (!(hasGuard = await there()) && clock() - from < GUARD_MS) await new Promise((go) => setTimeout(go, 100));
      guard += `; after ${took(from)} ${number} registered, asked for one, ${hasGuard ? `in control ${took(clock() - from)} later` : `none in control ${GUARD_MS / 1000} s later`}`;
      if (hasGuard) window.engine2?.inhabit?.();
    } catch (e) { guard += `; refused: ${e?.message ?? e}`; } finally { guarding = false; }
  }
  function standsGuard() {
    if (!navigator.serviceWorker || !crossOriginIsolated || !document.getElementById("files") || window.held) return;
    const [way] = performance.getEntriesByType("navigation");
    guard = `${navigator.serviceWorker.controller ? "in control" : "none in control"}${way ? `, the page came as ${way.type}, ${way.workerStart > 0 ? "from a service worker" : "from none"}, with ${count(way.transferSize)} bytes` : ""}`;
    const look = () => (void looksAfter(), void keepAgain());
    look();
    setInterval(look, GUARD_LOOK_MS);
    for (const touch of ["pointerdown", "keydown"]) addEventListener(touch, () => { askToKeep().catch(() => {}); look(); }, { capture: true, once: true, passive: true });
  }
  function goOn() {
    if (slower) return;                      // it would end what is under way, and ask for it once more
    waits = false;
    channel.port1.postMessage("again");
    if (broken.size) return;                 // what is said about it stays until something comes
    el("keys").replaceChildren();
    [offered, asked] = [false, false];
  }
  /** Something of it came. Another zone's word stays, but the page doesn't ask again while anything comes: that would
   *  end every download under way. The loader asks for the broken one by itself. */
  function mended(what) {
    if (!broken.size) return;
    waits = false;
    if (!broken.delete(what)) return;
    if (broken.size) return sayBroken();
    el("keys").replaceChildren();
    [offered, asked] = [false, false];
  }
  // A phone that is locked, or changes its network, ends every download. So the page asks again by itself:
  // when it is seen again, when the browser is back on the net, and every now and then.
  let waits = false;
  /** `news`: something happened that may have brought the line back, so also when nothing has come for a while. */
  const lineBack = (news) => {
    if (!gone && !faulty && !rests() && !document.hidden && (waits || (news && asked))) goOn();
  };
  document.addEventListener("visibilitychange", () => lineBack(true));
  // Awake again, from `phone.js`. A download that lives goes on by itself, and one that was lost says nothing at all.
  addEventListener("woke", ({ detail }) => {
    if (faulty) return;
    wakes++;
    note(`Awake again after ${took(detail * 1000)}`);
    const from = wokeAt = clock(), had = reads.at(-1)?.[0], missing = rest?.missing;
    setTimeout(() => {
      if (faulty || slower || wokeAt !== from || document.hidden || reads.at(-1)?.[0] !== had || rest?.missing !== missing) return;
      channel.port1.postMessage("again");
      waits = false;
    }, LOST_MS);
  });
  document.addEventListener("visibilitychange", () => tellTroubles());
  for (const name of ["online", "pageshow"]) addEventListener(name, () => lineBack(true));
  const asking = setInterval(() => (gone || faulty ? clearInterval(asking) : lineBack(false)), AGAIN_MS);

  /** How large the world is, once that is known. */
  function tellSize(all) {
    if (all > 1) set(el("world"), `${worldName}: ${count(all)} zones of ${zones.length} kinds`);
  }

  /** The drawing worker. Most of its start goes in small pieces: number `n` of `of`. */
  const WORKER = {
    at,
    card(name) {
      p.card.done(cardName = name);
      p.pools.start();
      note(`Graphics card open: ${name}`);
    },
    memory(bytes) {
      p.pools.amount(bytes).done();
      p.own.start();
      note(`Memory on the card is set aside: ${mb(bytes)}`);
    },
    laid({ zones, blocks }) {
      p.lay.amount(zones, zones).done();
      p.fill.start();
      note(`World laid out: ${count(zones)} zones`);
      tellSize(zones);
    },
    piece: (v) => PIECES[v.what]?.(v),
  };
  /** Engine shaders without which there is no picture, and that aren't there yet. */
  let ownLeft = 0, ownAll = 0;
  /** Adds memory to the pool of this name, and says how much there is by now. */
  function grow(name, bytes) {
    const old = pools.find((pool) => pool[1] === name);
    if (old) old[0] += bytes;
    else pools.push([bytes, name]);
    pools.sort((a, b) => b[0] - a[0]);
    return pools.reduce((sum, [size]) => sum + size, 0);
  }
  const PIECES = {
    // The pools take about as long as the tiles after them.
    pool({ name, n, of, bytes, ms }) {
      p.pools.at(n / of / 2).amount(grow(name, bytes));
      note(`Memory for ${name}: ${mb(bytes)}, ${count(ms)} ms`);
    },
    tiles({ n, of, bytes, ms }) {
      p.pools.at(0.5 + n / of / 2).amount(grow("textures", bytes));
      note(`Memory for textures, ${n} of ${of}: ${mb(bytes)}, ${count(ms)} ms`);
    },
    pipeline({ name, n, of, ms }) {
      p.own.at(n / of).amount(n, of);
      // Where a helper makes them, number 0 comes first, and then the world comes in beside them.
      [ownLeft, ownAll] = [of - n, of];
      if (!n) return;
      if (ms > slowest[0]) slowest = [ms, name];
      note(`Engine shader ${n} of ${of}, ${name}: ${count(ms)} ms`);
      if (!ownLeft && cardName) p.own.done();
    },
    fill({ name, n, of, bytes, ms }) {
      sentToCard += bytes;
      const what = name === "world" ? "the world's own" : title(name);
      p.fill.at(n / of).amount(sentToCard);
      note(`To the card: ${mb(bytes)} of ${what}, ${count(ms)} ms`);
    },
  };

  /** All the drawing worker says, from `page.rs`. */
  function hear(data) {
    if (typeof data.error === "string") return hear.fail(data.error);
    if (typeof data.machine === "string") machine = data.machine;
    if (typeof data.plainer === "string") return goBy(data.plainer.split(",").filter(Boolean));
    if (typeof data.helper === "string") return void (helper = data.helper);
    if (typeof data.own_left === "number") return void (ownLooks = data.own_left);
    if (typeof data.sharp === "boolean") {
      sharp = data.sharp;
      if (enough()) leave();
    }
    if (typeof data.takes === "string") {
      takes = data.takes.replace(/^pools /, "");
      // Beside the version, so that a screenshot tells it too: with a smaller size far things are much coarser.
      const line = document.getElementById("version");
      if (line) line.textContent = `${line.dataset.is ??= line.textContent} · ${takes.split(",")[0]} pools`;
    }
    if (typeof data.lost === "string") {
      back = true;
      const why = data.lost.trim().replace(/:$/, "") || "the browser gave no reason";
      losses.push(`after ${took(clock())}: ${why}`);
      try { localStorage.setItem(LOST, JSON.stringify([...lostBefore, ...losses.map((l) => `${today}, ${l}`)].slice(-5))); } catch { /* no storage */ }
      send("lost", report());
      note(`The graphics card went away: ${why}`);
    }
    if (typeof data.silent === "string") {
      note(data.silent);
      send("silent-card", report());
    }
    // What helped after a phone's sleep, so that we learn it from those who play.
    if (typeof data.woken === "string") {
      note(data.woken);
      send("woken", report());
    }
    if (typeof data.nobody === "string") {
      note(data.nobody);
      send("nobody", report());
    }
    if (gone || faulty) return;
    if (typeof data.step === "string") WORKER[data.step]?.(data.value);
    if (typeof data.card === "string") {
      p.card.done(cardName = data.card);
      p.pools.done();
      if (!real) p.frame.start();
      if (!ownLeft) {
        p.own.done();
        note("Engine's own shaders ready");
      }
    }
    if (typeof data.zones === "string") {
      p.lay.done();
      p.fill.done();
      p.frame.start();
      note("The world stands, drawing starts");
    }
    if (data.ready) {
      [fit, fitAt] = [true, clock()];
      if (enough()) leave();
    }
  }

  /** Counts from shared memory, and shaders finished since the last look. */
  function look() {
    const n = numbers = hear.counts?.() ?? null;
    if (!n) return;
    const [, asks] = asksFor();
    if (asks) makesFrom ||= clock();
    for (const [which, ms, ok] of hear.jobs?.(jobsSeen) ?? []) {
      jobsSeen++;
      const name = shaderNames[which] ?? "one of the test world's";
      if (ms > slowest[0]) slowest = [ms, name];
      note(`Shader ${count(jobsSeen)}${asks ? ` of ${count(asks)}` : ""}, ${name}: ${ok ? `${count(ms)} ms` : "failed"}`);
    }
    if (!n.frames) return;
    if (p.frame.state !== "done") note(`First frame drawn, ${count(n.lists)} draw lists`);
    back = false;
    p.lay.done();
    p.fill.done();
    p.frame.done(`${count(n.width)} x ${count(n.height)}`);
    const all = n.shaders + n.waiting + n.compiling + n.warming;
    if (all) p.shaders.at(n.shaders / all).amount(n.shaders, all);
    if (all && n.shaders === all) p.shaders.done();
    if (real) {
      const here = n.pages + n.coming;
      if (clock() - toldAt >= 1000 && p.shapes.state !== "done") {
        toldAt = clock();
        coming.push([toldAt, n.coming]);
        note(`Around you: ${count(n.pages)} pages, ${count(n.tiles)} tiles, ${count(n.coming)} groups to come`);
      }
      // The first groups come fast and the last ones slowly.
      p.shapes.at(here ? (n.pages / here) ** 4 : 0).amount(n.pages * PAGE);
      p.tiles.at(here ? (n.pages / here) ** 4 : 0).amount(n.tiles * PAGE);
      if (n.pages && !n.coming) {
        p.shapes.done();
        p.tiles.done();
      }
    }
    if (last.slice(0, -1).every((s) => s.state === "done")) p.calm.start().at(0, "watching");
  }

  // ---- numbers made from those ---------------------------------------------------------------

  /** Bytes a second over the last two seconds, or longer when little comes. */
  function speed() {
    const now = performance.now();
    while (reads.length > 2 && now - reads[1][0] > 2000) reads.shift();
    const [a, b] = [reads[0], reads.at(-1)];
    return a && now - a[0] > 300 && now - b[0] < 2000 ? (b[1] - a[1]) / ((now - a[0]) / 1000) : 0;
  }

  const openNow = () => needed().filter((z) => z.opened || z.state === "done").length;
  /** How much of getting ready is behind us, by the time it takes and not by the number of things: a shader takes 2 s in the first start after
   *  an update and 0.05 s in all others. What is still to do is reckoned from what the same took in this visit. */
  function readied(now) {
    const spent = now - (p.world.to || now), [made, asks] = asksFor(), zonesLeft = opensIn(now);
    // Before any shader was asked for or made, as many and as slow as a phone knows them that has to make some of them.
    const each = makesFrom && made ? (now - makesFrom) / made : 500, shadersLeft = (asks ? asks - made : fit ? 0 : 10) * each;
    // Shaders are made while zones open. After both the picture gets sharp.
    const left = Math.max(zonesLeft, shadersLeft) + (fit ? 500 : 1000 + 2000 * (1 - p.shapes.part));
    return spent / (spent + left);
  }
  const share = (list) => list.reduce((sum, s) => sum + (s.state === "done" ? 1 : s.part * 0.95), 0) / list.length;
  function done() {
    if (!real) return (share(first) + share(last)) / 2;
    if (!zones.length) return share(first) * FILES_FROM;
    if (inParts) {
      // All of the world has to be here, and the picture has to stand. What came from the disk took no time, then all of the bar is the zones that
      // open, the shaders and the picture. Until the loader says what is missing, it goes by whether the zones that are open came from the disk.
      if (!rest) return FILES_FROM + (1 - FILES_FROM) * (overLine ? 0.2 : 1) * readied(clock());
      cameWith ??= rest.total ? 1 - rest.missing / rest.total : 1;
      const line = cameWith > 0.9 ? 0 : 0.8, more = rest.further ?? 0;
      return FILES_FROM + (1 - FILES_FROM) * (line * (rest.total ? 1 - (rest.missing + more) / (rest.total + more) : 1) + (1 - line) * readied(clock()));
    }
    if (zones.every((z) => z.state === "done")) return FILES_TO + (1 - FILES_TO) * (0.25 * share(last.slice(0, 4)) + 0.75 * p.shapes.part);
    // Before every size is known, nobody can say which part of it is here, and the bar can't go back.
    return FILES_FROM + (FILES_TO - FILES_FROM) * (total() ? got() / total() : 0);
  }

  /** So fast the rest of the world comes now. The first files are small and come one by one, so a time made from their
   *  speed was ten times too long: nobody reads one before 4 s, nor while two seconds bring half as much again as the two before
   *  them. After 8 s there is one in any case, for a line may go up and down for ever: 61 still had none after 10.8 s at 20 MB/s. */
  function goesAt(rate) {
    if (!rate) return;
    const now = clock();
    if (now - steady.last > GROWS_MS) steady = { from: now, last: now, times: 0, seen: [], is: false };
    steady.last = now;
    steady.times++;
    restRate += (rate - restRate) * Math.max(0.1, 1 / steady.times);
    if (steady.is) return;
    steady.seen = [...steady.seen.filter(([at]) => now - at < 4000), [now, rate]];
    const lasted = now - steady.from, mean = (list) => list.reduce((sum, [, r]) => sum + r, 0) / list.length;
    const older = steady.seen.filter(([at]) => now - at >= 2000), newer = steady.seen.filter(([at]) => now - at < 2000);
    steady.is = lasted > 8000 || (lasted > 4000 && older.length > 0 && Math.abs(mean(newer) / mean(older) - 1) < 0.5);
  }

  /** Milliseconds until the zones that the start needs are open, by how long the others took. */
  function opensIn(now) {
    const open = openNow();
    return (needed().length - open) * (now - (p.world.to || now)) / Math.max(1, open);
  }
  /** Whether the shaders are what the page waits for: whether those that were asked for take longer than the files that still come, or before anybody
   *  knows of files, than the zones that still open. It goes by how fast the last ones were made, and doesn't change its mind over a little. */
  let onShaders = false;
  function waitsForShaders(now) {
    const [made, asks] = asksFor(), fast = p.shaders.speed(now);
    const make = made && !gone ? (asks - made) * (fast ? 1000 / fast : (now - makesFrom) / made) : 0;
    const other = rest?.missing ? (restRate ? (rest.missing + (rest.further ?? 0)) / restRate * 1000 : Infinity) : rest ? 0 : opensIn(now);
    return onShaders = make > other * (onShaders ? 0.7 : 1.3);
  }

  /** Something of the world came in the last few seconds: without that nothing is said about a speed or a time. */
  const comes = (now) => grows(now) || !real;
  /** What the page does while nothing is downloaded, while nobody knows yet how much of the world is still to come, or while the shaders take longer
   *  than the download: zones open, and shaders are made. One that this browser doesn't know takes a phone 1 to 5 s. It doesn't say that this is only
   *  once: a phone that knew them all had a slow one too. */
  function prepares(now) {
    const grew = grows(now);                 // asked for in any case: it remembers when that was
    const makes = inParts && waitsForShaders(now);
    if (restarted && performance.now() < 8000) return restarted;
    if (!makes && (inParts ? rest?.missing && grew : grew && !(near && near.done >= near.total))) return "";
    const [n, of] = ownLeft && ownAll ? [ownAll - ownLeft, ownAll] : !inParts || rest || makes ? asksFor() : [0, 0];
    // A phone held upright has room for 45 characters.
    if (n < of) return `Setting up the graphics, ${count(n)} of ${count(of)}`;
    if (!inParts || gone || rest?.missing || !zones.length) return "";
    // An iPhone 13 that keeps nothing on its disk stood at 97% for 7 s, with all shaders made: what the first view shows still came.
    if (rest) return numbers?.coming ? `Sharpening the view, ${count(numbers.coming)} parts to come` : `Getting ready, ${Math.floor(shown * 100)}%`;
    // "downloaded" after it was cut off on that phone.
    return `Getting ready, ${count(openNow())} of ${count(needed().length)} zones${overLine ? `, ${mb(overLine)}` : ""}`;
  }

  /** When something last came of its own: bytes, a shader, or shapes on the card. What is only said about it doesn't count. */
  let sign = "", cameAt = 0;
  function came(now) {
    const is = [got(), near?.done, rest?.missing, jobsSeen, ownLeft, numbers?.pages, numbers?.tiles].join();
    if (is !== sign) [sign, cameAt] = [is, now];
    return cameAt;
  }

  /** Something of what is counted has come in the last few seconds. Without that a time would only grow. */
  let had = -1, grewAt = 0;
  function grows(now) {
    if (got() !== had) [had, grewAt] = [got(), now];
    return now - grewAt < GROWS_MS;
  }

  /** Milliseconds left, or nothing while there is too little to judge by. */
  function left(now) {
    const comes = grows(now);                // asked for in any case: it remembers when that was
    if (!real || (!total() && !(rest && !reading()))) return null;
    if (!comes && (rest?.missing || reading())) return null;
    if (rest?.missing) return steady.is && restRate && !onShaders ? (rest.missing + (rest.further ?? 0)) / restRate * 1000 : null;
    if (inParts) return null;                // nothing comes over the line, so there is no speed to make a time from
    const zone = reading();
    if (zone) {
      // By all the time the files took so far, with the unpacking.
      const since = now - zones[0].from;
      if (since < 4000 || got() < 2e6 || zone.trouble) return null;
      // The last one is unpacked after that, by what the zones before it took.
      const unpack = Math.max(0, ...zones.filter((z) => !z.opened).map((z) => unpackMs * z.size - (z.unpacks ? now - z.from - z.wire : 0)));
      return since * (total() - got()) / got() + unpack + PICTURE_MS;
    }
    // At first the groups to come only grow. Once they fall, the last second says how fast.
    const since = now - p.lay.from, [was, is] = [coming.at(-2), coming.at(-1)];
    if (since < PICTURE_MS * 0.6) return PICTURE_MS - since;
    return was && is[1] < was[1] * 0.95 ? is[1] / (was[1] - is[1]) * (is[0] - was[0]) + 1000 - (now - is[0]) : null;
  }

  // ---- painting ------------------------------------------------------------------------------

  function paint() {
    if (enough()) return leave();              // the time for getting sharp may be over, and nothing says that
    if (gone || faulty) return;
    look();
    const now = clock(), n = numbers ?? {};
    for (const s of every()) s.paint(now);
    // It never goes back. In parts it glides, for the first shader alone may show that the rest takes far less time than reckoned.
    const to = Math.max(shown, Math.min(0.999, done()));
    shown = inParts ? shown + (to - shown) * 0.15 : to;
    el("bar").style.transform = `scaleX(${shown.toFixed(4)})`;
    set(el("share"), (Math.floor(shown * 1000) / 10).toFixed(1));
    const tenths = Math.floor(now / 100);
    set(el("clock"), `${String(Math.floor(tenths / 600)).padStart(2, "0")}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`);
    const all = real ? paintAll() : null, [here, needs] = all ? [all.got, visit ? all.all : 0] : [got(), total()];
    // With a + as long as a zone hasn't said yet what it needs.
    if (zones.length) set(el("bytes"), `${here < 1e8 ? (here / 1e6).toFixed(1) : count(here / 1e6)}${needs ? ` of ${count(needs / 1e6)}${all && !all.sure ? "+" : ""}` : ""} MB`);
    const zone = reading(), fast = zone ? speed() : 0, arriving = zones.filter((z) => z.state === "on" && (z.rest || !z.unpacks));
    // The same speed stands in the box: that of all zones that load now.
    const sum = rest?.missing ? restRate : arriving.reduce((all, z) => all + (z.cached ? 0 : z.speed(now)), 0) || (arriving.length && !inParts ? fast : 0);
    if (zones.length) set(el("speed"), much?.stopped && rest?.missing ? "paused" : !zone && !rest?.missing && rest?.total !== 0 ? "all here" : !arriving.length || !comes(now) ? "–" : rate(sum || (now - arriving.at(-1).from < 1000 ? topRate : 0)));
    if (sum) topRate = sum;
    const wait = left(now);
    if (wait === null) {
      finish = 0;
      set(el("left"), "–");
    } else {
      // Follows a new guess slowly, and otherwise counts down with the clock.
      const target = now + wait;
      finish = finish ? finish + (target - finish) * 0.06 : target;
      set(el("left"), about(Math.max(0, (finish - now) / 1000)));
    }
    const span = (list) => {
      const began = list.filter((s) => s.state !== "wait");
      return began.length ? took(Math.max(...began.map((s) => s.to || now)) - Math.min(...began.map((s) => s.from))) : "";
    };
    set(heads.start.fact, span(first));
    set(heads.picture.fact, span(last));
    const loads = counted();
    if (zones.length) set(heads.zones.fact, loads ? `${loads}${sum && comes(now) && !loads.includes("unpacking") ? `, ${rate(sum)}` : ""}` : `${needed().filter((z) => z.state === "done").length} of ${needed().length} kinds`);
    paintNumbers(n);
    for (let i = 0; i < LINES; i++) {
      const [at, text] = log[i] ?? [0, ""], [time, what] = lines.children[i].children;
      set(time, text && (at / 1000).toFixed(3));
      set(what, text);
    }
    const ill = every().find((s) => s.trouble), trouble = ill && (ill.byPart ? `${ill.name} broke off: ${ill.trouble}` : ill.trouble);
    const busy = every().filter((s) => s.state === "on" && !(s instanceof Zone || s instanceof Sum)).map((s) => s.name);
    // What else runs beside the files stands in the boxes below. "All in place, 9 loading" was both at once.
    const load = needed().filter((z) => z.state === "on" && (z.rest || !z.unpacks)).length;
    const doing = loads ? (load ? `${load} of ${needed().length} zones loading` : loads) : busy.length ? `${busy.length === 1 ? "Now" : `${busy.length} at once`}: ${busy.join(", ")}` : "";
    set(el("now"), trouble ?? (much?.stopped ? "Downloading is paused." : back ? "The graphics card went away. The engine opens it again." : (prepares(now) || doing)));
    offers(now, n);
    remember(now);
    wakesUp(now);
    stuck(now);
  }

  /** `3 loading, 1 unpacking`, or nothing. */
  function counted() {
    if (much?.stopped && rest?.missing) return "paused";
    const on = zones.filter((z) => z.state === "on"), unpack = on.filter((z) => z.unpacks && !z.rest).length, load = on.length - unpack;
    return [load && `${load} loading`, unpack && `${unpack} unpacking`].filter(Boolean).join(", ");
  }

  function paintNumbers(n) {
    const [made, asks] = asksFor();
    set(heads.shaders.fact, asks ? `${count(made)} of ${count(asks)}` : "");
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
  /** Downloading has stopped, and it may never be all here. Only then can one go in with what there is. */
  function offerEarly() {
    earlyKey = button("", () => (window.menu?.fly ? window.menu.fly() : leave()));
    earlyKey.className = "early";
    earlyKey.append(make("i"), make("b", "", "Play"), make("small"));
    el("keys").replaceChildren(earlyKey, make("span"));
    paintEarly();
  }
  /** Locked, it fills up and says what it waits for. */
  function paintEarly() {
    if (!earlyKey?.isConnected) return;
    const can = early(), [fill, , says] = earlyKey.children;
    if (earlyKey.disabled === can) earlyKey.disabled = !can;
    fill.style.transform = `scaleX(${can || !near ? 0 : (near.done / near.total).toFixed(4)})`;
    set(earlyKey.nextSibling, "");
    set(says, can || !near ? "With what is here so far." : nearSays());
  }
  const nearSays = () => `First view: ${Math.floor(near.done / near.total * 100)}%, ${near.done < near.total ? `${mb(near.total - near.done)} to go` : "almost ready"}`;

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

  /** What found no room in a list on the card, so that something far away was left out. "" if all did. */
  function full() {
    const n = hear.counts?.() ?? numbers ?? {};
    return [n.listsFull && `${count(n.listsFull)} things were left out`, n.crowded && `in ${count(n.crowded)} frames zones far away went without what stands on them, last from ${count(n.crowdedFrom)} m on`,
      n.roomsShort && `${count(n.roomsShort)} zones have no room for their models`].filter(Boolean).join(", ");
  }

  /** Older browsers on Android name the phone's model in their line. Nobody needs that. */
  const browser = navigator.userAgent.replace(/(Android [\d.]+)[^)]*/, "$1");
  /** What the browser says of itself: its line hides the real version of Android and its own. Never the phone's model. */
  let versions = "";
  navigator.userAgentData?.getHighEntropyValues?.(["platformVersion", "fullVersionList"]).then((v) => {
    versions = [`${v.platform} ${v.platformVersion}`, ...(v.fullVersionList ?? []).filter((b) => !/not.?a.?brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`)].join(", ");
  }).catch(() => {});

  /** The chip's name from WebGL, for when WebGPU gives no card and so no name either. */
  let chip = "";
  function nameChip() {
    if (chip || /^adapter /m.test(machine)) return;
    try {
      const gl = document.createElement("canvas").getContext("webgl"), more = gl?.getExtension("WEBGL_debug_renderer_info");
      chip = String((gl && gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) || "no WebGL either");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch { chip = "WebGL doesn't say"; }
  }

  /** The drawing worker finds out more, but it may never have started. */
  const facts = () => machine.trim() || [`secure ${isSecureContext ? "yes" : "no"}`, `isolated ${self.crossOriginIsolated ? "yes" : "no"}`, `webgpu ${navigator.gpu ? "yes" : "no"}`,
    `memory ${navigator.deviceMemory ?? "unknown"} GB or more`, `cores ${navigator.hardwareConcurrency ?? "unknown"}`, "the drawing worker said nothing"].join("\n");

  /** The address with our own options only. What others hang on a shared link may stand for a person. */
  const OPTIONS = "mode zone world copies secs pipelines shaders ops live w h scale pools cap ahead loaders rests late overlay loading menu noclip walk hero change crowd riders names aa plants detail back view hiding sun frame shafts mips looks lacks clock ms hide within bloom lose lose_at lose_why packs low own renew";
  function address() {
    const named = [...query].filter(([name]) => OPTIONS.split(" ").includes(name)).map((option) => option.join("="));
    return location.origin + location.pathname + (named.length ? `?${named.join("&")}` : "");
  }

  /** Which graphics, and on iPhones and iPads after how many loads the page takes a new process, and how many there were since. */
  function graphics() {
    const { low, own = {} } = window.graphics ?? {}, base = low ? "Low" : "High", changed = Object.entries(own).map(([name, value]) => `${name}=${Number(value)}`);
    const renews = window.renews ? `, renew ${window.renews.most}, ${window.renews.loads} loads since` : "";
    return `${changed.length ? `Custom, ${base} with ${changed.join(" ")}` : base}${renews}`;
  }

  /** A page that grows until iOS ends it says nothing, and Safari tells no page what it holds. So the report has what we do know
   *  of the last minute: a row for each span of `ROW_MS`, and nothing else is counted for it. */
  const course = [];
  let row = null, hid = false, sized = false;
  /** Called once a second in flight. */
  function follow(now) {
    const n = hear.counts?.();
    if (!n) return;
    if (row) {
      row.late = Math.max(row.late, now - row.looked - 1000);
      row.looked = now;
      if (now - row.from < ROW_MS - 500) return;
      const s = (now - row.from) / 1000;
      course.push(`         ${(now / 1000).toFixed(0).padStart(5)} s ${((n.frames - row.frames) / s).toFixed(1).padStart(5)} FPS, ${mb(n.sentBytes - row.sent)} to the card, ${mb(n.wasmBytes)} in the drawing worker, `
        + `the card ${count(n.cardWait)} ms at most so far, the page ${count(row.late)} ms late${hid ? ", hidden" : ""}${sized ? ", another size" : ""}`);
      if (course.length > ROWS) course.shift();
    }
    row = { from: now, looked: now, late: 0, frames: n.frames, sent: n.sentBytes };
    hid = sized = false;
  }

  /** How long the page was hidden: a browser gives such a page no pictures, so nothing goes on there. */
  let hiddenAt = document.hidden ? clock() : null, hiddenMs = 0, hides = Number(document.hidden);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden === (hiddenAt !== null)) return;
    if (document.hidden) [hiddenAt, hides] = [clock(), hides + 1];
    else [hiddenAt, hiddenMs] = [null, hiddenMs + clock() - hiddenAt];
  });
  function seenSaid() {
    const now = hiddenAt === null ? 0 : clock() - hiddenAt;
    return `seen     ${hides ? `${hiddenAt === null ? "in view now" : `hidden now, for ${took(now)}`}, hidden ${hides === 1 ? "once" : `${hides} times`}, ${took(hiddenMs + now)} in all` : "in view all the time"}${wakes ? `, woke up ${wakes === 1 ? "once" : `${wakes} times`}` : ""}, screen kept on: ${window.keepAwake?.says ?? "not asked for"}`;
  }

  /** The drawing worker's passes. The steps are those of `report::pass`, and the last one says where it hangs. */
  const PASS = ["between two", "in the shaders", "in the moves", "with the others", "in the world", "drawing", "in what comes after drawing"];
  function passSaid() {
    const n = hear.counts?.() ?? numbers;
    if (n?.beats === undefined) return [];
    return [`passes   ${n.beats ? `${count(n.passes)} done, of ${count(n.beats)} frames that the browser gave, now ${PASS[n.pass] ?? n.pass}` : "none begun: the browser gave the drawing worker no frame"}`];
  }

  /** Everything that helps to find out what went wrong, as text. */
  function report(error) {
    const line = ([at, text]) => `${(at / 1000).toFixed(3).padStart(8)} ${text}`;
    const latest = log.slice(0, 8), start = oldest.filter((l) => !latest.includes(l));
    const running = every().filter((s) => s.state === "on").map((s) => s.name);
    return [`build    ${build}`, ...(engine ? [`engine   ${engine}`] : []), `card     ${cardName || "not opened"}`, `pools    ${takes || "not chosen"}`, `address  ${address()}`, `graphics ${graphics()}`, `browser  ${browser}`,
      ...(versions ? [`versions ${versions}`] : []), ...(chip ? [`chip     ${chip}`] : []),
      `window   ${innerWidth} x ${innerHeight} at ${devicePixelRatio}`,
      `time     ${new Date().toISOString()}, after ${took(clock())}`, `doing    ${gone ? "flying" : running.join(", ") || "starting"}`,
      `quiet    ${took(clock() - news)} since anything new`, seenSaid(), ...(helper ? [`helper   ${helper}`] : []), ...(near ? [`near     ${mb(near.done)} of ${mb(near.total)} of the first view`] : []), ...passSaid(), ...(guard ? [`worker   ${guard}`] : []), ...[...heard.values()].map(([when, text]) => `heard    ${text}, ${took(clock() - when)} ago`),
      `memory   ${memory()}`, storeSaid(), ...(emptied ? [`         ${emptied}`] : []), ...(course.length ? ["flight   the last minute:", ...course] : []), ...(full() ? [`full     ${full()}`] : []),
      `lost     ${losses.length ? `the graphics card, ${losses.length === 1 ? "once" : `${losses.length} times`}` : "nothing"}`, ...losses.slice(-4).map((l) => `         ${l}`),
      ...(lostBefore.length ? ["lost on earlier visits:", ...lostBefore.map((l) => `         ${l}`)] : []),
      ...(much ? [muchSaid()] : []),
      ...lateSaid(),
      ...(reopened.times ? [`reopened ${reopened.times} zones, in ${took(reopened.ms)} altogether`] : []),
      ...(unanswered ? [`stuck    ${count(unanswered[0])} questions to the loaders were open for 3 s or more while nothing was downloaded, the longest for ${took(unanswered[1] * 1000)}`, ...(layFrom ? [`         from ${took(layFrom)} on; they waited for ${LAY.map((w, i) => lay[i] && `${w}: ${count(lay[i])}`).filter(Boolean).join(", ")}`] : [])] : []),
      ...(error ? [`error    ${plain(error)}`] : []),
      "latest first:", ...latest.map(line), ...(start.length ? ["how it began:", ...start.map(line)] : []),
      facts()].join("\n");
  }

  // Our own collector, tools/reports. It keeps the text and nothing about who sent it.
  const REPORTS = "https://wildshard-engine2-reports.wildshard.workers.dev/";
  const sent = new Set();
  /** Sends a report once for each kind, and gives its number, or "" if it didn't get there. On this
   *  computer nothing is sent, or our tests would fill it. `last`: the page may be gone before the answer. Browsers
   *  refuse to keep more than 64 KB of that. */
  async function send(kind, text, last = false) {
    if (sent.has(kind) || ["127.0.0.1", "localhost"].includes(location.hostname)) return "";
    sent.add(kind);
    try {
      const answer = await fetch(`${REPORTS}?kind=${kind}`, { method: "POST", body: text.slice(0, 60_000), headers: { "content-type": "text/plain" }, keepalive: last && text.length < 30_000 });
      return answer.ok ? await answer.text() : "";
    } catch { return ""; }
  }

  /** What was wrong with downloads in this visit, and how often: `the file's name: the kind of trouble`. One
   *  report has it, when the page is left. Nothing in it is about who or where. */
  const troubles = new Map();
  /** Kinds of trouble by what the loader says. Whatever else it is, the line broke. */
  const SORTS = [[/\bstatus \d+/, (why) => `the server said ${/\bstatus (\d+)/.exec(why)[1]}`], [/too early/, () => "the answer ended too early"],
    [/another part|more of it here/, () => "another part than asked for"], [/ for [\d.]+ s|within [\d.]+ s|took too long/, () => "nothing came for too long"],
    [/has changed since/, () => "another file than the world was made with"], [/without anything in it/, () => "an empty answer"],
    [/stays damaged/, () => "a piece of it stays damaged"]];
  const sortOf = (why) => SORTS.find(([is]) => is.test(why))?.[1](why) ?? "the line broke";
  const fileAnd = (text, sort) => `${/([\w-]+\.[a-z]+)(?=[?:\s]|$)/.exec(String(text).split(/[?#]/)[0])?.[1] ?? "a file"}: ${sort}`;
  function trouble(text, sort) {
    const key = fileAnd(text, sort);
    if (troubles.has(key) || troubles.size < 60) troubles.set(key, (troubles.get(key) ?? 0) + 1);
  }
  /** Files that the server doesn't give, and what it said instead. One report has all that come within a few seconds
   *  of the first. The player reads of it, but we wouldn't: a world without half its zones still looks like one. */
  const refused = new Set();
  function tellRefused(address, why) {
    if (!refused.size) setTimeout(() => send("no-file", `build ${build}, engine ${engine}\n${[...refused].join("\n")}`), 5000);
    refused.add(fileAnd(address, sortOf(why)));
  }
  function tellTroubles() {
    if (!document.hidden || !troubles.size) return;
    send("downloads", `build ${build}, engine ${engine}\n${[...troubles].map(([what, n]) => `${n} x ${what}`).join("\n")}`, true);
  }

  /** This tab's own mark. It lives through a load, also when the browser itself loads a page again that it had ended. */
  let tab = "";
  try {
    tab = sessionStorage.getItem(TAB) || Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(TAB, tab);
  } catch { /* no storage */ }
  /** Kept while it loads, and on phones in flight too, so that the next visit knows of a tab or a browser that died. */
  function remember(now) {
    // A phone ends pages that nobody sees all the time, and nothing is wrong then.
    if (now - saved < (gone ? FLIGHT_MS : 1000) || (phone && document.hidden)) return;
    saved = now;
    try { localStorage.setItem(LAST, JSON.stringify({ at: Date.now(), tab, flew: gone, share: shown, text: report() })); } catch { /* no storage */ }
  }
  function forget() {
    try { localStorage.removeItem(LAST); } catch { /* no storage */ }
  }
  function askAboutLast() {
    let old = null;
    if (window.name.includes(WOKE)) {
      note(restarted = "Your phone was asleep. Starting again.");
      try { old = JSON.parse(sessionStorage.getItem(WOKE)); } catch { /* no storage */ }
      if (old?.text) send("woke", `The page loaded itself again at ${Math.floor(old.share * 100)} %, as nothing came any more after the phone had slept.\n${old.text}`);
      return;
    }
    try {
      old = JSON.parse(sessionStorage.getItem(RELOADED));
      sessionStorage.removeItem(RELOADED);
    } catch { /* no storage */ }
    if (old?.text) {
      note(`Loaded again by itself: ${old.why}`);
      send("reload", `The page loaded itself again ${old.flew ? "in flight" : `at ${Math.floor(old.share * 100)} %`}. ${old.why}\n${old.text}`, true);
      if (!old.flew) offer(`This page has loaded itself again. ${old.why}.`, "Copy details", (b) => copy(b, old.text));
      return;
    }
    try { old = JSON.parse(sessionStorage.getItem(AGAIN)); } catch { /* no storage */ }
    if (old?.text) {
      try { sessionStorage.setItem(AGAIN, "true"); } catch { /* no storage */ }
      note(`Loaded again: it stood still for ${STUCK_MS / 1000} s at ${Math.floor(old.share * 100)} %`);
      return void send("again", `The page stood still at ${Math.floor(old.share * 100)} % and loaded itself again.\n${old.text}`);
    }
    try { old = JSON.parse(localStorage.getItem(LAST)); } catch { /* no storage, or not ours */ }
    // Younger than that, and it is another tab that still loads or flies.
    if (!old?.text || ((!tab || old.tab !== tab) && Date.now() - old.at < (old.flew ? FLIGHT_MS : 0) + 3000)) return;
    const where = old.flew ? "in flight" : `at ${Math.floor(old.share * 100)} %`;
    forget();
    send("died", `The page before this one stopped ${where} and said nothing.\n${old.text}`);
    offer(`Last time this page stopped ${where}. The details help us find out why.`, "Copy details", (b) => copy(b, old.text));
  }

  /** For how long there was no new `sign`. Only time counts in which the page was seen and awake, so not that of a locked phone. */
  const quiet = () => {
    let ms = 0, newest = 0, ticked = 0;
    return (now, sign) => {
      ms = sign === newest ? ms + (document.hidden ? 0 : Math.min(now - ticked, 1000)) : 0;
      [newest, ticked] = [sign, now];
      return ms;
    };
  };
  const noNews = quiet(), noSign = quiet();
  /** Nothing has come since the phone woke up, though all of it was asked for again. The files that are here stay, and so does what the
   *  system made of the shaders, so a new start is quick. Once in a visit: the mark is in the tab's name as well, for a browser that
   *  keeps nothing. */
  function wakesUp(now) {
    const last = came(now);
    if (wokeAt === null || document.hidden) return;
    if (last > wokeAt + 20_000) return void (wokeAt = null);          // it goes well
    if (now - Math.max(wokeAt, last) < WAKES_MS || rests() || broken.size || stands() || window.menu?.sheet?.() || navigator.onLine === false) return;
    wokeAt = null;
    let was = window.name.includes(WOKE);
    try { was ||= !!sessionStorage.getItem(WOKE); } catch { /* no storage */ }
    if (was) return;
    window.name += WOKE;
    try { sessionStorage.setItem(WOKE, JSON.stringify({ share: shown, text: report() })); } catch { /* no storage: nobody tells of it */ }
    location.reload();
  }
  /** The visit goes well again, so the next time it may start anew once more. */
  function awake() {
    window.name = window.name.replaceAll(WOKE, "");
    try { sessionStorage.removeItem(WOKE); } catch { /* no storage */ }
  }

  /** Nothing new for a minute: loads the page again, where that may help and nobody can fly yet. */
  function stuck(now) {
    const still = noNews(now, news);
    if (still < STUCK_MS || rests() || broken.size || (offered && stands()) || navigator.onLine === false) return;
    try {
      if (sessionStorage.getItem(AGAIN)) return;
      sessionStorage.setItem(AGAIN, JSON.stringify({ share: shown, text: report() }));
    } catch { return; }                      // no storage: nobody could tell that it was done once
    location.reload();
  }

  function offers(now, n) {
    // While the download is broken off, that is said, with a button: no second word takes its place or wipes it.
    const mute = noSign(now, Math.max(news, alive)) > SILENT_MS;
    if (!rests() && silent !== (!broken.size && mute)) {
      silent = !silent;
      if (silent) {
        nameChip();
        offer("Nothing new for 30 s. It may still go on. The details help us find out why.", "Copy details", (b) => copy(b, report()));
        send("silent", report());
      }
      else if (!broken.size) el("keys").replaceChildren();
    }
    const zone = reading();
    const still = zone ? performance.now() - (reads.at(-1)?.[0] ?? 0) : 0;
    if (zone && !zone.trouble && !zone.unpacks && still > 8000 && !asked && !rests()) {
      asked = true;
      offer(`Nothing more of ${zone.name} has come for 8 s. You can ask the server again; what is here stays.`, "Ask again", goOn);
    } else if (asked && zone && still < 1000) {
      asked = false;
      el("keys").replaceChildren();
    } else if (inParts) {
      if (offered && early()) return paintEarly();
      offered = early();
      if (offered) offerEarly();
      else if (earlyKey?.isConnected) el("keys").replaceChildren();
    } else if (!offered && n.frames && p.shaders.state === "done") {
      // Every zone shows its far look from the first frame on, and now with its own shaders.
      offered = true;
      if (early()) offerEarly();
    }
  }

  // ---- the end, one way or the other ---------------------------------------------------------

  /** For good: nothing of it stays, no timer either. */
  function leave() {
    if (gone || faulty) return;
    if (wentAnyway) {
      const [made, asks] = asksFor();
      const lacked = [made < asks && `${count(asks - made)} of ${count(asks)} shaders`, numbers?.coming && `${count(numbers.coming)} groups of shapes`, rest?.further && `${mb(rest.further)} of zones further out`, rest?.stands === false && "a zone further out that isn't open", !sharp && "the word that all is sharp"].filter(Boolean).join(", ");
      note(`In without all of it, since nothing got further for ${SHARP_MS / 1000} s. Missing: ${lacked}`);
      send("unfinished", `build ${build}, engine ${engine}\nThe start let the player in without all of the first view, since nothing got further for ${SHARP_MS / 1000} s.\nMissing: ${lacked}\n${report()}`);
    }
    gone = true;
    window.keepAwake?.("loading", false);
    awake();
    forget();
    ended = clock();
    clearInterval(timer);
    saved = -FLIGHT_MS;                      // the first moments of a flight are the likeliest to end it
    if (phone) flight = setInterval(() => {
      if (faulty) return clearInterval(flight);
      follow(clock());
      remember(clock());
      // The lists of a phone are small, and nobody would write to us of something that isn't there.
      if (full()) send("full", report());
    }, 1000);
    // In one step: a fade would have the card draw both pictures, just when it has most to do.
    root.remove();
    // Unpacked it is 15 MB on a phone, and this script would hold it for the whole visit.
    art.replaceChildren();
    if (!sharp || lacks()) inCorner();
  }

  /** You can fly already. A line in the corner says what still comes, until all is here and the worker says `sharp`. */
  function inCorner() {
    corner = make("div");
    corner.id = "sharpening";
    if (!navigator.webdriver) document.body.append(corner);   // not in the pictures of test tools
    const tick = setInterval(() => {
      const n = hear.counts?.(), missing = rest?.missing;
      if (!lacks() && sharp) {
        clearInterval(tick);
        return corner.remove();
      }
      corner.hidden = !!much?.stopped;           // the panel stands there, and says it
      // Early on nobody knows yet how much is missing, and the server may refuse all the same.
      if (slower) set(corner, `${HOST} has asked us to slow down. ${missing ? `${mb(missing)} to go, and it` : "It"} goes on by itself.`);
      else if (missing && restBroke) set(corner, `The download broke off, ${mb(missing)} to go. It goes on by itself.`);
      else if (missing) set(corner, `Loading the world: ${mb(missing)} to go${grows(clock()) && steady.is && restRate ? `, ${about(missing / restRate)}` : ""}`);
      else if (n) set(corner, `Sharpening: ${count(n.coming)} groups to come`);
    }, PAINT_MS);
  }

  const RELOAD = "Open this page again.";
  /** What has WebGPU, as of December 2026: Safari from iOS 26 and macOS 26 on. */
  const BROWSER = ios ? "On an iPhone or iPad it needs iOS 26 or newer. Look in Settings, General, Software Update."
    : android ? "Open this page in the newest Chrome. On most phones it also needs Android 12 or newer."
    : mac ? "Open this page in a new version of Chrome, or in Safari on macOS 26 or newer." : "Open this page in a new version of Chrome or Edge.";
  const CLOSE = `Close other tabs and ${apps} that draw a lot.`;
  const QUIT = !chrome ? CLOSE : android ? "Close Chrome in the list of open apps. Leaving it is not enough." : mac ? "Quit Chrome completely (Cmd+Q). Closing the window is not enough." : "Close every Chrome window. Closing this one is not enough.";
  /** A sign in what the engine says, a title, and what helps. The first that fits is taken. */
  const FAULTS = [
    // As of December 2026 Chrome keeps WebGPU from all of these chips, for safety. So its switches are no advice either.
    [/(no graphics card is available|has no WebGPU)[^]*Xclipse/i, "Browsers can't use this phone's graphics chip yet", ["This phone has a Samsung Xclipse chip. Chrome doesn't let any web page draw with WebGPU on it yet, and this world needs that.",
      "You did nothing wrong, and no setting helps. It may work once Chrome allows this chip.", "Until then, open this page on a computer."]],
    [/no graphics card is available[^]*Android/i, "This page gets no graphics card", ["The browser has WebGPU, but gives it to no page on this phone, or not just now. On most phones it needs Android 12 or newer.",
      "Update Android and Chrome if you can. Then close Chrome in the list of open apps, and open this page again.", "If it says the same again, open this page on a computer."]],
    [/graphics process crashed|no graphics card is available/i, "This page gets no graphics card", !chrome ? ["The browser gives this page no graphics card, and doesn't say why.", CLOSE, RELOAD] : [
      "Either Chrome's graphics process crashed, or graphics acceleration is off. Chrome doesn't say which.",
      `${QUIT} Then open this page again.`,
      "If it says the same again: Chrome's Settings, System, switch on graphics acceleration. The address chrome://gpu shows what Chrome thinks of the card."]],
    [/refused to open/, "The graphics card didn't open", [QUIT, RELOAD]],
    [/\bBlocked\b/, "The graphics card went away, and a part of the picture didn't come back", ["The engine opened the card again, but it doesn't use the shader again that was running then.", RELOAD, "If it happens again, copy the details and send them to us."]],
    [/came to a standstill/, "Loading came to a standstill", [CLOSE, RELOAD, "If it happens again, copy the details and send them to us."]],
    [/graphics card was lost/, "The graphics card went away again and again", ["Close other pages and programs that draw a lot.", RELOAD]],
    [/isn't secure/, "This address isn't safe enough for WebGPU", ["Browsers give the graphics card only to addresses that begin with https. Open this page that way."]],
    [/has no WebGPU/, "This browser can't draw this world", ["The engine needs WebGPU, and this browser has none, or it is switched off.", BROWSER]],
    [/ASTC/, "This graphics card can't show this world", ["The world's textures need a card that reads ASTC or BC7, and the browser says that this one reads neither. Nearly every computer's card reads one of them.", "Nothing you set here changes that. Open this page on another computer."]],
    // Both only come after the engine has tried its smallest size by itself.
    [/the pools need/, "This graphics chip can't open the world yet", ["Even its smallest form needs larger pieces of graphics memory than this chip gives, and nothing you set here changes it.", "Open this page on a computer."]],
    [/no room for the pools/, "This graphics card has too little room", ["The world needs more memory than this card or this browser gives.", "Close other programs and pages that draw a lot."]],
    [/^(?!.*(HTTP status|MIME)).*(CompileError|WebAssembly)/i, "This browser is too old", ["It can't read the engine's code.", BROWSER]],
    [/has changed since this world was made/, "The files don't fit together", ["A zone was made again after the world file. Open this page again; if that doesn't help, make the world file again."]],
    [/no room on disk for whole zone files/, "This page needs room on the disk", ["A private window doesn't give it. Open this page in a normal window.", "In a normal window: close other tabs with this page, make about 1 GB of room on the disk, and open this page again."]],
    [/wshard.*status 404/, "A zone file is missing", ["The world names a zone that isn't on the server. Make that zone, or make the world file again without it."]],
    [/wsworld.*status 404/, "The world file is missing", /[?&]world=/.test(location.search) ? ["Look at the world's name in the address."] : [
      "The server doesn't have the file that this world begins with. A new version may be coming online just now: wait a minute.", RELOAD, "If it says the same again, copy the details and send them to us."]],
    [/loader \d+ broke: not a word/, "A part of the engine stopped answering", [`The browser may have ended it, often for lack of memory. Close other tabs and ${apps}.`, RELOAD, "If it happens again, copy the details and send them to us."]],
    [/loader \d+ broke|\.js didn't start/, "A part of the engine didn't arrive", ["The line may have broken off just then.", RELOAD, "If it happens again, copy the details and send them to us."]],
    [/shared memory/i, "This page can't get shared memory", ["The engine needs memory that all its parts share, and the browser gave none.", "Open it in a normal window, not in a private one.", BROWSER]],
    [/can't use .*=/, "The address has a mistake", ["The page doesn't know one of the options in the address. Take it out, or correct it."]],
    [/status (429|503)\b/, "The server is busy", [`${HOST} has asked us to slow down. Wait a minute.`, RELOAD]],
    [/status \d+|HTTP status|fetch|network|load failed|\.js\b/i, "The server doesn't answer", ["Look at your connection, or whether the server still runs.", RELOAD]],
  ];

  /** A new version came online while this page was opening: loads the newest one. Once for each version of the
   *  world, or a server that goes on giving the old page would keep it loading for ever. */
  function newer() {
    try {
      const world = worldHash(), done = JSON.parse(sessionStorage.getItem(NEWER) ?? "[]");
      if (!world || done.includes(world)) return false;
      sessionStorage.setItem(NEWER, JSON.stringify([...done, world]));
    } catch { return false; }                // on a page that isn't online, or without storage
    location.reload();
    return true;
  }

  /** The engine is about to load this page again. The next one says and reports why, since this one has no time left. */
  hear.reloads = (why) => {
    try { sessionStorage.setItem(RELOADED, JSON.stringify({ why, flew: gone, share: shown, text: report() })); } catch { /* no storage */ }
  };

  /** Shows why it stopped, on this same screen, also when that happens in flight. */
  hear.fail = (error) => {
    if (faulty || (/has changed since this world was made/.test(error?.message ?? error) && newer())) return;
    faulty = true;
    clearInterval(timer);
    const why = (error?.name === "CompileError" ? "CompileError: " : "") + String(error?.message ?? error);
    nameChip();
    const what = android ? `${why}\nAndroid ${chip}` : why;
    const [, name, help] = FAULTS.find(([sign]) => sign.test(what)) ?? [0, "The engine stopped", ["Open this page again.", "If it stops again, copy the details and send them to us."]];
    const text = report(why);
    forget();
    document.getElementById("menu")?.remove();
    panels.remove();
    const box = make("section", "fault"), list = make("ol"), keys = make("div", "keys");
    list.append(...help.map((h) => make("li", "", h)));
    keys.append(button("Try again", () => location.reload()));
    keys.append(button("Copy details", (b) => copy(b, text)));
    const told = make("p", "told", "");
    box.append(make("h1", "", name), list, keys, told, make("pre", "", text));
    send("fault", text, true).then((number) => { if (number) told.textContent = `We have this report. Its number is ${number}.`; });
    for (const part of [root.querySelector(".top"), root.querySelector(".bar.all"), el("hint"), el("keys"), el("cols")]) part.remove();
    root.querySelector("footer").before(box);
    root.setAttribute("role", "alert");
    el("now").remove();
    if (!root.isConnected) {
      art.innerHTML = picture;
      document.body.append(root);
    }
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
    p.engine.cached = cached;
    p.engine.done(size ? mb(size) : "");
    p.card.start();
    note(`Engine code here${size ? `, ${mb(size)}` : ""}`);
  };

  /** With the numbers of the corner, for when all runs and something still isn't right: slow, or wrong in the picture. */
  const details = () => `${report()}\n${window.engine2?.says?.() ?? ""}`;
  hear.copyDetails = (b) => copy(b, details());

  /** Bytes of the world that lie on this computer's disk by now, as the loader counts them, or null. */
  hear.saved = () => (rest?.total ? rest.total - rest.missing : null);

  /** For test tools: when each part of the start began and ended, in ms since the page was opened. */
  hear.phases = () => {
    const files = { from: zones[0]?.from ?? 0, to: zones.every((z) => z.to) ? Math.max(0, ...zones.map((z) => z.to)) : 0 };
    const parts = { "engine code": p.engine, device: p.card, pools: p.pools, "engine pipelines": p.own, "world file": p.world, files, layout: p.lay, tables: p.fill,
      "first frame": p.frame, shaders: p.shaders, shapes: p.shapes, textures: p.tiles, "first picture": { from: last[0].from, to: fitAt || ended } };
    for (const z of zones) parts[`file ${z.file}`] = z;
    return Object.entries(parts).filter(([, s]) => s.from).map(([name, s]) => ({ name, from_ms: Math.round(s.from), to_ms: s.to || ended ? Math.round(s.to || ended) : null }));
  };
  /** The same numbers as on the screen, for the menu. `ready`: one can fly and all of the world is here, also after an early start.
   *  `early`: it stopped coming, and one can fly with what is here. */
  let whole = false;
  /** There is a picture one can fly in. */
  const stands = () => (inParts ? fit && (much?.stopped || !(near?.done < near?.total)) : offered) && !gone && !faulty;
  /** One can fly, but the download has stopped. Otherwise everybody waits for all of it. */
  const early = () => !!much?.stopped && stands() && !allHere();
  hear.progress = () => {
    whole ||= gone && !lacks();
    const wait = whole ? 0 : left(clock());
    const all = gone || !visit ? null : truth();
    return { share: whole ? 1 : gone && total() ? got() / total() : shown, got: all?.got ?? got(), total: all?.all ?? total(), left: wait === null ? null : Math.max(0, wait / 1000), trouble: zones.find((z) => z.trouble)?.trouble ?? (much?.stopped ? "Downloading is paused" : slower ? `${HOST} has asked us to slow down` : restBroke ? "The download broke off" : ""), ready: whole, sharp: whole && sharp, noDisk, early: early(), near: near && !early() && !allHere() ? nearSays() : "", moving: p.moves.state === "on" ? `Moving the saved zones: ${p.moves.much()}` : "", prepares: !gone ? prepares(clock()) : ownLooks ? "Preparing the look" : "", fault: faulty, rate: rest?.missing ? restRate : 0, parts: every().map((s) => s.tell()) };
  };
  /** Bytes still to come, around and further off. For the menu's journeys. */
  hear.left = () => (rest?.missing ?? 0) + (rest?.further ?? 0);
  /** Starts early if one can fly already, and says whether it did. For the menu. */
  hear.begin = () => {
    if (early()) leave();
    return gone;
  };
  /** The menu is about to stop the engine and load another page. Should Safari end this one meanwhile and load it again by itself,
   *  that is no bad end either. So what the next visit would ask about goes now, and so does the engine's own mark of a start that
   *  never ended (`page.rs`), which would give that visit smaller pools. From here on this page touches neither: the worker may
   *  still say which pools it takes, and a late `pagehide` would take the next page's marks. */
  hear.leaves = () => {
    const marks = [LAST, "engine2.starting"];
    try {
      for (const name of marks) localStorage.removeItem(name);
      for (const call of ["setItem", "removeItem"]) {
        const real = Storage.prototype[call];
        Storage.prototype[call] = function (name, ...more) { if (!marks.includes(name)) real.call(this, name, ...more); };
      }
    } catch { /* no storage */ }
  };
  hear.port = channel.port2;
  window.loadingScreen = hear;
  // While it covers the picture, nobody steers what they can't see.
  for (const name of ["keydown", "wheel"]) addEventListener(name, (e) => { if (root.isConnected && !(name === "wheel" && e.target.closest?.("#menu"))) e.stopImmediatePropagation(); }, { capture: true, passive: true });
  root.addEventListener("mousemove", (e) => e.stopPropagation());

  p.share.start(0);
  if (crossOriginIsolated) {
    p.share.done(earlier ? "set up" : "on");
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
  if (phone) window.keepAwake?.("loading", true);
  standsGuard();
  // Whoever leaves on purpose has no question about it.
  addEventListener("pagehide", forget);
  if (phone) document.addEventListener("visibilitychange", () => {
    hid = true;
    if (document.hidden) forget();
    else saved = -FLIGHT_MS;
  });
  addEventListener("resize", () => { sized = true; });
  timer = setInterval(paint, PAINT_MS);
  paint();
})();
