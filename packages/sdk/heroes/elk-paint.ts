// What Pine Hollow's shader makes of a groomed coat: darker and lighter in hand-wide patches, with fine hair in it (the
// `fur` skin with `uSleek` 1 in its src/world/rigs.ts). These are the same sums.
type Three = readonly [number, number, number];

const fract = (v: number): number => v - Math.floor(v), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const chance = (x: number, y: number, z: number): number => { const [p, q, r] = [x, y, z].map((v) => fract(v * 0.3183099 + 0.1) * 17) as [number, number, number]; return fract(p * q * r * (p + q + r)); };
/** The game's noise, from 0 to 1. */
function clouds(x: number, y: number, z: number): number {
  const [i, j, k] = [x, y, z].map(Math.floor) as [number, number, number], [f, g, h] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t)) as [number, number, number], row = (b: number, c: number): number => mix(chance(i, j + b, k + c), chance(i + 1, j + b, k + c), f);
  return mix(mix(row(0, 0), row(1, 0), g), mix(row(0, 1), row(1, 1), g), h);
}

/** What a colour is multiplied by at this place of the resting body. Hair that is finer than a pixel (`wide` metres) is left out. */
export function groomed([x, y, z]: Three, wide: number): number {
  const hair = wide < 0.0033 ? clouds(x * 300, y * 300, z * 60) : 0.5;
  return 2.4 * 0.46 * (0.9 + 0.2 * hair) * (0.9 + 0.2 * clouds(x * 4 + 5, y * 4 + 5, z * 4 + 5)) * (0.74 + 0.5 * clouds(x * 7 + 3, y * 7 + 3, z * 7 + 3)) * (0.9 + 0.2 * clouds(x * 40, y * 14, z * 40));
}
