// Builds everything that stands on the rock: towns, camps, tracks, plants.
import { Dresser } from './dress.ts';
import type { StaticSolids } from './dress.ts';
import { buildBootHill } from './places/boothill.ts';
import { buildBrasscap } from './places/brasscap.ts';
import { buildBankLadders } from './places/banks.ts';
import { buildCanyonCamps } from './places/camps.ts';
import { buildHalt, buildLineLamps, buildLongDrop } from './places/canyon.ts';
import { buildCrossings } from './places/crossings.ts';
import { buildCanyonMouths } from './places/mouths.ts';
import { buildPerdition } from './places/perdition.ts';
import { buildRanches } from './places/ranches.ts';
import { buildScree } from './places/scree.ts';
import { buildHouses } from './places/houses.ts';
import { buildLariat } from './places/lariat.ts';
import { buildMission } from './places/mission.ts';
import { buildWorkings } from './places/workings.ts';
import { buildGuards } from './props/guards.ts';
import { registerNature } from './props/nature.ts';
import { buildRailroad } from './rail.ts';
import type { Railroad } from './rail.ts';
import { buildRoadMask } from './roads.ts';
import { scatterNature } from './scatter.ts';
import type { KeepOut } from './scatter.ts';
import type { Terrain } from './terrain.ts';
import { finishWorld } from './world-view.ts';
import type { World } from './world-view.ts';

export { finishWorld, type World } from './world-view.ts';

export function buildWorld(terrain: Terrain, physics: StaticSolids, onProgress: (f: number) => void): World {
  terrain.setRoadMask(buildRoadMask((x, z) => terrain.heightAt(x, z)));
  const d = new Dresser(physics, terrain);
  const rail = placeWorld(d, onProgress);
  return finishWorld(terrain, d, rail, d.finish(), onProgress);
}

/** Deterministic placement, also run by the one-shot construction worker. */
export function placeWorld(d: Dresser, onProgress: (f: number) => void): Railroad {
  const keep: KeepOut[] = [];
  registerNature(d);
  buildBrasscap(d, keep);
  const rail = buildRailroad(d, keep);
  buildHalt(d, keep);
  buildLongDrop(d, keep);
  buildLineLamps(d, rail);
  buildCanyonMouths(d, keep);
  buildBankLadders(d);
  buildCanyonCamps(d, keep);
  buildScree(d);
  buildPerdition(d, keep);
  buildRanches(d, keep);
  buildBootHill(d, keep);
  buildCrossings(d, keep);
  buildWorkings(d, keep);
  buildMission(d, keep);
  buildHouses(d, keep);
  buildLariat(d, keep);
  onProgress(0.2);
  scatterNature(d, keep);
  onProgress(0.8);
  buildGuards(d);
  return rail;
}
