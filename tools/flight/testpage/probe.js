// thread: an error scope there and back, which needs only the graphics process's main thread, the one that
// Chrome's watchdog watches. card: a tiny piece of work until it is done, which needs the card as well.
// All times are milliseconds since 1970, so that other processes can place them.
const EVERY = 50, now = () => performance.timeOrigin + performance.now();
const asked = { thread: [], card: [] }, open = { thread: new Map(), card: new Map() }, lost = [];
let n = 0, last = 0, late = { ms: 0, at: 0 }, device = null, buffer = null, answers = 0;

async function connect() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error("no graphics adapter");
  const d = await adapter.requestDevice();
  buffer = d.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST });
  device = d;
  d.lost.then((i) => { lost.push({ at: now(), why: `${i.reason}: ${i.message}` }); device = null; again(); });
}
const again = () => connect().catch(() => setTimeout(again, 200));
again();

function time(kind, work) {
  const id = n++, at = now();
  open[kind].set(id, at);
  // An answer that is an error is an answer too: the process is there, or has just gone, and `lost` says so.
  work.catch(() => {}).then(() => { open[kind].delete(id); asked[kind].push([at, now() - at]); answers++; });
}
setInterval(() => {
  const t = now();
  if (last && t - last > late.ms) late = { ms: t - last, at: last };
  last = t;
  if (!device) return;
  device.pushErrorScope("validation");
  time("thread", device.popErrorScope());
  const e = device.createCommandEncoder();
  e.clearBuffer(buffer);
  device.queue.submit([e.finish()]);
  time("card", device.queue.onSubmittedWorkDone());
}, EVERY);

onmessage = (e) => {
  const t = now();
  // How long the oldest question to the main thread has been waiting.
  if (e.data === "silent") return postMessage(open.thread.size ? t - Math.min(...open.thread.values()) : 0);
  const all = (k) => [...asked[k], ...[...open[k].values()].map((at) => [at, t - at])];
  postMessage({ thread: all("thread"), card: all("card"), lost, late, answers, now: t });
};
