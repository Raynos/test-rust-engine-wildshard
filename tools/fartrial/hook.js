// Put into the zone viewer by serve.ts, just before it draws. Runs with all of the viewer's names in reach.
//   __bake()      asks the zone's own shaders what each place looks like, in its own light and without fog
//   cam.far       draws the tree in place of the triangles; movers stay triangles
window.__bake = async (zone) => {
  const index = (await (await fetch(`/store/${zone}/asks.txt`)).text()).trim().split('\n').map((l) => l.split('\t').map(Number)), CHUNK = 400_000;
  const frameOnly = gpu.createBindGroupLayout({ entries: [[0, 'uniform'], [1, 'uniform'], [4, 'read-only-storage'], [5, 'read-only-storage'], [6, 'storage']].map(([binding, type]) => ({ binding, visibility: 4, buffer: { type } })) });
  const matOnly = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: 4, buffer: {} }, ...Array.from({ length: SLOTS * 2 }, (_, i) => (i % 2 ? { binding: 1 + i, visibility: 4, sampler: {} } : { binding: 1 + i, visibility: 4, texture: {} }))] });
  const layout = gpu.createPipelineLayout({ bindGroupLayouts: [frameOnly, matOnly] }), pipes = new Map();
  const asks = gpu.createBuffer({ size: CHUNK * 128, usage: 128 | 8 }), looks = gpu.createBuffer({ size: CHUNK * 16, usage: 128 | 4 }), back = gpu.createBuffer({ size: CHUNK * 16, usage: 1 | 8 });
  let at = 0;
  for (const [mat, sp, count] of index) {
    const m = pack.materials[mat], shader = m.surface ? pack.shaders[m.surface.shader] : null, key = shader?.name ?? 'standard';
    if (!pipes.has(key)) {
      const call = shader ? `surface_${shader.name}(p, material, zone)` : 'Surface(p.col.rgb * material.p[0].rgb, 1.0, n, 1.0, material.p[1].rgb, 0.0, 0.0)';
      const module = await compile(`${helpers}\n${SHELL}\n${PIXEL.replace(/@group\(0\) @binding\([56]\).*\n/g, '').replace(/fn sun_at[\s\S]*?\n}\n/, '')}\n${shader?.wgsl ?? ''}
struct Ask { pos: vec4f, nrm: vec4f, uv: vec4f, col: vec4f, extra: vec4f, duv: vec4f, dx: vec4f, dy: vec4f }
@group(0) @binding(5) var<storage, read> asks: array<Ask>;
@group(0) @binding(6) var<storage, read_write> looks: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x + id.y * 64000u; if (k >= arrayLength(&asks)) { return; }
  let a = asks[k]; let n = a.nrm.xyz;
  let view = select(vec3f(0.0, 1.0, 0.0), normalize(vec3f(n.x + 1e-4, 0.05, n.z)), a.pos.w > .5);
  let p = PixelIn(a.pos.xyz, n, a.uv.xy, a.col, a.extra, view, 800.0, a.nrm.w, 1.0, frame.eye.w, fract(dot(vec3f(a.dx.w, a.dy.w, a.uv.z), vec3f(.618, .33, .47))), a.duv.xy, a.duv.zw, a.dx.xyz, a.dy.xyz, vec3f(a.dx.w, a.dy.w, a.uv.z), a.uv.w < .5, vec2f(f32(k % 97u), f32(k % 89u)));
  let s = ${call};
  looks[k] = vec4f(ws_shade(s, p, zone), s.alpha);
}`, `bake ${key}`);
      pipes.set(key, await gpu.createComputePipelineAsync({ layout, compute: { module } }));
    }
    const s = m.surface, row = new Float32Array(48); if (s) row.set(s.params); else { row.set(m.standard.color); row.set(m.standard.emissive, 4); }
    const pics = Array.from({ length: SLOTS }, (_, i) => textures[s?.textures[i]] ?? blank);
    const material = gpu.createBindGroup({ layout: matOnly, entries: [{ binding: 0, resource: { buffer: store(row, 64) } }, ...pics.flatMap((t, i) => [{ binding: 1 + i * 2, resource: t.view }, { binding: 2 + i * 2, resource: sampler[t.wrap] }])] });
    for (let from = 0; from < count; from += CHUNK) {
      const n = Math.min(CHUNK, count - from), data = await (await fetch(`/store/${zone}/asks.bin?skip=${(at + from) * 128}&bytes=${n * 128}`)).arrayBuffer();
      gpu.queue.writeBuffer(asks, 0, data);
      const enc = gpu.createCommandEncoder(), pass = enc.beginComputePass(), groups = Math.ceil(n / 64);
      pass.setPipeline(pipes.get(key)); pass.setBindGroup(1, material);
      pass.setBindGroup(0, gpu.createBindGroup({ layout: frameOnly, entries: [[0, frameBuf], [1, zoneBufs[sp]], [4, liveBuf], [5, asks], [6, looks]].map(([binding, buffer]) => ({ binding, resource: { buffer, ...(buffer === asks ? { size: n * 128 } : {}) } })) }));
      pass.dispatchWorkgroups(Math.min(1000, groups), Math.ceil(groups / 1000)); pass.end();
      enc.copyBufferToBuffer(looks, 0, back, 0, n * 16); gpu.queue.submit([enc.finish()]);
      await back.mapAsync(1, 0, n * 16); const answer = back.getMappedRange(0, n * 16).slice(0); back.unmap();
      const r = await fetch(`/store/${zone}/looks.bin?skip=${(at + from) * 16}`, { method: 'POST', body: answer }); if (!r.ok) throw new Error('could not keep the looks');
    }
    at += count;
  }
  return at;
};
if (q.has('tree')) {
  const { loadFar } = await import('/far.js'), tree = await loadFar(gpu, q.get('tree'), Number(q.get('focal') ?? 1934.7), { pixels: Number(q.get('pixels') ?? 0) || undefined });
  const depthLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: { sampleType: 'depth', multisampled: true } }] }), farLayout = gpu.createPipelineLayout({ bindGroupLayouts: [frameLayout, tree.layout, depthLayout] });
  const module = await compile(`${SHELL.replace(/@group\(1\).*\n/, '')}\n${AIR}\n${await tree.wgsl(1)}
@group(2) @binding(0) var solid: texture_depth_multisampled_2d;
struct S { @builtin(position) clip: vec4f, @location(0) at: vec2f }
${FULL}
@fragment fn fs(v: S) -> @location(0) vec4f {
  let d = normalize(frame.forward.xyz + frame.right.xyz * v.at.x + frame.up.xyz * v.at.y);
  var got = Got(vec3f(0.0), 1.0, -1.0, 0u);
  // Depth is the near plane over the distance ahead, 0 where nothing was drawn.
  let z = textureLoad(solid, vec2u(v.clip.xy), 0);
  through(0u, frame.eye.xyz, d, vec3f(0.0), select(1e9, .1 / max(z, 1e-9) / dot(d, normalize(frame.forward.xyz)), z > 0.0), &got);
  if (got.first < 0.0) { discard; }
  // The walk stops when next to nothing gets through. What is left then is not a chink of bright sky.
  if (got.left < .02) { got.light /= 1.0 - got.left; got.left = 0.0; }
  let dist = got.first * .5; let k = ${pack.materials.every((m) => m.fog === false || !pack.instances.some((g) => pack.materials[g.material] === m)) ? '0.0 *' : ''} zone.fog.w * max(0.0, far_air(frame.eye.xyz + d * dist, -d, dist) - zone.sun_dir.w); let clear = max(zone.amb_up.w, exp(-k * k));
  return vec4f((got.light * clear + zone.fog.rgb * (1.0 - clear) * (1.0 - got.left)) * zone.sun_col.w, got.left);
}`, 'far');
  const pipe = await gpu.createRenderPipelineAsync({ layout: farLayout, vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: LIGHT, blend: { color: { srcFactor: 'one', dstFactor: 'src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] }, depthStencil: { format: DEPTH, depthCompare: 'always', depthWriteEnabled: false }, multisample: { count: SAMPLES } });
  window.__detail = tree.detail;
  cam.far = q.get('far') === 'leaves' ? 'leaves' : q.has('far');
  groups.forEach((g, i) => { const m = pack.materials[pack.instances[i].material]; g.thin = pack.instances[i].kind === 'tree' || m.side === 'double'; });
  window.__far = (pass, depth) => { pass.setBindGroup(2, gpu.createBindGroup({ layout: depthLayout, entries: [{ binding: 0, resource: depth }] })); pass.setBindGroup(0, frameBinds[0]); pass.setBindGroup(1, tree.bind); pass.setPipeline(pipe); pass.draw(3); };
}
