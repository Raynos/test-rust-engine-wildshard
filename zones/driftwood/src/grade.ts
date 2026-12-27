/** The room's last colour step (its render/post.ts) by day, and as it leans in the Dry Deep. Not here: bloom, the vignette, and the dark rim and slow wobble a diver sees. */
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
/** The light at which the room's shoulder begins, by its brightest channel: a sharp bend, and most of the sky and the sand lies on it. */
const BEND = .75;
export function roomGrade(light: readonly number[], lift: readonly [number, number, number, number] = [.62, .66, .69, .045]): [number, number, number] {
  let c = light.map((v) => Math.max(0, v));
  const top = Math.max(...c, 1e-5), low = top < BEND ? top : BEND + (1 - BEND) * (1 - Math.exp(-(top - BEND) / .42)); c = c.map((v) => v * low / top);
  const t = clamp((top - 1) / 3), over = t * t * (3 - 2 * t) * .6; c = c.map((v) => mix(v, low, over));
  const l = luma(c), hi = Math.max(...c), chroma = (hi - Math.min(...c)) / Math.max(hi, 1e-4), sat = mix(1.3, 1, chroma * chroma * .6); c = c.map((v) => Math.max(mix(l, v, sat), 0));
  const cv = clamp(luma(c), 1e-4, .999), odds = (cv * .82 / ((1 - cv) * .18)) ** 1.3, k = .18 * odds / (.82 + .18 * odds) / cv;
  const out = c.map((v) => { const x = clamp(v * k); return x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055; }), toe = (1 - luma(out)) ** 2;
  return out.map((v, i) => clamp(v + lift[i] * lift[3] * toe)) as [number, number, number];
}
export const DEEP_LIFT = [.42, .6, 1, .09] as const;

/** The light that entry `i` of the engine's colour table stands for (docs/format.md): each is 1.43 times the one before, and between two of them the engine draws a straight line. */
const entry = (i: number): number => 2 ** (i / 31 * 16 - 10) - 2 ** -10;
/** Darkens the light before the table, and `shown` takes it out again, so that entry 18 lies on the bend. At 1 the bend fell between two entries and sky and sand came out up to 9 steps of 255 too dark. Haze and clouds just over the bend stay up to 10 too dark: the entries are too far apart there. */
export const EXPOSURE = entry(18) / BEND;
type Lift = Parameters<typeof roomGrade>[1];
/** The room's step for a light that `EXPOSURE` has darkened. */
export const shown = (lift?: Lift) => (light: readonly number[]): [number, number, number] => roomGrade(light.map((v) => v / EXPOSURE), lift);
/** The build stops if the engine's table no longer meets the room's step on a clear sky and on sand in the sun to 2 steps of 255. */
export function proveGrade(): void {
  const step = shown(), byte = (v: number): number => Math.round(v * 255);
  for (const [name, room] of [['clear sky', [.1, .4, .74]], ['sand', [.74, .55, .34]]] as const) {
    const at = room.map((v) => (Math.log2(v * EXPOSURE + 2 ** -10) + 10) / 16 * 31), low = at.map(Math.floor), out = [0, 0, 0];
    for (let c = 0; c < 8; c++) { const up = [c & 1, c >> 1 & 1, c >> 2], share = up.reduce((s, u, k) => s * (u ? at[k] - low[k] : 1 - at[k] + low[k]), 1); step(low.map((v, k) => entry(v + up[k]))).forEach((v, k) => { out[k] += share * byte(v); }); }
    const off = Math.max(...roomGrade(room).map((v, k) => Math.abs(v * 255 - out[k]))); if (off > 2) throw new Error(`driftwood: the colour table is ${off.toFixed(1)} steps off the room's on ${name}, see src/grade.ts`);
  }
}
