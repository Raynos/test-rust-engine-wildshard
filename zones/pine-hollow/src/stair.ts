// The mill's stair as the room has it: a slope that isn't drawn holds people, and they go through its treads. Drawn wood is solid here, and on treads 0.2 m apart
// the head came up against the edge of the upper floor, where the slope leaves 5 cm: nobody got up or down.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { Solid } from './cuts/solids.ts';

/** The slope under a house's one steep stair: of its boxes 0.2 m thick, the one that rises most. */
export function slopeOf(solids: readonly Solid[], label: string): Solid {
  const rise = (s: Solid): number => { const y = Array.from({ length: 8 }, (_, i) => s.verts[i * 3 + 1]); return Math.max(...y) - Math.min(...y); };
  const some = solids.filter((s) => s.kind === 'box' && s.label.startsWith(label) && Math.abs(s.half![1] - 0.1) < 1e-6 && s.half![2] > 1.5 && rise(s) > 2);
  if (some.length !== 1) throw new Error(`${label} has ${some.length} steep stairs, not one`);
  return some[0];
}
/** The slope as a shape that isn't drawn, and whether a point belongs to the treads and the two beams that carry them, not to the rail. */
export function stair(slope: Solid): { ramp: Mesh; tread: (x: number, y: number, z: number) => boolean } {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(slope.verts.slice(), 3)); g.setIndex([...slope.index]);
  const ramp = new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })); ramp.visible = false;
  const at = (i: number): Vector3 => new Vector3().fromArray(slope.verts, i * 3), [o, x, y, z] = [at(0), at(4), at(2), at(1)], mid = o.clone().add(at(7)).multiplyScalar(0.5);
  const into = new Matrix4().makeBasis(x.sub(o).normalize(), y.sub(o).normalize(), z.sub(o).normalize()).setPosition(mid).invert(), p = new Vector3(), [wide, , long] = slope.half!;
  return { ramp, tread: (a, b, c) => { p.set(a, b, c).applyMatrix4(into); return Math.abs(p.x) < wide + 0.06 && p.y > -0.2 && p.y < 0.33 && Math.abs(p.z) < long + 0.15; } };
}
