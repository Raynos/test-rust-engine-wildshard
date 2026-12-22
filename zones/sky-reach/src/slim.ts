// Where the room spends more triangles than a shape of that size can show. The room's own
// generators ask these questions as they build. SKY_REACH_SLIM=0 builds the room's exact triangles.
import { BufferAttribute, BufferGeometry, type Vector3 } from 'three';
import { nearestRoad } from './travel.ts';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
export const SLIM = process.env.SKY_REACH_SLIM !== '0';
/** The most a round thing's edge may cut inside the true circle, in metres. */
const CHORD = 0.012;

/** Roots and vines are rough and hang out of reach, so their edge may cut deeper. */
export const ROUGH = 0.022;

/** Sides for a round thing of this radius in metres: as asked, or fewer when nobody can tell. */
export function sides(asked: number, radius: number, chord = CHORD): number {
  if (!SLIM || asked <= 3) return asked;
  if (radius <= chord) return 3;
  return Math.min(asked, Math.max(3, Math.ceil(Math.PI / Math.acos(1 - chord / radius))));
}
/** A pole this thin needs no lids. */
export const openEnds = (radius: number): boolean => SLIM && radius < 0.03;
/** Detail for a blob: -1 is an octahedron. */
export const blobDetail = (asked: number, radius: number): number =>
  !SLIM ? asked : asked === 0 && radius < 0.08 ? -1 : asked === 1 && radius < 0.06 ? 0 : asked;

/** The points of a bending stem that matter. The rest lie on the line between their neighbours, to 25% of its radius (2 to 10 cm). */
export function bends(points: readonly Vector3[], radius: (i: number) => number): number[] {
  const end = points.length - 1;
  if (!SLIM || end < 2) return points.map((_, i) => i);
  const keep = [0];
  const fits = (a: number, b: number): boolean => {
    const p = points[a], d = points[b].clone().sub(p), len = d.length();
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a), v = points[i].clone().sub(p), along = v.dot(d) / (len || 1), off = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
      const thick = Math.abs(radius(i) - (radius(a) + (radius(b) - radius(a)) * t));
      if (off + thick > Math.min(0.1, Math.max(0.02, radius(i) * 0.25))) return false;
    }
    return true;
  };
  for (let a = 0; a < end;) { let b = a + 1; while (b < end && fits(a, b + 1)) b++; keep.push(b); a = b; }
  return keep;
}

await Simplifier.ready;
/** Fewer triangles where the surface moves less than `error` metres. The named point data is respected and kept. */
export function simplified(g: BufferGeometry, error: number, keep: readonly string[]): BufferGeometry {
  const pos = new Float32Array(g.attributes.position.array), n = pos.length / 3, size = keep.reduce((s, k) => s + g.attributes[k].itemSize, 0), extra = new Float32Array(n * size);
  let at = 0;
  for (const k of keep) { const a = g.attributes[k]; for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) extra[i * size + at + j] = a.getComponent(i, j); at += a.itemSize; }
  let index: Uint32Array = Uint32Array.from(g.index!.array);
  if (SLIM) index = Simplifier.simplifyWithAttributes(index, pos, 3, extra, size, new Array(size).fill(error), null, 0, error, ['ErrorAbsolute'] as never)[0];
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3)); out.setIndex(new BufferAttribute(index, 1));
  const nor = g.attributes.normal, normal = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) normal.set([nor.getX(i), nor.getY(i), nor.getZ(i)], i * 3);
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  for (const k of keep) out.setAttribute(k, g.attributes[k]);
  return out;
}

/** A solid shape with fewer triangles: nobody feels a few cm underfoot on a hillside. Unused points are dropped. */
export function coarser(verts: Float32Array, index: Uint32Array, error: number): { verts: Float32Array; index: Uint32Array } {
  if (!SLIM || index.length < 600) return { verts, index };
  const less = Simplifier.simplify(index, verts, 3, 0, error, ['ErrorAbsolute'] as never)[0], to = new Int32Array(verts.length / 3).fill(-1), kept: number[] = [];
  const out = less.map((i) => { if (to[i] < 0) { to[i] = kept.length / 3; kept.push(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]); } return to[i]; });
  return { verts: Float32Array.from(kept), index: out };
}

/**
 * The islands in the travel version: lawns keep their shape to `top` metres, since feet and plants stand on them, cliffs to `near` metres beside a road,
 * and other cliffs and undersides to `side`. The edges between the three stay as they are, so nothing can open there.
 */
export function land(verts: Float32Array, index: Uint32Array, top: number, side: number, near = side): Uint32Array {
  const lawn: number[] = [], cliff: number[] = [], beside: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1], uz = verts[b + 2] - verts[a + 2], vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1], vz = verts[c + 2] - verts[a + 2];
    const y = uz * vx - ux * vz, size = Math.hypot(uy * vz - uz * vy, y, ux * vy - uy * vx); (y > .72 * size ? lawn : near < side && nearestRoad(verts[a], verts[a + 2]).far < 45 ? beside : cliff).push(index[i], index[i + 1], index[i + 2]);
  }
  const less = (list: number[], error: number): Uint32Array => (list.length ? Simplifier.simplify(Uint32Array.from(list), verts, 3, 0, error, ['ErrorAbsolute', 'LockBorder'] as never)[0] : new Uint32Array(0));
  const parts = [less(lawn, top), less(beside, near), less(cliff, side)], out = new Uint32Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
