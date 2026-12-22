// How much painted detail is there to keep from afar? For spots spread evenly over a pack's surfaces, this runs
// the zone's own shader over one pixel as seen from some distance, and compares that with one colour a point:
//   author: the corners of the triangle as the zone made it
//   cook:   the corners after every edge over 3 m is halved, up to five times. The cook only halves an edge when its
//           middle looks different, so this is the best it can do.
// Looks are worked out as crates/cook/src/evaluate.rs does: mean of four views, full sun and sky, but
// with the real distance on both sides, where the cook always says 400 m. Fog is the plain distance part of the engine's.
// PIXELS is the focal length: 2,234 rows at 60 degrees. See-through materials are laid over a light and a dark
// background, with their coverage, and the worse of the two counts.
addEventListener('unhandledrejection', (e) => { window.__error = String(e.reason?.stack ?? e.reason); });
addEventListener('error', (e) => { window.__error = e.message; });
const q = new URLSearchParams(location.search), PIXELS = 1934.7, EACH = Number(q.get('spots') ?? 4096), FAR = [240, 500, 1000], SUB = 4;
const buf = await (await fetch(`/out/${q.get('pack') ?? 'nine-dragon'}.wspack`)).arrayBuffer(), bytes = new DataView(buf).getUint32(8, true);
const pack = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, bytes))), base = 16 + Math.ceil(bytes / 16) * 16;
const floats = (r, per) => new Float32Array(buf, base + r.at, r.n * per), ints = (r) => new Uint32Array(buf, base + r.at, r.n);
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), gpu = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
gpu.addEventListener('uncapturederror', (e) => { window.__error ??= e.error.message; });
const helpers = await (await fetch('/helpers.wgsl')).text(), SLOTS = 4;

const sampler = (mode) => gpu.createSampler({ addressModeU: mode, addressModeV: mode, magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }), samplers = { repeat: sampler('repeat'), clamp: sampler('clamp-to-edge') };
const textures = pack.textures.map((t) => {
  let w = t.w, h = t.h, data = new Uint8Array(buf, base + t.rgba.at, w * h * 4); const levels = Math.floor(Math.log2(Math.max(w, h))) + 1, tex = gpu.createTexture({ size: [w, h], mipLevelCount: levels, format: t.srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', usage: 6 });
  for (let l = 0; l < levels; l++) {
    gpu.queue.writeTexture({ texture: tex, mipLevel: l }, data, { bytesPerRow: w * 4 }, [w, h]);
    const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), next = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { const X = Math.min(w - 1, x * 2 + 1), Y = Math.min(h - 1, y * 2 + 1); next[(y * W + x) * 4 + c] = (data[(y * 2 * w + x * 2) * 4 + c] + data[(y * 2 * w + X) * 4 + c] + data[(Y * w + x * 2) * 4 + c] + data[(Y * w + X) * 4 + c] + 2) >> 2; }
    w = W; h = H; data = next;
  }
  return { view: tex.createView(), wrap: t.wrap };
});
const blank = gpu.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 6 }); gpu.queue.writeTexture({ texture: blank }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1]);

const code = (name) => `${helpers}
struct ZoneRow { sun_dir: vec4f, sun_col: vec4f, sky_zenith: vec4f, sky_horizon: vec4f, sky_ground: vec4f, amb_up: vec4f, amb_down: vec4f, fog: vec4f }
struct MaterialRow { p: array<vec4f, 8>, tex: array<vec4u, 4> }
struct VertexIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, origin: vec3f, seed: f32, time: f32, eye: vec3f }
struct PixelIn { pos: vec3f, nrm: vec3f, uv: vec2f, col: vec4f, extra: vec4f, view: vec3f, dist: f32, sun: f32, sky: f32, time: f32, seed: f32, ddx_uv: vec2f, ddy_uv: vec2f, ddx_pos: vec3f, ddy_pos: vec3f, origin: vec3f, front: bool, px: vec2f }
struct Surface { color: vec3f, alpha: f32, nrm: vec3f, rough: f32, glow: vec3f, metal: f32, lit: f32 }
struct Spot { pos: vec4f, nrm: vec4f, uv: vec4f, col: vec4f, extra: vec4f, duv: vec4f, dx: vec4f, dy: vec4f }
@group(0) @binding(0) var<storage, read> spots: array<Spot>;
@group(0) @binding(1) var<storage, read_write> looks: array<vec4f>;
@group(0) @binding(2) var<uniform> material: MaterialRow;
@group(0) @binding(3) var<storage, read> zones: array<ZoneRow>;
@group(0) @binding(4) var<storage, read> live: array<f32>;
${Array.from({ length: SLOTS }, (_, i) => `@group(0) @binding(${5 + i * 2}) var t${i}: texture_2d<f32>; @group(0) @binding(${6 + i * 2}) var s${i}: sampler;`).join('\n')}
fn ws_live(i: u32) -> f32 { return live[i]; }
fn ws_tex(m: MaterialRow, slot: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { switch (slot) { ${Array.from({ length: SLOTS }, (_, i) => `case ${i}u: { return textureSampleGrad(t${i}, s${i}, uv, dx, dy); }`).join(' ')} default: { return vec4f(1.0); } } }
${pack.shaders.find((s) => s.name === name).wgsl}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&spots)) { return; }
  let s = spots[id.x]; let zone = zones[u32(s.pos.w)]; let n = normalize(s.nrm.xyz);
  let side = normalize(select(cross(n, vec3f(0.0, 1.0, 0.0)), vec3f(1.0, 0.0, 0.0), abs(n.y) > .99)); let up = cross(side, n); var sum = vec3f(0.0); var alpha = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let turn = f32(k) * 1.5707964 + .6; let view = normalize(n + (side * cos(turn) + up * sin(turn)) * .8);
    let p = PixelIn(s.pos.xyz, n, s.uv.xy, s.col, s.extra, view, s.nrm.w, 1.0, 1.0, f32(k) * 7.31, .5, s.duv.xy, s.duv.zw, s.dx.xyz, s.dy.xyz, vec3f(s.dx.w, s.dy.w, s.uv.z), true, vec2f(0.0));
    let r = surface_${name}(p, material, zone);
    sum += select(r.color * (zone.sun_col.rgb * max(dot(r.nrm, zone.sun_dir.xyz), 0.0) + mix(zone.amb_down.rgb, zone.amb_up.rgb, r.nrm.y * .5 + .5)) / 3.14159265 + r.glow, r.color + r.glow, r.lit >= .5) * .25; alpha += r.alpha * .25;
  }
  looks[id.x] = vec4f(max(sum, vec3f(0.0)) * zone.sun_col.w, alpha);
}`;
const store = (data, usage = 128) => { const b = gpu.createBuffer({ size: Math.max(80, data.byteLength), usage: usage | 8 }); gpu.queue.writeBuffer(b, 0, data); return b; };
const rows = new Float32Array(pack.spaces.length * 32);
pack.spaces.forEach((s, i) => { const o = i * 32, r = rows.subarray(o, o + 32); r.set([...(s.sun?.dir ?? [0, 1, 0]), s.fog.start], 0); r.set([...(s.sun?.color ?? [0, 0, 0]), s.exposure], 4); r.set(s.sky.zenith, 8); r.set(s.sky.horizon, 12); r.set(s.sky.ground, 16); r.set(s.ambient.up, 20); r.set(s.ambient.down, 24); r.set([...s.fog.color, s.fog.density], 28); });
const zones = store(rows), live = store(Float32Array.from([...pack.live.map((l) => l.value), 0]));
async function looksOf(m, spots) {
  const s = m.surface, module = gpu.createShaderModule({ code: code(pack.shaders[s.shader].name) }), bad = (await module.getCompilationInfo()).messages.find((x) => x.type === 'error'); if (bad) throw new Error(bad.message);
  const pipe = m.pipe ??= gpu.createComputePipeline({ layout: gpu.createPipelineLayout({ bindGroupLayouts: [gpu.createBindGroupLayout({ entries: [0, 1, 2, 3, 4].map((binding) => ({ binding, visibility: 4, buffer: { type: ['read-only-storage', 'storage', 'uniform', 'read-only-storage', 'read-only-storage'][binding] } })).concat(Array.from({ length: SLOTS * 2 }, (_, i) => (i % 2 ? { binding: 5 + i, visibility: 4, sampler: {} } : { binding: 5 + i, visibility: 4, texture: {} }))) })] }), compute: { module } });
  const n = spots.length / 32, row = new Float32Array(48); row.set(s.params);
  const input = store(spots), out = gpu.createBuffer({ size: n * 16, usage: 128 | 4 }), back = gpu.createBuffer({ size: n * 16, usage: 1 | 8 }), enc = gpu.createCommandEncoder(), pass = enc.beginComputePass();
  pass.setPipeline(pipe); pass.setBindGroup(0, gpu.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: input } }, { binding: 1, resource: { buffer: out } }, { binding: 2, resource: { buffer: store(row, 64) } }, { binding: 3, resource: { buffer: zones } }, { binding: 4, resource: { buffer: live } }, ...Array.from({ length: SLOTS }, (_, i) => { const t = textures[s.textures[i]] ?? { view: blank.createView(), wrap: 'repeat' }; return [{ binding: 5 + i * 2, resource: t.view }, { binding: 6 + i * 2, resource: samplers[t.wrap] }]; }).flat()] }));
  pass.dispatchWorkgroups(Math.ceil(n / 64)); pass.end(); enc.copyBufferToBuffer(out, 0, back, 0, n * 16); gpu.queue.submit([enc.finish()]);
  await back.mapAsync(1); const r = new Float32Array(back.getMappedRange().slice(0)); back.destroy(); input.destroy(); out.destroy(); return r;
}
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l); }, mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), blend = (t, w) => t[0].map((_, i) => t[0][i] * w[0] + t[1][i] * w[1] + t[2][i] * w[2]);
/** The screen's colour, 0 to 255. */
function shown(c) { const [r, g, b] = c.map((v) => v / .6), v = [.59719 * r + .35458 * g + .04823 * b, .076 * r + .90834 * g + .01566 * b, .0284 * r + .13383 * g + .83777 * b].map((x) => (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081)); return [1.60475 * v[0] - .53108 * v[1] - .07367 * v[2], -.10208 * v[0] + 1.10813 * v[1] - .00605 * v[2], -.00327 * v[0] - .07276 * v[1] + 1.07602 * v[2]].map((x) => { const y = Math.min(1, Math.max(0, x)); return 255 * (y <= .0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - .055); }); }
let seed = 7; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** All copies of one group, one triangle at a time. */
function* triangles(g) {
  const m = pack.meshes[g.mesh], pos = floats(m.pos, 3), idx = ints(m.idx), xf = floats(g.xf, 12);
  for (let c = 0; c < g.xf.n; c++) { const x = xf.subarray(c * 12, c * 12 + 12); for (let t = 0; t < idx.length; t += 3) {
    const at = (i) => { const o = idx[t + i] * 3, a = pos[o], b = pos[o + 1], d = pos[o + 2]; return [x[0] * a + x[1] * b + x[2] * d + x[3], x[4] * a + x[5] * b + x[6] * d + x[7], x[8] * a + x[9] * b + x[10] * d + x[11]]; };
    const p = [at(0), at(1), at(2)]; yield { p, c, t, area: len(cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2 };
  } }
}
/** Everything a point carries: place, normal, uv, colour, extra. */
function corners(g, c, t, p) {
  const m = pack.meshes[g.mesh], idx = ints(m.idx), x = floats(g.xf, 12).subarray(c * 12, c * 12 + 12), r = [[x[0], x[1], x[2]], [x[4], x[5], x[6]], [x[8], x[9], x[10]]], cof = [cross(r[1], r[2]), cross(r[2], r[0]), cross(r[0], r[1])], tint = g.tint ? [...floats(g.tint, 4).subarray(c * 4, c * 4 + 4)] : [1, 1, 1, 1], nrm = m.nrm && floats(m.nrm, 3), uv = m.uv && floats(m.uv, 2), col = m.col && floats(m.col, 4);
  return [0, 1, 2].map((k) => { const i = idx[t + k], extra = []; for (const e of m.extra ?? []) { const d = floats(e.data, e.size); for (let j = 0; j < e.size; j++) extra.push(d[i * e.size + j]); } while (extra.length < 4) extra.push(0);
    return [...p[k], ...(nrm ? unit(cof.map((w) => dot(w, [...nrm.subarray(i * 3, i * 3 + 3)]))) : [0, 1, 0]), ...(uv ? uv.subarray(i * 2, i * 2 + 2) : [0, 0]), ...(col ? col.subarray(i * 4, i * 4 + 4) : [1, 1, 1, 1]).map((v, j) => v * tint[j]), ...extra.slice(0, 4)]; });
}
const result = [];
for (const [index, material] of pack.materials.entries()) {
  if (!material.surface) continue;
  const groups = pack.instances.filter((g) => g.material === index && g.mover === undefined); if (!groups.length) continue;
  let area = 0; for (const g of groups) for (const t of triangles(g)) area += t.area; if (!area) continue;
  const at = Array.from({ length: EACH }, (_, i) => (i + random()) / EACH * area), picks = []; let sum = 0, next = 0;
  for (const g of groups) for (const t of triangles(g)) { sum += t.area; while (next < EACH && at[next] < sum) { picks.push({ g, ...t }); next++; } }
  const PER = SUB * SUB + 7, line = { drawn: 1, alpha: material.alpha, material: material.name, shader: pack.shaders[material.surface.shader].name, m2: Math.round(area), differs: {} };
  for (const far of FAR) {
    const spots = new Float32Array(picks.length * PER * 32), size = far / PIXELS, weights = [], inside = [], spaces = []; let o = 0;
    const put = (v, space, origin, duv, dx, dy) => { spots.set([v[0], v[1], v[2], space, v[3], v[4], v[5], far, v[6], v[7], origin[2], 0, ...v.slice(8, 16), ...duv, ...dx, origin[0], ...dy, origin[1]], o); o += 32; };
    seed = 99;
    for (const s of picks) {
      const V = corners(s.g, s.c, s.t, s.p), x = floats(s.g.xf, 12).subarray(s.c * 12, s.c * 12 + 12), origin = [x[3], x[7], x[11]], space = s.g.space ?? 0; let a = random(), b = random(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const w = [1 - a - b, a, b];
      // one pixel: two directions along the surface, and how every number changes along them
      const e1 = sub(V[1], V[0]), e2 = sub(V[2], V[0]), n = unit(cross(e1.slice(0, 3), e2.slice(0, 3))), X = unit(e1.slice(0, 3)), Y = cross(n, X), d1 = [dot(e1.slice(0, 3), X), 0], d2 = [dot(e2.slice(0, 3), X), dot(e2.slice(0, 3), Y)];
      const gx = e1.map((v) => v / (d1[0] || 1)), gy = e2.map((v, i) => (v - gx[i] * d2[0]) / (d2[1] || 1)), here = blend(V, w), step = size / SUB;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const u = (i + .5) * step - size / 2, v = (j + .5) * step - size / 2;
        // only where the triangle is: past its edge a picture would show its neighbour in the sheet
        const wb = w[1] + u / d1[0] - v * d2[0] / (d1[0] * d2[1]), wc = w[2] + v / d2[1]; inside.push(wb >= 0 && wc >= 0 && wb + wc <= 1);
        put(here.map((h, k) => h + (k < 3 || (k > 5 && k < 8) ? gx[k] * u + gy[k] * v : 0)), space, origin, [gx[6] * step, gx[7] * step, gy[6] * step, gy[7] * step], X.map((c) => c * step), Y.map((c) => c * step)); }
      put(here, space, origin, [gx[6] * step, gx[7] * step, gy[6] * step, gy[7] * step], X.map((c) => c * step), Y.map((c) => c * step)); inside.push(true); spaces.push(space);
      const three = (T, W) => { const c = T[0].map((_, i) => (T[0][i] + T[1][i] + T[2][i]) / 3); for (const p of T) { const r = len(sub(c.slice(0, 3), p.slice(0, 3))), u = Math.hypot(c[6] - p[6], c[7] - p[7]); put(p, space, origin, [u, 0, 0, u], X.map((q) => q * r), Y.map((q) => q * r)); } weights.push(W); };
      three(V, w);
      let T = V, W = w;
      for (let k = 0; k < 5; k++) { const L = [0, 1, 2].map((i) => len(sub(T[i].slice(0, 3), T[(i + 1) % 3].slice(0, 3)))), long = L.indexOf(Math.max(...L)); if (L[long] <= 3) break;
        // halving all three sides: which of the four pieces holds the spot?
        const m = [mid(T[0], T[1]), mid(T[1], T[2]), mid(T[2], T[0])], big = W.findIndex((v) => v >= .5);
        if (big < 0) { T = [m[1], m[2], m[0]]; W = W.map((v) => 1 - 2 * v); } else { const others = [(big + 1) % 3, (big + 2) % 3], nw = [0, 0, 0], nt = []; nt[big] = T[big]; nw[big] = 2 * W[big] - 1; for (const i of others) { nt[i] = m[(i + 1) % 3 === big ? i : big]; nw[i] = 2 * W[i]; } T = nt; W = nw; } }
      if (len(sub(blend(T, W).slice(0, 3), here.slice(0, 3))) > .01) throw new Error('the halved triangle does not hold the spot');
      three(T, W);
    }
    const got = await looksOf(material, spots), off = { author: [], cook: [] }, all = SUB * SUB + 1, solid = material.alpha === 'opaque', count = []; let drawn = 0;
    const one = (v) => Math.min(1, Math.max(0, v)), cover = (a) => (solid ? 1 : material.alpha === 'mask' ? +(a >= (material.cutoff ?? .5)) : one(a));
    picks.forEach((_, i) => {
      const o = i * PER, zone = pack.spaces[spaces[i]], fog = material.fog === false ? 1 : Math.max(zone.fog.most === undefined ? 0 : 1 - zone.fog.most, Math.exp(-((zone.fog.density * Math.max(0, far - zone.fog.start)) ** 2)));
      const at = (k) => { const q = (o + k) * 4; return [0, 1, 2].map((j) => got[q + j] * fog + zone.fog.color[j] * zone.exposure * (1 - fog)).concat(got[q + 3]); };
      // light that reaches the eye from the surface, and how much of the pixel it covers
      const sum = [0, 0, 0, 0]; let n = 0; for (let k = 0; k < all; k++) if (inside[i * all + k]) { const c = at(k), a = cover(c[3]); n++; for (let j = 0; j < 3; j++) sum[j] += c[j] * a; sum[3] += a; }
      const real = sum.map((v) => v / n), f = [0, 3].map((j) => { const c = blend([0, 1, 2].map((k) => at(all + j + k)), weights[i * 2 + j / 3]), a = cover(c[3]); return [c[0] * a, c[1] * a, c[2] * a, a]; });
      drawn += real[3]; if (!solid && real[3] < .02 && f.every((c) => c[3] < .02)) return;
      count.push(1); const over = (c, b) => shown([0, 1, 2].map((j) => c[j] + b * (material.alpha === 'add' ? 1 : 1 - c[3])));
      ['author', 'cook'].forEach((who, j) => off[who].push(Math.max(...(solid ? [0] : [.02, .5]).flatMap((b) => { const w = over(real, b), h = over(f[j], b); return w.map((v, k) => Math.abs(v - h[k])); }))));
    });
    line.drawn = drawn / picks.length; line.counts = count.length / picks.length; const over = (d, t) => d.filter((v) => v > t).length / (d.length || 1);
    line.differs[far] = Object.fromEntries(Object.entries(off).map(([who, d]) => [who, Object.fromEntries([10, 25, 50].map((t) => [t, over(d, t)]))]));
  }
  result.push(line);
}
window.__result = result; window.__ready = true;
