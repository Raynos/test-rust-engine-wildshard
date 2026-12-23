// What stands for a rock or a cliff from a few hundred metres on, when the full one leaves.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

/**
 * A rock in about `points` points, a little inside the full one, which hides it close by. The full one's points are split
 * wherever its colour or normal breaks, and no simplifier crosses such a seam, so this goes by the places alone.
 */
export async function plainRock(full: BufferGeometry, points: number): Promise<BufferGeometry> {
  const p = full.getAttribute('position'), at = new Map<string, number>(), first: number[] = [], to = Array.from({ length: p.count }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join(' '); let n = at.get(k); if (n === undefined) { at.set(k, (n = first.length)); first.push(i); } return n; });
  const c = full.getAttribute('color'), n = full.getAttribute('normal'), mean = (a: typeof c): Float32Array => { const out = new Float32Array(first.length * a.itemSize), many = new Float32Array(first.length); to.forEach((k, i) => { many[k]++; for (let q = 0; q < a.itemSize; q++) out[k * a.itemSize + q] += a.getComponent(i, q); }); return out.map((v, i) => v / many[Math.floor(i / a.itemSize)]); };
  const bare = new BufferGeometry(), places = Float32Array.from(first.flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i)])); bare.setAttribute('position', new BufferAttribute(places, 3));
  const idx = full.index!.array, index: number[] = []; for (let i = 0; i < idx.length; i += 3) { const [a, b, d] = [to[idx[i]], to[idx[i + 1]], to[idx[i + 2]]]; if (a !== b && b !== d && a !== d) index.push(a, b, d); } bare.setIndex(index);
  const g = first.length > points ? await new SimplifyModifier().modify(bare, first.length - points) : bare, q = g.getAttribute('position'), colour = mean(c), normal = mean(n), size = c.itemSize;
  full.computeBoundingSphere(); const inside = full.boundingSphere!.radius * 0.02, pos = new Float32Array(q.count * 3), nor = new Float32Array(q.count * 3), col = new Float32Array(q.count * size), v = new Vector3();
  for (let i = 0; i < q.count; i++) {
    let near = 0, least = Infinity; for (let k = 0; k < first.length; k++) { const d = (places[k * 3] - q.getX(i)) ** 2 + (places[k * 3 + 1] - q.getY(i)) ** 2 + (places[k * 3 + 2] - q.getZ(i)) ** 2; if (d < least) { least = d; near = k; } }
    v.fromArray(normal, near * 3).normalize(); nor.set([v.x, v.y, v.z], i * 3); pos.set([q.getX(i) - v.x * inside, q.getY(i) - v.y * inside, q.getZ(i) - v.z * inside], i * 3); col.set(colour.subarray(near * size, (near + 1) * size), i * size);
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(pos, 3)); out.setAttribute('normal', new BufferAttribute(nor, 3)); out.setAttribute('color', new BufferAttribute(col, size)); out.setIndex(new BufferAttribute(Uint32Array.from(g.index!.array), 1));
  return out;
}
