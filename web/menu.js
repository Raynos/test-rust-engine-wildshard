// The main menu: there at once, over the loading screen, while the world loads behind it. Later the
// same menu is the pause, over the running picture. `web/README.md` describes it.
//
// A plain script and not a module, so that it stands on the screen before anything else is asked
// for. It comes before `loading.js` in the page, because it must hear the keys first.
(() => {
  /** Where the camera stands in a zone that doesn't say a better place, `spotOf`: metres in the zone, then the way it looks. */
  const ELSEWHERE = [0, 150, 265, 0, -0.38];
  /** What a file of the world is called: online its name says what is in it, and the page has the list. `tools/pages/names.ts`. */
  const fileOf = (name, ending) => (document.querySelector("meta[name=made]")?.content ?? "").split(" ")
    .find((n) => n.startsWith(`${name}-`) && n.endsWith(`.${ending}`) && !n.slice(name.length + 1).includes("-")) ?? name + "." + ending;
  /** The one world, `data/world.wsworld`, which the engine opens by itself. */
  const WORLD = "world";
  const POLL_MS = 200, SWAP_MS = 450, COVERED_MS = 700, STEERS_MOST_MS = 30_000;
  /** The picture of a journey stays no longer than this if there is ground to stand on. Without that no longer than the second after the last of it came. */
  const TRIP_MOST_MS = 10_000, LAST_MS = 30_000;
  /** So near by one goes without a picture in between: all of it is here already. That way takes no longer than the second number. */
  const NEAR_M = 100, NEAR_MOST_MS = 2500, CELL_M = 562.5;
  /** `engine2.progress().way`. The third, 1, flies but stops at solid things. */
  const NOCLIP = 0, WALKING = 2, NOTE_MS = 1600, BACK_MOST_MS = 5 * 60_000;
  const DRIFT_S = 80, DRIFT_M = 7, DRIFT_STEPS = 40;
  // And back to its middle at PLAY: as long as the title takes to go, and a little longer from further off.
  const HOME_S = 0.25, HOME_S_PER_M = 0.07, HOME_STEPS = 24;
  /** With more kinds than this the cards keep the width that they have here, and one scrolls sideways through them. */
  const CARDS = 12;
  const PLAYED = "menu-played", SAVED = "engine2-settings";
  /** The world lies in two folders of the browser's own file store. The second one is from older versions. */
  const SHELVES = ["shelf", "zones"], REMOVE = "remove-world", REMOVE_MOST_MS = 3000;

  const flag = new URLSearchParams(location.search).get("menu");
  // Test tools drive the page without a person, and must not meet a menu.
  if (flag === "0" || flag === "false" || (flag === null && navigator.webdriver)) return;

  // There is one world. An old link may name another one, which this page hasn't got: the address is put right without a load,
  // before the engine and the loading screen read it. Only taking away, so nobody can undo it for ever.
  const link = new URL(location.href), asked = link.searchParams.get("world");
  if (!navigator.webdriver && asked && (asked === WORLD || (document.querySelector("meta[name=made]") && fileOf(asked, "wsworld") === asked + ".wsworld"))) {
    link.searchParams.delete("world");
    history.replaceState(history.state, "", link);
  }

  // ---- small helpers -------------------------------------------------------------------------

  const make = (tag, className = "", ...inside) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...inside);
    return node;
  };
  const button = (className, run, ...inside) => {
    const b = make("button", className, ...inside);
    b.type = "button";
    b.addEventListener("click", run);
    return b;
  };
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const count = (n) => Math.round(n).toLocaleString("en");
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const option = (name) => new URLSearchParams(location.search).get(name);
  /** Until one picture has faded into the next. Before `data-ready` nothing fades, it cuts. */
  const fade = () => sleep(root.dataset.ready === undefined ? 0 : SWAP_MS);
  /** One name for a zone, everywhere: that of its file. */
  const kindOf = (file) => file.replace(/\.wshard$/, "");
  /** What each zone says of itself, by the name of its file, and under "" what the world says: lines of words. The engine
   *  reads the same file, `crates/client/src/traits.rs`. Empty until it is here. */
  let traits = new Map();
  const says = (zone, what) => traits.get(zone)?.find(([w]) => w === what)?.slice(1);
  const nameOf = (kind) => says(kind, "called")?.join(" ") ?? kind.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  /** Whether it has a card, and whether that says that the zone isn't finished: `zone.menu` in its TypeScript. */
  const hasCard = (kind) => says(kind, "menu")?.[0] !== "none";
  const isEarly = (kind) => says(kind, "menu")?.[0] === "early";
  /** Whether this phone can't carry it: `phones` in `zone.menu`. Some do, by the size of their memory, which only the engine knows: until it
   *  has said it, nobody goes there. */
  let pools = "";
  const poolsNow = () => { try { return pools ||= JSON.parse(engine()?.results?.(true) ?? "{}").pools ?? ""; } catch { return ""; } };
  const isShut = (kind) => {
    const who = window.graphics?.phone ? says(kind, "phones") : undefined;
    return !!who && (who[0] === "none" || !who.includes(poolsNow()));
  };
  const needsMore = (kind) => `${nameOf(kind)} needs a computer for now`;
  const inside = (kind) => says(kind, "inside")?.join(" ") ?? `in ${nameOf(kind)}`;
  // Before the world says which zones it has, there is no name yet: then it is the picture that index.html begins with.
  const begin = matchMedia("(max-aspect-ratio: 62/100)").matches ? "./loading-tall.webp" : "./loading.webp";
  const picture = (kind, wide) => (kind ? `./menu/${kind}${wide ? "-wide" : ""}.webp` : begin);

  // ---- what the menu knows -------------------------------------------------------------------

  /** `title`, then `waiting` if somebody plays before the world is there, then `flying` or `paused`. */
  let mode = "title";
  let chosen = "";
  /** The list of kinds and cells from the world file: `stands` says for each cell which kind is there.
   *  Walked when the world opens and when somebody chooses, travels or pauses, never in a frame. */
  let world = null;
  /** All kinds that have a card and that this machine carries, each with its nearest cell. The tour flies over them. */
  let kinds = new Map();
  /** The numbers of all kinds as the cards show them. */
  let row = [];
  let sheet = null, turn = 0;
  /** The camera still stands where the engine put it at the start. */
  let atStart = true;
  /** `bench=180`: the benchmark flies three minutes, and begins by itself. */
  const IS_LONG = new URLSearchParams(location.search).get("bench") === "180";
  /** What was asked for before the world was there: the benchmark or the tour. */
  let later = null;
  /** For `web/benchmark.js`, and `place()` for whatever goes with the place where the player is. */
  window.menuWorld = { kinds, spotOf, says, place, mapOf };
  /** Fingers and no mouse. Then the numbers stay away unless one asks for them. */
  const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
  /** Whether it was a finger that pressed last: a laptop can have both. */
  let finger = touch;
  addEventListener("pointerdown", (e) => { finger = e.pointerType === "touch"; }, true);
  const numbers = () => saved.numbers ?? !touch;
  /** On a computer the corner shows everything and what the keys do, unless one asks for the one line. */
  const long = () => saved.long ?? true;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVED)) ?? {}; } catch { /* none, or no storage */ }
  // The first pages saved no name.
  if (typeof saved.hero !== "string") delete saved.hero;

  const engine = () => window.engine2;
  /** All of the world is there. */
  const whole = () => ["running", "done"].includes(engine()?.state());
  /** The engine takes a camera. A build without `canFly` does so only when all of the world is there. */
  const steers = () => (steered ||= engine()?.canFly?.() ?? whole());
  /** Kept, because `canFly` turns false again on the way to a place whose ground isn't there yet. */
  let steered = false;
  /** Somebody flies, or did. */
  let entered = false;
  /** All of the world is here, and the first view is sharp. PLAY waits for that, on every device. Without a loading screen the engine says it. */
  const allHere = () => !!engine() && (window.loadingScreen?.progress?.().ready ?? steers());
  /** Nothing can be stored, so the world comes piece by piece as one plays, and PLAY waits only for the zones around and the first view. */
  const noDisk = () => !!window.loadingScreen?.progress?.().noDisk;
  const readyText = () => (noDisk() ? "Ready to fly. The world loads as you play." : "Ready to fly");
  /** The download has stopped, and one can fly with what is here. A place away from the start only if the engine takes a camera already. */
  const early = () => !!engine() && !!window.loadingScreen?.progress?.().early && !allHere() && (isHome(chosen) || steers());
  const canFly = () => entered || allHere();

  function readTraits(text) {
    let now = [];
    const all = new Map([["", now]]);
    for (const line of text.split("\n")) {
      const [what, ...words] = line.trim().split(/\s+/);
      if (what === "zone") all.set(words[0], now = []);
      else if (what) now.push([what, ...words]);
    }
    return all;
  }
  /** Where one begins. The world says so, and before it has, "" is that place. */
  const isHome = (kind) => kind === "" || (!!kind && kind === says("", "home")?.[0]);
  /** A good view of a zone: metres in it, then the way one looks. The zone says it, `zone.view` in its TypeScript. */
  function spotOf(kind) {
    const spot = says(kind, "view")?.map(Number);
    return spot?.length === 5 && spot.every(Number.isFinite) ? spot : undefined;
  }
  /** A text with a part for each zone: it lies beside the world, or beside each zone in the address. Empty if it isn't there. */
  async function textOf(world, zone) {
    const zones = option("zone")?.split(","), get = async (url) => { const answer = await fetch(url); return answer.ok ? answer.text() : ""; };
    return zones ? (await Promise.all(zones.map(async (z) => `zone ${z}\n${await get(zone(z))}`))).join("\n") : get(world);
  }
  /** Online the page has it already. */
  async function traitsOf(file) {
    const all = await textOf(`./data/${fileOf(file, "traits")}`, (z) => `./data/${z}.traits`);
    if (all) traits = readTraits(all);
  }
  /** What the zones are from above, for `map.js`: `tools/map/pictures.ts`. */
  function mapOf() {
    return textOf(`./data/${fileOf(option("world") ?? WORLD, "map")}`, (z) => `./data/${z}.map`);
  }
  /** Whom one can be in this world: name, text and the zone where they live. The spirit is everywhere the first. */
  function heroes() {
    // A hero may live in several zones: the first one is called their home, and how many more there are.
    const lives = new Map(), more = new Map();
    for (const [zone, lines] of traits) {
      const [, name, ...text] = (zone && lines.find(([what]) => what === "hero")) || [];
      if (!name) continue;
      if (lives.has(name)) more.set(name, (more.get(name) ?? 0) + 1);
      else lives.set(name, [text.join(" "), says(zone, "called")?.join(" ") ?? ""]);
    }
    for (const [name, n] of more) lives.get(name)[1] += ` and ${n} more ${n === 1 ? "zone" : "zones"}`;
    const names = new Set(["spirit", ...(traits.get("") ?? []).filter(([what]) => what === "hero").map(([, name]) => name), ...lives.keys()]);
    return [...names].map((name) => [name, ...(name === "spirit" ? ["Spirit", ""] : lives.get(name) ?? [nameOf(name), ""])]);
  }

  /** Which zones the world has, and which one stands in each cell: -1 is an empty one. Online the page says it
   *  itself, so nothing has to come first. `tools/pages/online.ts` writes it. */
  function zonesOnPage(file) {
    const list = file === WORLD && document.getElementById("zones");
    if (!list) return null;
    try {
      const { names, cells, turns, traits: said } = JSON.parse(list.textContent);
      if (said) traits = readTraits(said);
      // Two letters for each cell.
      const stands = Int32Array.from(cells.match(/../g) ?? [], (two) => (two === ".." ? -1 : parseInt(two, 36)));
      if (names.length && Number.isInteger(Math.sqrt(stands.length)) && stands.every((kind) => kind >= -1 && kind < names.length)) return { names, stands, turns };
    } catch { /* not ours: the world file says it as well */ }
    return null;
  }

  /** The same from the start of the world's own file, `crates/format/src/world.rs`. */
  async function zonesInFile(file) {
    // Not through the cache: the engine asks for the same file, and one would wait for the other.
    const answer = await fetch(`./data/${fileOf(file, "wsworld")}`, { cache: "no-store" });
    if (!answer.ok) return null;
    const reader = answer.body.getReader();
    let bytes = new Uint8Array(0);
    const upTo = async (length) => {
      while (bytes.length < length) {
        const { done, value } = await reader.read();
        if (done) throw new Error("the world file ends too early");
        const more = new Uint8Array(bytes.length + value.length);
        more.set(bytes);
        more.set(value, bytes.length);
        bytes = more;
      }
      return new DataView(bytes.buffer);
    };
    const text = (at, length) => new TextDecoder().decode(bytes.subarray(at, at + length)).replace(/\0.*$/s, "");
    let view = await upTo(128);
    if (text(0, 8) !== "WSWORLD1") return null;
    const root = view.getUint32(12, true);
    view = await upTo(root);
    const tables = {};
    for (let at = 128; at < root; at += 32) {
      tables[text(at, 4)] = { stride: view.getUint32(at + 4, true), from: view.getUint32(at + 8, true), rows: view.getUint32(at + 12, true) };
    }
    const { SHRD: shards, CELL: places } = tables;
    view = await upTo(Math.max(shards.from + shards.rows * shards.stride, places.from + places.rows * places.stride));
    void reader.cancel();
    const stands = Int32Array.from({ length: places.rows }, (_, i) => {
      const kind = view.getUint32(places.from + i * places.stride, true);
      return kind < shards.rows ? kind : -1;
    });
    const turns = Array.from(stands, (_, i) => bytes[places.from + i * places.stride + 4] & 3);
    return { names: Array.from({ length: shards.rows }, (_, i) => text(shards.from + i * shards.stride + 40, 40)), stands, turns };
  }

  function useZones({ names, stands, turns }, file) {
    const side = Math.round(Math.sqrt(stands.length)), half = Math.floor(side / 2);
    const many = new Uint32Array(names.length);
    let cells = 0;
    for (const kind of stands) {
      if (kind < 0) continue;
      many[kind]++;
      cells++;
    }
    const name = (kind) => kindOf(names[kind]);
    world = window.menuWorld.world = { stands, turns, many, cells, side, half, name };
    row = line([0, 0]);
    const near = nearest([0, 0]);
    kinds = window.menuWorld.kinds = new Map(row.filter((kind) => !isShut(name(kind))).map((kind) => [name(kind), [near[kind]]]));
    if (numberOf(chosen) < 0 || isShut(chosen)) chosen = row.length ? name(row[0]) : "";
    fillCards();
    choose(chosen);
    items["Fly by itself"].button.disabled = !tour();
  }

  /** For each kind the cell nearest to this one. */
  function nearest(from) {
    const { stands, many, side, half } = world, at = Array(many.length), far = new Float64Array(many.length).fill(Infinity);
    for (let i = 0; i < stands.length; i++) {
      const kind = stands[i], x = i % side - half, z = Math.floor(i / side) - half, d = (x - from[0]) ** 2 + (z - from[1]) ** 2;
      if (kind >= 0 && d < far[kind]) [far[kind], at[kind]] = [d, [x, z]];
    }
    return at;
  }
  /** The kinds in the order of the cards. A world with more kinds than cards shows the nearest first. */
  function line(from) {
    const all = [...world.many.keys()].filter((kind) => world.many[kind] && hasCard(world.name(kind)));
    if (all.length > CARDS) {
      const near = nearest(from), far = (kind) => Math.hypot(near[kind][0] - from[0], near[kind][1] - from[1]);
      const away = new Map(all.map((kind) => [kind, far(kind)]));
      return all.sort((a, b) => away.get(a) - away.get(b));
    }
    return all.sort((a, b) => isHome(world.name(b)) - isHome(world.name(a)));
  }
  /** The number of a kind by its name, or -1. */
  function numberOf(kind) {
    for (const card of cards.children) if (card.dataset.kind === kind) return Number(card.dataset.number);
    return world?.many.findIndex((n, i) => n && world.name(i) === kind) ?? -1;
  }
  function kindAt([x, z]) {
    if (!world) return undefined;
    const { stands, side, half, name } = world, i = (z + half) * side + x + half;
    return Math.abs(x) <= half && Math.abs(z) <= half && stands[i] >= 0 ? name(stands[i]) : undefined;
  }

  /** The spot of a kind of zone, in the cell nearest to `from`, as `engine2.pose()` takes it. */
  function spot(kind, from = [0, 0]) {
    const number = numberOf(kind);
    return [0, ...(number < 0 ? [0, 0] : nearest(from)[number]), ...(spotOf(kind) ?? ELSEWHERE)];
  }

  /** A slow way to the side and back with the eye on the same place, for ever. Below the ground's height one stands between walls and people: there
   *  it only looks to the sides. */
  function drift(pose) {
    const [, cx, cz, x, y, z, yaw, pitch] = pose, poses = [];
    for (let i = 0; i <= DRIFT_STEPS; i++) {
      const swing = Math.sin((i / DRIFT_STEPS) * 2 * Math.PI), deep = y < 0, aside = deep ? 0 : swing * DRIFT_M;
      poses.push([(i / DRIFT_STEPS) * DRIFT_S, cx, cz, x + Math.cos(yaw) * aside, y, z - Math.sin(yaw) * aside, yaw + swing * (deep ? 0.12 : 0.035), pitch]);
    }
    return { name: "menu", poses, laps: 1e6, lapSeconds: DRIFT_S };
  }
  /** From where that has come to back to its middle, while the title goes: to the side there may be no ground to stand on. */
  function home(pose) {
    const { cell, at, heading } = engine().progress?.() ?? {}, [, cx, cz, x, y, z, yaw, pitch] = pose;
    if (!cell || !at) return null;
    const off = [at[0] - x + (cell[0] - cx) * CELL_M, at[1] - y, at[2] - z + (cell[1] - cz) * CELL_M], turned = (heading ?? yaw) - yaw, turns = Math.atan2(Math.sin(turned), Math.cos(turned));
    const seconds = HOME_S + HOME_S_PER_M * Math.hypot(...off), poses = [];
    for (let i = 0; i <= HOME_STEPS; i++) {
      const t = i / HOME_STEPS, left = i === HOME_STEPS ? 0 : 1 - t * t * (3 - 2 * t);
      poses.push([t * seconds, cx, cz, x + off[0] * left, y + off[1] * left, z + off[2] * left, yaw + turns * left, pitch]);
    }
    return { name: "menu", poses, laps: 1, lapSeconds: seconds };
  }

  // ---- what stands on the screen -------------------------------------------------------------

  const root = make("div");
  root.id = "menu";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Main menu");
  root.dataset.mode = mode;

  const art = make("div", "art");
  // Over the still picture on the way to another place: where one goes, and how much of it is still to come.
  const tripName = make("b"), tripFill = make("i"), tripBar = make("div", "bar", tripFill), tripLeft = make("small"), trip = make("div", "trip", tripName, tripBar, tripLeft);
  trip.setAttribute("role", "status");
  const tag = make("div", "tag", "Fly anywhere. Places far away load when you go there.");
  const playName = make("b", "", "Play"), playFact = make("small");
  const play = button("play", () => (mode === "paused" ? resume(true) : go()), playName, playFact);
  const fill = make("i");
  play.prepend(fill);                                        // PLAY fills up while the world comes
  const come = make("div", "come"), comeText = make("span", "", "Loading");
  come.append(comeText);

  const items = {};
  const item = (name, build, run) => {
    const fact = make("span");
    const open = () => (sheet === name ? closeSheet() : openSheet(name, build));
    const b = button("item", build ? open : run, make("b", "", name), fact);
    if (build) b.setAttribute("aria-expanded", "false");
    items[name] = { button: b, fact };
    return b;
  };
  /** On a phone, in the pause: what has no button on the picture. Each goes back into the world and does it there. */
  const move = (text, code) => button("item", () => {
    fly();
    for (const type of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  }, make("b", "", text));
  const waves = move("Wave", "KeyV"), boards = move("Board", "KeyB"), noclip = move("Noclip", "KeyN"), moves = make("div", "moves", waves, boards, noclip);
  waves.setAttribute("aria-label", "Wave to others");
  moves.hidden = true;
  function showMoves() {
    const { walking, riding, mount = 0, swims = 0 } = engine()?.place?.() ?? {}, off = engine()?.progress?.().way !== NOCLIP;
    moves.hidden = !touch || mode !== "paused";
    // Only what can be done just now. Nobody sees who flies.
    waves.hidden = !walking;
    boards.hidden = swims === 2 || mount > 1;
    boards.setAttribute("aria-label", riding && mount < 2 ? "Get off the hoverboard" : "Onto the hoverboard");
    noclip.hidden = !!walking;
    moves.hidden ||= waves.hidden && boards.hidden && noclip.hidden;
    noclip.setAttribute("aria-label", "Fly through everything, or not");
    noclip.setAttribute("aria-pressed", String(!off && !walking));
  }

  // Real people meet on the page that the people's server hands out itself. It lets no other page in, so any other leads there if it was told where
  // that is: `tools/pages/online.ts`.
  const others = document.querySelector("meta[name=others]")?.content ?? "";
  const withOthers = item("Play with others", null, () => location.assign(others));
  withOthers.classList.add("others");
  withOthers.hidden = !others || new URL(others, location.href).origin === location.origin;
  set(items["Play with others"].fact, "online");
  // The list stands on its lower edge, so whatever comes or goes below PLAY would push it from under a finger: on a phone "Fly by itself"
  // came to where PLAY had been. So all below PLAY is there from the start, grey while it can't be pressed.
  const nav = make("nav", "", play, come, withOthers, moves, item("Fly by itself", null, flyByItself), item("Benchmark", null, measure), item("Controls", controlsSheet), item("Settings", settingsSheet));
  items["Fly by itself"].button.disabled = items.Benchmark.button.disabled = true;
  set(items.Benchmark.fact, IS_LONG ? "three minutes" : "one minute");
  const board = make("section", "sheet");
  board.hidden = true;

  const cards = make("div", "cards"), cardsName = make("span"), cardsHelp = make("small");
  const zones = make("section", "zones", make("h2", "", cardsName, cardsHelp), cards);
  // Its room is kept as well, until it is known which zones there are. A single one from the address has no cards.
  zones.hidden = !!option("zone");
  zones.classList.add("away");
  const choosesZones = () => !zones.hidden && !zones.classList.contains("away");
  const page = make("div", "page", make("div", "mark", "WILD", make("b", "", "SHARD")), tag, make("div", "middle", nav, board), zones);
  root.append(art, make("div", "shade"), trip, page);
  // Neither reaches the engine: it turns the camera when the mouse is dragged anywhere on the page.
  root.addEventListener("mousemove", (e) => e.stopPropagation());

  function newCard() {
    const img = make("img"), card = button("card", () => (mode !== "paused" ? choose(card.dataset.kind) : isShut(card.dataset.kind) ? mark(card.dataset.kind) : travel(card.dataset.kind)), img, make("b"), make("small"));
    img.alt = "";
    if (row.length > CARDS) img.loading = "lazy";             // whoever scrolls there sees it then
    img.addEventListener("error", () => { img.style.display = "none"; });  // a new zone: its name will do
    card.addEventListener("dblclick", () => { if (mode === "title") go(); });
    return card;
  }
  /** A card for each kind. Those that are there are used again, and one that stays keeps its picture. */
  function fillCards() {
    const now = row, here_ = mode === "paused" ? here().kind : null;
    cards.classList.toggle("many", now.length > CARDS);
    while (cards.children.length > now.length) cards.lastChild.remove();
    while (cards.children.length < now.length) cards.append(newCard());
    now.forEach((number, i) => {
      const card = cards.children[i], [img, title, about] = card.children, kind = world.name(number);
      if (card.dataset.kind !== kind) {
        card.dataset.kind = kind;
        card.dataset.number = number;
        img.style.display = "";
        img.src = picture(kind);
        set(title, nameOf(kind));
      }
      set(about, isShut(kind) ? "Needs a computer for now" : mode !== "paused" ? (isEarly(kind) ? "Early version" : `${count(world.many[number])} of ${count(world.cells)} zones`) : kind === here_ ? "You are here" : isEarly(kind) ? "Go there, early version" : "Go there");
    });
    zones.classList.toggle("away", row.length < 2);
  }
  /** Marks a card and opens it wide. */
  function mark(kind) {
    for (const card of cards.children) {
      const on = card.dataset.kind === kind;
      card.setAttribute("aria-pressed", String(on));
      if (on) card.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }

  /** Lays the still picture of a zone over all the others. */
  async function still(kind) {
    set(tripName, kind ? nameOf(kind) : "");
    set(tripLeft, "");
    tripBar.hidden = true;
    if (art.lastChild?.dataset.kind === kind) return;
    const img = make("img");
    img.alt = "";
    img.dataset.kind = kind;
    img.src = picture(kind, true);
    if (!art.firstChild && !entered) img.decoding = "sync";  // the first picture, with the page itself
    else if (!await img.decode().then(() => true, () => false)) return;
    img.className = art.firstChild ? "next" : "";
    art.append(img);
    setTimeout(() => { while (art.children.length > 1 && art.lastChild === img) art.firstChild.remove(); }, SWAP_MS);
  }

  /** What PLAY does, under its name. */
  const startFact = () => (isShut(chosen) ? needsMore(chosen) : window.held ? (refused ? "Starts with what is saved" : "Loads the world again") : allHere() ? (kinds.size > 1 || isHome(chosen) ? `Start ${inside(chosen)}` : "") : noDisk() ? "Can't save here: the world loads as you play" : "Starts once everything is here");
  /** PLAY is off for other reasons too, and those stay. */
  function shutPlay(on) {
    if (on === play.hasAttribute("data-shut")) return;
    play.toggleAttribute("data-shut", on);
    play.disabled = on;
  }
  function showStart() {
    set(playFact, startFact());
    shutPlay(isShut(chosen));
    for (const card of cards.children) if (isShut(card.dataset.kind)) set(card.lastChild, "Needs a computer for now");
  }
  function choose(kind) {
    const other = kind !== chosen;
    chosen = kind;
    mark(kind);
    showStart();
    if (other || !art.firstChild) void show();
  }

  /** Sends the camera to a place and waits until what stands there within 100 m is sharp, which the engine says: `World::has_street`. `near`: never long,
   *  since somebody looks on. `covered`: false while the still picture only begins to come. Then the engine goes there at once and loads,
   *  and the canvas keeps the old place until nobody sees it any more. */
  async function stand(pose, near = false, covered = true) {
    atStart = false;
    const mine = turn, loading = window.loadingScreen, began = performance.now();
    let was = -1, news = began, most = 0;
    let stands = false;
    if (!near) engine().unseen?.(true, !covered);
    if (!covered) void sleep(COVERED_MS).then(() => { if (mine === turn && !stands) engine()?.unseen?.(true); });
    const settled = engine().pose(pose).then(() => true, () => true);
    while (mine === turn && mode !== "gone") {
      if (await Promise.race([settled, sleep(50)])) break;
      const left = loading?.left?.() ?? 0, now = performance.now(), took = now - began;
      if (took > (near ? NEAR_MOST_MS : TRIP_MOST_MS) && (near || (engine().canFly?.() ?? true))) break;
      if (was !== (was = left)) news = now;
      if (now - news > LAST_MS) break;
      most = Math.max(most, left);
      tripBar.hidden = !left;
      tripFill.style.transform = `scaleX(${most ? 1 - left / most : 0})`;
      set(tripLeft, left ? `${Math.max(1, Math.round(left / 1e6))} MB to come` : "");
    }
    stands = true;
    // Whoever has gone elsewhere meanwhile has a picture of their own up.
    if (mine === turn) engine().unseen?.(false);
  }
  /** Nothing to wait for: the engine drew this view before it let anybody fly. */
  const homeAlready = (kind) => atStart && isHome(kind) && isHome(here().kind);

  /** The still picture first; then, if the engine draws already, its own from the same place. */
  async function show() {
    const mine = ++turn, kind = chosen;
    if (art.firstChild) root.classList.remove("live");
    await still(kind);
    if (mine !== turn || !canFly()) return;
    await fade();
    if (mine !== turn || mode !== "title") return;
    if (kinds.size && !homeAlready(kind)) await stand(spot(kind));
    if (mine !== turn || mode !== "title") return;
    if (kinds.size) engine().play(drift(spot(kind))).catch(() => {});
    root.classList.add("live");
  }

  // ---- playing -------------------------------------------------------------------------------

  function setMode(next) {
    mode = root.dataset.mode = next;
    if (next !== "arriving") engine()?.unseen?.(false);
    const open = next === "title" || next === "paused";
    root.hidden = ["flying", "touring", "measuring", "map"].includes(next);
    page.inert = !open;
    document.getElementById("loading")?.toggleAttribute("inert", next === "title");
    engine()?.overlay?.((next === "flying" || next === "touring") && numbers() && !touch);
    document.documentElement.toggleAttribute("data-corner", numbers() && !touch && long());
    if (!open) closeSheet(false);
  }

  /** From the title into the world, or first to the loading screen until all of it is here. `now`: with what there is, if the
   *  download has stopped. */
  function go(now = false) {
    if (isShut(chosen)) return;
    // The saved world was removed, and nothing has begun since: from here it all comes anew.
    if (window.held) {
      try { sessionStorage.setItem(PLAYED, chosen); } catch { /* no storage */ }
      return location.reload();
    }
    // Online, the first visit loads the page twice. Who has played already doesn't do it again.
    if (!crossOriginIsolated) try { sessionStorage.setItem(PLAYED, chosen); } catch { /* no storage */ }
    if (!canFly() && !(now && early() && window.loadingScreen.begin())) return setMode("waiting");
    enter();
    turn++;
    if (mode === "title" && root.classList.contains("live") && kinds.size) return void begins();
    if (root.classList.contains("live") || homeAlready(chosen)) {
      engine().stop();                                       // the camera stays where it is
      return fly();
    }
    void arrive(chosen);
  }

  /** Out of the title's own picture: one begins at the zone's spot, wherever the camera had swayed to. */
  async function begins() {
    const mine = turn, way = home(spot(chosen));
    if (way) {
      setMode("arriving");
      await Promise.race([engine().play(way).catch(() => {}), sleep(way.lapSeconds * 1000 + 1000)]);
      if (mine !== turn || mode !== "arriving") return;
    }
    engine().stop();
    fly();
  }

  /** The first time the player gets into the world, early or not. */
  function enter() {
    if (entered) return;
    entered = true;
    if (saved.mouse) engine().mouseSpeed?.(saved.mouse);
    engine().short?.(!long());
    if (saved.hero !== undefined) engine().hero?.(saved.hero);
    engine().callMe?.(myName());
  }

  function fly() {
    atStart = false;
    setMode("flying");
    art.replaceChildren();                                   // unpacked it is 15 MB on a phone
    // Chrome may refuse, for a moment after Esc. A click on the picture takes the mouse as well.
    // Never for a finger: while the mouse is taken, a touch has no place, and the thumbs do nothing.
    if (!finger) document.getElementById("view").requestPointerLock?.()?.catch?.(() => {});
    document.activeElement?.blur();
  }

  /** One line at the top of the picture. */
  function say(text) {
    const note = make("div", "", text);
    note.id = "menu-note";
    document.getElementById("menu-note")?.remove();
    document.body.append(note);
    return note;
  }

  /** After N or F: says what came of it, for a moment. The engine itself says why nothing did. */
  async function sayWay() {
    const way = () => engine()?.progress?.().way, was = way();
    if (was === undefined) return;
    for (let i = 0; i < 25 && way() === was; i++) await sleep(20);
    const now = way();
    if (now === was || mode !== "flying") return;
    const note = say(now === WALKING ? "walking" : was === WALKING ? "flying" : now === NOCLIP ? "noclip on" : "noclip off");
    note.setAttribute("role", "status");
    await sleep(NOTE_MS);
    note.remove();
  }

  /** After an early start the engine may take no other camera until its world is whole. */
  async function untilItSteers() {
    if (steers()) return;
    const note = say("The rest of the world is still coming.");
    // Never for good: the engine keeps what it is asked for, and does it later.
    for (const began = performance.now(); !steers() && mode !== "gone" && performance.now() - began < STEERS_MOST_MS;) await sleep(POLL_MS);
    note.remove();
  }

  /** Metres from the camera to a place. */
  function awayTo([, x, z, ...at]) {
    const now = engine()?.progress?.();
    return now?.at ? Math.hypot(...now.at.map((v, i) => v - at[i] + (i === 0 ? now.cell[0] - x : i === 2 ? now.cell[1] - z : 0) * CELL_M)) : Infinity;
  }
  /** Puts the camera into a zone, behind its still picture until the zone is all there. */
  async function arrive(kind, from, pose = spot(kind, from)) {
    const mine = ++turn;
    if (entered && steers() && awayTo(pose) < NEAR_M) {
      root.classList.add("live");
      setMode("arriving");
      engine().stop();
      await stand(pose, true);
      if (mine === turn) fly();
      return;
    }
    // Out in the world the still picture is hidden, and what comes out of hiding has nothing to fade from: it would be there at once, and
    // dark before it is painted. So it begins as clear as glass, and asking for its style once makes that count.
    if (mode !== "title" && mode !== "arriving") root.classList.add("live");
    setMode("arriving");
    await still(kind);
    void getComputedStyle(art).opacity;
    root.classList.remove("live");
    await untilItSteers();
    if (mine !== turn) return;
    engine().stop();
    await stand(pose, false, false);
    if (mine !== turn) return;
    root.classList.add("live");
    await fade();
    if (mine === turn) fly();
  }

  /** The cell and the kind of zone the camera is in now. */
  function here() {
    const cell = engine()?.progress?.().cell ?? [0, 0];
    return { cell, kind: kindAt(cell) };
  }
  /** Where the player is, in metres from the middle of the cell. Null while there is no engine. */
  function place() {
    const now = engine()?.progress?.();
    if (!now?.at) return null;
    const { cell, at: [x, y, z], heading } = now;
    return { cell, x, y, z, heading, kind: kindAt(cell), walking: now.way === WALKING };
  }

  function pause() {
    if (mode !== "flying") return;
    // The engine lets go of all keys, as when the window loses them.
    window.dispatchEvent(new Event("blur"));
    if (document.pointerLockElement) document.exitPointerLock();
    const { cell, kind } = here();
    root.setAttribute("aria-label", "Pause");
    set(playName, "Resume");
    shutPlay(false);
    set(playFact, kind ? `You are ${inside(kind)}` : "");
    set(cardsName, "Go to a zone");
    set(cardsHelp, "Enter goes there, Esc resumes");
    // It would count the download as well.
    items.Benchmark.button.disabled = !allHere();
    set(items.Benchmark.fact, allHere() ? "one minute" : "when all is here");
    root.classList.add("live");
    setMode("paused");
    if (row.length > CARDS) row = line(cell);
    showMoves();
    if (world) fillCards();
    mark(kind);
    play.focus({ preventScroll: true });
  }

  /** For `web/map.js`: opens or closes it, if one can now. It hears the keys itself. */
  function map(on) {
    if (mode !== (on ? "flying" : "map")) return false;
    if (!on) return fly(), true;
    window.dispatchEvent(new Event("blur"));                 // lets go of all keys, as in the pause
    setMode("map");
    if (document.pointerLockElement) document.exitPointerLock();
    return true;
  }

  function resume() { fly(); }
  function travel(kind) { void arrive(kind, here().cell); }

  // ---- the tour: `web/benchmark.js` knows a calm way over all kinds of zone --------------------

  const tour = () => (kinds.size && window.benchmark?.tour?.()) || null;

  /** The entry, or key P. Any key and any click ends it. */
  async function flyByItself() {
    const way = tour();
    if (!way) return;
    if (!canFly()) {
      later = flyByItself;
      return setMode("waiting");
    }
    const mine = ++turn, from = way.poses[0];
    setMode("arriving");
    await still(kindAt([from[1], from[2]]) ?? "");
    root.classList.remove("live");
    await fade();
    await untilItSteers();
    if (mine !== turn) return;
    engine().stop();
    await stand([0, ...from.slice(1)]);
    if (mine !== turn) return;
    engine().play(way).catch(() => {}).then(() => { if (mine === turn && mode === "touring") setMode("flying"); });
    root.classList.add("live");
    await fade();
    if (mine !== turn) return;
    setMode("touring");
    document.activeElement?.blur();
  }
  function endTour() {
    turn++;
    engine().stop();
    setMode("flying");
  }

  // ---- the benchmark: `web/benchmark.js` flies and counts, this shows what it says ------------

  /** There is no Esc on a phone. */
  const howToStop = (text) => (touch ? text.replace("Esc stops", "A tap stops") : text);
  async function measure() {
    if (!canFly()) {
      later = measure;
      return setMode("waiting");
    }
    const mine = ++turn;
    await untilItSteers();
    if (mine !== turn) return;
    atStart = false;
    const back = mode, was = engine().results(true).view_to?.pose;
    // Not in the menu's own layer: that covers the whole picture, and the picture is what counts.
    const note = say(howToStop("Benchmark. Esc stops."));
    root.classList.add("live");
    setMode("measuring");
    engine().stop();
    engine().overlay?.(false);
    const report = await window.benchmark.start({ isLong: IS_LONG, onProgress: ({ text }) => { if (text) set(note, howToStop(text)); else note.remove(); } })
      .catch((error) => window.benchmark.facts(error));
    note.remove();
    if (mode === "gone") return;
    showReport(report, async () => {
      if (was) await stand(was);
      if (back === "title") {
        setMode("title");
        void show();
      } else {
        setMode("flying");
        pause();
      }
      items.Benchmark.button.focus({ preventScroll: true });
    });
  }

  /** The report in a window of its own, also where the engine never started. */
  function showReport({ title, verdict, good, rows, text }, closed = () => {}) {
    document.getElementById("menu-report")?.remove();
    const box = make("section", "sheet"), layer = make("div", "", box);
    layer.id = "menu-report";
    const close = () => {
      layer.remove();
      removeEventListener("keydown", keys, true);
      void closed();
    };
    const keys = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (e.code === "Escape") close();
    };
    const copy = button("again", async () => {
      try {
        await navigator.clipboard.writeText(text);
        set(copy, "Copied");
      } catch {
        // No clipboard here: the text itself, marked, to be copied by hand.
        const whole = make("pre", "", text);
        box.querySelector("pre")?.remove();
        box.append(whole);
        getSelection().selectAllChildren(whole);
        set(copy, touch ? "Marked below: hold it to copy" : `Press ${/Mac/.test(navigator.platform) ? "Cmd" : "Ctrl"}+C`);
      }
    }, "Copy report");
    const list = make("dl", "facts");
    for (const { name, value, note, bad } of rows) {
      const dd = make("dd", bad ? "bad" : "", make("b", "", String(value)));
      if (note) dd.append(make("span", "", note));
      list.append(make("dt", "", name), dd);
    }
    box.append(make("h2", "", make("b", "", title), button("back", close, "Close")), make("p", good === false ? "verdict bad" : "verdict", verdict), list, copy);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", title);
    layer.addEventListener("mousemove", (e) => e.stopPropagation());
    addEventListener("keydown", keys, true);
    document.body.append(layer);
    copy.focus({ preventScroll: true });
  }

  // ---- the sheets ----------------------------------------------------------------------------

  function openSheet(name, build) {
    closeSheet(false);
    sheet = name;
    const close = button("back", () => closeSheet(), "Back");
    board.replaceChildren(make("h2", "", make("b", "", name), close), ...build());
    board.setAttribute("aria-label", name);
    board.hidden = false;
    items[name].button.setAttribute("aria-expanded", "true");
    (board.querySelector("[aria-pressed=true], input, a, .choice") ?? close).focus({ preventScroll: true });
  }
  function closeSheet(focus = true) {
    if (!sheet) return;
    const { button: opener } = items[sheet];
    opener.setAttribute("aria-expanded", "false");
    board.hidden = true;
    sheet = null;
    if (focus) opener.focus({ preventScroll: true });
  }

  function controlsSheet() {
    // What `web/touch.js` puts on the picture, by the names it has there.
    const keys = touch && document.querySelector('script[src*="touch.js"]') ? [
      [["Stick"], "move; at the rim you run, and in the air it is fastest over the rim"], [["Picture"], "look around: draw a finger over it"],
      [["JUMP"], "on foot, on the board and on a ride; on foot, hold it in the air to glide"], [["FLY"], "into the air, and LAND down again"], [["UP", "DOWN"], "in the air, in water and on a ship: hold it"],
      [["RIDE"], "onto the zone's own mount: a horse, say, or a boat where there is water; a ship waits where you leave it, and others can stand on it"], [["BOARD"], "where a zone has none: the hoverboard"], [["GET OFF"], "off what you ride"],
      [["Round map"], "a tap opens the world, and where to go; one on the line under it brings all numbers"], [["⌂"], "at a name: somebody who lives here, played by the computer"], [["This menu"], "Wave on foot, Board, and in the air Noclip: fly through everything, or not"],
    ] : [
      [["Mouse"], "look; click the picture first"], [["W", "A", "S", "D"], "fly"], [["Q", "E"], "down, up"],
      [["Wheel"], "how fast"], [["N"], "noclip on or off: fly through everything, or not"], [["F"], "walk, or fly again"], [["E"], "on foot: talk to who is in front of you; Esc ends it"], [["B"], "onto the hoverboard, or off it"], [["V"], "wave to others, on foot or on a ride"], [["⌂"], "at a name: somebody who lives here, played by the computer"], [["H"], "onto the zone's own mount, or off it: a horse, say, or a boat where there is water; where a zone has none, nothing comes; a ship waits where you leave it, and others can stand on it"],
      [["Shift"], "run, on foot; gallop; sail or fly faster"], [["Space"], "jump, on foot, on the board and on a ride; on foot, hold it in the air to glide"], [["Space", "Q"], "in water: up or out of it, and dive; on the flying ship: up and down"], [["M"], "the map: click a place to go there"], ...(tour() ? [[["P"], "let the camera fly by itself"]] : []), [["Esc"], "this menu"],
    ];
    const list = make("dl", "keys");
    for (const [names, what] of keys) list.append(make("dt", "", ...names.map((k) => make("kbd", "", k))), make("dd", "", what));
    return [list];
  }

  /** A row of choices, of which one is on. */
  function choices(name, now, options, pick) {
    const row = make("div", "choices");
    for (const [text, value] of options) {
      const b = button("choice", () => {
        for (const other of row.children) other.setAttribute("aria-pressed", String(other === b));
        pick(value);
      }, text);
      b.setAttribute("aria-pressed", String(value === now));
      row.append(b);
    }
    return make("div", "setting", make("span", "", name), row);
  }
  function save() { try { localStorage.setItem(SAVED, JSON.stringify(saved)); } catch { /* until the page closes */ } }

  function settingsSheet() {
    const rows = [];
    if (touch) rows.push(choices("Flying speed", saved.flies ?? "usual", [["Slow", "slow"], ["Usual", "usual"], ["Fast", "fast"]], (to) => { saved.flies = to; save(); }));
    if (!engine() || engine().overlay) {
      if (touch) rows.push(choices("All numbers", numbers(), [["On", true], ["Off", false]], (on) => { saved.numbers = on; save(); }));
      else rows.push(choices("Corner", numbers() && (long() ? "all" : "short"), [["Keys and numbers", "all"], ["FPS", "short"], ["Off", false]], (on) => {
        Object.assign(saved, { numbers: !!on, long: on === "all" });
        save();
        engine()?.short?.(!long());
      }));
    }
    rows.push(...graphicsRow());
    if (!engine() || engine().mouseSpeed) {
      const speed = touch ? "Look speed" : "Mouse speed", now = make("output", "", `${(saved.mouse ?? 1).toFixed(1)} ×`), range = make("input");
      Object.assign(range, { type: "range", min: 0.2, max: 3, step: 0.1, value: saved.mouse ?? 1 });
      range.setAttribute("aria-label", speed);
      range.addEventListener("input", () => {
        saved.mouse = Number(range.value);
        set(now, `${saved.mouse.toFixed(1)} ×`);
        engine()?.mouseSpeed?.(saved.mouse);
        save();
      });
      rows.push(make("div", "setting", make("span", "", speed), make("div", "slide", range, now)));
    }
    rows.push(soundRow("Music", "music", 0.7), soundRow("Voices", "voices", 0.9));
    if (engine()?.callMe) rows.push(nameRow());
    rows.push(...heroRow());
    return [...rows, ...savedRow(), ...detailsRow(), ...appRow(), creditsRow()];
  }

  /** The page as an app, without the browser's bars. An iPhone has no button for a page to ask it with. */
  function appRow() {
    if (!touch || navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) return [];
    const how = "standalone" in navigator ? "Share, then Add to Home Screen" : "the browser's menu, then Add to home screen";
    return [make("p", "", `The whole screen, without the browser's bars: ${how}. It downloads the world once more there.`)];
  }

  /** What helps us with a computer on which the world is slow or looks wrong. It goes nowhere by itself. */
  function detailsRow() {
    const loading = window.loadingScreen;
    if (!engine() || !loading?.copyDetails) return [];
    const copy = button("choice", () => loading.copyDetails(copy), "Copy details");
    return [make("div", "setting", make("span", "", "Something looks wrong?"), make("div", "choices", copy))];
  }

  /** The loading picture over everything, until the new page shows its own. What was drawn last would stand there still. */
  function cover() {
    const over = make("div");
    over.id = "loading";
    over.style.zIndex = 50;
    over.innerHTML = `<div class="back"><picture><source media="(max-aspect-ratio: 62/100)" srcset="./loading-tall.webp"><img class="art" src="./loading.webp" alt="" decoding="sync"></picture><div class="shade"></div></div>
      <div class="page"><header><div class="mark">WILD<b>SHARD</b></div><div class="world">Opening the world</div></header></div>`;
    document.body.append(over);
  }

  /** What the engine draws with is settled when it starts, so a choice loads the page again. `phone.js` reads it.
   *  Low and High set every switch, and Custom only says that one of them stands elsewhere. */
  function graphicsRow() {
    const was = window.graphics, box = make("div");
    if (!was) return [];
    box.style.display = "contents";
    const want = { low: was.high ? was.isLow() : was.low, own: { ...was.own } };
    const word = () => JSON.stringify([want.low, Object.entries(want.own).sort()]), before = word();
    const load = () => {
      try {
        localStorage.setItem("engine2.graphics", want.low ? "low" : "full");
        localStorage.setItem("engine2.graphics.own", JSON.stringify(want.own));
      } catch { return void set(help, "This browser lets the page keep nothing, so it can't be changed here."); }
      const url = new URL(location.href), old = url.search;
      for (const name of ["low", "density", "scale", "sun", "bloom", "aa"]) url.searchParams.delete(name);
      const go = () => { if (url.search === old) location.reload(); else location.replace(url); };
      window.states?.keepPlace();                             // the next page goes on from here, if somebody has flown
      // A phone has no room for the old page and the new one together.
      if (!was.phone || !engine()?.leave) return go();
      cover();
      // Safari may end this page while the engine stops, and loads it again by itself then: with what is picked now.
      window.loadingScreen?.leaves?.();
      history.replaceState(history.state, "", url);
      // By `fresh.html`, where Safari takes a new process: only it keeps so much of the old page. See index.html.
      const fresh = window.goesFresh().catch(() => false), next = async () => (await fresh ? window.byFresh(url) : location.reload());
      engine().leave().then(next, next);
    };
    const help = make("p", "", "Low is for phones: plainer walls and ground, fewer pixels, more FPS.");
    const paint = () => {
      const base = was.sets[want.low ? "low" : "high"], now = { ...base, ...want.own }, onOff = [["On", true], ["Off", false]];
      const one = (name, key, options) => choices(name, now[key], options, (value) => {
        if (value === base[key]) delete want.own[key]; else want.own[key] = value;
        paint();
      });
      const preset = Object.keys(want.own).length ? "custom" : want.low ? "low" : "high";
      const all = choices("Graphics", preset, [["Low", "low"], ...(was.high ? [["High", "high"]] : []), ["Custom", "custom"]], (name) => {
        [want.low, want.own] = [name === "low", {}];
        paint();
      });
      all.querySelector(".choices").lastChild.disabled = true;
      const at = [...box.querySelectorAll("button")].indexOf(document.activeElement);
      box.replaceChildren(all,
        one("Pixel density", "density", [["1×", 1], ["1.25×", 1.25], ["1.5×", 1.5], ["2×", 2]]),
        // The sun throws none on a phone, whatever is picked: `sunless` in `draw.rs`.
        ...(was.phone ? [] : [one("Shadows", "sun", onOff)]),
        one("Bloom", "bloom", onOff),
        // A phone's sizes of memory have one sample a pixel, whatever is picked: `share.rs`.
        ...(was.phone ? [] : [one("Smooth edges", "aa", onOff)]),
        help, ...(word() === before ? [] : [make("div", "setting", make("span", "", "It takes a new start"), make("div", "choices", button("choice", load, "Load the page again")))]));
      box.querySelectorAll("button")[at]?.focus();
    };
    paint();
    return [box];
  }

  /** What a licence wants to be seen without opening anything: `voices.md` beside the people of a zone. As in the Mac app. */
  const BUILT_WITH = "Built with Fish Audio: the people's voices are machine-made. Their shapes are from MHR by Meta.";
  /** Whose work is in it, and the licence that has to come along. Not a page of its own: `isolate.js` answers every
   *  visit with the engine's page. */
  function creditsRow() {
    const text = make("pre", "", "…"), row = make("details", "credits", make("summary", "", "Credits", make("small", "", BUILT_WITH)), text);
    text.tabIndex = 0;
    let asked = false;
    row.addEventListener("toggle", () => {
      if (!row.open || asked) return;
      asked = true;
      fetch("./credits.txt").then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then((t) => set(text, t), () => { asked = false; set(text, "It didn't load. Close this and open it again."); });
    });
    return row;
  }

  /** What others read over one's head: two words by chance, until one writes something else. It stays on this computer,
   *  and the row is only there where the engine looks for others at all. */
  function myName() {
    if (typeof saved.name === "string" && saved.name) return saved.name;
    const one = (words) => words[Math.floor(Math.random() * words.length)];
    saved.name = `${one(["Amber", "Brave", "Calm", "Copper", "Dusty", "Early", "Gentle", "Golden", "Happy", "Jolly", "Lucky", "Merry", "Misty", "Quick", "Quiet", "Rusty", "Silver", "Sunny", "Swift", "Tall"])} ${one(["Badger", "Bramble", "Comet", "Falcon", "Fern", "Finch", "Fox", "Hare", "Heron", "Lantern", "Lynx", "Marten", "Otter", "Pebble", "Pine", "Raven", "Robin", "Sparrow", "Thistle", "Wren"])}`;
    save();
    return saved.name;
  }
  function nameRow() {
    const field = make("input", "name");
    Object.assign(field, { type: "text", maxLength: 16, value: myName(), autocomplete: "off", spellcheck: false, enterKeyHint: "done" });
    field.setAttribute("aria-label", "Your name");
    field.addEventListener("change", () => {
      // The engine keeps what can be read. What it doesn't take is as it was before.
      const name = engine().callMe(field.value);
      if (name) saved.name = name;
      field.value = saved.name;
      save();
    });
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") field.blur(); });
    return make("div", "setting", make("span", "", "Your name, over your head"), field);
  }

  /** How loud `web/music.js` and `web/voices.js` are. They come with the first press and then read what is saved here. */
  function soundRow(name, key, first) {
    const says = () => (range.value > 0 ? `${Math.round(range.value * 100)}%` : "off"), range = make("input"), now = make("output");
    Object.assign(range, { type: "range", min: 0, max: 1, step: 0.1, value: saved[key] ?? first });
    range.setAttribute("aria-label", name);
    set(now, says());
    range.addEventListener("input", () => {
      saved[key] = Number(range.value);
      set(now, says());
      window[key]?.volume(saved[key]);
      save();
    });
    return make("div", "setting", make("span", "", name), make("div", "slide", range, now));
  }

  /** Whom one walks as: the spirit on the roads and in each zone its hero, or always the same. All are seen from behind, come after PLAY, and maybe not at all. The world says who there is: `heroes()`. */
  function heroRow() {
    const now = saved.hero ?? option("hero");
    const help = make("p", "", "The graphics card or the server doesn't show anybody this time. You see through your own eyes."), homes = make("p"), place = make("div");
    help.hidden = true;
    const fill = () => {
      const all = heroes(), zones = all.filter(([, , zone]) => zone);
      const on = all.some(([name]) => name === now) ? now : "auto";
      place.replaceChildren(choices("Walk as", on, [["Automatic", "auto"], ...all.map(([name, text]) => [text, name])], (to) => { saved.hero = to; if (entered) engine()?.hero?.(to); save(); }));
      homes.textContent = `Automatic: the spirit on the roads, and in a zone its hero: ${zones.map(([, text, zone]) => `${text} in ${zone}`).join(", ")}.`;
    };
    if (traits.size) fill();
    void (async () => {
      do {
        if (!homes.textContent && traits.size) fill();
        help.hidden = engine()?.hero?.() !== "failed";
        await sleep(500);
      } while (help.isConnected);
    })();
    return [place, homes, help];
  }

  // ---- the saved world -----------------------------------------------------------------------

  /** How many bytes of the world this browser keeps. Not `storage.estimate()`: that says a third more while the
   *  file is open, and in Safari it stays the same after the file is gone. */
  async function savedBytes() {
    const top = await navigator.storage.getDirectory();
    let bytes = 0;
    for (const name of SHELVES) {
      const folder = await top.getDirectoryHandle(name).catch(() => null);
      if (folder) for await (const file of folder.values()) if (file.kind === "file") bytes += await file.getFile().then((f) => f.size, () => 0); // the engine may remove one meanwhile
    }
    return bytes;
  }
  /** What is saved, and the button that removes it. A second click means it: what is removed has to come again. */
  function savedRow() {
    const now = make("output", "", "…"), help = make("p", "", refused ? "Another tab has the world open, so the browser didn't remove it. Close that tab and try again." : "With it, the world opens without downloading again. If you remove it, this page loads again and waits for PLAY.");
    let sure = false;
    const remove = button("choice", () => {
      if (!sure) return void set(remove, (sure = true) && "Remove and reload");
      try { sessionStorage.setItem(REMOVE, "1"); } catch { return void set(help, "This browser lets the page keep nothing, so it can't remove anything either."); }
      location.reload();
    }, "Remove"), keys = make("div", "choices", remove);
    keys.hidden = true;
    const mb = (bytes) => `${bytes < 1e8 ? (bytes / 1e6).toFixed(1) : count(bytes / 1e6)} MB`;
    const look = () => savedBytes().then((bytes) => {
      // The file has its full length from the start, so what has come of it only the loader knows.
      const come = window.loadingScreen?.saved?.() ?? null;
      set(now, !bytes ? "nothing" : come === null ? `up to ${mb(bytes)}` : mb(Math.min(come, bytes)));
      help.hidden = keys.hidden = !bytes;
    }, () => {
      set(now, "nothing: this browser gives no room");
      help.hidden = true;
    });
    void (async () => { do await look(), await sleep(1000); while (now.isConnected); })();
    return [make("div", "setting saved", make("span", "", "Saved world"), make("div", "slide", now, keys)), help];
  }
  /** After the reload, while nothing holds the world open. The mark goes first: whoever loads the page again by hand
   *  gets it as always. */
  let refused = false;
  async function removeSaved() {
    play.disabled = true;
    set(comeText, "Removing the saved world");
    try { sessionStorage.removeItem(REMOVE); } catch { /* no storage */ }
    let why = null;
    // The page before this one may take a moment to let go of it.
    for (const since = performance.now(); performance.now() - since < REMOVE_MOST_MS; await sleep(100)) {
      why = null;
      try {
        const top = await navigator.storage.getDirectory();
        for (const name of SHELVES) await top.removeEntry(name, { recursive: true }).catch((e) => { if (e.name !== "NotFoundError") throw e; });
        break;
      } catch (e) { why = e; }
    }
    if (why) console.warn(`The saved world can't be removed: ${why.message}`);
    set(comeText, why ? "Another tab has the saved world open" : "The saved world is removed");
    refused = !!why;
    if (!why) window.loadingScreen?.removed?.();
    set(playFact, startFact());
    play.disabled = false;
    if (!sheet) play.focus({ preventScroll: true });
  }

  // ---- keys ----------------------------------------------------------------------------------

  const canFocus = (list) => list.filter((b) => !b.hidden && !b.disabled);
  function step(list, by) {
    const at = list.indexOf(document.activeElement);
    list[at < 0 ? 0 : (at + by + list.length) % list.length]?.focus({ preventScroll: true });
  }
  function onKey(e) {
    const { code } = e, focus = document.activeElement;
    if (code === "Escape") {
      if (sheet) closeSheet();
      else if (mode === "paused") resume();
      return true;
    }
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[code];
    if (by && sheet) {
      if (focus?.type === "range") return false;
      step(canFocus([...board.querySelectorAll("button, input")]), by);
      return true;
    }
    if ((code === "ArrowLeft" || code === "ArrowRight") && choosesZones()) {
      const now = numberOf(cards.querySelector("[aria-pressed=true]")?.dataset.kind ?? ""), held = cards.contains(focus);
      const kind = world.name(row[(row.indexOf(now) + by + row.length) % row.length]);
      const next = [...cards.children].find((c) => c.dataset.kind === kind);
      if (mode === "title") choose(next.dataset.kind);
      else mark(next.dataset.kind);
      if (mode === "paused" || held) next.focus({ preventScroll: true });
      return true;
    }
    if (code === "ArrowUp" || code === "ArrowDown") {
      const card = cards.querySelector("[aria-pressed=true]");
      const list = [...nav.querySelectorAll("button"), ...(card && choosesZones() ? [card] : [])];
      step(canFocus(list), by);
      return true;
    }
    // Enter plays from everywhere but from a button with a meaning of its own.
    if (code === "Enter" && !sheet && mode === "title" && (!root.contains(focus) || cards.contains(focus))) {
      if (cards.contains(focus)) choose(focus.dataset.kind);
      go();
      return true;
    }
    return false;
  }
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.getElementById("menu-report")) return;
    // "Downloading is paused" lies over the menu too, and has keys of its own.
    if (e.target.closest?.("#panels") || window.loadingScreen?.pausedKey?.(e)) return;
    if (mode === "map") return;
    // Nobody steers what they can't see.
    if (mode === "arriving") return void e.stopImmediatePropagation();
    if (mode === "measuring") {
      e.stopImmediatePropagation();
      if (e.code === "Escape") window.benchmark.stop();
    } else if (mode === "touring") {
      e.stopImmediatePropagation();
      endTour();
      if (e.code === "Escape") pause();
    } else if (mode === "flying" && e.code === "KeyP" && tour()) {
      e.stopImmediatePropagation();
      if (!e.repeat) void flyByItself();
    } else if (mode === "flying" && (e.code === "KeyN" || e.code === "KeyF")) {
      if (!e.repeat && !(touch && e.code === "KeyF")) void sayWay();                          // and the engine hears it too
    } else if (mode === "title" || mode === "paused") {
      e.stopImmediatePropagation();                          // the camera hears none of it
      if (e.target.classList?.contains("name") && e.code !== "Escape") return;
      if ((e.repeat && e.code === "Enter") || onKey(e)) e.preventDefault();
    } else if (e.code === "Escape" && !e.repeat) {
      e.stopImmediatePropagation();
      if (mode === "waiting" && !canFly()) {
        later = null;
        setMode("title");
        play.focus({ preventScroll: true });
      } else pause();
    }
  }, { capture: true });
  addEventListener("wheel", (e) => {
    if (mode !== "title" && mode !== "paused") return;
    // A wheel goes up and down, and the cards lie side by side.
    if (cards.classList.contains("many") && cards.contains(e.target) && Math.abs(e.deltaY) > Math.abs(e.deltaX)) cards.scrollLeft += e.deltaY;
    e.stopImmediatePropagation();
  }, { capture: true, passive: true });
  addEventListener("pointerdown", (e) => {
    if (mode === "touring") endTour();
    else if (mode === "measuring" && touch && !e.target.closest?.("#menu-report")) window.benchmark.stop();
  }, true);
  // The Esc that gives the mouse back never comes as a key.
  document.addEventListener("pointerlockchange", () => { if (!document.pointerLockElement) pause(); });

  // ---- the start -----------------------------------------------------------------------------

  /** What stands beside PLAY until all is here. */
  function watchLoading() {
    const now = window.loadingScreen?.progress?.();
    if (!now) return;
    const s = Math.round(now.left ?? -1), time = s < 0 ? "" : s < 2 ? " · a moment left" : s < 100 ? ` · ~${s} s left` : ` · ~${Math.round(s / 60)} min left`;
    set(comeText, now.trouble || now.moving || now.prepares || `${Math.floor(now.share * 100)}%${now.total ? ` · ${count(now.got / 1e6)} of ${count(now.total / 1e6)} MB${time}` : " is here"}`);
    fill.style.transform = `scaleX(${now.share.toFixed(4)})`;
    if (now.noDisk && !window.held) set(playFact, startFact());   // the loader finds out only after the menu stands
  }
  async function start() {
    const loading = window.loadingScreen;
    // It may have an error to tell already, and its buttons must work then.
    if (loading?.progress?.().fault) return leave();
    if (mode === "title" && !window.held) set(playFact, startFact());   // what it waits for, the loading screen knows
    if (loading) {
      // An error is the loading screen's to tell, and nothing may lie over it.
      const fail = loading.fail;
      loading.fail = (error) => {
        leave();
        fail(error);
        // Only where `menu.css` has room for it beside the error. That one has the details to copy as well.
        if (!matchMedia("(min-width: 1500px) and (min-height: 501px)").matches) return;
        window.benchmark?.facts(error).then((report) => {
          showReport(report);
          document.getElementById("menu-report").className = "beside";
        }, () => {});
      };
      document.getElementById("loading")?.toggleAttribute("inert", mode === "title");
    }
    items.Benchmark.button.disabled = !window.benchmark || !!window.held;
    if (!traits.size) traitsOf(named).catch((e) => console.warn(`The menu can't read what the zones say: ${e.message}`));
    // Test tools name a world or a single zone in the address. Nothing in the page writes there.
    if (!option("zone") && !onPage) {
      zonesInFile(named).then((found) => { if (found) useZones(found, named); }).catch((e) => console.warn(`The menu can't read the world file: ${e.message}`));
    }
    if (window.held) return void removeSaved();
    items["Fly by itself"].button.disabled = !tour();
    while (!allHere()) {
      if (mode === "gone") return;
      if (engine()?.state() === "error") return leave();
      // The download has stopped: whoever flew already goes on with what is here.
      if (back?.pose && !entered && mode === "waiting" && early() && loading.begin()) {
        enter();
        void goBack(back);
      }
      if (mode === "title") {
        engine()?.overlay?.(false);
        watchLoading();
      }
      await sleep(POLL_MS);
    }
    items.Benchmark.button.disabled = !window.benchmark;
    set(items.Benchmark.fact, IS_LONG ? "three minutes" : "one minute");
    // Asked now, before the title sends the camera anywhere: from then on `canFly` speaks of that place.
    steers();
    root.dataset.flies = "";
    set(comeText, whole() || noDisk() ? readyText() : "Ready to fly. Detail is coming.");
    if (mode === "title") showStart();
    // Until all of the world is there, nothing may fade: see `menu.css`.
    void (async () => {
      while (!whole() && mode !== "gone") await sleep(POLL_MS);
      root.dataset.ready = "";
      set(comeText, readyText());
    })();
    if (entered) return;                                     // flying already with what there was, or in the pause
    enter();
    if (later && mode === "waiting") {
      setMode("title");
      void later();
      later = null;
    } else if (mode === "title") {
      engine().overlay?.(false);
      void show();
    } else if (back?.pose) void goBack(back);
    else if (isHome(chosen) || numberOf(chosen) < 0) fly();
    else void arrive(chosen);
  }
  /** As before the page loaded itself again: the same place, and on foot or on the board if it was so. The engine has begun there already,
   *  unless there is no zone any more: only then is it a journey, with the still picture over it. */
  async function goBack({ kind, pose, way, rides }) {
    const { cell, at } = engine().progress(), isThere = cell?.[0] === pose[1] && cell[1] === pose[2] && Math.hypot(...at.map((x, i) => x - pose[3 + i])) < 1;
    if (isThere) fly(); else await arrive(kind ?? chosen, null, pose);
    const now = engine().progress().way;
    if (mode !== "flying" || !(way >= 0) || way === now && !rides) return;
    const code = rides ? "KeyB" : way === WALKING ? "KeyF" : "KeyN";
    for (const type of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  }
  /** For good: the page goes on without a menu. */
  function leave() {
    turn++;
    mode = "gone";
    root.remove();
    document.getElementById("loading")?.removeAttribute("inert");  // its buttons are all there is now
  }

  /** All numbers, or none again. On a phone `map.js` shows them, elsewhere the engine. */
  function turnNumbers() {
    saved.numbers = !numbers();
    save();
  }
  /** For the loading screen's own button, after PLAY was pressed too soon, and for the maps. */
  /** A few seconds at the top of the picture. */
  async function sayShut(kind) {
    const note = say(`${needsMore(kind)}.`);
    note.setAttribute("role", "status");
    await sleep(5000);
    note.remove();
  }
  /** From the map. */
  const goTo = (kind, pose) => {
    if (!isShut(kind)) return arrive(kind, null, pose);
    fly();
    void sayShut(kind);
  };
  // Nobody is kept from flying in. It stays coarse there, so it says why, each time one comes.
  let was = "", shown = "";
  if (window.graphics?.phone) setInterval(() => {
    if (!world) return;
    // The engine has just said which pools it has.
    if (shown !== poolsNow()) {
      shown = pools;
      fillCards();
      if (mode === "title") showStart();
    }
    if (mode !== "flying") return;
    const { kind = "" } = here(), comes = kind !== was;
    was = kind;
    if (comes && isShut(kind)) void sayShut(kind);
  }, 1000);
  window.menu = { fly: () => go(true), map, mode: () => mode, sheet: () => sheet, goTo, numbers, turnNumbers };

  set(cardsName, "Where do you want to start?");
  set(cardsHelp, "← → to choose, Enter to play");
  let before = null;
  try {
    before = sessionStorage.getItem(PLAYED);
    if (crossOriginIsolated) sessionStorage.removeItem(PLAYED);
  } catch { /* no storage */ }
  /** Where the player was when the page loaded itself again: `states.js` has written it. For one load only, and not a place of long ago. */
  let back = null;
  try {
    back = JSON.parse(sessionStorage.getItem("engine2.back"));
    if (crossOriginIsolated) sessionStorage.removeItem("engine2.back");
  } catch { /* no storage */ }
  if (Math.abs(Date.now() - back?.at) > BACK_MOST_MS) back = before = null;      // release 51.2 writes no time: that counts
  if (before) chosen = before;
  void still(chosen);
  choose(chosen);
  document.body.append(root);
  const named = option("world") ?? WORLD, onPage = option("zone") ? null : zonesOnPage(named);
  if (onPage) useZones(onPage, named);
  if (back?.pose) {
    // A new release may have laid the world out anew, and in that cell stands another zone, with a wall where one stood. So one comes
    // back to the same spot of the same zone, in its nearest cell. If the zone is gone, one begins at home.
    const cell = back.pose.slice(1, 3);
    if (onPage && back.kind && kindAt(cell) !== back.kind) {
      const number = numberOf(back.kind);
      if (number < 0) back = before = null; else back.pose.splice(1, 2, ...nearest(cell)[number]);
    }
    // The engine begins there, `page.rs`: else it would load the first view of the start, and then that of this place.
    if (back) window.startsAt = back.pose;
  }
  if (before) setMode("waiting");
  else if (IS_LONG) void measure();
  else play.focus({ preventScroll: true });
  // `loading.js` runs before this.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else void start();
})();
