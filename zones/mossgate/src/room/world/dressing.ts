// The hills' hand-placed dressing: the surface landmarks round the courses and
// the small stories in every zone. One PropSet, all static, all seeded.
//
// Mount it in World with:
//   this.addProps(buildDressing(this.H), 'dressing');
//
// Rigs (rope climbs, the millrace barrel) are registered in rigs.ts by the
// files that build them, at import time.
import { PropSet } from '../art/kit.ts';
import { buildBogDressing, buildSinkhole, buildSteppingStones } from './dressing-bog.ts';
import { buildBarrowDoor, buildDownsDressing, buildTumbledown } from './dressing-downs.ts';
import { buildArchery, buildBoarRun, buildMeadowDressing, buildMill, buildQuarryRoadDressing } from './dressing-meadow.ts';
import { buildCrag, buildDrift, buildRidgeDressing, buildRidgeShelter } from './dressing-ridge.ts';
import { buildWaymarks } from './dressing-roads.ts';
import { buildUpdraft } from './dressing-updraft.ts';
import { buildCanopyWalk, buildGreatOak, buildThicketDressing } from './dressing-thicket.ts';
import type { Heights } from './heights.ts';

/** Which piece built which colliders and spots (for tests and debugging). */
export interface DressingPart { name: string; colliders: [number, number]; spots: string[] }

const PARTS: [string, (ps: PropSet, H: Heights) => void][] = [
  ['great_oak', buildGreatOak],
  ['canopy_walk', buildCanopyWalk],
  ['thicket', buildThicketDressing],
  ['mill', buildMill],
  ['archery', buildArchery],
  ['boar_run', buildBoarRun],
  ['meadow', buildMeadowDressing],
  ['quarry_road', buildQuarryRoadDressing],
  ['stepping_stones', buildSteppingStones],
  ['sinkhole', buildSinkhole],
  ['bog', buildBogDressing],
  ['crag', buildCrag],
  ['drift', buildDrift],
  ['ridge_shelter', buildRidgeShelter],
  ['ridge', buildRidgeDressing],
  ['barrow_door', buildBarrowDoor],
  ['tumbledown', buildTumbledown],
  ['downs', buildDownsDressing],
  ['updraft', buildUpdraft],
  // last: it stands a waymark only where the parts above left a road bare
  ['waymarks', buildWaymarks],
];

export function buildDressingParts(H: Heights): { ps: PropSet; parts: DressingPart[] } {
  const ps = new PropSet();
  const parts: DressingPart[] = [];
  for (const [name, fn] of PARTS) {
    const c0 = ps.colliders.length, before = new Set(ps.spots.keys());
    fn(ps, H);
    parts.push({ name, colliders: [c0, ps.colliders.length], spots: [...ps.spots.keys()].filter((k) => !before.has(k)) });
  }
  return { ps, parts };
}

export function buildDressing(H: Heights): PropSet {
  return buildDressingParts(H).ps;
}
