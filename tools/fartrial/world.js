// A whole world of 81 x 81 zones drawn from the tree alone, at 3456 x 2234, with the GPU's own clock on it.
// Every zone reads the same tree, which is kinder to the GPU's caches than 6,561 different ones would be.
const q = new URLSearchParams(location.search), W = Number(q.get('w') ?? 3456), H = Number(q.get('h') ?? 2234), FOCAL = H / 2 / Math.tan(Math.PI / 6), PITCH = 562.5, SIDE = 81;
import { loadFar } from '/far.js';
addEventListener('unhandledrejection', (e) => { window.__error = String(e.reason?.stack ?? e.reason); });
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), gpu = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'], requiredLimits: { maxBufferSize: adapter.limits.maxBufferSize, maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize } });
gpu.addEventListener('uncapturederror', (e) => { window.__error ??= e.error.message; });
const tree = await loadFar(gpu, q.get('tree') ?? 'village', FOCAL, { pixels: Number(q.get('pixels') ?? 1) }), trace = await tree.wgsl(1);
const VIEW = /* wgsl */ `
struct View { eye: vec4f, right: vec4f, up: vec4f, forward: vec4f, fog: vec4f, more: vec4f }   // more.x: nothing nearer than this is drawn, more.y: 1 shows the steps taken
@group(0) @binding(0) var<uniform> view: View;
${trace}
const PITCH = ${PITCH}; const SIDE = ${SIDE};
fn world(at: vec2f, start: f32) -> Got {
  let d0 = normalize(view.forward.xyz + view.right.xyz * at.x + view.up.xyz * at.y);
  let d = select(d0, vec3f(1e-6), abs(d0) < vec3f(1e-6));
  var got = Got(vec3f(0.0), 1.0, -1.0, 0u);
  // Only the slab between the lowest ground and the highest roof can hold anything.
  let ya = (far.low.y - view.eye.y) / d.y; let yb = (far.high.y - view.eye.y) / d.y;
  let edge = f32(SIDE) * .5 * PITCH;
  let xa = (vec2f(-edge) - view.eye.xz) / d.xz; let xb = (vec2f(edge) - view.eye.xz) / d.xz;
  var t = max(max(start, min(ya, yb)), max(min(xa.x, xb.x), min(xa.y, xb.y)));
  let end = min(max(ya, yb), min(max(xa.x, xb.x), max(xa.y, xb.y)));
  if (end <= t) { return got; }
  var c = clamp(vec2i(floor((view.eye.xz + d.xz * t) / PITCH + f32(SIDE) * .5)), vec2i(0), vec2i(SIDE - 1));
  let go = vec2i(sign(d.xz));
  for (var i = 0; i < SIDE * 2; i++) {
    let middle = (vec2f(c) - f32(SIDE / 2)) * PITCH;
    let side = (middle + .5 * PITCH * sign(d.xz) - view.eye.xz) / d.xz;
    let next = min(side.x, side.y);
    if (any(abs(middle - view.eye.xz) > vec2f(view.more.x))) { through(view.eye.xyz, d, vec3f(middle.x, 0.0, middle.y), &got); }
    if (got.left < .02 || next >= end) { break; }
    c += select(vec2i(0, go.y), vec2i(go.x, 0), side.x < side.y);
    if (any(c < vec2i(0)) || any(c >= vec2i(SIDE))) { break; }
  }
  return got;
}`;
const FULL = `struct S { @builtin(position) clip: vec4f, @location(0) at: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> S { let at = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0); return S(vec4f(at, 0.0, 1.0), at); }`;
const compile = async (code) => { const module = gpu.createShaderModule({ code }), bad = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error'); if (bad.length) throw new Error(bad.slice(0, 3).map((m) => `${m.message} at ${code.split('\n')[m.lineNum - 1]}`).join('\n')); return module; };
const viewLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, buffer: {} }] }), layout = gpu.createPipelineLayout({ bindGroupLayouts: [viewLayout, tree.layout] });
const main = await compile(`${VIEW}\n${FULL}
@fragment fn fs(v: S) -> @location(0) vec4f {
  let got = world(v.at, 0.0);
  if (view.more.y > .5) { return vec4f(vec3f(f32(got.steps) / 128.0), 1.0); }
  let d = normalize(view.forward.xyz + view.right.xyz * v.at.x + view.up.xyz * v.at.y);
  let sky = mix(vec3f(.36, .62, 1.05), vec3f(.054, .2, .63), pow(max(d.y, 0.0), .5));
  let below = select(sky, vec3f(.09, .12, .05), d.y < 0.0);
  // Air grows with distance: a stand-in, so near and far can be told apart.
  let air = exp(-max(got.first, 0.0) * .5 * view.fog.w);
  return vec4f(mix(view.fog.rgb * (1.0 - got.left), got.light, air) + below * got.left, 1.0);
}`);
const pipe = await gpu.createRenderPipelineAsync({ layout, vertex: { module: main }, fragment: { module: main, targets: [{ format: 'rgba16float' }] } });
const canvas = document.getElementById('c'); canvas.width = W; canvas.height = H; const context = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat(); context.configure({ device: gpu, format });
const target = gpu.createTexture({ size: [W, H], format: 'rgba16float', usage: 16 | 4 }), view = gpu.createBuffer({ size: 96, usage: 64 | 8 }), viewBind = gpu.createBindGroup({ layout: viewLayout, entries: [{ binding: 0, resource: { buffer: view } }] });
const tone = await compile(`${FULL}\n@group(0) @binding(0) var t: texture_2d<f32>; @fragment fn fs(v: S) -> @location(0) vec4f { let c = textureLoad(t, vec2u(v.clip.xy), 0).rgb; return vec4f(pow(clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0); }`), tonePipe = gpu.createRenderPipeline({ layout: 'auto', vertex: { module: tone }, fragment: { module: tone, targets: [{ format }] } }), toneBind = gpu.createBindGroup({ layout: tonePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: target.createView() }] });
const clock = gpu.createQuerySet({ type: 'timestamp', count: 2 }), ticks = gpu.createBuffer({ size: 16, usage: 512 | 4 }), read = gpu.createBuffer({ size: 16, usage: 1 | 8 });
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Draws one view `times` times and gives the GPU's milliseconds for each. */
window.__run = async ({ eye, way, near = 0, steps = 0, times = 1, show = false }) => {
  const f = unit(way), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), ty = Math.tan(Math.PI / 6), tx = ty * W / H, out = [];
  gpu.queue.writeBuffer(view, 0, new Float32Array([...eye, 0, ...r.map((v) => v * tx), 0, ...u.map((v) => v * ty), 0, ...f, 0, .52, .68, .88, .00006, near, steps, 0, 0]));
  for (let i = 0; i < times; i++) {
    const enc = gpu.createCommandEncoder(), pass = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }], timestampWrites: { querySet: clock, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } });
    pass.setBindGroup(0, viewBind); pass.setBindGroup(1, tree.bind); pass.setPipeline(pipe); pass.draw(3); pass.end();
    enc.resolveQuerySet(clock, 0, 2, ticks, 0); enc.copyBufferToBuffer(ticks, 0, read, 0, 16);
    if (show) { const p = enc.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(tonePipe); p.setBindGroup(0, toneBind); p.draw(3); p.end(); }
    gpu.queue.submit([enc.finish()]); await read.mapAsync(1); const [a, b] = new BigUint64Array(read.getMappedRange()); read.unmap(); out.push(Number(b - a) / 1e6);
  }
  return out;
};
window.__ready = true;
