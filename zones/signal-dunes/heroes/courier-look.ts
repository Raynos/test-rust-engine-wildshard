// The courier's surface as a picture. Signal Dunes has none: its shader paints linen, hide, brass and skin by code, over
// one colour a corner. This lays every piece of her clothes flat, runs the same recipe over it, and keeps what comes out.
import type { BufferAttribute, BufferGeometry, DataTexture } from 'three';
import type { Pixels } from '@engine2/sdk/png';

/** What the game's `MeshBuilder` writes down of itself. Its tubes end in caps, and its panels are plain grids. */
export interface Tube { first: number; end: number; radial: number }
/** One of her corners, as the shader gets it: where it rests, its colour, and what it is made of (0 cloth, 1 leather, 2 metal, 3 skin, 4 glass, 5 eye). */
export interface Point { rest: readonly [number, number, number]; colour: readonly [number, number, number]; kind: number; /** On the cloak: across and down, 0 to 1. */ sheet?: readonly [number, number] }
/** A piece laid flat, in metres. Each three `corners` are a triangle. */
export interface Piece { points: Point[]; flat: Float32Array; corners: Uint32Array; /** Pixels a metre, next to the others. */ fine: number; paint: Painter }
export type Painter = (p: { rest: number[]; colour: number[]; kind: number; sheet: number[] }, wide: number) => [number, number, number, number];
export interface Grid { /** The game's corner for each of ours: where a piece closes, one is there twice. */ from: number[]; flat: Float32Array; corners: Uint32Array; /** The game's triangle for each of ours. */ triangle: Uint32Array }

const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Takes the body apart into the grids it was sewn from. */
export function grids(g: BufferGeometry, tubes: readonly Tube[]): Grid[] {
  const position = g.getAttribute('position') as BufferAttribute, index = g.index!.array, n = position.count, P = (v: number): [number, number, number] => [position.getX(v), position.getY(v), position.getZ(v)], apart = (a: number, b: number): number => { const p = P(a), q = P(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  const tubeOf = new Int32Array(n).fill(-1);
  tubes.forEach((t, i) => tubeOf.fill(i, t.first, t.end));
  // Panels: whatever hangs together outside of the tubes.
  const up = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; } return i; };
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => top(index[i + k]!)) as [number, number, number], low = Math.min(a, b, c); up[a] = up[b] = up[c] = low; }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < index.length; i += 3) { const tube = tubeOf[index[i]!]!, key = tube >= 0 ? -1 - tube : top(index[i]!), list = groups.get(key); if (list) list.push(i / 3); else groups.set(key, [i / 3]); }
  const last = new Map<number, number>();
  for (let i = 0; i < n; i++) last.set(top(i), i);

  return [...groups].map(([key, triangles]): Grid => {
    let first: number, across: number, rows: number, round: boolean, caps = n;
    if (key < 0) {
      const t = tubes[-1 - key]!;
      [first, across, round] = [t.first, t.radial, true];
      rows = Math.floor((t.end - t.first) / across); caps = first + rows * across;
    } else {
      const three = [0, 1, 2].map((k) => index[triangles[0]! * 3 + k]! - key).sort((a, b) => a - b);
      [first, across] = [key, three[2]!];
      rows = (last.get(key)! - key + 1) / across;
      const cells = triangles.length / 2 / (rows - 1);
      round = cells === across;
      if (three[0] !== 0 || three[1] !== 1 || !Number.isInteger(rows) || !(round || cells === across - 1)) throw new Error(`The piece at ${key} of the courier isn't a grid`);
    }
    // How far along each column and row lies: the middle over the others, and a wide one counts for more.
    const at = (c: number, r: number): number => first + r * across + (c % across), cells = round ? across : across - 1;
    const along = (count: number, other: number, far: (i: number, k: number) => number): number[] => { const out = [0]; for (let i = 0; i < count; i++) { let sum = 0, most = 0; for (let k = 0; k < other; k++) { const d = far(i, k); sum += d; most = Math.max(most, d); } out.push(out[i]! + (sum / other + most) / 2); } return out; };
    const xs = along(cells, rows, (c, r) => apart(at(c, r), at(c + 1, r))), ys = along(rows - 1, across, (r, c) => apart(at(c, r), at(c, r + 1)));
    const from: number[] = [], flat: number[] = [], corners: number[] = [], own = new Map<string, number>();
    const corner = (v: number, x: number, y: number): number => { const k = `${v} ${x} ${y}`; let i = own.get(k); if (i === undefined) { own.set(k, i = from.length); from.push(v); flat.push(x, y); } return i; };
    for (const t of triangles) {
      const three = [0, 1, 2].map((k) => index[t * 3 + k]!), on = three.filter((v) => v < caps), cs = on.map((v) => (v - first) % across), wraps = round && Math.max(...cs) - Math.min(...cs) > across / 2;
      const col = (v: number): number => { const c = (v - first) % across; return wraps && c === 0 ? across : c; };
      for (const v of three) {
        if (v < caps) { corners.push(corner(v, xs[col(v)]!, ys[Math.floor((v - first) / across)]!)); continue; }
        // The middle of a cap: once for each of its triangles, beyond the ring that it closes.
        const row = Math.floor((on[0]! - first) / across), away = apart(on[0]!, v);
        corners.push(corner(v, (xs[col(on[0]!)]! + xs[col(on[1]!)]!) / 2, row * 2 < rows ? ys[row]! - away : ys[row]! + away));
      }
    }
    return { from, flat: Float32Array.from(flat), corners: Uint32Array.from(corners), triangle: Uint32Array.from(triangles) };
  });
}

/** A picture that repeats, seen from any distance: each next one is half as large. */
class Noise {
  readonly #sizes: { n: number; data: Float32Array }[] = [];
  constructor(t: DataTexture) {
    const { data, width: n } = t.image as unknown as { data: Uint8Array; width: number };
    this.#sizes.push({ n, data: Float32Array.from(data, (v) => v / 255) });
    for (let a = this.#sizes[0]!; a.n > 1; a = this.#sizes.at(-1)!) {
      const half = a.n / 2, out = new Float32Array(half * half * 4);
      for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let k = 0; k < 4; k++) out[(y * half + x) * 4 + k] = (a.data[(y * 2 * a.n + x * 2) * 4 + k]! + a.data[(y * 2 * a.n + x * 2 + 1) * 4 + k]! + a.data[((y * 2 + 1) * a.n + x * 2) * 4 + k]! + a.data[((y * 2 + 1) * a.n + x * 2 + 1) * 4 + k]!) / 4;
      this.#sizes.push({ n: half, data: out });
    }
  }
  /** `wide` is how much of the picture one look takes in. */
  at(u: number, v: number, wide: number): [number, number, number, number] {
    const level = Math.max(0, Math.min(this.#sizes.length - 1, Math.log2(Math.max(1e-9, wide * this.#sizes[0]!.n)))), low = Math.floor(level), part = level - low, out: [number, number, number, number] = [0, 0, 0, 0];
    for (const [s, share] of [[this.#sizes[low]!, 1 - part], [this.#sizes[Math.min(low + 1, this.#sizes.length - 1)]!, part]] as const) {
      if (share <= 0) continue;
      const x = u * s.n - 0.5, y = v * s.n - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, w = (i: number): number => ((i % s.n) + s.n) % s.n;
      for (const [i, j, f] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]] as const) { const o = (w(j) * s.n + w(i)) * 4; for (let k = 0; k < 4; k++) out[k]! += s.data[o + k]! * f * share; }
    }
    return out;
  }
}

/** Part of the way from clean to as dusty as the sand makes her. She starts at 0.13 there, and a few hundred steps later it is this. */
const DUST = 0.45;

/** `fabric()` of humanoidBody.ts and the needlework of cloth.ts, for the colour only. Threads finer than a pixel fade there too, so they are left out. */
export function painters(noise: DataTexture, hide: DataTexture): { body: Painter; cloak: Painter; lining: Painter } {
  const N = new Noise(noise), H = new Noise(hide);
  const body: Painter = ({ rest: [x, y, z], colour, kind }, wide) => {
    const cloth = 1 - smooth(0.3, 0.7, kind), leather = smooth(0.3, 0.7, kind) * (1 - smooth(1.3, 1.7, kind)), metal = smooth(1.3, 1.7, kind) * (1 - smooth(2.3, 2.7, kind)), skin = smooth(2.3, 2.7, kind) * (1 - smooth(3.3, 3.7, kind));
    const n = (u: number, v: number, k: number): [number, number, number, number] => N.at(u, v, wide * k), fx = x! + z! * 0.6, fy = y!;
    const broad = n(x! * 2.3 + z! * 1.7, y! * 2.3 + z! * 1.7, 2.3), slubs = n(fx * 13, fy * 1.1, 5), weft = n(fx * 1.4, fy * 19, 6), grain = n(fx * 46, fy * 46, 46);
    const hx = x! + 0.7 * z!, hy = y! - 0.37 * z!, hides = H.at(hx * 6.4, hy * 5.2, wide * 5.8), scuff = H.at(hy * 2.4 + 0.29, hx * 2.9 + 0.29, wide * 2.6), rub = smooth(0.56, 0.91, hides[3] * 0.55 + scuff[3] * 0.65);
    const tone = (1 + cloth * (-0.07 + 0.07 * broad[0] + 0.13 * (slubs[1] - 0.5) + 0.1 * (weft[2] - 0.5))) * mix(1, (1.13 + 0.53 * (hides[3] - 0.5) + 0.43 * (scuff[3] - 0.5)) * hides[2] * scuff[2], leather);
    let c = colour.map((v, k) => (v * tone + [0.075, 0.041, 0.021][k]! * rub * leather) * (1 + cloth * (0.19 * (scuff[3] - 0.42) + 0.19 * (slubs[0] - 0.42))) * (1 + skin * 0.1 * (grain[1] - 0.5)) * (1 + metal * 0.16 * (grain[2] - 0.5)));
    // Dust gathers low.
    const height = y! + 0.056 * (scuff[3] - 0.46) + 0.02 * (grain[1] - 0.5), dark = smooth(0.024, 0.12, c[0]! * 0.25 + c[1]! * 0.65 + c[2]! * 0.1);
    const dust = (1 - smooth(0.008, 0.31 + 0.27 * DUST, height)) * (0.023 + 0.213 * DUST) * (0.36 + 0.65 * hides[3] + weft[2] * 0.27) * (0.36 + 0.64 * scuff[2]) * (1 - metal);
    c = c.map((v, k) => mix(v, [0.46, 0.285, 0.14][k]! * (0.56 + 0.44 * dark), dust));
    return [c[0]!, c[1]!, c[2]!, 1];
  };
  const hem = (u: number, v: number, wide: number): { far: [number, number, number, number]; there: number } => { const far = N.at(u * 3.1, 0.37, wide * 5), near = N.at(u * 17, 0.71, wide * 27); return { far, there: v > 0.972 - 0.05 * far[0] * far[0] - 0.016 * near[1] ? 0 : 1 }; };
  const cloak: Painter = (p, wide) => {
    const [u, v] = p.sheet as [number, number], { there } = hem(u, v, wide), base = body(p, wide).slice(0, 3), step = (a: number, b: number, x: number): number => smooth(a, b, x);
    const band = step(0.835, 0.842, v) * (1 - step(0.918, 0.925, v)), bu = u * 11 - Math.floor(u * 11) - 0.5, bv = (v - 0.88) / 0.08, off = Math.abs(bu) + Math.abs(bv), lozenge = 1 - step(0.3, 0.36, off), dot = 1 - step(0.07, 0.11, off);
    const line = step(0.805, 0.809, v) * (1 - step(0.817, 0.821, v)), side = (1 - step(0.018, 0.024, Math.min(u, 1 - u))) * (1 - step(0.93, 0.95, v));
    // The star on the back: eight points in a ring.
    const sx = (u - 0.5) * (0.62 + 0.43 * v), sy = (v - 0.47) * 0.86, sr = Math.hypot(sx, sy), sa = Math.atan2(sx, sy), points = Math.abs(Math.cos(sa * 2)) ** 5 * 0.082 + Math.abs(Math.sin(sa * 2)) ** 9 * 0.046 + 0.018;
    const star = (1 - step(points - 0.004, points + 0.004, sr)) * step(points - 0.02, points - 0.012, sr), core = 1 - step(0.012, 0.018, sr), ring = 1 - step(0.003, 0.006, Math.abs(sr - 0.105)), stitch = 0.75 + 0.25 * Math.sin((u + v) * 900);
    const c = base.map((b, k) => mix(mix(mix(b, [0.62, 0.7, 0.84][k]! * stitch, Math.min(1, star + core + ring) * 0.36), [0.86, 0.56, 0.13][k]! * stitch, Math.min(1, band + line + side)), b * 0.75, band * lozenge * (1 - dot)));
    return [c[0]!, c[1]!, c[2]!, there];
  };
  const lining: Painter = (p, wide) => { const [u, v] = p.sheet as [number, number], { far, there } = hem(u, v, wide), k = 0.8 + 0.4 * far[1]; return [0.42 * k, 0.17 * k, 0.1 * k, there]; };
  return { body, cloak, lining };
}

/** Pixels between two pieces, so that neighbours don't run into each other from afar. */
const GAP = 4;
/** Looks at each pixel in so many places each way. */
const LOOKS = 3;

/** All pieces in one picture as large as they fit, with a white spot. Gives each piece's places in it, 0 to 1. */
export function lay(pieces: readonly Piece[], width: number, height: number): { picture: Pixels; uv: Float32Array[]; white: [number, number]; perMetre: number } {
  const boxes = pieces.map((p) => { let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.flat.length; i += 2) { x0 = Math.min(x0, p.flat[i]!); x1 = Math.max(x1, p.flat[i]!); y0 = Math.min(y0, p.flat[i + 1]!); y1 = Math.max(y1, p.flat[i + 1]!); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; });
  const size = (scale: number): { w: number; h: number; turned: boolean }[] => [...boxes.map((b, i) => { const k = scale * pieces[i]!.fine, w = Math.max(2, b.w * k), h = Math.max(2, b.h * k); return h > w ? { w: h, h: w, turned: true } : { w, h, turned: false }; }), { w: 8, h: 8, turned: false }];
  /** Each one as low as it goes, the highest first. */
  const pack = (scale: number): { x: number; y: number; w: number; h: number; turned: boolean }[] | undefined => {
    const sizes = size(scale), sky = new Int32Array(width), out: { x: number; y: number; w: number; h: number; turned: boolean }[] = [];
    for (const i of sizes.map((_, i) => i).sort((a, b) => sizes[b]!.h - sizes[a]!.h || sizes[b]!.w - sizes[a]!.w)) {
      const s = sizes[i]!, w = Math.ceil(s.w) + GAP, h = Math.ceil(s.h) + GAP;
      let best = -1, low = Infinity;
      for (let x = 0; x + w <= width; x++) { let y = 0; for (let k = x; k < x + w && y < low; k++) y = Math.max(y, sky[k]!); if (y < low) { low = y; best = x; } }
      if (best < 0 || low + h > height) return undefined;
      sky.fill(low + h, best, best + w);
      out[i] = { x: best + GAP / 2, y: low + GAP / 2, ...s };
    }
    return out;
  };
  let good = 50, bad = 4000;
  if (!pack(good)) throw new Error('The courier\'s clothes don\'t fit into the picture');
  while (bad - good > 2) { const half = (good + bad) / 2; if (pack(half)) good = half; else bad = half; }
  const places = pack(good)!, sum = new Float64Array(width * height * 4), looks = new Uint16Array(width * height), uv: Float32Array[] = [];

  pieces.forEach((p, i) => {
    const b = boxes[i]!, at = places[i]!, long = at.turned ? at.h : at.w, high = at.turned ? at.w : at.h, own = new Float32Array(p.flat.length), wide = 1 / (good * p.fine * LOOKS);
    for (let k = 0; k < p.flat.length; k += 2) { const x = b.w ? (p.flat[k]! - b.x) / b.w * long : long / 2, y = b.h ? (p.flat[k + 1]! - b.y) / b.h * high : high / 2; own.set(at.turned ? [at.x + y, at.y + x] : [at.x + x, at.y + y], k); }
    for (let t = 0; t < p.corners.length; t += 3) {
      const three = [0, 1, 2].map((k) => p.corners[t + k]!), [ax, ay, bx, by, cx, cy] = three.flatMap((v) => [own[v * 2]! * LOOKS, own[v * 2 + 1]! * LOOKS]) as [number, number, number, number, number, number], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const pts = three.map((v) => p.points[v]!);
      for (let y = Math.ceil(Math.min(ay, by, cy) - 0.5); y + 0.5 <= Math.max(ay, by, cy); y++) for (let x = Math.ceil(Math.min(ax, bx, cx) - 0.5); x + 0.5 <= Math.max(ax, bx, cx); x++) {
        const u = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / area, v = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / area, w = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        const of = (get: (q: Point) => readonly number[]): number[] => { const [q, r, s] = pts.map(get) as [number[], number[], number[]]; return q.map((o, k) => o * w + r[k]! * u + s[k]! * v); };
        const c = p.paint({ rest: of((q) => q.rest), colour: of((q) => q.colour), kind: of((q) => [q.kind])[0]!, sheet: pts[0]!.sheet ? of((q) => q.sheet!) : [] }, wide), o = Math.floor(y / LOOKS) * width + Math.floor(x / LOOKS);
        for (let k = 0; k < 4; k++) sum[o * 4 + k]! += c[k]!;
        looks[o]!++;
      }
    }
    uv.push(own.map((v, k) => v / (k % 2 ? height : width)));
  });

  const picture: Pixels = { width, height, data: new Uint8Array(width * height * 4) }, shown = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v) <= 0.0031308 ? Math.max(0, v) * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  let filled = Uint8Array.from(looks, (n, i) => { if (!n) return 0; for (let k = 0; k < 3; k++) picture.data[i * 4 + k] = shown(sum[i * 4 + k]! / n); picture.data[i * 4 + 3] = Math.round(sum[i * 4 + 3]! / n * 255); return 1; });
  // Every piece grows over the gap round it, until nothing is left empty.
  for (let round = 0; round < 24; round++) {
    const next = filled.slice();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const o = y * width + x;
      if (filled[o]) continue;
      let n = 0; const c = [0, 0, 0, 0];
      for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(width - 1, x + 1); i++) if (filled[j * width + i]) { n++; for (let k = 0; k < 4; k++) c[k]! += picture.data[(j * width + i) * 4 + k]!; }
      if (n) { next[o] = 1; for (let k = 0; k < 4; k++) picture.data[o * 4 + k] = Math.round(c[k]! / n); }
    }
    filled = next;
  }
  filled.forEach((f, o) => { if (!f) picture.data.set([90, 70, 50, 255], o * 4); });
  const spot = places.at(-1)!;
  for (let y = spot.y - 2; y < spot.y + spot.h + 2; y++) for (let x = spot.x - 2; x < spot.x + spot.w + 2; x++) picture.data.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4);
  return { picture, uv, white: [(spot.x + spot.w / 2) / width, (spot.y + spot.h / 2) / height], perMetre: good };
}
