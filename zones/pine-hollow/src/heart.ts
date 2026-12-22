// The giant tree in the middle: the room's own bark, roots, limbs and crown.
import { Group, Mesh } from 'three';
import { leaves, type Zone } from '@engine2/sdk';
import { boughMaterial, heartBarkMaterial } from '../shaders/tree.ts';
import { pending, tex, texPair } from './cuts/gfx.ts';
import { Heartpine } from './room/world/heartpine.ts';

/** It sways as one with no lean, so its "height" for the wind is endless. */
const STILL = 1e5;

/** `Heartpine` leaves gaps in its crown for the treetop town: import the town's code before calling this. */
export async function heart(zone: Zone): Promise<number> {
  const made = new Heartpine(), [bark, crown] = made.group.children as Mesh[], old = texPair('bark_old'), boughs = tex('tex/boughs.webp', true, false);
  await Promise.all(pending);
  bark.geometry.name = 'giant tree wood'; crown.geometry.name = 'giant tree boughs';
  const group = new Group(); group.name = 'giant tree'; group.position.copy(made.group.position);
  group.add(new Mesh(bark.geometry, heartBarkMaterial(old.map, old.nra)), new Mesh(leaves(crown.geometry, { each: 4, last: 24 }), boughMaterial(boughs, STILL)));
  group.children.forEach((c, i) => { c.name = i ? 'giant tree boughs' : 'giant tree wood'; });
  zone.add(group);
  return (bark.geometry.index!.count + crown.geometry.index!.count) / 3;
}
