// The cliffs are scans of a rock's face: shells without a back. People and mounts came round them and in behind.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/**
 * The same shell with a back: a cone from its rim to one point behind it, half as deep again as the rock is. Straight from edge
 * to edge the back would come through the face, since the rim runs to and fro by nearly the whole depth. The face looks along +z.
 */
export function closed(g: BufferGeometry, name: string): BufferGeometry {
  const from = g.index ? g.toNonIndexed() : g, p = from.getAttribute('position'), ids = new Map<string, number>(), at: number[] = [], of: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join(); let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = at.length)); at.push(i); }
    of.push(id);
  }
  const edges = new Map<string, [number, number]>();
  for (let t = 0; t < of.length; t += 3) for (let k = 0; k < 3; k++) { const a = of[t + k], b = of[t + (k + 1) % 3]; if (a !== b) edges.set(`${a} ${b}`, [a, b]); }
  const rim = [...edges.values()].filter(([a, b]) => !edges.has(`${b} ${a}`)), next = new Map(rim);
  // One rim, once round. Anything else is another scan than the three this was made for.
  let steps = 0; for (let a = rim[0]?.[0]; steps < rim.length; steps++) { const b = next.get(a); if (b === undefined) break; a = b; if (a === rim[0][0]) { steps++; break; } }
  if (!rim.length || next.size !== rim.length || steps !== rim.length) throw new Error(`${name}: its rim is not one ring (${rim.length} edges, ${steps} in the first)`);
  const corner = (id: number): Vector3 => new Vector3().fromBufferAttribute(p, at[id]), tip = new Vector3(), a = new Vector3(), b = new Vector3(), n = new Vector3(); let long = 0;
  for (const [i, j] of rim) { a.copy(corner(i)); b.copy(corner(j)); const l = a.distanceTo(b); long += l; tip.addScaledVector(a.add(b), l / 2); }
  g.computeBoundingBox(); const box = g.boundingBox!; tip.divideScalar(long); tip.z = box.min.z - (box.max.z - box.min.z) / 2;
  const spots: number[] = [], up: number[] = [];
  for (const [i, j] of rim) {
    const u = corner(i), v = corner(j); n.crossVectors(a.copy(u).sub(v), b.copy(tip).sub(v)).normalize();
    for (const q of [v, u, tip]) { spots.push(q.x, q.y, q.z); up.push(n.x, n.y, n.z); }
  }
  const out = new BufferGeometry(); out.name = g.name;
  for (const [key, had] of Object.entries(from.attributes)) {
    const more = key === 'position' ? spots : key === 'normal' ? up : new Array<number>(rim.length * 3 * had.itemSize).fill(0), all = new Float32Array(had.count * had.itemSize + more.length);
    for (let i = 0; i < had.count; i++) for (let k = 0; k < had.itemSize; k++) all[i * had.itemSize + k] = had.getComponent(i, k);
    all.set(more, had.count * had.itemSize); out.setAttribute(key, new BufferAttribute(all, had.itemSize));
  }
  return out;
}
