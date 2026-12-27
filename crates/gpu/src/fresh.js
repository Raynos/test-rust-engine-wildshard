// For `fresh=N`: this card has never seen any shader of ours, as on somebody's very first visit. A browser and the system
// under it keep what they compiled by its text, so every text says 0.50000006 and the like for 0.5, another number for each N.
// One without a 0.5 gets the same done to its first number with a point, and `same` says if it has none.
// `BroadcastChannel("engine2-made")` hears of every pipeline when it was asked for and there, and when pictures were sent.
const says = device.says = new BroadcastChannel("engine2-made"), about = new WeakMap(), sent = [];
const half = (0.5 + number * 6e-8).toFixed(9), make = device.createShaderModule;
device.createShaderModule = function (d) {
  const from = performance.now(), was = String(d.code);
  let code = was.replace(/(?<![\w.])0\.5(?![\w.])/g, half);
  if (code === was) code = was.replace(/(?<![\w.])(?!0\.0+(?!\d))\d+\.\d+(?![\w.])/, (n) => (Number(n) * (1 + number * 1.2e-7)).toFixed(9));
  const m = make.call(this, { ...d, code });
  // Names of functions that aren't the engine's say which of a zone's shaders this is.
  const own = [...code.matchAll(/\bfn (?!ws_)(\w+)/g)].map((f) => f[1]);
  about.set(m, { bytes: code.length, same: code === was, own: own.length, some: own.slice(0, 6).join(" "), module_ms: performance.now() - from });
  return m;
};
for (const kind of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
  const start = device[kind];
  device[kind] = function (d) {
    const from = performance.now(), p = start.call(this, d), asked = performance.now() - from;
    const stage = d.fragment ?? d.vertex ?? d.compute;
    p.then(() => says.postMessage({ origin: performance.timeOrigin, kind: kind.slice(6, 13), entry: [d.vertex, d.fragment, d.compute].map((s) => s?.entryPoint).filter(Boolean).join("+"), ...about.get(stage.module), from, asked, to: performance.now() }), () => {});
    return p;
  };
}
const submit = device.queue.submit;
device.queue.submit = function (list) {
  sent.push(Math.round(performance.now()));
  if (sent.length === 1) setTimeout(() => says.postMessage({ origin: performance.timeOrigin, sent: sent.splice(0) }), 500);
  return submit.call(this, list);
};
