// For `fresh=N`: this card has never seen any shader of ours, as on somebody's very first visit. A browser and the system
// under it keep what they compiled by its text and by what comes out of it, so every text says 0.50000006 and the like for
// 0.5, another number for each N, and every entry that can asks once for a number that never comes.
// `BroadcastChannel("engine2-made")` hears of every pipeline when it was asked for and there, and when pictures were sent.
const says = device.says = new BroadcastChannel("engine2-made"), about = new WeakMap(), sent = [];
const half = (0.5 + number * 6e-8).toFixed(9), never = `${4_294_900_000 + number}u`, make = device.createShaderModule;

/** Where the bracket ends that opens at `at`. */
const end = (code, at) => {
  for (let deep = 0; at < code.length; at++) {
    if (code[at] === "(") deep++;
    if (code[at] === ")" && --deep === 0) return at;
  }
  return -1;
};
/** What each entry says first. One that only has corners' numbers can't leave early, so it stays as it is. */
function ask(code) {
  let out = "", from = 0;
  for (const m of code.matchAll(/@(compute|fragment)\b[^{]*?\bfn\s+\w+\s*\(/g)) {
    const open = m.index + m[0].length - 1, shut = end(code, open), body = code.indexOf("{", shut) + 1;
    const given = code.slice(open, shut);
    let says = "", more = "";
    if (m[1] === "compute") {
      // Before a barrier all threads of a group have to go the same way.
      const ids = code.includes("workgroupBarrier(") ? "workgroup_id" : "global_invocation_id|workgroup_id";
      let id = given.match(new RegExp(`@builtin\\((?:${ids})\\)\\s*(\\w+)\\s*:\\s*vec3`))?.[1];
      // Whoever has no such number gets one: else `share`, `crowd` and `sums` came out as in the visit before.
      if (!id) [id, more] = ["ws_fresh", `${given.trim() === "(" ? "" : ", "}@builtin(workgroup_id) ws_fresh: vec3u`];
      says = `if (${id}.x == ${never}) { return; }`;
    } else {
      const place = given.match(/@builtin\(position\)\s*(\w+)\s*:/)?.[1] ?? inside(code, given);
      if (place) says = `if (${place}.x == -${number}.0) { discard; }`;
    }
    if (!says) continue;
    out += code.slice(from, shut) + more + code.slice(shut, body) + says;
    from = body;
  }
  return out + code.slice(from);
}
/** The place on the screen in what the corners hand on, as the sky has it. Not for what has a front and a back: whoever may throw a
 *  pixel away is no longer left out for its depth, and the land and the people say 0.5 themselves. */
function inside(code, given) {
  if (given.includes("front_facing")) return;
  const one = given.match(/^\(\s*(\w+)\s*:\s*(\w+)\s*$/), what = one && code.match(new RegExp(`\\bstruct\\s+${one[2]}\\s*\\{([^}]*)\\}`))?.[1];
  const place = what?.match(/@builtin\(position\)\s*(?:@\w+\s*)*(\w+)\s*:/)?.[1];
  return place && `${one[1]}.${place}`;
}

device.createShaderModule = function (d) {
  const from = performance.now(), was = String(d.code), asks = ask(was);
  const code = asks.replace(/(?<![\w.])0\.5(?![\w.])/g, half);
  const m = make.call(this, { ...d, code });
  // Names of functions that aren't the engine's say which of a zone's shaders this is.
  const own = [...code.matchAll(/\bfn (?!ws_)(\w+)/g)].map((f) => f[1]);
  about.set(m, { bytes: code.length, asks: asks !== was, halves: code !== asks, own: own.length, some: own.slice(0, 6).join(" "), module_ms: performance.now() - from });
  return m;
};
for (const kind of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
  const start = device[kind];
  device[kind] = function (d) {
    // Read now: whoever asks may write the next shader into the same description.
    const known = about.get((d.fragment ?? d.vertex ?? d.compute).module);
    const entry = [d.vertex, d.fragment, d.compute].map((s) => s?.entryPoint).filter(Boolean).join("+");
    const from = performance.now(), p = start.call(this, d), asked = performance.now() - from;
    p.then(() => says.postMessage({ origin: performance.timeOrigin, kind: kind.slice(6, 13), entry, ...known, from, asked, to: performance.now() }), () => {});
    return p;
  };
}
// Who stood still when no picture came: a frame of ours that took long, a worker that got no turn, or the card's process, which
// says late that a frame is done. Each from when, and how many ms.
const late = (what, from, ms) => { if (ms > 60) says.postMessage({ origin: performance.timeOrigin, late: what, from, ms }); };
const ask_frame = self.requestAnimationFrame;
let framed = 0;
self.requestAnimationFrame = (f) => ask_frame.call(self, (raf) => {
  const from = performance.now();
  if (framed) late("no turn", framed, from - framed);
  f(raf);
  late("frame", from, performance.now() - from);
  framed = performance.now();
});
let beat = performance.now();
setInterval(() => {
  const now = performance.now();
  late("worker", beat, now - beat);
  beat = now;
}, 20);
// And which single call to the card it was.
for (const kind of ["GPUDevice", "GPUQueue", "GPUCommandEncoder", "GPURenderPassEncoder", "GPUComputePassEncoder", "GPUCanvasContext", "GPUTexture", "GPUBuffer"]) {
  const all = self[kind]?.prototype ?? {};
  for (const [name, is] of Object.entries(Object.getOwnPropertyDescriptors(all))) {
    if (typeof is.value !== "function" || name === "constructor") continue;
    all[name] = function (...given) {
      const from = performance.now(), out = is.value.apply(this, given), ms = performance.now() - from;
      if (ms > 30) says.postMessage({ origin: performance.timeOrigin, late: `call ${kind}.${name}`, from, ms });
      return out;
    };
  }
}
const done = device.queue.onSubmittedWorkDone;
device.queue.onSubmittedWorkDone = function () {
  const from = performance.now(), p = done.call(this);
  p.then(() => late("card", from, performance.now() - from), () => {});
  return p;
};
const submit = device.queue.submit;
device.queue.submit = function (list) {
  sent.push(Math.round(performance.now()));
  if (sent.length === 1) setTimeout(() => says.postMessage({ origin: performance.timeOrigin, sent: sent.splice(0) }), 500);
  return submit.call(this, list);
};
