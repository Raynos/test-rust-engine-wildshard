// Builds the room's world exactly as the room does, with nobody in it, and what its game puts there to stand still (standing.ts).
import { Scene } from 'three';
import { Flows } from './room/world/flow.ts';
import { Sites } from './room/world/sites.ts';
import { ZONE } from './room/world/layout.ts';
import { buildWorld } from './room/game/buildWorld.ts';
import { Physics } from './cuts/solids.ts';
import { standing } from './standing.ts';
export function buildRoom(grassDensity = 1) {
  const scene = new Scene(), solids = new Physics(ZONE.cloudY), sites = new Sites(), flows = new Flows();
  const { world, zone } = buildWorld({ scene, physics: solids as any, sites, flows, grassDensity });
  standing(zone);
  scene.updateMatrixWorld(true);
  return { scene, solids, sites, flows, world, zone };
}
