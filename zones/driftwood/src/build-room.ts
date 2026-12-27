// Builds the room's world as the room does, with nobody in it.
import './node-world.ts';
import { Group } from 'three';
import { DAY_PHASE, SEA } from '../shaders/common.ts';
import { rng } from './chance.ts';
import { loadKit } from './room/render/kit/pieces.ts';
import { buildCliffRocks, drawnLand, layBedSolids } from './room/render/cliffRocks.ts';
import { bakeLampMap, lampSites } from './room/render/lampMap.ts';
import { Scatter } from './room/render/scatter.ts';
import { buildShore } from './room/render/shore.ts';
import { buildSites } from './room/render/sites.ts';
import { Site } from './room/render/models/kit.ts';
import { buildTerrainMeshes } from './room/render/terrainMesh.ts';
import { GameWorld } from './room/world/world.ts';
import { buildWays } from './ways.ts';

export async function buildRoom() {
  const chance = Math.random, clock = globalThis.setTimeout;
  Math.random = rng('driftwood');
  // (the room fetches lighter models of far sites on a timer; the engine makes its own)
  (globalThis as any).setTimeout = () => 0;
  try {
    const world = new GameWorld(), land = world.terrain, drawn = drawnLand(land), terrain = buildTerrainMeshes(land, drawn), env = world.env;
    // a clear day, at the moment the falling tide passes its middle
    env.dayPhase = DAY_PHASE; for (env.tidePhase = .2; env.tide > SEA && env.tidePhase < .6;) env.tidePhase += .0005;
    await loadKit();
    const sites = buildSites(land), scatter = new Scatter(land);
    const ground = { upper: (x: number, z: number) => land.upperAt(x, z), lower: (x: number, z: number) => land.lowerAt(x, z) };
    const lamps = bakeLampMap([...lampSites(sites), { lights: scatter.lights.map((l) => ({ ...l, r: l.r * .7 })), layer: 'lower' }] as any, ground);
    const shore = buildShore(land), cliffs = buildCliffRocks(land), ways = buildWays(world), scene = new Group();
    scene.add(terrain.upper, terrain.roots, terrain.lower);
    for (const s of sites) (s.layer === 'upper' ? terrain.upper : terrain.lower).add(s.mesh);
    terrain.upper.add(scatter.upper, shore, cliffs); terrain.lower.add(scatter.lower); terrain.roots.add(scatter.roots);
    scene.updateMatrixWorld(true);
    // (the walls of the two bedded coasts are solid behind their skin)
    const beds = new Site('beds', 1); for (const id of ['driftwood', 'port'] as const) layBedSolids(beds, (x, z) => land.upperAt(x, z), id);
    return { world, terrain, sites, scatter, shore, cliffs, walls: beds.build().collision!, drawn, lamps, ways, scene };
  } finally { Math.random = chance; globalThis.setTimeout = clock; }
}
