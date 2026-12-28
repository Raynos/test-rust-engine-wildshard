// Cloth and light hung up by people with something to be glad of: the railway's flags, strings of
// pennants and of paper lanterns over a street, flowers in tubs and boxes, washing on a line. All of it
// still pieces modelled into a builder; nothing here hangs a real light.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { baulk, slab, wire } from './joinery.ts';
import { WOOD } from './town.ts';
import { soft } from '../../../cuts/soft.ts';

type V3 = [number, number, number];
/** The railway's colours, on its flags and on the map. */
export const RAIL_GOLD = 0xefbb49;
export const RAIL_GREEN = 0x147553;
const TWINE = 0x3a2c20;

/** Two folds, a yellow stripe and a swallowtail, on a pole of its own. */
export function flag(m: MeshBuilder, x: number, z: number, h: number, yaw: number): void {
  m.push().translate(x, 0, z).rotate(0, yaw, 0);
  m.cyl(0, -0.15, h, 0, 0.067, 0.045, 7, 0x805033);
  m.blob(0, h, 0, 0.09, 0.12, 0.09, 6, 3, RAIL_GOLD);
  m.translate(0, h - 0.12, 0);
  for (const [top, bottom, col] of [[0, -0.35, RAIL_GREEN], [-0.35, -0.51, RAIL_GOLD], [-0.51, -0.86, RAIL_GREEN]] as const) {
    const tip = (y: number) => 1.22 + Math.abs(y + 0.43) * 0.88;
    m.poly([[0, top, 0], [0.75, top - 0.1, 0.19], [0.75, bottom - 0.1, 0.19], [0, bottom, 0]], col, 0, 0, true);
    m.poly([[0.75, top - 0.1, 0.19], [tip(top), top - 0.04, 0.04], [tip(bottom), bottom - 0.04, 0.04], [0.75, bottom - 0.1, 0.19]], col, 0, 0, true);
  }
  m.pop();
}

/**
 * A long banner on a staff that stands straight out of a wall (the wall is the plane z = 0, the staff runs along
 * +z at height y): read by whoever looks along the street.
 */
export function banner(m: MeshBuilder, x: number, y: number, out: number, w: number, h: number, cols: readonly [Col, Col], seed = 1): void {
  const rng = new Rng(seed * 31 + 7);
  wire(m, [x, y - 0.12, -0.1], [x, y + 0.04, out + w + 0.18], 0.032, 0x805033);
  m.blob(x, y + 0.05, out + w + 0.22, 0.06, 0.06, 0.07, 6, 3, RAIL_GOLD, 0.5);
  const sway = (rng.next() - 0.5) * 0.24;
  const N = 4;
  const at = (k: number, t: number): V3 => [x + sway * k * k + 0.06 * Math.sin(k * 5 + t * 4 + seed), y - 0.02 - h * k, out + w * t];
  const row = (t0: number, t1: number, col: Col): void => {
    for (let i = 0; i < N; i++) {
      const [a, b] = [i / N, (i + 1) / N];
      // (its foot is cut to a swallowtail)
      const drop = (t: number, k: number): V3 => (k === 1 ? at(1 + 0.12 * Math.abs(t - 0.5) * 2, t) : at(k, t));
      m.poly([at(a, t0), drop(t0, b), drop(t1, b), at(a, t1)], shade(col, 1.05 - 0.12 * ((i + seed) % 2)), 0, 0, true);
    }
  };
  row(0, 0.34, cols[0]);
  row(0.34, 0.5, cols[1]);
  row(0.5, 0.66, cols[1]);
  row(0.66, 1, cols[0]);
}

/** Points of a line that hangs `sag` in its middle. */
export function hang(a: V3, b: V3, sag: number, n: number): V3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  });
}

/** Three-cornered flags along a hanging line. */
export function pennants(m: MeshBuilder, a: V3, b: V3, sag: number, cols: readonly Col[], step = 0.62, size = 0.46): void {
  const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
  const p = hang(a, b, sag, n);
  for (let i = 0; i < n; i++) {
    const [u, v] = [p[i]!, p[i + 1]!];
    wire(m, u, v, 0.011, TWINE);
    const k = 0.14;
    const l: V3 = [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
    const r: V3 = [v[0] - (v[0] - u[0]) * k, v[1] - (v[1] - u[1]) * k, v[2] - (v[2] - u[2]) * k];
    const swing = 0.1 * Math.sin(i * 2.3 + a[2]);
    const [dx, dz] = [v[2] - u[2], u[0] - v[0]];
    const d = Math.hypot(dx, dz) || 1;
    m.poly([l, [(l[0] + r[0]) / 2 + (dx / d) * swing, (l[1] + r[1]) / 2 - size, (l[2] + r[2]) / 2 + (dz / d) * swing], r], cols[i % cols.length]!, 0, 0, true);
  }
}

/** A long cloth in the railway's colours hung down a wall from a pole: its top at the origin, facing +z, seen from across a canyon. */
export function drop(m: MeshBuilder, w: number, h: number, seed = 1): void {
  wire(m, [-w / 2 - 0.2, 0, 0], [w / 2 + 0.2, 0, 0], 0.045, 0x805033);
  for (const s of [-1, 1]) m.blob(s * (w / 2 + 0.24), 0, 0, 0.09, 0.09, 0.09, 6, 3, RAIL_GOLD, 0.5);
  const N = Math.max(4, Math.round(h / 1.1));
  const at = (k: number, t: number): V3 => [(t - 0.5) * w * (1 - 0.05 * k), -h * k, 0.05 + 0.14 * k * Math.sin(k * 7 + seed) + 0.05 * Math.sin(t * 9 + k * 4 + seed)];
  for (const [t0, t1, col] of [[0, 0.32, RAIL_GREEN], [0.32, 0.5, RAIL_GOLD], [0.5, 0.68, RAIL_GOLD], [0.68, 1, RAIL_GREEN]] as const)
    for (let i = 0; i < N; i++) {
      const foot = (t: number): V3 => at(i + 1 === N ? 1 - 0.1 * (1 - Math.abs(t - 0.5) * 2) : (i + 1) / N, t);
      m.poly([at(i / N, t0), foot(t0), foot(t1), at(i / N, t1)], shade(col, 1.06 - 0.13 * ((i + seed) % 2)), 0, 0, true);
    }
}

/** Paper lanterns along a hanging line: they glow, and light nothing. `size`: bigger ones, to be seen from far off. */
export function lanterns(m: MeshBuilder, a: V3, b: V3, sag: number, step = 1.9, size = 1): void {
  const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
  const p = hang(a, b, sag, n);
  const glow: Col[] = [[2.3, 1.2, 0.42], [2.1, 0.72, 0.3], [2.4, 1.55, 0.72]];
  for (let i = 0; i < n; i++) {
    wire(m, p[i]!, p[i + 1]!, 0.011, TWINE);
    if (!i) continue;
    const [x, y, z] = p[i]!;
    m.push().translate(x, y, z).scale(size);
    m.blob(0, -0.24, 0, 0.17, 0.17, 0.17, 7, 4, glow[i % 3]);
    m.cyl(0, -0.1, -0.05, 0, 0.075, 0.075, 6, TWINE);
    m.cyl(0, -0.43, -0.38, 0, 0.075, 0.075, 6, TWINE);
    m.pop();
  }
}

const BLOOMS: readonly Col[] = [0xc23a2a, 0xe8b23c, 0xe6dcc6, 0xb0486e, 0xd4682c];
function blooms(m: MeshBuilder, x0: number, x1: number, y: number, z: number, deep: number, n: number, seed: number): void {
  const rng = new Rng(seed * 53 + 11);
  const main = BLOOMS[seed % BLOOMS.length]!;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    m.blob(x, y + 0.05, z, (x1 - x0) / n / 1.5, 0.13 + 0.05 * rng.next(), deep, 5, 3, shade(0x4f6b3a, 0.8 + 0.4 * rng.next()));
    for (let j = 0; j < 3; j++) m.blob(x + (rng.next() - 0.5) * 0.24, y + 0.15 + 0.07 * rng.next(), z + (rng.next() - 0.3) * deep, 0.055, 0.05, 0.055, 5, 2, shade(j === 2 && rng.chance(0.4) ? rng.pick(BLOOMS) : main, 0.95 + 0.25 * rng.next()));
  }
}

/** A box of flowers `w` long, its back to the wall at z = 0. */
export function flowerBox(m: MeshBuilder, x: number, y: number, z: number, w: number, seed: number): void {
  m.push().translate(x, y, z);
  slab(m, 0, 0.11, 0.13, w, 0.2, 0.24, shade(WOOD.tan, 0.95), 'xXyYzZ');
  blooms(m, -w / 2 + 0.05, w / 2 - 0.05, 0.2, 0.13, 0.13, Math.max(2, Math.round(w / 0.3)), seed);
  m.pop();
}

/** Half a barrel of flowers. */
export function flowerTub(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  m.push().translate(x, y, z);
  m.cyl(0, 0, 0.4, 0, 0.27, 0.32, 10, shade(WOOD.raw, 0.9));
  m.cyl(0, 0.1, 0.15, 0, 0.292, 0.3, 10, 0x33302e, 0.4);
  m.cyl(0, 0.3, 0.35, 0, 0.32, 0.325, 10, 0x33302e, 0.4);
  blooms(m, -0.24, 0.24, 0.4, 0, 0.22, 3, seed);
  blooms(m, -0.18, 0.18, 0.46, 0.12, 0.12, 2, seed + 2);
  m.pop();
}

/** Sheets and shirts on a line between two posts. */
export function washing(m: MeshBuilder, a: V3, b: V3, seed: number): void {
  const rng = new Rng(seed * 17 + 3);
  for (const p of [a, b]) baulk(m, [p[0], p[1] - 2.15, p[2]], [p[0], p[1] + 0.05, p[2]], 0.08, 0.08, shade(WOOD.grey, 0.9), { caps: 2, seed });
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.8));
  const p = hang(a, b, 0.16, n);
  const cloth: Col[] = [0xd9cfb8, 0xcfc6b2, 0x9a4a3a, 0xd9cfb8, 0x5f7488, 0xc9a65a];
  // (ours: rope and cloth, which nobody bumps into: solid, they shut the ladder down from a roof. The posts stay solid)
  for (let i = 0; i < n; i++) soft(m, () => {
    const [u, v] = [p[i]!, p[i + 1]!];
    wire(m, u, v, 0.01, TWINE);
    if (rng.chance(0.14)) return;
    const h = 0.62 + 0.6 * rng.next();
    const col = mixCol(rng.pick(cloth), 0xb9a888, 0.15);
    const [dx, dz] = [v[2] - u[2], u[0] - v[0]];
    const d = Math.hypot(dx, dz) || 1;
    const k = 0.1 + 0.18 * rng.next();
    const [ox, oz] = [(dx / d) * k, (dz / d) * k];
    const f: V3 = [u[0] + (v[0] - u[0]) * 0.06, u[1], u[2] + (v[2] - u[2]) * 0.06];
    const g: V3 = [u[0] + (v[0] - u[0]) * 0.94, v[1], u[2] + (v[2] - u[2]) * 0.94];
    const mid = (q: V3, t: number, o: number): V3 => [q[0] + ox * o, q[1] - h * t, q[2] + oz * o];
    m.poly([f, mid(f, 0.5, 0.35), mid(g, 0.5, 0.6), g], col, 0, 0, true);
    m.poly([mid(f, 0.5, 0.35), mid(f, 1, 1), mid(g, 1, 0.8), mid(g, 0.5, 0.6)], shade(col, 0.93), 0, 0, true);
  });
}
