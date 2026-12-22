// The giant tree in the middle: the room's own bark, roots, limbs and crown.
import { Group, Mesh } from 'three';
import { leaves, solid, type Zone } from '@engine2/sdk';
import { boughMaterial, heartBarkMaterial } from '../shaders/tree.ts';
import { pending, tex, texPair } from './cuts/gfx.ts';
import { Heartpine } from './room/world/heartpine.ts';
import { groundHeight } from './room/world/layout.ts';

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
  bark.geometry.name = 'giant tree wood'; crown.geometry.name = 'giant tree boughs';
  const group = new Group(); group.name = 'giant tree'; group.position.copy(made.group.position);
  group.add(solid(new Mesh(bark.geometry, heartBarkMaterial(old.map, old.nra)), { surface: 'wood' }), new Mesh(leaves(crown.geometry, { each: 4, last: 24 }), boughMaterial(boughs, STILL)));
  group.children.forEach((c, i) => { c.name = i ? 'giant tree boughs' : 'giant tree wood'; });
  zone.add(group);
  return (bark.geometry.index!.count + crown.geometry.index!.count) / 3;
}
