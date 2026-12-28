// The carpentry of the frontier: false-front buildings and everything that
// stands around them. All of it is modelled into the Dresser's cell meshes.
//
// Local frame of a building: origin on the ground at the middle of the front
// wall, front facing +z, the body running back along -z.
import * as THREE from 'three';
import { mixCol, shade } from '../../chars/build.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import type { Fence } from '../../../cuts/types.ts';
import type { Dresser } from '../dress.ts';
import { SHINGLE, TIN_ROOF, baulk, endGrain, hoop, pane, pickAt, planks, plate, quad, roofPlane, rope, slab, staves, strap, wire } from './joinery.ts';
import type { PlankOpts } from './joinery.ts';
import { shapeOf } from './packs.ts';

export const WOOD = {
  raw: 0x8a6642,
  grey: 0x8c8172,
  dark: 0x4f3826,
  red: 0x8c3a2a,
  ochre: 0xb8893a,
  green: 0x4f6b54,
  blue: 0x4f6478,
  white: 0xd8ccb4,
  tan: 0xa98860,
  black: 0x2c2420,
};
/** House paint, for the fronts that were painted: a town reads by its colours, the bare timber between them. */
export const PAINT = {
  mustard: 0xc4922c,
  red: 0x93302a,
  green: 0x3d7052,
  cream: 0xcdc1a0,
  blue: 0x4d6a86,
  /** Trim: off-white, so a sunlit post or rail sits under a lit window and never goes neon. */
  pale: 0xc6bca0,
};
const IRON = 0x33302e;

const FLAME_HOT: Col = [7.6, 4.3, 1.4];
const FLAME_LOW: Col = [3.2, 1.4, 0.35];
const BRASS = 0x8a6a2c;
/** Lamplight, not a signal's red or green. */
const warm = (c: Col): boolean => typeof c !== 'number' && c[1]! > c[0]! * 0.45 && c[1]! < c[0]! * 0.8 && c[2]! < c[1]!;

/**
 * A barn lantern, its glass centred on (x, y, z): an oil font and burner pan,
 * a tapered glass chimney brightest at the flame, four cage bars and a guard
 * wire round it, a vented cap, and a wire bail over the top. `hang` is the
 * length of hook above the bail (0: it stands, or is carried). The glow is the
 * glass alone. No light: the caller registers that.
 */
export function lanternBody(m: MeshBuilder, x: number, y: number, z: number, lit = true, hang = 0.12, s = 1, flame?: Col): void {
  // the made one (art/lamps): a barn lantern, or a miner's caged one where the glass is the mines' amber. A red or
  // a green glass is still built here.
  if (lit && (!flame || warm(flame)) && made(m, flame ? 'mine_lamp' : 'lantern', x, y, z, (spot(m, x, y, z) % 5) * 0.3 - 0.6, [s, s, s])) {
    if (hang > 0) wire(m, [x, y + (flame ? 0.25 : 0.32) * s, z], [x, y + 0.34 * s + hang, z], 0.009 * s, IRON, 0.4);
    return;
  }
  m.push().translate(x, y, z).scale(s);
  // font and pan
  m.taper(0, -0.185, 0, 0.11, 0.07, 0.11, 1.5, 1.5, BRASS, 0.6);
  slab(m, 0, -0.14, 0, 0.2, 0.025, 0.2, IRON, 'xXyYzZ', 0.4);
  // the glass: four panes, wider to the top, the flame low in it
  const lo: Col = !lit ? 0x2c2e2a : flame ? shade(flame, 0.5) : FLAME_LOW;
  const mid: Col = !lit ? 0x4a4c44 : flame ? shade(flame, 1.15) : FLAME_HOT;
  const hi: Col = !lit ? 0x3a3c36 : flame ? shade(flame, 0.64) : [4.2, 2.0, 0.55];
  const gg = lit ? 0 : 0.7;
  const ring = (yy: number, hw: number, c: Col) => [m.vert(-hw, yy, -hw, c, gg), m.vert(hw, yy, -hw, c, gg), m.vert(hw, yy, hw, c, gg), m.vert(-hw, yy, hw, c, gg)];
  const r0 = ring(-0.127, 0.05, lo);
  const r1 = ring(-0.035, 0.064, mid);
  const r2 = ring(0.115, 0.074, hi);
  for (const [a, b] of [
    [r0, r1],
    [r1, r2],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      m.tri(a[i]!, b[i]!, a[j]!).tri(a[j]!, b[i]!, b[j]!);
    }
  }
  // the cage: a bar up each corner, a guard wire round the middle
  for (let i = 0; i < 4; i++) {
    const sx = i === 0 || i === 3 ? -1 : 1;
    const sz = i < 2 ? -1 : 1;
    wire(m, [sx * 0.082, -0.13, sz * 0.082], [sx * 0.09, 0.118, sz * 0.09], 0.011, IRON, 0.4);
  }
  const gw = 0.074;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const b = ((i + 1) / 4) * Math.PI * 2 + Math.PI / 4;
    const ax = Math.cos(a) * gw * 1.414;
    const az = Math.sin(a) * gw * 1.414;
    const bx = Math.cos(b) * gw * 1.414;
    const bz = Math.sin(b) * gw * 1.414;
    quad(m, [ax, -0.008, az], [ax, 0.008, az], [bx, 0.008, bz], [bx, -0.008, bz], IRON, IRON, IRON, IRON, 0.4);
  }
  // cap, vent and its little lid
  m.taper(0, 0.152, 0, 0.22, 0.07, 0.22, 0.42, 0.42, IRON, 0.45);
  slab(m, 0, 0.212, 0, 0.07, 0.05, 0.07, shade(IRON, 0.8), 'xXzZ', 0.4);
  m.taper(0, 0.25, 0, 0.12, 0.028, 0.12, 0.3, 0.3, IRON, 0.45);
  // the bail, and the hook it hangs by
  for (const sx of [-1, 1]) {
    wire(m, [sx * 0.11, -0.13, 0], [sx * 0.125, 0.2, 0], 0.007, IRON, 0.4);
    wire(m, [sx * 0.125, 0.2, 0], [0, 0.34, 0], 0.007, IRON, 0.4);
  }
  if (hang > 0) wire(m, [0, 0.33, 0], [0, 0.34 + hang / s, 0], 0.009, IRON, 0.4);
  m.pop();
}

// ------------------------------------------------------------------ street furniture

const seedAt = (m: MeshBuilder, x: number, z: number, y = 0): number => Math.round(x * 31.7 + z * 17.3 + y * 7.1) + (m.count % 977);

/**
 * Stand a made model (props/field.ts) where one was built here. False, and nothing done, on a builder
 * that is not of the still world (a train's car, something that moves) or when the packs did not come:
 * then what is modelled below stands in.
 */
export function made(m: MeshBuilder, name: string, x: number, y: number, z: number, yaw: number, scale: readonly [number, number, number] = [1, 1, 1], tint?: number | readonly [number, number, number], print?: string): boolean {
  if (!m.field?.ready) return false;
  m.push().translate(x, y, z).rotate(0, yaw, 0).scale(...scale);
  m.field.add(name, m.matrix(), { tint, print });
  m.pop();
  return true;
}
/** One level of a made piece written into the mesh being built, for a kind that is sown by the hundred (not level 0: that may not be here yet when the world is built). */
export function modelled(m: MeshBuilder, name: string, level: 1 | 2): boolean {
  const s = shapeOf(name, level);
  if (!s) return false;
  const p = s.getAttribute('position'), c = s.getAttribute('color'), at = s.index!.array;
  const first = Array.from({ length: p.count }, (_, i) => m.vert(p.getX(i), p.getY(i), p.getZ(i), [c.getX(i), c.getY(i), c.getZ(i)], c.getW(i)));
  for (let i = 0; i < at.length; i += 3) m.tri(first[at[i]!]!, first[at[i + 1]!]!, first[at[i + 2]!]!);
  return true;
}
/** What a crate says on its front (some say nothing), and a barrel on its head (bills.ts). */
const STENCILS = [undefined, 'st-merc', 'st-fragile', 'st-rail', undefined, 'st-peaches', 'st-mercy', 'st-mine'];
const HEADS = ['st-flour', 'st-nails', 'st-coffee'];
/** What to multiply a model made in the colour `was` by for it to come out `col`. */
function toned(col: Col, was: Col, k = 1): [number, number, number] {
  const a = shade(col, k);
  const b = shade(was, 1);
  return [0, 1, 2].map((i) => Math.min(1.7, Math.max(0.3, a[i]! / b[i]!))) as [number, number, number];
}
/** A steady number for a spot in the world, so what stands there always comes out the same and its neighbour does not. */
function spot(m: MeshBuilder, x: number, y: number, z: number): number {
  const p = m.xf(x, y, z);
  return Math.abs(Math.round(p.x * 31.7 + p.z * 17.3 + p.y * 7.1));
}

/** A coopered barrel: staves with a bilge, four iron hoops, the head set down inside the chime. */
export function barrel(m: MeshBuilder, x: number, z: number, y = 0, col: Col = WOOD.raw): void {
  if (m.field?.ready) {
    const r = spot(m, x, y, z);
    if (made(m, 'barrel', x, y, z, r, [1, 1, 1], toned(col, WOOD.raw, 0.86 + (r % 9) * 0.03), r % 3 ? undefined : HEADS[r % HEADS.length])) return;
  }
  const N = 9;
  const seed = seedAt(m, x, z, y);
  const ph = (seed % 7) / 7;
  staves(m, x, z, y, y + 0.92, 0.29, 0.29, N, col, seed, { mid: [[0.3, 0.37], [0.7, 0.37]], k0: 0.7, k1: 1.06, phase: ph });
  hoop(m, x, z, y + 0.055, 0.302, N, 0.06, IRON, ph);
  hoop(m, x, z, y + 0.24, 0.352, N, 0.055, IRON, ph);
  hoop(m, x, z, y + 0.68, 0.352, N, 0.055, IRON, ph);
  hoop(m, x, z, y + 0.865, 0.302, N, 0.06, IRON, ph);
  // the head, two boards, down inside the chime; and the bottom, for a barrel on its side
  const rim = endGrain(col);
  const hd = shade(col, 0.74);
  const ctr = m.vert(x, y + 0.875, z, hd, 0);
  const bot = m.vert(x, y, z, shade(col, 0.5), 0);
  for (let i = 0; i < N; i++) {
    const a0 = ((i + ph) / N) * Math.PI * 2;
    const a1 = ((i + 1 + ph) / N) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    quad(m, [x + c0 * 0.29, y + 0.92, z + s0 * 0.29], [x + c0 * 0.262, y + 0.875, z + s0 * 0.262], [x + c1 * 0.262, y + 0.875, z + s1 * 0.262], [x + c1 * 0.29, y + 0.92, z + s1 * 0.29], rim, shade(hd, 0.6), shade(hd, 0.6), rim);
    const hc = shade(hd, i < N / 2 ? 1.08 : 0.86);
    m.tri(ctr, m.vert(x + c1 * 0.262, y + 0.875, z + s1 * 0.262, hc, 0), m.vert(x + c0 * 0.262, y + 0.875, z + s0 * 0.262, hc, 0));
    m.tri(bot, m.vert(x + c0 * 0.29, y, z + s0 * 0.29, shade(col, 0.5), 0), m.vert(x + c1 * 0.29, y, z + s1 * 0.29, shade(col, 0.5), 0));
  }
}

/** A packing crate: boards with the dark of the gaps between them, a cleat nailed up each side of every face. */
export function crate(m: MeshBuilder, x: number, z: number, y = 0, s = 0.7, yaw = 0, col: Col = WOOD.tan): void {
  // (one model, four ways round, no two of quite one colour)
  if (m.field?.ready) {
    const r = spot(m, x, y, z);
    if (made(m, 'crate', x, y, z, yaw + ((r % 4) * Math.PI) / 2, [s, s, s], toned(col, WOOD.tan, 0.86 + ((r * 7) % 10) * 0.028), STENCILS[r % STENCILS.length])) return;
  }
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const h = s / 2;
  const seed = seedAt(m, x, z, y);
  const cl = Math.min(0.09, s * 0.13);
  for (let k = 0; k < 4; k++) {
    m.push().rotate(0, (k * Math.PI) / 2, 0);
    planks(m, [h, 0, h], [0, s, 0], [-s, 0, 0], shade(col, k % 2 ? 0.92 : 1), seed + k * 13, { bw: s / 3.2, gap: 0.014, th: 0.02, k0: 0.92, k1: 1.04 });
    slab(m, -h + cl / 2, s / 2, h + 0.011, cl, s, 0.022, shade(col, 0.8), 'XZ');
    slab(m, h - cl / 2, s / 2, h + 0.011, cl, s, 0.022, shade(col, 0.76), 'xZ');
    m.pop();
  }
  planks(m, [h, s, -h], [-s, 0, 0], [0, 0, s], shade(col, 1.04), seed + 71, { bw: s / 3.2, gap: 0.014, th: 0.02 });
  for (const sz of [-1, 1]) slab(m, 0, s + 0.011, sz * (h - cl / 2), s, 0.022, cl, shade(col, 0.84), sz < 0 ? 'YZ' : 'Yz');
  m.pop();
}

/** A hitching rail: two posts stained dark at the foot, a peeled pole worn pale where the reins go, strapped on with iron. */
export function hitchingPost(m: MeshBuilder, x: number, z: number, yaw: number, len = 3): void {
  if (made(m, 'hitch', x, 0, z, yaw + (spot(m, x, 0, z) % 2) * Math.PI, [len / 3, 1, 1])) return;
  m.push().translate(x, 0, z).rotate(0, yaw, 0);
  const P = WOOD.grey;
  for (const sx of [-1, 1]) {
    baulk(m, [(sx * len) / 2, -0.1, 0], [(sx * len) / 2 + sx * 0.015, 1.1 + (sx > 0 ? 0.05 : 0), 0], 0.14, 0.14, P, { k0: 0.62, k1: 1.08, caps: 2, arris: true, seed: sx + 3 });
  }
  const L = len / 2 + 0.2;
  const pale = mixCol(P, 0xcdbfa6, 0.5);
  m.push().translate(0, 0.98, 0.02).rotate(0, 0, -Math.PI / 2);
  m.loft(
    [
      { p: [0, -L, 0], rx: 0.05, rz: 0.05, col: shade(P, 0.8) },
      { p: [0, -L * 0.35, 0], rx: 0.058, rz: 0.058, col: pale },
      { p: [0, L * 0.4, 0], rx: 0.055, rz: 0.055, col: shade(pale, 0.92) },
      { p: [0, L, 0], rx: 0.048, rz: 0.048, col: shade(P, 0.84) },
    ],
    6,
  );
  m.pop();
  for (const sx of [-1, 1]) strap(m, [(sx * len) / 2, 0.98, -0.1], [(sx * len) / 2, 0.98, 0.1], 0.07, 0.15, 0.6, 0.12, IRON);
  // a tie ring
  const rx = len * 0.18;
  rope(m, [[rx, 0.93, 0.02], [rx - 0.035, 0.88, 0.03], [rx, 0.83, 0.04], [rx + 0.035, 0.88, 0.03], [rx, 0.93, 0.02]], 0.008, IRON, 0.5);
  m.pop();
}

/** A horse trough: planked sides strapped with iron, on two bearers, the water down inside it. */
export function trough(m: MeshBuilder, x: number, z: number, yaw: number): void {
  if (made(m, 'trough', x, 0, z, yaw)) return;
  m.push().translate(x, 0, z).rotate(0, yaw, 0);
  const L = 2.2;
  const W = 0.7;
  const y0 = 0.1;
  const y1 = 0.58;
  const H = y1 - y0;
  const col = shade(WOOD.grey, 0.86);
  const seed = seedAt(m, x, z);
  const o: PlankOpts = { bw: H / 2, gap: 0.014, th: 0.03, uneven: 0.05, k0: 0.9, k1: 1.04 };
  planks(m, [L / 2, y0, W / 2], [0, H, 0], [-L, 0, 0], col, seed, o);
  planks(m, [-L / 2, y0, -W / 2], [0, H, 0], [L, 0, 0], shade(col, 0.92), seed + 9, o);
  planks(m, [L / 2, y0, -W / 2], [0, H, 0], [0, 0, W], shade(col, 0.95), seed + 19, { ...o, uneven: 0 });
  planks(m, [-L / 2, y0, W / 2], [0, H, 0], [0, 0, -W], shade(col, 0.9), seed + 29, { ...o, uneven: 0 });
  // the rim, and the wet inside down to the water
  const t = 0.05;
  const rim = endGrain(col);
  const wet = shade(col, 0.4);
  const dry = shade(col, 0.6);
  const yw = y1 - 0.1;
  const xi = L / 2 - t;
  const zi = W / 2 - t;
  quad(m, [-L / 2, y1, W / 2], [L / 2, y1, W / 2], [xi, y1, zi], [-xi, y1, zi], rim);
  quad(m, [L / 2, y1, -W / 2], [-L / 2, y1, -W / 2], [-xi, y1, -zi], [xi, y1, -zi], shade(rim, 0.94));
  quad(m, [L / 2, y1, W / 2], [L / 2, y1, -W / 2], [xi, y1, -zi], [xi, y1, zi], shade(rim, 0.9));
  quad(m, [-L / 2, y1, -W / 2], [-L / 2, y1, W / 2], [-xi, y1, zi], [-xi, y1, -zi], shade(rim, 0.97));
  quad(m, [-xi, yw, zi], [-xi, y1, zi], [xi, y1, zi], [xi, yw, zi], wet, dry, dry, wet);
  quad(m, [xi, yw, -zi], [xi, y1, -zi], [-xi, y1, -zi], [-xi, yw, -zi], wet, dry, dry, wet);
  quad(m, [xi, yw, zi], [xi, y1, zi], [xi, y1, -zi], [xi, yw, -zi], wet, dry, dry, wet);
  quad(m, [-xi, yw, -zi], [-xi, y1, -zi], [-xi, y1, zi], [-xi, yw, zi], wet, dry, dry, wet);
  quad(m, [-xi, yw, zi], [xi, yw, zi], [xi, yw, -zi], [-xi, yw, -zi], 0x2c4852, 0x35565f, mixCol(0x3c5a66, 0x9a86a8, 0.4), 0x3c5a66, 0.9);
  // bearers under it, straps round it
  const rust = mixCol(IRON, 0x5a3a2a, 0.5);
  for (const sx of [-1, 1]) {
    slab(m, sx * 0.82, 0.05, 0, 0.16, 0.12, W + 0.22, WOOD.dark, 'xXzZY');
    const bx = sx * 0.55;
    const zz = W / 2 + 0.012;
    const yt = y1 + 0.004;
    quad(m, [bx - 0.03, y0, zz], [bx + 0.03, y0, zz], [bx + 0.03, yt, zz], [bx - 0.03, yt, zz], rust, IRON, IRON, IRON, 0.35);
    quad(m, [bx + 0.03, y0, -zz], [bx - 0.03, y0, -zz], [bx - 0.03, yt, -zz], [bx + 0.03, yt, -zz], rust, IRON, IRON, IRON, 0.35);
    quad(m, [bx - 0.03, yt, zz], [bx + 0.03, yt, zz], [bx + 0.03, yt, zi], [bx - 0.03, yt, zi], IRON, IRON, IRON, IRON, 0.35);
    quad(m, [bx - 0.03, yt, -zi], [bx + 0.03, yt, -zi], [bx + 0.03, yt, -zz], [bx - 0.03, yt, -zz], IRON, IRON, IRON, IRON, 0.35);
  }
  m.pop();
}

/** A porch bench: slatted seat and back on two framed ends with arm rests. */
export function bench(m: MeshBuilder, x: number, z: number, yaw: number, y = 0): void {
  if (made(m, 'bench', x, y, z, yaw, [1, 1, 1], 0.88 + (spot(m, x, y, z) % 6) * 0.05)) return;
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const col = WOOD.raw;
  const seed = seedAt(m, x, z, y);
  planks(m, [-0.85, 0.47, -0.2], [0, 0, 0.42], [1.7, 0, 0], col, seed, { bw: 0.14, gap: 0.02, th: 0.04, ends: 3, edges: true, open: true, under: true });
  planks(m, [0.85, 0.62, -0.215], [0, 0.38, -0.06], [-1.7, 0, 0], shade(col, 1.04), seed + 5, { bw: 0.19, gap: 0.03, th: 0.03, open: true });
  planks(m, [-0.85, 0.62, -0.245], [0, 0.38, -0.06], [1.7, 0, 0], shade(col, 0.8), seed + 5, { bw: 0.19, gap: 0.03, th: 0.03, open: true });
  for (const sx of [-0.78, 0.78]) {
    const F = WOOD.dark;
    baulk(m, [sx, 0, -0.22], [sx, 1.04, -0.3], 0.07, 0.07, F, { k0: 0.8, k1: 1.1, caps: 2, seed: 1 });
    baulk(m, [sx, 0, 0.17], [sx, 0.7, 0.17], 0.07, 0.07, F, { k0: 0.8, k1: 1.1, caps: 0, seed: 2 });
    baulk(m, [sx, 0.71, -0.29], [sx, 0.71, 0.24], 0.085, 0.04, shade(F, 1.15), { seed: 3 });
    baulk(m, [sx, 0.41, -0.22], [sx, 0.41, 0.17], 0.05, 0.08, F, { caps: 0, seed: 4 });
  }
  baulk(m, [-0.78, 0.2, 0.17], [0.78, 0.2, 0.17], 0.04, 0.06, WOOD.dark, { caps: 0, seed: 5 });
  m.pop();
}

/** A lamp on a forged arm out from a wall that faces +z at `z`, lit. False where there is no made one: hang a lantern. */
export function wallLamp(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, radius = 9): boolean {
  if (!made(m, 'bracket_lamp', x, y, z, 0)) return false;
  d.lamps.push({ pos: m.xf(x, y - 0.3, z + 0.75), color: 0xffa040, radius, flicker: 0.12 });
  return true;
}

export function lampPost(d: Dresser, m: MeshBuilder, x: number, z: number, lit = true, radius = 11): void {
  if (lit && made(m, 'street_lamp', x, 0, z, 0)) {
    // (the light stands farther out than the glass, and is softer: at the glass it burned its own post yellow)
    d.lamps.push({ pos: m.xf(x + 1.2, 2.0, z), color: 0xffa040, radius, flicker: 0.12, intensity: 0.5 });
    return;
  }
  m.push().translate(x, 0, z);
  // a squared post chamfered above the foot, weathered pale up top, dark where boots and dust reach
  const P = WOOD.dark;
  slab(m, 0, 0.3, 0, 0.2, 0.9, 0.2, shade(P, 0.78), 'xXzZ');
  m.taper(0, 0.8, 0, 0.2, 0.1, 0.2, 0.62, 0.62, shade(P, 0.9), 0);
  m.loft(
    [
      { p: [0, 0.85, 0], rx: 0.088, rz: 0.088, col: shade(P, 0.92) },
      { p: [0, 3.14, 0], rx: 0.07, rz: 0.07, col: mixCol(P, WOOD.grey, 0.45) },
    ],
    6,
    false,
    false,
    0.5,
  );
  m.taper(0, 3.2, 0, 0.19, 0.1, 0.19, 0.3, 0.3, IRON, 0.4);
  slab(m, 0, 2.62, 0, 0.17, 0.05, 0.17, IRON, 'xXzZ', 0.4);
  // an iron bracket: the arm, a stay under it, a curl at the end for the hook
  wire(m, [0.06, 3.02, 0], [0.62, 3.06, 0], 0.016, IRON, 0.4);
  wire(m, [0.07, 2.64, 0], [0.42, 3.03, 0], 0.012, IRON, 0.4);
  wire(m, [0.62, 3.06, 0], [0.66, 3.0, 0], 0.014, IRON, 0.4);
  wire(m, [0.66, 3.0, 0], [0.6, 2.95, 0], 0.012, IRON, 0.4);
  m.pop();
  lanternBody(m, x + 0.55, 2.6, z, lit, 0.08, 1.2);
  if (lit) d.lamps.push({ pos: m.xf(x + 0.55, 2.68, z), color: 0xffa040, radius, flicker: 0.12 });
}

/**
 * A wagon wheel in the builder's y-z plane, centred on the origin (the axle
 * along x): felloes inside an iron tyre, a hub, spokes you can see between.
 */
export function cartWheel(m: MeshBuilder, r: number, col: Col = WOOD.dark, spokes = 10): void {
  const K = 10;
  const ri = r * 0.86;
  const w = 0.035;
  const rust = mixCol(IRON, 0x5a3a2a, 0.4);
  for (let i = 0; i < K; i++) {
    const a0 = (i / K) * Math.PI * 2;
    const a1 = ((i + 1) / K) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const fc = shade(col, 0.86 + (i % 3) * 0.1);
    // tyre, the two cheeks of the felloe, its inner face
    quad(m, [w, c0 * r, s0 * r], [-w, c0 * r, s0 * r], [-w, c1 * r, s1 * r], [w, c1 * r, s1 * r], i % 4 === 0 ? rust : IRON, IRON, IRON, IRON, 0.45);
    quad(m, [w, c1 * ri, s1 * ri], [w, c0 * ri, s0 * ri], [w, c0 * r, s0 * r], [w, c1 * r, s1 * r], fc);
    quad(m, [-w, c0 * ri, s0 * ri], [-w, c1 * ri, s1 * ri], [-w, c1 * r, s1 * r], [-w, c0 * r, s0 * r], fc);
    quad(m, [-w, c0 * ri, s0 * ri], [w, c0 * ri, s0 * ri], [w, c1 * ri, s1 * ri], [-w, c1 * ri, s1 * ri], shade(fc, 0.6));
  }
  for (let i = 0; i < spokes; i++) {
    const a = ((i + 0.5) / spokes) * Math.PI * 2;
    wire(m, [0, Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16], [0, Math.cos(a) * ri, Math.sin(a) * ri], 0.024, shade(WOOD.tan, 0.8), 0, shade(WOOD.tan, 1.05));
  }
  // the hub, iron-banded, a cap on the axle end
  m.push().rotate(0, 0, Math.PI / 2);
  m.loft(
    [
      { p: [0, -0.11, 0], rx: r * 0.13, rz: r * 0.13, col: IRON, gloss: 0.4 },
      { p: [0, -0.06, 0], rx: r * 0.2, rz: r * 0.2, col: shade(col, 0.9) },
      { p: [0, 0.06, 0], rx: r * 0.2, rz: r * 0.2, col: shade(col, 0.9) },
      { p: [0, 0.11, 0], rx: r * 0.13, rz: r * 0.13, col: IRON, gloss: 0.4 },
    ],
    6,
  );
  m.pop();
}

/** A farm wagon, length along local z, the tongue toward +z: plank bed and sides on stakes, a spring seat, four spoked wheels; `covered` bends canvas over bows. */
export function wagon(m: MeshBuilder, x: number, z: number, yaw: number, covered = false, y = 0): void {
  const isMade = !covered && made(m, 'freight_wagon', x, y, z, yaw);
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  if (isMade) {
    // (art/wagons: its axles are 0.5 and 0.62 m up, its one wheel is made for the higher)
    for (const [wz, s] of [[1.12, 0.5 / 0.62], [-1.12, 1]] as const)
      for (const sx of [-1, 1]) made(m, 'wagon_wheel', sx * 0.86, 0, wz, sx > 0 ? 0 : Math.PI, [s, s, s]);
    m.pop();
    return;
  }
  const seed = seedAt(m, x, z, y);
  const B = WOOD.raw;
  for (const [wz, r] of [
    [1.1, 0.5],
    [-1.1, 0.62],
  ] as const) {
    for (const sx of [-1, 1]) {
      m.push().translate(sx * 0.88, r, wz);
      cartWheel(m, r);
      m.pop();
    }
    // axle and the bolster the bed sits on
    baulk(m, [-0.86, r, wz], [0.86, r, wz], 0.09, 0.09, shade(WOOD.dark, 0.8), { caps: 0, seed: 1 });
    slab(m, 0, (r + 0.98) / 2, wz, 1.3, 0.98 - r, 0.12, WOOD.dark, 'xXzZ');
  }
  baulk(m, [0, 0.6, -1.1], [0, 0.52, 1.2], 0.07, 0.07, WOOD.dark, { caps: 0, seed: 2 });
  const L = 3.3;
  const Wd = 1.5;
  const y0 = 1.02;
  const Hs = 0.56;
  // the bed, and under it
  planks(m, [Wd / 2, y0, -L / 2], [-Wd, 0, 0], [0, 0, L], shade(B, 0.9), seed, { bw: 0.25, gap: 0.016, th: 0.1, under: true, k0: 0.9, k1: 1 });
  // sides, tailgate and front board, out and in
  const o: PlankOpts = { bw: Hs / 2, gap: 0.016, th: 0.03, uneven: 0.03 };
  const o3: PlankOpts = { ...o, bw: (Hs + 0.1) / 3 };
  planks(m, [Wd / 2, y0 - 0.1, -L / 2], [0, Hs + 0.1, 0], [0, 0, L], B, seed + 3, o3);
  planks(m, [-Wd / 2, y0 - 0.1, L / 2], [0, Hs + 0.1, 0], [0, 0, -L], shade(B, 0.94), seed + 7, o3);
  planks(m, [Wd / 2 - 0.04, y0, L / 2], [0, Hs, 0], [0, 0, -L], shade(B, 0.74), seed + 11, { ...o, uneven: 0 });
  planks(m, [-Wd / 2 + 0.04, y0, -L / 2], [0, Hs, 0], [0, 0, L], shade(B, 0.74), seed + 13, { ...o, uneven: 0 });
  planks(m, [-Wd / 2, y0 - 0.1, -L / 2], [0, Hs + 0.1, 0], [Wd, 0, 0], shade(B, 0.9), seed + 17, { ...o3, uneven: 0 });
  planks(m, [Wd / 2, y0, -L / 2 + 0.04], [0, Hs, 0], [-Wd, 0, 0], shade(B, 0.7), seed + 19, { ...o, uneven: 0 });
  planks(m, [Wd / 2, y0 - 0.1, L / 2], [0, Hs + 0.1, 0], [-Wd, 0, 0], shade(B, 0.92), seed + 23, { ...o3, uneven: 0 });
  planks(m, [-Wd / 2, y0, L / 2 - 0.04], [0, Hs, 0], [Wd, 0, 0], shade(B, 0.7), seed + 29, { ...o, uneven: 0 });
  const top = endGrain(B);
  for (const sx of [-1, 1]) {
    slab(m, sx * (Wd / 2 - 0.02), y0 + Hs, 0, 0.04, 0.002, L, top, 'Y', 0, true);
    // stakes in iron pockets, the corner irons
    for (const sz of [-1.25, 0, 1.25]) slab(m, sx * (Wd / 2 + 0.03), y0 + 0.24, sz, 0.05, 0.84, 0.09, shade(WOOD.dark, 1.1), sx > 0 ? 'XzZY' : 'xzZY');
    for (const sz of [-1, 1]) plate(m, [sx * (Wd / 2 + 0.002), y0 + 0.3, sz * (L / 2 - 0.09)], [sx, 0, 0], [0, 1, 0], 0.6, 0.07, 2, IRON);
  }
  for (const sz of [-1, 1]) slab(m, 0, y0 + Hs, sz * (L / 2 - 0.02), Wd, 0.002, 0.04, top, 'Y', 0, true);
  // the seat on its risers, a footboard
  slab(m, 0, y0 + Hs + 0.22, 1.25, Wd + 0.1, 0.05, 0.42, shade(WOOD.dark, 1.2), 'xXyYzZ');
  for (const sx of [-1, 1]) slab(m, sx * 0.6, y0 + Hs + 0.1, 1.25, 0.05, 0.2, 0.3, WOOD.dark, 'xXzZ');
  const zf = L / 2 + 0.03;
  quad(m, [-0.6, y0 + 0.2, zf], [0.6, y0 + 0.2, zf], [0.6, y0 + 0.46, zf + 0.17], [-0.6, y0 + 0.46, zf + 0.17], shade(B, 0.7), shade(B, 0.7), shade(B, 0.86), shade(B, 0.86));
  quad(m, [0.6, y0 + 0.2, zf], [-0.6, y0 + 0.2, zf], [-0.6, y0 + 0.46, zf + 0.17], [0.6, y0 + 0.46, zf + 0.17], shade(B, 0.9), shade(B, 0.9), B, B);
  // the tongue down on the ground, the doubletree across it
  baulk(m, [0, 0.52, 1.2], [0, 0.1, 4.0], 0.08, 0.09, WOOD.grey, { k0: 0.9, k1: 1.08, seed: 4 });
  baulk(m, [-0.62, 0.5, 1.95], [0.62, 0.5, 1.95], 0.05, 0.07, WOOD.grey, { seed: 5 });
  strap(m, [0, 0.52, 1.2], [0, 0.1, 4.0], 0.08, 0.09, 0.27, 0.07, IRON);
  if (covered) {
    // canvas over five bows: drawn tight on each bow, sagging between, gathered at the ends; dark inside
    const C = 0x94866c;
    const NI = 7;
    const rows: { p: [number, number, number]; col?: Col }[][] = [];
    const prof: [number, number, number][] = [[-2.02, 0.74, 0.7]];
    for (let k = 0; k <= 8; k++) prof.push([-1.72 + k * 0.43, k % 2 ? 0.965 : 1, k % 2 ? 0.86 : 1.06]);
    prof.push([2.02, 0.74, 0.7]);
    for (let k = 0; k < prof.length; k++) {
      const [zz, rr, tone] = prof[k]!;
      const row: { p: [number, number, number]; col?: Col }[] = [];
      for (let i = 0; i <= NI; i++) {
        const a = (1 - i / NI) * Math.PI;
        const up = Math.min(1, Math.sin(a) * 2.2);
        const patch = pickAt(k, i, seed) > 0.9 ? 0.84 : 1;
        row.push({ p: [Math.cos(a) * 0.88 * rr, y0 + Hs - 0.06 + Math.sin(a) * 1.22 * rr, zz], col: mixCol(shade(C, tone * (0.7 + 0.3 * up) * patch), 0x9a7a5e, 0.25 * (1 - up)) });
      }
      rows.push(row);
    }
    m.grid(rows, false, false);
    for (const sz of [-1, 1]) {
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= NI; i++) {
        const a = (i / NI) * Math.PI;
        pts.push([Math.cos(a) * 0.82 * sz, y0 + Hs - 0.06 + Math.sin(a) * 1.14, sz * 1.74]);
      }
      m.poly(pts, 0x17110d, 0);
    }
  } else {
    crate(m, 0.2, -0.6, y0, 0.6, 0.3);
    barrel(m, -0.3, 0.4, y0);
  }
  m.pop();
}

/** The bays of `fence` from (x0, z0) to (x1, z1), post to post, and what a bullet meets of each (physics/fence.ts): its two boards and its posts. */
export function fenceBays(x0: number, z0: number, x1: number, z1: number, ground: (x: number, z: number) => number): Fence[] {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.4));
  const at = (i: number): [number, number, number] => {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    return [x, ground(x, z), z];
  };
  const out: Fence[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i + 1)];
    out.push({
      a,
      b,
      rails: [[1.0, 1.0, 0.065], [0.52, pickAt(b[0], 0, b[2], 3) > 0.9 ? 0.08 : 0.55, 0.065]],
      stakes: [[0, 0.065, 1.2], [len / n, 0.065, 1.2]],
    });
  }
  return out;
}

/** A board fence over the ground from (x0, z0) to (x1, z1): posts stained dark at the foot, two rails nailed to their faces, sawn a little long. */
export function fence(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number, ground: (x: number, z: number) => number, baseY: number, col: Col = WOOD.grey): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.4));
  const px = (-(z1 - z0) / len) * 0.085;
  const pz = ((x1 - x0) / len) * 0.085;
  const ex = ((x1 - x0) / len) * 0.14;
  const ez = ((z1 - z0) / len) * 0.14;
  let prev: [number, number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    const y = ground(x, z) - baseY;
    const r = pickAt(x, 0, z, 3);
    const r2 = pickAt(x, 0, z, 5);
    baulk(m, [x, y - 0.1, z], [x + (r - 0.5) * 0.07, y + 1.16 + r2 * 0.12, z + (r2 - 0.5) * 0.07], 0.13, 0.13, shade(col, 0.82 + (i % 3) * 0.08), { k0: 0.62, k1: 1.1, caps: 2, seed: i + 1 });
    if (prev) {
      const dropped = r > 0.9;
      baulk(m, [prev[0] + px - ex, prev[1] + 1.0, prev[2] + pz - ez], [x + px + ex, y + 1.0, z + pz + ez], 0.03, 0.13, shade(col, 0.9 + r2 * 0.2), { seed: i + 31 });
      baulk(m, [prev[0] + px - ex, prev[1] + 0.52, prev[2] + pz - ez], [x + px + ex, y + (dropped ? 0.08 : 0.55), z + pz + ez], 0.03, 0.13, shade(col, 0.82 + r * 0.2), { seed: i + 57 });
    }
    prev = [x, y, z];
  }
}

/** `yaw` turns the lettered side (local +z); the name is on the back as well. */
export function waterTower(d: Dresser, x: number, z: number, yaw = 0.3): void {
  d.place(x, z, yaw, (m) => {
    const H = 7.5;
    const T = WOOD.dark;
    const rad = (yy: number) => 1.9 - (0.55 * yy) / H;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    for (const [sx, sz] of corners) {
      baulk(m, [sx * rad(-0.3), -0.3, sz * rad(-0.3)], [sx * 1.35, H, sz * 1.35], 0.22, 0.22, T, { k0: 0.66, k1: 1.06, caps: 0, arris: true, up: [0, 0, 1], seed: sx * 2 + sz });
      slab(m, sx * 1.9, 0.06, sz * 1.9, 0.6, 0.24, 0.6, 0x7d6c5c, 'xXzZY');
    }
    // girts at three levels, an X of braces in each bay of each side, bolted at the legs
    const levels = [0.7, 3.8, 6.9];
    for (let k = 0; k < 4; k++) {
      m.push().rotate(0, (k * Math.PI) / 2, 0);
      for (let j = 0; j < levels.length; j++) {
        const yy = levels[j]!;
        const r = rad(yy);
        baulk(m, [-r - 0.16, yy, r + 0.12], [r + 0.16, yy, r + 0.12], 0.06, 0.18, shade(WOOD.grey, 0.86 + 0.08 * ((j + k) % 3)), { seed: k * 7 + j, caps: 3 });
        for (const sx of [-1, 1]) plate(m, [sx * (r - 0.02), yy, r + 0.15], [0, 0, 1], [1, 0, 0], 0.2, 0.14, 2, IRON);
        if (j < levels.length - 1) {
          const y1 = levels[j + 1]!;
          const r1 = rad(y1);
          const bc = shade(WOOD.grey, 0.8);
          baulk(m, [-r, yy + 0.1, r + 0.04], [r1, y1 - 0.1, r1 + 0.04], 0.04, 0.13, bc, { seed: k * 11 + j, caps: 0 });
          baulk(m, [r, yy + 0.1, r + 0.08], [-r1, y1 - 0.1, r1 + 0.08], 0.04, 0.13, shade(bc, 1.12), { seed: k * 13 + j, caps: 0 });
          plate(m, [0, (yy + y1) / 2, (r + r1) / 2 + 0.1], [0, 0, 1], [1, 0, 0], 0.16, 0.16, 1, IRON);
        }
      }
      m.pop();
    }
    // the deck the tank stands on: joists, then boards, their ends in the weather
    for (const sx of [-1.2, 0, 1.2]) baulk(m, [sx, H + 0.02, -1.85], [sx, H + 0.02, 1.85], 0.14, 0.16, shade(T, 0.9), { seed: sx + 9 });
    planks(m, [1.8, H + 0.2, -1.8], [-3.6, 0, 0], [0, 0, 3.6], WOOD.grey, 77, { bw: 0.3, gap: 0.02, th: 0.1, uneven: 0.07, ends: 3, edges: true, under: true });
    // the tank: staves a little wider at the foot, dark where it weeps, and four hoops with their lugs
    const N = 16;
    staves(m, 0, 0, H + 0.2, H + 3.3, 1.78, 1.68, N, WOOD.raw, 7, { k0: 0.66, k1: 1.08, mid: [[0.22, 1.758]] });
    const hoops = [0.42, 1.2, 2.1, 2.95];
    for (let i = 0; i < hoops.length; i++) {
      const hy = H + 0.2 + hoops[i]!;
      const hr = 1.78 - (0.1 * hoops[i]!) / 3.1;
      hoop(m, 0, 0, hy, hr + 0.004, N, 0.08, IRON);
      m.push().rotate(0, 0.9 + i * 1.7, 0);
      slab(m, 0, hy, hr * Math.cos(Math.PI / N) + 0.04, 0.22, 0.11, 0.07, IRON, 'xXyYZ', 0.4);
      m.pop();
    }
    // a boarded cone of a roof with a deep eave, and a finial
    const apex = m.vert(0, H + 4.5, 0, shade(SHINGLE, 1.1), 0);
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const c = pickAt(i, 3, 1) > 0.88 ? mixCol(SHINGLE, 0xa89880, 0.3) : shade(SHINGLE, 0.78 + 0.4 * pickAt(i, 5, 2));
      const e0 = m.vert(Math.cos(a0) * 2.02, H + 3.22, Math.sin(a0) * 2.02, shade(c, 0.74), 0);
      const e1 = m.vert(Math.cos(a1) * 2.02, H + 3.22, Math.sin(a1) * 2.02, shade(c, 0.74), 0);
      const t0 = m.vert(Math.cos(a0) * 0.12, H + 4.42, Math.sin(a0) * 0.12, shade(c, 1.1), 0);
      const t1 = m.vert(Math.cos(a1) * 0.12, H + 4.42, Math.sin(a1) * 0.12, shade(c, 1.1), 0);
      m.tri(e0, t0, e1).tri(e1, t0, t1).tri(t0, apex, t1);
      // under the eave
      const u0 = m.vert(Math.cos(a0) * 1.68, H + 3.3, Math.sin(a0) * 1.68, shade(SHINGLE, 0.34), 0);
      const u1 = m.vert(Math.cos(a1) * 1.68, H + 3.3, Math.sin(a1) * 1.68, shade(SHINGLE, 0.34), 0);
      m.tri(e0, e1, u1).tri(e0, u1, u0);
    }
    m.taper(0, H + 4.62, 0, 0.14, 0.3, 0.14, 0.2, 0.2, IRON, 0.4);
    // the spout on its counterweight, the pull rope hanging
    baulk(m, [1.2, H + 1.0, 0.9], [2.7, H - 0.5, 2.0], 0.16, 0.16, 0x4a4640, { seed: 3, gloss: 0.3 });
    wire(m, [1.3, H + 2.4, 1.0], [2.6, H - 0.4, 1.95], 0.012, IRON, 0.3);
    rope(m, [[2.65, H - 0.55, 1.97], [2.68, H - 1.6, 2.0], [2.66, H - 2.6, 1.98]], 0.012, 0xb89b68);
    // a ladder up to the deck
    m.push().rotate(0, Math.PI / 2, 0);
    const lr = 0.19;
    const top: [number, number, number] = [0, H + 0.6, 1.92];
    const foot: [number, number, number] = [0, -0.2, 2.5];
    for (const sx of [-1, 1]) baulk(m, [sx * lr, foot[1], foot[2]], [sx * lr, top[1], top[2]], 0.045, 0.07, WOOD.grey, { caps: 2, seed: sx + 5, k0: 0.7, k1: 1.1 });
    for (let i = 1; i < 22; i++) {
      const t = i / 22.6;
      const ry = foot[1] + (top[1] - foot[1]) * t;
      const rz = foot[2] + (top[2] - foot[2]) * t;
      wire(m, [-lr, ry, rz], [lr, ry, rz], 0.018, shade(WOOD.grey, 0.9 + (i % 3) * 0.08));
    }
    m.pop();
    // the name, lettered big on a board bolted across the staves, both ways the road runs
    for (const s of [1, -1]) {
      m.push().rotate(0, s > 0 ? 0 : Math.PI, 0);
      m.box(0, H + 1.72, 1.74, 3.5, 1.16, 0.08, 0x3a2418, 0);
      d.sign(m, 'Brasscap', 0, H + 1.72, 1.79, 3.4, 1.06, { bg: '#7a2a1c', ink: '#f3e2b5', border: '#e9d3a0' });
      // its back, which stands out past the round of the tank and is seen from up the road: raw
      // boards gone grey, two battens, and a brace from each to the staves
      m.push().translate(0, H + 1.72, 1.695).rotate(0, Math.PI, 0);
      m.grainPush(1, 1, 0, 0);
      for (let i = 0; i < 4; i++) pane(m, -1.74, 1.74, -0.57 + i * 0.285, -0.57 + (i + 1) * 0.285 - 0.012, 0, shade(WOOD.grey, 1.02 + 0.2 * pickAt(i, 7, 3)), shade(WOOD.grey, 1.12 + 0.2 * pickAt(i, 7, 3)));
      m.grainPop();
      for (const sx of [-1, 1]) {
        slab(m, sx * 1.42, 0, 0.035, 0.13, 1.12, 0.07, shade(WOOD.tan, 0.9), 'xXyYZ');
        baulk(m, [sx * 1.42, 0, 0.05], [sx * 1.0, 0, 0.42], 0.08, 0.08, shade(WOOD.tan, 0.8), { caps: 0, seed: 4 });
      }
      m.pop();
      m.pop();
    }
  });
  const y = d.ground.heightAt(x, z);
  // solid where the timber is: four legs (in two lengths, as they lean in) and the tank. One box
  // round the lot stopped a walker in the open space between the legs.
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    for (const [r, y0, len] of [[1.76, -0.3, 4.1], [1.48, 3.8, 3.8]] as const) {
      d.post(x + sx * r * c + sz * r * s, y + y0, z - sx * r * s + sz * r * c, 0.2, len);
    }
  }
  d.post(x, y + 7.5, z, 1.85, 3.25);
  // its roof is a cone, not a drum's lid
  const ring = Array.from({ length: 12 }, (_, i): [number, number, number] => [Math.cos((i / 6) * Math.PI) * 1.95, 10.72, Math.sin((i / 6) * Math.PI) * 1.95]);
  d.hull(x, z, yaw, y, [...ring, [0, 12, 0]]);
}

export function windmill(d: Dresser, x: number, z: number): void {
  d.place(x, z, 1.1, (m) => {
    const H = 9;
    const rad = (yy: number) => 1.4 - (1.15 * yy) / H;
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const)
      baulk(m, [sx * rad(-0.3), -0.3, sz * rad(-0.3)], [sx * 0.25, H, sz * 0.25], 0.11, 0.11, WOOD.grey, { k0: 0.66, k1: 1.1, caps: 0, up: [0, 0, 1], seed: sx * 2 + sz });
    // girts and an X in every bay; a platform under the head
    const levels = [0.4, 3.0, 5.6, 7.9];
    for (let k = 0; k < 4; k++) {
      m.push().rotate(0, (k * Math.PI) / 2, 0);
      for (let j = 0; j < levels.length; j++) {
        const yy = levels[j]!;
        const r = rad(yy);
        baulk(m, [-r - 0.08, yy, r + 0.06], [r + 0.08, yy, r + 0.06], 0.03, 0.09, shade(WOOD.grey, 0.84 + 0.1 * ((j + k) % 2)), { seed: k * 5 + j, caps: 0 });
        if (j < levels.length - 1) {
          const y1 = levels[j + 1]!;
          const r1 = rad(y1);
          wire(m, [-r, yy, r + 0.02], [r1, y1, r1 + 0.02], 0.028, shade(WOOD.grey, 0.8));
          wire(m, [r, yy, r + 0.05], [-r1, y1, r1 + 0.05], 0.028, shade(WOOD.grey, 0.94));
        }
      }
      m.pop();
    }
    planks(m, [0.75, 7.95, -0.75], [-1.5, 0, 0], [0, 0, 1.5], WOOD.grey, 5, { bw: 0.25, th: 0.05, ends: 3, edges: true, under: true, uneven: 0.05 });
    // rungs up one face
    for (let i = 1; i < 26; i++) {
      const yy = i * 0.3;
      const r = rad(yy) * 0.34;
      wire(m, [-r, yy, rad(yy) + 0.03], [r, yy, rad(yy) + 0.03], 0.014, IRON, 0.3);
    }
    // the wheel: eighteen tin sails on two iron rings (static; the spinning one is an actor later if wanted)
    m.push().translate(0, H + 0.2, 0.5);
    const NB = 18;
    for (let i = 0; i < NB; i++) {
      const a = (i / NB) * Math.PI * 2;
      m.push().rotate(0, 0, a);
      m.push().translate(0, 0.98, 0).rotate(0, 0.5, 0);
      const c = i % 5 === 0 ? mixCol(TIN_ROOF, 0x8a4a2a, 0.4) : shade(TIN_ROOF, i % 2 ? 1.05 : 0.86);
      quad(m, [-0.045, -0.56, 0], [0.045, -0.56, 0], [0.17, 0.6, 0], [-0.17, 0.6, 0], shade(c, 0.8), shade(c, 0.8), c, c, 0.5);
      quad(m, [0.045, -0.56, 0], [-0.045, -0.56, 0], [-0.17, 0.6, 0], [0.17, 0.6, 0], shade(c, 0.5), shade(c, 0.5), shade(c, 0.62), shade(c, 0.62), 0.3);
      m.pop();
      m.pop();
      const b = ((i + 1) / NB) * Math.PI * 2;
      for (const rr of [0.5, 1.45]) wire(m, [-Math.sin(a) * rr, Math.cos(a) * rr, 0], [-Math.sin(b) * rr, Math.cos(b) * rr, 0], 0.012, IRON, 0.4);
    }
    m.cyl(0, -0.2, 0.2, 0, 0.12, 0.12, 6, IRON, 0.4);
    m.pop();
    m.box(0, H + 0.2, 0.15, 0.3, 0.34, 0.5, shade(IRON, 1.3), 0.4);
    // tail vane: two stays and a painted sheet in three stripes, gone pale
    wire(m, [0, H + 0.3, 0.1], [0, H + 0.55, -1.5], 0.022, IRON, 0.4);
    wire(m, [0, H + 0.1, 0.1], [0, H - 0.15, -1.5], 0.022, IRON, 0.4);
    const stripe = (k0: number, k1: number, c: Col) => {
      const yn = (k: number) => H - 0.3 + k;
      const yf = (k: number) => H - 0.1 + 0.6 * k;
      quad(m, [0, yn(k0), -1.4], [0, yn(k1), -1.4], [0, yf(k1), -2.55], [0, yf(k0), -2.55], c, c, shade(c, 0.86), shade(c, 0.86), 0.3);
      quad(m, [0, yn(k1), -1.4], [0, yn(k0), -1.4], [0, yf(k0), -2.55], [0, yf(k1), -2.55], shade(c, 0.9), shade(c, 0.9), shade(c, 0.76), shade(c, 0.76), 0.3);
    };
    stripe(0, 0.33, 0x8c3a2a);
    stripe(0.33, 0.67, 0xb9aa8c);
    stripe(0.67, 1, 0x8c3a2a);
    // the pump rod down the middle to the pump head
    wire(m, [0, H, 0], [0, 0.9, 0], 0.016, IRON, 0.4);
    m.cyl(0, 0, 0.95, 0, 0.11, 0.09, 6, 0x4a4e52, 0.4);
    wire(m, [0, 0.72, 0.08], [0, 0.6, 0.45], 0.03, 0x4a4e52, 0.4);
  });
  d.post(x, d.ground.heightAt(x, z), z, 0.9, 6);
}

/** A town well: three courses of stone under a coping, a shingled roof on two posts, a windlass with its rope and bucket. */
export function well(m: MeshBuilder, x: number, z: number): void {
  if (made(m, 'well', x, 0, z, 0)) return;
  m.push().translate(x, 0, z);
  const N = 9;
  const STONE = 0x85776a;
  const seed = Math.round(x * 13 + z * 7) + 5;
  for (let k = 0; k < 3; k++) {
    const ya = k * 0.3 - 0.04;
    const yb = (k + 1) * 0.3;
    // the wall is one ring of 2N faces; a stone is two of them, and each course breaks joint with the one below
    for (let i = 0; i < N; i++) {
      const r = pickAt(i, k, seed);
      const c = r > 0.86 ? mixCol(STONE, 0xb09a84, 0.5) : r < 0.12 ? shade(STONE, 0.72) : shade(STONE, 0.84 + 0.32 * pickAt(i, k, seed + 3));
      const R = 1.08;
      for (let h = 0; h < 2; h++) {
        const f = 2 * i + (k % 2) + h;
        const a0 = (f / (2 * N)) * Math.PI * 2 + 0.2 + (h === 0 ? 0.008 : 0);
        const a1 = ((f + 1) / (2 * N)) * Math.PI * 2 + 0.2 - (h === 1 ? 0.008 : 0);
        quad(m, [Math.cos(a0) * R, ya, Math.sin(a0) * R], [Math.cos(a0) * R, yb - 0.02, Math.sin(a0) * R], [Math.cos(a1) * R, yb - 0.02, Math.sin(a1) * R], [Math.cos(a1) * R, ya, Math.sin(a1) * R], shade(c, 0.66), shade(c, 1.06), shade(c, 1.06), shade(c, 0.66));
      }
    }
  }
  // the mortar behind the stones, the coping, the shaft and the water down it
  m.loft(
    [
      { p: [0, -0.04, 0], rx: 1.04, rz: 1.04, col: shade(STONE, 0.4) },
      { p: [0, 0.9, 0], rx: 1.04, rz: 1.04, col: shade(STONE, 0.5) },
    ],
    N,
    false,
    false,
  );
  const water: [number, number, number][] = [];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2 + 0.2;
    const a1 = ((i + 1) / N) * Math.PI * 2 + 0.2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const c = shade(STONE, 1.0 + 0.24 * pickAt(i, 9, seed));
    quad(m, [c0 * 1.14, 0.9, s0 * 1.14], [c0 * 0.76, 0.9, s0 * 0.76], [c1 * 0.76, 0.9, s1 * 0.76], [c1 * 1.14, 0.9, s1 * 1.14], c);
    quad(m, [c0 * 1.14, 0.84, s0 * 1.14], [c0 * 1.14, 0.9, s0 * 1.14], [c1 * 1.14, 0.9, s1 * 1.14], [c1 * 1.14, 0.84, s1 * 1.14], shade(c, 0.8));
    quad(m, [c0 * 0.76, 0.9, s0 * 0.76], [c0 * 0.76, 0.25, s0 * 0.76], [c1 * 0.76, 0.25, s1 * 0.76], [c1 * 0.76, 0.9, s1 * 0.76], shade(STONE, 0.5), shade(STONE, 0.16), shade(STONE, 0.16), shade(STONE, 0.5));
    water.unshift([c0 * 0.76, 0.25, s0 * 0.76]);
  }
  m.poly(water, 0x1c2a30, 0.9);
  // posts, the tie between them, braces up to it
  const T = WOOD.dark;
  for (const sx of [-1, 1]) {
    baulk(m, [sx * 1.0, 0, 0], [sx * 1.0, 2.72, 0], 0.15, 0.15, T, { k0: 0.7, k1: 1.08, caps: 0, arris: true, seed: sx + 2 });
    baulk(m, [sx * 1.0, 2.05, 0], [sx * 0.5, 2.62, 0], 0.07, 0.09, shade(T, 1.1), { caps: 0, seed: sx + 4, up: [0, 0, 1] });
    plate(m, [sx * 1.0, 1.75, 0.078], [0, 0, 1], [1, 0, 0], 0.2, 0.2, 4, IRON);
  }
  baulk(m, [-1.3, 2.68, 0], [1.3, 2.68, 0], 0.12, 0.14, T, { seed: 9 });
  // the windlass: a drum with the rope wound on its middle, an iron crank
  m.push().translate(0, 1.75, 0).rotate(0, 0, -Math.PI / 2);
  const RP = 0xb89b68;
  m.loft(
    [
      { p: [0, -0.93, 0], rx: 0.085, rz: 0.085, col: shade(WOOD.raw, 0.8) },
      { p: [0, -0.3, 0], rx: 0.085, rz: 0.085, col: WOOD.raw },
      { p: [0, -0.3, 0], rx: 0.12, rz: 0.12, col: shade(RP, 0.8) },
      { p: [0, 0, 0], rx: 0.125, rz: 0.125, col: shade(RP, 0.9) },
      { p: [0, 0.3, 0], rx: 0.12, rz: 0.12, col: shade(RP, 0.86) },
      { p: [0, 0.3, 0], rx: 0.085, rz: 0.085, col: WOOD.raw },
      { p: [0, 0.93, 0], rx: 0.085, rz: 0.085, col: shade(WOOD.raw, 0.8) },
    ],
    6,
    false,
    false,
  );
  m.pop();
  rope(m, [[1.08, 1.75, 0], [1.24, 1.75, 0], [1.24, 1.5, 0.12], [1.42, 1.5, 0.12]], 0.02, IRON, 0.4);
  // rope and bucket
  wire(m, [0.2, 1.64, 0], [0.2, 1.2, 0], 0.014, RP);
  staves(m, 0.2, 0, 0.9, 1.16, 0.11, 0.15, 7, WOOD.raw, seed, { k0: 0.7, k1: 1 });
  staves(m, 0.2, 0, 0.93, 1.16, 0.1, 0.14, 7, shade(WOOD.raw, 0.45), seed, { k0: 0.6, k1: 1, inside: true });
  hoop(m, 0.2, 0, 1.08, 0.14, 7, 0.03, IRON);
  wire(m, [0.06, 1.15, 0], [0.2, 1.22, 0], 0.008, IRON, 0.4);
  wire(m, [0.34, 1.15, 0], [0.2, 1.22, 0], 0.008, IRON, 0.4);
  // the roof: shingles both slopes, boarded gables, the ridge
  const rng = new Rng(seed);
  roofPlane(m, [-1.4, 2.66, 0.98], [2.8, 0, 0], [0, 0.62, -0.98], SHINGLE, rng, false, true);
  roofPlane(m, [1.4, 2.66, -0.98], [-2.8, 0, 0], [0, 0.62, 0.98], SHINGLE, rng, false, true);
  for (const sx of [-1, 1]) {
    const gx = sx * 1.3;
    const gc = shade(WOOD.grey, 0.8);
    const i0 = m.vert(gx, 2.7, -0.86, shade(gc, 0.8), 0);
    const i1 = m.vert(gx, 2.7, 0.86, shade(gc, 0.8), 0);
    const i2 = m.vert(gx, 3.25, 0, gc, 0);
    m.tri(i0, i1, i2).tri(i0, i2, i1);
  }
  slab(m, 0, 3.3, 0, 2.86, 0.07, 0.16, shade(SHINGLE, 0.7), 'xXYzZ');
  m.pop();
}

/** An A tent: canvas in seamed widths, dusty at the hem, open at the front with the flaps tied back and the dark inside, on a ridge pole with guy ropes pegged out. */
export function tent(m: MeshBuilder, x: number, z: number, yaw: number, col: Col = 0xcfc3a4, y = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const L = 3.2;
  const W = 1.5;
  const H = 1.9;
  const seed = seedAt(m, x, z, y);
  const C = mixCol(col, 0xa89878, 0.25);
  const dust = (c: Col) => mixCol(shade(c, 0.66), 0x9a6a4a, 0.3);
  const inside = shade(col, 0.2);
  const NP = 3;
  for (let i = 0; i < NP; i++) {
    const z0 = -L / 2 + (L * i) / NP;
    const z1 = -L / 2 + (L * (i + 1)) / NP;
    for (const sx of [-1, 1]) {
      const r = pickAt(i, sx, seed);
      const c = shade(C, (sx > 0 ? 0.94 : 1.02) * (0.8 + 0.3 * r) * (r > 0.85 ? 0.8 : 1));
      if (sx > 0) quad(m, [W, 0, z1], [W, 0, z0], [0, H, z0], [0, H, z1], dust(c), dust(c), c, c);
      else quad(m, [-W, 0, z0], [-W, 0, z1], [0, H, z1], [0, H, z0], dust(c), dust(c), c, c);
    }
  }
  // the inside of both slopes and of the back wall
  quad(m, [W - 0.02, 0, -L / 2], [W - 0.02, 0, L / 2], [0, H - 0.03, L / 2], [0, H - 0.03, -L / 2], inside, inside, shade(inside, 1.6), shade(inside, 1.6));
  quad(m, [-W + 0.02, 0, L / 2], [-W + 0.02, 0, -L / 2], [0, H - 0.03, -L / 2], [0, H - 0.03, L / 2], inside, inside, shade(inside, 1.6), shade(inside, 1.6));
  const bk = shade(C, 0.8);
  for (const sx of [-1, 1]) {
    const c = shade(bk, sx > 0 ? 1 : 0.9);
    const i0 = m.vert(sx * W, 0, -L / 2, dust(c), 0);
    const i1 = m.vert(0, 0, -L / 2, dust(c), 0);
    const i2 = m.vert(0, H, -L / 2, c, 0);
    if (sx > 0) m.tri(i0, i1, i2);
    else m.tri(i1, i0, i2);
  }
  m.poly(
    [
      [-W + 0.03, 0, -L / 2 + 0.02],
      [W - 0.03, 0, -L / 2 + 0.02],
      [0, H - 0.04, -L / 2 + 0.02],
    ],
    inside,
    0,
  );
  // the front: flaps tied back either side of the way in
  for (const sx of [-1, 1]) {
    const c = shade(C, sx > 0 ? 0.9 : 1);
    const i0 = m.vert(sx * W, 0, L / 2, dust(c), 0);
    const i1 = m.vert(sx * W * 0.42, 0, L / 2 + 0.14, dust(c), 0);
    const i2 = m.vert(sx * W * 0.2, H * 0.52, L / 2 + 0.06, shade(c, 0.9), 0);
    const i3 = m.vert(0, H, L / 2, c, 0);
    m.tri(i0, i1, i3).tri(i1, i2, i3).tri(i1, i0, i3).tri(i2, i1, i3);
  }
  // ridge pole on two uprights, guy ropes fore and aft, pegs along the hem
  wire(m, [0, H + 0.02, -L / 2 - 0.2], [0, H + 0.02, L / 2 + 0.2], 0.03, WOOD.dark);
  wire(m, [0, 0, L / 2 + 0.03], [0, H + 0.16, L / 2 + 0.03], 0.034, WOOD.dark, 0, WOOD.grey);
  wire(m, [0, 0, -L / 2 - 0.03], [0, H + 0.16, -L / 2 - 0.03], 0.034, WOOD.dark, 0, WOOD.grey);
  const RP = 0xb89b68;
  for (const sz of [-1, 1]) {
    wire(m, [0, H + 0.1, sz * (L / 2 + 0.05)], [0, 0, sz * (L / 2 + 1.7)], 0.011, RP);
    wire(m, [0, -0.05, sz * (L / 2 + 1.74)], [0, 0.2, sz * (L / 2 + 1.64)], 0.022, WOOD.grey);
    for (const sx of [-1, 1]) {
      wire(m, [sx * (W - 0.02), 0.02, sz * L * 0.3], [sx * (W + 0.45), 0, sz * L * 0.32], 0.01, RP);
      wire(m, [sx * (W + 0.48), -0.05, sz * L * 0.32], [sx * (W + 0.4), 0.17, sz * L * 0.32], 0.02, WOOD.grey);
    }
  }
  m.pop();
}

/** River stones round ash and what is left of the logs (art/street): no fire in it. `size` 1 is 0.52 m to a stone's middle. False when the packs did not come. */
export function fireRing(m: MeshBuilder, x: number, y: number, z: number, size = 1): boolean {
  const yaw = (spot(m, x, y, z) % 63) / 10;
  const tall = 1 + (size - 1) * 0.6;
  if (!made(m, 'fire_stones', x, y, z, yaw, [size, tall, size])) return false;
  return made(m, 'fire_logs', x, y, z, yaw * 3, [1 + (size - 1) * 0.5, tall, 1 + (size - 1) * 0.5]);
}

export function campfire(d: Dresser, m: MeshBuilder, x: number, z: number, y = 0, size = 1): void {
  if (fireRing(m, x, y, z, size)) made(m, 'fire_coals', x, y, z, x + z, [size, 1, size]);
  else {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      m.blob(x + Math.cos(a) * 0.5 * size, y + 0.08, z + Math.sin(a) * 0.5 * size, 0.17, 0.12, 0.15, 5, 2, i % 2 ? 0x6a5a50 : 0x574a42, 0);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + 0.3;
      m.rod([x - Math.cos(a) * 0.4, y + 0.1, z - Math.sin(a) * 0.4], [x + Math.cos(a) * 0.4, y + 0.2, z + Math.sin(a) * 0.4], 0.07, 0.06, 4, 0x2c211b, 0);
    }
    m.blob(x, y + 0.18, z, 0.2, 0.1, 0.2, 5, 2, [7, 2.6, 0.5], 0);
  }
  d.lamps.push({ pos: m.xf(x, y + 0.7, z), color: 0xff7a2a, radius: 12, flicker: 0.3 });
  d.fires.push(m.xf(x, y + 0.2, z));
}

/** A telegraph pole: tarred at the butt, bleached at the head, two crossarms on iron braces, glass insulators on their pins. */
export function telegraphPole(m: MeshBuilder, x: number, z: number, yaw: number, y = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const P = WOOD.dark;
  m.loft(
    [
      { p: [0, -0.4, 0], rx: 0.14, rz: 0.14, col: shade(P, 0.5) },
      { p: [0, 1.1, 0], rx: 0.13, rz: 0.13, col: shade(P, 0.74) },
      { p: [0, 1.4, 0], rx: 0.128, rz: 0.128, col: P },
      { p: [0, 7.2, 0], rx: 0.085, rz: 0.085, col: mixCol(P, WOOD.grey, 0.6) },
    ],
    6,
    false,
    true,
  );
  for (const [ay, half, ins] of [
    [6.6, 0.95, [-0.8, -0.3, 0.3, 0.8]],
    [6.0, 0.7, [-0.55, 0.55]],
  ] as const) {
    baulk(m, [-half, ay, 0.11], [half, ay, 0.11], 0.1, 0.11, shade(P, 1.1), { seed: ay });
    for (const sx of [-1, 1]) wire(m, [sx * half * 0.6, ay - 0.04, 0.17], [0, ay - 0.42, 0.11], 0.012, IRON, 0.4);
    plate(m, [0, ay, 0.16], [0, 0, 1], [1, 0, 0], 0.12, 0.09, 1, IRON);
    for (const sx of ins) {
      slab(m, sx, ay + 0.09, 0.11, 0.025, 0.08, 0.025, shade(P, 0.8), 'xXzZ');
      m.taper(sx, ay + 0.17, 0.11, 0.075, 0.1, 0.075, 0.5, 0.5, 0x8fb0a4, 0.8);
    }
  }
  m.pop();
}

/** A grave: a wooden cross, a stone tablet or a painted board, weathered and never quite upright, at the head of its mound. */
export function graveMarker(m: MeshBuilder, x: number, z: number, yaw: number, kind: number, y = 0): void {
  m.push().translate(x, y, z).rotate(0.06 * ((kind % 3) - 1), yaw, 0.08 * ((kind % 5) - 2));
  if (kind % 3 === 0) {
    baulk(m, [0, -0.05, 0], [0, 1.15, 0], 0.1, 0.07, WOOD.grey, { k0: 0.6, k1: 1.1, caps: 2, seed: kind, up: [0, 0, 1] });
    baulk(m, [-0.3, 0.8, 0.03], [0.3, 0.83, 0.03], 0.05, 0.1, shade(WOOD.grey, 1.08), { seed: kind + 3 });
  } else if (kind % 3 === 1) {
    const S = 0x8f8a84;
    const pts: [number, number][] = [
      [-0.27, 0],
      [0.27, 0],
      [0.25, 0.66],
      [0.15, 0.84],
      [0, 0.9],
      [-0.15, 0.84],
      [-0.25, 0.66],
    ];
    const col = (yy: number) => mixCol(shade(S, 0.7 + 0.4 * yy), 0x9a6a4a, 0.3 * (1 - yy));
    for (const sz of [1, -1]) {
      const ids = pts.map(([px, py]) => m.vert(px, py, sz * 0.07, shade(col(py), sz > 0 ? 1 : 0.8), 0));
      for (let i = 1; i < ids.length - 1; i++) {
        if (sz > 0) m.tri(ids[0]!, ids[i]!, ids[i + 1]!);
        else m.tri(ids[0]!, ids[i + 1]!, ids[i]!);
      }
    }
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[(i + 1) % pts.length]!;
      quad(m, [p[0], p[1], 0.07], [p[0], p[1], -0.07], [q[0], q[1], -0.07], [q[0], q[1], 0.07], shade(col(p[1]), 0.9), shade(col(p[1]), 0.9), shade(col(q[1]), 0.9), shade(col(q[1]), 0.9));
    }
    for (let i = 0; i < 3; i++) pane(m, -0.15 + i * 0.03, 0.15 - i * 0.03, 0.56 - i * 0.11, 0.585 - i * 0.11, 0.074, shade(S, 0.5));
  } else {
    slab(m, 0, 0.33, 0, 0.5, 0.7, 0.06, shade(WOOD.grey, 0.84), 'xXYzZ');
    for (let i = 0; i < 2; i++) pane(m, -0.17, 0.17, 0.44 - i * 0.12, 0.47 - i * 0.12, 0.034, shade(WOOD.dark, 0.6));
  }
  m.pop();
  // the mound, a few stones along it
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.02, 1.0, 0.45, 0.16, 0.95, 6, 2, 0x8a5a3c, 0);
  for (let i = 0; i < 3; i++) m.taper(0.34 - i * 0.33, 0.07, 0.3 + i * 0.5, 0.2, 0.14, 0.16, 0.6, 0.6, shade(0x8f8a84, 0.8 + i * 0.1), 0);
  m.pop();
}

export { mixCol, THREE };
