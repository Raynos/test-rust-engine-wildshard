// The room's pictures, as plain ones: its texture arrays layer by layer, its ground maps, its lamp maps and its cloud cards.
import { SRGBColorSpace, ClampToEdgeWrapping, type Texture } from 'three';
import { pixels as fromTop } from '@engine2/sdk';
import { noFiner } from './smooth.ts';
import { streaks, type Streaks } from './streaks.ts';
import { GU } from './room/gfx/material.ts';
import { FOLIAGE } from './room/gfx/foliage.ts';
import { DECALS } from './room/gfx/decals.ts';
import { gaoTex, lampTex } from './room/gfx/lighting.ts';
import { STORY_U } from './room/world/stories.ts';
import type { buildRoom } from './build-room.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
/** Numbers here start at v 0, as in the room; the SDK takes a picture to start at its top unless told. */
export const pixels: typeof fromTop = (...a) => Object.assign(fromTop(...a), { flipY: false });
interface Raw { data: ArrayLike<number>; width: number; height: number }
/** The numbers behind any of the room's pictures, always with four channels, and never upside down. */
export function raw(t: Texture): Raw {
  const i = t.image as any; let { width, height } = i, data: any = typeof i.data === 'function' ? null : i.data; // (a canvas here has a data() of its own)
  if (!data) {
    const c = i.canvas ?? i; data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; width = c.width; height = c.height;
    // (a picture is stored from the top; three.js turns it over unless told not to)
    if (t.flipY) { const out = new Uint8ClampedArray(data.length), row = width * 4; for (let y = 0; y < height; y++) out.set(data.subarray(y * row, y * row + row), (height - 1 - y) * row); data = out; }
  }
  const n = data.length / (width * height); if (n === 4) return { data, width, height };
  const out = new Uint8Array(width * height * 4); for (let k = 0; k < width * height; k++) { for (let j = 0; j < 4; j++) out[k * 4 + j] = j < n ? data[k * n + j] : j === 3 ? 255 : 0; }
  return { data: out, width, height };
}
/** A canvas forgets the colour of what is see-through, and smaller copies of the picture then darken at every edge. This spreads the nearest colour into it. */
function bleed(d: Uint8Array, w: number, h: number): Uint8Array {
  let clear = false; for (let i = 3; i < d.length && !clear; i += 4) clear = d[i] < 8; if (!clear) return d;
  const steps: { w: number; h: number; c: Float32Array }[] = [{ w, h, c: new Float32Array(w * h * 4) }], base = steps[0].c;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; for (let k = 0; k < 3; k++) base[i + k] = d[i + k] * a; base[i + 3] = a; }
  for (let s = steps[0]; s.w > 1 || s.h > 1; s = steps.at(-1)!) {
    const nw = Math.max(1, s.w >> 1), nh = Math.max(1, s.h >> 1), c = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let j = 0; j < 4; j++) { const q = Math.min(s.h - 1, y * 2 + (j >> 1)) * s.w + Math.min(s.w - 1, x * 2 + (j & 1)); for (let k = 0; k < 4; k++) c[(y * nw + x) * 4 + k] += s.c[q * 4 + k] / 4; }
    steps.push({ w: nw, h: nh, c });
  }
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] >= 8) continue; const x = i % w, y = Math.floor(i / w);
    for (const s of steps) { const q = (Math.min(s.h - 1, Math.floor(y * s.h / h)) * s.w + Math.min(s.w - 1, Math.floor(x * s.w / w))) * 4, a = s.c[q + 3]; if (a > .02) { for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.min(255, s.c[q + k] / a); break; } }
  }
  return d;
}
const repeating = (d: Uint8Array, w: number, h: number, name: string, srgb: boolean): Texture => { const s = noFiner(d, w, h); return pixels(s.d, s.w, s.h, { name, srgb }); };
export function plainPicture(t: Texture, name: string): Texture {
  const { data, width, height } = raw(t);
  if (t.wrapS !== ClampToEdgeWrapping) return repeating(bleed(Uint8Array.from(data), width, height), width, height, name, t.colorSpace === SRGBColorSpace);
  return pixels(bleed(Uint8Array.from(data), width, height), width, height, { name, srgb: t.colorSpace === SRGBColorSpace, wrap: t.wrapS === ClampToEdgeWrapping ? 'clamp' : 'repeat' });
}
const NAMES = ['flat', 'metal', 'planks', 'crate', 'concrete', 'cobble', 'brick', 'roof', 'stripe', 'canvas', 'rock', 'grass', 'dirt', 'plate', 'grate', 'bark', 'gravel', 'tile', 'rubber', 'leaves', 'paver', 'plaster', 'crate2', 'panel', 'sand', 'litter', 'redbrick', 'timber', 'brass', 'freestone', 'straw', 'endgrain', 'yard'];

export interface Maps { base(layer: number): Texture; detail(layer: number): Texture; world: Record<string, Texture>; lamps: Record<string, Texture>; streaks: Record<string, Streaks>; leafSheet: Texture; decalSheet: Texture; white: Texture }

export function pictures(room: Room): Maps {
  const made = new Map<string, Texture>(), S = room.tex.size, of = (what: 'albedo' | 'normal', layer: number): Texture => {
    const key = `${what} ${layer}`; let t = made.get(key);
    if (!t) { const d = room.tex[what].image.data as Uint8Array, n = S * S * 4; made.set(key, (t = repeating(d.slice(layer * n, (layer + 1) * n), S, S, `${NAMES[layer]}${what === 'normal' ? ' relief' : ''}`, what === 'albedo'))); }
    return t;
  };
  const clamp = (r: Raw, name: string, srgb = false): Texture => pixels(Uint8Array.from(r.data), r.width, r.height, { name, srgb, wrap: 'clamp' });
  // Wheel lines in red, green and blue; the shade under what stands on the ground in alpha.
  const track = raw(STORY_U.uTrack.value), shade = raw(gaoTex), both = new Uint8Array(shade.width * shade.height * 4), k = shade.width / track.width;
  for (let y = 0; y < shade.height; y++) for (let x = 0; x < shade.width; x++) {
    const o = (y * shade.width + x) * 4, u = Math.min(track.width - 1.001, Math.max(0, (x + .5) / k - .5)), v = Math.min(track.height - 1.001, Math.max(0, (y + .5) / k - .5)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = (j * track.width + i) * 4, W = track.width * 4;
    for (let c = 0; c < 3; c++) both[o + c] = Math.round((track.data[a + c] * (1 - s) + track.data[a + 4 + c] * s) * (1 - t) + (track.data[a + W + c] * (1 - s) + track.data[a + W + 4 + c] * s) * t);
    both[o + 3] = shade.data[o];
  }
  const t = room.terrain as any, ground = raw(t.colorMap), painted = Uint8Array.from(ground.data);
  yards(painted, ground.width, raw(GU.uNoise.value as Texture), t.colorMap.colorSpace === SRGBColorSpace);
  const L = lampTex.image.data as Uint8Array, R = lampTex.image.width, lamp = (layer: number): Texture => {
    const d = new Uint8Array(R * R * 8), n = R * R * 4; d.set(L.subarray(layer * n, (layer + 1) * n)); d.set(L.subarray((layer + 3) * n, (layer + 4) * n), n);
    if (!L.subarray(layer * n, (layer + 1) * n).some((v) => v > 0)) throw new Error(`no lamp shines in the map 'lamps ${layer}': the room's chunks.build() bakes them, so it has to run`);
    return pixels(d, R, R * 2, { name: `lamps ${layer}`, srgb: false, wrap: 'clamp' });
  };
  const lamps = [lamp(0), lamp(1), lamp(2)], halls = streaks(1, room.physics), pit = streaks(2, room.physics);
  return {
    base: (l) => of('albedo', l), detail: (l) => of('normal', l), leafSheet: plainPicture(FOLIAGE.uLeaf.value!, 'leaves on cards'), decalSheet: plainPicture(DECALS.uDecal.value!, 'marks'), white: pixels(new Uint8Array(64).fill(255), 4, 4, { name: 'white' }),
    lamps: { outside: lamps[0], vault: lamps[1], locks: lamps[1], workings: lamps[1], arena: lamps[2] }, streaks: { vault: halls, locks: halls, workings: halls, arena: pit },
    world: {
      noise: plainPicture(GU.uNoise.value as Texture, 'noise'), story: clamp(raw(STORY_U.uStory.value), 'ground stories'), track: clamp({ data: both, width: shade.width, height: shade.height }, 'wheel lines and shade'),
      ground: clamp({ ...ground, data: painted }, 'ground colour', t.colorMap.colorSpace === SRGBColorSpace), splat: clamp(raw(t.splatMap), 'ground kinds'),
      grass: of('albedo', 11), grass_n: of('normal', 11), dirt: of('albedo', 12), dirt_n: of('normal', 12), gravel: of('albedo', 16), gravel_n: of('normal', 16), sand: of('albedo', 24), rock: of('albedo', 10), rock_n: of('normal', 10), litter: of('albedo', 25),
    },
  };
}

/** The worn paint of two yards and of the works' floor, which the room lays over its ground in the shader (world/terrain.ts). */
function yards(c: Uint8Array, size: number, noise: Raw, srgb: boolean): void {
  const N = noise.width, at = (x: number, y: number, ch: number): number => {
    const u = (x - Math.floor(x)) * N - .5, v = (y - Math.floor(y)) * N - .5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, q = (a: number, b: number): number => noise.data[(((b + N) % N) * N + (a + N) % N) * 4 + ch] / 255;
    return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t;
  };
  const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, box = (a: number, b: number, d: number, e: number, v: number): number => step(a, b, v) * (1 - step(d, e, v)), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const lin = (v: number): number => (srgb ? (v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4) : v / 255), out = (v: number): number => { const q = Math.min(1, Math.max(0, v)); return Math.round(255 * (srgb ? (q <= .0031308 ? q * 12.92 : 1.055 * q ** (1 / 2.4) - .055) : q)); };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + .5) / size * 500 - 250, z = (j + .5) / size * 500 - 250, o = (j * size + i) * 4;
    const yr = box(-101, -97, -41, -37, x) * box(-119, -115, -65, -61, z), yc = box(-247, -243, -193, -189, x) * box(-101, -97, -41, -37, z), used = Math.max(yr, yc), works = box(121, 127, 243, 249, x) * (1 - step(73, 79, Math.abs(z)));
    if (used < .001 && works < .001) continue;
    let a = [0, 1, 2].map((k) => lin(c[o + k]));
    if (used > .001) {
      const g1 = at(x * .0125 + .57, z * .0125 + .57, 1), r1 = at(x * .0125 + .57, z * .0125 + .57, 0), b1 = at(x * .0125 + .57, z * .0125 + .57, 2), r2 = at(z * .052 + .21, x * .052 + .21, 0), g2 = at(z * .052 + .21, x * .052 + .21, 1), tone = step(.47, .53, g1 + (r2 - .5) * .3), wander = r1 + (g2 - .5) * .03;
      const path = 1 - step(.012, .026, Math.min(Math.abs(wander - .4), Math.abs(wander - .6))), ring = Math.max(1 - step(4.5, 7.5, Math.hypot(x + 56, z + 70.5)), 1 - step(.8, 2.2, Math.abs(Math.hypot(x + 84, z + 75.5) - 7))) * yr, scuff = Math.max(path * .9, ring * (.6 + .4 * r2));
      const chalk = Math.max(1 - step(2.5, 6.5, Math.hypot(x + 200, z + 50)), 1 - step(2.5, 6.5, Math.hypot(x + 200, z + 76)), 1 - step(3, 8, Math.hypot(x + 225, z + 76))) * yc * step(.3, .75, g2 + b1 * .4) * .42;
      a = a.map((v, k) => mix(v, mix(mix(v * mix([.7, .63, .56][k], [1.1, 1.08, 1.03][k], tone), v * [.5, .43, .37][k], scuff), 1.6, chalk), used));
    }
    if (works > .001) {
      const w1 = at(x * .0085 + .31, z * .0085 + .31, 0), g1 = at(x * .0085 + .31, z * .0085 + .31, 1), r2 = at(z * .034 + .13, x * .034 + .13, 0), g2 = at(z * .034 + .13, x * .034 + .13, 1), l = a[0] * .3 + a[1] * .55 + a[2] * .15, d = Math.abs(w1 - .5 + (g2 - .5) * .015), road = 1 - step(.014, .022, d), rut = 1 - step(.0015, .004, Math.abs(d - .009)), rust = step(.5, .58, g1 + (r2 - .5) * .2) * .85;
      a = a.map((v, k) => mix(v, mix(mix(l * [1.24, 1.17, 1.06][k] + .03, l * [1.18, .66, .44][k], rust), l * [.46, .45, .48][k], road * .88) * (1 - rut * .38 * road), works));
    }
    for (let k = 0; k < 3; k++) c[o + k] = out(a[k]);
  }
}
