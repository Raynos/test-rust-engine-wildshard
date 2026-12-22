// The main menu: there at once, over the loading screen, while the world loads behind it. Later the
// same menu is the pause, over the running picture. `web/README.md` describes it.
//
// A plain script and not a module, so that it stands on the screen before anything else is asked
// for. It comes before `loading.js` in the page, because it must hear the keys first.
(() => {
  /** Where the camera stands in each kind of zone: metres in the zone, then the way it looks.
   *  The pictures in `web/menu/` are taken from here. A zone without a line gets ELSEWHERE. */
  const SPOTS = {
    village: [-74, 2.433, 88, -0.785, 0],
    brasscap: [-21, 3.4, -196, 3.088, 0.011],
    cratefall: [-10, 3, 1.5, 1.541, 0.08],
    driftwood: [-62, 4.5, 122, 0.49, -0.015],
    nalati: [30, 24, 120, 0.359, -0.039],
    mossgate: [-14, -8, 52, -1.004, -0.096],
    "signal-dunes": [-32, -4, 50, -0.484, -0.116],
    "sky-reach": [-20, 45, 150, 0.278, -0.255],
    "pine-hollow": [-14, 225.5, -10, -2.313, -0.077],
    glowfen: [-36, 1.4, -14, 0.464, 0.045],
  };
  const ELSEWHERE = [0, 150, 265, 0, -0.38];
  const HOME = "village";
  const POLL_MS = 200, SWAP_MS = 450, COVER_MOST_MS = 2500, COARSE_MOST_MS = 5000, GROUND_MOST_MS = 12_000, STEERS_MOST_MS = 30_000;
  const DRIFT_S = 80, DRIFT_M = 7, DRIFT_STEPS = 40;
  const PLAYED = "menu-played", SAVED = "engine2-settings";

  const flag = new URLSearchParams(location.search).get("menu");
  // Test tools drive the page without a person, and must not meet a menu.
  if (flag === "0" || flag === "false" || (flag === null && navigator.webdriver)) return;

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
  /** `81-four-pine-hollow` in the world `81-four`, and `all-pine-hollow`, are `pine-hollow`. */
  const kindOf = (file, world) => (file.startsWith(`${world}-`) ? file.slice(world.length + 1) : file).replace(/\.travel$/, "");
  const nameOf = (kind) => kind.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  const inside = (kind) => (kind === HOME ? "in the village" : `in ${nameOf(kind)}`);
  const picture = (kind, wide) => (wide && kind === HOME ? "./loading.webp" : `./menu/${kind}${wide ? "-wide" : ""}.webp`);

  // ---- what the menu knows -------------------------------------------------------------------

  /** `title`, then `waiting` if somebody plays before the world is there, then `flying` or `paused`. */
  let mode = "title";
  let chosen = HOME;
  /** The kinds of zone in this world, each with the cells it stands in, nearest the middle first. */
  let kinds = new Map();
  let cells = 0, sheet = null, turn = 0;
  /** The camera still stands where the engine put it at the start. */
  let atStart = true;
  /** What was asked for before the world was there: the benchmark or the tour. */
  let later = null;
  /** For `web/benchmark.js`. */
  window.menuWorld = { kinds, spots: SPOTS };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVED)) ?? {}; } catch { /* none, or no storage */ }

  const engine = () => window.engine2;
  /** All of the world is there. */
  const whole = () => ["running", "done"].includes(engine()?.state());
  /** The engine takes a camera. A build without `canFly` does so only when all of the world is there. */
  const steers = () => (steered ||= engine()?.canFly?.() ?? whole());
  /** Kept, because `canFly` turns false again on the way to a place whose ground isn't there yet. */
  let steered = false;
  /** You can fly: the loading screen has left, or, where there is none, the engine runs. */
  const canFly = () => {
    if (!engine()) return false;
    // With "Start now" the loading screen goes while the rest of the world is still on its way.
    return window.loadingScreen?.progress?.().ready ?? steers();
  };

  /** Reads which zones the world has from the start of its own file, `crates/format/src/world.rs`. */
  async function learnWorld(world) {
    // Not through the cache: the engine asks for the same file, and one would wait for the other.
    const answer = await fetch(`./data/${world}.wsworld`, { cache: "no-store" });
    if (!answer.ok) return;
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
    if (text(0, 8) !== "WSWORLD1") return;
    const root = view.getUint32(12, true);
    view = await upTo(root);
    const tables = {};
    for (let at = 128; at < root; at += 32) {
      tables[text(at, 4)] = { stride: view.getUint32(at + 4, true), from: view.getUint32(at + 8, true), rows: view.getUint32(at + 12, true) };
    }
    const { SHRD: shards, CELL: places } = tables;
    view = await upTo(Math.max(shards.from + shards.rows * shards.stride, places.from + places.rows * places.stride));
    void reader.cancel();
    const side = Math.round(Math.sqrt(places.rows)), half = Math.floor(side / 2);
    const found = new Map();
    for (let i = 0; i < shards.rows; i++) found.set(i, { kind: kindOf(text(shards.from + i * shards.stride + 40, 40), world), at: [] });
    for (let i = 0; i < places.rows; i++) {
      const zone = found.get(view.getUint32(places.from + i * places.stride, true));
      if (!zone) continue;                               // an empty cell
      zone.at.push([i % side - half, Math.floor(i / side) - half]);
      cells++;
    }
    const all = [...found.values()].filter((z) => z.at.length);
    all.sort((a, b) => (b.kind === HOME) - (a.kind === HOME));
    kinds = window.menuWorld.kinds = new Map(all.map((z) => [z.kind, z.at]));
    if (!kinds.has(chosen)) chosen = all[0]?.kind ?? HOME;
    fillCards();
    choose(chosen);
    items["Fly by itself"].button.hidden = !tour();
  }

  /** The spot of a kind of zone, in the cell nearest to `from`, as `engine2.pose()` takes it. */
  function spot(kind, from = [0, 0]) {
    const far = ([x, z]) => Math.hypot(x - from[0], z - from[1]);
    const cell = (kinds.get(kind) ?? [[0, 0]]).reduce((a, b) => (far(b) < far(a) ? b : a));
    return [0, ...cell, ...(SPOTS[kind] ?? ELSEWHERE)];
  }

  /** A slow way to the side and back with the eye on the same place, for ever. */
  function drift(pose) {
    const [, cx, cz, x, y, z, yaw, pitch] = pose, poses = [];
    for (let i = 0; i <= DRIFT_STEPS; i++) {
      const swing = Math.sin((i / DRIFT_STEPS) * 2 * Math.PI), aside = swing * DRIFT_M;
      poses.push([(i / DRIFT_STEPS) * DRIFT_S, cx, cz, x + Math.cos(yaw) * aside, y, z - Math.sin(yaw) * aside, yaw + swing * 0.035, pitch]);
    }
    return { name: "menu", poses, laps: 1e6, lapSeconds: DRIFT_S };
  }

  // ---- what stands on the screen -------------------------------------------------------------

  const root = make("div");
  root.id = "menu";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Main menu");
  root.dataset.mode = mode;

  const art = make("div", "art");
  const tag = make("div", "tag", "Fly anywhere. The world never stops to load.");
  const playName = make("b", "", "Play"), playFact = make("small");
  const play = button("play", () => (mode === "paused" ? resume(true) : go()), playName, playFact);
  const come = make("div", "come"), bar = make("i"), comeText = make("span", "", "Loading");
  come.append(make("div", "bar", bar), comeText);

  const items = {};
  const item = (name, build, run) => {
    const fact = make("span");
    const open = () => (sheet === name ? closeSheet() : openSheet(name, build));
    const b = button("item", build ? open : run, make("b", "", name), fact);
    if (build) b.setAttribute("aria-expanded", "false");
    items[name] = { button: b, fact };
    return b;
  };
  const nav = make("nav", "", play, come, item("World", worldSheet), item("Fly by itself", null, flyByItself), item("Benchmark", null, measure), item("Controls", controlsSheet), item("Settings", settingsSheet));
  items.World.button.hidden = items["Fly by itself"].button.hidden = items.Benchmark.button.hidden = true;
  set(items.Benchmark.fact, "one minute");
  const board = make("section", "sheet");
  board.hidden = true;

  const cards = make("div", "cards"), cardsName = make("span"), cardsHelp = make("small");
  const zones = make("section", "zones", make("h2", "", cardsName, cardsHelp), cards);
  zones.hidden = true;
  const page = make("div", "page", make("div", "mark", "WILD", make("b", "", "SHARD")), tag, make("div", "middle", nav, board), zones);
  root.append(art, make("div", "shade"), page);
  // Neither reaches the engine: it turns the camera when the mouse is dragged anywhere on the page.
  root.addEventListener("mousemove", (e) => e.stopPropagation());

  function fillCards() {
    cards.replaceChildren(...[...kinds].map(([kind, at]) => {
      const img = make("img");
      img.alt = "";
      img.addEventListener("error", () => img.remove());      // a new zone: its name will do
      img.src = picture(kind);
      const card = button("card", () => (mode === "paused" ? travel(kind) : choose(kind)), img, make("b", "", nameOf(kind)), make("small", "", `${count(at.length)} of ${count(cells)} zones`));
      card.dataset.kind = kind;
      card.addEventListener("dblclick", () => { if (mode === "title") go(); });
      return card;
    }));
    zones.hidden = kinds.size < 2;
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
    if (art.lastChild?.dataset.kind === kind) return;
    const img = make("img");
    img.alt = "";
    img.dataset.kind = kind;
    img.src = picture(kind, true);
    if (!art.firstChild) img.decoding = "sync";              // the first picture, with the page itself
    else if (!await img.decode().then(() => true, () => false)) return;
    img.className = art.firstChild ? "next" : "";
    art.append(img);
    setTimeout(() => { while (art.children.length > 1 && art.lastChild === img) art.firstChild.remove(); }, SWAP_MS);
  }

  function choose(kind) {
    const other = kind !== chosen;
    chosen = kind;
    mark(kind);
    set(playFact, kinds.size > 1 || kind === HOME ? `Start ${inside(kind)}` : "");
    if (other || !art.firstChild) void show();
  }

  /** Sends the camera to a place and waits until it looks right there, but never long. While the world
   *  is still arriving, the ground near by comes later than that. */
  async function stand(pose) {
    atStart = false;
    const mine = turn, most = whole() ? COVER_MOST_MS : COARSE_MOST_MS, settled = engine().pose(pose).then(() => true, () => true);
    let coming = false, note = null;
    const began = performance.now(), since = () => performance.now() - began;
    // The engine says when the ground there is missing, and when it has come. If it never says so,
    // the time alone decides.
    while (mine === turn && mode !== "gone" && since() < (coming ? GROUND_MOST_MS : most)) {
      if (await Promise.race([settled, sleep(50)])) break;
      const there = engine().canFly?.() ?? true;
      if (!there) coming = true;
      else if (coming) break;
      if (coming && since() > most) note ??= say("The ground here is still arriving.");
    }
    note?.remove();
  }
  /** Nothing to wait for: the engine drew this view before it let anybody fly. */
  const homeAlready = (kind) => atStart && kind === HOME && here().kind === HOME;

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
    const open = next === "title" || next === "paused";
    root.hidden = ["flying", "touring", "measuring"].includes(next);
    page.inert = !open;
    document.getElementById("loading")?.toggleAttribute("inert", next === "title");
    engine()?.overlay?.((next === "flying" || next === "touring") && saved.numbers !== false);
    if (!open) closeSheet(false);
  }

  /** From the title into the world, or first to the loading screen if there is nothing to see yet. */
  function go() {
    // Online, the first visit loads the page twice. Who has played already doesn't do it again.
    if (!crossOriginIsolated) try { sessionStorage.setItem(PLAYED, chosen); } catch { /* no storage */ }
    if (!canFly()) {
      // PLAY is also the loading screen's "Start now", as soon as there is a picture to fly in. Only
      // for the place where the engine starts, as long as it takes no other camera.
      if (chosen === HOME || steers()) window.loadingScreen?.begin?.();
      return setMode("waiting");
    }
    turn++;
    if (root.classList.contains("live") || homeAlready(chosen)) {
      engine().stop();                                       // the camera stays where it is
      return fly();
    }
    void arrive(chosen);
  }

  function fly() {
    atStart = false;
    setMode("flying");
    // Chrome may refuse, for a moment after Esc. A click on the picture takes the mouse as well.
    document.getElementById("view").requestPointerLock?.()?.catch?.(() => {});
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

  /** After an early start the engine may take no other camera until its world is whole. */
  async function untilItSteers() {
    if (steers()) return;
    const note = say("The rest of the world is still coming.");
    // Never for good: the engine keeps what it is asked for, and does it later.
    for (const began = performance.now(); !steers() && mode !== "gone" && performance.now() - began < STEERS_MOST_MS;) await sleep(POLL_MS);
    note.remove();
  }

  /** Puts the camera into a zone, behind its still picture until the zone is all there. */
  async function arrive(kind, from) {
    const mine = ++turn;
    setMode("arriving");
    root.classList.remove("live");
    await still(kind);
    await fade();
    await untilItSteers();
    if (mine !== turn) return;
    engine().stop();
    await stand(spot(kind, from));
    if (mine !== turn) return;
    root.classList.add("live");
    await fade();
    if (mine === turn) fly();
  }

  /** The cell and the kind of zone the camera is in now. */
  function here() {
    const cell = engine()?.progress?.().cell ?? [0, 0];
    const kind = [...kinds].find(([, at]) => at.some(([x, z]) => x === cell[0] && z === cell[1]))?.[0];
    return { cell, kind };
  }

  function pause() {
    if (mode !== "flying" || !canFly()) return;
    // The engine lets go of all keys, as when the window loses them.
    window.dispatchEvent(new Event("blur"));
    if (document.pointerLockElement) document.exitPointerLock();
    const { kind } = here();
    root.setAttribute("aria-label", "Pause");
    set(playName, "Resume");
    set(playFact, kind ? `You are ${inside(kind)}` : "");
    set(cardsName, "Go to a zone");
    set(cardsHelp, "Enter goes there, Esc resumes");
    for (const card of cards.children) card.lastChild.textContent = card.dataset.kind === kind ? "You are here" : "Go there";
    root.classList.add("live");
    setMode("paused");
    mark(kind);
    play.focus({ preventScroll: true });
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
    root.classList.remove("live");
    await still([...kinds].find(([, at]) => at.some(([x, z]) => x === from[1] && z === from[2]))?.[0] ?? HOME);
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
    const note = say("Benchmark. Esc stops it.");
    root.classList.add("live");
    setMode("measuring");
    engine().stop();
    engine().overlay?.(false);
    const report = await window.benchmark.start({ onProgress: ({ text }) => { if (text) set(note, text); else note.remove(); } })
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
        set(copy, `Press ${/Mac/.test(navigator.platform) ? "Cmd" : "Ctrl"}+C`);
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
    const keys = [
      [["Mouse"], "look; click the picture first"], [["W", "A", "S", "D"], "fly"], [["Q", "E"], "down, up"],
      [["Wheel"], "how fast"], [["N"], "fly through things, or bump into them"], [["F"], "walk, or fly again"],
      [["Shift"], "run, on foot"], [["Space"], "jump, on foot"], ...(tour() ? [[["P"], "let the camera fly by itself"]] : []), [["Esc"], "this menu"],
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
    if (!engine() || engine().overlay) {
      rows.push(choices("Numbers in the corner", saved.numbers !== false, [["On", true], ["Off", false]], (on) => { saved.numbers = on; save(); }));
    }
    if (!engine() || engine().mouseSpeed) {
      const now = make("output", "", `${(saved.mouse ?? 1).toFixed(1)} ×`), range = make("input");
      Object.assign(range, { type: "range", min: 0.2, max: 3, step: 0.1, value: saved.mouse ?? 1 });
      range.setAttribute("aria-label", "Mouse speed");
      range.addEventListener("input", () => {
        saved.mouse = Number(range.value);
        set(now, `${saved.mouse.toFixed(1)} ×`);
        engine()?.mouseSpeed?.(saved.mouse);
        save();
      });
      rows.push(make("div", "setting", make("span", "", "Mouse speed"), make("div", "slide", range, now)));
    }
    // These are read once, when the engine starts.
    const query = new URLSearchParams(location.search);
    const again = button("again", () => location.assign(`?${query}`), "Load again with these");
    again.hidden = true;
    const later = (name, key, usual, options) => {
      const was = query.get(key) ?? usual;
      return choices(name, was, options, (value) => {
        if (value === usual) query.delete(key);
        else query.set(key, value);
        again.hidden = `?${query}` === `?${new URLSearchParams(location.search)}`;
      });
    };
    rows.push(make("p", "", "These need the world to load again:"),
      later("Detail far away", "detail", "1", [["Less", "0.5"], ["Normal", "1"], ["More", "1.5"]]),
      later("Smooth edges", "aa", "4", [["On", "4"], ["Off", "1"]]),
      later("Glow round lights", "bloom", "1", [["On", "1"], ["Off", "0"]]), again);
    return rows;
  }

  let worlds = [];
  function worldSheet() {
    return worlds.map(({ file, name, about }) => {
      const query = new URLSearchParams(location.search), now = file === query.get("world");
      query.set("world", file);
      const row = button("world", () => (now ? closeSheet() : location.assign(`?${query}`)), make("b", "", name), make("span", "", now ? `${about}. This one is open.` : about));
      row.setAttribute("aria-pressed", String(now));
      return row;
    });
  }
  /** `data/worlds.json` lists the worlds that stand beside it. Without it there is no choice. */
  async function learnWorlds() {
    const answer = await fetch("./data/worlds.json", { cache: "no-cache" }).catch(() => null);
    if (!answer?.ok) return;
    ({ worlds } = await answer.json());
    // An address without anything opens the first of them, and not the made-up test world.
    if (!location.search && worlds.length) return location.replace(`?world=${worlds[0].file}`);
    set(items.World.fact, worlds.find((w) => w.file === option("world"))?.name ?? "");
    items.World.button.hidden = worlds.length < 2;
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
    if ((code === "ArrowLeft" || code === "ArrowRight") && !zones.hidden) {
      const all = [...cards.children];
      const next = all[(all.findIndex((c) => c.getAttribute("aria-pressed") === "true") + by + all.length) % all.length];
      if (mode === "title") choose(next.dataset.kind);
      else mark(next.dataset.kind);
      if (mode === "paused" || cards.contains(focus)) next.focus({ preventScroll: true });
      return true;
    }
    if (code === "ArrowUp" || code === "ArrowDown") {
      const card = cards.querySelector("[aria-pressed=true]");
      const list = [...nav.querySelectorAll("button"), ...(card && !zones.hidden ? [card] : [])];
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
    } else if (mode === "title" || mode === "paused") {
      e.stopImmediatePropagation();                          // the camera hears none of it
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
  addEventListener("wheel", (e) => { if (mode === "title" || mode === "paused") e.stopImmediatePropagation(); }, { capture: true, passive: true });
  addEventListener("pointerdown", () => { if (mode === "touring") endTour(); }, true);
  // The Esc that gives the mouse back never comes as a key.
  document.addEventListener("pointerlockchange", () => { if (!document.pointerLockElement) pause(); });

  // ---- the start -----------------------------------------------------------------------------

  function watchLoading() {
    const now = window.loadingScreen?.progress?.();
    if (now?.trouble) set(comeText, now.trouble);
    else if (now?.early && (chosen === HOME || steers())) set(comeText, `You can fly already. ${Math.floor(now.share * 100)}% is here.`);
    else if (now?.total) set(comeText, `Loading ${Math.floor(now.share * 100)}%, ${count(now.got / 1e6)} of ${count(now.total / 1e6)} MB`);
    else if (now) set(comeText, `Loading ${Math.floor(now.share * 100)}%`);
    if (now) bar.style.transform = `scaleX(${now.share.toFixed(4)})`;
  }
  async function start() {
    const loading = window.loadingScreen;
    if (loading) {
      // An error is the loading screen's to tell, and nothing may lie over it.
      const fail = loading.fail;
      loading.fail = (error) => {
        leave();
        fail(error);
        window.benchmark?.facts(error).then((report) => {
          showReport(report);
          document.getElementById("menu-report").className = "beside";
        }, () => {});
      };
      document.getElementById("loading")?.toggleAttribute("inert", mode === "title");
    }
    items.Benchmark.button.hidden = !window.benchmark;
    void learnWorlds();
    if (option("world")) learnWorld(option("world")).catch((e) => console.warn(`The menu can't read the world file: ${e.message}`));
    while (!canFly()) {
      if (engine()?.state() === "error") return leave();
      if (mode === "title") watchLoading();
      await sleep(POLL_MS);
    }
    // Asked now, before the title sends the camera anywhere: from then on `canFly` speaks of that place.
    steers();
    if (saved.mouse) engine().mouseSpeed?.(saved.mouse);
    root.dataset.flies = "";
    set(comeText, whole() ? "Ready to fly" : "Ready to fly. Finer detail is still arriving.");
    // Until all of the world is there, nothing may fade: see `menu.css`.
    void (async () => {
      while (!whole() && mode !== "gone") await sleep(POLL_MS);
      root.dataset.ready = "";
      set(comeText, "Ready to fly");
    })();
    if (later && mode === "waiting") {
      setMode("title");
      void later();
      later = null;
    } else if (mode === "title") {
      engine().overlay?.(false);
      void show();
    } else if (chosen === HOME || !kinds.has(chosen)) fly();
    else void arrive(chosen);
  }
  /** For good: the page goes on without a menu. */
  function leave() {
    turn++;
    mode = "gone";
    root.remove();
  }

  set(cardsName, "Where do you want to start?");
  set(cardsHelp, "← → to choose, Enter to play");
  let before = null;
  try {
    before = sessionStorage.getItem(PLAYED);
    if (crossOriginIsolated) sessionStorage.removeItem(PLAYED);
  } catch { /* no storage */ }
  if (before) chosen = before;
  void still(chosen);
  choose(chosen);
  document.body.append(root);
  if (before) setMode("waiting");
  else play.focus({ preventScroll: true });
  // `isolate.js` online puts the world into the address, and `loading.js` runs, before this.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else void start();
})();
