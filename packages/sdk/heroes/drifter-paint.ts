// The drifter's picture. Brasscap has none of her clothes: its shader mixes them from a colour a corner, a weave and
// how worn the place is. This lays every piece flat, runs the same recipe over it, and keeps what comes out.
import { Vector3 } from 'three';
import type { Pixels } from '../src/png.ts';

/** What is laid flat. Triangles of another `sort` never share a piece. */
export interface Cloth {
  position: ArrayLike<number>;
  index: Uint32Array;
  /** The game's own place on the cloth, wherever that is fit to be used. */
  flat: Float32Array;
  /** One for each triangle. */
  sort: ArrayLike<number>;
  sorts: readonly Sort[];
}
export interface Sort {
  /** Pixels a metre, or, if below zero, so many times what the rest gets. */
  fine: number;
  /** The game's own place isn't fit: look at it from the front, the side or the top. */
  box?: boolean;
  /** Linear colour of a place: which triangle it is on, how much of each of its corners, and how many metres a pixel is wide. */
  paint(triangle: number, part: readonly [number, number, number], wide: number): readonly [number, number, number];
}
/** Pixels that are there already: left, top, width and height. */
export type Spot = readonly [number, number, number, number];
export interface Laid { /** The old corner for each new one. */ from: number[]; uv: Float32Array; index: Uint32Array; /** Pixels a metre. */ fine: number; pieces: number }

type Place = [number, number];
type Three = readonly [Readonly<Place>, Readonly<Place>, Readonly<Place>];
interface Piece { triangles: number[]; at: Map<number, Place>; low: Place; size: Place; sort: Sort; place: Place; turned: boolean }
/** Pixels round a piece, and round one that is so small that nobody sees its rim. */
const GAP = 3, LEAST = 1, SMALL = 14;
/** How a pixel came by its colour: not yet, from what covers it, there before, or from what is right beside it. */
const NONE = 0, COVERED = 1, TAKEN = 2, BESIDE = 3;

/** Cuts the cloth into flat pieces, finds a place for each in the picture around `taken`, and paints them. */
export function layFlat(c: Cloth, picture: Pixels, taken: readonly Spot[]): Laid {
  const pieces = cut(c), { width, height } = picture;
  let low = 40, high = 1500;
  for (let i = 0; i < 12; i++) { const fine = Math.sqrt(low * high); if (pack(pieces, fine, picture, taken)) low = fine; else high = fine; }
  if (!pack(pieces, low, picture, taken)) throw new Error('The pieces of the drifter find no place in the picture');
  const from: number[] = [], uv: number[] = [], index = new Uint32Array(c.index.length), drawn = new Uint8Array(width * height);
  for (const [x, y, w, h] of taken) for (let j = y; j < y + h; j++) drawn.fill(TAKEN, j * width + x, j * width + x + w);
  for (const p of pieces) {
    const own = new Map<number, number>(), px = scale(p.sort, low), gap = rim(p, px);
    const spot = (v: number): Place => { const [x, y] = p.at.get(v)!, a = (x - p.low[0]) * px + gap + 0.5, b = (y - p.low[1]) * px + gap + 0.5; return p.turned ? [p.place[0] + b, p.place[1] + a] : [p.place[0] + a, p.place[1] + b]; };
    for (const t of p.triangles) {
      const three = [0, 1, 2].map((k) => c.index[t * 3 + k]!), at = three.map(spot) as [Place, Place, Place];
      three.forEach((v, k) => { let n = own.get(v); if (n === undefined) { own.set(v, n = from.length); from.push(v); uv.push(at[k]![0] / width, at[k]![1] / height); } index[t * 3 + k] = n; });
      each(at, 0.75, (x, y, part) => {
        const covers = part.every((v) => v >= 0), i = y * width + x;
        if (x < 0 || y < 0 || x >= width || y >= height || drawn[i] === TAKEN || drawn[i] === COVERED || (drawn[i] === BESIDE && !covers)) return;
        const held = part.map((v) => Math.max(0, v)), sum = held[0]! + held[1]! + held[2]!, colour = p.sort.paint(t, [held[0]! / sum, held[1]! / sum, held[2]! / sum], 1 / px);
        picture.data.set([root(colour[0]), root(colour[1]), root(colour[2]), 255], i * 4);
        drawn[i] = covers ? COVERED : BESIDE;
      });
    }
  }
  spread(picture, drawn);
  return { from, uv: Float32Array.from(uv), index, fine: low, pieces: pieces.length };
}

const rim = (p: Piece, px: number): number => (Math.max(...p.size) * px < SMALL ? LEAST : GAP);
const scale = (s: Sort, fine: number): number => (s.fine < 0 ? -s.fine * fine : s.fine);
/** A linear part of a colour, as a picture keeps it. */
export const root = (v: number): number => Math.round(255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));

/** Whatever hangs together and hardly lies over itself becomes one piece, in metres. */
function cut(c: Cloth): Piece[] {
  const n = c.index.length / 3, P = (v: number): Vector3 => new Vector3().fromArray(c.position as number[], v * 3), sides = Array.from({ length: n }, (_, t) => [c.index[t * 3]!, c.index[t * 3 + 1]!, c.index[t * 3 + 2]!] as const);
  const edges = (t: number): string[] => { const v = sides[t]!; return [0, 1, 2].map((k) => { const a = v[k]!, b = v[(k + 1) % 3]!; return a < b ? `${a} ${b}` : `${b} ${a}`; }); };
  const next = new Map<string, number[]>();
  for (let t = 0; t < n; t++) for (const e of edges(t)) { const l = next.get(e); if (l) l.push(t); else next.set(e, [t]); }
  const round = (t: number): number[] => edges(t).flatMap((e) => next.get(e)!);
  const normal = (t: number): Vector3 => { const [a, b, d] = sides[t]!.map(P) as [Vector3, Vector3, Vector3]; return b.sub(a).cross(d.sub(a)).divideScalar(2); }, solid = Float64Array.from(sides, (_, t) => normal(t).length());
  const flat = (t: number): number => { const [a, b, d] = sides[t]!, F = c.flat; return ((F[b * 2]! - F[a * 2]!) * (F[d * 2 + 1]! - F[a * 2 + 1]!) - (F[d * 2]! - F[a * 2]!) * (F[b * 2 + 1]! - F[a * 2 + 1]!)) / 2; };
  // How many metres one of the game's own numbers is, in each part that hangs together, and which triangles it is wrong for.
  const usual = c.sorts.map((_, k) => { let a = 0, b = 0; for (let t = 0; t < n; t++) if (c.sort[t] === k) { a += solid[t]!; b += Math.abs(flat(t)); } return Math.sqrt(a / Math.max(1e-12, b)); });
  /** Whether each side is about as long on the flat cloth as it is on her. */
  const holds = (t: number, own: number): boolean => [0, 1, 2].every((k) => { const a = sides[t]![k]!, b = sides[t]![(k + 1) % 3]!, long = P(a).distanceTo(P(b)), laid = Math.hypot(c.flat[a * 2]! - c.flat[b * 2]!, c.flat[a * 2 + 1]! - c.flat[b * 2 + 1]!) * own; return laid < long * 2.2 + 0.002 && long < laid * 2.6 + 0.002; });
  const facing = (t: number): number => { const m = normal(t), big = Math.max(Math.abs(m.x), Math.abs(m.y), Math.abs(m.z)); return Math.abs(m.x) === big ? (m.x > 0 ? 2 : -2) : Math.abs(m.y) === big ? (m.y > 0 ? 3 : -3) : m.z > 0 ? 4 : -4; };
  const seen = new Uint8Array(n), wide = new Float64Array(n), side = new Int8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const all = [s];
    seen[s] = 1;
    for (let i = 0; i < all.length; i++) for (const t of round(all[i]!)) if (!seen[t] && c.sort[t] === c.sort[s]) { seen[t] = 1; all.push(t); }
    const own = Math.sqrt(all.reduce((x, t) => x + solid[t]!, 0) / Math.max(1e-12, all.reduce((x, t) => x + Math.abs(flat(t)), 0)));
    for (const t of all) {
      if (!c.sorts[c.sort[t]!]!.box && own < usual[c.sort[t]!]! * 5 && holds(t, own)) { wide[t] = own; side[t] = flat(t) > 0 ? 1 : -1; continue; }
      side[t] = facing(t);
    }
  }
  const at = (v: number, t: number): Place => {
    const s = Math.abs(side[t]!);
    if (s < 2) return [c.flat[v * 2]! * wide[t]!, c.flat[v * 2 + 1]! * wide[t]!];
    const p = P(v);
    return s === 2 ? [p.z, p.y] : s === 3 ? [p.x, p.z] : [p.x, p.y];
  };
  // Where two parts meet, their corners may differ in no more than a normal. Then they are one piece all the same.
  const spots = new Map<string, number>(), same = Uint32Array.from({ length: c.flat.length / 2 }, (_, v) => { const key = P(v).toArray().map((x) => Math.round(x * 5000)).join(); let i = spots.get(key); if (i === undefined) spots.set(key, i = spots.size); return i; });
  const touch = new Map<number, number[]>();
  for (let t = 0; t < n; t++) for (const v of sides[t]!) { const l = touch.get(same[v]!); if (l) l.push(t); else touch.set(same[v]!, [t]); }
  const done = new Uint8Array(n), out: Piece[] = [], CELL = 0.002;
  // Large triangles first, so that a piece starts in its middle. Scraps of the game's own cloth get a second try among themselves.
  const late: number[] = [];
  const order = sides.map((_, i) => i).sort((a, b) => solid[b]! - solid[a]!);
  for (const scraps of [false, true]) {
    for (const t of late) { done[t] = 0; wide[t] = 0; side[t] = facing(t); }
    for (const s of order) {
      if (done[s]) continue;
      const full = new Set<number>(), triangles: number[] = [], places = new Map<number, Place>(), queue = [s], asked = new Set([s]), held = new Map<number, Place>();
      for (let i = 0; i < queue.length; i++) {
        const t = queue[i]!, three = sides[t]!.map((v) => at(v, t)), cells: number[] = [];
        each(three.map(([x, y]) => [x / CELL, y / CELL]) as unknown as Three, 0, (x, y) => { cells.push((y + 32768) * 65536 + x + 32768); });
        const meets = sides[t]!.filter((v, k) => { const o = held.get(same[v]!); return o && Math.hypot(o[0] - three[k]![0], o[1] - three[k]![1]) < 0.0015; }).length;
        if ((i && meets < 2) || cells.filter((k) => full.has(k)).length > Math.max(4, cells.length * 0.25)) { asked.delete(t); continue; }
        for (const k of cells) full.add(k);
        done[t] = 1; triangles.push(t); sides[t]!.forEach((v, k) => { places.set(v, three[k]!); held.set(same[v]!, three[k]!); });
        for (const o of sides[t]!.flatMap((v) => touch.get(same[v]!)!)) if (!done[o] && !asked.has(o) && c.sort[o] === c.sort[s] && side[o] === side[s] && Math.abs(wide[o]! - wide[s]!) < 0.2 * wide[s]! + 1e-9) { asked.add(o); queue.push(o); }
      }
      if (!scraps && Math.abs(side[s]!) === 1 && triangles.length < 4) { for (const t of triangles) { late.push(t); done[t] = 1; } continue; }
      // On its side it may fit a smaller box.
      const spun = (turn: number): { all: Map<number, Place>; low: Place; size: Place } => {
        const x = Math.cos(turn), y = Math.sin(turn), all = new Map([...places].map(([v, p]): [number, Place] => [v, [p[0] * x - p[1] * y, p[0] * y + p[1] * x]])), each = [...all.values()], low: Place = [Math.min(...each.map((p) => p[0])), Math.min(...each.map((p) => p[1]))];
        return { all, low, size: [Math.max(...each.map((p) => p[0])) - low[0], Math.max(...each.map((p) => p[1])) - low[1]] };
      };
      const best = Array.from({ length: 18 }, (_, i) => spun((i * Math.PI) / 36)).reduce((a, b) => (b.size[0] * b.size[1] < a.size[0] * a.size[1] * 0.98 ? b : a));
      out.push({ triangles, at: best.all, low: best.low, size: best.size, sort: c.sorts[c.sort[s]!]!, place: [0, 0], turned: false });
    }
  }
  return out;
}

/** A place for each piece, from the top down, the highest first. */
function pack(pieces: readonly Piece[], fine: number, { width, height }: Pixels, taken: readonly Spot[]): boolean {
  const boxes = pieces.map((p) => { const px = scale(p.sort, fine), more = 1 + rim(p, px) * 2, a = Math.ceil(p.size[0] * px) + more, b = Math.ceil(p.size[1] * px) + more; return { p, a, b, high: Math.min(a, b), long: Math.max(a, b) }; }).sort((x, y) => y.high - x.high || y.long - x.long);
  const floor = new Int32Array(width);
  for (const [x, y, w, h] of taken) for (let i = x; i < x + w; i++) floor[i] = Math.max(floor[i]!, y + h);
  for (const { p, a, b } of boxes) {
    let best = Infinity;
    for (const turned of [a < b, a >= b]) {
      const w = turned ? b : a, h = turned ? a : b;
      for (let x = 0; x + w <= width; x += 2) {
        let top = 0;
        for (let i = x; i < x + w && top + h < best; i++) if (floor[i]! > top) top = floor[i]!;
        if (top + h < best) { best = top + h; p.place = [x, top]; p.turned = turned; }
      }
    }
    if (best > height) return false;
    floor.fill(best, p.place[0], p.place[0] + (p.turned ? b : a));
  }
  return true;
}

/** Every whole place that a triangle covers, or that is less than `over` beside it, and how much of each corner is there. */
function each([a, b, c]: Three, over: number, see: (x: number, y: number, part: [number, number, number]) => void): void {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 1e-9) return;
  const e = ([[b, c], [c, a], [a, b]] as const).map(([p, q]) => ({ p, x: -(q[1] - p[1]) / area, y: (q[0] - p[0]) / area, long: Math.hypot(q[0] - p[0], q[1] - p[1]) / Math.abs(area) }));
  for (let y = Math.ceil(Math.min(a[1], b[1], c[1]) - over - 0.5); y + 0.5 <= Math.max(a[1], b[1], c[1]) + over; y++) for (let x = Math.ceil(Math.min(a[0], b[0], c[0]) - over - 0.5); x + 0.5 <= Math.max(a[0], b[0], c[0]) + over; x++) {
    const part = e.map((s) => (x + 0.5 - s.p[0]) * s.x + (y + 0.5 - s.p[1]) * s.y) as [number, number, number];
    if (part.every((v, i) => v >= -over * e[i]!.long)) see(x, y, part);
  }
}

/** What no piece covers gets the colour beside it, so that the small copies of the picture stay clean. */
function spread({ data, width, height }: Pixels, drawn: Uint8Array): void {
  let edge: number[] = [];
  drawn.forEach((v, i) => { if (v === COVERED || v === BESIDE) edge.push(i); });
  while (edge.length) {
    const more: number[] = [];
    for (const i of edge) {
      const x = i % width;
      for (const k of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width < width * height ? i + width : -1]) if (k >= 0 && drawn[k] === NONE) { drawn[k] = BESIDE; data.copyWithin(k * 4, i * 4, i * 4 + 4); more.push(k); }
    }
    edge = more;
  }
}

// ---- the sums of its shader

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, low = 0, high = 1): number => Math.max(low, Math.min(high, v));
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function hash(x: number, y: number, z: number): number {
  const turn = (v: number, k: number): number => (v << k) | (v >>> (32 - k)), start = 0xdeadbeef + 12 + 13;
  let a = (start + x) | 0, b = (start + y) | 0, c = (start + z) | 0;
  c = ((c ^ b) - turn(b, 14)) | 0; a = ((a ^ c) - turn(c, 11)) | 0; b = ((b ^ a) - turn(a, 25)) | 0; c = ((c ^ b) - turn(b, 16)) | 0;
  a = ((a ^ c) - turn(c, 4)) | 0; b = ((b ^ a) - turn(a, 14)) | 0; c = ((c ^ b) - turn(b, 24)) | 0;
  return c;
}
/** MaterialX's noise, which three.js calls `mx_noise_float`. */
export function noise(x: number, y: number, z: number): number {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = [x - X, y - Y, z - Z] as const, [u, v, w] = f.map((t) => t * t * t * (t * (t * 6 - 15) + 10)) as [number, number, number];
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const a = i & 1, b = (i >> 1) & 1, c = i >> 2, h = hash(X + a, Y + b, Z + c) & 15, px = f[0] - a, py = f[1] - b, pz = f[2] - c, p = h < 8 ? px : py, q = h < 4 ? py : h === 12 || h === 14 ? px : pz;
    sum += ((h & 1 ? -p : p) + (h & 2 ? -q : q)) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  }
  return sum * 0.982;
}

/** Smaller and smaller copies of a square picture that goes on beyond its edges, as numbers from 0 to 1. */
export class Tile {
  readonly #levels: { size: number; data: Float32Array }[];
  /** `coloured`: its first three numbers are a colour, and come out linear. */
  constructor(data: ArrayLike<number>, size: number, coloured = false) {
    const line = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return !coloured ? v : v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    this.#levels = [{ size, data: Float32Array.from(data, (v, i) => (i % 4 < 3 ? line[v]! : v / 255)) }];
    for (let s = size >> 1; s >= 1; s >>= 1) {
      const up = this.#levels.at(-1)!, now = new Float32Array(s * s * 4);
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let k = 0; k < 4; k++) { const i = (y * 2 * up.size + x * 2) * 4 + k; now[(y * s + x) * 4 + k] = (up.data[i]! + up.data[i + 4]! + up.data[i + up.size * 4]! + up.data[i + up.size * 4 + 4]!) / 4; }
      this.#levels.push({ size: s, data: now });
    }
  }
  /** At `u`, `v`, over `wide` of the whole tile. */
  at(u: number, v: number, wide: number): [number, number, number, number] {
    const top = this.#levels[0]!.size, { size, data } = this.#levels[clamp(Math.round(Math.log2(Math.max(1, wide * top))), 0, this.#levels.length - 1)]!;
    const x = u * size - 0.5, y = v * size - 0.5, X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, w = (i: number): number => ((i % size) + size) % size, out: [number, number, number, number] = [0, 0, 0, 0];
    for (const [i, j, p] of [[X, Y, (1 - a) * (1 - b)], [X + 1, Y, a * (1 - b)], [X, Y + 1, (1 - a) * b], [X + 1, Y + 1, a * b]] as const) for (let k = 0; k < 4; k++) out[k]! += data[(w(j) * size + w(i)) * 4 + k]! * p;
    return out;
  }
}
