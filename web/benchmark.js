// One minute that says how well a computer runs this world, with nothing but the page itself, and a calm tour.
// The menu (menu.js) starts both and shows the report. Owner: tools/flight.
"use strict";
window.benchmark = (() => {
  const CELL = 562.5, VERSION = 1;
  /** The flight never changes, or two reports couldn't be compared: tools/flight/scenarios/bench.json is the same. */
  const LEGS = [["8 m", 0, 18], ["60 m", 21, 39], ["400 m", 42, 60]];
  const HEIGHTS = [8, 60, 400], SPEEDS = [30, 70, 110], PITCHES = [-0.02, -0.12, -0.3];
  /** Pictures so close to a leg's ends don't count: the menu writes its line between the legs. */
  const EDGE = 0.4;
  let stopping = null;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (x, n = 0) => +x.toFixed(n);
  const pose = (t, x, y, z, yaw, pitch) => {
    const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
    return [round(t, 3), cx, cz, round(x - cx * CELL, 3), round(y, 3), round(z - cz * CELL, 3), round(yaw, 5), round(pitch, 5)];
  };

  function flight() {
    const poses = [];
    let z = 2385;
    for (let i = 0; i <= 600; i++) {
      const t = i / 10, leg = Math.min(2, Math.floor(t / 21)), k = Math.min(1, Math.max(0, (t - leg * 21 - 18) / 3)), s = k * k * (3 - 2 * k);
      const mix = (a) => a[leg] + (a[Math.min(2, leg + 1)] - a[leg]) * s;
      if (i) z -= mix(SPEEDS) / 10;
      poses.push(pose(t, CELL / 2, mix(HEIGHTS), z, 0.5 * Math.sin(0.7 * t), mix(PITCHES)));
    }
    return { name: "bench", laps: 1, lapSeconds: 60, poses };
  }

  // ---- numbers -----------------------------------------------------------------------------------

  const part = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null);
  const spread = (list) => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return { n: s.length, p50: part(s, 0.5), p99: part(s, 0.99), max: s.length ? s[s.length - 1] : null }; };

  /** The pictures painted between two times. `times` are when each was begun, `card` what the card took. */
  function judge(times, card, from, to, period) {
    const gaps = [], work = [];
    let missed = 0, late = 0, before = null;
    for (let i = 0; i < times.length; i++) {
      if (times[i] < from || times[i] > to) continue;
      if (card[i] !== null && card[i] >= 0) work.push(card[i]);
      if (before !== null) {
        const gap = times[i] - before;
        gaps.push(gap);
        if (gap > 1.5 * period) { late++; missed += Math.round(gap / period) - 1; }
      }
      before = times[i];
    }
    // A stop that lasts beyond the end is seen as well.
    if (before !== null && to - before > 1.5 * period) { late++; missed += Math.round((to - before) / period) - 1; gaps.push(to - before); }
    const n = gaps.length;
    return { pictures: n, late, missed, onTime: n ? n / (n + missed) : 0, fps: n / ((to - from) / 1000), gap: spread(gaps), card: spread(work) };
  }

  /** How long this screen shows a picture: what most of the shorter gaps are, while nothing else goes on. */
  async function refresh() {
    const at = [];
    await Promise.race([wait(3000), new Promise((done) => { const next = (t) => { at.push(t); if (at.length < 90) requestAnimationFrame(next); else done(); }; requestAnimationFrame(next); })]);
    const gaps = at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b);
    return part(gaps, 0.25) ?? 1000 / 60;
  }

  // ---- what the page knows by itself -------------------------------------------------------------

  /** No address, no folder and no name of a person may get into a report. */
  const clean = (text) => String(text).replace(/\b[a-z][a-z+.-]*:\/\/[^\s"')]+/gi, (u) => u.split(/[?#]/)[0].split("/").pop() || "address").replace(/\/(Users|home)\/[^\s"')]+/g, (p) => p.split("/").pop()).slice(0, 600);
  const mb = (bytes) => `${Math.round(bytes / 1e6)} MB`, seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
  const quiet = async (work) => { try { return await work(); } catch { return null; } };

  /** The chip's name: WebGPU doesn't say it, WebGL does. */
  function chip() {
    const gl = document.createElement("canvas").getContext("webgl"), more = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = more && gl.getParameter(more.UNMASKED_RENDERER_WEBGL);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return name ? String(name).replace(/^ANGLE \((.*)\)$/, "$1").replace(/ANGLE Metal Renderer: |, Unspecified Version/g, "") : null;
  }

  async function know(error) {
    const rows = [], data = { report: VERSION }, unknown = "not known";
    const row = (name, value, more = {}) => { rows.push({ name, value: value === null || value === undefined || value === "" ? unknown : String(value), ...more }); };
    const [name, high, adapter, store] = await Promise.all([quiet(chip),
      quiet(() => navigator.userAgentData?.getHighEntropyValues(["platformVersion", "architecture", "fullVersionList"])),
      quiet(() => navigator.gpu?.requestAdapter({ powerPreference: "high-performance" })), quiet(() => navigator.storage?.estimate())]);
    const own = high?.fullVersionList?.find((b) => !/not.?a.?brand|chromium/i.test(b.brand));
    row("Chip", name);
    row("Memory of the computer", navigator.deviceMemory ? `${navigator.deviceMemory} GB${navigator.deviceMemory >= 8 ? " or more (browsers say no more than that)" : ""}` : null);
    row("Processor cores", navigator.hardwareConcurrency);
    row("System", high ? `${high.platform} ${high.platformVersion}, ${high.architecture}` : navigator.platform);
    row("Browser", own ? `${own.brand} ${own.version}` : navigator.userAgent.slice(0, 200));
    row("Screen", `${Math.round(screen.width * devicePixelRatio)} x ${Math.round(screen.height * devicePixelRatio)}, window ${Math.round(innerWidth * devicePixelRatio)} x ${Math.round(innerHeight * devicePixelRatio)}`);
    row("Shared memory", self.crossOriginIsolated ? "yes" : "no: the engine can't run without it", self.crossOriginIsolated ? {} : { bad: true });
    const astc = adapter?.features.has("texture-compression-astc");
    row("WebGPU", adapter ? `yes, ${[adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(" ") || "card not named"}` : navigator.gpu ? "no: the browser has it, but gives no card" : "no: this browser has none", adapter ? {} : { bad: true });
    if (adapter) {
      const l = adapter.limits;
      row("Textures the engine needs", astc ? "yes" : "no: this card can't read ASTC", astc ? {} : { bad: true });
      row("Largest buffer", `${mb(l.maxBufferSize)}, in one piece for a shader ${mb(l.maxStorageBufferBindingSize)}`);
      data.limits = { maxBufferSize: l.maxBufferSize, maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxTextureArrayLayers: l.maxTextureArrayLayers, maxTextureDimension2D: l.maxTextureDimension2D, maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage };
      data.features = [...adapter.features].sort();
    }
    if (store?.quota) row("Room for files in the browser", `${mb(store.quota - (store.usage ?? 0))}, ${mb(store.usage ?? 0)} used`);
    const phases = await quiet(() => window.loadingScreen?.phases?.()) ?? [], got = await quiet(() => window.loadingScreen?.downloaded?.());
    if (got?.bytes) row("Downloaded", `${mb(got.bytes)}${got.ms ? ` in ${seconds(got.ms)}, ${(got.bytes * 8 / got.ms / 1000).toFixed(0)} Mbit/s` : ""}`);
    if (phases.length) {
      const whole = Math.max(...phases.map((p) => p.to_ms ?? 0));
      row("Loading", seconds(whole));
      for (const p of phases) if (!p.name.startsWith("file ")) row(`  ${p.name}`, p.to_ms === null ? "not finished" : `${seconds(p.to_ms - p.from_ms)}, from ${seconds(p.from_ms)}`);
    }
    if (error) row("Error", clean(error?.message ?? error), { bad: true });
    Object.assign(data, { chip: name, memory: navigator.deviceMemory ?? null, cores: navigator.hardwareConcurrency ?? null, isolated: !!self.crossOriginIsolated, webgpu: !!adapter, astc: !!astc,
      pixels: [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)], phases, downloaded: got, error: error ? clean(error?.message ?? error) : null });
    return { rows, data };
  }

  function report(title, verdict, good, rows, data) {
    const text = [`Wildshard Engine 2: ${title}`, verdict, "", ...rows.map((r) => `${r.name}: ${r.value}${r.note ? ` (${r.note})` : ""}`), "", `data ${JSON.stringify({ ...data, verdict, good })}`].join("\n");
    return { title, verdict, good, rows, text };
  }

  async function facts(error) {
    const { rows, data } = await know(error).catch((e) => ({ rows: [{ name: "Error", value: clean(e?.message ?? e), bad: true }], data: { report: VERSION } }));
    const wrong = rows.filter((r) => r.bad && r.name !== "Error").map((r) => r.name);
    const verdict = wrong.length ? `This browser or computer can't draw this world: ${wrong.join(", ")}.` : error ? "The engine stopped. Nothing is missing that the page can see." : "Everything the engine needs is there.";
    return report("this computer", verdict, wrong.length || error ? false : null, rows, data);
  }

  // ---- the minute --------------------------------------------------------------------------------

  async function start({ onProgress = () => {} } = {}) {
    const engine = window.engine2;
    if (stopping) throw new Error("the benchmark runs already");
    if (!engine || !["running", "done"].includes(engine.state())) return facts("the engine isn't running");
    let stopped = false, end;
    const ended = new Promise((r) => { end = r; });
    stopping = () => { stopped = true; end(); engine.stop(); };
    const tell = (n, text) => onProgress({ part: n / 3, text });
    try {
      const scenario = flight(), known = await know();
      tell(0, "Benchmark: going to the start");
      const asked = performance.now();
      await Promise.race([engine.pose(scenario.poses[0]), wait(60_000), ended]);
      const settled = performance.now() - asked, hidden = engine.results(true).times_hidden ?? 0, period = stopped ? 1000 / 60 : await refresh();
      if (stopped) return report("benchmark", "Stopped before it began.", null, known.rows, known.data);
      tell(0, "Benchmark, 1 of 3. Esc stops.");
      await Promise.race([wait(1000), ended]);
      engine.reset();
      const from = performance.now(), flown = engine.play(scenario).catch(() => {}), seen = [];
      // Between the heights, where no picture counts: what detail is held, and the next line.
      for (const [i, at] of [18.8, 39.8].entries()) {
        await Promise.race([wait(Math.max(0, from + at * 1000 - performance.now())), ended]);
        if (stopped) break;
        // All of it, as the engine only keeps the last minute of pictures.
        seen.push(engine.results(false));
        tell(i + 1, `Benchmark, ${i + 2} of 3. Esc stops.`);
      }
      await Promise.race([flown, ended, wait(from + 75_000 - performance.now())]);
      const lasted = (performance.now() - from) / 1000, r = engine.results(false);
      seen.push(r);
      return result(known, r, seen, { from, lasted, period, settled, stopped, hidden: (r.times_hidden ?? 0) > hidden });
    } finally { stopping = null; tell(3, ""); }
  }

  /** The pictures of all looks in one. Where two have the same picture the later one counts, as the card has answered by then. */
  function joined(looks) {
    const out = {};
    for (const [i, { frames, series }] of looks.entries()) {
      const next = looks[i + 1]?.frames.first ?? Infinity;
      for (const [name, values] of Object.entries(series)) (out[name] ??= []).push(...values.slice(0, Math.max(0, next - frames.first)));
    }
    return out;
  }

  function result({ rows, data }, r, seen, m) {
    // The engine counts from its own opening, which is this page's as well.
    const s = joined(seen), shown = s.raf_ms.map((_, i) => i).filter((i) => s.number[i] > 0), times = shown.map((i) => s.raf_ms[i]), card = shown.map((i) => s.gpu_ms[i]);
    const legs = LEGS.filter(([, a, b]) => a < m.lasted - 3 && (b <= m.lasted + 0.5 || m.stopped)).map(([name, a, b], i) => {
      const to = Math.min(b - EDGE, m.lasted - EDGE), stream = seen[Math.min(i, seen.length - 1)].stream ?? {};
      // The worker was called, but drew nothing, because the card was behind.
      const skipped = s.raf_ms.filter((t, k) => !(s.number[k] > 0) && t >= m.from + (a + EDGE) * 1000 && t <= m.from + to * 1000).length;
      return { name, seconds: round(to - a - EDGE, 1), ...judge(times, card, m.from + (a + EDGE) * 1000, m.from + to * 1000, m.period), skipped, detail: stream.detail ?? null, copies: stream.copy_detail ?? null, picture: stream.picture ?? null };
    });
    const pictures = legs.reduce((n, l) => n + l.pictures, 0), missed = legs.reduce((n, l) => n + l.missed, 0), onTime = pictures ? pictures / (pictures + missed) : 0;
    const hz = Math.round(1000 / m.period), share = (x) => `${(100 * x).toFixed(x > 0.99 ? 2 : 1)}%`, ms = (x) => (x === null ? "not known" : `${x.toFixed(1)} ms`);
    const own = [];
    const row = (name, value, more = {}) => own.push({ name, value, ...more });
    row("On time", `${share(onTime)} of the pictures, at ${hz} a second`, onTime >= 0.999 ? {} : { bad: true });
    for (const l of legs) {
      row(`At ${l.name}`, `${l.fps.toFixed(0)} pictures a second drawn, ${share(l.onTime)} on time, ${l.late} late, ${l.skipped} skipped because the card was behind`, l.onTime >= 0.999 ? {} : { bad: true });
      row("  from one picture to the next", `half within ${ms(l.gap.p50)}, 99 of 100 within ${ms(l.gap.p99)}, longest ${ms(l.gap.max)}`);
      row("  work of the card", l.card.n ? `half within ${ms(l.card.p50)}, 99 of 100 within ${ms(l.card.p99)}` : "not measured");
      row("  detail held", `land ${l.detail ?? "?"}, models ${l.copies ?? "?"}, picture ${l.picture ?? "?"}`, { note: "1 is all of it" });
    }
    row("Picture", `${r.width} x ${r.height}`);
    row("The start was ready after", seconds(m.settled));
    if (r.memory) row("Memory the engine asked for", `${mb(r.memory.pool_bytes + r.memory.target_bytes)} on the card, ${mb(r.memory.wasm_bytes)} beside it`, { note: "the browser takes more, which no page can see" });
    if (r.stream?.late) row("Came too late", `${r.stream.late} pieces of the world`);
    if (r.device_losses) row("Graphics card lost", `${r.device_losses} times`, { bad: true });
    if (r.gpu_errors) row("Errors of the card", String(r.gpu_errors), { bad: true });
    const slowest = legs.reduce((a, l) => (!a || l.onTime < a.onTime ? l : a), null);
    let good = onTime >= 0.999 && legs.length === 3 && !r.device_losses && !r.gpu_errors, verdict;
    if (m.stopped) [good, verdict] = [null, `Stopped after ${m.lasted.toFixed(0)} s. The numbers are from what was flown.`];
    else if (m.hidden) [good, verdict] = [null, "The page was hidden for a while, so these numbers say nothing. Please run it again."];
    else if (!pictures) [good, verdict] = [false, "No picture was drawn."];
    else if (good) verdict = `Smooth: ${share(onTime)} of the pictures on time, at ${hz} a second.`;
    else verdict = `Not smooth: ${share(onTime)} of the pictures on time, at ${hz} a second. Worst at ${slowest.name}.`;
    Object.assign(data, { hz, period: round(m.period, 3), onTime, legs, settled_ms: Math.round(m.settled), seconds: round(m.lasted, 1), stopped: m.stopped, hidden: m.hidden, engine: r.memory ?? null, width: r.width, height: r.height, build: r.build ?? null });
    return report("benchmark", verdict, good, [...own, ...rows], data);
  }

  // ---- the tour ----------------------------------------------------------------------------------

  /** Once round over every kind of zone in the world, back to where it began. Null while the world isn't known. */
  function tour() {
    const kinds = window.menuWorld?.kinds;
    if (!kinds?.size) return null;
    // Of each kind the cell nearest to the middle; then always on to the nearest one that is left.
    const left = [...kinds.values()].map((cells) => cells.reduce((a, c) => (Math.hypot(...c) < Math.hypot(...a) ? c : a))), way = [left.shift()];
    while (left.length) {
      const [x, z] = way[way.length - 1], next = left.reduce((a, c, i) => (Math.hypot(c[0] - x, c[1] - z) < Math.hypot(left[a][0] - x, left[a][1] - z) ? i : a), 0);
      way.push(...left.splice(next, 1));
    }
    // Undo crossings, so that the way back isn't a line over everything.
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (let better = true; better;) {
      better = false;
      for (let i = 1; i < way.length - 1; i++) for (let j = i + 1; j < way.length; j++) {
        const after = way[(j + 1) % way.length];
        if (far(way[i - 1], way[j]) + far(way[i], after) < far(way[i - 1], way[i]) + far(way[j], after) - 1e-9) { way.splice(i, j - i + 1, ...way.slice(i, j + 1).reverse()); better = true; }
      }
    }
    // With fewer than three places it goes round the first.
    const points = way.length > 2 ? way.map(([x, z]) => [x * CELL, z * CELL])
      : [0, 1, 2, 3, 4, 5].map((i) => [way[0][0] * CELL + 230 * Math.cos(i * Math.PI / 3), way[0][1] * CELL + 230 * Math.sin(i * Math.PI / 3)]);
    const n = points.length, at = (u, k) => {
      const i = Math.floor(u), f = u - i, [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((j) => points[((j % n) + n) % n][k]);
      return b + f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))) / 2;
    };
    // Even speed: places a few metres apart along the curve, and the time from the way between them.
    const SPEED = 30, STEPS = n * 60, poses = [];
    let line = Array.from({ length: STEPS }, (_, i) => [at(i * n / STEPS, 0), at(i * n / STEPS, 1)]);
    // Corners become wide bends: each place moves to the middle of those around it, three times.
    for (let k = 0; k < 3; k++) line = line.map((_, i) => [0, 1].map((c) => { let sum = 0; for (let j = -15; j <= 15; j++) sum += line[(i + j + STEPS) % STEPS][c]; return sum / 31; }));
    line.push(line[0]);
    // Looks along the way, and turns its head slowly: the middle of the directions around each place.
    const yaws = [];
    for (let i = 0; i <= STEPS; i++) {
      const [x, z] = line[i], ahead = line[(i + 10) % STEPS], to = Math.atan2(x - ahead[0], z - ahead[1]), last = yaws[i - 1] ?? to;
      yaws.push(last + Math.atan2(Math.sin(to - last), Math.cos(to - last)));
    }
    const once = yaws[STEPS] - yaws[0], yawAt = (i) => yaws[((i % STEPS) + STEPS) % STEPS] + once * Math.floor(i / STEPS);
    let t = 0;
    for (let i = 0; i <= STEPS; i++) {
      const [x, z] = line[i];
      if (i) t += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]) / SPEED;
      let yaw = 0;
      for (let j = -25; j <= 25; j++) yaw += yawAt(i + j) / 51;
      poses.push(pose(t, x, 150 - 40 * Math.cos(6 * Math.PI * i / STEPS), z, yaw, -0.28));
    }
    return { name: "tour", laps: 100, lapSeconds: poses[poses.length - 1][0], poses };
  }

  return { start, stop: () => stopping?.(), facts, tour, flight, judge, joined, clean };
})();
