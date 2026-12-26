// Rocks that reach past the zone's edge end before it, as one body: what hangs over is squeezed into the last two metres, sides, bottom and top
// together. Seen from the road a rock keeps its outline and its faces, and from inside it stands where the room has it.
// (Before, they were shared like all others and each copy was moved in. What the builder gave points of its own, a rock's bottom and its top,
// stayed behind: the rocks round the whole rim stood open and up to 8 m from their place, and people walked into them.)
import { BufferAttribute, type BufferGeometry } from 'three';

/** A place in the open and how far round it. */
export type Spot = readonly [x: number, z: number, r: number];
/** The wall under the land's edge stands from 249.98 m on: this far before it no rock's face can lie in it. */
const END = 249.9, SOFT = 2;

/** Squeezes every thing that reaches further than `edge` from the middle in x or z; with `only`, just those round one of these places. Tells how many. */
export function squeezed(g: BufferGeometry, edge: number, only?: readonly Spot[]): number {
  const P = g.attributes.position as BufferAttribute, N = g.attributes.normal as BufferAttribute, I = g.index!.array, n = P.count;
  // What touches in a point is one thing, also where the builder gave its parts points of their own.
  const up = Int32Array.from({ length: n }, (_, i) => i), first = new Map<string, number>(), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, o = first.get(k); if (o === undefined) first.set(k, i); else up[find(i)] = find(o); }
  for (let t = 0; t < I.length; t += 3) { up[find(I[t + 1])] = find(I[t]); up[find(I[t + 2])] = find(I[t]); }
  const things = new Map<number, { points: Set<number>; past: boolean; lo: [number, number]; hi: [number, number] }>();
  for (let t = 0; t < I.length; t++) {
    const i = I[t], r = find(i), x = P.getX(i), z = P.getZ(i); let b = things.get(r); if (!b) things.set(r, (b = { points: new Set(), past: false, lo: [x, z], hi: [x, z] }));
    b.points.add(i); b.past ||= Math.max(Math.abs(x), Math.abs(z)) > edge; b.lo = [Math.min(b.lo[0], x), Math.min(b.lo[1], z)]; b.hi = [Math.max(b.hi[0], x), Math.max(b.hi[1], z)];
  }
  let done = 0;
  for (const b of things.values()) {
    if (!b.past || (only && !only.some(([x, z, r]) => Math.hypot((b.lo[0] + b.hi[0]) / 2 - x, (b.lo[1] + b.hi[1]) / 2 - z) < r))) continue;
    done++;
    for (const i of b.points) {
      const p = [P.getX(i), P.getZ(i)], m = [N.getX(i), N.getZ(i)], y = N.getY(i);
      for (const k of [0, 1]) { const by = Math.abs(p[k]) - (END - SOFT); if (by <= 0) continue; const thin = Math.exp(-by / SOFT); p[k] = Math.sign(p[k]) * (END - SOFT * thin); m[k] /= Math.max(thin, .02); }
      const l = Math.hypot(m[0], y, m[1]) || 1; P.setXYZ(i, p[0], P.getY(i), p[1]); N.setXYZ(i, m[0] / l, y / l, m[1] / l);
    }
  }
  return done;
}
