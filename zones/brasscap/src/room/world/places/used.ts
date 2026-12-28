// What hands leave: the ring under a cup, a form half written, a trunk with its strap undone, a tally kept on a wall.
// And the stone of the ranches with a mason's face on it. Every one is drawn into the mesh it is handed, a few hundred
// triangles at most; nothing here is solid.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { IRON_DARK, baulk, quad, slab, wire } from '../props/joinery.ts';
import type { pane, V3 } from '../props/joinery.ts';
import { WOOD, made } from '../props/town.ts';
import { cup, papers, put, turned } from './furniture.ts';
import { face3, sheet } from '../props/furnishings.ts';

export { bedding, boot, boots, trunk } from '../props/furnishings.ts';

const PAPER: Col = 0xe0d2ae;
const INK: Col = 0x3a3036;
const CHALK: Col = 0xd8d2c4;
const LEATHER: Col = 0x6a3a22;
const BRASS: Col = 0xb8893a;

// ------------------------------------------------------------------ stone

/**
 * A squared stone as a mason leaves it: a dressed margin round each face named (`Z z X x`), the middle broken off rough
 * and standing out of it. Its top is drawn, for the next course sets back a finger.
 */
export function ashlar(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, seed: number, faces = 'Z', top = true): void {
  const r = (k: number): number => hash1(seed * 13.7 + k * 5.3);
  const [hw, hh, hd] = [w / 2, h / 2, d / 2];
  let k = 0;
  for (const f of faces) {
    const long = f === 'Z' || f === 'z';
    const [a, out] = long ? [hw, hd] : [hd, hw];
    const s = f === 'Z' || f === 'X' ? 1 : -1;
    // (u runs to the right of whoever looks at the face)
    const P = (u: number, v: number, o: number): V3 => (long ? [x + u * s, y + v, z + (out + o) * s] : [x + (out + o) * s, y + v, z - u * s]);
    const e = Math.min(0.045, a * 0.3, hh * 0.34);
    const q = (i: number): number => e * (0.7 + 0.9 * r(k + i));
    const o = (i: number): number => 0.014 + 0.026 * r(k + 10 + i);
    const rim: V3[] = [P(-a, -hh, 0), P(a, -hh, 0), P(a, hh, 0), P(-a, hh, 0)];
    const mid: V3[] = [P(-a + q(0), -hh + q(1), o(0)), P(a - q(2), -hh + q(3), o(1)), P(a - q(4), hh - q(5), o(2)), P(-a + q(6), hh - q(7), o(3))];
    const c = shade(col, (long ? 1 : 0.9) * (0.96 + 0.08 * r(k + 20)));
    quad(m, rim[0]!, rim[1]!, mid[1]!, mid[0]!, shade(c, 0.62), shade(c, 0.62), shade(c, 0.86), shade(c, 0.86));
    quad(m, rim[1]!, rim[2]!, mid[2]!, mid[1]!, shade(c, 0.76), shade(c, 0.8), shade(c, 0.95), shade(c, 0.92));
    quad(m, rim[2]!, rim[3]!, mid[3]!, mid[2]!, shade(c, 1.12), shade(c, 1.12), shade(c, 1.06), shade(c, 1.06));
    quad(m, rim[3]!, rim[0]!, mid[0]!, mid[3]!, shade(c, 0.94), shade(c, 0.86), shade(c, 0.94), shade(c, 1.0));
    // the break across the middle: one scar from edge to edge, off the straight, the stone a little fuller on one side of it
    const t0 = 0.25 + 0.5 * r(k + 30);
    const t1 = 0.25 + 0.5 * r(k + 31);
    const across = a > hh * 1.15;
    const pt = (i: number, j: number, t: number): V3 => {
      const [p, q2] = [mid[i]!, mid[j]!];
      const b = 0.004 + 0.012 * r(k + 32 + i);
      return [p[0] + (q2[0] - p[0]) * t + (long ? 0 : s * b), p[1] + (q2[1] - p[1]) * t, p[2] + (q2[2] - p[2]) * t + (long ? s * b : 0)];
    };
    const [n0, n1] = [0.95 + 0.07 * r(k + 41), 0.98 + 0.09 * r(k + 42)];
    if (across) {
      const [e0, e1] = [pt(0, 1, t0), pt(3, 2, t1)];
      quad(m, mid[0]!, e0, e1, mid[3]!, shade(c, n0));
      quad(m, e0, mid[1]!, mid[2]!, e1, shade(c, n1));
    } else {
      const [e0, e1] = [pt(0, 3, t0), pt(1, 2, t1)];
      quad(m, mid[0]!, mid[1]!, e1, e0, shade(c, n0 * 0.95));
      quad(m, e0, e1, mid[2]!, mid[3]!, shade(c, n1));
    }
    k += 50;
  }
  if (top) quad(m, [x - hw, y + hh, z + hd], [x + hw, y + hh, z + hd], [x + hw, y + hh, z - hd], [x - hw, y + hh, z - hd], shade(col, 1.12));
}

// ------------------------------------------------------------------ on a table

/** Where a wet cup stood: a dark ring in the wood, not quite closed. */
export function cupRing(m: MeshBuilder, x: number, y: number, z: number, wood: Col, turn = 0, r = 0.043): void {
  const c = shade(wood, 0.42);
  for (let i = 0; i < 13; i++) {
    const a = turn + (i / 15) * 6.283;
    const b = turn + ((i + 1) / 15) * 6.283;
    const w = 0.0035 + 0.0035 * hash1(i * 3.1 + turn);
    quad(m, [x + Math.sin(a) * (r + w), y + 0.0016, z + Math.cos(a) * (r + w)], [x + Math.sin(b) * (r + w), y + 0.0016, z + Math.cos(b) * (r + w)], [x + Math.sin(b) * (r - w), y + 0.0016, z + Math.cos(b) * (r - w)], [x + Math.sin(a) * (r - w), y + 0.0016, z + Math.cos(a) * (r - w)], c);
  }
}

/** A cup somebody drinks from, and the rings it has left beside it. */
export function drunk(m: MeshBuilder, x: number, y: number, z: number, wood: Col, turn = 0.6, tin = false): void {
  cupRing(m, x - 0.1, y, z + 0.035, wood, turn);
  cupRing(m, x - 0.055, y, z - 0.07, wood, turn + 2.4, 0.041);
  cup(m, x, y, z, turn, tin);
}

export function pencil(m: MeshBuilder, x: number, y: number, z: number, yaw: number, l = 0.15): void {
  const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
  wire(m, [x, y + 0.006, z], [x + dx * l * 0.86, y + 0.006, z + dz * l * 0.86], 0.0052, 0xa8482a, 0.3);
  wire(m, [x + dx * l * 0.86, y + 0.006, z + dz * l * 0.86], [x + dx * l, y + 0.003, z + dz * l], 0.003, 0x2a2220);
}

/** A telegraph form: its printed head and rules, and the words as far as they go. */
export function telegram(m: MeshBuilder, x: number, y: number, z: number, yaw: number, lines = 3, s = 1): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0).scale(s);
  const [w, h] = [0.2, 0.26];
  const line = (u0: number, u1: number, v: number, t: number, c: Col): void => quad(m, [u0, 0.0034, v + t], [u1, 0.0034, v + t], [u1, 0.0034, v], [u0, 0.0034, v], c);
  slab(m, 0, 0.001, 0, w, 0.002, h, PAPER, 'YZX');
  line(-0.062, 0.062, -0.116, 0.011, INK);
  line(-0.09, 0.09, -0.098, 0.0022, INK);
  for (let i = 0; i < 8; i++) line(-0.09, 0.09, -0.068 + i * 0.024, 0.0011, 0xa89a80);
  // the hand: word after word, the last line broken off
  for (let i = 0; i < lines; i++) {
    let u = -0.086;
    const end = i === lines - 1 ? -0.01 : 0.08;
    for (let k = 0; u < end; k++) {
      const l = 0.014 + 0.03 * hash1(i * 7.3 + k * 3.1 + yaw);
      const v = -0.076 + i * 0.024;
      const lift = 0.004 * (hash1(i + k * 1.7) - 0.5);
      quad(m, [u, 0.0036, v + 0.007 + lift], [Math.min(u + l, 0.088), 0.0036, v + 0.007], [Math.min(u + l, 0.088), 0.0036, v + 0.0015], [u, 0.0036, v + lift + 0.002], 0x2c2c40);
      u += l + 0.007;
    }
  }
  m.pop();
}

/** A sheet somebody thought better of. */
export function crumpled(m: MeshBuilder, x: number, y: number, z: number, seed: number, r = 0.045): void {
  m.push().translate(x, y + r * 0.8, z).rotate(hash1(seed) * 3, hash1(seed * 3) * 6, 0);
  const ring = [0, 1, 2, 3, 4].map((i): V3 => {
    const a = i * 1.2566;
    const q = r * (0.75 + 0.5 * hash1(seed * 5 + i));
    return [Math.cos(a) * q, r * 0.4 * (hash1(seed * 7 + i) - 0.5), Math.sin(a) * q];
  });
  for (let i = 0; i < 5; i++) {
    const [a, b] = [ring[i]!, ring[(i + 1) % 5]!];
    face3(m, b, a, [0, r, 0], shade(PAPER, 0.8 + 0.3 * hash1(seed + i)));
    face3(m, a, b, [0, -r, 0], shade(PAPER, 0.6 + 0.2 * hash1(seed + i * 2)));
  }
  m.pop();
}

/** A narrow account book lying open, the count kept in fives, and its pencil. */
export function tallyBook(m: MeshBuilder, x: number, y: number, z: number, yaw: number): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  slab(m, 0, 0.004, 0, 0.36, 0.008, 0.3, 0x3c2a22, 'xXYzZ', 0.2);
  for (const s of [-1, 1]) {
    const lo = shade(PAPER, 0.74);
    const flat = (u: number): number => 0.03 - 0.012 * u / 0.17;
    const Q = (u0: number, u1: number, v0: number, v1: number, c: Col, up = 0): void => {
      const [a, b] = s > 0 ? [u0, u1] : [-u1, -u0];
      quad(m, [a, flat(Math.abs(a)) + up, v1], [b, flat(Math.abs(b)) + up, v1], [b, flat(Math.abs(b)) + up, v0], [a, flat(Math.abs(a)) + up, v0], c);
    };
    Q(0, 0.02, -0.14, 0.14, lo);
    Q(0.02, 0.17, -0.14, 0.14, PAPER);
    slab(m, s * 0.085, 0.013, 0, 0.17, 0.012, 0.28, shade(PAPER, 0.72), 'xXzZ');
    Q(0.05, 0.052, -0.14, 0.14, 0xa8483a, 0.0008);
    const n = s > 0 ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const v = -0.115 + i * 0.034;
      Q(0.026, 0.044, v + 0.002, v + 0.014, INK, 0.0008);
      for (let g = 0; g < (i % 3) + 1; g++) {
        for (let k = 0; k < (i === n - 1 && s > 0 ? 2 : 4); k++) Q(0.06 + g * 0.034 + k * 0.0055, 0.0618 + g * 0.034 + k * 0.0055, v, v + 0.017, INK, 0.0008);
        if (!(i === n - 1 && s > 0)) quad(m, ...([[-0.002, 0.004], [0.022, 0.012], [0.022, 0.0095], [-0.002, 0.0015]].map(([du, dv]): V3 => {
          const u = (0.06 + g * 0.034 + du!) * s;
          return [s > 0 ? u : u, flat(Math.abs(u)) + 0.001, v + dv!];
        }).sort(() => 0) as [V3, V3, V3, V3]), INK);
      }
    }
  }
  pencil(m, 0.05, 0.026, 0.1, 1.9, 0.13);
  m.pop();
}

// ------------------------------------------------------------------ on a wall (facing +z, the wall at z = 0)

/** A count chalked on boards: fives, struck through, and what is over. */
export function chalkTally(m: MeshBuilder, x: number, y: number, z: number, count: number, s = 1, cols = 4, col: Col = CHALK): void {
  const bar = (a: V3, b: V3, t: number): void => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy);
    const [nx, ny] = [(-dy / l) * t, (dx / l) * t];
    quad(m, [a[0] - nx, a[1] - ny, a[2]], [b[0] - nx, b[1] - ny, b[2]], [b[0] + nx, b[1] + ny, b[2]], [a[0] + nx, a[1] + ny, a[2]], col);
  };
  for (let i = 0, left = count; left > 0; i++, left -= 5) {
    const gx = x + (i % cols) * 0.13 * s;
    const gy = y - Math.floor(i / cols) * 0.13 * s;
    for (let k = 0; k < Math.min(4, left); k++) {
      const u = gx + (k * 0.022 + 0.008 * (hash1(i * 3 + k) - 0.5)) * s;
      bar([u + 0.004, gy - 0.04 * s, z], [u, gy + 0.04 * s * (0.8 + 0.4 * hash1(i + k * 5)), z], 0.0036 * s);
    }
    if (left >= 5) bar([gx - 0.014 * s, gy - 0.022 * s, z + 0.0006], [gx + 0.084 * s, gy + 0.026 * s, z + 0.0006], 0.0036 * s);
  }
}

/** Bills on a nail, the newest over the rest. */
export function billsOnNail(m: MeshBuilder, x: number, y: number, z: number, seed: number, n = 4): void {
  for (let i = 0; i < n; i++) {
    const t = (hash1(seed * 7 + i * 3) - 0.5) * 0.36;
    const [w, h] = [0.13 + 0.05 * hash1(seed + i), 0.2 + 0.07 * hash1(seed * 3 + i)];
    m.push().translate(x, y, z + 0.004 + i * 0.004).rotate(0, 0, t);
    quad(m, [-w / 2, -h, 0.022], [w / 2, -h, 0.014], [w / 2, 0.02, 0], [-w / 2, 0.02, 0], shade(PAPER, 0.62 + 0.13 * i), shade(PAPER, 0.7 + 0.11 * i));
    if (i === n - 1) for (let k = 0; k < 6; k++) quad(m, [-w * 0.38, -h * 0.2 - k * 0.026 - 0.006, 0.0125], [w * (0.1 + 0.28 * hash1(k * 3 + seed)), -h * 0.2 - k * 0.026 - 0.006, 0.0125], [w * (0.1 + 0.28 * hash1(k * 3 + seed)), -h * 0.2 - k * 0.026, 0.0115], [-w * 0.38, -h * 0.2 - k * 0.026, 0.0115], INK);
    m.pop();
  }
  wire(m, [x, y, z], [x, y + 0.012, z + 0.055], 0.004, IRON_DARK, 0.4);
}

/** A board on two iron angles; what is put on it stands at `y`. */
export function wallShelf(m: MeshBuilder, x: number, y: number, w: number, d = 0.24, col: Col = WOOD.dark): void {
  m.grainPush(1, 1, 0, 0);
  slab(m, x, y - 0.014, d / 2, w, 0.028, d, col, 'xXyYZ', 0.12);
  m.grainPop();
  for (const s of [-1, 1]) {
    const u = x + s * (w / 2 - 0.1);
    wire(m, [u, y - 0.03, 0.012], [u, y - 0.03, d - 0.05], 0.009, IRON_DARK, 0.4);
    wire(m, [u, y - 0.2, 0.012], [u, y - 0.03, 0.012], 0.009, IRON_DARK, 0.4);
    wire(m, [u, y - 0.18, 0.012], [u, y - 0.03, d - 0.08], 0.007, IRON_DARK, 0.4);
  }
}

/** A glass insulator off a crossarm, as they come out of the crate. */
export function insulator(m: MeshBuilder, x: number, y: number, z: number, col: Col = 0x3f8f86): void {
  put(m, x, y, z, 0, () => turned(m, [[0.044, 0, shade(col, 0.7)], [0.052, 0.018, shade(col, 1.25)], [0.046, 0.046], [0.027, 0.054, shade(col, 0.8)], [0.031, 0.062], [0.031, 0.088, shade(col, 1.2)], [0.014, 0.104]], 9, col, 0.9));
}

/** A lineman's belt and climbing irons on a nail. */
export function climbers(m: MeshBuilder, x: number, y: number): void {
  wire(m, [x, y, 0], [x, y + 0.02, 0.07], 0.007, IRON_DARK, 0.4);
  const loop = (r: number, h: number, z: number, w: number, c: Col, off = 0): void => {
    const n = 12;
    const at = (i: number): [number, number] => {
      const a = (i / n) * 6.283;
      return [x + off + Math.sin(a) * r * (1 - 0.25 * Math.cos(a)), y - h / 2 + 0.01 + (Math.cos(a) * h) / 2];
    };
    for (let i = 0; i < n; i++) {
      const [[ax, ay], [bx, by]] = [at(i), at(i + 1)];
      const cc = shade(c, 0.8 + 0.35 * Math.max(0, Math.cos((i / n) * 6.283)));
      quad(m, [ax, ay, z], [ax, ay, z + w], [bx, by, z + w], [bx, by, z], cc);
      quad(m, [ax, ay, z], [bx, by, z], [bx, by, z + w], [ax, ay, z + w], shade(cc, 0.7));
      // (it lies half turned to the room: its breadth is seen)
      const k = 1 - 0.034 / r;
      const my = y - h / 2 + 0.01;
      const [cx, cy, dx2, dy2] = [x + off + (ax - x - off) * k, my + (ay - my) * k, x + off + (bx - x - off) * k, my + (by - my) * k];
      quad(m, [ax, ay, z + w], [cx, cy, z + w + 0.012], [dx2, dy2, z + w + 0.012], [bx, by, z + w], shade(cc, 1.15), shade(cc, 1.15), shade(cc, 1.15), shade(cc, 1.15), 0.15);
    }
  };
  loop(0.15, 0.62, 0.02, 0.05, LEATHER);
  loop(0.09, 0.42, 0.045, 0.03, shade(LEATHER, 0.7), 0.02);
  slab(m, x - 0.005, y - 0.6, 0.048, 0.06, 0.05, 0.012, BRASS, 'xXyYZ', 0.8);
  for (const s of [-1, 1]) {
    // the iron: a long shank, a stirrup under the boot, the spur turned in
    const u = x + s * 0.045 + 0.02;
    wire(m, [u, y - 0.03, 0.085], [u + s * 0.05, y - 0.46, 0.09], 0.011, 0x4a4644, 0.5);
    wire(m, [u + s * 0.05, y - 0.46, 0.09], [u - s * 0.035, y - 0.49, 0.1], 0.011, 0x4a4644, 0.5);
    wire(m, [u + s * 0.045, y - 0.4, 0.09], [u - s * 0.01, y - 0.46, 0.13], 0.007, 0x6a6664, 0.6);
    slab(m, u + s * 0.02, y - 0.16, 0.088, 0.1, 0.035, 0.02, LEATHER, 'xXyYZ', 0.2);
  }
}

/** Three red buckets in a row on their rail, sand to the brim in one. */
export function fireBuckets(m: MeshBuilder, x: number, y: number, n = 3): void {
  const L = n * 0.36;
  slab(m, x, y, 0.014, L, 0.09, 0.028, shade(WOOD.dark, 1.1), 'xXyYZ');
  for (let i = 0; i < n; i++) {
    const u = x - L / 2 + 0.18 + i * 0.36;
    const c = shade(0xa8281c, 0.86 + 0.2 * hash1(i * 7 + x));
    wire(m, [u, y, 0.02], [u, y + 0.035, 0.15], 0.009, IRON_DARK, 0.4);
    const top = y - 0.2 - 0.012 * (i % 2);
    m.push().translate(u, top - 0.24, 0.155).rotate(0, 0, (i - 1) * 0.03);
    turned(m, [[0.095, 0, shade(c, 0.66)], [0.142, 0.235, c], [0.148, 0.245, shade(c, 1.2)]], 11, c, 0.35, false, 2);
    turned(m, [[0.095, 0.12, shade(c, 0.3)], [0.14, 0.245, shade(c, 0.6)]], 11, c, 0.1, true);
    if (i === 1) turned(m, [[0.13, 0.2], [0.06, 0.225], [0.002, 0.232]], 9, 0x9a7a5a);
    for (const s of [-1, 1]) wire(m, [s * 0.142, 0.225, 0], [s * 0.05, 0.42, -0.004], 0.0055, IRON_DARK, 0.5);
    wire(m, [-0.05, 0.42, -0.004], [0.05, 0.42, -0.004], 0.009, WOOD.tan);
    m.pop();
  }
}

/** A towel on its nail, gone grey. */
export function towel(m: MeshBuilder, x: number, y: number, col: Col = 0xb8ac94): void {
  const w = 0.15;
  const prof = [[0, 0.3, 0.035], [-0.05, 0.68, 0.05], [-0.34, 0.9, 0.055], [-0.6, 0.96, 0.045]] as const;
  for (let i = 0; i < 3; i++) {
    const [a, wa, za] = prof[i]!;
    const [b, wb, zb] = prof[i + 1]!;
    for (let k = 0; k < 4; k++) {
      const u = (q: number, ww: number): number => x + (q / 4 - 0.5) * 2 * w * ww;
      const fold = (q: number): number => (q % 2 ? 0.03 : 0);
      quad(m, [u(k, wb), y + b, zb + fold(k)], [u(k + 1, wb), y + b, zb + fold(k + 1)], [u(k + 1, wa), y + a, za + fold(k + 1) * 0.6], [u(k, wa), y + a, za + fold(k) * 0.6], shade(col, k % 2 ? 0.74 : 1), shade(col, k % 2 ? 0.74 : 1));
    }
  }
  quad(m, [x - w, y - 0.5, 0.05], [x - w * 0.5, y - 0.5, 0.084], [x - w * 0.5, y - 0.46, 0.083], [x - w, y - 0.46, 0.05], 0x8a3a2e);
  quad(m, [x + w * 0.5, y - 0.5, 0.054], [x, y - 0.5, 0.054], [x, y - 0.46, 0.054], [x + w * 0.5, y - 0.46, 0.054], 0x8a3a2e);
  wire(m, [x, y - 0.01, 0], [x, y + 0.012, 0.05], 0.005, IRON_DARK, 0.4);
}

// ------------------------------------------------------------------ slept in

// ------------------------------------------------------------------ on the floor

/** A rocking chair: bent runners, a slatted back that leans, arms worn pale at their ends. */
export function rocker(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col = WOOD.raw): void {
  const dark = shade(col, 0.72);
  m.push().translate(x, y, z).rotate(-0.07, yaw, 0);
  for (const s of [-1, 1]) {
    const u = s * 0.24;
    let was: V3 | null = null;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const p: V3 = [u, 0.03 + 0.34 * (t - 0.52) ** 2, 0.46 - t * 0.98];
      if (was) slabTo(m, was, p, 0.036, 0.045, dark);
      was = p;
    }
    slabTo(m, [u, 0.05, 0.2], [u, 0.64, 0.2], 0.04, 0.04, dark);
    slabTo(m, [u, 0.04, -0.2], [u * 0.97, 1.16, -0.4], 0.04, 0.045, dark);
    slabTo(m, [u * 1.06, 0.65, 0.27], [u * 1.02, 0.67, -0.27], 0.07, 0.024, col);
    slab(m, u * 1.06, 0.664, 0.2, 0.05, 0.003, 0.1, shade(col, 1.35), 'Y', 0.2);
  }
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < 4; i++) slab(m, 0, 0.42 + i * 0.004, 0.17 - i * 0.12, 0.5, 0.022, 0.112, shade(col, 0.92 + 0.12 * hash1(i * 5 + x)), 'xXyYzZ', 0.06);
  slabTo(m, [-0.24, 0.24, 0.2], [0.24, 0.24, 0.2], 0.03, 0.03, dark);
  for (const [h, dz] of [[1.12, -0.392], [0.6, -0.3]] as const) slabTo(m, [-0.25, h, dz], [0.25, h, dz], 0.03, h > 1 ? 0.12 : 0.06, col);
  m.grainPop();
  for (let i = 0; i < 5; i++) slabTo(m, [-0.16 + i * 0.08, 0.6, -0.3], [-0.16 + i * 0.08, 1.1, -0.388], 0.045, 0.014, shade(col, 0.88 + 0.16 * hash1(i * 3 + z)));
  m.pop();
}
/** A stick from a to b, `w` across and `h` the other way. */
const slabTo = (m: MeshBuilder, a: V3, b: V3, w: number, h: number, col: Col): void => baulk(m, a, b, w, h, col, { caps: 0, seed: 3 });

/** A plank bench along a wall, sat and written on: its top lies at `h`. */
export function plankBench(m: MeshBuilder, w: number, h: number, col: Col = WOOD.grey, d = 0.36): void {
  m.grainPush(1, 1, 0, 0);
  for (const s of [-1, 1]) slab(m, 0, h - 0.02, s * (d / 4 + 0.003), w, 0.04, d / 2 - 0.008, shade(col, s > 0 ? 1.04 : 0.9), 'xXyYzZ', 0.05);
  slab(m, 0, h - 0.09, d / 2 - 0.05, w - 0.2, 0.09, 0.026, shade(col, 0.76), 'xXyZ');
  m.grainPop();
  for (const s of [-1, 1]) slab(m, s * (w / 2 - 0.13), h / 2 - 0.02 - 0.15, 0, 0.045, h + 0.26, d - 0.05, shade(col, 0.72), 'xXzZ');
}

/** A tin basin with yesterday's water in it, and the soap. */
export function basin(m: MeshBuilder, x: number, y: number, z: number): void {
  const c = 0x8a9096;
  put(m, x, y, z, 0, () => {
    turned(m, [[0.11, 0, shade(c, 0.6)], [0.175, 0.085, c], [0.2, 0.09, shade(c, 1.2)]], 14, c, 0.6, false, 2);
    turned(m, [[0.09, 0.03, shade(c, 0.5)], [0.172, 0.088, shade(c, 0.86)]], 14, c, 0.6, true);
    turned(m, [[0.146, 0.056], [0.001, 0.057]], 12, 0x6a6a64, 0.95);
  });
  slab(m, x + 0.27, y + 0.014, z + 0.05, 0.085, 0.028, 0.055, 0xc8b07a, 'xXYzZ', 0.3);
}

/** Loose papers under a stone. */
export function heldDown(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  papers(m, x, y, z, 3, seed, 0.17, 0.24);
  m.blob(x + 0.02, y + 0.022, z + 0.01, 0.04, 0.024, 0.032, 6, 3, mixCol(0x8a7a6a, 0x6a4438, hash1(seed)), 0);
}

/** Links of iron from `a` to `b`, drawn tight: one flat to the eye, the next on edge. */
export function tautChain(m: MeshBuilder, a: V3, b: V3, c: Col = 0x3a3634): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const L = Math.hypot(...d);
  const n = Math.max(2, Math.round(L / 0.062));
  const at = (t: number): V3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
  // (across it, level)
  const h = Math.hypot(d[0], d[2]);
  const s: V3 = h > 0.05 ? [-d[2] / h, 0, d[0] / h] : [1, 0, 0];
  const e: V3 = [(d[1] * s[2] - d[2] * s[1]) / L, (d[2] * s[0] - d[0] * s[2]) / L, (d[0] * s[1] - d[1] * s[0]) / L];
  for (let i = 0; i < n; i++) {
    const [p, q] = [at((i - 0.18) / n), at((i + 1.18) / n)];
    const w = i % 2 ? s : e;
    for (const k of [-0.0135, 0.0135]) wire(m, [p[0] + w[0] * k, p[1] + w[1] * k, p[2] + w[2] * k], [q[0] + w[0] * k, q[1] + w[1] * k, q[2] + w[2] * k], 0.0048, c, 0.45);
  }
}

/** A shackle on `n` links hung from (x, y, z) on a wall that faces +z, swung a little to one side. */
export function chain(m: MeshBuilder, at: V3, n: number, lean = 0): void {
  const L = n * 0.062;
  const end: V3 = [at[0] + L * 0.14 * lean, at[1] - L, at[2] + 0.02];
  tautChain(m, at, end);
  // the cuff, open
  for (let i = 0; i < 9; i++) {
    const [p, q] = [i, i + 1].map((k) => 0.5 + (k / 10) * 5.6) as [number, number];
    const o = (t: number, r: number, z: number): V3 => [end[0] + Math.sin(t) * r, end[1] - 0.05 + Math.cos(t) * r, end[2] + z];
    quad(m, o(p, 0.05, 0.02), o(q, 0.05, 0.02), o(q, 0.05, -0.015), o(p, 0.05, -0.015), 0x4a4440, undefined, undefined, undefined, 0.45);
    quad(m, o(q, 0.043, 0.02), o(p, 0.043, 0.02), o(p, 0.043, -0.015), o(q, 0.043, -0.015), 0x2a2624, undefined, undefined, undefined, 0.45);
    quad(m, o(q, 0.05, 0.02), o(p, 0.05, 0.02), o(p, 0.043, 0.02), o(q, 0.043, 0.02), 0x5a5450, undefined, undefined, undefined, 0.45);
  }
}

/** One apple, its middle at (x, y, z): most of them red, some still green. */
export function apple(m: MeshBuilder, x: number, y: number, z: number, seed: number, s = 1, lie: V3 = [0, seed, 0]): void {
  const c = hash1(seed * 5.1 + 3) < 0.74 ? shade(0xa82c1e, 0.85 + 0.35 * hash1(seed * 2.3)) : shade(0xb0a040, 0.95);
  m.push().translate(x, y, z).rotate(...lie).scale(s);
  turned(m, [[0.016, -0.034, shade(c, 0.7)], [0.036, -0.018], [0.041, 0.006, shade(c, 1.08)], [0.032, 0.028, shade(c, 1.15)], [0.012, 0.03, shade(c, 0.8)]], 7, c, 0.5);
  wire(m, [0, 0.026, 0], [0.006, 0.05, 0], 0.003, 0x4a3422);
  m.pop();
}

/**
 * Plaster still holding to a wall that faces +z: the patch `pts` (seen from in front, against the clock) with its edge
 * broken off by the finger, its own thickness along the foot, two cracks, and a hole or two through to the wall.
 */
export function plaster(m: MeshBuilder, pts: readonly (readonly [number, number])[], z: number, col: Col, wall: Col, seed: number): void {
  const r = (k: number): number => hash1(seed * 17.3 + k * 3.1);
  const T = 0.022;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const rim: [number, number][] = [];
  let k = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(2, Math.round(L / 0.13));
    // (the break wanders: a slow bend with a finger's roughness on it)
    const [nx, ny] = [(q[1] - p[1]) / L, -(q[0] - p[0]) / L];
    for (let j = 0; j < n; j++, k++) {
      const t = j / n;
      const o = 0.16 * Math.sin(t * 9 + r(i) * 6) * Math.sin(t * Math.PI) + 0.09 * (r(k + 40) - 0.5);
      rim.push([p[0] + (q[0] - p[0]) * t + nx * o, p[1] + (q[1] - p[1]) * t + ny * o]);
    }
  });
  const N = rim.length;
  // three rings to the middle, each its own tone: the edge is stained, the middle holds the wash
  const ring = (f: number, j: number): V3 => {
    const p = rim[j % N]!;
    return [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f, z + T];
  };
  const tone = (f: number, j: number): Col => shade(mixCol(col, wall, f > 0.95 ? 0.42 : 0.22 * f * r((j % N) + 300)), 0.9 + 0.12 * r((j % N) * 3 + Math.round(f * 7)));
  for (let j = 0; j < N; j++) {
    for (const [a, b] of [[1, 0.86], [0.86, 0.5]] as const) quad(m, ring(a, j), ring(a, j + 1), ring(b, j + 1), ring(b, j), tone(a, j), tone(a, j + 1), tone(b, j + 1), tone(b, j));
    m.tri(...([ring(0.5, j), ring(0.5, j + 1), [cx, cy, z + T] as V3].map((p, i) => m.vert(p[0], p[1], p[2], tone(i < 2 ? 0.5 : 0, j + i), 0)) as [number, number, number]));
    const [p, q] = [rim[j]!, rim[(j + 1) % N]!];
    quad(m, [p[0], p[1], z], [q[0], q[1], z], [q[0], q[1], z + T], [p[0], p[1], z + T], shade(col, q[0] > p[0] ? 0.42 : 1.1));
  }
  for (let c = 0; c < 3; c++) {
    let [x, y] = rim[Math.floor(r(c + 500) * N)]!;
    const [ex, ey] = [cx + (r(c + 510) - 0.5) * 0.5, cy + (r(c + 520) - 0.5) * 0.7];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const f = 1 / (n - i);
      const nx = x + (ex - x) * f + (i < n - 1 ? 0.1 * (r(c * 20 + i + 530) - 0.5) : 0);
      const ny = y + (ey - y) * f + (i < n - 1 ? 0.12 * (r(c * 20 + i + 540) - 0.5) : 0);
      const L = Math.hypot(nx - x, ny - y) || 1;
      const w = 0.005 * (1 - i / n) + 0.0012;
      const [ox, oy] = [(-(ny - y) / L) * w, ((nx - x) / L) * w];
      const v = z + T + 0.0025;
      quad(m, [x - ox, y - oy, v], [nx - ox, ny - oy, v], [nx + ox, ny + oy, v], [x + ox, y + oy, v], shade(wall, 0.42));
      [x, y] = [nx, ny];
    }
  }
  for (let c = 0; c < 2; c++) {
    const [hx, hy] = [cx + (r(c + 700) - 0.5) * 1.1, cy + (r(c + 710) - 0.5) * 1.4];
    const n = 11;
    const at = (i: number, f: number): V3 => {
      const a = (i / n) * 6.283;
      const q = f * (0.07 + 0.1 * r(c * 30 + (i % n) + 720)) * (1 + 0.6 * r(c + 740));
      return [hx + Math.cos(a) * q * 1.3, hy + Math.sin(a) * q, z + T + 0.002];
    };
    for (let i = 0; i < n; i++) {
      m.tri(...([at(i, 1), at(i + 1, 1), [hx, hy, z + T + 0.002] as V3].map((p, j) => m.vert(p[0], p[1], p[2], shade(wall, j < 2 ? (Math.sin((i / n) * 6.283) > 0 ? 0.5 : 0.78) : 0.8), 0)) as [number, number, number]));
    }
  }
}

/** A bushel basket of apples: splints up and down, two hoops, wire handles, the fruit heaped over the rim. */
export function bushel(m: MeshBuilder, x: number, y: number, z: number, s = 1, full = true): void {
  m.push().translate(x, y, z).scale(s);
  const splint: Col = 0xb0905c;
  const n = 14;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * 6.283, ((i + 0.9) / n) * 6.283];
    const P = (t: number, r: number, v: number): V3 => [Math.sin(t) * r, v, Math.cos(t) * r];
    const c = shade(splint, 0.82 + 0.3 * hash1(i * 3.7 + x));
    quad(m, P(a, 0.165, 0), P(b, 0.165, 0), P(b, 0.222, 0.22), P(a, 0.222, 0.22), shade(c, 0.72), shade(c, 0.72), c, c);
    for (const [v, r] of [[0.02, 0.176], [0.105, 0.198], [0.196, 0.222]] as const) quad(m, P((i / n) * 6.283, r, v), P(((i + 1) / n) * 6.283, r, v), P(((i + 1) / n) * 6.283, r + 0.006, v + 0.026), P((i / n) * 6.283, r + 0.006, v + 0.026), shade(splint, 0.98), shade(splint, 0.98), shade(splint, 1.2), shade(splint, 1.2));
  }
  if (full) turned(m, [[0.215, 0.2, shade(splint, 0.5)], [0.02, 0.215, 0x4a2a1a]], 12, 0x4a2a1a, 0, false, 2);
  else turned(m, [[0.16, 0.012, shade(splint, 0.4)], [0.216, 0.22, shade(splint, 0.86)]], 14, splint, 0, true);
  for (const q of [-1, 1]) {
    wire(m, [q * 0.222, 0.19, -0.05], [q * 0.262, 0.225, 0], 0.0045, 0x3a3634, 0.4);
    wire(m, [q * 0.262, 0.225, 0], [q * 0.222, 0.19, 0.05], 0.0045, 0x3a3634, 0.4);
  }
  for (let i = 0; i < (full ? 15 : 0); i++) {
    const [r, t, v] = i < 9 ? [0.15, (i / 9) * 6.283, 0.225] : i < 14 ? [0.078, ((i - 9) / 5) * 6.283 + 0.4, 0.262] : [0, 0, 0.296];
    apple(m, Math.sin(t) * r, v, Math.cos(t) * r, i + x, 1, [hash1(i) * 0.7, i * 1.3, 0.4 * hash1(i * 3)]);
  }
  m.pop();
}

// ------------------------------------------------------------------ what a camp is strewn with

type Tint = [number, number, number];
/** What to multiply a piece of the colour `was` by for it to come out `col`. */
const toned = (col: Col, was: Col): Tint => {
  const [a, b] = [shade(col, 1), shade(was, 1)] as const;
  return [0, 1, 2].map((i) => Math.min(1.7, Math.max(0.3, a[i]! / b[i]!))) as Tint;
};
const BURLAP: Col = 0xb8a57c;

/** A full sack: stood up on its foot, or thrown down along the frame's x. False when the pieces are not here. */
export function sackOf(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col = BURLAP, s = 1, lying = false): boolean {
  const k = hash1(x * 7.3 + z * 5.1 + y * 3);
  m.push().translate(x, y, z).rotate(0, yaw + (k - 0.5) * 0.3, 0);
  if (lying) m.translate(0.36 * s, 0.155 * s, 0).rotate((k - 0.5) * 0.7, 0, Math.PI / 2);
  const ok = made(m, 'sack', 0, 0, 0, lying ? 0 : k * 3, lying ? [0.92 * s, 1.08 * s, 1.36 * s] : [1.2 * s, 0.84 * s, 1.3 * s], toned(col, BURLAP));
  m.pop();
  return ok;
}

/** A bed on the ground, its head at -z: a canvas under, a blanket with its bands pushed half back, a bundle strapped up for the head. */
export function groundBed(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col, band: Col, seed: number): void {
  const r = (k: number): number => hash1(seed * 9.7 + k * 4.3);
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  // the canvas: its edge turned up here and there
  const canvas: Col = 0x9a8a68;
  sheet(m, -0.42, 0.42, -1.02, 0.98, 4, 5, (u, v) => {
    const e = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) > 0.49 ? 1 : 0;
    return [0.03 * e * (r(Math.round(v * 8)) - 0.5), 0.014 + e * (0.012 + 0.03 * r(Math.round(u * 6) + Math.round(v * 8) * 7)) * (r(Math.round(v * 8) + 30) - 0.25), 0.04 * e * (r(Math.round(u * 6) + 60) - 0.5)];
  }, () => canvas);
  const side = r(1) < 0.5 ? 1 : -1;
  const back = -0.5 + 0.35 * r(2);
  sheet(m, -0.37, 0.37, back, 0.94, 6, 10, (u, v) => {
    const s = side > 0 ? u : 1 - u;
    const edge = u < 0.01 || u > 0.99 ? 1 : 0;
    // one corner thrown back, long folds from the shoulder to the foot
    const thrown = Math.max(0, 1 - v * 3.2) * s;
    return [side * -0.2 * thrown, edge ? 0.014 : 0.045 + 0.028 * Math.sin(u * 9 + v * 5 + seed) * Math.sin(v * 7 + seed * 2) + 0.06 * thrown + (v < 0.09 ? 0.03 : 0), 0.18 * thrown + (v > 0.99 ? 0.03 * Math.sin(u * 8 + seed) : 0)];
  }, (u, v) => (Math.abs(v - 0.2) < 0.05 || Math.abs(v - 0.84) < 0.05 ? band : col));
  // the bundle: a coat rolled in a blanket, two straps
  m.push().translate(-0.34, 0.135, -0.8).rotate(0, (r(5) - 0.5) * 0.3, -Math.PI / 2);
  turned(m, [[0.03, 0, shade(col, 0.5)], [0.06, 0.012, shade(col, 0.9)], [0.085, 0.004, shade(col, 0.5)], [0.118, 0.014], [0.13, 0.06], [0.122, 0.17, shade(col, 0.8)], [0.134, 0.34], [0.122, 0.5, shade(col, 0.8)], [0.13, 0.62], [0.118, 0.665], [0.085, 0.676, shade(col, 0.5)], [0.05, 0.668, shade(col, 0.9)]], 9, shade(col, 0.86), 0);
  for (const v of [0.17, 0.5]) turned(m, [[0.126, v - 0.022, LEATHER], [0.134, v - 0.02], [0.134, v + 0.02], [0.126, v + 0.022]], 9, LEATHER, 0.25, false, 0);
  for (const v of [0.17, 0.5]) slab(m, 0.1, v, 0.1, 0.03, 0.05, 0.03, BRASS, 'xXyYZ', 0.6);
  m.pop();
  m.pop();
}

/** A log to sit on, along x, sunk a little: bark in long plates, its ends sawn, the top polished by breeches. */
export function sitLog(m: MeshBuilder, x: number, z: number, yaw: number, len: number, r: number, bark: Col, cut: Col, y = 0): void {
  m.push().translate(x, y + r * 0.8, z).rotate(0, yaw, 0);
  const seed = x * 3.1 + z * 1.7;
  const [n, k] = [10, 4];
  const at = (i: number, j: number): V3 => {
    const a = (i / n) * 6.283;
    const taper = 1 - 0.08 * (j / k) + 0.035 * Math.sin(j * 2.3 + seed);
    const q = r * taper * (1 + 0.075 * (hash1((i % n) * 5.3 + seed) - 0.5) * 2 + 0.03 * Math.sin(j * 3 + (i % n)));
    return [-len / 2 + (len * j) / k, Math.cos(a) * q * (Math.cos(a) > 0.8 ? 0.95 : 1), Math.sin(a) * q];
  };
  const tone = (i: number, j: number): Col => {
    const a = ((i % n) / n) * 6.283;
    const worn = Math.max(0, Math.cos(a) - 0.72) * 2.6 * (1 - Math.abs(j / k - 0.5));
    return shade(mixCol(bark, cut, Math.min(0.5, worn)), 0.78 + 0.4 * hash1((i % n) * 3.1 + seed));
  };
  for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) quad(m, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), tone(i, j), tone(i, j), tone(i, j + 1), tone(i, j + 1));
  // each end: the bark's thickness, then the rings
  for (const j of [0, k]) for (const [q0, q1, c] of [[1, 0.88, shade(bark, 0.7)], [0.88, 0.5, cut], [0.5, 0.42, shade(cut, 0.72)], [0.42, 0, shade(cut, 1.08)]] as const) for (let i = 0; i < n; i++) {
    const ring = (q: number, e: number): V3 => {
      const p = at(e, j);
      return [p[0], p[1] * q, p[2] * q];
    };
    const [a, b, d, e] = [ring(q0, i), ring(q0, i + 1), ring(q1, i + 1), ring(q1, i)];
    if (j) quad(m, a, b, d, e, c);
    else quad(m, b, a, e, d, c);
  }
  m.pop();
}

/** The Tin Hand's cloth, hung by its head from (x, y, z), facing +z: it bellies in the draught, its foot is in rags, the hand is a hand's print. */
export function handCloth(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, cloth: Col, ink: Col, seed: number): void {
  const r = (k: number): number => hash1(seed * 8.3 + k * 2.9);
  const belly = (u: number, v: number): number => 0.05 * h * v * Math.sin(u * 7 + seed) * (0.4 + v) + 0.035 * Math.sin(v * 5 + u * 3 + seed * 2);
  const P = (u: number, v: number, o = 0): V3 => [x + (u - 0.5) * w * (1 - 0.05 * Math.sin(v * 3)), y - v * h, z + belly(u, v) + o];
  const [nu, nv] = [9, 9];
  for (const back of [false, true]) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const foot = (e: number): number => (j === nv - 1 ? 0.82 + 0.3 * r(e * 3 + 1) : (j + 1) / nv);
    const [a, b, c, d] = [P(i / nu, foot(i)), P((i + 1) / nu, foot(i + 0.7)), P((i + 1) / nu, j / nv), P(i / nu, j / nv)];
    const t = (u: number, v: number): Col => shade(mixCol(cloth, 0x6a4a34, 0.35 * v * v), (back ? 0.7 : 1) * (0.9 + 0.22 * Math.cos(u * 7 + seed)));
    if (back) quad(m, b, a, d, c, t((i + 1) / nu, (j + 1) / nv), t(i / nu, (j + 1) / nv), t(i / nu, j / nv), t((i + 1) / nu, j / nv));
    else quad(m, a, b, c, d, t(i / nu, (j + 1) / nv), t((i + 1) / nu, (j + 1) / nv), t((i + 1) / nu, j / nv), t(i / nu, j / nv));
  }
  // the print: palm, four fingers, a thumb; each a strip that follows the cloth
  const k = Math.min(w, h * 0.62);
  const strip = (x0: number, y0: number, x1: number, y1: number, a: number, b: number): void => {
    const n = 4;
    const L = Math.hypot(x1 - x0, y1 - y0);
    const [nx, ny] = [-(y1 - y0) / L, (x1 - x0) / L];
    const at = (t: number, s: number): V3 => {
      const q = (a + (b - a) * t) * (t > 0.95 || t < 0.05 ? 0.62 : 1) * s;
      const [px, py] = [(x0 + (x1 - x0) * t + nx * q) * k, (y0 + (y1 - y0) * t + ny * q) * k];
      return P(0.5 + px / w, 0.56 - py / h, 0.007);
    };
    for (let i = 0; i < n; i++) quad(m, at(i / n, 1), at(i / n, -1), at((i + 1) / n, -1), at((i + 1) / n, 1), shade(ink, 0.9 + 0.3 * r(i + x0 * 9)));
  };
  strip(0, -0.2, 0, 0.14, 0.15, 0.19);
  for (const [fx, top, lean] of [[-0.135, 0.42, -0.05], [-0.045, 0.5, -0.015], [0.045, 0.48, 0.02], [0.132, 0.38, 0.06]] as const) strip(fx, 0.15, fx + lean, top, 0.041, 0.034);
  strip(0.13, -0.06, 0.32, 0.14, 0.05, 0.036);
}

/** The sawn end of a log, on the plane z = 0 and facing +z: bark, pale sapwood, rings going darker to the heart, and the checks it opened as it dried. */
export function endGrain(m: MeshBuilder, r: number, seed: number, col: Col = 0xb8905c, n = 9, bark: Col = shade(col, 0.45)): void {
  const turn = hash1(seed) * 6.283;
  const [ox, oy] = [(hash1(seed + 1.7) - 0.5) * 0.24 * r, (hash1(seed + 2.9) - 0.5) * 0.24 * r];
  const k = 0.82 + 0.3 * hash1(seed + 4.1);
  const at = (t: number, i: number): V3 => {
    const a = (i / n) * 6.283;
    return [ox * (1 - t) + Math.cos(a) * r * t, oy * (1 - t) + Math.sin(a) * r * t, 0.001];
  };
  const bands: [number, Col][] = [[1, bark], [0.9, shade(col, 1.12 * k)], [0.74, shade(col, 0.98 * k)], [0.7, shade(col, 0.74 * k)], [0.48, shade(col, 0.94 * k)], [0.44, shade(col, 0.7 * k)], [0.14, shade(col, 0.6 * k)]];
  for (let b = 0; b + 1 < bands.length; b++) {
    const [[t0, c0], [t1, c1]] = [bands[b]!, bands[b + 1]!];
    for (let i = 0; i < n; i++) quad(m, at(t0, i), at(t0, i + 1), at(t1, i + 1), at(t1, i), c0, c0, c1, c1);
  }
  m.poly(Array.from({ length: n }, (_, i) => at(0.14, i)), shade(col, 0.55 * k), 0);
  for (let i = 0; i < 2 + (hash1(seed + 5.3) > 0.5 ? 1 : 0); i++) {
    const a = turn + i * (2.1 + hash1(seed + i) * 0.9);
    const [f, w] = [0.6 + 0.3 * hash1(seed + i * 3.3), 0.035 * r + 0.002];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    m.poly([[ox, oy, 0.003], [c * r * f + s * w, s * r * f - c * w, 0.003], [c * r * (f + 0.05), s * r * (f + 0.05), 0.003], [c * r * f - s * w, s * r * f + c * w, 0.003]], shade(col, 0.24), 0);
  }
}

/** A stick of cordwood lying along z, its middle at (x, y, z): most of them split, the bark still on their backs, ends sawn. */
export function stick(m: MeshBuilder, x: number, y: number, z: number, len: number, r: number, bark: Col, seed: number): void {
  const split = hash1(seed * 1.3) > 0.32;
  const wood = shade(mixCol(0xc09a62, 0x9a8a70, hash1(seed * 2.1)), 0.84 + 0.26 * hash1(seed * 3.7));
  const turn = hash1(seed * 4.9) * 6.283;
  m.push().translate(x, y, z).rotate(0, 0, turn);
  if (!split) {
    for (const s of [-1, 1]) {
      m.push().translate(0, 0, (s * len) / 2).rotate(0, s > 0 ? 0 : Math.PI, 0);
      endGrain(m, r * 0.9, seed, wood, 8, shade(bark, 0.7));
      m.pop();
    }
    m.rod([0, 0, -len / 2], [0, 0, len / 2], r * 0.9, r * 0.9, 8, bark, 0);
  } else {
    // a quarter or a half of a round: the bark's arc, and the two clean faces the wedge left
    const arc = 1.5 + 1.2 * hash1(seed * 5.9);
    const n = 4;
    const R = r * 1.5;
    const back = R * (0.62 - 0.1 * arc);
    const rim = Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.sin((i / n - 0.5) * arc) * R, Math.cos((i / n - 0.5) * arc) * R - back - R * 0.12]);
    const heart: [number, number] = [0, -back];
    const [z0, z1] = [-len / 2, len / 2];
    for (let i = 0; i < n; i++) {
      const [p, q] = [rim[i]!, rim[i + 1]!];
      quad(m, [p[0], p[1], z1], [q[0], q[1], z1], [q[0], q[1], z0], [p[0], p[1], z0], bark, shade(bark, 0.86), shade(bark, 0.86), bark);
    }
    for (const [p, q] of [[rim[n]!, heart], [heart, rim[0]!]] as const) quad(m, [p[0], p[1], z1], [q[0], q[1], z1], [q[0], q[1], z0], [p[0], p[1], z0], shade(wood, 1.05), shade(wood, 0.8), shade(wood, 0.8), shade(wood, 1.05));
    for (const s of [-1, 1]) {
      const zz = (s * len) / 2;
      for (let i = 0; i < n; i++) {
        const [p, q] = s > 0 ? [rim[i + 1]!, rim[i]!] : [rim[i]!, rim[i + 1]!];
        const mix = (v: [number, number], t: number): V3 => [heart[0] + (v[0] - heart[0]) * t, heart[1] + (v[1] - heart[1]) * t, zz];
        // (bark's edge, sapwood, a dark ring, the heart's wedge)
        quad(m, mix(p, 1), mix(q, 1), mix(q, 0.9), mix(p, 0.9), shade(bark, 0.6), shade(bark, 0.6), shade(wood, 1.1), shade(wood, 1.1));
        quad(m, mix(p, 0.9), mix(q, 0.9), mix(q, 0.6), mix(p, 0.6), shade(wood, 1.1), shade(wood, 1.1), shade(wood, 0.78), shade(wood, 0.78));
        m.poly([mix(p, 0.6), mix(q, 0.6), mix(p, 0)], shade(wood, 0.92), 0);
      }
    }
  }
  m.pop();
}

// ------------------------------------------------------------------ by the line
// (the camps stand along the opening ride, where a made piece must bring its near shape in the first download, props/
// ride-detail.ts: these three are drawn here instead, so that they cost the ride nothing)

/** A bottle standing on (x, y, z), or on its side there, with what is left of its label. */
export function bottle(m: MeshBuilder, x: number, y: number, z: number, glass: Col, seed: number, over = false): void {
  const s = 0.86 + 0.22 * hash1(seed * 1.9);
  m.push().translate(x, y, z).rotate(0, hash1(seed * 3.7) * 6.28, 0).scale(s);
  if (over) m.translate(0, 0.046, 0).rotate(0, 0, -Math.PI / 2);
  const [dk, hi] = [shade(glass, 0.62), shade(glass, 1.35)];
  const label = hash1(seed * 5.1) > 0.35;
  turned(m, [[0.045, 0, dk], [0.046, 0.185, hi], [0.036, 0.215, glass], [0.016, 0.245, dk], [0.015, 0.3, glass], [0.021, 0.305, hi]], 6, glass, 0.85);
  if (label) turned(m, [[0.0475, 0.06, 0xb8a67c], [0.0475, 0.15, 0xcdbd92]], 6, 0xc4b288, 0, false, 0);
  m.pop();
}

/** A powder keg standing on the origin: staves, four hoops, and the red band that says what is in it. */
export function powderKeg(m: MeshBuilder, seed: number, col: Col = 0x4a3a30): void {
  const n = 12;
  const prof: [number, number][] = [[0.2, 0], [0.258, 0.2], [0.258, 0.36], [0.2, 0.56]];
  const P = (i: number, [r, y]: [number, number], out = 0): V3 => [Math.cos((i / n) * 6.283) * (r + out), y, Math.sin((i / n) * 6.283) * (r + out)];
  for (let i = 0; i < n; i++) {
    const c = shade(col, 0.74 + 0.5 * hash1(seed + i * 3.1));
    for (let k = 0; k + 1 < prof.length; k++) {
      const [a, b, e, d] = [P(i + 0.96, prof[k]!), P(i, prof[k]!), P(i, prof[k + 1]!), P(i + 0.96, prof[k + 1]!)];
      quad(m, a, b, e, d, shade(c, k ? 1 : 0.6), shade(c, k ? 0.86 : 0.5), shade(c, 0.86), c, 0.08);
    }
  }
  // the head, sunk behind the chime
  m.poly(Array.from({ length: n }, (_, i): V3 => P(n - i, [0.19, 0.535])), shade(col, 1.12), 0);
  for (let i = 0; i < n; i++) quad(m, P(i, [0.186, 0.535]), P(i + 1, [0.186, 0.535]), P(i + 1, [0.2, 0.56]), P(i, [0.2, 0.56]), shade(col, 0.5), shade(col, 0.5), shade(col, 0.9), shade(col, 0.9));
  turned(m, [[0.026, 0.536], [0.024, 0.55], [0, 0.55]], 6, shade(col, 1.6), 0);
  for (const [y0, y1, r0, r1, c, g] of [[0.03, 0.07, 0.215, 0.227, IRON_DARK, 0.45], [0.135, 0.17, 0.246, 0.256, IRON_DARK, 0.45], [0.235, 0.325, 0.264, 0.264, 0xa8322a, 0.1], [0.39, 0.425, 0.256, 0.246, IRON_DARK, 0.45], [0.49, 0.53, 0.227, 0.215, IRON_DARK, 0.45]] as const)
    turned(m, [[r0, y0], [r1, y1]], n, c, g);
}

/** A tied sack slumped on (x, y, z): full below, its corners out, the neck gathered over the cord. */
export function tiedSack(m: MeshBuilder, x: number, y: number, z: number, col: Col, s = 1): void {
  const seed = x * 7.3 + z * 5.1;
  const r = (k: number): number => hash1(seed + k * 3.7);
  m.push().translate(x, y, z).rotate(0, r(1) * 6.28, 0).scale(s);
  const lean: [number, number] = [(r(2) - 0.5) * 0.14, (r(3) - 0.5) * 0.14];
  // height, girth, and how square it sits there
  const rings: [number, number, number, number][] = [[0, 0.235, 0.6, 0.62], [0.05, 0.285, 0.5, 0.8], [0.18, 0.295, 0.3, 1], [0.32, 0.25, 0.16, 1.06], [0.41, 0.16, 0.05, 1.02], [0.46, 0.052, 0, 0.6], [0.54, 0.125, 0, 1.12]];
  const n = 10;
  const P = (i: number, k: number): V3 => {
    const [h, g, sq] = rings[k]!;
    const a = (i / n) * 6.283;
    const [c, q] = [Math.cos(a), Math.sin(a)];
    const corner = 1 + sq * 0.42 * Math.abs(Math.sin(2 * a)) ** 1.5;
    const fold = 1 + (k > 2 ? 0.13 : 0.045) * (((i * 7 + k) % 3) - 1) + 0.07 * (hash1(seed + (i % n) * 2.3 + k * 9.1) - 0.5);
    const t = h / 0.54;
    return [c * g * 1.12 * corner * fold + lean[0] * t * t, h + (k > 1 && k < 5 ? 0.03 * (r((i % n) + 40) - 0.5) : 0) + (k === 6 ? 0.05 * (r((i % n) + 60) - 0.5) : 0), q * g * 0.86 * corner * fold + lean[1] * t * t];
  };
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < n; i++) {
      const [lo, hi] = [rings[k]![3], rings[k + 1]![3]];
      const c = shade(col, 0.92 + 0.13 * (((i * 7 + k) % 3) - 1) * (k > 1 ? 1 : 0.5));
      quad(m, P(i + 1, k), P(i, k), P(i, k + 1), P(i + 1, k + 1), shade(c, lo), shade(c, lo), shade(c, hi), shade(c, hi));
      if (k === rings.length - 2) quad(m, P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1), shade(c, 0.4), shade(c, 0.4), shade(c, 0.6), shade(c, 0.6));
    }
  m.pop();
}

/** A rope coiled flat about (x, y, z) (`up`: hung on edge, against the plane z): turns that do not quite lie on each other, three wraps to hold them, the end let hang. */
export function ropeCoil(m: MeshBuilder, x: number, y: number, z: number, r: number, up: boolean, col: Col): void {
  const seed = x * 5.3 + z * 3.1 + y;
  const h = (k: number): number => hash1(seed + k * 2.7);
  m.push().translate(x, y, z);
  if (up) m.rotate(Math.PI / 2, 0, 0).rotate(0, h(0) * 0.5 - 0.25, 0);
  const [turns, n, w] = [4, 12, 0.0145];
  const P = (i: number): V3 => {
    const k = i / n;
    const a = k * 6.283;
    // (hung, it falls into a long loop; laid, it is round)
    const sag = up ? 1.16 + 0.1 * Math.sin(a) : 1;
    const rr = r * (0.97 - 0.05 * (Math.floor(k * 1.0) % 3) + 0.035 * Math.sin(a * 0.8 + k * 2.1 + seed));
    return [Math.cos(a) * rr * (up ? 0.74 + 0.09 * Math.sin(a) : 1), 0.013 + 0.017 * Math.floor(k * 0.999) * (0.75 + 0.25 * Math.sin(a * 1.3 + seed)), Math.sin(a) * rr * sag];
  };
  // (three sides to it, their corners shared turn to turn; the lay of the strands is the light and the dark)
  const R = (i: number, k: number): V3 => {
    const [p, a, t] = [P(i), (i / n) * 6.283, k * 2.094 + 0.5];
    return [p[0] + Math.cos(a) * Math.cos(t) * w, p[1] + Math.sin(t) * w, p[2] + Math.sin(a) * Math.cos(t) * w];
  };
  for (let i = 0; i < turns * n; i++) {
    const c = shade(col, (i % 2 ? 0.84 : 1.08) * (0.9 + 0.16 * h(Math.floor(i / n) + 20)));
    for (let k = 0; k < 3; k++) quad(m, R(i, k), R(i, k + 1), R(i + 1, k + 1), R(i + 1, k), shade(c, k === 2 ? 0.6 : 1), shade(c, k === 1 ? 0.6 : 1), shade(c, k === 1 ? 0.6 : 1), shade(c, k === 2 ? 0.6 : 1));
  }
  // the wraps, at the head of it, and the end
  const top = -Math.PI / 2;
  for (let k = 0; k < 3; k++) {
    const a = top + (k - 1) * (0.03 / r);
    const half = 0.0135 / r;
    const at = (q: number, y: number, s: number): V3 => [Math.cos(a + s * half) * q * (up ? 0.72 : 1), y, Math.sin(a + s * half) * q * (up ? 1.04 : 1)];
    const [i0, i1, lo, hi] = [r * 0.8, r * 1.06, -0.006, 0.088];
    const loop: [number, number][] = [[i0, lo], [i1, lo], [i1, hi], [i0, hi]];
    for (let j = 0; j < 4; j++) {
      const [p, q] = [loop[j]!, loop[(j + 1) % 4]!];
      quad(m, at(p[0], p[1], 1), at(p[0], p[1], -1), at(q[0], q[1], -1), at(q[0], q[1], 1), shade(col, k % 2 ? 0.7 : 0.94));
    }
  }
  // (hung, it falls from the wraps down past the coil's own side)
  const e0: V3 = up ? [r * 0.14, 0.088, -r * 0.96] : [r * 0.1, 0.02, -r * 0.84];
  const e1: V3 = up ? [r * 0.5, 0.1, -r * 0.1] : [r * 0.5, 0.014, -r * 0.3];
  const e2: V3 = up ? [r * (0.42 + 0.2 * h(9)), 0.085, r * (1.25 + 0.4 * h(10))] : [r * 0.2, 0.014, r * 0.25];
  m.rod(e0, e1, w, w, 3, shade(col, 0.95), 0);
  m.rod(e1, e2, w, w * 0.9, 3, shade(col, 1.05), 0);
  m.rod(e2, [e2[0], e2[1], e2[2] + 0.045], w * 1.5, w * 2.1, 5, shade(col, 1.2), 0);
  m.pop();
}

/** Rope wound round a post about (x, y, z), turn on turn over `h`, its end tucked under and sticking out. */
export function ropeWrap(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number, col: Col): void {
  const n = Math.max(2, Math.min(3, Math.round(h / 0.034)));
  const t = h / n;
  const prof: [number, number, Col][] = [[r * 0.82, -h / 2, shade(col, 0.4)]];
  for (let i = 0; i < n; i++) {
    const y0 = -h / 2 + i * t;
    const k = 0.84 + 0.3 * hash1(x * 3 + z * 7 + y + i);
    prof.push([r + t * 0.1, y0 + t * 0.5, shade(col, k * 1.1)], [r - t * 0.24, y0 + t, shade(col, 0.42)]);
  }
  m.push().translate(x, y, z).rotate(0.05, hash1(x + z * 3) * 6.28, 0.06);
  turned(m, prof, 6, col, 0, false, 0);
  m.poly([[r * 0.8, h * 0.12, r * 0.5], [r + 0.05, h * 0.05 - 0.05, r * 0.6 + 0.04], [r + 0.055, h * 0.05 - 0.028, r * 0.6 + 0.03], [r * 0.8, h * 0.12 + 0.024, r * 0.5]], shade(col, 1.05), 0, 0, true);
  m.pop();
}

/** A blanket folded in four on y: its bands run across it, the folds rounded toward +z. */
export function foldedBlanket(m: MeshBuilder, x: number, y: number, z: number, w: number, d: number, bands: readonly Col[], seed: number): void {
  const T = 0.052;
  const r = (k: number): number => hash1(seed * 7.1 + k * 3.3);
  m.push().translate(x + (r(0) - 0.5) * 0.03, y, z + (r(1) - 0.5) * 0.03).rotate(0, (r(2) - 0.5) * 0.12, 0);
  // widths of the stripes, broad in the ground's colour and narrow in the others
  const parts = bands.map((c, i) => ({ c, w: i % 2 ? 0.45 : 1.25 }));
  const sum = parts.reduce((q, p) => q + p.w, 0);
  let x0 = -w / 2;
  for (const [j, p] of parts.entries()) {
    const x1 = x0 + (w * p.w) / sum;
    for (let k = 0; k < 2; k++) {
      const [lo, hi] = [k * T * 0.5, (k + 1) * T * 0.5];
      const mid = (lo + hi) / 2;
      const bulge = d / 2 + 0.012 + 0.006 * r(k + 5);
      quad(m, [x0, lo, d / 2], [x1, lo, d / 2], [x1, mid, bulge], [x0, mid, bulge], shade(p.c, 0.45), shade(p.c, 0.45), shade(p.c, 0.98), shade(p.c, 0.98));
      quad(m, [x0, mid, bulge], [x1, mid, bulge], [x1, hi, d / 2], [x0, hi, d / 2], shade(p.c, 0.98), shade(p.c, 0.98), shade(p.c, 0.74), shade(p.c, 0.74));
    }
    const dip = T - 0.006 * Math.sin((j + 0.5) * 1.3 + seed);
    quad(m, [x0, T, d / 2], [x1, T, d / 2], [x1, dip, 0], [x0, dip, 0], shade(p.c, 0.9), shade(p.c, 0.9), p.c, p.c);
    quad(m, [x0, dip, 0], [x1, dip, 0], [x1, T, -d / 2], [x0, T, -d / 2], p.c, p.c, shade(p.c, 0.94), shade(p.c, 0.94));
    quad(m, [x1, 0, -d / 2], [x0, 0, -d / 2], [x0, T, -d / 2], [x1, T, -d / 2], shade(p.c, 0.6), shade(p.c, 0.6), shade(p.c, 0.85), shade(p.c, 0.85));
    x0 = x1;
  }
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const c = shade(s < 0 ? bands[0]! : bands[bands.length - 1]!, k ? 0.86 : 0.62);
    const [lo, hi, X] = [k * T * 0.5 + 0.003, (k + 1) * T * 0.5, (s * w) / 2];
    quad(m, [X, lo, s * d / 2], [X, lo, (-s * d) / 2], [X, hi, (-s * d) / 2], [X, hi, s * d / 2], shade(c, 0.6), shade(c, 0.6), c, c);
  }
  m.pop();
}

/** A pair of spurs laid in an open box on red cloth, the lid leant behind. */
export function spurBox(m: MeshBuilder, x: number, y: number, z: number): void {
  const col: Col = 0x5a3222;
  m.push().translate(x, y, z).rotate(0, 0.14, 0);
  slab(m, 0, 0.014, 0, 0.36, 0.028, 0.26, col, 'xXyYzZ', 0.2);
  for (const s of [-1, 1]) {
    slab(m, s * 0.173, 0.06, 0, 0.014, 0.075, 0.26, shade(col, 1.12), 'xXYzZ', 0.2);
    slab(m, 0, 0.06, s * 0.123, 0.332, 0.075, 0.014, shade(col, 1.2), 'YzZ', 0.2);
  }
  slab(m, 0, 0.032, 0, 0.33, 0.01, 0.23, 0x8a2a24, 'Y');
  m.push().translate(0, 0.095, -0.125).rotate(-0.32, 0, 0);
  slab(m, 0, 0.13, 0, 0.36, 0.26, 0.016, shade(col, 0.95), 'xXyYzZ', 0.25);
  slab(m, 0, 0.13, 0.009, 0.31, 0.21, 0.004, 0x7a241e, 'Z');
  m.pop();
  const steel: Col = 0xb4b8bc;
  for (const s of [-1, 1]) {
    m.push().translate(s * 0.075, 0.05, 0.015).rotate(0, s * 0.4, 0);
    const heel: V3[] = Array.from({ length: 7 }, (_, i): V3 => {
      const a = (i / 6) * Math.PI;
      return [Math.cos(a) * 0.043, 0, -Math.sin(a) * 0.05 + 0.055];
    });
    for (let i = 0; i < 6; i++) m.rod(heel[i]!, heel[i + 1]!, 0.0055, 0.0055, 5, steel, 0.85);
    m.rod([0, 0, 0.005], [0, 0.012, -0.045], 0.0055, 0.004, 5, steel, 0.85);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      m.poly([[0.002, 0.014, -0.05], [0.002, 0.014 + Math.sin(a - 0.24) * 0.011, -0.05 + Math.cos(a - 0.24) * 0.011], [0.002, 0.014 + Math.sin(a) * 0.026, -0.05 + Math.cos(a) * 0.026], [0.002, 0.014 + Math.sin(a + 0.24) * 0.011, -0.05 + Math.cos(a + 0.24) * 0.011]], BRASS, 0.8, 0, true);
    }
    for (const e of [0, 6]) m.blob(heel[e]![0], 0.002, heel[e]![2], 0.011, 0.011, 0.011, 6, 3, BRASS, 0.8);
    m.pop();
  }
  m.pop();
}
