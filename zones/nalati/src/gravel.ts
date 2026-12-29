// The patches that carry the river's stones on phones: see `gravel` in shaders/land.ts.
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';

/** From the middle out, at a scale of 1: how far, and how high. The rim goes into the ground, so that no edge of a patch is ever seen and nothing of it lies in one plane with the land. */
export const RINGS = [[.5, .022], [.6, -.3]] as const, MIDDLE = .03, CORNERS = 6;

/** One patch: a flat cap with six corners, whose normals are the ground's. */
export function patch(m: Material): Mesh {
  const at = [0, MIDDLE, 0], index: number[] = [];
  for (const [r, y] of RINGS) for (let k = 0; k < CORNERS; k++) { const a = k / CORNERS * Math.PI * 2; at.push(Math.sin(a) * r, y, Math.cos(a) * r); }
  for (let k = 0; k < CORNERS; k++) { const a = 1 + k, b = 1 + (k + 1) % CORNERS, c = a + CORNERS, d = b + CORNERS; index.push(0, a, b, a, c, d, a, d, b); }
  const g = new BufferGeometry(), n = at.length / 3;
  g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(index);
  const mesh = new Mesh(g, m); mesh.name = 'gravel'; return mesh;
}
/** How thick the patches lie, 0 to 1: on the bars, not in the water and not on a road. */
export const stony = (gravel: number, dirt: number, water: number): number => (water > .05 || dirt > .4 ? 0 : Math.min(1, Math.max(0, (gravel - .42) / .1)));

type Height = (x: number, z: number) => number;
const STEP = 2, square = (h: Height, x: number, z: number): [number, number, number, number, number, number] => { const i = Math.floor(x / STEP) * STEP, j = Math.floor(z / STEP) * STEP; return [h(i, j), h(i + STEP, j), h(i, j + STEP), h(i + STEP, j + STEP), (x - i) / STEP, (z - j) / STEP]; };
/** The land as it is drawn: a point every 2 m and two triangles between four of them, parted from (x, z + 2) to (x + 2, z). */
export const drawn = (h: Height): Height => (x, z) => { const [a, b, c, d, u, v] = square(h, x, z); return u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d); };
/** The scale of the smallest and the biggest patch, and how much wider the card draws the last ones that stand (`ws_thin` in the engine's plant.wgsl). */
export const SIZE = [.6, .9] as const, WIDEST = 1.65;
/** How far the edge of a patch at (x, z) stands over the land at its worst corner, in metres, for the ring given: for the outer one under 0 is in the ground all round. Laid as the card lays it: between the four
 *  points of a map with one each metre, leaning as they lean, turned any way, of any size. */
export function over(on: Height, x: number, z: number, [reach, deep]: readonly [number, number]): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = on(i, j), b = on(i + 1, j), c = on(i, j + 1), d = on(i + 1, j + 1);
  const mid = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, sx = (b - a) * (1 - v) + (d - c) * v, sz = (c - a) * (1 - u) + (d - b) * u, up = 1 / Math.hypot(sx, 1, sz);
  let most = -Infinity;
  for (const size of SIZE) for (const wide of [1, WIDEST]) for (let k = 0; k < 16; k++) {
    // (along the slope a step is as long as on the flat, and the rim goes down at right angles to it)
    const t = k / 16 * Math.PI * 2, e = Math.sin(t) * reach * size * wide, f = Math.cos(t) * reach * size * wide, lie = sx * e + sz * f, short = lie / (1 + Math.sqrt(1 + sx * sx + sz * sz)) * up;
    const px = x + e - sx * short - sx * up * deep * size, pz = z + f - sz * short - sz * up * deep * size, py = mid + lie * up + up * deep * size;
    most = Math.max(most, py - on(px, pz));
  }
  return most;
}
/** No step up to a patch is much higher, in metres (between the places looked at, 3 cm more). */
export const HIGH = .15;
/** 1 where a patch lies in the land all round, 0 at every point of the map next to a place where one would stand off it: nothing may float. */
export function seated(on: Height): Height {
  const known = new Map<string, boolean>(), fits = (x: number, z: number): boolean => { const k = `${x} ${z}`; let is = known.get(k); if (is === undefined) known.set(k, (is = over(on, x, z, RINGS[1]) < -.03 && over(on, x, z, RINGS[0]) < HIGH)); return is; };
  return (x, z) => { for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (!fits(x + i / 4, z + j / 4)) return 0; return 1; };
}
/** Where the bars are: along the river, down the brook from the lake, and round the pool in the east. As three fields, since a map for the whole valley would be mostly empty. */
export const BARS = [['the river', { centre: [0, 180], size: [500, 104] }], ['the brook', { centre: [-110, -41], size: [200, 338] }], ['the pool', { centre: [110, -190], size: [60, 60] }]] as const;
