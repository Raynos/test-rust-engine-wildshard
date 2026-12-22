// Fewer triangles where nobody can tell.
import { BufferAttribute, type BufferGeometry } from 'three';
import { MeshoptSimplifier as Simplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

await Simplifier.ready;
/** Takes points away while the surface moves less than `error` metres. `weigh`: how many metres a change of 1 in some point data counts for.
 *  The shape's rim stays as it is, so that it still meets its neighbour. */
export function slim(g: BufferGeometry, error: number, weigh: Record<string, number>): void {
  const names = Object.keys(weigh), n = g.getAttribute('position').count, weights = names.flatMap((k) => new Array<number>(g.getAttribute(k).itemSize).fill(weigh[k])), size = weights.length, extra = new Float32Array(n * size);
  let at = 0; for (const k of names) { const a = g.getAttribute(k); for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) extra[i * size + at + j] = a.getComponent(i, j); at += a.itemSize; }
  const [index] = Simplifier.simplifyWithAttributes(Uint32Array.from(g.index!.array), new Float32Array(g.getAttribute('position').array), 3, extra, size, weights, null, 0, error, ['ErrorAbsolute', 'LockBorder']);
  g.setIndex(new BufferAttribute(index, 1));
}
