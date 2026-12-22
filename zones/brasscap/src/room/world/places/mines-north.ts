// The north workings under Brasscap: the Hollow and Candlewick, the Pump House, the Sump, the Singing Cave.
import { tbox, trod } from '../props/joinery.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { chamber, galleryPath } from '../mines.ts';
import type { KeepOut } from '../scatter.ts';
import { WOOD, barrel, crate, lanternBody } from '../props/town.ts';
import type { bench } from '../props/town.ts';
import { bowlY, emit, flat, inAir, reach, roofY, rubble, sagLine, shaftStation, toolRack, tube } from './mines-south.ts';
import { chamberLamps, hang, oreCart } from './workings.ts';

type V3 = [number, number, number];

const TIM: Col = 0x5a4130;
const TIM_D: Col = 0x46321f;
const PLANK: Col = 0x8a6a48;
const IRON: Col = 0x2f2c2a;
const RUST: Col = 0x6a3d2a;
/** The pump house's mains: cast iron in red lead, gone dark. */
const RED_LEAD: Col = 0x5e1b19;
const TIN: Col = 0x7f8388;
const CANVAS: Col = 0xcfc3a4;
const ROCK: Col = 0x8a7462;
const ROCK_D: Col = 0x5e4e44;
const ORE: Col = 0x6a5a52;
const BRASS: Col = 0xc9973a;
const FLAME: Col = [6.5, 3.4, 1.0];
const CANDLE: Col = [7.5, 4.4, 1.3];
const GLOW: Col = [3.4, 2.0, 0.75];
const GLOW_DIM: Col = [1.7, 0.95, 0.36];
const EMBER: Col = [5.5, 1.7, 0.4];
const FILL = 0xffc890;
/**
 * Lantern glass, amber and red: the middle of it burns pale, with some blue in its light, and the
 * panes above and below it stay amber. (At 6.5, 3.4, 1.0 there was no blue in it at all: every pane
 * burned out to one saturated yellow, and a string of lanterns was a string of yellow blots.)
 */
const GLASS: Col = [3.0, 2.05, 1.05]; // (amber: at 3.15, 2.3, 2.0 the critic read the glass as white, 251,226,200 against a painted 242,201,99)
const GLASS_R: Col = [4.2, 1.25, 0.95];
const CLOTH: Col[] = [0x9a3a2c, 0x4f6478, 0xd8ccb4, 0xb8893a, 0x4f6b54, 0x6e5a7a, 0xc9bfa6, 0x7a4a3a];
const WALLS: Col[] = [WOOD.grey, WOOD.raw, WOOD.tan, 0x7a5a44, 0x6f6a5c, WOOD.red, 0x8a7a5e];
const DOORS: Col[] = [0x4f6b54, 0x4f6478, 0x8c3a2a, 0xb8893a, 0x3d5a5e, 0x6a4a34];

/** A steady random number in [0, 1) from any number. */
const R = (n: number): number => hash1(Math.round(n * 131.7) + 977);
const pick = <T>(a: T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))]!;

/** The builder with world x/z as its own x/z and y measured up from `y` (a chamber's floor). */
function stage(d: Dresser, x: number, z: number, y: number, fn: (m: MeshBuilder) => void): void {
  const m = d.at(x, z, 0, y);
  m.translate(-x, 0, -z);
  fn(m);
  m.pop();
}

/** A lit lantern hung at a point of the frame, with its light: the workings' `hang`, with glass that keeps its colour. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, radius = 15): void {
  lanternBody(m, x, y - 0.06, z, true, 0.11, 1, GLASS);
  d.lamps.push({ pos: m.xf(x, y - 0.06, z), color: 0xffa550, radius, flicker: 0.14 });
}

/** Drop an instance of a kind at a point of the frame `m` is in. */
function put(d: Dresser, m: MeshBuilder, kind: string, x: number, y: number, z: number, scale = 1, tint = 1): void {
  const p = m.xf(x, y, z);
  d.put(kind, p.x, p.y, p.z, R(p.x * 3.1 + p.z * 1.7) * 6.28, scale, tint);
}

/** Upright boards on the plane z = 0 of the frame, facing +z, one quad each. `y1` may vary along x. */
function boards(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number | ((x: number) => number), col: Col, seed: number, bw = 0.3, ragged = 0, both = false): void {
  const n = Math.max(1, Math.round((x1 - x0) / bw));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w;
    const b = a + w;
    const c = shade(col, 0.72 + 0.42 * R(seed * 7.3 + i * 3.7));
    const drop = ragged * R(seed * 1.9 + i * 5.3);
    const ya = (typeof y1 === 'number' ? y1 : y1(a)) - drop;
    const yb = (typeof y1 === 'number' ? y1 : y1(b)) - drop;
    const i0 = m.vert(a, y0, 0, shade(c, 0.8), 0);
    const i1 = m.vert(b, y0, 0, shade(c, 0.8), 0);
    const i2 = m.vert(b, yb, 0, c, 0);
    const i3 = m.vert(a, ya, 0, c, 0);
    m.quadI(i0, i1, i2, i3);
    if (both) m.quadI(i1, i0, i3, i2);
  }
}

/** A plank floor with its top at y: boards `bw` wide laid side by side along x (or along z), each `len` long. */
function planks(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, alongZ: boolean, seed: number, col: Col = PLANK, bw = 0.32): void {
  const span = alongZ ? x1 - x0 : z1 - z0;
  const n = Math.max(1, Math.round(span / bw));
  const w = span / n;
  for (let i = 0; i < n; i++) {
    const c = shade(col, 0.7 + 0.4 * R(seed * 3.3 + i * 7.1));
    const j = (R(seed + i * 2.3) - 0.5) * 0.08;
    if (alongZ) m.box(x0 + (i + 0.5) * w, y - 0.04, (z0 + z1) / 2 + j, w - 0.02, 0.08, z1 - z0, c, 0);
    else m.box((x0 + x1) / 2 + j, y - 0.04, z0 + (i + 0.5) * w, x1 - x0, 0.08, w - 0.02, c, 0);
  }
}

/** A ladder between two points; `nx, nz` is the direction its rungs run. */
function ladder(m: MeshBuilder, a: V3, b: V3, nx: number, nz: number, w = 0.46): void {
  for (const s of [-1, 1]) trod(m, [a[0] + nx * w * 0.5 * s, a[1], a[2] + nz * w * 0.5 * s], [b[0] + nx * w * 0.5 * s, b[1], b[2] + nz * w * 0.5 * s], 0.035, 0.035, TIM);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.floor(len / 0.32);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    m.rod([x - nx * w * 0.5, y, z - nz * w * 0.5], [x + nx * w * 0.5, y, z + nz * w * 0.5], 0.022, 0.022, 3, shade(PLANK, 0.9), 0);
  }
}

/** A solid flight of steps climbing along local +z from (x, y, z). Returns its run. */
function flight(d: Dresser, x: number, y: number, z: number, yaw: number, rise: number, width = 1.3, rail: -1 | 0 | 1 = 1, seed = 1): number {
  const n = Math.ceil(rise / 0.25);
  const RISE = rise / n;
  const RUN = 0.32;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (let i = 0; i < n; i++) tbox(m, 0, (i + 1) * RISE - 0.04, (i + 0.5) * RUN, width, 0.08, RUN + 0.05, shade(PLANK, 0.72 + 0.36 * R(seed * 9 + i * 3.1)));
      for (const sx of [-1, 1]) {
        trod(m, [(sx * width) / 2, -0.12, -0.1], [(sx * width) / 2, rise - 0.14, n * RUN], 0.09, 0.09, TIM);
        tbox(m, (sx * width) / 2, rise * 0.25 - 0.2, n * RUN * 0.5, 0.11, rise * 0.5 + 0.4, 0.11, TIM_D);
        tbox(m, (sx * width) / 2, rise * 0.5 - 0.2, n * RUN - 0.1, 0.12, rise + 0.3, 0.12, TIM_D);
      }
      if (rail !== 0) {
        const rx = (rail * width) / 2;
        trod(m, [rx, 0.95, 0], [rx, rise + 0.98, n * RUN], 0.04, 0.04, shade(TIM, 1.2));
        for (let i = 0; i <= n; i += 4) tbox(m, rx, i * RISE + 0.45, i * RUN, 0.07, 1.0, 0.07, TIM);
      }
    },
    y,
  );
  for (let i = 0; i < n; i++) d.solid(x, z, yaw, y, 0, (i + 1) * RISE - 0.3, (i + 0.5) * RUN, width / 2, 0.3, RUN / 2 + 0.02);
  return n * RUN;
}

/** A sagging rope from a to b (world, absolute y) with lanterns hung along it. */
function swag(d: Dresser, a: V3, b: V3, sag: number, step = 1.5, seed = 1, red = 0.14): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(3, Math.round(L / step));
  const m = d.at(a[0], a[2], 0, a[1]);
  m.translate(-a[0], -a[1], -a[2]);
  let prev: V3 = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    m.rod(prev, p, 0.018, 0.018, 3, 0x2a221c, 0);
    if (i < n) d.put(R(seed * 5.1 + i * 3.3) < red ? 'mn_bulb_r' : 'mn_bulb', p[0], p[1], p[2], R(i + seed) * 6, 1.05 + 0.5 * R(seed * 2.7 + i * 1.3));
    prev = p;
  }
  m.pop();
}

/** A washing line between two points of the frame, hung with shirts, sheets and long johns. */
function washing(m: MeshBuilder, a: V3, b: V3, seed: number, sag = 0.22): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const L = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const n = Math.max(2, Math.round(L / 0.85));
  let prev: V3 = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + dx * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + dz * t];
    m.rod(prev, p, 0.012, 0.012, 3, 0x8a7a5a, 0);
    if (i < n && R(seed * 3.7 + i) > 0.18) {
      const r = R(seed * 9.1 + i * 2.3);
      const c = shade(pick(CLOTH, R(seed * 1.3 + i * 7.7)), 0.85 + 0.25 * R(i + seed));
      m.push().translate(p[0], p[1], p[2]).rotate((R(i * 3 + seed) - 0.5) * 0.25, yaw, 0);
      if (r < 0.3) {
        // a sheet
        m.box(0, -0.48, 0, 0.74, 0.95, 0.02, shade(CANVAS, 0.5 + 0.18 * R(i)), 0); // (dingy: bright, a sheet by a lantern read as a lit window)
      } else if (r < 0.62) {
        // a shirt: body and two sleeves
        m.box(0, -0.33, 0, 0.42, 0.62, 0.025, c, 0);
        for (const s of [-1, 1]) m.box(s * 0.3, -0.2, 0, 0.2, 0.34, 0.02, shade(c, 0.9), 0);
      } else if (r < 0.85) {
        // long johns
        m.box(0, -0.25, 0, 0.36, 0.48, 0.025, 0x9a3a2c, 0);
        for (const s of [-1, 1]) m.box(s * 0.11, -0.78, 0, 0.14, 0.6, 0.02, 0x8c3428, 0);
      } else {
        // a pair of socks, a rag
        for (const s of [-1, 1]) m.box(s * 0.12, -0.17, 0, 0.09, 0.32, 0.02, shade(c, 0.8), 0);
      }
      m.pop();
    }
    prev = p;
  }
}

/** A stalagmite standing on the frame's floor (faceted, a little crooked). */
function stalagmite(m: MeshBuilder, x: number, z: number, r: number, h: number, seed: number, col: Col = ROCK): void {
  const lean = (k: number) => (R(seed * 3.1 + k) - 0.5) * r * 0.5;
  m.loft(
    [
      { p: [x, -0.4, z], rx: r * 1.15, rz: r * 1.05, col: shade(col, 0.7) },
      { p: [x + lean(1), h * 0.16, z + lean(2)], rx: r * 0.82, rz: r * 0.78, col: shade(col, 0.86), twist: 0.3 },
      { p: [x + lean(3), h * 0.45, z + lean(4)], rx: r * 0.52, rz: r * 0.5, col, twist: 0.7 },
      { p: [x + lean(5), h * 0.78, z + lean(6)], rx: r * 0.26, rz: r * 0.24, col: shade(col, 1.15), twist: 1.0 },
      { p: [x + lean(7), h, z + lean(8)], rx: r * 0.05, rz: r * 0.05, col: shade(col, 1.3), twist: 1.2 },
    ],
    6,
    false,
    true,
  );
}

function sack(m: MeshBuilder, x: number, y: number, z: number, yaw = 0, col: Col = 0xb8a070): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.2, 0, 0.3, 0.2, 0.44, 6, 3, col, 0);
  m.box(0, 0.3, 0.44, 0.14, 0.1, 0.1, shade(col, 0.8), 0);
  m.pop();
}

// ====================================================================== instanced kinds

function kinds(d: Dresser): void {
  const bulb = (glass: Col) => (m: MeshBuilder) => {
    lanternBody(m, 0, -0.36, 0, true, 0.02, 1, glass);
  };
  d.kind('mn_bulb', bulb(GLASS), 'none', false, 190);
  d.kind('mn_bulb_r', bulb(GLASS_R), 'none', false, 190);
  // a clutch of candle stubs in their own spilt wax
  d.kind(
    'mn_candles',
    (m) => {
      // there are over a hundred of these in the Hollow: no faces nobody sees (the undersides, the insides),
      // three-sided stubs, a flame that is one small point
      const pool: V3[] = [];
      for (let k = 0; k < 6; k++) pool.push([Math.sin((k / 6) * Math.PI * 2) * 0.3, 0.025, Math.cos((k / 6) * Math.PI * 2) * 0.24]);
      m.poly(pool, 0xcfc3a4, 0.25);
      for (let i = 0; i < 5; i++) {
        const a = i * 2.4;
        const r = 0.05 + 0.045 * i;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r * 0.8;
        const h = 0.07 + 0.22 * R(i + 1);
        const wax = shade(0xe0d6bc, 0.85 + 0.2 * R(i + 7));
        m.loft(
          [
            { p: [x, 0.02, z], rx: 0.04, rz: 0.04, col: shade(wax, 0.85), gloss: 0.2 },
            { p: [x, h, z], rx: 0.036, rz: 0.036, col: wax, gloss: 0.2 },
          ],
          3,
          false,
          true,
          i * 0.3,
        );
        m.loft(
          [
            { p: [x, h, z], rx: 0.024, rz: 0.024, col: CANDLE, gloss: 0 },
            { p: [x, h + 0.1, z], rx: 0.003, rz: 0.003, col: CANDLE, gloss: 0 },
          ],
          3,
          false,
          false,
          i * 0.3 + 0.5,
        );
      }
    },
    'none',
    false,
    90,
  );
  d.kind(
    'mn_candle',
    (m) => {
      m.box(0, 0.09, 0, 0.06, 0.18, 0.06, 0xe0d6bc, 0.2);
      m.box(0, 0.23, 0, 0.04, 0.085, 0.04, CANDLE, 0);
    },
    'none',
    false,
    70,
  );
  // a shelf of rock standing out of a cave wall (flat on top, its back buried)
  d.kind(
    'mn_ledge',
    (m) => {
      m.loft(
        [
          { p: [0, -1.9, -0.5], rx: 0.75, rz: 0.7, col: shade(ROCK, 0.8) },
          { p: [0, -0.5, -0.1], rx: 0.8, rz: 0.7, col: shade(ROCK, 0.95), twist: 0.3 },
          { p: [0, 0, 0], rx: 0.62, rz: 0.52, col: shade(ROCK, 1.1), twist: 0.5 },
        ],
        6,
        false,
        true,
        0.5,
      );
    },
    'none',
    false,
    120,
  );
  d.kind('mn_stalag', (m) => stalagmite(m, 0, 0, 0.42, 1.6, 3), 'none', false, 120);
  d.kind(
    'mn_stalac',
    (m) => {
      m.loft(
        [
          { p: [0, 0.4, 0], rx: 0.4, rz: 0.36, col: shade(ROCK, 0.7) },
          { p: [0.05, -0.5, 0.03], rx: 0.25, rz: 0.22, col: shade(ROCK, 0.9), twist: 0.4 },
          { p: [0.02, -1.3, -0.04], rx: 0.11, rz: 0.1, col: ROCK, twist: 0.8 },
          { p: [0, -2.0, 0], rx: 0.02, rz: 0.02, col: shade(ROCK, 1.25), twist: 1.0 },
        ],
        5,
        false,
        true,
      );
    },
    'none',
    false,
    120,
  );
}

// ====================================================================== Candlewick

/** A shanty front on the frame's XY plane, facing +z: boards, a painted door, a lit window. */
function shackFront(d: Dresser, m: MeshBuilder, w: number, h: number, seed: number): void {
  const r = (k: number) => R(seed * 13.7 + k);
  const wall = pick(WALLS, r(1));
  boards(m, -w / 2, w / 2, 0, h, wall, seed, 0.24 + 0.1 * r(2));
  const side = r(3) < 0.5 ? -1 : 1;
  const dx = side * w * 0.22;
  const dc = pick(DOORS, r(4));
  tbox(m, dx, 1.0, 0.02, 1.0, 2.06, 0.05, TIM_D);
  if (r(5) < 0.25) {
    // no door at all: a blanket hung in the hole
    m.box(dx, 0.98, 0.04, 0.84, 1.96, 0.03, 0x14100e, 0);
    m.box(dx - 0.08, 1.05, 0.07, 0.62, 1.8, 0.03, shade(pick(CLOTH, r(6)), 0.7), 0);
  } else {
    m.box(dx, 0.98, 0.05, 0.84, 1.96, 0.04, shade(dc, 0.85), 0);
    for (const y of [0.4, 1.0, 1.6]) m.box(dx, y, 0.075, 0.84, 0.1, 0.02, shade(dc, 0.62), 0);
    m.box(dx + side * -0.3, 1.02, 0.09, 0.05, 0.12, 0.04, BRASS, 0.8);
  }
  // window
  const wx = -side * w * 0.24;
  const lit = r(7) < 0.72;
  tbox(m, wx, 1.55, 0.02, 0.8, 0.8, 0.05, TIM_D);
  m.box(wx, 1.55, 0.045, 0.64, 0.64, 0.03, lit ? (r(8) < 0.5 ? GLOW : GLOW_DIM) : 0x1a2028, lit ? 0 : 0.7);
  tbox(m, wx, 1.55, 0.065, 0.04, 0.64, 0.02, TIM_D);
  tbox(m, wx, 1.55, 0.065, 0.64, 0.04, 0.02, TIM_D);
  m.box(wx, 1.13, 0.08, 0.9, 0.05, 0.14, shade(wall, 0.7), 0);
  // patches: tin over a hole, a strip of canvas
  if (r(9) < 0.6) m.box(wx + (r(10) - 0.5) * 0.5, 2.3 + 0.2 * r(11), 0.02, 0.6 + 0.4 * r(12), 0.4, 0.02, r(13) < 0.5 ? shade(TIN, 0.8) : shade(RUST, 1.1), 0.3);
  if (r(14) < 0.45) m.box(dx, 2.22, 0.2, 1.1, 0.03, 0.4, shade(TIN, 0.7), 0.3);
  // a lantern on a nail by the door
  put(d, m, 'mn_bulb', dx + side * 0.62, 2.05, 0.16, 0.9);
}

/** An open bay of bunks three high. Frame: bay centre, floor of the level, z = 0 at the front. */
function bunkBay(d: Dresser, m: MeshBuilder, w: number, h: number, seed: number): void {
  m.push().translate(0, 0, -2.3);
  boards(m, -w / 2, w / 2, 0, h, 0x4a3a2e, seed, 0.3);
  m.pop();
  for (const sx of [-1, 1]) {
    m.push().translate(sx * (w / 2), 0, -1.15).rotate(0, (-sx * Math.PI) / 2, 0);
    boards(m, -1.15, 1.15, 0, h, 0x5a4636, seed + sx, 0.3);
    m.pop();
    const bx = sx * (w / 2 - 0.45);
    for (const pz of [-0.12, -2.15]) tbox(m, bx - sx * 0.38, h / 2, pz, 0.07, h, 0.07, TIM_D);
    for (let t = 0; t < 3; t++) {
      const y = 0.36 + t * 0.82;
      tbox(m, bx, y, -1.13, 0.78, 0.06, 2.05, shade(PLANK, 0.72 + 0.25 * R(seed + t)));
      tbox(m, bx - sx * 0.38, y + 0.08, -1.13, 0.04, 0.16, 2.05, TIM_D);
      const c = pick(CLOTH, R(seed * 3.3 + t * 5.1 + sx));
      m.box(bx, y + 0.08, -0.85, 0.72, 0.1, 1.35, shade(c, 0.8), 0);
      m.box(bx, y + 0.09, -1.92, 0.5, 0.1, 0.3, CANVAS, 0);
      if (R(seed * 7.7 + t * 3 + sx * 2) < 0.45) m.blob(bx, y + 0.22, -1.0, 0.27, 0.17, 0.72, 5, 3, shade(c, 0.95), 0);
    }
  }
  crate(m, 0.05, -1.95, 0, 0.5, 0.2);
  put(d, m, 'mn_candles', 0.05, 0.5, -1.95, 0.9);
  m.box(-0.2, 0.1, -0.5, 0.12, 0.2, 0.3, 0x2c2420, 0);
  m.box(0.0, 0.1, -0.56, 0.12, 0.2, 0.3, 0x2c2420, 0);
  put(d, m, 'mn_bulb', 0, h - 0.02, -0.25, 0.9);
}

/** The lamp room: racks of miners' lamps behind a half door, and the tally board. */
function lampRoom(d: Dresser, m: MeshBuilder, w: number, h: number, seed: number): void {
  m.push().translate(0, 0, -1.6);
  boards(m, -w / 2, w / 2, 0, h, 0x54402f, seed, 0.3);
  m.pop();
  for (const sx of [-1, 1]) {
    m.push().translate(sx * (w / 2), 0, -0.8).rotate(0, (-sx * Math.PI) / 2, 0);
    boards(m, -0.8, 0.8, 0, h, 0x5a4636, seed + sx, 0.3);
    m.pop();
  }
  for (let s = 0; s < 3; s++) {
    const y = 0.9 + s * 0.56;
    tbox(m, 0.3, y, -1.42, w - 0.9, 0.05, 0.3, shade(PLANK, 0.85));
    for (let k = 0; k < 6; k++) {
      const x = -0.55 + k * 0.33;
      if (R(seed + s * 7 + k * 3) < 0.2) continue; // out on shift
      m.box(x, y + 0.06, -1.42, 0.13, 0.07, 0.13, IRON, 0.4);
      m.box(x, y + 0.18, -1.42, 0.09, 0.17, 0.09, R(seed * 2 + s * 5 + k) < 0.3 ? FLAME : 0x4a4a40, 0.3);
      m.box(x, y + 0.29, -1.42, 0.12, 0.05, 0.12, BRASS, 0.7);
    }
  }
  // the tally board: one brass tag a man, gone below or come up
  m.box(-w / 2 + 0.06, 1.55, -0.8, 0.05, 0.9, 1.1, 0x2c2420, 0);
  for (let i = 0; i < 20; i++) {
    if (R(seed + i * 5.5) < 0.45) continue;
    m.box(-w / 2 + 0.1, 1.25 + Math.floor(i / 5) * 0.2, -1.2 + (i % 5) * 0.2, 0.02, 0.08, 0.08, BRASS, 0.8);
  }
  // the half door, a can of lamp oil, a funnel
  boards(m, -w / 2 + 0.1, w / 2 - 0.1, 0, 1.05, WOOD.green, seed + 3, 0.28);
  tbox(m, 0, 1.08, -0.02, w - 0.1, 0.06, 0.3, shade(PLANK, 1.05));
  m.cyl(0.8, 1.11, 1.45, -0.05, 0.14, 0.14, 7, 0x7a2a22, 0.4);
  m.cyl(0.8, 1.45, 1.55, -0.05, 0.04, 0.03, 5, IRON, 0.4);
  put(d, m, 'mn_bulb', -0.6, h - 0.02, -0.4, 1);
}

/** The company store: two bays, a counter, and everything forty people need. Frame as bunkBay, centred on the pair. */
function companyStore(d: Dresser, m: MeshBuilder, W: number, h: number, seed: number): void {
  m.push().translate(0, 0, -2.5);
  boards(m, -W / 2, W / 2, 0, h, 0x5a4636, seed, 0.3);
  m.pop();
  for (const sx of [-1, 1]) {
    m.push().translate(sx * (W / 2), 0, -1.25).rotate(0, (-sx * Math.PI) / 2, 0);
    boards(m, -1.25, 1.25, 0, h, 0x64503c, seed + sx, 0.3);
    m.pop();
  }
  for (let s = 0; s < 4; s++) {
    const y = 0.5 + s * 0.56;
    tbox(m, 0, y, -2.3, W - 0.2, 0.05, 0.36, shade(PLANK, 0.8));
    let x = -W / 2 + 0.25;
    for (let k = 0; x < W / 2 - 0.4; k++) {
      const r = R(seed + s * 17.3 + k * 3.1);
      const w = 0.14 + 0.24 * R(seed + s * 5.9 + k * 7.7);
      const gh = 0.14 + 0.3 * R(seed + s * 9.1 + k * 1.3);
      const col: Col = r < 0.25 ? pick(CLOTH, R(k * 3.3 + s)) : r < 0.45 ? 0xb8a070 : r < 0.65 ? 0x8a8f94 : r < 0.82 ? 0x8c2a22 : 0x3d5a5e;
      if (r > 0.07) m.box(x + w / 2, y + 0.025 + gh / 2, -2.3 + (R(k * 1.1 + s) - 0.5) * 0.08, w, gh, 0.22, col, r > 0.45 ? 0.45 : 0);
      x += w + 0.04 + 0.12 * R(k * 3.7 + s * 2.1);
    }
  }
  // the counter, with a flap at the left end
  m.push().translate(0, 0, -0.08);
  boards(m, -W / 2 + 1.0, W / 2, 0, 1.0, 0x7a3a2c, seed + 5, 0.24);
  m.pop();
  tbox(m, 0.5, 1.03, -0.3, W - 0.9, 0.07, 0.72, shade(PLANK, 1.08));
  tbox(m, -W / 2 + 1.02, 0.5, -0.3, 0.08, 1.0, 0.6, TIM_D);
  // on it: the scales, the ledger, a cash box, a jar of boiled sweets, a lamp
  m.box(-0.9, 1.1, -0.3, 0.3, 0.06, 0.18, IRON, 0.4);
  m.box(-0.9, 1.3, -0.3, 0.04, 0.4, 0.04, BRASS, 0.8);
  m.box(-0.9, 1.5, -0.3, 0.56, 0.03, 0.03, BRASS, 0.8);
  for (const s of [-1, 1]) m.cyl(-0.9 + s * 0.26, 1.34, 1.36, -0.3, 0.1, 0.1, 6, BRASS, 0.8);
  m.push().translate(0.2, 1.08, -0.28).rotate(0, 0.25, 0);
  m.box(0, 0.02, 0, 0.5, 0.04, 0.36, 0x3a2a22, 0);
  m.box(0, 0.045, 0, 0.46, 0.02, 0.32, 0xe0d6bc, 0);
  m.pop();
  m.box(1.1, 1.14, -0.35, 0.3, 0.16, 0.2, 0x4a4e52, 0.5);
  m.cyl(1.8, 1.07, 1.37, -0.3, 0.1, 0.1, 7, 0x9a5a4a, 0.7);
  lanternBody(m, 2.4, 1.28, -0.4, true, 0, 1, GLASS);
  // hung from the joists: lanterns, a coil of fuse, a side of bacon
  for (const x of [-1.9, 0.4, 2.2]) put(d, m, 'mn_bulb', x, h - 0.02, -0.75, 1.05);
  m.cyl(-0.8, h - 0.5, h - 0.42, -1.2, 0.2, 0.2, 7, 0x2a221c, 0);
  m.box(1.3, h - 0.45, -1.3, 0.22, 0.5, 0.1, 0x7a3a34, 0.2);
  // out front: barrels, sacks, picks in a keg
  barrel(m, W / 2 - 0.4, 0.45);
  barrel(m, W / 2 - 1.15, 0.5);
  sack(m, W / 2 - 0.8, 0.92, 0.5, 0.4);
  sack(m, -W / 2 + 0.5, 0, 0.55, 1.2);
  sack(m, -W / 2 + 0.45, 0.3, 0.5, 0.2);
  barrel(m, -W / 2 + 1.5, 0.5, 0, WOOD.dark);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    m.rod([-W / 2 + 1.5 + Math.cos(a) * 0.1, 0.5, 0.5 + Math.sin(a) * 0.1], [-W / 2 + 1.5 + Math.cos(a) * 0.32, 1.65, 0.5 + Math.sin(a) * 0.3], 0.025, 0.025, 4, WOOD.tan, 0);
    m.box(-W / 2 + 1.5 + Math.cos(a) * 0.32, 1.66, 0.5 + Math.sin(a) * 0.3, 0.5, 0.05, 0.06, IRON, 0.5);
  }
}

/** The timber stagings against the west wall: three storeys of shanties, bunks and the company store. */
function tenement(d: Dresser, FY: number): void {
  const OX = 124.6;
  const OZ = 57.5;
  const YAW = Math.PI / 2; // local +z is east (out into the cavern), local +x is north
  const BAY = 3;
  const NB = 6;
  const H = 3;
  const WALK = 1.9;
  const DEPTH = 4.2;
  const X0 = -(NB * BAY) / 2;
  const PLAN: string[][] = [
    ['shack', 'lamps', 'bunks', 'shack', 'store', ''],
    ['shack', 'shack', 'bunks', 'shack', 'shack', 'tank'],
    ['shack', 'wash', 'shack', 'bunks', 'shack', ''],
  ];
  const world = (lx: number, lz: number): [number, number] => [OX + lz, OZ - lx];

  d.place(
    OX,
    OZ,
    YAW,
    (m) => {
      // ---- the frame: posts up the front, joists and knee braces at every floor
      for (let i = 0; i <= NB; i++) {
        const x = X0 + i * BAY;
        const levels = i === NB ? 2 : 3;
        const top = levels * H + (i % 3 === 0 ? 2.0 : 0.3 + 0.3 * R(i));
        tbox(m, x, top / 2 - 0.15, WALK, 0.2, top + 0.3, 0.2, shade(TIM, 0.85 + 0.3 * R(i + 3)));
        tbox(m, x, (levels * H) / 2 - 0.1, -0.03, 0.16, levels * H + 0.2, 0.16, shade(TIM_D, 0.9 + 0.3 * R(i + 9)));
        for (let lv = 1; lv <= Math.min(2, levels); lv++) {
          if (lv === 2 && i === NB) continue;
          tbox(m, x, lv * H - 0.2, (WALK - DEPTH) / 2, 0.16, 0.24, WALK + DEPTH + 0.3, TIM_D);
          trod(m, [x, lv * H - 1.0, WALK], [x, lv * H - 0.3, WALK - 0.75], 0.05, 0.05, shade(TIM, 0.8));
        }
      }
      // ---- floors, plank walks and rails
      for (let lv = 1; lv <= 2; lv++) {
        const nb = lv === 1 ? NB : NB - 1;
        const len = nb * BAY;
        tbox(m, X0 + len / 2, lv * H - 0.17, WALK, len + 0.3, 0.26, 0.16, shade(TIM, 1.05));
        tbox(m, X0 + len / 2, lv * H - 0.17, 0, len + 0.2, 0.22, 0.14, TIM_D);
        tbox(m, X0 + len / 2, lv * H - 0.09, -DEPTH / 2, len, 0.12, DEPTH, shade(TIM_D, 0.8));
        for (let b = 0; b < nb; b++) {
          const xc = X0 + (b + 0.5) * BAY;
          for (let k = 0; k < 6; k++) tbox(m, xc + (R(b * 7 + k + lv) - 0.5) * 0.06, lv * H - 0.035, 0.16 + k * 0.315, BAY - 0.03, 0.07, 0.3, shade(PLANK, 0.7 + 0.38 * R(b * 13 + k * 5 + lv * 31)));
          if (lv === 1 && b === 1) continue; // the stair comes up here
          tbox(m, xc, lv * H + 1.0, WALK, BAY - 0.2, 0.08, 0.1, shade(TIM, 1.2));
          tbox(m, xc, lv * H + 0.52, WALK, BAY - 0.2, 0.06, 0.06, shade(TIM, 0.9));
          tbox(m, xc, lv * H + 0.5, WALK, 0.07, 1.0, 0.07, TIM);
        }
        for (const xe of [X0, X0 + len]) {
          tbox(m, xe, lv * H + 1.0, WALK / 2, 0.08, 0.08, WALK, shade(TIM, 1.2));
          tbox(m, xe, lv * H + 0.52, WALK / 2, 0.06, 0.06, WALK, shade(TIM, 0.9));
        }
      }
      // ---- the ends of the block, boarded up
      m.push().translate(X0, 0, -DEPTH / 2).rotate(0, -Math.PI / 2, 0);
      boards(m, -DEPTH / 2, DEPTH / 2, 0, 3 * H + 0.4, WOOD.grey, 41, 0.3, 0.5, true);
      m.pop();
      m.push().translate(X0 + NB * BAY, 0, -DEPTH / 2).rotate(0, Math.PI / 2, 0);
      boards(m, -DEPTH / 2, DEPTH / 2, 0, 2 * H, WOOD.raw, 43, 0.3, 0, true);
      m.pop();
      m.push().translate(X0 + (NB - 1) * BAY, 2 * H, -DEPTH / 2).rotate(0, Math.PI / 2, 0);
      boards(m, -DEPTH / 2, DEPTH / 2, 0, H + 0.4, 0x7a5a44, 47, 0.3, 0.4, true);
      m.pop();

      // ---- what is in each bay
      for (let lv = 0; lv < 3; lv++) {
        for (let b = 0; b < NB; b++) {
          const kind = PLAN[lv]![b]!;
          const seed = lv * 10 + b + 1;
          m.push().translate(X0 + (b + 0.5) * BAY, lv * H, 0);
          const w = BAY - 0.2;
          const h = H - 0.26;
          if (kind === 'shack') shackFront(d, m, w, h, seed);
          else if (kind === 'bunks') bunkBay(d, m, w, h, seed);
          else if (kind === 'lamps') lampRoom(d, m, w, h, seed);
          else if (kind === 'store') {
            m.translate(BAY / 2, 0, 0);
            companyStore(d, m, 2 * BAY - 0.2, h, seed);
          } else if (kind === 'tank') {
            // the camp's water, pumped up from the spring a bucket at a time
            for (const s of [-1, 1]) tbox(m, 0, 0.16, -1.3 + s * 0.7, 2.4, 0.2, 0.2, TIM);
            m.cyl(0, 0.28, 2.1, -1.3, 1.15, 1.2, 12, shade(WOOD.raw, 0.9), 0);
            for (const y of [0.5, 1.2, 1.9]) m.cyl(0, y, y + 0.07, -1.3, 1.2, 1.2, 12, IRON, 0.45);
            m.cyl(0, 2.1, 2.16, -1.3, 1.26, 1.26, 12, shade(WOOD.dark, 0.9), 0);
            m.rod([0.9, 0.5, -0.5], [0.9, -0.2, 0.1], 0.05, 0.05, 5, IRON, 0.4);
            m.rod([0.9, -0.2, 0.1], [0.9, -2.2, 0.1], 0.05, 0.05, 5, IRON, 0.4);
            m.cyl(-0.9, 0.02, 0.36, 0.5, 0.17, 0.2, 7, 0x7f8388, 0.4);
            put(d, m, 'mn_candles', 0.7, 0.03, 0.6, 0.9);
          } else if (kind === 'wash') {
            m.push().translate(0, 0, -2.3);
            boards(m, -w / 2, w / 2, 0, h, 0x4a3a2e, seed, 0.3);
            m.pop();
            washing(m, [-w / 2, 2.25, -0.25], [w / 2, 2.2, -0.3], seed);
            washing(m, [-w / 2, 2.3, -1.2], [w / 2, 2.35, -1.25], seed + 5);
            m.cyl(0.5, 0.3, 0.7, -1.7, 0.42, 0.46, 9, shade(WOOD.raw, 0.85), 0);
            m.cyl(0.5, 0.62, 0.66, -1.7, 0.4, 0.4, 9, 0x4a5a60, 0.8);
            tbox(m, 0.5, 0.15, -1.7, 0.7, 0.3, 0.5, TIM_D);
            m.box(0.72, 0.9, -1.9, 0.3, 0.5, 0.05, shade(TIN, 0.9), 0.4);
            put(d, m, 'mn_bulb', -0.7, h - 0.02, -0.5, 1);
          }
          m.pop();
        }
      }

      // ---- roofs: rusting tin over the top row, canvas over the wash bay, tin over the tank
      for (let b = 0; b < NB - 1; b++) {
        const xc = X0 + (b + 0.5) * BAY;
        if (PLAN[2]![b] === 'wash') {
          m.push().translate(xc, 3 * H + 0.16, (WALK + 0.3 - DEPTH) / 2).rotate(0.11, 0, 0);
          m.box(0, -0.02, 0, BAY - 0.1, 0.03, DEPTH + WALK + 0.2, shade(CANVAS, 0.8), 0);
          m.box(0.6, 0.0, 0.8, 0.9, 0.035, 1.2, shade(CANVAS, 0.62), 0);
          m.pop();
          continue;
        }
        for (let k = 0; k < 4; k++) {
          const r = R(b * 7.7 + k * 3.1);
          m.push().translate(xc - BAY / 2 + (k + 0.5) * (BAY / 4), 3 * H + 0.14 + r * 0.05, (WALK + 0.4 - DEPTH) / 2).rotate(0.108, 0, 0);
          m.box(0, 0, 0, BAY / 4 + 0.04, 0.03, DEPTH + WALK + 0.5 - r * 0.5, r < 0.35 ? shade(RUST, 0.9 + r) : shade(TIN, 0.6 + 0.5 * r), 0.3);
          m.pop();
        }
        // a stove pipe through every other roof
        if (b % 2 === 0) {
          m.cyl(xc + 0.7, 3 * H - 0.2, 3 * H + 1.3, -2.6, 0.09, 0.09, 6, IRON, 0.4);
          m.cyl(xc + 0.7, 3 * H + 1.3, 3 * H + 1.42, -2.6, 0.17, 0.08, 6, IRON, 0.4);
        }
      }
      {
        const xc = X0 + (NB - 0.5) * BAY;
        for (const [px, pz] of [[-1.3, -0.1], [1.35, -0.1], [-1.3, -2.6], [1.35, -2.6]] as [number, number][]) tbox(m, xc + px, H + 1.35, pz, 0.1, 2.7, 0.1, TIM_D);
        m.push().translate(xc, H + 2.75, -1.2).rotate(0.16, 0, 0);
        for (let k = 0; k < 4; k++) m.box(-1.2 + k * 0.8, 0, 0, 0.82, 0.03, 3.4, k % 2 ? shade(RUST, 1.1) : shade(TIN, 0.8), 0.3);
        m.pop();
      }

      // ---- the long ladder up the face, and washing strung between the tall posts
      const lx = X0 + 3 * BAY + 0.55;
      ladder(m, [lx, 0, WALK + 0.45], [lx, 2 * H + 1.15, WALK + 0.16], 1, 0);
      washing(m, [X0, 3 * H + 1.7, WALK], [X0 + 3 * BAY, 3 * H + 1.75, WALK], 61, 0.5);
      washing(m, [X0 + 3 * BAY, 3 * H + 1.6, WALK], [X0 + 6 * BAY, 2 * H + 1.7, WALK], 67, 0.6);

      // ---- the store's board, on the rail over the counter
      m.push().translate(X0 + 5 * BAY, H + 0.58, WALK + 0.13);
      tbox(m, 0, 0, -0.03, 4.5, 0.86, 0.05, TIM_D);
      d.sign(m, 'Company Store', 0, 0, 0.01, 4.3, 0.74, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'A. Thorne, Shift Boss · Company prices' });
      m.pop();
    },
    FY,
  );

  // ---- what you can stand on and bump into
  const solid = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => d.solid(OX, OZ, YAW, FY, cx, cy, cz, hx, hy, hz);
  solid(0, H - 0.12, WALK / 2, (NB * BAY) / 2, 0.12, WALK / 2 + 0.1); // the first-floor walk
  for (let b = 0; b < NB; b++) {
    const xc = X0 + (b + 0.5) * BAY;
    if (b !== 1) solid(xc, H + 0.55, WALK, BAY / 2, 0.55, 0.07);
    for (let lv = 0; lv < 2; lv++) {
      const kind = PLAN[lv]![b]!;
      const y = lv * H;
      if (kind === 'shack') solid(xc, y + 1.4, -0.2, BAY / 2, 1.4, 0.2);
      else if (kind === 'lamps') solid(xc, y + 0.6, -0.1, BAY / 2, 0.6, 0.16);
      else if (kind === 'bunks' || kind === 'tank') {
        solid(xc, y + 1.4, -1.6, BAY / 2, 1.4, 0.8);
        if (lv === 1) solid(xc, y - 0.12, -0.5, BAY / 2, 0.12, 0.5);
      }
    }
  }
  solid(X0 + 4.5 * BAY + 0.5, 0.55, -0.3, 2.45, 0.55, 0.4); // the counter
  solid(X0 + 5 * BAY, 1.4, -2.6, BAY, 1.4, 0.2);
  for (const xe of [X0, X0 + NB * BAY]) {
    solid(xe, H + 0.55, WALK / 2, 0.07, 0.55, WALK / 2);
    solid(xe, 3, -DEPTH / 2, 0.12, 3, DEPTH / 2);
  }
  for (let i = 0; i <= NB; i++) {
    const [wx, wz] = world(X0 + i * BAY, WALK);
    d.post(wx, FY, wz, 0.14, 2 * H + 1);
  }

  // ---- the stair up to the first floor, along the face from the south end
  const SW = 1.3;
  const [sx, sz] = world(X0 + 0.3, WALK + 0.15 + SW / 2);
  const run = flight(d, sx, FY, sz, Math.PI, H, SW, 1, 3);
  const xl0 = X0 + 0.3 + run;
  const xl1 = X0 + 2 * BAY - 0.1;
  d.place(
    OX,
    OZ,
    YAW,
    (m) => {
      planks(m, xl0, xl1, WALK + 0.1, WALK + 0.2 + SW, H, true, 71);
      for (const x of [xl0 + 0.1, xl1 - 0.1]) tbox(m, x, H / 2 - 0.1, WALK + 0.15 + SW, 0.14, H + 0.2, 0.14, TIM);
      tbox(m, (xl0 + xl1) / 2, H - 0.18, WALK + 0.15 + SW, xl1 - xl0, 0.2, 0.12, TIM_D);
      tbox(m, (xl0 + xl1) / 2, H + 1.0, WALK + 0.15 + SW, xl1 - xl0, 0.08, 0.08, shade(TIM, 1.2));
      tbox(m, xl1, H + 0.5, WALK + 0.15 + SW / 2, 0.08, 1.0, 0.08, TIM);
      tbox(m, xl1, H + 1.0, WALK + 0.15 + SW / 2, 0.08, 0.08, SW, shade(TIM, 1.2));
    },
    FY,
  );
  solid((xl0 + xl1) / 2, H - 0.12, WALK + 0.15 + SW / 2, (xl1 - xl0) / 2, 0.12, SW / 2 + 0.05);
  solid((xl0 + xl1) / 2, H + 0.55, WALK + 0.2 + SW, (xl1 - xl0) / 2, 0.55, 0.06);
  solid(xl1, H + 0.55, WALK + 0.15 + SW / 2, 0.06, 0.55, SW / 2);
}

/** The cook-house in the north-west corner: a range, a serving hatch, and a stove pipe that runs up into the dark. */
function cookhouse(d: Dresser, FY: number): void {
  const X = 131.6;
  const Z = 47.2;
  const W = 7;
  const D = 3.7;
  d.place(
    X,
    Z,
    0,
    (m) => {
      tbox(m, 0, 0.03, -D / 2, W, 0.06, D, shade(PLANK, 0.55));
      // back and end walls
      m.push().translate(0, 0, -D);
      boards(m, -W / 2, W / 2, 0, 3.55, WOOD.grey, 71, 0.3, 0.15, true);
      m.pop();
      for (const sx of [-1, 1]) {
        m.push().translate(sx * (W / 2), 0, -D / 2).rotate(0, (sx * Math.PI) / 2, 0);
        boards(m, -D / 2, D / 2, 0, (x) => 3.15 + ((sx * x) / D) * 0.8, WOOD.raw, 73 + sx, 0.3, 0, true);
        m.pop();
      }
      // front: the kitchen door on the left, the serving hatch on the right
      boards(m, -W / 2, -0.5, 0, 2.78, WOOD.tan, 75, 0.28, 0, true);
      tbox(m, -2.35, 1.0, 0.02, 1.0, 2.06, 0.05, TIM_D);
      m.box(-2.35, 0.98, 0.05, 0.84, 1.96, 0.04, 0x4f6b54, 0);
      for (const y of [0.4, 1.0, 1.6]) m.box(-2.35, y, 0.075, 0.84, 0.1, 0.02, shade(0x4f6b54, 0.65), 0);
      // the bill of fare, chalked
      m.box(-1.15, 1.55, 0.03, 0.8, 1.0, 0.04, 0x1c1c1e, 0);
      for (let i = 0; i < 5; i++) m.box(-1.15 - 0.08 * R(i), 1.9 - i * 0.17, 0.055, 0.5 - 0.2 * R(i + 4), 0.035, 0.01, 0xd8d4c8, 0);
      boards(m, -0.5, W / 2, 0, 1.02, WOOD.red, 77, 0.26, 0, true);
      tbox(m, 1.5, 1.05, 0.14, 4.15, 0.07, 0.66, shade(PLANK, 1.08));
      boards(m, -0.5, W / 2, 2.3, 2.78, WOOD.tan, 79, 0.28);
      for (const x of [-W / 2, -0.5, W / 2]) tbox(m, x, 1.4, 0, 0.16, 2.8, 0.16, TIM);
      // the shutter, propped open
      m.push().translate(1.5, 2.32, 0.08).rotate(-1.15, 0, 0);
      boards(m, -1.95, 1.95, -1.25, 0, WOOD.grey, 81, 0.3, 0, true);
      tbox(m, 0, -1.2, 0, 3.9, 0.08, 0.04, TIM_D);
      m.pop();
      for (const sx of [-0.4, 3.4]) m.rod([sx, 1.08, 0.4], [sx, 1.85, 1.16], 0.025, 0.025, 4, TIM_D, 0);
      // tin plates and mugs on the counter, the coffee pot
      for (let i = 0; i < 4; i++) m.cyl(0.1 + i * 0.03, 1.09 + i * 0.025, 1.1 + i * 0.025, 0.2, 0.13, 0.13, 8, 0x9a9ea2, 0.6);
      for (let i = 0; i < 4; i++) m.box(0.75 + i * 0.16, 1.14, 0.25 + (i % 2) * 0.1, 0.09, 0.11, 0.09, i % 2 ? 0x9a9ea2 : 0x3d5a80, 0.5);
      m.cyl(2.6, 1.09, 1.42, 0.16, 0.14, 0.1, 7, 0x3d5a80, 0.5);
      m.box(2.78, 1.3, 0.16, 0.14, 0.04, 0.04, 0x3d5a80, 0.5);
      m.blob(1.9, 1.17, 0.2, 0.2, 0.09, 0.13, 6, 3, 0xb8894a, 0);
      // roof of tin sheets, sloping to the front
      for (let k = 0; k < 9; k++) {
        const r = R(k * 3.3 + 5);
        m.push().translate(-W / 2 + (k + 0.5) * (W / 9), 3.22 + r * 0.04, -D / 2 + 0.25).rotate(0.2, 0, 0);
        m.box(0, 0, 0, W / 9 + 0.05, 0.03, D + 1.0 - r * 0.3, r < 0.3 ? shade(RUST, 1.0 + r) : shade(TIN, 0.6 + 0.45 * r), 0.3);
        m.pop();
      }
      // ---- inside: the range, its pots, pans on a rail
      m.box(1.7, 0.47, -3.0, 2.3, 0.86, 0.95, 0x1e1c1c, 0.4);
      m.box(1.7, 0.92, -3.0, 2.45, 0.06, 1.05, 0x2a2828, 0.5);
      for (const sx of [-1, 1]) m.box(1.7 + sx * 1.0, 0.03, -3.0, 0.12, 0.08, 0.8, IRON, 0.4);
      m.box(1.15, 0.42, -2.51, 0.5, 0.3, 0.03, EMBER, 0);
      m.box(1.15, 0.42, -2.5, 0.62, 0.42, 0.02, IRON, 0.4);
      m.box(2.2, 0.5, -2.51, 0.7, 0.5, 0.03, 0x262424, 0.5);
      m.cyl(1.1, 0.95, 1.4, -3.0, 0.34, 0.3, 8, 0x333336, 0.5);
      m.cyl(1.1, 1.36, 1.39, -3.0, 0.3, 0.3, 8, 0x6a4a2a, 0.3);
      m.cyl(1.95, 0.95, 1.15, -2.85, 0.2, 0.2, 7, 0x4a4a4e, 0.5);
      m.cyl(2.45, 0.95, 1.25, -3.1, 0.16, 0.13, 7, 0x3d5a80, 0.5);
      tbox(m, 1.6, 2.05, -3.6, 3.4, 0.05, 0.3, shade(PLANK, 0.8));
      for (let i = 0; i < 9; i++) m.box(0.15 + i * 0.36, 2.19, -3.6, 0.16 + 0.1 * R(i), 0.2 + 0.14 * R(i + 3), 0.18, pick([0x8c2a22, 0x8a8f94, 0xb8a070, 0x3d5a5e] as Col[], R(i * 3.1)), 0.4);
      m.box(-1.6, 1.7, -3.62, 2.6, 0.05, 0.05, IRON, 0.4);
      for (let i = 0; i < 5; i++) {
        m.push().translate(-2.7 + i * 0.55, 1.4 - 0.05 * (i % 2), -3.56).rotate(Math.PI / 2, 0, 0);
        m.cyl(0, -0.02, 0.02, 0, 0.15 + 0.04 * (i % 3), 0.15 + 0.04 * (i % 3), 8, i % 2 ? 0x2a2828 : 0x7a5a3a, 0.5);
        m.pop();
      }
      // a table for the cook, sacks of flour and beans
      tbox(m, -1.9, 0.86, -2.3, 1.6, 0.07, 0.8, shade(PLANK, 0.95));
      for (const [px, pz] of [[-2.6, -2.6], [-1.2, -2.6], [-2.6, -2.0], [-1.2, -2.0]] as [number, number][]) tbox(m, px, 0.43, pz, 0.08, 0.86, 0.08, TIM_D);
      m.blob(-1.8, 0.98, -2.3, 0.22, 0.1, 0.16, 6, 3, 0xd8ccb4, 0);
      sack(m, -2.9, 0.06, -3.2, 0.3);
      sack(m, -2.85, 0.4, -3.15, 1.4, 0xcfc3a4);
      sack(m, -0.2, 0.06, -3.3, 2.0);
      lantern(d, m, 1.0, 2.5, -1.2, 15);
      put(d, m, 'mn_bulb', -2.35, 2.72, 0.3, 1.1);
      put(d, m, 'mn_candles', 3.2, 1.09, 0.2, 0.8);

      // ---- the stove pipe: up through the roof, a dog-leg, and on up to the rock
      const pipe: V3[] = [
        [2.5, 0.9, -3.25],
        [2.5, 7.4, -3.25],
        [2.2, 9.2, -4.3],
        [2.2, 18.5, -4.3],
        [1.9, 19.8, -4.9],
        [1.9, 28.2, -4.9],
      ];
      for (let i = 0; i < pipe.length - 1; i++) {
        const a = pipe[i]!;
        const b = pipe[i + 1]!;
        m.rod(a, b, 0.19, 0.19, 7, i % 2 ? 0x2a2725 : IRON, 0.35);
        const n = Math.floor((b[1] - a[1]) / 2.3);
        for (let k = 0; k <= n; k++) {
          const t = n ? k / n : 0;
          m.cyl(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.06, a[1] + (b[1] - a[1]) * t + 0.06, a[2] + (b[2] - a[2]) * t, 0.23, 0.23, 7, shade(RUST, 0.8), 0.3);
        }
      }
      // stays
      m.rod([2.5, 7.2, -3.25], [-3.4, 3.5, -3.6], 0.012, 0.012, 3, IRON, 0.3);
      m.rod([2.5, 7.2, -3.25], [3.4, 2.9, 0.1], 0.012, 0.012, 3, IRON, 0.3);
      m.rod([2.2, 14, -4.3], [6.5, 9, -9], 0.012, 0.012, 3, IRON, 0.3);
      m.rod([2.2, 14, -4.3], [-5, 10, -9.5], 0.012, 0.012, 3, IRON, 0.3);

      // ---- outside: firewood under the eave, a water butt, the slop tub
      for (let i = 0; i < 12; i++) trod(m, [-W / 2 - 0.35 - (i % 3) * 0.24, 0.12 + Math.floor(i / 3) * 0.22, -0.6], [-W / 2 - 0.35 - (i % 3) * 0.24, 0.12 + Math.floor(i / 3) * 0.22, -1.6 - 0.2 * R(i)], 0.1, 0.1, shade(WOOD.raw, 0.7 + 0.4 * R(i * 3)));
      barrel(m, W / 2 + 0.55, -0.5);
      m.cyl(W / 2 + 0.6, 0, 0.42, 0.55, 0.4, 0.45, 9, shade(WOOD.grey, 0.8), 0);
      m.cyl(W / 2 + 0.6, 0.36, 0.39, 0.55, 0.4, 0.4, 9, 0x4a5a60, 0.8);
    },
    FY,
  );
  d.solid(X, Z, 0, FY, 0, 1.5, -D / 2, W / 2 + 0.05, 1.5, D / 2 + 0.05);
  d.solid(X, Z, 0, FY, 1.5, 0.55, 0.2, 2.1, 0.55, 0.3);
  d.solid(X, Z, 0, FY, -W / 2 - 0.55, 0.4, -1.1, 0.4, 0.4, 0.7);
  d.post(X + W / 2 + 0.55, FY, Z - 0.5, 0.38, 0.9);
  d.post(X + W / 2 + 0.6, FY, Z + 0.55, 0.42, 0.45);
}

/** A long mess table with benches down both sides, laid for supper. Frame origin: the middle of the table. */
function messTable(d: Dresser, m: MeshBuilder, len: number, seed: number): void {
  for (let k = 0; k < 3; k++) tbox(m, (R(seed + k) - 0.5) * 0.1, 0.78, -0.3 + k * 0.3, len, 0.06, 0.29, shade(PLANK, 0.8 + 0.3 * R(seed * 3 + k)));
  for (const sx of [-1, 1]) {
    const x = sx * (len / 2 - 0.5);
    trod(m, [x, 0, -0.4], [x, 0.76, 0.3], 0.05, 0.05, TIM_D);
    trod(m, [x, 0, 0.4], [x, 0.76, -0.3], 0.05, 0.05, TIM_D);
    for (const sz of [-1, 1]) {
      tbox(m, 0, 0.44, sz * 0.82, len - 0.2, 0.06, 0.28, shade(PLANK, 0.75 + 0.2 * R(seed + sz)));
      tbox(m, x * 0.9, 0.21, sz * 0.82, 0.1, 0.42, 0.24, TIM_D);
    }
  }
  tbox(m, 0, 0.4, 0, len - 1.2, 0.07, 0.07, TIM_D);
  const n = Math.floor(len / 0.75);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 0.45 + i * 0.75;
    for (const sz of [-1, 1]) {
      if (R(seed * 5.5 + i * 2 + sz) < 0.3) continue;
      m.cyl(x + 0.05 * sz, 0.81, 0.83, sz * 0.24, 0.13, 0.13, 7, 0x9a9ea2, 0.6);
      if (R(seed + i * 7 + sz) < 0.6) m.box(x + 0.22, 0.87, sz * 0.2, 0.08, 0.11, 0.08, R(i + sz) < 0.5 ? 0x9a9ea2 : 0x3d5a80, 0.5);
    }
  }
  m.cyl(0.4, 0.81, 1.05, 0, 0.2, 0.17, 8, 0x333336, 0.5);
  m.blob(-0.9, 0.88, 0.02, 0.2, 0.08, 0.12, 6, 3, 0xb8894a, 0);
  lanternBody(m, -0.3, 1.03, 0, true, 0, 1, GLASS);
  put(d, m, 'mn_candle', len / 2 - 0.9, 0.81, 0.05, 1);
}

/** The head of the ore line: a queue of carts under the tipple, a platform, the brake-man's hut, the board. */
function oreDock(d: Dresser, FY: number): void {
  const path = galleryPath('ore_line');
  const o = path.at(0, [0, 0, 0]);
  const t = path.tangent(1, [0, 0, 0]);
  const yaw = Math.atan2(t[0], t[2]); // local +z runs down the line, local +x is its north side
  const X = o[0];
  const Z = o[2];
  const world = (lx: number, lz: number): [number, number] => [X + lx * Math.cos(yaw) + lz * Math.sin(yaw), Z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  const L = 8.8; // the queue track, back from the head of the line
  const TZ = -4.0; // the tipple stands over the second cart
  const PX0 = 1.0;
  const PX1 = 3.5;
  const PZ0 = -9.2;
  const PZ1 = 0.4;
  const PH = 0.95;
  const TY = 5.9; // the high trestle
  d.place(
    X,
    Z,
    yaw,
    (m) => {
      // ---- track
      for (const sx of [-1, 1]) m.box(sx * 0.305, 0.14, -L / 2 + 0.3, 0.07, 0.08, L + 0.6, 0x5a544e, 0.5);
      for (let z = -L + 0.2; z < 0.5; z += 0.7) tbox(m, 0, 0.05, z, 1.05, 0.09, 0.17, shade(TIM_D, 0.8 + 0.4 * R(z)));
      // buffer stop
      m.box(0, 0.62, -L - 0.05, 1.3, 0.28, 0.24, 0x8c2a22, 0);
      for (const sx of [-1, 1]) {
        tbox(m, sx * 0.5, 0.35, -L - 0.05, 0.16, 0.8, 0.2, TIM);
        trod(m, [sx * 0.5, 0.6, -L - 0.1], [sx * 0.5, 0, -L - 0.9], 0.07, 0.07, TIM_D);
      }
      // ---- the queue: loaded, under the chute, loaded
      oreCart(m, 0, 0.17, -1.75, 0, true);
      oreCart(m, 0, 0.17, TZ, 0, false);
      m.blob(0, 1.12, TZ, 0.36, 0.14, 0.5, 6, 2, ORE, 0);
      oreCart(m, 0, 0.17, -6.3, 0, true);
      for (const z of [-2.9, -5.15]) m.rod([0, 0.52, z - 0.35], [0, 0.52, z + 0.35], 0.03, 0.03, 4, IRON, 0.5);

      // ---- the platform along the north side
      planks(m, PX0, PX1, PZ0, PZ1, PH, false, 91);
      tbox(m, PX0 + 0.08, PH - 0.2, (PZ0 + PZ1) / 2, 0.18, 0.26, PZ1 - PZ0, TIM);
      tbox(m, PX1 - 0.08, PH - 0.2, (PZ0 + PZ1) / 2, 0.18, 0.26, PZ1 - PZ0, TIM_D);
      for (let z = PZ0 + 0.2; z <= PZ1 + 0.01; z += (PZ1 - PZ0 - 0.4) / 4) {
        for (const x of [PX0 + 0.1, PX1 - 0.1]) tbox(m, x, PH / 2 - 0.25, z, 0.18, PH + 0.3, 0.18, shade(TIM, 0.85 + 0.25 * R(z + x)));
        trod(m, [PX0 + 0.1, PH - 0.3, z], [PX1 - 0.1, 0.1, z], 0.04, 0.04, TIM_D);
      }
      // steps off its east end
      for (let i = 0; i < 3; i++) tbox(m, (PX0 + PX1) / 2, PH - 0.28 - i * 0.24, PZ1 + 0.2 + i * 0.32, 1.5, 0.08, 0.36, shade(PLANK, 0.8 + 0.1 * i));
      // freight
      crate(m, PX1 - 0.6, PZ0 + 0.7, PH, 0.9, 0.2);
      crate(m, PX1 - 0.5, PZ0 + 1.7, PH, 0.7, -0.3, WOOD.raw);
      crate(m, PX1 - 0.6, PZ0 + 0.8, PH + 0.9, 0.6, 0.5);
      barrel(m, PX1 - 0.5, -1.4, PH);
      barrel(m, PX1 - 0.55, -0.6, PH, WOOD.dark);
      sack(m, PX0 + 0.7, PH, -7.4, 0.2);
      sack(m, PX0 + 0.9, PH, -8.2, 1.5);
      // drill steels in a rack, a coil of rope
      tbox(m, PX1 - 0.25, PH + 0.9, -2.9, 0.1, 0.1, 1.4, TIM_D);
      for (let i = 0; i < 6; i++) m.rod([PX1 - 0.5, PH, -3.5 + i * 0.24], [PX1 - 0.25, PH + 1.5 + 0.3 * R(i), -3.5 + i * 0.24], 0.022, 0.022, 4, 0x4a4a4e, 0.6);
      m.cyl(PX0 + 0.8, PH, PH + 0.16, -0.2, 0.3, 0.3, 8, 0x8a7a5a, 0);

      // ---- the tipple: four legs, a hopper, a chute over the cart
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) tbox(m, sx * 1.35, 3.55, TZ + sz * 1.45, 0.26, 7.3, 0.26, shade(TIM, 0.9 + 0.15 * sx * sz));
        tbox(m, sx * 1.35, 2.75, TZ, 0.18, 0.22, 3.1, TIM_D);
        tbox(m, sx * 1.35, 5.95, TZ, 0.18, 0.22, 3.1, TIM_D);
        trod(m, [sx * 1.35, 0.3, TZ - 1.45], [sx * 1.35, 2.7, TZ + 1.45], 0.05, 0.05, shade(TIM, 0.8));
        trod(m, [sx * 1.35, 0.3, TZ + 1.45], [sx * 1.35, 2.7, TZ - 1.45], 0.05, 0.05, shade(TIM, 0.8));
        tbox(m, 0, 2.75, TZ + sx * 1.45, 2.9, 0.22, 0.18, TIM_D);
        tbox(m, 0, 5.95, TZ + sx * 1.45, 2.9, 0.22, 0.18, TIM_D);
      }
      m.taper(0, 3.55, TZ, 0.7, 1.5, 0.8, 3.5, 3.3, shade(PLANK, 0.7), 0);
      tbox(m, 0, 5.0, TZ, 2.46, 1.4, 2.66, shade(PLANK, 0.82));
      for (let k = 0; k < 4; k++) {
        tbox(m, 0, 4.45 + k * 0.36, TZ, 2.52, 0.05, 2.72, shade(TIM_D, 0.8));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 1.22, 5.0, TZ + sz * 1.32, 0.12, 1.5, 0.12, TIM);
      m.blob(0.2, 5.75, TZ, 1.0, 0.36, 1.1, 6, 3, ORE, 0);
      m.blob(-0.3, 5.95, TZ + 0.3, 0.3, 0.2, 0.3, 5, 2, 0x9a9aa8, 0.4);
      m.box(0, 2.45, TZ, 0.62, 0.8, 0.7, 0x3a3634, 0.4);
      m.box(0, 2.08, TZ, 0.7, 0.07, 0.78, RUST, 0.3);
      m.rod([0.3, 2.5, TZ], [1.9, 2.0, TZ + 0.2], 0.035, 0.035, 4, IRON, 0.5);
      m.box(1.9, 2.0, TZ + 0.2, 0.08, 0.3, 0.08, 0x8c2a22, 0);
      // a tin hat over it
      m.taper(0, 7.35, TZ, 3.7, 0.7, 3.7, 0.2, 1.0, shade(TIN, 0.75), 0.35);
      lantern(d, m, -1.9, 3.3, TZ - 1.45, 19);
      tbox(m, -1.62, 3.55, TZ - 1.45, 0.6, 0.07, 0.07, TIM_D);

      // ---- the high trestle from the upper drift, where the muck comes in
      for (const sz of [-1, 1]) {
        tbox(m, 6.6, TY - 0.14, TZ + sz * 0.45, 10.4, 0.24, 0.16, TIM);
        m.box(6.6, TY + 0.06, TZ + sz * 0.305, 10.4, 0.07, 0.06, 0x5a544e, 0.5);
      }
      for (let x = 1.7; x < 11.8; x += 0.62) tbox(m, x, TY - 0.0, TZ, 0.15, 0.07, 1.25, shade(TIM_D, 0.8 + 0.4 * R(x)));
      for (const x of [4.4, 7.2, 10.0]) {
        for (const sz of [-1, 1]) trod(m, [x, -0.5, TZ + sz * 1.5], [x, TY - 0.2, TZ + sz * 0.5], 0.13, 0.11, shade(TIM, 0.85 + 0.2 * R(x + sz)));
        tbox(m, x, TY - 0.3, TZ, 0.16, 0.18, 1.3, TIM_D);
        tbox(m, x, TY * 0.45, TZ, 0.12, 0.14, 2.2, TIM_D);
        trod(m, [x, TY * 0.45, TZ - 1.05], [x, TY - 0.4, TZ + 0.5], 0.04, 0.04, shade(TIM, 0.8));
      }
      for (const sz of [-1, 1]) {
        trod(m, [4.4, TY * 0.45, TZ + sz * 1.05], [7.2, TY - 0.4, TZ + sz * 0.55], 0.04, 0.04, shade(TIM, 0.8));
        trod(m, [7.2, TY * 0.45, TZ + sz * 1.05], [10.0, TY - 0.4, TZ + sz * 0.55], 0.04, 0.04, shade(TIM, 0.8));
      }
      oreCart(m, 2.9, TY + 0.1, TZ, Math.PI / 2, true);
      // the upper drift's mouth: a timber set against the rock, a lamp left burning
      for (const sz of [-1, 1]) trod(m, [11.6, TY - 0.3, TZ + sz * 1.3], [11.6, TY + 2.5, TZ + sz * 1.05], 0.14, 0.12, TIM);
      tbox(m, 11.6, TY + 2.6, TZ, 0.3, 0.26, 2.7, shade(TIM, 1.1));
      m.box(12.0, TY + 1.2, TZ, 0.1, 2.6, 2.3, 0x0c0a09, 0);
      put(d, m, 'mn_bulb', 11.5, TY + 2.45, TZ + 0.6, 1.2);

      // ---- the board over the line
      const GZ = 7.0;
      const gy = path.at(GZ, [0, 0, 0])[1] - FY;
      for (const sx of [-1, 1]) tbox(m, sx * 2.15, (gy + 3.5) / 2 - 0.2, GZ, 0.2, 3.5 - gy + 0.4, 0.2, TIM);
      tbox(m, 0, 3.4, GZ, 4.7, 0.2, 0.2, TIM_D);
      for (const sx of [-1, 1]) trod(m, [sx * 2.15, 2.6, GZ], [sx * 1.4, 3.35, GZ], 0.05, 0.05, TIM_D);
      m.push().translate(0, 2.9, GZ - 0.1).rotate(0, Math.PI, 0);
      tbox(m, 0, 0, -0.03, 4.0, 0.84, 0.05, TIM_D);
      d.sign(m, 'Ore Line — Pump House', 0, 0, 0.01, 3.9, 0.76, { bg: '#e8dcc0', ink: '#2c2420', border: '#2c2420', sub: 'Brake on · Lean into the curves' });
      m.pop();
      put(d, m, 'mn_bulb_r', -1.6, 3.3, GZ - 0.15, 1.2);
      put(d, m, 'mn_bulb_r', 1.6, 3.3, GZ - 0.15, 1.2);

      // ---- the brake-man's hut, the lever frame, the bell
      m.push().translate(-3.5, 0, 2.6).rotate(0, Math.PI / 2, 0);
      shackFront(d, m, 2.0, 2.3, 57);
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 1.0, 0, -1.0).rotate(0, (sx * Math.PI) / 2, 0);
        boards(m, -1.0, 1.0, 0, (x) => 2.3 + (sx * x) * 0.15, WOOD.grey, 59 + sx, 0.3, 0, true);
        m.pop();
      }
      m.push().translate(0, 0, -2.0).rotate(0, Math.PI, 0);
      boards(m, -1.0, 1.0, 0, 2.6, WOOD.grey, 63, 0.3);
      m.box(0.2, 1.5, 0.03, 0.64, 0.6, 0.04, GLOW_DIM, 0);
      m.pop();
      m.push().translate(0, 2.5, -0.9).rotate(0.15, 0, 0);
      for (let k = 0; k < 3; k++) m.box(-0.75 + k * 0.75, 0, 0, 0.78, 0.03, 2.6, k === 1 ? shade(RUST, 1.1) : shade(TIN, 0.75), 0.3);
      m.pop();
      m.cyl(0.6, 2.2, 3.3, -1.5, 0.07, 0.07, 6, IRON, 0.4);
      m.pop();
      tbox(m, -1.9, 0.12, 3.9, 0.5, 0.24, 1.3, TIM_D);
      for (let i = 0; i < 3; i++) {
        m.rod([-1.9, 0.2, 3.45 + i * 0.42], [-1.9 + (i === 1 ? 0.25 : -0.2), 1.25, 3.45 + i * 0.42 + 0.05], 0.03, 0.03, 4, IRON, 0.5);
        m.box(-1.9 + (i === 1 ? 0.25 : -0.2), 1.3, 3.5 + i * 0.42, 0.06, 0.16, 0.06, i === 1 ? 0x8c2a22 : 0xd8ccb4, 0);
      }
      tbox(m, -2.45, 1.3, 5.0, 0.12, 2.6, 0.12, TIM_D);
      tbox(m, -2.2, 2.5, 5.0, 0.6, 0.07, 0.07, TIM_D);
      m.cyl(-2.0, 2.15, 2.42, 5.0, 0.16, 0.07, 7, BRASS, 0.8);
    },
    FY,
  );
  d.solid(X, Z, yaw, FY, (PX0 + PX1) / 2, PH / 2, (PZ0 + PZ1) / 2, (PX1 - PX0) / 2, PH / 2, (PZ1 - PZ0) / 2);
  for (let i = 0; i < 3; i++) d.solid(X, Z, yaw, FY, (PX0 + PX1) / 2, PH - 0.5 - i * 0.24, PZ1 + 0.2 + i * 0.32, 0.75, 0.26, 0.18);
  for (const z of [-1.75, TZ, -6.3]) d.solid(X, Z, yaw, FY, 0, 0.7, z, 0.5, 0.7, 0.75);
  d.solid(X, Z, yaw, FY, 0, 0.4, -L - 0.1, 0.65, 0.4, 0.2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [wx, wz] = world(sx * 1.35, TZ + sz * 1.45);
      d.post(wx, FY, wz, 0.2, 4);
    }
    const [gx, gz] = world(sx * 2.15, 7.0);
    d.post(gx, FY - 1, gz, 0.15, 4.4);
  }
  for (const x of [4.4]) {
    for (const sz of [-1, 1]) {
      const [wx, wz] = world(x, TZ + sz * 1.4);
      d.post(wx, FY, wz, 0.2, 3);
    }
  }
  d.solid(X, Z, yaw, FY, -3.5 - 1.0, 1.2, 2.6, 1.0, 1.2, 1.0);
  d.solid(X, Z, yaw, FY, -1.9, 0.5, 3.9, 0.3, 0.5, 0.7);
  const [bx, bz] = world(-2.45, 5.0);
  d.post(bx, FY, bz, 0.1, 2.6);
}

/** Santa Barbara's niche in the south wall, and the board of the men who did not come up. */
function chapel(d: Dresser, FY: number): void {
  const X = 134.6;
  const Z = 70.6;
  const YAW = Math.PI; // faces north, into the camp
  d.place(
    X,
    Z,
    YAW,
    (m) => {
      // the shrine: a boarded niche under a peaked roof
      m.push().translate(0, 0, -0.9);
      boards(m, -1.3, 1.3, 0, (x) => 3.1 - Math.abs(x) * 0.6, 0x6a2e26, 101, 0.26);
      m.pop();
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 1.3, 0, -0.35).rotate(0, (-sx * Math.PI) / 2, 0);
        boards(m, -0.55, 0.55, 0, 2.32, 0x5a2a22, 103 + sx, 0.26, 0, true);
        m.pop();
        tbox(m, sx * 1.3, 1.2, 0.2, 0.14, 2.4, 0.14, TIM);
        m.push().translate(sx * 0.72, 2.78, -0.3).rotate(0, 0, -sx * 0.54);
        tbox(m, 0, 0, 0, 1.75, 0.06, 1.5, shade(TIM_D, 1.1));
        m.pop();
      }
      // the cross on the peak
      m.box(0, 3.75, -0.3, 0.1, 1.1, 0.1, 0xd8ccb4, 0);
      m.box(0, 3.95, -0.3, 0.6, 0.1, 0.1, 0xd8ccb4, 0);
      // the saint, painted on a board: blue robe, red cloak, her tower, a gilt halo
      m.box(0, 2.0, -0.86, 0.9, 1.25, 0.05, 0xb8893a, 0.5);
      m.box(0, 2.0, -0.83, 0.78, 1.13, 0.02, 0x2a3a52, 0);
      m.taper(0, 1.85, -0.81, 0.44, 0.72, 0.02, 0.4, 1, 0x4f6fa0, 0);
      m.taper(-0.06, 1.8, -0.8, 0.5, 0.5, 0.02, 0.3, 1, 0x9a3a2c, 0);
      m.box(0, 2.3, -0.8, 0.14, 0.16, 0.02, 0xd8b090, 0);
      m.cyl(0, 2.28, 2.3, -0.82, 0.01, 0.01, 3, BRASS, 0.9);
      m.box(0, 2.33, -0.815, 0.28, 0.28, 0.01, [1.6, 1.15, 0.4], 0.8);
      m.box(0.26, 1.75, -0.8, 0.13, 0.4, 0.02, 0xcfc3a4, 0);
      // the altar: three steps of candles
      for (let s = 0; s < 3; s++) m.box(0, 0.5 + s * 0.2, -0.3 - s * 0.2, 2.3, 0.4 + s * 0.4, 0.22, shade(0x6a2e26, 0.8 + 0.15 * s), 0);
      m.box(0, 0.3, 0.0, 2.3, 0.6, 0.4, shade(0x6a2e26, 0.7), 0);
      m.box(0, 0.615, 0.0, 2.36, 0.04, 0.46, 0xd8ccb4, 0);
      for (let s = 0; s < 3; s++) {
        for (let k = 0; k < 5; k++) {
          if (s === 2 && Math.abs(k - 2) < 1) continue;
          put(d, m, R(s * 5 + k) < 0.5 ? 'mn_candles' : 'mn_candle', -0.92 + k * 0.46 + (R(k + s) - 0.5) * 0.1, 0.71 + s * 0.4 - (s === 0 ? 0.07 : 0), -0.3 - s * 0.2 + (s === 0 ? 0.25 : 0), 0.8 + 0.4 * R(k * 3 + s));
        }
      }
      // paper flowers in tins
      for (const sx of [-1, 1]) {
        m.cyl(sx * 1.0, 0.63, 0.8, 0.08, 0.06, 0.07, 6, 0x9a9ea2, 0.6);
        for (let i = 0; i < 4; i++) m.blob(sx * 1.0 + (R(i + sx) - 0.5) * 0.16, 0.9 + 0.08 * R(i * 3), 0.08 + (R(i * 7) - 0.5) * 0.12, 0.05, 0.05, 0.05, 5, 2, pick([0xb53a2a, 0xe8c060, 0xd8ccb4, 0xc86a8a] as Col[], R(i * 5 + sx)), 0);
      }
      // a kneeler
      tbox(m, 0, 0.2, 1.25, 1.5, 0.08, 0.36, shade(PLANK, 0.9));
      for (const sx of [-1, 1]) tbox(m, sx * 0.65, 0.09, 1.25, 0.1, 0.18, 0.34, TIM_D);
      m.box(0, 0.26, 1.25, 1.3, 0.05, 0.28, 0x7a3a34, 0);

      // ---- the board: twelve pegs, twelve brass tags last spring
      m.push().translate(-2.75, 0, -0.35).rotate(0, 0.35, 0);
      for (const sx of [-1, 1]) tbox(m, sx * 0.95, 1.2, 0, 0.12, 2.5, 0.12, TIM_D);
      m.box(0, 1.55, 0.02, 1.9, 1.2, 0.05, 0x2c2420, 0);
      for (let i = 0; i < 12; i++) {
        const x = -0.72 + (i % 6) * 0.29;
        const y = 1.8 - Math.floor(i / 6) * 0.48;
        m.box(x, y, 0.07, 0.03, 0.03, 0.08, IRON, 0.4);
        if ([1, 4, 6, 9, 10].includes(i)) m.box(x, y - 0.09, 0.07, 0.07, 0.1, 0.015, BRASS, 0.8);
        else {
          // a cap left on the peg
          m.blob(x, y - 0.04, 0.12, 0.1, 0.07, 0.09, 5, 2, i % 2 ? 0x3a3028 : 0x4a4038, 0);
          m.box(x, y - 0.07, 0.2, 0.14, 0.02, 0.08, 0x2a2420, 0);
        }
      }
      tbox(m, 0, 0.86, 0.14, 1.9, 0.05, 0.26, shade(PLANK, 0.85));
      for (let i = 0; i < 7; i++) put(d, m, i % 3 ? 'mn_candle' : 'mn_candles', -0.8 + i * 0.27, 0.89, 0.15, 0.7 + 0.3 * R(i));
      d.sign(m, 'Gone Below', 0, 2.4, 0.06, 1.7, 0.42, { bg: '#2c2420', ink: '#d8ccb4', border: '#6a5a4a' });
      m.pop();
      d.lamps.push({ pos: m.xf(0, 1.7, 0.9), color: 0xffb060, radius: 10, flicker: 0.2 });
    },
    FY,
  );
  d.solid(X, Z, YAW, FY, 0, 1.3, -0.35, 1.35, 1.3, 0.6);
  d.solid(X, Z, YAW, FY, -2.75, 1.2, -0.3, 1.0, 1.2, 0.2);
}

/** The spring in the south alcove: a rock basin, a launder from the wall, the camp's wash place. */
function spring(d: Dresser, FY: number): void {
  const X = 146.4;
  const Z = 71.6;
  d.place(
    X,
    Z,
    Math.PI,
    (m) => {
      // the basin: a ring of set stones round dark water
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        m.blob(Math.cos(a) * 1.35, 0.12, Math.sin(a) * 1.05, 0.42 + 0.14 * R(i), 0.26 + 0.1 * R(i + 3), 0.36, 5, 3, shade(ROCK, 0.85 + 0.3 * R(i * 3)), 0);
      }
      m.cyl(0, 0.1, 0.2, 0, 1.25, 1.25, 9, 0x1e3038, 0.95);
      // the launder: a split-log trough from a crack in the rock
      m.push().translate(0, 0, -1.9).rotate(0.16, 0, 0);
      tbox(m, 0, 1.3, 0.9, 0.3, 0.06, 2.4, shade(WOOD.grey, 0.8));
      for (const sx of [-1, 1]) tbox(m, sx * 0.15, 1.38, 0.9, 0.05, 0.16, 2.4, shade(WOOD.grey, 0.7));
      m.box(0, 1.35, 0.9, 0.2, 0.03, 2.4, 0x6a8a94, 0.9);
      m.pop();
      m.box(0, 0.6, 0.12, 0.12, 0.9, 0.05, 0x8aa8b0, 0.8);
      for (const sx of [-1, 1]) trod(m, [sx * 0.3, 0, -1.0], [0, 1.25, -0.8], 0.05, 0.05, TIM_D);
      // water barrels, a yoke and buckets, a dipper
      barrel(m, 2.2, -0.4);
      barrel(m, 2.9, 0.1);
      barrel(m, 2.3, 0.5, 0, WOOD.dark);
      m.cyl(2.9, 0.92, 0.95, 0.1, 0.3, 0.3, 8, 0x1e3038, 0.9);
      for (const sx of [-1, 1]) {
        m.cyl(-2.1 + sx * 0.5, 0, 0.34, 1.4, 0.15, 0.18, 7, shade(WOOD.raw, 0.9), 0);
        m.cyl(-2.1 + sx * 0.5, 0.2, 0.22, 1.4, 0.19, 0.19, 7, IRON, 0.5);
      }
      trod(m, [-2.9, 0.42, 1.45], [-1.3, 0.42, 1.35], 0.04, 0.04, WOOD.tan);
      // the wash place: a tub on a bench, a washboard, a mangle
      tbox(m, -2.4, 0.5, -0.3, 1.6, 0.07, 0.7, shade(PLANK, 0.9));
      for (const sx of [-1, 1]) tbox(m, -2.4 + sx * 0.7, 0.25, -0.3, 0.1, 0.5, 0.6, TIM_D);
      m.cyl(-2.7, 0.54, 0.9, -0.3, 0.36, 0.4, 9, shade(WOOD.raw, 0.85), 0);
      m.cyl(-2.7, 0.84, 0.87, -0.3, 0.34, 0.34, 9, 0x8aa0a8, 0.8);
      m.push().translate(-2.6, 0.95, -0.2).rotate(-0.5, 0.4, 0);
      m.box(0, 0.1, 0, 0.32, 0.5, 0.04, shade(TIN, 0.9), 0.5);
      m.pop();
      m.box(-1.85, 0.75, -0.3, 0.1, 0.5, 0.5, IRON, 0.4);
      m.rod([-1.85, 0.85, -0.5], [-1.85, 0.85, -0.1], 0.07, 0.07, 6, 0xcfc3a4, 0);
      m.rod([-1.85, 0.7, -0.5], [-1.85, 0.7, -0.1], 0.07, 0.07, 6, 0xcfc3a4, 0);
      // two posts, lines of washing back toward the camp
      for (const [px, pz] of [[-3.3, 1.0], [3.4, 1.3]] as [number, number][]) {
        tbox(m, px, 1.3, pz, 0.12, 2.8, 0.12, TIM_D);
        tbox(m, px, 2.5, pz, 0.7, 0.07, 0.07, TIM_D);
      }
      washing(m, [-3.3, 2.5, 1.0], [3.4, 2.5, 1.3], 201, 0.3);
      put(d, m, 'mn_candles', 1.3, 0.3, 0.9, 0.9);
      put(d, m, 'mn_bulb', -3.05, 2.5, 1.0, 1.1);
      put(d, m, 'mn_bulb', 3.15, 2.5, 1.3, 1.1);
    },
    FY,
  );
  d.solid(X, Z, Math.PI, FY, 0, 0.25, 0, 1.6, 0.25, 1.3);
  d.solid(X, Z, Math.PI, FY, 2.5, 0.45, 0.1, 0.75, 0.45, 0.75);
  d.solid(X, Z, Math.PI, FY, -2.4, 0.4, -0.3, 0.85, 0.4, 0.4);
  d.post(X + 3.3, FY, Z - 1.0, 0.1, 2.6);
  d.post(X - 3.4, FY, Z - 1.3, 0.1, 2.6);
}

/** Rock ledges of candle stubs round the walls: [x, height above the floor, z, bearing from the middle]. */
const HOLLOW_LEDGES: [number, number, number, number][] = [
  [164.5, 1.3, 56.0, 0], [165.4, 1.3, 60.0, 9], [162.6, 1.3, 63.3, 18], [157.2, 1.3, 68.5, 36], [155.7, 1.3, 71.7, 45], [153.1, 1.3, 74.0, 54], [149.5, 1.3, 74.7, 63],
  [142.8, 1.3, 73.5, 81], [140.0, 1.3, 73.5, 90], [137.2, 1.3, 73.5, 99], [131.9, 1.3, 71.8, 117], [130.0, 1.3, 69.8, 126], [127.4, 1.3, 68.6, 135], [126.4, 1.3, 42.4, 225],
  [129.0, 1.3, 40.8, 234], [137.6, 1.3, 40.7, 261], [140.0, 1.3, 40.5, 270], [158.5, 1.3, 46.6, 333], [160.7, 1.3, 49.3, 342], [164.9, 1.3, 52.1, 351],
  [167.3, 2.8, 56.0, 0], [169.1, 2.8, 60.6, 9], [165.7, 2.8, 64.3, 18], [158.2, 2.8, 69.2, 36], [156.8, 2.8, 72.8, 45], [154.1, 2.8, 75.4, 54], [150.1, 2.8, 75.8, 63], [145.9, 2.8, 74.1, 72],
  [143.0, 2.8, 75.0, 81], [140.0, 2.8, 75.0, 90], [137.0, 2.8, 75.0, 99], [134.0, 2.8, 74.5, 108], [131.4, 2.8, 72.9, 117], [129.6, 2.8, 70.4, 126], [126.9, 2.8, 69.1, 135], [120.6, 2.8, 70.1, 144],
  [122.4, 2.8, 43.2, 216], [125.3, 2.8, 41.3, 225], [128.1, 2.8, 39.6, 234], [131.1, 2.8, 38.6, 243], [134.4, 2.8, 38.6, 252], [137.3, 2.8, 39.2, 261], [140.0, 2.8, 39.0, 270], [160.0, 2.8, 45.8, 333],
  [162.1, 2.8, 48.8, 342], [166.7, 2.8, 51.8, 351],
  [171.5, 4.6, 56.0, 0], [170.9, 4.6, 60.9, 9], [169.0, 4.6, 65.4, 18], [159.2, 4.6, 70.0, 36], [157.3, 4.6, 73.3, 45], [154.5, 4.6, 76.0, 54], [150.6, 4.6, 76.7, 63], [146.6, 4.6, 76.4, 72],
  [143.2, 4.6, 76.2, 81], [140.0, 4.6, 76.0, 90], [136.8, 4.6, 76.0, 99], [133.6, 4.6, 75.7, 108], [130.9, 4.6, 73.8, 117], [129.0, 4.6, 71.2, 126], [126.0, 4.6, 70.0, 135], [118.0, 4.6, 72.0, 144],
  [120.0, 4.6, 41.5, 216], [124.6, 4.6, 40.6, 225], [127.7, 4.6, 39.0, 234], [130.6, 4.6, 37.5, 243], [133.7, 4.6, 36.7, 252], [137.0, 4.6, 37.0, 261], [140.0, 4.6, 37.3, 270], [163.1, 4.6, 48.5, 342],
  [170.6, 4.6, 51.2, 351],
];

/** Stand rock shelves out of a chamber's wall at the given points and crowd them with candle stubs. */
function candleLedges(d: Dresser, FY: number, cx: number, cz: number, sites: [number, number, number, number][], seed: number, skip = 0): void {
  sites.forEach(([x, h, z], i) => {
    if (R(seed + i * 3.7) < skip) return;
    // pull the shelf a little out of the wall, toward the middle of the cave
    const dx = cx - x;
    const dz = cz - z;
    const l = Math.hypot(dx, dz) || 1;
    const out = -0.25 + 0.2 * R(seed + i);
    const px = x + (dx / l) * out;
    const pz = z + (dz / l) * out;
    const y = FY + h + (R(seed * 3 + i) - 0.5) * 0.7;
    const yaw = Math.atan2(dx, dz);
    const s = 0.8 + 0.5 * R(seed + i * 5.1);
    d.put('mn_ledge', px, y, pz, yaw, s, 0.85 + 0.25 * R(i * 1.7), s);
    const n = 1 + Math.floor(R(seed + i * 9.3) * 3);
    for (let k = 0; k < n; k++) {
      const a = yaw + (R(i * 3 + k) - 0.5) * 2;
      const r = 0.08 + 0.26 * R(i * 7 + k * 3);
      d.put(R(i + k * 5) < 0.7 ? 'mn_candles' : 'mn_candle', px + Math.sin(a) * r, y, pz + Math.cos(a) * r, R(i + k) * 6, 0.9 + 0.5 * R(i * 2 + k));
    }
  });
}

/** How strong a string of lanterns' pool on the ground is. */
const POOL = 1.3;
const WALL_GLOW = 1.0;

function buildHollow(d: Dresser): void {
  const c = chamber('hollow');
  const FY = c.floorY;
  tenement(d, FY);
  cookhouse(d, FY);
  oreDock(d, FY);
  chapel(d, FY);
  spring(d, FY);

  // ---- the floor of the camp: the mess, stalagmites kept as street furniture, the way in
  stage(d, 142, 56, FY, (m) => {
    m.push().translate(139.6, 0, 50.7).rotate(0, 0.06, 0);
    messTable(d, m, 4.8, 3);
    m.pop();
    m.push().translate(140.6, 0, 62.4).rotate(0, 1.1, 0);
    messTable(d, m, 3.0, 9);
    m.pop();

    // the big one in the middle wears a mast for the lantern strings, and a bench round its foot
    stalagmite(m, 144.6, 55.2, 1.25, 5.2, 1);
    tbox(m, 144.6, 6.2, 55.2, 0.14, 4.4, 0.14, TIM_D);
    tbox(m, 144.6, 8.3, 55.2, 0.9, 0.08, 0.08, TIM_D);
    tbox(m, 144.6, 8.3, 55.2, 0.08, 0.08, 0.9, TIM_D);
    for (let i = 0; i < 3; i++) m.cyl(144.6, 1.9 + i * 1.1, 2.0 + i * 1.1, 55.2, 1.0 - i * 0.28, 1.0 - i * 0.28, 7, IRON, 0.4);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      m.push().translate(144.6 + Math.sin(a) * 1.75, 0, 55.2 + Math.cos(a) * 1.75).rotate(0, a, 0);
      tbox(m, 0, 0.45, 0, 1.6, 0.07, 0.4, shade(PLANK, 0.8 + 0.25 * R(i)));
      tbox(m, 0, 0.22, -0.1, 0.1, 0.44, 0.1, TIM_D);
      m.pop();
    }
    put(d, m, 'mn_bulb', 145.5, 2.6, 55.7, 1.3);
    put(d, m, 'mn_bulb', 143.9, 3.3, 54.5, 1.3);

    stalagmite(m, 137.4, 63.6, 0.9, 3.5, 2);
    stalagmite(m, 138.5, 64.5, 0.45, 1.5, 3);
    stalagmite(m, 131.6, 64.6, 0.7, 2.6, 4);
    stalagmite(m, 158.6, 56.6, 0.85, 3.2, 5);
    stalagmite(m, 159.6, 55.2, 0.4, 1.3, 6);
    stalagmite(m, 153.4, 68.4, 0.8, 2.9, 7);
    stalagmite(m, 152.2, 69.2, 0.5, 1.7, 8);
    stalagmite(m, 159.4, 51.6, 0.6, 2.2, 9);
    for (const [x, y, z] of [[137.4, 3.55, 63.6], [131.6, 2.65, 64.6], [158.6, 3.25, 56.6], [153.4, 2.95, 68.4], [152.2, 1.75, 69.2], [159.4, 2.25, 51.6], [138.5, 1.55, 64.5]] as V3[]) put(d, m, 'mn_candles', x, y - 0.08, z, 1.1);
    // the notice post: shift lists, wanted bills
    tbox(m, 137.0, 1.1, 62.0, 0.12, 2.2, 0.12, TIM_D);
    m.push().translate(137.0, 1.5, 61.9).rotate(0, Math.PI - 0.5, 0);
    tbox(m, 0, 0, 0.06, 1.1, 0.8, 0.05, shade(PLANK, 0.8));
    for (let i = 0; i < 5; i++) m.box(-0.35 + (i % 3) * 0.33, 0.15 - Math.floor(i / 3) * 0.36, 0.09, 0.26, 0.3, 0.01, shade(0xe0d6bc, 0.8 + 0.2 * R(i)), 0);
    m.pop();

    // duckboards from the drift mouth into the camp
    const walk: V3[] = [[160.6, 0, 67.4], [156.6, 0, 63.6], [151.6, 0, 61.6], [146.2, 0, 59.4], [140.6, 0, 55.6], [136.4, 0, 53.4]];
    for (let i = 0; i < walk.length - 1; i++) {
      const a = walk[i]!;
      const b = walk[i + 1]!;
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
      m.push().translate(a[0], 0, a[2]).rotate(0, yaw, 0);
      const n = Math.floor(L / 0.42);
      for (let k = 0; k < n; k++) {
        if (R(i * 31 + k) < 0.12) continue;
        tbox(m, (R(i * 7 + k) - 0.5) * 0.12, 0.035, (k + 0.5) * (L / n), 1.5 + 0.2 * R(k + i), 0.05, 0.34, shade(PLANK, 0.55 + 0.35 * R(i * 13 + k * 3)));
      }
      for (const sx of [-1, 1]) tbox(m, sx * 0.55, 0.01, L / 2, 0.12, 0.04, L, TIM_D);
      m.pop();
    }

    // the board at the way in
    m.push().translate(159.6, 0, 62.4).rotate(0, 2.35, 0);
    for (const sx of [-1, 1]) tbox(m, sx * 1.2, 1.3, 0, 0.14, 2.8, 0.14, TIM_D);
    tbox(m, 0, 2.1, 0.02, 2.7, 0.9, 0.05, TIM_D);
    d.sign(m, 'Candlewick', 0, 2.1, 0.06, 2.6, 0.8, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'Pop. 40 · Mind your lamp' });
    put(d, m, 'mn_bulb', -1.05, 2.7, 0.2, 1.2);
    put(d, m, 'mn_bulb', 1.05, 2.7, 0.2, 1.2);
    m.pop();

    // timber stacked for the sets, by the east wall
    for (let i = 0; i < 9; i++) trod(m, [160.2 + (i % 4) * 0.34, 0.16 + Math.floor(i / 4) * 0.3, 57.6], [160.6 + (i % 4) * 0.34, 0.16 + Math.floor(i / 4) * 0.3, 61.4 + 0.3 * R(i)], 0.15, 0.15, shade(TIM, 0.8 + 0.4 * R(i * 3)));
  });
  for (const [x, z, r, h] of [[144.6, 55.2, 1.0, 3], [137.4, 63.6, 0.7, 2.4], [131.6, 64.6, 0.5, 2], [158.6, 56.6, 0.65, 2.2], [153.4, 68.4, 0.6, 2], [159.4, 51.6, 0.45, 1.6]] as [number, number, number, number][]) d.post(x, FY, z, r, h);
  d.solid(139.6, 50.7, 0.06, FY, 0, 0.4, 0, 2.4, 0.4, 0.45);
  d.solid(140.6, 62.4, 1.1, FY, 0, 0.4, 0, 1.5, 0.4, 0.45);
  d.solid(161.0, 59.6, 0.1, FY, 0, 0.4, 0, 0.8, 0.4, 2.0);

  // ---- strings of lanterns swagged across the cavern from the mast
  const MAST: V3 = [144.6, FY + 8.3, 55.2];
  const anchors: [V3, number][] = [
    [[126.5, FY + 10.7, 66.5], 2.6],
    [[126.5, FY + 10.7, 57.5], 2.2],
    [[126.5, FY + 7.8, 48.5], 1.8],
    [[134.1, FY + 8.6, 43.9], 1.6],
    [[146.4, FY + 7.7, 45.5], 1.2],
    [[160.6, FY + 6.5, 50.5], 1.9],
    [[162.5, FY + 6.0, 62.0], 2.0],
    [[146.4, FY + 5.5, 72.6], 2.2],
    [[134.6, FY + 4.3, 70.2], 2.0],
  ];
  anchors.forEach(([p, sag], i) => swag(d, MAST, p, sag, 1.45, i + 1));
  // Each string throws a pool of warm light on the ground under its belly. (The lanterns were glass
  // that glowed and lit nothing: the camp's floor lay a third darker than its painting.)
  anchors.forEach(([p, sag], i) => {
    const t = 0.42 + 0.16 * R(i * 7.3);
    const x = MAST[0] + (p[0] - MAST[0]) * t;
    const z = MAST[2] + (p[2] - MAST[2]) * t;
    const y = MAST[1] + (p[1] - MAST[1]) * t - sag * 4 * t * (1 - t) - 0.9;
    d.lamps.push({ pos: new THREE.Vector3(x, Math.max(y, FY + 3.2), z), color: 0xffb8a0, radius: 18, flicker: 0.05, intensity: POOL });
  });
  swag(d, [126.5, FY + 10.7, 66.5], [134.6, FY + 4.3, 70.2], 1.2, 1.5, 21);
  swag(d, [160.6, FY + 6.5, 50.5], [162.5, FY + 6.0, 62.0], 1.5, 1.5, 23);

  // ---- the camp's ground is used ground: the ruts of the ore carts from the hopper round to the
  // way out, the earth they threw up beside them, and stones kicked clear of the walk. (Bare, the
  // floor in front of the camp was one even field of sand with half its painting's detail.)
  stage(d, 148, 64, FY, (m) => {
    const walk = (x: number, z: number): number => {
      // how far a point is from the line of the board walk
      const ax = 157, az = 64.2, bx = 145.5, bz = 58.2;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
    };
    const ruts: [number, number][][] = [
      [[137.5, 71.6], [141.5, 69.4], [145.8, 67.3], [150.2, 66.1], [154.6, 66.0], [158.6, 67.2]],
      [[140.2, 62.2], [143.6, 63.6], [146.8, 65.6], [149.4, 68.4], [151.0, 71.6]],
    ];
    ruts.forEach((knots, li) => {
      // the line drawn fine through its knots: laid knot to knot it was a bent rail on the ground
      const line: [number, number][] = [];
      for (let k = 0; k < knots.length - 1; k++) {
        const p0 = knots[Math.max(0, k - 1)]!;
        const p1 = knots[k]!;
        const p2 = knots[k + 1]!;
        const p3 = knots[Math.min(knots.length - 1, k + 2)]!;
        for (let u = 0; u < 1; u += 0.125) {
          const u2 = u * u;
          const u3 = u2 * u;
          const cr = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - e) * u2 + (3 * b - a - 3 * c + e) * u3);
          line.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
        }
      }
      line.push(knots[knots.length - 1]!);
      for (const side of [-1, 1]) {
        let prev: V3 | null = null;
        for (let i = 0; i < line.length; i++) {
          const a = line[Math.max(0, i - 1)]!;
          const b = line[Math.min(line.length - 1, i + 1)]!;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const nx = -(b[1] - a[1]) / l;
          const nz = (b[0] - a[0]) / l;
          const cur: V3 = [line[i]![0] + nx * 0.55 * side, 0.014, line[i]![1] + nz * 0.55 * side];
          // (a rut comes and goes: deep where the ground was soft, nothing where it was hard)
          const deep = R(li * 13 + Math.floor(i / 3) * 3.1 + side);
          if (prev && deep > 0.22) {
            const w = 0.045 + 0.05 * deep;
            flat(m, prev, cur, w, w, shade(0x33241f, 0.8 + 0.4 * R(i * 5.3 + li)));
            if (R(li * 17 + i * 2.7 + side * 3) > 0.62) {
              const o = 0.13 * side;
              flat(m, [prev[0] + nx * o, 0.018, prev[2] + nz * o], [cur[0] + nx * o, 0.018, cur[2] + nz * o], 0.03, 0.02, 0x6e5852);
            }
          }
          prev = cur;
        }
      }
    });
    for (let i = 0; i < 150; i++) {
      const x = 138.5 + 18.5 * R(i * 3.7 + 1);
      const z = 59.5 + 12.5 * R(i * 5.9 + 2);
      if (walk(x, z) < 1.25) continue;
      const r = 0.05 + 0.13 * R(i * 7.1 + 3) ** 2;
      const tone = R(i * 2.3 + 4);
      m.blob(x, r * 0.3, z, r * (0.8 + 0.5 * R(i + 5)), r * 0.55, r, 5, 2, shade(ROCK, tone < 0.5 ? 0.4 + 0.5 * tone : 1.0 + 0.7 * (tone - 0.5)), 0);
    }
  });

  // ---- candle stubs on every ledge
  candleLedges(d, FY, c.c[0], c.c[2], HOLLOW_LEDGES, 5, 0.12);

  // ---- light: two soft fills hung high (the glow of the whole camp), the rest is local
  d.lamps.push({ pos: new THREE.Vector3(133, FY + 12.5, 56), color: FILL, radius: 46, flicker: 0.03 });
  d.lamps.push({ pos: new THREE.Vector3(151, FY + 11, 54), color: 0xffc0a0, radius: 40, flicker: 0.03 });
  // (and the camp's glow stands on the cave wall behind the strings: the lanterns hung against black)
  for (const [x, y, z] of [[116, 11, 45], [115, 13, 60], [128, 15, 40]] as V3[]) {
    d.lamps.push({ pos: inAir(c, new THREE.Vector3(x, FY + y, z), 3), color: 0xf088a8, radius: 23, flicker: 0.03, intensity: WALL_GLOW });
  }
  stage(d, 126, 57, FY, (m) => {
    lantern(d, m, 127.3, 2.65, 51.5, 15); // over the store counter
    tbox(m, 127.0, 2.92, 51.5, 0.9, 0.06, 0.06, TIM_D);
    lantern(d, m, 126.9, 5.7, 61.0, 14); // on the first-floor walk
    tbox(m, 126.7, 5.97, 61.0, 0.6, 0.06, 0.06, TIM_D);
  });
}

// ====================================================================== the Pump House

const BRICK: Col = 0x8a4a38;
const STEEL: Col = 0x4b4f55;
const ENGINE: Col = 0x1d3229; // the engine's green paint
const LAGGING: Col = 0xb8ae96;
const COAL: Col = 0x1b1a1d;
const FIRE: Col = [7.5, 3.2, 0.8];

/** Brickwork in courses: a block centred on (cx, cz) from y0 to y1. */
function brick(m: MeshBuilder, cx: number, y0: number, y1: number, cz: number, w: number, dp: number, seed: number, col: Col = BRICK): void {
  const n = Math.max(1, Math.round((y1 - y0) / 0.32));
  const h = (y1 - y0) / n;
  for (let k = 0; k < n; k++) {
    const inset = k % 2 ? 0.04 : 0;
    m.box(cx, y0 + h * (k + 0.5), cz, w - inset, h, dp - inset, shade(col, 0.7 + 0.42 * R(seed * 3.1 + k * 7.3)), 0);
  }
}

/** A flanged iron pipe through the given points. */
function pipeRun(m: MeshBuilder, pts: V3[], r: number, col: Col, every = 2.6, gloss = 0.35): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (l < 0.01) continue;
    const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    m.rod(a, b, r, r, 8, shade(col, 0.9 + 0.2 * R(i * 3.3 + a[0])), gloss);
    const n = Math.max(1, Math.round(l / every));
    for (let k = i > 0 ? 1 : 0; k <= n; k++) {
      const t = k / n;
      const u = Math.min(0.5, (r * 0.22) / l);
      m.rod(at(Math.max(0, t - u)), at(Math.min(1, t + u)), r * 1.34, r * 1.34, 8, shade(col, 0.75), gloss);
    }
    if (i > 0) m.blob(a[0], a[1], a[2], r * 1.14, r * 1.14, r * 1.14, 8, 4, col, gloss);
  }
}

/** A hand wheel on a spindle: the wheel's axis runs along (ax, ay, az) from the point given. */
function valveWheel(m: MeshBuilder, p: V3, axis: V3, r: number, col: Col, stem = 0.3, wheel = true): void {
  const e: V3 = [p[0] + axis[0] * stem, p[1] + axis[1] * stem, p[2] + axis[2] * stem];
  m.rod(p, e, r * 0.12, r * 0.12, 5, STEEL, 0.5);
  if (!wheel) {
    // a bare spindle, its square filed bright
    m.rod(e, [e[0] + axis[0] * 0.07, e[1] + axis[1] * 0.07, e[2] + axis[2] * 0.07], r * 0.09, r * 0.09, 4, [0.9, 0.9, 0.95], 0.8);
    return;
  }
  // two vectors across the axis
  const u: V3 = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [-axis[2], 0, axis[0]];
  const ul = Math.hypot(u[0], u[1], u[2]);
  u[0] /= ul;
  u[1] /= ul;
  u[2] /= ul;
  const v: V3 = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]];
  const on = (a: number, f = 1): V3 => [e[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r * f, e[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r * f, e[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r * f];
  const N = 10;
  for (let i = 0; i < N; i++) tube(m, on((i / N) * Math.PI * 2), on(((i + 1) / N) * Math.PI * 2), r * 0.11, col, 0.3);
  for (let i = 0; i < 4; i++) tube(m, on((i / 4) * Math.PI * 2, 0.1), on((i / 4) * Math.PI * 2, 0.95), r * 0.07, col, 0.3);
  m.blob(e[0], e[1], e[2], r * 0.2, r * 0.2, r * 0.2, 5, 2, STEEL, 0.5);
}

/** A dial gauge facing +z of the frame. */
function gauge(m: MeshBuilder, x: number, y: number, z: number, r: number, needle: number): void {
  m.push().translate(x, y, z).rotate(Math.PI / 2, 0, 0);
  m.cyl(0, 0, 0.07, 0, r, r, 10, BRASS, 0.6);
  m.cyl(0, 0.07, 0.08, 0, r * 0.84, r * 0.84, 10, 0xe8e0c8, 0);
  m.pop();
  m.rod([x, y, z + 0.085], [x + Math.cos(needle) * r * 0.7, y + Math.sin(needle) * r * 0.7, z + 0.085], 0.012, 0.006, 3, 0x1a1414, 0);
}

/** The engine's flywheel, turning in the plane z = const. */
function flywheel(m: MeshBuilder, x: number, y: number, z: number, r: number, a0: number): void {
  m.push().translate(x, y, z);
  const N = 20;
  const chord = 2 * r * Math.tan(Math.PI / N) + 0.03;
  for (let i = 0; i < N; i++) {
    m.push().rotate(0, 0, a0 + (i / N) * Math.PI * 2);
    m.box(0, r - 0.21, 0, chord, 0.42, 0.44, i % 5 === 0 ? shade(ENGINE, 1.3) : shade(ENGINE, 0.9 + 0.15 * R(i * 3.3)), 0.3);
    m.box(0, r + 0.005, 0, chord, 0.03, 0.5, STEEL, 0.5);
    m.pop();
  }
  for (let i = 0; i < 8; i++) {
    const a = a0 + (i / 8) * Math.PI * 2;
    m.rod([Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [Math.cos(a) * (r - 0.38), Math.sin(a) * (r - 0.38), 0], 0.17, 0.1, 6, shade(ENGINE, 1.15), 0.3);
  }
  m.push().rotate(Math.PI / 2, 0, 0);
  m.cyl(0, -0.36, 0.36, 0, 0.52, 0.52, 10, ENGINE, 0.3);
  m.cyl(0, -0.42, 0.42, 0, 0.3, 0.3, 8, BRASS, 0.5);
  m.cyl(0, -0.75, 0.85, 0, 0.16, 0.16, 8, STEEL, 0.5);
  m.pop();
  m.pop();
}

/** The discharge main: out of the Pump House along the drain's east wall, all the way to the canyon. Returns its last point. */
function drainMain(d: Dresser, r: number): V3 {
  const path = galleryPath('drain');
  const p: V3 = [0, 0, 0];
  const t: V3 = [0, 0, 0];
  const pts: V3[] = [];
  for (let s = 0; ; s += 3.6) {
    const ss = Math.min(s, path.length);
    path.at(ss, p);
    path.tangent(ss, t);
    const l = Math.hypot(t[0], t[2]) || 1;
    pts.push([p[0] + (t[2] / l) * 1.3, p[1] + 2.35, p[2] - (t[0] / l) * 1.3]);
    if (ss >= path.length) break;
  }
  // in runs, so each lands in the cells it passes through
  for (let i = 0; i < pts.length - 1; i += 3) {
    const run = pts.slice(i, i + 4);
    const o = run[0]!;
    const m = d.at(o[0], o[2], 0, o[1]);
    m.translate(-o[0], -o[1], -o[2]);
    pipeRun(m, run, r, RED_LEAD, 3.6, 0.12);
    // a strap up to the roof at each joint
    for (const q of run.slice(1)) m.box(q[0], q[1] + r + 0.4, q[2], 0.05, 0.8, 0.05, IRON, 0.3);
    m.pop();
  }
  return pts[pts.length - 1]!;
}

const FILL_K = 0.6;
const WASH_K = 1.7;

function pumpHouse(d: Dresser): void {
  const c = chamber('pump_house');
  const FY = c.floorY;
  const roof = (x: number, z: number, cap = 22): number => Math.min((roofY(c, x, z) || FY + cap) - FY, cap);
  // ---- the engine: bed, cylinder, A-frames, the beam, the pump end
  const BX = 301.1; // the beam's centre
  const BZ = 55.5;
  const BY = 7.45;
  const TILT = 0.1; // pump end up
  const HL = 4.3; // half the beam
  const CX = BX - HL * Math.cos(TILT); // the cylinder
  const PX = BX + HL * Math.cos(TILT); // the pit
  const WX = 299.3; // the flywheel
  const WY = 4.05;
  const WZ = 57.62;
  stage(d, 300, 55, FY, (m) => {
    brick(m, 299.8, 0, 0.9, BZ, 8.4, 2.4, 1);
    for (const z of [BZ - 0.95, BZ + 0.95]) tbox(m, 299.8, 0.98, z, 8.5, 0.16, 0.3, TIM_D);
    for (let k = 0; k < 9; k++) for (const z of [BZ - 0.95, BZ + 0.95]) m.cyl(296.0 + k * 0.95, 1.06, 1.14, z, 0.05, 0.05, 5, STEEL, 0.5);
    // the cylinder, lagged in wood and banded in brass
    m.cyl(CX, 0.9, 1.12, BZ, 1.08, 1.08, 12, IRON, 0.4);
    m.cyl(CX, 1.12, 4.3, BZ, 0.86, 0.86, 12, ENGINE, 0.3);
    for (const y of [1.5, 2.7, 3.9]) m.cyl(CX, y, y + 0.09, BZ, 0.885, 0.885, 12, BRASS, 0.6);
    m.cyl(CX, 4.3, 4.48, BZ, 1.02, 1.02, 12, IRON, 0.4);
    for (let i = 0; i < 8; i++) m.cyl(CX + Math.cos(i * 0.785) * 0.92, 4.48, 4.54, BZ + Math.sin(i * 0.785) * 0.92, 0.045, 0.045, 5, STEEL, 0.5);
    m.cyl(CX, 4.48, 4.8, BZ, 0.2, 0.2, 8, BRASS, 0.6);
    m.cyl(CX, 4.8, BY - HL * Math.sin(TILT) - 0.5, BZ, 0.06, 0.06, 6, [0.86, 0.87, 0.9], 0.8);
    // the valve chest on its north side, with its rods and the steam pipe down into it
    m.box(CX, 2.7, BZ - 1.05, 0.7, 2.6, 0.5, IRON, 0.4);
    m.box(CX, 2.7, BZ - 1.32, 0.5, 2.2, 0.06, shade(ENGINE, 1.2), 0.3);
    for (const sx of [-0.2, 0.2]) m.cyl(CX + sx, 4.0, 6.4, BZ - 1.05, 0.025, 0.025, 4, STEEL, 0.5);
    m.box(CX, 6.4, BZ - 0.8, 0.6, 0.05, 0.6, STEEL, 0.5);
    gauge(m, CX + 0.2, 3.1, BZ + 0.87, 0.16, 2.2);
    // the A-frames, one each side of the beam
    for (const z of [BZ - 0.75, BZ + 0.75]) {
      for (const sx of [-1, 1]) {
        m.rod([BX + sx * 2.1, 0.9, z], [BX + sx * 0.12, BY - 0.1, z], 0.24, 0.17, 6, ENGINE, 0.3);
        m.box(BX + sx * 2.1, 1.0, z, 0.7, 0.2, 0.6, IRON, 0.4);
      }
      m.rod([BX - 1.25, 3.6, z], [BX + 1.25, 3.6, z], 0.11, 0.11, 6, shade(ENGINE, 1.15), 0.3);
      m.box(BX, BY, z, 0.6, 0.5, 0.3, BRASS, 0.6);
    }
    for (const sx of [-1, 1]) m.rod([BX + sx * 1.48, 2.9, BZ - 0.75], [BX + sx * 1.48, 2.9, BZ + 0.75], 0.08, 0.08, 5, shade(ENGINE, 1.1), 0.3);
    m.push().translate(BX, BY, BZ).rotate(Math.PI / 2, 0, 0);
    m.cyl(0, -1.0, 1.0, 0, 0.17, 0.17, 8, STEEL, 0.5);
    m.pop();
    // the beam: two plates deep in the middle, a pin at each end
    m.push().translate(BX, BY, BZ).rotate(0, 0, TILT);
    for (const z of [-0.22, 0.22]) {
      m.box(0, 0.05, z, 3.2, 1.05, 0.1, ENGINE, 0.3);
      for (const sx of [-1, 1]) {
        m.box(sx * 2.45, 0.02, z, 1.8, 0.78, 0.1, shade(ENGINE, 1.08), 0.3);
        m.box(sx * 3.75, 0, z, 1.1, 0.5, 0.1, shade(ENGINE, 0.95), 0.3);
      }
      m.box(0, 0.62, z, 6.6, 0.06, 0.14, shade(ENGINE, 1.3), 0.3);
    }
    for (const x of [-HL, -1.8, 0, 1.8, HL]) {
      m.push().translate(x, 0, 0).rotate(Math.PI / 2, 0, 0);
      m.cyl(0, x === -1.8 ? -0.3 : -0.34, x === -1.8 ? 1.95 : 0.34, 0, x === 0 ? 0.26 : 0.1, x === 0 ? 0.26 : 0.1, 8, x === 0 ? BRASS : STEEL, x === 0 ? 0.6 : 0.12);
      m.pop();
    }
    // the parallel motion over the cylinder
    m.rod([-HL, 0, 0.3], [-HL + 0.1, -0.5, 0.3], 0.04, 0.04, 4, STEEL, 0.5);
    m.rod([-HL, 0, -0.3], [-HL + 0.1, -0.5, -0.3], 0.04, 0.04, 4, STEEL, 0.5);
    m.rod([-HL + 1.3, -0.1, 0.3], [-HL + 0.1, -0.5, 0.3], 0.03, 0.03, 4, STEEL, 0.5);
    m.rod([-HL + 1.3, -0.1, -0.3], [-HL + 0.1, -0.5, -0.3], 0.03, 0.03, 4, STEEL, 0.5);
    m.box(-HL + 0.1, -0.5, 0, 0.14, 0.14, 0.75, BRASS, 0.6);
    m.pop();
    // the pump rod: a balk of pine strapped in iron, down into the pit
    const topY = BY + HL * Math.sin(TILT);
    // (oiled and smoke-dark: as raw pine, 0x9a7450, it stood beside the boiler lamps as a glowing orange bar)
    m.box(PX, (topY - 0.6) / 2 - 0.2, BZ, 0.3, topY - 0.6 + 0.4, 0.3, 0x401316, 0);
    for (let y = 1.1; y < topY - 0.8; y += 0.75) m.box(PX, y, BZ, 0.36, 0.14, 0.36, IRON, 0.2);
    m.box(PX, topY - 0.5, BZ, 0.2, 0.9, 0.5, IRON, 0.4);
    // guides for it on a timber frame over the pit
    for (const z of [BZ - 1.3, BZ + 1.3]) tbox(m, PX + 0.5, 1.9, z, 0.2, 3.8, 0.2, TIM);
    tbox(m, PX + 0.5, 3.7, BZ, 0.22, 0.22, 2.9, TIM);
    m.box(PX + 0.25, 3.7, BZ, 0.7, 0.14, 0.5, IRON, 0.4);

    // ---- the sump pit: a brick curb, a rail, and a long way down
    const PR = 1.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      m.push().translate(PX + Math.cos(a) * (PR - 0.2), 0, BZ + Math.sin(a) * (PR - 0.2)).rotate(0, -a + Math.PI / 2, 0);
      m.box(0, 0.26, 0, 0.72, 0.52, 0.42, shade(BRICK, 0.7 + 0.4 * R(i * 3.7)), 0);
      m.box(0, 0.56, 0, 0.76, 0.09, 0.48, 0x8a8478, 0);
      m.pop();
    }
    m.cyl(PX, 0.02, 0.08, BZ, PR - 0.38, PR - 0.38, 12, [0.01, 0.012, 0.018], 0);
    for (let i = 0; i < 5; i++) flat(m, [PX - 0.7 + i * 0.3, 0.09, BZ - 0.5 + R(i * 3) * 1.0], [PX - 0.5 + i * 0.3, 0.09, BZ - 0.5 + R(i * 3) * 1.0 + 0.05], 0.012, 0.006, emit(0.5, 0.36, 0.2));
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2 + 0.3;
      const a1 = ((i + 1) / 10) * Math.PI * 2 + 0.3;
      const p0: V3 = [PX + Math.cos(a0) * (PR - 0.1), 0.6, BZ + Math.sin(a0) * (PR - 0.1)];
      const p1: V3 = [PX + Math.cos(a1) * (PR - 0.1), 0.6, BZ + Math.sin(a1) * (PR - 0.1)];
      m.cyl(p0[0], 0.6, 1.66, p0[2], 0.035, 0.035, 5, IRON, 0.4);
      for (const y of [1.12, 1.64]) tube(m, [p0[0], y, p0[2]], [p1[0], y, p1[2]], 0.028, IRON, 0.4);
    }

    // ---- the flywheel on the room's side of the bed, its crank and the rod up to the beam
    flywheel(m, WX, WY, WZ, 3.5, 0.2);
    for (const z of [WZ - 0.6, WZ + 0.58]) {
      brick(m, WX, 0, 0.6, z, 1.3, 0.34, z);
      m.taper(WX, 0.6, z, 1.0, WY - 0.85, 0.3, 0.45, 1, ENGINE, 0.3);
      m.box(WX, WY, z, 0.6, 0.5, 0.34, BRASS, 0.6);
    }
    // a guard of bar round the low half of the wheel
    for (const sx of [-1, 1]) {
      m.box(WX + sx * 3.2, 0.55, WZ + 0.5, 0.06, 1.1, 0.06, IRON, 0.4);
      m.box(WX + sx * 1.9, 0.55, WZ + 0.5, 0.06, 1.1, 0.06, IRON, 0.4);
      tube(m, [WX + sx * 3.2, 1.08, WZ + 0.5], [WX + sx * 1.0, 1.08, WZ + 0.5], 0.028, IRON, 0.4);
      tube(m, [WX + sx * 3.2, 0.6, WZ + 0.5], [WX + sx * 1.0, 0.6, WZ + 0.5], 0.028, IRON, 0.4);
    }
    {
      const ca = 0.65;
      const pin: V3 = [WX + Math.cos(ca) * 1.0, WY + Math.sin(ca) * 1.0, WZ - 0.3];
      m.rod([WX, WY, WZ - 0.3], pin, 0.14, 0.1, 6, STEEL, 0.5);
      // the beam's long pin comes out over the wheel at 1.8 m west of centre
      const bx = BX - 1.8 * Math.cos(TILT);
      const by = BY - 1.8 * Math.sin(TILT);
      m.rod(pin, [bx, by, WZ - 0.3], 0.07, 0.07, 6, [0.1, 0.105, 0.12], 0.12); // oiled steel, dull (pale or polished, a rod took the lamp along its whole length and was the brightest thing in the cave)
      m.blob(pin[0], pin[1], pin[2], 0.13, 0.13, 0.13, 6, 3, BRASS, 0.6);
    }

    // ---- the driver's stand: gauges, the stop valves (one spindle bare), the lamp over it
    {
      const SX = 304.9;
      const SZ = 57.95;
      m.box(SX, 0.5, SZ, 1.7, 1.0, 0.5, shade(ENGINE, 0.9), 0.3);
      m.box(SX, 1.02, SZ, 1.84, 0.06, 0.62, IRON, 0.4);
      m.box(SX, 1.55, SZ - 0.2, 1.7, 1.0, 0.07, 0x3a2a20, 0);
      tbox(m, SX, 2.08, SZ - 0.2, 1.8, 0.08, 0.14, TIM_D);
      gauge(m, SX - 0.5, 1.68, SZ - 0.16, 0.2, 2.5);
      gauge(m, SX, 1.68, SZ - 0.16, 0.2, 2.9);
      gauge(m, SX + 0.5, 1.68, SZ - 0.16, 0.2, 2.8);
      for (let k = 0; k < 3; k++) m.box(SX - 0.5 + k * 0.5, 1.33, SZ - 0.16, 0.26, 0.07, 0.01, BRASS, 0.5);
      // the manifold across the front
      pipeRun(m, [[SX - 0.95, 0, SZ + 0.42], [SX - 0.95, 0.72, SZ + 0.42], [SX + 0.95, 0.72, SZ + 0.42], [SX + 0.95, 0, SZ + 0.42]], 0.09, 0x4a4642, 0.64);
      for (let k = 0; k < 3; k++) {
        const vx = SX - 0.6 + k * 0.6;
        m.box(vx, 0.72, SZ + 0.42, 0.2, 0.26, 0.24, IRON, 0.4);
        valveWheel(m, [vx, 0.85, SZ + 0.42], [0, 0.8, 0.6], 0.2, 0x9a2a1e, 0.34, k !== 1);
      }
      // the tag wired to the bare one
      m.box(SX + 0.07, 0.98, SZ + 0.62, 0.1, 0.14, 0.01, 0xe0d8c0, 0);
      tbox(m, SX + 1.25, 1.5, SZ + 0.1, 0.1, 3.0, 0.1, TIM_D);
      tbox(m, SX + 0.95, 2.9, SZ + 0.1, 0.7, 0.07, 0.07, TIM_D);
      lantern(d, m, SX + 0.65, 2.6, SZ + 0.1, 15);
    }

    // ---- the rising main: up out of the pit, across the floor on bents, along the east wall to the drain
    const MY = 5.0;
    const EX = 320.3;
    pipeRun(m, [[PX + 0.75, 0.1, BZ], [PX + 0.75, MY, BZ], [EX, MY, BZ], [EX, MY, 63.0], [319.5, 3.4, 64.7], [319.1, 2.36, 65.4]], 0.3, RED_LEAD, 2.4, 0.12); // (dark red iron, and dull: as rust, glossy, it took the fill lamp along its whole length and was a tan bar across the cave)
    // the main stop valve on the riser
    m.box(PX + 0.75, 2.0, BZ, 0.8, 0.8, 0.8, IRON, 0.4);
    m.box(PX + 0.75, 2.6, BZ, 0.3, 0.5, 0.3, IRON, 0.4);
    valveWheel(m, [PX + 0.75, 2.8, BZ], [0, 1, 0], 0.42, 0x9a2a1e, 0.3);
    for (const x of [310.4, 314.2]) {
      for (const sz of [-1, 1]) trod(m, [x, 0, BZ + sz * 0.95], [x, MY - 0.36, BZ + sz * 0.5], 0.13, 0.11, shade(TIM, 0.9 + 0.2 * R(x + sz)));
      tbox(m, x, MY - 0.42, BZ, 0.26, 0.2, 1.5, TIM);
      trod(m, [x, 0.5, BZ - 0.9], [x, MY - 1.2, BZ + 0.6], 0.045, 0.045, TIM_D);
      trod(m, [x, 0.5, BZ + 0.9], [x, MY - 1.2, BZ - 0.6], 0.045, 0.045, TIM_D);
      m.box(x, MY + 0.02, BZ, 0.12, 0.72, 0.72, IRON, 0.4);
    }
    // brackets off the east wall
    for (const z of [55.6, 58.2, 60.8]) {
      const t = reach(c, [EX, FY + MY - 0.5, z], [1, 0, 0], 8);
      m.rod([EX, MY - 0.36, z], [EX + t + 0.2, MY - 0.36, z], 0.07, 0.07, 4, IRON, 0.4);
      m.rod([EX, MY - 0.36, z], [EX + t * 0.8 + 0.2, MY - 2.0, z], 0.05, 0.05, 4, IRON, 0.4);
    }
    // a leak that nobody has stopped: a streak down the pipe and a puddle under it
    flat(m, [317.2, 0.02, BZ - 0.4], [318.4, 0.02, BZ + 0.5], 0.5, 0.3, [0.03, 0.035, 0.05]);
    m.box(317.8, MY - 0.7, BZ, 0.02, 1.0, 0.02, emit(0.2, 0.3, 0.4), 0);

    // ---- the boiler in the north-west corner: brick setting, the shell, the fire door towards the line
    const BLZ = 48.3;
    brick(m, 297.1, 0, 1.7, BLZ, 6.0, 2.9, 5);
    m.push().translate(297.0, 2.25, BLZ).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -2.9, 2.9, 0, 1.2, 1.2, 12, 0x2e2c2c, 0.35);
    for (const y of [-2.2, -0.8, 0.6, 2.0]) m.cyl(0, y, y + 0.1, 0, 1.235, 1.235, 12, IRON, 0.4);
    m.pop();
    brick(m, 300.05, 0, 3.7, BLZ, 0.5, 3.1, 7);
    m.push().translate(300.31, 2.3, BLZ).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.06, 0.02, 0, 1.05, 1.05, 12, IRON, 0.4);
    m.pop();
    // the fire door, ajar, and the ash pit under it
    m.box(300.33, 0.95, BLZ, 0.05, 0.6, 0.8, FIRE, 0);
    m.box(300.35, 0.3, BLZ, 0.05, 0.22, 0.7, EMBER, 0);
    m.box(300.36, 0.95, BLZ - 0.42, 0.06, 0.74, 0.08, IRON, 0.4);
    m.box(300.36, 0.95, BLZ + 0.42, 0.06, 0.74, 0.08, IRON, 0.4);
    m.box(300.36, 1.3, BLZ, 0.06, 0.08, 0.9, IRON, 0.4);
    m.push().translate(300.38, 0.95, BLZ + 0.44).rotate(0, 0.9, 0);
    m.box(0.02, 0, -0.36, 0.05, 0.62, 0.72, IRON, 0.5);
    m.pop();
    // water glass and gauge on the front plate
    m.push().translate(300.36, 0, BLZ).rotate(0, Math.PI / 2, 0);
    gauge(m, 0.5, 2.9, 0.02, 0.2, 2.4);
    m.box(-0.45, 2.5, 0.04, 0.05, 0.6, 0.05, [0.7, 0.85, 0.9], 0.8);
    for (const y of [2.18, 2.82]) m.box(-0.45, y, 0.04, 0.1, 0.06, 0.1, BRASS, 0.6);
    m.pop();
    // dome, safety valve, the steam pipe over to the valve chest
    m.cyl(296.4, 3.35, 4.0, BLZ, 0.42, 0.42, 10, 0x2e2c2c, 0.35);
    m.blob(296.4, 4.0, BLZ, 0.43, 0.2, 0.43, 10, 3, BRASS, 0.6);
    m.cyl(298.3, 3.4, 3.8, BLZ, 0.09, 0.09, 6, BRASS, 0.6);
    m.rod([298.3, 3.8, BLZ], [299.3, 3.86, BLZ], 0.025, 0.025, 4, STEEL, 0.5);
    m.box(299.3, 3.72, BLZ, 0.16, 0.24, 0.16, IRON, 0.4);
    pipeRun(m, [[296.4, 4.1, BLZ], [296.4, 4.9, BLZ], [296.4, 4.9, 51.2], [CX, 4.9, BZ - 1.05], [CX, 4.02, BZ - 1.05]], 0.15, LAGGING, 1.4);
    // the stack, up through the roof
    const stackTop = roof(294.7, BLZ) + 0.6;
    brick(m, 294.6, 1.2, 4.2, BLZ, 1.5, 1.5, 9);
    m.cyl(294.6, 4.2, stackTop, BLZ, 0.5, 0.42, 10, 0x2a2828, 0.3);
    for (let y = 6; y < stackTop; y += 3.2) m.cyl(294.6, y, y + 0.12, BLZ, 0.54, 0.54, 10, IRON, 0.4);
    // coal, the barrow and the shovel
    rubble(m, 298.5, 0, 51.3, 1.5, 1.05, 1.3, 13, 18, COAL);
    m.push().translate(299.6, 0, 50.0).rotate(0, 0.5, 0);
    tbox(m, 0, 0.5, 0, 0.7, 0.36, 1.0, shade(PLANK, 0.7));
    m.blob(0, 0.72, 0, 0.3, 0.14, 0.42, 5, 2, COAL, 0);
    m.push().translate(0, 0.24, 0.62).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.04, 0.04, 0, 0.24, 0.24, 8, IRON, 0.4);
    m.pop();
    for (const sx of [-0.3, 0.3]) m.rod([sx, 0.5, -0.4], [sx * 1.2, 0.62, -1.3], 0.03, 0.03, 4, TIM, 0);
    for (const sx of [-0.3, 0.3]) tbox(m, sx, 0.16, -0.36, 0.05, 0.34, 0.05, TIM);
    m.pop();
    m.rod([300.3, 0.05, 50.6], [299.9, 1.25, 49.85], 0.022, 0.022, 4, 0x8a6a48, 0);
    m.box(300.33, 0.16, 50.66, 0.26, 0.3, 0.04, STEEL, 0.5);

    // ---- the buffer stop at the end of the ore line
    for (const sx of [-0.75, 0.75]) {
      tbox(m, 303.95 + sx, 0.55, 52.35, 0.26, 1.1, 0.26, TIM_D);
      trod(m, [303.95 + sx, 0.95, 52.4], [303.95 + sx, 0, 53.5], 0.1, 0.1, TIM);
    }
    m.box(303.95, 0.72, 52.2, 2.1, 0.34, 0.26, 0x9a2a1e, 0);
    for (const sx of [-0.7, 0, 0.7]) m.box(303.95 + sx, 0.72, 52.06, 0.2, 0.34, 0.02, 0xe0d8c0, 0);
    tbox(m, 303.95, 0.1, 52.9, 2.0, 0.2, 0.2, TIM_D);

    // ---- the north-east corner: the overseer's desk, the tool wall, spare pipe
    toolRack(m, 310.3, 0, 47.5, 0, 3.6, 21);
    {
      const DX = 314.3;
      const DZ = 47.3;
      m.box(DX, 0.45, DZ, 1.5, 0.9, 0.7, 0x5a3a28, 0);
      m.push().translate(DX, 0.9, DZ).rotate(0.2, 0, 0);
      m.box(0, 0.06, 0.02, 1.56, 0.06, 0.78, 0x6a4630, 0);
      m.box(-0.2, 0.11, 0.05, 0.62, 0.03, 0.46, 0xe4dcc4, 0);
      m.box(0.45, 0.1, 0.1, 0.28, 0.02, 0.36, 0xd8ccb0, 0);
      m.pop();
      // pigeon holes behind, a clock over them
      m.box(DX, 1.55, DZ - 0.3, 1.5, 0.9, 0.24, 0x4a3020, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) m.box(DX - 0.54 + i * 0.36, 1.34 + j * 0.42, DZ - 0.17, 0.3, 0.34, 0.02, R(i * 3 + j) > 0.4 ? 0xd8ccb0 : 0x241812, 0);
      gauge(m, DX, 2.45, DZ - 0.24, 0.24, 1.2);
      // the green-shaded lamp
      m.cyl(DX + 0.55, 1.02, 1.06, DZ - 0.05, 0.1, 0.1, 7, BRASS, 0.6);
      m.cyl(DX + 0.55, 1.06, 1.36, DZ - 0.05, 0.02, 0.02, 4, BRASS, 0.6);
      m.cyl(DX + 0.55, 1.36, 1.5, DZ - 0.05, 0.2, 0.09, 8, emit(0.1, 0.9, 0.45), 0);
      m.box(DX + 0.55, 1.33, DZ - 0.05, 0.06, 0.06, 0.06, CANDLE, 0);
      // his stool, pushed back
      m.cyl(DX - 0.1, 0.6, 0.66, DZ + 0.95, 0.2, 0.2, 8, 0x5a3a28, 0);
      for (let i = 0; i < 3; i++) m.rod([DX - 0.1 + Math.cos(i * 2.1) * 0.22, 0, DZ + 0.95 + Math.sin(i * 2.1) * 0.22], [DX - 0.1 + Math.cos(i * 2.1) * 0.1, 0.6, DZ + 0.95 + Math.sin(i * 2.1) * 0.1], 0.025, 0.025, 4, 0x4a3020, 0);
      // the drainage plan pinned to a board
      m.box(DX + 1.6, 1.7, DZ - 0.25, 1.3, 1.1, 0.05, 0x3a2a20, 0);
      m.box(DX + 1.6, 1.7, DZ - 0.21, 1.1, 0.9, 0.01, 0xd8d0b4, 0);
      for (let k = 0; k < 5; k++) m.box(DX + 1.6 + (R(k) - 0.5) * 0.4, 1.4 + k * 0.14, DZ - 0.2, 0.5 + 0.4 * R(k * 3), 0.012, 0.01, 0x3a4a6a, 0);
      m.box(DX + 1.45, 1.75, DZ - 0.2, 0.012, 0.6, 0.01, 0x8c2a1e, 0);
      for (const sx of [-0.6, 0.6]) tbox(m, DX + 1.6 + sx, 0.6, DZ - 0.25, 0.08, 1.2, 0.08, TIM_D);
    }
    // spare lengths of main on chocks, a pump bucket, oil
    m.push().translate(317.3, 0, 49.3).rotate(0, 0.06, 0);
    for (const z of [-1.2, 1.2]) tbox(m, 0, 0.08, z, 1.7, 0.16, 0.2, TIM_D);
    for (const [x, y] of [
      [-0.42, 0.46],
      [0.42, 0.46],
      [0, 1.14],
    ] as [number, number][]) {
      m.rod([x, y, -1.7], [x, y, 1.7], 0.3, 0.3, 8, shade(RUST, 0.8 + 0.3 * R(x + y)), 0.3);
      for (const z of [-1.7, 1.66]) m.rod([x, y, z], [x, y, z + 0.06], 0.4, 0.4, 8, shade(RUST, 0.7), 0.3);
    }
    m.pop();
    barrel(m, 312.9, 47.2, 0, 0x2e3a34);
    m.cyl(312.4, 0, 0.3, 48.0, 0.13, 0.1, 7, TIN, 0.4);
    m.rod([312.4, 0.28, 48.0], [312.75, 0.42, 48.0], 0.02, 0.012, 4, TIN, 0.4);

    // ---- the south wall: the fitters' bench and its vice, oil and waste
    m.push().translate(311.4, 0, 67.9).rotate(0, Math.PI + 0.05, 0);
    tbox(m, 0, 0.86, 0, 2.6, 0.1, 0.8, shade(PLANK, 0.8));
    for (const sx of [-1.15, 1.15]) for (const sz of [-0.3, 0.3]) tbox(m, sx, 0.41, sz, 0.12, 0.82, 0.12, TIM_D);
    tbox(m, 0, 0.25, 0, 2.4, 0.05, 0.7, shade(PLANK, 0.6));
    m.box(-0.9, 1.02, 0.25, 0.2, 0.22, 0.3, IRON, 0.5);
    m.box(-0.9, 1.1, 0.42, 0.24, 0.1, 0.06, STEEL, 0.5);
    m.rod([-1.1, 1.0, 0.5], [-0.7, 1.0, 0.5], 0.015, 0.015, 4, STEEL, 0.5);
    for (let k = 0; k < 4; k++) m.box(0.1 + k * 0.3, 0.93, -0.1 + 0.1 * R(k), 0.05, 0.03, 0.5 + 0.2 * R(k * 3), STEEL, 0.5);
    m.rod([0.3, 0.3, 0.1], [1.0, 0.3, 0.0], 0.11, 0.11, 7, RUST, 0.3);
    m.box(0, 1.6, -0.42, 2.6, 1.0, 0.05, 0x3a2a20, 0);
    for (let k = 0; k < 6; k++) m.box(-1.0 + k * 0.4, 1.6 + 0.1 * R(k * 3), -0.38, 0.06, 0.5 + 0.3 * R(k), 0.03, k % 2 ? STEEL : IRON, 0.5);
    for (const sx of [-1.25, 1.25]) tbox(m, sx, 1.05, -0.42, 0.08, 2.1, 0.08, TIM_D);
    m.pop();
    barrel(m, 298.4, 68.0, 0, 0x2e3a34);
    barrel(m, 299.3, 68.4, 0, WOOD.dark);
    crate(m, 297.4, 68.3, 0, 0.7, 0.3, WOOD.tan);
    crate(m, 319.9, 61.6, 0, 0.8, 0.2, WOOD.tan);
    crate(m, 319.8, 61.5, 0.8, 0.55, 0.5, WOOD.green);
    // lanterns by the two ways in on foot
    tbox(m, 294.9, 1.5, 60.4, 0.1, 3.0, 0.1, TIM_D);
    tbox(m, 295.2, 2.9, 60.4, 0.7, 0.07, 0.07, TIM_D);
    lantern(d, m, 295.5, 2.6, 60.4, 14);
    lantern(d, m, 318.3, 2.5, 64.6, 13);
    m.box(318.3, 2.9, 64.6, 0.05, 0.3, 0.05, IRON, 0.3);
  });
  // ---- what is solid
  d.solid(299.8, BZ, 0, FY, 0, 0.55, 0, 4.25, 0.55, 1.25);
  d.post(CX, FY, BZ, 1.05, 4.5);
  d.solid(CX, BZ - 1.05, 0, FY, 0, 2.0, 0, 0.4, 2.0, 0.3);
  for (const z of [BZ - 0.75, BZ + 0.75]) for (const sx of [-1, 1]) d.post(BX + sx * 1.9, FY, z, 0.3, 2.4);
  d.post(PX, FY, BZ, 1.55, 1.7);
  for (const z of [BZ - 1.3, BZ + 1.3]) d.post(PX + 0.5, FY, z, 0.14, 3.8);
  d.post(PX + 0.75, FY, BZ, 0.5, 5);
  d.solid(WX, WZ, 0, FY, 0, 3.8, 0, 3.55, 3.8, 0.3);
  d.solid(WX, WZ, 0, FY, 0, 2.2, 0, 0.7, 2.2, 0.8);
  d.solid(304.9, 57.95, 0, FY, 0, 1.05, 0.1, 0.95, 1.05, 0.5);
  d.post(306.15, FY, 58.05, 0.08, 3);
  for (const x of [310.4, 314.2]) for (const sz of [-1, 1]) d.post(x, FY, BZ + sz * 0.9, 0.15, 4.6);
  d.solid(297.0, 48.3, 0, FY, 0, 1.9, 0, 3.35, 1.9, 1.55);
  d.post(298.5, FY, 51.3, 1.2, 0.8);
  d.solid(299.6, 50.0, 0.5, FY, 0, 0.4, 0, 0.4, 0.4, 0.6);
  d.solid(303.95, 52.45, 0, FY, 0, 0.55, 0, 1.05, 0.55, 0.3);
  d.solid(310.3, 47.5, 0, FY, 0, 0.8, 0.15, 1.9, 0.8, 0.3);
  d.solid(314.3, 47.2, 0, FY, 0, 1.0, 0, 0.8, 1.0, 0.5);
  d.solid(317.3, 49.3, 0.06, FY, 0, 0.75, 0, 0.75, 0.75, 1.75);
  d.post(312.9, FY, 47.2, 0.35, 0.9);
  d.solid(311.4, 67.9, 0.05, FY, 0, 0.5, 0, 1.3, 0.5, 0.45);
  d.post(298.8, FY, 68.2, 0.7, 0.9);
  d.post(319.85, FY, 61.55, 0.55, 1.3);
  d.post(294.9, FY, 60.4, 0.08, 3);
  // ---- light: the fire door, one high warm fill, the stand's lantern, the desk's green shade
  d.lamps.push({ pos: new THREE.Vector3(301.2, FY + 1.0, 48.3), color: 0xff7a30, radius: 15, flicker: 0.22 });
  // (the fill hangs under the roof, as far from the mains and the pump rod as from the walls: at ten
  // metres up over the floor it stood a few metres from the rising main, which took ten times the
  // light the cave wall did; and the west wall has a wash of its own from the lanterns' side)
  d.lamps.push({ pos: new THREE.Vector3(301, FY + 18, 58), color: 0xffd2a8, radius: 62, flicker: 0.03, intensity: FILL_K });
  // (each wash hangs close to the wall at one end of it and rakes along it, so each facet of the rock takes its own light)
  for (const [x, y, z] of [[287.5, 8, 66.5], [293, 11, 47.5]] as V3[]) {
    d.lamps.push({ pos: inAir(c, new THREE.Vector3(x, FY + y, z), 1.8), color: 0xffa868, radius: 23, flicker: 0.04, intensity: WASH_K });
  }
  // (and the engine keeps a light of its own on the side it is seen from)
  d.lamps.push({ pos: new THREE.Vector3(305, FY + 6.5, 65), color: 0xffe2bc, radius: 24, flicker: 0.03, intensity: 0.45 });
  d.lamps.push({ pos: new THREE.Vector3(314.6, FY + 1.7, 47.9), color: 0x8fe8b8, radius: 11, flicker: 0.03 });
}

// ====================================================================== the Sump

/** A clinker rowboat, 3.3 m, its bow to local +x; y is the waterline. */
function rowboat(m: MeshBuilder, x: number, y: number, z: number, yaw: number): void {
  m.push().translate(x, y - 0.16, z).rotate(0.03, yaw, 0.04);
  const HULL: Col = 0x5a4634;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      // three strakes a side, each standing a little proud of the one below
      const y0 = k * 0.16;
      const y1 = y0 + 0.19;
      const w0 = 0.44 + k * 0.07;
      const w1 = w0 + 0.07;
      const col = shade(HULL, 0.75 + 0.3 * R(k * 3.3 + s));
      m.poly([[-1.55, y0, s * (w0 - 0.06)], [0.4, y0, s * w0], [0.4, y1, s * w1], [-1.55, y1, s * (w1 - 0.06)]], col, 0, undefined, true);
      m.poly([[0.4, y0, s * w0], [1.55 + k * 0.07, y0 + 0.08, 0], [1.62 + k * 0.07, y1 + 0.1, 0], [0.4, y1, s * w1]], shade(col, 1.1), 0, undefined, true);
    }
    m.rod([-1.55, 0.5, s * 0.59], [0.4, 0.5, s * 0.65], 0.03, 0.03, 4, shade(HULL, 1.3), 0);
    m.rod([0.4, 0.5, s * 0.65], [1.76, 0.6, 0], 0.03, 0.03, 4, shade(HULL, 1.3), 0);
    // thole pins and an oar shipped
    tbox(m, -0.2, 0.56, s * 0.63, 0.04, 0.12, 0.04, TIM_D);
    m.rod([-1.3, 0.34, s * 0.3], [0.9, 0.42, s * 0.36], 0.025, 0.025, 4, 0x9a7450, 0);
    m.box(1.15, 0.43, s * 0.37, 0.56, 0.02, 0.13, 0x9a7450, 0);
  }
  m.poly([[-1.55, 0.02, -0.4], [-1.55, 0.02, 0.4], [0.4, 0.02, 0.46], [1.5, 0.1, 0], [0.4, 0.02, -0.46]], shade(HULL, 0.6), 0, undefined, true);
  m.box(-1.56, 0.26, 0, 0.05, 0.5, 1.06, shade(HULL, 0.9), 0);
  for (const tx of [-0.75, 0.35]) tbox(m, tx, 0.34, 0, 0.26, 0.04, 1.14, shade(PLANK, 0.9));
  tbox(m, 1.2, 0.36, 0, 0.3, 0.04, 0.44, shade(PLANK, 0.8));
  // a finger of bilge water
  m.poly([[-1.4, 0.07, -0.3], [-1.4, 0.07, 0.3], [0.3, 0.07, 0.34], [0.3, 0.07, -0.34]], [0.02, 0.03, 0.04], 0, undefined, true);
  m.pop();
}

/** How deep the water stands in the Sump before the pumps run. */
const SUMP_WL = 0.5;
/**
 * The parts of the Sump that go down with the water once the pumps run, and
 * how far each can fall before it grounds: the water itself goes under the
 * floor, the boat settles on its keel, the flotsam lies where it is left.
 */
export const SUMP_MOVERS: { name: string; drop: number }[] = [
  { name: 'sump_water', drop: SUMP_WL + 0.14 },
  { name: 'sump_afloat', drop: SUMP_WL - 0.02 },
  { name: 'sump_boat', drop: SUMP_WL - 0.17 },
];
/** How far the water falls in all, and how long the pumps take over it (seconds). */
export const SUMP_DROP = SUMP_WL + 0.14;
export const SUMP_DRAIN_S = 45;

/** The Sump: the bottom of the mine, where the water stands. A landing, plank walks, the foot of the pump column, and what the dark has kept. */
function sump(d: Dresser): void {
  const c = chamber('sump');
  const FY = c.floorY;
  const WL = SUMP_WL; // the water over the floor
  const DK = 0.78; // the decks
  // what goes down when the pumps run (world x/z, y from the floor, like the stage)
  const lift = (name: string): MeshBuilder => d.mover(name).push().translate(0, FY, 0);
  const water = lift('sump_water');
  const afloat = lift('sump_afloat');
  const boat = lift('sump_boat');
  const roof = (x: number, z: number, cap = 16): number => Math.min((roofY(c, x, z) || FY + cap) - FY, cap);
  const WET: Col = 0x3a2c24;
  const timbers: [number, number, number, number][] = [
    // x, z, height, lean seed: old sets left standing in the water
    [166.6, 77.6, 3.3, 1],
    [169.6, 77.9, 3.1, 2],
    [166.9, 80.8, 2.9, 3],
    [169.9, 81.0, 1.9, 4],
    [167.4, 83.6, 3.0, 5],
  ];
  stage(d, 164, 78, FY, (m) => {
    // ---- the water: black, with what little light there is lying on it
    for (let x = 153; x < 177; x += 2) {
      for (let z = 65; z < 91; z += 2) {
        const b = bowlY(c, x + 1, z + 1);
        if (Number.isNaN(b) || b - FY > 2.6) continue;
        const q = R(x * 3.7 + z * 9.1);
        flat(water, [x, WL, z + 1], [x + 2, WL, z + 1], 1, 1, [0.02 + 0.004 * q, 0.03 + 0.005 * q, 0.046 + 0.007 * q]);
        // the floor the water leaves: one sheet of grey silt (no seams: it is all one colour)
        if (b - FY < 0.05) flat(m, [x, 0.035, z + 1], [x + 2, 0.035, z + 1], 1, 1, 0x3c322e);
      }
    }
    // what stands in the lows after: black pools, a rim of slime round each
    for (const [px, pz, pr, seed] of [
      [163.6, 75.6, 1.5, 1],
      [166.4, 79.3, 1.9, 2],
      [161.9, 82.4, 1.3, 3],
      [169.2, 83.3, 1.6, 4],
      [172.6, 77.4, 1.4, 5],
      [165.4, 85.6, 1.1, 6],
    ] as [number, number, number, number][]) {
      const N = 9;
      const ring = (k: number, f: number, y: number): V3 => {
        const a = (k / N) * Math.PI * 2;
        const r = pr * f * (0.75 + 0.5 * R(seed * 7.7 + (k % N) * 3.1));
        return [px + Math.cos(a) * r * 1.2, y, pz + Math.sin(a) * r * 0.85];
      };
      for (let k = 0; k < N; k++) {
        m.poly([[px, 0.05, pz], ring(k + 1, 0.8, 0.05), ring(k, 0.8, 0.05)], [0.03, 0.04, 0.055], 0.7, undefined, true);
        m.poly([ring(k, 0.8, 0.048), ring(k + 1, 0.8, 0.048), ring(k + 1, 1.15, 0.04), ring(k, 1.15, 0.04)], 0x2a2422, 0.3, undefined, true);
      }
    }
    for (let i = 0; i < 70; i++) {
      const x = 158 + 14 * R(i * 3.3 + 1);
      const z = 70 + 17 * R(i * 5.7 + 2);
      const len = 0.08 + 0.28 * R(i * 7.7);
      // warm near the two lanterns, cold elsewhere
      const warm = Math.hypot(x - 164, z - 74) < 3.6 || Math.hypot(x - 160, z - 71) < 3;
      flat(water, [x - len, WL + 0.012, z], [x + len, WL + 0.012, z + (R(i) - 0.5) * 0.06], 0.012, 0.004, warm ? emit(0.9, 0.5, 0.16) : R(i * 9.1) < 0.2 ? [0.3, 0.4, 0.48] : [0.1, 0.14, 0.18]);
    }
    for (const [x, z, r] of [
      [161.2, 82.6, 0.5],
      [166.2, 75.4, 0.6],
      [168.2, 79.6, 0.4],
      [163.2, 86.0, 0.5],
      [170.2, 76.6, 0.35],
    ] as V3[]) {
      for (const rr of [r, r * 1.9]) {
        for (let i = 0; i < 10; i++) {
          const a0 = (i / 10) * Math.PI * 2;
          const a1 = ((i + 0.8) / 10) * Math.PI * 2;
          flat(water, [x + Math.cos(a0) * rr, WL + 0.012, z + Math.sin(a0) * rr], [x + Math.cos(a1) * rr, WL + 0.012, z + Math.sin(a1) * rr], 0.009, 0.009, [0.11, 0.15, 0.2]);
        }
      }
    }
    // flotsam
    for (let i = 0; i < 7; i++) {
      const x = 160.5 + 10 * R(i * 4.1 + 3);
      const z = 74.5 + 12 * R(i * 6.3 + 5);
      if (Math.hypot(x - 162, z - 76) < 1.6 || Math.hypot(x - 164, z - 78) < 1.6) continue;
      afloat.push().translate(x, WL + 0.01, z).rotate(0, R(i) * 6, 0);
      afloat.box(0, 0, 0, 0.8 + R(i * 3), 0.05, 0.2, shade(PLANK, 0.5 + 0.3 * R(i * 5)), 0);
      afloat.pop();
    }
    afloat.push().translate(170.6, WL - 0.12, 84.0).rotate(0.3, 0.5, 1.2);
    barrel(afloat, 0, 0, -0.5, WOOD.dark);
    afloat.pop();

    // ---- the landing along the west side, where the winze comes in
    planks(m, 156.4, 160.4, 69.6, 79.2, DK, false, 31);
    for (const x of [157.0, 158.6, 160.2]) tbox(m, x, DK - 0.2, 74.4, 0.2, 0.24, 9.6, TIM_D);
    for (const z of [69.8, 73.0, 75.5, 79.1]) {
      tbox(m, 160.42, 0.6, z, 0.24, 1.9 + (z === 73.0 ? 0.9 : 0), 0.24, shade(TIM, 0.85 + 0.2 * R(z)));
      m.box(160.42, WL * 0.5 + 0.1, z, 0.28, WL + 0.3, 0.28, WET, 0);
      m.box(158.6, 0.3, z, 0.2, 0.7, 0.2, WET, 0);
    }
    tbox(m, 160.42, 0.98, 73.65, 0.1, 0.16, 7.9, shade(TIM, 1.1));
    // the lantern on the tall post
    tbox(m, 160.1, 2.36, 73.0, 0.7, 0.07, 0.07, TIM_D);
    hang(d, m, 159.8, 2.05, 73.0, 21);
    // the crab winch they hauled the tubs with, its rope gone slack into the water
    m.push().translate(159.0, DK, 75.3).rotate(0, -0.2, 0);
    for (const sz of [-0.5, 0.5]) {
      trod(m, [-0.35, 0, sz], [0, 0.9, sz], 0.05, 0.05, TIM);
      trod(m, [0.35, 0, sz], [0, 0.9, sz], 0.05, 0.05, TIM);
      tbox(m, 0, 0.04, sz, 0.9, 0.08, 0.1, TIM_D);
    }
    m.push().translate(0, 0.9, 0).rotate(Math.PI / 2, 0, 0);
    m.cyl(0, -0.42, 0.42, 0, 0.17, 0.17, 8, 0x8a6a48, 0);
    m.cyl(0, -0.62, 0.62, 0, 0.03, 0.03, 5, IRON, 0.4);
    m.pop();
    m.rod([0, 0.9, 0.62], [0.2, 0.62, 0.62], 0.02, 0.02, 4, IRON, 0.4);
    m.rod([0.2, 0.62, 0.62], [0.2, 0.62, 0.86], 0.025, 0.025, 4, TIM, 0);
    m.pop();
    sagLine(m, [159.15, DK + 0.9, 75.3], [160.9, 0.03, 75.7], 0.3, 0.02, 0x8a7a5a, 0.5, false);
    // a grapnel and its line on the boards: someone has been dragging the bottom
    m.push().translate(159.7, DK + 0.05, 77.2).rotate(0, 0.9, Math.PI / 2);
    m.cyl(0, -0.3, 0.3, 0, 0.02, 0.02, 4, IRON, 0.4);
    for (let i = 0; i < 4; i++) m.rod([0, 0.3, 0], [Math.cos(i * 1.57) * 0.16, 0.14, Math.sin(i * 1.57) * 0.16], 0.016, 0.01, 3, IRON, 0.4);
    m.pop();
    for (let i = 0; i < 9; i++) {
      const a0 = (i / 9) * Math.PI * 2;
      const a1 = ((i + 1) / 9) * Math.PI * 2;
      tube(m, [159.0 + Math.cos(a0) * 0.26, DK + 0.04, 77.5 + Math.sin(a0) * 0.26], [159.0 + Math.cos(a1) * 0.26, DK + 0.04 + (i % 2) * 0.02, 77.5 + Math.sin(a1) * 0.26], 0.022, 0x8a7a5a);
    }
    crate(m, 157.2, 78.4, DK, 0.7, 0.2, WOOD.tan);
    crate(m, 157.3, 77.5, DK, 0.55, -0.3, WOOD.dark);
    barrel(m, 157.2, 70.6, DK, WOOD.dark);
    // gum boots, two pair
    for (let k = 0; k < 4; k++) m.box(158.0 + k * 0.2 + (k > 1 ? 0.2 : 0), DK + 0.17, 70.2, 0.12, 0.34, 0.26, 0x1c1a18, 0);

    // ---- the north walk, out over the water on trestles; its far end has let go
    for (let x = 160.55; x < 166.9; x += 0.3) {
      const q = R(x * 7.1);
      if (x > 164.4 && q < 0.35) continue;
      const sag = x > 165.3 ? (x - 165.3) * 0.34 : 0;
      m.push().translate(x, DK - 0.04 - sag, 72.2 + (q - 0.5) * 0.06).rotate(0, (q - 0.5) * (x > 164.6 ? 0.3 : 0.04), x > 165.3 ? -0.3 : 0);
      tbox(m, 0, 0, 0, 0.27, 0.07, 1.25 + 0.1 * q, shade(PLANK, 0.6 + 0.4 * R(x * 3.3)));
      m.pop();
    }
    for (const z of [71.75, 72.65]) {
      trod(m, [160.4, DK - 0.16, z], [165.4, DK - 0.16, z], 0.08, 0.08, TIM_D);
      trod(m, [165.4, DK - 0.16, z], [167.0, WL - 0.14, z + 0.1], 0.08, 0.08, TIM_D);
    }
    for (const x of [161.9, 163.5, 165.1]) {
      for (const sz of [-1, 1]) {
        m.rod([x, -0.2, 72.2 + sz * 0.78], [x, DK - 0.2, 72.2 + sz * 0.56], 0.09, 0.08, 5, WET, 0);
        trod(m, [x, WL + 0.2, 72.2 + sz * 0.72], [x, DK - 0.2, 72.2 + sz * 0.56], 0.085, 0.08, shade(TIM, 0.9));
      }
      tbox(m, x, DK - 0.28, 72.2, 0.14, 0.14, 1.5, TIM);
      // a hand rail on the north side
      tbox(m, x, DK + 0.5, 71.62, 0.08, 1.0, 0.08, TIM);
    }
    trod(m, [160.4, DK + 0.98, 71.62], [163.5, DK + 0.98, 71.62], 0.04, 0.04, shade(TIM, 1.2));
    trod(m, [163.5, DK + 0.98, 71.62], [164.9, DK + 0.3, 71.5], 0.04, 0.04, shade(TIM, 1.1));

    // ---- the boat, made fast to the walk, a lantern on the thwart
    rowboat(boat, 164.2, WL, 73.95, 0.06);
    boat.box(163.85, WL + 0.3, 73.95, 0.16, 0.2, 0.16, IRON, 0.4);
    lanternBody(boat, 163.85, WL + 0.62, 73.95, true, 0);
    // the painter, made fast to the walk: slack enough for the fall of the water
    sagLine(m, [165.75, WL + 0.3, 73.9], [165.1, DK + 0.1, 72.85], 0.2, 0.016, 0x8a7a5a, 0.4, false);

    // ---- the foot of the pump column on a bank of waste along the north side
    {
      const X0 = 160.2;
      const X1 = 170.4;
      const N = 9;
      const BANK: Col = 0x64524e;
      const fz = (i: number) => 70.3 + 0.3 * Math.sin(i * 1.7) - (i === N ? 0.5 : 0);
      for (let i = 0; i < N; i++) {
        const xa = X0 + ((X1 - X0) * i) / N;
        const xb = X0 + ((X1 - X0) * (i + 1)) / N;
        const col = shade(BANK, 0.75 + 0.35 * R(i * 3.9));
        m.poly([[xa, 0.7, 66.6], [xa, 0.7, fz(i)], [xb, 0.7, fz(i + 1)], [xb, 0.7, 66.6]], col, 0, undefined, true);
        // the skirt runs to the floor, so it stands right when the water is gone
        m.poly([[xa, 0.7, fz(i)], [xa, -0.05, fz(i) + 0.9], [xb, -0.05, fz(i + 1) + 0.9], [xb, 0.7, fz(i + 1)]], shade(col, 0.7), 0, undefined, true);
      }
      m.poly([[X1, 0.7, 66.6], [X1, 0.7, fz(N)], [X1 + 0.9, -0.05, fz(N) + 0.3], [X1 + 0.9, -0.05, 66.6]], shade(BANK, 0.6), 0, undefined, true);
      rubble(m, 162.4, 0.35, 70.7, 1.2, 0.4, 0.5, 41, 6, BANK);
      rubble(m, 167.8, 0.35, 70.8, 1.6, 0.4, 0.5, 43, 7, BANK);
      // the tail of the bank: a spit of waste just proud of the water, where what lives down here hauls out
      {
        const SX = 170.1;
        const SZ = 73.3;
        const M = 11;
        const rim = (k: number, f: number, y: number): V3 => {
          const a = (k / M) * Math.PI * 2;
          const r = (3.3 + 0.7 * Math.sin(k * 2.3) + 0.4 * R(k * 5.1)) * f;
          return [SX + Math.cos(a) * r * 1.05, y, SZ + Math.sin(a) * r * 0.95];
        };
        const TOP = WL + 0.1;
        for (let k = 0; k < M; k++) {
          const col = shade(BANK, 0.62 + 0.4 * R(k * 7.7));
          m.poly([rim(k, 1, -0.05), rim(k + 1, 1, -0.05), rim(k + 1, 0.74, TOP - 0.04 * (k % 2)), rim(k, 0.74, TOP - 0.04 * ((k + 1) % 2))], shade(col, 0.72), 0, undefined, true);
          m.poly([rim(k, 0.74, TOP - 0.04 * ((k + 1) % 2)), rim(k + 1, 0.74, TOP - 0.04 * (k % 2)), [SX, TOP + 0.06, SZ]], col, 0, undefined, true);
        }
        rubble(m, SX + 1.4, TOP - 0.12, SZ - 1.2, 1.0, 0.8, 0.4, 47, 5, BANK);
        rubble(m, SX - 1.6, TOP - 0.14, SZ + 1.1, 0.9, 0.7, 0.35, 49, 4, BANK);
        // slides in the muck where something long goes in and out
        for (const [x0, z0, x1, z1] of [
          [169.2, 74.6, 167.2, 76.2],
          [171.3, 72.2, 173.3, 71.2],
        ] as [number, number, number, number][])
          flat(m, [x0, TOP + 0.05, z0], [x1, 0.2, z1], 0.34, 0.26, [0.07, 0.065, 0.07]);
      }
    }
    {
      const PX = 165.2;
      const PZ = 68.5;
      const top = roof(PX, PZ) + 0.5;
      // the working barrel on its bed, the two columns up into the dark, the rod between them
      tbox(m, PX, 0.82, PZ, 2.0, 0.24, 1.4, TIM_D);
      m.cyl(PX, 0.94, 3.1, PZ, 0.5, 0.5, 10, shade(RUST, 0.8), 0.3);
      for (const y of [0.94, 2.0, 3.0]) m.cyl(PX, y, y + 0.12, PZ, 0.6, 0.6, 10, shade(RUST, 0.6), 0.3);
      pipeRun(m, [[PX - 0.45, 3.1, PZ], [PX - 0.45, top, PZ]], 0.3, RUST, 2.6);
      m.box(PX + 0.35, (3.1 + top) / 2, PZ, 0.26, top - 3.1, 0.26, 0x7a5a40, 0);
      for (let y = 4.2; y < top - 1; y += 2.6) m.box(PX + 0.35, y, PZ, 0.32, 0.16, 0.32, IRON, 0.4);
      // stulls that stay it to the wall
      for (const y of [4.6, 8.4]) {
        const t = reach(c, [PX, FY + y, PZ], [0, 0, -1], 8);
        trod(m, [PX - 0.45, y, PZ], [PX - 0.45, y + 0.3, PZ - t - 0.2], 0.1, 0.1, TIM);
        m.box(PX - 0.45, y, PZ, 0.8, 0.14, 0.8, IRON, 0.4);
      }
      // the suction: down the bank and into the water, its rose just showing
      pipeRun(m, [[PX, 1.5, PZ + 0.5], [PX, 1.5, PZ + 1.4], [PX + 0.3, 0.52, 71.0], [PX + 0.5, WL - 0.1, 71.8]], 0.2, shade(RUST, 0.9), 1.2);
      m.blob(PX + 0.52, WL - 0.02, 71.95, 0.3, 0.26, 0.3, 8, 4, shade(RUST, 0.7), 0.3);
      // a valve on the barrel with nothing to turn it by
      m.box(PX + 0.62, 2.0, PZ + 0.3, 0.4, 0.4, 0.4, IRON, 0.4);
      valveWheel(m, [PX + 0.62, 2.0, PZ + 0.5], [0, 0, 1], 0.2, 0x9a2a1e, 0.24, false);
      m.box(PX - 1.0, 2.9, PZ + 0.6, 0.06, 0.06, 0.6, IRON, 0.4);
      hang(d, m, PX - 1.0, 2.6, PZ + 0.9, 20);
      tbox(m, PX - 1.0, 1.45, PZ + 0.35, 0.12, 2.9, 0.12, TIM_D);
      // rusted lengths of main left on the bank, one slid half in
      for (const [x, z, yw] of [
        [168.3, 68.3, 0.1],
        [168.4, 69.0, -0.05],
      ] as V3[]) {
        m.push().translate(x, 0.98, z).rotate(0, yw, 0);
        m.rod([-1.5, 0, 0], [1.5, 0, 0], 0.27, 0.27, 8, shade(RUST, 0.75 + 0.3 * R(z)), 0.3);
        for (const sx of [-1.5, 1.44]) m.rod([sx, 0, 0], [sx + 0.06, 0, 0], 0.36, 0.36, 8, shade(RUST, 0.6), 0.3);
        m.pop();
      }
      m.rod([162.2, 0.9, 69.9], [163.25, 0.2, 71.75], 0.27, 0.27, 8, shade(RUST, 0.7), 0.3);
      m.rod([162.2, 0.9, 69.9], [162.22, 0.86, 69.96], 0.36, 0.36, 8, shade(RUST, 0.6), 0.3);
    }

    // ---- old sets standing in the water, drowned to the knee
    const top = (i: number): V3 => {
      const [x, z, h, s] = timbers[i]!;
      return [x + (R(s) - 0.5) * 0.5, h, z + (R(s * 3) - 0.5) * 0.4];
    };
    timbers.forEach(([x, z, , s], i) => {
      const t = top(i);
      trod(m, [x, -0.2, z], t, 0.15, 0.13, shade(TIM, 0.7 + 0.3 * R(s * 5)));
      m.rod([x, -0.2, z], [x + (t[0] - x) * 0.25, WL + 0.3, z + (t[2] - z) * 0.25], 0.165, 0.16, 5, WET, 0);
    });
    trod(m, top(0), top(1), 0.14, 0.14, shade(TIM, 0.8));
    // this cap has lost one post and hangs from the other
    trod(m, top(2), [169.9, 0.06, 81.35], 0.14, 0.14, shade(TIM, 0.75));
    trod(m, top(2), top(4), 0.11, 0.11, shade(TIM, 0.7));
    for (let k = 0; k < 4; k++) {
      // lagging, some hanging
      const a = top(0);
      const b = top(1);
      const t = 0.15 + k * 0.22;
      m.push().translate(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.14, a[2] + (b[2] - a[2]) * t + 1.0).rotate(k === 2 ? 0.9 : 0.05 * k, 0, 0);
      tbox(m, 0, k === 2 ? -0.5 : 0, k === 2 ? -0.3 : 0, 0.4, 0.05, 2.4, shade(PLANK, 0.5 + 0.3 * R(k * 7)));
      m.pop();
    }
    hang(d, m, top(1)[0] - 0.3, top(1)[1] - 0.6, top(1)[2], 18);

    // ---- a tub that went in, and stayed
    m.push().translate(162.6, 0.1, 80.2).rotate(0.3, 0.7, 0.5);
    oreCart(m, 0, -0.2, 0, 0, false);
    m.pop();

    // ---- what the water kept, for whoever sees the floor again: the tub road the flood took, and the man who was on it
    {
      const A: V3 = [162.3, 0.07, 79.0];
      const B: V3 = [168.6, 0.07, 81.6];
      const dx = B[0] - A[0];
      const dz = B[2] - A[2];
      const l = Math.hypot(dx, dz);
      const nx = -dz / l;
      const nz = dx / l;
      for (const s of [-1, 1]) m.rod([A[0] + nx * 0.3 * s, 0.12, A[2] + nz * 0.3 * s], [B[0] + nx * 0.3 * s, 0.1, B[2] + nz * 0.3 * s], 0.035, 0.035, 4, shade(RUST, 0.7), 0.2);
      for (let k = 0; k < 9; k++) {
        const t = (k + 0.3) / 9;
        const q = R(k * 4.3 + 2);
        if (q < 0.12) continue;
        m.push().translate(A[0] + dx * t, 0.05, A[2] + dz * t).rotate(0, Math.atan2(nx, nz) + (q - 0.5) * 0.3, 0);
        m.box(0, 0, 0, 0.16, 0.08, 1.0 + 0.2 * q, shade(WET, 0.8 + 0.5 * q), 0);
        m.pop();
      }
      // he lies where the tub pinned him: hat, ribs, a boot, his pick an arm's length off
      m.push().translate(164.3, 0.04, 81.5).rotate(0, 0.5, 0);
      m.blob(0, 0.1, 0, 0.11, 0.1, 0.13, 6, 3, 0xd8d0bc, 0);
      for (let k = 0; k < 5; k++) m.rod([0.26 + k * 0.1, 0.02, -0.17], [0.26 + k * 0.1, 0.13, 0.0], 0.014, 0.012, 3, 0xcfc6b0, 0);
      for (let k = 0; k < 5; k++) m.rod([0.26 + k * 0.1, 0.13, 0.0], [0.26 + k * 0.1, 0.02, 0.17], 0.012, 0.014, 3, 0xcfc6b0, 0);
      m.rod([0.2, 0.03, 0], [0.82, 0.03, 0.02], 0.02, 0.02, 4, 0xcfc6b0, 0);
      m.rod([0.85, 0.03, 0.08], [1.5, 0.03, 0.2], 0.022, 0.018, 4, 0xbfb6a0, 0);
      m.rod([0.85, 0.03, -0.08], [1.4, 0.03, -0.34], 0.022, 0.018, 4, 0xbfb6a0, 0);
      m.box(1.6, 0.09, 0.22, 0.26, 0.16, 0.12, 0x1c1a18, 0);
      m.cyl(-0.3, 0.02, 0.05, 0.22, 0.2, 0.2, 8, 0x2c2622, 0);
      m.cyl(-0.3, 0.05, 0.16, 0.22, 0.11, 0.1, 7, 0x2c2622, 0);
      m.rod([0.3, 0.03, 0.7], [1.2, 0.03, 0.95], 0.02, 0.02, 4, WET, 0);
      m.rod([1.2, 0.04, 0.7], [1.22, 0.04, 1.2], 0.03, 0.012, 4, shade(RUST, 0.6), 0.3);
      m.pop();
      // a ladder that floated off its hooks and sank, kegs burst at the staves, a lamp, bottles
      ladder(m, [165.6, 0.06, 76.3], [168.4, 0.06, 77.0], -0.24, 0.97);
      for (const [x, z, r] of [
        [163.4, 77.2, 0.3],
        [166.9, 84.0, 1.1],
        [161.6, 83.9, 2.0],
      ] as V3[]) {
        m.push().translate(x, 0.2, z).rotate(Math.PI / 2, r, 0.1);
        m.cyl(0, -0.3, 0.3, 0, 0.19, 0.19, 7, shade(WET, 1.2), 0);
        for (const y of [-0.2, 0.2]) m.cyl(0, y - 0.02, y + 0.02, 0, 0.205, 0.205, 7, shade(RUST, 0.5), 0.3);
        m.pop();
      }
      for (let k = 0; k < 6; k++) {
        const x = 161.5 + 8 * R(k * 3.9 + 11);
        const z = 75.5 + 9 * R(k * 5.3 + 13);
        m.push().translate(x, 0.08, z).rotate(Math.PI / 2, R(k) * 6, 0);
        m.cyl(0, -0.12, 0.12, 0, 0.04, 0.03, 5, k % 2 ? 0x2a4030 : 0x5a3a20, 0.6);
        m.pop();
      }
      m.box(165.0, 0.14, 79.2, 0.16, 0.22, 0.16, shade(RUST, 0.5), 0.3);
      m.box(165.0, 0.27, 79.2, 0.2, 0.03, 0.2, shade(RUST, 0.4), 0.3);
    }

    // ---- the south walk, towards the way on
    for (let z = 79.3; z < 84.2; z += 0.3) {
      const q = R(z * 5.3);
      if (q < 0.08) continue;
      tbox(m, 158.25 + (q - 0.5) * 0.06, DK - 0.04, z, 1.3 + 0.1 * q, 0.07, 0.27, shade(PLANK, 0.6 + 0.4 * R(z * 3.1)));
    }
    for (const x of [157.75, 158.75]) trod(m, [x, DK - 0.16, 79.2], [x, DK - 0.16, 84.3], 0.08, 0.08, TIM_D);
    for (const z of [80.7, 82.5]) {
      for (const sx of [-1, 1]) m.rod([158.25 + sx * 0.8, -0.2, z], [158.25 + sx * 0.58, DK - 0.2, z], 0.09, 0.08, 5, WET, 0);
      tbox(m, 158.25, DK - 0.28, z, 1.5, 0.14, 0.14, TIM);
      tbox(m, 158.92, DK + 0.5, z, 0.08, 1.0, 0.08, TIM);
    }
    trod(m, [158.92, DK + 0.98, 79.3], [158.92, DK + 0.98, 84.0], 0.04, 0.04, shade(TIM, 1.2));

    // ---- the Sawbones' corner on the dry rock in the south-east: a bedroll, his bag, his bottles
    {
      const at = (x: number, z: number): number => (bowlY(c, x, z) || FY + 1) - FY;
      const bx = 167.3;
      const bz = 86.2;
      const y = at(bx, bz) + 0.02;
      m.push().translate(bx, y, bz).rotate(0.0, 0.5, -0.3);
      m.box(0, 0.05, 0, 1.8, 0.1, 0.7, 0x5a5a3a, 0);
      m.box(0.2, 0.11, 0, 1.2, 0.05, 0.72, 0x7a2e24, 0);
      m.box(-0.75, 0.14, 0, 0.3, 0.1, 0.5, 0xb8ae96, 0);
      m.box(-0.2, 0.2, 0.8, 0.5, 0.3, 0.26, 0x1c1614, 0);
      m.box(-0.2, 0.36, 0.8, 0.12, 0.04, 0.3, BRASS, 0.6);
      for (let k = 0; k < 5; k++) m.cyl(0.5 + (k % 3) * 0.14, 0.05, 0.3, 0.75 + Math.floor(k / 3) * 0.14, 0.045, 0.03, 5, k % 2 ? 0x2a4030 : 0x5a3a20, 0.6);
      m.box(1.0, 0.07, 0.6, 0.5, 0.02, 0.08, STEEL, 0.6);
      m.box(1.3, 0.07, 0.6, 0.14, 0.04, 0.1, 0x5a3a28, 0);
      m.cyl(-0.9, 0.05, 0.16, 0.7, 0.03, 0.03, 5, 0xe8e0c8, 0);
      m.box(-0.9, 0.2, 0.7, 0.03, 0.06, 0.03, CANDLE, 0);
      m.pop();
    }
  });
  for (const part of [water, afloat, boat]) part.pop();
  // steps down off the landing, into the water
  flight(d, 161.7, FY, 78.3, -Math.PI / 2, DK, 1.2, 0, 7);
  // the spit, in two lifts so that what crawls can get up it
  d.solid(170.1, 73.3, 0, FY, 0, 0.15, 0, 3.0, 0.15, 2.7);
  d.solid(170.1, 73.3, 0, FY, 0, 0.3, 0, 2.3, 0.3, 2.0);
  // ---- what is solid
  d.solid(158.4, 74.4, 0, FY, 0, DK / 2, 0, 2.0, DK / 2, 4.8);
  for (const z of [69.8, 73.0, 75.5, 79.1]) d.post(160.42, FY, z, 0.14, 1.7);
  d.solid(159.0, 75.3, -0.2, FY + DK, 0, 0.5, 0, 0.45, 0.5, 0.6);
  d.post(157.25, FY + DK, 78.0, 0.6, 0.8);
  d.post(157.2, FY + DK, 70.6, 0.35, 0.9);
  d.solid(162.8, 72.2, 0, FY, 0, DK / 2, 0, 2.45, DK / 2, 0.64);
  d.solid(164.2, 73.95, -0.06, FY, 0, 0.5, 0, 1.65, 0.5, 0.62);
  d.solid(165.3, 68.5, 0, FY, 0, 0.35, 0, 5.1, 0.35, 1.9);
  d.post(165.2, FY, 68.5, 0.75, 5);
  d.solid(168.35, 68.65, 0, FY, 0, 0.65, 0, 1.6, 0.65, 0.7);
  d.post(164.2, FY, 68.85, 0.1, 2.9);
  timbers.forEach(([x, z, h]) => d.post(x, FY, z, 0.17, h));
  d.post(162.6, FY, 80.2, 0.7, 1.0);
  d.solid(158.25, 81.75, 0, FY, 0, DK / 2, 0, 0.68, DK / 2, 2.55);
  // ---- light: cold from nowhere in particular, warm where men were
  d.lamps.push({ pos: new THREE.Vector3(164, FY + 8, 77), color: 0xd0d8e4, radius: 60, flicker: 0.02 });
  d.lamps.push({ pos: new THREE.Vector3(163.85, FY + WL + 0.9, 73.95), color: 0xffa850, radius: 13, flicker: 0.2 });
}

// ====================================================================== the Singing Cave

const SILVER: Col = [0.84, 0.85, 0.88];
const SILVER_HOT: Col = [2.1, 2.26, 2.56]; // emit(3.2, 3.8, 5.0)
const FUNGUS_D: Col = [0.2, 0.42, 0.36];

/** Native silver grown like a fern: a wire that forks and forks again, a spark at every tip. */
function silverFern(m: MeshBuilder, base: V3, dir: V3, len: number, depth: number, seed: number): void {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const u: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  const tip: V3 = [base[0] + u[0] * len, base[1] + u[1] * len, base[2] + u[2] * len];
  tube(m, base, tip, 0.012 + 0.014 * depth, shade(SILVER, 0.8 + 0.3 * R(seed)), 0.8);
  if (depth === 0) {
    // a leaf of it, and the glint
    const s = len * 0.5;
    const side: V3 = [u[1] * 0.6 + u[2] * 0.4, -u[0] * 0.6, -u[0] * 0.4];
    m.poly([tip, [base[0] + u[0] * s + side[0] * s * 0.5, base[1] + u[1] * s + side[1] * s * 0.5, base[2] + u[2] * s + side[2] * s * 0.5], base, [base[0] + u[0] * s - side[0] * s * 0.5, base[1] + u[1] * s - side[1] * s * 0.5, base[2] + u[2] * s - side[2] * s * 0.5]], shade(SILVER, 0.9 + 0.3 * R(seed * 3)), 0.8, undefined, true);
    if (R(seed * 7) < 0.6) m.box(tip[0], tip[1], tip[2], 0.035, 0.035, 0.035, SILVER_HOT, 0);
    return;
  }
  const n = 2 + (R(seed * 5.3) < 0.5 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const t = 0.45 + 0.55 * ((i + 1) / n);
    const from: V3 = [base[0] + u[0] * len * t, base[1] + u[1] * len * t, base[2] + u[2] * len * t];
    const a = R(seed * 9.1 + i * 3.7) * Math.PI * 2;
    const spread = 0.55 + 0.3 * R(seed + i * 5.9);
    // any two vectors across u
    const p: V3 = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [-u[2], 0, u[0]];
    const pl = Math.hypot(p[0], p[1], p[2]);
    const q: V3 = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
    const nd: V3 = [u[0] + ((p[0] / pl) * Math.cos(a) + (q[0] / pl) * Math.sin(a)) * spread, u[1] + ((p[1] / pl) * Math.cos(a) + (q[1] / pl) * Math.sin(a)) * spread + 0.12, u[2] + ((p[2] / pl) * Math.cos(a) + (q[2] / pl) * Math.sin(a)) * spread];
    silverFern(m, from, nd, len * (0.5 + 0.2 * R(seed * 3 + i)), depth - 1, seed * 1.7 + i * 11.3);
  }
}

/** A clump of crystal points, glowing faintly of themselves. */
function crystals(m: MeshBuilder, x: number, y: number, z: number, n: number, size: number, seed: number, glow: V3 = [0.35, 0.22, 0.8]): void {
  for (let i = 0; i < n; i++) {
    const a = R(seed * 3.1 + i * 2.9) * Math.PI * 2;
    const f = i === 0 ? 0 : 0.25 + 0.5 * R(seed + i * 4.3);
    const h = size * (i === 0 ? 1 : 0.35 + 0.5 * R(seed * 5 + i));
    const r = h * (0.13 + 0.06 * R(seed * 7 + i));
    const lx = Math.cos(a) * f * 0.9;
    const lz = Math.sin(a) * f * 0.9;
    const g = 0.5 + 0.9 * R(seed * 2 + i * 6.1);
    const col = emit(glow[0] * g, glow[1] * g, glow[2] * g);
    const bx = x + Math.cos(a) * f * size * 0.4;
    const bz = z + Math.sin(a) * f * size * 0.4;
    m.loft(
      [
        { p: [bx, y - 0.2, bz], rx: r, rz: r, col: shade(col, 0.75) },
        { p: [bx + lx * h * 0.8, y + h * 0.82, bz + lz * h * 0.8], rx: r * 0.86, rz: r * 0.86, col },
        { p: [bx + lx * h, y + h, bz + lz * h], rx: r * 0.04, rz: r * 0.04, col: shade(col, 1.2) },
      ],
      5,
      false,
      true,
      R(seed + i),
    );
  }
}

/** Shelves of fungus stepping up the rock; `at(y, o)` gives the rock's face at that height, o metres along it; (nx, nz) points out of it. */
function fungusShelves(m: MeshBuilder, at: (y: number, o: number) => V3, y0: number, nx: number, nz: number, n: number, seed: number, spread = 1.3): void {
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const tx = -nz;
  const tz = nx;
  for (let i = 0; i < n; i++) {
    const r = 0.22 + 0.34 * R(seed * 3.3 + i * 5.1);
    const o = (R(seed + i * 2.7) - 0.5) * spread;
    const p = at(y0 + i * 0.36 + 0.14 * R(seed * 7 + i), o);
    const y = p[1];
    const cx = p[0] - nx * 0.1;
    const cz = p[2] - nz * 0.1;
    const top: V3[] = [];
    const bot: V3[] = [];
    for (let k = 0; k <= 5; k++) {
      const a = (k / 5) * Math.PI;
      const px = cx + tx * Math.cos(a) * r + nx * Math.sin(a) * r * 0.9;
      const pz = cz + tz * Math.cos(a) * r + nz * Math.sin(a) * r * 0.9;
      top.push([px, y + 0.03 * Math.sin(a), pz]);
      bot.push([px, y - 0.07, pz]);
    }
    const g = 0.6 + 0.7 * R(seed * 9 + i);
    m.poly(top, emit(0.25 * g, 1.5 * g, 1.05 * g), 0, undefined, true);
    for (let k = 0; k < 5; k++) m.poly([top[k]!, top[k + 1]!, bot[k + 1]!, bot[k]!], FUNGUS_D, 0, undefined, true);
  }
}

/** The Singing Cave: no timber, no lamp. Dripstone, a lit pool, fungus, and at the far end what sings: silver grown like bracken round a hole the wind comes through. */
function singingCave(d: Dresser): void {
  const c = chamber('singing_cave');
  const FY = c.floorY;
  const gy = (x: number, z: number): number => (bowlY(c, x, z) || FY) - FY;
  /** Where a ray from o (floor-relative) meets the rock. */
  const hit = (o: V3, dir: V3): V3 => {
    const l = Math.hypot(dir[0], dir[1], dir[2]);
    const u: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
    const t = reach(c, [o[0], FY + o[1], o[2]], u, 40);
    return [o[0] + u[0] * t, o[1] + u[1] * t, o[2] + u[2] * t];
  };
  const PALE: Col = 0xa89a8e; // dripstone
  // big formations with colliders: x, z, r, h
  const columns: [number, number, number, number][] = [
    [107.2, 106.4, 0.85, 7.5],
    [106.4, 114.3, 0.75, 6.2],
    [116.6, 108.9, 0.5, 3.4],
    [111.1, 104.9, 0.55, 4.4],
    [118.3, 113.9, 0.6, 3.8],
    [103.6, 106.2, 0.45, 2.6],
    [109.7, 115.6, 0.4, 2.2],
  ];
  /** The wall met by going from o (at whatever height is asked) along dir, slid o metres sideways. */
  const onWall =
    (o: V3, dir: V3) =>
    (y: number, off: number): V3 => {
      const l = Math.hypot(dir[0], dir[2]) || 1;
      return hit([o[0] - (dir[2] / l) * off, y, o[2] + (dir[0] / l) * off], dir);
    };
  /** The face of a column on the side (nx, nz). */
  const onColumn =
    (i: number, nx: number, nz: number) =>
    (y: number, off: number): V3 => {
      const [x, z, r, h] = columns[i]!;
      const l = Math.hypot(nx, nz) || 1;
      const rr = r * Math.max(0.12, 1 - (y / h) * 1.25) * 0.95;
      return [x + (nx / l) * rr - (nz / l) * off, y, z + (nz / l) * rr + (nx / l) * off];
    };
  stage(d, 112, 110, FY, (m) => {
    columns.forEach(([x, z, r, h], i) => {
      stalagmite(m, x, z, r, h, i * 3 + 1, shade(PALE, 0.85 + 0.25 * R(i * 5)));
      // lesser ones crowding its foot
      for (let k = 0; k < 3; k++) {
        const a = R(i * 7 + k * 3) * 6.28;
        stalagmite(m, x + Math.cos(a) * r * 1.5, z + Math.sin(a) * r * 1.5, r * 0.4, h * (0.18 + 0.2 * R(i + k)), i * 5 + k, shade(PALE, 0.8));
      }
    });
    // the two great ones are grown right up into curtains of stone from the wall behind
    for (const [x, z, , h] of columns.slice(0, 2)) {
      m.push().translate(x + 0.1, h + 3.4, z).rotate(Math.PI, 0, 0);
      m.loft(
        [
          { p: [0, -0.6, 0], rx: 1.0, rz: 0.9, col: shade(PALE, 0.6) },
          { p: [0.1, 1.2, 0.05], rx: 0.6, rz: 0.5, col: shade(PALE, 0.8), twist: 0.4 },
          { p: [0.05, 2.6, 0], rx: 0.26, rz: 0.24, col: PALE, twist: 0.8 },
          { p: [0, 3.5, 0], rx: 0.05, rz: 0.05, col: shade(PALE, 1.2), twist: 1.1 },
        ],
        6,
        false,
        true,
      );
      m.pop();
    }

    // ---- the pool: still, and lit from under
    {
      const px = 113.3;
      const pz = 113.7;
      const N = 12;
      const rim: V3[] = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = 0.82 + 0.3 * R(i * 3.7 + 2);
        rim.push([px + Math.cos(a) * 2.7 * r, 0.05, pz + Math.sin(a) * 1.6 * r]);
      }
      for (let i = 0; i < N; i++) {
        const a = rim[i]!;
        const b = rim[(i + 1) % N]!;
        const ma: V3 = [px + (a[0] - px) * 0.5, 0.05, pz + (a[2] - pz) * 0.5];
        const mb: V3 = [px + (b[0] - px) * 0.5, 0.05, pz + (b[2] - pz) * 0.5];
        m.poly([[px, 0.05, pz], ma, mb], emit(0.35, 1.5, 1.7), 0, undefined, true);
        m.poly([ma, a, b, mb], emit(0.08, 0.5 + 0.2 * R(i), 0.7), 0, undefined, true);
        // a lip of pale stone
        m.rod([a[0], 0.04, a[2]], [b[0], 0.04, b[2]], 0.09, 0.09, 4, shade(PALE, 0.8 + 0.3 * R(i * 5)), 0);
      }
      for (let i = 0; i < 5; i++) stalagmite(m, px - 2.6 + i * 1.3 + 0.4 * R(i), pz + 1.9 + 0.3 * R(i * 3), 0.16, 0.4 + 0.5 * R(i * 7), i + 31, PALE);
      // what feeds it: a thread of drip, rings where it lands
      m.box(px + 0.6, 4.2, pz - 0.2, 0.012, 8.2, 0.012, emit(0.2, 0.7, 0.8), 0);
      for (const rr of [0.3, 0.62]) {
        for (let i = 0; i < 9; i++) {
          const a0 = (i / 9) * Math.PI * 2;
          const a1 = ((i + 0.75) / 9) * Math.PI * 2;
          flat(m, [px + 0.6 + Math.cos(a0) * rr, 0.07, pz - 0.2 + Math.sin(a0) * rr], [px + 0.6 + Math.cos(a1) * rr, 0.07, pz - 0.2 + Math.sin(a1) * rr], 0.012, 0.012, emit(1.2, 2.6, 2.8));
        }
      }
      // fungus on the wall over it and on the stone at its edge
      fungusShelves(m, onWall([px, 0, pz], [0.1, 0, 1]), 1.3, -0.1, -1, 6, 3);
      fungusShelves(m, onWall([px + 2.6, 0, pz], [0.4, 0, 1]), 1.0, -0.4, -1, 4, 5);
      fungusShelves(m, onColumn(4, -0.4, -0.9), 0.7, -0.4, -0.9, 3, 7, 0.2);
    }
    // more of it by the way in, so the first thing seen is green
    fungusShelves(m, onWall([118.5, 0, 105.2], [0.3, 0, -1]), 1.2, -0.3, 1, 5, 11);
    fungusShelves(m, onColumn(2, 0, 1), 0.8, 0, 1, 3, 13, 0.2);
    fungusShelves(m, onColumn(3, 0.2, 1), 1.1, 0.2, 1, 3, 17, 0.2);

    // ---- crystal along the foot of the north wall
    crystals(m, 109.4, gy(109.4, 104.3), 104.3, 7, 1.5, 1);
    crystals(m, 113.4, gy(113.4, 103.8), 103.8, 6, 1.1, 2);
    crystals(m, 114.9, gy(114.9, 104.1), 104.1, 4, 0.7, 3);
    crystals(m, 116.9, gy(116.9, 115.4), 115.4, 5, 0.9, 4, [0.2, 0.5, 0.8]);
    crystals(m, 104.0, gy(104.0, 115.0), 115.0, 5, 1.0, 5);

    // ---- the lesser wind-holes: a black mouth, a rim of flowstone, reeds of stone that hum
    const windHole = (o: V3, dir: V3, r: number, seed: number) => {
      const p = hit(o, dir);
      const l = Math.hypot(dir[0], dir[2]) || 1;
      const nx = -dir[0] / l;
      const nz = -dir[2] / l;
      const tx = -nz;
      const tz = nx;
      const ring: V3[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ring.push([p[0] + nx * 0.3 + tx * Math.cos(a) * r * 0.7, p[1] + Math.sin(a) * r, p[2] + nz * 0.3 + tz * Math.cos(a) * r * 0.7]);
      }
      m.poly(ring, [0.006, 0.006, 0.01], 0, undefined, true);
      for (let i = 0; i < 8; i++) {
        const q = ring[i]!;
        m.blob(q[0], q[1], q[2], r * (0.34 + 0.2 * R(seed + i)), r * 0.42, r * 0.4, 7, 4, shade(PALE, 0.45 + 0.3 * R(seed * 3 + i)), 0);
      }
      // the reeds, longest in the middle
      for (let i = 0; i < 7; i++) {
        const t = (i - 3) / 3;
        const len = (1.5 - Math.abs(t) * 0.8) * r * (0.8 + 0.4 * R(seed * 5 + i));
        const rx = p[0] + nx * 0.45 + tx * t * r * 0.8;
        const rz = p[2] + nz * 0.45 + tz * t * r * 0.8;
        tube(m, [rx, p[1] + r * 0.9, rz], [rx, p[1] + r * 0.9 - len, rz], 0.03, shade(PALE, 1.1 + 0.2 * R(i)));
      }
    };
    windHole([111, 4.2, 108], [-0.1, 0, -1], 0.7, 1);
    windHole([116, 5.6, 110], [0.75, 0, 0.66], 0.6, 2);
    windHole([110, 7.5, 111], [-0.2, 0, 1], 0.8, 3);

    // ---- the reveal at the far end: the great hole, and the silver grown round it
    const HY = 6.4;
    const hole = hit([104, HY, 110.2], [-1, 0, 0]);
    {
      const ring: V3[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        ring.push([hole[0] + 0.35, HY + Math.sin(a) * 2.3, 110.2 + Math.cos(a) * 1.15 * (1 + 0.2 * Math.sin(a * 2 + 1))]);
      }
      m.poly(ring, [0.004, 0.004, 0.008], 0, undefined, true);
      for (let i = 0; i < 10; i++) {
        const q = ring[i]!;
        const n2 = ring[(i + 1) % 10]!;
        m.blob(q[0] - 0.15, q[1], q[2], 0.5, 0.62 + 0.3 * R(i * 3), 0.6, 7, 4, shade(PALE, 0.4 + 0.3 * R(i * 7)), 0);
        m.blob((q[0] + n2[0]) / 2 - 0.2, (q[1] + n2[1]) / 2, (q[2] + n2[2]) / 2, 0.45, 0.5, 0.5, 6, 3, shade(PALE, 0.35 + 0.3 * R(i * 5)), 0);
      }
      // strings of silver across its mouth, taut: the harp the wind plays
      for (let i = 0; i < 9; i++) {
        const z = 110.2 - 0.9 + i * 0.225;
        const hh = 2.1 * Math.sqrt(Math.max(0.05, 1 - ((z - 110.2) / 1.1) ** 2));
        tube(m, [hole[0] + 0.5, HY - hh, z], [hole[0] + 0.5 + 0.06 * Math.sin(i * 2), HY + hh, z + 0.03], 0.008, i % 3 === 0 ? SILVER_HOT : SILVER, 0.8);
      }
    }
    // ferns of it up the bank under the hole and over the wall either side
    for (let i = 0; i < 26; i++) {
      const u = R(i * 3.7 + 1);
      const v = R(i * 5.3 + 2);
      // start from a ray fanned over the west wall
      const az = Math.PI + (u - 0.5) * 1.5;
      const up = -0.25 + v * 0.75;
      const p = hit([105.5, 3.0, 110.2], [Math.cos(az) * Math.cos(up), Math.sin(up), Math.sin(az) * Math.cos(up)]);
      if (p[1] < 0.15) p[1] = 0.15;
      // keep the mouth itself clear
      if (Math.abs(p[2] - 110.2) < 1.3 && Math.abs(p[1] - HY) < 2.5) continue;
      const out: V3 = [0.75 + 0.4 * R(i), 0.9 + 0.5 * R(i * 7), (R(i * 9) - 0.5) * 0.9];
      silverFern(m, [p[0] - 0.15, p[1] - 0.1, p[2]], out, 0.5 + 0.9 * R(i * 11) * (1 - v * 0.4), 3, i * 2.3 + 5);
    }
    // a thicket of it on the floor at the foot of the bank, tallest by the hole
    for (const [x, z, h, s] of [
      [102.6, 108.4, 1.5, 1],
      [102.2, 111.6, 1.9, 2],
      [103.5, 112.9, 1.1, 3],
      [103.4, 107.2, 0.9, 4],
      [101.6, 110.0, 2.3, 5],
    ] as [number, number, number, number][]) {
      silverFern(m, [x, gy(x, z) - 0.1, z], [0.12 * (R(s) - 0.5), 1, 0.12 * (R(s * 3) - 0.5)], h * 0.55, 3, s * 31.7);
    }
    // seams of it in the floor, running back toward the way in: what the canary heard
    for (let i = 0; i < 5; i++) {
      const x0 = 103.6 + i * 0.9;
      const z0 = 110 + Math.sin(i * 1.3) * 1.2;
      flat(m, [x0, 0.03, z0], [x0 + 0.5 + 0.4 * R(i), 0.03, z0 + (R(i * 3) - 0.5) * 1.0], 0.016, 0.005, i < 5 ? [0.6, 0.68, 0.85] : [0.34, 0.4, 0.52]);
    }

    // ---- who came this far before: a prospector sat down against the north column, his bird's cage beside him
    m.push().translate(107.5, 0, 107.55).rotate(0, 2.2, 0);
    {
      const BONE: Col = 0xd0c8b0;
      // pelvis and spine leaning back on the stone, the skull tipped forward
      m.box(0, 0.1, 0, 0.3, 0.12, 0.2, BONE, 0);
      tube(m, [0, 0.14, 0], [0, 0.62, -0.2], 0.03, BONE);
      for (let k = 0; k < 4; k++) {
        const y = 0.3 + k * 0.09;
        const zz = -0.07 - k * 0.04;
        tube(m, [-0.15, y, zz + 0.12], [0, y + 0.02, zz], 0.012, BONE);
        tube(m, [0.15, y, zz + 0.12], [0, y + 0.02, zz], 0.012, BONE);
      }
      m.blob(0, 0.74, -0.14, 0.1, 0.11, 0.12, 6, 3, BONE, 0);
      m.box(0, 0.66, -0.07, 0.09, 0.05, 0.07, shade(BONE, 0.8), 0);
      // legs out in front, one arm in his lap, one fallen to the cage
      tube(m, [-0.1, 0.1, 0.05], [-0.16, 0.06, 0.5], 0.026, BONE);
      tube(m, [-0.16, 0.06, 0.5], [-0.14, 0.04, 0.95], 0.022, BONE);
      tube(m, [0.1, 0.1, 0.05], [0.2, 0.2, 0.42], 0.026, BONE);
      tube(m, [0.2, 0.2, 0.42], [0.24, 0.04, 0.8], 0.022, BONE);
      tube(m, [-0.17, 0.58, -0.18], [-0.2, 0.3, 0.0], 0.02, BONE);
      tube(m, [-0.2, 0.3, 0.0], [-0.05, 0.16, 0.16], 0.018, BONE);
      tube(m, [0.17, 0.58, -0.18], [0.36, 0.3, -0.05], 0.02, BONE);
      tube(m, [0.36, 0.3, -0.05], [0.55, 0.05, 0.1], 0.018, BONE);
      // boots and hat outlast the man
      m.box(-0.14, 0.09, 1.0, 0.11, 0.18, 0.26, 0x2a1e18, 0);
      m.box(0.25, 0.09, 0.85, 0.11, 0.18, 0.26, 0x2a1e18, 0);
      m.cyl(0.02, 0.83, 0.86, -0.14, 0.22, 0.22, 8, 0x4a3a2a, 0);
      m.cyl(0.02, 0.86, 0.97, -0.14, 0.12, 0.11, 7, 0x4a3a2a, 0);
      // the cage: wire, a door hanging open, nothing in it
      const cx = 0.75;
      const cz = 0.2;
      m.cyl(cx, 0, 0.03, cz, 0.15, 0.15, 8, shade(BRASS, 0.6), 0.4);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        if (k === 0) continue;
        tube(m, [cx + Math.cos(a) * 0.14, 0.03, cz + Math.sin(a) * 0.14], [cx + Math.cos(a) * 0.14, 0.3, cz + Math.sin(a) * 0.14], 0.005, shade(BRASS, 0.7), 0.4);
        tube(m, [cx + Math.cos(a) * 0.14, 0.3, cz + Math.sin(a) * 0.14], [cx, 0.4, cz], 0.005, shade(BRASS, 0.7), 0.4);
      }
      m.blob(cx, 0.42, cz, 0.02, 0.02, 0.02, 4, 2, BRASS, 0.5);
      // his pick, and a lantern long since burnt dry
      m.rod([-0.6, 0.03, 0.3], [-0.5, 0.05, 1.15], 0.02, 0.02, 4, 0x6a5038, 0);
      m.box(-0.6, 0.05, 0.3, 0.5, 0.05, 0.05, RUST, 0.3);
      m.box(-0.5, 0.15, -0.1, 0.16, 0.3, 0.16, [0.1, 0.1, 0.1], 0.4);
      m.box(-0.5, 0.31, -0.1, 0.2, 0.03, 0.2, IRON, 0.4);
    }
    m.pop();
    // older bones, not a man's
    for (const [x, z, s] of [
      [115.2, 106.6, 1],
      [109.3, 112.4, 2],
    ] as V3[]) {
      m.push().translate(x, 0, z).rotate(0, R(s) * 6, 0);
      tube(m, [-0.5, 0.05, 0], [0.5, 0.06, 0.08], 0.028, 0xc8c0a8);
      for (let k = 0; k < 4; k++) tube(m, [-0.3 + k * 0.2, 0.03, 0.15 + 0.2 * R(k + s)], [-0.2 + k * 0.2 + 0.2 * R(k * 3), 0.03, 0.5 + 0.2 * R(k * 5)], 0.012, 0xc8c0a8);
      tube(m, [0.7, 0.03, 0.3], [1.1, 0.03, 0.1], 0.02, 0xc8c0a8);
      m.pop();
    }

    // ---- the roost: bats hung up in the dark over the middle of the cave
    for (let i = 0; i < 16; i++) {
      const x = 108 + 8 * R(i * 3.1 + 7);
      const z = 107 + 6 * R(i * 5.9 + 8);
      const ry = (roofY(c, x, z) || FY + 20) - FY;
      const len = 2.4 + 3.6 * R(i * 7.7);
      m.blob(x + 0.12, ry - len - 0.2, z, 0.1, 0.24, 0.09, 5, 3, [0.05, 0.04, 0.06], 0);
      m.blob(x - 0.14, ry - len - 0.1, z + 0.1, 0.09, 0.2, 0.08, 5, 3, [0.06, 0.05, 0.07], 0);
    }
  });
  // dripstone by the dozen: little ones over the floor's edges, long ones from the roof and the hang of the walls
  for (let i = 0; i < 46; i++) {
    const a = R(i * 3.3 + 1) * Math.PI * 2;
    const f = 0.62 + 0.42 * R(i * 5.7 + 2);
    const x = 111 + Math.cos(a) * 9.5 * f;
    const z = 110 + Math.sin(a) * 6.6 * f;
    const b = bowlY(c, x, z);
    if (Number.isNaN(b) || b - FY > 4) continue;
    // not in the way in, not where the silver is, not in the pool
    if ((x > 117.5 && z < 107.5) || (x < 105 && Math.abs(z - 110.2) < 3.4) || Math.hypot((x - 113.3) / 3.2, (z - 113.7) / 2.1) < 1) continue;
    if (Math.hypot(x - 105.5, z - 110) < 1.8) continue;
    const s = 0.35 + 0.9 * R(i * 7.1) * R(i * 9.3);
    d.put('mn_stalag', x, b - 0.05, z, R(i) * 6, s, 0.8 + 0.3 * R(i * 2.1));
  }
  for (let i = 0; i < 40; i++) {
    const x = 103 + 16 * R(i * 4.3 + 3);
    const z = 104.5 + 11 * R(i * 6.1 + 4);
    const ry = roofY(c, x, z);
    if (Number.isNaN(ry)) continue;
    const s = 1.0 + 2.2 * R(i * 8.3);
    d.put('mn_stalac', x, ry + 0.2, z, R(i * 2) * 6, s * 0.8, 0.75 + 0.3 * R(i * 3.1), s * 1.3);
  }
  columns.forEach(([x, z, r, h]) => d.post(x, FY, z, r * 0.8, Math.min(h, 3)));
  // ---- light: none that was ever lit
  d.lamps.push({ pos: new THREE.Vector3(113.3, FY + 0.9, 113.5), color: 0x48e0e8, radius: 15, flicker: 0.04 });
  d.lamps.push({ pos: new THREE.Vector3(103.6, FY + 3.6, 110.2), color: 0xc4dcff, radius: 21, flicker: 0.05 });
  d.lamps.push({ pos: new THREE.Vector3(118.4, FY + 2.0, 105.6), color: 0x58f0a0, radius: 11, flicker: 0.03 });
  d.lamps.push({ pos: new THREE.Vector3(110.6, FY + 1.4, 104.8), color: 0x9a78ff, radius: 12, flicker: 0.03 });
  d.lamps.push({ pos: new THREE.Vector3(111, FY + 10, 110), color: 0xbcbce8, radius: 52, flicker: 0.02 });
}

// ====================================================================== the drain mouth

/** Where the drain comes out of the canyon wall: a landing, the main pouring off the lip, the stair down the face. `spout` is the end of the main. */
function drainMouth(d: Dresser, keep: KeepOut[], spout: V3): void {
  const OX = 355.7;
  const OZ = 123.5;
  const Y0 = 42.75;
  const YAW = 0.75; // local +z out of the wall, +x along the face to the north-east
  const cs = Math.cos(YAW);
  const sn = Math.sin(YAW);
  const W = (lx: number, lz: number): [number, number] => [OX + lx * cs + lz * sn, OZ - lx * sn + lz * cs];
  const L = (x: number, z: number): [number, number] => [(x - OX) * cs - (z - OZ) * sn, (x - OX) * sn + (z - OZ) * cs];
  const G = (lx: number, lz: number): number => {
    const [x, z] = W(lx, lz);
    return d.ground.heightAt(x, z) - Y0;
  };
  const GREY: Col = 0x8a7a68;
  const OCHRE: Col = 0xb8742a;
  // ---- the stair: six flights in two lanes along the face, south-west of the mouth
  const SX = -2.45; // the stair head, at the landing's edge
  const ZI = 1.6; // inner lane
  const ZO = 3.0; // outer lane
  const LW = 1.3;
  const FLIGHTS = 6;
  const foot = G(SX, ZI);
  const RISE = -foot / FLIGHTS;
  const RUN = Math.ceil(RISE / 0.25) * 0.32;
  const FX = SX - RUN; // the far turn
  for (let i = 0; i < FLIGHTS; i++) {
    const yTop = -i * RISE;
    const outer = i % 2 === 0;
    // even flights go down away from the mouth in the outer lane, odd ones come back in the inner
    const [bx, bz] = W(outer ? FX : SX, outer ? ZO : ZI);
    flight(d, bx, Y0 + yTop - RISE, bz, outer ? YAW + Math.PI / 2 : YAW - Math.PI / 2, RISE, LW, outer ? -1 : 1, i + 3);
  }
  const [sx, sz] = L(spout[0], spout[2]);
  const sy = spout[1] - Y0;
  const pool: [number, number] = [sx + 0.1, sz + 1.5];
  const pg = G(pool[0], pool[1]);
  {
    const [kx, kz] = W(-3, 3);
    keep.push({ x: kx, z: kz, r: 12 });
  }
  d.place(
    OX,
    OZ,
    YAW,
    (m) => {
      // ---- the landing at the mouth, strutted off the face
      for (let k = 0; k < 14; k++) m.box((R(k * 3.1) - 0.5) * 0.08, -0.04, -0.4 + k * 0.32 + 0.16, 4.9, 0.08, 0.3, shade(GREY, 0.7 + 0.45 * R(k * 7.3)), 0);
      for (const x of [-2.2, -0.75, 0.75, 2.2]) {
        m.box(x, -0.2, 1.8, 0.2, 0.24, 4.6, shade(GREY, 0.8), 0);
        m.rod([x, -0.3, 3.9], [x, -3.6, 0.5], 0.11, 0.11, 5, shade(GREY, 0.75), 0);
      }
      m.box(0, -0.34, 3.95, 5.0, 0.22, 0.22, shade(GREY, 0.9), 0);
      m.box(0, -3.4, 0.7, 5.0, 0.24, 0.24, shade(GREY, 0.7), 0);
      // the gangway back into the mouth: the rock floor falls away short of the face (and there is a slot down the
      // cliff behind the landing), so the boards run in over it until the rock comes up to meet them
      for (let k = 0; k < 12; k++) m.box((R(k * 5.3) - 0.5) * 0.08, -0.04, -0.56 - k * 0.3, 4.2, 0.08, 0.28, shade(GREY, 0.6 + 0.4 * R(k * 9.1)), 0);
      for (const x of [-1.6, 0, 1.6]) m.box(x, -0.2, -2.2, 0.2, 0.24, 3.5, shade(GREY, 0.72), 0);
      // rails: front and north-east side whole, the south-west side open at the stair head
      const post = (x: number, z: number) => m.box(x, 0.55, z, 0.1, 1.1, 0.1, shade(GREY, 0.9), 0);
      for (const x of [-2.4, -0.8, 0.8, 2.4]) post(x, 4.0);
      for (const z of [0.4, 2.2]) post(2.4, z);
      post(-2.4, 0.4);
      post(-2.4, 2.25);
      for (const y of [0.55, 1.05]) {
        m.box(0, y, 4.0, 4.9, 0.07, 0.07, shade(GREY, 1.05), 0);
        m.box(2.4, y, 2.2, 0.07, 0.07, 3.7, shade(GREY, 1.05), 0);
        m.box(-2.4, y, 1.3, 0.07, 0.07, 1.9, shade(GREY, 1.05), 0);
        m.box(-2.4, y, 3.85, 0.07, 0.07, 0.3, shade(GREY, 1.05), 0);
      }
      // the board, hung on the front rail where the canyon can read it
      m.box(-0.6, 0.72, 4.07, 3.4, 0.86, 0.05, 0x2c2420, 0);
      d.sign(m, 'Drain Level', -0.6, 0.72, 4.1, 3.3, 0.8, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'Consolidated — Keep Out' });
      // a set at the mouth, and the lantern
      for (const s of [-1, 1]) m.box(s * 1.95, 1.6, 0.1, 0.3, 3.2, 0.3, shade(GREY, 0.85), 0);
      m.box(0, 3.3, 0.1, 4.6, 0.32, 0.36, GREY, 0);
      m.box(-1.5, 2.9, 0.5, 0.05, 0.05, 0.7, IRON, 0.4);
      hang(d, m, -1.5, 2.6, 0.8, 15);
      // odds left by the pipe gang
      crate(m, 1.9, 0.6, 0, 0.6, 0.2, WOOD.tan);
      m.rod([2.2, 0, 1.3], [2.3, 1.3, 1.0], 0.02, 0.02, 4, 0x8a6a48, 0);
      m.rod([2.05, 0, 1.4], [2.3, 1.2, 1.15], 0.02, 0.02, 4, STEEL, 0.5);

      // ---- the main's last length: a saddle on the rail, an elbow, the water
      m.box(sx, sy - 0.42, 3.95, 0.9, 0.2, 0.3, shade(GREY, 0.8), 0);
      m.rod([sx, sy - 0.4, 3.95], [sx, 0, 3.95], 0.07, 0.07, 4, IRON, 0.4);
      pipeRun(m, [[sx, sy, sz - 0.3], [sx, sy, sz + 0.25], [sx, sy - 0.75, sz + 0.6]], 0.3, RUST, 2);
      {
        const top: V3 = [sx, sy - 0.8, sz + 0.62];
        const N = 9;
        for (let r = 0; r < 3; r++) {
          const a = r * 1.05 + 0.2;
          for (let i = 0; i < N; i++) {
            const t0 = i / N;
            const t1 = (i + 1) / N;
            const at = (t: number, side: number): V3 => {
              const w = 0.16 + 0.5 * t ** 0.7;
              return [top[0] + Math.cos(a) * w * side, top[1] + (pg - top[1]) * t * t * 0.55 + (pg - top[1]) * t * 0.45, top[2] + 0.9 * Math.sqrt(t) + Math.sin(a) * w * side];
            };
            const g = 0.55 + 0.45 * R(r * 7 + i * 3.1);
            // white where it breaks, ochre where it runs thick
            const col: Col = i % 3 === r ? [0.86 * g, 0.9 * g, 0.92 * g] : [0.62 * g, 0.56 * g, 0.44 * g];
            m.poly([at(t0, -1), at(t0, 1), at(t1, 1), at(t1, -1)], col, 0.4, undefined, true);
          }
        }
        // spray where it lands
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const rr = 0.5 + 0.7 * R(i * 3.3);
          m.blob(pool[0] + Math.cos(a) * rr, pg + 0.2 + 0.4 * R(i * 5), pool[1] + Math.sin(a) * rr, 0.34 + 0.2 * R(i), 0.2, 0.34, 7, 4, [0.74, 0.78, 0.78], 0);
        }
      }
      // ---- the pool it has made, and the stain it leaves going over the edge
      {
        const N = 12;
        const rim: V3[] = [];
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          const r = 0.8 + 0.35 * R(i * 3.7 + 4);
          const px = pool[0] + Math.cos(a) * 3.0 * r;
          const pz = pool[1] + 0.6 + Math.sin(a) * 2.3 * r;
          rim.push([px, G(px, pz) + 0.06, pz]);
        }
        const c0: V3 = [pool[0], pg + 0.08, pool[1] + 0.6];
        for (let i = 0; i < N; i++) {
          const a = rim[i]!;
          const b = rim[(i + 1) % N]!;
          const ma: V3 = [c0[0] + (a[0] - c0[0]) * 0.6, c0[1], c0[2] + (a[2] - c0[2]) * 0.6];
          const mb: V3 = [c0[0] + (b[0] - c0[0]) * 0.6, c0[1], c0[2] + (b[2] - c0[2]) * 0.6];
          m.poly([c0, ma, mb], [0.2, 0.3, 0.28], 0.6, undefined, true);
          m.poly([ma, a, b, mb], shade(OCHRE, 0.7 + 0.4 * R(i * 5.1)), 0.3, undefined, true);
          m.blob(a[0], a[1] + 0.05, a[2], 0.3 + 0.2 * R(i), 0.14, 0.3, 5, 2, shade(OCHRE, 0.5 + 0.5 * R(i * 9)), 0);
        }
        // the run-off
        let px = pool[0] + 1.2;
        let pz = pool[1] + 2.6;
        for (let i = 0; i < 9; i++) {
          const nx = px + 0.5 + 0.3 * Math.sin(i * 1.9);
          const nz = pz + 1.25;
          flat(m, [px, G(px, pz) + 0.05, pz], [nx, G(nx, nz) + 0.05, nz], 0.5 - i * 0.03, 0.47 - i * 0.03, shade(OCHRE, 0.55 + 0.3 * R(i * 3)));
          flat(m, [px, G(px, pz) + 0.07, pz], [nx, G(nx, nz) + 0.07, nz], 0.16, 0.15, [0.22, 0.32, 0.3]);
          px = nx;
          pz = nz;
        }
      }

      // ---- the stair tower: posts from the ground up, a deck at every turn, braces
      for (const x of [SX + 0.05, SX + 1.35, FX - 0.05, FX - 1.35]) {
        for (const z of [ZI - LW / 2 - 0.1, ZO + LW / 2 + 0.1]) {
          const g = G(x, z) - 0.4;
          const topY = x > SX ? -2 * RISE + 1.1 : -RISE + 1.1;
          m.box(x, (g + topY) / 2, z, 0.2, topY - g, 0.2, shade(GREY, 0.75 + 0.25 * R(x * 3 + z)), 0);
        }
      }
      for (let i = 1; i < FLIGHTS; i++) {
        const y = -i * RISE;
        const x0 = i % 2 ? FX - 1.4 : SX;
        // deck and its bearers
        for (let k = 0; k < 5; k++) m.box(x0 + 0.14 + k * 0.28, y - 0.04, (ZI + ZO) / 2, 0.26, 0.08, 2 * LW + 0.2, shade(GREY, 0.7 + 0.4 * R(i * 5 + k * 3)), 0);
        for (const z of [ZI - LW / 2, ZO + LW / 2]) m.box(x0 + 0.7, y - 0.2, z, 1.5, 0.2, 0.16, shade(GREY, 0.8), 0);
        // a rail round the outside of the turn
        const xr = i % 2 ? FX - 1.38 : SX + 1.38;
        for (const yy of [0.55, 1.05]) {
          m.box(xr, y + yy, (ZI + ZO) / 2, 0.07, 0.07, 2 * LW + 0.2, shade(GREY, 1.05), 0);
          m.box(x0 + 0.7, y + yy, ZO + LW / 2 + 0.05, 1.4, 0.07, 0.07, shade(GREY, 1.05), 0);
        }
      }
      // braces across the outer face and ties back into the rock
      for (let i = 0; i < FLIGHTS; i++) {
        const y0 = -(i + 1) * RISE;
        const z = ZO + LW / 2 + 0.12;
        if (i % 2 === 0) m.rod([FX - 1.35, y0 + RISE * 1.9, z], [SX + 1.35, y0 - 0.2, z], 0.05, 0.05, 4, shade(GREY, 0.7), 0);
        for (const x of [SX + 0.7, FX - 0.7]) m.rod([x, y0 + 0.4, ZI - LW / 2], [x, y0 + 0.9, ZI - LW / 2 - 1.6], 0.07, 0.07, 4, shade(GREY, 0.75), 0);
      }
    },
    Y0,
  );
  // ---- what is solid
  const solid = (lx: number, lz: number, yTop: number, hx: number, hy: number, hz: number) => {
    const [x, z] = W(lx, lz);
    d.solid(x, z, YAW, Y0 + yTop - 2 * hy, 0, hy, 0, hx, hy, hz);
  };
  solid(0, 1.8, 0, 2.45, 0.15, 2.25);
  solid(0, -2.2, 0, 2.15, 0.15, 1.8);
  solid(0, 4.0, 1.1, 2.45, 0.55, 0.06);
  solid(2.4, 2.2, 1.1, 0.06, 0.55, 1.85);
  solid(-2.4, 1.3, 1.1, 0.06, 0.55, 0.95);
  for (const s of [-1, 1]) solid(s * 1.95, 0.1, 3.2, 0.17, 1.6, 0.17);
  for (let i = 1; i < FLIGHTS; i++) {
    const x0 = i % 2 ? FX - 1.4 : SX;
    solid(x0 + 0.7, (ZI + ZO) / 2, -i * RISE, 0.72, 0.15, LW + 0.1);
    solid(i % 2 ? FX - 1.4 : SX + 1.4, (ZI + ZO) / 2, -i * RISE + 1.1, 0.06, 0.55, LW + 0.1);
    solid(x0 + 0.7, ZO + LW / 2 + 0.05, -i * RISE + 1.1, 0.72, 0.55, 0.06);
  }
  for (const x of [SX + 0.05, SX + 1.35, FX - 0.05, FX - 1.35]) {
    const [px, pz] = W(x, ZO + LW / 2 + 0.1);
    d.post(px, Y0 + G(x, ZO + LW / 2 + 0.1), pz, 0.12, 3);
  }
}

/** Until a chamber has its own dressing: lamp posts round the floor and ore heaps along the walls. */
function plain(d: Dresser, id: string): void {
  const c = chamber(id);
  chamberLamps(d, c, Math.max(3, Math.round((c.r[0] + c.r[2]) / 9)));
  const n = Math.round((c.r[0] + c.r[2]) / 5);
  for (let i = 0; i < n; i++) {
    const a = hash1(c.c[0] * 3 + i * 7.7) * Math.PI * 2;
    const f = 0.62 + 0.2 * hash1(i * 3.3 + c.c[2]);
    d.put('ore_heap', c.c[0] + Math.cos(a) * c.r[0] * f, c.floorY - 0.05, c.c[2] + Math.sin(a) * c.r[2] * f, a, 0.8 + 0.7 * hash1(i * 9.1), 0.8 + 0.3 * hash1(i));
  }
}

export function buildMinesNorth(d: Dresser, keep: KeepOut[]): void {
  kinds(d);
  buildHollow(d);
  pumpHouse(d);
  sump(d);
  singingCave(d);
  drainMouth(d, keep, drainMain(d, 0.3));
  // the two landings of Consolidated No. 1
  shaftStation(d, 'station_120', { board: [193.4, 96.4, -Math.PI / 2], bench: [186.0, 103.4, Math.PI], powder: [191.4, 101.0, -2.4], cart: [186.3, 90.9, Math.PI / 2 - 0.08], full: true, seed: 1 });
  shaftStation(d, 'station_60', { board: [178.6, 95.4, Math.PI / 2], bench: [187.4, 104.7, Math.PI], powder: [191.4, 92.4, -0.8], cart: [187.4, 90.4, Math.PI / 2 + 0.1], full: false, seed: 2 });
}
