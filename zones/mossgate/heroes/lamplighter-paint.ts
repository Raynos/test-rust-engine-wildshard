// The lamplighter's colours in one picture. Mossgate has none: each corner has a colour, and the shader washes
// it and drags a dry brush over it (`hide: 5` in its render/toon.ts). Here every triangle gets a place in a picture,
// and what the shader would show there at rest is painted in.
import { Triangle, Vector3 } from 'three';
import type { Pixels } from '@engine2/sdk/png';

export interface Skin {
  index: Uint32Array;
  /** At rest, three numbers a corner. */
  position: Float32Array;
  /** Linear, three a corner. Below 0 in blue, red and green are a place in the painted eyes. */
  colour: Float32Array;
}
export interface Brush { eyes: { data: Uint8Array; width: number; height: number }; vnoise(x: number, y: number, seed: number): number }
export interface Painted {
  picture: Pixels;
  /** Which of the skin's corners each new corner was, its place in the picture, and the triangles in the old order. */
  from: number[]; uv: Float32Array; index: Uint32Array;
  /** Pixels a metre. */
  fine: number;
}

/** The picture holds colours divided by this, so that the lightest strokes still fit; the paint multiplies by it. */
export const HEADROOM = 1.36;
/** So many pixels round a piece have its colours too, for the smaller sizes of the picture. */
const MARGIN = 3;
/** A piece bends at most so far from its middle. */
const BEND = Math.cos((52 * Math.PI) / 180);

/** `free` is a square at the top left, in pixels, that stays white. The eyes lie next to it. */
export function paint(skin: Skin, brush: Brush, size: number, free: number): Painted {
  const { index, position, colour } = skin, count = index.length / 3, at = (v: number): Vector3 => new Vector3().fromArray(position, v * 3);
  const isEye = (t: number): boolean => colour[index[t * 3]! * 3 + 2]! < 0;
  const facing = Array.from({ length: count }, (_, t) => new Triangle(at(index[t * 3]!), at(index[t * 3 + 1]!), at(index[t * 3 + 2]!)).getNormal(new Vector3()));
  const edge = (t: number, k: number): string => { const a = index[t * 3 + k]!, b = index[t * 3 + (k + 1) % 3]!; return a < b ? `${a} ${b}` : `${b} ${a}`; };

  // ---- pieces: triangles that touch and face much the same way
  const beside = new Map<string, number[]>();
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) { const key = edge(t, k), list = beside.get(key); if (list) list.push(t); else beside.set(key, [t]); }
  const piece = new Int32Array(count).fill(-1), pieces: { of: number[]; way: Vector3 }[] = [];
  for (let seed = 0; seed < count; seed++) {
    if (piece[seed]! >= 0 || isEye(seed)) continue;
    const of = [seed], way = facing[seed]!.clone(), sum = way.clone();
    piece[seed] = pieces.length;
    for (let i = 0; i < of.length; i++) for (let k = 0; k < 3; k++) for (const o of beside.get(edge(of[i]!, k))!) {
      if (piece[o]! >= 0 || isEye(o) || facing[o]!.dot(way) < BEND) continue;
      piece[o] = pieces.length; of.push(o); sum.add(facing[o]!); way.copy(sum).normalize();
    }
    pieces.push({ of, way });
  }

  // ---- flat, each as it looks from the front, turned so that it lies long
  const flat = pieces.map(({ of, way }) => {
    const x = (Math.abs(way.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).cross(way).normalize(), y = new Vector3().crossVectors(way, x), own = [...new Set(of.flatMap((t) => [...index.subarray(t * 3, t * 3 + 3)]))];
    let best: { wide: number; high: number; to: Map<number, [number, number]> } | undefined;
    for (let turn = 0; turn < 12; turn++) {
      const c = Math.cos((turn * Math.PI) / 12), s = Math.sin((turn * Math.PI) / 12), to = new Map(own.map((v): [number, [number, number]] => { const p = at(v), u = p.dot(x), w = p.dot(y); return [v, [u * c + w * s, w * c - u * s]]; })), all = [...to.values()];
      const lo = [0, 1].map((k) => Math.min(...all.map((p) => p[k]!))), hi = [0, 1].map((k) => Math.max(...all.map((p) => p[k]!))), wide = hi[0]! - lo[0]!, high = hi[1]! - lo[1]!;
      if (best && wide * high >= best.wide * best.high) continue;
      for (const p of all) { p[0] -= lo[0]!; p[1] -= lo[1]!; }
      best = { wide, high, to };
    }
    const b = best!;
    if (b.high > b.wide) { for (const p of b.to.values()) p.reverse(); [b.wide, b.high] = [b.high, b.wide]; }
    return b;
  });
  // ---- in rows, the highest first, as large as they fit
  const { eyes } = brush, taken = [free + eyes.width * 2 + MARGIN, eyes.height * 2 + MARGIN] as const, order = flat.map((_, i) => i).sort((a, b) => flat[b]!.high - flat[a]!.high);
  const pack = (fine: number): [number, number][] | undefined => {
    const out: [number, number][] = [];
    let x: number = taken[0], y = 0, row = 0;
    for (const i of order) {
      const wide = Math.ceil(flat[i]!.wide * fine) + 1 + MARGIN * 2, high = Math.ceil(flat[i]!.high * fine) + 1 + MARGIN * 2;
      if (x + wide > size) { y += row; x = y < taken[1] ? taken[0] : 0; row = 0; }
      if (x + wide > size || y + high > size) return undefined;
      out[i] = [x + MARGIN, y + MARGIN]; x += wide; row = Math.max(row, high);
    }
    return out;
  };
  let fine = 100, places = pack(fine);
  if (!places) throw new Error('The picture is too small');
  for (let step = 512; step >= 1; step /= 2) { const more = pack(fine + step); if (more) { fine += step; places = more; } }

  const from: number[] = [], uvs: number[] = [], out = new Uint32Array(index.length), known = new Map<string, number>();
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) {
    const v = index[t * 3 + k]!, p = piece[t]!, key = `${v} ${p}`;
    let n = known.get(key);
    if (n === undefined) {
      known.set(key, n = from.length); from.push(v);
      if (p < 0) uvs.push((free + colour[v * 3]! * eyes.width * 2) / size, (colour[v * 3 + 1]! * eyes.height * 2) / size);
      else { const [x, y] = flat[p]!.to.get(v)!; uvs.push((places[p]![0] + 0.5 + x * fine) / size, (places[p]![1] + 0.5 + y * fine) / size); }
    }
    out[t * 3 + k] = n;
  }

  // ---- the paint
  const light = new Float32Array(size * size * 3), done = new Uint8Array(size * size), noise = clouds(brush);
  // First what lies inside, then a little beyond the edges, where there is nothing yet.
  for (const beyond of [0, MARGIN]) for (let t = 0; t < count; t++) {
    const c = [0, 1, 2].map((k) => out[t * 3 + k]!), [ax, bx, cx] = c.map((n) => uvs[n * 2]! * size - 0.5) as [number, number, number], [ay, by, cy] = c.map((n) => uvs[n * 2 + 1]! * size - 0.5) as [number, number, number], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const v3 = c.map((q) => from[q]!), own = isEye(t);
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - beyond)); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy) + beyond)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - beyond)); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx) + beyond)); x++) {
      const o = y * size + x;
      if (done[o]) continue;
      let b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, d = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area, a = 1 - b - d;
      if (a < -1e-6 || b < -1e-6 || d < -1e-6) {
        if (!beyond) continue;
        a = Math.max(0, a); b = Math.max(0, b); d = Math.max(0, d);
        const sum = a + b + d;
        a /= sum; b /= sum; d /= sum;
        if (Math.hypot(a * ax + b * bx + d * cx - x, a * ay + b * by + d * cy - y) > beyond) continue;
      }
      done[o] = 1;
      const mix = (list: Float32Array, k: number): number => list[v3[0]! * 3 + k]! * a + list[v3[1]! * 3 + k]! * b + list[v3[2]! * 3 + k]! * d;
      const strokes = brushed(noise, mix(position, 0), mix(position, 1), mix(position, 2), facing[t]!);
      for (let k = 0; k < 3; k++) light[o * 3 + k] = (own ? smoothly(eyes, mix(colour, 0), mix(colour, 1), k) : mix(colour, k)) * strokes;
    }
  }
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let o = 0; o < size * size; o++) if (done[o]) for (let k = 0; k < 3; k++) data[o * 4 + k] = shown(light[o * 3 + k]! / HEADROOM);
  return { picture: { data, width: size, height: size }, from, uv: Float32Array.from(uvs), index: out, fine };
}

/** What `hide: 5` multiplies the colour by: an uneven wash, and strokes that run down the cloth. */
function brushed(noise: (u: number, v: number) => number, x: number, y: number, z: number, n: Vector3): number {
  const wash = 1 + (noise(x * 0.83 + z * 0.61, y * 0.83 + z * 0.61) - 0.5) * 0.2;
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), [u, v] = ay > ax && ay > az ? [x, z] : ax > az ? [z, y] : [x, y];
  return wash * (1 + (noise(u * 2.6 + 0.43, v * 0.21 + 0.43) - 0.5) * 0.42);
}

/** The first channel of Mossgate's noise, which repeats (its world/maps.ts). */
function clouds({ vnoise }: Brush): (u: number, v: number) => number {
  const Q = 128, tile = (x: number, y: number, per: number, seed: number): number => { const u = x / per, v = y / per; return vnoise(x, y, seed) * (1 - u) * (1 - v) + vnoise(x - per, y, seed) * u * (1 - v) + vnoise(x, y - per, seed) * (1 - u) * v + vnoise(x - per, y - per, seed) * u * v; };
  const all = Float32Array.from({ length: Q * Q }, (_, k) => { const x = ((k % Q) / Q) * 6, y = (Math.floor(k / Q) / Q) * 6; return Math.round(Math.max(0, Math.min(1, tile(x, y, 6, 401) * 0.6 + tile(x * 2, y * 2, 12, 408) * 0.28 + tile(x * 4, y * 4, 24, 414) * 0.12)) * 255); });
  const lo = all.reduce((a, b) => Math.min(a, b)), hi = all.reduce((a, b) => Math.max(a, b)), get = (x: number, y: number): number => (all[(((y % Q) + Q) % Q) * Q + (((x % Q) + Q) % Q)]! - lo) / (hi - lo);
  return (u, v) => { const x = u * Q - 0.5, y = v * Q - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return (get(i, j) * (1 - f) + get(i + 1, j) * f) * (1 - g) + (get(i, j + 1) * (1 - f) + get(i + 1, j + 1) * f) * g; };
}
const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const shown = (v: number): number => { const c = Math.max(0, Math.min(1, v)); return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255); };
function smoothly(p: { data: Uint8Array; width: number; height: number }, u: number, v: number, k: number): number {
  const x = Math.max(0, Math.min(p.width - 1, u * p.width - 0.5)), y = Math.max(0, Math.min(p.height - 1, v * p.height - 0.5)), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const get = (a: number, b: number): number => linear(p.data[(Math.min(p.height - 1, b) * p.width + Math.min(p.width - 1, a)) * 4 + k]! / 255);
  return (get(i, j) * (1 - f) + get(i + 1, j) * f) * (1 - g) + (get(i, j + 1) * (1 - f) + get(i + 1, j + 1) * f) * g;
}
