// Ground for the feet only, where a trail of the room is steeper than a walker here can climb. The room's hero climbs 52 degrees and walks this place on
// the bare land; here 50 is the most. The land stays as it is and nothing of this is drawn: it is the lowest sheet over the land, on the trail's own
// width, that is nowhere steeper than STEEP. It lifts the feet only at the foot of a slope that is too steep, and lies on the land everywhere else.
import { BufferAttribute, BufferGeometry } from 'three';
import type { Terrain } from './room/world/terrain.ts';

/** Degrees that the sheet may rise. The walker's limit is 50; the rest is for the rounding of heights in the cook. */
const STEEP = 49.4;
/** The cones that the sheet is made of: between its points it may come out a little steeper than they are. */
const CONE = 48.2;
/** Metres between its points: the land's squares of 2 m, cut finer, with the land's own diagonals. */
const FINE = .5;
/** Along which line, and how far to each side of it (half a trail). */
const PLACES = [{ name: 'east band trail, over the rib', line: [[103.9, 163.8], [109.6, 164.1], [114.3, 164.3]], wide: 1.2 }] as const;

interface Point { x: number; z: number; land: number; y: number }
export interface Footing { geometry: BufferGeometry; /** What it does, for the build's report. */ tell: { place: string; m2: number; lifts: number; steepest: number }[] }

export function footing(land: Pick<Terrain, 'h'>): Footing {
  const pos: number[] = [], index: number[] = [], tell: Footing['tell'] = [];
  for (const { name, line, wide } of PLACES) {
    const off = (x: number, z: number): number => Math.min(...line.slice(1).map((b, k) => {
      const a = line[k], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    }));
    const points = new Map<string, Point>(), xs = line.map((p) => p[0]), zs = line.map((p) => p[1]), squares: [string, Point][][] = [];
    for (let j = Math.floor((Math.min(...zs) - wide) / FINE); j <= (Math.max(...zs) + wide) / FINE; j++) for (let i = Math.floor((Math.min(...xs) - wide) / FINE); i <= (Math.max(...xs) + wide) / FINE; i++) {
      const x = i * FINE, z = j * FINE; if (off(x, z) > wide) continue;
      const y = land.h(x, z); points.set(`${i},${j}`, { x, z, land: y, y });
    }
    for (const k of points.keys()) {
      const [i, j] = k.split(',').map(Number), a = `${i},${j}`, b = `${i + 1},${j}`, c = `${i},${j + 1}`, d = `${i + 1},${j + 1}`;
      for (const t of [[c, d, a], [b, a, d]]) if (t.every((n) => points.has(n))) squares.push(t.map((n) => [n, points.get(n)!]));     // the corner with the right angle first
    }
    const rise = ([p, q, r]: Point[]): number => Math.hypot(q.y - p.y, r.y - p.y) / FINE;
    // The lowest sheet of that slope over these points: each holds up a cone, and the sheet lies on the highest of them.
    const all = [...points.values()], slope = Math.tan(CONE * Math.PI / 180);
    for (const p of all) for (const q of all) p.y = Math.max(p.y, q.land - slope * Math.hypot(p.x - q.x, p.z - q.z));
    // Only where it lifts, and as far as the next points: there it lies on the land.
    const number = new Map<string, number>(); let m2 = 0, steepest = 0, lifts = 0;
    for (const s of squares) {
      if (!s.some(([, p]) => p.y - p.land > .004)) continue;
      steepest = Math.max(steepest, rise(s.map((c) => c[1]))); m2 += FINE * FINE / 2;
      for (const [n, p] of s) {
        if (!number.has(n)) { number.set(n, pos.length / 3); pos.push(p.x, p.y, p.z); lifts = Math.max(lifts, p.y - p.land); }
        index.push(number.get(n)!);
      }
    }
    const degrees = Math.atan(steepest) * 180 / Math.PI; if (degrees > STEEP) throw new Error(`footing: ${name} is ${degrees.toFixed(1)} degrees steep`);
    tell.push({ place: name, m2: +m2.toFixed(1), lifts: +lifts.toFixed(2), steepest: +degrees.toFixed(1) });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); geometry.setIndex(index); geometry.computeVertexNormals();
  return { geometry, tell };
}
