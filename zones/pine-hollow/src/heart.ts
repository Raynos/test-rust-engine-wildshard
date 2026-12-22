// The giant tree in the middle: the room's own bark, roots, limbs and crown.
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { leaves, solid, kind, type Zone } from '@engine2/sdk';
import { boughMaterial, heartBarkMaterial } from '../shaders/tree.ts';
import { pending, tex, texPair } from './cuts/gfx.ts';
import { FROND, fronds } from './fronds.ts';
import { barkHoles } from './heartways.ts';
import { Heartpine } from './room/world/heartpine.ts';
import { heartPlan } from './room/world/heartwood.ts';
import { groundHeight } from './room/world/layout.ts';
import { HAZE_ENDS, split } from './split.ts';
import { cutHoles } from './ways.ts';

/** It sways as one with no lean, so its "height" for the wind is endless. */
const STILL = 1e5;

let tree: Heartpine | null = null;
const built = (): Heartpine => (tree ??= new Heartpine());
/** Where its roots stand at the height of a body, or lie just under the turf: a road has to keep clear of these. */
export function roots(): [x: number, z: number][] {
  const g = built().group, p = (g.children[0] as Mesh).geometry.getAttribute('position'), out: [number, number][] = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + g.position.x, z = p.getZ(i) + g.position.z, up = p.getY(i) + g.position.y - groundHeight(x, z); if (up > -4 && up < 3.6 && Math.hypot(x, z) > 40) out.push([x, z]); }
  return out;
}

/** `Heartpine` leaves gaps in its crown for the treetop town: import the town's code before calling this. */
export async function heart(zone: Zone): Promise<number> {
  const made = built(), [bark, crown] = made.group.children as Mesh[], old = texPair('bark_old'), boughs = tex('tex/boughs.webp', true, false);
  await Promise.all(pending);
  // The hollow's two doors go through the bark.
  { const { x, y, z } = made.group.position; bark.geometry.translate(x, y, z); cutHoles(bark.geometry, barkHoles(heartPlan())); bark.geometry.translate(-x, -y, -z); }
  bark.geometry.name = 'giant tree wood'; crown.geometry.name = 'giant tree boughs';
  const group = new Group(); group.name = 'giant tree'; group.position.copy(made.group.position);
  const wood = solid(new Mesh(bark.geometry, heartBarkMaterial(old.map, old.nra)), { surface: 'wood' });
  // The trunk stays for good; its roots over the ground and the limbs in the crown are loose tubes, and leave in the haze.
  wood.name = bark.geometry.name;
  if (!bark.geometry.index) throw new Error('the bark has no index');
  group.add(...split([wood], { cell: 1000, fine: [{ wide: 30, ...HAZE_ENDS }], name: wood.name }).map((m) => solid(m, { surface: 'wood' })));
  const source = crown.geometry, material = boughMaterial(boughs, STILL);
  // Cards have two segments. Keep their winding, colour, wind and exact position.
  let first = 0;
  for (const [index, end] of made.boughEnds.entries()) {
    const part = new BufferGeometry();
    for (const [name, attr] of Object.entries(source.attributes)) {
      const { array, itemSize, normalized } = attr;
      part.setAttribute(name, new BufferAttribute(array.slice(first * itemSize, end * itemSize), itemSize, normalized));
    }
    const indices = Array.from(source.index!.array.slice(first / 9 * 24, end / 9 * 24), i => i - first);
    if (indices.some(i => i < 0 || i >= end - first)) throw new Error('Heartpine split a bough across two masses');
    part.setIndex(indices);
    part.name = 'giant tree boughs ' + index;
    const mass = new Mesh(leaves(fronds(part), { each: FROND, last: 24 }), material);
    mass.name = part.name;
    kind(mass, 'tree');
    group.add(mass);
    first = end;
  }
  if (first !== source.getAttribute('position').count) throw new Error('Heartpine has unassigned foliage');
  zone.add(group);
  return (bark.geometry.index!.count + crown.geometry.index!.count) / 3;
}
