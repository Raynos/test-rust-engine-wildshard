/** The room's last colour step (its engine.ts, the final pass): contrast, a filmic shoulder that keeps hues, and a gouache grade. Not here: bloom, vignette, grain. */
export function roomGrade(light: readonly number[]): [number, number, number] {
  const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const k = Math.pow(Math.max(luma(light), 1e-4) / .18, .1), lit = light.map((v) => Math.max(0, v) * k), l = luma(lit), w = 3.6 * 3.6, a = l * (1 + l / w) / (1 + l) / Math.max(l, 1e-4);
  let c = lit.map((v) => Math.pow(v * a * .55 + v * (1 + v / w) / (1 + v) * .45, 1 / 2.2));
  const g = c[0] * .299 + c[1] * .587 + c[2] * .114;
  c = c.map((v) => g + (v - g) * 1.06);
  const span = Math.max(...c) - Math.min(...c), rich = 1 + .12 * (1 - step(.1, .55, span)), shade = step(0, .42, g), high = step(.55, 1, g);
  const out = c.map((v, i) => { let x = g + (v - g) * rich; x *= [.95, .985, 1.045][i] * (1 - shade) + shade; x *= 1 + ([1.03, 1, .95][i] - 1) * high; return Math.min(1, Math.max(0, (x - .5) * 1.05 + .5)); });
  return [out[0], out[1], out[2]];
}
