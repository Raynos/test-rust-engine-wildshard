// The cook closes the crown of one tree into a plain shell from afar. The room keeps all the leaves of an island in one shape,
// and no shell fits an orchard: from 8 km those leaves were half of the zone's weight. So here a few trees at a time get their own.
import { Vector3, type BufferGeometry } from 'three';
import { chosen } from './leave.ts';

/** Shoots nearer to each other than this, in metres, belong to one tree. */
const LINK = 2;
/** Fewer shoots than this join their neighbour, if the two are together no wider than WIDE metres and no further apart than GAP. A shape of its own takes a
 * page of the pool at every distance, and one tree fills a quarter of it: 995 single crowns held 1,500 pages, also for someone at the zone's corner.
 * Not wider: from afar a crown is four triangles, which are over 4 m off for a group of more than 16 m from middle to edge. The cook could take 23 such
 * groups only into the zone's very last shape, which has room for 32 parts in all. */
const FEW = 110, WIDE = 28, GAP = 30;
/** One far shoot: four triangles. */
const SHOOT = 12;

interface Tree { shoots: number[]; lo: Vector3; hi: Vector3 }

/** Parts a shape of far shoots into its trees. */
export function trees(g: BufferGeometry): BufferGeometry[] {
  const ix = g.index!.array, p = g.attributes.position, n = ix.length / SHOOT, v = new Vector3(); if (!Number.isInteger(n)) throw new Error(`sky-reach: ${ix.length} corners aren't whole shoots`);
  const at = Array.from({ length: n }, (_, i) => { const m = new Vector3(); for (let k = 0; k < SHOOT; k++) m.add(v.fromBufferAttribute(p, ix[i * SHOOT + k])); return m.divideScalar(SHOOT); });
  const up = at.map((_, i) => i), top = (x: number): number => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (at[a].distanceToSquared(at[b]) < LINK * LINK) up[top(a)] = top(b);
  const by = new Map<number, Tree>();
  at.forEach((m, i) => { const k = top(i); let t = by.get(k); if (!t) by.set(k, (t = { shoots: [], lo: m.clone(), hi: m.clone() })); t.shoots.push(i); t.lo.min(m); t.hi.max(m); });
  let list = [...by.values()]; const lo = new Vector3(), hi = new Vector3();
  const apart = (a: Tree, b: Tree): number => Math.hypot(...(['x', 'y', 'z'] as const).map((k) => Math.max(0, a.lo[k] - b.hi[k], b.lo[k] - a.hi[k])));
  for (;;) {
    list.sort((a, b) => a.shoots.length - b.shoots.length || a.shoots[0] - b.shoots[0]);
    let joined = false;
    for (const small of list) {
      if (small.shoots.length >= FEW) break;
      let best: Tree | null = null, near = GAP;
      for (const other of list) { if (other === small || lo.copy(small.lo).min(other.lo).distanceTo(hi.copy(small.hi).max(other.hi)) > WIDE) continue; const d = apart(small, other); if (d < near) { near = d; best = other; } }
      if (!best) continue;
      best.shoots.push(...small.shoots); best.lo.min(small.lo); best.hi.max(small.hi); list = list.filter((t) => t !== small); joined = true; break;
    }
    if (!joined) break;
  }
  return list.map((t) => chosen(g, t.shoots.sort((a, b) => a - b).flatMap((i) => [0, 1, 2, 3].map((k) => i * SHOOT / 3 + k))));
}
