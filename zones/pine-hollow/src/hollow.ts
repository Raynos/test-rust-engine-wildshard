// The Heartwood: the hollow inside the giant tree, from the hall between its roots past the heart chamber to the rings under the crown.
// The room's own building code; heartways.ts opens its doors and adds the stair where the room only had a lift of sap.
import { Color, Group, Mesh, type BufferGeometry, type Object3D } from 'three';
import { far, solid, type Zone } from '@engine2/sdk';
import { seedMaterial } from '../shaders/heartwood.ts';
import { grade } from '../shaders/sky.ts';
import { heartMaterials, pack } from './crown.ts';
import { askedOf, pending } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { buildHeartwood } from './room/world/heartwood.ts';
import { rails } from './rails.ts';
import { slim } from './slim.ts';
import type { Lamp } from './room/world/kit.ts';
import { lampsOf } from './lamps.ts';
import { split } from './split.ts';

/** Nothing of it shows from outside but through its two doors. The highest view, up the hall, is about 90 m. */
const WOOD = { gone: 130, thin: 104 }, FINE = [{ wide: 0.13, gone: 100, thin: 70 }, { wide: Infinity, gone: 130, thin: 100 }];
const light = (r: number, g: number, b: number): Color => new Color(r, g, b);

export async function hollow(zone: Zone): Promise<{ triangles: number; pieces: number }> {
  const inside = zone.space('heartwood', { box: [-32, 4, -32, 32, 222, 32], exposure: 1.4, glow: 0.12, grade: grade(0.92) });
  inside.sun(null); inside.sky({ zenith: '#000000', horizon: '#000000', ground: '#000000' });
  inside.ambient(light(0.4, 0.3, 0.2), light(0.3, 0.18, 0.09), 1.7); inside.fog({ colour: light(0.05, 0.03, 0.015), density: 0.004 });

  // Its lamps shine as real ones as well as from the wood they are baked on, as in the mines.
  const physics = new Physics(), lamps: Lamp[] = [], made = await buildHeartwood(physics as never, { add: (l: Lamp[]) => lamps.push(...l) } as never, undefined, 'inner'), { heart, sap } = await heartMaterials(); await Promise.all(pending);
  lampsOf(inside as never, lamps, { join: 6, least: 12 });
  const inner = made.getObjectByName('heartwood:inner')!, group = new Group(), loose: Mesh[] = []; group.name = 'hollow'; let triangles = 0;
  const count = (g: BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  for (const o of [...inner.children] as Mesh[]) {
    if (!(o as Object3D as Mesh).isMesh) continue;
    const key = askedOf(o.material as never)?.key, g = o.geometry; if (!count(g)) continue;
    if (key === 'heartwood8') {
      const rock = o.matrixAutoUpdate === false; pack(g); const one = new Mesh(g, heart as never); one.name = g.name = 'hollow wood';
      if (!rock) { loose.push(one); continue; }
      slim(g, 0.06, { normal: 0.04, color: 0.2, aHeart: 0.08 }); g.computeBoundingBox(); const m = g.boundingBox!.getCenter(one.position); g.translate(-m.x, -m.y, -m.z);
      triangles += count(g); group.add(far(one, 'none', WOOD));
    } else if (key === 'heartglow4') { g.deleteAttribute('aLampLit'); if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i)); loose.push(new Mesh(g, sap as never)); }
    else if (key === 'heartseed9') { const one = new Mesh(g, seedMaterial([o.position.x, o.position.y, o.position.z]) as never); one.name = g.name = 'heart seed'; one.position.copy(o.position); g.deleteAttribute('aLampLit'); triangles += count(g); group.add(far(one, 'none', WOOD)); }
    else throw new Error(`the hollow has a mesh of '${key}' that nothing here draws`);
  }
  const pieces = split(loose, { cell: 40, fine: FINE, name: 'hollow' }); for (const m of pieces) triangles += count(m.geometry);
  group.add(...pieces); inside.add(solid(group, { surface: 'wood' })); inside.add(rails(physics, 'the hollow').mesh);
  return { triangles, pieces: group.children.length };
}
