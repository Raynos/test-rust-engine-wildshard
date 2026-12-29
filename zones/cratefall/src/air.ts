// What the room draws and lets people through (its `col: 'none'`), where they would meet it: on the way of a deck, or on foot. The cook makes solid
// whatever is drawn and stands still, so these few things go into shapes of their own that say they are air. All else with that word lies on
// something solid, hangs too high or is too small to stop anybody, and stays where it is: each shape of its own costs the page one more.
import { BufferAttribute, BufferGeometry } from 'three';

type V3 = readonly [number, number, number];
/** Boxes in the zone's own metres. A triangle belongs to one if all of it is inside. */
interface Airy { what: string; from: V3; to: V3 }
/** The hoist chains in the vault's shaft with the ring at each one's end (the room: world/vault.ts). The third hangs where the shuttle passes. */
const chain = (x: number, z: number, long: number): Airy => ({ what: 'hoist chain', from: [x - .25, -45.8 - long - .4, z - .25], to: [x + .25, -45.75, z + .25] });
export const AIR: readonly Airy[] = [chain(196.5, -30, 13), chain(202.5, -20, 16), chain(207.2, -17.5, 10), chain(192.5, -33, 8)];

/** Takes the triangles that are air out of a shape in the zone's metres and gives them as one of their own, or null if it has none. */
export function airOf(g: BufferGeometry, boxes: readonly Airy[] = AIR): BufferGeometry | null {
  const P = g.attributes.position, I = g.index!.array, stays: number[] = [], air: number[] = [];
  const inside = (i: number, b: Airy): boolean => [P.getX(i), P.getY(i), P.getZ(i)].every((v, k) => v >= b.from[k] && v <= b.to[k]);
  for (let t = 0; t < I.length; t += 3) (boxes.some((b) => inside(I[t], b) && inside(I[t + 1], b) && inside(I[t + 2], b)) ? air : stays).push(I[t], I[t + 1], I[t + 2]);
  if (!air.length) return null;
  g.setIndex(new BufferAttribute(Uint32Array.from(stays), 1));
  const points = [...new Set(air)], to = new Map(points.map((p, n) => [p, n])), out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) { const v = new Float32Array(points.length * a.itemSize); points.forEach((p, n) => { for (let c = 0; c < a.itemSize; c++) v[n * a.itemSize + c] = a.getComponent(p, c); }); out.setAttribute(name, new BufferAttribute(v, a.itemSize)); }
  out.setIndex(new BufferAttribute(Uint32Array.from(air, (p) => to.get(p)!), 1)); return out;
}
