// The room's evening sky, painted once while the zone is built: nothing in it moves (its pages/city/day.ts, `behind`, and src/look/light/hills.ts). Banks of cloud, the last light along
// the skyline, three rows of towers and a spire, two rows of hills, and 250 m down the lights of a low city on both banks of a river. Its dice and its noise are the room's own, bit for
// bit, so that every tower stands where it stands there. shaders/sky.ts only looks the way up in these pictures.
import { pixels } from '@engine2/sdk';
import type { Texture } from 'three';
import { HOUR } from '../shaders/common.ts';

/** The pictures go once round, `wide` texels, and `tall` texels up from the height `from` to `to` (as angles). The one along the skyline is the sharpest: a texel is .8 mrad, a dot of the room's picture .75.
 * Below it lie the lamps of the low city, 3 mrad and more across, and above it nothing but clouds. Each is painted `OVER` texels farther than the shader reads it, so that no edge shows. */
export const BANDS = [
  { wide: 7680, tall: 720, from: -.26, to: .35 }, { wide: 3840, tall: 720, from: -Math.PI / 2, to: -.26 }, { wide: 960, tall: 240, from: .35, to: Math.PI / 2 },
] as const;
export const OVER = 3;
/** light c is kept as c / (its largest part + KNEE): lamps ten times as bright as white keep their hue, and dark air its steps */
export const KNEE = 1.5;
/** The clouds of the highest band take up a fraction of what a picture can hold, and the packed file rounds its blocks to a few steps of 255, which showed as squares in the sky. So it is stretched: kept is (what it is - low) / span. */
export const HIGH = { low: [.05, .055, .1], span: [.3, .16, .22] } as const;

/** The city hangs over the lights of the low city that is painted here. From another zone one looks into its cell from outside, and has another sky: so under it lies a floor, and round it from there to the
 * level of the ground four walls that one sees only from within, and all of them show this sky, by the way one looks. In the city itself nothing of them can be seen. `y`: of the floor. `mean`: of what they show (study/mean-low.ts). */
export const DEEP = { y: -249.5, side: 249.98, top: -.4, wide: 62.5, mean: [.1605, .1243, .171] as [number, number, number] };
type V = [number, number, number];
/** a dot of the picture, in the height of a way: the room asks the screen, here it is a picture of 1,080 lines */
const DOT = .0007, { under, skyline, zenith, strip, glow, far: LIT, towards } = HOUR;
const clamp = (x: number, a: number, b: number): number => x < a ? a : x > b ? b : x, fract = (x: number): number => x - Math.floor(x), mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const rise = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function dice(seed: number): number {
  const s = (Math.imul(Math.max(0, Math.trunc(seed)), 747796405) + 2891336453) >>> 0, w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return (((w >>> 22) ^ w) >>> 0) / 4294967296;
}
const turn = (x: number, k: number): number => (x << k) | (x >>> (32 - k));
function edge(x: number, y: number, u: number, v: number): number {
  const s = (0xdeadbeef + 21) | 0; let a = (s + x) | 0, b = (s + y) | 0, c = s;
  c = ((c ^ b) - turn(b, 14)) | 0; a = ((a ^ c) - turn(c, 11)) | 0; b = ((b ^ a) - turn(a, 25)) | 0; c = ((c ^ b) - turn(b, 16)) | 0;
  a = ((a ^ c) - turn(c, 4)) | 0; b = ((b ^ a) - turn(a, 14)) | 0; c = ((c ^ b) - turn(b, 24)) | 0;
  const first = (c & 7) < 4, p = first ? u : v, q = (first ? v : u) * 2; return ((c & 1) ? -p : p) + ((c & 2) ? -q : q);
}
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
  return .6616 * mix(mix(edge(i, j, u, v), edge(i + 1, j, u - 1, v), s), mix(edge(i, j + 1, u, v - 1), edge(i + 1, j + 1, u - 1, v - 1), s), t);
}
/** how high a row of hills stands along (x, z) */
function hills(x: number, z: number, a: number, b: number, wide: number, seed: number): number {
  const at = (w: number, s: number): number => noise(x * w + s, z * w + s), rib = (w: number, s: number): number => 1 - Math.abs(at(w, s)) * 2;
  return a + b * (at(wide, seed) + rib(wide * 4.3, seed + 5) * .3 + rib(wide * 17, seed + 9) * .09 + at(wide * 90, 0) * .045);
}

interface Row { a: number; seed: number; kind: number; top: number; body: number; storey: number; mast: number; deep: number; salt: number }
/** what is the same all the way up a column of the picture */
interface Column { x: number; z: number; rows: Row[]; side: number; ahead: number; far: number; near: number; shine: number }
function column(turned: number): Column {
  const x = Math.cos(turned * 2 * Math.PI), z = Math.sin(turned * 2 * Math.PI), rows: Row[] = [];
  for (const [many, least, more, deep, salt] of [[96, .075, .2, .2, 11], [70, .05, .17, .36, 37], [118, .03, .085, .52, 71]] as const) {
    const a = turned * many + salt * .37, id = Math.floor(a) + many * 2, who = id - Math.floor(id / many) * many, seed = who * 7 + salt * 101, h = dice(seed + 1), kind = dice(seed + 2);
    const top = h * h * more * (rise(.3, .75, dice(Math.floor(who / 5) + salt * 13)) * .75 + .25) + least, off = Math.abs(fract(a) - .5), half = dice(seed + 3) * .2 + .3;
    rows.push({ a, seed, kind, top, deep, salt, body: off < half ? top : (dice(seed + 4) * .6 + .35) * least, storey: off < half * .55 ? kind > .35 ? top * 1.07 + .004 : top : 0, mast: off < .018 && kind > .8 ? top * 1.22 + .01 : 0 });
  }
  return {
    x, z, rows, side: Math.abs(x * .97 + z * .24), ahead: z * .97 - x * .24, far: hills(x, z, .05, .045, 2.6, 4), near: hills(x, z, .012, .034, 1.9, 21), shine: rise(.05, .5, noise(Math.atan(x / Math.max(Math.abs(z), .05)) * 9, 7)),
  };
}

/** the rows of towers and the spire, over the air `c` */
function towers(c: V, { rows, side, ahead }: Column, e: number): void {
  if (e > .36) return; // (the tallest mast ends at .346)
  for (const r of rows) {
    const on = rise(-DOT, DOT, Math.max(r.body, r.storey, r.mast) - e); if (!on) continue;
    const u = r.a * 13, v = e * 210, pane = Math.abs(fract(u) - .5) <= .27 && Math.abs(fract(v) - .5) <= .3 ? 1 : 0, lit = dice(Math.floor(u) + 4000 + Math.floor(v) * 173 + r.salt), cold = fract(lit * 57) >= .9;
    const lamp = lit >= .7 ? (fract(lit * 31) * .8 + .35) * pane * LIT * (.35 + r.deep) : 0, feet = rise(.1, -.01, e) * .6, dim = (1 - r.deep) * (r.kind * .16 + .92) * (1 - pane * .14);
    for (let k = 0; k < 3; k++) {
      const body = mix(under[k]!, skyline[k]!, .45) * dim, haze = mix(under[k]!, skyline[k]!, .6) * (1 - r.deep * .45);
      c[k] = mix(c[k]!, mix(body, haze, feet) + (cold ? [.55, .78, 1] : [1, .56, .26])[k]! * lamp * (1 - feet), on);
    }
  }
  if (ahead < 0 || e > .31) return;
  const at = e < .17 ? .016 : e < .215 ? .011 : e < .245 ? .0065 : .0016 * rise(.31, .25, e), spire = rise(DOT, 0, side - at) * rise(.02, .12, e) * .9; if (!spire) return;
  const bands = (fract(e * 130) >= .45 && e <= .245 ? .3 : 0) + rise(.012, 0, Math.abs(e - .25)) * .8;
  for (let k = 0; k < 3; k++) c[k] = mix(c[k]!, mix(under[k]!, skyline[k]!, .45) * .6 + [1, .72, .42][k]! * bands * LIT, spire);
}

/** the low city 250 m down, and a few homes on the slopes */
function valley(c: V, { x, z, shine }: Column, up: number, flat: number): void {
  const t = 250 / Math.max(-up, .02), away = Math.exp(t / -5200) * rise(.035, .07, -up);
  if (up > -.075 && up < .012) {
    const u = x * 330, v = up * 420, a = dice(Math.floor(u) + 900 + (Math.floor(v) + 900) * 613);
    if (a >= .955) { const s = rise(.34, .1, Math.hypot(fract(u) - a * .4 - .3, fract(v) - fract(a * 97) * .4 - .3)) * rise(.012, 0, up) * rise(-.075, -.05, up) * 1.1 * LIT; c[0] += s; c[1] += s * .6; c[2] += s * .32; }
  }
  if (away <= 0) return;
  const px = x * flat * t, pz = z * flat * t, bank = Math.abs(px + 1050 + noise(pz / 900, 3) * 420), river = rise(135, 118, bank), quarter = clamp(noise(px / 310, pz / 310) * 1.7 + .3, .02, 1);
  const line = (v: number): number => rise(9, 4, Math.abs(fract(v / 74) - .5) * 74), street = Math.max(line(px + pz * .22), line(pz - px * .22)), some = Math.max(quarter * (street * 1.3 + .09), rise(26, 8, Math.abs(bank - 150))) * (1 - river) * .9;
  const cell = 2 ** Math.floor(Math.log2(Math.max(t / 420, 1))) * 10, u = px / cell, v = pz / cell, id = Math.floor(u) + 2000 + (Math.floor(v) + 2000) * 4099, a = dice(id + 1), b = dice(id + 77);
  const low = clamp(-up, .22, 1), r = Math.max(t * .0015 / cell, .07), ex = fract(u) - a * .5 - .25, ez = fract(v) - b * .5 - .25, blur = rise(.6, 1.6, t * .0011 / Math.max(-up, .05) / cell);
  const lamp = 1 - some <= a ? rise(r, r * .3, Math.hypot((ex * x + ez * z) * low, ex * z - ez * x)) : 0, hue = b >= .88 ? [.45, .7, 1] : b >= .72 ? [1, .24, .42] : [1, .62, .3], mean = some * r * r * 1.4 / low, bright = (b * b * 9 + 3.4) * LIT;
  const water = mix(.17, .3, rise(20, 130, bank)), quays = shine * rise(20, 125, bank) * .07 * LIT;
  for (let k = 0; k < 3; k++) c[k] += (mix(hue[k]! * lamp, [.95, .52, .36][k]! * mean, blur) * bright + (skyline[k]! * water + [1, .5, .28][k]! * quays) * river) * away;
}

/** the light that comes along a way: `at` its column, `high` its angle over the horizon */
export function heaven(at: Column, high: number, c: V): V {
  const flat = Math.max(Math.cos(high), 1e-4), y = Math.sin(high), up = clamp(y, 0, 1), to = Math.max(at.x * flat * towards[0] + y * towards[1] + at.z * flat * towards[2], 0), low = Math.exp(up * -3.8);
  let bank = 1; if (up > 0) { const s = flat / (up + .16), x = at.x * s, z = at.z * s; bank = Math.max((noise(x * .55, z * 1.3) + noise(x * 1.7 + 7, z * 3.4 + 7) * .5) * HOUR.cloud * .75 * rise(0, .07, up) + 1, .2); }
  const last = Math.exp(up * -19) * (to * .75 + .25) * bank * rise(-.14, 0, y), sun = (to ** 6 * .55 + to ** 90 * 1.6) * (low * .8 + .2);
  for (let k = 0; k < 3; k++) c[k] = mix(zenith[k]!, skyline[k]!, low) * bank + strip[k]! * last;
  towers(c, at, y / flat);
  const far = rise(at.far + .0014, at.far - .0014, y), near = rise(at.near + .0014, at.near - .0014, y), ground = rise(0, -.09, y), deep = mix(.95, .3, rise(-.05, -.42, y));
  for (let k = 0; k < 3; k++) c[k] = mix(mix(mix(c[k]!, mix(under[k]!, skyline[k]!, .3) * .72, far), under[k]! * .6, near), under[k]! * deep, ground);
  valley(c, at, y, flat);
  for (let k = 0; k < 3; k++) c[k] += glow[k]! * sun;
  return c;
}

/** the way that a texel of a band looks: once round from the east, and up (the first row of a picture is its lowest) */
export const columnAt = (u: number): Column => column(u > .5 ? u - 1 : u);
export const highAt = ({ tall, from, to }: { tall: number; from: number; to: number }, row: number): number => from + (row - OVER) / (tall - 2 * OVER) * (to - from);

const byte = (c: number): number => Math.round((c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055) * 255);
/** One band, or `part` of it as [x, y, width, height]. `each` ways a side go into a texel, since windows and roofs have hard edges. */
export function band(i: number, part?: readonly [number, number, number, number]): { data: Uint8Array; w: number; h: number } {
  const b = BANDS[i]!, [x0, y0, w, h] = part ?? [0, 0, b.wide, b.tall], each = i === 2 ? 1 : 2, data = new Uint8Array(w * h * 4), c: V = [0, 0, 0];
  for (let x = 0; x < w; x++) {
    const across = Array.from({ length: each }, (_, k) => columnAt((x0 + x + (k + .5) / each) / b.wide));
    for (let y = 0; y < h; y++) {
      let r = 0, g = 0, l = 0;
      for (let k = 0; k < each; k++) { const high = clamp(highAt(b, y0 + y + (k + .5) / each), -Math.PI / 2, Math.PI / 2); for (const at of across) { heaven(at, high, c); r += c[0]; g += c[1]; l += c[2]; } }
      const n = each * each, s = 1 / (Math.max(r, g, l) / n + KNEE) / n, o = (y * w + x) * 4;
      [r, g, l].forEach((v, k) => { data[o + k] = byte(i === 2 ? clamp((v * s - HIGH.low[k]!) / HIGH.span[k]!, 0, 1) : v * s); }); data[o + 3] = 255;
    }
  }
  return { data, w, h };
}
/** the three pictures, by the names that shaders/sky.ts has for them */
export function skies(): Record<'line' | 'down' | 'clouds', Texture> {
  const [line, down, high] = BANDS.map((_, i) => { const { data, w, h } = band(i), made = pixels(data, w, h, { name: `sky ${i}` }); made.flipY = false; return made; }) as [Texture, Texture, Texture]; return { line, down, clouds: high };
}
