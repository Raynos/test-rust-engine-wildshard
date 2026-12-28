// Playing with two thumbs. At the lower left is a stick: it stays where it is, a touch anywhere round it takes it, and how far it
// is pushed is how fast one goes. All the rest of the picture looks around. At the lower right stand at most three buttons, those of
// what one does just now: on foot, in the air, on a mount or in the water. Everything else is in the menu. There from the first
// touch on, while the menu is away; a computer with a mouse sees nothing of it.
//
// Under the small map is one line, `#fps`, and below that the place for messages, two short lines at most: `--say` is its upper edge and
// `--wide` its width. What is said of the connection stands there as `#states`, all else as `#hud-say`: write it there, and empty it
// again. The connection goes first. Nothing else ever lies on them; the engine's own lines stand below.
// Over the stick is room for two small signs, one above the other, for a chat and a microphone.
//
// While somebody plays, this also keeps away what a browser does with fingers: zoom, magnifying glass, marked words, menus.
(() => {
  const DEAD = 8, REACH = 52;                  // CSS pixels: no push yet, and the rim of the stick
  const OVER = 1.6;                            // rims from the middle: fastest
  const LEFT = 0.45, ROUND = 150;              // the stick's part of the width, and how far above its middle a touch still takes it
  const MEANT = 24;                            // so far a thumb has to move before over the rim is meant: it may have landed there
  const RUNS = [0.72, 0.86];                   // rims at which a run ends and begins
  const LOOK = 2.6;                            // mouse pixels for each pixel a thumb moves
  const LOOKS_MS = 100;                        // so often it looks what one does
  const DEAF_MS = 300;                         // a button that has just become another one: that press was for the old one
  /** What the rim gives in flight, of the most that is possible at that height: 100 m/s near the ground. Over it, all. */
  const PACE = { slow: 0.12, usual: 0.35, fast: 0.7 };
  /** Up and down begin gently and are as fast as the rim after so long. */
  const RISES_MS = 700;

  const page = document.documentElement;
  const make = (name, className, text = "") => {
    const e = document.createElement(name);
    e.className = className;
    e.textContent = text;
    return e;
  };
  const style = make("style", "");
  style.textContent = `
    html[data-playing], html[data-playing] body { touch-action: none; }
    html[data-playing] * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
    html[data-playing] img { -webkit-user-drag: none; }
    html[data-zoomed], html[data-zoomed] * { touch-action: manipulation !important; }
    html[data-zoomed][data-playing], html[data-zoomed][data-playing] * { touch-action: pinch-zoom !important; }
    #zoomed { position: fixed; z-index: 40; padding: 8px 14px; border-radius: 4px; background: rgba(6, 14, 22, .88); color: #e6f2f8; font: 14px/1.3 ui-monospace, Menlo, monospace; white-space: nowrap; pointer-events: none; }
    html:not([data-zoomed]) #zoomed { display: none; }
    #touch {
      --right: max(18px, env(safe-area-inset-right, 0px)); --left: max(18px, env(safe-area-inset-left, 0px)); --low: max(22px, calc(env(safe-area-inset-bottom, 0px) + 8px));
      position: fixed; inset: 0; z-index: 10; touch-action: none; color: #f2fbff; font: 700 15px/1 Rajdhani, Bahnschrift, "DIN Alternate", "Avenir Next Condensed", sans-serif; letter-spacing: .06em;
    }
    #touch[hidden], #touch button[hidden] { display: none; }
    /* Each has a small layer of its own, and #touch none: a phone would paint the whole screen anew, two or three times over, whenever one
       of them changes. So nothing may be painted by #touch itself. */
    #touch .stick, #touch button { will-change: transform; }
    #touch .stick { position: absolute; left: calc(var(--left) + 6px); bottom: calc(var(--low) + 6px); box-sizing: border-box; width: ${REACH * 2 + 8}px; height: ${REACH * 2 + 8}px; border-radius: 50%; border: 2px solid rgba(232, 244, 250, .5); background: rgba(6, 14, 22, .22); pointer-events: none; }
    #touch .stick i { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; background: rgba(232, 244, 250, .6); }
    #touch .stick.fast { border-color: #8fe3ff; }
    #touch .stick.fast i { background: rgba(143, 227, 255, .85); }
    #touch .stick.rest { opacity: .6; background: none; box-shadow: 0 0 0 1.5px rgba(6, 14, 22, .4); }
    #touch .stick.rest i { background: rgba(232, 244, 250, .35); }
    #touch button {
      position: absolute; box-sizing: border-box; padding: 0; width: 56px; height: 56px; border: 1.5px solid rgba(232, 244, 250, .5); border-radius: 50%; background: rgba(6, 14, 22, .5);
      color: inherit; font: inherit; letter-spacing: inherit; text-shadow: 0 1px 3px rgba(3, 8, 15, .8); touch-action: none;
    }
    #touch button.held { background: rgba(143, 227, 255, .85); border-color: #8fe3ff; color: #06101a; text-shadow: none; }
    #touch .menu { left: calc(var(--left) - 4px); top: max(14px, calc(env(safe-area-inset-top, 0px) + 6px)); width: 48px; height: 48px; }
    #touch .menu::before { content: ""; position: absolute; left: 14px; right: 14px; top: 15px; height: 2px; background: currentColor; box-shadow: 0 6.5px 0 currentColor, 0 13px 0 currentColor; }
    /* The large one under the thumb, one over it, a small one beside it, and room for what somebody near offers. */
    #touch .main, #touch .over { right: var(--right); bottom: var(--low); width: 76px; height: 76px; font-size: 18px; }
    #touch .over { bottom: calc(var(--low) + 88px); }
    #touch .over.small { right: calc(var(--right) + 10px); width: 56px; height: 56px; font-size: 15px; }
    #touch .side { right: calc(var(--right) + 90px); bottom: calc(var(--low) + 2px); }
    #touch .near { right: calc(var(--right) + 82px); bottom: calc(var(--low) + 76px); border-color: #ffcd73; color: #ffe6b8; }
    #touch .long { font-size: 13px; letter-spacing: .03em; }
    /* What is said while one plays: under the map, over the head of whoever plays, or lying down between the menu's button and the map. */
    #hud-say, html[data-thumbs][data-playing] :is(#waits, #note, #menu-note) {
      position: fixed; left: 50% !important; top: var(--say) !important; bottom: auto !important; transform: translateX(-50%) !important; box-sizing: border-box; width: max-content !important; max-width: var(--wide) !important;
      padding: 0 !important; border: solid transparent; border-width: 6px var(--beside, 12px); border-radius: 4px !important; background: rgba(6, 14, 22, .78) border-box !important; color: #e6f2f8 !important; font: var(--letters, 13px)/1.35 ui-monospace, Menlo, monospace !important; text-align: center; text-wrap: balance; pointer-events: none;
    }
    #hud-say { z-index: 12; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
    #hud-say:empty, html:not([data-thumbs][data-playing]) #hud-say, html:has(#states[data-shown]) #hud-say { display: none; }
    html[data-thumbs]:has(#hud-say:not(:empty)) { --under: 54px; }
    html[data-thumbs]:has(#states[data-shown]) { --under: calc(var(--states, 46px) + 8px); }
    html[data-thumbs][data-playing] :is(#waits, #note, #menu-note) { margin-top: var(--under, 0px); }
    html[data-thumbs][data-playing]:has(#waits) :is(#note, #menu-note) { margin-top: calc(var(--under, 0px) + 54px); }
    html[data-thumbs][data-playing]:has(#note) #menu-note { display: none; }
    html[data-thumbs] { --say: calc(max(14px, env(safe-area-inset-top, 0px) + 6px) + var(--round, 108px) + 38px); --wide: min(360px, 100vw - 48px); }
    @media (max-width: 360px) { html[data-thumbs] { --wide: calc(100vw - 28px); --letters: 12px; --beside: 7px; } }
    @media (max-height: 500px) and (min-aspect-ratio: 1/1) { html[data-thumbs] { --say: 16px; --wide: min(400px, 100vw - 330px); } }
    html[data-thumbs][data-playing] :is(#version, #overlay) { display: none !important; }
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

  // ---- what one does just now ---------------------------------------------------------------------

  /** `foot`, `air`, `swim`, or on a mount what it can do: `jumps`, `rises` or `goes`. */
  let doing = "", seen = "";
  const doingAt = (at) => (at.mount || at.riding ? at.rides || "jumps" : !at.walking ? "air" : at.swims ? "swim" : "foot");

  // ---- the stick --------------------------------------------------------------------------------

  let mover = null, looker = null, landed = [0, 0], last = [0, 0], thumb = [0, 0], meant = false, runs = false, pace = PACE.usual;
  /** The stick's way to the right and ahead, and what the two buttons want. */
  let way = [0, 0], rises = 0, since = 0;
  function send() {
    const fast = Math.hypot(...way), gentle = Math.min(1, (performance.now() - since) / RISES_MS);
    const up = doing === "air" ? rises * Math.max(pace * (0.3 + 0.7 * gentle), fast) : rises;
    window.engine2?.push?.(way[0], way[1], up);
  }
  function push() {
    const [dx, dy] = thumb, far = Math.hypot(dx, dy), rims = far / REACH, on = far > DEAD, part = (to) => Math.min(1, (far - DEAD) / (REACH * to - DEAD));
    const short = rims > 1 ? 1 / rims : 1;
    knob.style.transform = `translate(${dx * short}px, ${dy * short}px)`;
    let much = 0;
    if (!on) runs = false;
    else if (doing === "air") {
      runs = meant && rims > 1.05;
      much = rims <= 1 || !meant ? part(1) ** 1.5 * pace : pace + (1 - pace) * Math.min(1, (rims - 1) / (OVER - 1));
    } else {
      runs = rims > RUNS[runs ? 0 : 1];
      much = runs ? 1 : part(RUNS[1]);
    }
    way = on ? [dx / far * much, -dy / far * much] : [0, 0];
    stick.classList.toggle("fast", runs);
    key("ShiftLeft", runs && doing !== "air");
    send();
  }
  function home() {
    mover = null;
    thumb = [0, 0];
    push();
    stick.className = "stick rest";
  }
  const middle = () => { const r = stick.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  let centre = [0, 0];
  layer.addEventListener("pointerdown", (e) => {
    if (e.target !== layer) return;
    e.preventDefault();
    try { layer.setPointerCapture(e.pointerId); } catch { /* it ended already */ }
    if (mover === null) centre = middle();
    if (mover === null && e.clientX < innerWidth * LEFT && e.clientY > centre[1] - ROUND) {
      mover = e.pointerId;
      landed = [e.clientX, e.clientY];
      meant = false;
      stick.className = "stick";
      thumb = [e.clientX - centre[0], e.clientY - centre[1]];
      push();
    } else if (looker === null) {
      looker = e.pointerId;
      last = [e.clientX, e.clientY];
    }
  });
  layer.addEventListener("pointermove", (e) => {
    if (e.pointerId === mover) {
      thumb = [e.clientX - centre[0], e.clientY - centre[1]];
      meant ||= Math.hypot(e.clientX - landed[0], e.clientY - landed[1]) > MEANT;
      push();
    } else if (e.pointerId === looker) {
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
  /** A place for a button. `be` says what it is from now on: a word, what that means, and what it does. */
  function button(className) {
    const b = make("button", className);
    b.type = "button";
    let down = false, now = null, changed = -DEAF_MS;
    const end = () => {
      if (!down) return;
      down = false;
      b.classList.remove("held");
      now?.release?.();
    };
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (down || !now || performance.now() - changed < DEAF_MS) return;
      down = true;
      b.classList.add("held");
      now.press?.();
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(name, end);
    b.addEventListener("click", (e) => {
      e.preventDefault();
      // Without a finger: a screen reader, or a switch.
      if (e.detail || down || !now) return;
      now.press?.();
      now.release?.();
    });
    free.push(end);
    layer.append(b);
    return (next) => {
      if (next?.word === now?.word && next?.does === now?.does) return;
      end();
      if (now && next) changed = performance.now();
      now = next;
      b.hidden = !next;
      if (!next) return;
      b.textContent = next.word;
      b.dataset.does = next.does;
      b.setAttribute("aria-label", next.label);
      b.classList.toggle("small", !!next.small);
      b.classList.toggle("long", next.word.length > 4 && !["main"].includes(className));
      if (next.word.includes(" ")) b.replaceChildren(...next.word.split(" ").map((w) => { const line = make("span", "", w); line.style.display = "block"; return line; }));
    };
  }
  /** Once more a moment later: by then the engine has done it, and other buttons are due. */
  const soon = () => { for (const ms of [60, 160]) setTimeout(see, ms, true); };
  const press = (word, does, label, code, more) => ({ word, does, label, press: () => { tap(code); soon(); }, ...more });
  let climbs = 0;
  const lift = (by) => () => {
    [rises, since] = [by, performance.now()];
    if (by > 0 && doing !== "air") key("Space", true);         // out of the water, and off what one rides
    clearInterval(climbs);
    if (by) climbs = setInterval(send, 50);
    else key("Space", false);
    send();
  };
  const UP = { word: "UP", does: "up", label: "Up", press: lift(1), release: lift(0) }, DOWN = { word: "DOWN", does: "down", label: "Down", press: lift(-1), release: lift(0) };
  // Held in the air it is a glide.
  const JUMP = { word: "JUMP", does: "jump", label: "Jump. Hold it in the air to glide", press: () => key("Space", true), release: () => key("Space", false) };
  const FLY = press("FLY", "fly", "Fly", "KeyF", { small: true }), LAND = press("LAND", "land", "Land and walk", "KeyF");
  const RIDE = press("RIDE", "ride", "Onto this zone's own mount", "KeyH"), BOARD = press("BOARD", "board", "Onto the hoverboard", "KeyB");
  const OFF = press("GET OFF", "off", "Get off", "KeyH"), OFF_BOARD = press("GET OFF", "off-board", "Get off", "KeyB");

  button("menu")({ word: "", does: "menu", label: "Menu", release: () => tap("Escape") });
  const over = button("over"), main = button("main"), side = button("side"), near = button("near");
  for (const none of [over, main, side, near]) none(null);
  for (const b of layer.querySelectorAll("button:not(.menu)")) b.hidden = true;

  function show(at) {
    const flies = ["air", "swim", "rises"].includes(doing);
    main(flies ? DOWN : doing === "foot" || doing === "jumps" ? JUMP : null);
    over(flies ? UP : doing === "foot" ? FLY : null);
    // What is in front of one, in the engine's word: to talk to somebody, or a door. It has its own place and takes RIDE's turn, so
    // there are never more than three.
    const word = at.offers ? at.offers.toUpperCase() : "";
    near(word ? press(word, "use", at.offers, "KeyE") : null);
    // Where a zone has no mount for this place, the hoverboard is there, but not under water. Until it is known: the mount.
    const comes = at.steed !== "" ? RIDE : at.swims === 2 ? null : BOARD;
    side(word ? null : doing === "air" ? LAND : doing === "foot" || doing === "swim" ? comes : at.mount > 1 ? OFF : OFF_BOARD);
  }
  /** Looks what one does. Something new has to be so twice, or somebody who stands in the shallows would see the buttons flicker. */
  function see(now = false) {
    const at = !layer.hidden && window.engine2?.place?.();
    if (!at) return;
    const next = doingAt(at), sure = now || !doing || next === seen;
    seen = next;
    if (next !== doing) {
      if (!sure) return;
      doing = next;
      layer.dataset.doing = doing;
      push();
    }
    show(at);
  }
  setInterval(see, LOOKS_MS);

  // ---- what the browser would do ------------------------------------------------------------------

  const glass = matchMedia("(pointer: coarse)").matches;
  let touched = glass;

  /** What a finger may still do there: buttons of the page itself, links and fields. */
  const ITS_OWN = "#panels, #map button, #menu, #menu-report, #loading, a[href], input, select, textarea";
  const zoomed = () => (visualViewport?.scale ?? 1) > 1.005;
  /** Since the first finger came down: whether there were ever two, and whether they may zoom. That they may only where the picture is
   *  zoomed already, and then until all are up: Safari goes back to exactly 1 by the fingers and by nothing else, no viewport line does it. */
  let two = false, out = false;
  /** Whether two meant one thing together. Not so where one is on #touch: whoever walks or looks around with one thumb goes through a talk
   *  with the other, or presses a button of the connection's line. */
  let pair = false;
  addEventListener("touchstart", (e) => {
    if (e.touches?.length === e.changedTouches?.length) two = out = pair = false;
    two ||= e.touches?.length > 1;
    out ||= zoomed();
    pair ||= two && (out || [...e.touches].filter((t) => !t.target.closest?.("#touch")).length > 1);
  }, { capture: true, passive: true });
  for (const name of ["touchend", "touchcancel"]) addEventListener(name, (e) => { if (!e.touches?.length) out = false; }, { passive: true });
  const refuse = (e) => {
    if (e.touches?.length > 1 && out) return;
    if (e.cancelable && !e.target.closest?.(ITS_OWN)) e.preventDefault();
  };
  /** Two fingers apart, in the menu as in the game. These come from Safari only, also when `touch-action` says no. */
  const pinches = (e) => { if (touched && !out && !zoomed()) e.preventDefault(); };
  for (const name of ["gesturestart", "gesturechange"]) addEventListener(name, pinches, { capture: true, passive: false });
  /** While it is zoomed, `touch-action` lets two fingers through everywhere, and a line says what to do, in the middle of what is seen. */
  const wayOut = make("div", "", "Pinch to zoom out");
  wayOut.id = "zoomed";
  wayOut.setAttribute("role", "status");
  function seesZoom() {
    const on = touched && zoomed(), v = visualViewport;
    if (on !== "zoomed" in page.dataset) page.toggleAttribute("data-zoomed", on);
    if (on) Object.assign(wayOut.style, { left: `${v.offsetLeft + v.width / 2}px`, top: `${v.offsetTop + v.height * 0.3}px`, transform: `translate(-50%, -50%) scale(${1 / v.scale})` });
  }
  for (const name of ["resize", "scroll"]) window.visualViewport?.addEventListener(name, seesZoom);
  // Safari shows its magnifying glass and zooms at two taps unless the touch itself is refused; the pointer events above come all the
  // same. A refused touch gives no click, so the small map, the line under it, what somebody says
  // and the buttons in the connection's line hear of it here.
  const tapped = (e) => {
    refuse(e);
    const its = e.target.closest?.("#minimap, #fps, #talk button, #talk .talk, #states button"), [touch] = e.changedTouches;
    if (its?.closest("#talk, #states") ? pair : two) return;
    if (its?.contains(document.elementFromPoint(touch.clientX, touch.clientY))) its.click();
  };
  const GUARDS = [["touchstart", refuse], ["touchmove", refuse], ["touchend", tapped], ["dblclick", refuse], ["contextmenu", refuse], ["selectstart", refuse], ["dragstart", refuse]];
  /** Only while somebody plays: they would make the menu slow to scroll. */
  function guard(on) {
    if (on === "playing" in page.dataset) return;
    page.toggleAttribute("data-playing", on);
    for (const [name, what] of GUARDS) window[on ? "addEventListener" : "removeEventListener"](name, what, { capture: true, passive: false });
    if (!on) return;
    getSelection()?.removeAllRanges();
    if (zoomed()) visualViewport.resetScale?.();
  }

  /** A swipe from the left edge, or Android's back, stays in the world while somebody plays: it lands on an entry of this same page, and
   *  that is laid anew. In the menu it leads away as always. */
  const HELD = "engine2.held";
  let holds = false;
  function holdBack() {
    if (holds) return;
    holds = true;
    if (!history.state?.[HELD]) history.pushState({ ...history.state, [HELD]: true }, "");
  }
  addEventListener("popstate", () => {
    if (!holds) return;
    holds = false;
    if ("playing" in page.dataset) holdBack();
    else history.back();
  });

  // ---- when it shows ----------------------------------------------------------------------------

  function letGo() {
    looker = null;
    for (const end of free) end();
    home();
    for (const code of [...held]) key(code, false);
  }
  function appear() {
    const menu = document.getElementById("menu"), loading = document.getElementById("loading"), mode = menu ? menu.dataset.mode : loading ? "title" : "flying";
    const plays = touched && ["flying", "touring", "measuring", "map", "arriving"].includes(mode), hide = !(touched && mode === "flying");
    page.toggleAttribute("data-thumbs", touched);
    seesZoom();
    guard(plays);
    window.keepAwake?.("touch", plays);                    // in a long flight nobody touches the screen
    if (plays) holdBack();
    if (hide === layer.hidden) return;
    if (hide) letGo();
    layer.hidden = hide;
    if (hide) return;
    try { pace = PACE[JSON.parse(localStorage.getItem("engine2-settings"))?.flies] ?? PACE.usual; } catch { /* no storage */ }
    see(true);
  }
  addEventListener("touchstart", () => { if (!touched) { touched = true; appear(); } }, { capture: true, passive: true });
  // A computer can have both. Whoever takes its mouse again has a computer.
  if (!glass) addEventListener("pointermove", (e) => { if (touched && e.pointerType === "mouse") { touched = false; appear(); } }, { capture: true, passive: true });
  addEventListener("blur", letGo);
  document.addEventListener("visibilitychange", () => { if (document.hidden) letGo(); appear(); });
  document.head.append(style);
  const say = make("div", "");
  say.id = "hud-say";
  say.setAttribute("role", "status");
  document.body.append(layer, say, wayOut);
  home();
  new MutationObserver(appear).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-mode", "hidden"] });
  appear();
})();
