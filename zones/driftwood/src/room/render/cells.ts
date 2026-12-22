// A merged mesh that spans the zone is drawn whole wherever any of it is in view, in the main pass and in the shadow
// pass alike. Cut into cells it is culled a cell at a time: the same triangles, in the same order within a cell.

import * as THREE from 'three';
import { CEIL } from '../world/layout.ts';

/**
 * The triangles of a non-indexed geometry, grouped by the square of `cell` metres their centre falls in, and above or
 * below `ceil` (by default the Dry Deep's ceiling: from one world the other's half is never in view). Every attribute is kept.
 * A geometry with an index, or whose draw ranges split it (a shadow proxy's `castTo`), comes back whole.
 */
export function splitByCell(g: THREE.BufferGeometry, cell: number, ceil = CEIL): THREE.BufferGeometry[] {
  if (g.index || g.userData.castTo !== undefined) return [g];
  const P = g.getAttribute('position').array as ArrayLike<number>, n = P.length / 9;
  const keyOf = new Int32Array(n), keys = new Map<string, number>(), count: number[] = [];
  for (let t = 0; t < n; t++) {
    const i = t * 9, x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3;
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)},${y > ceil ? 1 : 0}`;
    let id = keys.get(k);
    if (id === undefined) { id = count.length; keys.set(k, id); count.push(0); }
    keyOf[t] = id; count[id]++;
  }
  if (count.length < 2) return [g];
  const out: THREE.BufferGeometry[] = [];
  for (let id = 0; id < count.length; id++) {
    const part = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
      const s = a.itemSize, src = a.array;
      const dst = new (src.constructor as new (n: number) => THREE.TypedArray)(count[id] * 3 * s);
      let o = 0;
      for (let t = 0; t < n; t++) {
        if (keyOf[t] !== id) continue;
        for (let j = t * 3 * s, e = j + 3 * s; j < e; j++) dst[o++] = src[j];
      }
      part.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
    }
    part.userData = { ...g.userData };
    part.computeBoundingSphere(); part.computeBoundingBox();
    out.push(part);
  }
  g.dispose();
  return out;
}
