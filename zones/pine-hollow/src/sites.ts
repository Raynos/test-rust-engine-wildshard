// The room's built places. So far those that dress the water (boulders, a fallen fir and a bench at the falls) and the landing of the lift.
import type { Mesh, Object3D } from 'three';
import { Group } from 'three';
import { solid, type Zone } from '@engine2/sdk';
import { convert } from './convert.ts';
import { pending } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { buildSites3 } from './room/world/sites3.ts';

const HERE = ['mossfall', 'mossfall-rocks', 'liftbase'];
export async function sites(zone: Zone): Promise<void> {
  const nowhere = { add: () => {} }, made = buildSites3(new Physics() as never, nowhere as never, []); await Promise.all(pending);
  const group = new Group(); group.name = 'sites';
  for (const o of made.children.filter((c: Object3D) => HERE.includes(c.name))) { const meshes: Mesh[] = []; o.traverse((c) => { if ((c as Mesh).isMesh) meshes.push(c as Mesh); }); convert(meshes); group.add(o); }
  zone.add(solid(group, { surface: 'stone' }));
}
