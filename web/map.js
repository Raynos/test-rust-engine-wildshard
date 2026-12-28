// The map: a small round one while you fly or walk, and with M the whole world, where a click takes you.
//
// It comes at the first press, or else after everything that playing needs, and nothing waits for it. It asks the
// engine where you are (`engine2.place()`, which only reads shared memory), the menu which zone stands where
// (`menuWorld.world`), and goes to places the menu's way (`window.menu`). Without a menu, as in test tools, there is
// no map.
// The pictures are made by `tools/map/pictures.ts`. Until they are here, and where one is missing, a zone is a plain
// square in its colour, and until `world.map` is here, all have the same one.
(() => {
  /** What each kind of zone is from above, by its name: `name.map` beside its file, all together in `world.map`. `tools/map/pictures.ts` makes them. */
  const kinds = new Map();
  function readKinds(text) {
    for (const part of text.split(/^zone /m).slice(1)) {
      const [name, ...lines] = part.split("\n"), own = new Map(lines.map((l) => [l.slice(0, l.indexOf(" ")), l.slice(l.indexOf(" ") + 1).trim()]));
      if (own.get("map") !== "1") continue;
      const say = (what) => own.get(what) ?? "", number = (what) => Number(own.get(what)) || 0;
      kinds.set(name.trim(), { colour: say("colour"), wide: number("wide"), roads: say("roads"), more: lines.filter((l) => l.startsWith("road ")).map((l) => l.slice(5)), low: number("low"), step: number("step"), tops: say("tops"), stands: say("stands") });
    }
  }
  const menu = window.menu;
  if (!menu?.map || !window.menuWorld) return;

  const CELL = 562.5, HALF = CELL / 2, DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", TOPS = 32;
  /** The roads between zones: as wide, with such a roundabout and such ways in (`zones/roads`). Metres. */
  const ROAD = 14, ROUND = 15, ISLAND = 6.5, GATES = "M-281 0L-249 0M249 0L281 0M0 -281L0 -249M0 249L0 281";
  /** Metres from the middle of the small map to its edge, in the air and on foot. */
  const FAR = 560, NEAR = 300;
  /** CSS pixels that a zone has in the small map's ground. */
  const TILE = 120;
  /** CSS pixels: from here on a zone shows its roads and its name, and from here on a click means a spot and not the zone. */
  const NAMED = 92, EXACT = 48;
  /** CSS pixels: a zone smaller than the first begins to melt into its one colour, and from the second on it is only that.
   *  Thousands of small pictures would be nothing but flickering dots. */
  const MELTS = 110, MELTED = 44;
  /** So many zones the big map shows from left to right when it is first opened, but none smaller than so many CSS pixels. */
  const ACROSS = 7, SMALLEST = 110;
  const NEAREST = 1.7;                                       // CSS pixels for a metre, at most
  const OVER = 25, STEP_DOWN = 2, STEEP = 40;               // metres over what stands there, in the air and on foot; no fall onto or into more
  const NEVER_COMES = 60_000;
  const touch = matchMedia("(hover: none) and (pointer: coarse)").matches, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PLAIN = { colour: "#4a5a60", wide: 0, roads: "", more: [], low: 0, step: 0, tops: "", stands: "" };

  const make = (tag, className = "", ...inside) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...inside);
    return node;
  };
  const button = (className, label, run, ...inside) => {
    const b = make("button", className, ...inside);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", run);
    return b;
  };
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const nameOf = (kind) => window.menuWorld.says?.(kind, "called")?.join(" ") ?? kind.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  /** Null where the page knows that the file isn't there. */
  const fileAt = (name) => (window.fileAt ? window.fileAt(name) : `./${name}`);

  // ---- the world -----------------------------------------------------------------------------

  const world = () => window.menuWorld.world ?? null;
  /** The number of a cell in the list, or -1 outside. */
  function numberAt(x, z) {
    const w = world();
    return w && Math.abs(x) <= w.half && Math.abs(z) <= w.half ? (z + w.half) * w.side + x + w.half : -1;
  }
  const kindAt = (x, z) => {
    const i = numberAt(x, z), kind = i < 0 ? -1 : world().stands[i];
    return kind < 0 ? null : world().name(kind);
  };
  /** Quarter turns of a cell, anti-clockwise from above. */
  const turnAt = (x, z) => world()?.turns?.[numberAt(x, z)] ?? 0;
  const factsOf = (kind) => kinds.get(kind) ?? PLAIN;

  /** Where you are, or null. */
  function here() {
    const at = window.engine2?.place?.() ?? window.menuWorld.place?.() ?? null;
    return at && { x: at.cell[0] * CELL + at.x, z: at.cell[1] * CELL + at.z, cell: at.cell, heading: at.heading ?? 0, onFoot: at.walking || at.riding, people: at.people ?? 1 };
  }

  // ---- the pictures --------------------------------------------------------------------------

  /** For each kind its picture in halves, the largest first. A phone keeps none of the full ones: memory. */
  const pictures = new Map(), LARGEST = touch ? 256 : 512, LEAST = 32;
  /** Counts what has come, so that everybody sees what is out of date. */
  let edition = 0, asked = false;
  /** Colours, roads and heights: small, and nothing waits for them but the pictures. */
  const known = window.menuWorld.mapOf().then((text) => { readKinds(text); paths.clear(); edition++; }).catch((e) => console.warn(`No map: ${e.message}`));
  async function fetchPictures() {
    if (asked) return;
    asked = true;
    await known;
    for (const kind of new Set([...world().many.keys()].filter((k) => world().many[k]).map(world().name))) {
      const file = kinds.has(kind) && fileAt(`menu/above-${kind}.webp`);
      if (!file) continue;
      const img = new Image();
      img.decoding = "async";
      img.fetchPriority = "low";
      img.src = file;
      if (!await img.decode().then(() => true, () => false)) continue;
      const list = [];
      for (let size = LARGEST, from = img; size >= LEAST; size /= 2) {
        const c = make("canvas"), g = c.getContext("2d");
        c.width = c.height = size;
        g.imageSmoothingQuality = "high";
        g.drawImage(from, 0, 0, size, size);
        list.push(c);
        from = c;
      }
      pictures.set(kind, list);
      edition++;
      await sleep(60);                                       // never two in one frame
    }
  }
  /** Once nothing else is loading: the engine has all it wants, and the loading screen counts nothing any more. */
  async function whenQuiet() {
    const quiet = () => world() && ["running", "done"].includes(window.engine2?.state?.()) && (window.loadingScreen?.progress?.().ready ?? true);
    for (let calm = 0; calm < 3 && !asked; await sleep(1000)) calm = quiet() ? calm + 1 : 0;
    if (!asked) void fetchPictures();
  }

  // ---- drawing land and roads: for both maps ---------------------------------------------------

  /** A view is the world's metres at the upper left corner, pixels for a metre, and its size in pixels. */
  function cellsIn({ left, top, k, w, h }) {
    const side = world().half, from = (v) => Math.max(-side, Math.floor((v + HALF) / CELL)), to = (v) => Math.min(side, Math.floor((v + HALF) / CELL));
    return [from(left), from(top), to(left + w / k), to(top + h / k)];
  }
  /** `shown`: how much there is of the pictures, 0 to 1, over the zones' plain colours. */
  function land(g, view, shown = 1) {
    const { left, top, k } = view, [x0, z0, x1, z1] = cellsIn(view), edge = (c, from) => Math.round((c * CELL - HALF - from) * k);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const kind = kindAt(x, z);
      if (!kind) continue;
      // Whole pixels, so that no line stays open between two zones.
      const ax = edge(x, left), ay = edge(z, top), w = edge(x + 1, left) - ax, h = edge(z + 1, top) - ay, list = pictures.get(kind);
      if (!list || shown < 1) {
        g.globalAlpha = 1;
        g.fillStyle = factsOf(kind).colour;
        g.fillRect(ax, ay, w, h);
      }
      if (!list) continue;
      g.globalAlpha = shown;
      const picture = list.findLast((c) => c.width >= w * 0.9) ?? list[0], turn = turnAt(x, z);
      if (!turn) {
        g.drawImage(picture, ax, ay, w, h);
        continue;
      }
      g.save();
      g.translate(ax + w / 2, ay + h / 2);
      g.rotate(-turn * Math.PI / 2);
      g.drawImage(picture, -w / 2, -h / 2, w, h);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  const paths = new Map();
  /** A zone's roads: for each width in metres its lines. A map without `road` lines has one width for all. */
  function pathsOf(kind) {
    if (!paths.has(kind)) {
      const { wide, roads, more } = factsOf(kind);
      paths.set(kind, [[wide, new Path2D(more.length ? GATES : GATES + roads)], ...more.map((l) => [parseFloat(l), new Path2D(l.slice(l.indexOf(" ") + 1))])]);
    }
    return paths.get(kind);
  }
  /** `ratio`: pixels of the screen for one of the page's. */
  function roads(g, view, ratio) {
    const { left, top, k, w, h } = view, side = world().half, [x0, z0, x1, z1] = cellsIn(view), cell = CELL * k / ratio, near = cell >= NAMED;
    const at = (c, from) => (c * CELL - HALF - from) * k, ends = [at(-side, left), at(-side, top), at(side + 1, left), at(side + 1, top)];
    const lines = new Path2D();
    for (let x = x0; x <= x1 + 1; x++) { lines.moveTo(at(x, left), Math.max(0, ends[1])); lines.lineTo(at(x, left), Math.min(h, ends[3])); }
    for (let z = z0; z <= z1 + 1; z++) { lines.moveTo(Math.max(0, ends[0]), at(z, top)); lines.lineTo(Math.min(w, ends[2]), at(z, top)); }
    g.lineJoin = g.lineCap = "round";
    if (!near) {                                             // only a quiet net
      g.strokeStyle = `rgba(5, 12, 20, ${clamp(cell / 90, 0.16, 0.6)})`;
      g.lineWidth = Math.max(ratio * 0.75, ROAD * k);
      return g.stroke(lines);
    }
    const rim = Math.max(1.5 * ratio, 1.6 * k), wide = Math.max(2 * ratio, ROAD * k), round = ROUND * k;
    for (const [colour, more] of [["rgba(8, 16, 26, .62)", rim], ["#d5dde0", 0]]) {
      g.strokeStyle = g.fillStyle = colour;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const kind = kindAt(x, z);
        if (!kind) continue;
        g.save();
        g.translate((x * CELL - left) * k, (z * CELL - top) * k);
        g.rotate(-turnAt(x, z) * Math.PI / 2);
        g.scale(k, k);
        for (const [metres, path] of pathsOf(kind)) {
          g.lineWidth = Math.max(1.4 * ratio / k, metres * 0.6) + more / k;
          g.stroke(path);
        }
        g.restore();
      }
      g.lineWidth = wide + more;
      g.stroke(lines);
      g.beginPath();
      for (let z = z0; z <= z1 + 1; z++) for (let x = x0; x <= x1 + 1; x++) {
        g.moveTo(at(x, left) + round, at(z, top));
        g.arc(at(x, left), at(z, top), Math.max(round, wide * 0.8) + more / 2, 0, 7);
      }
      g.fill();
    }
    if (round < 5 * ratio) return;
    g.fillStyle = "#5d7a55";
    g.beginPath();
    for (let z = z0; z <= z1 + 1; z++) for (let x = x0; x <= x1 + 1; x++) {
      g.moveTo(at(x, left), at(z, top));
      g.arc(at(x, left), at(z, top), ISLAND * k, 0, 7);
    }
    g.fill();
  }

  // ---- the small map -------------------------------------------------------------------------
  //
  // It turns with you: up is what lies ahead, so left on it is left on the screen, and a small N says where north is.
  // Its ground is a picture of the nine zones round you, painted when you come into another one.
  //
  // It is one canvas, and it is painted in EVERY frame, also when nothing has changed. Measured on 2026-12-23: a page
  // that shows something new only now and then over the engine's picture makes frames late, 5 of 60 at 20 changes a
  // second, and one that does so in every frame makes none.

  const ground = make("canvas"), face = make("canvas"), north = make("canvas"), frame = make("canvas");
  const small = button("", "Map", () => show(true), face), pen = face.getContext("2d");
  small.id = "minimap";
  small.title = "Map (M)";
  small.hidden = true;
  small.addEventListener("mousemove", (e) => e.stopPropagation());
  const ratio = () => Math.min(2, devicePixelRatio || 1), WIDE = 'Rajdhani, Bahnschrift, "DIN Alternate", "Avenir Next Condensed", sans-serif';
  /** CSS pixels round the map for its ring and the N, and below it for the zone's name. */
  const ROOM = 10, NAME = 36;
  /** `radius` in CSS pixels, `dots`: the screen's pixels for each of them. */
  let radius = 0, dots = 1, reach = 0, middle = null, painted = -1, ticking = 0, lit = false, soil = null, people = 1;
  /** With two thumbs there is one small line under it: how many frames a second, `#fps`. A new zone's name, or how many
   *  others are here, takes its place for a moment. */
  const NEWS_MS = 3500, thumbs = () => "thumbs" in document.documentElement.dataset;
  let line = "", news = { text: "", until: 0 }, zone = null, met = 1;
  function lineNow(now, at) {
    const kind = kindAt(...at.cell);
    if (kind !== zone) [zone, news] = [kind, { text: kind ? nameOf(kind).toUpperCase() : "", until: now + NEWS_MS }];
    if (at.people !== met) {
      if (met <= 1 && at.people > 1) news = { text: `${at.people} PEOPLE HERE`, until: now + NEWS_MS };
      met = at.people;
    }
    return now < news.until ? news.text : "";
  }

  /** What lies over the ground and doesn't turn: ring, arrow and name. And the N, by itself. */
  function paintFrame() {
    const g = frame.getContext("2d"), c = (ROOM + radius) * dots, kind = middle && kindAt(...middle), narrow = radius < 70;
    [frame.width, frame.height] = [face.width, face.height];
    for (const [colour, wide, out] of [["rgba(6, 14, 22, .9)", 3, 0.5], [lit ? "#8fe3ff" : "rgba(143, 227, 255, .45)", lit ? 2 : 1, 2.5]]) {
      g.strokeStyle = colour;
      g.lineWidth = wide * dots;
      g.beginPath();
      g.arc(c, c, (radius + out) * dots, 0, 7);
      g.stroke();
    }
    arrow(g, c, c, 0, 10 * dots);
    // With two thumbs the name stands in the line below, and nothing is ever painted outside the ring: on an iPhone two corners of its dark
    // ground stayed there after it had gone.
    if (kind && !thumbs()) {
      const text = nameOf(kind).toUpperCase(), size = (narrow ? 12 : 14) * dots, high = (narrow ? 18 : 21) * dots, top = (ROOM * 1.8 + radius * 2) * dots;
      g.font = `700 ${size}px ${WIDE}`;
      if ("letterSpacing" in g) g.letterSpacing = `${(narrow ? 0.05 : 0.1) * size}px`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const wide = Math.min(frame.width, g.measureText(text).width + 14 * dots);
      g.fillStyle = "rgba(6, 14, 22, .78)";
      g.fillRect(Math.round(c - wide / 2), Math.round(top), Math.round(wide), high);
      g.fillStyle = "#e6f2f8";
      g.fillText(text, c, top + high * 0.54, frame.width - 8 * dots);
      // Why nobody else is here is `states.js`'s to say.
      if (!thumbs() && people > 1) {
        const who = `${people} people here`, low = 17 * dots, over = top - low - 3 * dots;
        g.font = `600 ${(narrow ? 11 : 12.5) * dots}px ${WIDE}`;
        if ("letterSpacing" in g) g.letterSpacing = "0px";
        const wide = Math.min(frame.width, g.measureText(who).width + 12 * dots);
        g.fillStyle = "rgba(6, 14, 22, .78)";
        g.fillRect(Math.round(c - wide / 2), Math.round(over), Math.round(wide), low);
        g.fillStyle = "#8fe3ff";
        g.fillText(who, c, over + low * 0.54, frame.width - 8 * dots);
      }
    }
    north.width = north.height = 18 * dots;
    const n = north.getContext("2d"), m = 9 * dots;
    n.fillStyle = "#06101a";
    n.beginPath();
    n.arc(m, m, m, 0, 7);
    n.fill();
    n.fillStyle = "#8fe3ff";
    n.font = `700 ${13 * dots}px ${WIDE}`;
    n.textAlign = "center";
    n.textBaseline = "middle";
    n.fillText("N", m, m * 1.08);
  }
  /** In whole pixels of the screen, so that nothing has to scale it. */
  function fit() {
    radius = small.clientWidth / 2;
    dots = Math.min(3, devicePixelRatio || 1);
    [face.width, face.height] = [(radius + ROOM) * 2, radius * 2 + ROOM + NAME].map((v) => Math.round(v * dots));
    Object.assign(face.style, { left: `${-ROOM}px`, top: `${-ROOM}px`, width: `${face.width / dots}px`, height: `${face.height / dots}px` });
    paintFrame();
  }
  const light = () => {
    const on = small.matches(":hover, :focus-visible");
    if (on !== lit) { lit = on; paintFrame(); }
  };
  for (const name of ["pointerenter", "pointerleave", "focus", "blur"]) small.addEventListener(name, light);

  function paintGround(cell) {
    const size = Math.round(TILE * 3 * ratio()), g = ground.getContext("2d");
    if (ground.width !== size) ground.width = ground.height = size;
    g.fillStyle = "#0a1520";
    g.fillRect(0, 0, size, size);
    const view = { left: (cell[0] - 1.5) * CELL, top: (cell[1] - 1.5) * CELL, k: size / 3 / CELL, w: size, h: size };
    land(g, view);
    roads(g, view, ratio());
    middle = cell;
    painted = edition;
    soil = pen.createPattern(ground, "no-repeat");
    paintFrame();
  }
  function follow(now) {
    ticking = requestAnimationFrame(follow);
    const at = world() && here();
    if (at) {
      if (thumbs()) {
        const next = lineNow(now, at);
        if (next !== line) { line = next; wordsAt = 0; }
      }
      paintSmall(at);
    }
    if (thumbs()) paintNumbers();
  }
  function paintSmall(at) {
    if (people !== at.people) { people = at.people; paintFrame(); }
    if (!middle || middle[0] !== at.cell[0] || middle[1] !== at.cell[1] || painted !== edition) paintGround(at.cell);
    const wanted = at.onFoot ? NEAR : FAR;
    reach = !reach || calm || Math.abs(wanted - reach) < 1 ? wanted : reach + (wanted - reach) * 0.1;
    const tile = ground.width / 3, c = (ROOM + radius) * dots, scale = radius * dots / reach * CELL / tile;
    pen.clearRect(0, 0, face.width, face.height);
    // The brush is moved, not the pattern: Safari takes a pattern's own transform only the first time it is painted with,
    // so on an iPhone the ground stood still under the turning N until one came into another zone (2026-12-27).
    const [x, z] = [at.x / CELL - middle[0] + 1.5, at.z / CELL - middle[1] + 1.5].map((v) => v * tile);
    pen.setTransform(new DOMMatrix().translateSelf(c, c).rotateSelf(at.heading * 180 / Math.PI).scaleSelf(scale).translateSelf(-x, -z));
    pen.fillStyle = soil;
    pen.beginPath();
    pen.arc(x, z, radius * dots / scale, 0, 7);
    pen.fill();
    pen.resetTransform();
    pen.drawImage(frame, 0, 0);
    pen.drawImage(north, c + Math.sin(at.heading) * radius * dots - north.width / 2, c - Math.cos(at.heading) * radius * dots - north.width / 2);
  }
  /** Paints the map once while nobody sees it. A browser builds its programs for lines, circles and pictures when they
   *  are first drawn, and holds the engine's picture up meanwhile: 0.2 s the first time on a computer (Chrome on a Mac,
   *  2026-12-24). That is at the press on PLAY now, and not when somebody flies already. */
  function rehearse() {
    [radius, dots] = [60, Math.min(3, devicePixelRatio || 1)];
    [face.width, face.height] = [(radius + ROOM) * 2 * dots, (radius * 2 + ROOM + NAME) * dots].map(Math.round);
    paintSmall({ x: 0, z: 0, cell: [0, 0], heading: 0.5, onFoot: false, people: 2 });
    [middle, reach] = [null, 0];
  }

  // ---- pictures a second ---------------------------------------------------------------------
  //
  // With two thumbs only: one short line under the map, always there. The engine's own table, drawn into its picture, lies behind
  // the buttons on a phone and can't be read there, so it comes only when one asks for it, with a tap on the line or in the
  // settings, and stands below the buttons. Both are painted in every frame, like the small map and for the same reason.

  const rateFace = make("canvas"), rate = button("", "FPS. Tap for all numbers", () => { menu.turnNumbers(); wordsAt = 0; }, rateFace);
  const table = make("canvas"), WORDS_MS = 500;
  rate.id = "fps";
  table.id = "numbers";
  rate.hidden = table.hidden = true;
  let wordsAt = 0;
  /** What is to be seen on the two, written anew twice a second. */
  const rateText = make("canvas"), tableText = make("canvas");
  function paintNumbers() {
    const now = performance.now();
    if (now - wordsAt >= WORDS_MS) {
      wordsAt = now;
      const says = window.engine2?.says?.() ?? "", [, fps, worst] = /fps +([\d.]+) +worst +([\d.]+)/.exec(says) ?? [];
      table.hidden = !menu.numbers();
      writeRate(+fps, +worst);
      if (!table.hidden) writeTable(says.split("\n"));
    }
    for (const [face, text] of [[rateFace, rateText], [table, tableText]]) {
      if (face.width !== text.width || face.height !== text.height) [face.width, face.height] = [text.width, text.height];
      const g = face.getContext("2d");
      g.clearRect(0, 0, face.width, face.height);
      if (text.width && text.height) g.drawImage(text, 0, 0);
    }
  }
  /** Empties a canvas that is so many CSS pixels large. */
  function clean(canvas, wide, high) {
    [canvas.width, canvas.height] = [wide, high].map((v) => Math.round(v * dots));
    const g = canvas.getContext("2d");
    g.scale(dots, dots);
    g.textBaseline = "middle";
    return g;
  }
  /** After a return to the page the engine's last five seconds have a gap in them, and that is no slow frame. */
  const WORST_MS = 5500, WELL = "#8fe3ff", SLOW = "#ffd27a", BAD = "#ff7a6b";
  let returned = -WORST_MS;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) returned = performance.now(); });
  /** "62 FPS · 24 ms": how fast it draws, and how long the server's answer takes, which only `window.states` knows. */
  function writeRate(fps, worst) {
    const wide = rate.clientWidth, g = clean(rateText, wide, rate.clientHeight), HIGH = 18;
    if (line) {
      g.font = `700 13px ${WIDE}`;
      const long = Math.min(wide - 14, g.measureText(line).width), left = Math.min(wide - (small.clientWidth || wide) / 2 - long / 2, wide - long - 7);
      g.fillStyle = "rgba(6, 14, 22, .78)";
      g.fillRect(left - 7, 0, long + 14, HIGH);
      g.fillStyle = "#e6f2f8";
      g.fillText(line, left, HIGH * 0.54, long);
      return void (rate.dataset.says = line);
    }
    if (!(fps > 0)) return;
    const net = window.states?.numbers?.(), late = net ? ` · ${net.latency == null ? "--" : `${Math.round(net.latency)} ms`}` : "", drawn = `${Math.round(fps)} FPS`;
    const gap = performance.now() - returned > WORST_MS && worst > 100, fonts = [`700 13px ${WIDE}`, `500 13px ${WIDE}`];
    const [a, b] = [drawn, late].map((text, i) => { g.font = fonts[i]; return g.measureText(text).width; });
    const long = a + b, left = Math.min(wide - (small.clientWidth || wide) / 2 - long / 2, wide - long - 7);   // in the middle under the map, if it fits
    g.fillStyle = "rgba(6, 14, 22, .78)";
    g.fillRect(left - 7, 0, long + 14, HIGH);
    g.fillStyle = "#c4dce8";
    g.fillText(late, left + a, HIGH * 0.54);
    g.font = fonts[0];
    g.fillStyle = fps < 30 || gap ? BAD : fps < 50 ? SLOW : WELL;
    g.fillText(drawn, left, HIGH * 0.54);
    rate.dataset.says = drawn + late;                        // for tests: a picture has no words
  }
  function writeTable(lines) {
    const wide = table.clientWidth, EDGE = 8, MOST = 11, face = (px) => `${px}px ui-monospace, Menlo, monospace`;
    let g = clean(tableText, wide, 1);
    g.font = face(MOST);
    const room = parseFloat(getComputedStyle(table).maxHeight) || Infinity;
    const size = Math.min(MOST, MOST * (wide - 2 * EDGE) / Math.max(1, ...lines.map((l) => g.measureText(l).width)), (room - 2 * EDGE) / lines.length / 1.4), high = size * 1.4;
    g = clean(tableText, wide, lines.length * high + 2 * EDGE);
    table.style.height = `${tableText.height / dots}px`;
    g.fillStyle = "rgba(6, 14, 22, .78)";
    g.fillRect(0, 0, wide, tableText.height);
    g.font = face(size);
    g.fillStyle = "#e6f2f8";
    lines.forEach((line, i) => g.fillText(line, EDGE, EDGE + (i + 0.5) * high));
  }

  /** Only while somebody flies. */
  function look() {
    const flying = ["flying", "touring"].includes(menu.mode()), on = flying && !!world();
    if (on === !small.hidden && flying === !!ticking) return;
    small.hidden = !on;
    rate.hidden = !flying;
    table.hidden = true;
    cancelAnimationFrame(ticking);
    ticking = wordsAt = 0;
    if (!flying) return;
    fit();
    ticking = requestAnimationFrame(follow);
  }

  // ---- the big map ---------------------------------------------------------------------------

  const canvas = make("canvas"), what = make("small"), title = make("b"), facts = make("span"), card = make("section", "card", what, title, facts);
  const go = button("go", "", travel, "Go here");
  card.append(go);
  card.setAttribute("aria-live", "polite");
  const tools = make("div", "tools", button("", "Zoom in", () => zoom(2), "+"), button("", "Zoom out", () => zoom(0.5), "−"), button("me", "Show where I am", toMe, make("i")));
  const close = button("close", "Close the map", () => show(false), "Close");
  const root = make("div", "", canvas, make("header", "", make("b", "", "Map"), close), tools, card);
  root.id = "map";
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Map");

  /** The middle of the picture in the world's metres, and CSS pixels for a metre. */
  let view = null;
  /** Where it is going, the place that was chosen, and the one under the mouse. */
  let aim = null, chosen = null, under = null, dirty = false, drawing = 0, drawn = null, width = 0, height = 0;
  /** The whole world with a pixel for each zone, for when they are small. */
  let whole = null;

  const first = () => Math.max(width / ACROSS, SMALLEST) / CELL;
  const least = () => Math.min(width, height) / (world().side * CELL) * 0.94;
  function hold(v) {
    const k = clamp(v.k, least(), NEAREST), side = world().side * CELL / 2;
    // The world never leaves the picture, and stands in the middle where all of it fits.
    const room = (long) => Math.max(0, side - long / 2 / k + Math.min(120 / k, side));
    return { k, x: clamp(v.x, -room(width), room(width)), z: clamp(v.z, -room(height), room(height)) };
  }
  const put = (v) => { view = hold(v); aim = null; dirty = true; };
  function glide(v) {
    if (calm) return put(v);
    aim = { from: view, to: hold(v), since: performance.now() };
    dirty = true;
  }
  /** Zooms by a factor and leaves the place under (x, y) where it is. */
  function zoom(by, x = width / 2, y = height / 2, soft = true) {
    const from = aim && soft ? aim.to : view, k = clamp(from.k * by, least(), NEAREST);
    const to = { k, x: from.x + (x - width / 2) * (1 / from.k - 1 / k), z: from.z + (y - height / 2) * (1 / from.k - 1 / k) };
    (soft ? glide : put)(to);
  }
  function toMe() {
    const me = here();
    if (me) glide({ x: me.x, z: me.z, k: Math.max(view.k, first()) });
  }
  const spotAt = (x, y) => ({ x: view.x + (x - width / 2) / view.k, z: view.z + (y - height / 2) / view.k });
  /** What a click there means: a spot, or from high up the zone. */
  function placeAt(x, y) {
    const at = spotAt(x, y), cell = [Math.round(at.x / CELL), Math.round(at.z / CELL)], kind = kindAt(...cell);
    if (!kind) return null;
    const exact = view.k * CELL >= EXACT;
    return { cell, kind, exact, x: exact ? at.x : cell[0] * CELL, z: exact ? at.z : cell[1] * CELL };
  }

  function paintWhole() {
    const { side, half } = world(), g = (whole = make("canvas")).getContext("2d");
    whole.width = whole.height = side;
    for (let z = -half; z <= half; z++) for (let x = -half; x <= half; x++) {
      const kind = kindAt(x, z);
      if (!kind) continue;
      g.fillStyle = factsOf(kind).colour;
      g.fillRect(x + half, z + half, 1, 1);
    }
  }
  function arrow(g, x, y, heading, size) {
    g.save();
    g.translate(x, y);
    g.rotate(-heading);
    g.beginPath();
    g.moveTo(0, -size);
    g.lineTo(size * 0.72, size * 0.8);
    g.lineTo(0, size * 0.42);
    g.lineTo(-size * 0.72, size * 0.8);
    g.closePath();
    g.lineJoin = "round";
    g.lineWidth = size * 0.42;
    g.strokeStyle = "#05121c";
    g.stroke();
    g.fillStyle = "#8fe3ff";
    g.fill();
    g.restore();
  }
  function paint(me) {
    const r = ratio(), g = canvas.getContext("2d"), w = canvas.width, h = canvas.height, k = view.k * r, v = { left: view.x - w / 2 / k, top: view.z - h / 2 / k, k, w, h };
    const px = (x) => (x - v.left) * k, py = (z) => (z - v.top) * k, cell = CELL * view.k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#08121c";
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = "high";
    if (cell <= MELTED) {
      if (!whole) paintWhole();
      const side = world().side * HALF;
      g.imageSmoothingEnabled = false;
      g.drawImage(whole, px(-side), py(-side), side * 2 * k, side * 2 * k);
      g.imageSmoothingEnabled = true;
    } else land(g, v, clamp((cell - MELTED) / (MELTS - MELTED), 0, 1));
    roads(g, v, r);
    if (cell >= NAMED) {
      const [x0, z0, x1, z1] = cellsIn(v), size = clamp(cell / 9, 12, 22) * r;
      g.font = `700 ${size}px ${WIDE}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = size * 0.34;
      g.strokeStyle = "rgba(4, 10, 16, .78)";
      g.fillStyle = "#f2fbff";
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const kind = kindAt(x, z);
        if (!kind) continue;
        const text = nameOf(kind).toUpperCase(), at = [px(x * CELL), py(z * CELL - HALF * 0.62)];
        g.strokeText(text, ...at);
        g.fillText(text, ...at);
      }
    }
    if (chosen) {
      const x = px(chosen.x), y = py(chosen.z), half = Math.max(HALF * k, 5 * r);
      g.lineWidth = 2 * r;
      for (const [colour, more] of [["#05121c", 2 * r], ["#ffcd73", 0]]) {
        g.strokeStyle = colour;
        g.lineWidth = 2 * r + more;
        g.beginPath();
        if (chosen.exact) g.arc(x, y, 9 * r, 0, 7);
        else g.rect(x - half, y - half, half * 2, half * 2);
        g.stroke();
      }
      if (chosen.exact) {
        g.fillStyle = "#ffcd73";
        g.beginPath();
        g.arc(x, y, 3 * r, 0, 7);
        g.fill();
      }
    }
    if (me) arrow(g, px(me.x), py(me.z), me.heading, 12 * r);
  }
  function tick(now) {
    drawing = requestAnimationFrame(tick);
    if (aim) {
      const t = clamp((now - aim.since) / 260, 0, 1), s = 1 - (1 - t) ** 3, { from, to } = aim, k = from.k * (to.k / from.k) ** s;
      // The middle goes as the zoom does, so that the place under the mouse stays there.
      const share = Math.abs(to.k - from.k) < 1e-6 ? s : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k);
      view = { k, x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
      if (t === 1) aim = null;
      dirty = true;
    }
    const me = here(), seen = me && `${me.x.toFixed(1)} ${me.z.toFixed(1)} ${me.heading.toFixed(2)} ${edition}`;
    if (!dirty && seen === drawn) return;
    dirty = false;
    drawn = seen;
    paint(me);
    tell(me);
  }

  const WINDS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  /** The chosen place, or the one under the mouse, or where you are. */
  function tell(me) {
    const place = chosen ?? under ?? (me && { cell: me.cell, kind: kindAt(...me.cell), x: me.x, z: me.z, me: true });
    card.hidden = !place;
    go.hidden = !chosen;
    if (!place) return;
    set(what, chosen ? "Chosen" : place.me ? "You are here" : "Under the pointer");
    set(title, place.kind ? nameOf(place.kind) : "Nothing");
    const at = place.cell.join(" ");
    if (place.me || !me) return set(facts, touch && place.me ? `${at} · tap a place to go there` : place.me ? `${at} · click a place to go there` : at);
    const dx = place.x - me.x, dz = place.z - me.z, far = Math.hypot(dx, dz), wind = WINDS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) % 8];
    set(facts, `${at} · ${far < 1000 ? `${Math.round(far / 10) * 10} m` : `${(far / 1000).toFixed(1)} km`} ${wind} of you`);
  }

  // ---- going there ---------------------------------------------------------------------------

  /** From a cell's own axes to its zone's, which may be turned. Backwards with a negative turn. */
  const turned = (turn, x, z) => { const c = Math.cos(turn * Math.PI / 2), s = Math.sin(turn * Math.PI / 2); return [x * c - z * s, x * s + z * c]; };
  const squareOf = (v) => clamp(Math.floor((v / CELL + 0.5) * TOPS), 0, TOPS - 1);
  /** How high things stand round a place in a zone: the highest there and in the squares beside it, or null. */
  function topAt(kind, turn, x, z) {
    const { low, step, tops } = factsOf(kind), [zx, zz] = turned(turn, x, z).map(squareOf);
    let top = null;
    for (let i = zz - 1; i <= zz + 1; i++) for (let j = zx - 1; j <= zx + 1; j++) {
      const n = i < 0 || j < 0 || i >= TOPS || j >= TOPS ? -1 : DIGITS.indexOf(tops[i * TOPS + j]);
      if (n >= 0) top = Math.max(top ?? -Infinity, low + n * step);
    }
    return top;
  }
  /** Where one can stand there: low, level and with nothing over it, in the same square of 18 m or in the nearest that has
   *  such a place, up to 70 m away: in a wood that is a clearing or the road. Or null. */
  function standAt(kind, turn, x, z) {
    const { low, step, stands } = factsOf(kind), [j, i] = turned(turn, x, z).map(squareOf);
    let best = null;
    for (let r = Math.max(0, i - 4); r <= Math.min(TOPS - 1, i + 4); r++) for (let c = Math.max(0, j - 4); c <= Math.min(TOPS - 1, j + 4); c++) {
      const [y, k] = [0, 1].map((n) => DIGITS.indexOf(stands[(r * TOPS + c) * 2 + n])), far = Math.hypot(r - i, c - j);
      if (y >= 0 && k >= 0 && far < (best?.far ?? 4.1)) best = { far, r, c, y, k };
    }
    if (!best) return null;
    const spot = (square, part) => ((square + (part + 0.75) / 8) / TOPS - 0.5) * CELL, [px, pz] = turned(-turn, spot(best.c, best.k % 8), spot(best.r, best.k >> 3));
    return [px, low + best.y * step + STEP_DOWN, pz];
  }
  function poseFor({ cell, kind, exact, x, z }, me, onFoot) {
    const spot = window.menuWorld.spotOf?.(kind);
    if (!exact && spot && !turnAt(...cell)) return [0, ...cell, ...spot];
    const [px, pz] = [x - cell[0] * CELL, z - cell[1] * CELL].map((v) => clamp(v, -HALF + 1, HALF - 1)), turn = turnAt(...cell);
    const own = onFoot ? standAt(kind, turn, px, pz) : null;
    if (own) return [0, ...cell, ...own, me?.heading ?? 0, 0];
    // A zone nobody has looked at from above may be as high as any. All zones meet at height 0, and nobody is set down lower than over that:
    // in a gorge as deep as Nine Dragon's one came out 160 m under the street and saw only walls. On foot, with no place to
    // stand near by, one would fall into it or onto a cliff, and stands at the zone's own place instead.
    const top = factsOf(kind).tops ? topAt(kind, turn, px, pz) ?? 20 : 280;
    if (onFoot && Math.abs(top) > STEEP && spot) return [0, ...cell, ...spot];
    return [0, ...cell, px, Math.max(0, top) + OVER, pz, me?.heading ?? 0, -0.3];
  }
  const press = (code) => { for (const type of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })); };
  /** By way of the menu: behind the zone's still picture until it is all there. Then you go on as you were. */
  async function travel() {
    if (!chosen || menu.mode() !== "map") return;
    const { way, rides } = window.engine2.progress(), place = chosen, pose = poseFor(place, here(), way === 2);
    shut();
    await menu.goTo(place.kind, pose);
    // A camera that is put somewhere flies through everything.
    if (menu.mode() === "flying" && window.engine2.progress().way === 0 && way > 0) press(rides ? "KeyB" : way === 2 ? "KeyF" : "KeyN");
  }

  // ---- open and closed -----------------------------------------------------------------------

  function measure() {
    const { clientWidth, clientHeight } = root, r = ratio();
    if (!clientWidth || !clientHeight) return;
    [width, height] = [clientWidth, clientHeight];
    [canvas.width, canvas.height] = [Math.round(width * r), Math.round(height * r)];
    if (view) put(view);
  }
  function shut() {
    root.hidden = true;
    cancelAnimationFrame(drawing);
    fingers.clear();
    // Megabytes that a phone can use better.
    canvas.width = canvas.height = 1;
  }
  function show(on) {
    if (on === !root.hidden || (on && !world()) || !menu.map(on)) return;
    if (!on) return shut();
    void fetchPictures();
    root.hidden = false;
    [chosen, under, drawn, aim] = [null, null, null, null];
    measure();
    // With you in the middle, and later as near as it was left.
    const me = here();
    put({ x: me?.x ?? view?.x ?? 0, z: me?.z ?? view?.z ?? 0, k: view?.k ?? first() });
    root.focus({ preventScroll: true });
    drawing = requestAnimationFrame(tick);
  }

  /** The menu has its hand on the keys first and leaves them to this one while the map is open. */
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("#panels")) return;
    if (root.hidden) {
      if (e.code !== "KeyM" || e.repeat || menu.mode() !== "flying" || !world()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return show(true);
    }
    e.stopImmediatePropagation();                            // the camera hears none of it
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code], onButton = document.activeElement?.tagName === "BUTTON";
    if (e.code === "Escape" || (e.code === "KeyM" && !e.repeat)) show(false);
    else if (by) glide({ ...(aim?.to ?? view), x: (aim?.to ?? view).x + by[0] * 120 / view.k, z: (aim?.to ?? view).z + by[1] * 120 / view.k });
    else if (["Equal", "NumpadAdd"].includes(e.code)) zoom(1.5);
    else if (["Minus", "NumpadSubtract"].includes(e.code)) zoom(1 / 1.5);
    else if (e.code === "Enter" && !onButton && !e.repeat) {
      if (chosen) void travel();
      else choose(placeAt(width / 2, height / 2));           // without a mouse: the middle
    } else return;
    e.preventDefault();
  }, { capture: true });

  function choose(place) {
    chosen = place;
    dirty = true;
  }

  // ---- mouse, touchpad and fingers -------------------------------------------------------------

  const fingers = new Map();
  let moved = 0, pinched = false, tapped = { at: 0, x: 0, y: 0 };
  const middleOf = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    root.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* it ended already */ }
    if (!fingers.size) [moved, pinched] = [0, false];
    if (fingers.size < 2) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) pinched = true;
    if (aim) put(view);
  });
  canvas.addEventListener("pointermove", (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) {
      if (e.pointerType === "touch") return;
      under = placeAt(e.clientX, e.clientY);
      drawn = null;                                          // only the words change, but the picture is cheap
      return;
    }
    const was = middleOf();
    [finger.x, finger.y] = [e.clientX, e.clientY];
    const now = middleOf();
    moved += Math.hypot(now.x - was.x, now.y - was.y);
    if (moved < 5 && !pinched) return;
    under = null;
    canvas.classList.add("held");
    put({ ...view, x: view.x - (now.x - was.x) / view.k, z: view.z - (now.y - was.y) / view.k });
    if (fingers.size === 2 && was.wide > 0 && now.wide > 0) zoom(now.wide / was.wide, now.x, now.y, false);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    canvas.classList.remove("held");
    if (e.type !== "pointerup" || moved >= 5 || pinched) return;
    // Twice in one place: nearer.
    const again = performance.now() - tapped.at < 350 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 24;
    tapped = { at: again ? 0 : performance.now(), x: e.clientX, y: e.clientY };
    if (again) zoom(2.5, e.clientX, e.clientY);
    else choose(placeAt(e.clientX, e.clientY));
  };
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, lift);
  canvas.addEventListener("pointerleave", () => { under = null; dirty = true; });
  root.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Two fingers closing on a touchpad come as a wheel with Ctrl, in small steps.
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    zoom(Math.exp(-clamp(pixels, -240, 240) * (e.ctrlKey ? 0.012 : 0.0022)), e.clientX, e.clientY, false);
  }, { passive: false });
  // Safari tells of a touchpad's two fingers in its own way. On a phone the fingers above have done it.
  let grown = 1;
  root.addEventListener("gesturestart", (e) => { e.preventDefault(); grown = 1; });
  root.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (!fingers.size) zoom(e.scale / grown, e.clientX, e.clientY, false);
    grown = e.scale;
  });
  // The engine turns the camera when the mouse is dragged anywhere on the page.
  root.addEventListener("mousemove", (e) => e.stopPropagation());
  root.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---- the start -----------------------------------------------------------------------------

  const looks = fileAt("map.css");
  if (!looks) return;
  void window.addFile(() => Object.assign(make("link"), { rel: "stylesheet", href: looks })).then((came) => {
    if (!came) return;
    // After an error the menu is gone for good and the page lives on. The first click there fetches this script.
    const menuBox = document.getElementById("menu");
    if (!menuBox) return;
    document.body.append(small, table, rate, root);
    addEventListener("resize", () => {
      if (!root.hidden) measure();
      if (!small.hidden) fit();
    });
    // A finger, or the mouse again: the size and the line below are others.
    new MutationObserver(() => { if (!small.hidden) fit(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-thumbs"] });
    new MutationObserver(look).observe(menuBox, { attributes: true, attributeFilter: ["data-mode"] });
    // The list of zones may come later than this script.
    void (async () => {
      for (const since = performance.now(); !world() && performance.now() - since < NEVER_COMES;) await sleep(500);
      if (!world()) return;
      look();
      if (small.hidden) rehearse();
      void whenQuiet();
    })();
  });
})();
