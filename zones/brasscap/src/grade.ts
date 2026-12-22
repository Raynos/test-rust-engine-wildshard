/** The room's last colour step (its base/gfx.ts, `graded`), after its exposure. Not here: bloom, sun shafts, vignette, grain, and the eye that adapts. */
export function roomGrade(light: readonly number[]): [number, number, number] {
  const clamp = (v: number): number => Math.min(1, Math.max(0, v)), step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, film = (x: number): number => clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14));
  const lit = light.map((v) => Math.max(0, v)), peak = Math.max(...lit), keep = film(peak) / Math.max(peak, 1e-4);
  let c = lit.map((v) => film(v) * .45 + v * keep * .55);
  const l = luma(c), dark = 1 - step(0, .35, l), high = step(.4, 1, l);
  c = c.map((v, i) => (l + (v - l) * 1.1 + [.01, 0, .0225][i] * dark) * (1 + ([1.05, 1, .92][i] - 1) * high));
  const lc = luma(c), deep = 1 - step(.16, .42, lc), by = lc * (3 - 2 * lc);
  c = c.map((v) => v + ((v * v * (3 - 2 * v)) * (1 - deep) + v * by * deep - v) * .5);
  const more = 1 + Math.max(luma(c) - .66, 0);
  const out = c.map((v) => { const x = clamp(v * more); return x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055; });
  return [out[0], out[1], out[2]];
}
