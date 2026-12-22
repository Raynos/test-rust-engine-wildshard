// The solid world: every static collider the rider can stand on or walk into, built in one place so
// the game and the headless tests build exactly the same world (and so the same world stamp,
// docs/SAVES.md). The barrow's colliders are added by `new Barrow(physics)` (world/barrow.ts).

import { FLORA, GROUP } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { HALF } from '../world/layout.ts';
import type { Zone } from '../world/layout.ts';
import type { PropCollider } from '../world/props.ts';
import { BUTTS, BUTT_Y, LANE_MARKS } from './placements.ts';

export interface SolidSource {
  zone: Zone;
  /** Trees and boulders as flora placed them (their number depends on the graphics tier's tree density). */
  placed: ReadonlyArray<{ x: number; y: number; z: number; r: number; kind: string }>;
  /** Prop colliders: tents, carts, stones, the bridge. */
  props: readonly PropCollider[];
  /** Height to stand on (terrain or the bridge deck). */
  ground(x: number, z: number): number;
}

/** A camp butt's stand, in its own frame (worldviews buttGeometry): its legs reach this far ahead of the face and back. */
const BUTT_STAND = { front: 0.2, back: 0.77 };

/** Terrain, trees, boulders, props, the archery butts and the four edge walls. */
export function addSolids(physics: Physics, src: SolidSource): void {
  physics.addTerrain(src.zone);
  for (const p of src.placed) {
    // tagged FLORA: the core stamp leaves them out, since the graphics tier sets how many there are
    if (p.kind === 'rock') physics.addStaticBall(p.x, p.y + p.r * 0.2, p.z, p.r, GROUP.STATIC, FLORA);
    else physics.addStaticCylinder(p.x, p.y + 3, p.z, p.r, 3.5, GROUP.TRUNK, FLORA);
  }
  for (const c of src.props) {
    if (c.kind === 'cyl') physics.addStaticCylinder(c.x, c.y, c.z, c.r, c.hy);
    else if (c.kind === 'box') physics.addStaticBox(c.x, c.y, c.z, c.hx, c.hy, c.hz, c.yaw);
    else if (c.verts && c.tris) physics.addStaticTrimesh(c.verts, c.tris);
  }
  // the archery butts (Director.targets puts them at the same place; WorldViews draws them)
  // (clip QA B: a horse ran through their stands. From the ground to the top of the face, so the horse's look ahead
  // meets them and his long shape is held off them, as a wall; a camp butt's stand reaches back to its third leg)
  for (const b of BUTTS) {
    const g = src.ground(b.x, b.z), top = BUTT_Y + 0.63, back = BUTT_STAND.back;
    const lz = (BUTT_STAND.front - back) / 2;
    physics.addStaticBox(b.x + Math.sin(b.yaw) * lz, g + top / 2, b.z + Math.cos(b.yaw) * lz, 0.63, top / 2, (BUTT_STAND.front + back) / 2, b.yaw, GROUP.STATIC);
  }
  for (const b of LANE_MARKS) {
    const top = BUTT_Y + 0.63;
    physics.addStaticBox(b.x, src.ground(b.x, b.z) + top / 2, b.z, 0.63, top / 2, 0.16, b.yaw, GROUP.STATIC);
  }
  // the zone ends where the map does: four unseen walls a stride past the edge (the lens passes through them)
  for (const s of [-1, 1]) {
    physics.addStaticBox(s * (HALF + 11.5), 0, 0, 10, 600, HALF + 40, 0, GROUP.EDGE);
    physics.addStaticBox(0, 0, s * (HALF + 11.5), HALF + 40, 600, 10, 0, GROUP.EDGE);
  }
}
