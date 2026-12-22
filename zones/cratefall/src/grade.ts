// The room's last colour step (its gfx/renderer.ts, `mFinal`), after exposure and bloom. Not here: sharpening, shade in creases, sun shafts, vignette, grain, and the eye that adapts.
import type { Look } from './light.ts';

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v)), step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, film = (x: number): number => clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14));
export const roomGrade = (o: Look) => (light: readonly number[]): [number, number, number] => {
  let c = light.map((v) => Math.max(0, v));
  const m = Math.max(...c), keep = film(m) / Math.max(m, 1e-4), pale = .4 + .45 * step(2.5, 6, m);
  c = c.map((v) => v * keep * (1 - pale) + film(v) * pale);
  const l = luma(c), hi = Math.max(...c), lo = Math.min(...c), more = o.saturation + o.vibrance * (1 - (hi - lo) / Math.max(hi, 1e-3)) * step(.02, .3, l);
  const value = clamp(l, 1e-5, 1 - 1e-5), odds = (value * .82 / ((1 - value) * .18)) ** o.contrast, graded = .18 * odds / (.82 + .18 * odds) / value, high = step(0, .8, l);
  c = c.map((v, i) => { const x = Math.max(0, (l + (v - l) * more) * graded * (o.shadowTint[i] + (o.highTint[i] - o.shadowTint[i]) * high)); return x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055; });
  const k = (1 - clamp(luma(c))) ** 2 * o.lift[3];
  return [clamp(c[0] + o.lift[0] * k), clamp(c[1] + o.lift[1] * k), clamp(c[2] + o.lift[2] * k)];
};
