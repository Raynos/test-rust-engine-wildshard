// A pretend engine with the window.engine2 hook, to test the tool. It misbehaves on
// request, through the address:
//   plan=[{at,kind,ms|n}]  stalls at known times (seconds after play begins). Kinds:
//        worker (blocks the canvas worker), main (blocks the page), skip (n timer ticks
//        without drawing), gpu (one very slow frame; ms is a loop count)
//   leak=gpu:5 | js:5      megabytes lost each second
//   hole=1                 in holes mode, a small magenta patch for a tenth of a second
//   blank=1  frozen=1      draws one colour; ignores the camera
//   w=3456 h=2234          draws at this size, stretched to the window
//   overlay=1              text over the canvas that changes every frame
//   second=1               a second canvas drawn by a second worker
//   nohook=1               no window.engine2
//   api=webgl              WebGL instead of WebGPU
const q = new URLSearchParams(location.search);
const flag = (name) => q.has(name);
const probe = (window.probe = { done: [], late: [] });

function open(canvas, options) {
  canvas.width = +(q.get("w") ?? Math.round(innerWidth * devicePixelRatio));
  canvas.height = +(q.get("h") ?? Math.round(innerHeight * devicePixelRatio));
  const off = canvas.transferControlToOffscreen();
  const worker = new Worker("worker.js", { type: "module" });
  worker.postMessage({ open: { canvas: off, scale: devicePixelRatio, api: q.get("api") ?? "webgpu", ...options } }, [off]);
  return worker;
}
const worker = open(document.getElementById("c"), {
  leak: q.get("leak") ?? "", hole: flag("hole"), blank: flag("blank"), frozen: flag("frozen"),
});
if (flag("second")) {
  const c = document.body.appendChild(document.createElement("canvas"));
  c.style.cssText = "position:fixed;right:0;top:0;width:80px;height:80px";
  open(c, {});
}
if (flag("overlay")) {
  const text = document.body.appendChild(document.createElement("div"));
  text.style.cssText = "position:fixed;left:8px;top:40px;font:20px monospace;color:#fff";
  let n = 0;
  const tick = () => { text.textContent = String(n++); requestAnimationFrame(tick); };
  tick();
}

let progress = { playing: false, t: 0, lap: 1, frames: 0, wasmBytes: 1048576 };
let asked = 0;
const waiting = new Map();
/** Sends the worker a request and waits for its answer. */
const ask = (what, value) => new Promise((resolve, reject) => {
  waiting.set(++asked, { resolve, reject });
  worker.postMessage({ id: asked, what, value });
});
let opened;
const ready = new Promise((resolve, reject) => { opened = { resolve, reject }; });
ready.catch(() => {});
worker.onerror = (e) => opened.reject(new Error(e.message));
worker.onmessage = ({ data: d }) => {
  if (d.ready) opened.resolve();
  else if (d.failed) opened.reject(new Error(d.failed));
  else if (d.progress) progress = d.progress;
  else if (d.answer) { waiting.get(d.answer).resolve(d.value); waiting.delete(d.answer); }
  else if (d.done) probe.done.push(d.done);
  else if (d.late) probe.late.push(d.late);
  else if (d.mainStall) { const t = performance.now(); while (performance.now() - t < d.mainStall) { /* busy */ } }
};
let up = false;
ready.then(() => { up = true; }, () => {});
if (!flag("nohook")) window.engine2 = {
  version: 1, ready,
  play: (scenario) => ask("play", { scenario, plan: JSON.parse(q.get("plan") ?? "[]") }),
  stop: () => { void ask("stop"); },
  pose: (pose) => ask("pose", pose),
  testMode: (mode) => ask("testMode", mode),
  progress: () => progress,
  state: () => (up ? "running" : "loading"),
  // What the lists of a real engine left out; "full" makes this one leave out something.
  results: () => ({ error: "", device_lost: "", device_losses: 0, stream: { lists_full: flag("full") ? Math.floor(performance.now()) : 0, left_out: 0 } }),
};
