// The sheets of water: the sea seen from above and from under it, the floor of the open sea, and the ceiling of the Dry Deep.
import { BufferAttribute, BufferGeometry } from 'three';
import { CEIL, SEA, TRENCH } from '../shaders/common.ts';
import type { Shore } from './pictures.ts';
import type { GameWorld } from './room/world/world.ts';
import { MAELSTROM } from './room/world/layout.ts';
import { SWELL_CALM, SWELL_STORM } from './room/world/sea.ts';

export const HALF = 250;
export const inTrench = (x: number, z: number): boolean => ((x - TRENCH.x) / TRENCH.rx) ** 2 + ((z - TRENCH.z) / TRENCH.rz) ** 2 < 1;
const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
type Point = (x: number, z: number) => { y: number; more?: number[]; col?: number[] };

/** A level sheet of squares over the zone, without the cells `keep` turns down. Diagonals take turns, so no grain shows in it. */
function sheet(size: number, up: boolean, keep: (x: number, z: number, corners: [number, number][]) => boolean, point: Point): BufferGeometry {
  const n = Math.round(2 * HALF / size), known = new Map<number, number>(), pos: number[] = [], nrm: number[] = [], col: number[] = [], more: number[] = [], index: number[] = [];
  const at = (i: number, j: number): number => { const key = j * (n + 1) + i; let k = known.get(key); if (k === undefined) { const x = i * size - HALF, z = j * size - HALF, p = point(x, z); known.set(key, (k = pos.length / 3)); pos.push(x, p.y, z); nrm.push(0, up ? 1 : -1, 0); col.push(...(p.col ?? [1, 1, 1])); more.push(...(p.more ?? [])); } return k; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * size - HALF, z = j * size - HALF; if (!keep(x + size / 2, z + size / 2, [[x, z], [x + size, z], [x, z + size], [x + size, z + size]])) continue;
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1), tris = (i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b];
    for (let t = 0; t < 6; t += 3) index.push(tris[t], tris[t + (up ? 1 : 2)], tris[t + (up ? 2 : 1)]);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  if (more.length) g.setAttribute('aSea', new BufferAttribute(new Float32Array(more), 4)); g.setIndex(index); return g;
}

export function water(world: GameWorld, shore: Shore, calm: (x: number, z: number) => number = () => 1) {
  const land = world.terrain, bed = (x: number, z: number): number => Math.max(land.upperRawAt(x, z), CEIL);
  /** What of each of the sea's trains reaches a place (the room: Sea.surfaceAt, and the vertex shader of its cel sea). The swell round the Maelstrom is laid down with it. */
  const swell: Point = (x, z) => {
    const still = SEA - bed(x, z), open = world.sea.exposureAt(x, z), k = calm(x, z), r = Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z), out = .3 + .7 * step(MAELSTROM.rWall, MAELSTROM.rOuter, r);
    return { y: SEA, col: [shore.fall(x, z), 1, 1], more: [(.08 + .92 * step(.2, 14, still)) * (.3 + .7 * open) * k * out, open * step(1, 11, still) * (SWELL_CALM + SWELL_STORM) * k * out, step(.4, 6, still) * k * out, .12 * (1 - step(.5, 2, still)) * k] };
  };
  const wet = (_x: number, _z: number, c: [number, number][]): boolean => c.some(([x, z]) => bed(x, z) < SEA + 1);
  return {
    above: sheet(2, true, wet, swell), below: sheet(2, false, wet, swell),
    floor: sheet(10, true, (x, z, c) => !inTrench(x, z) && c.some(([a, b]) => bed(a, b) < CEIL + 1), () => ({ y: CEIL })),
    ceiling: sheet(5, false, (x, z, c) => c.some(([a, b]) => !inTrench(a, b)) && c.some(([a, b]) => land.upperRawAt(a, b) < CEIL + 1.5), () => ({ y: CEIL })),
  };
}
