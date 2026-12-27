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

  // The engine gives a phone a size of its own: `share.rs`.
  const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia("(pointer: coarse)").matches);
  // Whether iPhones and iPads have High in their settings. Without it they start from Low, whatever was picked before, and Custom
  // changes only its switches: the zones' own shaders stay off. `low=0` in the address still gives High, for tests.
  const HIGH_ON_IPHONES = false;
  // An iPad calls itself a Mac.
  const high = HIGH_ON_IPHONES || !phone || !/iPhone|iPad|Macintosh/.test(navigator.userAgent);
  // The graphics: what is picked in the settings, or else what fits. `own` is where a switch differs from Low or High.
  // The engine reads the last two lines when it starts, and `menu.js` the rest.
  const graphics = window.graphics = {
    phone, high, low: phone, own: {},
    sets: { low: { density: 1, sun: false, bloom: true, aa: false }, high: { density: 2, sun: true, bloom: true, aa: true } },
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
  window.pickedGraphics = Object.entries({ ...(phone && !graphics.low ? { density: 2 } : {}), ...graphics.own })
    .map(([name, value]) => `${name}=${name === "aa" ? (value ? 4 : 1) : Number(value)}`).join("&");
  if (!phone) return;
  // The numbers would cover the whole picture, and once they stand in it the engine doesn't take them away.
  // So it hears that they are off before its first picture.
  const style = document.createElement("style");
  style.textContent = "#overlay { display: none; }";
  document.head.append(style);
  const soon = setInterval(() => {
    if (!window.engine2?.overlay) return;
    clearInterval(soon);
    try { if (JSON.parse(localStorage.getItem("engine2-settings"))?.numbers === false) window.engine2.overlay(false); } catch { /* none */ }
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
