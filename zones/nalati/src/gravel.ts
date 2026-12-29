// The patches that carry the river's stones on phones: see `gravel` in shaders/land.ts.
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';

/** From the middle out, at a scale of 1: how far, and how high. The rim goes into the ground, so that no edge of a patch is ever seen and nothing of it lies in one plane with the land. */
export const RINGS = [[.5, .022], [.6, -.18]] as const, MIDDLE = .03, CORNERS = 6;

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
/** 1 where the two triangles lie nearly in one plane, 0 where they are bent so far that a patch would stand off them. */
export const even = (h: Height): Height => (x, z) => { const [a, b, c, d] = square(h, x, z), bent = Math.abs(a + d - b - c); return Math.min(1, Math.max(0, (.35 - bent) / .1)); };
/** Where the bars are: along the river, down the brook from the lake, and round the pool in the east. As three fields, since a map for the whole valley would be mostly empty. */
export const BARS = [['the river', { centre: [0, 180], size: [500, 104] }], ['the brook', { centre: [-110, -41], size: [200, 338] }], ['the pool', { centre: [110, -190], size: [60, 60] }]] as const;
