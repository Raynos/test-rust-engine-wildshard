// What Mossgate's shader draws on a boar: an uneven wash, and short pen strokes down the coat, in patches with bare
// coat between them (`hide: 1` in its src/render/toon.ts). These are the same sums, as they are from close by.
import { clamp, mix, smooth } from '../src/hero-cloth.ts';

export interface Brush { vnoise(x: number, y: number, seed: number): number }
type Three = readonly [number, number, number];

const Q = 128, fract = (v: number): number => v - Math.floor(v);

/** One channel of Mossgate's noise, which repeats (its src/world/maps.ts). `per`: waves across it. */
function clouds({ vnoise }: Brush, seed: number, per: number): (u: number, v: number) => number {
  const tile = (x: number, y: number, p: number, s: number): number => { const u = x / p, v = y / p; return vnoise(x, y, s) * (1 - u) * (1 - v) + vnoise(x - p, y, s) * u * (1 - v) + vnoise(x, y - p, s) * (1 - u) * v + vnoise(x - p, y - p, s) * u * v; };
  const all = Float32Array.from({ length: Q * Q }, (_, k) => { const x = ((k % Q) / Q) * per, y = (Math.floor(k / Q) / Q) * per; return Math.round(clamp(tile(x, y, per, seed) * 0.6 + tile(x * 2, y * 2, per * 2, seed + 7) * 0.28 + tile(x * 4, y * 4, per * 4, seed + 13) * 0.12) * 255); });
  const low = all.reduce((a, b) => Math.min(a, b)), high = all.reduce((a, b) => Math.max(a, b)), get = (x: number, y: number): number => (all[(((y % Q) + Q) % Q) * Q + (((x % Q) + Q) % Q)]! - low) / (high - low);
  return (u, v) => { const x = u * Q - 0.5, y = v * Q - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i; return mix(mix(get(i, j), get(i + 1, j), f), mix(get(i, j + 1), get(i + 1, j + 1), f), y - j); };
}

/** What a colour is multiplied by at this place of the resting body, which faces `n` there. */
export function furPaint(brush: Brush): (at: Three, n: Three) => number {
  const red = clouds(brush, 401, 6), green = clouds(brush, 411, 9);
  return ([x, y, z], n) => {
    const wash = 1 + (red(x * 0.83 + z * 0.61, y * 0.83 + z * 0.61) - 0.5) * 0.2, [ax, ay, az] = n.map(Math.abs) as [number, number, number], [u, v] = ay > Math.max(ax, az) ? [x, z] : ax > az ? [z, y] : [x, y];
    const across = u * 8, column = Math.floor(across), down = v * 5 + fract(Math.sin(column * 12.9898) * 43758.5453), row = Math.floor(down), f = across - column, g = down - row;
    const one = fract(Math.sin(column * 127.1 + row * 311.7) * 43758.5453), two = fract(one * 57.31), gather = smooth(0.34, 0.52, green(u * 0.37 + 0.2, v * 0.37 + 0.2)), wide = 0.07;
    const middle = 0.5 + (one - 0.5) * 0.5 + (g - 0.5) * (0.3 + (two - 0.5) * 0.5);
    const stroke = two < 0.25 ? 0 : (1 - smooth(wide, wide * 1.8, Math.abs(f - middle))) * smooth(0.1, 0.2, g) * (1 - smooth(0.42 + two * 0.3, 0.54 + two * 0.3, g)) * gather;
    return wash * (1 - 0.42 * stroke);
  };
}
