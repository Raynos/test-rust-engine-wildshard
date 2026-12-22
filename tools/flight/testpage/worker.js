// The canvas worker of the pretend engine; see engine.js.
const W = {
  options: null, draw: null, frames: 0, last: 0,
  pose: [0, 0, 0, 0, 100, 0, 0, 0], mode: { holes: false, counter: false },
  play: null,          // { scenario, plan, id, began, framesAt }
  skip: 0, gpu: 0, leakAt: 0, kept: [],
};
const busy = (ms) => { const t = performance.now(); while (performance.now() - t < ms) { /* busy */ } };
const soon = [];       // answers to give once a frame has been drawn

onmessage = async ({ data: d }) => {
  if (d.open) {
    W.options = d.open;
    try { W.draw = await (d.open.api === "webgl" ? webgl : webgpu)(d.open.canvas, d.open.scale); }
    catch (e) { postMessage({ failed: String(e?.message ?? e) }); return; }
    requestAnimationFrame(frame);
    return;
  }
  const answer = (value) => postMessage({ answer: d.id, value });
  if (d.what === "play") W.play = { ...d.value, id: d.id, began: performance.now(), framesAt: W.frames };
  else if (d.what === "stop") { finish(false); answer(); }
  else if (d.what === "pose") { W.pose = d.value; soon.push({ at: W.frames + 2, answer }); }
  else if (d.what === "testMode") { W.mode = { holes: false, counter: false, ...d.value }; soon.push({ at: W.frames + 2, answer }); }
};

function finish(finished) {
  const p = W.play;
  if (!p) return;
  W.play = null;
  const seconds = (performance.now() - p.began) / 1000;
  postMessage({ answer: p.id, value: {
    scenario: p.scenario.name, finished, seconds, frames: W.frames - p.framesAt,
    picture: { width: W.options.canvas.width, height: W.options.canvas.height, fovDegrees: 60 },
    adapter: W.adapter ?? "webgl", late: { shaders: 0, pages: 0, textures: 0 }, detailLoosened: 0,
    pools: [{ name: "pages", peak: 1, failAbove: 41779 }], streamed: { pages: 1, bytes: 16384 }, errors: [],
  } });
}

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  // The worker's own diary of late timer ticks: hitches nobody planned.
  if (W.last && now - W.last > 13) postMessage({ late: { at: performance.timeOrigin + W.last, gap: now - W.last } });
  W.last = now;
  let t = 0, lap = 1;
  if (W.play) {
    const { scenario: s, plan, began } = W.play;
    t = (now - began) / 1000;
    lap = Math.min(s.laps, Math.floor(t / s.lapSeconds) + 1);
    if (t >= s.laps * s.lapSeconds) finish(true);
    else W.pose = between(s.poses, t % s.lapSeconds);
    if (plan.length && t >= plan[0].at) {
      const stall = plan.shift();
      postMessage({ done: { ...stall, began: performance.timeOrigin + now } });
      if (stall.kind === "worker") busy(stall.ms);
      if (stall.kind === "main") postMessage({ mainStall: stall.ms });
      if (stall.kind === "skip") W.skip = stall.n;
      if (stall.kind === "gpu") W.gpu = stall.ms;
    }
  }
  if (W.skip > 0) { W.skip--; return; }          // the timer ticked, but nothing is drawn
  leak(now);
  const o = W.options, look = o.frozen ? 0 : W.pose[1] * 3 + W.pose[2] * 5 + (W.pose[3] + W.pose[5]) * 0.01 + W.pose[4] * 0.003 + W.pose[6];
  const hole = W.mode.holes && o.hole && t > 2 && t < 2.1;
  W.draw([++W.frames, W.gpu, o.scale, look, W.mode.counter ? 1 : 0, hole ? 1 : 0, o.blank ? 1 : 0, 0]);
  W.gpu = 0;
  if (W.frames === 3) postMessage({ ready: true });
  while (soon.length && soon[0].at <= W.frames) soon.shift().answer();
  if (W.frames % 12 === 0) postMessage({ progress: { playing: !!W.play, t, lap, frames: W.frames, wasmBytes: 1048576 } });
}

function between(poses, t) {
  let a = 0, b = poses.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (poses[m][0] <= t) a = m; else b = m; }
  const p = poses[a], n = poses[b], k = (t - p[0]) / (n[0] - p[0]), C = 562.5;
  const mix = (x, y) => x + (y - x) * k;
  return [t, p[1], p[2], mix(p[3], n[3] + (n[1] - p[1]) * C), mix(p[4], n[4]), mix(p[5], n[5] + (n[2] - p[2]) * C), mix(p[6], n[6]), mix(p[7], n[7])];
}

function leak(now) {
  const [kind, rate] = W.options.leak.split(":");
  if (!rate || !W.play || now - W.leakAt < 1000) return;
  W.leakAt = now;
  const bytes = rate * 1e6;
  if (kind === "js") W.kept.push(Array.from({ length: bytes / 8 }, (_, i) => i + 0.5));
  if (kind === "gpu") {
    const b = W.device.createBuffer({ size: Math.ceil(bytes / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    W.device.queue.writeBuffer(b, 0, new Uint8Array(Math.ceil(bytes / 4) * 4).fill(7));   // unwritten memory isn't charged
    W.kept.push(b);
  }
}

async function webgpu(canvas) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("no WebGPU here");
  const device = (W.device = await adapter.requestDevice());
  W.adapter = `${adapter.info?.vendor} ${adapter.info?.architecture} ${adapter.info?.description}`.trim();
  const ctx = canvas.getContext("webgpu"), format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: "opaque" });
  const module = device.createShaderModule({ code: `
    struct U { frame: f32, loops: f32, scale: f32, look: f32, counter: f32, hole: f32, blank: f32, zero: f32 }
    @group(0) @binding(0) var<uniform> u: U;
    @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
      return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
    @fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
      // The frame number: 16 blocks, 16 CSS pixels square, lowest bit first.
      let block = u32(p.x / (16.0 * u.scale));
      if (u.counter > 0.0 && p.y < 16.0 * u.scale && block < 16u) {
        let on = f32((u32(u.frame) >> block) & 1u);
        return vec4f(on, on, on, 1.0);
      }
      if (u.hole > 0.0 && distance(p.xy, vec2f(400.0, 300.0)) < 6.0) { return vec4f(1.0, 0.0, 1.0, 1.0); }
      if (u.blank > 0.0) { return vec4f(0.1, 0.2, 0.3, 1.0); }
      var a = p.x * 0.01 + u.look;
      for (var i = 0; i < i32(u.loops); i++) { a = sin(a * 1.0001 + p.y * 0.00001) + 0.5; }
      return vec4f(0.5 + 0.4 * sin(a), 0.5 + 0.4 * sin(p.y * 0.01 - u.look), 0.6, 1.0);
    }` });
  const pipeline = await device.createRenderPipelineAsync({ layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] }, primitive: { topology: "triangle-list" } });
  const buffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] });
  return (values) => {
    device.queue.writeBuffer(buffer, 0, new Float32Array(values));
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }] });
    pass.setPipeline(pipeline); pass.setBindGroup(0, group); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  };
}

async function webgl(canvas) {
  const gl = canvas.getContext("webgl2");
  return ([n]) => { gl.clearColor(0.5 + 0.5 * Math.sin(n * 0.02), 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT); };
}
