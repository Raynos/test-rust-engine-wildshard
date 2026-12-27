// The camel's colours at one place of its resting body. Signal Dunes has no picture of it: its shader works each pixel
// out from where that lies (its src/render/creatures/beastKit.ts and tackFinish.ts). These are the same sums, as they
// are from a few metres, where the threads of the cloth have run together.
import { clamp, mix, smooth } from '../src/hero-cloth.ts';

/** The room's picture of noise, four numbers for each pixel. */
export interface Noise { data: Uint8Array; size: number }
/** Metal and roughness of what the room calls coat, leather, weave, brass, glass, rug and carpet. */
export const FINISH: readonly (readonly [metal: number, roughness: number])[] = [[0, 0.94], [0, 0.6], [0, 0.88], [0.55, 0.42], [0, 0.12], [0, 0.9], [0, 0.9]];

type Three = [number, number, number];
const NAVY: Three = [0.014, 0.042, 0.084], FLAX: Three = [0.589, 0.34, 0.123], RUST: Three = [0.381, 0.067, 0.027], PALE: Three = [0.934, 0.798, 0.489], SAND: Three = [0.6, 0.44, 0.27];
/** A pixel of the picture, as a part of the rug's width. */
const WIDTH = 0.004;
/** So much of the finest cracks and pores is left at this distance. */
const CLOSE = 0.5;

/** Writes to `c`, which holds the corner's own colour. `made`: a row of FINISH. `m`: how far across and along the rug it is. */
export function camelPaint({ data, size }: Noise) {
  const at = (u: number, v: number): [number, number, number, number] => {
    const x = u * size - 0.5, y = v * size - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, w = (n: number): number => ((n % size) + size) % size;
    const four = [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]] as const;
    return [0, 1, 2, 3].map((k) => four.reduce((sum, [p, q, part]) => sum + (data[(w(q) * size + w(p)) * 4 + k]! / 255) * part, 0)) as [number, number, number, number];
  };
  return (c: number[], made: number, m: readonly number[], x: number, y: number, z: number): void => {
    const D = 1.85, AMOUNT = 0.174, leather = made === 1, brass = made === 3, wool = made === 2 || made === 5 || made === 6;
    const A = at((x * 0.31 + z * 0.23) * D, (y * 0.31 + z * 0.23) * D), B = at((x + z * 0.8) * D, (y - z * 0.6) * D), C = at((x - z) * D * 4.3, (y + x * 0.3) * D * 4.3);
    const lie = [x + y * 0.8 - z * 0.6, z * 0.8 + y * 0.6] as const, G = at(lie[0] * 31, lie[1] * 2.6), H = at(lie[0] * 74 + 0.37, lie[1] * 6.5 + 0.37);
    const times = (k: number): void => { for (let i = 0; i < 3; i++) c[i]! *= k; }, to = (t: Three, part: number): void => { for (let i = 0; i < 3; i++) c[i] = mix(c[i]!, t[i]!, part); };
    times(1 - AMOUNT + AMOUNT * 2 * (0.45 * A[0] + 0.35 * B[1] + 0.2 * C[2]));
    // Dust on the legs.
    to(SAND, (1 - smooth(0, 0.45, y)) * (0.35 + 0.5 * B[0]) * 0.55);

    const nap = (G[0] - 0.5) * 0.82 + (H[1] - 0.5) * 0.47, creases = smooth(0.48, 0.61, B[3] * 0.67 + C[1] * 0.33), ragged = 0.14 * nap + 0.23 * (C[1] - 0.51), pit = smooth(0.55, 0.72, B[1] * 0.47 + C[1] * 0.38 + H[3] * 0.15), rub = clamp(1.17 - B[3] * 0.73 - pit * 0.71, 0, 1);
    const grain = at((z - 0.746 * x) * 34 + C[0] * 0.23, (y + 0.49 * x + 0.238 * z) * 49 + C[3] * 0.23), worn = smooth(0.32, 0.74, B[0] * 0.55 + C[2] * 0.32 + G[1] * 0.13), split = (1 - smooth(0.012, 0.083, Math.abs(grain[3] * 0.6 + grain[1] * 0.4 - 0.49))) * CLOSE, pore = (grain[2] - 0.47) * CLOSE, fold = smooth(0.36, 0.68, C[1] * 0.62 + B[2] * 0.38), lint = pore * 0.82 + nap * 0.63 + (C[3] - 0.49) * 0.68;
    if (brass) [0.26, 0.52, 0.46].forEach((k, i) => { c[i]! *= mix(k, 1, rub); });
    if (made === 0) times(1 + ragged * 0.59 + 0.28 * (creases - 0.5) + 0.18 * nap);
    if (leather) { times(1 + 0.23 * (fold - 0.5) + 0.51 * (worn - 0.62) + 0.36 * pore - 0.21 * pit - 0.117 * split); to([0.53, 0.304, 0.148], worn * (0.029 + 0.073 * split)); }
    if (wool) times(1 + lint * 0.48 - 0.11 * pit);

    if (made === 5) {
      // The blanket: paired diamonds, a dark band along the middle with a zigzag, and a woven border.
      const u = m[0]! + 0.0019 * nap, v = m[1]! + 0.0027 * (C[0] - 0.5), seam = Math.min(u, 1 - u, v * 0.88), f = (n: number): number => n - Math.floor(n), soft = WIDTH * 3.2, diamond = Math.abs(f(7 * u) - 0.5) + Math.abs(f(4.4 * (v - 0.082)) - 0.5);
      const cross = smooth(0.34 - soft, 0.34 + soft, diamond) - smooth(0.435 - soft, 0.435 + soft, diamond), stud = 1 - smooth(0.082 - soft, 0.142 + soft, diamond);
      times(1 - 0.49 * 0.34 * (0.5 + 0.5 * Math.cos(39 * v)));
      to(FLAX, 0.76 * (cross + stud));
      to(NAVY, 0.7 * (1 - smooth(0.16 - soft, 0.31 + soft, diamond)) * (1 - stud));
      to(NAVY, 0.78 * (1 - smooth(0.048 - WIDTH, 0.048 + WIDTH, Math.abs(v - 0.451))));
      to(FLAX, 0.87 * (1 - smooth(0.004, 0.011 + WIDTH, Math.abs(Math.abs(v - 0.451) + Math.abs(f(u * 18) - 0.5) * 0.087 - 0.037))));
      const line = Math.min(1, 1 - smooth(0.004 - WIDTH * 0.4, 0.007 + WIDTH, Math.abs(seam - 0.064)) + 1 - smooth(0.004, 0.009 + WIDTH, Math.abs(seam - 0.022))), tick = f(89 * (u + v)) >= 0.5 ? 1 : 0, border = 1 - smooth(0.083 - WIDTH, 0.083 + WIDTH, seam);
      to([0, 1, 2].map((i) => mix(NAVY[i]!, mix(FLAX[i]!, PALE[i]!, tick), line)) as Three, border);
      to(RUST, 1 - smooth(0.006, 0.011 + WIDTH, Math.abs(seam - 0.044)));
      // Dark under the saddle and behind the bags.
      const tuck = smooth(0.51, 0.825, v) * (1 - smooth(0.21, 0.42, Math.abs(u - 0.51))), hangs = 1 - smooth(0.01, 0.17, Math.hypot(Math.max(Math.abs(z - 0.342) - 0.17, 0), Math.max(Math.abs(y - 1.453) - 0.19, 0)));
      times(clamp(0.91 + lint * 0.39 + 0.31 * (worn - 0.5) - 0.16 * pit, 0.32, 1.55) * (1 - 0.49 * tuck) * (1 - 0.39 * hangs));
    } else if (made === 6) {
      // The rolled blanket has its bands across.
      const t = Math.abs(x);
      to(NAVY, 0.95 * (1 - smooth(0.021, 0.032, Math.abs(t - 0.143))));
      to(FLAX, 0.74 * Math.min(1, 2 - smooth(0.004, 0.007, Math.abs(Math.abs(t - 0.143) - 0.041)) - smooth(0.003, 0.006, Math.abs(t - 0.079))));
      times(clamp(0.93 + lint * 0.36 - 0.1 * split, 0.45, 1.34));
    }
    if (made === 0) times(1 - 0.53 * (1 - smooth(0.018, 0.19, y)));
  };
}
