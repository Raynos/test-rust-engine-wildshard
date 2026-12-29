// Runs before everything else. What phones, and Safari anywhere, need that a computer's Chrome doesn't.
(() => {
  // Safari can't tell a canvas's size in whole screen pixels, and answers the question with an error that
  // stopped the page. The engine works the size out by itself when it isn't told.
  const { observe } = ResizeObserver.prototype;
  ResizeObserver.prototype.observe = function (target, options) {
    try {
      return observe.call(this, target, options);
    } catch (e) {
      if (!options) throw e;
      return observe.call(this, target);
    }
  };

  // A phone that was locked, or whose browser lay behind another app, wakes up with everything lost that was under way: downloads,
  // shaders, answers. Whoever waits for one of them hears `woke` here and asks again. `detail`: for how many seconds it was away.
  const AWAY_MS = 5000, LOOK_MS = 1000;
  let hiddenAt = document.hidden ? Date.now() : null, lookedAt = Date.now(), wokeAt = 0;
  const wakes = (ms) => {
    if (ms < AWAY_MS || document.hidden || Date.now() - wokeAt < AWAY_MS) return;
    wokeAt = Date.now();
    dispatchEvent(new CustomEvent("woke", { detail: ms / 1000 }));
  };
  const seen = () => {
    if (document.hidden) return void (hiddenAt ??= Date.now());
    const from = hiddenAt;
    hiddenAt = null;
    if (from !== null) wakes(Date.now() - from);
  };
  document.addEventListener("visibilitychange", seen);
  addEventListener("pageshow", seen);
  // And where nobody says so: then only the clock has jumped.
  setInterval(() => {
    const now = Date.now(), gap = now - lookedAt - LOOK_MS;
    lookedAt = now;
    wakes(gap);
  }, LOOK_MS);

  // Keeps the screen on for as long as somebody wants it: `keepAwake("loading", true)`, and `false` when that one is done. Safari
  // gives it only in a tap, and every browser takes it back when the page is hidden, so it is asked for again each time.
  const wants = new Set();
  let lock = null, asks = false;
  const ask = async () => {
    if (lock || asks || !wants.size || document.hidden) return;
    if (!navigator.wakeLock) return void (keepAwake.says = "not known here");
    asks = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (!wants.size) return void got.release();
      [lock, keepAwake.says] = [got, "given"];
      got.addEventListener("release", () => { if (lock === got) [lock, keepAwake.says] = [null, "given and taken back"]; });
    } catch (e) {
      keepAwake.says = `refused, ${e.name}`;
    } finally { asks = false; }
  };
  const keepAwake = window.keepAwake = (who, on) => {
    wants[on ? "add" : "delete"](who);
    if (wants.size) return void ask();
    lock?.release();
    lock = null;
  };
  /** For the report. */
  keepAwake.says = "not asked for";
  for (const name of ["pointerup", "touchend", "click", "keydown"]) addEventListener(name, ask, { capture: true, passive: true });
  document.addEventListener("visibilitychange", ask);

  // What kind of machine this is. It is decided here for all scripts of the page and for the engine, which gives a phone sizes of its
  // own. An iPad calls itself a Mac, and every browser on it and on an iPhone is Safari inside. `index.html` has the first line too,
  // since it needs it before this file is here.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const phone = apple || /Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia("(pointer: coarse)").matches);
  // Whether iPhones and iPads have High in their settings. Without it they start from Low, whatever was picked before, and Custom
  // changes only its switches: the zones' own shaders stay off. `low=0` in the address still gives High, for tests.
  const HIGH_ON_IPHONES = false;
  const high = HIGH_ON_IPHONES || !apple;
  // The graphics: what is picked in the settings, or else what fits. `own` is where a switch differs from Low or High.
  // The engine reads the last two lines when it starts, and `menu.js` the rest. `isLow()`: whether it draws the low graphics now, with
  // what the address says, which goes before the settings: as `Params::on_page` has it.
  const graphics = window.graphics = {
    phone, apple, high, low: phone, own: {},
    isLow() {
      const said = location.search.slice(1).split("&").map((part) => ({ low: true, "low=1": true, "low=true": true, "low=0": false, "low=false": false })[part]);
      return said.findLast((is) => is !== undefined) ?? graphics.low;
    },
    // On a phone the size gives way by itself where that is too much, down to 1: `PHONES_HOLD` in params.rs.
    sets: { low: { density: phone ? 1.5 : 1, sun: false, bloom: true, aa: false }, high: { density: 2, sun: true, bloom: true, aa: true } },
  };
  try {
    graphics.low = { low: true, full: false }[localStorage.getItem("engine2.graphics")] ?? phone;
    graphics.own = JSON.parse(localStorage.getItem("engine2.graphics.own")) ?? {};
  } catch { /* no storage, or none of ours in it */ }
  if (!high) {
    graphics.low = true;
    // What was picked beside High may be just what Low has.
    for (const name in graphics.own) if (graphics.own[name] === graphics.sets.low[name]) delete graphics.own[name];
  }
  window.lowGraphics = graphics.low;
  window.pickedGraphics = Object.entries({ ...(phone ? { density: graphics.sets[graphics.low ? "low" : "high"].density } : {}), ...graphics.own })
    .map(([name, value]) => `${name}=${name === "aa" ? (value ? 4 : 1) : Number(value)}`).join("&");
  if (!phone) return;
  // The numbers would cover the whole picture, and once they stand in it the engine doesn't take them away.
  // So it hears that they are off before its first picture. `map.js` shows them when one asks.
  const style = document.createElement("style");
  style.textContent = "#overlay { display: none; }";
  document.head.append(style);
  const soon = setInterval(() => {
    if (!window.engine2?.overlay) return;
    clearInterval(soon);
    window.engine2.overlay(false);
  }, 5);
  try {
    const was = localStorage.getItem("engine2.phone");
    if (was === "2") return;
    // Until release 45 this page wrote "small" there itself, as if it had been picked by hand, and that is too much.
    if (was === "1" && localStorage.getItem("engine2.pools") === "small") localStorage.removeItem("engine2.pools");
    localStorage.setItem("engine2.phone", "2");
    if (was) return;
    // They can be switched on in the settings.
    const settings = JSON.parse(localStorage.getItem("engine2-settings") ?? "{}");
    localStorage.setItem("engine2-settings", JSON.stringify({ ...settings, numbers: false }));
  } catch { /* no storage: the engine picks a size */ }
})();
