// Ren Tao's picture. The game has none of his clothes: its shader mixes them from a colour a corner, a weave, folds and wear (src/hero/materials.ts
// there), and his hat from two rows of split bamboo (src/faces/hat.ts). The same sums run here, once for each dot of a picture.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferAttribute, BufferGeometry } from 'three';
import { readWebp } from '@engine2/sdk/hero-kit';
import { clamp, mix, noise, smooth, Tile } from '@engine2/sdk/hero-cloth';
import { unpacker } from '../tools/unpack.ts';

export type Three = readonly [number, number, number];
interface Sheet { image: { data: Uint8Array; width: number; height: number } }
export interface PaintRoom { detailTextures(size: number): Sheet; brocade(): Sheet; HAT: { radius: number; rise: number } }

//                 cloth wool leather straw metal skin eye hair sole glow face polish shell silk, as MAT there
const T = {
  layer: [0, 1, 2, 3, 4, 5, 7, 6, 7, 7, 5, 7, 7, 0], tiles: [26, 11, 9, 11.5, 14, 20, 1, 15, 10, 1, 20, 1, 17, 64], colV: [0.16, 0.24, 0.3, 0.55, 0.12, 0.05, 0, 0.35, 0.12, 0, 0.05, 0, 0.14, 0.05],
  cavity: [0.3, 0.55, 0.5, 0.6, 0.2, 0.12, 0, 0.5, 0.3, 0, 0.12, 0, 0.2, 0.16], fold: [1, 0.55, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8],
  rough: [0.86, 0.96, 0.52, 0.72, 0.3, 0.57, 0.19, 0.66, 0.85, 0.4, 0.535, 0.13, 0.5, 0.43],
} as const;
export const CLOTH = 0, WOOL = 1, METAL = 4, SKIN = 5;
export const finishOf = (mat: number): Three => [mat === METAL ? 0.68 : 0, T.rough[mat] ?? 0.8, 0];

/** The darkest that cloth is, as the share of light it sends back. The game's floor is 0.04. There a glow round the player and the wet street lift his coat off
 *  the walls; here nothing does, and in the lanes he would be a hole in the picture. */
const FLOOR = 0.062;
/** How much a fold's shade is painted in: the game bends the light with it, and here is no relief. */
const FOLDS = 0.42;
/** Gold thread, and the red of the coat's binding. */
const GOLD: Three = [0.77, 0.439, 0.143], BINDING: Three = [0.24, 0.041, 0.021];
/** His hat's bamboo is nearly black there, and wet. Dry, and seen from behind before dark walls, it needs its colour. */
const CANE = 2.6;
/** What he wears under the coat. */
const COLLAR: Three = [0.035, 0.04, 0.055];
const three = (f: (k: 0 | 1 | 2) => number): Three => [f(0), f(1), f(2)], fract = (v: number): number => v - Math.floor(v), light = (c: Three): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** What the sums ask of a place: the corners' numbers, mixed. */
export interface Place { at: Three; colour: Three; open: number; mat: number; uv: readonly [number, number]; seam: readonly [number, number]; /** embroidered cloth: where on its panel, and whether that is the outer side */ panel?: readonly [number, number]; outer?: number }

export async function painters(room: PaintRoom, folder: string, name: string, look: { dirt: number; sun: number }): Promise<{
  worn(p: Place, wide: number): Three; face(p: Place, wide: number): Three; hat(at: Three, kind: number): Three; locks: Tile;
}> {
  const fine = room.detailTextures(256).image, one = 256 * 256 * 4, layers = Array.from({ length: 8 }, (_, i) => new Tile(fine.data.subarray(i * one, (i + 1) * one), 256));
  const silk = room.brocade().image, SKIN_WIDE = 1024, unpack = await unpacker(folder), heads = join(folder, 'src/faces/heads'), skin = new Tile(unpack(join(heads, name, 'color.ktx2'), SKIN_WIDE), SKIN_WIDE, true);
  /** The map of threads, between its dots. */
  const thread = (u: number, v: number): number[] => {
    const x = clamp(u) * (silk.width - 1), y = clamp(v) * (silk.height - 1), X = Math.floor(x), Y = Math.floor(y), out = [0, 0, 0, 0];
    for (const [i, j, w] of [[X, Y, (1 - x + X) * (1 - y + Y)], [X + 1, Y, (x - X) * (1 - y + Y)], [X, Y + 1, (1 - x + X) * (y - Y)], [X + 1, Y + 1, (x - X) * (y - Y)]] as const) if (w > 0) for (let k = 0; k < 4; k++) out[k]! += silk.data[(j * silk.width + i) * 4 + k]! / 255 * w;
    return out;
  };
  const swell = (n: number): number => smooth(-0.55, 0.55, n);

  const worn = ({ at: [x, y, z], colour, open, mat, uv, seam, panel, outer = 1 }: Place, wide: number): Three => {
    const fold = T.fold[mat]!, tiles = T.tiles[mat]!, d = layers[T.layer[mat]!]!.at(uv[0] * tiles, uv[1] * tiles, wide * tiles), isCloth = mat <= WOOL || mat === 13;
    const hang = swell(noise(x * 19, y * 3, z * 19)) * 0.7 + swell(noise(x * 39.9 + 7.1, y * 6.3 + 3.3, z * 39.9 + 1.7)) * 0.3;
    const wear = clamp((smooth(0.75, 0.3, y) * (noise(x * 17, y * 9, z * 17) * 0.5 + 0.6) + hang * 0.18) * Math.min(1, fold));
    let base = colour;
    if (panel) {
      const scarf = mat === WOOL, b = thread(scarf ? panel[0] * 0.127 + 0.864 : panel[0] * 0.838 + 0.005, panel[1]), right = scarf ? 1 : outer, rib = (1 - b[1]! * 0.61) * (b[3]! * 0.77 + 0.63);
      base = three((k) => mix(mix(base[k] * rib, BINDING[k], b[2]!) * (right * 0.45 + 0.55), GOLD[k], b[0]! * right));
    }
    if (isCloth) { const k = Math.min(2, Math.max(1, FLOOR / Math.max(1e-4, light(base)))); base = three((c) => base[c] * k); }
    if (!panel && seam[0] > 5.8) { const b = thread((seam[0] - 6) * 0.127 + 0.864, fract(seam[1])), k = (1 - b[1]! * 0.64) * (b[3]! * 0.79 + 0.64); base = three((c) => mix(base[c] * k, [0.71, 0.331, 0.093][c]!, b[0]!)); }
    // The stitches along a seam.
    if (!panel && mat !== SKIN) { const edge = Math.abs(Math.abs(seam[0] - 2.8) - 0.8), ink = smooth(0.05, 0.02, edge) * smooth(0.45, 0.23, Math.abs(fract(seam[1]) - 0.5)); base = three((c) => mix(base[c], base[c] * 1.6 + [0.09, 0.07, 0.044][c]!, ink)); }
    if (mat === SKIN) {
      const patch = noise(x * 46, y * 46, z * 46), mottle = noise(x * 210, y * 210, z * 210), v = (patch * 0.6 * 0.25 + mottle * 0.4) * 0.75;
      base = three((c) => base[c] * ([1.015, 0.997, 0.99][c]! + [0.075, -0.024, -0.047][c]! * v));
      if (seam[0] < -0.75) { const bed = (seam[1] - 0.338) * 3.96, nail = smooth(1.07, 0.78, (seam[0] + 3) * 2.86 + bed * bed); base = three((c) => mix(base[c], base[c] * [1.07, 1.05, 1.14][c]! + [0.038, 0.013, 0.015][c]!, nail)); }
    }
    base = three((c) => mix(base[c], base[c] * 1.25 + [0.016, 0.014, 0.011][c]!, wear * 0.55));
    const k = (1 + (hang - 0.5) * FOLDS * fold) * ((d[3] - 0.5) * 2 * T.colV[mat]! + 1) * mix(1, Math.min(1, d[2] * 0.9 + 0.25), T.cavity[mat]!) * (open * 0.6 + 0.4);
    return three((c) => base[c] * k);
  };

  /** The painted skin with what the game lays over it: blood, dirt and sun. */
  const face = ({ at, open, uv }: Place, wide: number): Three => {
    const [x, y, z] = three((k) => at[k] * 1000), n = (k: number, by = 0): number => noise(x * k + by, y * k + by, z * k + by), c = skin.at(uv[0], uv[1], wide / 0.4), blotch = smooth(-0.3, 0.6, n(0.055) * 0.6 + n(0.16) * 0.4);
    const grime = smooth(0.05, 0.75, noise(x * 0.05 + 9, y * 0.032 + 9, z * 0.05 + 9) * 0.55 + n(0.21) * 0.3 + (1 - open) * 0.8) * look.dirt * 0.62;
    // (below the scarf, where his head's own neck ends: what he wears under the coat. In the game that is in the dark there)
    if (y < -118 && z < -30) return COLLAR;
    return three((k) => c[k]! * mix(1, [1.05, 0.965, 0.95][k]!, blotch) * mix(1, [0.6, 0.49, 0.4][k]!, grime) * mix(1, [0.97, 0.9, 0.74][k]!, look.sun) * mix(0.45, 1, Math.max(open, 0.08) ** 1.15));
  };

  const { radius, rise } = room.HAT, flat = Math.hypot(1, rise / radius), HOOP = 0.15, HALF = 0.0036;
  /** Split bamboo in two families, one over the other, on a dark lining; the raw edge where a piece was cut out; and the bound rim. */
  const hat = ([x, y, z]: Three, kind: number): Three => {
    const r = Math.max(0.004, Math.hypot(x, z)), a = Math.atan2(x, z), grain = noise(x * 1300, y * 1300, z * 1300);
    if (kind > 2.5) { const k = noise(a * 7, y * 800, r * 800) * 0.5 + 0.5; return three((c) => mix([0.02, 0.013, 0.009][c]!, [0.066, 0.042, 0.025][c]!, k) * mix(1, 0.75, fract(kind)) * CANE); }
    if (kind > 1.5) return three((c) => [0.17, 0.098, 0.046][c]! * (grain * 0.6 + 0.7));
    if (kind > 0.5) return [0.026, 0.019, 0.014];
    const down = r * flat + noise(x * 22, y * 22, z * 22) * 0.0014, outer = down >= HOOP ? 1 : 0, touch = outer ? HOOP * 0.93 : 0.052, many = (outer ? 46 : 22) / (2 * Math.PI);
    const reach = Math.sqrt(Math.max(1e-6, down * down - touch * touch)), lean = Math.atan2(reach, touch) * flat, first = (a + lean) * many, second = (a - lean) * many, fat = clamp((many * flat * HALF) / reach, 0, 0.42);
    const strip = (u: number, other: number, family: number): number => {
      const own = noise(Math.floor(u) * 5.3, outer * 9, family), gone = noise(Math.floor(u) * 3.1, other * 0.33, family + 20), w = Math.min(0.46, fat * (own * 0.55 + 1 + noise(Math.floor(u) * 7, other * 2.6, family) * 0.14));
      return smooth(w, w * 0.84, Math.abs(fract(u) - 0.5 - noise(Math.floor(u) * 2.3, other * 0.5, family + 5) * (1 - fat) * 0.34)) * smooth(0.6, 0.54, gone);
    };
    const A = strip(first, second, 1), B = strip(second, first, 2), over = (((Math.floor(first) + Math.floor(second)) % 2) + 2) % 2, up = Math.max(over >= 0.5 ? 1 : 0, 1 - B) * A, under = (1 - up) * B;
    const hoop = clamp(smooth(0.0042, 0.0032, Math.abs(down - HOOP)) + smooth(0.066, 0.064, down)), strips = clamp(up + under + hoop), one1 = noise((Math.floor(first) * up + Math.floor(second) * under) * 3.7, up * 5, 1) * 0.5 + 0.5;
    const fibre = noise(first * 26, second * 0.9, 3) * up + noise(second * 26, first * 0.9, 8) * under, edge = smooth(0, 0.1, Math.abs(fract(second) - 0.5) - fat) * up + smooth(0, 0.1, Math.abs(fract(first) - 0.5) - fat) * under;
    const cane = clamp(one1 * 0.8 + fibre * 0.35), lining = noise(x * 60, y * 60, z * 60) * 0.6 + 1;
    return three((c) => mix([0.0125, 0.0115, 0.0125][c]! * lining, mix([0.02, 0.013, 0.009][c]!, [0.072, 0.047, 0.029][c]!, cane), strips) * mix(0.45, 1, strips * (edge * 0.4 + 0.6)) * CANE);
  };
  return { worn, face, hat, locks: new Tile(readWebp(join(heads, 'locks.webp')).data, 1024) };
}

// ---- his eyes, which the game cuts out of a ball of their own

/** The parts of a finished head's file that are asked for here. Millimetres. */
export interface HeadFile { eyes: [Three, Three]; radius: number; lids: [number, number, number][][]; skin: Three; moves: string[] }
export const headFile = (folder: string, name: string): HeadFile => JSON.parse(readFileSync(join(folder, 'src/faces/heads', name, 'head.json'), 'utf8')) as HeadFile;
/** Rings round where the eye looks, and only what lies between the lids. In metres, from between the eyes. */
export function eyeOf({ eyes, radius, lids }: HeadFile, side: 0 | 1, iris: Three, ring: Three): { place: Three[]; normal: Three[]; colour: Three[]; index: number[] } {
  const R = radius / 1000, c = three((k) => eyes[side][k] / 1000), edge = Math.asin(0.0059 / R), [up, low] = (side ? lids.slice(0, 2) : lids.slice(2)) as unknown as [Three[], Three[]];
  const lid = (line: Three[], x: number): number => { const l = [...line].sort((a, b) => a[0] - b[0]), X = (x + c[0]) * 1000, i = Math.max(1, Math.min(l.length - 1, l.findIndex((q) => q[0] >= X) < 0 ? l.length - 1 : l.findIndex((q) => q[0] >= X))), a = l[i - 1]!, b = l[i]!; return mix(a[1], b[1], clamp((X - a[0]) / (b[0] - a[0] || 1))) / 1000 - c[1]; };
  const rings = [0, 0.2, 0.4, 0.44, 0.6, 0.75, 0.88, 0.96, 1.08, 1.3, 1.6, 2, 2.4, 2.8], N = 20, place: Three[] = [], normal: Three[] = [], colour: Three[] = [], index: number[] = [];
  for (const k of rings) for (let j = 0; j < N; j++) {
    const a = k * edge, b = (j / N) * Math.PI * 2, d: Three = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], x = d[0] * R, y = d[1] * R, white: Three = [0.4, 0.365, 0.34], bright = k < 0.9 ? 1.1 : 0.4;
    const base: Three = k < 0.42 ? [0.001, 0.001, 0.001] : k < 1 ? three((n) => mix(ring[n], iris[n], k < 0.9 ? 0.75 : 0.15) * bright) : white, shade = (smooth(0, 0.0052, lid(up, x) - y) * 0.8 + 0.2) * (smooth(-0.0006, 0.0018, y - lid(low, x)) * 0.4 + 0.6);
    place.push(three((n) => d[n] * R + c[n])); normal.push(d); colour.push(three((n) => base[n] * shade));
  }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < N; j++) { const [p, q, r, s] = [i * N + j, i * N + ((j + 1) % N), (i + 1) * N + j, (i + 1) * N + ((j + 1) % N)] as const; if (i) index.push(p, r, q); index.push(q, r, s); }
  // A little more than what shows, for the eye turns.
  const shows = (v: number): boolean => { const x = place[v]![0] - c[0], y = place[v]![1] - c[1]; return y < lid(up, x) + 0.005 && y > lid(low, x) - 0.005; };
  return { place, normal, colour, index: index.filter((_, i) => [0, 1, 2].some((k) => shows(index[i - (i % 3) + k]!))) };
}

export const attribute = (g: BufferGeometry, name: string): BufferAttribute => { const a = g.getAttribute(name); if (!a) throw new Error(`Ren Tao's shape has no ${name}`); return a as BufferAttribute; };
