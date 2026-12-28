// Says aloud what somebody of a zone says. The engine sends a line's packets before anybody wants it (`hear`), and
// talk.js says which line is on now (`say`), or that it is over. The packets are bare Opus and are unpacked here by the
// browser. Where it can't do that, or a line has no recording, the line is only text: nothing here ever stops a talk.
// `window.voices.now()` tells what goes on, `window.voices.volume(0 to 1)` sets it.
(() => {
  const RATE = 48_000, FIRST_VOLUME = 0.9;
  /** Unpacked lines that are kept: a minute of them would be 11 MB. */
  const KEEPS = 3;
  /** A line that comes later than this after its text isn't begun any more. */
  const LATE_MS = 2000;

  let volume = FIRST_VOLUME;
  try { volume = JSON.parse(localStorage.getItem("engine2-settings"))?.voices ?? volume; } catch { /* nothing saved */ }
  if (typeof volume !== "number" || !(volume >= 0 && volume <= 1)) volume = FIRST_VOLUME;
  // A tool that drives this page wants no sound, unless it says so and mutes its browser.
  const quiet = navigator.webdriver && !window.wantsVoices, able = "AudioDecoder" in window && "AudioContext" in window;

  // ---- unpacking --------------------------------------------------------------------------------

  /** By name: what came, and the last few of them unpacked, or on the way to it. */
  const packed = new Map(), open = new Map();
  const failed = [];

  /** Millionths of a second in a packet, by its first bytes: RFC 6716, 3.1. */
  function lasts(packet) {
    const kind = packet[0] >> 3, size = kind < 12 ? [10, 20, 40, 60][kind & 3] : kind < 16 ? [10, 20][kind & 1] : [2.5, 5, 10, 20][kind & 3];
    return size * 1000 * ([1, 2, 2][packet[0] & 3] ?? packet[1] & 63);
  }
  async function unpack({ lead, samples, lengths, packets }) {
    const parts = [];
    let wrong = null, at = 0, time = 0;
    const decoder = new AudioDecoder({
      output: (data) => {
        const part = new Float32Array(data.numberOfFrames);
        data.copyTo(part, { planeIndex: 0, format: "f32-planar" });
        data.close();
        parts.push(part);
      },
      error: (e) => { wrong = e; },
    });
    decoder.configure({ codec: "opus", sampleRate: RATE, numberOfChannels: 1 });
    for (const n of lengths) {
      const data = packets.subarray(at, at + n), duration = lasts(data);
      decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: time, duration, data }));
      [at, time] = [at + n, time + duration];
    }
    await decoder.flush();
    if (decoder.state !== "closed") decoder.close();
    if (wrong) throw wrong;
    const whole = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let to = 0;
    for (const p of parts) { whole.set(p, to); to += p.length; }
    // Nobody hears what an encoder needs to begin. A browser that has cut it away already gives fewer samples.
    const all = Math.round(time * RATE / 1e6), from = Math.max(0, lead - (all - whole.length));
    return whole.slice(from, from + samples);
  }
  /** The samples of that line, soon. */
  function opened(name) {
    let line = open.get(name);
    if (!line) {
      line = unpack(packed.get(name));
      line.catch((e) => { failed.push(`${name}: ${e?.message ?? e}`); });
    }
    // The last one asked for goes last.
    open.delete(name);
    open.set(name, line);
    while (open.size > KEEPS) open.delete(open.keys().next().value);
    return line;
  }

  // ---- speaking ---------------------------------------------------------------------------------

  let sound = null, all = null, source = null;
  /** Who calls out now, how often that was heard, and how often `say` was asked: a call that has to wait for its samples isn't begun in a talk. */
  let caller = null, called = 0, turns = 0;
  /** What is said now, since when, and whether it is heard. */
  let line = { name: "", since: 0, began: 0, none: false, waits: false };
  /** How often the net has kept a voice: from the first line of a talk, from a later one, and how often a press waited. */
  const without = { firsts: 0, nexts: 0, waits: 0 };

  /** Browsers let a page sound only after a touch or a key, and a talk begins with one. */
  function wake() {
    if (quiet || !able || !(volume > 0) || document.visibilityState !== "visible") return;
    try {
      if (!sound || sound.state === "closed") {
        sound = new AudioContext({ latencyHint: "interactive", sampleRate: RATE });
        all = sound.createGain();
        all.connect(sound.destination);
      }
      all.gain.value = volume ** 2;
      if (sound.state !== "running") sound.resume().catch(() => {});
    } catch { sound = null; }
  }
  function hush() {
    if (!source) return;
    try { source.stop(); } catch { /* never began */ }
    source.onended = null;
    source.disconnect();
    source = null;
  }
  /** At once, but without a click. */
  function quieten() {
    if (!caller) return;
    const { from, loud } = caller;
    caller = null;
    loud.gain.setTargetAtTime(0, sound.currentTime, 0.06);
    try { from.stop(sound.currentTime + 0.3); } catch { /* never began */ }
  }
  async function begin() {
    const mine = line;
    if (!mine.name || mine.began || !packed.has(mine.name) || !able) return;
    try {
      const samples = await opened(mine.name);
      // Another line is on by now, or it is too late for this one.
      if (mine !== line || mine.began || performance.now() - mine.since > LATE_MS) return;
      mine.began = performance.now();
      if (!sound || !(volume > 0)) return;
      const buffer = sound.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      hush();
      source = Object.assign(sound.createBufferSource(), { buffer });
      source.onended = () => { source = null; };
      source.connect(all);
      source.start();
    } catch { /* it stays text, and `failed` knows */ }
  }

  for (const what of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(what, () => { if (sound || line.name || packed.size) wake(); }, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) sound?.suspend().catch(() => {}); else if (sound) wake(); });

  window.voices = {
    /** From the engine: a line that will be wanted. */
    hear({ voice, lead, samples, lengths, packets }) {
      packed.set(voice, { lead, samples, lengths, packets });
      if (!able) return;
      opened(voice).catch(() => {});
      if (voice !== line.name) return;
      // Whoever got only the text because of the net hears it from the start, however late it is.
      if (line.none) line.since = performance.now();
      void begin();
    },
    /** That line is on now. Nothing: nobody speaks, or what they say has no recording. */
    say(name) {
      hush();
      quieten();
      turns += 1;
      line = { name: name ?? "", since: performance.now(), began: 0, none: false, waits: false };
      if (!name) return;
      wake();
      void begin();
    },
    /** From the engine: somebody calls out, that loud, so far on the right (-1 to 1), and up to that tone. Only once the page may sound. */
    async call({ call, gain, side, tone }) {
      const mine = turns, asked = performance.now();
      const may = () => sound?.state === "running" && volume > 0 && mine === turns && !line.name && !document.hidden;
      if (!may() || !packed.has(call)) return;
      try {
        const samples = await opened(call);
        if (!may() || performance.now() - asked > LATE_MS) return;
        quieten();
        const buffer = sound.createBuffer(1, samples.length, RATE);
        buffer.copyToChannel(samples, 0);
        const from = Object.assign(sound.createBufferSource(), { buffer });
        const dull = Object.assign(sound.createBiquadFilter(), { type: "lowpass" }), aside = sound.createStereoPanner(), loud = sound.createGain();
        dull.frequency.value = tone;
        aside.pan.value = side;
        loud.gain.value = gain;
        from.connect(dull).connect(aside).connect(loud).connect(all);
        const now = { name: call, from, loud };
        from.onended = () => { loud.disconnect(); if (caller === now) caller = null; };
        from.start();
        caller = now;
        called += 1;
      } catch { /* nobody misses it */ }
    },
    /** From talk.js. `none`: the net has kept the voice of the line that is on. `waits`: a press waits for the next. */
    lacks({ none, waits, first }) {
      if (none && !line.none) without[first ? "firsts" : "nexts"] += 1;
      if (waits && !line.waits) without.waits += 1;
      Object.assign(line, { none, waits });
    },
    /** 0 is off. */
    volume(to) {
      if (to === undefined) return volume;
      volume = Math.min(1, Math.max(0, Number(to) || 0));
      if (!(volume > 0)) { hush(); quieten(); }
      if (all) all.gain.value = volume ** 2;
      return volume;
    },
    now: () => ({ able, line: line.name, waited: line.began ? line.began - line.since : null, sounds: !!source, calls: caller?.name ?? "", called, state: sound?.state ?? "none", here: [...packed.keys()], open: [...open.keys()], failed: [...failed], without: { ...without }, volume }),
    /** For tests: the samples as they would be heard. */
    samples: (name) => opened(name),
  };
})();
