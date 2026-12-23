// Put before the page's and every worker's own script by `line.ts`, for `waterfall.ts`. It says what that
// thread does and when: scripts, fetches, compiling, the graphics card, the disk, and whether it hangs.
// Nothing here goes online. Times are milliseconds since 1970, the same clock in every thread.
{
  const page = typeof document !== "undefined", began = performance.timeOrigin, plainFetch = self.fetch.bind(self);
  const now = () => performance.timeOrigin + performance.now();
  const thread = page ? "page" : `${self.name || "worker"} ${Math.random().toString(36).slice(2, 5)}`;
  let heard = [];
  const say = (kind, name, from, to, more) => { heard.push([kind, name, Math.round(from * 10) / 10, to === undefined ? null : Math.round(to * 10) / 10, more ?? null]); };
  const send = () => {
    if (!heard.length) return;
    const body = JSON.stringify({ thread, load: began, heard });
    heard = [];
    plainFetch(new URL("/__heard", location.href), { method: "POST", body, keepalive: page && body.length < 60_000 }).catch(() => {});
  };
  const PlainWorker = self.Worker;
  say("script", "runs", now(), undefined, { isolated: self.crossOriginIsolated });

  /** Says how long the promise that `of[key]` gives takes. */
  const promised = (of, key, kind, nameOf) => {
    const was = of?.[key];
    if (typeof was !== "function") return;
    of[key] = function (...given) {
      const from = now(), name = nameOf(given);
      say("begin", `${kind} ${name}`, from);
      const p = was.apply(this, given);
      p.then((r) => { if (kind === "wasm") holds(r?.instance ?? r); say(kind, name, from, now()); }, (e) => say(kind, name, from, now(), { failed: String(e?.message ?? e).slice(0, 200) }));
      return p;
    };
  };
  /** Says how long a call takes that keeps its thread. */
  const called = (of, key, kind, nameOf, least = 0) => {
    const was = of?.[key];
    if (typeof was !== "function") return;
    of[key] = function (...given) {
      const from = now(), answer = was.apply(this, given), to = now();
      if (to - from >= least) say(kind, nameOf(given), from, to, { holds: true });
      return answer;
    };
  };
  const short = (url) => new URL(typeof url === "string" ? url : url.url ?? String(url), location.href).pathname.split("/").slice(-1)[0] || "/";
  promised(self, "fetch", "fetch", ([url, how]) => `${short(url)}${how?.headers?.Range ? ` ${how.headers.Range.replace("bytes=", "")}` : ""}${how?.method === "HEAD" ? " HEAD" : ""}`);
  for (const key of ["compile", "compileStreaming", "instantiate", "instantiateStreaming"]) promised(self.WebAssembly, key, "wasm", () => key);
  for (const key of ["Module", "Instance"]) {
    const Was = WebAssembly[key];
    WebAssembly[key] = new Proxy(Was, { construct(of, given) { const from = now(), made = holds(Reflect.construct(of, given)); say("wasm", `new ${key}`, from, now(), { holds: true }); return made; } });
  }
  promised(self.GPU?.prototype, "requestAdapter", "card", () => "adapter");
  promised(self.GPUAdapter?.prototype, "requestDevice", "card", () => "device");
  for (const key of ["createRenderPipelineAsync", "createComputePipelineAsync"]) promised(self.GPUDevice?.prototype, key, "pipeline", ([d]) => d?.label || "unnamed");
  for (const key of ["createRenderPipeline", "createComputePipeline", "createShaderModule", "createBuffer", "createTexture"]) called(self.GPUDevice?.prototype, key, "card call", () => key, 2);
  promised(self.StorageManager?.prototype, "getDirectory", "disk", () => "getDirectory");
  promised(self.FileSystemFileHandle?.prototype, "createSyncAccessHandle", "disk", () => "open");
  // What this thread holds: the engine's own memory, and on the card each buffer and texture until it is given back.
  const heaps = new Set(), card = new Map(), PIXEL = { r8unorm: 1, rg8unorm: 2, r16float: 2, depth16unorm: 2, rgba16float: 8, rg32float: 8, rgba16uint: 8, rgba32float: 16, rgba32uint: 16, "depth32float-stencil8": 5 };
  const holds = (made) => { for (const m of Object.values(made?.exports ?? {})) if (m instanceof WebAssembly.Memory) heaps.add(m); return made; };
  const PlainMemory = WebAssembly.Memory;
  WebAssembly.Memory = new Proxy(PlainMemory, { construct(of, given) { const m = Reflect.construct(of, given); heaps.add(m); return m; } });
  /** 4 x 4 pixels at once in 8 or 16 bytes, or each by itself. */
  const texture = ({ format, size, sampleCount = 1, mipLevelCount = 1, dimension }) => {
    const [w, h = 1, d = 1] = Array.isArray(size) ? size : [size.width, size.height, size.depthOrArrayLayers], block = /^(bc|etc|eac|astc)/.test(format) ? (/^(bc1|bc4|etc2-rgb8|eac-r11)/.test(format) ? 0.5 : 1) : PIXEL[format] ?? 4;
    return w * h * d * block * sampleCount * (mipLevelCount > 1 ? 4 / 3 : 1);
  };
  let cardBytes = 0, cardMost = 0, cardTold = 0;
  const taken = (thing, name, bytes) => { card.set(thing, [name, bytes]); cardBytes += bytes; cardMost = Math.max(cardMost, cardBytes); };
  for (const [key, bytesOf] of [["createBuffer", (d) => d.size], ["createTexture", texture]]) {
    const of = self.GPUDevice?.prototype, was = of?.[key];
    if (was) of[key] = function (d) { const thing = was.call(this, d); taken(thing, `${key === "createBuffer" ? "buffer" : "texture"} ${d.label || "without a name"}`, bytesOf(d)); return thing; };
  }
  for (const Kind of [self.GPUBuffer, self.GPUTexture]) {
    const was = Kind?.prototype.destroy;
    if (was) Kind.prototype.destroy = function () { cardBytes -= card.get(this)?.[1] ?? 0; card.delete(this); return was.call(this); };
  }
  // Each write to the card goes through a copy in the graphics process.
  let written = 0;
  const wrote = (key, given) => {
    const [to, second, third, , fifth] = given;
    // Of a large piece of memory only the part that is meant goes over.
    if (key === "writeTexture") return texture({ format: to.texture.format, size: given[3] });
    return fifth !== undefined ? fifth * (third.BYTES_PER_ELEMENT ?? 1) : third.byteLength;
  };
  for (const key of ["writeBuffer", "writeTexture"]) {
    const of = self.GPUQueue?.prototype, was = of?.[key];
    if (was) of[key] = function (...given) { written += wrote(key, given); return was.apply(this, given); };
  }
  let heapTold = 0;
  const memory = () => {
    const heap = [...heaps].reduce((s, m) => s + m.buffer.byteLength, 0);
    if (heap !== heapTold) say("heap", "", now(), undefined, { bytes: (heapTold = heap) });
    if (Math.abs(cardBytes - cardTold) > 1e6 || written) {
      const by = {};
      for (const [name, bytes] of card.values()) by[name] = (by[name] ?? 0) + bytes;
      say("card memory", "", now(), undefined, { bytes: (cardTold = cardBytes), most: cardMost, written, by: Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 30)) });
      written = 0;
    }
  };
  // Every read and write alone would be too much to tell.
  const disk = {}, files = new WeakMap(), open = self.FileSystemFileHandle?.prototype?.createSyncAccessHandle;
  if (open) FileSystemFileHandle.prototype.createSyncAccessHandle = async function (...given) { const h = await open.apply(this, given); files.set(h, this.name); return h; };
  for (const key of ["read", "write", "flush"]) {
    const of = self.FileSystemSyncAccessHandle?.prototype, was = of?.[key];
    if (!was) continue;
    of[key] = function (...given) {
      const from = now(), answer = was.apply(this, given), d = disk[key] ??= { from, ms: 0, bytes: 0, calls: 0, longest: 0, files: {} }, ms = now() - from, file = files.get(this) ?? "?";
      d.ms += ms; d.calls++; d.bytes += typeof answer === "number" ? answer : 0; d.longest = Math.max(d.longest, ms);
      if (typeof answer === "number") d.files[file] = (d.files[file] ?? 0) + answer;
      return answer;
    };
  }
  if (PlainWorker) self.Worker = class extends PlainWorker {
    constructor(url, how) {
      super(url, how);
      const name = how?.name ?? short(url), from = now();
      say("begin", `worker ${name}`, from);
      this.addEventListener("message", () => say("worker", name, from, now()), { once: true });
      this.addEventListener("error", (e) => say("error", `worker ${name}`, now(), undefined, { why: String(e.message ?? "") }));
    }
  };
  self.addEventListener("error", (e) => { if (e.message) say("error", "script", now(), undefined, { why: e.message.slice(0, 300) }); });
  self.addEventListener("unhandledrejection", (e) => say("error", "promise", now(), undefined, { why: String(e.reason?.message ?? e.reason).slice(0, 300) }));

  // A thread that can't run its own timer is busy, or the whole Mac is.
  let last = now();
  setInterval(() => {
    const t = now();
    if (t - last > 50) say("busy", "", last, t);
    last = t;
  }, 10);
  setInterval(() => {
    memory();
    for (const key of Object.keys(disk)) { const { from, ...d } = disk[key]; say("disk", key, from, now(), d); delete disk[key]; }
    send();
  }, 200);
  if (page) {
    addEventListener("pagehide", () => { say("moment", "left", now()); send(); });
    for (const type of ["longtask", "long-animation-frame"]) {
      try {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) say(type, (e.scripts ?? []).map((s) => `${s.invoker || s.name} ${short(s.sourceURL || "/")} ${Math.round(s.duration)}`).join(", ").slice(0, 300), began + e.startTime, began + e.startTime + e.duration); }).observe({ type, buffered: true });
      } catch { /* only Chrome knows them */ }
    }
    for (const type of ["DOMContentLoaded", "load"]) addEventListener(type, () => say("moment", type, now()), { once: true });
    // What a player sees: the words of the loading screen, without its clock, and the moments to fly.
    const seen = {};
    const told = (name, value) => { if (seen[name] !== value) say("screen", name, now(), undefined, { value: seen[name] = value }); };
    setInterval(() => {
      const screen = document.getElementById("loading");
      const el = (n) => screen?.querySelector(`[data-el=${n}]`)?.textContent ?? "";
      if (screen) {
        for (const n of ["share", "bytes", "speed", "now"]) told(n, el(n));
        told("words", [...screen.querySelectorAll("*")].filter((e) => !e.children.length && !e.hasAttribute("data-clock")).map((e) => e.textContent).join("|").replace(/\d+:\d+(\.\d)?|\d+\.\d s/g, ""));
        const fault = screen.querySelector(".fault");
        if (fault) told("fault", fault.innerText.slice(0, 500));
      }
      const p = window.loadingScreen?.progress?.();
      if (p) for (const n of ["early", "ready", "got", "total"]) if (n in p) told(n, p[n]);
      told("can fly", !!window.engine2?.canFly?.());
      told("state", window.engine2?.state?.() ?? "none");
    }, 100);
  }
}
