// The same made-up picture, drawn from the page's thread or from a worker: `cpu` ms of our own work, then so much work for the
// graphics chip, then one pass onto the canvas. Says how many pictures come in a second, and where their time goes.
// Used by thread.html and tools/iphone/thread.ts.
async function draw(canvas, { cpu, work, secs, ahead }) {
  const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice();
  const context = canvas.getContext("webgpu"), format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });
  const room = device.createBuffer({ size: 1 << 20, usage: GPUBufferUsage.STORAGE });
  const code = `@group(0) @binding(0) var<storage, read_write> room: array<u32>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
      var x = id.x + 1u;
      for (var i = 0u; i < ${work}u; i++) { x = (x ^ i) * 16777619u; }
      room[id.x & 0x3ffffu] = x;
    }`;
  const pipeline = await device.createComputePipelineAsync({ layout: "auto", compute: { module: device.createShaderModule({ code }), entryPoint: "main" } });
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: room } }] });
  const at = [], sent = [], done = [];
  let under = 0, skipped = 0;
  await new Promise((over) => {
    const from = performance.now();
    const next = () => {
      const now = performance.now();
      if (now - from > secs * 1000) return over();
      requestAnimationFrame(next);
      if (under >= ahead) { skipped++; return; }
      const n = at.push(now) - 1;
      while (performance.now() - now < cpu);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(4096);
      pass.end();
      encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [n % 60 / 60, 0.3, 0.2, 1] }] }).end();
      device.queue.submit([encoder.finish()]);
      sent[n] = performance.now();
      under++;
      device.queue.onSubmittedWorkDone().then(() => { done[n] = performance.now(); under--; });
    };
    requestAnimationFrame(next);
  });
  await device.queue.onSubmittedWorkDone();
  const mid = (list) => list.sort((a, b) => a - b)[list.length >> 1] ?? 0, few = at.slice(20, -5);
  const answer = { fps: Math.round((few.length - 1) / (few.at(-1) - few[0]) * 10000) / 10, gap: mid(few.slice(1).map((t, i) => t - few[i])), cpu: mid(few.map((t, i) => sent[i + 20] - t)), card: mid(few.map((t, i) => done[i + 20] - sent[i + 20])), skipped };
  device.destroy();
  return answer;
}

/** What single things cost: pictures one after the other, each begun when the card is done with the last, and nothing on the
 *  screen. `draws`: calls that draw nothing, `pipelines`: as many changes between two, `passes`: small ones that each read the last,
 *  `writes`: of 64 bytes, `steps`: compute steps that do nothing. `how` the draws are called: `direct`, `written` for indirect from a
 *  buffer that the chip wrote in this picture, and else indirect from one that nobody wrote. `plain`: without indices.
 *  `bundle`: as one that was recorded before. `corners`: with a vertex buffer, whose length Safari has to guard. Milliseconds of a picture: all of it, and ours before it is sent. */
async function price({ draws = 0, pipelines = 0, passes = 0, writes = 0, steps = 0, how = "", plain = false, bundle = false, corners = false, size = [390, 699], times = 60 }) {
  const adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice(), format = "rgba16float", depth = "depth32float";
  let error;
  device.onuncapturederror = (e) => { error ??= e.error.message; };
  const picture = (w, h, format) => device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
  const main = device.createShaderModule({ code: `@group(0) @binding(0) var<storage, read> room: array<vec4f>;
    @vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return room[i]; }
    @vertex fn w(@builtin(vertex_index) i: u32, @location(0) p: vec4f) -> @builtin(position) vec4f { return room[i] + p; }
    @fragment fn a() -> @location(0) vec4f { return vec4f(1); }
    @fragment fn b() -> @location(0) vec4f { return vec4f(0.5); }` });
  const small = device.createShaderModule({ code: `@group(0) @binding(0) var last: texture_2d<f32>;
    @vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4 - 1, f32(i >> 1u) * 4 - 1, 0, 1); }
    @fragment fn f(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(last, vec2i(p.xy), 0); }` });
  const fill = device.createShaderModule({ code: `@group(0) @binding(0) var<storage, read_write> args: array<u32>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) { for (var k = 0u; k < 5u; k++) { args[id.x * 5u + k] = select(0u, select(1u, 3u, k == 0u), k < 2u); } }` });
  const step = device.createShaderModule({ code: "@group(0) @binding(0) var<storage, read_write> room: array<vec4f>; @compute @workgroup_size(64) fn main() { room[0] = vec4f(1); }" });
  const two = await Promise.all(["a", "b"].map((entryPoint) => device.createRenderPipelineAsync({ layout: "auto", vertex: corners ? { module: main, entryPoint: "w", buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }] }] } : { module: main, entryPoint: "v" }, fragment: { module: main, entryPoint, targets: [{ format }] }, depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: "greater" } })));
  const shrink = await device.createRenderPipelineAsync({ layout: "auto", vertex: { module: small, entryPoint: "v" }, fragment: { module: small, entryPoint: "f", targets: [{ format }] } });
  const nothing = await device.createComputePipelineAsync({ layout: "auto", compute: { module: step, entryPoint: "main" } });
  const filled = await device.createComputePipelineAsync({ layout: "auto", compute: { module: fill, entryPoint: "main" } });
  const room = device.createBuffer({ size: 1 << 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  const indices = device.createBuffer({ size: 1 << 16, usage: GPUBufferUsage.INDEX }), args = device.createBuffer({ size: 1 << 16, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const [light, z] = [picture(...size, format), picture(...size, depth)], chain = [0, 1].map(() => picture(size[0] >> 1, size[1] >> 1, format));
  const bind = (pipeline, resource) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource }] });
  const groups = two.map((p) => bind(p, { buffer: room })), last = chain.map((c) => bind(shrink, c)), own = bind(nothing, { buffer: room }), all = bind(filled, { buffer: args }), bytes = new Uint8Array(64);
  const calls = (pass) => {
    pass.setIndexBuffer(indices, "uint32");
    if (corners) pass.setVertexBuffer(0, room);
    pass.setPipeline(two[0]);
    pass.setBindGroup(0, groups[0]);
    for (let i = 0; i < Math.max(draws, pipelines); i++) {
      if (i < pipelines) { pass.setPipeline(two[i & 1]); pass.setBindGroup(0, groups[i & 1]); }
      if (i >= draws) continue;
      if (how === "direct") plain ? pass.draw(3) : pass.drawIndexed(3);
      else plain ? pass.drawIndirect(args, i * 20) : pass.drawIndexedIndirect(args, i * 20);
    }
  };
  const recorder = bundle && device.createRenderBundleEncoder({ colorFormats: [format], depthStencilFormat: depth });
  if (recorder) calls(recorder);
  const ready = recorder && recorder.finish();
  let ours = 0, from = 0;
  for (let k = -5; k < times; k++) {
    if (k === 0) from = performance.now(), ours = 0;
    const began = performance.now();
    for (let i = 0; i < writes; i++) device.queue.writeBuffer(room, i * 64, bytes);
    const encoder = device.createCommandEncoder();
    if (how === "written") {
      const pass = encoder.beginComputePass();
      pass.setPipeline(filled);
      pass.setBindGroup(0, all);
      pass.dispatchWorkgroups(Math.ceil(draws / 64));
      pass.end();
    }
    if (steps) {
      const pass = encoder.beginComputePass();
      pass.setBindGroup(0, own);
      for (let i = 0; i < steps; i++) { pass.setPipeline(nothing); pass.dispatchWorkgroups(1); }
      pass.end();
    }
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: light, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }], depthStencilAttachment: { view: z, depthLoadOp: "clear", depthStoreOp: "discard", depthClearValue: 0 } });
    if (ready) pass.executeBundles([ready]); else calls(pass);
    pass.end();
    for (let i = 0; i < passes; i++) {
      const p = encoder.beginRenderPass({ colorAttachments: [{ view: chain[i & 1], loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }] });
      p.setPipeline(shrink);
      p.setBindGroup(0, last[1 - (i & 1)]);
      p.draw(3);
      p.end();
    }
    device.queue.submit([encoder.finish()]);
    ours += performance.now() - began;
    await device.queue.onSubmittedWorkDone();
  }
  const answer = { ms: (performance.now() - from) / times, ours: ours / times, error };
  device.destroy();
  return answer;
}

if (typeof document === "undefined") {
  self.onmessage = ({ data }) => (data.canvas ? draw(data.canvas, data.what) : price(data.what)).then((answer) => self.postMessage(answer), (e) => self.postMessage({ error: String(e) }));
} else {
  window.trial = async (where, what) => {
    if (where === "price") {
      const worker = new Worker("./thread.js");
      worker.postMessage({ what });
      const answer = await new Promise((ok) => { worker.onmessage = (e) => ok(e.data); });
      worker.terminate();
      return answer;
    }
    document.querySelector("canvas")?.remove();
    const canvas = document.body.appendChild(Object.assign(document.createElement("canvas"), { width: 390, height: 699 }));
    canvas.style.cssText = "position: fixed; inset: 0; width: 100vw; height: 100vh";
    if (where === "page") return draw(canvas, what);
    const worker = new Worker("./thread.js"), off = canvas.transferControlToOffscreen();
    worker.postMessage({ canvas: off, what }, [off]);
    const answer = await new Promise((ok) => { worker.onmessage = (e) => ok(e.data); });
    worker.terminate();
    return answer;
  };
}
