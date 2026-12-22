// The zone's pictures: what grows and lies where, the bare ground close up, and the snow ranges round the valley.
// They are worked out from the room's own maps and functions, so nothing here is painted by hand.
import type { Texture } from 'three';
import { pixels } from '@engine2/sdk';
import { DAY, paintOf } from '../shaders/common.ts';
import { MAP, STONES } from '../shaders/land.ts';
import { RANGE } from '../shaders/sky.ts';
import { G } from './room/gfx/globals.ts';
import { baseHeight, farForest, farGully } from './room/world/layout.ts';
import { groundMaps, STONE_N } from './room/world/ground-paint.ts';
import { farCrag } from './room/world/ranges.ts';

type C = [number, number, number];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const blend = (a: readonly number[], b: readonly number[], t: number): C => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const times = (a: readonly number[], b: readonly number[] | number): C => (typeof b === 'number' ? [a[0] * b, a[1] * b, a[2] * b] : [a[0] * b[0], a[1] * b[1], a[2] * b[2]]);
const luma = (c: readonly number[]): number => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
const edge = (at: number, v: number): number => smooth(at - .09, at + .09, v);
const byte = (v: number): number => Math.round(clamp(v) * 255);
const screen = (v: number): number => byte(v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055);

/** Reads a picture as the graphics card would: four numbers, 0 to 1. */
type Read = (u: number, v: number) => [number, number, number, number];
export function reader(t: Texture, wrap: boolean): Read {
  const { data, width: w, height: h } = t.image as { data: Uint8Array; width: number; height: number }, per = data.length / (w * h);
  const at = (i: number, n: number): number => (wrap ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)));
  return (u, v) => {
    const x = u * w - .5, y = v * h - .5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, out: [number, number, number, number] = [0, 0, 0, 0];
    const p = (at(j, h) * w + at(i, w)) * per, q = (at(j, h) * w + at(i + 1, w)) * per, r = (at(j + 1, h) * w + at(i, w)) * per, s = (at(j + 1, h) * w + at(i + 1, w)) * per;
    for (let k = 0; k < per; k++) out[k] = (mix(mix(data[p + k], data[q + k], a), mix(data[r + k], data[s + k], a), b)) / 255;
    return out;
  };
}

/** The colour of living grass, before light. n: 0 its dark, 1 its light (gfx/globals.ts grassColor). */
const GREENS = {
  meadow: [paintOf(66, 126, 44), paintOf(118, 164, 56)], tall: [paintOf(112, 138, 50), paintOf(178, 172, 70)], alpine: [paintOf(66, 142, 84), paintOf(120, 178, 92)],
  turf: [paintOf(128, 140, 66), paintOf(172, 166, 88)], floor: [paintOf(38, 74, 44), paintOf(60, 98, 52)], lush: [paintOf(52, 128, 52), paintOf(92, 168, 60)],
} as const, DRIFT = paintOf(96, 160, 74);
function grassColour(m2: readonly number[], m3: readonly number[], n: number): C {
  const g = (k: keyof typeof GREENS): C => blend(GREENS[k][0], GREENS[k][1], n);
  let c = blend(g('meadow'), DRIFT, smooth(.35, .75, m3[1]) * .55);
  c = blend(c, g('alpine'), m3[0] * .85); c = blend(c, g('lush'), m2[3] * .7); c = blend(c, g('turf'), m3[2] * .8);
  return blend(blend(c, g('tall'), m2[0]), g('floor'), m2[2] * .85);
}

export interface Meadow {
  textures: Record<'meadow' | 'cover' | 'lines' | 'soil' | 'relief' | 'stones' | 'noise' | 'clouds', Texture>;
  /** Blades: how thick, how tall (m), and their colour before light. */
  cover: (x: number, z: number) => number;
  tall: (x: number, z: number) => number;
  blade: (x: number, z: number) => C;
  /** Flowers: how thick a drift is here, and which of the six kinds it is. */
  drift: (x: number, z: number) => [thick: number, kind: number];
  /** Tall grass, 0 to 1. */
  wild: (x: number, z: number) => number;
}
const fract = (v: number): number => v - Math.floor(v);
const hash = (x: number, y: number): number => {
  let a = fract(x * .1031), b = fract(y * .1031), c = fract(x * .1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d;
  return fract((a + b) * c);
};

export function meadow(): Meadow {
  const noise = reader(G.uNoiseTex.value!, true), m1 = reader(G.uMask1.value!, false), m2 = reader(G.uMask2.value!, false), m3 = reader(G.uMask3.value!, false);
  const uv = (v: number): number => v / MAP + .5;
  const swath = (x: number, z: number): C => blend([.72, .8, .78], [1.16, 1.14, 1], smooth(.28, .72, noise(x * .0042 + .31, z * .0042 + .31)[1]));

  // ---- the ground's maps, 1,024 pixels over the room's 620 m ----
  const N = 1024, grass = new Uint8Array(N * N * 4), cover = new Uint8Array(N * N * 4), line = new Uint8Array(N * N * 4), roads = reader(groundMaps.road!, false);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + .5) / N, v = (j + .5) / N, x = (u - .5) * MAP, z = (v - .5) * MAP, a = m2(u, v), b = m3(u, v), o = (j * N + i) * 4, e = noise(x * .06, z * .06)[1] - .5;
    const blotch = noise(x * .013, z * .013)[0], broken = (noise(x * .021, z * .021)[0] - .5) * .6 + (blotch - .5) * .5;
    // Seen from close by its kinds meet at edges, from afar in washes: halfway between, for both.
    const q2 = [mix(edge(.5, a[0] + e * .3), smooth(.15, .85, a[0] + broken) * .7, .6), 0, .6 * edge(.3, a[2] + e * .2), edge(.5, a[3] + e * .3)];
    const q3 = [edge(.5, b[0] + e * .3), edge(.55, b[1] + e * .1), mix(edge(.5, b[2] + e * .3), smooth(.15, .85, b[2] + broken) * .75, .6), 0];
    let c = grassColour(q2, q3, mix(.22, .78, smooth(.3, .7, blotch)));
    const [thick, kind] = driftAt(x, z);
    c = blend(times(c, swath(x, z)), FLOWERS[kind], thick * .16);
    grass.set([screen(c[0]), screen(c[1]), screen(c[2]), byte(q2[3])], o);
    const w = m1(u, v), r = roads(u, v);
    cover.set(w.map(byte), o); line.set([byte(r[0]), byte(r[1]), byte(r[2]), byte(q2[2] / .6)], o);
  }
  function driftAt(x: number, z: number): [number, number] {
    const w = noise(x * .021 + .3, z * .021 + .3), qx = x / 11 + (w[0] - .5) * 1.3, qz = z / 11 + (w[1] - .5) * 1.3, cx = Math.floor(qx), cz = Math.floor(qz);
    const r = Math.hypot(fract(qx) - .5 - (hash(cx, cz) - .5) * .4, fract(qz) - .5 - (hash(cx + 7.1, cz + 7.1) - .5) * .4);
    const k = hash(cx + 3.3, cz + 3.3) > .3 ? 1 - smooth(.14, .48, r + (noise(x * .19, z * .19)[2] - .5) * .2) : 0, here = coverAt(x, z), sp = hash(cx + 11.7, cz + 11.7);
    return [here > .45 ? clamp((.35 + m2(uv(x), uv(z))[1]) * k) : 0, sp < .24 ? 0 : sp < .44 ? 1 : sp < .62 ? 2 : sp < .72 ? 3 : sp < .86 ? 4 : 5];
  }
  function coverAt(x: number, z: number): number {
    const c = m3(uv(x), uv(z))[3], n = noise(x * .085, z * .085)[0] * .6 + noise(x * .27 + .37, z * .27 + .37)[1] * .4;
    return c + (n - .5) * 1.5 * (1 - Math.abs(c * 2 - 1));
  }

  // ---- bare ground close up: how the soil leans, and the river's stones with this sun on them ----
  const soil = groundMaps.soil!, S = soil.image.width, sd = soil.image.data as Uint8Array, nd = G.uNoiseTex.value!.image as { data: Uint8Array; width: number }, lean = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const h = (a: number, b: number): number => sd[((b % S) * S + (a % S)) * 4 + 1] / 255, k = .06 / (4.5 / S), n = nd.data[((j % nd.width) * nd.width + (i % nd.width)) * 4];
    lean.set([byte(.5 + .5 * (h(i + 1, j) - h(i, j)) * k), byte(.5 + .5 * (h(i, j + 1) - h(i, j)) * k), n, 255], (j * S + i) * 4);
  }
  const T = 1024, pebble = reader(G.uStoneTex.value!, true), stones = new Uint8Array(T * T * 4), len = Math.hypot(DAY.towards[0], DAY.towards[2]), sx = DAY.towards[0] / len, sz = DAY.towards[2] / len;
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const x = (i + .5) / T, z = (j + .5) / T, grit = noise(x * 2, z * 2)[1];
    let c = blend(paintOf(150, 146, 140), paintOf(190, 184, 172), edge(.5, grit)), lit = 0, dark = 0;
    for (const [often, few, ox, oz] of [[STONES / 1.25, 0, 0, 0], [STONES / 2.5, .84, .37, .61], [1, .94, .71, .23]]) {
      const u = x * often + ox, v = z * often + oz, a = pebble(u, v), b = pebble(u + sx * .26 / STONE_N, v + sz * .26 / STONE_N), ha = a[0] >= few ? a[1] : 0, hb = b[0] >= few ? b[1] : 0, here = edge(.1, ha);
      let k = blend(paintOf(178, 174, 170), paintOf(230, 224, 212), Math.floor(a[0] * 2.999) * .5);
      if (fract(a[0] * 7.31) > .86) k = blend(k, paintOf(200, 180, 152), .7);
      if (fract(a[0] * 5.37) > .9) k = blend(k, paintOf(122, 120, 128), 1);
      c = blend(c, k, here); lit = Math.max(lit, edge(.07, ha - hb) * here); dark = Math.max(dark, edge(.07, hb - ha) * Math.max(here, edge(.1, hb)));
    }
    c = times(c, 1 + lit * .08 - dark * .28);
    stones.set([screen(c[0]), screen(c[1]), screen(c[2]), 255], (j * T + i) * 4);
  }
  const map = (data: Uint8Array, n: number, name: string, srgb = false, wrap: 'clamp' | 'repeat' = 'clamp'): Texture => asIs(pixels(data, n, n, { srgb, wrap, name }));
  return {
    textures: { meadow: map(grass, N, 'meadow', true), cover: map(cover, N, 'what lies where'), lines: map(line, N, 'roads and shores'), relief: map(lean, S, 'soil relief', false, 'repeat'), stones: map(stones, T, 'river stones', true, 'repeat'), soil, noise: G.uNoiseTex.value!, clouds: G.uCloudTex.value! },
    cover: coverAt, drift: driftAt, wild: (x, z) => m2(uv(x), uv(z))[0],
    tall: (x, z) => {
      const a = m2(uv(x), uv(z)), b = m3(uv(x), uv(z)), tall = a[0];
      let h = mix(.42, 1.2, tall) * mix(1, .72, b[0]) * mix(1, .6, b[2]) * mix(1, .55, a[2]) * mix(1, 1.25, a[3] * (1 - tall));
      h *= mix(.3, 1, smooth(.3, .94, coverAt(x, z))) * mix(.55, 1.45, smooth(.2, .8, noise(x * .29 + .53, z * .29 + .53)[2])) * mix(.5, 1, smooth(.34, .54, noise(x * .047 + .19, z * .047 + .19)[1]));
      return h;
    },
    blade: (x, z) => {
      const c = grassColour(m2(uv(x), uv(z)), m3(uv(x), uv(z)), noise(x * .013, z * .013)[0] * .55 + noise(x * .06, z * .06)[1] * .45), l = luma(c);
      return times(blend(c, [l, l, l], .18), .86);
    },
  };
}
/** Buttercup, cranesbill, aster, poppy, gentian, lousewort. */
export const FLOWERS: readonly C[] = [paintOf(236, 190, 36), paintOf(128, 92, 196), paintOf(236, 232, 222), paintOf(206, 54, 40), paintOf(78, 116, 214), paintOf(204, 108, 164)];

/** The country beyond 700 m, all the way round, as it looks from the middle of the valley: colour with its light and haze, and where it is. */
export function ranges(width = 2048, height = 256): Texture {
  const out = new Uint8Array(width * height * 4), noise = reader(G.uNoiseTex.value!, true), eye = [0, 20, 0], sun = DAY.sun, to = DAY.towards;
  const n = (x: number, z: number, k: number, c: number, o = 0): number => noise(x * k + o, z * k + o)[c], land = (x: number, z: number): number => { const y = baseHeight(x, z); return y + farCrag(x, z, y); };
  const colour = (x: number, y: number, z: number, d: number, dir: number[]): C => {
    const s = 6 + d * .006, nx = land(x - s, z) - land(x + s, z), nz = land(x, z - s) - land(x, z + s), l = Math.hypot(nx, 2 * s, nz), N = [nx / l, 2 * s / l, nz / l];
    const big = n(x, z, .0009, 0), mid = n(x, z, .0047, 1), fine = n(x, z, .019, 2), gully = farGully(x, z), fold = gully - .42;
    let g = blend(paintOf(62, 92, 44), paintOf(100, 124, 58), smooth(.2, .8, big * .45 + mid * .35 + .1 - fold * .5));
    g = blend(g, paintOf(128, 124, 78), smooth(230, 330, y + (mid - .5) * 80));
    const wood = smooth(.3, .42, farForest(x, z, y) + (n(x, z, .0127, 0, .2) - .5) * .4), steep = 1 - N[1];
    let c = blend(g, paintOf(26, 46, 36), wood);
    const rock = Math.max(smooth(.36, .48, steep + (mid - .5) * .16), smooth(320, 380, y + (big - .5) * 120));
    let r = times(blend(paintOf(84, 78, 72), paintOf(128, 120, 110), smooth(.2, .75, mid * .6 + fine * .4 - fold * .4)), 1 - .14 * smooth(.75, .95, fract((y + x * .08 + z * .05) / 23 + (fine - .5) * .3)));
    r = blend(r, paintOf(122, 102, 78), smooth(.6, .85, big + fine * .3) * .3);
    c = blend(blend(c, paintOf(132, 126, 116), smooth(.24, .34, steep) * (1 - rock) * smooth(260, 320, y) * (1 - wood) * .7), r, rock * (1 - wood * .6));
    const line = 372 + (big - .5) * 110 - gully * 170;
    const snow = Math.max(smooth(-10, 20, y - line + (fine - .5) * 40) * smooth(.4 - gully * .16, .58 - gully * .16, N[1] + (fine - .5) * .2), smooth(90, 140, y - line) * smooth(.34, .5, N[1] + (fine - .5) * .25));
    c = blend(c, blend(paintOf(214, 222, 236), paintOf(240, 243, 248), smooth(.3, .8, 1.02 - gully + (mid - .5) * .2)), snow);
    const key = Math.max(0, N[0] * to[0] + N[1] * to[1] + N[2] * to[2]), up = N[1] * .5 + .5, ao = 1 - wood * .3;
    const lit = c.map((v, k) => v * ((mix(DAY.down[k], DAY.up[k], up) + sun[k] * [.085, .105, .04][k] * (1 - up * .75)) * ao + sun[k] * key * (.5 + .5 * ao)));
    // The room's own air: thin near the eye, thick low down, blue on its way to the horizon's colour.
    const f = .96 * clamp(1 - Math.exp(-(d * d / (d + 140)) * .0013 * mix(.3, 1, Math.exp(-Math.max((y + eye[1]) / 2 + 10, 0) * .012)))), warm = Math.pow(clamp(dir[0] * to[0] + dir[1] * to[1] + dir[2] * to[2]), 5) * .75;
    const air = blend(times(DAY.fog, blend([.7, .84, 1.02], [1, 1, 1], smooth(0, .8, f))), DAY.fogSun, warm);
    return blend(lit, air, f);
  };
  for (let i = 0; i < width; i++) {
    // Texture u is the turn from +x towards +z.
    const a = (i + .5) / width * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
    let row = 0;
    for (let d = 700; d < 9000 && row < height; d *= 1.012) {
      const x = cx * d, z = cz * d, y = land(x, z), rise = y - eye[1], sine = rise / Math.hypot(d, rise), top = (sine - RANGE.low) / (RANGE.high - RANGE.low) * height;
      if (top <= row) continue;
      const flat = Math.sqrt(1 - sine * sine), c = colour(x, y, z, Math.hypot(d, rise), [cx * flat, sine, cz * flat]);
      for (; row < top && row < height; row++) out.set([screen(c[0]), screen(c[1]), screen(c[2]), 255], (row * width + i) * 4);
    }
    // Colour goes on above the skyline, so its edge never takes a dark rim.
    const last = Math.max(0, row - 1); for (let j = row; j < height; j++) out.set([...out.slice((last * width + i) * 4, (last * width + i) * 4 + 3), 0], (j * width + i) * 4);
  }
  return asIs(pixels(out, width, height, { srgb: true, wrap: 'repeat', name: 'ranges' }));
}
/** Row 0 is v 0, as in a DataTexture. Without this the SDK turns a picture over, as three.js does with photographs. */
function asIs(t: Texture): Texture { t.flipY = false; return t; }
