// The city's own signs, each with what the room's own dice say by its number: neon, a lit box or a painted board, its word, its colours, a dead tube (assets/boards.json, made by tools/boards.ts; the room: src/things/signs.ts).
// Here is the board with its four sides, as far as one sees it. Its tray, arms and tubes of glass come from near by, as copies (tools/the-city.ts).
import { readFileSync } from 'node:fs';
import { castsShadow, far, solid } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, Color, Mesh, Vector3, type Group, type Material } from 'three';
import type { Boxes } from './hidden.ts';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { FAR, LETTERS, LONG, PER } from '../shaders/boards.ts';

/** where it stands, its turn, how long, high and thick it is, its dye, 0 neon, 1 a box, 2 painted, whether it burns, its own number from 0 to 1, and its word */
export type Told = readonly [x: number, y: number, z: number, yaw: number, l: number, h: number, w: number, dye: number, style: 0 | 1 | 2, on: 0 | 1, seed: number, word: number];
export interface Boards { /** the first cell of each word on the sheet of letters, and how many it has */ words: readonly (readonly [first: number, many: number])[]; signs: readonly Told[] }

/** m, for a board .9 m wide: how deep it lies in its tray */ const DEEP = .022;
/** m: a sign is gone, as in the room */ const GONE = 320;
/** m: signs in one such cube are one body */ const CELL = 40;
// A sign of `LONG` keeps its word from afar. There a shape has only its corners' colours, so its letters and its rim are small faces of their own, a little before the board. Close by they show what the board shows, and nobody sees them
/** m: so close to a wall nobody sees its face */ const CLOSE = .06;
/** m: how far before it */ const BEFORE = .03;
/** a letter is cut out of so many by so many squares */ const CUT = 18;
const sheet = await loadImage(new URL('../assets/letters.png', import.meta.url).pathname), canvas = createCanvas(sheet.width, sheet.height), pen = canvas.getContext('2d'); pen.drawImage(sheet, 0, 0);
const cuts = new Map<number, [number, number, number, number][]>();
/** the ink of one cell of the sheet as upright boxes, left, top, right and bottom from 0 to 1: equal runs of squares below each other are one */
export function inkOf(cell: number): [number, number, number, number][] {
  let out = cuts.get(cell); if (out) return out; cuts.set(cell, (out = []));
  const size = LETTERS.cell, dots = pen.getImageData((cell % LETTERS.across) * size, Math.floor(cell / LETTERS.across) * size, size, size).data; let open = new Map<string, [number, number, number, number]>();
  for (let r = 0; r < CUT; r++) {
    const now = new Map<string, [number, number, number, number]>(), full = (c: number): boolean => { if (c >= CUT) return false; let sum = 0, n = 0; for (let y = Math.floor(r * size / CUT); y < (r + 1) * size / CUT; y++) for (let x = Math.floor(c * size / CUT); x < (c + 1) * size / CUT; x++) { sum += dots[(y * size + x) * 4 + 2]!; n++; } return sum / n > 78; };
    for (let c = 0; c < CUT; c++) { if (!full(c)) continue; const from = c; while (full(c)) c++; const key = `${from} ${c}`, was = open.get(key); if (was) { was[3] = (r + 1) / CUT; now.set(key, was); } else { const box: [number, number, number, number] = [from / CUT, r / CUT, c / CUT, (r + 1) / CUT]; out.push(box); now.set(key, box); } }
    open = now;
  }
  return out;
}
const fract = (v: number): number => v - Math.floor(v);
/** three's own dice for shaders, to the bit */
const hash = (seed: number): number => { const s = (Math.imul(Math.trunc(seed) >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return (((w >>> 22) ^ w) >>> 0) / 2 ** 32; };

/** What the shader is told of a sign: its word, how it burns, and its look in the colour's fourth number. `style` 3 is the steel of its sides. (The file keeps whole numbers up to 2,048; packed into one, the first letter of many a word was off by one or two.) */
export function codeOf(seed: number, style: number, on: number, first: number, many: number): { word: number; how: number; alpha: number } {
  const s = Math.fround(seed), pick = fract(s * 7.31), kind = [.42, .5, .55, .66, .84].filter((v) => pick >= v).length; let gone = 0;
  for (let i = 0; i < 4; i++) if (hash(i + Math.floor(s * 4096)) >= .93) gone |= 1 << i;
  const flags = kind + (fract(s * 13.7) >= .7 ? 6 : 0) + (fract(s * 31.7) >= .94 ? 12 : 0) + (fract(s * 5.9) >= .5 ? 24 : 0);
  return { word: first + ((many - 1) << 8), how: style + (on << 2) + (gone << 3), alpha: flags * 4 / 255 };
}

export function boards(into: Group, material: Material, only?: (x: number, y: number, z: number) => boolean, /** the walls: what of a sign lies on one is left out */ walls?: Boxes): number {
  const { words, signs } = JSON.parse(readFileSync(new URL('../assets/boards.json', import.meta.url), 'utf8')) as Boards, cells = new Map<string, number[][]>(), at = (v: number): number => Math.round(v * 2048) / 2048; let n = 0;
  for (const [x, y, z, yaw, l, h, w, dye, style, on, seed, word] of signs) {
    if (only && !only(x, y, z)) continue; n++;
    const [first, many] = words[word]!, { word: says, how, alpha } = codeOf(seed, style, on, first, many), side = codeOf(seed, 3, 0, first, many).how, k = Math.min(1.5, Math.max(.45, Math.min(l, h) / .9)), c = Math.cos(yaw), s = Math.sin(yaw), d = new Color(dye), size = [l, h].map((v) => Math.min(2047, Math.round(v * PER)));
    const key = [x, y, z].map((v) => Math.floor(v / CELL)).join(' '); let rows = cells.get(key); if (!rows) cells.set(key, (rows = []));
    const quad = (dots: readonly (readonly [number, number, number])[], nrm: readonly [number, number, number], code: number, face: number): void => {
      const all = dots.map(([a, b, e]) => [at(x + a * c + e * s), at(y + b), at(z + e * c - a * s), nrm[0] * c + nrm[2] * s, nrm[1], nrm[2] * c - nrm[0] * s, d.r, d.g, d.b, alpha, a * face, -b, says, code, ...size]);
      for (const i of [0, 1, 2, 0, 2, 3]) rows.push(all[i]!);
    };
    const X = l / 2, Y = h / 2, Z = w / 2, B = Math.max(.004, Z - DEEP * k);
    // (a hand's breadth before a wall no eye gets behind it)
    const open = (e: 1 | -1): boolean => !walls?.covers([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const r = a! * X * .98, o = e * (Z + CLOSE); return new Vector3(x + r * c + o * s, y + b! * Y * .98, z + o * c - r * s); }), new Vector3(e * s, 0, e * c)), before = open(1), behind = open(-1);
    if (before) quad([[-X, -Y, B], [X, -Y, B], [X, Y, B], [-X, Y, B]], [0, 0, 1], how, 1); if (behind) quad([[X, -Y, -B], [-X, -Y, -B], [-X, Y, -B], [X, Y, -B]], [0, 0, -1], how, -1);
    if (on && style !== 2 && Math.max(l, h) >= LONG) {
      // (a letter lies on the board as the shader lays it: `pitch` and `letter` in shaders/boards.ts)
      const tall = l <= h, room = Math.min(l, h) - k * (style ? .11 : .19), pitch = Math.min((Math.max(l, h) - k * .16) / many, room * 1.28), letter = Math.min(room, pitch), F = B + BEFORE;
      const face = (a: number, b: number, c: number, e: number, code: number): void => { if (before) quad([[a, b, F], [c, b, F], [c, e, F], [a, e, F]], [0, 0, 1], how + code, 1); if (behind) quad([[c, b, -F], [a, b, -F], [a, e, -F], [c, e, -F]], [0, 0, -1], how + code, -1); };
      for (let i = 0; i < many; i++) { const mid = (i + .5 - many / 2) * pitch; for (const [a, t, b, u] of inkOf(first + i)) { const A = (a - .5) * letter + (tall ? 0 : mid), C = (b - .5) * letter + (tall ? 0 : mid), up = (tall ? -mid : 0); face(A, up + (.5 - u) * letter, C, up + (.5 - t) * letter, FAR.ink); } }
      if (style === 0) { const r = .064 * k, w = .045 * k; for (const e of [-1, 1]) { const y0 = e * (Y - r), x0 = e * (X - r); face(-X + r, y0 - w, X - r, y0 + w, FAR.rim); face(x0 - w, -Y + r + w, x0 + w, Y - r - w, FAR.rim); } }
    }
    quad([[-X, -Y, -Z], [X, -Y, -Z], [X, -Y, Z], [-X, -Y, Z]], [0, -1, 0], side, 1); quad([[-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z]], [0, 1, 0], side, 1);
    quad([[X, -Y, Z], [X, -Y, -Z], [X, Y, -Z], [X, Y, Z]], [1, 0, 0], side, 1); quad([[-X, -Y, -Z], [-X, -Y, Z], [-X, Y, Z], [-X, Y, -Z]], [-1, 0, 0], side, 1);
  }
  for (const [key, rows] of cells) {
    const g = new BufferGeometry(), take = (from: number, wide: number): BufferAttribute => new BufferAttribute(Float32Array.from(rows.flatMap((r) => r.slice(from, from + wide))), wide);
    g.setAttribute('position', take(0, 3)); g.setAttribute('normal', take(3, 3)); g.setAttribute('color', take(6, 4)); g.setAttribute('uv', take(10, 2)); ['aWord', 'aHow', 'aLong', 'aTall'].forEach((name, i) => g.setAttribute(name, take(12 + i, 1)));
    const m = new Mesh(g, material); m.name = `boards ${key}`; castsShadow(m, false); into.add(solid(far(m, 'none', { thin: Math.round(GONE * .78), gone: GONE, from: 'own middle' }), false));
  }
  return n;
}
