// Loads a baked tree and hands back its buffers and its shader.
export async function loadFar(gpu, zone, focal, { pixels = 1 } = {}) {
  const get = async (n) => { const r = await fetch(`/store/${zone}/${n}`); if (!r.ok) throw new Error(`no ${n} for ${zone}`); return r; };
  const about = await (await get('tree.json')).json(), words = new Uint32Array(await (await get('tree.bin')).arrayBuffer()), box = (await (await get('box.json')).json());
  const n = words.length / 4, shape = new Uint32Array(n * 2), paint = new Uint32Array(n * 2);
  for (let i = 0; i < n; i++) { shape.set(words.subarray(i * 4, i * 4 + 2), i * 2); paint.set(words.subarray(i * 4 + 2, i * 4 + 4), i * 2); }
  const low = [0, 1, 2].map((a) => Math.floor(box[a] / 32)), size = [0, 1, 2].map((a) => Math.max(...about.roots.map((r) => r[a])) - low[a] + 1), roots = new Uint32Array(size[0] * size[1] * size[2]);
  about.roots.forEach((r, i) => { const [x, y, z] = r.map((v, a) => v - low[a]); roots[(y * size[2] + z) * size[0] + x] = i + 1; });
  const buffer = (data, usage) => { const b = gpu.createBuffer({ size: data.byteLength, usage: usage | 8 }); gpu.queue.writeBuffer(b, 0, data); return b; };
  // One octant may be `pixels` wide on the screen before a finer one is asked for.
  const row = new ArrayBuffer(64); new Uint32Array(row).set(size); new Float32Array(row).set([box[0], box[1], box[2], 0, box[3], box[4], box[5], 0, pixels / focal, focal], 4);
  const rowBuf = buffer(row, 64), list = [rowBuf, buffer(roots, 128), buffer(shape, 128), buffer(paint, 128)];
  const layout = gpu.createBindGroupLayout({ entries: list.map((_, binding) => ({ binding, visibility: 2 | 4, buffer: { type: binding ? 'read-only-storage' : 'uniform' } })) });
  return { about, box, layout, bind: gpu.createBindGroup({ layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) }), wgsl: async (group) => (await (await fetch('/trace.wgsl')).text()).replaceAll('(FAR)', `(${group})`), detail: (p) => gpu.queue.writeBuffer(rowBuf, 48, new Float32Array([p / focal])) };
}
