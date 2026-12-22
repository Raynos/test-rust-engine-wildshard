/**
 * The solid world, in the game's own order: islands and their sites, the hand-made zone (which
 * places every mover), the flora, then every static collider. Game's constructor builds through
 * this, and so do the tests (tests/world/harness.ts), so a test world is the browser's world.
 * It ends with each site on a mover (Old Mossback's shrine) where its mover is: a save read after
 * this finds every shrine where it stands (docs/SAVES.md).
 */
import { Vector3 } from 'three';
import type { Scene } from 'three';
import type { Physics } from '../../cuts/types.ts';
import type { Flows } from '../world/flow.ts';
import type { Sites } from '../world/sites.ts';
import { ZONE } from '../world/layout.ts';
import { buildShepherdRail } from '../world/shepherd.ts';
import { World } from '../world/world.ts';
import { Zone } from '../world/zone.ts';
import { installCampaignHooks, settleCampaignHooks } from './director/zoneHooks.ts';

export interface BuildWorldOptions {
  scene: Scene;
  physics: Physics;
  sites: Sites;
  flows: Flows;
  grassDensity: number;
}

export function buildWorld(o: BuildWorldOptions): { world: World; zone: Zone } {
  const { scene, physics, sites, flows } = o;
  const world = new World(scene, { grassDensity: o.grassDensity });
  // people build first, then the green grows around what they built
  for (const isl of world.islands) {
    const d = isl.def;
    sites.set(d.id, new Vector3(d.x, isl.topY(d.x, d.z) ?? d.y, d.z), { radius: d.r, halfHeight: 34, yaw: Math.PI / 2 });
  }
  const zone = new Zone({ scene, world, physics, sites, flows });
  zone.build();
  const hooks = installCampaignHooks(zone);
  const rockColliders = world.dress();
  for (const isl of world.islands) physics.addTrimesh(isl.colliderVerts, isl.colliderIndices, { surface: 'grass' });
  for (const rock of rockColliders) physics.addTrimesh(rock.vertices, rock.indices, { surface: 'stone' });
  for (const t of world.trunkColliders) {
    physics.addCylinder(t.x, t.y - 0.3, t.z, t.r, t.h + 0.3);
    if (t.cap) physics.addCylinder(t.cap.x, t.cap.y, t.cap.z, t.cap.r, t.cap.h);
  }
  physics.windFn = flows.windAt;
  physics.bounds.half = ZONE.half + 80;
  physics.bounds.top = ZONE.top + 60;
  physics.step(1 / 60);
  settleCampaignHooks(hooks, sites, physics);
  buildShepherdRail(zone);
  // every wind shrine's waking spot stands on what is built there, not under it: it was set on the
  // island's land, and a plaza laid over the land (the Storm Crown's, 0.16 m) left her feet in it
  for (const it of sites.interactables) {
    if (it.kind !== 'shrine') continue;
    const s = sites.get(it.id.replace(/^windshrine_/, ''));
    if (!s || s.anchor) continue;
    const g = physics.groundY(s.pos.x, s.pos.z, s.pos.y - 0.2, 0.6);
    if (g !== null && g + 0.05 > s.pos.y) s.pos.y = g + 0.05;
  }
  // the decks where the zone put them, and every site on one with them
  physics.step(1 / 60);
  sites.update();
  return { world, zone };
}
