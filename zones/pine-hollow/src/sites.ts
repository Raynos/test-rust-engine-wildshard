// The room's built places: those that dress the water (boulders, a fallen fir and a bench at the falls), the landing of the lift, and
// the ways in: Brakkenhold Gate and the Maw down to the mines, and the door between the giant tree's roots.
import { Group, Mesh, type Object3D } from 'three';
import { solid, type Zone } from '@engine2/sdk';
import { convert } from './convert.ts';
import { pending } from './cuts/gfx.ts';
import { flames, type Fire } from './flames.ts';
import { Physics } from './cuts/solids.ts';
import { Heartpine, heartRoots } from './room/world/heartpine.ts';
import type { Lamp } from './room/world/kit.ts';
import { buildSites3 } from './room/world/sites3.ts';
import { slimmer } from './split.ts';
import { lampsOf } from './town.ts';
import { CRAG_HOLES, cutHoles, lineHoles } from './ways.ts';

const HERE = ['mossfall', 'mossfall-rocks', 'liftbase', 'gate', 'gate-crag', 'maw', 'maw-rocks', 'rootdoor'], WAYS_IN = [[121, -110], [-48, -180], [6, 28]];
export async function sites(zone: Zone): Promise<void> {
  const lamps: Lamp[] = [], fires: Fire[] = [], made = buildSites3(new Physics() as never, { add: (l: Lamp[], f: Fire[] = []) => { lamps.push(...l); fires.push(...f); } } as never, Heartpine.last?.rootSamples ?? heartRoots()); await Promise.all(pending);
  const group = new Group(); group.name = 'sites';
  for (const o of made.children.filter((c: Object3D) => HERE.includes(c.name))) { const meshes: Mesh[] = []; o.traverse((c) => { if ((c as Mesh).isMesh) meshes.push(c as Mesh); }); if (o.name === 'gate-crag') for (const m of meshes) { const whole = m.geometry.clone(); cutHoles(m.geometry, CRAG_HOLES); if (!lineHoles(m.geometry, whole, CRAG_HOLES)) throw new Error('the stair no longer runs through the crag over the gate'); } convert(meshes); group.add(o); }
  const near = (l: { x: number; z: number }): boolean => WAYS_IN.some(([x, z]) => Math.hypot(l.x - x, l.z - z) < 25);
  lampsOf(zone, lamps.filter(near)); flames(zone, fires.filter(near), 150);
  group.updateMatrixWorld(true); const all: Mesh[] = []; group.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const one = new Mesh(m.geometry.clone().applyMatrix4(m.matrixWorld), m.material); one.name = m.name; all.push(one); });
  group.clear(); group.add(...slimmer(all, 'sites')); zone.add(solid(group, { surface: 'stone' }));
}
