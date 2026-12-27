// What Safari itself holds for a page like ours, one thing after another: `step(name)` does the next one and stays with it.
// Used by weigh.html and tools/iphone/weigh.ts. The same file is the page's script and its workers'.
const MB = 1 << 20;
if (typeof document === "undefined") {
  let device, context, format, buffers = [], drawing = false;
  const does = {
    /** A card, and a canvas of the page's that shows a new colour in each picture. */
    async card({ canvas }) {
      device = await (await navigator.gpu.requestAdapter()).requestDevice({ requiredLimits: { maxBufferSize: 1 << 28, maxStorageBufferBindingSize: 1 << 27 } });
      context = canvas.getContext("webgpu"), format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device, format, alphaMode: "opaque" });
      let n = 0;
      const next = () => {
        requestAnimationFrame(next);
        const encoder = device.createCommandEncoder();
        encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [n++ % 60 / 60, 0.3, 0.2, 1] }] }).end();
        if (drawing) for (let i = 0; i < 16; i++) device.queue.writeBuffer(buffers[n % buffers.length], (n * 16 + i) % 1000 * 16384, drawing);
        device.queue.submit([encoder.finish()]);
      };
      next();
    },
    buffers({ mb }) { for (let i = 0; i < mb / 64; i++) buffers.push(device.createBuffer({ size: 64 * MB, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })); },
    /** Each byte once, in pieces as large as the engine's. */
    async fill() {
      const piece = new Uint8Array(MB).fill(7);
      for (const b of buffers) for (let at = 0; at < 64 * MB; at += MB) {
        device.queue.writeBuffer(b, at, piece);
        if (at % (8 * MB) === 0) await device.queue.onSubmittedWorkDone();
      }
      await device.queue.onSubmittedWorkDone();
    },
    /** 16 pages in each picture, as in flight. */
    writes() { drawing = new Uint8Array(16384).fill(9); },
    async engine({ module }) { (await import("./client.js")).initSync({ module }); },
  };
  self.onmessage = async ({ data }) => {
    let error;
    try { await does[data.what](data); } catch (e) { error = String(e); }
    postMessage(error ?? "done");
  };
} else {
  let module;
  const workers = [], kept = [];
  const ask = (worker, message, moved = []) => new Promise((ok, no) => {
    worker.onmessage = ({ data }) => data === "done" ? ok() : no(new Error(data));
    worker.onerror = (e) => no(new Error(e.message || "the worker didn't start"));
    worker.postMessage(message, moved);
  });
  const worker = () => workers[workers.push(new Worker("./weigh.js", { type: "module" })) - 1];
  const steps = {
    "an empty page": () => {},
    "a worker with a card and a canvas": () => {
      const canvas = document.body.appendChild(document.createElement("canvas"));
      (canvas.width = 390, canvas.height = 699);
      const moved = canvas.transferControlToOffscreen();
      return ask(worker(), { what: "card", canvas: moved }, [moved]);
    },
    "the engine's module, compiled once": async () => { module = await WebAssembly.compileStreaming(fetch("./client_bg.wasm")); },
    "an engine in that worker": () => ask(workers[0], { what: "engine", module }),
    "a second worker with an engine": () => ask(worker(), { what: "engine", module }),
    "an engine in the page": async () => { (await import("./client.js")).initSync({ module }); },
    "buffers of 320 MB, unwritten": () => ask(workers[0], { what: "buffers", mb: 320 }),
    "the same, written once": () => ask(workers[0], { what: "fill" }),
    "16 pages written in each picture": () => ask(workers[0], { what: "writes" }),
    "the start picture": async () => {
      const img = document.body.appendChild(document.createElement("img"));
      img.src = "./loading.webp";
      await img.decode();
      kept.push(img);
    },
    "the start picture taken away": () => { kept.pop().remove(); },
    "the upright phone's start picture": async () => {
      const img = document.body.appendChild(document.createElement("img"));
      img.src = "./loading-tall.webp";
      await img.decode();
      kept.push(img);
    },
    "that one taken away": () => { kept.pop().remove(); },
  };
  window.names = Object.keys(steps);
  window.step = (name) => {
    window.stepped = null;
    Promise.resolve().then(steps[name]).then(() => { window.stepped = "done"; }, (e) => { window.stepped = String(e); });
  };
}
