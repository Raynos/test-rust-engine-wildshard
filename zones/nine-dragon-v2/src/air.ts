// The light of the whole city, worked out beforehand (tools/light.ts), as the pictures that the shaders here ask.
import type { City } from './room.ts';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { exact, image, pixels, placed, whole } from '@engine2/sdk';
import type { Texture } from 'three';
import told from '../assets/light.json' with { type: 'json' };
import lying from '../assets/lying.json' with { type: 'json' };
import { BRICK, CELLS, LAMPS, MIDDLE, SHEET } from '../shaders/common.ts';
import { fits, FORM } from './cells.ts';
import { bricks as bricksOf } from './order.ts';

/** The baked files are not in the repository, only their sums (assets/light.json): tools/light.ts makes them */
const baked = (file: string): Uint8Array => {
  const at = new URL(`../assets/${file}`, import.meta.url); if (!existsSync(at)) throw new Error(`assets/${file} is missing: it isn't in the repository. tools/light.ts makes it, or take it from where the baked light is kept`);
  const f = readFileSync(at); if (createHash('sha256').update(f).digest('hex') !== (told.sums as Record<string, string>)[file]) throw new Error(`assets/${file} is another one than assets/light.json tells of: take both from one run of tools/light.ts`);
  return f;
};
const numbers = (file: string): Texture => { baked(`${file}.png`); const t = exact(image(`assets/${file}.png`, { srgb: false, wrap: 'clamp' })); t.flipY = false; return t; };
const squares = (file: string, wide: number, name: string): Texture => { const flat = new Uint8Array(brotliDecompressSync(baked(`${file}.br`))), n = flat.length / 4, d = new Uint8Array(n * 4); for (let o = 0; o < n; o++) for (let c = 0; c < 4; c++) d[o * 4 + c] = flat[c * n + o]!; const t = pixels(d, wide, d.length / 4 / wide, { srgb: false, wrap: 'clamp', name }); t.flipY = false; return t; };

const WIDE = BRICK.wide * 32;

/** what every surface that asks for light needs beside its own pictures: the plain city's */
export function light({ light: { cells, n } }: Pick<City, 'light'>): { air: Texture } {
  // (the room's file has six pictures one after the other, each x first, then y: red, green, blue and the open sky are the first four)
  const { n: N, across } = CELLS, W = N * across, H = N * N / across, all = N ** 3, d = new Uint8Array(W * H * 4); if (n.some((v) => v !== N)) throw new Error(`the room's light has ${n.join(' x ')} cells, and shaders/common.ts says ${N}`);
  for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) d[((Math.floor(y / across) * N + z) * W + (y % across) * N + x) * 4 + c] = cells[c * all + (z * N + y) * N + x]!;
  const air = pixels(d, W, H, { srgb: false, wrap: 'clamp', name: 'air' }); air.flipY = false; return { air };
}
/** How far from the eye the last of the lines lies that lamps draw in the Night Market's floor: the room draws the 24 nearest (its src/look/light/lines.ts). 64 m stand for 1, in a second picture under the one it gets */
function lines(t: Texture): Texture {
  const { data: above, width, height } = t.image as { data: Uint8Array; width: number; height: number }, data = new Uint8Array(above.length * 2).fill(255); data.set(above); const E = LAMPS.eyes, cell = 512 / E;
  for (let j = 0; j < E; j++) for (let k = 0; k < E; k++) for (let i = 0; i < E; i++) {
    const [x, y, z] = [i, j, k].map((v, a) => LOW[a]! + (v + .5) * cell) as [number, number, number], far: number[] = []; for (let o = 0; o < lying.length; o += 7) far.push(Math.hypot(lying[o]! - x, lying[o + 1]! - MIDDLE - y, lying[o + 2]! - z));
    data.fill(Math.min(255, Math.round(far.sort((a, b) => a - b)[24]! / 64 * 255)), ...[0, 3].map((c) => (above.length + (((Math.floor(j / 8) * E + k) * width) + (j % 8) * E + i) * 4) + c) as [number, number]);
  }
  t.image = { data, width, height: height * 2 }; t.needsUpdate = true;
  return t;
}
/** a list, as the shader reads it: for each eighth of its place which of its names reach into it, then the names: how far in steps of `fine` a lamp hangs from the place's corner, its reach, its number */
interface List { place: number; masks: number[]; names: { at: number[]; reach: number; lamp: number }[] }
/** m: a face asks at a place this far before itself, so a lamp may count that ends so far before an eighth */
const ASKED = .52;
/** The baked lists, and where each lamp hangs, in steps of `fine` from the city's low corner. A name stays only where its lamp gets to: nothing else is left out, and the order stays */
export function listsOf(first: (i: number, j: number, k: number) => number, names: Uint8Array, wide: number, table: Uint8Array): { lists: List[]; hangs: Map<number, number[]> } {
  const lists: List[] = [], hangs = new Map<number, number[]>(), digit = (v: number): number => Math.floor(v / 255 * 22), F = LAMPS.fine, W = LAMPS.wide * 4;
  for (let j = 0; j < P; j++) for (let k = 0; k < P; k++) for (let i = 0; i < P; i++) {
    const from = first(i, j, k); if (!from) continue; const at = [i, j, k], corner = at.map((v) => Math.floor((v * LAMPS.side - LAMPS.before) / LAMPS.cell) - 1), out: List = { place: (j * P + k) * P + i, masks: Array(8).fill(0), names: [] };
    for (let n = (from - 1) * 4, end = n + LAMPS.most; n < end; n++) {
      const o = ((Math.floor(n / LAMPS.row) * 8 + 2) * wide + (n % LAMPS.row) * 4 + 2) * 4, l = o + 4 * wide * 4; if (!names[o]) break;
      const lamp = digit(names[l]!) + digit(names[l + 1]!) * 22 + digit(names[l + 2]!) * 484, T = ((Math.floor(lamp / LAMPS.wide) * 8 + 2) * W + (lamp % LAMPS.wide) * 4 + 2) * 4, reach = table[T + 3]!;
      const m = [0, 1, 2].map((a) => (corner[a]! + Math.round(names[o + a]! / 255 * LAMPS.steps) + table[T + a]! / 255) * LAMPS.cell), was = hangs.get(lamp); if (was && was.some((v, a) => Math.abs(v * F - m[a]!) > 1e-3)) throw new Error(`lamp ${lamp} hangs at two places`); hangs.set(lamp, m.map((v) => v / F));
      let any = false; const bit = out.names.length;
      for (let e = 0; e < 8; e++) { const gap = [e >> 1 & 1, e >> 2, e & 1].map((s, a) => { const v = at[a]!, low = v === 0 && !s ? -FAR : v * LAMPS.side + s * LAMPS.side / 2 - ASKED, high = v === P - 1 && s ? FAR : v * LAMPS.side + (s + 1) * LAMPS.side / 2 + ASKED; return Math.max(low - m[a]!, 0, m[a]! - high); }); if (Math.hypot(...gap) < reach / 255 * LAMPS.reach + .02) { out.masks[e]! += 2 ** bit; any = true; } }
      if (any) out.names.push({ at: m.map((v, a) => Math.floor(v / F) - corner[a]! * LAMPS.cell / F), reach, lamp });
    }
    if (out.names.length) lists.push(out);
  }
  return { lists, hangs };
}
/** All numbers of the lamps in one picture (SHEET in shaders/common.ts says where), each byte in a texel of one channel: on the card four of them are one texel, and the picture is there as a whole, so a shader never looks a tile up for them */
function sheet(ours: Texture): Texture {
  const of = (t: Texture) => t.image as { data: Uint8Array; width: number; height: number }, lists = of(numbers('light-lists')), names = of(squares('light-names', LAMPS.row * 4, 'names')), lamps = of(squares('light-lamps', LAMPS.wide * 4, 'table')), seen = of(numbers('light-seen')), ends = of(lines(numbers('light-ends')));
  const all = listsOf((i, j, k) => { const o = ((Math.floor(j / LAMPS.across) * P + k) * lists.width + ((j % LAMPS.across) * P + i) * 2) * 4; return lists.data[o]! + lists.data[o + 4]! * 256; }, names.data, names.width, lamps.data), starts: number[] = [];
  let next = 0; for (const { names: { length } } of all.lists) { const n = 4 + Math.ceil(length / 4) * 4; if (next % SHEET.names + n > SHEET.names) next = Math.ceil(next / SHEET.names) * SHEET.names; starts.push(next); next += n; } // (a list lies in one row)
  if (next / 4 >= 65535) throw new Error('more lists of lamps than two bytes can count');
  const first = namesAt(), wide = SHEET.wide * 4, high = Math.ceil((first + Math.ceil(next / SHEET.names) * 2) / 120) * 120, bytes = new Uint8Array(wide * high), E = LAMPS.eyes, T = 24;
  const put = (x: number, y: number, c: number, v: number): void => { bytes[(y * SHEET.wide + x) * 4 + c] = v; };
  all.lists.forEach(({ place, masks, names: hung }, nth) => {
    const start = starts[nth]!, X = start % SHEET.names, Y = first + Math.floor(start / SHEET.names) * 2, i = place % P, k = Math.floor(place / P) % P, j = Math.floor(place / P / P), x = (j % SHEET.lists.across) * SHEET.lists.wide + (i >> 1), y = SHEET.lists.y + Math.floor(j / SHEET.lists.across) * P + k;
    [start / 4 + 1 & 255, start / 4 + 1 >> 8].forEach((v, c) => put(x, y, (i & 1) * 2 + c, v)); // which name is each place's first, by fours and counted from 1
    masks.forEach((v, e) => { for (let c = 0; c < 4; c++) put(X + (e & 3), Y + (e >> 2), c, Math.floor(v / 256 ** c) & 255); });
    hung.forEach(({ at, reach, lamp }, n) => { [...at, reach].forEach((v, c) => put(X + 4 + n, Y, c, v)); put(X + 4 + n, Y + 1, 0, lamp & 255); put(X + 4 + n, Y + 1, 1, lamp >> 8); });
  });
  for (let j = 0; j < E; j++) for (let k = 0; k < E; k++) for (let i = 0; i < E; i++) for (let c = 0; c < 4; c++) { // how far lamps reach, and lines: each layer with the next one
    const from = Math.min(j + (c & 1), E - 1), o = ((c >> 1) * E * Math.ceil(E / 8) + Math.floor(from / 8) * E + k) * ends.width + (from % 8) * E + i; put((j % SHEET.eyes.across) * E + i, SHEET.eyes.y + Math.floor(j / SHEET.eyes.across) * E + k, c, ends.data[o * 4]!);
  }
  for (let q = 0; q < told.lamps; q++) {
    const at = (lower: number): number => ((Math.floor(q / LAMPS.wide) * 8 + lower * 4 + 2) * lamps.width + (q % LAMPS.wide) * 4 + 2) * 4, x = SHEET.lamps.x + q % SHEET.lamps.wide, y = SHEET.lamps.y + Math.floor(q / SHEET.lamps.wide) * 2;
    for (let c = 0; c < 4; c++) { const v = c < 3 ? all.hangs.get(q)?.[c] : undefined; put(x, y, c, v === undefined ? lamps.data[at(0) + c]! : Math.round((v - Math.floor(v)) * 255)); put(x, y + 1, c, lamps.data[at(1) + c]!); }
    const four = q >> 2, X = (four % SHEET.maps.across) * T, Y = SHEET.maps.y + Math.floor(four / SHEET.maps.across) * T, u = (q % LAMPS.maps) * T, v = Math.floor(q / LAMPS.maps) * T;
    for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) put(X + a, Y + b, q & 3, seen.data[((v + b) * seen.width + u + a) * 4]!);
  }
  const { x: X, y: Y, side, low: from, many, reach } = SHEET.lying;
  if (lying.length / 7 > 96) throw new Error('more lamps lie in the floor than three texels have bits');
  for (let i = 0; i < lying.length; i += 7) for (let k = 0; k < many[1]; k++) for (let j = 0; j < many[0]; j++) {
    const gap = [[lying[i]!, from[0] + j * side], [lying[i + 2]!, from[1] + k * side]].map(([v, a]) => Math.max(a! - v!, 0, v! - a! - side)), no = i / 7;
    if (Math.hypot(...gap) < reach + .01) { const o = ((Y + k) * SHEET.wide + X + j * 3 + (no >> 5)) * 4 + (no >> 3 & 3); bytes[o]! |= 1 << (no & 7); }
  }
  const bricks = read(ours), D = BRICK.n, at = SHEET.ours;
  if (at.x + D * at.wide > SHEET.wide || at.y + D > SHEET.eyes.y) throw new Error('no room for the bricks in the picture of the lamps');
  for (let j = 0; j < D; j++) for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) { const no = bricks((j % BRICK.across) * D + i, Math.floor(j / BRICK.across) * D + k); [no & 255, no >> 8].forEach((v, c) => put(at.x + j * at.wide + (i >> 1), at.y + k, (i & 1) * 2 + c, v)); }
  if (SHEET.lamps.y + Math.ceil(told.lamps / SHEET.lamps.wide) * 2 > SHEET.maps.y) throw new Error('more lamps than the picture of their numbers has room for');
  const grey = new Uint8Array(bytes.length * 4).fill(255); for (let o = 0; o < bytes.length; o++) grey[o * 4] = grey[o * 4 + 1] = grey[o * 4 + 2] = bytes[o]!;
  const t = whole(pixels(grey, wide, high, { srgb: false, wrap: 'clamp', name: 'lamps' })); t.flipY = false; return t;
}
/** the row where the names begin, behind the maps */
const namesAt = (): number => SHEET.maps.y + Math.ceil(told.lamps / 4 / SHEET.maps.across) * 24;

/** Three grey pictures that lie one under the other, as the red, green and blue of one: a shader that needs all three asks once instead of three times */
export function threes(t: Texture): Texture {
  const { data, width, height } = t.image as { data: Uint8Array; width: number; height: number }, n = width * height / 3, all = new Uint8Array(n * 4).fill(255); if (height % 3) throw new Error(`${t.name}: ${height} rows are no three pictures`);
  for (let c = 0; c < 3; c++) for (let o = 0; o < n; o++) all[o * 4 + c] = data[(c * n + o) * 4]!;
  const all3 = pixels(all, width, height / 3, { srgb: false, wrap: 'clamp', name: t.name }); all3.flipY = false; return all3;
}
const tallOf = (t: Texture): number => (t.image as { height: number }).height;
/** and the districts' own (`lit` in shaders/common.ts). What stands in the plain city and is made of the same stuff takes them too, with `city` 1 */
export function districts() {
  fits((told as { form?: string }).form);
  const { where: ours, pictures: [back, far, way] } = bricksOf(numbers('light-ours'), 'ours', [{ texture: squares('light-back', WIDE, 'back') }, { texture: squares('light-far', WIDE, `far, ${FORM}`) }, { texture: squares('light-way', WIDE, 'way'), planes: 3 }]);
  return { ours, back: back!, high: tallOf(back!), far: far!, way: threes(way!), lamps: sheet(ours), rows: namesAt(), near: 1 };
}

/** For what place in the world a surface reads which texels: ten numbers for each square of a picture, x, y, breadth and height in texels, and the low and the high corner of a box in metres. A point asks
 *  for its place up to `reach` metres off. What nobody reads is in no square. */
export interface Squares { reach: number; squares: Float32Array }
const FAR = 1e4, LOW = [BRICK.low[0], BRICK.low[1] - MIDDLE, BRICK.low[2]] as const, P = LAMPS.places;
/** cube `at` (x, y, z) of a grid of cubes. The outermost go on to the end of the world, for the shaders hold a place inside the grid */
const box = (at: readonly number[], side: number, shift: number, many: number): number[] => [...at.map((v, a) => LOW[a]! + (v === 0 ? -FAR : v * side + shift)), ...at.map((v, a) => LOW[a]! + (v === many - 1 ? FAR : (v + 1) * side + shift))];
/** whole numbers out of a picture that has each in two texels: 0 for none */
const read = (t: Texture): ((x: number, y: number) => number) => { const { data, width } = t.image as { data: Uint8Array; width: number }; return (x, y) => data[(y * width + x * 2) * 4]! + data[(y * width + x * 2 + 1) * 4]! * 256; };
/** the bricks of a picture */
const bricks = (index: Texture, reach: number): Squares => {
  const at = read(index), D = BRICK.n, span = (BRICK.side - 1) * BRICK.cell, out: number[] = [0, 0, 32, 16, -FAR, -FAR, -FAR, FAR, FAR, FAR]; // (brick 0 stands for all that aren't kept, wherever)
  for (let j = 0; j < D; j++) for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) { const no = at((j % BRICK.across) * D + i, Math.floor(j / BRICK.across) * D + k); if (no) out.push((no % BRICK.wide) * 32, Math.floor(no / BRICK.wide) * 16, 32, 16, ...box([i, j, k], span, BRICK.cell / 2, D)); }
  return { reach, squares: Float32Array.from(out) };
};
/** the plain city's own: a level of cells beside the other, asked in squares of 8 x 8. A cell counts as far as the middle of the next, and the outermost for all that lies outside */
const levelsOf = (reach: number): Squares => {
  const { n: N, across, cell, low } = CELLS, out: number[] = [], from = (a: number, v: number): number => (v === 0 ? -FAR : low[a]! - (a === 1 ? MIDDLE : 0) + (v - .5) * cell), to = (a: number, v: number): number => (v === N - 1 ? FAR : low[a]! - (a === 1 ? MIDDLE : 0) + (v + 1.5) * cell);
  for (let y = 0; y < N; y++) for (let z = 0; z < N; z += 8) for (let x = 0; x < N; x += 8) out.push((y % across) * N + x, Math.floor(y / across) * N + z, 8, 8, from(0, x), from(1, y), from(2, z), to(0, x + 7), to(1, y), to(2, z + 7));
  return { reach, squares: Float32Array.from(out) };
};
/** a picture that holds something for each cube of a grid, level by level: `across` levels in a row, `texels` for each cube from west to east */
const levels = (many: number, across: number, side: number, texels: number, off: number): Squares => {
  const out: number[] = []; for (let j = 0; j < many; j++) for (let k = 0; k < many; k += 8) { const n = Math.min(8, many - k), low = box([0, j, k], side, off, many), high = box([many - 1, j, k + n - 1], side, off, many); out.push((j % across) * many * texels, Math.floor(j / across) * many + k, many * texels, n, ...low.slice(0, 3), ...high.slice(3)); }
  return { reach: 0, squares: Float32Array.from(out) };
};
/** a small picture that is read from everywhere */
const all = (t: Texture): Squares => { const { width, height } = t.image as { width: number; height: number }; return { reach: 0, squares: Float32Array.of(0, 0, width, height, -FAR, -FAR, -FAR, FAR, FAR, FAR) }; };
/** Where the light's pictures are read. `asks`: how far off the plain city's shaders ask for its light */
export function places(own: ReturnType<typeof districts>, asks: number): Record<'air' | 'back' | 'far' | 'way' | 'ours', Squares> {
  const D = BRICK.n, span = (BRICK.side - 1) * BRICK.cell;
  return { air: levelsOf(asks), back: bricks(own.ours, 7.5), far: bricks(own.ours, 7.5), way: bricks(own.ours, 1.2), ours: { ...levels(D, BRICK.across, span, 2, BRICK.cell / 2), reach: 7.5 } };
}

/** Says of each of these pictures where it is read, so that a part of the city loads only the light of its own place. The water asks 7 m off. Until its texels are there, a number is 0 and the light their average. */
export function byPlace(plain: ReturnType<typeof light>, own: ReturnType<typeof districts>): void {
  const none = [0, 0, 0, 0] as const, soft = new Set(['air', 'back', 'far', 'way']), pictures = { ...own, ...plain } as unknown as Record<string, Texture>;
  for (const [name, { reach, squares }] of Object.entries(places(own, 7))) placed(pictures[name]!, { reach, squares, ...(soft.has(name) ? {} : { missing: none }) });
}
