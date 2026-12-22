/** A fracture in the reach. The little stones keep the precise edge of
 * the landing. Beneath it the hard bands break in rather different ways.
 * The same closed surface is used by the renderer and the controller. */
import { clamp, noise2, smoothstep } from '../util/noise.ts';
import { Rng } from '../util/rng.ts';
import { ROCK_BED, strike } from './geology.ts';
import type { Island, IslandDef } from './island.ts';
import type { ZoneLayout } from './layout.ts';
import type { CliffWork } from './scarps.ts';

const biomes = { low: 'underglow', road: 'meadow', high: 'crag', crown: 'storm' } as const;
export function stoneDef(r: ZoneLayout['rocks'][number]): IslandDef {
  return {
    ...r,
    id: 'rock_' + r.seed,
    seed: r.seed * 13 + 5,
    biome: biomes[r.tier],
    hill: 0.25 + r.r * 0.08,
    cliff: 0.8 + r.r * 0.35,
    depth: r.r * (1.2 + ((r.seed * 7) % 10) / 9),
    rough: 0.8,
  };
}

interface Cut {
  height: number;
  /** Depth, then fraction of the original radius. */
  beds: readonly (readonly [number, number])[];
  hollow: number;
  lean: number;
  core: number;
}
const cuts: Cut[] = [
  // Fractured roof of a wide cave. A thin overhang on a broken return.
  {
    height: 0.364,
    beds: [
      [0.243, 0.982],
      [0.382, 0.934],
      [0.453, 0.731],
      [0.691, 0.702],
      [0.774, 0.441],
    ],
    hollow: 0.12,
    lean: 0.225,
    core: 0.874,
  },
  // Two teeth with the oldest material weathered out between them.
  {
    height: 1.028,
    beds: [
      [0.074, 0.94],
      [0.181, 0.974],
      [0.231, 0.791],
      [0.343, 0.676],
      [0.419, 0.624],
    ],
    hollow: 0.55,
    lean: 0.12,
    core: 0.402,
  },
  // Slanted ironstone pillar. All the little folds lean the same way.
  {
    height: 0.791,
    beds: [
      [0.092, 0.997],
      [0.187, 0.791],
      [0.279, 0.67],
      [0.56, 0.558],
      [0.664, 0.263],
    ],
    hollow: 0.227,
    lean: 0.42,
    core: 0.81,
  },
  // Broken heel of a taller sea stack.
  {
    height: 0.709,
    beds: [
      [0.165, 0.917],
      [0.432, 0.841],
      [0.511, 0.885],
      [0.628, 0.758],
      [0.756, 0.676],
    ],
    hollow: 0.205,
    lean: 0.106,
    core: 0.919,
  },
  // One long hanging point on a narrow rib.
  {
    height: 1.09,
    beds: [
      [0.069, 0.821],
      [0.171, 0.688],
      [0.25, 0.713],
      [0.335, 0.43],
      [0.665, 0.215],
    ],
    hollow: 0.091,
    lean: 0.251,
    core: 1,
  },
  // An inverted stair. Small outcrops on the fractured upper shelf.
  {
    height: 0.677,
    beds: [
      [0.198, 0.868],
      [0.266, 0.952],
      [0.359, 0.562],
      [0.612, 0.606],
      [0.821, 0.332],
    ],
    hollow: 0.14,
    lean: 0.197,
    core: 0.912,
  },
];

export function remnant(
  isl: Island,
  pos: number[],
  rim: number,
  count: number,
  rows: { start: number; stitch: boolean }[],
  emit: CliffWork['vertex'],
): number {
  const d = isl.def;
  const rng = new Rng(33 + 4783 * d.seed);
  // Chain members have consecutive seeds. Stride across the table to
  // avoid a procession of identical points in a single crossing.
  const cut = cuts[Math.abs(d.seed + Math.floor(d.seed / 83) * 2) % cuts.length];
  const height = (isl.depth + isl.cliffH) * cut.height * rng.range(0.847, 1.02);
  // Nearby fragments of a bed retain much the same dip, even on
  // opposite sides of the trail. A cross joint makes these into fins.
  const bearing =
    0.983 + 1.56 * noise2(d.x * 0.031, d.z * 0.025, 77) + rng.range(-0.34, 0.34) + (rng.chance(0.5) ? Math.PI : 0);
  const a = Math.cos(bearing),
    b = Math.sin(bearing);
  const lean = d.r * cut.lean * rng.range(0.56, 1.13);
  const fin = rng.range(0.23, 0.643);
  const strike0 = strike(d.x, d.z);
  let crown = 0;
  for (let j = 0; j < count; j++) crown += pos[(rim + j) * 3 + 1] / count;
  const ref = Math.floor((crown - strike0) / ROCK_BED);
  const fold = crown - strike0 - (ref - 0.095) * ROCK_BED;
  const phases = rng.range(0, 6.28);
  const start = pos.length / 3;
  for (let i = 0; i <= cut.beds.length; i++) rows.push({ start: start + i * count, stitch: true });
  // Each facet falls from the actual rim. Use the same diagonal as
  // cliffPoint so a line of growth can be attached to any ring.
  for (let j = 0; j < count; j++) {
    const p = (rim + j) * 3;
    const x = pos[p] - d.x,
      z = pos[p + 2] - d.z,
      y = pos[p + 1];
    emit(x, y, z, 0.628, 0.974, 1, 0, 0, 0);
  }
  const rays = Array.from({ length: count }, (_, j) => {
    const p = (rim + j) * 3;
    const x = pos[p] - d.x,
      z = pos[p + 2] - d.z,
      y = pos[p + 1];
    const along = x * a + z * b,
      across = -x * b + z * a;
    const f = along / Math.hypot(x, z);
    const flute = Math.sin(5 * Math.atan2(z, x) + phases);
    const tooth = smoothstep(0.588, 0.97, Math.abs(f)) * (f > 0 ? 1 : 0.62);
    const dip = clamp(strike(d.x + x, d.z + z) - strike0, d.r * -0.272, d.r * 0.272);
    return { along, across, y, f, flute, tooth, dip, last: y };
  });
  for (let i = 0; i < cut.beds.length; i++) {
    const [h, width] = cut.beds[i];
    const next = cut.beds[i + 1]?.[1] ?? 0;
    const lip = width - next > 0.181;
    const t = (i + 1) / cut.beds.length;
    for (const ray of rays) {
      const { along, across, y, f, flute, tooth, dip } = ray;
      const heel = t * t;
      const fissure = heel * (0.088 * flute + 0.036 * f + 0.14 * (tooth - 0.5));
      const scale = width * (1 + fissure + 0.058 * flute * t);
      const u = along * scale + lean * t * (1.29 - 0.29 * t);
      const v = across * scale * (1 - fin * t);
      const face = Math.max(0, 1 - Math.abs(h * height - fold) * 0.43);
      const layer = clamp(fold - h * height, -0.62, 0.62) * face * 0.32;
      const drop = height * (h + cut.hollow * tooth * heel * heel + 0.064 * flute * h);
      const fall = drop + layer - dip * (0.1 + 0.84 * t);
      const grade = 0.647 - 0.321 * t + 0.144 * flute * t + 0.157 * face;
      const ao = 0.789 - 0.146 * t + 0.111 * flute + (lip ? 0.177 : -0.073);
      const py = Math.min(ray.last - 0.074, y - fall - (y - crown) * t);
      ray.last = py;
      emit(u * a - v * b, py, u * b + v * a, grade, ao, 1, 0, 0.11 + 0.82 * t, 0);
    }
  }
  return emit(a * lean, crown - height * cut.core, b * lean, 0.267, 0.466, 1, 0, 1, 0);
}

/** A stone has as few as two rings of ground. Between them a smooth
 * height sample can leave a blade in the air. Interpolate the precise
 * triangles, including the narrow fan at the centre. */
export function ledgePlant(isl: Island, rng: Rng, reached: number) {
  const vertices = isl.colliderVerts;
  const n = isl.flank.segments;
  const levels = (isl.flank.rings[0] - 1) / n;
  const along = rng.range(0, n);
  const i = Math.floor(along),
    next = (i + 1) % n;
  const radial = levels * Math.pow(rng.next() * reached * reached, 0.5 / 0.92);
  const row = Math.floor(radial),
    t = radial - row,
    s = along - i;
  const previous = (row - 1) * n + 1,
    edge = previous + n;
  const a = row ? previous + i : 0;
  const b = row && s > t ? previous + next : edge + i;
  const c = edge + next;
  const wb = row ? Math.abs(t - s) : t * (1 - s);
  const wc = row ? Math.min(s, t) : t * s;
  const pick = (axis: number) =>
    vertices[a * 3 + axis] * (1 - wb - wc) + vertices[b * 3 + axis] * wb + vertices[c * 3 + axis] * wc;
  return { x: pick(0), y: pick(1), z: pick(2) };
}
