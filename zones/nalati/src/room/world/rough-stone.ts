// A slab of rough-hewn stone built in code (Gate 4, B8 item 8: the barrow's door was three blocks and its stone
// chests cubes): a box worn a little round at its edges, its faces lumped by a slow noise, and chips struck out of
// its arrises and corners, each a flat facet. One mesh, its vertices shared, for the painted
// props (props.ts Kit) and the barrow's baked stone (barrow.ts Stone) alike: both add it with their own colour.

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const h3 = (x: number, y: number, z: number, s: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.31) * 43758.5453;
  return n - Math.floor(n);
};
const sm = (t: number): number => t * t * (3 - 2 * t);
/** Value noise in three dimensions, 0..1, one cell a unit. */
function vnoise(x: number, y: number, z: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = sm(x - ix), fy = sm(y - iy), fz = sm(z - iz);
  let v = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    v += h3(ix + dx, iy + dy, iz + dz, s) * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
  }
  return v;
}

export interface SlabShape {
  /** how round its edges are worn, m (6% of its thinnest side) */
  edge?: number;
  /** how far its faces lump in and out, m */
  lump?: number;
  /** chips struck out of its edges and corners */
  chips?: number;
  /** narrower at the top by this share of its width */
  taper?: number;
  /** the most a quad spans, m */
  seg?: number;
  /** each quad's halves lit flat, as a chiselled face (else shaded smooth) */
  facet?: boolean;
}

/** A rough stone w by h by d (m), its middle at the origin; `seed` makes it its own stone. */
export function roughSlab(w: number, h: number, d: number, seed: number, o: SlabShape = {}): THREE.BufferGeometry {
  const seg = o.seg ?? 0.2;
  const box = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.ceil(w / seg)), Math.max(2, Math.ceil(h / seg)), Math.max(2, Math.ceil(d / seg)));
  box.deleteAttribute('normal');
  box.deleteAttribute('uv');
  const g = mergeVertices(box);
  box.dispose();
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const r = Math.min(o.edge ?? Math.min(w, h, d) * 0.06, Math.min(hx, hy, hz) * 0.9);
  const lump = o.lump ?? Math.min(0.03, Math.min(w, h, d) * 0.06);
  const taper = o.taper ?? 0;
  // the chips: each a point on an edge or a corner, a reach and a depth, cut along the edge's outward direction
  const chips: { c: THREE.Vector3; n: THREE.Vector3; reach: number; depth: number }[] = [];
  for (let i = 0; i < (o.chips ?? 3); i++) {
    const a = (k: number): number => h3(i, k, seed, 7);
    const sx = a(1) < 0.5 ? -1 : 1, sy = a(2) < 0.35 ? -1 : 1, sz = a(3) < 0.5 ? -1 : 1;
    // (one axis runs along the edge: the chip sits somewhere on it, unless it is a corner's)
    const along = Math.floor(a(4) * 4);
    const t = a(5) * 1.6 - 0.8;
    const c = new THREE.Vector3(along === 0 ? t * hx : sx * hx, along === 1 ? t * hy : sy * hy, along === 2 ? t * hz : sz * hz);
    const n = new THREE.Vector3(along === 0 ? 0 : sx * (0.5 + a(6)), along === 1 ? 0 : sy * (0.5 + a(7)), along === 2 ? 0 : sz * (0.5 + a(8))).normalize();
    const size = Math.min(w, h, d);
    chips.push({ c, n, reach: size * (0.5 + a(9) * 0.7), depth: size * (0.12 + a(10) * 0.16) });
  }
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // worn round: the point held to the inner box, put back out along its way by the edge's reach, less a lump
    q.set(THREE.MathUtils.clamp(v.x, -hx + r, hx - r), THREE.MathUtils.clamp(v.y, -hy + r, hy - r), THREE.MathUtils.clamp(v.z, -hz + r, hz - r));
    dir.subVectors(v, q);
    const len = dir.length();
    const bump = (vnoise(v.x * 2.2, v.y * 2.2, v.z * 2.2, seed) - 0.5) * 1.4 + (vnoise(v.x * 6.5, v.y * 6.5, v.z * 6.5, seed + 3) - 0.5) * 0.6;
    if (len > 1e-6) v.copy(q).addScaledVector(dir, (r + bump * lump) / len);
    // struck chips: a flat facet where the edge or the corner was, feathered at its ends
    for (const ch of chips) {
      const fall = 1 - Math.min(1, v.distanceTo(ch.c) / ch.reach);
      if (fall <= 0) continue;
      const over = v.dot(ch.n) - (ch.c.dot(ch.n) - ch.depth * sm(Math.min(1, fall / 0.35)));
      if (over > 0) v.addScaledVector(ch.n, -over);
    }
    const k = 1 - taper * ((v.y + hy) / h);
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  if (!o.facet) {
    g.computeVertexNormals();
    return g;
  }
  // (dressed with a chisel: every small face its own plane, as the light finds a worked stone)
  const f = g.toNonIndexed();
  g.dispose();
  f.computeVertexNormals();
  return f;
}

/** A little colour of its own at a point of a stone, 0..1 (blotches a hand to a forearm across): for paint. */
export function stoneMottle(x: number, y: number, z: number, seed: number): number {
  return vnoise(x * 3.1, y * 3.1, z * 3.1, seed + 11) * 0.65 + vnoise(x * 9, y * 9, z * 9, seed + 13) * 0.35;
}
