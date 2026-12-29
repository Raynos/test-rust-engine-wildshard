// The music of the place where the player is: each zone its own, and one piece for the roads between them.
//
// Comes with the first press, and fetches nothing before everything needed to play is here and sharp. The files lie with the
// world's data and are written by `tools/music/render.ts`: AAC, and each a loop without a seam. One is fetched when
// its zone is near, and at most two play at once: the one that goes and the one that comes. Neither ever lies here unpacked as a whole,
// which would be 24 to 31 MB each: they are unpacked while they play, two seconds at a time, and give the same samples. Only a browser
// that can't do that unpacks them whole, and a computer with `music=0` in the address. Whatever goes wrong here ends in silence, never
// in an error. `window.music.now()` tells what goes on, `window.music.volume(0 to 1)` sets it.
(() => {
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
  /** Samples in a second, in every file. */
  const RATE = 32_000;
  /** Samples in a part, and how many of these it shares with the next one, where they pass over into each other. Both are
   *  whole numbers of samples at 44100 and at 48000 too, or the browser would read each part between other samples than the last. */
  const PART = 2 * RATE, SEAM = 640;
  /** How much of the next part is heard at sample `i` of these; this part has the rest. The last two samples of a part are zero:
   *  at another rate the browser reads on behind the last one, in a straight line through both. */
  const share = (i) => Math.min(1, i / (SEAM - 2));
  const phone = !!window.graphics?.phone;
  /** Seconds that are unpacked before they are heard. The page draws in another thread, so its own hardly ever stops. A computer has
   *  room for more of them, a quarter of a MB each, and then nobody hears it if it does. */
  const AHEAD = phone ? 4 : 8;
  /** `music=0` in the address: a computer unpacks each piece as a whole, as until release 59. */
  const WHOLE = !phone && new URLSearchParams(location.search).get("music")?.match(/^(0|false)$/);

  // A tool that drives this page wants no sound, unless it says so and mutes its browser.
  if (navigator.webdriver && !window.wantsMusic) return;
  const map = window.menuWorld;
  if (!map?.place || !(window.AudioContext && window.OfflineAudioContext)) return;

  let volume = FIRST_VOLUME;
  try { volume = JSON.parse(localStorage.getItem("engine2-settings"))?.music ?? volume; } catch { /* nothing saved */ }
  if (typeof volume !== "number" || !(volume >= 0 && volume <= 1)) volume = FIRST_VOLUME;

  /** Seconds of a piece's loop, or undefined. In the file a quarter of a second more stands before and after it. A zone says it of its own,
   *  `zone.music` in its TypeScript, and the world of the roads. */
  function loop(name) {
    const all = name === "roads" ? map.says("", "music")?.slice(1) : map.says(name, "music"), seconds = Number(all?.[0]);
    return seconds > 0 ? seconds : undefined;
  }

  // ---- where the player is ---------------------------------------------------------------------

  const steps = [];
  let at = null, fast = false;
  let next = null, since = 0;

  /** The piece for this place. `was` is the one that plays: at a border it stays a little longer. */
  function pieceAt({ kind, x, z }, was) {
    if (fast || !loop(kind)) return "roads";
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
  /** A buffer with the whole piece, at the rate that the file has: a second takes a third less memory than at the speakers' 48000.
   *  Or rather an `inParts`, unless the browser can't. */
  async function unpacked(name) {
    const file = await fetched(name);
    if (!WHOLE && window.AudioDecoder) {
      try { return await inParts(file, loop(name)); } catch { /* then as a whole */ }
    }
    try {
      return await new OfflineAudioContext(2, 1, RATE).decodeAudioData(file.slice(0));
    } catch (e) {
      packed.delete(name);
      failed.set(name, performance.now());
      throw e;
    }
  }

  // ---- in parts --------------------------------------------------------------------------------

  /** Samples in one packet of AAC. The first that a decoder gives after a jump is wrong: it lacks the one before. */
  const PACKET = 1024;

  /** Where the packets lie in an `.m4a`, what a decoder has to know, and how many samples stand before the first that counts. */
  function opened(file) {
    const v = new DataView(file), INSIDE = { stsd: 8, mp4a: 28 };
    const box = (...path) => {
      let at = 0, end = v.byteLength;
      for (const tag of path) {
        const word = [...tag].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
        while (at + 8 <= end && v.getUint32(at + 4) !== word) at += Math.max(8, v.getUint32(at));
        if (at + 8 > end) throw new Error(`no ${tag}`);
        end = at + v.getUint32(at);
        at += 8 + (INSIDE[tag] ?? 0);
      }
      return at;
    };
    const table = (...path) => box("moov", "trak", "mdia", "minf", "stbl", ...path);
    if (v.getUint32(box("moov", "trak", "mdia", "mdhd") + 12) !== RATE) throw new Error("another rate");
    const first = v.getInt32(box("moov", "trak", "edts", "elst") + 12);
    // Three descriptions inside each other, each with its kind, its length in one to four bytes, and some fields.
    let at = table("stsd", "mp4a", "esds") + 4, long = 0;
    for (const [kind, fields] of [[3, 3], [4, 13], [5, 0]]) {
      if (v.getUint8(at++) !== kind) throw new Error("another codec");
      do long = v.getUint8(at++); while (long & 128);
      at += fields;
    }
    const description = new Uint8Array(file, at, long);
    const sizes = table("stsz"), runs = table("stsc"), chunks = table("stco"), packets = [];
    for (let c = 0, run = -1; c < v.getUint32(chunks + 4); c++) {
      while (run + 1 < v.getUint32(runs + 4) && v.getUint32(runs + 8 + 12 * (run + 1)) <= c + 1) run++;
      let from = v.getUint32(chunks + 8 + 4 * c);
      for (let n = v.getUint32(runs + 12 + 12 * run); n > 0; n--) {
        const size = v.getUint32(sizes + 12 + 4 * packets.length);
        packets.push(new Uint8Array(file, from, size));
        from += size;
      }
    }
    return { packets, first, config: { codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, description } };
  }

  /** Buffers of parts that were heard, for the next ones. As garbage they would lie there until the browser counts them. */
  let spare = [];
  /** What a decoder gives lies here until it is in its part. A new list for each would be a quarter of a MB of garbage a second. */
  let desk = new Float32Array(PACKET);

  /** A piece that is unpacked while it plays. Comes with its first part unpacked, and fails if this browser can't do that. */
  async function inParts(file, seconds) {
    const { packets, first, config } = opened(file), long = Math.round(seconds * RATE), from = first + EDGE * RATE, sources = new Set();
    let decoder = null, take = null, to = null, began = 0, coming = 1, busy = false, over = false, fails = 0, rests = 0;

    /** Lets a decoder unpack the samples `at` to `at + n` of the file. `put` gets each with its place. */
    async function samples(at, n, put) {
      const last = Math.floor((at + n - 1) / PACKET);
      let came = 0;
      take = (data) => {
        const begins = Math.round(data.timestamp / 1e6 * RATE), a = Math.max(at, begins), b = Math.min(at + n, begins + data.numberOfFrames);
        if (data.sampleRate !== RATE || data.numberOfChannels !== 2) return;
        if (b > a) {
          for (let c = 0; c < 2; c++) {
            if (desk.length < data.numberOfFrames) desk = new Float32Array(data.numberOfFrames);
            const all = desk.subarray(0, data.numberOfFrames);
            data.copyTo(all, { planeIndex: c, format: "f32-planar" });
            put(c, all.subarray(a - begins, b - begins), a - at);
          }
          came += b - a;
        }
      };
      // The browser may take a decoder away that did nothing for a while.
      if (decoder?.state !== "configured") {
        decoder = new AudioDecoder({ output: (data) => { try { take(data); } catch { /* then not all came */ } data.close(); }, error: () => {} });
        decoder.configure(config);
      }
      for (let i = Math.max(0, Math.floor(at / PACKET) - 1); i <= last; i++) {
        decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: i * (PACKET * 1e6 / RATE), data: packets[i] }));
      }
      await decoder.flush();
      if (came !== n) throw new Error("not all came");
    }
    /** The part `k`, from `k * PART` on as if the loop had no end, and `SEAM` more. */
    async function part(k) {
      const buffer = spare.pop() ?? new AudioBuffer({ numberOfChannels: 2, length: PART + SEAM, sampleRate: RATE });
      const sides = [0, 1].map((c) => buffer.getChannelData(c));
      for (let done = 0; done < buffer.length;) {
        const at = (k * PART + done) % long, n = Math.min(buffer.length - done, long - at), already = done;
        try { await samples(from + at, n, (c, data, place) => sides[c].set(data, already + place)); } catch (e) { spare.push(buffer); throw e; }
        done += n;
      }
      for (const side of sides) for (let i = 0; i < SEAM; i++) side[PART + i] *= 1 - share(i);
      return buffer;
    }
    /** Puts a part on the clock. What is over already is left out: after a stop the music goes on where it would be by now. */
    function put(k, buffer) {
      const at = began + k * PART / RATE, now = to.context.currentTime + 0.05;
      const late = k > 0 && now > at ? Math.ceil((now - at) * RATE / SEAM) * SEAM : 0;
      if (late >= PART) return spare.push(buffer);
      if (k > 0) for (let c = 0; c < 2; c++) for (let i = 0, side = buffer.getChannelData(c); i < SEAM; i++) side[late + i] *= share(i);
      const source = to.context.createBufferSource();
      source.buffer = buffer;
      source.connect(to);
      source.start(at + late / RATE, late / RATE);
      sources.add(source);
      source.onended = () => { free(source); };
    }
    function free(source) {
      if (!sources.delete(source)) return;
      const { buffer } = source;
      source.disconnect();
      source.buffer = null;
      spare.push(buffer);
    }

    let begin;
    try { begin = await part(0); } catch (e) { if (decoder?.state !== "closed") decoder?.close(); throw e; }
    return {
      start(when, level) {
        // On a sample of the speakers, as each part after it.
        const { sampleRate } = level.context;
        [began, to] = [Math.round(when * sampleRate) / sampleRate, level];
        put(0, begin);
        begin = null;
        void this.feed();
      },
      /** Unpacks what will be heard soon, and nothing after `until`. */
      async feed(until = Infinity) {
        if (busy || over || !to || performance.now() < rests) return;
        busy = true;
        try {
          for (;;) {
            const now = to.context.currentTime;
            coming = Math.max(coming, Math.floor((now - began) * RATE / PART));
            if (began + coming * PART / RATE >= Math.min(until, now + AHEAD)) break;
            const buffer = await part(coming);
            if (over) break;
            put(coming++, buffer);
            fails = 0;
          }
        } catch {
          // Again with another decoder, but each time later: what a failed one leaves lies there until the browser counts it.
          if (decoder?.state === "configured") decoder.close();
          rests = performance.now() + Math.min(TICK_MS * 2 ** fails++, AGAIN_MS);
        } finally { busy = false; }
      },
      stop() {
        over = true;
        for (const source of [...sources]) {
          try { source.stop(); } catch { /* over by itself */ }
          free(source);
        }
        if (decoder && decoder.state !== "closed") decoder.close();
      },
    };
  }

  // ---- playing ---------------------------------------------------------------------------------

  let sound = null, all = null;
  /** The volume that `all` was told last: some browsers may keep every word that they were told. */
  let told = NaN;
  /** What plays: `{ name, source, level }`, in parts with `parts` for `source`. Two during a change, `[old, new]`. */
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
    if (track.parts) track.parts.stop();
    else {
      try { track.source.stop(); } catch { /* never began */ }
      track.source.disconnect();
      track.source.buffer = null;
    }
    track.level.disconnect();
  }
  /** From what plays to another piece, or to silence. `piece`: see `unpacked`. */
  function change(name, piece) {
    const now = sound.currentTime + 0.02;
    for (const old of playing) old.level.gain.setValueCurveAtTime(wave(false), now, FADE);
    if (piece) {
      const level = sound.createGain();
      level.gain.value = 0;
      level.gain.setValueCurveAtTime(wave(true), now, FADE);
      level.connect(all);
      if (piece.feed) {
        piece.start(now, level);
        playing.push({ name, parts: piece, level });
      } else {
        const source = sound.createBufferSource();
        Object.assign(source, { buffer: piece, loop: true, loopStart: EDGE, loopEnd: EDGE + loop(name) });
        source.connect(level);
        source.start(now, EDGE);
        playing.push({ name, source, level });
      }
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
      if (!fast && loop(near) && !packed.has(near) && may(near)) fetched(near).catch(() => {});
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
      const piece = await unpacked(name);
      if (name === next && mine === sound && volume > 0) change(name, piece);
      else piece.stop?.();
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
          [playing, changed, spare] = [[], 0, []];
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
      // Of a piece that goes, only what is heard until it is gone.
      playing.forEach((track, i) => track.parts?.feed(changed && (i < playing.length - 1 || track.ends) ? changed : undefined));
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
