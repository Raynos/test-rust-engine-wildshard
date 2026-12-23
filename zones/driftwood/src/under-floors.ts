// Some floors of the room's buildings lie exactly in the ground's plane. The depth can't tell the two apart, so they would flicker. The ground gives way.
import type { BufferGeometry } from 'three';

/** Metres across a cell of the search, and how far apart two surfaces still count as one plane. */
const CELL = 2, ONE = .03;

/** Tells for any place whether it lies in the plane of a level floor, and inside that floor. */
export function floorsOf(shapes: readonly BufferGeometry[]): (x: number, y: number, z: number) => boolean {
  const flat: number[] = [], cells = new Map<string, number[]>();
  for (const g of shapes) {
    const P = g.attributes.position, n = g.index ? g.index.count : P.count;
    for (let k = 0; k < n; k += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => (g.index ? g.index.getX(k + j) : k + j)), y = P.getY(a); if (Math.abs(P.getY(b) - y) > .001 || Math.abs(P.getY(c) - y) > .001) continue;
      const x = [P.getX(a), P.getX(b), P.getX(c)], z = [P.getZ(a), P.getZ(b), P.getZ(c)]; if (Math.abs((x[1] - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (z[1] - z[0])) < .02) continue;
      const t = flat.length / 7; flat.push(x[0], z[0], x[1], z[1], x[2], z[2], y);
      for (let i = Math.floor(Math.min(...x) / CELL); i <= Math.floor(Math.max(...x) / CELL); i++) for (let j = Math.floor(Math.min(...z) / CELL); j <= Math.floor(Math.max(...z) / CELL); j++) { const key = `${i} ${j}`, l = cells.get(key); if (l) l.push(t); else cells.set(key, [t]); }
    }
  }
  return (x, y, z) => (cells.get(`${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`) ?? []).some((t) => {
    const f = flat.slice(t * 7, t * 7 + 7); if (Math.abs(f[6] - y) > ONE) return false;
    const side = (i: number, j: number): number => (f[j] - f[i]) * (z - f[i + 1]) - (f[j + 1] - f[i + 1]) * (x - f[i]), s = [side(0, 2), side(2, 4), side(4, 0)];
    return s.every((v) => v >= -1e-4) || s.every((v) => v <= 1e-4);
  });
}
