// The giant tree in the middle: the room's own bark, roots, limbs and crown.
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { castsShadow, far, leaves, solid, kind, throwsShade, type Zone } from '@engine2/sdk';
import { boughMaterial, heartBarkMaterial } from '../shaders/tree.ts';
import { pending, tex, texPair } from './cuts/gfx.ts';
import { afar } from './fronds.ts';
import { barkHoles } from './heartways.ts';
import { Heartpine } from './room/world/heartpine.ts';
import { heartPlan } from './room/world/heartwood.ts';
import { SLIM, split } from './split.ts';
import { cutHoles } from './ways.ts';

/** It sways as one with no lean, so its "height" for the wind is endless. */
const STILL = 1e5;

/**
 * Up to here a spray is the room's own card with its picture. From there on it is `afar`: the bend it loses is a pixel wide at most. The sprays of
 * the fifteen boughs that reach out furthest are three times as large and bend by three times as much, so they stay cards for longer.
 */
const NEAR = { thin: 245, gone: 400 }, NEAR_WIDE = { thin: 600, gone: 1000 }, WIDE = 15, SHOWN = 155;

let tree: Heartpine | null = null;
const built = (): Heartpine => (tree ??= new Heartpine());
/** `Heartpine` leaves gaps in its crown for the treetop town: import the town's code before calling this. */
export async function heart(zone: Zone): Promise<number> {
  const made = built(), [bark, crown] = made.group.children as Mesh[], old = texPair('bark_old'), boughs = tex('tex/boughs.webp', true, false);
  await Promise.all(pending);
  // The hollow's two doors go through the bark.
  { const { x, y, z } = made.group.position; bark.geometry.translate(x, y, z); cutHoles(bark.geometry, barkHoles(heartPlan())); bark.geometry.translate(-x, -y, -z); }
  bark.geometry.name = 'giant tree wood'; crown.geometry.name = 'giant tree boughs';
  const group = new Group(); group.name = 'giant tree'; group.position.copy(made.group.position);
  const wood = solid(new Mesh(bark.geometry, heartBarkMaterial(old.map, old.nra)), { surface: 'wood' });
  // Its trunk, roots and limbs stay for good; the slim branches in the crown are loose tubes, and leave far away.
  wood.name = bark.geometry.name;
  if (!bark.geometry.index) throw new Error('the bark has no index');
  group.add(...split([wood], { cell: 60, fine: SLIM, name: wood.name }).map((m) => solid(m, { surface: 'wood' })));
  const source = crown.geometry, material = boughMaterial(boughs, STILL), after = boughMaterial(boughs, STILL, SHOWN);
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
    const mass = new Mesh(leaves(part, { each: 8, last: 24 }), material);
    mass.name = part.name;
    kind(mass, 'tree');
    const late = new Mesh(leaves(afar(part), { each: 3, last: 24 }), after); late.name = part.name + ' far'; kind(late, 'tree');
    // The room's Heartpine throws the shadow of its wood alone.
    group.add(far(castsShadow(mass, false), 'none', index < WIDE ? NEAR_WIDE : NEAR), throwsShade(castsShadow(late, false), false));
    first = end;
  }
  if (first !== source.getAttribute('position').count) throw new Error('Heartpine has unassigned foliage');
  zone.add(group);
  return (bark.geometry.index!.count + crown.geometry.index!.count) / 3;
}
