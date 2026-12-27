// The people of one zone in one file, `.wsfolk`: their shapes, their movements, where they stand and walk, what they
// say, and how their zone's talking looks. The file is described in docs/folk-format.md, and crates/folk reads it.
//
// All bodies of a zone hang on one skeleton. So a movement is there once for whoever does it, and a figure costs only
// its own shape. Whoever wears things from a wardrobe costs a list of triangles and seven colours.

import type { Pixels } from './png.ts';

/** How a corner is coloured. */
export const KIND = { cloth: 0, skin: 1, eye: 2, hair: 3 } as const;
/** Numbers in a corner's record, 32 bytes. */
export const CORNER = 32;
export const LEVELS = 4, DYES = 7;

export interface Corners {
  position: Float32Array; normal: Float32Array; uv: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  /** As the picture's own numbers (sRGB), and how much of the sky gets there. */
  colour: Float32Array;
  /** Metal, roughness, how worn. */
  stuff: Float32Array;
  kind: Uint8Array;
  /** Which of the figure's colours it is dyed with, 1 to 7, or 0. */
  dye: Uint8Array;
  /** Which cloth it is woven as. */
  weave: Uint8Array;
}
/** Left, top, width and height. */
export type Tile = readonly [number, number, number, number];
export interface Shape {
  /** Triangles by the numbers of all corners, the finest first. Fewer are filled up with the last. */
  levels: Uint32Array[];
}
export interface Figure {
  shape: number; tall: number; dyes: number[][];
  /** Where its picture of skin lies in the sheet, as parts of it. */
  skin?: Tile;
  /** Middles of both eyes, and their size. */
  eyes?: { at: readonly (readonly number[])[]; radius: number; iris: readonly number[]; ring: readonly number[] };
  hair?: { root: readonly number[]; tip: readonly number[] };
}
/** Every bone at each moment, three rows of four for each, from the resting surface to where it is. */
export interface Move { name: string; seconds: number; loops: boolean; /** Metres a second that the feet go. */ speed: number; moments: Float32Array[] }
/** Somebody is there, or on the way to the next. */
/** `walks`: 1 on the way to the next one, 2 behind a door, where nobody sees them. */
export interface Stop { x: number; y: number; z: number; yaw: number; seconds: number; move: number; walks: number }
export interface Person {
  id: string; name: string; role: string; figure: number;
  /** One after another, and then from the first again. */
  stops: Stop[];
  /** So far into the round at the world's beginning, in seconds. */
  ahead: number;
  /** What they do while one talks with them, and when somebody only stands by. */
  talks: number; waits: number;
  lines: string[];
  child: boolean;
}
export interface Folk {
  zone: string; bones: number;
  corners: Corners; shapes: Shape[]; figures: Figure[]; moves: Move[]; people: Person[];
  /** One WebP for all of them, and where the locks of hair lie in it. */
  sheet: Uint8Array; locks: Tile;
  /** The look of talking there: CSS names and values, for the page and the app. */
  theme: Record<string, string>;
}

class Out {
  #parts: Uint8Array[] = []; at = 0;
  bytes(b: Uint8Array): number { const from = this.at; this.#parts.push(b); this.at += b.length; const rest = (16 - (this.at % 16)) % 16; if (rest) { this.#parts.push(new Uint8Array(rest)); this.at += rest; } return from; }
  all(): Uint8Array { const b = new Uint8Array(this.at); let n = 0; for (const p of this.#parts) { b.set(p, n); n += p.length; } return b; }
}
const half = (v: number): number => {
  const f = new Float32Array([v]), b = new Uint32Array(f.buffer)[0]!, sign = (b >>> 16) & 0x8000, exp = ((b >>> 23) & 255) - 112, man = b & 0x7fffff;
  if (exp <= 0) return exp < -10 ? sign : sign | (((man | 0x800000) >> (1 - exp)) + 0x1000) >> 13;
  if (exp >= 31) throw new Error(`${v} is too large for a short number`);
  return Math.min(sign | 0x7bff, sign | (exp << 10) + ((man + 0x1000) >> 13));
};
const u8 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
const s16 = (v: number): number => Math.round(Math.min(1, Math.max(-1, v)) * 32767);

/** Only the corners that somebody has, in the order in which they are first drawn: level by level, so that a list is near itself. */
function packed(f: Folk): Folk {
  // The two fine levels look into one set of corners, the two coarse ones into another.
  let at = new Map<number, number>(); const from: number[] = [], done = new Map<Uint32Array, Uint32Array>(), levels: Uint32Array[][] = f.shapes.map(() => []);
  for (let k = 0; k < LEVELS; k++) { if (k === 2) at = new Map(); f.shapes.forEach((s, i) => {
    const list = s.levels[Math.min(k, s.levels.length - 1)]!; let to = done.get(list);
    if (!to) { to = list.map((v) => { let n = at.get(v); if (n === undefined) { at.set(v, n = from.length); from.push(v); } return n; }); done.set(list, to); }
    levels[i]!.push(to);
  }); }
  const c = f.corners, take = <T extends Float32Array | Uint8Array>(a: T, w: number): T => { const o = new (a.constructor as new (n: number) => T)(from.length * w); from.forEach((v, i) => o.set(a.subarray(v * w, (v + 1) * w), i * w)); return o; };
  return { ...f, shapes: levels.map((l) => ({ levels: l })), corners: { position: take(c.position, 3), normal: take(c.normal, 3), uv: take(c.uv, 2), bones: take(c.bones, 4), weights: take(c.weights, 4), colour: take(c.colour, 4), stuff: take(c.stuff, 3), kind: take(c.kind, 1), dye: take(c.dye, 1), weave: take(c.weave, 1) } };
}

export function writeFolk(whole: Folk): Uint8Array {
  const f = packed(whole);
  const n = f.corners.kind.length, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) { low[i % 3] = Math.min(low[i % 3]!, f.corners.position[i]!); high[i % 3] = Math.max(high[i % 3]!, f.corners.position[i]!); }
  const size = low.map((v, k) => Math.max(1e-6, high[k]! - v));
  const corners = new DataView(new ArrayBuffer(n * CORNER)), c = f.corners;
  for (let i = 0; i < n; i++) {
    const o = i * CORNER;
    for (let k = 0; k < 3; k++) corners.setUint16(o + k * 2, Math.round((c.position[i * 3 + k]! - low[k]!) / size[k]! * 65535), true);
    corners.setUint16(o + 6, c.kind[i]! | c.dye[i]! << 2 | c.weave[i]! << 5, true);
    let [x, y, z] = [c.normal[i * 3]!, c.normal[i * 3 + 1]!, c.normal[i * 3 + 2]!];
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; z /= l;
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    corners.setInt16(o + 8, s16(x), true); corners.setInt16(o + 10, s16(y), true);
    corners.setUint16(o + 12, half(c.uv[i * 2]!), true); corners.setUint16(o + 14, half(c.uv[i * 2 + 1]!), true);
    const w = [0, 1, 2, 3].map((k) => u8(c.weights[i * 4 + k]!)), most = w.indexOf(Math.max(...w));
    w[most]! += 255 - w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++) {
      if (c.bones[i * 4 + k]! >= f.bones) throw new Error(`A corner hangs on bone ${c.bones[i * 4 + k]} of ${f.bones}`);
      corners.setUint8(o + 16 + k, c.bones[i * 4 + k]!); corners.setUint8(o + 20 + k, w[k]!);
      corners.setUint8(o + 24 + k, u8(c.colour[i * 4 + k]!)); corners.setUint8(o + 28 + k, k < 3 ? u8(c.stuff[i * 3 + k]!) : 0);
    }
  }
  const strings: Uint8Array[] = []; let long = 0;
  const text = (s: string): [number, number] => { const b = new TextEncoder().encode(s), at = long; strings.push(b); long += b.length; return [at, b.length]; };

  const lists = [...new Set(f.shapes.flatMap((s) => s.levels))], index = new Uint16Array(lists.reduce((k, l) => k + l.length, 0)), laid = new Map<Uint32Array, [number, number, number]>(); let indexes = 0;
  for (const list of lists) {
    const base = list.reduce((a, b) => Math.min(a, b), Infinity);
    list.forEach((v, i) => { if (v - base > 65535) throw new Error('A shape has more corners than a short number counts'); index[indexes + i] = v - base; });
    laid.set(list, [base, indexes, list.length]); indexes += list.length;
  }
  const shapes = Uint32Array.from(f.shapes.flatMap((s) => s.levels.flatMap((l) => laid.get(l)!)));

  const FIGURE = 48, figures = new Float32Array(f.figures.length * FIGURE);
  f.figures.forEach((g, i) => {
    const o = i * FIGURE; figures.set([g.shape, g.tall, g.skin ? 0 : -1, g.eyes ? g.eyes.radius : 0], o); if (g.skin) figures.set(g.skin, o + 40); figures.set(f.locks, o + 44);
    for (let k = 0; k < DYES; k++) figures.set(g.dyes[k] ?? [1, 1, 1], o + 4 + k * 4);
    if (g.eyes) { figures.set(g.eyes.at[0]!, o + 32); figures.set(g.eyes.at[1]!, o + 36); }
    if (g.hair) { figures.set(g.hair.root, o + 4); figures.set(g.hair.tip, o + 8); }
    if (g.eyes) { figures.set(g.eyes.iris, o + 12); figures.set(g.eyes.ring, o + 16); }
  });
  const moments = f.moves.reduce((k, m) => k + m.moments.length, 0), rows = new Uint16Array(moments * f.bones * 12); let first = 0;
  const moves = new DataView(new ArrayBuffer(f.moves.length * 32));
  f.moves.forEach((m, i) => {
    const [at, chars] = text(m.name), o = i * 32;
    [first, m.moments.length, m.loops ? 1 : 0, at, chars].forEach((v, k) => moves.setUint32(o + k * 4, v, true));
    moves.setFloat32(o + 20, m.seconds, true); moves.setFloat32(o + 24, m.speed, true);
    for (const s of m.moments) { if (s.length !== f.bones * 12) throw new Error(`${m.name}: a moment has ${s.length} numbers`); s.forEach((v, k) => { rows[first * f.bones * 12 + k] = half(v); }); first++; }
  });
  const stops = f.people.flatMap((p) => p.stops), way = new DataView(new ArrayBuffer(stops.length * 32));
  stops.forEach((s, i) => { [s.x, s.y, s.z, s.yaw, s.seconds].forEach((v, k) => way.setFloat32(i * 32 + k * 4, v, true)); way.setUint32(i * 32 + 20, s.move, true); way.setUint32(i * 32 + 24, s.walks, true); });
  const lines = f.people.flatMap((p) => p.lines.map(text)), PERSON = 64, people = new DataView(new ArrayBuffer(f.people.length * PERSON)); let stop = 0, line = 0;
  f.people.forEach((p, i) => {
    const o = i * PERSON;
    [...text(p.id), ...text(p.name), ...text(p.role), p.figure, stop, p.stops.length, line, p.lines.length, p.talks, p.waits, p.child ? 1 : 0].forEach((v, k) => people.setUint32(o + k * 4, v, true));
    people.setFloat32(o + 56, p.ahead, true); stop += p.stops.length; line += p.lines.length;
  });
  const theme = Object.entries(f.theme).flatMap(([k, v]) => [text(k), text(v)]), zone = text(f.zone);
  const pictures = [f.sheet.length], bytes = (a: ArrayBufferView): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const joined = (all: Uint8Array[]): Uint8Array => { const b = new Uint8Array(all.reduce((k, a) => k + a.length, 0)); let at = 0; for (const a of all) { b.set(a, at); at += a.length; } return b; };
  const parts: [Uint8Array, number][] = [
    [bytes(corners), n], [bytes(index), index.length], [bytes(shapes), f.shapes.length], [bytes(figures), f.figures.length], [bytes(rows), moments], [bytes(moves), f.moves.length],
    [bytes(way), stops.length], [bytes(new Uint32Array(lines.flat())), lines.length], [bytes(people), f.people.length], [bytes(new Uint32Array(theme.flat())), theme.length / 2],
    [bytes(new Uint32Array(pictures)), pictures.length], [f.sheet, 1], [joined(strings), long],
  ];
  const out = new Out(), head = new DataView(new ArrayBuffer(64 + parts.length * 8));
  out.bytes(new Uint8Array(head.buffer)); // its room; filled in below
  const at = parts.map(([b]) => out.bytes(b)), all = out.all(), h = new DataView(all.buffer);
  h.setUint32(0, 0x4b4c4f46, true); h.setUint32(4, 1, true); h.setUint32(8, all.length, true); h.setUint32(12, f.bones, true);
  low.forEach((v, k) => h.setFloat32(16 + k * 4, v, true)); size.forEach((v, k) => h.setFloat32(28 + k * 4, v, true)); h.setUint32(40, zone[0], true); h.setUint32(44, zone[1], true); h.setUint32(48, parts.length, true);
  parts.forEach(([, many], i) => { h.setUint32(64 + i * 8, at[i]!, true); h.setUint32(68 + i * 8, many, true); });
  return all;
}

/** The highest ground below a place, from triangles. */
export class Ground {
  readonly #cells = new Map<number, number[]>(); readonly #p: number[] = [];
  static readonly STEP = 4;
  #key(x: number, z: number): number { return (Math.floor(x / Ground.STEP) + 4096) * 8192 + Math.floor(z / Ground.STEP) + 4096; }
  add(a: readonly number[], b: readonly number[], c: readonly number[]): void {
    const t = this.#p.length / 9; this.#p.push(...a, ...b, ...c);
    const xs = [a[0]!, b[0]!, c[0]!], zs = [a[2]!, b[2]!, c[2]!];
    for (let x = Math.floor(Math.min(...xs) / Ground.STEP); x <= Math.floor(Math.max(...xs) / Ground.STEP); x++) for (let z = Math.floor(Math.min(...zs) / Ground.STEP); z <= Math.floor(Math.max(...zs) / Ground.STEP); z++) {
      const k = this.#key(x * Ground.STEP, z * Ground.STEP), l = this.#cells.get(k); if (l) l.push(t); else this.#cells.set(k, [t]);
    }
  }
  /** The first thing solid below `from` and not more than `drop` under it. */
  under(x: number, z: number, from: number, drop: number): number | undefined {
    let best: number | undefined; const p = this.#p;
    for (const t of this.#cells.get(this.#key(x, z)) ?? []) {
      const o = t * 9, ax = p[o]!, az = p[o + 2]!, bx = p[o + 3]! - ax, bz = p[o + 5]! - az, cx = p[o + 6]! - ax, cz = p[o + 8]! - az, area = bx * cz - bz * cx; if (Math.abs(area) < 1e-9) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / area, v = (bx * (z - az) - bz * (x - ax)) / area; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = p[o + 1]! + (p[o + 4]! - p[o + 1]!) * u + (p[o + 7]! - p[o + 1]!) * v;
      if (y <= from && y >= from - drop && (best === undefined || y > best)) best = y;
    }
    return best;
  }
}

export const SHEET = [2048, 1024] as const;
/** Lays pictures into one: the locks of hair, twice as wide as high, and squares beside and below them. */
export function sheetOf(locks: Pixels, skins: Pixels[]): { sheet: Pixels; locks: Tile; skins: Tile[] } {
  const [W, H] = SHEET, sheet = { data: new Uint8Array(W * H * 4), width: W, height: H }, side = 256, spots: [number, number][] = [];
  for (let y = 0; y < H; y += side) for (let x = y < 512 ? 1024 : 0; x < W; x += side) spots.push([x, y]);
  if (skins.length > spots.length) throw new Error(`${skins.length} pictures of skin, and there is room for ${spots.length}`);
  const lay = (p: Pixels, x: number, y: number): Tile => { for (let j = 0; j < p.height; j++) sheet.data.set(p.data.subarray(j * p.width * 4, (j + 1) * p.width * 4), ((y + j) * W + x) * 4); return [x / W, y / H, p.width / W, p.height / H]; };
  return { sheet, locks: lay(locks, 0, 0), skins: skins.map((p, i) => lay(p, ...spots[i]!)) };
}
