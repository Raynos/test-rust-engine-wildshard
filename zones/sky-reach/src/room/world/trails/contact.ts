import type { Island } from '../island.ts';

export type Ground = (x: number, z: number) => number | null;

/**
 * Thin markings need the exact rendered triangle under a wheel.
 * Island.heightLocal instead gives the ideal hill between the vertices,
 * which can be several handspans higher. This small grid is temporary.
 * Query with island-local XZ, returning world Y or null beyond the rim.
 */
export function contact(island: Island): Ground {
  const { def, colliderVerts: pos, colliderIndices: idx, flank } = island;
  const lip = flank.rings[0] * 3;
  const cells = new Map<number, number[]>();
  const size = 2;
  const key = (i: number, j: number) => i * 1024 + j;
  const cell = (x: number) => Math.floor(x / size);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    // The top rows precede the detached cliff band and underside.
    if (Math.max(a, b, c) >= lip) continue;
    const west = cell(Math.min(pos[a], pos[b], pos[c]));
    const east = cell(Math.max(pos[a], pos[b], pos[c]));
    const north = cell(Math.min(pos[a + 2], pos[b + 2], pos[c + 2]));
    const south = cell(Math.max(pos[a + 2], pos[b + 2], pos[c + 2]));
    for (let i = west; i <= east; i++) for (let j = north; j <= south; j++) {
      const id = key(i, j);
      let bucket = cells.get(id);
      if (!bucket) cells.set(id, bucket = []);
      bucket.push(t);
    }
  }
  return (x, z) => {
    x += def.x;
    z += def.z;
    const bucket = cells.get(key(cell(x), cell(z)));
    if (!bucket) return null;
    for (const t of bucket) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const bx = pos[b] - pos[a], bz = pos[b + 2] - pos[a + 2];
      const cx = pos[c] - pos[a], cz = pos[c + 2] - pos[a + 2];
      const dx = x - pos[a], dz = z - pos[a + 2];
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-10) continue;
      const u = (dx * cz - dz * cx) / det;
      if (u < -1e-6 || u > 1.000001) continue;
      const v = (bx * dz - bz * dx) / det;
      if (v >= -1e-6 && u + v <= 1.000001)
        return (1 - u - v) * pos[a + 1] + u * pos[b + 1] + v * pos[c + 1];
    }
    return null;
  };
}
