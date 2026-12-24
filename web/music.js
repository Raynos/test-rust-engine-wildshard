// The music of the place where the player is: each zone its own, and one piece for the roads between them.
//
// Comes with the first press, and fetches nothing before everything needed to play is here and sharp. The files lie with the
// world's data and are written by `tools/music/render.ts`: AAC, and each a loop without a seam. One is fetched when
// its zone is near, and at most two are unpacked at once: the one that plays and the one that comes. Whatever goes
// wrong here ends in silence, never in an error. `window.music.now()` tells what goes on, `window.music.volume(0 to 1)` sets it.
(() => {
  /** Seconds of each loop. In the file a quarter of a second more stands before and after it. */
  const LOOPS = {
    // [tools/music/render.ts
    'brasscap': 101.052625,
    'cratefall': 114.2856875,
    'driftwood': 110.76925,
    'glowfen': 120,
    'mossgate': 115.2,
    'nalati': 120,
    'pine-hollow': 112.9411875,
    'roads': 109.0909375,
    'signal-dunes': 118.153875,
    'sky-reach': 91.4285625,
    'village': 115.2,
    // ]
  };
  const EDGE = 0.25;
  const TICK_MS = 250, FADE = 2, QUIET = 0.35, FIRST_VOLUME = 0.7;
  /** A zone's own land ends 250 m from its middle. Its music comes a little inside of that and goes a little outside. */
  const COMES = 244, GOES = 257;
  /** So long somebody has to be at another place before the music follows. */
  const STAYS_MS = 1500;
  /** Whoever crosses zones in seconds hears the road, until slow again. Metres in a second, over the last few. */
  const TRAVELS = 110, ARRIVES = 60, SPEED_MS = 3000;
  /** The picture's last files go first, but no longer than this. */
  const SHARP_MS = 30_000;
  /** After a file that didn't come. */
  const AGAIN_MS = 60_000;
  const CELL = 562.5;

  // A tool that drives this page wants no sound, unless it says so and mutes its browser.
  if (navigator.webdriver && !window.wantsMusic) return;
  const map = window.menuWorld;
  if (!map?.place || !(window.AudioContext && window.OfflineAudioContext)) return;

  let volume = FIRST_VOLUME;
  try { volume = JSON.parse(localStorage.getItem("engine2-settings"))?.music ?? volume; } catch { /* nothing saved */ }
  if (typeof volume !== "number" || !(volume >= 0 && volume <= 1)) volume = FIRST_VOLUME;

  // ---- where the player is ---------------------------------------------------------------------

  const steps = [];
  let at = null, fast = false;
  let next = null, since = 0;

  /** The piece for this place. `was` is the one that plays: at a border it stays a little longer. */
  function pieceAt({ kind, x, z }, was) {
    if (fast || !(kind in LOOPS)) return "roads";
    return Math.max(Math.abs(x), Math.abs(z)) < (was === kind ? GOES : COMES) ? kind : "roads";
  }
  function look(now) {
    at = map.place() ?? at;
    if (!at) return;
    steps.push([now, at.cell[0] * CELL + at.x, at.cell[1] * CELL + at.z]);
    while (now - steps[0][0] > SPEED_MS) steps.shift();
    const [first, last] = [steps[0], steps.at(-1)], secs = (last[0] - first[0]) / 1000;
    const speed = secs > SPEED_MS / 2000 ? Math.hypot(last[1] - first[1], last[2] - first[2]) / secs : 0;
    fast = speed > (fast ? ARRIVES : TRAVELS);
    const piece = pieceAt(at, playing.at(-1)?.name ?? next);
    if (piece !== next) [next, since] = [piece, now];
  }

  // ---- files -----------------------------------------------------------------------------------

  /** What was fetched and waits, packed: the pieces of this place and of the road beside it. */
  const packed = new Map(), failed = new Map();
  const may = (name) => !(performance.now() - failed.get(name) < AGAIN_MS);

  function fetched(name) {
    let file = packed.get(name);
    if (!file) {
      // The page knows its files by what is in them, and says null for one that it doesn't have.
      const path = `data/music-${name}.m4a`, address = window.fileAt ? window.fileAt(path) : `./${path}`;
      file = address ? fetch(address, { priority: "low" }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`)))) : Promise.reject(new Error("no such file"));
      packed.set(name, file);
      file.catch(() => { packed.delete(name); failed.set(name, performance.now()); });
      while (packed.size > 3) packed.delete(packed.keys().next().value);
    }
    return file;
  }
  /** At the rate that the file has: a second takes a third less memory than at the speakers' 48000. */
  async function unpacked(name) {
    const file = await fetched(name);
    try {
      return await new OfflineAudioContext(2, 1, 32_000).decodeAudioData(file.slice(0));
    } catch (e) {
      packed.delete(name);
      failed.set(name, performance.now());
      throw e;
    }
  }

  // ---- playing ---------------------------------------------------------------------------------

  let sound = null, all = null;
  /** The volume that `all` was told last: some browsers may keep every word that they were told. */
  let told = NaN;
  /** What plays: `{ name, source, level }`. Two during a change, `[old, new]`. */
  let playing = [], busy = false, changed = 0;
  let stood = 0, stoodAt = 0;
  /** When one could play first, and whether the music's turn has come. */
  let ready = 0, turn = false;

  const wave = (up) => Float32Array.from({ length: 33 }, (_, i) => Math.sin((Math.PI / 2) * (up ? i : 32 - i) / 32));
  const wanted = () => document.visibilityState === "visible" && volume > 0;

  /** Browsers let a page sound only after a touch or a key. This runs at each of them, and does nothing if all is well. */
  function wake() {
    if (!wanted()) return;
    try {
      if (!sound || sound.state === "closed") {
        // As background music: beside the music of another app, and silent when the phone's switch says so.
        try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* an older Safari */ }
        sound = new AudioContext({ latencyHint: "playback" });
        all = sound.createGain();
        all.gain.value = 0;
        told = 0;
        all.connect(sound.destination);
        playing = [];
        changed = 0;
        sound.addEventListener("statechange", () => { if (sound.state !== "running") setTimeout(wake, TICK_MS); });
      }
      // `interrupted` is Safari's word for a call or a locked screen.
      if (sound.state !== "running") sound.resume().catch(() => {});
    } catch { sound = null; }
  }

  function stop(track) {
    try { track.source.stop(); } catch { /* never began */ }
    track.source.disconnect();
    track.source.buffer = null;
    track.level.disconnect();
  }
  /** From what plays to another piece, or to silence. */
  function change(name, buffer) {
    const now = sound.currentTime + 0.02;
    for (const old of playing) old.level.gain.setValueCurveAtTime(wave(false), now, FADE);
    if (buffer) {
      const source = sound.createBufferSource(), level = sound.createGain();
      Object.assign(source, { buffer, loop: true, loopStart: EDGE, loopEnd: EDGE + LOOPS[name] });
      level.gain.value = 0;
      level.gain.setValueCurveAtTime(wave(true), now, FADE);
      source.connect(level).connect(all);
      source.start(now, EDGE);
      playing.push({ name, source, level });
    }
    changed = now + FADE + 0.05;
    setTimeout(settle, (FADE + 0.2) * 1000);
  }
  /** After a change, lets go of what is silent now. The clock stands still while the page is hidden. */
  function settle() {
    if (!changed || !sound || sound.currentTime < changed) return;
    changed = 0;
    const last = playing.at(-1);
    for (const track of playing) if (track !== last || track.ends) stop(track);
    playing = last && !last.ends ? [last] : [];
  }

  async function follow(now) {
    if (busy || changed || !next || !sound) return;
    const current = playing[0]?.name ?? null;
    if (current === next) {
      // The piece of this cell, and that of the road when its border is close.
      const near = Math.max(Math.abs(at.x), Math.abs(at.z)) > 180 && next !== "roads" ? "roads" : at.kind;
      if (!fast && near in LOOPS && !packed.has(near) && may(near)) fetched(near).catch(() => {});
      return;
    }
    if (current && now - since < STAYS_MS) return;
    if (!may(next)) {
      // This place's file is missing: silence, not the music of another place.
      if (current) { playing[0].ends = true; change(null, null); }
      return;
    }
    busy = true;
    const name = next, mine = sound;
    try {
      const buffer = await unpacked(name);
      if (name === next && mine === sound && volume > 0) change(name, buffer);
    } catch { /* tried again later */ } finally { busy = false; }
  }

  function tick() {
    try {
      const now = performance.now(), mode = document.getElementById("menu")?.dataset.mode;
      settle();
      if (!sound) {
        if (navigator.userActivation?.hasBeenActive) wake();
        return;
      }
      if (!wanted()) {
        if (sound.state === "running") sound.suspend().catch(() => {});
        // Off: nothing stays in memory.
        if (!(volume > 0) && playing.length) {
          playing.forEach(stop);
          [playing, changed] = [[], 0];
          packed.clear();
        }
        return;
      }
      if (sound.state !== "running") return wake();
      // After a call an iPhone may say that it plays while its clock stands still.
      if (sound.currentTime !== stood) [stood, stoodAt] = [sound.currentTime, now];
      else if (now - stoodAt > 3000) {
        stoodAt = now;
        sound.suspend().then(wake, () => {});
        return;
      }
      // The benchmark measures the engine, so nothing else works meanwhile.
      const flies = mode === "flying" || mode === "touring", still = mode === "measuring" || mode === "gone";
      const loud = still ? 0 : volume ** 2 * (flies ? 1 : QUIET);
      // Nobody hears a hundredth, a tenth of a decibel.
      if (loud !== told && !(Math.abs(loud - told) < told / 100)) {
        all.gain.setTargetAtTime(loud, sound.currentTime, 0.3);
        told = loud;
      }
      if (still) return;
      look(now);
      const come = window.loadingScreen?.progress?.();
      if (come?.ready) ready ||= now;
      turn ||= !come || (ready > 0 && (come.sharp !== false || now - ready > SHARP_MS));
      if (turn) void follow(now);
    } catch { /* silence is all that may come of it */ }
  }

  for (const what of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(what, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) tick(); else wake(); });
  window.addEventListener("pageshow", wake);
  setInterval(tick, TICK_MS);
  tick();

  window.music = {
    /** 0 is off. */
    volume(to) {
      if (to === undefined) return volume;
      volume = Math.min(1, Math.max(0, Number(to) || 0));
      wake();
      tick();
      return volume;
    },
    now: () => ({ next, playing: playing.map((t) => t.name), changing: changed > 0, state: sound?.state ?? "none", fast, packed: [...packed.keys()], failed: [...failed.keys()], volume }),
  };
})();
