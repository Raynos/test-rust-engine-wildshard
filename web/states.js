// Everything the player is told in flight about the connection, about a picture that stands still, and about a graphics card that went away: one
// small line at the top, one at a time, the worst first, on a computer and on a phone. It never stops anybody, since the world goes on without a
// server. docs/network.md has the table of all of it. What stops the engine for good is `loading.js`'s to say, on the whole screen.
//
// `judge` decides and knows no page, so that `tools/pages/states.test.ts` can ask it anything. The rest looks four times a second and paints only
// what has changed: a page that changes over the engine's picture makes frames late.
(() => {
  /** Where `web/live.js` writes how the line stands. */
  const CAME = 0, WHY = 7, STATE = 8, TRIES = 9, NEXT = 10, SINCE = 11, CAUSE = 12, LATENCY = 13, SPREAD = 14, CALL = 15;
  const THERE = 2, NO_SERVER = 4, OTHER_RELEASE = 1, FULL = 2, RESTARTS = 3, SENT_AWAY = 4;
  const LOOK_MS = 250;
  /** So long a line may be gone before anybody hears of it, and one that was never there. */
  const SHOW_MS = 1000, NEVER_MS = 10_000;
  /** Back on the page: nothing for so long, and nothing either while the first new try is still under way, up to the second. */
  const QUIET_MS = 5000, FIRST_TRY_MS = 30_000;
  /** From then on it is only a word, without what counts down. */
  const SMALL_MS = 120_000, SAID_MS = 10_000;
  const AGAIN_MS = 2500, BACK_MS = 5000;
  /** Slow: there and back takes longer. Unstable: the last five differ by more. For so long, then said for so long, once in so long. */
  const SLOW_MS = 250, SHAKES_MS = 250, LASTS_MS = 5000, HINT_MS = 5000, HINT_EVERY_MS = 60_000;
  /** A wait shorter than this isn't counted down. */
  const COUNTS_MS = 3000;
  const KEEP = "You can keep playing";
  /** Without a picture: `page.rs` counts, asks for one after 3 s, and loads the page again after the second of these. See `asleep.rs`. */
  const STANDS_S = 5, LOADS_S = 20, CARD_MS = 1000;

  const inSeconds = (ms) => `${Math.max(1, Math.ceil(ms / 1000))}\u00a0s`;
  const forHow = (ms) => (ms < 60_000 ? "" : ms < 3_600_000 ? `${Math.floor(ms / 60_000)}\u00a0min` : `${Math.floor(ms / 3_600_000)}\u00a0h`);
  const memory = () => ({ shown: null, from: 0, good: -Infinity, slow: null, shakes: null, hint: null, hinted: -Infinity, card: null, later: false });

  /** What to say now, or null. `see`: what the page sees, times in ms. `was`: `memory()`, which this keeps. */
  function judge(see, was) {
    const say = (id, tone, title, text = "", more = {}) => ({ id, tone, title, text, aloud: /\d\u00a0s$/.test(text) ? `${title}. Trying again soon.` : undefined, ...more });
    const next = pick();
    if (next?.id !== was.shown?.id) was.from = see.now;
    was.shown = next;
    const age = see.now - was.from;
    if (next && next.small !== undefined && age > next.small) return { ...next, text: next.isDown ? forHow(see.now - see.line.since) : "", keys: next.canTry ? ["now"] : [], isSmall: true };
    return next;

    function pick() {
      if (see.hidden) return null;
      // From the moment it loads itself again until one is back, on both pages.
      if (see.loads === "slept") return say("wakes", "info", "One moment", `Your ${see.isPhone ? "phone" : "browser"} put the game to sleep`, { spins: true });
      if (see.loads) return say("wakes", "info", "One moment", "The game froze", { spins: true });
      if (!see.flies) return null;
      was.card = see.card ? was.card ?? see.now : null;
      if (see.stands >= STANDS_S) {
        if (see.gaveUp) return say("stuck", "bad", "Game froze", "Reloading didn't help", { keys: ["load"] });
        // Beyond that the card is still at work, and gets longer.
        const left = LOADS_S - see.stands;
        return say("stands", "bad", "Game froze", left > 0 ? `Reloading in ${inSeconds(left * 1000)}` : "The graphics card is busy", { keys: ["load"], aloud: "The game froze. The page soon reloads by itself, and you go on where you are." });
      }
      if (was.card !== null && see.now - was.card >= CARD_MS) return say("card", "warn", "Graphics restarting", "One moment", { spins: true });
      if (see.now < see.back + BACK_MS) return say("back", "good", "You're back");
      return line() ?? weak();
    }
    function line() {
      const l = see.line, wasDown = was.shown?.isDown;
      if (!l || l.state === NO_SERVER && !l.why) return null;
      if (l.state === THERE) {
        if (wasDown) was.good = see.now;
        return see.now < was.good + AGAIN_MS ? say("again", "good", "Reconnected") : null;
      }
      was.good = -Infinity;
      const quiet = see.now - see.returned < QUIET_MS || see.now - see.returned < FIRST_TRY_MS && l.tries === 0;
      if (l.why === OTHER_RELEASE) {
        if (see.now - see.returned < QUIET_MS) return null;
        // It is being asked which of the two is the older one.
        if (see.isNewest === undefined) return null;
        // The page is new already: then it is the server that comes later.
        if (see.isNewest) return say("updates", "info", "Server is updating", "Others are back soon", { small: SAID_MS });
        return was.later ? null : say("release", "warn", "New version", "Reload to see others", { keys: ["load", "later"] });
      }
      if (quiet) return null;
      const wait = l.next - see.now, counts = l.state === 3 && wait >= 0 && l.wait >= COUNTS_MS, then = counts ? `Next try in ${inSeconds(wait)}` : null;
      if (l.why === FULL) return say("full", "info", "World is full", then ?? "You play alone", { small: SAID_MS });
      if (see.now - l.since < (l.came ? SHOW_MS : NEVER_MS)) return null;
      const down = { isDown: true, spins: true, small: SMALL_MS, canTry: !see.offline };
      if (see.offline) return say("offline", "warn", "You're offline", KEEP, { ...down, spins: false });
      if (l.cause === SENT_AWAY) return say("away", "warn", "Server refused connection", then ?? "Trying again", down);
      if (l.cause === RESTARTS) return say("restarts", "info", "Server restarting", then ?? "Back in a moment", down);
      if (!l.came) return say("never", "warn", "Can't reach other players", then ?? "Trying again", { ...down, small: SAID_MS });
      return say("down", "warn", "Connection lost", then ?? KEEP, { ...down, keys: counts ? ["now"] : [] });
    }
    function weak() {
      const l = see.line, there = l?.state === THERE && l.latency >= 0 && see.now - see.returned > FIRST_TRY_MS / 3;
      const lasts = (is, name) => { was[name] = is ? was[name] ?? see.now : null; return is && see.now - was[name] >= LASTS_MS; };
      const slow = lasts(there && l.latency > SLOW_MS, "slow"), shakes = lasts(there && l.spread > SHAKES_MS, "shakes");
      if ((slow || shakes) && see.now - was.hinted >= HINT_EVERY_MS) [was.hinted, was.hint] = [see.now, slow ? "slow" : "shakes"];
      if (!there || !(see.now - was.hinted < HINT_MS)) return null;
      return was.hint === "slow" ? say("slow", "warn", "Slow connection", `${l.latency}\u00a0ms`) : say("shakes", "warn", "Unstable connection", "Others may jump");
    }
  }

  // ---- the page --------------------------------------------------------------------------------

  const BACK = "engine2.back", NEWEST = "engine2.newest", PLAYED = "menu-played", was = memory();
  const engine = () => window.engine2, mode = () => window.menu?.mode?.() ?? "gone";
  const keep = (name, what) => { try { what === null ? sessionStorage.removeItem(name) : sessionStorage.setItem(name, what); } catch { /* no storage */ } };
  const kept = (name) => { try { return sessionStorage.getItem(name); } catch { return null; } };
  const isPhone = matchMedia("(hover: none) and (pointer: coarse)").matches;
  const build = () => document.getElementById("version")?.textContent ?? "";
  let returned = -Infinity, place = null, flown = false, back = -Infinity, gaveUp = false, healed = null;
  /** Set by a page that loads itself again because it stood still: why, and when. The next one says so until one flies, but not for ever. */
  const STOOD = "engine2.stood", LOADS_MS = 40_000;
  const loads = () => {
    const [how, at] = (kept(STOOD) ?? "").split(" "), ms = Date.now() - at;
    return how && ms >= 0 && ms < LOADS_MS && !window.loadingScreen?.progress?.().fault ? { how, ms } : null;
  };

  /** The line as `judge` wants it, or null: the engine hasn't begun one. */
  function line() {
    const c = engine()?.line;
    if (!c) return null;
    const at = (which) => Atomics.load(c, which), now = Date.now();
    // The times are whole numbers of 32 bits that begin anew every 50 days. The difference is right all the same.
    const ago = (which) => (now | 0) - at(which) | 0, next = now - ago(NEXT);
    const all = { state: at(STATE), why: at(WHY), tries: at(TRIES), cause: at(CAUSE), came: at(CAME) !== 0, since: now - ago(SINCE), next, latency: at(LATENCY), spread: at(SPREAD) };
    if (waited.next !== at(NEXT)) waited = { next: at(NEXT), wait: next - now };
    return { ...all, wait: waited.wait };
  }
  let waited = { next: null, wait: 0 };

  /** Refused as of another release: is there a newer page than this one, or is the server behind? Whoever loaded the newest page
   *  can't mend it by loading again. Asked once a minute; undefined until the first answer. */
  let isNewest, askedAt = -Infinity;
  function askNewest(now) {
    if (now - askedAt < 60_000) return;
    askedAt = now;
    const own = document.querySelector("meta[name=build]")?.content, before = () => { isNewest ??= kept(NEWEST) === build(); };
    if (!own) return before();
    const made = (address) => fetch(address, { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((text) => /<meta name="build" content="([^"]*)"/.exec(text)?.[1]);
    // Online the address itself is only the first visit's page, and the real one lies beside it: `tools/pages/online.ts`.
    made(location.pathname).then((there) => there ?? made("page.html")).then((there) => (there === undefined ? before() : isNewest = there === own)).catch(before);
  }

  /** Tries the line at once: somebody is back, or the network is. */
  function call() {
    const c = engine()?.line;
    if (c) Atomics.add(c, CALL, 1);
  }
  function cameBack() {
    if (document.hidden) return;
    returned = Date.now();
    call();
  }
  document.addEventListener("visibilitychange", cameBack);
  window.addEventListener("woke", cameBack);                  // `phone.js` says it: the clock has jumped
  // The page's own beginning is no return.
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    keepPlace();                                              // `page.rs` loads a page out of the browser's store again
    cameBack();
  });
  window.addEventListener("online", call);

  /** For a page that loads itself again: the next one goes on from here. `menu.js` reads it. */
  function keepPlace() {
    if (!flown || !place) return;
    const { cell, kind, x, y, z, heading, pitch, way, rides } = place;
    keep(BACK, JSON.stringify({ kind, pose: [0, ...cell, x, y, z, heading, pitch], way, rides, at: Date.now() }));
    keep(PLAYED, kind ?? "");
  }
  async function loadAgain() {
    keep(NEWEST, build());
    keepPlace();
    // What this page has on the graphics card goes first. Whoever draws nothing isn't asked: that may never answer.
    if (!(engine()?.stands?.() > 0)) await Promise.race([engine()?.leave?.(), new Promise((go) => setTimeout(go, 2000))]).catch(() => {});
    location.reload();
  }
  const KEYS = {
    load: { name: "Reload", code: "KeyR", key: "R", go: () => void loadAgain() },
    later: { name: "Later", code: "KeyX", key: "X", go: () => { was.later = true; look(); } },
    now: { name: "Try now", code: "KeyT", key: "T", go: () => { call(); was.from = Math.max(was.from, Date.now() - SMALL_MS + SAID_MS); look(); } },
  };

  const style = document.createElement("style");
  style.textContent = `
    #states {
      --tone: #8fe3ff; position: fixed; z-index: 24; left: 50%; top: var(--say, var(--say-else)); --say-else: max(14px, calc(env(safe-area-inset-top, 0px) + 6px)); transform: translateX(-50%);
      box-sizing: border-box; width: max-content; max-width: var(--wide, min(720px, 100vw - 48px)); min-height: 34px; padding: 6px 14px 6px 12px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; pointer-events: none;
      color: #e6f2f8; background: rgba(6, 10, 18, .88); border: 1px solid rgba(143, 227, 255, .3); border-color: color-mix(in srgb, var(--tone) 55%, transparent);
      box-shadow: inset 0 1px 0 rgba(143, 227, 255, .12), 0 8px 26px rgba(0, 0, 0, .35); font: 12px/1.4 "JetBrains Mono", "SF Mono", ui-monospace, Menlo, Consolas, monospace;
    }
    #states:not([data-shown]) { display: none; }
    #states[data-tone=warn] { --tone: #ffcd73; } #states[data-tone=bad] { --tone: #ff7a6b; } #states[data-tone=good] { --tone: #7ef0b0; }
    #states i { flex: none; box-sizing: border-box; width: 9px; height: 9px; border-radius: 50%; background: var(--tone); }
    #states[data-spins] i { width: 13px; height: 13px; background: none; border: 2px solid var(--tone); border-right-color: transparent; animation: states-turn 1.1s linear infinite; }
    #states b { font: 700 16px/1.2 Rajdhani, Bahnschrift, "DIN Alternate", "Avenir Next Condensed", sans-serif; letter-spacing: .06em; text-transform: uppercase; white-space: nowrap; }
    #states span:empty, #states div:empty { display: none; }
    /* Two buttons stay side by side. */
    #states div { flex: none; display: flex; align-items: center; gap: 10px; }
    #states button {
      min-height: 30px; margin: 0; padding: 3px 12px; font: inherit; color: #e6f2f8; background: rgba(143, 227, 255, .16); border: 1px solid rgba(143, 227, 255, .45); border-radius: 0;
      cursor: pointer; pointer-events: auto; position: relative;
    }
    #states button::after { content: ""; position: absolute; inset: -8px -3px; }
    /* To try again one may press the whole line. */
    #states button[data-what=now] { position: static; } #states button[data-what=now]::after { inset: -6px; } #states[data-small] button[data-what=now]::after { inset: -10px; }
    #states[data-small] button { min-height: 0; padding: 0; border: 0; background: none; text-decoration: underline; text-underline-offset: 3px; }
    #states button:hover { background: rgba(143, 227, 255, .28); }
    #states button:focus-visible { outline: 2px solid #8fe3ff; outline-offset: 2px; }
    #states kbd { margin-left: 8px; padding: 0 5px; border: 1px solid currentColor; font: inherit; font-size: 10.5px; opacity: .7; }
    #states[data-small] { min-height: 26px; padding: 2px 10px; opacity: .85; } #states[data-small] b { font-size: 13px; }
    .states-aloud { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    html:not([data-thumbs]):has(#states[data-shown]) #menu-note { top: calc(var(--say, 14px) + var(--states, 0px) + 10px); }
    html:has(#states[data-shown]) #panels { top: max(72px, calc(var(--say, 14px) + var(--states, 0px) + 10px)); }
    @keyframes states-turn { to { transform: rotate(1turn); } }
    @media (hover: none) { #states kbd { display: none; } }
    @media (max-width: 760px), (max-height: 500px) { #states { padding: 5px 11px 5px 10px; font-size: 11.5px; } #states b { font-size: 14.5px; letter-spacing: .04em; } }
    /* In a smaller window on a computer it would lie on the numbers at the left and on the version at the right: so under both, beside the small map. */
    @media (min-width: 761px) and (max-width: 1400px) and (min-height: 501px) { html:not([data-thumbs]) { --say: 44px; --wide: min(720px, 100vw - 412px); } }
    /* With the long list of numbers and keys at the left there is room between it and the version, in a window wide enough. */
    @media (min-width: 1240px) and (min-height: 501px) { html[data-corner]:not([data-thumbs]) { --say: 14px; --wide: min(720px, 100vw - 924px); } }
    /* Under the buttons and the small map, unless \`touch.js\` knows a better place. */
    @media (max-width: 760px) and (max-aspect-ratio: 1/1) { #states { --say-else: calc(env(safe-area-inset-top, 0px) + 204px); } }
    @media (max-height: 500px) and (min-aspect-ratio: 1/1) { #states { max-width: var(--wide, min(400px, 100vw - 330px)); } }
    @media (prefers-reduced-motion: reduce) { #states[data-spins] i { animation: none; } }`;
  const make = (tag, more = {}) => Object.assign(document.createElement(tag), more);
  const box = make("div", { id: "states" }), dot = make("i"), title = make("b"), text = make("span"), keys = make("div");
  // Two of them, and always there: a region that comes together with its words isn't read out. The one with the countdown isn't read at all.
  const [calm, loud] = [["status", "polite"], ["alert", "assertive"]].map(([role, live]) => {
    const e = make("div", { className: "states-aloud" });
    e.setAttribute("role", role);
    e.setAttribute("aria-live", live);
    return e;
  });
  for (const e of [dot, title, text]) e.setAttribute("aria-hidden", "true");
  box.append(dot, title, text, keys);
  document.head.append(style);
  document.body.append(box, calm, loud);

  let painted = "", id = null, buttons = [];
  function paint(m) {
    const print = m ? JSON.stringify([m.id, m.tone, m.title, m.text, m.isSmall, m.spins, m.keys]) : "";
    if (print === painted) return;
    painted = print;
    if ((m?.id ?? null) !== id) {
      id = m?.id ?? null;
      const words = m ? m.aloud ?? [m.title, m.text].filter(Boolean).join(". ") : "";
      calm.textContent = m?.tone === "bad" ? "" : words;
      loud.textContent = m?.tone === "bad" ? words : "";
    }
    box.toggleAttribute("data-shown", !!m);
    if (m) {
      box.dataset.tone = m.tone;
      box.toggleAttribute("data-small", !!m.isSmall);
      box.toggleAttribute("data-spins", !!m.spins && !m.isSmall);
      title.textContent = m.title;
      text.textContent = m.text;
      const wanted = m.keys ?? [];
      if (wanted.join() !== buttons.map((b) => b.dataset.what).join()) {
        for (const b of buttons) b.remove();
        buttons = wanted.map((what) => {
          const { name, key, go } = KEYS[what], b = make("button", { type: "button", textContent: name });
          b.dataset.what = what;
          b.append(make("kbd", { textContent: key }));
          b.addEventListener("click", (e) => { e.stopPropagation(); go(); });
          // The engine takes the mouse at a press on the picture, and a thumb there steers.
          for (const type of ["pointerdown", "touchstart", "mousedown"]) b.addEventListener(type, (e) => e.stopPropagation());
          return b;
        });
        keys.append(...buttons);
      }
    }
    document.documentElement.style.setProperty("--states", m ? `${Math.ceil(box.getBoundingClientRect().height)}px` : "0px");
  }

  function look() {
    const e = engine();
    let begun = loads();
    if (begun && !flown && e?.canFly?.() && ["flying", "touring", "gone"].includes(mode())) {
      [healed, back] = [{ how: begun.how, seconds: begun.ms / 1000 }, Date.now()];
      keep(STOOD, null);
      begun = null;
    } else if (begun && !flown) return paint(judge({ now: Date.now(), hidden: document.hidden, loads: begun.how, isPhone }, was));
    if (!e?.place) return;
    const now = Date.now(), here = mode(), flies = ["flying", "touring", "map", "paused"].includes(here) || here === "gone" && !!e.canFly?.();
    if (flies && !document.hidden && !e.stands?.()) {
      const at = e.place();
      if (at) {
        const { way, rides } = e.progress();
        [place, flown] = [{ ...at, way, rides }, true];
      }
    }
    if (here === "title") flown = false;
    const l = line();
    if (l?.why === OTHER_RELEASE) askNewest(now);
    const see = { now, flies: flies && flown, loads: begun?.how, isPhone, gaveUp, hidden: document.hidden, returned, back, stands: e.stands?.() ?? 0, card: e.state?.() === "restarting" || !!e.reopens?.(), offline: navigator.onLine === false, isNewest, line: l };
    paint(judge(see, was));
  }
  setInterval(look, LOOK_MS);
  look();

  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !buttons.length || !box.hasAttribute("data-shown") || document.querySelector("#panels .panel")) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")) return;
    const b = buttons.find((b) => KEYS[b.dataset.what].code === e.code);
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    KEYS[b.dataset.what].go();
  }, true);

  const NAMES = { release: "release", updates: "release", full: "full" };
  window.states = {
    judge, memory, call, keepPlace,
    /** `page.rs` calls it before it loads the page again by itself. */
    stood(how) { keepPlace(); if (flown) keep(STOOD, `${how} ${Date.now()}`); look(); },
    /** The same, if that was so twice already. */
    gaveUp() { gaveUp = true; look(); },
    /** Why the page before this one loaded itself again, and the seconds from then until one flew: `{ how, seconds }`, or null. */
    healed: () => healed,
    /** For whoever shows them: `latency` in whole ms or null, and how the line stands. */
    numbers() {
      const l = line(), live = l?.state === THERE;
      return { latency: live && l.latency >= 0 ? l.latency : null, line: !l || l.state === NO_SERVER && !l.why ? "alone" : live ? "live" : NAMES[was.shown?.id] ?? "lost" };
    },
  };
})();
