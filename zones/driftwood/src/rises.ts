// The risers and root lifts of the Dry Deep as they stand in this zone. Both the shapes (ways.ts) and what carries people (winds.ts) are made from them.
import { Vector3 } from 'three';
import { CEIL } from '../shaders/common.ts';
import { LIFT_SPOTS, RISER_SPOTS } from './room/sim/quests/content/traversal.ts';
import { moveOf } from './room/world/layout.ts';
import { travel as easy } from './travel.ts';
import type { GameWorld } from './room/world/world.ts';

type Land = GameWorld['terrain'];

/** (a riser that would run up into an island's root ends under it) */
export const risers = (land: Land) => RISER_SPOTS.map((s) => ({ ...s, floorY: land.lowerAt(s.x, s.z), topY: s.water ? -6 : land.upperRawAt(s.x, s.z) > CEIL + 1 ? CEIL : CEIL + 10 }));

/** (a root lift hangs between a place in the Deep and the island over it: one whose island stepped aside is left out) */
export const lifts = (land: Land) => LIFT_SPOTS.filter((s) => moveOf(s.id as any).every((v) => !v)).map((s) => {
  const path = s.path.map((p) => new Vector3(p[0], p[1], p[2])); if (easy.on) for (const p of path) if (p.y > -110) p.x = Math.min(p.x, -30);
  const a = path[0]!, b = path[path.length - 1]!; a.y = land.lowerAt(a.x, a.z) + .05; b.y = land.upperAt(b.x, b.z) + .05;
  return { ...s, path, length: path.slice(1).reduce((sum, p, i) => sum + p.distanceTo(path[i]!), 0) };
});
