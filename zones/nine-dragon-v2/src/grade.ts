// What the camera and the film do to the light: the room's dark picture (its src/look/dark.ts), as a sum over one colour. The brightest channel is
// bent and the others follow, so that a lantern stays orange until it burns white; shadows lean to blue and green, lights to amber.
export const TONE = { contrast: .378, saturation: 1.1, shadow: [.8, 1, 1.16], light: [1.04, 1, .95] } as const;
type C = [number, number, number];
const film = (x: number): number => Math.min(1, Math.max(0, x * (x * 2.51 + .03) / (x * (x * 2.43 + .59) + .14)));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k, soft = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, grey = (c: C): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
/** linear light after exposure and glow in, the picture's colour out */
export function dark(light: readonly number[]): C {
  const each = (f: (k: number) => number): C => [f(0), f(1), f(2)];
  let c = each((k) => light[k]! * .62); const peak = Math.max(...c), q = film(peak) / Math.max(peak, 1e-4); c = each((k) => mix(film(c[k]!), c[k]! * q, .6));
  const l = grey(c), all = l * (3 - 2 * l), k0 = soft(.16, .42, l); c = each((k) => { const v = Math.min(1, c[k]!); return mix(c[k]!, mix(c[k]! * all, v * v * (3 - 2 * v), k0), TONE.contrast); });
  const now = grey(c), lift = 1 + Math.max(0, now - .66), k1 = soft(.02, .42, now); c = each((k) => mix(now, c[k]!, TONE.saturation) * mix(TONE.shadow[k]!, TONE.light[k]!, k1) * lift);
  return each((k) => Math.min(1, Math.max(0, c[k]!)) ** (1 / 2.2));
}
