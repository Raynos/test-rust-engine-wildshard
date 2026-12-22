import type { Island } from '../island.ts';
import { TAU } from '../kitewick/craft.ts';

export interface Shaft {
  radius(a: number, elevation: number): number;
  keel(a: number): number;
}

/**
 * Follow the inside wall by azimuth and world elevation. Each column
 * lies on a ray in XZ even when the island is elongated. The last keel
 * ring leads directly to the shaft rings, which rise to the turf lip.
 * Interpolate both columns before crossing the little chord between them.
 */
export function shaftProfile(island: Island): Shaft {
  const { segments, rings } = island.flank;
  const v = island.colliderVerts;
  const { x, z, r } = island.def;
  const low = rings[rings.length - 1];
  const columns = Array.from({ length: segments }, (_, j) => {
    const base = (low + j) * 3;
    const a = Math.atan2(v[base + 2] - z, v[base] - x);
    const radii: number[] = [], heights: number[] = [];
    // The top is the initial lip row, duplicated as the last shaft row.
    const lipY = v[j * 3 + 1];
    for (let k = base; k < v.length; k += 3 * segments) {
      const h = v[k + 1];
      const radius = Math.hypot(v[k] - x, v[k + 2] - z);
      if (radius > 0.75 * r || (heights.length && h <= heights[heights.length - 1])) break;
      radii.push(radius);
      heights.push(h);
      if (h >= lipY - 0.01) break;
    }
    function radiusAt(y: number): number {
      if (y <= heights[0]) return radii[0];
      for (let i = 1; i < heights.length; i++) {
        if (y > heights[i]) continue;
        const t = (y - heights[i - 1]) / (heights[i] - heights[i - 1]);
        return radii[i - 1] + (radii[i] - radii[i - 1]) * t;
      }
      return radii[radii.length - 1];
    }
    return { a, radiusAt, foot: heights[0] };
  }).sort((a, b) => a.a - b.a);
  const sample = (a: number, y?: number) => {
    const start = columns[0].a;
    a -= Math.floor((a - start) / TAU) * TAU;
    const i = columns.findIndex(c => c.a > a);
    const left = i > 0 ? columns[i - 1] : columns[segments - 1];
    const right = i > 0 ? columns[i] : columns[0];
    if (y === undefined) return Math.max(left.foot, right.foot);
    const l = left.radiusAt(y), r = right.radiusAt(y);
    return l * r * Math.sin(right.a - left.a) / (l * Math.sin(a - left.a) + r * Math.sin(right.a - a));
  };
  return { radius: sample, keel: a => sample(a) };
}
