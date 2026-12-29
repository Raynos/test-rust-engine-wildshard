// The zone's pictures: what grows and lies where, the bare ground close up, and the snow ranges round the valley.
// They are worked out from the room's own maps and functions, so nothing here is painted by hand.
import type { Texture } from 'three';
import { pixels } from '@engine2/sdk';
import { DAY, paintOf } from '../shaders/common.ts';
import { MAP, STONES } from '../shaders/land.ts';
import { CUTS, HILLS, KNOLLS, RANGE, type Wall } from '../shaders/sky.ts';
import { G } from './room/gfx/globals.ts';
import { baseHeight, farForest, farGully, WATER_Y } from './room/world/layout.ts';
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
  /** River stones, 0 to 1: they lie from .45 on. And bare earth, trodden or driven. */
  gravel: (x: number, z: number) => number;
  dirt: (x: number, z: number) => number;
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
    let c = blend(paintOf(150, 146, 140), paintOf(190, 184, 172), edge(.5, grit)), lit = 0, dark = 0, there = 0;
    for (const [often, few, ox, oz] of [[STONES / 1.25, 0, 0, 0], [STONES / 2.5, .84, .37, .61], [1, .94, .71, .23]]) {
      const u = x * often + ox, v = z * often + oz, a = pebble(u, v), b = pebble(u + sx * .26 / STONE_N, v + sz * .26 / STONE_N), ha = a[0] >= few ? a[1] : 0, hb = b[0] >= few ? b[1] : 0, here = edge(.1, ha);
      let k = blend(paintOf(178, 174, 170), paintOf(230, 224, 212), Math.floor(a[0] * 2.999) * .5);
      if (fract(a[0] * 7.31) > .86) k = blend(k, paintOf(200, 180, 152), .7);
      if (fract(a[0] * 5.37) > .9) k = blend(k, paintOf(122, 120, 128), 1);
      c = blend(c, k, here); there = Math.max(there, here); lit = Math.max(lit, edge(.07, ha - hb) * here); dark = Math.max(dark, edge(.07, hb - ha) * Math.max(here, edge(.1, hb)));
    }
    c = times(c, 1 + lit * .08 - dark * .28);
    // (the fourth: where a stone is, and not the grit between them. The ground doesn't read it; `gravel` in shaders/land.ts does)
    stones.set([screen(c[0]), screen(c[1]), screen(c[2]), byte(there)], (j * T + i) * 4);
  }
  const map = (data: Uint8Array, n: number, name: string, srgb = false, wrap: 'clamp' | 'repeat' = 'clamp'): Texture => asIs(pixels(data, n, n, { srgb, wrap, name }));
  return {
    textures: { meadow: map(grass, N, 'meadow', true), cover: map(cover, N, 'what lies where'), lines: map(line, N, 'roads and shores'), relief: map(lean, S, 'soil relief', false, 'repeat'), stones: map(stones, T, 'river stones', true, 'repeat'), soil, noise: G.uNoiseTex.value!, clouds: G.uCloudTex.value! },
    cover: coverAt, drift: driftAt, gravel: (x, z) => m1(uv(x), uv(z))[1], dirt: (x, z) => m1(uv(x), uv(z))[0], wild: (x, z) => m2(uv(x), uv(z))[0],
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

/** The country beyond the valley, all the way round, as it looks from its middle: colour with its light and haze, and where it is. In three pictures, one for
 *  each of the sky's walls: the ranges, and before them the green hills in two depths. */
export function country(): { ranges: Texture; hills: Texture; knolls: Texture } {
  const noise = reader(G.uNoiseTex.value!, true), eye = RANGE.eye, sun = DAY.sun, to = DAY.towards;
  // Far off it reads the noise averaged to about a pixel's ground, as the room does, or the snow line breaks into specks.
  let away = 0;
  const levels = [noise]; { let t = G.uNoiseTex.value!; for (let k = 1; k < 8; k++) levels.push(reader((t = halved(t)), true)); }
  const n = (x: number, z: number, k: number, c: number, o = 0): number => { const lod = Math.min(6.99, Math.max(0, Math.log2(away / 300 * k * 256))), l = Math.floor(lod), u = x * k + o, v = z * k + o; return mix(levels[l](u, v)[c], levels[l + 1](u, v)[c], lod - l); };
  // The room draws it as square rings of 576 points, which rounds the crags off. The same rings here (its world/terrain.ts).
  const SIDE = 144, LOOP = SIDE * 4, sizes: number[] = [250, 262, 276, 291]; for (let s = 307; s < 9000; s *= s < 700 ? 1.05 : s < 3600 ? 1.036 : 1.13) sizes.push(s);
  const place = (r: number, k: number): [number, number] => { const s = sizes[r], t = (k % SIDE) / SIDE * 2 - 1; return [[t * s, -s], [s, t * s], [-t * s, s], [-s, -t * s]][Math.floor(k / SIDE) % 4] as [number, number]; };
  const at = (r: number, k: number): number => Math.min(sizes.length - 1, Math.max(0, r)) * LOOP + ((k + LOOP) % LOOP);
  /** How far off one kind of land ends and the next begins, by direction (the turn from +x towards +z). */
  type Cut = (turn: number) => number;
  const TURNS = 1024, STEP = 10, height = (x: number, z: number): number => { const base = baseHeight(x, z); return base + farCrag(x, z, base); };
  /** A closed line round the zone between two distances that runs behind the ridges, on ground that a hill hides from the middle: so each hill's face stays on one wall. Where all is in
   *  sight it keeps to the lowest ground, and each metre in or out costs a little. */
  const valleys = ([from, to]: readonly [number, number]): Cut => {
    const n = Math.round((to - from) / STEP) + 1, cost = new Float64Array(TURNS * n), LOOPS = 3, back = new Uint8Array(TURNS * LOOPS * n); let sum = new Float64Array(n);
    for (let t = 0; t < TURNS; t++) for (let i = 0, a = t / TURNS * Math.PI * 2, seen = -1; i < n; i++) { const d = from + i * STEP, y = height(Math.cos(a) * d, Math.sin(a) * d), rise = (y - eye) / d; cost[t * n + i] = Math.max(0, y + 10) * (rise < seen ? .1 : 1); seen = Math.max(seen, rise); }
    // (three times round, and the middle one counts: so its end meets its beginning)
    for (let t = 0; t < TURNS * LOOPS; t++) { const next = new Float64Array(n); for (let i = 0; i < n; i++) { let best = Infinity; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { const c = sum[j] + Math.abs(i - j) * STEP * .1; if (c < best) { best = c; back[t * n + i] = j; } } next[i] = best + cost[t % TURNS * n + i]; } sum = next; }
    const line = new Float64Array(TURNS); let i = sum.indexOf(Math.min(...sum)); for (let t = TURNS * LOOPS - 1; t >= TURNS; t--) { if (t < TURNS * 2) line[t - TURNS] = from + i * STEP; i = back[t * n + i]; }
    return (turn) => { const u = ((turn / Math.PI / 2 % 1) + 1) % 1 * TURNS, k = Math.floor(u); return mix(line[k % TURNS], line[(k + 1) % TURNS], u - k); };
  };
  const own: Cut = () => CUTS.own, everywhere: Cut = () => Infinity, hills = valleys(CUTS.hills), beyond = valleys(CUTS.ranges);
  /** The land's rings. Nearer than `from` it sinks away: what is cut off at its near side goes on downwards as land, not as streaks. */
  const land = (from: Cut | null): Float64Array => {
    const P = new Float64Array(sizes.length * LOOP * 9), low = new Float64Array(sizes.length * LOOP);
    for (let r = 0; r < sizes.length; r++) for (let k = 0; k < LOOP; k++) {
      const [x, z] = place(r, k), base = baseHeight(x, z), top = r < 5 ? base : base + farCrag(x, z, base), cut = from?.(Math.atan2(z, x)), y = cut ? mix(-60, top, smooth(cut * .7, cut, Math.hypot(x, z))) : top;
      P.set([x, top, z, farForest(x, z, top), farGully(x, z)], at(r, k) * 9); low[at(r, k)] = y;
    }
    for (let r = 0; r < sizes.length; r++) for (let k = 0; k < LOOP; k++) {
      const o = at(r, k) * 9, near = [at(r, k + 1), at(r, k - 1), at(r - 1, k), at(r + 1, k)].map((i) => P.subarray(i * 9, i * 9 + 3));
      const [e, w, i, f] = near, a = [e[0] - w[0], e[1] - w[1], e[2] - w[2]], b = [f[0] - i[0], f[1] - i[1], f[2] - i[2]];
      let N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(...N) * (N[1] < 0 ? -1 : 1); N = N.map((v) => v / l);
      const mean = near.reduce((s, q) => s + q[1] / 4, 0), far = near.reduce((s, q) => s + Math.hypot(q[0] - P[o], q[2] - P[o + 2]) / 4, 0);
      P.set([...N, Math.min(1.12, Math.max(.5, .8 + (P[o + 1] - mean) * .045 * 26 / Math.max(far, 1)))], o + 5);
    }
    low.forEach((y, i) => { P[i * 9 + 1] = y; });   // (its slopes and its wood are those of the land as it stands)
    return P;
  };
  const colour = (q: Float64Array, d: number, dir: number[]): C => {
    away = d; const [x, y, z, forest, gully] = q, l = Math.hypot(q[5], q[6], q[7]), N = [q[5] / l, q[6] / l, q[7] / l];
    const big = n(x, z, .0009, 0), mid = n(x, z, .0047, 1), fine = n(x, z, .019, 2), fold = gully - .42;
    let g = blend(paintOf(62, 92, 44), paintOf(100, 124, 58), smooth(.2, .8, big * .45 + mid * .35 + .1 - fold * .5));
    g = blend(g, paintOf(128, 124, 78), smooth(230, 330, y + (mid - .5) * 80));
    g = blend(g, paintOf(146, 138, 82), smooth(.55, .75, n(x, z, .0013, 2, .37) + (big - .5) * .3) * .35 * (1 - smooth(190, 230, y)));
    const wood = smooth(.3, .42, forest + (n(x, z, .0127, 0, .2) - .5) * .4), steep = 1 - N[1];
    // The river runs on for 1.5 km either way: its milky jade and, seen so flat, mostly the sky's foot.
    if (river(q)) return air(blend(times(paintOf(92, 132, 120), DAY.up.map((v, k) => v + sun[k] * to[1])), DAY.horizon, .6), y, d, dir);
    let c = blend(g, paintOf(26, 46, 36), wood);
    const rock = Math.max(smooth(.36, .48, steep + (mid - .5) * .16), smooth(320, 380, y + (big - .5) * 120));
    let r = times(blend(paintOf(84, 78, 72), paintOf(128, 120, 110), smooth(.2, .75, mid * .6 + fine * .4 - fold * .4)), 1 - .14 * smooth(.75, .95, fract((y + x * .08 + z * .05) / 23 + (fine - .5) * .3)));
    r = blend(r, paintOf(122, 102, 78), smooth(.6, .85, big + fine * .3) * .3);
    c = blend(blend(c, paintOf(132, 126, 116), smooth(.24, .34, steep) * (1 - rock) * smooth(260, 320, y) * (1 - wood) * .7), r, rock * (1 - wood * .6));
    const line = 372 + (big - .5) * 110 - gully * 170;
    const snow = Math.max(smooth(-10, 20, y - line + (fine - .5) * 40) * smooth(.4 - gully * .16, .58 - gully * .16, N[1] + (fine - .5) * .2), smooth(90, 140, y - line) * smooth(.34, .5, N[1] + (fine - .5) * .25));
    c = blend(c, blend(paintOf(214, 222, 236), paintOf(240, 243, 248), smooth(.3, .8, 1.02 - gully + (mid - .5) * .2)), snow);
    const key = Math.max(0, N[0] * to[0] + N[1] * to[1] + N[2] * to[2]), up = N[1] * .5 + .5, ao = Math.min(1, Math.max(.45, q[8])) * (1 - wood * .3);
    const lit = c.map((v, k) => v * ((mix(DAY.down[k], DAY.up[k], up) + sun[k] * [.085, .105, .04][k] * (1 - up * .75)) * ao + sun[k] * key * (.5 + .5 * ao))) as C;
    return air(lit, y, d, dir);
  };
  // The room's own air: thin near the eye, thick low down, blue on its way to the horizon's colour.
  const air = (c: C, y: number, d: number, dir: number[]): C => {
    const f = .96 * clamp(1 - Math.exp(-(d * d / (d + 140)) * .0013 * mix(.3, 1, Math.exp(-Math.max((y + eye) / 2 + 10, 0) * .012)))), warm = Math.pow(clamp(dir[0] * to[0] + dir[1] * to[1] + dir[2] * to[2]), 5) * .75;
    return blend(c, blend(times(DAY.fog, blend([.7, .84, 1.02], [1, 1, 1], smooth(0, .8, f))), DAY.fogSun, warm), f);
  };
  const river = (q: Float64Array): boolean => q[2] > 96 && q[2] < 262 && Math.abs(q[0]) < 1500 && q[1] <= WATER_Y;
  return { ranges: painted(RANGE, 512, 'ranges', beyond, everywhere), hills: painted(HILLS, 256, 'hills', hills, beyond), knolls: painted(KNOLLS, 256, 'knolls', own, hills) };
  /** The land from one cut to the next, as a picture for its wall. */
  function painted(wall: Wall, height: number, name: string, from: Cut, until: Cut): Texture {
    const width = 4096, out = new Uint8Array(width * height * 4), P = land(from);
    const q = new Float64Array(9), last = new Float64Array(9), here = new Float64Array(9);
    // Which way column `i` looks (a fraction lies within it), and between which two points of each ring. Texture u is the turn from +x towards +z.
    const way = (i: number): { cx: number; cz: number; k0: number; kf: number } => {
      const a = i / width * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), wide = Math.max(Math.abs(cx), Math.abs(cz)), ux = cx / wide, uz = cz / wide;
      const side = uz <= -1 + 1e-12 ? 0 : ux >= 1 - 1e-12 ? 1 : uz >= 1 - 1e-12 ? 2 : 3, k = side * SIDE + ([ux, uz, -ux, -uz][side] + 1) / 2 * SIDE, k0 = Math.floor(k); return { cx, cz, k0, kf: k - k0 };
    };
    const rowOf = (x: number, y: number, z: number, end: number): number => { const d = Math.hypot(x, z), rise = y - eye; return d >= end ? 0 : (rise / Math.hypot(d, rise) - wall.low) / (wall.high - wall.low) * height; };
    /** How high the skyline stands there, in rows. */
    const skyline = (i: number): number => {
      const { k0, kf } = way(i), end = until(i / width * Math.PI * 2); let top = 0, a = [0, 0, 0];
      for (let r = 0; r < sizes.length; r++) {
        const p0 = at(r, k0) * 9, p1 = at(r, k0 + 1) * 9, b = [0, 1, 2].map((c) => mix(P[p0 + c], P[p1 + c], kf));
        for (let s = r ? 1 : 6; s <= 6; s++) top = Math.max(top, rowOf(mix(a[0], b[0], s / 6), mix(a[1], b[1], s / 6), mix(a[2], b[2], s / 6), end));
        a = b;
      }
      return top;
    };
    // A column is about 3 pixels wide on the screen. So each texel at the ridge says how much of it the ridge covers, or the skyline has steps.
    const FINE = 8;
    let highest = 0;
    for (let i = 0; i < width; i++) {
      const { cx, cz, k0, kf } = way(i + .5), far = until((i + .5) / width * Math.PI * 2);
      let row = 0;
      for (let r = 0; r < sizes.length && row < height; r++) {
        const p0 = at(r, k0) * 9, p1 = at(r, k0 + 1) * 9; for (let c = 0; c < 9; c++) here[c] = mix(P[p0 + c], P[p1 + c], kf);
        const parts = r ? 24 : 1;
        for (let s = 1; s <= parts && row < height; s++) {
          for (let c = 0; c < 9; c++) q[c] = r ? mix(last[c], here[c], s / parts) : here[c];
          if (river(q)) q[1] = WATER_Y;
          const d = Math.hypot(q[0], q[2]), rise = q[1] - eye, sine = rise / Math.hypot(d, rise), top = (sine - wall.low) / (wall.high - wall.low) * height;
          if (top <= row || d >= far) continue;
          const flat = Math.sqrt(1 - sine * sine), c = colour(q, Math.hypot(d, rise), [cx * flat, sine, cz * flat]);
          for (; row < top && row < height; row++) out.set([screen(c[0]), screen(c[1]), screen(c[2]), 255], (row * width + i) * 4);
        }
        last.set(here);
      }
      // Colour goes on above the skyline, so its edge never takes a dark rim.
      const end = Math.max(0, row - 1) * width + i; for (let j = row; j < height; j++) out.set([out[end * 4], out[end * 4 + 1], out[end * 4 + 2], 0], (j * width + i) * 4);
      const tops = Array.from({ length: FINE }, (_, f) => skyline(i + (f + .5) / FINE)), from = Math.max(0, Math.floor(Math.min(...tops))), to = Math.min(height, Math.max(row, Math.ceil(Math.max(...tops))));
      highest = Math.max(highest, to);
      for (let j = from; j < to; j++) out[(j * width + i) * 4 + 3] = Math.round(tops.reduce((s, t) => s + clamp(t - j), 0) / FINE * 255);
    }
    if (highest > height * (wall.top < .97 ? wall.top - .09 : .97)) throw new Error(`the painted ${name} reach row ${highest} of ${height}, where the sky fades them out`);
    return asIs(pixels(out, width, height, { srgb: true, wrap: 'repeat', name }));
  }
}
/** A picture at half its size, each pixel the mean of four. */
function halved(t: Texture): Texture {
  const { data, width: w, height: h } = t.image as { data: Uint8Array; width: number; height: number }, W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let c = 0; c < 4; c++) out[(j * W + i) * 4 + c] = (data[(j * 2 * w + i * 2) * 4 + c] + data[(j * 2 * w + i * 2 + 1) * 4 + c] + data[((j * 2 + 1) * w + i * 2) * 4 + c] + data[((j * 2 + 1) * w + i * 2 + 1) * 4 + c]) / 4;
  return pixels(out, W, H, { srgb: false, wrap: 'repeat', name: 'half' });
}
/** Fills the colour of see-through pixels from the leaves beside them: decoding leaves them black, and black rims every leaf seen small. */
export function bled(t: Texture): Texture {
  const { data, width, height } = t.image as { data: Uint8Array; width: number; height: number }, all = [{ w: width, h: height, c: Float32Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? data[i] / 255 : data[i] * data[i | 3] / 255)) }];
  while (all.at(-1)!.w > 1 && all.at(-1)!.h > 1) {
    const { w, h, c } = all.at(-1)!, W = w >> 1, H = h >> 1, o = new Float32Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let k = 0; k < 4; k++) o[(j * W + i) * 4 + k] = c[(j * 2 * w + i * 2) * 4 + k] + c[(j * 2 * w + i * 2 + 1) * 4 + k] + c[((j * 2 + 1) * w + i * 2) * 4 + k] + c[((j * 2 + 1) * w + i * 2 + 1) * 4 + k];
    all.push({ w: W, h: H, c: o });
  }
  const out = Uint8Array.from(data);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4; if (data[o + 3] >= 128) continue;
    for (let l = 1; l < all.length; l++) { const { w, h, c } = all[l], p = (Math.min(h - 1, y >> l) * w + Math.min(w - 1, x >> l)) * 4; if (c[p + 3] < .5) continue; for (let k = 0; k < 3; k++) out[o + k] = c[p + k] / c[p + 3]; break; }
  }
  const made = t.clone(); made.image = { data: out, width, height } as any; made.name = t.name; return made;
}
/** Row 0 is v 0, as in a DataTexture. Without this the SDK turns a picture over, as three.js does with photographs. */
function asIs(t: Texture): Texture { t.flipY = false; return t; }
