// The three houses that are held for debt when the story starts: Mesa House, the Cattlemens Bank and the
// Assay Office, as they are inside at each of the four stages of the town (street-stages.ts `lived`): sheeted
// and dusty; being put right; at work; packed. The plan of a room is the same at every stage, so whoever knows it
// once finds their way; what stands about in it is not. The walls round them, and the light, are rooms.ts.
//
// The frame is the building's: the front wall along x at z = 0, the room running back along -z, y from the ground.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { baulk, pane, quad, slab, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD, crate } from '../props/town.ts';
import { BRASS, COUNTER_TOP, balustrade, books, bottle, chair, clock, coffeePot, cot, counter, desk, goods, hat, keyRing, ledger, mug, oilLamp, papers, pegs, picture, pigeonholes, plates, put, roundTable, sack, scales, sconce, shadeLamp, shelves, stove, turned, wallMap } from './furniture.ts';
import { newel } from './porch.ts';
import { HOTEL } from './held-looks.ts';
import { lining, mark, piece, pillar } from './rooms.ts';
import type { RoomCtx, RoomDef } from './rooms.ts';
import { basin, bedding, boots, crumpled, foldedBlanket, groundBed, rocker, telegram, towel, trunk } from './used.ts';
import { brassBed, rug } from '../props/furnishings.ts';
import { past } from '../../../cuts/soft.ts';

/** The upper floor of a two-storey house: the balcony's too (frontier.ts BALCONY_Y). */
const G = 3.75;

/** Somebody who is there for the room's own sake: how they stand or sit (chars/humanAnim.ts, chars/sitting.ts). game/extras/rooms.ts puts them there. */
function company(c: RoomCtx, room: string, act: string, n: number, x: number, z: number, yaw: number): void {
  mark(c, `company:${room}:${act}:${n}`, x, 0, z, yaw);
}

// ------------------------------------------------------------------ what a shut house is full of

/** A dust sheet over something `w` by `d` and `h` high, its middle at the origin: it hangs in folds and lies out on the floor. */
function dustSheet(m: MeshBuilder, w: number, h: number, d: number, seed: number, col: Col = 0xb3aa98): void {
  const n = 24;
  const ring = (k: number, y: number, out: number, wave: number): V3[] =>
    Array.from({ length: n }, (_, i): V3 => {
      // (round a box, not a circle: each point pushed out to its side)
      const a = (i / n) * Math.PI * 2;
      const [s, q] = [Math.sin(a), Math.cos(a)];
      const e = 1 / Math.max(Math.abs(s), Math.abs(q));
      const r = Math.min(1.16, e);
      const f = out + wave * Math.sin(i * 2.4 + seed + k) + wave * 0.6 * hash1(seed * 7 + i * 3 + k);
      return [s * r * (w / 2 + f), y + (k === 3 ? 0.012 * hash1(i) : 0), q * r * (d / 2 + f)];
    });
  const rows = [ring(0, h, -0.05, 0.005), ring(1, h - 0.03, 0.0, 0.006), ring(2, h * 0.5, 0.02, 0.035), ring(3, 0.02, 0.07, 0.07), ring(4, 0.006, 0.16, 0.09)];
  const tone = [1.1, 1.04, 0.84, 0.66, 0.9];
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const f = 0.86 + 0.24 * (i % 2) + 0.1 * hash1(i * 5 + seed);
      const lo = shade(col, tone[k + 1]! * (k > 0 ? f : 1));
      const hi = shade(col, tone[k]! * (k > 0 ? f : 1));
      quad(m, rows[k + 1]![i]!, rows[k + 1]![j]!, rows[k]![j]!, rows[k]![i]!, lo, lo, hi, hi);
    }
  // its top, sunk a little between what holds it up
  const mid: V3 = [0.06 * w * (hash1(seed) - 0.5), h - 0.035, 0];
  for (let i = 0; i < n; i++) m.tri(m.vert(...rows[0]![i]!, shade(col, 1.1)), m.vert(...rows[0]![(i + 1) % n]!, shade(col, 1.06)), m.vert(...mid, shade(col, 0.94)));
}

/** The Company's ticket on a thing it means to sell: buff card on a string. */
export function lot(m: MeshBuilder, x: number, y: number, z: number, yaw = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0.12);
  slab(m, 0, 0, 0, 0.15, 0.1, 0.004, 0xd9d2bf, 'xXyYzZ');
  slab(m, 0, 0.033, 0.003, 0.12, 0.012, 0.001, 0x7a1f18, 'Z');
  slab(m, -0.01, -0.005, 0.003, 0.07, 0.034, 0.001, 0x1c1614, 'Z');
  m.pop();
}

/** A candle on a saucer, somebody's only light. */
function candle(m: MeshBuilder, x: number, y: number, z: number): void {
  put(m, x, y, z, 0, () => {
    turned(m, [[0.05, 0], [0.065, 0.012]], 9, 0x8a8c88, 0.5, false, 3);
    turned(m, [[0.017, 0.01], [0.016, 0.09]], 7, 0xd8ccac, 0.2, false, 3);
    turned(m, [[0.004, 0.095, [2.2, 1.0, 0.3]], [0.011, 0.112, [4.4, 2.6, 0.95]], [0.001, 0.145, [3.0, 1.6, 0.5]]], 5, 0xffa040, 0);
  });
}

/** Sand blown in under a boarded window and along a wall, thin at its edge; `yaw` as the wall's. */
export function blownIn(m: MeshBuilder, x: number, y: number, z: number, yaw: number, w: number, out: number, seed: number): void {
  put(m, x, y + 0.004, z, yaw, () => {
    const n = 9;
    const at = (i: number, k: number): V3 => {
      const u = i / n;
      const bow = Math.sin(u * Math.PI);
      return [(u - 0.5) * w, k === 0 ? 0.11 * bow * (0.7 + 0.6 * hash1(seed + i)) : 0.0, k === 0 ? 0 : out * bow * (0.7 + 0.5 * hash1(seed * 3 + i))];
    };
    for (let i = 0; i < n; i++) quad(m, at(i, 1), at(i + 1, 1), at(i + 1, 0), at(i, 0), 0x9a7a58, 0x9a7a58, 0xb08c64, 0xb08c64);
  });
}

/** A pot of paint, its lid off and a brush across it. */
export function paintPot(m: MeshBuilder, x: number, y: number, z: number, col: Col, brush = true): void {
  put(m, x, y, z, x * 5, () => {
    turned(m, [[0.085, 0], [0.09, 0.02], [0.09, 0.17]], 9, 0x8a8680, 0.5, false, 0);
    turned(m, [[0.084, 0.15], [0.001, 0.151]], 9, col, 0.5);
    for (let i = 0; i < 3; i++) slab(m, -0.05 + i * 0.05, 0.1 - 0.02 * i, 0.088, 0.018, 0.12, 0.006, col, 'xXZ');
    if (!brush) return;
    wire(m, [-0.02, 0.176, 0], [0.18, 0.182, 0.05], 0.009, WOOD.raw);
    slab(m, -0.06, 0.18, -0.01, 0.09, 0.02, 0.05, col, 'xXyYzZ');
  });
}

/** Two trestles and the plank a painter stands on. */
function scaffold(c: RoomCtx, x: number, z: number, yaw: number, len: number, up: number): void {
  const { m, fl } = c;
  put(m, x, fl, z, yaw, () => {
    for (const s of [-1, 1]) {
      const px = s * (len / 2 - 0.3);
      for (const k of [-1, 1]) for (const q of [-1, 1]) baulk(m, [px + q * 0.17, 0, k * 0.28], [px + q * 0.03, up - 0.03, k * 0.1], 0.05, 0.05, WOOD.tan, { caps: 0, seed: 2 });
      baulk(m, [px, up * 0.4, -0.24], [px, up * 0.4, 0.24], 0.04, 0.06, WOOD.tan, { caps: 0, seed: 2 });
    }
    for (const q of [-0.13, 0.13]) slab(m, 0, up, q, len, 0.04, 0.24, shade(WOOD.raw, 1.1 + q), 'xXyYzZ');
  });
  const along = Math.abs(Math.sin(yaw)) > 0.5;
  c.solid(x, fl + up / 2, z, along ? 0.28 : len / 2, up / 2, along ? len / 2 : 0.28);
}

/** Sawdust and offcuts where somebody has been sawing. */
export function shavings(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + seed;
    const r = 0.09 * Math.sqrt(i) + 0.05;
    m.push().translate(x + Math.sin(a) * r * 1.6, y + 0.006, z + Math.cos(a) * r).rotate(0, a * 3, 0);
    slab(m, 0, 0, 0, 0.05 + 0.07 * hash1(seed + i), 0.012, 0.02 + 0.02 * hash1(i), shade(0xc99a5c, 0.8 + 0.4 * hash1(i * 3)), 'xXYzZ');
    m.pop();
  }
}

// ------------------------------------------------------------------ what a good one has

/** A cloth on a round table of radius `r`, its top at `y`: linen in the blue of skimmed milk, a stripe round its hem. */
function cloth(m: MeshBuilder, r: number, y: number, col: Col = 0xb9cbe0, hem: Col = 0x3a5f8a): void {
  const n = 20;
  const ring = (rad: number, up: number, wave: number): V3[] => Array.from({ length: n }, (_, i): V3 => {
    const a = (i / n) * Math.PI * 2;
    const q = rad + wave * (i % 2 ? 1 : -0.4);
    return [Math.sin(a) * q, up, Math.cos(a) * q];
  });
  const rows = [ring(r + 0.012, y + 0.006, 0), ring(r + 0.03, y - 0.15, 0.022), ring(r + 0.035, y - 0.2, 0.026), ring(r + 0.045, y - 0.27, 0.034)];
  const tone = [col, col, hem, col];
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) {
    const [j, f] = [(i + 1) % n, i % 2 ? 0.86 : 1.02];
    const c = shade(tone[k + 1]!, f * (k ? 0.9 : 1));
    quad(m, rows[k + 1]![i]!, rows[k + 1]![j]!, rows[k]![j]!, rows[k]![i]!, c, c, c, c);
  }
  for (let i = 0; i < n; i++) m.tri(m.vert(...rows[0]![i]!, col), m.vert(...rows[0]![(i + 1) % n]!, col), m.vert(0, y + 0.007, 0, shade(col, 1.04)));
}

const PETALS: readonly Col[] = [0xe4e2ec, 0x5f7fc0, 0xe8c23c, 0xb8405a];
/** Something picked by the road, in a jar. */
export function posy(m: MeshBuilder, x: number, y: number, z: number, seed: number, k = 1): void {
  put(m, x, y, z, seed, () => {
    turned(m, [[0.03 * k, 0], [0.042 * k, 0.02], [0.044 * k, 0.09 * k], [0.032 * k, 0.12 * k]], 8, 0x86a4b4, 0.6, false, 0);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + seed;
      const r = (0.03 + 0.075 * hash1(i * 3 + seed)) * k;
      const h = (0.21 + 0.11 * hash1(i * 7 + seed)) * k;
      wire(m, [0, 0.1 * k, 0], [Math.sin(a) * r, h, Math.cos(a) * r], 0.004, 0x4f7a44);
      m.blob(Math.sin(a) * r, h, Math.cos(a) * r, 0.026 * k, 0.02 * k, 0.026 * k, 6, 3, PETALS[(i + seed) % PETALS.length]!);
    }
    m.blob(0, 0.15 * k, 0, 0.06 * k, 0.045 * k, 0.06 * k, 6, 3, 0x4f7a44);
  });
}

/** A high-backed settle for two, its face to +z: panels in its back, a blue pad on its seat. */
function settle(m: MeshBuilder, w: number, wood: Col): void {
  for (const s of [-1, 1]) {
    slab(m, s * (w / 2 - 0.03), 0.62, -0.2, 0.06, 1.24, 0.08, wood, 'xXyYzZ', 0.25);
    slab(m, s * (w / 2 - 0.03), 0.33, 0.04, 0.05, 0.66, 0.44, shade(wood, 0.94), 'xXyYzZ', 0.25);
  }
  slab(m, 0, 0.43, 0.02, w - 0.12, 0.05, 0.46, shade(wood, 1.08), 'xXyYzZ', 0.25);
  slab(m, 0, 0.22, 0.2, w - 0.12, 0.36, 0.03, shade(wood, 0.86), 'yYzZ', 0.2);
  slab(m, 0, 1.2, -0.2, w, 0.09, 0.1, shade(wood, 1.1), 'xXyYzZ', 0.25);
  slab(m, 0, 0.8, -0.21, w - 0.1, 0.74, 0.03, shade(wood, 0.8), 'zZ', 0.2);
  const n = Math.round(w / 0.4);
  for (let i = 0; i < n; i++) slab(m, ((i + 0.5) / n - 0.5) * (w - 0.14), 0.82, -0.185, (w - 0.14) / n - 0.07, 0.58, 0.03, shade(wood, 1.02 + 0.06 * (i % 2)), 'xXyYZ', 0.25);
  slab(m, 0, 0.485, 0.03, w - 0.18, 0.07, 0.4, 0x3a5f8a, 'xXyYzZ', 0.04);
}

/** A stand for hats and coats, with what `n` people came in. */
function hatStand(m: MeshBuilder, n: number, seed: number): void {
  turned(m, [[0.2, 0], [0.19, 0.03], [0.05, 0.07], [0.032, 0.14], [0.03, 1.62], [0.045, 1.68], [0.02, 1.78], [0.001, 1.8]], 9, 0x5a3020, 0.35, false, 0);
  const coats: readonly Col[] = [0x35506e, 0x6e6a5c, 0x2f5a4a, 0x7a3a34];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed;
    const [s, k] = [Math.sin(a), Math.cos(a)];
    wire(m, [s * 0.03, 1.56, k * 0.03], [s * 0.2, 1.63, k * 0.2], 0.012, BRASS, 0.7);
    if (i % 2 === 0 && i / 2 < n) {
      const c = coats[(i / 2 + seed) % coats.length]!;
      // a coat by its loop: narrow at the hook, the shoulders, and down
      put(m, s * 0.2, 0, k * 0.2, a, () => turned(m, [[0.17, 0.62], [0.15, 0.95], [0.13, 1.3], [0.1, 1.48], [0.02, 1.6]], 9, c, 0.05, false, 3));
    } else if (i % 2 && (i - 1) / 2 < n) put(m, s * 0.22, 1.58, k * 0.22, a, () => hat(m, [0x8a7450, 0x3a3430, 0xb8a888][(i - 1) / 2]!, 0.3));
  }
}

/** Letters that wait for whoever is staying: three rows of envelopes behind tapes, on a green board. */
function letterRack(m: MeshBuilder, w: number, h: number, full: boolean): void {
  slab(m, 0, 0, 0.012, w, h, 0.024, 0x2f6656, 'xXyYZ', 0.1);
  for (const s of [-1, 1]) slab(m, s * w * 0.5, 0, 0.018, 0.04, h + 0.04, 0.036, 0x6a3a22, 'xXyYZ', 0.3), slab(m, 0, s * h * 0.5, 0.018, w + 0.04, 0.04, 0.036, 0x6a3a22, 'xXyYZ', 0.3);
  for (let r = 0; r < 3; r++) {
    const y = h * (0.28 - r * 0.29);
    for (let i = 0; i < 5; i++) {
      if (hash1(r * 7 + i * 3) > (full ? 0.85 : 0.5)) continue;
      m.push().translate(w * (-0.38 + 0.19 * i), y + 0.035, 0.028 + 0.002 * i).rotate(0, 0, 0.25 * (hash1(r + i * 5) - 0.5));
      slab(m, 0, 0, 0, 0.12, 0.08, 0.003, [0xd9dfe6, 0xe0d4b4, 0xc9d4e2][(r + i) % 3]!, 'xXyYZ');
      slab(m, 0.042, 0.022, 0.002, 0.018, 0.022, 0.002, i % 2 ? 0xa03a2c : 0x3a5f8a, 'Z');
      m.pop();
    }
    slab(m, 0, y, 0.036, w - 0.05, 0.014, 0.004, 0xb8403a, 'yYZ');
  }
}

/** A settee for two or three: a carved back rail, buttoned cloth, its face to +z; `w` wide. */
function settee(m: MeshBuilder, w: number, cloth: Col, wood: Col = 0x4c2618): void {
  const d = 0.62;
  for (const sx of [-1, 1]) for (const [z, h] of [[d / 2 - 0.05, 0.36], [-d / 2 + 0.05, 0.36]] as const) {
    m.push().translate(sx * (w / 2 - 0.06), 0, z);
    turned(m, [[0.018, 0], [0.032, 0.1], [0.022, 0.2], [0.035, h]], 7, wood, 0.3, false, 0);
    m.pop();
  }
  slab(m, 0, 0.36, 0, w, 0.08, d, wood, 'xXyYzZ', 0.3);
  // the seat in cushions, the back in buttoned panels between its rails
  const n = Math.max(2, Math.round(w / 0.62));
  for (let i = 0; i < n; i++) {
    const cw = (w - 0.12) / n;
    const x = -w / 2 + 0.06 + cw * (i + 0.5);
    slab(m, x, 0.455, 0.03, cw - 0.012, 0.12, d - 0.1, shade(cloth, 1.0 + 0.05 * (i % 2)), 'xXYzZ', 0.08);
    m.push().translate(x, 0.5, -d / 2 + 0.09).rotate(-0.16, 0, 0);
    slab(m, 0, 0.24, 0, cw - 0.012, 0.44, 0.09, shade(cloth, 0.9), 'xXYZ', 0.08);
    for (const [bx, by] of [[-0.24, 0.34], [0, 0.34], [0.24, 0.34], [-0.12, 0.2], [0.12, 0.2]] as const) slab(m, bx * cw, by, 0.047, 0.022, 0.022, 0.008, shade(cloth, 0.5), 'Z');
    slab(m, 0, 0.24, -0.05, cw, 0.46, 0.02, shade(cloth, 0.5), 'z');
    m.pop();
  }
  baulk(m, [-w / 2, 0.985, -d / 2 + 0.01], [w / 2, 0.985, -d / 2 + 0.01], 0.07, 0.07, wood, { caps: 2, arris: true, seed: 3 });
  for (const s of [-1, 1]) {
    baulk(m, [s * (w / 2 - 0.03), 0.4, -d / 2 + 0.06], [s * (w / 2 - 0.03), 1.0, -d / 2 + 0.0], 0.06, 0.06, wood, { caps: 0, seed: 1 });
    slab(m, s * (w / 2 - 0.03), 0.655, 0.02, 0.08, 0.05, d - 0.06, shade(wood, 1.2), 'xXyYzZ', 0.35);
    baulk(m, [s * (w / 2 - 0.03), 0.4, d / 2 - 0.07], [s * (w / 2 - 0.03), 0.64, d / 2 - 0.05], 0.05, 0.05, wood, { caps: 0, seed: 1 });
  }
}

/** A slipper bath along x, its high end at -x: enamelled tin on a wooden cradle; `full`: hot. */
function slipperBath(m: MeshBuilder, col: Col, full: boolean): void {
  const n = 18;
  const L = 0.82;
  const W = 0.36;
  const lip = (a: number): number => 0.52 + 0.24 * Math.max(0, -Math.cos(a)) ** 1.6;
  const ring = (k: number, y: (a: number) => number, inner = 0): V3[] => Array.from({ length: n }, (_, i): V3 => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * (L * k - inner), y(a), Math.sin(a) * (W * (0.3 + 0.7 * k) - inner)];
  });
  const band = (lo: V3[], hi: V3[], cl: Col, ch: Col, turn: boolean, gloss: number): void => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (turn) quad(m, lo[i]!, lo[j]!, hi[j]!, hi[i]!, cl, cl, ch, ch, gloss);
      else quad(m, lo[j]!, lo[i]!, hi[i]!, hi[j]!, cl, cl, ch, ch, gloss);
    }
  };
  const foot = ring(0.74, () => 0.1);
  const belly = ring(0.92, () => 0.28);
  const rim = ring(1, lip);
  band(foot, belly, shade(col, 0.6), shade(col, 0.85), false, 0.4);
  band(belly, rim, shade(col, 0.85), col, false, 0.4);
  const inR = ring(1, lip, 0.03);
  const inB = ring(0.9, () => 0.3, 0.03);
  const inF = ring(0.72, () => 0.13, 0.03);
  band(rim, inR, 0xd8d0be, 0xe6dfd0, false, 0.5);
  band(inB, inR, 0xa49c8c, 0xd8d0be, true, 0.4);
  band(inF, inB, 0x6e685e, 0xa49c8c, true, 0.3);
  // the water, or the rust at the bottom of it
  const wy = full ? 0.44 : 0.14;
  const w = full ? ring(0.96, () => wy, 0.035) : ring(0.73, () => wy, 0.03);
  for (let i = 0; i < n; i++) m.tri(m.vert(...w[(i + 1) % n]!, full ? 0x8fa6a4 : 0x5a4030, full ? 0.9 : 0), m.vert(...w[i]!, full ? 0x8fa6a4 : 0x5a4030, full ? 0.9 : 0), m.vert(0, wy, 0, full ? 0xc2cfc8 : 0x4a3a30, full ? 0.9 : 0));
  if (full) for (let i = 0; i < 9; i++) m.blob(-0.3 + 0.13 * i * 0.6, wy + 0.012, 0.18 * Math.sin(i * 2.3), 0.06 + 0.02 * hash1(i), 0.03, 0.05, 6, 3, 0xe8e6e0, 0.1);
  for (const x of [-0.4, 0.4]) slab(m, x, 0.06, 0, 0.09, 0.12, 0.62, 0x4a2c1c, 'xXyYzZ', 0.15);
}

/** A folding screen of three leaves, papered, its middle at the origin. */
function screen(m: MeshBuilder, leaf: number, h: number, cloth: Col): void {
  let [x, z] = [-leaf * 1.36, 0.1];
  for (let i = 0; i < 3; i++) {
    const a = i % 2 ? 0.42 : -0.42;
    m.push().translate(x, 0, z).rotate(0, a, 0);
    slab(m, leaf / 2, h / 2 + 0.05, 0, leaf - 0.07, h - 0.14, 0.012, cloth, 'zZ');
    for (const [cx, cy, w, k] of [[0.02, h / 2, 0.045, h], [leaf - 0.02, h / 2, 0.045, h], [leaf / 2, h - 0.03, leaf, 0.06], [leaf / 2, 0.12, leaf, 0.06]] as const) slab(m, cx, cy, 0, w, k, 0.03, 0x4a2818, 'xXyYzZ', 0.25);
    for (let k = 0; k < 7; k++) {
      // a branch of something flowering, both sides
      const [u, v] = [leaf * (0.3 + 0.09 * k * (i === 1 ? -0.4 : 1)), h * (0.24 + 0.09 * k)];
      for (const s of [-1, 1]) slab(m, Math.min(leaf - 0.1, Math.max(0.1, u)), v, s * 0.008, 0.07, 0.05, 0.002, k % 3 ? 0x9a3a30 : 0x3f6a4a, s > 0 ? 'Z' : 'z');
    }
    m.pop();
    x += Math.cos(a) * leaf;
    z -= Math.sin(a) * leaf;
  }
}

/** A long line of small flags under the ceiling from a to b, for a full house. */
export function streamer(m: MeshBuilder, a: V3, b: V3, sag: number, cols: readonly Col[]): void {
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.34));
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i / n), at((i + 1) / n)];
    wire(m, p, q, 0.005, 0x8a7a5c);
    const [u, v] = [at((i + 0.16) / n), at((i + 0.84) / n)];
    const low: V3 = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2 - 0.24, (u[2] + v[2]) / 2];
    const c = cols[i % cols.length]!;
    m.tri(m.vert(...u, c), m.vert(...low, shade(c, 0.8)), m.vert(...v, c));
    m.tri(m.vert(...v, c), m.vert(...low, shade(c, 0.8)), m.vert(...u, c));
  }
}
export const FLAGS: readonly Col[] = [0x9a3a28, 0xe0d0a8, 0x2f6a58, 0xc8963a];

// ================================================================== Mesa House

/**
 * Mesa House. The street door opens under the upper floor, low and dim; past it the hall goes up to the roof,
 * with the desk and its keys straight ahead to the left, the stove and the settee to the right, and the stair up the
 * right wall to the best room, over the street, whose door is the balcony's. The bath is behind the wall the keys hang on.
 */
export function hotel(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top, stage } = c;
  const shut = stage === 1;
  const open = stage >= 3;
  const full = stage === 4;
  const wood = shut ? 0x54402f : 0x6a3a22;
  const dark = shade(wood, 0.76);
  const ZE = -4.6; // the edge of the upper floor
  const XS = 4.14; // the open side of the stair

  // ---- the upper floor
  {
    const n = 17;
    m.grainPush(1, 1, 0, 0);
    for (let i = 0; i < n; i++) {
      const [a, b] = [ZE + ((zf - ZE) * i) / n, ZE + ((zf - ZE) * (i + 1)) / n];
      const k = 0.86 + 0.2 * hash1(i * 7 + 2);
      quad(m, [-hx, G, b], [hx, G, b], [hx, G, a], [-hx, G, a], shade(shut ? 0x73604c : 0x83593c, k));
      quad(m, [-hx, G - 0.05, a], [hx, G - 0.05, a], [hx, G - 0.05, b], [-hx, G - 0.05, b], shade(shut ? 0x6a5a48 : 0x8f6a48, k));
    }
    m.grainPop();
    for (let i = 0; i <= 10; i++) baulk(m, [-hx + (2 * hx * i) / 10, G - 0.13, ZE], [-hx + (2 * hx * i) / 10, G - 0.13, zf], 0.09, 0.16, dark, { caps: 0, seed: i });
    baulk(m, [-hx, G - 0.16, ZE], [hx, G - 0.16, ZE], 0.16, 0.32, wood, { caps: 0, arris: true, seed: 6 });
    c.solid(0, G - 0.1, (ZE + zf) / 2, hx, 0.1, (zf - ZE) / 2);
    balustrade(m, [-hx, G, ZE], [XS, G, ZE], wood, shut ? 0x4a3a2c : 0x3a241c);
    c.solid((XS - hx) / 2, G + 0.5, ZE, (XS + hx) / 2, 0.5, 0.06);
    newel(m, XS, ZE, G, wood);
    for (const x of [-2.2, 2.1]) {
      pillar(m, x, ZE, fl, G - 0.3, wood);
      c.solid(x, (fl + G) / 2, ZE, 0.11, (G - fl) / 2, 0.11);
    }
  }
  // ---- the stair up the right wall, coming toward the street
  {
    const N = 17;
    const rise = (G - fl) / N;
    const run = 0.27;
    const z0 = ZE - N * run; // its foot
    for (let i = 0; i < N; i++) {
      const y = fl + (i + 1) * rise;
      const za = z0 + i * run;
      m.grainPush(1, 1, 0, 0);
      slab(m, (XS + hx) / 2, y - 0.018, za + run / 2 - 0.02, hx - XS, 0.036, run + 0.04, shade(shut ? 0x6e5a46 : 0x83593c, 0.86 + 0.24 * hash1(i * 5 + 2)), 'xYyzZ');
      quad(m, [hx, y - rise, za + 0.01], [XS, y - rise, za + 0.01], [XS, y - 0.03, za + 0.01], [hx, y - 0.03, za + 0.01], shade(wood, 0.6), shade(wood, 0.6), shade(wood, 0.76), shade(wood, 0.76));
      if (!shut) slab(m, (XS + hx) / 2, y + 0.004, za + run / 2 - 0.02, 0.7, 0.006, run + 0.05, i % 2 ? 0x7a2c26 : 0x842f28, 'xXYz');
      m.grainPop();
      // (down to the floor: it is boarded in, and what is behind the boards is no place to wake up in)
      c.solid((XS + hx) / 2, (y + fl) / 2, za + run / 2, (hx - XS) / 2, (y - fl) / 2, run / 2 + 0.01);
    }
    baulk(m, [XS, fl, z0 - 0.05], [XS, G - 0.2, ZE], 0.07, 0.34, wood, { caps: 1, seed: 2 });
    // boarded in under it, both ways round
    m.grainPush(1, 0, 1, 0);
    const col = shut ? 0x5f4a38 : 0x7a482e;
    const [a, b, e] = [[XS, fl, z0 + 0.4], [XS, fl, ZE], [XS, G - 0.35, ZE]] as V3[];
    m.tri(m.vert(...a!, shade(col, 0.8)), m.vert(...b!, shade(col, 0.8)), m.vert(...e!, col));
    m.tri(m.vert(...a!, shade(col, 0.8)), m.vert(...e!, col), m.vert(...b!, shade(col, 0.8)));
    quad(m, [XS, fl, ZE], [hx, fl, ZE], [hx, G - 0.1, ZE], [XS, G - 0.1, ZE], shade(col, 0.7), shade(col, 0.7), col, col);
    m.grainPop();
    c.solid((XS + hx) / 2, (fl + G) / 2 - 0.2, ZE + 0.05, (hx - XS) / 2, (G - fl) / 2 - 0.2, 0.05);
    newel(m, XS, z0 - 0.06, fl, wood);
    balustrade(m, [XS, fl + 0.08, z0 - 0.06], [XS, G + 0.04, ZE], wood, shut ? 0x4a3a2c : 0x3a241c);
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      c.solid(XS, fl + (G - fl) * t + 0.15, z0 + (ZE - z0) * t, 0.05, 0.95, (N * run) / 8);
    }
  }

  // ---- the desk, and the wall of keys behind it with the bath on its other side
  const DX = -3.0;
  const DZ = -5.95;
  const DL = 3.6;
  const KZ = -7.75;
  const KX = -1.0; // where that wall ends
  put(m, DX, fl, DZ, 0, () => {
    counter(m, DL, shut ? 0x5c4838 : 0x7a3c26, 5);
    const y = COUNTER_TOP;
    if (shut) {
      candle(m, 0.7, y, -0.3);
      papers(m, -0.2, y, -0.28, 3, 14, 0.21, 0.29);
      lot(m, -1.2, y - 0.3, 0.02);
      lot(m, 1.1, y - 0.34, 0.02);
      return;
    }
    ledger(m, 0.1, y, -0.28, 0.04);
    // the bell one strikes
    m.push().translate(0.86, y, -0.2);
    turned(m, [[0.07, 0], [0.07, 0.012], [0.055, 0.045], [0.03, 0.062], [0.008, 0.066], [0.008, 0.08], [0.014, 0.088]], 12, BRASS, 0.9, false, 3);
    m.pop();
    oilLamp(m, -1.35, y, -0.3, 1.15);
    if (stage === 2) {
      paintPot(m, 1.35, y, -0.3, 0xb9b48a);
      return;
    }
    papers(m, -0.6, y, -0.2, 2, 6, 0.14, 0.2);
    if (!full) return;
    piece(c, 'coffee_pot', 1.4, y, -0.34, 0.4);
    for (let i = 0; i < 4; i++) keyRing(m, 0.4 + i * 0.09, y - 0.1);
  });
  c.solid(DX, fl + 0.5, DZ - 0.27, DL / 2 + 0.05, 0.52, 0.36);
  {
    const L = KX + hx;
    const def = { ...HOTEL, ...(shut ? HOTEL.worn : stage === 2 ? HOTEL.mending : undefined) } as RoomDef;
    const H = 2.55;
    put(m, (KX - hx) / 2, 0, KZ, 0, () => lining(m, def, { w: L, fl, top: fl + H, holes: [], doors: [], seed: 61 }));
    put(m, (KX - hx) / 2, 0, KZ - 0.12, Math.PI, () => lining(m, { ...def, wall: shut ? 0x7a7a72 : 0x9ab0a4, dado: shut ? 0x5c5a54 : 0x4c6a62 }, { w: L, fl, top: fl + H, holes: [], doors: [], seed: 62 }));
    slab(m, KX + 0.02, fl + H / 2, KZ - 0.06, 0.1, H, 0.17, def.trim, 'xXzZ', 0.15);
    slab(m, (KX - hx) / 2, fl + H + 0.02, KZ - 0.06, L + 0.1, 0.05, 0.24, shade(def.trim, 1.1), 'XyYzZ', 0.15);
    c.solid((KX - hx) / 2, fl + H / 2, KZ - 0.06, L / 2, H / 2, 0.07);
    m.push().translate(0, fl, KZ + 0.02);
    pigeonholes(m, -2.7, 1.45, 5, 3, 17);
    m.pop();
    // number seven, whose guest has not been back for it
    telegram(m, -2.7, fl + 1.41, KZ + 0.12, 0.2, 3, 0.7);
    mark(c, 'hotel:letter', -2.7, 1.2, KZ + 0.4);
    // the keys on their board; at the last stage there is one left
    put(m, -4.2, fl + 1.55, KZ + 0.02, 0, () => {
      slab(m, 0, 0.1, 0.012, 0.9, 0.62, 0.024, shade(wood, 0.9), 'xXyYZ', 0.2);
      for (let i = 0; i < 9; i++) {
        const [x, y] = [-0.3 + (i % 3) * 0.3, 0.3 - Math.floor(i / 3) * 0.2];
        slab(m, x, y + 0.035, 0.026, 0.05, 0.03, 0.004, BRASS, 'Z', 0.8);
        if (full ? i === 6 : shut ? i % 4 === 1 : i % 4 !== 2 || i === 6) keyRing(m, x, y - 0.03);
      }
    });
    if (open) clock(m.push().translate(-1.45, fl + 1.95, KZ + 0.02), 0, 0, 7.4), m.pop();
  }
  mark(c, 'hotel:keeper', DX + 0.55, 0, DZ - 1.05);
  mark(c, 'hotel:desk', DX + 0.55, 1.0, DZ + 0.15);

  // ---- the bath
  const [BX, BZ] = [-3.5, -9.55];
  if (shut) {
    put(m, BX, fl, BZ, 0.1, () => slipperBath(m, 0x6a706c, false));
    put(m, -4.9, fl, -10.35, 0, () => crate(m, 0, 0, 0, 0.62, 0.2));
    lot(m, BX + 0.86, fl + 0.5, BZ + 0.1, 1.2);
  } else {
    put(m, BX, fl, BZ, 0.04, () => slipperBath(m, 0x6c8c88, open));
    put(m, -4.86, fl, -10.35, 0.6, () => stove(m, 1.5, open));
    wire(m, [-4.86, fl + 1.45, -10.35], [-4.86, fl + 1.7, zb + 0.02], 0.07, 0x34302e, 0.4);
    if (open) piece(c, 'stockpot', -4.86, fl + 0.99, -10.35, 0.4);
    rug(m, BX, fl, BZ + 0.86, 1.4, 0.6, 0x8a9a88, 0xd8cca8);
    m.push().translate(0, fl, KZ - 0.13).rotate(0, Math.PI, 0);
    towel(m, 2.6, 1.55);
    towel(m, 3.1, 1.55, 0xc8bca0);
    m.pop();
    put(m, BX + 1.3, fl, BZ - 0.5, 0, () => {
      slab(m, 0, 0.46, 0, 0.46, 0.04, 0.4, shade(wood, 1.1), 'xXyYzZ', 0.2);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) baulk(m, [sx * 0.18, 0, sz * 0.15], [sx * 0.18, 0.44, sz * 0.15], 0.04, 0.04, wood, { caps: 0, seed: 1 });
      foldedBlanket(m, 0, 0.48, 0, 0.36, 0.3, [0xd8ceb4, 0xb8ac94, 0xd8ceb4], 4);
    });
    c.solid(BX + 1.3, fl + 0.25, BZ - 0.5, 0.24, 0.25, 0.21);
    if (open) c.light(BX, fl + 1.95, BZ + 0.2, 4.5, 0.8);
    if (open) put(m, 0, 0, zb + 0.02, 0, () => sconce(m, BX + 0.9, fl + 1.9));
    if (stage === 2) for (let i = 0; i < 3; i++) piece(c, 'tub', -1.75, fl + i * 0.16, -9.9, 0.4 + i * 0.3, [0.6, 0.6, 0.6]);
  }
  c.solid(BX, fl + 0.32, BZ, 0.86, 0.34, 0.4);
  c.post(-4.86, -10.35, 0.34, 1.0);
  mark(c, 'hotel:bath', BX + 0.2, 0.6, BZ + 0.75, Math.PI);
  // a curtain across the way in to it, drawn back; none while the house is shut
  if (!shut) {
    const rail = fl + 2.35;
    wire(m, [KX, rail, KZ - 0.1], [KX, rail, zb], 0.014, BRASS, 0.8);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const [z0, z1] = [KZ - 0.2 - i * 0.07, KZ - 0.2 - (i + 1) * 0.07];
      const [x0, x1] = [KX + (i % 2 ? 0.05 : -0.05), KX + (i % 2 ? -0.05 : 0.05)];
      const k = i % 2 ? 0.78 : 1.05;
      const cl = 0x7a4a3a;
      quad(m, [x0, fl + 0.08, z0], [x1, fl + 0.08, z1], [x1, rail, z1], [x0, rail, z0], shade(cl, k * 0.8), shade(cl, k * 0.8), shade(cl, k), shade(cl, k));
      quad(m, [x1, fl + 0.08, z1], [x0, fl + 0.08, z0], [x0, rail, z0], [x1, rail, z1], shade(cl, k * 0.8), shade(cl, k * 0.8), shade(cl, k), shade(cl, k));
    }
  }

  // ---- the hall: the stove and the settee
  const [sx, sz] = c.flue;
  put(m, sx, fl, sz, -0.5, () => stove(m, top + 0.6 - fl, open));
  c.post(sx, sz, 0.33, 1.1);
  c.post(sx, sz, 0.09, 3, fl + 1);
  const [SX, SZ] = [3.62, -7.55];
  if (shut) put(m, SX, fl, SZ, -Math.PI / 2, () => dustSheet(m, 1.7, 0.98, 0.72, 5));
  else put(m, SX, fl, SZ, -Math.PI / 2, () => settee(m, 1.7, 0x2f5a4c));
  c.solid(SX + 0.05, fl + 0.45, SZ, 0.34, 0.45, 0.88);
  if (!shut) rug(m, 0.35, fl, -7.0, 1.3, 3.6, 0x7a2c26, 0xc8a868);
  if (open) {
    rocker(m, 1.75, fl, -7.25, 0.9, 0x5a3420);
    c.post(1.75, -7.25, 0.3, 0.9);
    put(m, sx, fl, sz, -0.5, () => coffeePot(m, 0.03, 0.995, 0.06));
  }
  // what it is hung with
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    if (!shut) picture(m, -1.15, 1.95, 1.0, 0.68, 21);
    else {
      // (where a picture was: the boards behind it never saw the sun)
      slab(m, -1.15, 1.95, 0.004, 1.0, 0.68, 0.004, 0xa8a084, 'Z');
    }
  });

  // ---- under the upper floor: breakfast by one window, the papers by the other
  const seat = (x: number, z: number, yaw: number): void => {
    if (!piece(c, 'spindle_chair', x, fl, z, yaw)) put(m, x, fl, z, yaw, () => chair(m));
    c.post(x, z, 0.19, 0.95);
  };
  const board = (x: number, z: number, seats: readonly number[], laid: () => void): void => {
    put(m, x, fl, z, 0, () => {
      roundTable(m, 0.56);
      if (open) cloth(m, 0.56, 0.768);
      laid();
    });
    c.post(x, z, 0.5, 0.78);
    for (const a of seats) seat(x + Math.sin(a) * 0.86, z + Math.cos(a) * 0.86, a + Math.PI + 0.3 * (hash1(a * 9) - 0.5));
  };
  const meal = (i: number) => (): void => {
    for (const a of [0.8, 2.6, 4.6]) {
      const [px, pz] = [Math.sin(a) * 0.32, Math.cos(a) * 0.32];
      if (hash1(a * 7 + i) < 0.6) piece(c, 'bean_plate', px, 0.768, pz, a) || plates(m, px, 0.768, pz, 1);
      else plates(m, px, 0.768, pz, 1);
      mug(m, px + 0.13, 0.768, pz + 0.09);
    }
    if (i) piece(c, 'cut_loaf', 0, 0.775, 0, 0.6);
    else oilLamp(m, 0, 0.775, 0);
    posy(m, 0.12, 0.775, -0.1, 3 + i, 0.9);
  };
  if (shut) {
    // a table under its sheet, the chairs piled on another
    put(m, -3.3, fl, -2.3, 0.2, () => dustSheet(m, 1.15, 0.8, 1.15, 9));
    c.post(-3.3, -2.3, 0.58, 0.8);
    put(m, 3.4, fl, -2.2, 0.5, () => dustSheet(m, 1.5, 1.25, 0.95, 13, 0xa89f8c));
    c.solid(3.4, fl + 0.6, -2.2, 0.8, 0.62, 0.72);
    lot(m, 2.62, fl + 0.7, -1.75, -0.4);
    lot(m, -2.72, fl + 0.55, -2.0, 0.9);
    blownIn(m, -3.2, fl, zf - 0.02, Math.PI, 2.6, 0.8, 4);
    blownIn(m, 3.2, fl, zf - 0.02, Math.PI, 2.4, 0.7, 9);
    // the keeper's bed, where nobody looks: on the floor behind the desk
    groundBed(m, -4.35, fl, -7.0, Math.PI / 2, 0x5a4a44, 0x8a7a60, 7);
    boots(m, -3.2, fl, -7.4, 0.5, 3);
    piece(c, 'enamel_cup', -3.5, fl, -6.85, 1);
    c.light(DX + 0.7, fl + 1.35, DZ - 0.35, 5, 0.85, 0);
    c.light(1.6, fl + 1.9, -3.0, 6, 0.32, 0);
    for (let i = 0; i < 7; i++) crumpled(m, -1.5 + 3.2 * hash1(i * 3), fl, -1.2 - 7 * hash1(i * 7), i, 0.05);
    pane(m.push().translate(0.35, fl, -6.4).rotate(-Math.PI / 2, 0, 0), -0.24, 0.24, -0.4, 0.4, 0.006, 0x8e7c66), m.pop();
  } else if (stage === 2) {
    scaffold(c, -hx + 0.5, -3.0, Math.PI / 2, 2.6, 0.9);
    paintPot(m, -hx + 0.5, fl + 0.92, -2.4, 0xb9b48a);
    paintPot(m, -hx + 1.05, fl, -1.5, 0x7a3a2c);
    // as far as they have got
    put(m, -hx + 0.052, fl, -1.75, Math.PI / 2, () => {
      for (let i = 0; i < 9; i++) slab(m, -1.55 + i * 0.36 + 0.03 * hash1(i), 1.98 - 0.02 * i, 0.004, 0.365, 1.7 + 0.24 * hash1(i * 5), 0.004, shade(0xc9c497, 0.94 + 0.08 * hash1(i * 3)), 'Z');
    });
    piece(c, 'ladder', -hx + 0.62, fl, -5.35, Math.PI / 2);
    // two of its doors on trestles, being planed
    scaffold(c, 3.1, -2.2, 0.12, 2.1, 0.78);
    put(m, 3.1, fl + 0.82, -2.2, 0.12, () => slab(m, 0, 0.02, 0, 2.0, 0.045, 0.86, 0x9c7650, 'xXyYzZ', 0.1));
    shavings(m, 3.0, fl, -1.5, 2);
    shavings(m, 2.4, fl, -2.9, 7);
    company(c, 'hotel', 'work', 0, 2.9, -3.0, 0.12);
    put(m, -2.6, fl, -1.6, 0.3, () => dustSheet(m, 0.7, 0.22, 0.5, 3));
    shadeLamp(m, -0.6, fl + 2.2, -5.0, G - 0.35);
    c.light(DX + 0.7, fl + 1.75, DZ, 6.5, 1.05, 0);
    c.light(2.4, fl + 1.9, -2.4, 4.5, 0.5, 0);
  } else {
    board(-3.3, -2.3, full ? [0.5, 2.3, 4.0, 5.4] : [0.6, 3.9], meal(0));
    if (full) board(-1.95, -4.0 + 0.25, [1.9, 5.0], meal(1));
    // whoever is at breakfast, and by the trunks
    const sits = (x: number, z: number, a: number, act: string, n: number): void => company(c, 'hotel', act, n, x + Math.sin(a) * 0.86, z + Math.cos(a) * 0.86, a + Math.PI);
    // between the desk and the stair: a settle by the stove with its back to the stair, a stand for coats, the letters
    put(m, 3.8, fl, -5.9, -Math.PI / 2, () => settle(m, 1.35, 0x7a4630));
    c.solid(3.84, fl + 0.62, -5.9, 0.26, 0.62, 0.7);
    put(m, 1.72, fl, zb + 0.42, 0, () => hatStand(m, full ? 3 : 2, 1));
    c.post(1.72, zb + 0.42, 0.24, 1.7);
    put(m, 2.75, fl + 1.62, zb + 0.01, 0, () => letterRack(m, 1.0, 0.72, full));
    posy(m, DX + 1.75, fl + COUNTER_TOP + 0.0, DZ - 0.05, 9, 1.5);
    sits(-3.3, -2.3, full ? 2.3 : 3.9, 'sit_cards', 0);
    if (full) {
      sits(-3.3, -2.3, 4.0, 'sit', 1);
      sits(-1.95, -3.75, 5.0, 'sit_lean', 2);
      company(c, 'hotel', 'talk', 3, 0.95, -2.7, 0.9);
      company(c, 'hotel', 'lean', 4, 1.75, -2.1, 0.9 + Math.PI);
    }
    // the paper, a week old, and two good chairs
    put(m, 3.4, fl, -2.2, 0, () => {
      roundTable(m, 0.42);
      papers(m, 0.02, 0.768, 0.02, 3, 11, 0.3, 0.42);
      posy(m, 0.2, 0.768, -0.22, 6);
      if (full) piece(c, 'whisky', -0.2, 0.768, 0.15);
    });
    c.post(3.4, -2.2, 0.4, 0.78);
    rocker(m, 4.45, fl, -2.2, -1.5, 0x5a3420);
    c.post(4.45, -2.2, 0.3, 0.9);
    rocker(m, 2.55, fl, -1.65, 1.9, 0x5a3420);
    c.post(2.55, -1.65, 0.3, 0.9);
    put(m, 0, 0, zf - 0.02, Math.PI, () => pegs(m, 4.5, fl + 1.72, full ? 4 : 2, 8));
    shadeLamp(m, -0.4, fl + 2.35, -2.6, G - 0.16);
    c.light(-0.4, fl + 2.2, -2.6, 6, 1.0);
    c.light(DX + 0.7, fl + 1.75, DZ, 6.5, 1.15, 0);
    for (const x of [-4.6, -1.35]) sconce(m.push().translate(0, fl, KZ + 0.02), x, 1.95), m.pop();
  }

  // ---- upstairs: the best room, the bed to the left, the balcony ahead
  const up = G;
  if (shut) {
    put(m, -3.75, up, -1.5, 0, () => brassBed(m, 2.05, 1.45, false, 0x6a6258));
    put(m, 2.9, up, -1.35, 0.25, () => dustSheet(m, 1.9, 0.7, 0.95, 21));
    c.solid(2.9, up + 0.35, -1.35, 1.0, 0.35, 0.62);
    lot(m, -2.68, up + 0.6, -1.5, 1.57);
    blownIn(m, 0, up, zf - 0.02, Math.PI, 1.8, 1.5, 15);
  } else {
    put(m, -3.75, up, -1.5, 0, () => brassBed(m, 2.05, 1.45, open, 0x7a2f2a));
    if (stage === 2) {
      put(m, 3.1, up, -1.3, 0.1, () => foldedBlanket(m, 0, 0.0, 0, 0.7, 0.5, [0x7a2f2a, 0xd0c4a4, 0x7a2f2a], 3));
      put(m, 2.2, up, -1.7, 0.5, () => foldedBlanket(m, 0, 0.0, 0, 0.7, 0.5, [0x34506a, 0xd0c4a4, 0x34506a], 5));
      paintPot(m, 1.5, up, -3.2, 0x2f6656);
      shadeLamp(m, 0.6, up + 2.15, -2.3, up + 3.1, 0x3a3a34);
      c.light(0.6, up + 2.0, -2.3, 6.5, 0.8);
    }
  }
  c.solid(-3.75, up + 0.36, -1.5, 1.06, 0.36, 0.76);
  mark(c, 'hotel:bed', -3.3, up - fl + 0.6, -2.45, Math.PI);
  if (open) {
    put(m, -1.85, up, -2.75, Math.PI / 2, () => screen(m, 0.62, 1.65, 0xc8b88c));
    c.solid(-1.85, up + 0.83, -2.75, 0.16, 0.83, 0.86);
    rug(m, -3.4, up, -3.1, 2.2, 1.1, 0x34506a, 0xd0b070);
    // a washstand under the side window
    put(m, -hx + 0.3, up, -3.7, Math.PI / 2, () => {
      slab(m, 0, 0.74, 0, 0.9, 0.04, 0.46, 0x7a4630, 'xXyYzZ', 0.25);
      for (const a of [-1, 1]) for (const b of [-1, 1]) baulk(m, [a * 0.4, 0, b * 0.18], [a * 0.4, 0.73, b * 0.18], 0.045, 0.045, 0x5a3020, { caps: 0, seed: 1 });
      basin(m, 0, 0.76, 0);
    });
    c.solid(-hx + 0.3, up + 0.38, -3.7, 0.25, 0.38, 0.46);
    rocker(m, 1.25, up, -1.15, -0.35 + Math.PI, 0x5a3420);
    c.post(1.25, -1.15, 0.3, 0.9, up);
    // (over the door, to the right, is the room that is let for good: `hotel:mine`, kept clear)
    mark(c, 'hotel:mine', 3.6, up - fl, -1.75, Math.PI);
    if (full) {
      // no more rooms: a cot on the landing
      put(m, -0.2, up, -3.98, 0, () => cot(m, () => bedding(m, 1.8, 0.68, 46, 0x34506a, false)));
      c.solid(-0.2, up + 0.28, -3.98, 0.95, 0.28, 0.36);
      boots(m, 0.95, up, -3.9, 0.4, 2);
    }
    put(m, 0, up, zf - 0.02, Math.PI, () => sconce(m, 1.2, 1.75));
    put(m, 0, up, zf - 0.02, Math.PI, () => sconce(m, -1.2, 1.75));
    c.light(-1.4, up + 1.85, zf - 0.5, 6, 0.9);
    // a lamp over the middle of it, one by the good bed, and flowers with it
    shadeLamp(m, 0.6, up + 2.15, -2.3, up + 3.1, 0x2f6656);
    c.light(0.6, up + 2.0, -2.3, 7.5, 1.35);
    put(m, -2.38, up, -0.62, 0, () => {
      roundTable(m, 0.26);
      cloth(m, 0.26, 0.768);
      oilLamp(m, -0.05, 0.775, 0);
      posy(m, 0.13, 0.775, 0.06, 2, 0.9);
    });
    c.post(-2.38, -0.62, 0.26, 0.78, up);
    c.light(-2.4, up + 1.2, -0.7, 4.5, 0.7, 0);
  }

  // ---- and everybody has come home, or is on their way
  if (full) {
    trunk(m, 1.75, fl, -3.65, -0.4, 0x5a6a5c);
    trunk(m, 2.75, fl, -4.0, 0.2, 0x6a3a2c);
    m.push().translate(0, 0.62, 0);
    trunk(m, 2.7, fl, -4.0, 0.34, 0x4c5a6a);
    m.pop();
    c.solid(2.25, fl + 0.35, -3.9, 1.05, 0.36, 0.42);
    put(m, 1.72, fl + 0.62, -3.65, 0.4, () => hat(m, 0x8a7450, 0.3));
    sack(m, 3.5, fl, -3.95, 5);
    c.post(3.5, -3.95, 0.25, 0.6);
    past(m, () => streamer(m, [-hx, G + 1.9, -5.2], [hx, G + 1.9, -5.2], 0.35, FLAGS)); // (ours: it hangs at head height over the stair, and hardly anybody came up)
    streamer(m, [-hx, fl + 3.0, -4.75], [XS, fl + 3.0, -4.75], 0.22, FLAGS);
    bottle(m, SX - 0.2, fl + 0.52, SZ - 0.5, 7);
  }
  // the hall is high: what lamplight gets up there
  if (!shut) c.light(0.4, G + 0.4, -7.6, 7, open ? 0.5 : 0.28, 0);
}

// ================================================================== the Cattlemens Bank

/** The steel front of the strongroom, `w` by `h`, its face at z = 0, and what is in it; its door hung on its right side. */
function strongroom(c: RoomCtx, w: number, h: number, stage: number): void {
  const { m } = c;
  const steel: Col = 0x47505e;
  const dw = 1.02;
  const dh = 1.9;
  // the plates round the doorway, riveted
  for (const s of [-1, 1]) slab(m, s * (w / 4 + dw / 4), h / 2, -0.06, w / 2 - dw / 2, h, 0.12, shade(steel, s > 0 ? 1 : 0.94), 'xXZ', 0.35);
  slab(m, 0, (h + dh) / 2, -0.06, dw, h - dh, 0.12, steel, 'yZ', 0.35);
  slab(m, 0, h - 0.06, 0.02, w + 0.04, 0.14, 0.06, shade(steel, 1.3), 'xXyYZ', 0.45);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) for (const x of [dw / 2 + 0.07, w / 2 - 0.07]) m.blob(s * x, 0.16 + i * ((h - 0.3) / 7), 0.004, 0.018, 0.018, 0.012, 6, 3, shade(steel, 1.5), 0.6);
  // inside it: three walls and shelves of boxes
  const D = 1.3;
  const ink = shade(steel, 0.35);
  quad(m, [-dw / 2, 0.02, -D], [dw / 2, 0.02, -D], [dw / 2, dh, -D], [-dw / 2, dh, -D], ink, ink, shade(steel, 0.6), shade(steel, 0.6));
  quad(m, [-dw / 2, 0.02, 0], [-dw / 2, 0.02, -D], [-dw / 2, dh, -D], [-dw / 2, dh, 0], ink, ink, shade(steel, 0.5), shade(steel, 0.7));
  quad(m, [dw / 2, 0.02, -D], [dw / 2, 0.02, 0], [dw / 2, dh, 0], [dw / 2, dh, -D], ink, ink, shade(steel, 0.7), shade(steel, 0.5));
  quad(m, [-dw / 2, dh, -D], [dw / 2, dh, -D], [dw / 2, dh, 0], [-dw / 2, dh, 0], ink);
  quad(m, [-dw / 2, 0.02, 0], [dw / 2, 0.02, 0], [dw / 2, 0.02, -D], [-dw / 2, 0.02, -D], shade(steel, 0.5));
  if (stage > 1)
    for (let r = 0; r < 5; r++) {
      const y = 0.16 + r * 0.34;
      slab(m, 0, y - 0.015, -D + 0.24, dw, 0.03, 0.46, shade(steel, 1.1), 'YZ', 0.4);
      for (let i = 0; i < 4; i++) {
        const x = -dw / 2 + 0.13 + i * 0.25;
        if (stage === 2 ? r !== 3 || i !== 1 : stage === 3 && hash1(r * 7 + i * 3) < 0.3) continue;
        // a deposit box, its brass number; at the last stage they are two deep and somebody's silver is out on the shelf
        slab(m, x, y + 0.11, -D + 0.22, 0.21, 0.2, 0.38, shade(i % 2 ? 0x5a3a28 : 0x39464a, 0.9 + 0.3 * hash1(r + i)), 'xXYZ', 0.35);
        slab(m, x, y + 0.13, -D + 0.415, 0.07, 0.045, 0.006, BRASS, 'xXyYZ', 0.85);
      }
    }
  if (stage === 4) for (let i = 0; i < 5; i++) piece(c, 'cast_silver', -0.2 + 0.2 * (i % 3), 0.03 + 0.12 * Math.floor(i / 3), -0.5, 0.1 * i, [0.3, 0.34, 0.4]);
  // the door: shut and papered over, or standing wide
  const door = (): void => {
    slab(m, -dw / 2, dh / 2, 0.08, dw, dh - 0.02, 0.16, shade(steel, 1.12), 'xXyYzZ', 0.5);
    slab(m, -dw / 2, dh / 2, 0.17, dw - 0.2, dh - 0.24, 0.02, shade(steel, 0.9), 'xXyYZ', 0.5);
    for (const y of [0.3, dh - 0.3]) slab(m, -0.02, y, 0.09, 0.1, 0.24, 0.2, shade(steel, 0.7), 'xXyYzZ', 0.5);
    m.push().translate(-dw / 2, dh * 0.54, 0.24);
    const R = 0.2;
    const at = (k: number): V3 => [Math.sin((k / 14) * Math.PI * 2) * R, Math.cos((k / 14) * Math.PI * 2) * R, 0];
    for (let i = 0; i < 14; i++) wire(m, at(i), at(i + 1), 0.02, BRASS, 0.9);
    for (let i = 0; i < 5; i++) wire(m, [0, 0, 0], [Math.sin(i * 1.257) * R * 1.25, Math.cos(i * 1.257) * R * 1.25, 0.01], 0.014, BRASS, 0.9);
    m.blob(0, 0, 0.02, 0.05, 0.05, 0.03, 9, 4, BRASS, 0.9);
    m.pop();
    if (stage === 1) {
      // the Company's paper across the crack, sealed
      m.push().translate(-dw + 0.02, dh * 0.7, 0.19).rotate(0, 0, 0.4);
      slab(m, 0, 0, 0, 0.62, 0.1, 0.004, 0xd9d2bf, 'xXyYZ');
      slab(m, 0, 0, 0.004, 0.07, 0.07, 0.006, 0x9a2018, 'xXyYZ', 0.4);
      m.pop();
    }
  };
  m.push().translate(dw / 2, 0.02, 0).rotate(0, stage === 1 ? 0 : 1.9, 0);
  door();
  m.pop();
}

/**
 * The Cattlemens Bank. A brass grille on a counter from the left wall most of the way over; right of it a gate that
 * stands open, and through it the strongroom, in the eye of whoever comes in. The street's debts hang framed on the right wall.
 */
export function bank(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top, stage } = c;
  const shut = stage === 1;
  const open = stage >= 3;
  const full = stage === 4;
  const wood = shut ? 0x54402f : 0x6e3a24;

  // ---- the counter, its grille and the clerk's window in it
  const CZ = -4.75;
  const [x0, x1] = [-hx, 1.15];
  const L = x1 - x0;
  put(m, (x0 + x1) / 2, fl, CZ, 0, () => counter(m, L, shut ? 0x55483c : 0x6e3a24, 9));
  c.solid((x0 + x1) / 2, fl + 0.52, CZ - 0.27, L / 2 + 0.04, 0.54, 0.36);
  const y0 = fl + COUNTER_TOP;
  const gh = 1.05;
  const brass = shut ? 0x6a5a3c : BRASS;
  put(m, 0, y0, CZ - 0.12, 0, () => {
    const wickets = [-3.0, -0.75];
    let a = x0 + 0.03;
    for (const w of [...wickets, null]) {
      const b = w === null ? x1 - 0.02 : w - 0.34;
      // (rods, with a rail at the foot, at the head and one between)
      for (let x = a; x <= b + 0.001; x += (b - a) / Math.max(1, Math.round((b - a) / 0.11))) wire(m, [x, 0.02, 0], [x, gh, 0], 0.0085, brass, 0.85);
      for (const y of [0.03, 0.72, gh]) wire(m, [a, y, 0], [b, y, 0], 0.014, brass, 0.85);
      if (w !== null) {
        for (const s of [-1, 1]) slab(m, w + s * 0.34, gh / 2, 0, 0.05, gh, 0.06, wood, 'xXyYzZ', 0.3);
        slab(m, w, gh - 0.16, 0, 0.66, 0.3, 0.05, wood, 'xXyYzZ', 0.3);
        slab(m, w, gh - 0.16, 0.028, 0.5, 0.16, 0.004, shut ? 0x4a4238 : 0x1f4a3a, 'Z');
        a = w + 0.34;
      }
    }
    slab(m, (x0 + x1) / 2, gh + 0.05, 0, L, 0.09, 0.12, wood, 'xXyYzZ', 0.3);
  });
  c.solid((x0 + x1) / 2, y0 + gh / 2, CZ - 0.12, L / 2, gh / 2, 0.05);
  if (!shut) c.sign('Teller', -0.75, y0 + gh - 0.16, CZ - 0.088, 0, 0.5, 0.15, { bg: '#1f4a3a' });
  pillar(m, x1 + 0.03, CZ - 0.2, fl, top - 0.02, wood, 0.16);
  c.solid(x1 + 0.03, (fl + top) / 2, CZ - 0.2, 0.09, (top - fl) / 2, 0.09);
  // the rail on from it to the wall, and the little gate, back on its spring
  const GX = 2.35;
  balustrade(m, [GX, fl, CZ - 0.2], [hx, fl, CZ - 0.2], wood, shade(wood, 0.7));
  newel(m, GX, CZ - 0.2, fl, wood);
  c.solid((GX + hx) / 2, fl + 0.5, CZ - 0.2, (hx - GX) / 2, 0.5, 0.06);
  put(m, GX, fl, CZ - 0.24, 0.2 + Math.PI / 2, () => {
    for (const y of [0.16, 0.8]) slab(m, 0.44, y, 0, 0.86, 0.08, 0.04, shade(wood, 1.1), 'xXyYzZ', 0.2);
    for (let i = 0; i < 6; i++) slab(m, 0.08 + i * 0.145, 0.48, 0, 0.035, 0.6, 0.025, shade(wood, 0.8), 'xXzZ', 0.2);
  });
  mark(c, 'bank:keeper', shut || stage === 2 ? -2.6 : -0.75, 0, shut || stage === 2 ? -6.35 : CZ - 0.95);
  mark(c, 'bank:counter', -0.75, 1.1, CZ + 0.1);

  // ---- the strongroom, across the open gate from the door
  const [VX, VW, VZ] = [2.35, 2.3, -8.1];
  put(m, VX, fl, VZ, 0, () => strongroom(c, VW, top - fl - 0.02, stage));
  for (const s of [-1, 1]) slab(m, VX + s * (VW / 2 - 0.02), (fl + top) / 2, (VZ + zb) / 2 - 0.05, 0.08, top - fl, VZ - zb - 0.1, 0x47505e, s > 0 ? 'X' : 'x', 0.35);
  // (a doorway of it is open to look into, not to stand in)
  c.solid(VX, (fl + top) / 2, (VZ + zb) / 2 - 0.05, VW / 2, (top - fl) / 2, (VZ - zb) / 2 + 0.05);
  if (!shut) c.solid(VX + 0.51 + 0.17, fl + 0.95, VZ + 0.52, 0.14, 0.95, 0.5);
  mark(c, 'bank:strongbox', VX - 0.05, 1.0, VZ + 0.3, Math.PI);

  // ---- behind the counter: the cashier's desk, the pigeonholes, the books
  const [DX, DZ] = [-3.15, -7.5];
  put(m, DX, fl, DZ, 0.0, () => {
    desk(m, 1.6, shut ? 0x5a4a3c : 0x6a3420);
    if (shut) {
      candle(m, 0.5, 0.79, 0.05);
      ledger(m, -0.1, 0.79, 0.02, 0.1);
      return;
    }
    ledger(m, 0, 0.79, 0.02, 0.03);
    oilLamp(m, 0.6, 0.79, 0.12, 1.1);
    books(m, -0.6, 0.79, 0.12, 3, 5);
    if (full) papers(m, 0.35, 0.79, -0.12, 6, 8, 0.2, 0.28);
  });
  c.solid(DX, fl + 0.4, DZ, 0.82, 0.4, 0.4);
  put(m, DX, fl, DZ - 0.78, 0.1, () => chair(m));
  c.post(DX, DZ - 0.78, 0.2, 0.95);
  put(m, 0, 0, zb + 0.02, 0, () => {
    m.push().translate(0, fl, 0);
    pigeonholes(m, -3.1, 1.75, 6, 4, shut ? 3 : 23);
    m.pop();
  });
  put(m, -hx, fl, -8.2, Math.PI / 2, () => shelves(m, 1.9, 2.3, shut ? [null, null, 'books', null] : ['boxes', 'books', 'books', 'books'], shut ? 0x54463a : 0x6a3c26, 5));
  c.solid(-hx + 0.19, fl + 1.15, -8.2, 0.2, 1.15, 0.98);
  // the stove in the corner by the rail
  const [sx, sz] = c.flue;
  put(m, sx, fl, sz, -0.6, () => stove(m, top - fl, open));
  c.post(sx, sz, 0.33, 1.1);

  // ---- before the counter: a bench, a place to write, and what the street owes
  if (shut) put(m, -hx + 0.42, fl, -2.3, Math.PI / 2, () => dustSheet(m, 1.7, 0.9, 0.6, 31));
  else piece(c, 'bench', -hx + 0.36, fl, -2.3, Math.PI / 2);
  c.solid(-hx + 0.38, fl + 0.4, -2.3, 0.32, 0.4, 0.88);
  put(m, 3.05, fl, zf - 0.34, Math.PI, () => {
    slab(m, 0, 1.04, 0, 1.3, 0.035, 0.5, shade(wood, 1.15), 'xXyYzZ', 0.25);
    for (const s of [-1, 1]) baulk(m, [s * 0.56, 0, 0], [s * 0.56, 1.02, 0], 0.07, 0.3, wood, { caps: 0, seed: 1 });
    if (!shut) {
      papers(m, -0.2, 1.058, 0.02, 3, 4, 0.2, 0.12);
      m.push().translate(0.34, 1.058, -0.05);
      turned(m, [[0.04, 0], [0.042, 0.03], [0.026, 0.055]], 7, 0x2c3444, 0.4);
      m.pop();
    }
  });
  c.solid(3.05, fl + 0.53, zf - 0.34, 0.66, 0.53, 0.26);
  // five debts, framed: whose, how much, and the Company's stamp (the word PAID is hung over one by game/extras/rooms.ts)
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    for (let i = 0; i < 5; i++) {
      const x = -1.05 - i * 0.6;
      const y = 1.72;
      slab(m, x, y, 0.014, 0.48, 0.6, 0.028, shut ? 0x4a3c30 : 0x3a2016, 'xXyYZ', 0.3);
      pane(m, x - 0.2, x + 0.2, y - 0.26, y + 0.26, 0.03, 0xcfc4a4, 0xddd2b2);
      slab(m, x, y + 0.19, 0.031, 0.3, 0.04, 0.002, 0x2a2018, 'Z');
      for (let k = 0; k < 5; k++) slab(m, x - 0.01 * (k % 2), y + 0.09 - k * 0.05, 0.031, 0.32 - 0.07 * hash1(i * 5 + k), 0.007, 0.002, 0x6a5a48, 'Z');
      slab(m, x + 0.1, y - 0.19, 0.032, 0.1, 0.07, 0.002, 0x8a2a1c, 'Z');
    }
    if (!shut) slab(m, -2.25, 2.14, 0.012, 2.9, 0.02, 0.024, BRASS, 'xXyYZ', 0.7);
  });
  mark(c, 'bank:notes', hx - 0.75, 1.3, -2.25, Math.PI / 2);
  for (let i = 0; i < 5; i++) mark(c, `bank:note:${i}`, hx - 0.036, 1.72, -1.05 - i * 0.6, -Math.PI / 2);
  put(m, -hx, fl, 0, Math.PI / 2, () => {
    if (shut) slab(m, 2.3, 1.95, 0.004, 1.1, 0.75, 0.004, 0xa8a08a, 'Z');
    else picture(m, 2.3, 1.95, 1.1, 0.75, 33);
  });

  if (shut) {
    blownIn(m, -2.9, fl, zf - 0.02, Math.PI, 2.2, 0.7, 24);
    blownIn(m, 2.9, fl, zf - 0.02, Math.PI, 2.0, 0.6, 27);
    for (let i = 0; i < 16; i++) papers(m, -2.6 + 5 * hash1(i * 3), fl, -0.9 - 8 * hash1(i * 7 + 1), 1, i, 0.2, 0.28);
    for (let i = 0; i < 3; i++) lot(m, -3.4 + i * 1.6, fl + 0.7, CZ + 0.03);
    // the drawer they emptied on the floor
    crate(m, 0.1, -6.8, fl, 0.5, 0.5);
    c.solid(0.1, fl + 0.25, -6.8, 0.3, 0.25, 0.3);
    c.light(DX + 0.5, fl + 1.2, DZ + 0.15, 5, 0.9);
    c.light(1.6, fl + 1.8, -6.4, 5, 0.3, 0);
    c.light(0.8, fl + 1.9, -2.2, 5.5, 0.34, 0);
  } else if (stage === 2) {
    // the windows are boarded yet: they are at it behind them, by lamplight
    scaffold(c, 3.0, -2.5, Math.PI / 2, 2.0, 0.8);
    paintPot(m, 3.0, fl + 0.82, -2.0, 0xc2b79a);
    paintPot(m, 2.4, fl, -1.6, 0x4a5a5c);
    piece(c, 'broom', -1.6, fl, -1.0, 0.8);
    piece(c, 'ladder', -hx + 0.6, fl, -3.95, Math.PI / 2);
    put(m, -1.0, fl, -2.7, 0.2, () => {
      dustSheet(m, 1.0, 0.18, 0.7, 41);
    });
    for (const [x, z, s] of [[-0.3, -6.6, 0.6], [0.35, -7.1, 0.5], [-0.25, -6.6, 0.4]] as const) crate(m, x, z, s === 0.4 ? fl + 0.6 : fl, s, x);
    c.solid(-0.1, fl + 0.4, -6.8, 0.6, 0.4, 0.6);
    company(c, 'bank', 'work', 0, 2.25, -2.4, Math.PI / 2);
    shadeLamp(m, -0.8, fl + 2.15, -5.9, top);
    c.light(-0.8, fl + 2.0, -5.9, 6.5, 1.1);
    c.light(1.6, fl + 1.9, -2.6, 5, 0.6, 0);
  } else {
    clockOn(m, 0, fl + 2.75, zb + 0.03);
    // (well out over the floor and higher than the board: hung before it, its glow washed the word out)
    shadeLamp(m, -2.05, fl + 2.45, CZ + 0.75, top);
    c.light(-2.05, fl + 2.3, CZ + 0.75, 7.5, 1.3, 0.6);
    shadeLamp(m, 1.75, fl + 2.35, -6.6, top, 0x3a3a34);
    c.light(1.75, fl + 2.2, -6.6, 6, 1.0);
    rug(m, 0.2, fl, -2.5, 1.5, 3.2, 0x2f4a5a, 0xc8a868);
    // on the counter: the scales, the stamp, a queue's worth of paper
    put(m, 0, y0, CZ - 0.45, 0, () => {
      scales(m, -2.1, 0, 0);
      papers(m, -0.75, 0, 0.1, 3, 17, 0.2, 0.12);
      goods(m, -4.1, -3.5, 0, 0.1, 'books', 8, 0.3);
    });
    // whoever has business there: one who has come to look at it, and then a queue
    company(c, 'bank', 'talk', 0, -0.75, -3.92, Math.PI);
    if (full) {
      company(c, 'bank', 'lean', 1, -0.85, -2.95, Math.PI - 0.2);
      company(c, 'bank', 'talk', 2, -1.75, -2.1, 0.7);
      company(c, 'bank', 'lean', 3, -1.15, -1.55, 0.7 + Math.PI);
      trunk(m, 3.75, fl, -3.6, -1.4, 0x4c5a6a);
      c.solid(3.8, fl + 0.32, -3.6, 0.3, 0.32, 0.5);
      for (const [x, z, s] of [[-3.7, -3.6, 1], [-3.3, -3.75, 2], [-3.55, -3.35, 3]] as const) sack(m, x, fl, z, s, 0.8);
      c.solid(-3.55, fl + 0.25, -3.6, 0.45, 0.25, 0.35);
      streamer(m, [-hx, top - 0.35, -1.5], [hx, top - 0.35, -3.2], 0.25, FLAGS);
      put(m, 0, 0, zf - 0.02, Math.PI, () => pegs(m, 3.85, fl + 1.72, 3, 12));
      for (let i = 0; i < 3; i++) piece(c, 'sack', 0.2 + i * 0.42, fl, -9.3 + 0.2 * (i % 2), i, [0.8, 0.8, 0.8], [0.9, 0.86, 0.78]);
      c.solid(0.62, fl + 0.3, -9.25, 0.5, 0.3, 0.25);
    }
  }
}

function clockOn(m: MeshBuilder, x: number, y: number, z: number): void {
  m.push().translate(x, y, z);
  clock(m, 0, 0, 10.2);
  m.pop();
}

// ================================================================== the Assay Office

/** The assayer's furnace: brick, waist high with a hood over it, iron doors in its face to +z; `hot`: they stand open on the coals. */
function furnace(m: MeshBuilder, pipe: number, hot: boolean): void {
  const [w, h, d] = [1.25, 1.12, 0.95];
  const rows = 9;
  for (let r = 0; r < rows; r++) {
    const y = (h * r) / rows;
    const n = 5;
    for (const [len, yaw, off] of [[w, 0, d / 2], [d, Math.PI / 2, w / 2], [d, -Math.PI / 2, w / 2]] as const) {
      m.push().rotate(0, yaw, 0);
      for (let i = 0; i <= n; i++) {
        const a = Math.max(-len / 2, -len / 2 + ((i - (r % 2) * 0.5) * len) / n);
        const b = Math.min(len / 2, -len / 2 + ((i + 1 - (r % 2) * 0.5) * len) / n);
        if (b - a < 0.02) continue;
        const c = shade(mixCol(0x8a4630, 0x5a3a30, hash1(r * 13 + i * 5 + yaw)), 0.86 + 0.3 * hash1(r * 3 + i * 7));
        pane(m, a + 0.006, b - 0.006, y + 0.006, y + h / rows - 0.006, off + 0.008, shade(c, 0.9), c);
      }
      pane(m, -len / 2, len / 2, 0, h, off, 0x4a4038);
      m.pop();
    }
  }
  slab(m, 0, h + 0.03, 0, w + 0.06, 0.06, d + 0.06, 0x7a6a5c, 'xXyYzZ');
  // the mouth, and its two doors
  const glow = hot ? ([3.4, 1.3, 0.32] as const) : null;
  pane(m, -0.27, 0.27, 0.42, 0.86, d / 2 + 0.014, glow ? [glow[0], glow[1], glow[2]] : 0x17110e, glow ? [2.0, 0.6, 0.14] : 0x221a16);
  if (hot) for (let i = 0; i < 7; i++) m.blob(-0.2 + 0.066 * i, 0.46, d / 2 + 0.02, 0.05, 0.05, 0.02, 6, 3, i % 2 ? [2.6, 0.8, 0.2] : 0x3a1a10);
  for (const s of [-1, 1]) {
    m.push().translate(s * 0.28, 0.64, d / 2 + 0.02).rotate(0, hot ? s * 1.9 : 0, 0);
    slab(m, -s * 0.14, 0, 0.012, 0.27, 0.46, 0.03, 0x3a383a, 'xXyYzZ', 0.4);
    slab(m, -s * 0.23, 0, 0.04, 0.03, 0.09, 0.03, 0x5a5654, 'xXyYZ', 0.5);
    m.pop();
    slab(m, s * 0.3, 0.64, d / 2 + 0.012, 0.07, 0.56, 0.02, 0x2e2c2e, 'xXyYZ', 0.4);
  }
  slab(m, 0, 0.18, d / 2 + 0.012, 0.42, 0.16, 0.01, 0x17110e, 'xXyYZ');
  // the hood, and the pipe out of it
  const [y0, y1] = [h + 0.62, h + 1.1];
  const lo: V3[] = [[-w / 2, y0, d / 2], [w / 2, y0, d / 2], [w / 2, y0, -d / 2], [-w / 2, y0, -d / 2]];
  const hi: V3[] = [[-0.12, y1, 0.12], [0.12, y1, 0.12], [0.12, y1, -0.12], [-0.12, y1, -0.12]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(m, lo[i]!, lo[j]!, hi[j]!, hi[i]!, 0x3c3a3c, 0x3c3a3c, 0x575252, 0x575252, 0.35);
    quad(m, lo[j]!, lo[i]!, hi[i]!, hi[j]!, 0x201c1c);
  }
  for (const s of [-1, 1]) baulk(m, [s * (w / 2 - 0.04), h + 0.05, d / 2 - 0.04], [s * (w / 2 - 0.04), y0, d / 2 - 0.04], 0.04, 0.04, 0x2e2c2e, { caps: 0, seed: 1 });
  m.push().translate(0, y1 - 0.02, 0);
  turned(m, [[0.12, 0], [0.12, pipe - y1 + 0.02]], 9, 0x34302e, 0.4, false, 0);
  m.pop();
}

/** A row of clay crucibles, some with a bead of metal still in them. */
function crucibles(m: MeshBuilder, x: number, y: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) {
    m.push().translate(x + i * 0.13, y, z + 0.03 * (i % 2));
    turned(m, [[0.028, 0], [0.05, 0.1]], 8, 0xb08a68, 0, false, 0);
    turned(m, [[0.044, 0.095], [0.02, 0.06]], 8, i % 3 ? 0x4a3a30 : 0xc8c8c0, i % 3 ? 0 : 0.9, true);
    m.pop();
  }
}

/** A chest of shallow drawers for maps, its top a table to spread one on; its face to +z. */
function planChest(m: MeshBuilder, w: number, h: number, d: number, col: Col, pulled: number): void {
  slab(m, 0, h / 2, 0, w, h - 0.04, d, shade(col, 0.8), 'xXzZ', 0.15);
  slab(m, 0, h, 0, w + 0.06, 0.04, d + 0.05, shade(col, 1.15), 'xXyYzZ', 0.25);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const y = 0.09 + ((h - 0.14) * (i + 0.5)) / n;
    const out = (pulled >> i) & 1 ? 0.22 : 0;
    slab(m, 0, y, d / 2 + 0.01 + out / 2, w - 0.07, (h - 0.14) / n - 0.015, 0.024 + out, shade(col, 0.96 + 0.1 * hash1(i)), 'xXyYZ', 0.2);
    for (const s of [-1, 1]) slab(m, s * w * 0.28, y, d / 2 + 0.03 + out, 0.1, 0.022, 0.02, BRASS, 'xXyYZ', 0.8);
  }
}

/** A survey sheet pinned flat: contour on contour, a grid, one corner lifting. */
function surveySheet(m: MeshBuilder, x: number, y: number, z: number, yaw: number, w: number, d: number, seed: number): void {
  put(m, x, y, z, yaw, () => {
    slab(m, 0, 0.002, 0, w, 0.004, d, 0xddd0a8, 'xXYzZ');
    const seg = (a: number, b: number, e: number, f: number, r: number, k: Col): void => {
      const l = Math.hypot(e - a, f - b) || 1;
      const [nx, nz] = [(-(f - b) / l) * r, ((e - a) / l) * r];
      quad(m, [a + nx, 0.0055, b + nz], [e + nx, 0.0055, f + nz], [e - nx, 0.0055, f - nz], [a - nx, 0.0055, b - nz], k);
      quad(m, [a - nx, 0.0055, b - nz], [e - nx, 0.0055, f - nz], [e + nx, 0.0055, f + nz], [a + nx, 0.0055, b + nz], k);
    };
    for (let k = 0; k < 5; k++) {
      const n = 14;
      const p = (i: number): [number, number] => {
        const a = (i / n) * Math.PI * 2;
        const r = (0.09 + 0.075 * k) * (1 + 0.25 * Math.sin(a * 2 + seed) + 0.12 * Math.sin(a * 5 + seed * 2));
        return [Math.max(-w / 2 + 0.02, Math.min(w / 2 - 0.02, Math.cos(a) * r * (w / d) * 0.9)), Math.max(-d / 2 + 0.02, Math.min(d / 2 - 0.02, Math.sin(a) * r * 1.0))];
      };
      for (let i = 0; i < n; i++) seg(...p(i), ...p(i + 1), 0.0025, k % 2 ? 0x9a5a3a : 0x7a4a34);
    }
    seg(-w * 0.4, d * 0.3, w * 0.1, d * 0.05, 0.005, 0x4a6a80);
    seg(w * 0.1, d * 0.05, w * 0.42, -d * 0.36, 0.006, 0x4a6a80);
  });
}

/**
 * The Assay Office. The counter to the left with the balance on it, a wall of samples, the furnace at the back with its
 * doors open on the coals; to the right the chest where the surveys lie, and the way through to the yard.
 */
export function assay(c: RoomCtx): void {
  const { m, fl, hx, zb, zf, top, stage } = c;
  const shut = stage === 1;
  const open = stage >= 3;
  const full = stage === 4;
  const wood = shut ? 0x54453a : 0x6a4c30;

  // ---- the counter
  const CZ = -3.3;
  const L = 4.1;
  const cx = -hx + L / 2 + 0.03;
  put(m, cx, fl, CZ, 0, () => {
    counter(m, L, shut ? 0x54463a : 0x6e5030, 12);
    const y = COUNTER_TOP;
    if (shut) {
      papers(m, 0.4, y, -0.25, 4, 9, 0.21, 0.29);
      lot(m, 0.9, y - 0.3, 0.02);
      lot(m, -1.0, y - 0.26, 0.02);
      return;
    }
    // the balance in its glass case
    put(m, -0.25, y, -0.27, 0, () => {
      slab(m, 0, 0.02, 0, 0.62, 0.04, 0.36, 0x4a2616, 'xXyYzZ', 0.35);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) slab(m, sx * 0.295, 0.29, sz * 0.165, 0.022, 0.5, 0.022, 0x5a3020, 'xXzZ', 0.35);
      slab(m, 0, 0.55, 0, 0.64, 0.03, 0.38, 0x4a2616, 'xXyYzZ', 0.35);
      m.push().translate(0, 0.04, 0).scale(0.82);
      scales(m, 0, 0, 0);
      m.pop();
    });
    piece(c, 'assay_tray', 0.85, y, -0.24, 0.15);
    if (open) piece(c, 'split_geode', 1.45, y, -0.2, 0.5);
    if (open) piece(c, 'native_ore', -1.25, y, -0.26, 0.4, [0.7, 0.7, 0.7]);
    if (stage === 2) crate(m, 1.35, -0.28, y, 0.42, 0.3);
    if (full) for (let i = 0; i < 4; i++) piece(c, 'sack', 1.15 + 0.2 * i, y, -0.44 + 0.06 * (i % 2), i, [0.42, 0.4, 0.42], [0.95, 0.88, 0.76]);
  });
  c.solid(cx, fl + 0.5, CZ - 0.27, L / 2 + 0.05, 0.52, 0.36);
  mark(c, 'assay:keeper', shut ? 1.4 : cx + 0.35, 0, CZ - 1.05);
  mark(c, 'assay:counter', cx + 0.35, 1.0, CZ + 0.15);

  // ---- the furnace and the bench beside it
  const [fx, fz] = c.flue;
  put(m, fx + 0.12, fl, fz, 0, () => furnace(m, top - fl, open));
  c.solid(fx + 0.12, fl + 0.56, fz, 0.66, 0.6, 0.5);
  if (open) c.light(fx + 0.12, fl + 0.85, fz + 0.95, 4.5, 1.0, 0);
  put(m, -0.95, fl, zb + 0.34, 0, () => {
    slab(m, 0, 0.88, 0, 2.3, 0.07, 0.62, shade(wood, 1.1), 'xXyYzZ', 0.15);
    for (const x of [-1.05, 0, 1.05]) for (const z of [-0.24, 0.24]) baulk(m, [x, 0, z], [x, 0.85, z], 0.09, 0.09, shade(wood, 0.84), { caps: 0, seed: 3 });
    slab(m, 0, 0.24, 0, 2.2, 0.04, 0.54, shade(wood, 0.8), 'xXyYZ');
    if (shut) {
      crucibles(m, -0.3, 0.915, 0, 2);
      return;
    }
    crucibles(m, -0.95, 0.915, 0.05, open ? 6 : 3);
    piece(c, 'assay_tray', 0.25, 0.915, 0.05, -0.1);
    // acids, stoppered
    for (let i = 0; i < 5; i++) bottle(m, 0.7 + i * 0.1, 0.915, -0.12, 60 + i, 0.8);
    goods(m, -1.0, 1.0, 0.26, 0.2, 'boxes', 14, 0.5);
    if (open) for (let i = 0; i < 3; i++) piece(c, 'cast_silver', 0.62 + 0.13 * i, 0.915, 0.18, 0.2 * i, [0.14, 0.16, 0.2]);
  });
  c.solid(-0.95, fl + 0.46, zb + 0.34, 1.16, 0.46, 0.32);

  // ---- samples down the left wall: a drawer to a claim
  put(m, -hx, fl, -5.35, Math.PI / 2, () => {
    const [w, h] = [1.7, 2.1];
    slab(m, 0, h / 2, 0.15, w, h, 0.3, shade(wood, 0.7), 'xXYZ', 0.1);
    for (let r = 0; r < 7; r++) for (let i = 0; i < 6; i++) {
      const [x, y] = [-w / 2 + (w * (i + 0.5)) / 6, 0.14 + r * 0.28];
      const out = shut && hash1(r * 7 + i * 13) < 0.4 ? 0.12 + 0.1 * hash1(i) : 0;
      slab(m, x, y + 0.12, 0.31 + out / 2, w / 6 - 0.03, 0.23, 0.02 + out, shade(wood, 0.95 + 0.2 * hash1(r * 5 + i)), 'xXyYZ', 0.15);
      slab(m, x, y + 0.08, 0.325 + out, 0.05, 0.03, 0.016, BRASS, 'xXyYZ', 0.8);
      slab(m, x, y + 0.165, 0.3215 + out, 0.12, 0.05, 0.002, 0xd8ccac, 'Z');
    }
    if (!shut) for (let i = 0; i < 6; i++) m.blob(-0.68 + i * 0.27, h + 0.06, 0.16, 0.09, 0.075, 0.08, 6, 4, [0x8a7a6a, 0xa8a49c, 0x6a5a6a, 0x9a6a3a][i % 4]!, i % 2 ? 0.6 : 0.15);
  });
  c.solid(-hx + 0.17, fl + 1.05, -5.35, 0.18, 1.05, 0.88);
  // bottom row, last drawer: it does not go all the way in
  mark(c, 'assay:drawer', -hx + 0.75, 0.6, -5.95, -Math.PI / 2);

  // ---- the surveys, right of the door
  put(m, hx - 0.42, fl, -1.75, -Math.PI / 2, () => {
    planChest(m, 1.7, 0.98, 0.74, shut ? 0x5c4a3a : 0x7a5434, shut ? 0b010110 : full ? 0b000100 : 0);
    if (shut) return;
    surveySheet(m, 0.05, 1.0, 0.02, 0.06, 1.15, 0.62, 2);
    for (const [x, z] of [[-0.5, -0.24], [0.6, 0.26]] as const) m.blob(x, 1.025, z, 0.045, 0.03, 0.04, 6, 4, 0x8a8078, 0.2);
    for (let i = 0; i < 3; i++) m.rod([-0.8, 1.035 + 0.03 * (i === 2 ? 1.5 : 0), -0.3 + i * 0.06], [-0.1, 1.035 + 0.03 * (i === 2 ? 1.5 : 0), -0.31 + i * 0.06], 0.028, 0.028, 7, shade(0xd8cba2, 0.9 + 0.1 * i));
  });
  c.solid(hx - 0.42, fl + 0.5, -1.75, 0.39, 0.5, 0.88);
  mark(c, 'assay:surveys', hx - 1.05, 1.0, -1.75, Math.PI / 2);
  put(m, hx, fl, 0, -Math.PI / 2, () => {
    if (shut) slab(m, -5.6, 1.75, 0.004, 1.9, 1.3, 0.004, 0x968a70, 'Z');
    else wallMap(m, -5.6, 1.75, 1.8, 1.2);
  });
  put(m, 0, 0, zf - 0.02, Math.PI, () => pegs(m, 3.4, fl + 1.72, shut ? 1 : 3, 15));

  if (shut) {
    blownIn(m, -2.4, fl, zf - 0.02, Math.PI, 2.0, 0.7, 44);
    blownIn(m, 2.4, fl, zf - 0.02, Math.PI, 1.8, 0.6, 47);
    for (let i = 0; i < 12; i++) papers(m, -2.6 + 5.4 * hash1(i * 3 + 1), fl, -0.8 - 6.4 * hash1(i * 7 + 2), 1, i + 40, 0.2, 0.28);
    crate(m, 2.7, -4.7, fl, 0.7, 0.2);
    crate(m, 3.1, -5.45, fl, 0.6, 0.7);
    crate(m, 2.75, -4.75, fl + 0.7, 0.5, 0.5);
    c.solid(2.85, fl + 0.45, -4.95, 0.55, 0.5, 0.75);
    lot(m, 2.7, fl + 0.4, -4.33);
    put(m, -1.7, fl, -1.6, 0.4, () => dustSheet(m, 0.9, 0.7, 0.8, 51));
    c.post(-1.7, -1.6, 0.45, 0.7);
    // (nobody is in at the first stage: what light there is comes through the boards)
    c.light(0.4, fl + 1.9, -2.6, 6, 0.42, 0);
  } else if (stage === 2) {
    crate(m, 2.7, -4.7, fl, 0.7, 0.2);
    crate(m, 3.0, -5.45, fl, 0.6, 0.7);
    c.solid(2.85, fl + 0.35, -4.95, 0.5, 0.35, 0.75);
    shavings(m, 1.9, fl, -4.6, 3);
    piece(c, 'ladder', -hx + 0.6, fl, -6.3, Math.PI / 2);
    paintPot(m, -1.6, fl, -1.0, 0x2f5a44);
    put(m, -2.4, fl, -1.3, 0.2, () => dustSheet(m, 0.9, 0.2, 0.7, 53));
    shadeLamp(m, cx + 0.4, fl + 2.1, CZ - 0.3, top);
    c.light(cx + 0.4, fl + 1.95, CZ, 6.5, 1.1);
  } else {
    shadeLamp(m, cx + 0.4, fl + 2.1, CZ - 0.3, top);
    c.light(cx + 0.4, fl + 1.95, CZ, 7, 1.2);
    shadeLamp(m, hx - 0.7, fl + 2.05, -1.75, top, 0x3a3a34);
    c.light(hx - 0.8, fl + 1.9, -1.75, 4.5, 0.8);
    piece(c, 'quartz_spear', -hx + 0.5, fl, -0.75, 0.3, [0.9, 0.9, 0.9]);
    c.post(-hx + 0.5, -0.75, 0.3, 0.9);
    if (full) company(c, 'assay', 'lean', 1, -0.55, -2.35, Math.PI + 0.5);
    company(c, 'assay', 'talk', 0, cx + 0.55, -2.4, Math.PI);
    if (full) {
      company(c, 'assay', 'talk', 2, 2.3, -1.75, Math.PI / 2);
      for (const [x, z, s] of [[2.75, -4.55, 1], [3.2, -4.9, 2], [2.85, -5.15, 3], [3.3, -5.45, 4]] as const) sack(m, x, fl, z, s);
      c.solid(3.05, fl + 0.3, -5.0, 0.5, 0.3, 0.65);
      piece(c, 'pick', -1.35, fl, zf - 0.25, 0.4);
      piece(c, 'seam_chip', -2.5, fl, -1.75, 0.5, [0.9, 0.9, 0.9]);
      c.post(-2.5, -1.75, 0.4, 0.7);
      streamer(m, [-hx, top - 0.3, -1.2], [hx, top - 0.3, -2.4], 0.22, FLAGS);
      piece(c, 'crate_open', 2.95, fl, -6.0, 0.3, [0.8, 0.8, 0.8]);
      c.solid(2.95, fl + 0.2, -6.0, 0.36, 0.22, 0.3);
    }
  }
}
