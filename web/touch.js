// Flying with two thumbs. The left half of the screen is a stick: put a thumb down anywhere and push.
// The right half looks around. Buttons do the rest. The engine only knows keys and a mouse, so all of
// this becomes ordinary key and mouse events. Shown from the first touch on, while the menu is away.
(() => {
  const DEAD = 12, REACH = 52;                 // CSS pixels: no push yet, and the edge of the stick
  const LOOK = 2.6;                            // mouse pixels for each pixel a thumb moves
  const AGAIN_MS = 120;                        // a held speed button steps this often

  const make = (name, className, text = "") => {
    const e = document.createElement(name);
    e.className = className;
    e.textContent = text;
    return e;
  };
  const style = make("style", "");
  style.textContent = `
    #touch { position: fixed; inset: 0; z-index: 10; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    #touch[hidden] { display: none; }
    #touch .stick { position: absolute; width: 124px; height: 124px; margin: -62px 0 0 -62px; border-radius: 50%; border: 2px solid rgba(232,244,250,.45); background: rgba(4,8,14,.28); pointer-events: none; }
    #touch .stick i { position: absolute; left: 50%; top: 50%; width: 52px; height: 52px; margin: -26px 0 0 -26px; border-radius: 50%; background: rgba(143,227,255,.75); }
    #touch .stick.rest { opacity: .55; }
    #touch button { position: absolute; min-width: 52px; height: 52px; padding: 0 10px; border: 1px solid rgba(232,244,250,.4); border-radius: 12px; background: rgba(4,8,14,.5); color: #e8f4fa; font: 600 13px/1 ui-monospace, Menlo, monospace; touch-action: none; -webkit-tap-highlight-color: transparent; }
    body:not([data-map]) #touch .map { display: none; } /* until map.js says that it is there */
    #touch button.on, #touch button.held { background: rgba(143,227,255,.85); color: #04080e; }
  `;
  const layer = make("div", "");
  layer.id = "touch";
  layer.hidden = true;
  const stick = make("div", "stick rest"), knob = make("i", "");
  stick.append(knob);
  layer.append(stick);

  // ---- what the engine hears --------------------------------------------------------------------

  const held = new Set();
  function key(code, down) {
    if (held.has(code) === down) return;
    if (down) held.add(code);
    else held.delete(code);
    document.body.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true, cancelable: true }));
  }
  const tap = (code) => { key(code, true); key(code, false); };
  const rest = [0, 0];
  function look(dx, dy) {
    // Whole numbers only, as from a mouse. What is left over counts next time.
    const by = [dx, dy].map((d, i) => {
      const all = d * LOOK + rest[i], whole = Math.trunc(all);
      rest[i] = all - whole;
      return whole;
    });
    if (!by[0] && !by[1]) return;
    const e = new MouseEvent("mousemove", { bubbles: true, buttons: 1 });
    // Not every browser takes these two when an event is made.
    Object.defineProperties(e, { movementX: { value: by[0] }, movementY: { value: by[1] } });
    document.dispatchEvent(e);
  }
  const speed = (steps) => document.getElementById("view").dispatchEvent(new WheelEvent("wheel", { deltaY: -100 * steps, bubbles: true, cancelable: true }));

  // ---- the stick and looking --------------------------------------------------------------------

  let mover = null, looker = null, from = [0, 0], last = [0, 0];
  function push(dx, dy) {
    const far = Math.hypot(dx, dy), short = far > REACH ? REACH / far : 1;
    knob.style.transform = `translate(${dx * short}px, ${dy * short}px)`;
    const on = far > DEAD, side = far * 0.38;  // eight directions, as with four keys
    key("KeyW", on && dy < -side);
    key("KeyS", on && dy > side);
    key("KeyA", on && dx < -side);
    key("KeyD", on && dx > side);
  }
  function home() {
    mover = null;
    push(0, 0);
    stick.className = "stick rest";
    stick.style.left = "calc(env(safe-area-inset-left, 0px) + 96px)";
    stick.style.top = "calc(100% - env(safe-area-inset-bottom, 0px) - 110px)";
  }
  layer.addEventListener("pointerdown", (e) => {
    if (e.target !== layer) return;
    e.preventDefault();
    try { layer.setPointerCapture(e.pointerId); } catch { /* it ended already */ }
    if (e.clientX < innerWidth / 2 && mover === null) {
      mover = e.pointerId;
      from = [e.clientX, e.clientY];
      stick.className = "stick";
      stick.style.left = `${from[0]}px`;
      stick.style.top = `${from[1]}px`;
    } else if (looker === null) {
      looker = e.pointerId;
      last = [e.clientX, e.clientY];
    }
  });
  layer.addEventListener("pointermove", (e) => {
    if (e.pointerId === mover) push(e.clientX - from[0], e.clientY - from[1]);
    else if (e.pointerId === looker) {
      look(e.clientX - last[0], e.clientY - last[1]);
      last = [e.clientX, e.clientY];
    }
  });
  const up = (e) => {
    if (e.pointerId === mover) home();
    if (e.pointerId === looker) looker = null;
  };
  layer.addEventListener("pointerup", up);
  layer.addEventListener("pointercancel", up);

  // ---- the buttons ------------------------------------------------------------------------------

  const free = [];                             // each lets go of its button
  function button(text, label, place, press, release = () => {}) {
    const b = make("button", "", text);
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.style.cssText = Object.entries(place).map(([side, px]) => `${side}: calc(env(safe-area-inset-${side}, 0px) + ${px}px)`).join(";");
    let down = false;
    const end = () => {
      if (!down) return;
      down = false;
      b.classList.remove("held");
      release(b);
    };
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (down) return;
      down = true;
      b.classList.add("held");
      press(b);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(name, end);
    b.addEventListener("click", (e) => e.preventDefault());
    free.push(end);
    layer.append(b);
    return b;
  }
  const hold = (code) => [() => key(code, true), () => key(code, false)];
  const steps = (by) => {
    let timer = 0;
    return [() => { speed(by); timer = setInterval(speed, AGAIN_MS, by); }, () => clearInterval(timer)];
  };
  // On foot nobody goes up without a jump, and in the air nobody jumps. Held on foot in the air, it is a glide.
  button("UP", "Up, or jump", { right: 14, bottom: 138 }, () => { key("Space", true); key("Up", true); }, () => { key("Space", false); key("Up", false); });
  button("DOWN", "Down", { right: 14, bottom: 78 }, ...hold("KeyQ"));
  button("+", "Faster", { right: 82, bottom: 138 }, ...steps(1));
  button("−", "Slower", { right: 82, bottom: 78 }, ...steps(-1));
  button("NOCLIP", "Fly through things, or not", { right: 14, bottom: 18 }, () => tap("KeyN"));
  button("WALK", "Walk or fly", { right: 92, bottom: 18 }, () => tap("KeyF"));
  button("BOARD", "Onto the hoverboard, or off it", { right: 14, bottom: 198 }, () => tap("KeyB"));
  button("RIDE", "Onto a horse, a camel, a boar, an elk, a boat or a flying ship, or off it", { right: 92, bottom: 198 }, () => tap("KeyH"));
  button("MENU", "Menu", { left: 14, top: 14 }, () => {}, () => tap("Escape"));
  button("WAVE", "Wave to others", { left: 92, top: 14 }, () => tap("KeyV"));
  button("MAP", "Open the map", { left: 14, top: 74 }, () => {}, () => tap("KeyM")).className = "map";

  // What E does here, in the engine's word: to talk to somebody, or to go through a door.
  const use = button("", "What is in front of you", { right: 92, bottom: 258 }, () => tap("KeyE"));
  use.style.display = "none";
  setInterval(() => {
    const word = (!layer.hidden && window.engine2?.place?.()?.offers) || "";
    if (use.dataset.word === word) return;
    use.dataset.word = word;
    use.textContent = word.toUpperCase();
    use.style.display = word ? "" : "none";
  }, 150);

  // ---- when it shows ----------------------------------------------------------------------------

  let touched = matchMedia("(pointer: coarse)").matches;
  function letGo() {
    looker = null;
    home();
    for (const end of free) end();
    for (const code of [...held]) key(code, false);
  }
  function show() {
    const menu = document.getElementById("menu"), loading = document.getElementById("loading");
    const flying = menu ? menu.dataset.mode === "flying" : !loading;
    const hide = !(touched && flying);
    if (hide === layer.hidden) return;
    if (hide) letGo();
    layer.hidden = hide;
  }
  addEventListener("touchstart", () => { touched = true; show(); }, { capture: true, passive: true });
  // Two fingers are two thumbs here, never a zoom of the page.
  for (const name of ["gesturestart", "dblclick"]) layer.addEventListener(name, (e) => e.preventDefault());
  layer.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  layer.addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("blur", letGo);
  document.addEventListener("visibilitychange", () => { if (document.hidden) letGo(); });
  home();
  document.head.append(style);
  document.body.append(layer);
  new MutationObserver(show).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-mode", "hidden"] });
  show();
})();
