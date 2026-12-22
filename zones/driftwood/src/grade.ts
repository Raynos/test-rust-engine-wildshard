/** The room's last colour step (its render/post.ts) by day, and as it leans in the Dry Deep. Not here: bloom, the vignette, and the dark rim and slow wobble a diver sees. */
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
export function roomGrade(light: readonly number[], lift: readonly [number, number, number, number] = [.62, .66, .69, .045]): [number, number, number] {
  let c = light.map((v) => Math.max(0, v));
  const top = Math.max(...c, 1e-5), low = top < .75 ? top : .75 + .25 * (1 - Math.exp(-(top - .75) / .42)); c = c.map((v) => v * low / top);
  const t = clamp((top - 1) / 3), over = t * t * (3 - 2 * t) * .6; c = c.map((v) => mix(v, low, over));
  const l = luma(c), hi = Math.max(...c), chroma = (hi - Math.min(...c)) / Math.max(hi, 1e-4), sat = mix(1.3, 1, chroma * chroma * .6); c = c.map((v) => Math.max(mix(l, v, sat), 0));
  const cv = clamp(luma(c), 1e-4, .999), odds = (cv * .82 / ((1 - cv) * .18)) ** 1.3, k = .18 * odds / (.82 + .18 * odds) / cv;
  const out = c.map((v) => { const x = clamp(v * k); return x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055; }), toe = (1 - luma(out)) ** 2;
  return out.map((v, i) => clamp(v + lift[i] * lift[3] * toe)) as [number, number, number];
}
export const DEEP_LIFT = [.42, .6, 1, .09] as const;
