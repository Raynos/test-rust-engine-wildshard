/** The room's last colour step (render/look.ts, the final pass): a curve that keeps hues, colour, contrast, and cool shade under warm light. Not here: pen lines, bloom, the dark frame. */
export function roomGrade(light: readonly number[]): [number, number, number] {
  const sat = (v: number): number => Math.min(1, Math.max(0, v)), step = (a: number, b: number, v: number): number => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const curve = (x: number): number => (x * (2.2 * x + .06)) / (x * (2 * x + .62) + .16), luma = (c: readonly number[]): number => c[0] * .299 + c[1] * .587 + c[2] * .114;
  const x = light.map((v) => Math.max(0, v)), top = Math.max(...x, 1e-4), keep = .7 * (1 - step(2.5, 7, top)), hue = curve(top) / top;
  let c = x.map((v) => { const own = curve(v); return own + (v * hue - own) * keep; });
  const g = luma(c); c = c.map((v) => sat(g + (v - g) * 1.08 * 1.04));
  c = c.map((v) => v + (v * v * (3 - 2 * v) - v) * .22 * .8);
  const w = step(0, .7, luma(c)); c = c.map((v, i) => sat(v * ([.96, .99, 1.06][i] * (1 - w) + [1.03, 1, .95][i] * w)));
  const out = c.map((v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
  return [out[0], out[1], out[2]];
}
