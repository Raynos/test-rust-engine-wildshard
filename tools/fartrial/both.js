// Solid things as triangles first, then leaves and thin things from the tree, only as far as the solid ones.
// Frames take turns: triangles alone, then triangles and leaves. The difference is what the leaves cost.
export async function both({ gpu, q, tree, VIEW, FULL, compile, viewLayout, layout, viewBind, view, target, W, H, PITCH, SIDE, FOCAL, context, tonePipe, toneBind }) {
  const zone = q.get('solid'), about = await (await fetch(`/store/${zone}/solid.json`)).json(), data = await (await fetch(`/store/${zone}/solid.bin`)).arrayBuffer(), box = await (await fetch(`/store/${zone}/box.json`)).json(), split = about.points * 24;
  const make = (part, usage) => { const b = gpu.createBuffer({ size: part.byteLength, usage: usage | 8 }); gpu.queue.writeBuffer(b, 0, part); return b; };
  const points = make(data.slice(0, split), 32), index = make(data.slice(split), 16), places = gpu.createBuffer({ size: SIDE * SIDE * 8, usage: 32 | 8 }), NEAR = .1;
  const depth = gpu.createTexture({ size: [W, H], format: 'depth32float', usage: 16 | 4 }), depthLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: { sampleType: 'depth' } }] }), depthBind = gpu.createBindGroup({ layout: depthLayout, entries: [{ binding: 0, resource: depth.createView() }] });
  const SKY = `fn sky_at(d: vec3f) -> vec3f { return select(mix(vec3f(.36, .62, 1.05), vec3f(.054, .2, .63), pow(max(d.y, 0.0), .5)), vec3f(.09, .12, .05), d.y < 0.0); }`;
  const solid = await compile(`${VIEW}\n${SKY}\n${FULL.replace('fn vs(', 'fn vs_sky(')}
struct T { @builtin(position) clip: vec4f, @location(0) pos: vec3f, @location(1) col: vec3f }
@vertex fn vs(@location(0) pos: vec3f, @location(1) col: vec3f, @location(2) at: vec2f) -> T {
  let p = pos + vec3f(at.x, 0.0, at.y); let e = p - view.eye.xyz;
  // right and up are as long as half the screen at 1 m, so dividing by their squares gives -1 to 1.
  return T(vec4f(dot(e, view.right.xyz) / dot(view.right.xyz, view.right.xyz), dot(e, view.up.xyz) / dot(view.up.xyz, view.up.xyz), ${NEAR}, dot(e, view.forward.xyz)), p, col);
}
@fragment fn fs(v: T) -> @location(0) vec4f { return vec4f(mix(view.fog.rgb, v.col, exp(-distance(v.pos, view.eye.xyz) * view.fog.w)), 1.0); }
@fragment fn fs_sky(v: S) -> @location(0) vec4f { return vec4f(sky_at(normalize(view.forward.xyz + view.right.xyz * v.at.x + view.up.xyz * v.at.y)), 1.0); }`);
  const leaves = await compile(`${VIEW}\n@group(2) @binding(0) var solid: texture_depth_2d;\n${FULL}
@fragment fn fs(v: S) -> @location(0) vec4f {
  let d = normalize(view.forward.xyz + view.right.xyz * v.at.x + view.up.xyz * v.at.y);
  let z = textureLoad(solid, vec2u(v.clip.xy), 0);
  var got = world(v.at, 0.0, select(1e9, ${NEAR} / max(z, 1e-9) / dot(d, view.forward.xyz), z > 0.0));
  if (got.first < 0.0) { discard; }
  if (got.left < .02) { got.light /= 1.0 - got.left; got.left = 0.0; }
  if (view.more.y > .5) { return vec4f(vec3f(f32(got.steps) / 128.0), 0.0); }
  return vec4f(mix(view.fog.rgb * (1.0 - got.left), got.light, exp(-got.first * .5 * view.fog.w)), got.left);
}`);
  const solidLayout = gpu.createPipelineLayout({ bindGroupLayouts: [viewLayout] }), leafLayout = gpu.createPipelineLayout({ bindGroupLayouts: [viewLayout, tree.layout, depthLayout] }), FORMAT = 'rgba16float';
  // The solid shader holds the walk's bindings too, unused, so it needs the full layout.
  const solidPipe = await gpu.createRenderPipelineAsync({ layout, vertex: { module: solid, entryPoint: 'vs', buffers: [{ arrayStride: 24, attributes: [{ format: 'float32x3', offset: 0, shaderLocation: 0 }, { format: 'float32x3', offset: 12, shaderLocation: 1 }] }, { arrayStride: 8, stepMode: 'instance', attributes: [{ format: 'float32x2', offset: 0, shaderLocation: 2 }] }] }, fragment: { module: solid, entryPoint: 'fs', targets: [{ format: FORMAT }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth32float', depthCompare: 'greater', depthWriteEnabled: true } });
  const skyPipe = await gpu.createRenderPipelineAsync({ layout, vertex: { module: solid, entryPoint: 'vs_sky' }, fragment: { module: solid, entryPoint: 'fs_sky', targets: [{ format: FORMAT }] }, depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: false } });
  const leafPipe = await gpu.createRenderPipelineAsync({ layout: leafLayout, vertex: { module: leaves }, fragment: { module: leaves, targets: [{ format: FORMAT, blend: { color: { srcFactor: 'one', dstFactor: 'src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] } });
  void solidLayout;
  const clock = gpu.createQuerySet({ type: 'timestamp', count: 4 }), ticks = gpu.createBuffer({ size: 32, usage: 512 | 4 }), read = gpu.createBuffer({ size: 32, usage: 1 | 8 });
  const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  window.__both = async ({ eye, way, near = 0, steps = 0, times = 1, show = false }) => {
    const f = unit(way), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), ty = Math.tan(Math.PI / 6), tx = ty * W / H;
    gpu.queue.writeBuffer(view, 0, new Float32Array([...eye, 0, ...r.map((v) => v * tx), 0, ...u.map((v) => v * ty), 0, ...f, 0, .52, .68, .88, .00006, near, steps, 0, 0]));
    // Each zone in sight takes the coarsest mesh that is 1.7 px off at most.
    const lists = about.parts.map(() => []), mid = SIDE >> 1, radius = Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 2;
    for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
      const at = [(x - mid) * PITCH, 0, (z - mid) * PITCH], e = at.map((v, a) => v - eye[a]), ahead = dot(e, f);
      if (near && Math.abs(e[0]) <= near && Math.abs(e[2]) <= near) continue;
      if (ahead < -radius || Math.abs(dot(e, r)) - Math.max(0, ahead) * tx > radius * Math.hypot(1, tx) || Math.abs(dot(e, u)) - Math.max(0, ahead) * ty > radius * Math.hypot(1, ty)) continue;
      const far = Math.hypot(...e.map((v, a) => Math.max(0, v + box[a], -v - box[a + 3])));
      let k = 0; while (k + 1 < about.parts.length && about.parts[k + 1].error * FOCAL <= 1.7 * far) k++;
      lists[k].push(at[0], at[2]);
    }
    gpu.queue.writeBuffer(places, 0, Float32Array.from(lists.flat()));
    const triangles = lists.reduce((n, l, k) => n + l.length / 2 * about.parts[k].count / 3, 0), alone = [], leaf = [], total = [];
    for (let i = 0; i < times * 2; i++) {
      const enc = gpu.createCommandEncoder(), pass = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, timestampWrites: { querySet: clock, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } });
      pass.setBindGroup(0, viewBind); pass.setBindGroup(1, tree.bind); pass.setPipeline(solidPipe); pass.setVertexBuffer(0, points); pass.setVertexBuffer(1, places); pass.setIndexBuffer(index, 'uint32');
      let first = 0; lists.forEach((l, k) => { if (l.length) pass.drawIndexed(about.parts[k].count, l.length / 2, about.parts[k].start, 0, first); first += l.length / 2; });
      pass.setPipeline(skyPipe); pass.draw(3); pass.end();
      if (i % 2) { const p = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'load', storeOp: 'store' }], timestampWrites: { querySet: clock, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 } }); p.setBindGroup(0, viewBind); p.setBindGroup(1, tree.bind); p.setBindGroup(2, depthBind); p.setPipeline(leafPipe); p.draw(3); p.end(); }
      enc.resolveQuerySet(clock, 0, i % 2 ? 4 : 2, ticks, 0); enc.copyBufferToBuffer(ticks, 0, read, 0, 32);
      if (show && i % 2) { const p = enc.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(tonePipe); p.setBindGroup(0, toneBind); p.draw(3); p.end(); }
      gpu.queue.submit([enc.finish()]); await read.mapAsync(1); const [a, b, c, d] = [...new BigUint64Array(read.getMappedRange())].map((v) => Number(v) / 1e6); read.unmap();
      if (i % 2) { total.push(d - a); leaf.push(d - c); } else alone.push(b - a);
    }
    return { alone, leaf, total, triangles: Math.round(triangles) };
  };
}
