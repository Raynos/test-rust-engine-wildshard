// The last colour step of a space. The author's function is run once for each entry of a small table, which the engine looks up.
import { ZoneError } from './errors.ts';
import type { Vec3 } from './pack.ts';

/** Takes linear light after exposure and glow, which may be far over 1. Returns finished sRGB, 0 to 1. */
export type Grade = (light: Vec3) => readonly number[];

/** Entries each way. Red varies fastest, then green, then blue. */
export const GRADE = 32;
const LOW = 2 ** -10;
/** The light that entry `i` of the table stands for: from 0 to about 64, finest in the dark. */
export const gradeLight = (i: number): number => Math.pow(2, (i / (GRADE - 1)) * 16 - 10) - LOW;
/** Where a light falls in the table, from 0 to 31. */
const place = (light: number): number => Math.min(GRADE - 1, Math.max(0, ((Math.log2(Math.max(0, light) + LOW) + 10) / 16) * (GRADE - 1)));

export function gradeTable(grade: Grade, who: string): Uint8Array {
  const out = new Uint8Array(GRADE ** 3 * 4), steps = Array.from({ length: GRADE }, (_, i) => gradeLight(i));
  const ask = (r: number, g: number, b: number): readonly number[] => {
    const c = grade([r, g, b]);
    if (!Array.isArray(c) || c.length !== 3 || !c.every((v) => Number.isFinite(v))) throw new ZoneError(`${who} grade`, `for light ${[r, g, b].map((v) => +v.toFixed(4)).join(', ')} it gave ${JSON.stringify(c)}, not three numbers`, 'return [red, green, blue] for every light from 0 to 64; guard divisions and logarithms against 0');
    return c;
  };
  if (ask(0.18, 0.18, 0.18).some((v) => v > 2)) throw new ZoneError(`${who} grade`, 'mid grey came out far over 1, as if it counted to 255', 'return finished sRGB from 0 to 1');
  for (let b = 0, at = 0; b < GRADE; b++) for (let g = 0; g < GRADE; g++) for (let r = 0; r < GRADE; r++, at += 4) {
    const c = ask(steps[r], steps[g], steps[b]);
    for (let k = 0; k < 3; k++) out[at + k] = Math.round(255 * Math.min(1, Math.max(0, c[k])));
    out[at + 3] = 255;
  }
  return out;
}

/** Looks a light up in a table, blending the eight entries round it, as the engine does. */
export function gradeLookup(table: Uint8Array, light: readonly number[]): Vec3 {
  const p = light.map(place), low = p.map((v) => Math.min(GRADE - 2, Math.floor(v))), part = p.map((v, k) => v - low[k]), out: Vec3 = [0, 0, 0];
  for (let c = 0; c < 8; c++) {
    let share = 1, at = 0;
    for (let k = 2; k >= 0; k--) { const up = (c >> k) & 1; share *= up ? part[k] : 1 - part[k]; at = at * GRADE + low[k] + up; }
    for (let k = 0; k < 3; k++) out[k] += (share * table[at * 4 + k]) / 255;
  }
  return out;
}

// ---- ready pieces ----
const each = (c: readonly number[], f: (v: number) => number): Vec3 => [f(c[0]), f(c[1]), f(c[2])];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
/** Rows of a 3 x 3 matrix. */
const times = (m: readonly number[], c: readonly number[]): Vec3 => [0, 3, 6].map((r) => m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2]) as Vec3;
const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const ACES_IN = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777];
const ACES_OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
const TO_2020 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0113, 0.0164, 0.088, 0.8956];
const FROM_2020 = [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187];
const AGX_IN = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859];
const AGX_OUT = [1.1271005818144368, -0.11060664309660323, -0.016493938717834573, -0.1413297634984383, 1.157823702216272, -0.016493938717834257, -0.14132976349843826, -0.11060664309660294, 1.2519364065950405];
const AGX_MIN = -12.47393, AGX_MAX = 4.026069;

/**
 * Pieces to make a grade from. `aces`, `agx` and `neutral` are three.js's own curves: linear light in, linear 0 to 1 out, so
 * finish with `srgb`. The others keep whatever form they are given, so they work before or after `srgb`, as the source did.
 */
export const tone = {
  aces: (light: readonly number[]): Vec3 => each(times(ACES_OUT, each(times(ACES_IN, each(light, (v) => v / 0.6)), (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081))), clamp),
  agx(light: readonly number[]): Vec3 {
    const c = each(times(AGX_IN, times(TO_2020, light)), (v) => {
      const x = clamp((Math.log2(Math.max(v, 1e-10)) - AGX_MIN) / (AGX_MAX - AGX_MIN)), x2 = x * x, x4 = x2 * x2;
      return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
    });
    return each(times(FROM_2020, each(times(AGX_OUT, c), (v) => Math.pow(Math.max(0, v), 2.2))), clamp);
  },
  /** Khronos Neutral. */
  neutral(light: readonly number[]): Vec3 {
    const start = 0.76, d = 1 - start, x = Math.min(...light), offset = x < 0.08 ? x - 6.25 * x * x : 0.04, c = each(light, (v) => v - offset), peak = Math.max(...c);
    if (peak < start) return c;
    const top = 1 - (d * d) / (peak + d - start), g = 1 - 1 / (0.15 * (peak - top) + 1);
    return each(c, (v) => { const w = (v * top) / peak; return w + (top - w) * g; });
  },
  /** Linear 0 to 1 to finished sRGB. */
  srgb: (c: readonly number[]): Vec3 => each(c, (v) => { const w = clamp(v); return w <= 0.0031308 ? 12.92 * w : 1.055 * Math.pow(w, 1 / 2.4) - 0.055; }),
  /** 0 is grey, 1 leaves it alone, more is stronger. */
  saturation(c: readonly number[], amount: number): Vec3 { const l = luma(c); return each(c, (v) => l + (v - l) * amount); },
  /** Over 1 darkens what is under `middle` and brightens what is over it. Use 0.18 for linear colours, 0.46 after `srgb`. */
  contrast: (c: readonly number[], amount: number, middle = 0.18): Vec3 => each(c, (v) => middle * Math.pow(Math.max(0, v) / middle, amount)),
  /** Perceived brightness. */
  luma,
};
