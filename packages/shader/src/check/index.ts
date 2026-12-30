// Proves shaders on real tools: naga reads each group, Chrome compiles and draws it, and the CPU
// evaluator is compared with Chrome on random inputs.
import { loadavg } from 'node:os';
import type { Compiled } from '../compile.ts';
import { groupShaders, type Grouping } from '../group.ts';
import { HELPERS_WGSL } from '../prelude.ts';
import { evaluator, INPUT_LANES, INPUTS, ZONE_ROWS } from '../tape.ts';
import { Chrome } from './chrome.ts';
import { groupWgsl } from './engine.ts';
import { naga } from './naga.ts';

export { Chrome, findChrome, SOFTWARE } from './chrome.ts';
export { engineBytes, groupWgsl } from './engine.ts';
export { naga } from './naga.ts';

export interface GroupCheck {
  shaders: string[]; key: string; nodes: number; bytes: number;
  /** naga's complaint, if any. */
  naga?: string;
  /** Chrome's complaint, if any. */
  chrome?: string;
  /** Milliseconds to make the pipeline, to finish its first draw, and to draw again. */
  compile?: number; first?: number; again?: number;
}
export interface CheckReport { grouping: Grouping; groups: GroupCheck[]; ok: boolean; load: number; adapter?: string }

/** Groups the shaders as the engine will, then checks each group with naga and, given a Chrome, on the GPU. */
export async function checkGroups(shaders: readonly Compiled[], chrome?: Chrome): Promise<CheckReport> {
  const grouping = groupShaders(shaders), groups: GroupCheck[] = [], code: string[] = [];
  for (const g of grouping.groups) {
    const list = g.members.map((i) => shaders[i]), wgsl = groupWgsl(list);
    code.push(wgsl); groups.push({ shaders: list.map((s) => s.module.name), key: g.key, nodes: g.nodes, bytes: wgsl.length, naga: naga(wgsl) });
  }
  let adapter: string | undefined;
  if (chrome) {
    const r = await chrome.run(drawGroups, code.map((wgsl, i) => ({ wgsl, count: groups[i].shaders.length, alpha: groups[i].key.split(' ')[0], double: groups[i].key.includes('double') })));
    adapter = r.adapter; r.list.forEach((x, i) => Object.assign(groups[i], x));
  }
  return { grouping, groups, ok: !grouping.over.length && groups.every((g) => !g.naga && !g.chrome), load: Math.round(loadavg()[0]), adapter };
}

/** Runs in the page: compiles each group as the engine does and draws every function over a whole picture. */
async function drawGroups(list: { wgsl: string; count: number; alpha: string; double: boolean }[]) {
  const gpu = (navigator as any).gpu, ad = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad) throw new Error('this Chrome has no WebGPU adapter');
  const need = Math.max(8, Math.min(ad.limits.maxStorageBuffersPerShaderStage, 10)), dev = await ad.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: need } }), S = 256, out: any[] = [];
  const storage = (binding: number) => ({ binding, visibility: 3, buffer: { type: 'read-only-storage' } }), pic = (binding: number, viewDimension = '2d') => ({ binding, visibility: 2, texture: { viewDimension } });
  const entries = [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(storage), pic(9, '2d-array'), { binding: 10, visibility: 2, sampler: {} }, pic(11, '2d-array'), pic(12), pic(13), storage(14), { binding: 15, visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: 16, visibility: 2, sampler: { type: 'comparison' } }, pic(17, '2d-array'), pic(24, '2d-array'), { binding: 25, visibility: 2, sampler: {} }];
  const layout = dev.createBindGroupLayout({ entries }), whole = dev.createPipelineLayout({ bindGroupLayouts: [layout] });
  const frame = new Float32Array(4096); frame.set([1e9, 2e9], 48); frame.set([1, 0, 0, 0, 0, 0.577, 0, 0, 0, 0, -1, 0], 52); // blend, then right, up and forward; far longer than `Frame`, which grows with the engine
  const buf = (data: Float32Array | Uint32Array, usage: number) => { const b = dev.createBuffer({ size: data.byteLength, usage: usage | 8 }); dev.queue.writeBuffer(b, 0, data); return b; };
  const placed = new Uint32Array(4 * 64); for (let i = 0; i < 8; i++) placed[4 * i + 3] = i | 8;
  const near = new Uint32Array(64).fill(0xffffffff), zones = new Float32Array(52); zones.set([-281, -100, -281, 0, 281, 400, 281, 0], 32); zones.set([0.4, 0.8, 0.45, 0, 3, 2.8, 2.5, 1, 0.2, 0.4, 0.8, 0, 0.7, 0.8, 0.9, 0, 0.3, 0.25, 0.2, 0, 1, 1, 1.2, 0, 0.5, 0.45, 0.4, 0, 0.7, 0.8, 0.9, 0.005]);
  const zero = () => buf(new Float32Array(16384), 128), tex = (layers: number) => dev.createTexture({ size: [4, 4, layers], format: 'rgba8unorm', usage: 4 });
  const bufs = [buf(frame, 64), zero(), buf(near, 128), buf(placed, 128), zero(), buf(zones, 128), zero(), zero(), zero()], arr = tex(2).createView({ dimension: '2d-array' }), one = tex(1).createView();
  const lamps = dev.createBuffer({ size: 80, usage: 128 });
  const shade = dev.createTexture({ size: [1, 1], format: 'depth32float', usage: 4 });
  const bind = dev.createBindGroup({ layout, entries: [...bufs.map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: 9, resource: arr }, { binding: 10, resource: dev.createSampler() }, { binding: 11, resource: arr }, { binding: 12, resource: one }, { binding: 13, resource: one }, { binding: 14, resource: { buffer: lamps } }, { binding: 15, resource: shade.createView({ dimension: '2d-array' }) }, { binding: 16, resource: dev.createSampler({ compare: 'less' }) }, { binding: 17, resource: arr }, { binding: 24, resource: arr }, { binding: 25, resource: dev.createSampler() }] });
  const target = dev.createTexture({ size: [S, S], format: 'rgba16float', usage: 16 }), depth = dev.createTexture({ size: [S, S], format: 'depth32float', usage: 16 });
  for (const g of list) {
    const r: any = {}; out.push(r); dev.pushErrorScope('validation');
    try {
      const t0 = performance.now(), module = dev.createShaderModule({ code: g.wgsl });
      const bad = (await module.getCompilationInfo()).messages.filter((m: any) => m.type === 'error').map((m: any) => `line ${m.lineNum}: ${m.message}`);
      if (bad.length) { r.chrome = bad.slice(0, 3).join('; '); continue; }
      const mix = { srcFactor: 'src-alpha', dstFactor: g.alpha === 'add' ? 'one' : 'one-minus-src-alpha' }, blend = g.alpha === 'blend' || g.alpha === 'add' ? { color: mix, alpha: mix } : undefined;
      const pipe = await dev.createRenderPipelineAsync({ layout: whole, vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } });
      r.compile = +(performance.now() - t0).toFixed(1);
      const draw = async () => {
        const t = performance.now(), e = dev.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setPipeline(pipe); p.setBindGroup(0, bind); for (let i = 0; i < g.count; i++) p.draw(3, 1, i * 64); p.end();
        dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); return +(performance.now() - t).toFixed(1);
      };
      r.first = await draw(); r.again = await draw();
    } catch (e: any) { r.chrome = String(e?.message ?? e); } finally { const e = await dev.popErrorScope(); if (e) r.chrome = r.chrome ?? e.message; }
  }
  return { list: out, adapter: `${ad.info?.vendor ?? ''} ${ad.info?.architecture ?? ''}`.trim() };
}

// ------------------------------------------------------------ the CPU against the GPU
/** The contract's records and stand-ins for what only the engine has: pictures are sums of triangle waves that fade with the pixel's size. */
const BENCH = `
struct ZoneRow { sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f, sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f }
struct MaterialRow { p: array<vec4f, 8>, tex: array<u32, 16> }
struct VertexIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, origin: vec3f, seed: f32, time: f32, eye: vec3f }
struct PixelIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32, ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f, air: f32 }
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }
struct Far { bend: vec3f, tone: vec3f, sun: f32 }
@group(0) @binding(0) var<storage, read> bench_in: array<f32>;
@group(0) @binding(1) var<storage, read> bench_mat: array<MaterialRow>;
@group(0) @binding(2) var<storage, read> bench_zone: array<ZoneRow>;
@group(0) @binding(3) var<storage, read> bench_live: array<f32>;
@group(0) @binding(4) var<storage, read_write> bench_out: array<f32>;
fn bench_wave(x: f32) -> f32 { return abs(fract(x) - 0.5) * 2.0; }
fn ws_live(i: u32) -> f32 { return bench_live[i]; }
fn ws_own_look() -> f32 { return 160.0; }
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
  let s = f32(slot);
  let fade = 1.0 / (1.0 + 4.0 * (abs(ddx.x) + abs(ddx.y) + abs(ddy.x) + abs(ddy.y)));
  return vec4f(0.5) + (vec4f(bench_wave(uv.x + s * 0.37), bench_wave(uv.y - s * 0.21), bench_wave(uv.x + uv.y), bench_wave(uv.x - uv.y + 0.3)) - 0.5) * fade;
}
fn ws_sure(m: MaterialRow, slot: u32, uv: vec2f) -> vec4f { return ws_tex(m, slot, clamp(uv, vec2f(0.0), vec2f(1.0)), vec2f(0.0), vec2f(0.0)); }
fn ws_whole(m: MaterialRow, slot: u32) -> bool { return true; }
struct WsOnce { m: MaterialRow, slot: u32, mip: u32 }
struct WsSpot { o: WsOnce }
fn ws_once(m: MaterialRow, slot: u32, mip: u32) -> WsOnce { return WsOnce(m, slot, mip); }
fn ws_other(o: WsOnce, mip: u32) -> WsOnce { return WsOnce(o.m, o.slot, mip); }
fn ws_size(o: WsOnce) -> vec2f { return vec2f(512.0); }
fn ws_spot(o: WsOnce, uv: vec2f) -> WsSpot { return WsSpot(o); }
fn ws_spot_sure(o: WsOnce, uv: vec2f) -> WsSpot { return WsSpot(o); }
fn ws_near(s: WsSpot, uv: vec2f) -> vec4f { return ws_tex(s.o.m, s.o.slot, uv, vec2f(exp2(f32(s.o.mip)) / 512.0, 0.0), vec2f(0.0)); }
fn ws_wide(o: WsOnce, uv: vec2f, size: f32) -> vec4f { return ws_tex(o.m, o.slot, uv, vec2f(size, 0.0), vec2f(0.0, size)); }
fn ws_long(o: WsOnce, uv: vec2f, way: vec2f, lod: f32, reads: f32) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = 0.5 / reads; i < 1.0; i += 1.0 / reads) { sum += ws_near(ws_spot(ws_other(o, u32(lod + i)), uv), uv + way * (i - 0.5)) / reads; }
  return sum;
}
fn ws_whole_between(m: MaterialRow, slot: u32, at: vec2f) -> vec4f { return ws_sure(m, slot, fract(at * 0.0123)); }
fn ws_whole_at(m: MaterialRow, slot: u32, at: vec2f) -> vec4f { return ws_whole_between(m, slot, floor(at)); }
var<private> bench_z: ZoneRow;
fn ws_screen(p: PixelIn, bend: vec2f) -> vec3f { return bench_sky(p, bend, BENCH_MIRROR); }
fn bench_sky(p: PixelIn, bend: vec2f, mirror: bool) -> vec3f {
  let look = -p.view;
  let ahead = select(look, look - p.nrm * (2.0 * dot(p.nrm, look)), mirror);
  let right = normalize(cross(look, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, look);
  return ws_sky(bench_z.sky_zenith.rgb, bench_z.sky_horizon.rgb, bench_z.sky_ground.rgb, normalize(ahead + (right * bend.x + up * bend.y) * 1.1547005));
}
`;
const tri = (x: number): number => { const f = Math.fround; const v = f(x); return f(Math.abs(f(f(v - Math.floor(v)) - 0.5)) * 2); };
/** The same stand-in picture for the CPU. */
export function benchTexture(slot: number, u: number, v: number, a: number, b: number, c: number, d: number, out: Float64Array): void {
  const f = Math.fround, fade = f(1 / f(1 + f(4 * f(f(f(Math.abs(a) + Math.abs(b)) + Math.abs(c)) + Math.abs(d)))));
  [tri(u + f(slot * f(0.37))), tri(v - f(slot * f(0.21))), tri(u + v), tri(f(u - v) + f(0.3))].forEach((w, i) => { out[i] = f(0.5 + f(f(w - 0.5) * fade)); });
}
export interface Accuracy {
  name: string; inputs: number;
  /** Share of inputs whose every result is within one step of an 8-bit picture (1/255, or that share of values above 1). */
  close: number;
  /** Middle, 99th percentile and largest difference, measured the same way. */
  p50: number; p99: number; max: number;
  /** The result that differs most and by which input. */
  worst?: { result: string; input: number; cpu: number; gpu: number };
  error?: string;
}
const RESULTS = ['color.r', 'color.g', 'color.b', 'alpha', 'nrm.x', 'nrm.y', 'nrm.z', 'rough', 'glow.r', 'glow.g', 'glow.b', 'metal', 'lit', 'move.x', 'move.y', 'move.z'];

/** Believable random inputs: places within 300 m, up to ten minutes in. */
export function randomInputs(count: number, seed = 1): Float32Array {
  let s = seed >>> 0; const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const all = new Float32Array(count * INPUT_LANES), unit = () => { for (;;) { const v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1], l = Math.hypot(...v); if (l > 0.1 && l < 1) return v.map((x) => x / l); } };
  for (let i = 0; i < count; i++) {
    const put = (k: string, v: number[]) => all.set(v, i * INPUT_LANES + INPUTS[k][0]), pos = [r() * 600 - 300, r() * 60 - 5, r() * 600 - 300], view = unit(), dist = 0.5 + r() * r() * 150; let nrm = unit(); if (nrm[0] * view[0] + nrm[1] * view[1] + nrm[2] * view[2] < 0) nrm = nrm.map((x) => -x);
    const step = dist * 0.0006, small = (n: number, k: number) => Array.from({ length: n }, () => (r() * 2 - 1) * k), eye = pos.map((p, j) => p + view[j] * dist);
    put('pos', pos); put('nrm', nrm); put('uv', [r() * 8 - 2, r() * 8 - 2]); put('col', [r(), r(), r(), r()]); put('extra', [r(), r(), r(), r()]); put('view', view); put('dist', [dist]); put('air', [r() < 0.5 ? dist : dist * r()]); put('sun', [r()]); put('sky', [r()]);
    put('time', [r() * 600]); put('seed', [r()]); put('ddx_uv', small(2, step)); put('ddy_uv', small(2, step)); put('front', [r() < 0.7 ? 1 : 0]); put('origin', pos.map((p) => p + r() * 4 - 2)); put('ddx_pos', small(3, step)); put('ddy_pos', small(3, step)); put('eye', eye); put('px', [Math.floor(r() * 1920) + 0.5, Math.floor(r() * 1080) + 0.5]);
  }
  return all;
}
const ZONE = Float32Array.from([0.39, 0.78, 0.489, 20, 3.1, 2.8, 2.4, 1, 0.15, 0.35, 0.8, 0, 0.7, 0.8, 0.9, 0, 0.3, 0.27, 0.2, 0, 0.9, 1, 1.2, 0, 0.5, 0.45, 0.4, 0, 0.7, 0.8, 0.9, 0.006]);
if (ZONE.length !== ZONE_ROWS.length * 4) throw new Error('the bench zone is out of date');
const LIVE = Float32Array.from([0.37, 0.8, 0.1, 0.5]);

/** Compares the CPU evaluator with Chrome's GPU, shader by shader. */
export async function compareWithGpu(shaders: readonly Compiled[], chrome: Chrome, count = 512, seed = 1): Promise<Accuracy[]> {
  const inputs = randomInputs(count, seed), jobs = shaders.map((s) => {
    const params = new Float32Array(32); for (const p of s.params) params.set(p.value, p.at);
    const read = Object.entries(INPUTS).filter(([k]) => k !== 'eye').map(([k, [at, n]]) => `  p.${k} = ${k === 'front' ? `bench_in[o + ${at}u] > 0.5` : n === 1 ? `bench_in[o + ${at}u]` : `vec${n}f(${Array.from({ length: n }, (_, i) => `bench_in[o + ${at + i}u]`).join(', ')})`};`).join('\n');
    const moves = s.module.maxOffset > 0, code = `${BENCH.replace('BENCH_MIRROR', String(s.info.state.screen === 'mirror'))}${HELPERS_WGSL}${s.module.wgsl}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${count}u) { return; }
  let o = id.x * ${INPUT_LANES}u;
  var p: PixelIn;
${read}
  let z = bench_zone[0]; bench_z = z;
  let m = bench_mat[0];
  let s = surface_${s.module.name}(p, m, z);
  let e = vec3f(bench_in[o + ${INPUTS.eye[0]}u], bench_in[o + ${INPUTS.eye[0] + 1}u], bench_in[o + ${INPUTS.eye[0] + 2}u]);
  let t = ${moves ? `move_${s.module.name}(VertexIn(p.pos, p.nrm, p.uv, p.col, p.extra, p.origin, p.seed, p.time, e), m, z)` : 'vec3f(0.0)'};
  var r = array<f32, 16>(s.color.r, s.color.g, s.color.b, s.alpha, s.nrm.x, s.nrm.y, s.nrm.z, s.rough, s.glow.r, s.glow.g, s.glow.b, s.metal, s.lit, t.x, t.y, t.z);
  for (var i = 0u; i < 16u; i++) { bench_out[id.x * 16u + i] = r[i]; }
}`;
    return { code, params: [...params] };
  });
  const got = await chrome.run(runBench, { jobs, inputs: [...inputs], zone: [...ZONE], live: [...LIVE], count });
  return shaders.map((s, k) => {
    const g = got[k], none = { name: s.module.name, inputs: count, close: 0, p50: NaN, p99: NaN, max: NaN };
    if (typeof g === 'string') return { ...none, error: g };
    const surface = evaluator(s.info.surface), move = s.info.move && evaluator(s.info.move), out = new Float32Array(13), mv = new Float32Array(3), diffs: number[] = []; let close = 0, worst: Accuracy['worst'], top = -1;
    for (let i = 0; i < count; i++) {
      const c = { input: inputs.subarray(i * INPUT_LANES, (i + 1) * INPUT_LANES), params: jobs[k].params, zone: ZONE, live: LIVE, tex: benchTexture };
      surface(c, out); if (move) move(c, mv);
      let far = 0;
      for (let j = 0; j < 16; j++) {
        const a = j < 13 ? out[j] : mv[j - 13], b = g[i * 16 + j] ?? NaN, d = Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)) ? 0 : Math.abs(a - b) / Math.max(1, Math.abs(a));
        const e = Number.isNaN(d) ? Infinity : d; if (e > far) far = e; if (e > top) { top = e; worst = { result: RESULTS[j], input: i, cpu: a, gpu: b }; }
      }
      diffs.push(far); if (far <= 1 / 255) close++;
    }
    diffs.sort((a, b) => a - b);
    return { name: s.module.name, inputs: count, close: close / count, p50: diffs[count >> 1], p99: diffs[Math.floor(count * 0.99)], max: diffs[count - 1], worst };
  });
}
async function runBench({ jobs, inputs, zone, live, count }: { jobs: { code: string; params: number[] }[]; inputs: number[]; zone: number[]; live: number[]; count: number }): Promise<((number | null)[] | string)[]> {
  const gpu = (navigator as any).gpu, ad = await gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) throw new Error('this Chrome has no WebGPU adapter');
  const dev = await ad.requestDevice(), buf = (a: number[], size = 0) => { const b = dev.createBuffer({ size: Math.max(size, a.length * 4), usage: 128 | 8 }); dev.queue.writeBuffer(b, 0, Float32Array.from(a)); return b; };
  const I = buf(inputs), Z = buf(zone), L = buf(live), out: any[] = [];
  for (const j of jobs) {
    dev.pushErrorScope('validation');
    const module = dev.createShaderModule({ code: j.code }), bad = (await module.getCompilationInfo()).messages.filter((m: any) => m.type === 'error').map((m: any) => `line ${m.lineNum}: ${m.message}`);
    if (bad.length) { await dev.popErrorScope(); out.push(bad.slice(0, 3).join('; ')); continue; }
    try {
      const st = (binding: number, type = 'read-only-storage') => ({ binding, visibility: 4, buffer: { type } }), layout = dev.createBindGroupLayout({ entries: [st(0), st(1), st(2), st(3), st(4, 'storage')] });
      const pipe = await dev.createComputePipelineAsync({ layout: dev.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: 'main' } });
      const M = buf(j.params, 192), O = dev.createBuffer({ size: count * 64, usage: 128 | 4 }), R = dev.createBuffer({ size: count * 64, usage: 1 | 8 });
      const e = dev.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, dev.createBindGroup({ layout, entries: [I, M, Z, L, O].map((buffer, binding) => ({ binding, resource: { buffer } })) })); p.dispatchWorkgroups(Math.ceil(count / 64)); p.end();
      e.copyBufferToBuffer(O, 0, R, 0, count * 64); dev.queue.submit([e.finish()]); await R.mapAsync(1); const got = [...new Float32Array(R.getMappedRange())]; R.unmap();
      const err = await dev.popErrorScope(); out.push(err ? err.message : got);
    } catch (e: any) { await dev.popErrorScope(); out.push(String(e?.message ?? e)); }
  }
  return out;
}
