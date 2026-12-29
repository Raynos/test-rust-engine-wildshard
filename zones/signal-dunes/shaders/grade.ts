// The room's last colour step (src/render/post.ts) at the zone's one hour. Its sky isn't here: the world has one of its own.
import { MOOD, STARS } from './common.ts';

const aces = (x: number): number => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const LUMA = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** The room's tone curve, contrast, cool shade and warm light. Its vignette, grain, rays and sharpening depend on the screen and stay behind. */
export const grade = (light: readonly number[]): readonly number[] => {
  const x = light.map((v) => Math.max(v, 0)), m = Math.max(...x, 1e-4), k = aces(m) / m, white = smooth(3, 14, m) * 0.6;
  let c = x.map((v) => mix(mix(v * k, aces(v), 0.3), 1, white));
  const l0 = Math.min(0.99999, Math.max(0.00001, LUMA(c))), mid = smooth(0.008, 0.17, l0), odds = Math.pow((l0 * 2.55) / (1 - l0), MOOD.contrast + 0.064 - 0.039 * STARS), lift = odds / (2.55 + odds) / l0, warm = smooth(0.02, 0.59, l0);
  const cool = [0.88, 0.99, 1.09].map((v, i) => mix(v, [0.8, 0.98, 1.14][i], STARS)), sunny = [1.015, 1.008, 0.996].map((v, i) => v * MOOD.tint[i]);
  c = c.map((v, i) => v * lift * mix(cool[i], sunny[i], warm));
  const l = LUMA(c), top = Math.max(...c), range = (top - Math.min(...c)) / Math.max(1e-4, top), sat = mix(0.89, MOOD.saturation * 1.03, mid) + 0.12 * mid * (1 - range);
  const s = c.map((v) => { const k = Math.min(1, Math.max(0, mix(l, v, sat))); return k < 0.0031308 ? k * 12.92 : 1.055 * Math.pow(k, 1 / 2.4) - 0.055; }), dark = Math.pow(1 - Math.min(1, Math.max(0, LUMA(s))), 4);
  return s.map((v, i) => v + mix([0.022, 0.026, 0.034][i], [0.025, 0.043, 0.084][i], STARS) * dark);
};
