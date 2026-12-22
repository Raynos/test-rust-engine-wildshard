// Builds the room's world as the room does, with nobody in it.
import './node-world.ts';
import { Group } from 'three';
import { DAY_PHASE, SEA } from '../shaders/common.ts';
import { rng } from './chance.ts';
import { loadKit } from './room/render/kit/pieces.ts';
import { buildCliffRocks } from './room/render/cliffRocks.ts';
import { bakeLampMap } from './room/render/lampMap.ts';
import { Scatter } from './room/render/scatter.ts';
import { buildShore } from './room/render/shore.ts';
import { buildSites } from './room/render/sites.ts';
import { buildTerrainMeshes } from './room/render/terrainMesh.ts';
import { GameWorld } from './room/world/world.ts';
import { buildWays } from './ways.ts';
import { buildCauseway } from './causeway.ts';
import { travel } from './travel.ts';

export async function buildRoom() {
  const chance = Math.random, clock = globalThis.setTimeout;
  Math.random = rng('driftwood');
  // (the room fetches lighter models of far sites on a timer; the engine makes its own)
  (globalThis as any).setTimeout = () => 0;
  try {
    const world = new GameWorld(), land = world.terrain, terrain = buildTerrainMeshes(land), env = world.env;
    // a clear day, at the moment the falling tide passes its middle
    env.dayPhase = DAY_PHASE; for (env.tidePhase = .2; env.tide > SEA && env.tidePhase < .6;) env.tidePhase += .0005;
    await loadKit();
    const sites = buildSites(land), causeway = travel.on ? buildCauseway(land) : null; if (causeway) sites.push(causeway.site as any); const scatter = new Scatter(land);
    const ground = { upper: (x: number, z: number) => land.upperAt(x, z), lower: (x: number, z: number) => land.lowerAt(x, z) };
    const lamps = bakeLampMap([...sites, { lights: scatter.lights.map((l) => ({ ...l, r: l.r * .7 })), layer: 'lower' }] as any, ground);
    const shore = buildShore(land), cliffs = buildCliffRocks(land), ways = buildWays(world), scene = new Group();
    scene.add(terrain.upper, terrain.roots, terrain.lower);
    for (const s of sites) (s.layer === 'upper' ? terrain.upper : terrain.lower).add(s.mesh);
    terrain.upper.add(scatter.upper, shore, cliffs); terrain.lower.add(scatter.lower); terrain.roots.add(scatter.roots);
    scene.updateMatrixWorld(true);
    return { world, terrain, sites, scatter, shore, cliffs, lamps, ways, causeway, scene };
  } finally { Math.random = chance; globalThis.setTimeout = clock; }
}
