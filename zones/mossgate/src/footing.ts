// Ground for the feet only, where a road of the room is steeper than a walker here can climb. The room's hero climbs 56 degrees and walks these places
// on the bare land; here 50 is the most, on foot and on a mount. The land stays as it is and nothing of this is drawn: it is the lowest sheet over the
// land, on the road's own width, that is nowhere steeper than STEEP. It lifts the feet only where the land is too steep, and lies on it everywhere else.
import { BufferAttribute, BufferGeometry } from 'three';
import { CELL, GRID_N, type Heights } from './room/world/heights.ts';
import { HALF } from './room/world/layout.ts';

/** Degrees that the sheet may rise. The walker's limit is 50; the rest is for the rounding of heights in the cook. */
const STEEP = 49.4;
/** Metres that it may lift the feet. Where it would be more, at its lower rim, it ends: a step of half a metre is the highest that one walks up. */
const LIFT = .4;
/** Metres between its points: the land's squares in four, with the land's own diagonals. */
const FINE = CELL / 4;
/** Where: along which line, and how far to each side of it (half a road). The meadow lane and the ford path have up to a metre over 50 degrees too:
 *  the walker gets over those by itself. */
export const PLACES: readonly { name: string; line: readonly (readonly [number, number])[]; wide: number }[] = [
  { name: 'north road through the pass', line: [[15.4, -143], [14.99, -152], [14.69, -159.4], [14.3, -169]], wide: 1.6 },
  { name: 'ridge trail', line: [[-24.5, -168.5], [-27.3, -171.3], [-28.9, -172.4]], wide: 1.2 },
];

/** Height of the land's own triangle at a place. */
function land(H: Heights, x: number, z: number): number {
  const u = (x + HALF) / CELL, v = (z + HALF) / CELL, i = Math.min(GRID_N - 2, Math.floor(u)), j = Math.min(GRID_N - 2, Math.floor(v)), fx = u - i, fz = v - j;
  const at = (a: number, b: number): number => H.surf[b * GRID_N + a], a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

export interface Footing { geometry: BufferGeometry; /** What it does, for the build's report. */ tell: { place: string; m2: number; lifts: number; steepest: number }[] }
interface Point { x: number; z: number; land: number; y: number }

export function footing(H: Heights): Footing {
  const pos: number[] = [], index: number[] = [], tell: Footing['tell'] = [], most = Math.tan(STEEP * Math.PI / 180), key = (i: number, j: number): string => `${i},${j}`;
  for (const { name, line, wide } of PLACES) {
    const off = (x: number, z: number): number => Math.min(...line.slice(1).map((b, k) => {
      const a = line[k], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    }));
    const points = new Map<string, Point>(), xs = line.map((p) => p[0]), zs = line.map((p) => p[1]);
    const low = (v: number[]): number => Math.floor((Math.min(...v) - wide + HALF) / FINE), high = (v: number[]): number => Math.ceil((Math.max(...v) + wide + HALF) / FINE);
    for (let j = low(zs); j <= high(zs); j++) for (let i = low(xs); i <= high(xs); i++) {
      const x = i * FINE - HALF, z = j * FINE - HALF; if (off(x, z) > wide) continue;
      const y = land(H, x, z); points.set(key(i, j), { x, z, land: y, y });
    }
    const rise = ([p, q, r]: Point[]): number => Math.hypot(q.y - p.y, r.y - p.y) / FINE;
    // Up from the land, triangle by triangle, until none is too steep: the lowest corner rises to the middle one at most, then both together.
    for (let narrower = true; narrower;) {
      const squares = [...points.keys()].flatMap((k) => {
        const [i, j] = k.split(',').map(Number), a = key(i, j), b = key(i + 1, j), c = key(i, j + 1), d = key(i + 1, j + 1);
        return [[a, c, b], [d, b, c]].filter((t) => t.every((n) => points.has(n))).map((t) => t.map((n) => points.get(n)!));     // the corner with the right angle first
      });
        for (let more = true, turns = 0; more && turns < 5000; turns++) {
        more = false;
        for (const t of squares) {
          if (rise(t) <= most) continue;
          more = true;
          const [lowest, middle, top] = [...t].sort((p, q) => p.y - q.y), lift = (move: Point[], from: number, to: number): boolean => {
            for (const p of move) p.y = to; if (rise(t) > most) return false;
            for (let n = 0; n < 20; n++) { const y = (from + to) / 2; for (const p of move) p.y = y; if (rise(t) > most) from = y; else to = y; }
            for (const p of move) p.y = to + 1e-5; return true;
          };
          if (!lift([lowest], lowest.y, middle.y)) lift([lowest, middle], middle.y, top.y);
        }
      }
      const over = [...points].filter(([, p]) => p.y - p.land > LIFT); narrower = over.length > 0;
      for (const [k] of over) points.delete(k);
      if (narrower) for (const p of points.values()) p.y = p.land;
    }
    // Only where it lifts, and as far as the next points: there it lies on the land.
    const number = new Map<string, number>(), lifted = (p: Point): boolean => p.y - p.land > .004;
    let m2 = 0, steepest = 0, lifts = 0;
    for (const k of points.keys()) {
      const [i, j] = k.split(',').map(Number), a = key(i, j), b = key(i + 1, j), c = key(i, j + 1), d = key(i + 1, j + 1);
      for (const t of [[a, c, b], [d, b, c]]) {
        const p = t.map((n) => points.get(n)); if (p.some((q) => !q) || !p.some((q) => lifted(q!))) continue;
        steepest = Math.max(steepest, rise(p as Point[])); m2 += FINE * FINE / 2;
        t.forEach((n, e) => {
          const q = p[e]!;
          if (!number.has(n)) { number.set(n, pos.length / 3); pos.push(q.x, q.y, q.z); lifts = Math.max(lifts, q.y - q.land); }
          index.push(number.get(n)!);
        });
      }
    }
    tell.push({ place: name, m2: +m2.toFixed(1), lifts: +lifts.toFixed(2), steepest: +(Math.atan(steepest) * 180 / Math.PI).toFixed(1) });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); geometry.setIndex(index); geometry.computeVertexNormals();
  return { geometry, tell };
}
