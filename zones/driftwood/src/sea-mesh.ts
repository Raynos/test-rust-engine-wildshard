// The sheets of water: the sea seen from above and from under it, the floor of the open sea, and the ceiling of the Dry Deep.
import { BufferAttribute, BufferGeometry } from 'three';
import type { WaterOptions } from '@engine2/sdk';
import { CEIL, SEA, TRENCH, sagAt } from '../shaders/common.ts';
import { beachOf, past, SEA_PAST } from './beach.ts';
import type { Shore } from './pictures.ts';
import type { GameWorld } from './room/world/world.ts';
import { MAELSTROM } from './room/world/layout.ts';
import { SWELL_CALM, SWELL_STORM } from './room/world/sea.ts';

export const HALF = 250;
export const inTrench = (x: number, z: number): boolean => ((x - TRENCH.x) / TRENCH.rx) ** 2 + ((z - TRENCH.z) / TRENCH.rz) ** 2 < 1;
const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
type Point = (x: number, z: number) => { y: number; more?: number[]; col?: number[] };

/** How far the bowl of the Maelstrom lies under the still sea (the room: Sea.funnel). */
export const bowl = (r: number): number => MAELSTROM.dishDepth * Math.min(Math.max(0, (MAELSTROM.rOuter - r) / (MAELSTROM.rOuter - MAELSTROM.rWall)), 1) ** 2.2;
/** A level sheet of squares over the zone, without the cells `keep` turns down. Diagonals take turns, so no grain shows in it.
 * With `hole`, nothing lies over the Maelstrom's throat: the squares on its rim end in a circle of that radius. It goes on `on` metres past the zone's edge. */
function sheet(size: number, up: boolean, keep: (x: number, z: number, corners: [number, number][]) => boolean, point: Point, hole = 0, on = 0): BufferGeometry {
  const half = HALF + on, n = Math.round(2 * half / size), known = new Map<number, number>(), pos: number[] = [], nrm: number[] = [], col: number[] = [], more: number[] = [], index: number[] = [];
  const far = (x: number, z: number): number => Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z), rim = (x: number, z: number): [number, number] => { const r = far(x, z); return r >= hole ? [x, z] : [MAELSTROM.x + (x - MAELSTROM.x) / r * hole, MAELSTROM.z + (z - MAELSTROM.z) / r * hole]; };
  const at = (i: number, j: number): number => { const key = j * (n + 1) + i; let k = known.get(key); if (k === undefined) { const at = rim(i * size - half, j * size - half), x = at[0], z = at[1], p = point(x, z); known.set(key, (k = pos.length / 3)); pos.push(x, p.y, z); nrm.push(0, up ? 1 : -1, 0); col.push(...(p.col ?? [1, 1, 1])); more.push(...(p.more ?? [])); } return k; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * size - half, z = j * size - half; if ([0, 1, 2, 3].every((k) => far(x + (k & 1) * size, z + (k >> 1) * size) <= hole) || !keep(x + size / 2, z + size / 2, [[x, z], [x + size, z], [x, z + size], [x + size, z + size]])) continue;
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1), tris = (i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b];
    for (let t = 0; t < 6; t += 3) index.push(tris[t], tris[t + (up ? 1 : 2)], tris[t + (up ? 2 : 1)]);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  if (more.length) g.setAttribute('aSea', new BufferAttribute(new Float32Array(more), 4)); g.setIndex(index); return g;
}

/** The wall of standing water round the throat, from the lip in the bowl to the floor of the Dry Deep (the room: makeWaterWall): its inner side with a dark
 * floor under the Keep's own, for who looks down from afar, when the Deep is left out; and its outer side, in the sea and under it. */
function throat(): { inside: BufferGeometry; sea: BufferGeometry; deep: BufferGeometry } {
  const seg = 72, top = SEA - MAELSTROM.dishDepth, foot = MAELSTROM.floorY - 1, cut = (top - CEIL) / (top - foot);
  const part = (rows: readonly number[], out: boolean, floor: boolean): BufferGeometry => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], index: number[] = [], w = seg + 1;
    const point = (r: number, a: number, t: number, ny = 0): void => { pos.push(MAELSTROM.x + Math.cos(a) * r, top + (foot - top) * t, MAELSTROM.z + Math.sin(a) * r); nrm.push(ny ? 0 : Math.cos(a) * (out ? 1 : -1), ny, ny ? 0 : Math.sin(a) * (out ? 1 : -1)); };
    for (const t of rows) for (let i = 0; i <= seg; i++) { point(MAELSTROM.rHole + (MAELSTROM.rWall - MAELSTROM.rHole) * (1 - Math.min(t / .4, 1)) ** 2.6, i / seg * Math.PI * 2, t); uv.push(i / seg, t); }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; for (const [x, y, z] of (i + j) % 2 ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]]) index.push(x, ...(out ? [z, y] : [y, z])); }
    if (floor) { const m = pos.length / 3; point(0, 0, 1, 1); uv.push(0, 1); for (let i = 0; i <= seg; i++) { point(MAELSTROM.rHole + .5, i / seg * Math.PI * 2, 1, 1); uv.push(i / seg, 1); } for (let i = 0; i < seg; i++) index.push(m, m + 2 + i, m + 1 + i); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); return g;
  };
  const rows = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  return { inside: part([...rows(0, cut, 24), ...rows(cut, 1, 12).slice(1)], false, true), sea: part(rows(0, cut, 24), true, false), deep: part(rows(cut, 1, 12), true, false) };
}

type Bed = (x: number, z: number) => number;
/** How wide the Maelstrom's throat is, or 0 if an island stands in its place. */
const throatIn = (bed: Bed): number => (Array.from({ length: 24 }, (_, i) => i / 12 * Math.PI).every((a) => [20, 45].every((r) => bed(MAELSTROM.x + Math.cos(a) * r, MAELSTROM.z + Math.sin(a) * r) < SEA - 16)) ? MAELSTROM.rHole : 0);

/** Where the sea is meant to end in the open: the Maelstrom's throat, as wide as its drawn wall is at the lip. */
export const OPENING = { x: MAELSTROM.x, z: MAELSTROM.z, r: MAELSTROM.rWall };

/** The sea as water to swim in (the room: Sea.surfaceAt and floorAt, without the swell). It ends at the Dry Deep's ceiling, but over the Trench it goes on.
 * Past the zone's edge it lies on the sand of the beach. */
export function swimming(world: GameWorld): WaterOptions {
  const bed: Bed = beachOf(world.terrain).bed, throat = throatIn(bed);
  return {
    high: (x, z) => { const r = Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z); return throat && r < MAELSTROM.rWall ? undefined : SEA - (throat ? bowl(r) : 0); },
    bed, low: (x, z) => (past(x, z) > 0 ? bed(x, z) - .5 : inTrench(x, z) ? -249 : CEIL), past: SEA_PAST, // (half a metre into the sand, so that nobody at the bed is out of the water)
  };
}

export function water(world: GameWorld, shore: Shore) {
  const land = world.terrain, beach = beachOf(land), bed = beach.bed;
  const hole = throatIn(bed);
  /** What of each of the sea's trains reaches a place (the room: Sea.surfaceAt, and the vertex shader of its cel sea). The swell round the Maelstrom is laid down with it. */
  const swell: Point = (x, z) => {
    const still = beach.looks(x, z, past(x, z) > 0 ? 24 : Infinity), open = world.sea.exposureAt(x, z), r = Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z), out = .3 + .7 * step(MAELSTROM.rWall, MAELSTROM.rOuter, r);
    return { y: SEA - (hole ? bowl(r) : 0), col: [shore.fall(x, z), 1, 1], more: [(.08 + .92 * step(.2, 14, still)) * (.3 + .7 * open) * out, open * step(1, 11, still) * (SWELL_CALM + SWELL_STORM) * out, step(.4, 6, still) * out, .12 * (1 - step(.5, 2, still))] };
  };
  /** How high the Deep's ceiling hangs. Under an island, where the room has none, it keeps above the roots, so that they hang free as in the room. */
  const ceilingAt = (x: number, z: number): number => {
    const flat = CEIL - sagAt(x, z), round = [-10, -5, 0, 5, 10].flatMap((a) => [-10, -5, 0, 5, 10].map((b): [number, number] => [x + a, z + b])), beds = round.map(([a, b]) => land.upperRawAt(a, b));
    if (beds.some((y) => y < CEIL + 1.5)) return flat;
    return Math.max(flat, Math.min(Math.max(...round.map(([a, b]) => land.rootAt(a, b))) + 2.5, Math.min(...beds) - 2));
  };
  // (an island may stand on the Maelstrom's place: then there is none)
  const wet = (_x: number, _z: number, c: [number, number][]): boolean => c.some(([x, z]) => bed(x, z) < SEA + 1);
  return {
    above: sheet(2, true, wet, swell, hole && MAELSTROM.rWall, SEA_PAST), below: sheet(2, false, wet, swell, hole && MAELSTROM.rWall, SEA_PAST), throat: hole ? throat() : null,
    floor: sheet(10, true, (x, z, c) => !inTrench(x, z) && c.some(([a, b]) => bed(a, b) < CEIL + 1), () => ({ y: CEIL }), hole),
    // (squares of 10 m: its shortest wave is 34 m long. A phone holds all of it at once, and at 5 m it took 60 pages more. It goes on under the islands, behind their roots: a phone
    // dissolves these from afar, and what one then saw through the gap was the island above, in daylight)
    ceiling: sheet(10, false, (x, z, c) => [...c, [x, z], [x - 5, z], [x + 5, z], [x, z - 5], [x, z + 5]].some(([a, b]) => !inTrench(a, b)), (x, z) => ({ y: ceilingAt(x, z) }), hole),
  };
}
