// World query facade. Headless by default (terrain only); the game plugs in
// Rapier-backed queries so structures count too.

import type { Vector3 } from 'three';
import type { RayHit, World } from '../../cuts/types.ts';
import { Env } from './env.ts';
import { CEIL, PLACES } from './layout.ts';
import type { Layer, PlaceDef } from './layout.ts';
import { Sea } from './sea.ts';
import { getTerrain } from './terrain.ts';
import type { Terrain } from './terrain.ts';

export interface SolidQuery {
  groundAt(x: number, z: number, y: number): number | null;
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayHit | null;
  /** sweep a ball (the camera's boom: a lens that never grazes a trunk or a cliff) */
  sphereCast?(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, maxDist: number, stopAtPenetration?: boolean, skipThin?: boolean): RayHit | null;
  /** whether a ball overlaps anything solid (skipThin: but the trunks and posts the camera passes) */
  overlapSphere?(x: number, y: number, z: number, r: number, skipThin?: boolean): boolean;
  /** the shortest level way out of a thin round solid (a trunk, a post) a ball overlaps, or null */
  outOfThin?(x: number, y: number, z: number, r: number): { x: number; z: number } | null;
  /** the closed structure mesh a point is inside, or null (overlap tests see only its surface) */
  insideMesh?(x: number, y: number, z: number): number | null;
}

export class GameWorld implements World {
  readonly env: Env;
  readonly sea: Sea;
  readonly terrain: Terrain;
  /** set by the game once physics is up; null in headless tests */
  solids: SolidQuery | null = null;

  constructor(env = new Env(), terrain = getTerrain()) {
    this.env = env;
    this.terrain = terrain;
    this.sea = new Sea(terrain, env);
  }

  groundAt(x: number, z: number, y: number): number {
    if (this.solids) {
      const g = this.solids.groundAt(x, z, y);
      if (g !== null) return g;
    }
    return this.terrain.groundAt(x, z, y);
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): RayHit | null {
    if (this.solids) return this.solids.raycast(ox, oy, oz, dx, dy, dz, maxDist);
    // headless fallback: march the heightfields
    const T = this.terrain;
    const step = 0.5;
    let above = oy >= T.groundAt(ox, oz, oy);
    for (let d = step; d <= maxDist; d += step) {
      const x = ox + dx * d, y = oy + dy * d, z = oz + dz * d;
      const g = T.groundAt(x, z, y + 1.5);
      const root = T.upperAt(x, z) > -Infinity ? T.rootAt(x, z) : CEIL;
      const inRock = y < g || (y < CEIL && y > root && T.upperAt(x, z) > -Infinity);
      if (inRock && above) return { dist: d, x, y, z, nx: 0, ny: 1, nz: 0 };
      above = !inRock;
    }
    return null;
  }

  lineOfSight(a: Vector3, b: Vector3): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    return this.raycast(a.x, a.y, a.z, dx / len, dy / len, dz / len, len - 0.3) === null;
  }

  inWater(x: number, y: number, z: number): boolean { return this.sea.inWater(x, y, z); }

  layerAt(x: number, y: number, z: number): Layer {
    if (y < CEIL - 2 && !this.sea.inWater(x, y, z)) return 'deep';
    if (this.sea.inWater(x, y + 1.2, z)) return 'sea';
    return y < CEIL - 2 ? 'deep' : 'surface';
  }

  placeAt(x: number, y: number, z: number): PlaceDef | null {
    const layer = this.layerAt(x, y, z);
    let best: PlaceDef | null = null;
    for (const p of PLACES as readonly PlaceDef[]) {
      // sea places apply only when submerged; when swimming on top, surface places still count
      if (p.layer !== layer && !(layer === 'sea' && p.layer === 'surface' && y > -6) && !(layer === 'sea' && p.layer === 'deep' && y < CEIL)) continue;
      if (Math.hypot(x - p.x, z - p.z) > p.r) continue;
      if (!best || p.r < best.r || (p.layer === layer && best.layer !== layer)) best = p;
    }
    return best;
  }
}
