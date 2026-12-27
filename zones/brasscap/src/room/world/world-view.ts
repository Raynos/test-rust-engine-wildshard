// Renderer-side assembly shared by the worker and synchronous fallback paths.
import * as THREE from 'three';
import { lights } from '../render/lit.ts';
import type { PointLight } from '../render/lit.ts';
import { during } from '../game/data/town-stages.ts';
import type { Stage, StagePlace, When } from '../game/data/town-stages.ts';
import { standSolids } from './solids.ts';
import { LonghornHerd } from '../chars/creaturesHerd.ts';
import { castsStatic } from '../render/shadows.ts';
import { SUMP_DRAIN_S, SUMP_DROP, SUMP_MOVERS } from './place-data.ts';
import { lightRooms } from './room-view.ts';
import { buildRiver } from './water.ts';
import type { Apron, Dresser, StaticSolids } from './dress.ts';
import type { Railroad } from './rail.ts';
import type { Terrain } from './terrain.ts';

/** The drawn half of a bank. Apart from it, because the banks are laid by a worker with no renderer. */
function apronMesh(a: Apron, material: THREE.Material): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(a.pos, 3));
  geo.setAttribute('att', new THREE.BufferAttribute(a.att, 4, true));
  geo.setAttribute('sn', new THREE.BufferAttribute(a.sn, 4, true));
  geo.setIndex(new THREE.BufferAttribute(a.index, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.cost = 'terrain';
  castsStatic(mesh, geo.boundingSphere!);
  return mesh;
}

export interface World {
  dresser: Dresser;
  rail: Railroad;
  group: THREE.Group;
  /** `pumps`: the Consolidated's pumps are running, so the Sump stands dry. */
  update(dt: number, cam: THREE.Vector3, pumps?: boolean): void;
  /**
   * Set a changing place to a stage of the story (game/data/town-stages.ts): what stands there, what is solid, which
   * lamps burn. Call once for each place before the first picture and after the world's stamp is taken; after
   * that only while nobody can see it.
   */
  stage(place: StagePlace, stage: Stage, physics: LiveSolids): void;
}

/** The live physics, as far as a stage needs it. */
export type LiveSolids = StaticSolids & { drop(collider: unknown): void };

export function finishWorld(terrain: Terrain, d: Dresser, rail: Railroad, group: THREE.Group, onProgress: (f: number) => void): World {
  group.add(buildRiver((x, z) => terrain.heightAt(x, z)));
  for (const a of d.aprons) group.add(apronMesh(a, terrain.material));
  if (d.stock.length) group.add(new LonghornHerd(d.stock, terrain));
  const light = (l: Dresser['lamps'][number]) => lights.add(l.pos, l.color, l.radius, { flicker: l.flicker, intensity: l.intensity ?? 1, haloScale: l.haloScale });
  for (const l of d.lamps) if (!l.when) light(l);
  /** The lamps and the solids of what comes and goes, while they are there. */
  const burning = new Map<Dresser['lamps'][number], PointLight>();
  const standing = new Map<Dresser['stagedSolids'][number], unknown[]>();
  onProgress(1);
  // the Sump: 0 = flooded, 1 = pumped dry. Unknown until the first frame says which, so a save loads with it already down.
  let drained = -1;
  let shown = -1;
  const now = (w: When): boolean => d.now(w);
  return {
    dresser: d,
    rail,
    group,
    stage(place, stage, physics) {
      d.stages[place] = stage;
      // (what a house was solid as before it had a room in it: dress.ts `stampOnly`)
      for (const c of d.passing.splice(0)) physics.drop(c);
      for (const l of d.lamps) {
        if (l.when?.place !== place) continue;
        const there = during(l.when, stage);
        const was = burning.get(l);
        if (there && !was) burning.set(l, light(l));
        else if (!there && was) {
          lights.remove(was);
          burning.delete(l);
        }
      }
      lights.turned++;
      for (const s of d.stagedSolids) {
        if (s.when.place !== place) continue;
        const there = during(s.when, stage);
        const was = standing.get(s);
        if (there && !was) standing.set(s, standSolids(s.list, physics));
        else if (!there && was) {
          for (const c of was) physics.drop(c);
          standing.delete(s);
        }
      }
      d.restage();
    },
    update(dt, cam, pumps = false) {
      d.cull(cam);
      lightRooms(cam, now);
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
