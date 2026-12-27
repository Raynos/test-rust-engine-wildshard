// What stands in a room: tables and chairs, a bar and what is behind it, a
// stove, a desk, shelves and what is on them. Each piece is modelled at the
// origin, its foot at y = 0 and its face to +z; `put` stands it somewhere. All
// of it goes into the room's own mesh (rooms.ts), corner colour and no texture.
import { shade } from '../../chars/build.ts';
import type { MeshBuilder, mixCol, Col } from '../../chars/build.ts';
import { hash1, Rng } from '../../core/noise.ts';
import { IRON_DARK, baulk, pane, quad, slab, turned, wire } from '../props/joinery.ts';
import type { Turn, V3 } from '../props/joinery.ts';
import { WOOD, made } from '../props/town.ts';
import { smallBase } from '../small.ts';
import { face } from './porch.ts';
import { BRASS, chimney, coat, hat, oilLamp } from '../props/furnishings.ts';

export const MAHOGANY = 0x5e2a1c;
const FLAME: Col = [7.2, 4.0, 1.25];
const FLAME_LO: Col = [3.0, 1.3, 0.32];
const PAPER = 0xd8c8a0;

export { turned };
// (those that the game itself stands in a room as well)
export { BRASS, chair, coat, hat, oilLamp, put, roundTable } from '../props/furnishings.ts';

// ------------------------------------------------------------------ light

/** A green tin shade on a rod from the ceiling, its lamp hung in it with the glass and the brass font showing under the rim; `y` the rim and `top` where the rod is hooked. */
export function shadeLamp(m: MeshBuilder, x: number, y: number, z: number, top: number, col: Col = 0x1c4f3a): void {
  m.push().translate(x, y, z);
  turned(m, [[0.012, -0.24], [0.036, -0.225], [0.05, -0.18], [0.034, -0.14], [0.03, -0.12]], 8, BRASS, 0.75);
  chimney(m, -0.12);
  for (const s of [-1, 1]) wire(m, [s * 0.045, -0.17, 0], [s * 0.1, 0.12, 0], 0.005, BRASS, 0.7);
  turned(m, [[0.3, 0], [0.295, 0.02], [0.2, 0.12], [0.07, 0.19], [0.05, 0.25], [0.02, 0.29]], 12, col, 0.55, false, 0);
  turned(m, [[0.292, 0.006, [1.35, 0.78, 0.36]], [0.19, 0.105, [1.9, 1.1, 0.48]], [0.05, 0.18, [2.4, 1.4, 0.6]]], 12, col, 0, true);
  wire(m, [0, 0.28, 0], [0, top - y, 0], 0.012, IRON_DARK, 0.4);
  m.push().translate(0, top - y - 0.05, 0);
  turned(m, [[0.05, 0], [0.07, 0.05]], 8, IRON_DARK, 0.4, false, 2);
  m.pop();
  m.pop();
}

/** A lamp on a bracket from the wall behind it (z = 0). */
export function sconce(m: MeshBuilder, x: number, y: number, z = 0): void {
  m.push().translate(x, y, z);
  slab(m, 0, 0.02, 0.012, 0.1, 0.24, 0.024, BRASS, 'xXyYZ', 0.6);
  wire(m, [0, -0.03, 0.02], [0, -0.05, 0.15], 0.012, BRASS, 0.6);
  oilLamp(m, 0, -0.05, 0.16, 0.8);
  m.pop();
}

/** A wagon wheel hung flat on chains with a lamp at every other spoke. */
export function wheelLamp(m: MeshBuilder, x: number, y: number, z: number, top: number, r = 1.0): void {
  m.push().translate(x, y, z);
  const n = 12;
  const c: Col = 0x8a5434;
  const at = (k: number, q: number, h: number): V3 => {
    const a = (k / n) * Math.PI * 2;
    return [Math.sin(a) * q, h, Math.cos(a) * q];
  };
  for (let k = 0; k < n; k++) {
    // the felloes, each with its iron tyre, and a spoke
    const lo = shade(c, k % 2 ? 0.8 : 0.94);
    quad(m, at(k, r, -0.05), at(k + 1, r, -0.05), at(k + 1, r, 0.05), at(k, r, 0.05), IRON_DARK, IRON_DARK, IRON_DARK, IRON_DARK, 0.4);
    quad(m, at(k + 1, r - 0.1, -0.05), at(k, r - 0.1, -0.05), at(k, r - 0.1, 0.05), at(k + 1, r - 0.1, 0.05), lo);
    quad(m, at(k + 1, r, -0.05), at(k, r, -0.05), at(k, r - 0.1, -0.05), at(k + 1, r - 0.1, -0.05), shade(lo, 0.8));
    quad(m, at(k, r, 0.05), at(k + 1, r, 0.05), at(k + 1, r - 0.1, 0.05), at(k, r - 0.1, 0.05), lo);
    wire(m, at(k, 0.12, 0), at(k, r - 0.08, 0), 0.022, c);
    if (k % 2 === 0) {
      const p = at(k, r - 0.05, 0.05);
      oilLamp(m, p[0], p[1], p[2], 0.95);
    }
    if (k % 3 === 0) chain(m, at(k, r - 0.05, 0.05), [0, 1.25, 0]);
  }
  turned(m, [[0.08, -0.14], [0.15, -0.08], [0.15, 0.08], [0.09, 0.14]], 8, c);
  chain(m, [0, 1.25, 0], [0, top - y, 0]);
  m.pop();
}

/** A chain of brass links from a to b, each turned a quarter from the last. */
function chain(m: MeshBuilder, a: V3, b: V3): void {
  if (smallBase.per <= 500) {
    // At the height of the hub the 13 mm gap is below a phone pixel.
    wire(m, a, b, 0.016, BRASS, 0.7);
    return;
  }
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.095));
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const p = at((i - 0.12) / n);
    const q = at((i + 1.12) / n);
    const o = i % 2 ? [0.016, 0] : [0, 0.016];
    for (const s of [-1, 1]) wire(m, [p[0] + s * o[0]!, p[1], p[2] + s * o[1]!], [q[0] + s * o[0]!, q[1], q[2] + s * o[1]!], 0.0065, BRASS, 0.7);
  }
}

// ------------------------------------------------------------------ tables and chairs

export function stool(m: MeshBuilder, h = 0.62, col: Col = 0x4a2818): void {
  // a round of red leather, buttoned down over a drum
  turned(m, [[0.17, h - 0.09, shade(col, 0.8)], [0.175, h - 0.05, col], [0.185, h - 0.045, 0x7c3028], [0.185, h - 0.015, 0x8c3a30], [0.15, h, 0x9a4438]], 11, 0x9a4438, 0.35);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78;
    m.rod([Math.sin(a) * 0.19, 0, Math.cos(a) * 0.19], [Math.sin(a) * 0.12, h - 0.04, Math.cos(a) * 0.12], 0.016, 0.018, 5, shade(col, 0.86), 0.2);
    const b = a + Math.PI / 2;
    wire(m, [Math.sin(a) * 0.165, h * 0.34, Math.cos(a) * 0.165], [Math.sin(b) * 0.165, h * 0.34, Math.cos(b) * 0.165], 0.01, col, 0.2);
  }
}

// ------------------------------------------------------------------ glass and small things

const LIQUOR = [0x6a2a12, 0x2f5a34, 0x7a1f1a, 0x8a5a1c, 0x3a4a52, 0x9a6a2a];

export function bottle(m: MeshBuilder, x: number, y: number, z: number, seed: number, s = 1): void {
  const c = LIQUOR[Math.floor(hash1(seed * 13 + 5) * 5.99)]!;
  const h = (0.24 + 0.09 * hash1(seed * 7 + 1)) * s;
  const r = (0.032 + 0.012 * hash1(seed * 3 + 2)) * s;
  m.push().translate(x, y, z);
  turned(m, [[r, 0, shade(c, 0.7)], [r, h * 0.56, shade(c, 1.35)], [r * 0.36, h * 0.72, c], [r * 0.36, h, shade(c, 0.9)]], 6, c, 0.85, false, 1);
  if (hash1(seed * 19) > 0.45) quad(m, [-r * 0.62, h * 0.14, r * 0.92], [r * 0.62, h * 0.14, r * 0.92], [r * 0.62, h * 0.42, r * 0.92], [-r * 0.62, h * 0.42, r * 0.92], shade(PAPER, 0.9));
  m.pop();
}

export function tumbler(m: MeshBuilder, x: number, y: number, z: number, full = true): void {
  m.push().translate(x, y, z);
  turned(m, [[0.028, 0, full ? 0x8a4a16 : 0x6a6a66], [0.031, 0.045, full ? 0xb06a22 : 0x8a8a84], [0.035, 0.085, 0xa8a89c]], 7, 0x9a9a92, 0.85, false, 1);
  m.pop();
}

export function mug(m: MeshBuilder, x: number, y: number, z: number, col: Col = 0x5f6f78): void {
  m.push().translate(x, y, z);
  turned(m, [[0.04, 0], [0.042, 0.09]], 8, col, 0.4, false, 2);
  turned(m, [[0.037, 0.06, 0x20140e], [0.04, 0.09, shade(col, 0.8)]], 8, col, 0.2, true);
  face(m, Array.from({ length: 8 }, (_, k): V3 => [Math.sin((k / 8) * 6.283) * 0.038, 0.066, Math.cos((k / 8) * 6.283) * 0.038]), 0x24150c);
  wire(m, [0.042, 0.075, 0], [0.075, 0.06, 0], 0.007, col, 0.4);
  wire(m, [0.075, 0.06, 0], [0.042, 0.02, 0], 0.007, col, 0.4);
  m.pop();
}

/** What takes the blue out of the enamel and leaves tin (and of its coffee, an empty cup). */
const TINNED = [6.6, 2.8, 1.15] as const;
/** The saloon's enamel cup, its ear toward +x after `yaw`; or a tin one. */
export function cup(m: MeshBuilder, x: number, y: number, z: number, yaw = 0, tin = false): void {
  if (!made(m, 'enamel_cup', x, y, z, yaw, [0.85, 0.85, 0.85], tin ? TINNED : undefined)) mug(m, x, y, z, tin ? 0x9a9ea2 : 0x3d5a80);
}

/** Stands a made piece, and says if it could: `made` in the open, `piece` in a room (rooms.ts). */
type Stand = (name: string, x: number, y: number, z: number, yaw: number, scale: readonly [number, number, number], tint?: readonly [number, number, number]) => boolean;

/** What makes a pan's iron copper. */
const COPPER = [3.3, 2.2, 1.55] as const;
/** A pan hung by the eye of its handle at (x, y, z), its inside toward +z. Drawn 33 cm across at `s` 1. */
export function hungPan(m: MeshBuilder, x: number, y: number, z: number, s = 1, copper = false, stand: Stand = (...at) => made(m, ...at)): void {
  m.push().translate(x, y, z).rotate(0, Math.PI / 2, Math.PI / 2);
  // (the handle runs along the piece's +x: its eye is 0.352 along and 0.06 up)
  const there = stand('skillet', -0.352 * s, -0.06 * s, 0, 0, [s, s, s], copper ? COPPER : undefined);
  if (!there) {
    m.push().translate(-0.352 * s, -0.06 * s, 0);
    turned(m, [[0.12 * s, 0], [0.165 * s, 0.05 * s]], 10, copper ? 0x8a5a34 : 0x2e2c2c, 0.6, false, 3);
    m.pop();
  }
  m.pop();
}

/** Tin plates, one on another. */
export function plates(m: MeshBuilder, x: number, y: number, z: number, n = 1): void {
  for (let i = 0; i < n; i++) if (!made(m, 'tin_plate', x + i * 0.007 * (i % 2 ? 1 : -1), y + i * 0.022, z, i * 1.7)) m.cyl(x, y + i * 0.022, y + 0.018 + i * 0.022, z, 0.13, 0.13, 8, 0x9a9ea2, 0.6);
}

export function coffeePot(m: MeshBuilder, x: number, y: number, z: number, yaw = 0.3): void {
  if (made(m, 'coffee_pot', x, y, z, yaw)) return;
  m.push().translate(x, y, z);
  turned(m, [[0.095, 0], [0.09, 0.02], [0.06, 0.19], [0.064, 0.2], [0.02, 0.235], [0.018, 0.26]], 9, 0x3c4650, 0.5);
  wire(m, [0.075, 0.1, 0], [0.13, 0.19, 0], 0.014, 0x3c4650, 0.5);
  wire(m, [-0.065, 0.18, 0], [-0.13, 0.15, 0], 0.01, 0x3c4650, 0.5);
  wire(m, [-0.13, 0.15, 0], [-0.085, 0.05, 0], 0.01, 0x3c4650, 0.5);
  m.pop();
}

/** Flat things left about on a top: papers, cards, books. */
export function papers(m: MeshBuilder, x: number, y: number, z: number, n: number, seed: number, w = 0.21, h = 0.29): void {
  const r = new Rng(seed * 91 + 3);
  for (let i = 0; i < n; i++) {
    m.push().translate(x + (r.next() - 0.5) * 0.3, y + 0.002 + i * 0.0016, z + (r.next() - 0.5) * 0.2).rotate(0, (r.next() - 0.5) * 1.3, 0);
    slab(m, 0, 0, 0, w, 0.0016, h, shade(PAPER, 0.8 + 0.3 * r.next()), 'Y');
    m.pop();
  }
}

export function books(m: MeshBuilder, x: number, y: number, z: number, n: number, seed: number): void {
  const r = new Rng(seed * 57 + 9);
  let h = y;
  for (let i = 0; i < n; i++) {
    const t = 0.03 + 0.025 * r.next();
    m.push().translate(x, h + t / 2, z).rotate(0, (r.next() - 0.5) * 0.7, 0);
    const c = [0x5a2018, 0x24382e, 0x2c3040, 0x6a4a20][Math.floor(r.next() * 3.99)]!;
    slab(m, 0, 0, 0, 0.17, t, 0.23, c, 'xXyYzZ', 0.15);
    slab(m, 0.006, 0, 0.004, 0.164, t * 0.7, 0.232, PAPER, 'XZz');
    m.pop();
    h += t;
  }
}

/** Five cards face up and a fan face down, with a few coins: a hand somebody left. */
export function cards(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  const r = new Rng(seed * 41 + 7);
  for (let i = 0; i < 9; i++) {
    m.push().translate(x + (i < 5 ? (i - 2) * 0.075 : 0.16 + (i - 5) * 0.012), y + 0.002 + i * 0.0008, z + (i < 5 ? 0 : 0.2)).rotate(0, i < 5 ? (r.next() - 0.5) * 0.25 : (i - 6.5) * 0.24, 0);
    slab(m, 0, 0, 0, 0.062, 0.001, 0.09, i < 5 ? 0xe2d8bc : 0x7a2a22, 'Y');
    if (i < 5) slab(m, 0, 0.001, 0, 0.02, 0.001, 0.026, r.next() < 0.5 ? 0x8a1c14 : 0x1c1614, 'Y');
    m.pop();
  }
  for (let i = 0; i < 4; i++) {
    m.push().translate(x - 0.24 + i * 0.045, y, z - 0.14 + (r.next() - 0.5) * 0.06);
    turned(m, [[0.017, 0], [0.017, 0.006 + 0.03 * r.next()]], 7, i % 2 ? 0x9a9a90 : BRASS, 0.8, false, 1);
    m.pop();
  }
}

export function sack(m: MeshBuilder, x: number, y: number, z: number, seed: number, s = 1): void {
  const k = 0.86 + 0.28 * hash1(seed * 11);
  m.push().translate(x, y, z).rotate(0, hash1(seed) * 6, (hash1(seed * 5) - 0.5) * 0.16).scale(s);
  const c = shade(0xa08a62, k);
  turned(m, [[0.19, 0, shade(c, 0.6)], [0.25, 0.09, c], [0.245, 0.27, shade(c, 1.04)], [0.18, 0.43, c], [0.06, 0.5, shade(c, 0.8)], [0.11, 0.56, shade(c, 1.1)]], 8, c);
  m.pop();
}

// ------------------------------------------------------------------ the bar

/** A panel sunk in a face at z, its bevels round it: the lower catches the light, the upper is in its own shade. */
function sunk(m: MeshBuilder, a: number, b: number, y0: number, y1: number, z: number, col: Col, e = 0.07): void {
  const zi = z - 0.045;
  m.grainPush(1, 1, 0, 0);
  quad(m, [a, y0, z], [b, y0, z], [b - e, y0 + e, zi], [a + e, y0 + e, zi], shade(col, 1.2), shade(col, 1.2), shade(col, 1), shade(col, 1), 0.3);
  quad(m, [a + e, y1 - e, zi], [b - e, y1 - e, zi], [b, y1, z], [a, y1, z], shade(col, 0.5), shade(col, 0.5), shade(col, 0.4), shade(col, 0.4), 0.3);
  m.grainPop();
  m.grainPush(1, 0, 1, 0);
  quad(m, [a, y0, z], [a + e, y0 + e, zi], [a + e, y1 - e, zi], [a, y1, z], shade(col, 0.7), shade(col, 0.7), shade(col, 0.66), shade(col, 0.6), 0.3);
  quad(m, [b - e, y0 + e, zi], [b, y0, z], [b, y1, z], [b - e, y1 - e, zi], shade(col, 1.0), shade(col, 1.0), shade(col, 0.9), shade(col, 0.9), 0.3);
  pane(m, a + e, b - e, y0 + e, y1 - e, zi, shade(col, 0.8), shade(col, 0.94), 0.2);
  m.grainPop();
}

/**
 * A bar `len` long, its face to +z: panels between pilasters, a top with a
 * polished nose, a brass rail along the edge with a ball at every joint, and
 * another for a boot. What stands on it is the caller's.
 */
export function bar(m: MeshBuilder, len: number, col: Col = MAHOGANY): void {
  const d = 0.6;
  const n = Math.max(2, Math.round(len / 1.15));
  const w = len / n;
  slab(m, 0, 0.5, -d / 2, len, 1.0, d, shade(col, 0.62), 'xXz');
  for (let i = 0; i < n; i++) {
    const a = -len / 2 + i * w + 0.07;
    const b = a + w - 0.14;
    m.grainPush(1, 1, 0, 0);
    pane(m, a - 0.07, b + 0.07, 0.12, 0.2, 0, shade(col, 0.7), shade(col, 0.86));
    pane(m, a - 0.07, b + 0.07, 0.9, 1.0, 0, shade(col, 0.86), shade(col, 0.6));
    m.grainPop();
    sunk(m, a, b, 0.2, 0.9, 0, col);
  }
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + i * w;
    slab(m, x, 0.56, 0.02, 0.13, 0.88, 0.05, shade(col, 0.98), 'xXyYZ', 0.25);
    slab(m, x, 0.93, 0.05, 0.15, 0.1, 0.07, shade(col, 1.06), 'xXyZ', 0.25);
  }
  slab(m, 0, 0.07, 0.025, len + 0.06, 0.14, 0.06, shade(col, 0.56), 'xXYZ', 0.2);
  // the top, polished by sleeves
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 1.03, -d / 2 + 0.05, len + 0.14, 0.05, d + 0.16, shade(col, 0.76), 'xXyzZ', 0.5);
  slab(m, 0, 1.072, -d / 2 + 0.07, len + 0.2, 0.036, d + 0.24, 0x9a5c38, 'xXyYzZ', 0.62);
  m.grainPop();
  // brass: at the elbow, and at the boot
  const rail = (y: number, z: number, r: number, reach: number): void => {
    m.rod([-len / 2, y, z], [len / 2, y, z], r, r, 8, BRASS, 0.85);
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + i * w;
      m.push().translate(x, y, z);
      turned(m, [[0.004, -r * 1.9], [r * 1.6, -r * 1.0], [r * 1.6, r * 1.0], [0.004, r * 1.9]], 7, shade(BRASS, 1.1), 0.85, false, 0);
      m.pop();
      wire(m, [x, y, z], [x, y - 0.02, z - reach], r * 0.7, BRASS, 0.8);
    }
  };
  rail(1.03, 0.185, 0.021, 0.12);
  rail(0.17, 0.19, 0.026, 0.14);
}

/**
 * The wall behind the bar, `len` long: cupboards below, and over them one tall
 * arched glass in a silvered frame, three shelves of bottles either side of it.
 */
export function backBar(m: MeshBuilder, len: number, col: Col = MAHOGANY, seed = 1): void {
  const rng = new Rng(seed * 311 + 5);
  const n = 3;
  const w = len / n;
  const top = 2.7;
  slab(m, 0, 0.46, 0.21, len, 0.92, 0.42, shade(col, 0.8), 'xXZ', 0.15);
  for (let i = 0; i < n * 2; i++) {
    const a = -len / 2 + (i * w) / 2 + 0.05;
    const b = a + w / 2 - 0.1;
    m.grainPush(1, 0, 1, 0);
    slab(m, (a + b) / 2, 0.47, 0.43, b - a, 0.72, 0.024, shade(col, 0.96), 'xXyYZ', 0.25);
    slab(m, (a + b) / 2, 0.47, 0.446, b - a - 0.16, 0.54, 0.014, shade(col, 0.8), 'xXyYZ', 0.25);
    m.grainPop();
    m.push().translate(i % 2 ? a + 0.05 : b - 0.05, 0.56, 0.45);
    slab(m, 0, 0, 0.012, 0.026, 0.026, 0.03, BRASS, 'xXyYZ', 0.8);
    m.pop();
  }
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0.95, 0.23, len + 0.06, 0.06, 0.5, shade(col, 1.2), 'xXyYZ', 0.55);
  m.grainPop();
  // the shelves, on brackets off the wall, the long one at the foot
  const gw = 0.72; // half the glass and its frame
  for (const s of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const y = 1.06 + k * 0.42;
      const a = gw + 0.12;
      const b = len / 2 - 0.12 - k * 0.22;
      const xc = (s * (a + b)) / 2;
      m.grainPush(1, 1, 0, 0);
      slab(m, xc, y - 0.02, 0.15, b - a, 0.045, 0.24, shade(col, 1.16), 'xXyYZ', 0.35);
      m.grainPop();
      for (const e of [a + 0.12, b - 0.12]) slab(m, s * e, y - 0.12, 0.1, 0.05, 0.16, 0.12, shade(col, 0.8), 'xXyZ', 0.2);
      let x = a + 0.1;
      while (x < b - 0.08) {
        if (rng.next() < 0.9) bottle(m, s * x, y + 0.004, 0.16 + (rng.next() - 0.5) * 0.06, Math.floor(rng.next() * 900) + k * 31 + s, 1.12);
        x += 0.125 + 0.07 * rng.next();
      }
    }
  // the glass: it holds the front of the room, dusk over a dark floor and the light of two windows
  const y0 = 1.04;
  const ys = 2.36; // where its shoulders are
  const hw = gw - 0.1;
  const arch = (r: number, up: number): V3[] => [[-r, ys, 0], [-r * 0.78, ys + 0.03 + up * 0.1, 0], [-r * 0.62, ys + 0.1 + up * 0.5, 0], [-r * 0.3, ys + 0.2 + up, 0], [0, ys + 0.235 + up, 0], [r * 0.3, ys + 0.2 + up, 0], [r * 0.62, ys + 0.1 + up * 0.5, 0], [r * 0.78, ys + 0.03 + up * 0.1, 0], [r, ys, 0]];
  const lo: Col = 0x84808c;
  const hi: Col = 0xb8b2b6;
  quad(m, [-hw, y0, 0.075], [hw, y0, 0.075], [hw, ys, 0.075], [-hw, ys, 0.075], lo, shade(lo, 0.86), hi, shade(hi, 0.9), 0.9);
  const inner = arch(hw, 0);
  face(m, [...inner].reverse().map(([x, y]): V3 => [x, y, 0.075]), hi);
  // (two panes of the window over the door, and their bar)
  for (const [u, v] of [[0, 0], [0.24, 0.05]] as const)
    for (const t of [0, 0.36]) quad(m, [-0.12 + u, 1.42 + v + t, 0.079], [0.07 + u, 1.46 + v + t, 0.079], [0.07 + u, 1.78 + v + t, 0.079], [-0.12 + u, 1.74 + v + t, 0.079], [0.95, 0.6, 0.34], [0.95, 0.6, 0.34], [0.98, 0.7, 0.46], [0.98, 0.7, 0.46], 0.9);
  // its frame, carved and silvered, standing out from the wall
  const silver = 0x9a9498;
  for (const s of [-1, 1]) slab(m, s * (hw + 0.05), (y0 + ys) / 2, 0.075, 0.1, ys - y0, 0.09, shade(silver, s < 0 ? 0.9 : 1.05), 'xXZ', 0.6);
  slab(m, 0, y0 - 0.02, 0.085, hw * 2 + 0.24, 0.09, 0.12, silver, 'xXyYZ', 0.6);
  const outer = arch(hw + 0.1, 0.1);
  for (let i = 0; i < inner.length - 1; i++) {
    const [p, q, r, t] = [inner[i]!, inner[i + 1]!, outer[i + 1]!, outer[i]!];
    const c = shade(silver, 0.94 + 0.16 * (i / inner.length));
    quad(m, [p[0], p[1], 0.12], [q[0], q[1], 0.12], [r[0], r[1], 0.12], [t[0], t[1], 0.12], c, c, c, c, 0.6);
    quad(m, [t[0], t[1], 0.12], [r[0], r[1], 0.12], [r[0], r[1], 0.03], [t[0], t[1], 0.03], shade(c, 1.15), shade(c, 1.15), shade(c, 1.15), shade(c, 1.15), 0.6);
    quad(m, [q[0], q[1], 0.12], [p[0], p[1], 0.12], [p[0], p[1], 0.07], [q[0], q[1], 0.07], shade(c, 0.5), shade(c, 0.5), shade(c, 0.5), shade(c, 0.5), 0.4);
  }
}

/** A rail round a drop or up a stair, from a to b: a pale hand rail, and dark turned balusters under it. */
export function balustrade(m: MeshBuilder, a: V3, b: V3, col: Col, bal: Col): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
  baulk(m, at(0, 0.95), at(1, 0.95), 0.12, 0.09, shade(col, 1.1), { caps: 0, arris: true, seed: 5 });
  baulk(m, at(0, 0.09), at(1, 0.09), 0.08, 0.07, col, { caps: 0, seed: 7 });
  // Preserve the swelling and waist on the phone with four rings. The
  // whole gallery also casts into the moving shadow map every frame.
  const compact = smallBase.per <= 500;
  const profile: Turn[] = compact
    ? [[0.029, 0.12], [0.047, 0.34], [0.018, 0.62], [0.035, 0.91]]
    : [[0.03, 0.12], [0.028, 0.24], [0.046, 0.34], [0.03, 0.46], [0.018, 0.62], [0.036, 0.72], [0.026, 0.91]];
  const n = Math.max(2, Math.round(len / (compact ? 0.226 : 0.2)));
  for (let i = 1; i < n; i++) {
    const p = at(i / n, 0);
    m.push().translate(p[0], p[1], p[2]);
    turned(m, profile, compact ? 4 : 5, bal, 0.2, false, 0);
    m.pop();
  }
}

/** A turned piece laid on its side against a face, its foot to the wall. */
function turnedAt(m: MeshBuilder, x: number, y: number, z: number, rings: readonly Turn[], n: number, col: Col, gloss = 0): void {
  m.push().translate(x, y, z).rotate(Math.PI / 2, 0, 0);
  turned(m, rings, n, col, gloss, false, 1);
  m.pop();
}

export function spittoon(m: MeshBuilder): void {
  turned(m, [[0.09, 0], [0.13, 0.05], [0.13, 0.11], [0.06, 0.16], [0.14, 0.23]], 9, BRASS, 0.75, false, 2);
  turned(m, [[0.05, 0.16, 0x1a120c], [0.135, 0.228, shade(BRASS, 0.7)]], 9, BRASS, 0.4, true);
}

/** The bell the house is named for, hung by its yoke from y = 0. */
export function brassBell(m: MeshBuilder, r = 0.3, aged = false): void {
  m.push().scale(r / 0.3);
  slab(m, 0, -0.03, 0, 0.5, 0.09, 0.09, shade(WOOD.dark, 1.2), 'xXyYzZ');
  wire(m, [0, -0.06, 0], [0, -0.16, 0], 0.03, IRON_DARK, 0.4);
  const metal = aged ? 0x70411e : shade(BRASS, 1.05);
  const glint = aged ? 0xffcf7d : metal;
  turned(m, [[0.31, -0.64], [0.335, -0.62, glint], [0.33, -0.595], [0.27, -0.53], [0.215, -0.44], [0.19, -0.34],
    [0.2, -0.325], [0.2, -0.305, aged ? 0xc88942 : metal], [0.182, -0.29], [0.175, -0.23], [0.14, -0.18], [0.06, -0.155]],
    aged && smallBase.per <= 500 ? 12 : 16, metal, 0.95, false, 0);
  turned(m, [[0.31, -0.64, shade(BRASS, 0.4)], [0.19, -0.36, 0x2a1c0c], [0.05, -0.2, 0x1a120a]], 14, BRASS, 0.3, true);
  wire(m, [0, -0.3, 0], [0.04, -0.66, 0.02], 0.014, IRON_DARK, 0.4);
  turnedAtY(m, 0.04, -0.7, 0.02, [[0.01, 0], [0.04, 0.03], [0.03, 0.07]], IRON_DARK);
  wire(m, [0.04, -0.7, 0.02], [0.05, -1.35, 0.03], 0.012, 0x9a8258);
  turnedAtY(m, 0.05, -1.45, 0.03, [[0.015, 0], [0.03, 0.03], [0.014, 0.1]], 0x9a8258);
  m.pop();
}
function turnedAtY(m: MeshBuilder, x: number, y: number, z: number, rings: readonly Turn[], col: Col): void {
  m.push().translate(x, y, z);
  turned(m, rings, 6, col, 0.3);
  m.pop();
}

/** An upright piano, shot. Its back is to the wall at z = 0. */
export function piano(m: MeshBuilder): void {
  const c = 0x74402a;
  const w = 1.5;
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0.68, 0.17, w, 1.24, 0.34, shade(c, 0.9), 'xXZ', 0.25);
  slab(m, 0, 1.32, 0.2, w + 0.1, 0.05, 0.46, shade(c, 1.2), 'xXyYZ', 0.5);
  slab(m, 0, 0.66, 0.45, w, 0.09, 0.3, shade(c, 1.0), 'xXyZ', 0.35);
  slab(m, 0, 0.05, 0.19, w + 0.04, 0.1, 0.4, shade(c, 0.7), 'xXYZ', 0.2);
  m.grainPop();
  for (const s of [-1, 1]) {
    // cheeks, and the legs under them
    slab(m, s * (w / 2 - 0.05), 0.76, 0.46, 0.1, 0.12, 0.3, shade(c, 1.1), 'xXYZ', 0.4);
    m.push().translate(s * (w / 2 - 0.08), 0.06, 0.54);
    turned(m, [[0.055, 0], [0.06, 0.06], [0.03, 0.12], [0.05, 0.3], [0.035, 0.45], [0.06, 0.56]], 7, shade(c, 1.05), 0.3, false, 0);
    m.pop();
    // a panel with a raised field in the front over the keys, and a candle arm on it
    slab(m, s * 0.36, 1.03, 0.345, 0.6, 0.4, 0.02, shade(c, 1.06), 'xXyYZ', 0.4);
    slab(m, s * 0.36, 1.03, 0.36, 0.46, 0.28, 0.014, shade(c, 0.86), 'xXyYZ', 0.4);
  }
  slab(m, 0, 0.36, 0.345, w - 0.2, 0.44, 0.02, shade(c, 0.98), 'xXyYZ', 0.35);
  // the keys: ivory gone yellow, one missing, the blacks in twos and threes
  const kw = (w - 0.24) / 28;
  for (let i = 0; i < 28; i++) {
    const x = -w / 2 + 0.12 + (i + 0.5) * kw;
    if (i === 17) continue;
    slab(m, x, 0.722, 0.51, kw * 0.9, 0.018, 0.15, shade(0xcabd96, 0.9 + 0.2 * hash1(i * 7)), 'YZ', 0.3);
    if ([0, 1, 3, 4, 5].includes(i % 7)) slab(m, x + kw / 2, 0.738, 0.48, kw * 0.5, 0.03, 0.09, 0x17110f, 'xXYZ', 0.5);
  }
  // where the Tin Hand shot it
  for (const [x, y, r] of [[-0.42, 1.1, 0.03], [-0.2, 0.98, 0.024], [0.16, 1.12, 0.03], [0.44, 0.96, 0.026], [0.3, 0.4, 0.03]] as const) {
    face(m, Array.from({ length: 7 }, (_, k): V3 => [x + Math.cos((k / 7) * 6.283) * r * (0.8 + 0.5 * hash1(k * 5 + x * 90)), y + Math.sin((k / 7) * 6.283) * r * (0.8 + 0.5 * hash1(k * 11 + y * 70)), 0.372]), 0x120a08);
    for (let k = 0; k < 3; k++) {
      const a = hash1(k * 17 + x * 50) * 6.283;
      quad(m, [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.373], [x + Math.cos(a + 0.3) * r, y + Math.sin(a + 0.3) * r, 0.373], [x + Math.cos(a + 0.12) * r * 2.4, y + Math.sin(a + 0.12) * r * 2.4, 0.373], [x + Math.cos(a + 0.1) * r * 2.4, y + Math.sin(a + 0.1) * r * 2.4, 0.373], 0xa87a4a);
    }
  }
  oilLamp(m, 0.55, 1.345, 0.2, 0.9);
  books(m, -0.5, 1.345, 0.2, 2, 6);
}

/** A picture in a gilt frame on the wall behind it: mesas under an evening sky, by somebody who had looked. */
export function picture(m: MeshBuilder, x: number, y: number, w: number, h: number, seed: number): void {
  m.push().translate(x, y, 0);
  const z = 0.02;
  quad(m, [-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z], 0xa8683c, 0xb0744a, 0x4c4468, 0x5a4a70, 0.3);
  const n = 7;
  for (let l = 0; l < 2; l++) {
    const pts: V3[] = [[-w / 2, -h / 2, z + 0.002 + l * 0.002], [w / 2, -h / 2, z + 0.002 + l * 0.002]];
    for (let i = n; i >= 0; i--) {
      const q = hash1(seed * 31 + l * 17 + (i >> 1) * 5);
      pts.push([-w / 2 + (w * i) / n, -h / 2 + h * ((l ? 0.12 : 0.3) + q * (l ? 0.22 : 0.4)), z + 0.002 + l * 0.002]);
    }
    for (let i = 2; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const c = shade(l ? 0x5a2c1c : 0x8a4630, 0.8 + 0.5 * hash1(i * 3 + seed));
      quad(m, [b[0], -h / 2, b[2]], [a[0], -h / 2, a[2]], a, b, shade(c, 0.7), shade(c, 0.7), c, c, 0.3);
    }
  }
  const f = 0.055;
  for (const [cx, cy, sw, sh] of [[0, h / 2 + f / 2, w + f * 2, f], [0, -h / 2 - f / 2, w + f * 2, f], [-w / 2 - f / 2, 0, f, h], [w / 2 + f / 2, 0, f, h]] as const) slab(m, cx, cy, 0.022, sw, sh, 0.044, shade(BRASS, 0.86), 'xXyYZ', 0.6);
  m.pop();
}

// ------------------------------------------------------------------ heat, work

/** A pot-bellied stove on its tin plate, the pipe going straight up to `pipe`. */
export function stove(m: MeshBuilder, pipe: number, hot = true): void {
  const c = 0x3a3842;
  slab(m, 0, 0.012, 0.05, 0.95, 0.024, 1.05, 0x5a5450, 'xXYzZ', 0.4);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78;
    wire(m, [Math.sin(a) * 0.24, 0.02, Math.cos(a) * 0.24], [Math.sin(a) * 0.18, 0.26, Math.cos(a) * 0.18], 0.028, c, 0.4);
  }
  turned(m, [[0.2, 0.22], [0.25, 0.27], [0.25, 0.33], [0.22, 0.36], [0.3, 0.52], [0.31, 0.64], [0.24, 0.84], [0.19, 0.93], [0.25, 0.95], [0.25, 0.99]], 11, c, 0.45);
  // the door, its slots alight
  slab(m, 0, 0.58, 0.305, 0.24, 0.24, 0.05, shade(c, 1.2), 'xXyYZ', 0.45);
  for (let i = -1; i <= 1; i++) pane(m, i * 0.06 - 0.017, i * 0.06 + 0.017, 0.51, 0.65, 0.332, hot ? [3.4, 1.0, 0.16] : 0x120c0a, hot ? [2.2, 0.55, 0.1] : 0x120c0a);
  slab(m, 0.1, 0.58, 0.345, 0.02, 0.09, 0.03, BRASS, 'xXyYZ', 0.8);
  if (pipe > 1) {
    turned(m, [[0.085, 0.99], [0.075, 1.05], [0.075, pipe]], 9, 0x34302e, 0.4, false, 0);
    m.push().translate(0, 1.75, 0);
    turned(m, [[0.085, 0], [0.085, 0.04]], 9, 0x4a4440, 0.45, false, 0);
    m.pop();
    m.push().translate(0, pipe - 0.05, 0);
    turned(m, [[0.17, 0], [0.17, 0.05]], 9, 0x4a4440, 0.45);
    m.pop();
  }
}

/** A ledger lying open on a desk, its two pages rising to the fold, a day's entries down each. */
export function ledger(m: MeshBuilder, x: number, y: number, z: number, yaw = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  slab(m, 0, 0.006, 0, 0.6, 0.012, 0.38, 0x5a2620, 'xXYzZ', 0.2);
  const page: Col = 0xe4d8b8;
  for (const s of [-1, 1]) {
    // each page in two flats: up from the fold, and down to its edge
    const prof: [number, number][] = [[0.004, 0.024], [0.07, 0.046], [0.285, 0.022]];
    for (let i = 0; i < 2; i++) {
      const [a, ya] = prof[i]!;
      const [b, yb] = prof[i + 1]!;
      const lo = shade(page, i ? 1 : 0.8);
      if (s > 0) quad(m, [a, ya, 0.175], [b, yb, 0.175], [b, yb, -0.175], [a, ya, -0.175], lo, page, page, lo);
      else quad(m, [-b, yb, 0.175], [-a, ya, 0.175], [-a, ya, -0.175], [-b, yb, -0.175], page, lo, lo, page);
    }
    slab(m, s * 0.17, 0.017, 0, 0.23, 0.014, 0.35, shade(page, 0.8), s > 0 ? 'XzZ' : 'xzZ');
    for (let i = 0; i < 8; i++) {
      const zz = -0.13 + i * 0.034;
      const l = 0.1 + 0.07 * hash1(i * 7 + s * 3);
      const h = (u: number): number => 0.046 - ((u - 0.07) / 0.215) * 0.024 + 0.0015;
      const [p, q] = s > 0 ? [0.09, 0.09 + l] : [-0.09 - l, -0.09];
      quad(m, [p, h(Math.abs(p)), zz + 0.006], [q, h(Math.abs(q)), zz + 0.006], [q, h(Math.abs(q)), zz], [p, h(Math.abs(p)), zz], 0x5a4a44);
    }
  }
  m.pop();
}

/** A star to be pinned on, lying flat. */
export function star(m: MeshBuilder, x: number, y: number, z: number, r = 0.075): void {
  m.push().translate(x, y, z).rotate(0, 0.3, 0);
  for (let i = 0; i < 5; i++) {
    const p = (k: number, q: number, h: number): V3 => [Math.sin(k) * q, h, Math.cos(k) * q];
    const a = (i / 5) * Math.PI * 2;
    m.tri(m.vert(0, 0.02, 0, BRASS, 0.9), m.vert(...p(a - 0.628, r * 0.42, 0.006), shade(BRASS, 0.8), 0.9), m.vert(...p(a, r, 0.006), shade(BRASS, 1.3), 0.9));
    m.tri(m.vert(0, 0.02, 0, BRASS, 0.9), m.vert(...p(a, r, 0.006), shade(BRASS, 1.1), 0.9), m.vert(...p(a + 0.628, r * 0.42, 0.006), shade(BRASS, 0.7), 0.9));
    m.push().translate(...p(a, r, 0.008));
    turned(m, [[0.009, -0.006], [0.011, 0.002], [0.005, 0.008]], 6, shade(BRASS, 1.2), 0.9);
    m.pop();
  }
  m.pop();
}

/** A desk, its panelled face to +z, a bank of drawers either side of whoever sits at it. */
export function desk(m: MeshBuilder, w = 1.55, col: Col = 0x5a3420): void {
  const d = 0.76;
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0.765, 0, w, 0.045, d, shade(col, 1.2), 'xXyYzZ', 0.35);
  m.grainPop();
  // the face it turns to whoever comes in: three sunk panels between stiles, a plinth under them
  const zf = d / 2 - 0.05;
  const n = 3;
  const pw = (w - 0.1) / n;
  m.grainPush(1, 1, 0, 0);
  pane(m, -w / 2 + 0.05, w / 2 - 0.05, 0.1, 0.17, zf, shade(col, 0.8), shade(col, 0.9));
  pane(m, -w / 2 + 0.05, w / 2 - 0.05, 0.67, 0.745, zf, shade(col, 0.9), shade(col, 0.6));
  slab(m, 0, 0.06, zf, w - 0.06, 0.12, 0.05, shade(col, 0.74), 'xXYZ', 0.2);
  m.grainPop();
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + 0.05 + i * pw;
    const [a, b] = [i ? x - 0.035 : x, i < n ? x + 0.035 : x];
    pane(m, a, b, 0.17, 0.67, zf, shade(col, 0.92), shade(col, 0.96), 0.2);
    if (i < n) sunk(m, b, x + pw - (i < n - 1 ? 0.035 : 0), 0.17, 0.67, zf, col, 0.05);
  }
  slab(m, 0, 0.42, zf - 0.06, w - 0.12, 0.62, 0.02, shade(col, 0.6), 'z');
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.25);
    slab(m, x, 0.41, -0.02, 0.42, 0.66, d - 0.12, shade(col, 0.88), 'xXzZ', 0.2);
    slab(m, x, 0.05, -0.02, 0.44, 0.1, d - 0.1, shade(col, 0.66), 'xXzZ');
    for (let i = 0; i < 3; i++) {
      const y = 0.2 + i * 0.2;
      slab(m, x, y + 0.02, -d / 2 + 0.03, 0.37, 0.17, 0.02, shade(col, 1.02), 'xXyYz', 0.3);
      slab(m, x, y + 0.03, -d / 2 + 0.01, 0.08, 0.02, 0.02, BRASS, 'xXyYz', 0.8);
    }
  }
}

/** The top of a counter of the usual height. */
export const COUNTER_TOP = 1.0225;

/** A plain shop counter `len` long, its face to +z. */
export function counter(m: MeshBuilder, len: number, col: Col = WOOD.tan, seed = 1, h = 0.98): void {
  const n = Math.round(len / 0.24);
  slab(m, 0, h / 2, -0.29, len, h, 0.58, shade(col, 0.66), 'xXz');
  m.grainPush(1, 0, 1, 0);
  for (let i = 0; i < n; i++) {
    const a = -len / 2 + (len * i) / n;
    const k = 0.76 + 0.28 * hash1(seed * 41 + i * 3);
    pane(m, a + 0.004, a + len / n - 0.004, 0.08, h - 0.04, 0.004, shade(col, k * 0.72), shade(col, k));
  }
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  pane(m, -len / 2, len / 2, 0, h, 0, shade(col, 0.25));
  slab(m, 0, 0.05, 0.02, len + 0.04, 0.1, 0.05, shade(col, 0.6), 'xXYZ');
  slab(m, 0, h - 0.06, 0.015, len + 0.02, 0.09, 0.04, shade(col, 0.94), 'xXyZ');
  slab(m, 0, h + 0.02, -0.27, len + 0.14, 0.045, 0.72, shade(col, 1.24), 'xXyYzZ', 0.3);
  m.grainPop();
}

export type Goods = 'tins' | 'boxes' | 'jars' | 'bottles' | 'cloth' | 'ammo' | 'books' | 'sacks';

/** A row of goods along x from a to b on a shelf at y, the front of the shelf at z. */
export function goods(m: MeshBuilder, a: number, b: number, y: number, z: number, kind: Goods, seed: number, head = 0.36): void {
  const r = new Rng(seed * 613 + 11);
  let x = a + 0.03;
  while (x < b - 0.08) {
    const gap = r.next();
    if (kind === 'tins') {
      const s = 0.05 + 0.02 * r.next();
      const c = [0x8a2c1c, 0x2f5a4a, 0xb08a3a, 0x3a4a6a, 0xa89a78][Math.floor(r.next() * 4.99)]!;
      const h = 0.1 + 0.05 * r.next();
      const up = r.next() < 0.45 && h * 2 < head ? 2 : 1;
      for (let i = 0; i < up; i++) {
        m.push().translate(x + s, y + i * h, z - 0.09 + (r.next() - 0.5) * 0.03);
        turned(m, [[s, 0, 0x8a8680], [s, 0.012, c], [s, h - 0.012, c], [s, h, 0x9a968e]], 8, c, 0.4, false, 1);
        m.pop();
      }
      x += s * 2 + 0.012 + (gap < 0.12 ? 0.16 : 0);
    } else if (kind === 'jars') {
      const s = 0.055 + 0.02 * r.next();
      const c = [0x8a4a1c, 0x6a2030, 0x9a8a4a, 0x40603a, 0xb09a70][Math.floor(r.next() * 4.99)]!;
      const h = 0.16 + 0.07 * r.next();
      m.push().translate(x + s, y, z - 0.1);
      turned(m, [[s * 0.94, 0, c], [s, h * 0.6, shade(c, 1.2)], [s, h * 0.78, 0x6a7672], [s * 0.72, h * 0.88, 0x76827c], [s * 0.76, h * 0.9, BRASS], [s * 0.76, h, BRASS]], 8, c, 0.7, false, 1);
      m.pop();
      x += s * 2 + 0.02;
    } else if (kind === 'bottles') {
      bottle(m, x + 0.05, y, z - 0.1, Math.floor(r.next() * 999), 1);
      x += 0.1 + 0.05 * gap;
    } else if (kind === 'cloth') {
      // bolts, laid flat, their ends to the room
      const c = [0x7a2a24, 0x2f4a5a, 0x5a6a3a, 0xb09a6a, 0x5a3a5a, 0x9a5a2a][Math.floor(r.next() * 5.99)]!;
      const w = 0.17 + 0.05 * r.next();
      const n = Math.max(1, Math.floor((head - 0.03) / 0.085));
      for (let i = 0; i < n; i++) {
        const ci = i === 0 ? c : [0x7a2a24, 0x2f4a5a, 0x5a6a3a, 0xb09a6a, 0x5a3a5a, 0x9a5a2a][Math.floor(r.next() * 5.99)]!;
        slab(m, x + w / 2, y + 0.042 + i * 0.084, z - 0.17, w * (0.9 + 0.1 * r.next()), 0.076, 0.3, ci, 'xXYZ');
        pane(m, x + w / 2 - 0.05, x + w / 2 + 0.05, y + 0.032 + i * 0.084, y + 0.052 + i * 0.084, z - 0.019, shade(PAPER, 0.7));
      }
      x += w + 0.015;
    } else if (kind === 'books') {
      const w = 0.03 + 0.025 * r.next();
      const h = 0.2 + 0.07 * r.next();
      const c = [0x5a2018, 0x24382e, 0x2c3040, 0x6a4a20, 0x3a2418][Math.floor(r.next() * 4.99)]!;
      slab(m, x + w / 2, y + h / 2, z - 0.1, w, h, 0.17, c, 'xXYZ', 0.2);
      pane(m, x + 0.004, x + w - 0.004, y + h * 0.72, y + h * 0.8, z - 0.014, shade(BRASS, 0.8), shade(BRASS, 0.8), 0.5);
      x += w + 0.002 + (gap < 0.08 ? 0.12 : 0);
    } else if (kind === 'sacks') {
      sack(m, x + 0.17, y, z - 0.18, Math.floor(r.next() * 999), 0.62);
      x += 0.36;
    } else {
      // boxes: soap, matches, boots; or cartridges, small and square with a printed end
      const small = kind === 'ammo';
      const w = small ? 0.085 + 0.02 * r.next() : 0.16 + 0.12 * r.next();
      const h = small ? 0.05 : 0.09 + 0.07 * r.next();
      const n = Math.max(1, Math.floor(1 + r.next() * Math.min(small ? 4 : 2, (head - 0.04) / h - 0.4)));
      const c = small ? [0x8a3a20, 0x3a5a4a, 0xa88a4a][Math.floor(r.next() * 2.99)]! : [0xa08a60, 0x7a3a28, 0x5a6a70, 0x8a7040][Math.floor(r.next() * 3.99)]!;
      for (let i = 0; i < n; i++) {
        const j = (r.next() - 0.5) * 0.014;
        slab(m, x + w / 2 + j, y + h * (i + 0.5), z - 0.11, w, h - 0.004, 0.2, shade(c, 0.86 + 0.26 * r.next()), 'xXYZ');
        pane(m, x + w * 0.2 + j, x + w * 0.8 + j, y + h * (i + 0.25), y + h * (i + 0.7), z - 0.0085, shade(PAPER, 0.86));
      }
      x += w + 0.014 + (gap < 0.12 ? 0.1 : 0);
    }
  }
}

/** Shelves against a wall, `w` wide and `h` high, a kind of goods to a row from the bottom up. */
export function shelves(m: MeshBuilder, w: number, h: number, rows: readonly (Goods | null)[], col: Col = WOOD.tan, seed = 1, from = 0.1): void {
  const d = 0.36;
  const n = rows.length;
  const step = (h - from) / n;
  pane(m, -w / 2, w / 2, 0, h, 0.012, shade(col, 0.4), shade(col, 0.5));
  const bays = Math.max(1, Math.round(w / 1.3));
  m.grainPush(1, 0, 1, 0);
  for (let i = 0; i <= bays; i++) slab(m, -w / 2 + (w * i) / bays, h / 2, d / 2, 0.045, h, d, shade(col, 0.88), 'xXZ');
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i <= n; i++) slab(m, 0, from + i * step - 0.017, d / 2, w, 0.034, d + (i === n ? 0.08 : 0.01), shade(col, i === n ? 1.12 : 1), 'xXyYZ');
  slab(m, 0, from / 2, d - 0.02, w, from, 0.03, shade(col, 0.7), 'Z');
  m.grainPop();
  rows.forEach((k, i) => {
    if (k) for (let b = 0; b < bays; b++) goods(m, -w / 2 + (w * b) / bays + 0.03, -w / 2 + (w * (b + 1)) / bays - 0.03, from + i * step, d - 0.02, k, seed * 29 + i * 7 + b * 3, step - 0.05);
  });
}

/** A lever rifle lying along x, its muzzle to +x, `l` long, its face to +z. */
export function rifle(m: MeshBuilder, x: number, y: number, z: number, l = 1.1, seed = 0): void {
  m.push().translate(x, y, z);
  const s = l / 1.1;
  m.scale(s);
  const w = shade(0x5a2e18, 0.86 + 0.4 * hash1(seed * 3 + 1));
  // the stock, falling to its butt
  const pts: V3[] = [[-0.55, -0.12, 0.02], [-0.53, 0.0, 0.02], [-0.24, 0.02, 0.02], [-0.2, -0.045, 0.02], [-0.3, -0.05, 0.02]];
  face(m, pts.slice().reverse(), w);
  quad(m, [-0.53, 0, -0.01], [-0.53, 0, 0.02], [-0.24, 0.02, 0.02], [-0.24, 0.02, -0.01], shade(w, 1.2));
  quad(m, [-0.55, -0.12, 0.02], [-0.55, -0.12, -0.01], [-0.3, -0.05, -0.01], [-0.3, -0.05, 0.02], shade(w, 0.6));
  slab(m, -0.12, -0.01, 0.005, 0.22, 0.075, 0.04, hash1(seed * 7) > 0.55 ? BRASS : 0x3a3a40, 'xXyYZ', 0.7);
  slab(m, 0.13, -0.022, 0.005, 0.28, 0.045, 0.04, w, 'XyYZ');
  m.rod([-0.02, 0.014, 0.005], [0.55, 0.014, 0.005], 0.012, 0.011, 6, 0x2c2c32, 0.7);
  m.rod([0.26, -0.016, 0.005], [0.5, -0.016, 0.005], 0.009, 0.009, 5, 0x2c2c32, 0.7);
  // the lever
  wire(m, [-0.06, -0.05, 0.005], [-0.1, -0.1, 0.005], 0.007, 0x3a3a40, 0.7);
  wire(m, [-0.1, -0.1, 0.005], [-0.22, -0.09, 0.005], 0.007, 0x3a3a40, 0.7);
  wire(m, [-0.22, -0.09, 0.005], [-0.23, -0.045, 0.005], 0.007, 0x3a3a40, 0.7);
  m.pop();
}

/** Rifles in a rack against the wall: `n` stood on their butts, a notched rail across them. */
export function gunRack(m: MeshBuilder, n: number, col: Col = WOOD.dark, seed = 1): void {
  const w = n * 0.15 + 0.16;
  slab(m, 0, 0.72, 0.012, w, 1.44, 0.024, shade(col, 0.9), 'xXyYZ');
  slab(m, 0, 0.08, 0.1, w, 0.08, 0.2, shade(col, 1.2), 'xXyYZ');
  slab(m, 0, 1.02, 0.06, w, 0.07, 0.09, shade(col, 1.2), 'xXyYZ');
  for (let i = 0; i < n; i++) {
    if (hash1(seed * 23 + i) < 0.14) continue;
    m.push().translate(-w / 2 + 0.155 + i * 0.15, 0.68, 0.12).rotate(-0.05, 0, Math.PI / 2);
    rifle(m, 0, 0, 0, 1.1, seed * 5 + i);
    m.pop();
  }
}

/** Iron bars along x between two ends, floor to `h`, flat straps across them. */
export function bars(m: MeshBuilder, a: number, b: number, h: number, straps: readonly number[] = [0.09, h * 0.42, h * 0.8], pitch = 0.15): void {
  const n = Math.max(1, Math.round((b - a) / pitch));
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const r = i === 0 || i === n ? 0.026 : 0.017;
    m.rod([x, 0, 0], [x, h, 0], r, r, 6, 0x4c4a56, 0.5);
  }
  for (const y of straps) slab(m, (a + b) / 2, y, 0, b - a, 0.06, 0.04, 0x56535f, 'yYzZ', 0.45);
}

/** A cot: an iron frame, a straw tick in ticking, a grey blanket thrown back. */
export function cot(m: MeshBuilder, bed?: () => void): void {
  for (const x of [-0.92, 0.92]) for (const z of [-0.34, 0.34]) wire(m, [x, 0, z], [x, x < 0 ? 0.82 : 0.6, z], 0.016, 0x34302e, 0.4);
  for (const [x, y] of [[-0.92, 0.8], [-0.92, 0.6], [0.92, 0.58]] as const) wire(m, [x, y, -0.34], [x, y, 0.34], 0.014, 0x34302e, 0.4);
  slab(m, 0, 0.36, 0, 1.84, 0.05, 0.7, 0x3a3432, 'xXyzZ', 0.3);
  if (bed) {
    m.push().translate(0, 0.385, 0);
    bed();
    m.pop();
    return;
  }
  for (let i = 0; i < 9; i++) {
    const z0 = -0.34 + (i * 0.68) / 9;
    quad(m, [-0.9, 0.5, z0 + 0.0756], [0.9, 0.49, z0 + 0.0756], [0.9, 0.49, z0], [-0.9, 0.5, z0], i % 2 ? 0x5a6478 : 0xb0a68c);
  }
  slab(m, 0, 0.44, 0, 1.8, 0.11, 0.68, 0x9a9078, 'xXzZ');
  slab(m, 0.42, 0.51, 0, 0.92, 0.05, 0.74, 0x5a5854, 'xXyYzZ');
  slab(m, -0.02, 0.53, 0.02, 0.12, 0.07, 0.75, 0x6a2a24, 'xXYzZ');
  slab(m, -0.7, 0.545, 0, 0.32, 0.09, 0.5, 0xa89e84, 'xXyYzZ');
}

/** An iron safe on four feet, a brass wheel on its door and a rivet at every corner of it. */
export function safe(m: MeshBuilder, w = 0.7, h = 0.95): void {
  const c: Col = 0x3c4250;
  slab(m, 0, h / 2 + 0.08, 0, w, h, 0.62, c, 'xXyYzZ', 0.4);
  slab(m, 0, h + 0.09, 0, w + 0.05, 0.05, 0.67, shade(c, 1.2), 'xXyYzZ', 0.45);
  for (const x of [-1, 1]) for (const z of [-1, 1]) slab(m, x * (w / 2 - 0.09), 0.04, z * 0.24, 0.13, 0.08, 0.13, shade(c, 0.6), 'xXzZ', 0.4);
  slab(m, 0, h / 2 + 0.06, 0.32, w - 0.12, h - 0.14, 0.035, shade(c, 1.2), 'xXyYZ', 0.5);
  slab(m, 0, h / 2 + 0.06, 0.339, w - 0.24, h - 0.26, 0.012, shade(c, 0.86), 'xXyYZ', 0.5);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) turnedAt(m, sx * (w / 2 - 0.1), h / 2 + 0.06 + sy * (h / 2 - 0.12), 0.337, [[0.018, 0], [0.01, 0.014]], 7, shade(c, 1.5), 0.6);
  // the wheel, its spokes and its knobs
  m.push().translate(0.02, h * 0.56, 0.4);
  const R = 0.105;
  for (let i = 0; i < 12; i++) {
    const p = (k: number): V3 => [Math.sin((k / 12) * Math.PI * 2) * R, Math.cos((k / 12) * Math.PI * 2) * R, 0];
    wire(m, p(i), p(i + 1), 0.013, BRASS, 0.85);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    wire(m, [0, 0, 0], [Math.sin(a) * R * 1.3, Math.cos(a) * R * 1.3, 0], 0.01, BRASS, 0.85);
    turnedAt(m, Math.sin(a) * R * 1.32, Math.cos(a) * R * 1.32, -0.014, [[0.012, 0], [0.018, 0.014], [0.01, 0.028]], 7, shade(BRASS, 1.15), 0.85);
  }
  turnedAt(m, 0, 0, -0.07, [[0.03, 0], [0.028, 0.06], [0.034, 0.075], [0.02, 0.09]], 9, BRASS, 0.85);
  m.pop();
  turnedAt(m, 0.02, h * 0.82, 0.345, [[0.045, 0], [0.04, 0.02], [0.02, 0.03]], 10, BRASS, 0.8);
  for (const y of [0.24, h - 0.1]) slab(m, -w / 2 + 0.05, y, 0.335, 0.05, 0.13, 0.05, shade(c, 1.4), 'xXyYZ', 0.5);
}

/** A clock on the wall, eight-sided, its pendulum in the box under it. */
export function clock(m: MeshBuilder, x: number, y: number, hour = 6.6): void {
  m.push().translate(x, y, 0);
  slab(m, 0, -0.24, 0.05, 0.24, 0.3, 0.1, 0x4a2616, 'xXyZ', 0.35);
  pane(m, -0.08, 0.08, -0.35, -0.16, 0.103, 0x1a1210, 0x2a1c16, 0.7);
  wire(m, [0, -0.13, 0.106], [0.025, -0.28, 0.106], 0.004, BRASS, 0.8);
  turnedAt(m, 0.027, -0.29, 0.104, [[0.026, 0], [0.02, 0.01]], 8, BRASS, 0.85);
  turnedAt(m, 0, 0, 0, [[0.2, 0], [0.2, 0.07], [0.16, 0.1]], 8, 0x5a3020, 0.35);
  turnedAt(m, 0, 0, 0.098, [[0.145, 0], [0.145, 0.004]], 14, 0xd8ccac, 0.4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    m.push().translate(Math.sin(a) * 0.122, Math.cos(a) * 0.122, 0.104).rotate(0, 0, -a);
    pane(m, -0.004, 0.004, -0.012, 0.012, 0, 0x1a1412);
    m.pop();
  }
  for (const [a, l, w] of [[(hour / 12) * Math.PI * 2, 0.07, 0.007], [(hour % 1) * Math.PI * 2, 0.108, 0.005]] as const) {
    m.push().rotate(0, 0, -a);
    pane(m, -w, w, -0.015, l, 0.106, 0x16110f);
    m.pop();
  }
  m.pop();
}

/** A surveyor's map of the mesa on the wall, drawn as the country looks: step after step of red cliff, and the river finding its way down through them. */
export function wallMap(m: MeshBuilder, x: number, y: number, w = 1.2, h = 0.85): void {
  m.push().translate(x, y, 0.014);
  slab(m, 0, 0, 0, w + 0.07, h + 0.07, 0.024, 0x6a3c24, 'xXyYZ', 0.2);
  pane(m, -w / 2, w / 2, -h / 2, h / 2, 0.013, 0xdcb478, 0xe6c48c);
  // the benches of the canyon, the far one first; each has its level top and its cliff in two tones
  const line = (pts: readonly (readonly [number, number])[], r: number, col: Col, z: number): void => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[i + 1]!;
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (-(by - ay) / l) * r;
      const ny = ((bx - ax) / l) * r;
      quad(m, [(ax - nx) * w, (ay - ny) * h, z], [(bx - nx) * w, (by - ny) * h, z], [(bx + nx) * w, (by + ny) * h, z], [(ax + nx) * w, (ay + ny) * h, z], col);
    }
  };
  const river: [number, number][] = [[0.2, 0.2], [0.23, 0.15], [0.22, 0.1], [0.16, 0.05], [0.14, 0], [0.18, -0.06], [0.19, -0.12], [0.13, -0.18], [0.08, -0.23], [0.1, -0.3], [0.09, -0.36], [0.02, -0.42], [0.0, -0.5]];
  const riverAt = (v: number): number => {
    for (let i = 0; i < river.length - 1; i++) {
      const [ax, ay] = river[i]!;
      const [bx, by] = river[i + 1]!;
      if (v <= ay && v >= by) return ax + ((bx - ax) * (ay - v)) / (ay - by);
    }
    return v > 0 ? 0.2 : 0.05;
  };
  const tops: Col[] = [0xe0a868, 0xd89858, 0xcc8648, 0xc47a44, 0xb86c3c];
  let z = 0.0145;
  for (let l = 0; l < 5; l++) {
    // the rim of a bench right across the sheet: level for a stretch, a step down, level again, and
    // falling away where the river has cut it
    const v0 = 0.36 - l * 0.165;
    const n = 14;
    const rim = Array.from({ length: n + 1 }, (_, i): [number, number, number] => {
      const u = i / n - 0.5 + (i && i < n ? 0.03 * (hash1(l * 53 + i * 3) - 0.5) : 0);
      const cut = Math.exp(-(((u - riverAt(v0 - 0.1)) / (0.09 + 0.012 * l)) ** 2));
      const step = hash1(l * 41 + Math.floor((i + (l % 2)) / 2) * 7);
      return [u, v0 + 0.1 * (step - 0.5) - 0.16 * cut, 0.035 + 0.05 * hash1(i * 11 + l * 5) + 0.05 * cut];
    });
    const c = tops[l]!;
    for (let i = 0; i < n; i++) {
      const [au, av, ac] = rim[i]!;
      const [bu, bv, bc] = rim[i + 1]!;
      const lo = (v: number): number => Math.max(-0.5, v) * h;
      const P = (u: number, v: number, dz: number): V3 => [u * w, lo(v), z + dz];
      quad(m, P(au, -0.5, 0), P(bu, -0.5, 0), P(bu, bv, 0), P(au, av, 0), shade(c, 0.9), shade(c, 0.9), shade(c, 1.04), shade(c, 1.04));
      // its cliff, darker where it turns from the light
      const k = bv < av ? 0.5 : 0.68;
      quad(m, P(au, av - ac, 0.0005), P(bu, bv - bc, 0.0005), P(bu, bv - 0.008, 0.0005), P(au, av - 0.008, 0.0005), shade(c, k * 0.86), shade(c, k * 0.86), shade(c, k), shade(c, k));
    }
    z += 0.0012;
  }
  // the river, wider as it comes nearer
  for (let i = 0; i < river.length - 1; i++) {
    line([river[i]!, river[i + 1]!], 0.02 + 0.002 * i, 0x8a5030, z);
    line([river[i]!, river[i + 1]!], 0.008 + 0.0022 * i, 0x6a8a98, z + 0.0008);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) turnedAt(m, sx * (w / 2 - 0.025), sy * (h / 2 - 0.025), 0.014, [[0.026, 0], [0.024, 0.01], [0.01, 0.018]], 8, BRASS, 0.85);
  m.pop();
}

/** Pegs along a board, with what was hung on them. */
export function pegs(m: MeshBuilder, x: number, y: number, n: number, seed: number): void {
  m.push().translate(x, y, 0);
  const w = n * 0.24;
  slab(m, 0, 0, 0.012, w, 0.1, 0.024, WOOD.dark, 'xXyYZ');
  for (let i = 0; i < n; i++) {
    const px = -w / 2 + 0.12 + i * 0.24;
    wire(m, [px, 0, 0.02], [px, 0.03, 0.11], 0.012, WOOD.raw);
    const k = hash1(seed * 13 + i * 5);
    if (k < 0.4) {
      m.push().translate(px, -0.02, 0.1).rotate(1.2, 0, (k - 0.2) * 0.8);
      hat(m, [0x6a4a30, 0x2a2422, 0x8a7450][i % 3]!, k);
      m.pop();
    } else if (k < 0.8) {
      m.push().translate(px, 0, 0);
      coat(m, [0x5a4632, 0x34343c, 0x6a3020][i % 3]!, k * 9);
      m.pop();
    }
  }
  m.pop();
}

/** A ring of keys on a hook. */
export function keyRing(m: MeshBuilder, x: number, y: number): void {
  m.push().translate(x, y, 0.03);
  wire(m, [0, 0.03, -0.03], [0, 0.03, 0.03], 0.008, IRON_DARK, 0.4);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283;
    const b = ((i + 1) / n) * 6.283;
    wire(m, [Math.sin(a) * 0.07, -0.04 + Math.cos(a) * 0.07, 0.02], [Math.sin(b) * 0.07, -0.04 + Math.cos(b) * 0.07, 0.02], 0.006, IRON_DARK, 0.6);
  }
  for (const [a, l] of [[-0.3, 0.13], [0.05, 0.15], [0.36, 0.12]] as const) {
    m.push().translate(Math.sin(a) * 0.07, -0.04 - Math.cos(a) * 0.07, 0.024).rotate(0, 0, a * 0.5);
    wire(m, [0, 0, 0], [0, -l, 0], 0.007, BRASS, 0.7);
    slab(m, 0.016, -l + 0.018, 0, 0.028, 0.03, 0.007, BRASS, 'xXyYzZ', 0.7);
    m.pop();
  }
  m.pop();
}

// ------------------------------------------------------------------ the wire

/** The key and the sounder on their board, a pad beside them. */
export function telegraphSet(m: MeshBuilder, x: number, y: number, z: number): void {
  m.push().translate(x, y, z);
  slab(m, 0, 0.012, 0, 0.5, 0.024, 0.2, 0x4a2616, 'xXyYzZ', 0.35);
  // the key: a lever on a post, a knob at its near end
  slab(m, -0.12, 0.034, 0, 0.07, 0.02, 0.15, BRASS, 'xXyYzZ', 0.85);
  wire(m, [-0.12, 0.07, -0.08], [-0.12, 0.062, 0.1], 0.008, BRASS, 0.85);
  slab(m, -0.12, 0.055, -0.01, 0.05, 0.04, 0.02, BRASS, 'xXyYzZ', 0.85);
  turnedAtY(m, -0.12, 0.062, 0.1, [[0.012, 0], [0.024, 0.012], [0.02, 0.022]], 0x16110f);
  // the sounder: two coils and an armature over them
  for (const dz of [-0.035, 0.035]) turnedAtY(m, 0.1, 0.024, dz, [[0.024, 0], [0.024, 0.07]], 0x2a5a44);
  slab(m, 0.1, 0.104, 0, 0.03, 0.012, 0.12, BRASS, 'xXyYzZ', 0.85);
  for (const dx of [-0.05, 0.05]) wire(m, [0.1 + dx, 0.02, 0], [0.1 + dx, 0.13, 0], 0.007, BRASS, 0.85);
  wire(m, [0.05, 0.13, 0], [0.15, 0.13, 0], 0.008, BRASS, 0.85);
  m.pop();
  papers(m, x + 0.42, y, z + 0.02, 3, 17, 0.15, 0.22);
}

/** Wet cells in glass jars along a shelf, wired one to the next. */
export function batteries(m: MeshBuilder, a: number, b: number, y: number, z: number): void {
  const n = Math.max(2, Math.round((b - a) / 0.22));
  for (let i = 0; i < n; i++) {
    const x = a + ((b - a) * (i + 0.5)) / n;
    m.push().translate(x, y, z);
    turned(m, [[0.074, 0, 0x2c6a7a], [0.076, 0.1, 0x3a8a96], [0.076, 0.15, 0x7a948e], [0.072, 0.2, 0x8aa098]], 9, 0x4a7a80, 0.85, false, 1);
    turned(m, [[0.02, 0.2, 0x8a4a24], [0.02, 0.26, 0xa85a2c]], 6, 0x8a4a24, 0.6);
    m.pop();
    if (i < n - 1) {
      const x1 = x + (b - a) / n;
      wire(m, [x, y + 0.25, z], [(x + x1) / 2, y + 0.3, z], 0.005, 0x2a5a44, 0.3);
      wire(m, [(x + x1) / 2, y + 0.3, z], [x1, y + 0.25, z], 0.005, 0x2a5a44, 0.3);
    }
  }
}

/** Pigeonholes full of flimsies, `cols` by `rows`, against the wall. */
export function pigeonholes(m: MeshBuilder, x: number, y: number, cols: number, rows: number, seed: number): void {
  m.push().translate(x, y, 0);
  const s = 0.17;
  const h = 0.13;
  const w = cols * s;
  const H = rows * h;
  const c = 0x6a4226;
  pane(m, -w / 2, w / 2, 0, H, 0.01, shade(c, 0.3));
  for (let i = 0; i <= cols; i++) slab(m, -w / 2 + i * s, H / 2, 0.11, 0.014, H, 0.2, shade(c, 0.9), 'xXZ');
  for (let j = 0; j <= rows; j++) slab(m, 0, j * h, 0.11, w + 0.03, 0.014, 0.21, shade(c, 1.08), 'xXyYZ');
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = hash1(seed * 71 + i * 13 + j * 29);
      if (k < 0.25) continue;
      slab(m, -w / 2 + (i + 0.5) * s, j * h + 0.012 + 0.02 * k, 0.1, s * 0.72, 0.012 + 0.035 * k, 0.16, shade(PAPER, 0.74 + 0.3 * k), 'xXYZ');
    }
  m.pop();
}

/** A shop's scales: a brass beam, two pans, their chains. */
export function scales(m: MeshBuilder, x: number, y: number, z: number): void {
  m.push().translate(x, y, z);
  slab(m, 0, 0.025, 0, 0.36, 0.05, 0.16, MAHOGANY, 'xXyYzZ', 0.4);
  m.push().translate(0, 0.05, 0);
  turned(m, [[0.04, 0], [0.018, 0.03], [0.014, 0.3], [0.024, 0.34], [0.006, 0.38]], 7, BRASS, 0.85);
  m.pop();
  wire(m, [-0.21, 0.35, 0], [0.21, 0.37, 0], 0.008, BRASS, 0.85);
  for (const s of [-1, 1]) {
    const py = 0.13 + (s > 0 ? 0.02 : 0);
    m.push().translate(s * 0.21, py, 0);
    turned(m, [[0.03, 0], [0.085, 0.02], [0.09, 0.03]], 10, BRASS, 0.85, false, 3);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * 6.283;
      wire(m, [Math.sin(a) * 0.085, 0.03, Math.cos(a) * 0.085], [0, 0.23, 0], 0.003, BRASS, 0.8);
    }
    m.pop();
  }
  m.pop();
}

// ------------------------------------------------------------------ work in the open

/**
 * A cast-iron pump on a plank stand, its spout toward -z over a trough. The
 * handle is not here: it moves, so whoever pumps brings it (chars/townWork.ts
 * `pump`), hinged in the fork at the head.
 */
export const PUMP_HINGE = 1.21;
export function handPump(m: MeshBuilder): void {
  const c: Col = 0x3a4642;
  slab(m, 0, 0.06, 0, 0.5, 0.12, 0.5, WOOD.dark, 'xXYzZ');
  turned(m, [[0.13, 0.12], [0.13, 0.15], [0.07, 0.18], [0.062, 0.7], [0.085, 0.72], [0.085, 0.98], [0.1, 1.0], [0.1, 1.03], [0.04, 1.08]], 9, c, 0.4, false, 2);
  // the spout: out, and down at its end
  wire(m, [0, 0.84, -0.06], [0, 0.86, -0.3], 0.034, c, 0.4);
  wire(m, [0, 0.87, -0.3], [0, 0.76, -0.37], 0.036, shade(c, 0.9), 0.4);
  // the fork the handle is hinged in, its pin, and the rod down into the barrel
  for (const s of [-1, 1]) baulk(m, [s * 0.05, 1.0, 0], [s * 0.05, PUMP_HINGE + 0.035, 0], 0.022, 0.06, c, { caps: 2, seed: 2 });
  m.rod([-0.075, PUMP_HINGE, 0], [0.075, PUMP_HINGE, 0], 0.014, 0.014, 6, 0x8a8c88, 0.6);
  wire(m, [0, PUMP_HINGE, 0], [0, 1.04, 0], 0.011, 0x8a8c88, 0.6);
}

/** A sawhorse, its bar along z, `h` to the top. */
function trestle(m: MeshBuilder, x: number, h: number, seed: number): void {
  const c = WOOD.raw;
  baulk(m, [x, h - 0.05, -0.34], [x, h - 0.05, 0.34], 0.09, 0.1, c, { caps: 3, seed });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) baulk(m, [x + sx * 0.2, 0, sz * 0.33], [x + sx * 0.035, h - 0.06, sz * 0.24], 0.06, 0.05, shade(c, 0.86), { caps: 0, seed: seed + sx + sz });
  for (const sz of [-1, 1]) baulk(m, [x - 0.13, h * 0.42, sz * 0.29], [x + 0.13, h * 0.42, sz * 0.29], 0.05, 0.025, shade(c, 0.74), { caps: 3, seed });
}

/** The tops of the joiner's board on its trestles, and of the one on his bench. */
export const SAW_TOP = 0.92;
export const JOINER_TOP = 0.955;
/** Along the board from the middle of its trestles: the cut he is at. */
export const SAW_CUT = 0.54;

/** A board on two trestles, half sawn through where it runs out past them, its dust and its off-cuts under it. */
export function sawBench(m: MeshBuilder): void {
  trestle(m, -0.8, SAW_TOP - 0.04, 3);
  trestle(m, 0.2, SAW_TOP - 0.04, 8);
  m.grainPush(1, 1, 0, 0);
  slab(m, (SAW_CUT - 1.24) / 2, SAW_TOP - 0.02, 0.04, SAW_CUT + 1.22, 0.04, 0.3, 0xb48a5a, 'xXyYzZ', 0.1);
  slab(m, SAW_CUT + 0.23, SAW_TOP - 0.02, 0.04, 0.44, 0.04, 0.3, 0xb08656, 'xXyYzZ', 0.1);
  slab(m, SAW_CUT, SAW_TOP - 0.02, -0.03, 0.03, 0.036, 0.15, 0x8a6238, 'yYz');
  slab(m, 0.1, 0.02, 0.5, 0.42, 0.035, 0.28, 0xa87e50, 'xXYzZ', 0.1);
  slab(m, 0.62, 0.02, -0.42, 0.24, 0.035, 0.3, 0xb48a5a, 'xXYzZ', 0.1);
  m.grainPop();
  // its dust, blown a little one way
  for (const [x, z, r] of [[SAW_CUT, 0.1, 0.17], [SAW_CUT + 0.13, 0.24, 0.11], [SAW_CUT - 0.1, 0.02, 0.09]] as const) m.cyl(x, 0, 0.03, z, r, r * 0.3, 9, 0xa8744a, 0);
}

/** The joiner's bench: a thick top, a vice at one end, a coffin's side on it half nailed, tools behind. Whoever works stands at +z. */
export function joinerBench(m: MeshBuilder): void {
  const c = WOOD.raw;
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0.88, 0, 1.9, 0.08, 0.62, shade(c, 1.1), 'xXyYzZ', 0.1);
  slab(m, 0, 0.3, 0, 1.6, 0.04, 0.44, shade(c, 0.74), 'xXyYzZ');
  m.grainPop();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) baulk(m, [sx * 0.82, 0, sz * 0.23], [sx * 0.8, 0.84, sz * 0.23], 0.1, 0.1, shade(c, 0.86), { caps: 0, seed: sx * 2 + sz });
  // the vice
  slab(m, -0.7, 0.78, 0.35, 0.3, 0.24, 0.06, shade(c, 0.7), 'xXyYzZ');
  wire(m, [-0.7, 0.76, 0.36], [-0.7, 0.76, 0.5], 0.018, IRON_DARK, 0.4);
  wire(m, [-0.82, 0.76, 0.49], [-0.58, 0.76, 0.49], 0.01, WOOD.tan, 0.2);
  // boards for a long box, two nailed and one lying ready
  m.grainPush(1, 1, 0, 0);
  slab(m, 0.12, JOINER_TOP - 0.0175, 0.02, 1.35, 0.035, 0.36, 0xb48a5a, 'xXYzZ', 0.1);
  slab(m, 0.12, JOINER_TOP + 0.1, -0.145, 1.35, 0.2, 0.03, 0xaa8050, 'xXYzZ', 0.1);
  slab(m, 0.1, 0.36, 0, 1.4, 0.07, 0.3, 0xa87e50, 'xXYzZ');
  m.grainPop();
  turned2(m, 0.86, 0.92, 0.1, [[0.05, 0], [0.055, 0.09], [0.045, 0.1]], 0x6a7078);
}

function turned2(m: MeshBuilder, x: number, y: number, z: number, rings: [number, number][], col: Col): void {
  m.push().translate(x, y, z);
  turned(m, rings, 8, col, 0.4, false, 2);
  m.pop();
}
