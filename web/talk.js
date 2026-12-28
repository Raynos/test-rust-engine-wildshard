// What somebody of a zone says, in a box that looks as the zone wants it. The engine knows who speaks and which line it
// is: it sends `talk` (name, role, "line lines recording answers", each answer behind its number, and the text, each in a
// line of its own, or nothing when it is over) and once for each zone `talk_look`, a name and a value in each line. `talk_voice` says `none`
// when the net has kept the voice of this line, and `waits` while a press waits for the next one. All that is pressed here goes back as
// keys: E is the next line, `Answer0` the first answer, and `Hush` the end. It stands before menu.js, which would take Esc for a pause.
(() => {
  // A look that lacks something has it from here. Lengths are CSS pixels, but for the parts of the screen.
  const PLAIN = {
    font: "system-ui, sans-serif", wide: "720 0.9", foot: "0.05", pad: "18 22 14", round: "8", box: "#10161ef0 #0a0e14f5", shade: "0.4",
    edge: "1 solid #ffffff55", side: "1 solid #ffffff33", plate: "#10161e", plate_edge: "#ffffff55", name: "17 #ffffff", role: "14 #c8d2da",
    text: "18 1.6 24 #ffffff", more: "#ffffff", key: "#222a33 #ffffff66 #ffffff", types: "0 0 0", continue: "Continue", finish: "Finish",
  };
  const make = (name, className, ...children) => {
    const e = document.createElement(name);
    e.className = className;
    e.append(...children);
    return e;
  };
  const style = make("style", "");
  style.textContent = `
    #talk { position: fixed; inset: 0; z-index: 14; pointer-events: none; visibility: hidden; opacity: 0; transition: opacity .2s, visibility 0s linear .2s; background: linear-gradient(transparent 40%, rgba(8,4,3,var(--shade))); font-family: var(--font); }
    #talk.on { visibility: visible; opacity: 1; transition: opacity .2s; }
    #talk .talk { position: absolute; left: 50%; bottom: max(calc(var(--foot) * 100vh), env(safe-area-inset-bottom)); width: min(var(--most) * 1px, var(--part) * 100vw); display: flex; flex-direction: column; transform: translate(-50%, 24px); transition: transform .22s cubic-bezier(.2,.8,.2,1); pointer-events: auto; cursor: pointer; }
    #talk.on .talk { transform: translate(-50%, 0); }
    #talk .plate { align-self: flex-start; display: flex; align-items: baseline; gap: 10px; max-width: calc(100% - 36px); margin: 0 0 -1px 16px; padding: 6px 14px; box-sizing: border-box; border: 1px solid var(--plate-edge); border-bottom: 0; border-radius: 5px 5px 0 0; background: var(--plate); white-space: nowrap; }
    #talk .plate b { font-size: var(--name-size); letter-spacing: .04em; color: var(--name); }
    #talk .plate small { overflow: hidden; text-overflow: ellipsis; font-size: var(--role-size); letter-spacing: .03em; color: var(--role); }
    #talk .box { position: relative; box-sizing: border-box; padding: var(--pad); border-block: var(--edge); border-inline: var(--side); border-radius: var(--round); background: var(--box); box-shadow: 0 10px 32px #0005, inset 0 0 22px #0003; }
    #talk p { margin: 0; min-height: 2.84em; font-size: clamp(var(--least), var(--grows), var(--largest)); line-height: 1.42; color: var(--text); text-wrap: pretty; text-shadow: 0 1px 0 #0008; }
    #talk p i { visibility: hidden; font-style: normal; }
    #talk .more { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; font-size: 16px; font-weight: 700; color: var(--more); }
    #talk .more::after { content: ""; border: 6px solid transparent; border-top: 8px solid; border-bottom: 0; animation: talk-more .9s ease-in-out infinite alternate; }
    #talk kbd { padding: 2px 7px; border: 1px solid var(--key-edge); border-bottom-width: 3px; border-radius: 4px; background: var(--key); color: var(--key-text); font: 700 14px/18px system-ui, sans-serif; }
    #talk .shut { position: absolute; top: 0; right: 0; width: 44px; height: 44px; border: 0; background: none; color: inherit; font: 22px/1 system-ui, sans-serif; color: var(--text); opacity: .75; cursor: pointer; }
    #talk .mute + p { padding-right: 34px; }
    #talk .asks { display: none; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    #talk .asks button { padding: 8px 14px; min-height: 36px; border: 1px solid var(--key-edge); border-radius: 4px; background: var(--key); color: var(--key-text); font: 600 16px/1.3 var(--font); text-align: left; cursor: pointer; }
    #talk .asks button:hover, #talk .asks button:focus-visible { filter: brightness(1.35); }
    @media (pointer: coarse) { #talk .asks button { min-height: 44px; } }
    #talk .mute { position: absolute; top: 42px; right: 12px; display: none; height: 20px; color: var(--text); opacity: .8; }
    #talk.none .mute { display: block; }
    #talk .dots { position: absolute; right: 22px; bottom: 14px; display: none; gap: 6px; padding: 6px 0; }
    #talk.waits .dots { display: flex; }
    #talk .dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--more); animation: talk-dots 1s ease-in-out infinite; }
    #talk .dots i:nth-child(2) { animation-delay: .16s; }
    #talk .dots i:nth-child(3) { animation-delay: .32s; }
    #talk.waits .more, #talk.waits .asks { visibility: hidden !important; }
    @keyframes talk-dots { 0%, 60%, 100% { opacity: .25; } 30% { opacity: 1; } }
    @keyframes talk-more { to { transform: translateY(3px); } }
    /* A phone keeps each layer three times as fine, and two or three times over while something in it changes. So the shade is a low layer that
       never changes, the box with its letters one of its own without a soft edge, and nothing fades, slides or bobs. */
    @media (pointer: coarse) {
      #talk kbd { display: none; }
      #talk, #talk.on { transition: none; }
      #talk { top: auto; height: 30%; background: linear-gradient(transparent, rgba(8,4,3,var(--shade))); }
      #talk .talk, #talk.on .talk { transition: none; transform: translate3d(-50%, 0, 0); }
      #talk .box { box-shadow: none; }
      #talk .more::after { animation: none; }
    }
    @media (prefers-reduced-motion: reduce) { #talk .more::after { animation: none; } #talk .talk { transition: none; } }
  `;
  // A speaker that is crossed out, and three dots.
  const MUTE = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a8 8 0 0 1 0 10M4 3l16 18"/></svg>`;
  const name = make("b", ""), role = make("small", ""), said = make("span", ""), rest = make("i", ""), word = make("span", "");
  const shut = make("button", "shut", "×"), line = make("p", "", said, rest), key = make("kbd", "", "E");
  const asks = make("div", "asks"), more = make("div", "more", key, word);
  const mute = make("span", "mute"), dots = make("div", "dots", make("i", ""), make("i", ""), make("i", ""));
  mute.innerHTML = MUTE;
  mute.setAttribute("role", "img");
  mute.setAttribute("aria-label", "Their voice hasn't loaded yet");
  mute.title = "Their voice hasn't loaded yet";
  shut.type = "button";
  shut.setAttribute("aria-label", "Leave");
  const talk = make("div", "talk", make("div", "plate", name, role), make("div", "box", shut, mute, line, asks, more, dots));
  const root = make("div", "", talk);
  root.id = "talk";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-live", "polite");

  // ---- how it looks -----------------------------------------------------------------------------

  let look = PLAIN;
  function wear(own) {
    look = { ...PLAIN, ...own };
    const part = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, v.split(" ")])), px = (n) => `${n}px`;
    const set = (all) => { for (const [k, v] of Object.entries(all)) root.style.setProperty(`--${k}`, v); };
    const line = ([thick, kind, colour]) => `${thick}px ${kind} ${colour}`;
    const [least, grows, largest, colour] = part.text;
    set({
      font: look.font, most: part.wide[0], part: part.wide[1], foot: look.foot, shade: look.shade, round: px(look.round),
      pad: `${px(part.pad[0])} ${px(part.pad[1])} ${px(part.pad[2])}`, box: `linear-gradient(${part.box[0]}, ${part.box.at(-1)})`,
      edge: line(part.edge), side: line(part.side), plate: look.plate, "plate-edge": look.plate_edge,
      name: part.name[1], "name-size": px(part.name[0]), role: part.role[1], "role-size": px(part.role[0]),
      least: px(least), grows: `${grows}vw`, largest: px(largest), text: colour, more: look.more,
      key: part.key[0], "key-edge": part.key[1], "key-text": part.key[2],
    });
  }
  wear({});

  // ---- letter by letter -------------------------------------------------------------------------

  let text = "", shown = 0, timer = 0;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  function paint() {
    said.textContent = text.slice(0, shown);
    rest.textContent = text.slice(shown);
    // They have their room from the start, so that nothing jumps when they come.
    asks.style.visibility = shown < text.length ? "hidden" : "";
  }
  function type() {
    const [letter, comma, stop] = look.types.split(" ").map(Number);
    if (!letter || still.matches) shown = text.length;
    paint();
    if (shown >= text.length) return;
    const last = text[shown - 1] ?? "";
    timer = setTimeout(() => { shown += 1; type(); }, /[.!?]/.test(last) ? stop : /[,;:—]/.test(last) ? comma : letter);
  }
  /** All of the line at once. False: it was there. */
  function hurry() {
    if (shown >= text.length) return false;
    clearTimeout(timer);
    shown = text.length;
    paint();
    return true;
  }

  // ---- what is pressed --------------------------------------------------------------------------

  // The numbers of the answers, as the engine counts them.
  let open = false, answers = [], first = false;
  function press(code) {
    for (const kind of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(kind, { code, bubbles: true, cancelable: true }));
  }
  // A question waits for one of its answers.
  const goOn = () => { if (!hurry() && !answers.length) press("KeyE"); };
  const reply = (n) => { if (!hurry() && answers[n] !== undefined) press(`Answer${answers[n]}`); };
  addEventListener("keydown", (e) => {
    if (!open || e.metaKey || e.ctrlKey || e.altKey) return;
    const number = answers.length ? Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0) : 0;
    // Whoever goes through the answers with Tab gives the one that has the focus.
    if (e.code === "Enter" && asks.contains(e.target)) return;
    const next = e.code === "KeyE" || e.code === "Enter";
    if (e.code === "Escape" || number || (next && (e.repeat || e.code === "Enter" || answers.length || shown < text.length))) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (number) reply(number - 1);
      else if (next) goOn();
      else press("Hush");
    }
  }, { capture: true });
  // The Esc that gives the mouse back never comes as a key. It ends the talk, and isn't a pause.
  document.addEventListener("pointerlockchange", (e) => {
    if (!open || document.pointerLockElement) return;
    e.stopImmediatePropagation();
    press("Hush");
  });
  // A mouse that is captured has no place, so it goes on wherever it is.
  document.addEventListener("mousedown", () => { if (open && document.pointerLockElement) goOn(); });
  talk.addEventListener("click", goOn);
  shut.addEventListener("click", (e) => {
    e.stopPropagation();
    press("Hush");
  });

  /** From the engine. */
  function hear(kind, news) {
    if (kind === "talk_look") {
      wear(Object.fromEntries(news.split("\n").filter(Boolean).map((l) => l.split("\t"))));
      return;
    }
    if (kind === "talk_voice") {
      const now = news.split(" "), [none, waits] = [now.includes("none"), now.includes("waits")];
      root.classList.toggle("none", none);
      root.classList.toggle("waits", waits);
      window.voices?.lacks({ none, waits, first });
      return;
    }
    root.classList.remove("none", "waits");
    open = news !== "";
    root.classList.toggle("on", open);
    clearTimeout(timer);
    if (!open) return void window.voices?.say();
    const [who, does, at, ...words] = news.split("\n"), [now, many, recording, choices] = at.split(" ");
    first = now === "1";
    const given = words.splice(0, Number(choices ?? 0)).map((l) => l.split(/ (.*)/s));
    answers = given.map(([n]) => n);
    asks.replaceChildren(...given.map(([, says], n) => {
      const b = make("button", "", `${n + 1}. ${says}`);
      b.type = "button";
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        reply(n);
      });
      return b;
    }));
    asks.style.display = given.length ? "flex" : "";
    more.style.display = given.length ? "none" : "";
    window.voices?.say(recording);
    name.textContent = who;
    role.textContent = does;
    name.parentElement.style.display = who ? "" : "none";
    word.textContent = now === many ? look.finish : look.continue;
    [text, shown] = [words.join("\n"), 0];
    type();
  }
  document.head.append(style);
  document.body.append(root);
  window.talking = { hear, isOpen: () => open };
})();
