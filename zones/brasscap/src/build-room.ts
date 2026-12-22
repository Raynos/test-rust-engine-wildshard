// Builds the room's world as the room does, with nobody in it.
import './node-world.ts';
import { Group } from 'three';
import { Physics } from './cuts/solids.ts';
import { rng } from './chance.ts';
import { litBase, lights, makeLit } from './room/render/lit.ts';
import { Terrain } from './room/world/terrain.ts';
import { buildWorld } from './room/world/world.ts';

export async function buildRoom() {
  // The room's only loose chance is the wood grain on its painted boards.
  const chance = Math.random; Math.random = rng('brasscap');
  const quiet = console.info; console.info = () => {};
  // The room's stand-in material forgets the picture a sign is lettered with, so it is kept beside it.
  const keep = (opts: any): any => { litBase.make = null; const m = makeLit(opts); litBase.make = keep; m.userData.map = opts.map; return m; }; litBase.make = keep;
  try {
    const physics = new Physics(), terrain = new Terrain(); await terrain.load();
    const world = buildWorld(terrain, physics as any, () => {}), scene = new Group();
    scene.add(terrain.group, world.group); scene.updateMatrixWorld(true);
    return { scene, terrain, world, physics, lamps: lights.lights };
  } finally { litBase.make = null; Math.random = chance; console.info = quiet; }
}
