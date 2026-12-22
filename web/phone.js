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

  // A phone's browser ends a page that takes as much memory as the full size does. Set once, so that what
  // is picked by hand afterwards stays.
  const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia("(pointer: coarse)").matches);
  if (!phone) return;
  try {
    if (localStorage.getItem("engine2.phone")) return;
    localStorage.setItem("engine2.pools", "small");
    // The numbers would cover the whole picture. They can be switched on in the settings.
    const settings = JSON.parse(localStorage.getItem("engine2-settings") ?? "{}");
    localStorage.setItem("engine2-settings", JSON.stringify({ ...settings, numbers: false }));
    localStorage.setItem("engine2.phone", "1");
  } catch { /* no storage: the engine picks a size */ }
})();
