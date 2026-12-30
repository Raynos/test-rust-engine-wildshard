// A trial, no engine code: a corner hands on only its place and two numbers. Before each pass of the world a compute step sorts the visible
// clusters by their list and writes their finished corners, 52 bytes each, close together in a store of a fixed size. A pixel reads the
// three of its triangle and mixes them. It stands in front of a built page's `worker.js`: README.md.
// In the console it says HONEST and its numbers: `made` and `failed` shaders, `points` the most corners in one picture.
(() => {
  if (!self.GPUDevice) return;
  const L = { made: 0, failed: 0, writers: 0, passes: 0, draws: 0, points: 0, faults: [] }, D = GPUDevice.prototype, WORDS = 13, ROWS = 131072, POINTS = 4000000;
  const fault = (x) => { if (L.faults.length < 6) L.faults.push(String(x).slice(0, 400)); };
  const FS = '@fragment fn fs(packed: Packed, @builtin(front_facing) front: bool)', LET = 'let v = ws_unpack(packed);';
  const MORE = `
@group(1) @binding(0) var<storage, read> q2b_from: array<u32>;
@group(1) @binding(1) var<storage, read> q2b_tris: array<u32>;
@group(1) @binding(2) var<storage, read> q2b_draws: array<u32>;
@group(1) @binding(4) var<uniform> q2b_list: vec4u;
@group(1) @binding(5) var<storage, read> q2b_counts: array<u32>;
@group(1) @binding(6) var<storage, read> q2b_rows: array<u32>;
struct Q2bTo { next: atomic<u32>, words: array<u32> }
@group(1) @binding(7) var<storage, read_write> q2b_to: Q2bTo;
var<workgroup> q2b_base: u32;
fn q2b_half4(at: u32) -> vec4f { return vec4f(unpack2x16float(q2b_from[at]), unpack2x16float(q2b_from[at + 1u])); }
fn q2b_place(o: u32) -> vec3f { return bitcast<vec3f>(vec3u(q2b_from[o], q2b_from[o + 1u], q2b_from[o + 2u])); }
fn q2b_uv(o: u32) -> vec2f { return bitcast<vec2f>(vec2u(q2b_from[o + 3u], q2b_from[o + 4u])); }
fn q2b_unpack(p: Packed, prim: u32) -> Varying {
  let seen = ws_seen[p.ids.x];
  let inst = ws_instances[seen.instance];
  let look = select(seen.material & 0xffffu, BAKED, (p.ids.y & PACKED_GROUND) != 0u);
  let bits = ws_bits(seen.bits, (p.ids.y & PACKED_BARE) != 0u) | ((p.ids.y & 0xff0000u) << 8u);
  let begins = q2b_draws[((seen.bits >> 4u) & 0xffu) * 5u + 2u] + prim * 3u;
  let one = vec3u(q2b_tris[begins], q2b_tris[begins + 1u], q2b_tris[begins + 2u]);
  let o = (vec3u(q2b_from[1u + (one.x >> 6u)]) + (one & vec3u(63u))) * ${WORDS}u + ${1 + ROWS}u;
  let n = p.clip.xy * ws_frame.screen.zw * 2.0 - 1.0;
  let ray = ws_frame.forward.xyz + ws_frame.right.xyz * n.x - ws_frame.up.xyz * n.y;
  let a = -q2b_place(o.x); let e1 = -q2b_place(o.y) - a; let e2 = -q2b_place(o.z) - a;
  let across = cross(ray, e2); let whole = dot(e1, across);
  let over = cross(-a, e1);
  var w = vec3f(0.0, dot(-a, across), dot(ray, over)) / select(whole, 1e-20, whole == 0.0);
  w.x = 1.0 - w.y - w.z;
  w = max(w, vec3f(0.0)); w /= max(w.x + w.y + w.z, 1e-6);
  let to_eye = -(a + e1 * w.y + e2 * w.z);
  let uv = q2b_uv(o.x) * w.x + q2b_uv(o.y) * w.y + q2b_uv(o.z) * w.z;
  let nrm = ws_oct(unpack2x16snorm(q2b_from[o.x + 5u])) * w.x + ws_oct(unpack2x16snorm(q2b_from[o.y + 5u])) * w.y + ws_oct(unpack2x16snorm(q2b_from[o.z + 5u])) * w.z;
  let light = unpack2x16float(q2b_from[o.x + 6u]) * w.x + unpack2x16float(q2b_from[o.y + 6u]) * w.y + unpack2x16float(q2b_from[o.z + 6u]) * w.z;
  let col = q2b_half4(o.x + 7u) * w.x + q2b_half4(o.y + 7u) * w.y + q2b_half4(o.z + 7u) * w.z;
  let extra = q2b_half4(o.x + 9u) * w.x + q2b_half4(o.y + 9u) * w.y + q2b_half4(o.z + 9u) * w.z;
  let baked = q2b_half4(o.x + 11u) * w.x + q2b_half4(o.y + 11u) * w.y + q2b_half4(o.z + 11u) * w.z;
  return Varying(p.clip, -to_eye - ws_base(inst), to_eye, nrm, uv, col, extra, baked, light,
                 vec4u(p.ids.y & 0xffffu, look, bits, seen.instance), vec3u(seen.lamps, seen.lamp_base));
}
fn q2b_flat(n: vec3f) -> vec2f {
  let p = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-9);
  return select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, n.z >= 0.0);
}
@compute @workgroup_size(64)
fn q2b_write(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) me: u32) {
  let row = q2b_rows[q2b_counts[512u + q2b_list.x] + wg.x];
  let many = ws_cluster(ws_seen[row].cluster).points;
  if (me == 0u) { q2b_base = atomicAdd(&q2b_to.next, many); q2b_to.words[row] = min(q2b_base, ${POINTS - 64}u); }
  workgroupBarrier();
  if (me >= many) { return; }
  let v = ws_corner((row << 6u) | me);
  let o = (min(q2b_base, ${POINTS - 64}u) + me) * ${WORDS}u + ${ROWS}u;
  let place = bitcast<vec3u>(v.to_eye); let uv = bitcast<vec2u>(v.uv);
  q2b_to.words[o] = place.x; q2b_to.words[o + 1u] = place.y; q2b_to.words[o + 2u] = place.z; q2b_to.words[o + 3u] = uv.x; q2b_to.words[o + 4u] = uv.y;
  q2b_to.words[o + 5u] = pack2x16snorm(q2b_flat(v.nrm)); q2b_to.words[o + 6u] = pack2x16float(v.light);
  q2b_to.words[o + 7u] = pack2x16float(v.col.xy); q2b_to.words[o + 8u] = pack2x16float(v.col.zw);
  q2b_to.words[o + 9u] = pack2x16float(v.extra.xy); q2b_to.words[o + 10u] = pack2x16float(v.extra.zw);
  q2b_to.words[o + 11u] = pack2x16float(v.baked.xy); q2b_to.words[o + 12u] = pack2x16float(v.baked.zw);
}
`;
  // The rows of `seen` that this pass draws, sorted by list. Words of `lists`: 256 = seen, 262 = already. A row has 8 words, the fourth is `bits`.
  const SORT = `
@group(0) @binding(0) var<storage, read> lists: array<u32>;
@group(0) @binding(1) var<storage, read> seen: array<u32>;
@group(0) @binding(2) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> rows: array<u32>;
@group(0) @binding(4) var<storage, read_write> steps: array<u32>;
fn due() -> u32 { let n = min(lists[256], ${ROWS - 8}u); return n - min(lists[262], n); }
fn list_of(k: u32) -> u32 { return (seen[(8u + lists[262] + k) * 8u + 3u] >> 4u) & 255u; }
@compute @workgroup_size(1) fn begin() {
  for (var i = 0u; i < 768u; i++) { atomicStore(&counts[i], 0u); }
  steps[768] = (due() + 63u) / 64u; steps[769] = 1u; steps[770] = 1u;
}
@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) id: vec3u) { if (id.x < due()) { atomicAdd(&counts[list_of(id.x)], 1u); } }
@compute @workgroup_size(1) fn starts() {
  var sum = 0u;
  for (var i = 0u; i < 256u; i++) {
    let n = atomicLoad(&counts[i]);
    atomicStore(&counts[256u + i], sum); atomicStore(&counts[512u + i], sum); sum += n;
    steps[i * 3u] = min(n, 65535u); steps[i * 3u + 1u] = 1u; steps[i * 3u + 2u] = 1u;
  }
}
@compute @workgroup_size(64) fn scatter(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < due()) { rows[atomicAdd(&counts[256u + list_of(id.x)], 1u)] = 8u + lists[262] + id.x; }
}
`;
  const patched = (code) => {
    const say = (what, to) => { if (code.replace(what, () => to) === code) throw new Error('not in the text: ' + what); code = code.replace(what, () => to); };
    say(/struct Packed \{[\s\S]*?\n\}/, 'struct Packed {\n  @builtin(position) clip: vec4f,\n  @location(6) @interpolate(flat) ids: vec2u,\n}');
    say(/return Packed\(v\.clip,[^;]*;/, 'return Packed(v.clip, vec2u(row, ids));');
    say(/fn ws_unpack\(p: Packed\) -> Varying \{[\s\S]*?\n\}/, '');
    code = code.replace(/@fragment fn fs_sun\([\s\S]*?\n\}/, '');   // the holes of the shadow picture: that one keeps today's shader
    say(FS, '@fragment fn fs(packed: Packed, @builtin(front_facing) front: bool, @builtin(primitive_index) prim: u32)');
    say(LET, 'let v = q2b_unpack(packed, prim);');
    return 'enable primitive_index;\n' + code + MORE;
  };

  const make = D.createShaderModule, texts = new WeakMap();
  D.createShaderModule = function (d) {
    const m = make.call(this, d);
    if (typeof d.code === 'string' && d.code.includes(FS) && d.code.includes(LET) && !d.code.includes('@group(1)')) texts.set(m, d.code);
    return m;
  };
  const named = {}, cb = D.createBuffer;
  D.createBuffer = function (d) {
    const b = cb.call(this, d);
    if (['indices', 'draws', 'lists', 'seen'].includes(d.label)) { named[d.label] = b; own = null; }
    return b;
  };
  const worlds = new WeakSet(), bgl = D.createBindGroupLayout;
  D.createBindGroupLayout = function (d) {
    const e = [...d.entries], has = (b, v) => e.some((x) => x.binding === b && x.visibility === v);
    if (!(has(1, 1) && has(8, 2) && has(14, 2))) return bgl.call(this, d);
    const l = bgl.call(this, { ...d, entries: e.map((x) => (x.visibility & 1 ? { ...x, visibility: x.visibility | 4 } : x)) });
    worlds.add(l); return l;
  };
  let kit;
  const C = 4, F = 2, reads = { type: 'read-only-storage' };
  const tools = (dev) => kit ??= (() => {
    const draw = bgl.call(dev, { entries: [0, 1, 2].map((binding) => ({ binding, visibility: F, buffer: reads })) });
    const write = bgl.call(dev, { entries: [
      { binding: 4, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } },
      { binding: 5, visibility: C, buffer: reads }, { binding: 6, visibility: C, buffer: reads }, { binding: 7, visibility: C, buffer: { type: 'storage' } }] });
    const store = (size, usage = 0) => cb.call(dev, { size, usage: 128 | 8 | usage });
    const corners = store((1 + ROWS + POINTS * WORDS) * 4, 4), counts = store(768 * 4), rows = store(ROWS * 4), steps = store(771 * 4, 256);
    const which = cb.call(dev, { size: 256 * 256, usage: 64 | 8 }), n = new Uint32Array(256 * 64);
    for (let i = 0; i < 256; i++) n[i * 64] = i;
    dev.queue.writeBuffer(which, 0, n);
    const module = make.call(dev, { code: SORT });
    const sort = Object.fromEntries(['begin', 'count', 'starts', 'scatter'].map((entryPoint) => [entryPoint, dev.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } })]));
    L.corners_mb = Math.round((1 + ROWS + POINTS * WORDS) * 4 / 1e6);
    const back = cb.call(dev, { size: 4, usage: 1 | 8 });
    return { dev, draw, write, back, corners, counts, rows, steps, which, sort };
  })();
  let own = null;
  const groups = () => own ??= (() => {
    const k = kit, b = (binding, buffer, size) => ({ binding, resource: size ? { buffer, size } : { buffer } }), bg = (layout, entries) => k.dev.createBindGroup({ layout, entries });
    const all = { 0: named.lists, 1: named.seen, 2: k.counts, 3: k.rows, 4: k.steps }, of = (p, ...n) => bg(k.sort[p].getBindGroupLayout(0), n.map((i) => b(i, all[i])));
    return {
      draw: bg(k.draw, [b(0, k.corners), b(1, named.indices), b(2, named.draws)]),
      write: bg(k.write, [b(4, k.which, 16), b(5, k.counts), b(6, k.rows), b(7, k.corners)]),
      begin: of('begin', 0, 2, 4), count: of('count', 0, 1, 2), starts: of('starts', 2, 4), scatter: of('scatter', 0, 1, 2, 3),
    };
  })();
  const plains = new WeakMap(), twins = new WeakMap(), cpl = D.createPipelineLayout;
  D.createPipelineLayout = function (d) {
    const l = cpl.call(this, d), all = [...d.bindGroupLayouts];
    if (all.length === 1 && worlds.has(all[0])) plains.set(l, all[0]);
    return l;
  };
  const writers = new WeakMap(), crp = D.createRenderPipelineAsync;
  D.createRenderPipelineAsync = function (d) {
    const code = d.vertex?.module && texts.get(d.vertex.module), world = plains.get(d.layout);
    if (!code || !world || d.fragment?.module !== d.vertex.module || d.fragment.entryPoint !== 'fs' || !d.depthStencil) { if (code) L.others = (L.others ?? 0) + 1; return crp.call(this, d); }
    const old = { ...d, vertex: { ...d.vertex }, fragment: { ...d.fragment } }, k = tools(this);
    let t = twins.get(world);
    if (!t) twins.set(world, t = { draw: cpl.call(this, { bindGroupLayouts: [world, k.draw] }), write: cpl.call(this, { bindGroupLayouts: [world, k.write] }) });
    return (async () => {
      try {
        const m = make.call(this, { code: patched(code) }), info = await m.getCompilationInfo(), bad = info.messages.find((x) => x.type === 'error');
        if (bad) throw new Error(`${bad.lineNum}: ${bad.message}`);
        const [p, w] = await Promise.all([
          crp.call(this, { ...old, layout: t.draw, vertex: { ...old.vertex, module: m }, fragment: { ...old.fragment, module: m } }),
          this.createComputePipelineAsync({ layout: t.write, compute: { module: m, entryPoint: 'q2b_write' } })]);
        writers.set(p, w); L.made++; return p;
      } catch (e) { L.failed++; fault(e.message ?? e); return crp.call(this, old); }
    })();
  };

  // What a pass drew the last time it ran, so that the corners are there when it runs again. At rest that never changes.
  const last = new WeakMap(), now = new WeakMap(), E = GPUCommandEncoder.prototype, P = GPURenderPassEncoder.prototype, brp = E.beginRenderPass;
  E.beginRenderPass = function (d) {
    const did = last.get(d);
    if (did?.length) {
      const g = groups(), k = kit; this.clearBuffer(k.corners, 0, 4);
      const c = this.beginComputePass();
      c.setPipeline(k.sort.begin); c.setBindGroup(0, g.begin); c.dispatchWorkgroups(1);
      c.setPipeline(k.sort.count); c.setBindGroup(0, g.count); c.dispatchWorkgroupsIndirect(k.steps, 768 * 4);
      c.setPipeline(k.sort.starts); c.setBindGroup(0, g.starts); c.dispatchWorkgroups(1);
      c.setPipeline(k.sort.scatter); c.setBindGroup(0, g.scatter); c.dispatchWorkgroupsIndirect(k.steps, 768 * 4);
      for (const x of did) { c.setPipeline(x.writer); c.setBindGroup(0, x.world); c.setBindGroup(1, g.write, [x.list * 256]); c.dispatchWorkgroupsIndirect(k.steps, x.list * 12); }
      c.end();
      if (L.passes % 90 === 0 && !k.asked) {   // how many corners there were, now and then
        k.asked = true; this.copyBufferToBuffer(k.corners, 0, k.back, 0, 4);
        setTimeout(() => k.back.mapAsync(1).then(() => { const n = new Uint32Array(k.back.getMappedRange())[0]; k.back.unmap(); k.asked = false; L.points = Math.max(L.points, n); L.now = n; }, fault), 400);
      }
      L.passes++; L.draws += did.length;
    }
    const p = brp.call(this, d), does = { list: [], world: null, writer: null };
    last.set(d, does.list); now.set(p, does); return p;
  };
  const sbg = P.setBindGroup, sp = P.setPipeline, dii = P.drawIndexedIndirect;
  P.setBindGroup = function (i, g, ...more) { const s = now.get(this); if (s && i === 0) s.world = g; return sbg.call(this, i, g, ...more); };
  P.setPipeline = function (p) {
    const s = now.get(this), w = writers.get(p) ?? null;
    if (s) s.writer = w;
    if (w) sbg.call(this, 1, groups().draw);
    return sp.call(this, p);
  };
  P.drawIndexedIndirect = function (b, at) { const s = now.get(this); if (s?.writer && b === named.draws) s.list.push({ writer: s.writer, world: s.world, list: at / 20 }); return dii.call(this, b, at); };

  const rd = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (d = {}) {
    const f = [...(d.requiredFeatures ?? [])], l = { ...(d.requiredLimits ?? {}) };
    if (!f.includes('primitive-index')) f.push('primitive-index');
    l.maxStorageBuffersPerShaderStage = Math.min(this.limits.maxStorageBuffersPerShaderStage, 10);
    for (const n of ['maxStorageBufferBindingSize', 'maxBufferSize']) l[n] = Math.max(l[n] ?? 0, Math.min(this.limits[n], 1 << 30));
    const dev = await rd.call(this, { ...d, requiredFeatures: f, requiredLimits: l });
    dev.addEventListener('uncapturederror', (x) => fault(x.error?.message));
    return dev;
  };
  for (const s of [8, 20, 35, 50]) setTimeout(() => console.error('HONEST ' + JSON.stringify(L)), s * 1000);
})();
