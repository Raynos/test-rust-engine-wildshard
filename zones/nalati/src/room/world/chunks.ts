// A merged mesh spread over the valley, cut into square chunks so each culls on
// its own: a triangle goes to the chunk its middle is in, and a chunk keeps the
// corners its triangles use (every attribute, renumbered). The props were one
// mesh of 65k triangles 307 m across that was never culled (the load lane).

import * as THREE from 'three';

/**
 * Cut `geo` into chunks `cell` m square on the ground; each is a geometry with its own bounds. A chunk of fewer than
 * `least` triangles (a corner of a thing the grid cut off, a lone post) goes into the largest chunk beside it, if one
 * of the eight around it has `least`: a draw and a shadow saved for a few dozen triangles (the load lane: the river
 * camp drew nine such slivers on the phone).
 */
export function chunk(geo: THREE.BufferGeometry, cell: number, least = 0): THREE.BufferGeometry[] {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex();
  const tris = index ? index.count / 3 : pos.count / 3;
  const at = (t: number, k: number): number => (index ? index.getX(t * 3 + k) : t * 3 + k);
  const cells = new Map<string, number[]>();
  for (let t = 0; t < tris; t++) {
    const a = at(t, 0), b = at(t, 1), c = at(t, 2);
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(t);
  }
  if (least > 0) {
    const small = [...cells].filter(([, l]) => l.length < least);
    for (const [key, list] of small) {
      const [i, j] = key.split(',').map(Number);
      let best: number[] | null = null;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const l = cells.get(i + di + ',' + (j + dj));
        if (l && l !== list && l.length >= least && (!best || l.length > best.length)) best = l;
      }
      if (best) {
        for (const t of list) best.push(t);
        cells.delete(key);
      }
    }
  }
  const names = Object.keys(geo.attributes);
  const out: THREE.BufferGeometry[] = [];
  for (const list of cells.values()) {
    const remap = new Map<number, number>();
    const idx: number[] = [];
    for (const t of list) {
      for (let k = 0; k < 3; k++) {
        const v = at(t, k);
        let n = remap.get(v);
        if (n === undefined) remap.set(v, (n = remap.size));
        idx.push(n);
      }
    }
    const g = new THREE.BufferGeometry();
    for (const name of names) {
      const src = geo.getAttribute(name) as THREE.BufferAttribute;
      const size = src.itemSize;
      const arr = new (src.array.constructor as Float32ArrayConstructor)(remap.size * size);
      for (const [o, n] of remap) for (let s = 0; s < size; s++) arr[n * size + s] = src.array[o * size + s];
      g.setAttribute(name, new THREE.BufferAttribute(arr, size, src.normalized));
    }
    g.setIndex(remap.size > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    out.push(g);
  }
  return out;
}
