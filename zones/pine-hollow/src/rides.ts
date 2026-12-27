// Where one starts, as in the room, and the elk that wait for a rider: on open ground beside the room's own places, never in a track.
import { Group, Mesh } from 'three';
import { far, type Zone } from '@engine2/sdk';
import { coatMaterial } from '../shaders/coat.ts';
import { buildMount } from './room/world/beasts.ts';

/** Its name, where it stands and which way it looks. */
const ELK: [name: string, x: number, z: number, facing: number][] = [['north', 30, -186, Math.PI], ['south', 8, 221, 0], ['east', 118, -100, Math.PI / 2], ['west', -146, 24, -Math.PI / 2], ['meadow', -42, 41, 0.6]];

export async function rides(zone: Zone): Promise<void> {
  // The room's own canopy elk, standing. It looks to +z there and has to look to -z here.
  const body = buildMount('elk').mesh.geometry.clone(), coat = coatMaterial();
  for (const a of ['skinIndex', 'skinWeight', 'aGlow', 'uv']) body.deleteAttribute(a);
  body.rotateY(Math.PI); body.name = 'canopy elk';
  for (const [name, x, z, facing] of ELK) { const one = far(new Mesh(body, coat), 'none'); one.name = 'canopy elk'; const craft = new Group(); craft.add(one); zone.ride(`elk-${name}`, { kind: 'animal', at: [x, zone.heightAt(x, z), z], facing, craft }); }
  zone.spawn([2, zone.heightAt(2, 226) + 0.1, 226], 0);
}
