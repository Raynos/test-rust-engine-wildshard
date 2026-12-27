// Furniture that is stood in a room both by who builds the town (world/places) and by the game while it runs
// (game/extras/room-nine.ts). The rest of what is in a room is places/furniture.ts and places/used.ts, which the game's own
// download has none of (vite.config.ts). Each piece at the origin, its foot at y = 0 and its face to +z.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { baulk, pane, quad, slab, turned, wire } from './joinery.ts';
import type { V3 } from './joinery.ts';

export const BRASS = 0xb0822e;
const FLAME: Col = [7.2, 4.0, 1.25];
const PAPER: Col = 0xe0d2ae;
const LEATHER: Col = 0x6a3a22;
const TRUNK_BRASS: Col = 0xb8893a;

/** Stand something at a spot, turned `yaw`. */
export function put(m: MeshBuilder, x: number, y: number, z: number, yaw: number, fn: () => void): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  fn();
  m.pop();
}

/** An oil lamp for a table: a brass font and a glass chimney with the flame in it. */
export function oilLamp(m: MeshBuilder, x: number, y: number, z: number, s = 1): void {
  m.push().translate(x, y, z).scale(s);
  turned(m, [[0.075, 0], [0.07, 0.015], [0.026, 0.04], [0.03, 0.07], [0.062, 0.1], [0.05, 0.15], [0.034, 0.165]], 8, BRASS, 0.75);
  chimney(m, 0.165);
  m.pop();
}

/** The glass of a lamp, its foot at y: brightest round the flame, going to smoke at the lip. */
export function chimney(m: MeshBuilder, y: number): void {
  turned(m, [[0.03, y, [1.9, 0.86, 0.26]], [0.052, y + 0.05, [4.4, 2.6, 0.95]], [0.044, y + 0.105, [3.2, 1.8, 0.66]], [0.026, y + 0.17, [1.5, 0.86, 0.42]], [0.028, y + 0.215, [1.1, 0.7, 0.42]]], 7, FLAME, 0);
}

export function roundTable(m: MeshBuilder, r = 0.52, col: Col = 0x84482e): void {
  turned(m, [[r - 0.02, 0.715], [r, 0.73], [r, 0.755], [r - 0.02, 0.768]], 14, col, 0.45);
  turned(m, [[0.1, 0.07], [0.12, 0.14], [0.05, 0.24], [0.065, 0.42], [0.045, 0.6], [0.16, 0.715]], 7, shade(col, 0.8), 0.2, false, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    baulk(m, [Math.sin(a) * 0.06, 0.13, Math.cos(a) * 0.06], [Math.sin(a) * 0.34, 0.035, Math.cos(a) * 0.34], 0.06, 0.07, shade(col, 0.74), { caps: 2, seed: i });
  }
}

/** A plain chair with a slatted back, its seat to +z: square legs, a dished top rail, three slats. */
export function chair(m: MeshBuilder, col: Col = 0x74432a): void {
  const lo = shade(col, 0.72);
  m.grainPush(1, 0, 0, 1);
  slab(m, 0, 0.45, 0.01, 0.44, 0.045, 0.43, shade(col, 1.1), 'xXyYzZ', 0.25);
  m.grainPop();
  for (const sx of [-1, 1]) {
    baulk(m, [sx * 0.21, 0, 0.2], [sx * 0.18, 0.43, 0.17], 0.045, 0.045, lo, { caps: 0, seed: 2 });
    // the back leg and the post of the back are one stick, cranked at the seat
    baulk(m, [sx * 0.2, 0, -0.23], [sx * 0.185, 0.45, -0.18], 0.045, 0.05, lo, { caps: 0, seed: 3 });
    baulk(m, [sx * 0.185, 0.45, -0.18], [sx * 0.2, 0.93, -0.27], 0.042, 0.045, col, { caps: 0, seed: 4 });
    baulk(m, [sx * 0.2, 0.17, 0.18], [sx * 0.195, 0.17, -0.2], 0.024, 0.034, lo, { caps: 0, seed: 5 });
  }
  baulk(m, [-0.19, 0.24, 0.185], [0.19, 0.24, 0.185], 0.024, 0.034, lo, { caps: 0, seed: 6 });
  // the top rail in two lengths, bent back to its middle
  const hi = shade(col, 1.16);
  for (const sx of [-1, 1]) baulk(m, sx < 0 ? [-0.235, 0.93, -0.265] : [0, 0.945, -0.295], sx < 0 ? [0, 0.945, -0.295] : [0.235, 0.93, -0.265], 0.032, 0.12, hi, { caps: sx < 0 ? 1 : 2, arris: true, seed: 7 });
  for (const x of [-0.1, 0, 0.1]) baulk(m, [x, 0.47, -0.185], [x, 0.89, -0.28], 0.014, 0.05, shade(col, 0.94), { caps: 0, seed: 8 });
}

/** A hat, crown up: the brim curled at its sides, a band, the crown pinched in front. */
export function hat(m: MeshBuilder, col: Col, k = 0): void {
  const n = 14;
  const ring = (rx: number, rz: number, y: number, curl: number, pinch = 0): V3[] => Array.from({ length: n + 1 }, (_, i): V3 => {
    const a = (i / n) * 6.283;
    const side = Math.sin(a) ** 2;
    return [Math.sin(a) * rx * (1 - pinch * Math.max(0, Math.cos(a))), y + curl * side - pinch * 0.05 * Math.max(0, Math.cos(a)), Math.cos(a) * rz];
  });
  const rows = [ring(0.156, 0.185, -0.004, 0.05 + 0.02 * k), ring(0.125, 0.145, 0.0, 0.016), ring(0.084, 0.102, 0.012, 0), ring(0.085, 0.102, 0.036, 0), ring(0.078, 0.092, 0.1, 0, 0.3), ring(0.056, 0.07, 0.124, 0.008, 0.45)];
  const tone = [1.12, 0.92, 0.8, 0.42, 1.04, 1.16];
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) {
    const [p, q] = [rows[r]!, rows[r + 1]!];
    const [c, e] = [r === 2 ? shade(col, 0.4) : shade(col, tone[r]!), shade(col, r === 2 ? 0.4 : tone[r + 1]!)];
    quad(m, p[i]!, p[i + 1]!, q[i + 1]!, q[i]!, c, c, e, e);
    if (r < 2) quad(m, p[i + 1]!, p[i]!, q[i]!, q[i + 1]!, shade(col, 0.6), shade(col, 0.6), shade(col, 0.5), shade(col, 0.5));
  }
  // the crown's crease, and the sweat band seen from under
  const top = rows[5]!;
  for (let i = 0; i < n; i++) m.tri(...([top[i]!, top[i + 1]!, [0, 0.098, -0.005] as V3].map((p, j) => m.vert(p[0], p[1], p[2], shade(col, j < 2 ? 1.1 : 0.72), 0)) as [number, number, number]));
  for (let i = 0; i < n; i++) quad(m, rows[2]![i + 1]!, rows[2]![i]!, [0, 0.09, 0], [0, 0.09, 0], shade(col, 0.42));
}

/** A coat on a peg by its collar, facing +z, its top at y 0: the weight of the cloth in long folds, the sleeves hanging empty. */
export function coat(m: MeshBuilder, col: Col, seed: number, len = 0.94): void {
  const r = (k: number): number => hash1(seed * 7.7 + k * 3.3);
  const n = 14;
  const rows = [[0, 0.055, 0.035], [-0.05, 0.1, 0.06], [-0.13, 0.155, 0.085], [-0.36, 0.15, 0.1], [-0.66, 0.18, 0.115], [-len, 0.215, 0.125]] as const;
  const at = (k: number, i: number): V3 => {
    const [y, w, d] = rows[k]!;
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    const deep = k / (rows.length - 1);
    const f = 1 + deep * 0.24 * Math.sin(i * 2.05 + seed) + deep * 0.1 * (r(i) - 0.5);
    return [Math.sin(a) * w * (1 + 0.05 * deep * (r(i + 20) - 0.5)), y - (k === rows.length - 1 ? 0.03 * r(i + 40) : 0), 0.012 + Math.cos(a) * d * f];
  };
  const tone = (k: number, i: number): Col => shade(col, (0.8 + 0.3 * Math.sin(i * 2.05 + seed) * (k / 5)) * (1.1 - 0.05 * k) * (i === 0 || i === n ? 0.7 : 1));
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < n; i++) quad(m, at(k + 1, i), at(k + 1, i + 1), at(k, i + 1), at(k, i), tone(k + 1, i), tone(k + 1, i + 1), tone(k, i + 1), tone(k, i));
  // the opening down its front, buttons, the collar turned over
  const mid = n / 2;
  for (let k = 1; k < rows.length - 1; k++) {
    const [p, q] = [at(k, mid), at(k + 1, mid)];
    quad(m, [q[0] - 0.004, q[1], q[2] + 0.004], [q[0] + 0.005, q[1], q[2] + 0.004], [p[0] + 0.005, p[1], p[2] + 0.004], [p[0] - 0.004, p[1], p[2] + 0.004], shade(col, 0.34));
  }
  for (const y of [-0.2, -0.32, -0.44, -0.56]) slab(m, 0.024, y, 0.104 + (-y - 0.2) * 0.05, 0.016, 0.016, 0.012, 0x9a8a62, 'xXyYZ', 0.5);
  for (const s of [-1, 1]) {
    const lapel: V3[] = [[s * 0.004, -0.26, 0.112], [s * 0.075, -0.13, 0.092], [s * 0.062, 0.005, 0.05], [s * 0.012, -0.02, 0.062]];
    if (s < 0) lapel.reverse();
    quad(m, lapel[0]!, lapel[1]!, lapel[2]!, lapel[3]!, shade(col, 1.24), shade(col, 1.12), shade(col, 1.3), shade(col, 1.2));
    // a sleeve: five-sided, its elbow out, the cuff open
    const line = [[0.135, -0.09, 0.055, 0.05], [0.185, -0.3, 0.065, 0.047], [0.2, -0.46, 0.085, 0.043], [0.188 + 0.02 * r(s + 5), -0.66, 0.11, 0.045]] as const;
    const sl = (k: number, i: number): V3 => {
      const [x, y, z, q] = line[k]!;
      const a = (i / 6) * 6.283;
      return [s * x + Math.sin(a) * q, y + 0.018 * Math.cos(a), z + Math.cos(a) * q * 0.8];
    };
    for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) {
      const c = shade(col, (0.76 + 0.3 * Math.max(0, Math.cos((i / 6) * 6.283))) * (k === 1 ? 1.08 : 1));
      quad(m, sl(k + 1, i), sl(k + 1, i + 1), sl(k, i + 1), sl(k, i), shade(c, 0.94), shade(c, 0.94), c, c);
    }
    for (let i = 0; i < 6; i++) quad(m, sl(3, i + 1), sl(3, i), [s * 0.19, -0.64, 0.11], [s * 0.19, -0.64, 0.11], shade(col, 0.3));
  }
}

export const face3 = (m: MeshBuilder, a: V3, b: V3, c: V3, col: Col, gloss = 0): void => {
  m.tri(m.vert(a[0], a[1], a[2], col, gloss), m.vert(b[0], b[1], b[2], col, gloss), m.vert(c[0], c[1], c[2], col, gloss));
};

/** A cloth or a cushion from a height at each point: `nu` by `nv` cells over x0..x1, z0..z1, coloured by the cell. */
export function sheet(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, nu: number, nv: number, at: (u: number, v: number) => V3, col: (u: number, v: number) => Col): void {
  const P = (i: number, j: number): V3 => {
    const [u, v] = [i / nu, j / nv];
    const [dx, y, dz] = at(u, v);
    return [x0 + (x1 - x0) * u + dx, y, z0 + (z1 - z0) * v + dz];
  };
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const [a, b, c, d] = [P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)];
      // (which way it leans is its tone: a fold reads in the lamplight's shade too)
      const lean = (b[1] - a[1] + c[1] - d[1]) * 1.6 + (d[1] - a[1]) * 1.2;
      quad(m, a, b, c, d, shade(col((i + 0.5) / nu, (j + 0.5) / nv), Math.min(1.25, Math.max(0.62, 1 + lean * 4))));
    }
}

/**
 * A bed as it was left: a tick in its stripes, a pillow with a head's dent in it, a blanket thrown back in folds with one
 * edge down over the side. Along x, the head at -x; `w` wide, its tick lying on y = 0. `made`: drawn up and tucked in.
 */
export function bedding(m: MeshBuilder, L: number, w: number, seed: number, col: Col, tidy = false): void {
  const r = (k: number): number => hash1(seed * 11.3 + k * 6.1);
  const T = 0.1;
  const tick: Col = 0xb0a68c;
  for (let i = 0; i < 6; i++) {
    const z0 = -w / 2 + (i * w) / 6;
    quad(m, [-L / 2, T, z0 + w / 6], [L / 2, T, z0 + w / 6], [L / 2, T, z0], [-L / 2, T, z0], i % 2 ? 0x6a7082 : tick);
  }
  slab(m, 0, T / 2, 0, L, T, w, shade(tick, 0.7), 'xXzZ');
  // the pillow
  const [px, pw, pl] = [-L / 2 + 0.21, w * 0.66, 0.34];
  const dent = (r(1) - 0.5) * 0.3;
  sheet(m, px - pl / 2, px + pl / 2, -pw / 2, pw / 2, 4, 5, (u, v) => {
    const [a, b] = [u * 2 - 1, v * 2 - 1];
    const full = (1 - Math.abs(a) ** 3) * (1 - Math.abs(b) ** 3);
    return [a * 0.025 * Math.abs(b), T + 0.012 + 0.1 * full - 0.055 * Math.exp(-((a - 0.1) ** 2 + (b - dent) ** 2) * 5), b * 0.03 * Math.abs(a)];
  }, () => 0xc4baa2);
  // the blanket: from the foot up to where it was thrown back, a doubled roll at that end
  const back = tidy ? -L / 2 + 0.44 : -L / 2 + 0.62 + 0.35 * r(2);
  const side = r(3) < 0.5 ? 1 : -1;
  const over = tidy ? 0.09 : 0.16 + 0.1 * r(4);
  const slip = tidy ? 0 : 0.16 * (r(5) - 0.5);
  const nu = 8;
  sheet(m, back, L / 2 + 0.012, -w / 2 - 0.015, w / 2 + 0.015, nu, 7, (u, v) => {
    const e = side > 0 ? v : 1 - v;
    const roll = Math.max(0, 1 - Math.abs(u - 0.09) / 0.12) * (tidy ? 0.025 : 0.07);
    const fold = tidy ? 0.012 * Math.sin(u * 9 + v * 4 + seed) + 0.006 : 0.03 * Math.sin(u * 11 + v * 5 * side + seed) * (1 - 0.6 * u) + 0.018 * Math.sin(v * 13 - u * 6 + seed * 2);
    // (the last strip on one side hangs down over the edge)
    const hang = e > 0.99 ? 1 : 0;
    const x = hang ? 0 : slip * (1 - u) * v;
    return [x, hang ? T - over : T + 0.028 + roll + Math.max(-0.012, fold), hang ? side * 0.012 : 0];
  }, (u) => (u > 0.12 && u < 0.24 ? shade(mixCol(col, 0xd0c4a4, 0.6), 1) : col));
}

/** One boot, its shaft gone soft at the top; the toe toward +z. */
export function boot(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col = 0x3a261c, over = false): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  if (over) m.translate(0, 0.05, 0).rotate(0, 0, Math.PI / 2);
  const ring = (cy: number, cz: number, rx: number, rz: number, tilt = 0): V3[] => Array.from({ length: 7 }, (_, i): V3 => {
    const a = (i / 7) * 6.283;
    return [Math.sin(a) * rx, cy + Math.cos(a) * rz * tilt, cz + Math.cos(a) * rz];
  });
  const tube = (rings: V3[][], c: Col): void => {
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < 7; i++) quad(m, rings[k]![i]!, rings[k]![(i + 1) % 7]!, rings[k + 1]![(i + 1) % 7]!, rings[k + 1]![i]!, shade(c, 0.82 + 0.05 * k), shade(c, 0.82 + 0.05 * k), shade(c, 0.9 + 0.05 * k), shade(c, 0.9 + 0.05 * k), 0.12);
  };
  tube([ring(0.025, 0.05, 0.05, 0.135), ring(0.07, 0.035, 0.048, 0.115, -0.12), ring(0.115, -0.01, 0.045, 0.07, -0.3), ring(0.22, -0.035, 0.05, 0.055), ring(0.31, -0.03, 0.056, 0.06, 0.3)], col);
  tube([ring(0.31, -0.03, 0.05, 0.054, 0.3), ring(0.2, -0.035, 0.044, 0.05)].map((r) => r.slice().reverse()), shade(col, 0.4));
  slab(m, 0, 0.012, 0.05, 0.09, 0.024, 0.25, shade(col, 0.5), 'xXzZ');
  m.pop();
}

/** A pair, stepped out of. */
export function boots(m: MeshBuilder, x: number, y: number, z: number, yaw: number, seed: number, col?: Col): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  boot(m, -0.075, 0, 0, 0.14, col);
  boot(m, 0.085, 0, 0.05 * hash1(seed), -0.12 - 0.4 * hash1(seed * 3), col, hash1(seed * 7) > 0.6);
  m.pop();
}

/**
 * A travelling trunk set down in a hurry: slats, iron at the corners, a round lid. One strap is buckled, the other
 * hangs open to the boards, and a sleeve is shut in the lid. Its front faces +z; 0.92 wide, 0.5 deep, 0.62 high.
 */
export function trunk(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col = 0x5a6a5c): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const [W, D, H] = [0.92, 0.5, 0.4];
  const slat = 0x8a5c38;
  const iron = 0x4a3c34;
  slab(m, 0, H / 2 + 0.03, 0, W, H, D, col, 'xXzZ', 0.08);
  slab(m, 0, 0.018, 0, W - 0.04, 0.036, D - 0.04, shade(slat, 0.6), 'xXzZ');
  // the lid: five flats over
  const lid: [number, number][] = [[D / 2 + 0.008, 0], [D / 2 + 0.008, 0.07], [D * 0.34, 0.15], [0, 0.185], [-D * 0.34, 0.15], [-D / 2 - 0.008, 0.07], [-D / 2 - 0.008, 0]];
  const y0 = H + 0.03;
  const LW = W / 2 + 0.006;
  const band = (a: number, b: number, off: number, c: Col, gloss = 0.08): void => {
    for (let i = 0; i < lid.length - 1; i++) {
      const [z0, h0] = lid[i]!;
      const [z1, h1] = lid[i + 1]!;
      const [nz, ny] = [h1 - h0, z0 - z1];
      const l = Math.hypot(nz, ny);
      const [oz, oy] = [(nz / l) * off, (ny / l) * off];
      const t = [0.86, 1.0, 1.12, 1.08, 0.9, 0.8][i]!;
      quad(m, [a, y0 + h0 + oy, z0 + oz], [b, y0 + h0 + oy, z0 + oz], [b, y0 + h1 + oy, z1 + oz], [a, y0 + h1 + oy, z1 + oz], shade(c, t), shade(c, t), shade(c, t), shade(c, t), gloss);
    }
  };
  band(-LW, LW, 0, col);
  for (const s of [-1, 1]) for (let i = 1; i < lid.length - 1; i++) {
    const [a, b] = [lid[i]!, lid[i + 1]!];
    const P = (p: [number, number]): V3 => [s * LW, y0 + p[1], p[0]];
    if (s > 0) face3(m, P(lid[0]!), P(b), P(a), shade(col, 0.86));
    else face3(m, P(lid[0]!), P(a), P(b), shade(col, 0.86));
  }
  // slats along the lid and round the box, iron bound at the ends
  m.grainPush(1, 1, 0, 0);
  for (const [u, h, t] of [[D * 0.18, 0.176, 0.24], [-D * 0.18, 0.176, -0.24]] as const) {
    m.push().translate(0, y0 + h, u).rotate(t, 0, 0);
    slab(m, 0, 0, 0, W + 0.012, 0.016, 0.055, slat, 'xXYzZ', 0.12);
    m.pop();
  }
  for (const yy of [0.075, 0.24, 0.405]) for (const s of [-1, 1]) slab(m, 0, yy, s * (D / 2 + 0.006), W + 0.012, 0.045, 0.014, shade(slat, 0.96), s > 0 ? 'xXyYZ' : 'xXyYz', 0.12);
  m.grainPop();
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) slab(m, s * (W / 2 - 0.02), H / 2 + 0.03, f * (D / 2 + 0.011), 0.052, H + 0.004, 0.014, iron, s * f > 0 ? 'xXZz' : 'xXZz', 0.35);
    for (const f of [-1, 1]) for (const yy of [0.07, 0.41]) pane2(m, s * (W / 2 - 0.02), yy, f * (D / 2 + 0.0185), f, TRUNK_BRASS);
    band(s > 0 ? LW - 0.05 : -LW - 0.004, s > 0 ? LW + 0.004 : -LW + 0.05, 0.007, iron, 0.35);
    // a leather handle on each end
    wire(m, [s * (W / 2 + 0.005), 0.27, -0.09], [s * (W / 2 + 0.035), 0.235, 0], 0.012, LEATHER, 0.15);
    wire(m, [s * (W / 2 + 0.035), 0.235, 0], [s * (W / 2 + 0.005), 0.27, 0.09], 0.012, LEATHER, 0.15);
  }
  // the hasp
  slab(m, 0, H + 0.005, D / 2 + 0.02, 0.075, 0.13, 0.016, TRUNK_BRASS, 'xXyYZ', 0.8);
  pane(m, -0.008, 0.008, H - 0.03, H - 0.002, D / 2 + 0.0285, 0x1a1210);
  // the strap that is done up, its tongue through the keeper
  const strap = (u: number): void => band(u - 0.024, u + 0.024, 0.02, LEATHER, 0.2);
  strap(-0.27);
  slab(m, -0.27, 0.25, D / 2 + 0.024, 0.048, 0.38, 0.008, LEATHER, 'xXZ', 0.2);
  slab(m, -0.27, 0.33, D / 2 + 0.031, 0.068, 0.056, 0.008, TRUNK_BRASS, 'xXyYZ', 0.8);
  // and the one that is not: thrown back over the lid, its end down on the boards
  strap(0.27);
  quad(m, [0.262, 0.1, D / 2 + 0.05], [0.31, 0.1, D / 2 + 0.044], [0.294, y0 + 0.004, D / 2 + 0.03], [0.246, y0 + 0.004, D / 2 + 0.03], shade(LEATHER, 0.8), shade(LEATHER, 0.8), LEATHER, LEATHER, 0.2);
  quad(m, [0.3, 0.006, D / 2 + 0.15], [0.342, 0.006, D / 2 + 0.128], [0.31, 0.1, D / 2 + 0.044], [0.262, 0.1, D / 2 + 0.05], shade(LEATHER, 1.1), shade(LEATHER, 1.1), shade(LEATHER, 0.8), shade(LEATHER, 0.8), 0.2);
  quad(m, [0.36, 0.007, D / 2 + 0.27], [0.4, 0.007, D / 2 + 0.246], [0.342, 0.006, D / 2 + 0.128], [0.3, 0.006, D / 2 + 0.15], shade(LEATHER, 1.15), shade(LEATHER, 1.15), shade(LEATHER, 1.1), shade(LEATHER, 1.1), 0.2);
  slab(m, 0.27, 0.13, D / 2 + 0.018, 0.048, 0.14, 0.008, LEATHER, 'xXyYZ', 0.2);
  for (const [a, b] of [[[0.238, 0.2], [0.302, 0.2]], [[0.302, 0.2], [0.302, 0.25]], [[0.302, 0.25], [0.238, 0.25]], [[0.238, 0.25], [0.238, 0.2]]] as const) wire(m, [a[0], a[1], D / 2 + 0.03], [b[0], b[1], D / 2 + 0.036], 0.005, TRUNK_BRASS, 0.8);
  // the sleeve shut in it, and a label from the last hotel
  const cloth = 0xb8b0a0;
  quad(m, [0.04, 0.3, D / 2 + 0.03], [0.15, 0.285, D / 2 + 0.03], [0.17, y0 + 0.006, D / 2 + 0.016], [0.07, y0 + 0.006, D / 2 + 0.016], shade(cloth, 0.8), cloth, cloth, shade(cloth, 0.8));
  quad(m, [0.15, 0.285, D / 2 + 0.03], [0.2, 0.31, D / 2 + 0.022], [0.2, y0 + 0.006, D / 2 + 0.012], [0.17, y0 + 0.006, D / 2 + 0.016], shade(cloth, 0.7), shade(cloth, 0.6), shade(cloth, 0.7), cloth);
  quad(m, [-0.15, 0.13, D / 2 + 0.0145], [-0.02, 0.137, D / 2 + 0.0145], [-0.025, 0.215, D / 2 + 0.0145], [-0.155, 0.208, D / 2 + 0.0145], shade(PAPER, 0.86));
  quad(m, [-0.13, 0.155, D / 2 + 0.0155], [-0.045, 0.159, D / 2 + 0.0155], [-0.047, 0.175, D / 2 + 0.0155], [-0.132, 0.171, D / 2 + 0.0155], 0x8a3a2e);
  m.pop();
}

export const pane2 = (m: MeshBuilder, x: number, y: number, z: number, f: number, col: Col): void => {
  const r = 0.008;
  if (f > 0) pane(m, x - r, x + r, y - r, y + r, z, col, col, 0.7);
  else quad(m, [x - r, y - r, z], [x - r, y + r, z], [x + r, y + r, z], [x + r, y - r, z], col, col, col, col, 0.7);
};

/** A brass bedstead with a proper bed in it, along x, its head at -x; `made`: turned down for tonight, or a bare tick. */
export function brassBed(m: MeshBuilder, L: number, w: number, made: boolean, quilt: Col): void {
  for (const [x, h] of [[-L / 2, 1.28], [L / 2, 0.86]] as const) {
    for (const z of [-w / 2, w / 2]) {
      m.push().translate(x, 0, z);
      turned(m, [[0.03, 0], [0.024, 0.05], [0.024, h], [0.045, h + 0.03], [0.05, h + 0.07], [0.02, h + 0.11]], 9, BRASS, 0.85, false, 3);
      m.pop();
    }
    for (const y of [h, h * 0.62]) wire(m, [x, y, -w / 2], [x, y, w / 2], 0.018, BRASS, 0.85);
    const n = Math.round(w / 0.17);
    for (let i = 1; i < n; i++) wire(m, [x, h * 0.62, -w / 2 + (w * i) / n], [x, h, -w / 2 + (w * i) / n], 0.009, shade(BRASS, 1.1), 0.85);
  }
  for (const z of [-w / 2 + 0.02, w / 2 - 0.02]) slab(m, 0, 0.36, z, L, 0.12, 0.035, 0x3a2418, 'xXyYzZ', 0.2);
  slab(m, 0, 0.4, 0, L - 0.04, 0.04, w - 0.05, 0x5a4a38, 'yY');
  m.push().translate(0, 0.42, 0);
  bedding(m, L - 0.06, w - 0.06, 31, quilt, made);
  if (made) {
    // a sheet turned down over the quilt, and the second pillow
    slab(m, -L / 2 + 0.56, 0.155, 0, 0.26, 0.014, w - 0.02, 0xe6dcc6, 'xXYzZ');
    for (const z of [-0.36, 0.36]) m.blob(-L / 2 + 0.24, 0.2, z * (w / 1.5), 0.17, 0.075, 0.3, 9, 4, 0xe8dfcb, 0.02);
  }
  m.pop();
}

/** A runner or a rug on the boards: a border and a row of lozenges; along z, `w` by `l`. */
export function rug(m: MeshBuilder, x: number, y: number, z: number, w: number, l: number, col: Col, ink: Col): void {
  put(m, x, y + 0.006, z, 0, () => {
    const q = (a: number, b: number, e: number, f: number, up: number, k: Col): void => quad(m, [a, up, f], [b, up, f], [b, up, e], [a, up, e], k);
    q(-w / 2, w / 2, -l / 2, l / 2, 0, shade(col, 0.7));
    q(-w / 2 + 0.08, w / 2 - 0.08, -l / 2 + 0.08, l / 2 - 0.08, 0.002, ink);
    q(-w / 2 + 0.12, w / 2 - 0.12, -l / 2 + 0.12, l / 2 - 0.12, 0.004, col);
    const n = Math.max(1, Math.round((l - 0.4) / 0.6));
    for (let i = 0; i < n; i++) {
      const c = -l / 2 + 0.2 + ((l - 0.4) * (i + 0.5)) / n;
      const r = Math.min(0.24, w * 0.24);
      quad(m, [-r, 0.006, c], [0, 0.006, c + r], [r, 0.006, c], [0, 0.006, c - r], i % 2 ? ink : shade(ink, 0.8));
    }
  });
}
