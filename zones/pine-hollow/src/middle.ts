// What stands for a cliff from about 200 m on, when the full one leaves.
import type { BufferGeometry } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

/**
 * A rock in about `points` points, a little inside the full one, which hides it close by. The cook stops at 60,000 triangles
 * for all copies of a model, and leaves each cliff 1,000 of them out to 2 km.
 */
export async function plainRock(full: BufferGeometry, points: number): Promise<BufferGeometry> {
  const g = await new SimplifyModifier().modify(full, full.getAttribute('position').count - points), p = g.getAttribute('position'), n = g.getAttribute('normal');
  g.computeBoundingSphere(); const inside = g.boundingSphere!.radius * 0.03;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * inside, p.getY(i) - n.getY(i) * inside, p.getZ(i) - n.getZ(i) * inside);
  return g;
}
