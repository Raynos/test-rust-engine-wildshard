// Takes out triangles that nobody misses: no point of a surface moves by more than some millimetres.
import { BufferAttribute, type BufferGeometry } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;
export const counted = { before: 0, after: 0 };
/** `off`: metres */
export function simpler(g: BufferGeometry, off: number): BufferGeometry {
  const index = g.index!.array as Uint32Array, before = index.length / 3; counted.before += before;
  if (before < 24 || !(off > 0)) { counted.after += before; return g; }
  const P = g.getAttribute('position').array as Float32Array, names = Object.keys(g.attributes).filter((n) => n !== 'position'), count = P.length / 3, wide = names.reduce((s, n) => s + g.getAttribute(n).itemSize, 0), all = new Float32Array(count * wide), weights: number[] = [];
  let at = 0; for (const n of names) { const a = g.getAttribute(n), s = a.itemSize; for (let k = 0; k < s; k++) weights.push(n === 'normal' ? .005 : n === 'color' ? .05 : n === 'uv' ? .4 : n === 'aCode' ? 10 : n === 'aGlow' ? .1 : .01); for (let i = 0; i < count; i++) for (let k = 0; k < s; k++) all[i * wide + at + k] = a.array[i * s + k]!; at += s; }
  const [to] = MeshoptSimplifier.simplifyWithAttributes(index, P, 3, all, wide, weights, null, 0, off, ['ErrorAbsolute', 'LockBorder']);
  counted.after += to.length / 3; g.setIndex(new BufferAttribute(to, 1)); return g;
}
