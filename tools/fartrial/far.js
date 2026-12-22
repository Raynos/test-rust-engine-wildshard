// Loads a baked tree's pages and hands back a pool of them on the GPU, with the shader that reads it.
export const PAGE = 16384;
/** Pixels an octant may have: the design allows √3 octants to be 1.7 px off. */
export const PIXELS = 1934.7 / 1732.9;
export async function loadFar(gpu, zone, focal, { pixels = PIXELS, room = 0 } = {}) {
  const get = async (n) => { const r = await fetch(`/store/${zone}/${n}`); if (!r.ok) throw new Error(`no ${n} for ${zone}`); return r; };
  const about = await (await get('pages.json')).json(), pages = new Uint32Array(await (await get('pages.bin')).arrayBuffer()), box = await (await get('box.json')).json();
  // One zone, all of its pages in their own order, unless the caller wants `room` for its own.
  const pool = gpu.createBuffer({ size: room * PAGE || pages.byteLength, usage: 128 | 8 }), rowBuf = gpu.createBuffer({ size: 64, usage: 64 | 8 });
  if (!room) gpu.queue.writeBuffer(pool, 0, pages);
  // How far above the root's low corner things start: a box can begin inside a 32 m word that is empty.
  const row = new ArrayBuffer(64); new Uint32Array(row).set([...about.size, about.base]); new Float32Array(row).set([box[0], box[1], box[2], 0, box[3], box[4], box[5], 0, pixels / focal], 4); gpu.queue.writeBuffer(rowBuf, 0, row);
  const layout = gpu.createBindGroupLayout({ entries: [rowBuf, pool].map((_, binding) => ({ binding, visibility: 2 | 4, buffer: { type: binding ? 'read-only-storage' : 'uniform' } })) });
  return { about, pages, box, pool, layout, pixels, bind: gpu.createBindGroup({ layout, entries: [rowBuf, pool].map((buffer, binding) => ({ binding, resource: { buffer } })) }), wgsl: async (group) => (await (await fetch('/trace.wgsl')).text()).replaceAll('(FAR)', `(${group})`), detail: (p) => gpu.queue.writeBuffer(rowBuf, 48, new Float32Array([p / focal])) };
}
