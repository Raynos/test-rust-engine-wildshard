// Fewer triangles where nobody can tell.
import { nearSurface, type Vec } from '@engine2/sdk/compare';
import { BufferAttribute, type BufferGeometry } from 'three';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

await Simplifier.ready;
/** Where a triangle is looked at: its middle, its corners and the middle of its sides. */
const SPOTS = [[1 / 3, 1 / 3], [0, 0], [1, 0], [0, 1], [.5, 0], [0, .5], [.5, .5]] as const;
/** Takes points away while the surface moves about `error` metres, and nowhere more than twice that or 10 cm. `weigh`: how many metres a change of 1 in some point data counts for.
 *  The shape's rim stays as it is, so that it still meets its neighbour, and so do the points in `hold` (shade-edges.ts). */
export function slim(g: BufferGeometry, error: number, weigh: Record<string, number>, hold?: Uint8Array): void {
  const names = Object.keys(weigh), n = g.getAttribute('position').count, weights = names.flatMap((k) => new Array<number>(g.getAttribute(k).itemSize).fill(weigh[k])), size = weights.length, extra = new Float32Array(n * size);
  let at = 0; for (const k of names) { const a = g.getAttribute(k); for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) extra[i * size + at + j] = a.getComponent(i, j); at += a.itemSize; }
  const I = Uint32Array.from(g.index!.array), P = new Float32Array(g.getAttribute('position').array), lock = hold ? hold.slice() : new Uint8Array(n), limit = Math.min(.1, error * 2), was = nearSurface(P, I, limit);
  const same = new Map<string, number[]>(), at3 = (i: number): Vec => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], place = (i: number): string => at3(i).join(' '); for (let i = 0; i < n; i++) { const l = same.get(place(i)); if (l) l.push(i); else same.set(place(i), [i]); }
  let index: Uint32Array = I;
  // The simplifier takes a thin spike or a fold for flat. So its work is looked over both ways, and where something is too far off, the points stay.
  for (let turn = 0; ; turn++) {
    index = Simplifier.simplifyWithAttributes(I, P, 3, extra, size, weights, lock, 0, error, ['ErrorAbsolute', 'LockBorder'])[0];
    const now = nearSurface(P, index, limit), held = new Set<string>();
    const off = (l: Uint32Array, t: number, near: (p: Vec) => boolean): boolean => { const [a, b, c] = [at3(l[t]), at3(l[t + 1]), at3(l[t + 2])]; return SPOTS.some(([u, v]) => !near([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v) as Vec)); };
    for (let t = 0; t < I.length; t += 3) if (off(I, t, now)) for (let k = 0; k < 3; k++) held.add(place(I[t + k]));
    const wide = new Set<string>(); for (let t = 0; t < index.length; t += 3) if (off(index, t, was)) for (let k = 0; k < 3; k++) wide.add(place(index[t + k]));
    if (wide.size) for (let t = 0; t < I.length; t += 3) if ([0, 1, 2].some((k) => wide.has(place(I[t + k])))) for (let k = 0; k < 3; k++) held.add(place(I[t + k]));
    let more = 0; for (const key of held) for (const i of same.get(key)!) if (!lock[i]) { lock[i] = 1; more++; }
    if (!more) break; if (turn > 30) throw new Error('slim: the land does not settle');
  }
  g.setIndex(new BufferAttribute(index, 1));
}

/** A triangle with a side this long, in metres, keeps its corners: the cook bakes light where corners are and halfway between them, so a wall or a floor cut
 * another way gets its shadows in other places. There are few such triangles. */
const BROAD = 3;
/** The same for some of a shape's triangles, across creases and painted edges too. Gives back the triangles that stay. */
export function simplest(g: BufferGeometry, triangles: ArrayLike<number>, error: number, weigh: Record<string, number>, hold?: Uint8Array): Uint32Array {
  const names = Object.keys(weigh).filter((k) => g.getAttribute(k)), n = g.getAttribute('position').count, weights = names.flatMap((k) => new Array<number>(g.getAttribute(k).itemSize).fill(weigh[k])), size = weights.length, extra = new Float32Array(n * size);
  let at = 0; for (const k of names) { const a = g.getAttribute(k); for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) extra[i * size + at + j] = a.getComponent(i, j); at += a.itemSize; }
  const P = new Float32Array(g.getAttribute('position').array), lock = hold ? hold.slice() : new Uint8Array(n), side = (a: number, b: number): number => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  for (let t = 0; t < triangles.length; t += 3) { const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]]; if (Math.max(side(a, b), side(b, c), side(c, a)) >= BROAD) lock[a] = lock[b] = lock[c] = 1; }
  return Simplifier.simplifyWithAttributes(Uint32Array.from(triangles), P, 3, extra, size, weights, lock, 0, error, ['ErrorAbsolute', 'Permissive'])[0];
}
