// The sea: tide level, waves, and the shape of the water volume. Pure math.
// The GLSL in render/seaSurface.ts mirrors WAVES, the swell's trains (swellTrain) and its exposure map exactly.

import { CEIL, CELL, EXTENT, GRID_N, MAELSTROM, pin, THRONE } from './layout.ts';
import { smoothstep } from './noise.ts';
import { inTrenchMassif } from './terrain.ts';
import type { Terrain } from './terrain.ts';
import type { Env } from './env.ts';

/** [dirX, dirZ, wavelength, amplitude] — angular speed follows deep-water dispersion. The long, low swell under
 *  the cusped trains below: gentle sines that keep the sea from ever lying flat. */
export const WAVES: [number, number, number, number][] = [
  [0.8, 0.6, 61, 0.3],
  [0.95, -0.31, 37, 0.2],
  [0.5, 0.866, 21, 0.12],
  [0.2, -0.98, 11.5, 0.07],
  [-0.6, 0.8, 6.3, 0.04],
];
export const waveK = (i: number) => (Math.PI * 2) / WAVES[i][2];
export const waveW = (i: number) => Math.sqrt(9.81 * waveK(i));

// ---- the swell (bible §6.10; gaps r3 "real swell"). A ladder of wave trains, each 1.8 times as long as the last
// (5.2 m, 9.4 m, 17 m, ... 570 m), crossing from two bearings: every other train runs east, the ones between
// south-south-east. A train's crests are cusped and lean forward (a short steep face ahead, a long back behind),
// wander along their length and come in sets. render/seaSurface.ts paints the whole ladder from the same numbers
// (SWELL_GLSL there is swellTrain here, line for line); the trains in SWELL_RIDE are also the game's own sea:
// boats, swimmers, buoyancy and the lens ride them, and the mesh stands on them.
export const SWELL_N = 9, SWELL_L0 = 5.2, SWELL_RATIO = 1.8;
export const swellDir = (j: number) => (j % 2 ? 1.2 : -0.05) + 0.24 * Math.sin(j * 2.4 + 0.5);
export const swellLen = (j: number) => SWELL_L0 * Math.pow(SWELL_RATIO, j);
/** the trains the game rides: [ladder index, fall from crest to trough (m) on open water in fair weather] */
export const SWELL_RIDE: readonly (readonly [number, number])[] = [[2, 0.85], [3, 1.0], [4, 1.2]];
/** a storm raises the swell by this much of the game's swell factor, up to SWELL_STORM_MAX of it */
export const SWELL_CALM = 0.75, SWELL_STORM = 0.25, SWELL_STORM_MAX = 2.2;
/** the swell dies over the bed between these depths of still water (m): small over a shoal, none on the sand */
export const SWELL_DEPTH: readonly [number, number] = [1.0, 11.0];
const SW_TAB = Array.from({ length: SWELL_N }, (_, j) => { const k = (Math.PI * 2) / swellLen(j); return [Math.cos(swellDir(j)), Math.sin(swellDir(j)), k, Math.sqrt(9.81 * k)] as const; });
/** the ladder's numbers for the shader: heading (x, z), wavenumber, angular speed */
export const swellTab = (j: number): readonly [number, number, number, number] => SW_TAB[j];
const fract = (v: number) => v - Math.floor(v);
const sstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** train \`j\` at (x, z): its height over its own mean, for a fall of 1 from crest to trough, the set's strength in. */
export function swellTrain(j: number, x: number, z: number, t: number): number {
  const [ax, az, k, w] = SW_TAB[j];
  const al = (x * ax + z * az) * k, uk = (-x * az + z * ax) * k;
  const w1 = Math.sin(al * 0.13 + j * 1.9);
  const ph = (al - w * t + 1.6 * Math.sin(uk * 0.35 + 1.7 * w1 + j * 2.3) + 0.6 * Math.sin(uk * 0.83 + al * 0.21 + j * 5.1)) * 0.15915494 + 0.5;
  let c = fract(ph) - 0.5;
  const env = sstep(-0.1, 0.7, Math.sin(uk * 0.37 - 2.0 * w1 + (al - 0.5 * w * t) * 0.23 + j * 1.3));
  if (c > 0.34) c -= 1.0;
  const q = 1 - 2 * Math.abs(c > 0 ? c * 1.470588 : c * 0.757576);
  return env * (q * q - 0.3333);
}

/** calm water: [x, z, radius, fade] round every jetty and in Port Barnacle's harbour. No swell inside the radius,
 *  so a hull lies still against the boards at every tide */
export const SWELL_CALM_AT: readonly (readonly [number, number, number, number])[] = ([
  [-54, 116, 18, 14],     // Castaway Camp's jetty
  [-207.5, -4, 18, 14],   // Stiltwick's fishing dock
  [0, -176, 32, 22],      // Port Barnacle: the harbour and its two piers
  [86.5, -51.7, 15, 12],  // Skull Cove's jetty
  [136, 22, 18, 14],      // Emberpeak landing
  [-200.5, 206, 14, 12],  // Hermit's Islet
  [-3, 157, 18, 14],      // Mossback landing
] as const).map((c) => { const [x, z] = pin([c[0], c[1]]); return [x, z, c[2], c[3]] as const; });
/** how open to the swell each point of the grid (the terrain's, CELL apart) is, 0..255: the land's shelter (none
 *  within 3 m of ground at mid water, all of it 20 m out), the calm water at jetties, the Maelstrom's bowl */
const exposureOnce = new WeakMap<Terrain, Uint8Array>();
export function swellExposure(terrain: Terrain): Uint8Array {
  let out = exposureOnce.get(terrain);
  if (out) return out;
  const N = GRID_N, d = new Float32Array(N * N), BIG = 1e6;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -EXTENT + i * CELL, z = -EXTENT + j * CELL;
    d[j * N + i] = terrain.upperRawAt(x, z) > -1.0 ? 0 : BIG;
  }
  // distance to land by two sweeps (m)
  const A = CELL, B = CELL * Math.SQRT2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + A);
    if (j > 0) { v = Math.min(v, d[k - N] + A); if (i > 0) v = Math.min(v, d[k - N - 1] + B); if (i < N - 1) v = Math.min(v, d[k - N + 1] + B); }
    d[k] = v;
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i; let v = d[k];
    if (i < N - 1) v = Math.min(v, d[k + 1] + A);
    if (j < N - 1) { v = Math.min(v, d[k + N] + A); if (i < N - 1) v = Math.min(v, d[k + N + 1] + B); if (i > 0) v = Math.min(v, d[k + N - 1] + B); }
    d[k] = v;
  }
  out = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -EXTENT + i * CELL, z = -EXTENT + j * CELL, k = j * N + i;
    let e = sstep(3, 20, d[k]) * sstep(MAELSTROM.rOuter * 0.8, MAELSTROM.rOuter * 1.5, Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z));
    for (const [cx, cz, r, f] of SWELL_CALM_AT) e *= sstep(r, r + f, Math.hypot(x - cx, z - cz));
    out[k] = Math.round(e * 255);
  }
  exposureOnce.set(terrain, out);
  return out;
}

export type ColumnMode = 'none' | 'hole' | 'flood';

export class Sea {
  /** The Throne column: the sea can open (hole) or pour down to the floor (flood) during the finale. */
  throneMode: ColumnMode = 'none';
  throneR = 0;

  /** how open each point is to the swell (swellExposure), on the terrain's grid */
  readonly exposure: Uint8Array;

  readonly terrain: Terrain;
  readonly env: Env;
  constructor(terrain: Terrain, env: Env) { this.terrain = terrain; this.env = env;
    this.exposure = swellExposure(terrain);
  }

  get level(): number { return this.env.tide; }

  /** Wave displacement only (no tide), before shoaling. */
  rawWave(x: number, z: number, t: number): number {
    let h = 0;
    for (let i = 0; i < WAVES.length; i++) {
      const w = WAVES[i];
      h += w[3] * Math.sin(waveK(i) * (w[0] * x + w[1] * z) - waveW(i) * t);
    }
    return h;
  }

  /** How open the water is to the swell here, 0..1 (bilinear on the grid, as the GPU filters it). */
  exposureAt(x: number, z: number): number {
    const N = GRID_N, e = this.exposure;
    const fx = Math.min(Math.max((x + EXTENT) / CELL, 0), N - 1.001), fz = Math.min(Math.max((z + EXTENT) / CELL, 0), N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * N + i;
    return ((e[k] * (1 - tx) + e[k + 1] * tx) * (1 - tz) + (e[k + N] * (1 - tx) + e[k + N + 1] * tx) * tz) / 255;
  }

  /** The swell the game rides at a point (m over still water), before the Maelstrom's dish. \`still\`: depth of
   *  still water there; \`k\`: the local swell factor (swellAt). */
  rideSwell(x: number, z: number, t: number, still: number, k: number): number {
    const open = this.exposureAt(x, z) * sstep(SWELL_DEPTH[0], SWELL_DEPTH[1], still);
    if (open <= 0) return 0;
    let h = 0;
    for (const [j, H] of SWELL_RIDE) h += H * swellTrain(j, x, z, t);
    return h * open * (SWELL_CALM + SWELL_STORM * Math.min(k, SWELL_STORM_MAX));
  }

  /** Local swell multiplier: base weather plus any storm cell overhead. */
  swellAt(x: number, z: number): number {
    const s = this.env.storm;
    let k = this.env.swell;
    if (s.active) k += s.intensity * 1.6 * (1 - smoothstep(s.r * 0.5, s.r, Math.hypot(x - s.x, z - s.z)));
    return k;
  }

  /** Whirlpool dish depth at a point (0 outside). */
  funnel(x: number, z: number): number {
    const M = MAELSTROM;
    const r = Math.hypot(x - M.x, z - M.z);
    if (r >= M.rOuter) return 0;
    const t = (M.rOuter - r) / (M.rOuter - M.rWall);
    return M.dishDepth * Math.pow(Math.min(t, 1), 2.2);
  }

  /** True inside a column where the sea is absent top to bottom. */
  inHole(x: number, z: number): boolean {
    if (Math.hypot(x - MAELSTROM.x, z - MAELSTROM.z) < MAELSTROM.rHole) return true;
    if (this.throneMode === 'hole' && Math.hypot(x - THRONE.x, z - THRONE.z) < this.throneR) return true;
    return false;
  }

  /** Sea surface height with waves; -Infinity inside a hole. */
  surfaceAt(x: number, z: number): number {
    if (this.inHole(x, z)) return -Infinity;
    const level = this.level;
    const bottom = this.terrain.upperRawAt(x, z);
    const still = level - bottom, shoal = 0.08 + 0.92 * smoothstep(0.2, 14, still), k = this.swellAt(x, z), t = this.env.time;
    return level + this.rawWave(x, z, t) * k * shoal * (0.3 + 0.7 * this.exposureAt(x, z)) + this.rideSwell(x, z, t, still, k) - this.funnel(x, z);
  }

  /** Lower bound of the water volume at a point. */
  floorAt(x: number, z: number): number {
    const u = this.terrain.upperAt(x, z);
    if (u > -Infinity) return u;
    if (inTrenchMassif(x, z)) return this.terrain.lowerAt(x, z);
    if (this.throneMode === 'flood' && Math.hypot(x - THRONE.x, z - THRONE.z) < this.throneR) return this.terrain.lowerAt(x, z);
    return Math.max(CEIL, this.terrain.lowerAt(x, z));
  }

  inWater(x: number, y: number, z: number): boolean {
    return y < this.surfaceAt(x, z) && y >= this.floorAt(x, z) - 0.05;
  }

  /** Metres below the surface (negative = above it, Infinity-safe). */
  depthAt(x: number, y: number, z: number): number {
    const s = this.surfaceAt(x, z);
    return s === -Infinity ? -1e6 : s - y;
  }
}
