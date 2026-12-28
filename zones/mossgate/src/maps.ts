// The ground's pictures, worked out once from the room's own maps with the arithmetic of its ground shader (world/terrainMesh.ts),
// and what the grass and flower fields ask of a place (render/grass.ts).
import { exact, pixels } from '@engine2/sdk';
import type { Texture } from 'three';
import { rgb } from '../shaders/common.ts';
import { G } from './room/render/globals.ts';
import { CELL, GRID_N, type Heights } from './room/world/heights.ts';

export type C = [number, number, number];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const blend = (a: readonly number[], b: readonly number[], t: number): C => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const times = (a: readonly number[], b: readonly number[] | number): C => (typeof b === 'number' ? [a[0] * b, a[1] * b, a[2] * b] : [a[0] * b[0], a[1] * b[1], a[2] * b[2]]);
const byte = (v: number): number => Math.round(clamp(v) * 255);
export const screen = (v: number): number => byte(v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
const linear = (v: number): number => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const fract = (v: number): number => v - Math.floor(v);

/** Reads a picture as the graphics card would. `light`: its colours are stored for a screen. */
export type Read = (u: number, v: number) => number[];
export function reader(t: Texture, wrap: boolean, light = false): Read {
  const { data, width: w, height: h } = t.image as { data: Uint8Array; width: number; height: number }, per = data.length / (w * h);
  const table = Float32Array.from({ length: 256 }, (_, i) => (light ? linear(i / 255) : i / 255));
  const at = (i: number, n: number): number => (wrap ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)));
  return (u, v) => {
    const x = u * w - .5, y = v * h - .5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, out = [0, 0, 0, 0];
    const p = (at(j, h) * w + at(i, w)) * per, q = (at(j, h) * w + at(i + 1, w)) * per, r = (at(j + 1, h) * w + at(i, w)) * per, s = (at(j + 1, h) * w + at(i + 1, w)) * per;
    for (let k = 0; k < per; k++) { const l = k < 3 ? table : null, f = (o: number): number => (l ? l[data[o + k]] : data[o + k] / 255); out[k] = mix(mix(f(p), f(q), a), mix(f(r), f(s), a), b); }
    return out;
  };
}
/** Row 0 is v 0, as in a DataTexture. Without this the SDK turns a picture over, as three.js does with photographs. */
export function asIs(t: Texture): Texture { t.flipY = false; return t; }

export interface Land {
  textures: Record<'turf' | 'far' | 'lay' | 'low' | 'earth' | 'noise' | 'marks' | 'lean' | 'hue' | 'veins', Texture>;
  /** How likely a blade is to stand here, how lush the turf is, and the colour it takes from the ground. */
  grass: (x: number, z: number) => { keep: number; lush: number; /** Where it stands in tussocks. */ clump: number; colour: C };
  /** Meadow flowers: how likely each of the three kinds is, how big they stand, and the colour of each. */
  flowers: (x: number, z: number) => { keep: number; big: number; kinds: [number, number, number]; petals: [C, C, C] };
}
const PETALS = [0xffffff, 0xffd93b, 0xf58fc0, 0xf2452e, 0xffe055, 0x6f9bf5, 0xb884e8, 0xf4f1e6, 0xffc93d, 0x6a7cf0, 0xf2f6ff, 0xd86fc0].map(rgb);

/** How steep the land's walls are, 0 to 1, on `n` x `n` places: only what is steep itself and has steep land for metres round it. A grassy bank of one or two
 *  triangles is no wall. It fades within a metre, so stone and turf never meet along a triangle's edge. */
export function wallsOf(H: Heights, n: number): Float32Array {
  const HALF = CELL * (GRID_N - 1) / 2, N = n * 2, wide = HALF * 2 / N, own = new Float32Array(N * N), out = new Float32Array(n * n), h = (i: number, j: number): number => H.h(i * CELL - HALF, j * CELL - HALF);
  const lean = (a: number, b: number): number => 1 - 1 / Math.hypot(1, a / CELL, b / CELL), two = new Float32Array((GRID_N - 1) ** 2 * 2);
  for (let j = 0, k = 0; j < GRID_N - 1; j++) for (let i = 0; i < GRID_N - 1; i++) { const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1); two[k++] = lean(b - a, c - a); two[k++] = lean(d - c, d - b); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * wide / CELL, z = (j + .5) * wide / CELL, a = Math.min(GRID_N - 2, Math.floor(x)), b = Math.min(GRID_N - 2, Math.floor(z)); own[j * N + i] = two[(b * (GRID_N - 1) + a) * 2 + (x - a + z - b < 1 ? 0 : 1)]; }
  /** The mean over `r` places to every side, the nearer the heavier. */
  const mean = (from: Float32Array, r: number): Float32Array => [1, N].reduce((src, step) => {
    const to = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i, at = step === 1 ? i : j; let s = 0, w = 0; for (let k = Math.max(-r, -at); k <= Math.min(r, N - 1 - at); k++) { const f = r + 1 - Math.abs(k); s += f * src[o + k * step]; w += f; } to[o] = s / w; } return to;
  }, from);
  const near = mean(own, 2), round = mean(own, 10), wall = (o: number): number => near[o] * smooth(.28, .38, near[o]) * smooth(.25, .35, round[o]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * N + i) * 2; out[j * n + i] = (wall(o) + wall(o + 1) + wall(o + N) + wall(o + N + 1)) / 4; }
  return out;
}

/** `mask`: the ground shader's own (road and wheel wear, mud, flowers, leaf litter). */
export function landMaps(H: Heights, uniforms: Record<string, { value: any }>, plantMask: Texture): Land {
  const noiseTex = G.uNoiseTex.value as Texture, N = reader(noiseTex, true), biomeAt = reader(uniforms.uBiomeTex.value, false, true), maskAt = reader(uniforms.uMaskTex.value, false), earthAt = reader(uniforms.uEarthTex.value, false, true);
  const marshAt = reader(uniforms.uMarshTex.value, false), copse = reader(G.uCopseTex.value as Texture, false), n = (x: number, z: number, c: number): number => N(x, z)[c], up = { x: 0, y: 1, z: 0 };

  const place = (x: number, z: number) => {
    const u = x / 500 + .5, v = z / 500 + .5, biome = biomeAt(u, v), m = maskAt(u, v), y = H.h(x, z); H.normal(x, z, up);
    const rx = x + y * .58, rz = z + y * .81, n1 = n(x * .011, z * .011, 0), n2 = n(x * .063, z * .063, 1), n3 = n(x * .41, z * .41, 2), hx = .8 * x + .6 * z, hz = -.6 * x + .8 * z;
    return { u, v, biome, wear: clamp((m[0] - .75) * 4), road: Math.min(m[0] / .75, 1), mud: m[1], bloom: m[2], roots: m[3], slope: 1 - up.y, n1, n2, n3, r3: n(rx * .063, rz * .063, 1), hx, hz, wash: n(hx * .009, hz * .021, 1) };
  };
  type Place = ReturnType<typeof place>;
  const under = (p: Place): C => {
    const pv = smooth(.44, .56, p.n2 * .75 + p.n1 * .45 - .08); let g = times(p.biome, mix(.84, 1.1, pv));
    return blend(g, times(g, [1.16, 1.1, .74]), smooth(.58, .74, p.n1) * .55);
  };
  /** The turf's colour as the room paints it for an eye `d` metres off. */
  const turf = (x: number, z: number, p: Place, d: number): C => {
    let g = under(p); const by = (tone: readonly number[], t: number): void => { if (t > 0) g = blend(g, times(g, tone), t); };
    const hue = n(x * .023, z * .023, 1), steep = smooth(.1, .26, p.slope);
    by(blend([.78, .9, .84], [.92, .98, .9], smooth(.4, .6, p.r3)), steep * .8);
    g = times(g, [.8, .8, .5]); by([1.16, 1.06, .66], smooth(.55, .78, hue) * .6); by([.8, .96, 1.02], (1 - smooth(.22, .45, hue)) * .55);
    const sw = n((.8 * x + .6 * z) * .055, (-.6 * x + .8 * z) * .19, 0); by([1.32, 1.12, .58], smooth(.58, .7, sw) * .55); by([.72, .8, .62], (1 - smooth(.3, .42, sw)) * .5);
    const clump = smooth(.36, .7, n(x * .047, z * .047, 2) * .62 + n(x * .19, z * .19, 0) * .5);
    by(blend([.84, .92, .86], [.52, .7, .64], clump), mix(.85, .42, smooth(16, 40, d))); g = times(g, blend([.5, .62, .58], [1, 1, 1], smooth(12, 42, d)));
    const far = smooth(42, 105, d), fx = .47 * x - .88 * z, fz = .88 * x + .47 * z, fs = n(fx * .013, fz * .034, 1), pinch = .085 * (1 - smooth(.34, .56, n(fx * .037 + .71, fz * .011 + .71, 0)));
    by([1.3, 1.14, .62], smooth(.55, .59, fs - pinch) * .42 * far); by([.7, .82, .72], (1 - smooth(.39, .43, fs + pinch)) * .46 * far);
    const bloom = smooth(.5, .62, n(x * .0085 + .2, z * .0085 + .2, 0) + p.bloom * .35), dab = n(fx * .06 + .3, fz * .15 + .3, 2);
    g = blend(g, fract(hue * 9) >= .5 ? [.93, .47, .62] : [1, .8, .2], smooth(.6, .66, dab) * bloom * .55 * smooth(22, 60, d) * (1 - smooth(.2, .34, p.slope)));
    // Broad colour masses, then leaf mould under the trees and far flower heads.
    g = blend(g, times(p.biome, blend([.72, .84, .63], [1.52, 1.24, .68], smooth(.37, .66, p.wash))), .28 + smooth(24, 97, d) * .43);
    const cover = p.roots * (1 - p.road) * (1 - p.mud);
    if (cover > .02) g = blend(g, blend([.073, .065, .034], [.147, .133, .059], p.n3), cover * smooth(.2, .65, p.n2 * .62 + p.n3 * .38) * .57);
    const colony = smooth(.49, .79, p.bloom * .64 + .35 * p.n2 + .2 * p.n3 + .07 * p.n1), petals = blend(blend([.89, .73, .27], [.94, .92, .75], p.wash >= .48 ? 1 : 0), [.59, .38, .67], smooth(.55, .68, p.n1));
    // (heads the size of a hand, a tenth of the ground: from far off they are a tone over the turf)
    return blend(g, petals, .09 * colony * smooth(8, 28, d) * (1 - .6 * smooth(94, 160, d)) * (1 - smooth(.18, .33, p.slope)) * .89);
  };

  const S = 1024, make = (): Uint8Array => new Uint8Array(S * S * 4), near = make(), off = make(), lay = make(), low = make(), soil = make(), walls = wallsOf(H, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = ((i + .5) / S - .5) * 500, z = ((j + .5) / S - .5) * 500, o = (j * S + i) * 4, p = place(x, z), a = turf(x, z, p, 9), b = turf(x, z, p, 130), e = earthAt(p.u, p.v), c = copse(p.u, p.v), w = marshAt(p.u, p.v);
    near.set([screen(a[0]), screen(a[1]), screen(a[2]), 255], o); off.set([screen(b[0]), screen(b[1]), screen(b[2]), 255], o); soil.set([screen(e[0]), screen(e[1]), screen(e[2]), byte(walls[j * S + i])], o);
    lay.set([byte(p.road), byte(p.mud), byte(c[0]), byte(c[1])], o); low.set([byte(p.wash), byte(w[0]), byte(w[1]), byte(p.n1)], o);
  }
  const map = (data: Uint8Array, name: string, srgb: boolean, s = S): Texture => asIs(pixels(data, s, s, { srgb, wrap: 'clamp', name }));
  /** Two maps hold nothing finer than a couple of metres, so a metre a pixel is enough for them. */
  const half = (data: Uint8Array): Uint8Array => { const h = S / 2, small = new Uint8Array(h * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) for (let c = 0; c < 4; c++) { const o = (j * 2 * S + i * 2) * 4 + c; small[(j * h + i) * 4 + c] = (data[o] + data[o + 4] + data[o + S * 4] + data[o + S * 4 + 4] + 2) >> 2; } return small; };
  // The noise's four channels have nothing to do with each other, more than a block of 4 x 4 texels can hold: flat squares showed on the dam. Twice as large,
  // a block covers half as much of the ground. Every other texel is the old one and those between are the mean, so it looks the same, a quarter of a texel aside: the shaders take that off again (`NOISE_ASIDE`).
  const small = noiseTex.image as { data: Uint8Array; width: number; height: number }, wide = small.width * 2, tall = small.height * 2, fine = new Uint8Array(wide * tall * 4), raw = reader(noiseTex, true);
  for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) raw((i / 2 + .5) / small.width, (j / 2 + .5) / small.height).forEach((v, c) => (fine[(j * wide + i) * 4 + c] = Math.round(v * 255)));
  // A crack in stone runs where the first channel is within .018 of one half. In a packed picture whole blocks of 4 x 4 are off by more, and the cracks went round them in squares. So it is kept as numbers.
  const veins = new Uint8Array(small.width * small.height * 4), per = small.data.length / (small.width * small.height);
  for (let i = 0; i < small.width * small.height; i++) veins.fill(small.data[i * per]!, i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4);
  // Where the ground's shader strews fallen leaves and flower heads: the room's own masks, a metre a pixel. And how much of a road's colour is its country's, and where wheels have worn it: the ground's shader paints the road from them.
  const marks = new Uint8Array(S * S); for (let j = 0; j < S / 2; j++) for (let i = 0; i < S / 2; i++) { const m = maskAt((i + .5) / (S / 2), (j + .5) / (S / 2)); marks.set([byte(m[3]), byte(m[2]), byte(earthAt((i + .5) / (S / 2), (j + .5) / (S / 2))[3]), byte((m[0] - .75) * 4)], (j * S / 2 + i) * 4); }
  // What stands in a field knows its place, but not how the ground lies there: which way it faces (x and z of its normal), and the country's own colour, which a flower's stalk has.
  const lean = make().slice(0, S * S), hue = make().slice(0, S * S / 4);
  for (let j = 0; j < S / 2; j++) for (let i = 0; i < S / 2; i++) { H.normal(((i + .5) / (S / 2) - .5) * 500, ((j + .5) / (S / 2) - .5) * 500, up); lean.set([byte(up.x * .5 + .5), byte(up.z * .5 + .5), 0, 255], (j * S / 2 + i) * 4); }
  for (let j = 0; j < S / 4; j++) for (let i = 0; i < S / 4; i++) { const b = biomeAt((i + .5) / (S / 4), (j + .5) / (S / 4)); hue.set([screen(b[0]), screen(b[1]), screen(b[2]), 255], (j * S / 4 + i) * 4); }
  const plants = reader(plantMask, false);
  const stands = (x: number, z: number): number => { if (Math.max(Math.abs(x), Math.abs(z)) > 249) return 0; for (const [a, b] of [[0, 0], [2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]]) if (H.isHole(x + a, z + b)) return 0; return 1; };
  return {
    textures: { turf: map(near, 'turf near', true), far: map(half(off), 'turf far off', true, S / 2), lay: map(lay, 'what lies where', false), low: map(half(low), 'the lie of the land', false, S / 2), earth: map(soil, 'road earth', true), noise: asIs(pixels(fine, wide, tall, { srgb: false, wrap: 'repeat', name: 'noise' })), marks: map(marks, 'leaves, flower heads and wheels', false, S / 2), veins: exact(asIs(pixels(veins, small.width, small.height, { srgb: false, wrap: 'repeat', name: 'veins' }))), lean: map(lean, 'which way the ground faces', false, S / 2), hue: map(hue, 'colour of the country', true, S / 4) },
    grass: (x, z) => {
      const p = place(x, z), m = plants(p.u, p.v), k = stands(x, z) * (1 - smooth(.25, .6, m[0])) * (1 - smooth(.3, .7, m[1])) * smooth(.6, .72, 1 - p.slope);
      const g = times(p.biome, mix(.84, 1.1, smooth(.44, .56, p.n2 * .75 + p.n1 * .45 - .08)));
      return { keep: k * Math.min(1, p.biome[3] * 1.15), lush: p.biome[3], clump: smooth(.36, .7, n(x * .047, z * .047, 2) * .62 + n(x * .19, z * .19, 0) * .5), colour: blend(g, times(g, [1.12, 1.1, .8]), smooth(.58, .74, p.n1) * .55) };
    },
    flowers: (x, z) => {
      const p = place(x, z), b = p.biome, m = plants(p.u, p.v), k = stands(x, z) * (1 - smooth(.2, .5, m[0])) * (1 - smooth(.3, .7, m[1])) * smooth(.76, .84, 1 - p.slope);
      const verge = smooth(.015, .12, m[0]) * (1 - smooth(.18, .39, m[0])), heart = smooth(.47, .67, n(x * .021, z * .021, 1) + verge * .14);
      // Which kind grows where runs in stands across a 68 m square that repeats (render/grass.ts, plantOffsets).
      const a = (x + 34) / 68 * Math.PI * 2, c = (z + 34) / 68 * Math.PI * 2, stand = Math.sin(3 * a + Math.sin(c)) + Math.cos(4 * c - 2 * a), spike = clamp((-.58 - stand + .8) / 1.6), umbel = clamp((stand + .8 - .7) / 1.6);
      const row = b[1] < .33 ? 3 : b[3] < .85 ? 2 : b[0] / Math.max(b[1], .01) > .6 ? 1 : 0;
      return { keep: k * clamp((m[2] * .66 + heart * 1.32 + verge * .86) * b[3]), big: heart, kinds: [clamp(1 - spike - umbel), umbel, spike], petals: [PETALS[row * 3], PETALS[row * 3 + 1], PETALS[row * 3 + 2]] };
    },
  };
}
