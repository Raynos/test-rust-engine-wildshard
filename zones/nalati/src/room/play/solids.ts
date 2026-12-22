// The solid world: every static collider the rider can stand on or walk into, built in one place so
// the game and the headless tests build exactly the same world (and so the same world stamp,
// docs/SAVES.md). The barrow's colliders are added by `new Barrow(physics)` (world/barrow.ts).

import { FLORA, GROUP } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { HALF } from '../world/layout.ts';
import type { Zone } from '../world/layout.ts';
import type { PropCollider } from '../world/props.ts';

export interface SolidSource {
  zone: Zone;
  /** Trees and boulders as flora placed them (their number depends on the graphics tier's tree density). */
  placed: ReadonlyArray<{ x: number; y: number; z: number; r: number; kind: string }>;
  /** Prop colliders: tents, carts, stones, the bridge. */
  props: readonly PropCollider[];
  /** Height to stand on (terrain or the bridge deck). */
  ground(x: number, z: number): number;
}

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
  // (cut: the archery butts and the lane's marks; the game draws them, so here they would be unseen walls)
  // the zone ends where the map does: four unseen walls a stride past the edge (the lens passes through them)
  for (const s of [-1, 1]) {
    physics.addStaticBox(s * (HALF + 11.5), 0, 0, 10, 600, HALF + 40, 0, GROUP.EDGE);
    physics.addStaticBox(0, 0, s * (HALF + 11.5), HALF + 40, 600, 10, 0, GROUP.EDGE);
  }
}
