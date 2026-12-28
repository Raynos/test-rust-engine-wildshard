// Draws a scene pack with raw WebGPU, following docs/architecture.md sections 4 and 5: the zone's own
// WGSL, movers by the clock, the pack's sun with a two-step shadow map for p.sun, the engine's fog
// and its ACES curve. It stands in for the engine, so a zone can be looked at before the cook exists.
// Each copy uses the light and air of its own space; the sky is that of the space the camera is in.
// Not here: lamps, pictures behind screen materials (they get the plain sky), p.sky (always 1), far shapes.
//   /?pack=cratefall[&eye=x,y,z&at=x,y,z&fov=56&time=0&fresh]   drag to look, WASD QE to fly, shift = fast
const q = new URLSearchParams(location.search), say = document.getElementById('say'), canvas = document.getElementById('c');
const list = (name, or) => (q.get(name)?.split(',').map(Number) ?? or);
const fail = (e) => { window.__error = String(e?.stack ?? e); say.textContent = window.__error; throw e; };
addEventListener('unhandledrejection', (e) => fail(e.reason));

const buf = await (await fetch(`/out/${q.get('pack') ?? 'cratefall'}.wspack`)).arrayBuffer();
const jsonBytes = new DataView(buf).getUint32(8, true), pack = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, jsonBytes)));
const base = 16 + Math.ceil(jsonBytes / 16) * 16;
if (q.has('fresh')) { const now = await (await fetch('/shaders.json')).json(); for (const s of pack.shaders) s.wgsl = now[s.name] ?? s.wgsl; }
const floats = (r, per) => new Float32Array(buf, base + r.at, r.n * per), ints = (r) => new Uint32Array(buf, base + r.at, r.n);

const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
const gpu = await adapter.requestDevice({ requiredLimits: { maxBufferSize: adapter.limits.maxBufferSize, maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxSampledTexturesPerShaderStage: Math.min(24, adapter.limits.maxSampledTexturesPerShaderStage) } });
gpu.addEventListener('uncapturederror', (e) => { console.error(e.error.message); window.__error ??= e.error.message; });
const context = canvas.getContext('webgpu'), screenFormat = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device: gpu, format: screenFormat });
const helpers = await (await fetch('/helpers.wgsl')).text();

// ---- points: 40 bytes each ----
const half = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return (v) => { f[0] = v; const x = u[0], s = (x >>> 16) & 0x8000, e = (x >>> 23) & 255, m = x & 0x7fffff; if (e < 103) return s; if (e < 113) return s | (((m | 0x800000) >> (126 - e)) + 0) ; if (e > 142) return s | 0x7bff; return s | ((e - 112) << 10) | (m >> 13); }; })();
let points = 0, corners = 0;
const meshes = pack.meshes.map((m) => { const r = { first: points, start: corners, count: m.idx.n }; points += m.pos.n; corners += m.idx.n; return r; });
const STRIDE = 40, vbuf = gpu.createBuffer({ size: points * STRIDE, usage: 32 | 8 }), ibuf = gpu.createBuffer({ size: corners * 4, usage: 16 | 8 });
pack.meshes.forEach((m, k) => {
  const n = m.pos.n, raw = new ArrayBuffer(n * STRIDE), f = new Float32Array(raw), b = new Int8Array(raw), h = new Uint16Array(raw), pos = floats(m.pos, 3), nrm = m.nrm && floats(m.nrm, 3), uv = m.uv && floats(m.uv, 2), col = m.col && floats(m.col, 4), extra = [];
  for (const e of m.extra ?? []) { const d = floats(e.data, e.size); for (let j = 0; j < e.size; j++) extra.push([d, e.size, j]); }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const o = i * 10;
    for (let j = 0; j < 3; j++) { const v = pos[i * 3 + j]; f[o + j] = v; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; b[i * 40 + 12 + j] = nrm ? Math.round(nrm[i * 3 + j] * 127) : j === 1 ? 127 : 0; }
    if (uv) { f[o + 4] = uv[i * 2]; f[o + 5] = uv[i * 2 + 1]; }
    for (let j = 0; j < 4; j++) h[i * 20 + 12 + j] = half(col ? col[i * 4 + j] : 1);
    for (let j = 0; j < extra.length && j < 4; j++) { const [d, s, c] = extra[j]; h[i * 20 + 16 + j] = half(d[i * s + c]); }
  }
  gpu.queue.writeBuffer(vbuf, meshes[k].first * STRIDE, raw); gpu.queue.writeBuffer(ibuf, meshes[k].start * 4, ints(m.idx));
  meshes[k].centre = lo.map((v, j) => (v + hi[j]) / 2); meshes[k].radius = Math.hypot(...lo.map((v, j) => (hi[j] - v) / 2));
});
const vertexLayout = { arrayStride: STRIDE, attributes: [['float32x3', 0], ['snorm8x4', 12], ['float32x2', 16], ['float16x4', 24], ['float16x4', 32]].map(([format, offset], i) => ({ format, offset, shaderLocation: i })) };

// ---- copies: four rows and a tint, 80 bytes ----
const copies = pack.instances.reduce((n, g) => n + g.xf.n, 0), rows = new Float32Array(copies * 20);
let at = 0;
const groups = pack.instances.map((g) => {
  const xf = floats(g.xf, 12), tint = g.tint && floats(g.tint, 4), first = at, me = meshes[g.mesh], c = me.centre;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < g.xf.n; i++, at++) {
    rows.set(xf.subarray(i * 12, i * 12 + 12), at * 20); if (tint) rows.set(tint.subarray(i * 4, i * 4 + 4), at * 20 + 12); else rows.fill(1, at * 20 + 12, at * 20 + 16);
    rows[at * 20 + 16] = g.mover ?? -1; rows[at * 20 + 17] = (at * .6180339) % 1; rows[at * 20 + 18] = g.kind === 'plant' ? 1 : 0;
    const x = xf.subarray(i * 12, i * 12 + 12), s = Math.cbrt(Math.abs(x[0] * (x[5] * x[10] - x[6] * x[9]) - x[1] * (x[4] * x[10] - x[6] * x[8]) + x[2] * (x[4] * x[9] - x[5] * x[8]))) * 1.3;
    for (let j = 0; j < 3; j++) { const v = x[j * 4] * c[0] + x[j * 4 + 1] * c[1] + x[j * 4 + 2] * c[2] + x[j * 4 + 3]; lo[j] = Math.min(lo[j], v - s * me.radius); hi[j] = Math.max(hi[j], v + s * me.radius); }
  }
  return { ...me, space: g.space ?? 0, shade: g.shade, copies: g.xf.n, firstCopy: first, material: pack.materials[g.material], mover: g.mover ?? -1, plant: g.kind === 'plant', centre: lo.map((v, j) => (v + hi[j]) / 2), radius: Math.hypot(...lo.map((v, j) => (hi[j] - v) / 2)) + 2 };
});
// ---- fields: grown again round the camera by the contract's rule, into rows kept free after the copies. Not the engine's own hash.
const ROOM = pack.fields.length ? 90000 : 0, grown = new Float32Array(ROOM * 20);
const fields = pack.fields.map((f, number) => ({ ...f, number, tall: f.tall && new Uint8Array(buf, base + f.tall.at, f.w * f.h), tint: f.tint && new Uint8Array(buf, base + f.tint.at, f.w * f.h * 4), density: new Uint8Array(buf, base + f.density.at, f.w * f.h), height: floats(f.height, 1),
  groups: f.meshes.map((m) => { const g = { ...meshes[m], space: f.space, copies: 0, firstCopy: 0, material: pack.materials[f.material], mover: -1, field: true, centre: [0, 0, 0], radius: 0 }; groups.push(g); return g; }) }));
const pcg = (v) => { const s = (Math.imul(v, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return ((w >>> 22) ^ w) >>> 0; };
function growAll(eye) {
  let n = 0;
  for (const f of fields) {
    const lists = f.groups.map(() => []), last = f.step * (f.w - 1), deep = f.step * (f.h - 1), each = Math.round(f.perM2 * 64), R = f.reach;
    const read = (a, u, v) => { const i = Math.min(f.w - 2, Math.floor(u)), j = Math.min(f.h - 2, Math.floor(v)), s = u - i, t = v - j, o = j * f.w + i; return (a[o] * (1 - s) + a[o + 1] * s) * (1 - t) + (a[o + f.w] * (1 - s) + a[o + f.w + 1] * s) * t; };
    for (let tz = Math.floor(Math.max(f.origin[1], eye[2] - R) / 8); tz * 8 < Math.min(f.origin[1] + deep, eye[2] + R); tz++) for (let tx = Math.floor(Math.max(f.origin[0], eye[0] - R) / 8); tx * 8 < Math.min(f.origin[0] + last, eye[0] + R); tx++) for (let i = 0; i < each; i++) {
      let h = pcg((pack.zone.seed * 31 + f.number * 7919 + tx * 1973 + tz * 9277 + i * 26699) | 0); const roll = () => (h = pcg(h)) / 4294967296, rank = roll(), x = tx * 8 + roll() * 8, z = tz * 8 + roll() * 8, u = (x - f.origin[0]) / f.step, v = (z - f.origin[1]) / f.step;
      if (u < 0 || v < 0 || u > f.w - 1 || v > f.h - 1 || roll() * 255 >= read(f.density, u, v)) continue;
      const y = read(f.height, u, v), d = Math.hypot(x - eye[0], y - eye[1], z - eye[2]), stay = d <= R / 8 ? 1 : (R / 8 / d) ** 1.5 * Math.min(1, (R - d) / (R * .2)); if (rank > stay) continue;
      const shrink = Math.min(1, (stay - rank) / (.2 * stay)), wide = Math.min(3, Math.sqrt(1 / Math.max(.05, stay))), k = Math.floor(roll() * lists.length), share = f.tall ? read(f.tall, u, v) / 255 : roll(), s = (f.size[0] + (f.size[1] - f.size[0]) * share) * shrink, a = roll() * 6.2832;
      const e = .5, nx = (read(f.height, Math.max(0, u - e), v) - read(f.height, Math.min(f.w - 1, u + e), v)) / f.step * (1 - f.upright), nz = (read(f.height, u, Math.max(0, v - e)) - read(f.height, u, Math.min(f.h - 1, v + e))) / f.step * (1 - f.upright), l = 1 / Math.hypot(nx, 1, nz), Y = [nx * l, l, nz * l];
      let X = [Math.cos(a), 0, -Math.sin(a)]; const q = X[0] * Y[0] + X[2] * Y[2]; X = X.map((c, j) => c - q * Y[j]); const m = Math.hypot(...X); X = X.map((c) => c / m); const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]], w = s * wide, p = [x, y, z];
      const c = f.tint ? (Math.round(v) * f.w + Math.round(u)) * 4 : 0, row = [];
      for (let j = 0; j < 3; j++) row.push(X[j] * w, Y[j] * s, Z[j] * w, p[j]);
      row.push(...(f.tint ? [0, 1, 2].map((j) => f.tint[c + j] / 255) : [1, 1, 1]), 1, -1, rank, 0, 0); lists[k].push(row);
    }
    lists.forEach((list, k) => { const g = f.groups[k]; g.firstCopy = copies + n; g.copies = Math.min(list.length, ROOM - n); for (let i = 0; i < g.copies; i++) grown.set(list[i], (n + i) * 20); n += g.copies; if (g.copies < list.length) console.error(`field ${f.name}: more plants than the preview has room for`); });
  }
  gpu.queue.writeBuffer(copyBuf, copies * 80, grown, 0, n * 20);
}
const store = (data, usage = 128) => { const b = gpu.createBuffer({ size: Math.max(80, data.byteLength), usage: usage | 8 }); if (data.byteLength) gpu.queue.writeBuffer(b, 0, data); return b; };
const all = new Float32Array(rows.length + grown.length); all.set(rows); const copyBuf = store(all), moverBuf = gpu.createBuffer({ size: Math.max(1, pack.movers.length) * 48, usage: 128 | 8 });
const liveBuf = store(Float32Array.from([...pack.live.map((l) => l.value), 0]));

// ---- textures ----
const sampler = { repeat: gpu.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 }), clamp: gpu.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 }) };
const textures = pack.textures.map((t) => {
  let w = t.w, h = t.h, data = new Uint8Array(buf, base + t.rgba.at, w * h * 4); const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const tex = gpu.createTexture({ size: [w, h], mipLevelCount: levels, format: t.srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', usage: 4 | 2 });
  for (let l = 0; l < levels; l++) {
    gpu.queue.writeTexture({ texture: tex, mipLevel: l }, data, { bytesPerRow: w * 4 }, [w, h]);
    const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), next = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { const X = Math.min(w - 1, x * 2 + 1), Y = Math.min(h - 1, y * 2 + 1); next[(y * W + x) * 4 + c] = (data[(y * 2 * w + x * 2) * 4 + c] + data[(y * 2 * w + X) * 4 + c] + data[(Y * w + x * 2) * 4 + c] + data[(Y * w + X) * 4 + c] + 2) >> 2; }
    w = W; h = H; data = next;
  }
  return { view: tex.createView(), wrap: t.wrap };
});
const blank = (() => { const t = gpu.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 6 }); gpu.queue.writeTexture({ texture: t }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1]); return { view: t.createView(), wrap: 'repeat' }; })();

// ---- the shell round a zone's functions ----
const SLOTS = 16, SHELL = /* wgsl */ `
struct Frame { vp: mat4x4f, sun: array<mat4x4f, 2>, eye: vec4f, right: vec4f, up: vec4f, forward: vec4f, fade: vec4f }
struct ZoneRow { sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f, sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f }
struct MaterialRow { p: array<vec4f, 8>, tex: array<vec4u, 4> }
struct VertexIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, origin: vec3f, seed: f32, time: f32, eye: vec3f }
struct PixelIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32, ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f, air: f32 }
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }
struct Far { bend: vec3f, tone: vec3f, sun: f32 }
struct Copy { r0: vec4f, r1: vec4f, r2: vec4f, tint: vec4f, more: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> zone: ZoneRow;
@group(0) @binding(2) var<storage, read> copies: array<Copy>;
@group(0) @binding(3) var<storage, read> movers: array<mat3x4f>;
@group(0) @binding(4) var<storage, read> live: array<f32>;
@group(1) @binding(0) var<uniform> material: MaterialRow;
fn ws_live(i: u32) -> f32 { return live[i]; }
`;
const PIXEL = /* wgsl */ `
@group(0) @binding(5) var shade: texture_depth_2d_array;
@group(0) @binding(6) var shade_s: sampler_comparison;
${Array.from({ length: SLOTS }, (_, i) => `@group(1) @binding(${1 + i * 2}) var t${i}: texture_2d<f32>; ${i < 14 ? `@group(1) @binding(${2 + i * 2}) var s${i}: sampler;` : ''}`).join('\n')}
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  switch (slot) { ${Array.from({ length: SLOTS }, (_, i) => `case ${i}u: { return textureSampleGrad(t${i}, s${i === 14 ? 13 : i === 15 ? 0 : i}, uv, dx, dy); }`).join(' ')} default: { return vec4f(1.0); } }
}
fn ws_screen(p: PixelIn, bend: vec2f) -> vec3f { let r = reflect(-p.view, normalize(vec3f(bend.x, 1.0, bend.y))); return ws_sky(zone.sky_zenith.rgb, zone.sky_horizon.rgb, zone.sky_ground.rgb, vec3f(r.x, abs(r.y), r.z)); }
fn sun_at(pos: vec3f, n: vec3f, at: vec2f) -> f32 {
  let turn = fract(52.9829189 * fract(dot(at, vec2f(.06711056, .00583715)))) * 6.2831853;
  let r = mat2x2f(cos(turn), sin(turn), -sin(turn), cos(turn));
  for (var k = 0; k < 2; k++) {
    let bias = select(.5, .12, k == 0);
    let q = (frame.sun[k] * vec4f(pos + n * bias * (1.6 - clamp(dot(n, zone.sun_dir.xyz), 0.0, 1.0)), 1.0)).xyz;
    let e = max(abs(q.x), abs(q.y));
    if (e < .97 && q.z > 0.0 && q.z < 1.0) {
      let uv = q.xy * vec2f(.5, -.5) + .5;
      var s = 0.0;
      for (var i = 0; i < 8; i++) { let a = f32(i) * 2.4; s += textureSampleCompareLevel(shade, shade_s, uv + r * vec2f(cos(a), sin(a)) * sqrt(f32(i) / 8.0) * frame.fade.zw[k], k, q.z - .0012); }
      return s / 8.0;
    }
  }
  return 1.0;
}
fn ws_air(pos: vec3f, view: vec3f, dist: f32) -> f32 { let way = select(view, vec3f(1e-6), abs(view) < vec3f(1e-6)); let a = (vec3f(-250.0, -250.0, -250.0) - pos) / way; let b = (vec3f(250.0) - pos) / way; let into = min(a, b); let out = max(a, b); let leaves = min(out.x, min(out.y, out.z)); return select(clamp(leaves, 0.0, dist), 0.0, leaves < max(into.x, max(into.y, into.z))); }
fn ws_fog(c: vec3f, d: f32, y: f32, z: ZoneRow) -> vec3f {
  let k = z.fog.w * max(0.0, d - z.sun_dir.w); var keep = exp(-k * k);
  if (z.sky_zenith.w > 0.0) { let a = y / z.sky_horizon.w; let e = frame.eye.y / z.sky_horizon.w; let s = a - e; keep *= exp(-z.sky_zenith.w * d * select((exp(-e) - exp(-a)) / s, exp(-a), abs(s) < 1e-3)); }
  return mix(z.fog.rgb, c, max(z.amb_up.w, keep)); }
fn ws_shade(s: Surface, p: PixelIn, z: ZoneRow) -> vec3f {
  if (s.lit >= .5) { return s.color + s.glow; }
  // The engine's own light (crates/gpu/src/wgsl/shade.wgsl), highlights included.
  var light = s.color * (1.0 - s.metal) * mix(z.amb_down.rgb, z.amb_up.rgb, s.nrm.y * .5 + .5) / 3.14159265 + s.glow;
  let ndl = dot(s.nrm, z.sun_dir.xyz);
  if (ndl > 0.0) {
    let h = normalize(z.sun_dir.xyz + p.view); let ndv = max(dot(s.nrm, p.view), 1e-3); let ndh = max(dot(s.nrm, h), 0.0); let a2 = pow(max(s.rough, 0.05), 4.0); let d = ndh * ndh * (a2 - 1.0) + 1.0;
    let vis = 0.5 / max(ndl * sqrt(a2 + (1.0 - a2) * ndv * ndv) + ndv * sqrt(a2 + (1.0 - a2) * ndl * ndl), 1e-5);
    let f0 = mix(vec3f(0.04), s.color, s.metal); let fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(p.view, h), 0.0), 5.0);
    light += z.sun_col.rgb * p.sun * ndl * (s.color * (1.0 - s.metal) + fresnel * (vis * a2 / (d * d))) / 3.14159265;
  }
  return light;
}`;
const vertex = (move) => /* wgsl */ `
struct V { @builtin(position) clip: vec4f, @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) extra: vec4f, @location(5) @interpolate(flat) seed: f32, @location(6) @interpolate(flat) origin: vec3f }
struct P { @location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) extra: vec4f }
fn place(a: P, i: u32) -> V {
  let c = copies[i];
  var pos = vec3f(dot(c.r0, vec4f(a.pos, 1.0)), dot(c.r1, vec4f(a.pos, 1.0)), dot(c.r2, vec4f(a.pos, 1.0)));
  var nrm = normalize(vec3f(dot(cross(c.r1.xyz, c.r2.xyz), a.nrm.xyz), dot(cross(c.r2.xyz, c.r0.xyz), a.nrm.xyz), dot(cross(c.r0.xyz, c.r1.xyz), a.nrm.xyz)));
  var origin = vec3f(c.r0.w, c.r1.w, c.r2.w);
  if (c.more.x >= 0.0) { let m = movers[u32(c.more.x)]; pos = vec4f(pos, 1.0) * m; nrm = vec4f(nrm, 0.0) * m; origin = vec4f(origin, 1.0) * m; }
  if (c.more.z > 0.0) { let d = distance(origin, frame.eye.xyz); pos = origin + (pos - origin) * ((1.0 - smoothstep(frame.fade.x, frame.fade.y, d)) * smoothstep(.83, 2.19, d)); }
  ${move ? `{ let o = ${move}(VertexIn(pos, nrm, a.uv, a.col * c.tint, a.extra, origin, c.more.y, frame.eye.w, frame.eye.xyz), material, zone); pos += o * min(1.0, 2.0 / max(length(o), 1e-4)); }` : ''}
  return V(frame.vp * vec4f(pos, 1.0), pos, nrm, a.uv, a.col * c.tint, a.extra, c.more.y, origin);
}
@vertex fn vs(a: P, @builtin(instance_index) i: u32) -> V { return place(a, i); }
override LAYER: u32 = 0u;
@vertex fn vs_shade(a: P, @builtin(instance_index) i: u32) -> @builtin(position) vec4f { return frame.sun[LAYER] * vec4f(place(a, i).pos, 1.0); }
struct M { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn vs_mask(a: P, @builtin(instance_index) i: u32) -> M { return M(frame.sun[LAYER] * vec4f(place(a, i).pos, 1.0), a.uv); }`;
const pixelIn = `let d = frame.eye.xyz - v.pos; let dist = length(d); let n = normalize(v.nrm) * select(-1.0, 1.0, front);
  let p = PixelIn(v.pos, n, v.uv, v.col, v.extra, d / max(dist, 1e-4), dist, sun_at(v.pos, n, v.clip.xy), 1.0, frame.eye.w, v.seed, dpdx(v.uv), dpdy(v.uv), dpdx(v.pos), dpdy(v.pos), v.origin, front, v.clip.xy, ws_air(v.pos, d / max(dist, 1e-4), dist));`;
const fragment = (surface, m) => /* wgsl */ `
@fragment fn fs(v: V, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  ${pixelIn}
  let s = ${surface};
  ${m.alpha === 'mask' ? `if (s.alpha < ${m.cutoff ?? .5}) { discard; }` : ''}
  return vec4f(${m.fog === false ? 'ws_shade(s, p, zone)' : 'ws_fog(ws_shade(s, p, zone), p.air, v.pos.y, zone)'} * zone.sun_col.w, ${m.alpha === 'blend' || m.alpha === 'add' ? 's.alpha' : 'zone.sky_ground.w'});
}
@fragment fn fs_mask(v: M) { if (textureSample(t0, s0, v.uv).a < .37) { discard; } }`;

const stage = 1 | 2, frameLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: stage, buffer: {} }, { binding: 1, visibility: stage, buffer: {} }, ...[2, 3, 4].map((binding) => ({ binding, visibility: stage, buffer: { type: 'read-only-storage' } })), { binding: 5, visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: 6, visibility: 2, sampler: { type: 'comparison' } }] });
const shadeLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: stage, buffer: {} }, { binding: 1, visibility: stage, buffer: {} }, ...[2, 3, 4].map((binding) => ({ binding, visibility: stage, buffer: { type: 'read-only-storage' } }))] });
const materialLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: stage, buffer: {} }, ...Array.from({ length: SLOTS * 2 }, (_, i) => (i % 2 ? { binding: 1 + i, visibility: 2, sampler: {} } : { binding: 1 + i, visibility: 2, texture: {} })).filter((e) => e.texture || e.binding < 30)] });
const layout = gpu.createPipelineLayout({ bindGroupLayouts: [frameLayout, materialLayout] }), shadeOnly = gpu.createPipelineLayout({ bindGroupLayouts: [shadeLayout, materialLayout] });
const SAMPLES = 4, LIGHT = 'rgba16float', DEPTH = 'depth32float', SHADE = 4096;
const compile = async (code, name) => { const module = gpu.createShaderModule({ code, label: name }), info = await module.getCompilationInfo(); const bad = info.messages.filter((m) => m.type === 'error'); if (bad.length) fail(new Error(`${name}: ${bad.slice(0, 3).map((m) => `${m.message} at "${code.split('\n')[m.lineNum - 1]?.trim()}"`).join('\n')}`)); return module; };

const pipelines = new Map(), wait = [];
const pipelineFor = (m) => {
  const shader = m.surface ? pack.shaders[m.surface.shader] : null, key = `${shader?.name ?? 'standard'} ${m.side} ${m.alpha} ${m.cutoff ?? ''} ${m.fog ?? ''}`;
  let set = pipelines.get(key); if (set) return set;
  pipelines.set(key, (set = {}));
  wait.push((async () => {
    const move = shader && shader.maxOffset > 0 ? `move_${shader.name}` : '', call = shader ? `surface_${shader.name}(p, material, zone)` : 'Surface(v.col.rgb * material.p[0].rgb, 1.0, n, 1.0, material.p[1].rgb, 0.0, 0.0)';
    const module = await compile(`${helpers}\n${SHELL}\n${PIXEL}\n${shader?.wgsl ?? ''}\n${vertex(move)}\n${fragment(call, m)}`, key), clear = m.alpha === 'blend' || m.alpha === 'add', cullMode = m.side === 'double' ? 'none' : 'back';
    const blend = clear ? { color: { srcFactor: 'src-alpha', dstFactor: m.alpha === 'add' ? 'one' : 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } : undefined;
    set.draw = await gpu.createRenderPipelineAsync({ layout, vertex: { module, entryPoint: 'vs', buffers: [vertexLayout] }, fragment: { module, entryPoint: 'fs', targets: [{ format: LIGHT, ...(blend ? { blend } : {}) }] }, primitive: { cullMode }, depthStencil: { format: DEPTH, depthCompare: 'greater', depthWriteEnabled: !clear }, multisample: { count: SAMPLES } });
    if (!clear) set.shade = await Promise.all([0, 1].map((LAYER) => gpu.createRenderPipelineAsync({ layout: m.alpha === 'mask' ? shadeOnly : shadeOnly, vertex: { module, entryPoint: m.alpha === 'mask' ? 'vs_mask' : 'vs_shade', constants: { LAYER }, buffers: [vertexLayout] }, ...(m.alpha === 'mask' ? { fragment: { module, entryPoint: 'fs_mask', targets: [] } } : {}), primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthCompare: 'less', depthWriteEnabled: true, depthBias: 1, depthBiasSlopeScale: 1.5 } })));
  })());
  return set;
};
const bindings = new Map();
const bindFor = (material) => {
  let b = bindings.get(material); if (b) return b;
  const s = material.surface, row = new Float32Array(48); if (s) row.set(s.params); else { row.set(material.standard.color); row.set(material.standard.emissive, 4); }
  const pics = Array.from({ length: SLOTS }, (_, i) => textures[s?.textures[i]] ?? blank);
  bindings.set(material, (b = gpu.createBindGroup({ layout: materialLayout, entries: [{ binding: 0, resource: { buffer: store(row, 64) } }, ...pics.flatMap((t, i) => [{ binding: 1 + i * 2, resource: t.view }, ...(i < 14 ? [{ binding: 2 + i * 2, resource: sampler[t.wrap] }] : [])])] })));
  return b;
};
for (const g of groups) { g.pipes = pipelineFor(g.material); g.bind = bindFor(g.material); }
const space = pack.spaces[0], skyLook = pack.materials[space.sky.material], skyShader = skyLook ? pack.shaders[skyLook.surface.shader] : null;
const skyBind = bindFor(skyLook ?? pack.materials[0]);
const FULL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> S { let at = vec2f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0); return S(vec4f(at, 0.0, 1.0), at); }`;
const skyModule = await compile(`${helpers}\n${SHELL}\n${PIXEL}\n${skyShader?.wgsl ?? ''}
struct S { @builtin(position) clip: vec4f, @location(0) at: vec2f }
${FULL}
@fragment fn fs(v: S) -> @location(0) vec4f { let d = normalize(frame.forward.xyz + frame.right.xyz * v.at.x + frame.up.xyz * v.at.y); let zero = vec2f(0.0);
  ${skyShader ? `let s = surface_${skyShader.name}(PixelIn(frame.eye.xyz, d, zero, vec4f(1.0), vec4f(0.0), -d, 1e6, 1.0, 1.0, frame.eye.w, 0.0, zero, zero, vec3f(0.0), vec3f(0.0), vec3f(0.0), true, v.clip.xy, 1e6), material, zone); let c = s.color + s.glow;` : 'let c = ws_sky(zone.sky_zenith.rgb, zone.sky_horizon.rgb, zone.sky_ground.rgb, d);'}
  return vec4f(c * zone.sun_col.w, zone.sky_ground.w); }`, 'sky');
const skyPipe = await gpu.createRenderPipelineAsync({ layout, vertex: { module: skyModule, entryPoint: 'vs' }, fragment: { module: skyModule, entryPoint: 'fs', targets: [{ format: LIGHT }] }, depthStencil: { format: DEPTH, depthCompare: 'greater-equal', depthWriteEnabled: false }, multisample: { count: SAMPLES } });
// ---- the engine's own glow: down through five sizes, then up again, adding
// The engine's glow, but for one place with one strength, which this viewer keeps in alpha; the engine looks it up in a table.
const OVER = `fn ws_over(at: vec2i, size: vec2i) -> vec3f {
  let c = clamp(textureLoad(ws_from, clamp(at, vec2i(0), size - 1), 0), vec4f(0.0), vec4f(16384.0)); let most = max(c.r, max(c.g, c.b));
  if (most <= 1.0) { return vec3f(0.0); } return c.rgb * ((most - 1.0) / most * c.a); }
`;
const bloom = (await (await fetch('/bloom.wgsl')).text()).replace(/^.*var<uniform> ws_looks.*$/m, '').replace(/fn ws_over[^]*?\n}\n/, OVER)
  .replace(/^\/\/ The wide glow[^]*?(?=^@fragment fn down)/m, '').replace('ws_looks[PICTURE].xy', 'textureDimensions(ws_from)');
const GLOW = 5, glowModule = await compile(bloom, 'glow'), glowLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: {} }, { binding: 1, visibility: 2, sampler: {} }] });
const glowPipe = Object.fromEntries(['first', 'down', 'up'].map((entryPoint) => [entryPoint, gpu.createRenderPipeline({ layout: gpu.createPipelineLayout({ bindGroupLayouts: [glowLayout] }), vertex: { module: glowModule }, fragment: { module: glowModule, entryPoint, targets: [{ format: LIGHT, ...(entryPoint === 'up' ? { blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } } : {}) }] } })]));
const toneModule = await compile(`@group(0) @binding(0) var light: texture_2d<f32>;
@group(0) @binding(1) var glow: texture_2d<f32>;
@group(0) @binding(2) var smooth_s: sampler;
struct S { @builtin(position) clip: vec4f, @location(0) at: vec2f }
${FULL}
fn aces(c: vec3f) -> vec3f { let a = mat3x3f(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777); let b = mat3x3f(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  let v = a * (c / .6); return clamp(b * ((v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081)), vec3f(0.0), vec3f(1.0)); }
@group(0) @binding(3) var grade_t: texture_3d<f32>;
@fragment fn fs(v: S) -> @location(0) vec4f {
  let l = textureLoad(light, vec2u(v.clip.xy), 0).rgb + textureSampleLevel(glow, smooth_s, v.clip.xy / vec2f(textureDimensions(light)), 0.0).rgb;
  let g = textureSampleLevel(grade_t, smooth_s, (clamp((log2(max(l, vec3f(0.0)) + exp2(-10.0)) + 10.0) / 16.0, vec3f(0.0), vec3f(1.0)) * 31.0 + 0.5) / 32.0, 0.0).rgb;
  let c = aces(l); return vec4f(select(select(1.055 * pow(c, vec3f(1.0 / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)), g, textureDimensions(grade_t).x > 1u), 1.0); }`, 'tone');
const gradeOf = (s) => { const n = s.grade ? 32 : 1, t = gpu.createTexture({ size: [n, n, n], dimension: '3d', format: 'rgba8unorm', usage: 6 });
  if (s.grade) gpu.queue.writeTexture({ texture: t }, new Uint8Array(buf, base + s.grade.at, 32 ** 3 * 4), { bytesPerRow: 128, rowsPerImage: 32 }, [32, 32, 32]); return t.createView(); };
const tonePipe = gpu.createRenderPipeline({ layout: 'auto', vertex: { module: toneModule }, fragment: { module: toneModule, targets: [{ format: screenFormat }] } });
await Promise.all(wait);

const rowOf = (s) => { const r = new Float32Array(32);
  r.set([...(s.sun?.dir ?? [0, 1, 0]), s.fog.start], 0); r.set([...(s.sun?.color ?? [0, 0, 0]), s.exposure], 4);
  r.set([...s.sky.zenith, s.fog.low?.density ?? 0], 8); r.set([...s.sky.horizon, s.fog.low?.height ?? 1], 12); r.set([...s.sky.ground, s.glow ?? 0], 16); r.set([...s.ambient.up, s.fog.most ? 1 - s.fog.most : 0], 20); r.set(s.ambient.down, 24); r.set([...s.fog.color, s.fog.density], 28); return r; };
const z = rowOf(space), zoneBufs = pack.spaces.map((s) => store(rowOf(s), 64)), frameBuf = gpu.createBuffer({ size: 320, usage: 64 | 8 });
const shadeTex = gpu.createTexture({ size: [SHADE, SHADE, 2], format: DEPTH, usage: 16 | 4 });
const common = (zoneBuf) => [{ binding: 0, resource: { buffer: frameBuf } }, { binding: 1, resource: { buffer: zoneBuf } }, { binding: 2, resource: { buffer: copyBuf } }, { binding: 3, resource: { buffer: moverBuf } }, { binding: 4, resource: { buffer: liveBuf } }];
const shadeBind = gpu.createBindGroup({ layout: shadeLayout, entries: common(zoneBufs[0]) });
const frameBinds = zoneBufs.map((zoneBuf) => gpu.createBindGroup({ layout: frameLayout, entries: [...common(zoneBuf), { binding: 5, resource: shadeTex.createView({ dimension: '2d-array' }) }, { binding: 6, resource: gpu.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' }) }] }));

// ---- sums ----
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const poses = new Float32Array(Math.max(1, pack.movers.length) * 12), keys = pack.movers.map((m) => floats(m.keys, 8));
function moveAll(time) {
  pack.movers.forEach((m, i) => {
    const k = keys[i], n = k.length / 8, raw = m.kind === 'track' ? time / m.period + m.phase : 0, t = raw - Math.floor(raw); let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (k[mid * 8] <= t) lo = mid; else hi = mid - 1; }
    const a = lo * 8, b = Math.min(n - 1, lo + 1) * 8, span = k[b] - k[a]; let f = span > 0 ? (t - k[a]) / span : 0; if (m.ease === 'smooth') f = f * f * (3 - 2 * f);
    const p = [1, 2, 3].map((j) => k[a + j] + (k[b + j] - k[a + j]) * f); let r = [4, 5, 6, 7].map((j) => k[a + j] + (k[b + j] - k[a + j]) * f); const l = Math.hypot(...r); r = r.map((v) => v / l);
    if (m.kind === 'track' && m.wave) { const s = m.wave.metres * Math.sin(2 * Math.PI * m.wave.times * t); for (let j = 0; j < 3; j++) p[j] += m.wave.axis[j] * s; }
    if (m.kind === 'track' && m.spin) { const h = Math.PI * m.spin.turnsPerPeriod * t; r = mulQ(r, [...m.spin.axis.map((v) => v * Math.sin(h)), Math.cos(h)]); }
    const [x, y, w, u] = r; let o = [1 - 2 * (y * y + w * w), 2 * (x * y - w * u), 2 * (x * w + y * u), p[0], 2 * (x * y + w * u), 1 - 2 * (x * x + w * w), 2 * (y * w - x * u), p[1], 2 * (x * w - y * u), 2 * (y * w + x * u), 1 - 2 * (x * x + y * y), p[2]];
    if (m.parent >= 0) { const q = poses.subarray(m.parent * 12, m.parent * 12 + 12), c = o; o = []; for (let j = 0; j < 3; j++) for (let e = 0; e < 4; e++) o.push(q[j * 4] * c[e] + q[j * 4 + 1] * c[4 + e] + q[j * 4 + 2] * c[8 + e] + (e === 3 ? q[j * 4 + 3] : 0)); }
    poses.set(o, i * 12);
  });
  gpu.queue.writeBuffer(moverBuf, 0, poses);
}
const cam = window.__cam = { eye: list('eye', pack.spawns[0] ? [pack.spawns[0].pos[0], pack.spawns[0].pos[1] + 6, pack.spawns[0].pos[2]] : [0, 20, 60]), at: list('at', [0, 0, 0]), fov: Number(q.get('fov') ?? 56), time: q.has('time') ? Number(q.get('time')) : null };
let targets = null;
function draw(now) {
  const w = canvas.width = innerWidth * devicePixelRatio | 0, h = canvas.height = innerHeight * devicePixelRatio | 0, time = cam.time ?? now / 1000;
  if (targets?.w !== w || targets.h !== h) { const t = (format, usage, sampleCount = 1) => gpu.createTexture({ size: [w, h], format, usage, sampleCount }).createView(); const light = t(LIGHT, 16 | 4), views = Array.from({ length: GLOW }, (_, i) => gpu.createTexture({ size: [Math.max(1, w >> i + 1), Math.max(1, h >> i + 1)], format: LIGHT, usage: 16 | 4 }).createView());
    const from = (view) => gpu.createBindGroup({ layout: glowLayout, entries: [{ binding: 0, resource: view }, { binding: 1, resource: sampler.clamp }] }), glows = [];
    for (let step = 0; step <= GLOW * 2 - 2; step++) { const up = step >= GLOW, to = up ? GLOW * 2 - 2 - step : step; glows.push({ up, view: views[to], pipe: step === 0 ? glowPipe.first : up ? glowPipe.up : glowPipe.down, bind: from(step === 0 ? light : views[up ? to + 1 : to - 1]) }); }
    targets = { glows, w, h, many: t(LIGHT, 16, SAMPLES), depth: t(DEPTH, 16, SAMPLES), light, bind: gpu.createBindGroup({ layout: tonePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: light }, { binding: 1, resource: views[0] }, { binding: 2, resource: sampler.clamp }, { binding: 3, resource: gradeOf(pack.spaces[0]) }] }) }; }
  moveAll(time);
  if (ROOM && (!cam.grown || Math.hypot(...sub(cam.grown, cam.eye)) > 3)) { growAll(cam.eye); cam.grown = [...cam.eye]; }
  const fwd = unit(sub(cam.at, cam.eye)), right = unit(cross(fwd, [0, 1, 0])), up = cross(right, fwd), ty = Math.tan(cam.fov * Math.PI / 360), tx = ty * w / h, near = .1, f = new Float32Array(80), e = cam.eye;
  const rowsVP = [[...right.map((v) => v / tx), -dot(right, e) / tx], [...up.map((v) => v / ty), -dot(up, e) / ty], [0, 0, 0, near], [...fwd, -dot(fwd, e)]];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) f[c * 4 + r] = rowsVP[r][c];
  // only the place the eye is in is drawn, and shaded by its own things from its own sun: the four indoor ones hang over and under the yard
  const inside = Math.max(0, pack.spaces.findIndex((s, i) => i && e.every((v, j) => v >= s.box[j] && v <= s.box[j + 3])));
  const sun = pack.spaces[inside].sun ? unit(pack.spaces[inside].sun.dir) : z.slice(0, 3), sx = unit(cross([0, 1, 0], sun)), sy = cross(sun, sx), sizes = [70, 330], boxes = [];
  sizes.forEach((s, k) => { const mid = k ? [0, 0, 0] : e.map((v, i) => v + fwd[i] * 45), deep = k ? 900 : 700, texel = 2 * s / SHADE, snap = (v) => Math.round(v / texel) * texel, cx = snap(dot(sx, mid)), cy = snap(dot(sy, mid)), cz = dot(sun, mid);
    const m = [[...sx.map((v) => v / s), -cx / s], [...sy.map((v) => v / s), -cy / s], [...sun.map((v) => -v / (2 * deep)), .5 + cz / (2 * deep)], [0, 0, 0, 1]]; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) f[16 + k * 16 + c * 4 + r] = m[r][c]; boxes.push({ s, cx, cy }); });
  f.set([...e, time], 48); f.set(right.map((v) => v * tx), 52); f.set(up.map((v) => v * ty), 56); f.set(fwd, 60); f.set([62, 88, 2.1 / SHADE, 1.2 / SHADE], 64);
  gpu.queue.writeBuffer(frameBuf, 0, f);
  { const r = rowOf(space); if (cam.clear) r[31] = r[11] = 0; gpu.queue.writeBuffer(zoneBufs[0], 0, r); }
  const enc = gpu.createCommandEncoder(), k1 = Math.hypot(1, tx), k2 = Math.hypot(1, ty); let calls = 0, triangles = 0;
  const seen = (g) => { if (g.space !== inside) return false; if (g.field) return g.copies > 0; if (g.mover >= 0) return true; const d = sub(g.centre, e), x = dot(d, right), y = dot(d, up), zz = dot(d, fwd); if (g.plant && Math.hypot(...d) - g.radius > 90) return false; return zz > -g.radius && Math.abs(x) - zz * tx < g.radius * k1 && Math.abs(y) - zz * ty < g.radius * k2; };
  const put = (pass, g) => { pass.setBindGroup(1, g.bind); pass.drawIndexed(g.count, g.copies, g.start, g.first, g.firstCopy); calls++; triangles += g.count / 3 * g.copies; };
  boxes.forEach((b, k) => {
    const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadeTex.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1 }), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    pass.setBindGroup(0, shadeBind); pass.setVertexBuffer(0, vbuf); pass.setIndexBuffer(ibuf, 'uint32');
    for (const g of groups) if (g.pipes.shade && g.space === inside && g.shade !== false && !g.plant && !g.field && (g.mover >= 0 || Math.abs(dot(sx, g.centre) - b.cx) < b.s + g.radius && Math.abs(dot(sy, g.centre) - b.cy) < b.s + g.radius)) { pass.setPipeline(g.pipes.shade[k]); put(pass, g); }
    pass.end();
  });
  calls = triangles = 0;
  const pass = enc.beginRenderPass({ colorAttachments: [{ view: targets.many, resolveTarget: targets.light, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'discard' }], depthStencilAttachment: { view: targets.depth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
  pass.setBindGroup(0, frameBinds[0]); pass.setVertexBuffer(0, vbuf); pass.setIndexBuffer(ibuf, 'uint32');
  const shown = groups.filter(seen), solid = shown.filter((g) => g.pipes.shade), clear = shown.filter((g) => !g.pipes.shade).sort((a, b) => (a.material.alpha === 'add') - (b.material.alpha === 'add'));
  for (const g of solid) { pass.setBindGroup(0, frameBinds[g.space]); pass.setPipeline(g.pipes.draw); put(pass, g); }
  pass.setBindGroup(0, frameBinds[inside]); pass.setPipeline(skyPipe); pass.setBindGroup(1, skyBind); pass.draw(3);
  for (const g of clear) { pass.setBindGroup(0, frameBinds[g.space]); pass.setPipeline(g.pipes.draw); put(pass, g); }
  pass.end();
  for (const g of targets.glows) { const p = enc.beginRenderPass({ colorAttachments: [{ view: g.view, loadOp: g.up ? 'load' : 'clear', storeOp: 'store' }] }); p.setPipeline(g.pipe); p.setBindGroup(0, g.bind); p.draw(3); p.end(); }
  const last = enc.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] });
  last.setPipeline(tonePipe); last.setBindGroup(0, targets.bind); last.draw(3); last.end();
  gpu.queue.submit([enc.finish()]);
  window.__stats = { calls, triangles };
}
const held = new Set(); let last = 0;
addEventListener('keydown', (e) => held.add(e.code)); addEventListener('keyup', (e) => held.delete(e.code));
canvas.addEventListener('pointermove', (e) => { if (!e.buttons) return; const d = unit(sub(cam.at, cam.eye)); let yaw = Math.atan2(d[0], d[2]) - e.movementX * .003, pitch = Math.max(-1.5, Math.min(1.5, Math.asin(d[1]) - e.movementY * .003)); const n = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; cam.at = cam.eye.map((v, i) => v + n[i]); });
window.__draw = async () => { draw(performance.now()); await gpu.queue.onSubmittedWorkDone(); };
if (q.has('still')) { await window.__draw(); say.remove(); window.__ready = true; } else {
  const loop = (now) => { const dt = Math.min(.1, (now - last) / 1000); last = now; const d = unit(sub(cam.at, cam.eye)), s = unit(cross(d, [0, 1, 0])), speed = (held.has('ShiftLeft') ? 90 : 25) * dt, go = [0, 0, 0]; for (const [key, v] of [['KeyW', d], ['KeyS', d.map((x) => -x)], ['KeyD', s], ['KeyA', s.map((x) => -x)], ['KeyE', [0, 1, 0]], ['KeyQ', [0, -1, 0]]]) if (held.has(key)) v.forEach((x, i) => { go[i] += x * speed; }); cam.eye = cam.eye.map((v, i) => v + go[i]); cam.at = cam.at.map((v, i) => v + go[i]); draw(now); say.textContent = `${(1000 / Math.max(1, dt * 1000)).toFixed(0)} fps  ${__stats.calls} draws  ${(__stats.triangles / 1e6).toFixed(1)}M triangles  ${cam.eye.map((v) => v.toFixed(0))}`; requestAnimationFrame(loop); };
  window.__ready = true; requestAnimationFrame(loop);
}
