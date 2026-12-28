// What Underhalt is built of, the station at the foot of the shaft
// (mines-south.ts puts it together): the strip along the line, the gantry its
// name hangs from, the wagon wheels of lanterns, the wheel on the blast door.
//
// Data in, triangles out: nothing here touches the page or the live scene.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, baulk, plate, quad, slab, strap, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD, lanternBody } from '../props/town.ts';
import { trackFrame } from '../rail.ts';
import { kneeBrace, stagePost } from './candlewick.ts';

type Frame = ReturnType<typeof trackFrame>;
type P2 = [number, number];

const DECKING: Col = 0x86664a;
const TIM: Col = 0x6a5240;
const LINE_WHITE: Col = 0xd9cfb6;
const R = (n: number): number => hash1(Math.round(n * 131.7) + 977);

export interface Strip {
  /** From the rails to its edge, and to its back. */
  edge: number;
  back: number;
  /** Half its length along the line. */
  half: number;
  /** Its boards over the rail, and the ground under it. */
  y: number;
  floor: number;
  /** The part of its back that another deck is laid against. */
  against: P2;
}

/** The boards along the line, on the side of local +x: each cut to the curve, a worn white lip, a boarded face to the track. */
export function strip(m: MeshBuilder, f: Frame, s0: number, o: Strip): void {
  const { edge, back, half, y: Y, floor } = o;
  /** A point `s` along the line and `x` out from the rails, in the station's frame. */
  const at = (s: number, x: number, y: number): V3 => {
    const q = trackFrame(s0 + s);
    const dx = q.x + x * Math.cos(q.yaw) - f.x;
    const dz = q.z - x * Math.sin(q.yaw) - f.z;
    return [dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw), y, dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)];
  };
  const n = Math.round((half * 2) / 0.29);
  const step = (half * 2) / n;
  for (let k = 0; k < n; k++) {
    const [a, b] = [-half + k * step + 0.007, -half + (k + 1) * step - 0.007];
    const h = R(k * 3.7 + 1.3);
    const c = h > 0.93 ? mixCol(DECKING, 0xb89a72, 0.4) : h < 0.08 ? shade(DECKING, 0.68) : shade(DECKING, 0.82 + 0.28 * R(k * 5.9));
    const lip = shade(R(k * 2.3) > 0.78 ? mixCol(LINE_WHITE, DECKING, 0.55) : LINE_WHITE, 0.72 + 0.2 * R(k * 7.1));
    const mid = shade(mixCol(c, WOOD.grey, 0.2), 1.14);
    const g = at(0, 1, 0);
    m.grainPush(1, g[0], 0, g[2]);
    quad(m, at(a, edge + 0.17, Y), at(a, edge, Y), at(b, edge, Y), at(b, edge + 0.17, Y), shade(lip, 0.9), lip, lip, shade(lip, 0.9));
    const half_ = (edge + back) / 2 - 0.3;
    quad(m, at(a, half_, Y), at(a, edge + 0.17, Y), at(b, edge + 0.17, Y), at(b, half_, Y), mid, shade(c, 0.92), shade(c, 0.92), mid);
    quad(m, at(a, back, Y), at(a, half_, Y), at(b, half_, Y), at(b, back, Y), shade(c, 0.88), mid, mid, shade(c, 0.88));
    // their ends, to the track and out at the back
    quad(m, at(a, edge, Y - 0.09), at(b, edge, Y - 0.09), at(b, edge, Y), at(a, edge, Y), shade(lip, 0.55), shade(lip, 0.55), shade(lip, 0.9), shade(lip, 0.9));
    const z = at((a + b) / 2, back, 0)[2];
    if (z < o.against[0] || z > o.against[1]) quad(m, at(b, back, Y - 0.09), at(a, back, Y - 0.09), at(a, back, Y), at(b, back, Y), shade(c, 0.6), shade(c, 0.6), shade(c, 1.04), shade(c, 1.04));
    m.grainPop();
  }
  // the dark under the boards, so no gap between two is a bright line
  const bays = 6;
  const L = (half * 2) / bays;
  for (let k = 0; k < bays; k++) {
    const [a, b] = [-half + k * L, -half + (k + 1) * L];
    const dk = shade(DECKING, 0.24);
    quad(m, at(a, back - 0.02, Y - 0.03), at(a, edge + 0.02, Y - 0.03), at(b, edge + 0.02, Y - 0.03), at(b, back - 0.02, Y - 0.03), dk);
    // the face to the track: a cap beam, and boards from it to the ground
    baulk(m, at(a, edge + 0.13, Y - 0.2), at(b, edge + 0.13, Y - 0.2), 0.16, 0.22, shade(TIM, 1.15), { caps: k ? 0 : 3, arris: true, seed: k });
    for (let j = 0; j < 4; j++) {
      const [y0, y1] = [floor + ((Y - 0.3 - floor) * j) / 4, floor + ((Y - 0.3 - floor) * (j + 1)) / 4 - 0.016];
      const c = shade(TIM, 0.62 + 0.3 * R(k * 5 + j * 2.3));
      quad(m, at(a, edge + 0.15, y0), at(b, edge + 0.15, y0), at(b, edge + 0.15, y1), at(a, edge + 0.15, y1), shade(c, 0.84), shade(c, 0.84), c, c);
    }
  }
  // the bents: a post at the face, one half way, one at the back, a cap over them and a brace
  for (let k = 0; k <= bays; k++) {
    const s = -half + 0.12 + ((half * 2 - 0.24) * k) / bays;
    const cap = Y - 0.34;
    baulk(m, at(s, edge + 0.1, cap), at(s, back - 0.05, cap), 0.17, 0.22, shade(TIM, 1.05), { seed: k + 20, caps: 3 });
    for (const x of [edge + 0.06, (edge + back) / 2, back - 0.18]) baulk(m, at(s, x, floor - 0.2), at(s, x, cap - 0.1), 0.2, 0.2, shade(TIM, 0.92), { seed: k + x, caps: 0, k0: 0.6, k1: 1.05, arris: x < 3 });
    if (k < bays) baulk(m, at(s, back - 0.18, Y - 0.2), at(-half + 0.12 + ((half * 2 - 0.24) * (k + 1)) / bays, back - 0.18, Y - 0.2), 0.14, 0.2, shade(TIM, 1.0), { seed: k + 30, caps: 0 });
  }
}

/** The square deck behind the strip: what holds its boards up, and the X braces down its open side (at x1). */
export function deckFrame(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, floor: number): void {
  const n = 5;
  const z = (i: number): number => z0 + 0.25 + ((z1 - z0 - 0.5) * i) / n;
  for (let i = 0; i <= n; i++) {
    baulk(m, [x0 + 0.05, y - 0.23, z(i)], [x1 - 0.02, y - 0.23, z(i)], 0.18, 0.24, shade(TIM, 1.0), { caps: 2, seed: i + 50 });
    for (const x of [x0 + 0.3, (x0 + x1) / 2, x1 - 0.2]) baulk(m, [x, floor - 0.25, z(i)], [x, y - 0.33, z(i)], 0.21, 0.21, shade(TIM, 0.95), { caps: 0, seed: i * 3 + x, k0: 0.62, k1: 1.05, arris: x > x1 - 1 });
    if (i === n) continue;
    baulk(m, [x1 - 0.17, y - 0.4, z(i)], [x1 - 0.17, floor + 0.12, z(i + 1)], 0.07, 0.15, shade(TIM, 1.08), { caps: 0, seed: i + 60 });
    baulk(m, [x1 - 0.23, floor + 0.12, z(i)], [x1 - 0.23, y - 0.4, z(i + 1)], 0.07, 0.15, shade(TIM, 0.95), { caps: 0, seed: i + 70 });
  }
  baulk(m, [x1 - 0.02, y - 0.17, z0 - 0.03], [x1 - 0.02, y - 0.17, z1 + 0.03], 0.09, 0.27, shade(TIM, 1.18), { arris: true, seed: 80 });
  for (const e of [z0 + 0.02, z1 - 0.02]) baulk(m, [x0, y - 0.17, e], [x1, y - 0.17, e], 0.09, 0.27, shade(TIM, 1.12), { arris: true, seed: 81 + e });
}

/** Two posts and a beam along local z at x, a framed board hung from it on straps (the lettering is the caller's, both faces). */
export function gantry(m: MeshBuilder, x: number, za: number, zb: number, y: number, over: number, board: { w: number; h: number; y: number }): void {
  const top = y + over;
  const mid = (za + zb) / 2;
  for (const z of [za, zb]) {
    const s = z === za ? 1 : -1;
    m.push().translate(0, y, 0);
    stagePost(m, x, z, over - 0.05, 0.21, shade(TIM, 1.15), Math.round(z * 7) + 5);
    m.pop();
    kneeBrace(m, [x, top - 1.1, z + s * 0.06], [x, top - 0.02, z + s * 1.02], shade(TIM, 1.1), 7);
    strap(m, [x, y + over - 1, z], [x, y + over, z], 0.21, 0.21, 0.86, 0.08);
  }
  baulk(m, [x, top + 0.1, za - 0.55], [x, top + 0.1, zb + 0.55], 0.22, 0.25, shade(TIM, 1.2), { arris: true, seed: 9 });
  // the board: a dark field in a frame with cut corners
  const { w, h } = board;
  slab(m, x, board.y, mid, 0.08, h, w, 0x2c2420, 'xXyYzZ');
  for (const s of [-1, 1]) {
    baulk(m, [x, board.y + (s * h) / 2, mid - w / 2 - 0.1], [x, board.y + (s * h) / 2, mid + w / 2 + 0.1], 0.15, 0.11, shade(WOOD.dark, 1.25), { arris: true, seed: 12 + s });
    baulk(m, [x, board.y - h / 2, mid + (s * w) / 2], [x, board.y + h / 2, mid + (s * w) / 2], 0.13, 0.1, shade(WOOD.dark, 1.2), { caps: 0, seed: 14 + s });
    const z = mid + s * w * 0.36;
    slab(m, x, (board.y + h / 2 + top) / 2, z, 0.03, top - board.y - h / 2, 0.07, IRON_DARK, 'xXzZ', 0.4);
  }
}

/** A wagon's wheel hung flat on four chains, a lantern stood on its rim at the end of every spoke. */
export function wheelOfLamps(m: MeshBuilder, r: number, chain: number, glass: Col): void {
  const n = 8;
  const at = (a: number, d: number, y: number): V3 => [Math.sin(a) * d, y, Math.cos(a) * d];
  const wood = shade(WOOD.raw, 0.92);
  for (let i = 0; i < n * 2; i++) {
    const [a, b] = [(i / (n * 2)) * Math.PI * 2, ((i + 1) / (n * 2)) * Math.PI * 2];
    const c = shade(wood, 0.9 + 0.24 * R(i * 3.1));
    const [ri, ro] = [r - 0.11, r + 0.02];
    // felloe: top, underside, inner face; then the tyre
    quad(m, at(b, ri, 0.06), at(a, ri, 0.06), at(a, ro, 0.06), at(b, ro, 0.06), shade(c, 1.1));
    quad(m, at(a, ri, -0.06), at(b, ri, -0.06), at(b, ro, -0.06), at(a, ro, -0.06), shade(c, 0.72));
    quad(m, at(b, ri, -0.06), at(a, ri, -0.06), at(a, ri, 0.06), at(b, ri, 0.06), shade(c, 0.6), shade(c, 0.6), c, c);
    quad(m, at(a, ro + 0.012, -0.075), at(b, ro + 0.012, -0.075), at(b, ro + 0.012, 0.075), at(a, ro + 0.012, 0.075), IRON_DARK, IRON_DARK, shade(IRON_DARK, 1.6), shade(IRON_DARK, 1.6), 0.45);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    baulk(m, at(a, 0.12, 0), at(a, r - 0.09, 0), 0.075, 0.075, shade(wood, 0.95 + 0.15 * R(i)), { caps: 0, seed: i });
    lanternBody(m, ...at(a, r - 0.05, 0.27), true, 0, 1.25, glass);
    if (i % 2 === 0) wire(m, at(a, r - 0.05, 0.08), [0, 1.35, 0], 0.016, IRON_DARK, 0.4);
  }
  for (const [y0, y1, a, b] of [
    [-0.16, -0.1, 0.09, 0.17],
    [-0.1, 0.1, 0.17, 0.17],
    [0.1, 0.17, 0.17, 0.08],
  ] as const) m.cyl(0, y0, y1, 0, a, b, 8, y0 === -0.1 ? shade(wood, 0.85) : IRON_DARK, y0 === -0.1 ? 0 : 0.45);
  wire(m, [0, 1.35, 0], [0, chain, 0], 0.022, IRON_DARK, 0.4);
  plate(m, [0, 1.35, 0.03], [0, 0, 1], [1, 0, 0], 0.14, 0.14, 1);
}

/** The wheel that draws a vault's bolts, on the plane z = 0 facing +z: a round rim, five spokes, a hub with a brass cap. */
export function handWheel(m: MeshBuilder, r: number, col: Col): void {
  const n = 16;
  const at = (a: number, d: number, z: number): V3 => [Math.cos(a) * d, Math.sin(a) * d, z];
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const c = shade(col, 0.9 + 0.2 * R(i));
    const t = 0.055;
    // (six-sided would be eight faces more a segment: a diamond reads as round at this size)
    for (const [p, q, k] of [
      [[r, t], [r + t, 0], 1],
      [[r - t, 0], [r, t], 1.25],
      [[r, -t], [r - t, 0], 0.7],
      [[r + t, 0], [r, -t], 0.6],
    ] as const) quad(m, at(b, p[0], p[1]), at(a, p[0], p[1]), at(a, q[0], q[1]), at(b, q[0], q[1]), shade(c, k), shade(c, k), shade(c, k), shade(c, k), 0.4);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    baulk(m, at(a, 0.1, 0.02), at(a, r - 0.02, 0), 0.07, 0.07, col, { caps: 0, gloss: 0.4, seed: i });
  }
  m.push().rotate(Math.PI / 2, 0, 0);
  m.cyl(0, -0.08, 0.1, 0, 0.16, 0.15, 8, shade(col, 0.8), 0.4);
  m.cyl(0, 0.1, 0.16, 0, 0.1, 0.06, 8, 0xc9973a, 0.7);
  m.pop();
}

/**
 * A bank held back: boards on edge behind driven posts, a waling along their
 * heads. Its middle is at x = 0 and it faces +z; `h` high over y = 0, and it
 * goes `down` under that, for the ground is not level.
 */
export function lagging(m: MeshBuilder, len: number, h: number, down: number, seed: number): void {
  const n = Math.max(2, Math.round(len / 1.35));
  const xAt = (i: number): number => -len / 2 + 0.1 + (i / n) * (len - 0.2);
  // the boards, each over two bays and broken over a post, no two courses alike
  const rows = Math.ceil((h + down) / 0.23);
  m.grainPush(1, 1, 0, 0);
  for (let r = 0; r < rows; r++) {
    const y = -down + 0.11 + r * 0.23;
    if (y > h - 0.06) break;
    for (let i = r % 2 ? -1 : 0; i < n; i += 2) {
      const a = xAt(Math.max(0, i)) - (i <= 0 ? 0.1 : 0);
      const b = xAt(Math.min(n, i + 2)) + (i + 2 >= n ? 0.1 : 0);
      const k = seed * 7.3 + r * 3.1 + i;
      slab(m, (a + b) / 2, y, (R(k) - 0.5) * 0.035, b - a - 0.015, 0.212, 0.05, mixCol(shade(TIM, 0.72 + 0.42 * R(k + 0.4)), WOOD.grey, 0.3 * R(k + 0.7)), 'ZYxX');
    }
  }
  m.grainPop();
  for (let i = 0; i <= n; i++) {
    const lean = (R(seed + i * 1.7) - 0.5) * 0.08;
    baulk(m, [xAt(i), -down - 0.2, 0.125], [xAt(i) + lean, h + 0.1 + 0.1 * R(seed + i), 0.115], 0.17, 0.17, shade(TIM, 0.85 + 0.25 * R(seed + i * 2.3)), { arris: true, caps: 2, seed: seed + i, k0: 0.62, k1: 1.06 });
  }
  baulk(m, [-len / 2, h - 0.16, 0.255], [len / 2, h - 0.2, 0.25], 0.09, 0.17, shade(TIM, 1.05), { arris: true, seed });
  for (let i = 0; i <= n; i += 2) plate(m, [xAt(i), h - 0.18, 0.302], [0, 0, 1], [1, 0, 0], 0.12, 0.12, 1);
}

/** The lagging stood from a to b (world x, z) over the floor at y, with its solid. It faces (az - bz, bx - ax). */
export function shore(d: Dresser, ax: number, az: number, bx: number, bz: number, y: number, h: number, down: number, seed: number): void {
  const len = Math.hypot(bx - ax, bz - az);
  const yaw = Math.atan2(az - bz, bx - ax);
  const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
  d.place(x, z, yaw, (m) => lagging(m, len, h, down, seed), y);
  d.solid(x, z, yaw, y, 0, (h - down) / 2, 0.08, len / 2, (h + down) / 2 + 0.1, 0.16);
}

// (their names, and the call that throws them, are the running game's too: it may import nothing from this folder)
export { POINTS, setPoints } from '../underhalt-points.ts';
