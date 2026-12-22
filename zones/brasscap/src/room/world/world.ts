// Builds everything that stands on the rock: towns, camps, tracks, plants.
import type * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { lights } from '../render/lit.ts';
import { Dresser } from './dress.ts';
import { buildBootHill } from './places/boothill.ts';
import { buildBrasscap } from './places/brasscap.ts';
import { buildCanyonCamps } from './places/camps.ts';
import { buildHalt, buildLineLamps, buildLongDrop } from './places/canyon.ts';
import { buildCrossings } from './places/crossings.ts';
import { buildCanyonMouths } from './places/mouths.ts';
import { buildPerdition } from './places/perdition.ts';
import { buildRanches } from './places/ranches.ts';
import { buildHouses } from './places/houses.ts';
import { buildLariat } from './places/lariat.ts';
import { SUMP_DRAIN_S, SUMP_DROP, SUMP_MOVERS } from './places/mines-north.ts';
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
import { buildRiver } from './water.ts';
import { buildWays } from '../../bridges.ts';
import { travel } from '../../travel.ts';

export interface World {
  dresser: Dresser;
  rail: Railroad;
  group: THREE.Group;
  /** `pumps`: the Consolidated's pumps are running, so the Sump stands dry. */
  update(dt: number, cam: THREE.Vector3, pumps?: boolean): void;
}

export function buildWorld(terrain: Terrain, physics: Physics, onProgress: (f: number) => void): World {
  const d = new Dresser(physics, terrain);
  const keep: KeepOut[] = [];
  terrain.setRoadMask(buildRoadMask((x, z) => terrain.heightAt(x, z)));
  registerNature(d);
  buildBrasscap(d, keep);
  const rail = buildRailroad(d, keep);
  buildHalt(d, keep);
  buildLongDrop(d, keep);
  buildLineLamps(d, rail);
  buildCanyonMouths(d, keep);
  buildCanyonCamps(d, keep);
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
  // travel: the roads are swept, then get their bridges
  if (travel.on) { d.clearRoads(); d.ways = true; buildWays(d); d.ways = false; }
  const group = d.finish();
  group.add(buildRiver((x, z) => terrain.heightAt(x, z)));
  for (const l of d.lamps) lights.add(l.pos, l.color, l.radius, { flicker: l.flicker, intensity: l.intensity ?? 1 });
  onProgress(1);
  // the Sump: 0 = flooded, 1 = pumped dry. Unknown until the first frame says which, so a save loads with it already down.
  let drained = -1;
  let shown = -1;
  return {
    dresser: d,
    rail,
    group,
    update(dt, cam, pumps = false) {
      d.cull(cam);
      const want = pumps ? 1 : 0;
      if (drained < 0) drained = want;
      else if (drained < want) drained = Math.min(want, drained + dt / SUMP_DRAIN_S);
      else if (drained > want) drained = want;
      if (drained !== shown) {
        shown = drained;
        // ease out: fast at first, the last inch takes its time
        const fall = (1 - (1 - drained) * (1 - drained)) * SUMP_DROP;
        for (const p of SUMP_MOVERS) {
          const mesh = d.movers.get(p.name);
          if (mesh) mesh.position.y = -Math.min(p.drop, fall);
        }
        const water = d.movers.get('sump_water');
        if (water) water.visible = drained < 1;
      }
    },
  };
}
