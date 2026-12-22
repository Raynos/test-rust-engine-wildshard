// Placement kit: the rules every placed thing on the forest floor keeps, as pure functions (no three.js),
// so the builders, the scatter and the placement audit (tests/placement.test.mjs, scripts/auditbot.js)
// all ask the same questions.
//   free(x, z)   may a scattered thing (a rock, a log, a bush, a crate) stand here?
//   spot(x, z)   the flattest free site near a point, for something with a footprint (a camp, a shed)
//   seat(...)    how a building seats on its slope: its floor, and how deep its plinth must reach
// The plinth itself (stone or timber down to the ground under the lowest corner) is built by
// `plinth` in ./shell.ts from what `seat` says.
import { clearingAt, groundHeight, pathDistance, riverDistance, waterLevel } from './layout.ts';
import { keepOut } from './plan.ts';

export interface FreeOpts {
  /** extra margin, metres, round roads, buildings and doorways */
  pad?: number;
  /** may stand in a settlement's or a camp's clearing (things that belong there: a camp's tents) */
  clearing?: boolean;
  /** may stand in shallow water */
  wet?: boolean;
}

/** May a scattered thing stand at (x, z)? Not on a road, not in or against a building, not in the two
 *  metres out of a door, not in a settlement's or a camp's clearing (unless `clearing`), not in water. */
export function free(x: number, z: number, o: FreeOpts = {}): boolean {
  const pad = o.pad ?? 0.5;
  if (pathDistance(x, z) < pad) return false;
  if (keepOut(x, z, pad)) return false;
  if (!o.clearing && clearingAt(x, z) > 0.5) return false;
  if (!o.wet && (riverDistance(x, z) < pad || waterLevel(x, z) > groundHeight(x, z) - 0.05)) return false;
  return true;
}

export interface SpotOpts extends FreeOpts {
  /** the thing's radius: every point of it must be free */
  r?: number;
  /** search between these distances from the point */
  min?: number; max?: number;
  /** spacing of the search rings */
  step?: number;
  /** don't face (stand within) these discs: other things already placed */
  avoid?: { x: number; z: number; r: number }[];
}
export interface Spot { x: number; z: number; y: number; slope: number; dist: number }

/** The ground's rise across a disc: highest minus lowest of nine samples. */
export function rise(x: number, z: number, r: number): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 8; i++) {
    const a = i * Math.PI / 4, rr = i === 8 ? 0 : r, y = groundHeight(x + Math.sin(a) * rr, z + Math.cos(a) * rr);
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  return hi - lo;
}

/** The flattest free site for a disc of radius `r` within [min, max] of (x, z) (nearer wins a tie of
 *  10 cm of rise per 10 m); null if there is none. Deterministic. */
export function spot(x: number, z: number, o: SpotOpts = {}): Spot | null {
  const r = o.r ?? 1, min = o.min ?? 0, max = o.max ?? 12, step = o.step ?? 1;
  let best: Spot | null = null, bestScore = Infinity;
  for (let d = min; d <= max + 1e-6; d += step) {
    const n = d < 0.5 ? 1 : Math.max(8, Math.round((2 * Math.PI * d) / step));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
      if (o.avoid?.some((q) => Math.hypot(q.x - cx, q.z - cz) < q.r + r)) continue;
      let ok = free(cx, cz, o);
      for (let k = 0; ok && k < 8; k++) { const b = k * Math.PI / 4; ok = free(cx + Math.sin(b) * r, cz + Math.cos(b) * r, o); }
      if (!ok) continue;
      const slope = rise(cx, cz, r), score = slope + d * 0.01;
      if (score < bestScore) { bestScore = score; best = { x: cx, z: cz, y: groundHeight(cx, cz), slope, dist: d }; }
    }
  }
  return best;
}

/** How a building of half extents (hw, hd), turned by yaw, seats at (x, z) with its floor `lift` over
 *  the ground at its centre: the floor's height, the ground's lowest and highest under it, and the
 *  plinth depth (floor to the lowest ground). The floor must clear the highest ground. */
export function seat(x: number, z: number, yaw: number, hw: number, hd: number, lift: number): { floor: number; low: number; high: number; depth: number; clear: number } {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let low = Infinity, high = -Infinity;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const u = (i / 4) * hw, v = (j / 4) * hd, y = groundHeight(x + u * c + v * s, z - u * s + v * c);
    low = Math.min(low, y); high = Math.max(high, y);
  }
  const floor = groundHeight(x, z) + lift;
  return { floor, low, high, depth: floor - low, clear: floor - high };
}
