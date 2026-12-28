// The canyon floor: Rosa's camp, the Tin Hand camps, the river's edge.
//
// Everything down in the Sorrow that is not the railroad or the Halt. Each
// prop stands on the baked ground at its own spot; positions are surveyed
// against the height map and the game's spawn / chest / post tables.
import { soft } from '../../../cuts/soft.ts';
import { fieldStone } from '../props/nature.ts';
import { bankRun, freightChest, hewn, scree, towerRoll, woodpile, yardPaths } from './stockade.ts';
import { CAMP_YARDS } from '../roads.ts';
import { beam, mbox, tbox, trod } from '../props/joinery.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng, hash1 } from '../../core/noise.ts';
import type { StandKey } from '../../game/data/town-stages.ts';
import type { Dresser } from '../dress.ts';
import { semaphore } from '../rail-fixtures.ts';
import { RIVER_Y } from '../layout.ts';
import type { KeepOut } from '../scatter.ts';
import { WOOD, barrel, campfire, cartWheel, crate, lanternBody, made, trough } from '../props/town.ts';
import { coffeePot, cup, hungPan, plates } from './furniture.ts';
import { bottle, foldedBlanket, groundBed, powderKeg, ropeCoil, ropeWrap, sitLog, spurBox, tiedSack } from './used.ts';
import { stoneChimney } from './homestead.ts';
import { shed } from './ranches.ts';

type V3 = [number, number, number];

const IRON: Col = 0x2f2c2a;
const PLANK: Col = 0x8a6a48;
const TIMBER: Col = 0x5a4130;
const TIMBER_LT: Col = 0x74563c;
const BARK: Col = 0x4a3526;
const CUT: Col = 0xb89b70;
const ROPE: Col = 0x9a8460;
const CANVAS: Col = 0xd2c6a6;
const CANVAS_WARM: Col = 0xd9c08c;
const LEATHER: Col = 0x6a3f24;
const STRAW: Col = 0xc9a94e;
const BRASS: Col = 0xc9973a;
const FLAME: Col = [6.5, 3.4, 1.0];
const GLOW: Col = [3.2, 1.7, 0.6];
/** Rosa's colours: the red of her poncho, gold, teal and indigo off a Saltillo blanket. */
const SERAPE: Col[] = [0xa8322a, 0xe0c070, 0x2f6a6a, 0x3a4a7a, 0xd8ccb4];

/** World (x, z) of a point in the local frame of (x, z, yaw): x right, z forward. */
function loc(x: number, z: number, yaw: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/** Yaw that turns local +z from (ax, az) toward (bx, bz). */
const toward = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az);

/** A rope through points (one thin rod per piece). */
function rope(m: MeshBuilder, pts: V3[], r = 0.018, col: Col = ROPE, sides = 3): void {
  for (let i = 0; i < pts.length - 1; i++) m.rod(pts[i]!, pts[i + 1]!, r, r, sides, col, 0);
}

/** Points along a hanging span from a to b that sags `sag` below the chord at mid-span. */
function sagPts(a: V3, b: V3, sag: number, n: number): V3[] {
  const out: V3[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** A rope lashing round a joint. */
function lash(m: MeshBuilder, x: number, y: number, z: number, r = 0.15, h = 0.16): void {
  ropeWrap(m, x, y, z, r, h, ROPE);
}

/** A hanging lantern (glass, cap, bail) with its light; `lit` false for a cold one. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit = true, radius = 10): void {
  lanternBody(m, x, y - 0.09, z, lit, 0.12);
  if (lit) d.lamps.push({ pos: m.xf(x, y - 0.1, z), color: 0xffa040, radius, flicker: 0.12 });
}

/** A crooked pole with a lantern hung off its arm. */
function lanternPole(d: Dresser, m: MeshBuilder, h = 2.6, lit = true, radius = 10): void {
  trod(m, [0, -0.4, 0], [0.06, h, 0], 0.07, 0.05, TIMBER);
  trod(m, [0.04, h - 0.25, 0], [0.62, h - 0.05, 0], 0.035, 0.03, TIMBER_LT);
  lash(m, 0.05, h - 0.2, 0, 0.075, 0.1);
  lantern(d, m, 0.56, h - 0.42, 0, lit, radius);
}

// ====================================================================== cloth and tents

/** A point on a tent's slope: u along the ridge (0..1), v up the cloth (0..1), lifted `off` off the canvas. */
function onSlope(sx: number, W: number, H: number, L: number, u: number, v: number, off: number): V3 {
  const nl = Math.hypot(H, W);
  return [sx * W * (1 - v) + (sx * H * off) / nl, H * v + (W * off) / nl, -L / 2 + L * u];
}

/** The Tin Hand's mark as flat patches in the plane (o, ux, uy): a spread hand about `s` tall. */
function handMark(m: MeshBuilder, at: (x: number, y: number) => V3, s: number, col: Col): void {
  const q = (x0: number, y0: number, x1: number, y1: number) =>
    m.poly([at(x0 * s, y0 * s), at(x1 * s, y0 * s), at(x1 * s, y1 * s), at(x0 * s, y1 * s)], col, 0, 0, true);
  q(-0.27, -0.44, 0.27, 0.02);
  q(-0.15, -0.62, 0.15, -0.44);
  const tops = [0.34, 0.46, 0.5, 0.38];
  for (let i = 0; i < 4; i++) q(-0.27 + i * 0.145, 0.02, -0.27 + i * 0.145 + 0.105, tops[i]!);
  m.poly([at(0.25 * s, -0.4 * s), at(0.52 * s, -0.12 * s), at(0.43 * s, -0.02 * s), at(0.25 * s, -0.2 * s)], col, 0, 0, true);
}

interface TentSpec {
  L?: number;
  /** Half width at the ground. */
  W?: number;
  H?: number;
  col: Col;
  /** Patch colours sewn on (bandit canvas). */
  patches?: Col[];
  /** Paint the red hand on the right-hand slope. */
  hand?: Col;
  seed?: number;
  /** A blanket thrown over the ridge. */
  drape?: Col[];
  bed?: Col;
}

/** An A-frame tent, opening toward local +z: ridge pole, guys and pegs, flaps tied back. */
function aTent(m: MeshBuilder, s: TentSpec): void {
  const L = s.L ?? 3.4;
  const W = s.W ?? 1.55;
  const H = s.H ?? 1.95;
  const rng = new Rng((s.seed ?? 1) * 7919 + 13);
  const z0 = -L / 2;
  const z1 = L / 2;
  const N = 4;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const a = z0 + (L * i) / N;
      const b = z0 + (L * (i + 1)) / N;
      const c = shade(s.col, (sx < 0 ? 0.8 : 0.96) * (0.88 + rng.next() * 0.2));
      const bx = sx * W * 0.47;
      const by = H * 0.5;
      m.grid(
        [
          [{ p: [sx * W, 0, a], col: shade(c, 0.8) }, { p: [sx * W, 0, b], col: shade(c, 0.8) }],
          [{ p: [bx, by, a], col: c }, { p: [bx, by, b], col: c }],
          [{ p: [0, H, a], col: shade(c, 1.06) }, { p: [0, H, b], col: shade(c, 1.06) }],
        ],
        false,
        true,
      );
    }
  }
  m.poly([[-W, 0, z0], [0, H, z0], [W, 0, z0]], shade(s.col, 0.62), 0, 0, true);
  // the way in: darkness, and the two flaps tied back
  m.poly([[-W * 0.56, 0, z1 - 0.05], [0, H * 0.9, z1 - 0.05], [W * 0.56, 0, z1 - 0.05]], 0x15100d, 0, 0, true);
  for (const sx of [-1, 1]) {
    m.poly([[sx * W, 0, z1], [sx * W * 0.56, 0, z1], [0, H, z1]], shade(s.col, 0.84), 0, 0, true);
    m.poly([[sx * W * 0.56, 0, z1], [sx * W * 0.86, 0, z1 + 0.55], [sx * W * 0.1, H * 0.84, z1 + 0.02]], shade(s.col, 1.02), 0, 0, true);
  }
  // poles, guys, pegs
  trod(m, [0, 0, z1 + 0.02], [0, H + 0.18, z1 + 0.02], 0.04, 0.035, TIMBER);
  trod(m, [0, 0, z0 - 0.02], [0, H + 0.18, z0 - 0.02], 0.04, 0.035, TIMBER);
  trod(m, [0, H + 0.02, z0 - 0.2], [0, H + 0.02, z1 + 0.2], 0.035, 0.035, TIMBER_LT);
  for (const sz of [-1, 1]) {
    rope(m, [[0, H + 0.1, sz * (L / 2 + 0.02)], [0, 0.05, sz * (L / 2 + 1.5)]], 0.014);
    tbox(m, 0, 0.08, sz * (L / 2 + 1.5), 0.05, 0.3, 0.05, TIMBER_LT);
  }
  for (const sx of [-1, 1]) {
    for (const u of [0.08, 0.5, 0.92]) {
      const z = z0 + L * u;
      rope(m, [[sx * W * 0.96, 0.08, z], [sx * (W + 0.42), 0.02, z]], 0.012);
      tbox(m, sx * (W + 0.42), 0.07, z, 0.045, 0.26, 0.045, TIMBER_LT);
    }
  }
  if (s.patches) {
    for (let i = 0; i < 5; i++) {
      const sx = i % 2 ? 1 : -1;
      const u = 0.12 + rng.next() * 0.7;
      const v = 0.12 + rng.next() * 0.62;
      const du = (0.28 + rng.next() * 0.3) / L;
      const dv = 0.12 + rng.next() * 0.1;
      const c = s.patches[i % s.patches.length]!;
      m.poly([onSlope(sx, W, H, L, u, v, 0.02), onSlope(sx, W, H, L, u + du, v + 0.02, 0.02), onSlope(sx, W, H, L, u + du, v + dv, 0.02), onSlope(sx, W, H, L, u - 0.01, v + dv - 0.02, 0.02)], c, 0, 0, true);
    }
  }
  if (s.hand !== undefined) handMark(m, (x, y) => onSlope(1, W, H, L, 0.5 - x / L, 0.46 + y / Math.hypot(W, H), 0.03), 1.25, s.hand);
  if (s.drape) {
    // a blanket over the ridge, stripes running down both slopes
    const n = s.drape.length;
    for (let i = 0; i < n; i++) {
      const u0 = 0.2 + (0.3 * i) / n;
      const u1 = 0.2 + (0.3 * (i + 1)) / n;
      for (const sx of [-1, 1]) m.poly([onSlope(sx, W, H, L, u0, 0.62, 0.025), onSlope(sx, W, H, L, u1, 0.62, 0.025), onSlope(sx, W, H, L, u1, 1, 0.03), onSlope(sx, W, H, L, u0, 1, 0.03)], s.drape[i]!, 0, 0, true);
    }
  }
  if (s.bed !== undefined) bedroll(m, 0.25, z1 - 0.9, 0.08, s.bed, SERAPE[1]!);
}

/** A wall tent: low canvas walls, a pitched fly, the door laced half open and lamplight inside. */
function wallTent(d: Dresser, m: MeshBuilder, col: Col, lit: boolean, seed = 1): void {
  const W = 1.9;
  const L = 4.4;
  const WH = 1.15;
  const H = 2.65;
  const rng = new Rng(seed * 331);
  const z0 = -L / 2;
  const z1 = L / 2;
  const N = 5;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const a = z0 + (L * i) / N;
      const b = z0 + (L * (i + 1)) / N;
      const c = shade(col, (sx < 0 ? 0.8 : 0.95) * (0.9 + rng.next() * 0.18));
      m.grid(
        [
          [{ p: [sx * W, 0, a], col: shade(c, 0.78) }, { p: [sx * W, 0, b], col: shade(c, 0.78) }],
          [{ p: [sx * (W + 0.06), WH, a], col: shade(c, 0.9) }, { p: [sx * (W + 0.06), WH, b], col: shade(c, 0.9) }],
          [{ p: [0, H, a], col: shade(c, 1.05) }, { p: [0, H, b], col: shade(c, 1.05) }],
        ],
        false,
        true,
      );
    }
    // eave poles and their guys
    for (const u of [0, 0.5, 1]) {
      const z = z0 + L * u;
      rope(m, [[sx * (W + 0.06), WH, z], [sx * (W + 1.1), 0.04, z]], 0.012);
      tbox(m, sx * (W + 1.1), 0.08, z, 0.045, 0.28, 0.045, TIMBER_LT);
    }
  }
  // seams down the roof and a weathered hem round the walls
  for (const sx of [-1, 1]) {
    for (let i = 1; i < N; i++) {
      const z = z0 + (L * i) / N;
      beam(m, [sx * (W + 0.075), WH + 0.01, z], [sx * 0.02, H + 0.015, z], 0.05, 0.012, shade(col, 0.66));
    }
    m.box(sx * (W + 0.01), 0.14, 0, 0.03, 0.28, L, shade(col, 0.6), 0);
    m.box(sx * (W + 0.07), WH, 0, 0.05, 0.07, L + 0.1, shade(col, 0.7), 0);
  }
  // the fly: a square of canvas out over the door on two poles
  {
    const fz = z1 + 2.1;
    const c = shade(col, 0.92);
    m.grid(
      [
        [{ p: [-1.5, H - 0.25, z1 + 0.02], col: c }, { p: [0, H + 0.02, z1 + 0.02], col: shade(c, 1.06) }, { p: [1.5, H - 0.25, z1 + 0.02], col: c }],
        [{ p: [-1.6, 2.02, z1 + 1.1], col: shade(c, 0.9) }, { p: [0, 2.12, z1 + 1.1], col: shade(c, 0.96) }, { p: [1.6, 2.02, z1 + 1.1], col: shade(c, 0.9) }],
        [{ p: [-1.65, 2.05, fz], col: shade(c, 0.8) }, { p: [0, 1.94, fz], col: shade(c, 0.86) }, { p: [1.65, 2.05, fz], col: shade(c, 0.8) }],
      ],
      false,
      true,
    );
    for (const sx of [-1, 1]) {
      trod(m, [sx * 1.65, -0.3, fz], [sx * 1.65, 2.2, fz], 0.045, 0.04, TIMBER);
      rope(m, [[sx * 1.65, 2.1, fz], [sx * 2.5, 0.04, fz + 1.0]], 0.012);
      tbox(m, sx * 2.5, 0.08, fz + 1.0, 0.045, 0.28, 0.045, TIMBER_LT);
    }
  }
  const gable = (z: number, c: Col): void => {
    m.poly([[-W, 0, z], [-W - 0.06, WH, z], [0, H, z], [W + 0.06, WH, z], [W, 0, z]], c, 0, 0, true);
  };
  gable(z0, shade(col, 0.62));
  // front: the door is a dark slot with one flap hooked back and light inside
  m.poly([[-W, 0, z1], [-W - 0.06, WH, z1], [0, H, z1], [-0.55, 0, z1]], shade(col, 0.86), 0, 0, true);
  m.poly([[W, 0, z1], [W + 0.06, WH, z1], [0, H, z1], [0.55, 0, z1]], shade(col, 0.82), 0, 0, true);
  m.poly([[-0.55, 0, z1 - 0.04], [0, H * 0.96, z1 - 0.04], [0.55, 0, z1 - 0.04]], lit ? shade(GLOW, 0.55) : 0x15100d, 0, 0, true);
  m.poly([[0.55, 0, z1], [1.25, 0, z1 + 0.35], [0.05, H * 0.82, z1 + 0.02]], shade(col, 1.03), 0, 0, true);
  // poles: uprights at both gables, a ridge, a stub of stove pipe
  for (const z of [z0 - 0.02, z1 + 0.02]) trod(m, [0, 0, z], [0, H + 0.22, z], 0.05, 0.04, TIMBER);
  trod(m, [0, H + 0.03, z0 - 0.25], [0, H + 0.03, z1 + 0.25], 0.04, 0.04, TIMBER_LT);
  m.cyl(-0.9, H * 0.55, H + 0.55, -L * 0.22, 0.09, 0.09, 6, IRON, 0.4);
  m.cyl(-0.9, H + 0.55, H + 0.64, -L * 0.22, 0.15, 0.08, 6, IRON, 0.4);
  for (const sz of [-1, 1]) {
    rope(m, [[0, H + 0.12, sz * (L / 2 + 0.02)], [0, 0.05, sz * (L / 2 + 1.9)]], 0.014);
    tbox(m, 0, 0.08, sz * (L / 2 + 1.9), 0.05, 0.3, 0.05, TIMBER_LT);
  }
  if (lit) d.lamps.push({ pos: m.xf(0, 1.3, z1 - 0.6), color: 0xffa040, radius: 7, flicker: 0.1 });
}

/** A lean-to: two forked posts, a ridge pole, canvas pegged down behind. Open toward local +z. */
function leanTo(m: MeshBuilder, col: Col, seed = 1, w = 3.4): void {
  const rng = new Rng(seed * 577);
  const hw = w / 2;
  const H = 1.85;
  const ZF = 0.9;
  const ZB = -1.5;
  for (const sx of [-1, 1]) {
    trod(m, [sx * hw, -0.3, ZF], [sx * hw, H + 0.25, ZF], 0.06, 0.05, TIMBER);
    trod(m, [sx * hw, H + 0.02, ZF], [sx * (hw + 0.16), H + 0.3, ZF + 0.05], 0.035, 0.025, TIMBER);
    lash(m, sx * hw, H, ZF, 0.075, 0.12);
    // rafters
    trod(m, [sx * hw, H, ZF], [sx * hw, 0.02, ZB], 0.04, 0.035, TIMBER_LT);
  }
  trod(m, [-hw - 0.3, H, ZF], [hw + 0.3, H, ZF], 0.05, 0.045, TIMBER_LT);
  const N = 5;
  for (let i = 0; i < N; i++) {
    const a = -hw + (w * i) / N;
    const b = -hw + (w * (i + 1)) / N;
    const c = shade(col, 0.82 + rng.next() * 0.22);
    m.grid(
      [
        [{ p: [a, 0.02, ZB], col: shade(c, 0.78) }, { p: [b, 0.02, ZB], col: shade(c, 0.78) }],
        [{ p: [a, H * 0.5 - 0.06, (ZF + ZB) / 2], col: c }, { p: [b, H * 0.5 - 0.06, (ZF + ZB) / 2], col: c }],
        [{ p: [a, H + 0.03, ZF + 0.04], col: shade(c, 1.05) }, { p: [b, H + 0.03, ZF + 0.04], col: shade(c, 1.05) }],
      ],
      false,
      true,
    );
  }
  // one side closed with a triangle of canvas, the other open
  m.poly([[-hw, 0, ZB], [-hw, H, ZF], [-hw, 0, ZF]], shade(col, 0.7), 0, 0, true);
  for (const x of [-hw, 0, hw]) tbox(m, x, 0.06, ZB - 0.1, 0.045, 0.24, 0.045, TIMBER_LT);
}

/** A bedroll laid out along local z, pillow roll at the -z end. */
function bedroll(m: MeshBuilder, x: number, z: number, yaw: number, col: Col, band: Col): void {
  groundBed(m, x, 0, z, yaw, col, band, x * 3.3 + z * 1.9);
}

/** A stockman's saddle over a striped blanket, sitting on something at height y (spine along local x). */
function saddle(m: MeshBuilder, x: number, y: number, z: number, yaw: number, stripes: Col[]): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  const n = stripes.length;
  for (let i = 0; i < n; i++) {
    const cx = -0.36 + (0.72 * (i + 0.5)) / n;
    m.box(cx, 0.03, 0, 0.72 / n, 0.05, 0.56, stripes[i]!, 0);
    for (const sz of [-1, 1]) m.box(cx, -0.17, sz * 0.29, 0.72 / n, 0.4, 0.035, shade(stripes[i]!, 0.86), 0);
  }
  m.blob(0, 0.14, 0, 0.3, 0.1, 0.22, 6, 2, LEATHER, 0.25);
  m.push().translate(-0.25, 0.23, 0).rotate(0, 0, 0.35);
  m.box(0, 0, 0, 0.07, 0.2, 0.38, shade(LEATHER, 0.85), 0.25);
  m.pop();
  m.taper(0.22, 0.2, 0, 0.16, 0.2, 0.3, 0.6, 0.5, shade(LEATHER, 0.9), 0.25);
  m.cyl(0.24, 0.3, 0.42, 0, 0.03, 0.035, 5, shade(LEATHER, 0.7), 0.3);
  m.cyl(0.24, 0.42, 0.45, 0, 0.06, 0.06, 6, shade(LEATHER, 1.2), 0.3);
  for (const sz of [-1, 1]) {
    m.box(0, -0.1, sz * 0.32, 0.5, 0.36, 0.03, shade(LEATHER, 0.75), 0.2);
    m.box(0.03, -0.5, sz * 0.33, 0.07, 0.5, 0.025, shade(LEATHER, 0.6), 0.2);
    tbox(m, 0.03, -0.78, sz * 0.33, 0.13, 0.1, 0.05, WOOD.tan);
  }
  m.pop();
}

/** A rail on two trestles with saddles thrown over it (rail along local x). */
function saddleRail(m: MeshBuilder, len: number, saddles: Col[][]): void {
  const y = 1.05;
  for (const sx of [-1, 1]) {
    const x = sx * (len / 2 - 0.25);
    trod(m, [x, -0.2, -0.42], [x, y + 0.12, 0.08], 0.05, 0.045, TIMBER);
    trod(m, [x, -0.2, 0.42], [x, y + 0.12, -0.08], 0.05, 0.045, TIMBER);
    lash(m, x, y - 0.02, 0, 0.09, 0.1);
  }
  m.rod([-len / 2, y, 0], [len / 2, y, 0], 0.075, 0.07, 6, TIMBER_LT, 0);
  saddles.forEach((st, i) => {
    const x = -len / 2 + ((i + 0.5) * len) / saddles.length + (i % 2 ? 0.05 : -0.04);
    const yaw = i % 2 ? 0.06 : -0.05;
    // (art/livery: its horn is at +z and its origin is the rail's middle; a dark outfit's is a darker one)
    const dark = st[0]! === SOOT;
    if (!made(m, 'saddle', x, y, 0, yaw + Math.PI / 2, [1, 1, 1], dark ? [0.6, 0.55, 0.55] : undefined)) saddle(m, x, y + 0.08, 0, yaw, st);
  });
  // a bridle hung off the end
  rope(m, [[len / 2 - 0.08, y, 0.02], [len / 2 - 0.02, y - 0.5, 0.06], [len / 2 - 0.14, y - 0.52, 0.05], [len / 2 - 0.1, y, -0.02]], 0.014, LEATHER);
}

/** Rifles stacked muzzles-up in a cone. */
function rifleStack(m: MeshBuilder, n = 4): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const bx = Math.cos(a) * 0.36;
    const bz = Math.sin(a) * 0.36;
    const tx = -Math.cos(a) * 0.05;
    const tz = -Math.sin(a) * 0.05;
    const mid: V3 = [bx + (tx - bx) * 0.42, 0.52, bz + (tz - bz) * 0.42];
    m.rod([bx, 0, bz], mid, 0.05, 0.035, 4, i % 2 ? 0x6b4428 : 0x5a3620, 0.15);
    m.rod(mid, [tx, 1.26, tz], 0.02, 0.016, 4, IRON, 0.5);
    m.box(mid[0], mid[1] + 0.05, mid[2], 0.05, 0.1, 0.05, BRASS, 0.7);
  }
  lash(m, 0, 1.0, 0, 0.07, 0.05);
}

/** A cook pot hung from a tripod (stand it over a fire). */
function cookTripod(m: MeshBuilder): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    m.rod([Math.cos(a) * 0.95, -0.1, Math.sin(a) * 0.95], [-Math.cos(a) * 0.08, 2.05, -Math.sin(a) * 0.08], 0.035, 0.03, 4, IRON, 0.4);
  }
  lash(m, 0, 1.86, 0, 0.07, 0.08);
  m.rod([0, 1.84, 0], [0, 0.98, 0], 0.012, 0.012, 3, IRON, 0.5);
  if (made(m, 'stew_pot', 0, 0.5, 0, 0)) return; // (art/street)
  m.loft(
    [
      { p: [0, 0.5, 0], rx: 0.2, rz: 0.2, col: 0x1c1a19, gloss: 0.4 },
      { p: [0, 0.62, 0], rx: 0.3, rz: 0.3, col: 0x242120, gloss: 0.4 },
      { p: [0, 0.86, 0], rx: 0.3, rz: 0.3, col: 0x2b2826, gloss: 0.4 },
    ],
    8,
    true,
    false,
  );
  m.cyl(0, 0.82, 0.83, 0, 0.27, 0.27, 8, 0x8a4a22, 0.3);
  m.rod([-0.3, 0.86, 0], [0, 0.99, 0], 0.012, 0.012, 3, IRON, 0.5);
  m.rod([0.3, 0.86, 0], [0, 0.99, 0], 0.012, 0.012, 3, IRON, 0.5);
}

/** A log to sit on, along local x. */
function logSeat(m: MeshBuilder, x: number, z: number, yaw: number, len = 1.9, r = 0.21): void {
  sitLog(m, x, z, yaw, len, r, BARK, CUT);
}

/** A sack of feed or flour, slumped. */
function sack(m: MeshBuilder, x: number, z: number, y = 0, col: Col = 0xb8a57c, s = 1): void {
  tiedSack(m, x, y, z, col, s);
}

function hayBale(m: MeshBuilder, x: number, z: number, y: number, yaw: number): void {
  if (made(m, 'hay_bale', x, y, z, yaw)) return;
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.box(0, 0.26, 0, 1.0, 0.5, 0.55, STRAW, 0);
  m.box(0, 0.53, 0, 0.9, 0.06, 0.48, shade(STRAW, 1.12), 0);
  for (const sx of [-0.28, 0.28]) m.box(sx, 0.26, 0, 0.03, 0.53, 0.58, shade(STRAW, 0.6), 0);
  m.pop();
}

/** A coil of rope lying flat or hung (set `up` to stand it on edge). */
function coil(m: MeshBuilder, x: number, y: number, z: number, r = 0.22, up = false, col: Col = ROPE): void {
  ropeCoil(m, x, y, z, r, up, col);
}

// ====================================================================== wheels and wagons

/** A spoked wagon wheel standing in the local YZ plane (axle along x) at (x, y, z). */
function wheel(m: MeshBuilder, x: number, y: number, z: number, r: number, col: Col = TIMBER): void {
  m.push().translate(x, y, z);
  cartWheel(m, r, col);
  m.pop();
}

/** A freight wagon bed on its running gear (length along local z, tongue toward +z). */
function wagonBed(m: MeshBuilder, seed: number, opts: { wheels?: boolean[]; col?: Col; tongue?: boolean } = {}): void {
  const col = opts.col ?? WOOD.raw;
  const rng = new Rng(seed * 811);
  const on = opts.wheels ?? [true, true, true, true];
  if (on[0]) wheel(m, -0.92, 0.5, 1.25, 0.5);
  if (on[1]) wheel(m, 0.92, 0.5, 1.25, 0.5);
  if (on[2]) wheel(m, -0.92, 0.62, -1.25, 0.62);
  if (on[3]) wheel(m, 0.92, 0.62, -1.25, 0.62);
  m.rod([-0.95, 0.5, 1.25], [0.95, 0.5, 1.25], 0.05, 0.05, 4, IRON, 0.3);
  m.rod([-0.95, 0.62, -1.25], [0.95, 0.62, -1.25], 0.05, 0.05, 4, IRON, 0.3);
  tbox(m, 0, 0.72, 0, 0.16, 0.14, 2.7, TIMBER);
  for (const z of [1.25, -1.25]) tbox(m, 0, 0.84, z, 1.5, 0.14, 0.2, TIMBER);
  // bed: floor planks, two side boards a side, end gates
  for (let i = 0; i < 5; i++) m.box(-0.6 + i * 0.3, 0.96, 0, 0.29, 0.07, 3.5, shade(col, 0.74 + rng.next() * 0.3), 0);
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 2; k++) m.box(sx * 0.76, 1.16 + k * 0.3, 0, 0.06, 0.28, 3.5, shade(col, 0.78 + rng.next() * 0.3), 0);
    for (const z of [-1.5, -0.5, 0.5, 1.5]) tbox(m, sx * 0.81, 1.26, z, 0.05, 0.62, 0.09, shade(TIMBER, 1.1));
  }
  for (const sz of [-1, 1]) m.box(0, 1.3, sz * 1.74, 1.5, 0.58, 0.06, shade(col, 0.72), 0);
  if (opts.tongue ?? true) {
    trod(m, [0, 0.62, 1.7], [0, 0.34, 4.3], 0.055, 0.045, WOOD.grey);
    tbox(m, 0, 0.6, 2.25, 1.3, 0.07, 0.09, WOOD.grey);
  }
}

/** Rosa's chuck wagon: canvas over bows, the chuck box at the tail, a striped fly off the right side. */
function chuckWagon(d: Dresser, m: MeshBuilder): void {
  wagonBed(m, 3, { col: 0x7a5a3c });
  // seat and footboard
  tbox(m, 0, 1.78, 1.55, 1.5, 0.08, 0.46, TIMBER);
  tbox(m, 0, 2.02, 1.34, 1.5, 0.42, 0.06, TIMBER_LT);
  tbox(m, 0, 1.38, 1.95, 1.4, 0.06, 0.4, TIMBER);
  m.rod([0.86, 1.0, 1.0], [0.92, 2.2, 0.82], 0.03, 0.025, 4, IRON, 0.4); // brake
  // bows and the cover over the back two thirds
  const zc = [-1.74, -1.1, -0.45, 0.2, 0.85];
  const rows: { p: V3; col?: Col }[][] = [];
  zc.forEach((z, k) => {
    const row: { p: V3; col?: Col }[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      const flare = k === 0 || k === zc.length - 1 ? 1.06 : 1;
      row.push({ p: [Math.cos(a) * 0.88 * flare, 1.42 + Math.sin(a) * 1.3 * flare, z], col: shade(CANVAS, (0.8 + ((k + i) % 2) * 0.1) * (i < 2 ? 0.85 : 1)) });
    }
    rows.push(row);
    for (let i = 0; i < 6; i++) m.rod(row[i]!.p, row[i + 1]!.p, 0.022, 0.022, 3, TIMBER_LT, 0);
  });
  m.grid(rows, false, true);
  // dark under the cover at both ends
  for (const z of [-1.7, 0.82]) {
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) pts.push([Math.cos((i / 6) * Math.PI) * 0.82, 1.42 + Math.sin((i / 6) * Math.PI) * 1.22, z]);
    m.poly(pts, 0x1a1512, 0, 0, true);
  }
  // the chuck box: a cupboard of drawers at the tail, its lid dropped as the cook's table
  m.push().translate(0, 1.0, -2.02);
  m.box(0, 0.62, 0, 1.5, 1.25, 0.5, 0x6a4a30, 0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      m.box(-0.48 + c * 0.48, 0.2 + r * 0.38, -0.26, 0.42, 0.32, 0.03, shade(0x8a6642, 0.8 + hash1(r * 7 + c * 3) * 0.3), 0);
      m.box(-0.48 + c * 0.48, 0.2 + r * 0.38, -0.285, 0.06, 0.04, 0.03, BRASS, 0.8);
    }
  }
  tbox(m, 0, 0.0, -0.75, 1.5, 0.06, 1.0, shade(PLANK, 0.95));
  trod(m, [0, -0.02, -1.15], [0, -1.0, -1.05], 0.035, 0.03, TIMBER);
  // on the table: the coffee pot, tin plates, a dutch oven
  coffeePot(m, -0.42, 0.03, -0.8, 0);
  plates(m, 0.1, 0.03, -0.95, 4);
  if (!made(m, 'stockpot', 0.46, 0.03, -0.62, 0.5, [1.15, 0.8, 1.15])) {
    m.cyl(0.46, 0.03, 0.2, -0.62, 0.2, 0.2, 8, 0x1c1a19, 0.4);
    m.cyl(0.46, 0.2, 0.24, -0.62, 0.22, 0.22, 8, 0x242120, 0.4);
  }
  m.pop();
  // water barrel lashed to the near side, a skillet and a lantern off the bows
  barrel(m, -1.12, -0.2, 0.95, WOOD.dark);
  tbox(m, -1.12, 0.92, -0.2, 0.7, 0.07, 0.7, TIMBER);
  m.push().translate(-0.94, 1.78, 1.0).rotate(0, -Math.PI / 2, 0);
  hungPan(m, 0, 0, 0);
  m.pop();
  // the fly: striped canvas from the bows out to two poles on the right
  const FX = 3.7;
  const fz0 = -2.1;
  const fz1 = 1.2;
  const stripes = 7;
  for (let i = 0; i < stripes; i++) {
    const a = fz0 + ((fz1 - fz0) * i) / stripes;
    const b = fz0 + ((fz1 - fz0) * (i + 1)) / stripes;
    const c = i % 2 ? shade(SERAPE[0]!, 0.95) : shade(CANVAS_WARM, 0.95);
    m.grid(
      [
        [{ p: [0.7, 2.5, a], col: c }, { p: [0.7, 2.5, b], col: c }],
        [{ p: [(0.7 + FX) / 2, 2.2, a], col: shade(c, 0.92) }, { p: [(0.7 + FX) / 2, 2.2, b], col: shade(c, 0.92) }],
        [{ p: [FX, 2.12, a], col: shade(c, 0.88) }, { p: [FX, 2.12, b], col: shade(c, 0.88) }],
        [{ p: [FX + 0.08, 1.92, a], col: shade(c, 0.74) }, { p: [FX + 0.08, 1.92, b], col: shade(c, 0.74) }],
      ],
      false,
      true,
    );
  }
  for (const z of [fz0 + 0.05, fz1 - 0.05]) {
    trod(m, [FX, -0.3, z], [FX, 2.3, z], 0.05, 0.04, TIMBER);
    rope(m, [[FX, 2.2, z], [FX + 1.3, 0.04, z + (z < 0 ? -0.5 : 0.5)]], 0.014);
    tbox(m, FX + 1.3, 0.08, z + (z < 0 ? -0.5 : 0.5), 0.05, 0.28, 0.05, TIMBER_LT);
  }
  trod(m, [FX, 2.14, fz0], [FX, 2.14, fz1], 0.035, 0.035, TIMBER_LT);
  lantern(d, m, FX - 0.25, 1.8, fz0 + 0.5, true, 9);
  // under the fly: a plank on two barrels, sacks, a crate of tins
  barrel(m, 2.5, -1.3);
  barrel(m, 2.5, 0.3);
  tbox(m, 2.5, 0.97, -0.5, 0.6, 0.06, 2.3, shade(PLANK, 0.9));
  m.box(2.5, 1.06, -1.0, 0.36, 0.12, 0.3, 0x9aa0a4, 0.6);
  m.cyl(2.45, 1.0, 1.26, -0.1, 0.11, 0.09, 6, 0x6a3a22, 0.3);
  m.cyl(2.6, 1.0, 1.18, 0.25, 0.08, 0.07, 6, 0x35523a, 0.7);
  sack(m, 1.5, 0.9, 0, 0xc2b08a);
  sack(m, 1.85, 1.25, 0, 0xb8a57c, 0.9);
  sack(m, 1.6, 1.1, 0.4, 0xc9b890, 0.85);
  crate(m, 3.1, 0.9, 0, 0.62, 0.3);
}

// ====================================================================== towers and corrals

interface TowerSpec {
  H: number;
  base: number;
  top: number;
  wood?: Col;
  roof?: 'canvas' | 'plank' | 'none';
  roofCol?: Col;
  /** Pennant colours (a long swallow-tail off a mast), or none. */
  flag?: Col[];
  lamp?: boolean;
  /** Rags and the gang's mark hung off the rail. */
  hand?: Col;
  seed?: number;
}

/** A lashed-pole look-out: four raking legs, a plank floor, a rail, a ladder up the +z face. */
function tower(d: Dresser, x: number, z: number, yaw: number, s: TowerSpec): void {
  const g = d.ground;
  const gy = g.heightAt(x, z);
  const H = s.H;
  const hb = s.base / 2;
  const ht = s.top / 2;
  const wood = s.wood ?? TIMBER;
  const rng = new Rng((s.seed ?? 1) * 4409);
  const roofY = H + 2.15;
  const legTop = s.roof && s.roof !== 'none' ? roofY : H + 1.05;
  const legAt = (sx: number, sz: number, y: number): V3 => {
    const t = Math.min(1, Math.max(0, y / H));
    return [sx * (hb + (ht - hb) * t), y, sz * (hb + (ht - hb) * t)];
  };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const corners: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [sx, sz] of corners) {
        const [wx, wz] = loc(x, z, yaw, sx * hb, sz * hb);
        const foot = Math.min(0, g.heightAt(wx, wz) - gy) - 0.5;
        m.rod([sx * hb, foot, sz * hb], [sx * ht, legTop + (sx * sz > 0 ? 0.12 : 0), sz * ht], 0.13, 0.085, 5, shade(wood, 0.85 + rng.next() * 0.3), 0);
      }
      // girts, braces and lashings, level by level
      const levels = Math.max(2, Math.round(H / 2.3));
      for (let k = 0; k <= levels; k++) {
        const y = 0.5 + ((H - 0.75) * k) / levels;
        for (let i = 0; i < 4; i++) {
          const a = corners[i]!;
          const b = corners[(i + 1) % 4]!;
          const pa = legAt(a[0], a[1], y);
          const pb = legAt(b[0], b[1], y);
          m.rod(pa, pb, 0.055, 0.05, 4, shade(wood, 1.0 + rng.next() * 0.25), 0);
          lash(m, pa[0], pa[1], pa[2], 0.14, 0.14);
          if (k < levels) {
            const y2 = 0.5 + ((H - 0.75) * (k + 1)) / levels;
            const flip = (k + i) % 2 === 0;
            m.rod(flip ? pa : pb, flip ? legAt(b[0], b[1], y2) : legAt(a[0], a[1], y2), 0.04, 0.035, 4, shade(wood, 0.9), 0);
          }
        }
      }
      // the floor
      const fw = s.top + 0.7;
      const np = Math.round(fw / 0.28);
      for (let i = 0; i < np; i++) {
        const px = -fw / 2 + ((i + 0.5) * fw) / np;
        tbox(m, px, H + 0.04, 0, fw / np - 0.02, 0.07, fw + (i % 3 === 0 ? 0.16 : 0), shade(PLANK, 0.72 + rng.next() * 0.34));
      }
      for (const sz of [-1, 1]) m.rod([-fw / 2 - 0.2, H - 0.06, sz * ht], [fw / 2 + 0.2, H - 0.06, sz * ht], 0.07, 0.06, 5, wood, 0);
      // rail on three sides and half of the front
      const rail = (a: V3, b: V3): void => {
        m.rod([a[0], H + 1.0, a[2]], [b[0], H + 1.0, b[2]], 0.045, 0.04, 4, shade(wood, 1.2), 0);
        m.rod([a[0], H + 0.52, a[2]], [b[0], H + 0.52, b[2]], 0.035, 0.035, 4, shade(wood, 1.05), 0);
      };
      const e = fw / 2 - 0.06;
      rail([-e, 0, -e], [e, 0, -e]);
      rail([-e, 0, -e], [-e, 0, e]);
      rail([e, 0, -e], [e, 0, e]);
      rail([-e, 0, e], [-0.1, 0, e]);
      for (const [px, pz] of [[-e, -e], [e, -e], [-e, e], [e, e], [0, -e], [-e, 0], [e, 0], [-0.1, e]] as [number, number][]) m.rod([px, H, pz], [px, H + 1.08, pz], 0.04, 0.035, 4, wood, 0);
      // roof
      if (s.roof === 'canvas') {
        const rc = s.roofCol ?? CANVAS_WARM;
        const r = ht + 0.75;
        const apex: V3 = [0, roofY + 0.75, 0];
        const cs: V3[] = [
          [-r, roofY - 0.1, -r],
          [r, roofY, -r],
          [r, roofY - 0.14, r],
          [-r, roofY - 0.04, r],
        ];
        for (let i = 0; i < 4; i++) m.poly([cs[i]!, cs[(i + 1) % 4]!, apex], shade(rc, 0.78 + i * 0.07), 0, 0, true);
        m.rod([0, roofY - 0.1, 0], [0, roofY + 0.95, 0], 0.035, 0.03, 4, wood, 0);
      } else if (s.roof === 'plank') {
        const rc = s.roofCol ?? WOOD.grey;
        const r = ht + 0.6;
        for (let i = 0; i < 6; i++) {
          const px = -r + ((i + 0.5) * 2 * r) / 6;
          beam(m, [px, roofY + 0.5, -r], [px, roofY - 0.05, r + 0.3], (2 * r) / 6 - 0.03, 0.05, shade(rc, 0.7 + rng.next() * 0.4));
        }
      }
      // ladder up the front
      const lx = 0.45;
      const zb = hb + 1.25;
      const zt = ht + 0.36;
      for (const sx of [-0.27, 0.27]) m.rod([lx + sx, -0.3, zb], [lx + sx, H + 0.9, zt - 0.04], 0.045, 0.04, 4, shade(wood, 1.1), 0);
      const rungs = Math.round(H / 0.36);
      for (let i = 1; i <= rungs; i++) {
        const t = i / (rungs + 0.5);
        m.rod([lx - 0.3, H * t, zb + (zt - zb) * t], [lx + 0.3, H * t, zb + (zt - zb) * t], 0.028, 0.028, 4, shade(PLANK, 0.8 + (i % 3) * 0.12), 0);
      }
      if (s.lamp) lantern(d, m, -ht + 0.25, s.roof && s.roof !== 'none' ? roofY - 0.45 : H + 1.5, ht - 0.25, true, 13);
      // the mast and its pennant
      if (s.flag) {
        const base = legAt(1, -1, H);
        const top: V3 = [base[0], legTop + 3.2, base[2]];
        m.rod([base[0], legTop - 0.6, base[2]], top, 0.04, 0.025, 4, shade(wood, 1.15), 0);
        const rows: { p: V3; col?: Col }[][] = [[], [], []];
        const FL = 2.6;
        for (let i = 0; i <= 5; i++) {
          const t = i / 5;
          const wav = Math.sin(t * 5.2) * 0.16 * t;
          const drop = t * t * 0.5;
          const half = 0.42 * (1 - t * 0.78);
          s.flag.forEach((c, k) => {
            const v = k / (s.flag!.length - 1) - 0.5;
            rows[k]!.push({ p: [top[0] - t * FL, top[1] - 0.5 - drop - v * 2 * half, top[2] + wav], col: shade(c, 0.85 + 0.25 * Math.cos(t * 6)) });
          });
        }
        m.grid(rows.slice(0, s.flag.length), false, true);
      }
      if (s.hand !== undefined) {
        // The Narrows tower presents its west side to the path. The
        // other two look down their ladders. Leave the climb clear.
        m.push().translate(0, H, 0).rotate(0, s.seed === 21 ? -Math.PI / 2 : 0, 0);
        towerRoll(m, e);
        const px = s.seed === 21 ? 0.65 : -0.52;
        const edge = e + 0.066;
        m.push().translate(px, 0, edge);
        m.poly([[-0.35, 0.08, 0], [0.35, 0.08, 0], [0.34, -1.48, 0.084],
          [0.12, -1.22, 0.074], [-0.08, -1.59, 0.09], [-0.31, -1.28, 0.078]], 0x9e241f, 0, 0, true);
        for (const sx of [-1, 1]) {
          m.rod([sx * 0.29, 0.09, -0.22], [sx * 0.29, 0.08, 0.021], 0.023, 0.023, 4, ROPE);
          m.poly([[sx * 0.34, 0.08, 0.014], [sx * 0.27, -1.17, 0.089], [sx * 0.23, 0.08, 0.016]], 0x701d21, 0, 0, true);
        }
        handMark(m, (hx, hy) => [hx, hy - 0.51, 0.052 - hy * 0.054], 0.52, 0x2b1921);
        m.pop().pop();
      }
    },
    gy,
  );
  // legs, floor and ladder are solid
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as [number, number][]) {
    const [wx, wz] = loc(x, z, yaw, sx * (hb + ht) * 0.5, sz * (hb + ht) * 0.5);
    d.post(wx, gy - 0.3, wz, 0.2 + (hb - ht) * 0.5, H + 0.3);
  }
  d.solid(x, z, yaw, gy, 0, H - 0.05, 0, s.top / 2 + 0.35, 0.1, s.top / 2 + 0.35);
  d.solid(x, z, yaw, gy, 0.45, H / 2, (hb + 1.25 + ht + 0.36) / 2, 0.32, H / 2, 0.12 + (hb + 0.9 - ht) / 2);
}

/** A rope corral: posts in a ring, two strands of rope, a gap for the gate. */
function ropeCorral(d: Dresser, cx: number, cz: number, r: number, n: number, gapAt: number): void {
  const g = d.ground;
  const gy = g.heightAt(cx, cz);
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = gapAt + ((i + 0.5) / n) * Math.PI * 2;
    const px = Math.cos(a) * r * (0.94 + 0.12 * hash1(i * 31 + n));
    const pz = Math.sin(a) * r * (0.94 + 0.12 * hash1(i * 17 + 3));
    pts.push([px, g.heightAt(cx + px, cz + pz) - gy, pz]);
  }
  d.place(
    cx,
    cz,
    0,
    (m) => {
      pts.forEach((p, i) => {
        trod(m, [p[0], p[1] - 0.4, p[2]], [p[0] + 0.03, p[1] + 1.5, p[2] - 0.02], 0.07, 0.055, shade(TIMBER, 0.85 + (i % 3) * 0.12));
        lash(m, p[0], p[1] + 1.2, p[2], 0.085, 0.08);
        lash(m, p[0], p[1] + 0.7, p[2], 0.085, 0.07);
      });
      for (let i = 0; i < n - 1; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        rope(m, sagPts([a[0], a[1] + 1.2, a[2]], [b[0], b[1] + 1.2, b[2]], 0.1, 4), 0.02);
        rope(m, sagPts([a[0], a[1] + 0.7, a[2]], [b[0], b[1] + 0.7, b[2]], 0.08, 4), 0.02);
      }
      // the gate: a rope looped back on its post
      const a = pts[n - 1]!;
      coil(m, a[0] + 0.02, a[1] + 1.05, a[2] + 0.1, 0.2, true);
    },
    gy,
  );
  pts.forEach((p, i) => {
    d.post(cx + p[0], gy + p[1], cz + p[2], 0.1, 1.5);
    if (i < n - 1) {
      const b = pts[i + 1]!;
      const mx = cx + (p[0] + b[0]) / 2;
      const mz = cz + (p[2] + b[2]) / 2;
      d.rails(mx, mz, toward(p[0], p[2], b[0], b[2]), gy + (p[1] + b[1]) / 2, 0, 0.65, 0, 0.05, 0.65, Math.hypot(b[0] - p[0], b[2] - p[2]) / 2, []); // (rope stops no bullet)
    }
  });
}

/** A horse standing easy, nose toward local +z. `graze` 0 = head up, 1 = head down. */
function horse(m: MeshBuilder, coat: Col, mane: Col, graze = 0, blanket?: Col[]): void {
  const dark = shade(coat, 0.72);
  m.blob(0, 1.26, -0.02, 0.34, 0.36, 0.84, 7, 3, coat, 0.12);
  m.blob(0, 1.3, 0.52, 0.31, 0.38, 0.4, 6, 3, coat, 0.12);
  m.blob(0, 1.32, -0.6, 0.35, 0.4, 0.44, 6, 3, shade(coat, 0.95), 0.12);
  const nb: V3 = [0, 1.48, 0.74];
  const ne: V3 = [0, 2.0 - graze * 1.25, 1.24 + graze * 0.32];
  m.rod(nb, ne, 0.22, 0.13, 6, coat, 0.12);
  // the mane along the crest
  m.rod([0, nb[1] + 0.2, nb[2] - 0.12], [0, ne[1] + 0.12, ne[2] - 0.1], 0.05, 0.04, 3, mane, 0);
  // head
  const pitch = 0.75 + graze * 0.55;
  m.push().translate(ne[0], ne[1], ne[2]).rotate(pitch, 0, 0);
  m.taper(0, 0.0, 0.2, 0.2, 0.26, 0.56, 0.9, 1, coat, 0.12);
  m.taper(0, -0.03, 0.56, 0.16, 0.2, 0.24, 0.9, 1, dark, 0.12);
  for (const sx of [-1, 1]) m.taper(sx * 0.075, 0.2, -0.02, 0.06, 0.15, 0.05, 0.3, 0.6, dark, 0);
  m.box(0, 0.14, 0.14, 0.06, 0.03, 0.34, mane, 0);
  m.pop();
  // legs and hooves
  for (const [sx, sz, lean] of [[-1, 0.52, 0.03], [1, 0.56, -0.02], [-1, -0.62, -0.05], [1, -0.58, 0.04]] as [number, number, number][]) {
    m.rod([sx * 0.19, 1.05, sz], [sx * 0.2, 0.52, sz + lean], 0.1, 0.06, 5, coat, 0.12);
    m.rod([sx * 0.2, 0.52, sz + lean], [sx * 0.2, 0.08, sz + lean * 0.5], 0.055, 0.05, 5, dark, 0.1);
    m.cyl(sx * 0.2, 0, 0.1, sz + lean * 0.5, 0.075, 0.06, 5, 0x1c1714, 0.3);
  }
  // tail
  m.rod([0, 1.5, -0.98], [0, 1.2, -1.16], 0.07, 0.07, 4, mane, 0);
  m.rod([0, 1.2, -1.16], [0.03, 0.55, -1.12], 0.07, 0.025, 4, mane, 0);
  if (blanket) {
    const n = blanket.length;
    for (let i = 0; i < n; i++) {
      const z = -0.38 + (0.76 * (i + 0.5)) / n;
      m.box(0, 1.63, z, 0.5, 0.04, 0.76 / n, blanket[i]!, 0);
      for (const sx of [-1, 1]) m.box(sx * 0.33, 1.42, z, 0.04, 0.42, 0.76 / n, shade(blanket[i]!, 0.88), 0);
    }
  }
}

// ====================================================================== Rosa's Camp

function buildRosa(d: Dresser, keep: KeepOut[]): void {
  // The camp sits on a river terrace that runs NE-SW between the bank and a
  // low step up to the flats. F is the fire; (s, t) are metres along the
  // terrace (NE) and across it (toward the step, SE).
  const FX = 337.6;
  const FZ = 290.6;
  const K = Math.SQRT1_2;
  const B = (s: number, t: number): [number, number] => [FX + (s + t) * K, FZ + (t - s) * K];
  const faceFire = (x: number, z: number) => toward(x, z, FX, FZ);
  const P = (x: number, z: number, yaw: number, fn: (m: MeshBuilder, gy: number) => void) => d.place(x, z, yaw, fn);

  // ---- the fire: a ring of stones, the stew pot on its tripod, logs to sit on
  P(FX, FZ, 0.4, (m) => {
    campfire(d, m, 0, 0, 0, 1.5);
    cookTripod(m);
    // a coffee pot keeping warm on a flat stone, tin cups
    m.blob(1.15, 0.06, 0.5, 0.26, 0.08, 0.22, 6, 2, 0x6e5a50, 0);
    coffeePot(m, 1.15, 0.13, 0.5, -0.2);
    cup(m, 1.0, 0.12, 0.82, 0.7, true);
    // a Saltillo rug to sit on, and the chopping block with the axe left in it
    for (let i = 0; i < 7; i++) m.box(-1.7 + i * 0.26, 0.025, 1.75, 0.26, 0.03, 1.5, SERAPE[[0, 1, 0, 2, 0, 1, 0][i]!]!, 0);
    m.cyl(-2.6, 0, 0.5, -0.5, 0.3, 0.27, 7, BARK, 0);
    m.cyl(-2.6, 0.5, 0.52, -0.5, 0.26, 0.26, 7, CUT, 0);
    m.rod([-2.62, 0.5, -0.5], [-2.2, 1.12, -0.42], 0.025, 0.022, 4, TIMBER_LT, 0);
    m.box(-2.6, 0.58, -0.5, 0.05, 0.16, 0.2, 0x8a8f94, 0.7);
    // split wood stacked to hand
    for (let i = 0; i < 7; i++) m.rod([-1.9 + (i % 4) * 0.19, 0.09 + Math.floor(i / 4) * 0.17, -1.5], [-1.85 + (i % 4) * 0.19, 0.09 + Math.floor(i / 4) * 0.17, -0.75], 0.085, 0.08, 5, i % 2 ? BARK : CUT, 0);
  });
  {
    const [x1, z1] = B(2.5, 0.4);
    const [x2, z2] = B(0.7, 2.5);
    const [x3, z3] = B(-0.6, -2.6);
    P(x1, z1, faceFire(x1, z1), (m) => logSeat(m, 0, 0, 0, 2.1));
    P(x2, z2, faceFire(x2, z2), (m) => logSeat(m, 0, 0, 0, 1.8, 0.19));
    P(x3, z3, faceFire(x3, z3), (m) => logSeat(m, 0, 0, 0, 1.6, 0.2));
    for (const [x, z] of [[x1, z1], [x2, z2], [x3, z3]] as [number, number][]) d.solid(x, z, faceFire(x, z), d.ground.heightAt(x, z), 0, 0.18, 0, 0.9, 0.18, 0.2);
  }
  d.post(FX, d.ground.heightAt(FX, FZ), FZ, 0.75, 0.5);

  // ---- Rosa's own tent at the head of the camp, lamp lit
  {
    const [x, z] = B(7.6, 1.0);
    const yaw = faceFire(x, z);
    P(x, z, yaw, (m) => {
      wallTent(d, m, CANVAS_WARM, true, 2);
      // her trunk, a saddle blanket airing on the guy, spurs' worth of clutter
      m.box(1.2, 0.24, 2.7, 0.9, 0.46, 0.5, 0x5a3324, 0.15);
      m.box(1.2, 0.49, 2.7, 0.94, 0.06, 0.54, 0x4a2a1e, 0.15);
      for (const sx of [-0.3, 0.3]) m.box(1.2 + sx, 0.26, 2.7, 0.06, 0.5, 0.52, BRASS, 0.7);
      bedroll(m, -1.0, 3.3, 0.5, SERAPE[2]!, SERAPE[1]!);
    });
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 1.2, 0, 1.9, 1.2, 2.2);
    keep.push({ x, z, r: 4 });
  }

  // ---- the hands' tents round the fire
  const tents: [number, number, Col, number, Col[] | undefined, Col][] = [
    [5.2, -4.4, CANVAS, 11, [SERAPE[0]!, SERAPE[1]!, SERAPE[0]!, SERAPE[2]!], SERAPE[3]!],
    [3.6, 6.2, 0xc8b894, 12, undefined, SERAPE[0]!],
  ];
  for (const [s, t, col, seed, drape, bed] of tents) {
    const [x, z] = B(s, t);
    const yaw = faceFire(x, z);
    P(x, z, yaw, (m) => aTent(m, { col, seed, drape, bed }));
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.8, 0, 1.2, 0.8, 1.7);
    keep.push({ x, z, r: 3 });
  }
  {
    const [x, z] = B(-1.6, 6.9);
    const yaw = faceFire(x, z);
    P(x, z, yaw, (m) => {
      leanTo(m, 0xbfae88, 5, 3.8);
      bedroll(m, -0.9, -0.1, Math.PI, SERAPE[3]!, SERAPE[1]!);
      bedroll(m, 0.2, -0.15, Math.PI + 0.1, 0x7a6a52, SERAPE[0]!);
      saddle(m, 1.25, 0.34, -0.3, 0.6, [SERAPE[0]!, SERAPE[4]!, SERAPE[2]!, SERAPE[4]!, SERAPE[0]!]);
      tbox(m, 1.25, 0.14, -0.3, 0.6, 0.28, 0.5, TIMBER);
    });
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.7, -0.5, 1.9, 0.7, 0.9);
    keep.push({ x, z, r: 3 });
  }

  // ---- the chuck wagon, its fly toward the fire
  {
    const [x, z] = B(-9.4, 5.6);
    const yaw = Math.PI * 0.75; // along the terrace, tongue up-river, fly on the fire side
    P(x, z, yaw, (m) => chuckWagon(d, m));
    const gy = d.ground.heightAt(x, z);
    d.solid(x, z, yaw, gy, 0, 1.4, -0.1, 1.0, 1.4, 2.5);
    d.solid(x, z, yaw, gy, 2.5, 0.5, -0.5, 0.4, 0.5, 1.3);
    for (const lz of [-2.05, 1.15]) {
      const [px, pz] = loc(x, z, yaw, 3.7, lz);
      d.post(px, gy, pz, 0.07, 2.2);
    }
    keep.push({ x, z, r: 4.5 });
  }

  // ---- Rosa's trade: reatas coiled on a rack, a plank of goods (she stands just west of it)
  {
    const [x, z] = [335.3, 295.4];
    const yaw = toward(x, z, 330, 293.4);
    P(x, z, yaw, (m) => {
      for (const sx of [-1, 1]) {
        trod(m, [sx * 1.2, -0.3, 0], [sx * 1.2, 2.05, 0], 0.06, 0.05, TIMBER);
        lash(m, sx * 1.2, 1.85, 0, 0.08, 0.1);
        lash(m, sx * 1.2, 1.15, 0, 0.08, 0.1);
      }
      trod(m, [-1.4, 1.85, 0], [1.4, 1.85, 0], 0.045, 0.04, TIMBER_LT);
      trod(m, [-1.3, 1.15, 0], [1.3, 1.15, 0], 0.04, 0.04, TIMBER_LT);
      const cols: Col[] = [ROPE, 0xb89a68, 0x7a5a3a, 0xc2ab7a, 0x8a6a48];
      for (let i = 0; i < 5; i++) coil(m, -0.92 + i * 0.46, 1.6 - (i % 2) * 0.03, 0.06, 0.2, true, cols[i]!);
      for (let i = 0; i < 3; i++) coil(m, -0.6 + i * 0.6, 0.9, 0.06, 0.19, true, cols[(i + 2) % 5]!);
      // a bench of goods in front: spurs box, a folded blanket, a quirt
      tbox(m, 0, 0.5, 0.75, 2.2, 0.06, 0.55, shade(PLANK, 0.92));
      for (const sx of [-0.95, 0.95]) crate(m, sx, 0.75, 0, 0.46, 0.1);
      for (let i = 0; i < 4; i++) foldedBlanket(m, -0.6, 0.53 + i * 0.053, 0.75, 0.5, 0.4, [0, 1, 0, 2, 0, 1, 0].map((k) => SERAPE[(k + i) % SERAPE.length]!), i);
      spurBox(m, 0.2, 0.53, 0.72);
      coil(m, 0.78, 0.55, 0.78, 0.17, false, 0xb89a68);
    });
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.9, 0.3, 1.35, 0.9, 0.6);
    keep.push({ x, z, r: 2.2 });
  }

  // ---- saddles on a rail by the hitching post, and the rifles stacked by the fire
  {
    const [x, z] = B(-15.5, -0.5);
    const yaw = Math.PI * 0.25;
    P(x, z, yaw, (m) =>
      saddleRail(m, 3.6, [
        [SERAPE[0]!, SERAPE[1]!, SERAPE[0]!, SERAPE[3]!, SERAPE[0]!],
        [SERAPE[2]!, SERAPE[4]!, SERAPE[2]!],
        [SERAPE[3]!, SERAPE[1]!, SERAPE[4]!, SERAPE[1]!, SERAPE[3]!],
      ]),
    );
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.6, 0, 1.8, 0.6, 0.35);
    keep.push({ x, z, r: 2.4 });
    const [rx, rz] = B(2.6, -2.6);
    P(rx, rz, 0.3, (m) => rifleStack(m, 4));
    d.post(rx, d.ground.heightAt(rx, rz), rz, 0.4, 1.2);
  }

  // ---- washing on a line along the bank, the river behind it
  {
    const a = B(-2.6, -5.6);
    const b = B(2.4, -6.0);
    const yaw = toward(a[0], a[1], b[0], b[1]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ga = d.ground.heightAt(a[0], a[1]);
    const gb = d.ground.heightAt(b[0], b[1]) - ga;
    P(a[0], a[1], yaw, (m) => {
      trod(m, [0, -0.4, 0], [0.05, 2.25, -0.08], 0.055, 0.045, TIMBER);
      trod(m, [0, gb - 0.4, len], [-0.04, gb + 2.3, len + 0.08], 0.055, 0.045, TIMBER);
      // (ours: rope and cloth, which nobody bumps into)
      soft(m, () => m.rod([0.05, 2.2, -0.08], [0.5, 0.0, -1.1], 0.012, 0.012, 3, ROPE, 0));
      soft(m, () => m.rod([-0.04, gb + 2.25, len + 0.08], [-0.4, gb, len + 1.1], 0.012, 0.012, 3, ROPE, 0));
      const line = sagPts([0.04, 2.15, 0], [-0.03, gb + 2.2, len], 0.28, 12);
      for (let i = 1; i < line.length; i++) soft(m, () => rope(m, [line[i - 1]!, line[i]!], 0.014));
      const at = (t: number): V3 => {
        const f = t * 12;
        const i = Math.min(11, Math.floor(f));
        const u = f - i;
        const p = line[i]!;
        const q = line[i + 1]!;
        return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
      };
      // each piece hangs from the line and swings a little out of plane
      const hang = (t0: number, t1: number, drop: number, col: Col, sway: number, shape: 'sheet' | 'shirt' | 'johns'): void => soft(m, () => {
        const p = at(t0);
        const q = at(t1);
        const sw = sway * 0.22;
        if (shape === 'sheet') {
          m.poly([p, q, [q[0] + sw, q[1] - drop, q[2]], [p[0] + sw, p[1] - drop * 0.96, p[2]]], col, 0, 0, true);
        } else if (shape === 'shirt') {
          const w = q[2] - p[2];
          m.poly([p, q, [q[0] + sw, q[1] - drop, q[2] - w * 0.12], [p[0] + sw, p[1] - drop, p[2] + w * 0.12]], col, 0, 0, true);
          m.poly([p, [p[0] + sw * 0.6, p[1] - drop * 0.62, p[2] - w * 0.3], [p[0] + sw * 0.4, p[1] - drop * 0.35, p[2] + w * 0.05]], shade(col, 0.9), 0, 0, true);
          m.poly([q, [q[0] + sw * 0.6, q[1] - drop * 0.62, q[2] + w * 0.3], [q[0] + sw * 0.4, q[1] - drop * 0.35, q[2] - w * 0.05]], shade(col, 0.9), 0, 0, true);
        } else {
          const w = q[2] - p[2];
          const mid = p[2] + w / 2;
          m.poly([p, q, [q[0] + sw * 0.5, q[1] - drop * 0.45, q[2]], [p[0] + sw * 0.5, p[1] - drop * 0.45, p[2]]], col, 0, 0, true);
          m.poly([[p[0] + sw * 0.5, p[1] - drop * 0.45, p[2]], [p[0] + sw * 0.5, p[1] - drop * 0.45, mid - 0.03], [p[0] + sw, p[1] - drop, mid - 0.1], [p[0] + sw, p[1] - drop, p[2] + 0.03]], shade(col, 0.92), 0, 0, true);
          m.poly([[q[0] + sw * 0.5, q[1] - drop * 0.45, mid + 0.03], [q[0] + sw * 0.5, q[1] - drop * 0.45, q[2]], [q[0] + sw, q[1] - drop, q[2] - 0.03], [q[0] + sw, q[1] - drop, mid + 0.1]], shade(col, 0.92), 0, 0, true);
        }
      });
      hang(0.05, 0.2, 0.85, 0xe8e0cc, 0.6, 'shirt');
      hang(0.23, 0.33, 1.15, 0xa8322a, -0.4, 'johns');
      hang(0.37, 0.58, 1.25, SERAPE[1]!, 0.8, 'sheet');
      hang(0.415, 0.435, 1.26, SERAPE[0]!, 0.8, 'sheet');
      hang(0.5, 0.53, 1.26, SERAPE[2]!, 0.8, 'sheet');
      hang(0.62, 0.74, 0.8, 0x3a4a7a, -0.7, 'shirt');
      hang(0.78, 0.94, 1.05, 0xd8ccb4, 0.3, 'sheet');
      // the wash tub and board under it
      m.cyl(0.9, 0, 0.42, len * 0.5, 0.42, 0.48, 9, 0x8a8f94, 0.6);
      m.cyl(0.9, 0.36, 0.38, len * 0.5, 0.44, 0.44, 9, 0x4f6a78, 0.9);
      tbox(m, 0.75, 0.5, len * 0.5 + 0.2, 0.34, 0.6, 0.04, PLANK);
    });
    d.post(a[0], ga, a[1], 0.08, 2.2);
    d.post(b[0], ga + gb, b[1], 0.08, 2.2);
  }

  // ---- the look-out, watching the Tin Hand's fire up the bank
  {
    const [x, z] = B(11.6, 5.4);
    tower(d, x, z, toward(x, z, FX, FZ) + 0.2, { H: 5.4, base: 3.0, top: 2.0, roof: 'canvas', roofCol: SERAPE[0]!, flag: [SERAPE[0]!, SERAPE[1]!, SERAPE[0]!], lamp: true, seed: 3 });
    keep.push({ x, z, r: 3.4 });
  }

  // ---- the remuda on the upper flat: a rope corral, three horses, hay and water
  {
    const cx = 356.5;
    const cz = 290.5;
    ropeCorral(d, cx, cz, 4.2, 9, 2.6);
    const hs: [number, number, number, Col, Col, number, Col[] | undefined][] = [
      [-1.3, -0.9, 0.7, 0x6a3f26, 0x1c1512, 0, [SERAPE[0]!, SERAPE[1]!, SERAPE[0]!]],
      [1.4, 0.6, -2.2, 0xb9a58a, 0xe8dcc0, 1, undefined],
      [0.1, 2.3, 2.6, 0x2c2420, 0x15100d, 0.15, undefined],
    ];
    for (const [hx, hz, yaw, coat, mane, graze, blanket] of hs) {
      d.place(cx + hx, cz + hz, yaw, (m) => horse(m, coat, mane, graze, blanket));
      d.solid(cx + hx, cz + hz, yaw, d.ground.heightAt(cx + hx, cz + hz), 0, 0.9, 0.1, 0.4, 0.9, 1.2);
    }
    d.place(cx, cz, 0, (m) => {
      hayBale(m, 2.3, -1.9, 0, 0.5);
      hayBale(m, 2.9, -1.1, 0, -0.3);
      hayBale(m, 2.5, -1.5, 0.5, 0.2);
      m.blob(1.6, 0.06, 1.5, 0.7, 0.1, 0.5, 6, 2, STRAW, 0);
      m.push().translate(-2.6, 0, 1.6);
      trough(m, 0, 0, 1.0);
      m.pop();
    });
    d.solid(cx - 2.6, cz + 1.6, 1.0, d.ground.heightAt(cx - 2.6, cz + 1.6), 0, 0.3, 0, 1.1, 0.3, 0.4);
    keep.push({ x: cx, z: cz, r: 5.4 });
  }

  // ---- three snubbing posts on the flat downstream: where Rosa teaches the loop
  for (const [x, z, h] of [[325.2, 305.8, 1.7], [329.6, 308.4, 1.5], [322.4, 309.6, 1.9]] as [number, number, number][]) {
    P(x, z, hash1(x * 7) * 6, (m) => {
      m.rod([0, -0.6, 0], [0.04, h, 0.02], 0.17, 0.14, 7, BARK, 0);
      m.cyl(0.04, h - 0.01, h + 0.02, 0.02, 0.13, 0.13, 7, CUT, 0);
      m.cyl(0.02, h * 0.62, h * 0.62 + 0.14, 0.01, 0.165, 0.165, 7, CUT, 0); // rope-burned bright
    });
    d.post(x, d.ground.heightAt(x, z), z, 0.18, h);
  }
  P(325.9, 306.3, 0, (m) => coil(m, 0, 0.03, 0, 0.3, false, 0xb89a68));

  // ---- a lamp on a pole where the path comes up from the footbridge
  P(324.4, 299.2, 2.2, (m) => lanternPole(d, m, 2.7, true, 11));
  d.post(324.4, d.ground.heightAt(324.4, 299.2), 299.2, 0.08, 2.6);

  // ---- odds and ends that make it lived in
  {
    const [x, z] = B(8.5, -3.2); // crates of trade goods by Rosa's tent
    P(x, z, 0.9, (m) => {
      crate(m, 0, 0, 0, 0.8, 0.1);
      crate(m, 0.85, 0.2, 0, 0.7, -0.2, WOOD.raw);
      crate(m, 0.3, 0.1, 0.8, 0.6, 0.5);
      sack(m, -0.7, 0.5);
      barrel(m, 0.2, 1.1);
    });
    d.solid(x, z, 0.9, d.ground.heightAt(x, z), 0.3, 0.6, 0.3, 0.9, 0.6, 0.8);
  }
  keep.push({ x: FX, z: FZ, r: 5.5 });
  keep.push({ x: 330, z: 293.4, r: 4.5 });
  keep.push({ x: 352.6, z: 288.4, r: 3.2 });
  // grass and weeds left standing round the things nobody walks through
  const rng = new Rng(1871);
  for (const [gx, gz, r, n] of [[343.7, 285.9, 3.3, 14], [338.2, 283.8, 2.6, 9], [344.5, 292.4, 2.6, 9], [341.3, 296.8, 2.8, 9], [334.9, 301.2, 3.4, 12], [349.6, 286.2, 2.4, 8], [356.5, 290.5, 4.9, 16], [326.3, 301.2, 2.2, 6], [333.4, 286.6, 2.6, 8]] as [number, number, number, number][]) {
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2;
      const x = gx + Math.cos(a) * r * (0.9 + rng.next() * 0.25);
      const z = gz + Math.sin(a) * r * (0.9 + rng.next() * 0.25);
      if (Math.hypot(x - 330, z - 293.4) < 4.6) continue;
      d.put(rng.chance(0.6) ? 'grass_b' : rng.chance(0.5) ? 'grass_a' : 'sage_b', x, d.ground.heightAt(x, z), z, a, 0.7 + rng.next() * 0.6, 0.85 + rng.next() * 0.3);
    }
  }
}

// ====================================================================== the Tin Hand's kit

const DARK_CANVAS: Col = 0x3f3733;
const SOOT: Col = 0x2a2422;
const BLOOD: Col = 0xa3221c;
const TIN: Col = 0xa9aeb2;
const PATCHES: Col[] = [0x6a2a22, 0x6a5a3a, 0x24262c, 0x7a6a52];
const BONE: Col = 0xd8ccb0;

export function registerCampKinds(d: Dresser): void {
  d.kind('cc_pale', m => hewn(m));
  d.kind('cc_stake', m => {
    m.push().rotate(0.95, 0, 0);
    hewn(m, true);
    m.pop();
  });
}

/** The gang's mark in hammered tin (in the local XY plane, facing +z). */
function tinHand(m: MeshBuilder, x: number, y: number, z: number, s: number, col: Col = TIN): void {
  m.push().translate(x, y, z).scale(s);
  m.box(0, -0.2, 0, 0.54, 0.46, 0.04, col, 0.7);
  m.box(0, -0.52, 0, 0.3, 0.2, 0.04, shade(col, 0.85), 0.7);
  const tops = [0.34, 0.46, 0.5, 0.38];
  for (let i = 0; i < 4; i++) m.box(-0.215 + i * 0.143, 0.02 + tops[i]! / 2, 0, 0.11, tops[i]!, 0.04, shade(col, 0.92 + (i % 2) * 0.12), 0.7);
  m.push().translate(0.3, -0.26, 0).rotate(0, 0, -0.8);
  m.box(0, 0.14, 0, 0.12, 0.34, 0.04, col, 0.7);
  m.pop();
  for (const [nx, ny] of [[-0.18, -0.36], [0.18, -0.36], [0, -0.05]] as [number, number][]) m.box(nx, ny, 0.025, 0.04, 0.04, 0.02, IRON, 0.4);
  m.pop();
}

/** The mark nailed to a board of three planks (hang it or stand it). */
function handBoard(m: MeshBuilder, x: number, y: number, z: number, s = 1, gate = false): void {
  m.push().translate(x, y, z).scale(s);
  for (let i = 0; i < 3; i++) m.box(-0.36 + i * 0.36, 0, 0, 0.35, 1.4 + (i === 1 ? 0.12 : 0), 0.05, shade(SOOT, 0.9 + i * 0.25), 0);
  tbox(m, 0, 0.45, -0.035, 1.1, 0.09, 0.04, TIMBER);
  tbox(m, 0, -0.45, -0.035, 1.1, 0.09, 0.04, TIMBER);
  tinHand(m, 0, 0.08, 0.05, 1.0);
  if (gate) {
    // Painted on the inside between the cross battens. The thumb points
    // to the same side as on the tin face as you approach from the fire.
    handMark(m, (u, v) => [-u, 0.035 + v, -0.028], 0.68, 0xc02e22);
  }
  m.pop();
}

/** A skull (on a pike, a post or the ground). */
function skull(m: MeshBuilder, x: number, y: number, z: number, yaw = 0): void {
  if (made(m, 'skull', x, y, z, yaw)) return; // (art/mission)
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.12, 0, 0.11, 0.12, 0.13, 6, 3, BONE, 0.1);
  m.box(0, 0.02, 0.06, 0.13, 0.08, 0.1, shade(BONE, 0.9), 0.1);
  for (const sx of [-1, 1]) m.box(sx * 0.045, 0.11, 0.115, 0.045, 0.045, 0.03, 0x15100d, 0);
  m.pop();
}

/** A pike driven in the ground with a skull and a red rag. */
function pike(m: MeshBuilder, h = 2.5, lean = 0.06): void {
  trod(m, [0, -0.4, 0], [lean, h, lean * 0.4], 0.045, 0.03, TIMBER);
  skull(m, lean, h - 0.05, lean * 0.4, 0.3);
  m.poly([[lean, h - 0.25, lean * 0.4], [lean - 0.02, h - 0.6, lean * 0.4 + 0.02], [lean - 0.5, h - 0.95, 0.1], [lean - 0.36, h - 0.5, 0.06]], BLOOD, 0, 0, true);
}

/** A tall banner pole: a yard, a long cloth and the hand on it. */
function banner(m: MeshBuilder, h: number, field: Col, mark: Col, seed = 1): void {
  const rng = new Rng(seed * 2221);
  trod(m, [0, -0.6, 0], [0.05, h, 0], 0.08, 0.05, shade(TIMBER, 0.85));
  trod(m, [-0.62, h - 0.3, 0.02], [0.62, h - 0.34, 0.02], 0.035, 0.03, TIMBER_LT);
  lash(m, 0.04, h - 0.32, 0, 0.085, 0.1);
  const top = h - 0.36;
  const len = 2.5 + rng.next() * 0.5;
  const w = 0.55;
  // hangs unevenly, bellied by the wind, ragged at the foot
  const rows: { p: V3; col?: Col }[][] = [];
  for (let k = 0; k <= 3; k++) {
    const y = top - (len * k) / 3;
    const bow = Math.sin((k / 3) * 2.6) * 0.14;
    rows.push([
      { p: [-w, y + (k === 3 ? rng.next() * 0.35 : 0), 0.05 + bow], col: shade(field, 0.78 + 0.1 * k) },
      { p: [0, y - (k === 3 ? 0.3 : 0), 0.05 + bow * 1.3], col: shade(field, 0.9 + 0.06 * k) },
      { p: [w, y + (k === 3 ? rng.next() * 0.3 : 0), 0.05 + bow], col: shade(field, 0.74 + 0.1 * k) },
    ]);
  }
  m.grid(rows, false, true);
  const hz = 0.05 + Math.sin(0.42 * 2.6) * 0.17;
  handMark(m, (x, y) => [x, top - len * 0.42 + y, hz + 0.035], 0.85, mark);
  handMark(m, (x, y) => [-x, top - len * 0.42 + y, hz - 0.07], 0.85, mark);
}

/** Bottles: standing, fallen. */
function bottles(m: MeshBuilder, x: number, z: number, n: number, seed = 1, y = 0): void {
  const rng = new Rng(seed * 733);
  for (let i = 0; i < n; i++) {
    const bx = x + rng.range(-0.35, 0.35);
    const bz = z + rng.range(-0.35, 0.35);
    const c = rng.pick([0x35523a, 0x6a3a22, 0x3a5a66, 0x7a6a3a]);
    const over = rng.chance(0.3);
    if (over) rng.next(); // (keeps what follows where it was)
    bottle(m, bx, y, bz, c, bx * 3.1 + bz * 7.7 + i, over);
  }
}

/** A crate of dynamite: red sticks in sawdust when open, the lid slid off. */
function dynamiteCrate(m: MeshBuilder, x: number, z: number, y = 0, yaw = 0, open = true, low = false): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  crate(m, 0, 0, 0, 0.62, 0, low ? 0x422e2b : 0x8a6a3a);
  m.box(0, 0.36, 0.316, 0.5, 0.16, 0.012, 0xb53a2a, 0);
  if (open) {
    m.box(0, 0.6, 0, 0.54, 0.04, 0.54, low ? 0x66432d : 0xc2a368, 0);
    for (let i = 0; i < 5; i++) m.rod([-0.2 + i * 0.1, 0.65, -0.2], [-0.2 + i * 0.1, 0.65, 0.16], 0.04, 0.04, 5, i % 2 ? 0xb5302a : 0x9a2822, 0.2);
    m.rod([0.1, 0.72, -0.1], [0.24, 0.7, 0.2], 0.04, 0.04, 5, 0xb5302a, 0.2);
    m.box(0.33, 0.66, -0.5, 0.6, 0.04, 0.5, low ? 0x493129 : shade(0x8a6a3a, 0.85), 0);
  }
  m.pop();
}

/** A powder keg with a red band (`onSide` = a yaw to lay it down along). */
function keg(m: MeshBuilder, x: number, z: number, y = 0, onSide = 0): void {
  m.push().translate(x, y, z);
  if (onSide) m.rotate(0, onSide, 0).translate(0, 0.25, 0).rotate(Math.PI / 2, 0, 0).translate(0, -0.28, 0);
  powderKeg(m, x * 5 + z);
  m.pop();
}

/** An express company strongbox, banded in iron. */
function strongbox(m: MeshBuilder, x: number, z: number, y = 0, yaw = 0, open = false): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.box(0, 0.2, 0, 0.74, 0.4, 0.46, 0x2f4a3a, 0.3);
  for (const sx of [-0.25, 0.25]) m.box(sx, 0.2, 0, 0.06, 0.42, 0.48, IRON, 0.5);
  m.box(0, 0.24, 0.235, 0.12, 0.14, 0.02, BRASS, 0.8);
  if (open) {
    m.push().translate(0, 0.4, -0.23).rotate(-1.9, 0, 0);
    m.box(0, 0.03, 0.23, 0.74, 0.07, 0.46, 0x2f4a3a, 0.3);
    m.pop();
    m.box(0, 0.38, 0, 0.66, 0.02, 0.38, 0x15100d, 0);
  } else {
    m.taper(0, 0.45, 0, 0.74, 0.1, 0.46, 0.94, 0.8, 0x355342, 0.3);
    for (const sx of [-0.25, 0.25]) m.box(sx, 0.46, 0, 0.06, 0.1, 0.44, IRON, 0.5);
  }
  m.pop();
}

/** A railroad pay safe, blown: the door hangs off, scorched round the lock. */
function safe(m: MeshBuilder, x: number, z: number, yaw = 0, tip = 0): void {
  m.push().translate(x, 0, z).rotate(0, yaw, tip);
  m.box(0, 0.6, 0, 0.9, 1.1, 0.8, 0x353a40, 0.5);
  m.box(0, 0.6, 0.39, 0.72, 0.9, 0.03, 0x15100d, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 0.36, 0.03, sz * 0.3, 0.14, 0.08, 0.14, IRON, 0.4);
  m.box(0, 1.16, 0, 0.94, 0.05, 0.84, 0x2a2e33, 0.5);
  m.box(0, 0.6, 0.405, 0.9, 0.04, 0.01, BRASS, 0.7);
  m.push().translate(-0.42, 0.6, 0.42).rotate(0, -2.0, 0.06);
  m.box(0.37, 0, 0, 0.74, 0.92, 0.07, 0x3d4349, 0.5);
  m.box(0.37, 0, 0.04, 0.6, 0.78, 0.02, 0x2a2e33, 0.5);
  m.cyl(0.42, -0.04, 0.04, 0.06, 0.09, 0.09, 8, BRASS, 0.8);
  m.box(0.6, 0.1, 0.06, 0.05, 0.26, 0.04, BRASS, 0.8);
  m.box(0.45, -0.12, 0.05, 0.3, 0.3, 0.012, 0x15100d, 0);
  m.pop();
  m.pop();
}

function moneySack(m: MeshBuilder, x: number, z: number, y = 0, s = 1): void {
  m.blob(x, y + 0.17 * s, z, 0.2 * s, 0.19 * s, 0.18 * s, 6, 2, 0xb5a67c, 0);
  m.cyl(x, y + 0.32 * s, y + 0.44 * s, z, 0.05 * s, 0.1 * s, 5, 0xa39468, 0);
  m.cyl(x, y + 0.3 * s, y + 0.33 * s, z, 0.065 * s, 0.065 * s, 5, 0x4f6b54, 0);
}

/** A crate stencilled for the railroad: a pale band and a red corner. */
function rrCrate(m: MeshBuilder, x: number, z: number, y = 0, s = 0.8, yaw = 0, stamp?: Dresser): void {
  crate(m, x, z, y, s, yaw, 0x5f6e58);
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  for (let i = 0; i < 4; i++) {
    m.push().rotate(0, i * Math.PI / 2, 0);
    m.box(0, s * 0.55, s / 2 + 0.012, s * 0.7, s * 0.22, 0.01, stamp ? 0x9c805b : 0xd8ccb4, 0);
    if (stamp) {
      const p = m.xf(0, s * 0.55, s / 2 + 0.02);
      const face = m.matrix().elements;
      stamp.packs.pin('st-rail', p.x, p.y, p.z, Math.atan2(face[8], face[10]), s * 0.62);
    }
    m.pop();
  }
  m.box(s * 0.28, s * 0.84, s / 2 + 0.014, s * 0.2, s * 0.14, 0.01, 0xb53a2a, 0);
  m.pop();
}

/** What the Tin Hand took off the train, heaped: strongboxes, the pay safe, sacks, silver. */
function lootPile(m: MeshBuilder, seed = 1, withSafe = true): void {
  const rng = new Rng(seed * 1213);
  rrCrate(m, -1.0, -0.3, 0, 0.85, 0.2);
  rrCrate(m, -0.1, -0.7, 0, 0.75, -0.15);
  rrCrate(m, -0.75, -0.45, 0.85, 0.62, 0.5);
  strongbox(m, 0.55, 0.1, 0, 0.4, false);
  strongbox(m, 0.5, 0.05, 0.5, -0.2, true);
  strongbox(m, -0.2, 0.75, 0, 1.3, false);
  if (withSafe) safe(m, 1.75, -0.4, -0.5, 0.0);
  for (let i = 0; i < 5; i++) moneySack(m, -1.2 + rng.next() * 1.6, 0.9 + rng.next() * 0.7, 0, 0.85 + rng.next() * 0.3);
  moneySack(m, -0.1, -0.7, 0.75, 1);
  for (let i = 0; i < 6; i++) m.taper(0.9 + (i % 3) * 0.2, 0.05 + Math.floor(i / 3) * 0.085, 0.95, 0.17, 0.08, 0.36, 0.8, 0.9, 0xc9d0d6, 0.9);
  m.taper(1.4, 0.05, 1.4, 0.17, 0.08, 0.36, 0.8, 0.9, 0xc9d0d6, 0.9);
  m.box(0.3, 0.02, 1.7, 1.3, 0.025, 0.9, 0x5a2a24, 0);
  for (let i = 0; i < 12; i++) m.cyl(-0.2 + rng.next() * 1.0, 0.035, 0.05, 1.4 + rng.next() * 0.6, 0.035, 0.035, 5, i % 3 ? 0xc9d0d6 : BRASS, 0.9);
  bottles(m, -1.5, 1.0, 3, seed + 3);
}

/** A stage wagon run off and stripped: two wheels gone, the box down on its side, mail and a trunk spilled. */
function robbedWagon(m: MeshBuilder): void {
  m.push().translate(0.92, 0, 0).rotate(-0.04, 0, 0.3).translate(-0.92, 0, 0);
  wagonBed(m, 9, { wheels: [false, true, false, true], col: 0x5a4a3a });
  for (const sx of [-1, 1]) {
    m.box(sx * 0.8, 1.3, 0, 0.03, 0.5, 2.6, 0x2f4a3a, 0.2);
    m.box(sx * 0.82, 1.3, 0, 0.02, 0.07, 2.6, BRASS, 0.6);
  }
  tbox(m, 0.1, 1.76, 1.5, 1.5, 0.08, 0.46, TIMBER);
  m.box(0.83, 1.35, -0.6, 0.012, 0.09, 0.09, 0x15100d, 0);
  m.box(0.83, 1.22, 0.4, 0.012, 0.07, 0.08, 0x15100d, 0);
  m.pop();
  // the wheels they pulled, one flat, one leant on the box
  m.push().translate(-2.3, 0.09, 1.1).rotate(0, 0.3, Math.PI / 2);
  wheel(m, 0, 0, 0, 0.5);
  m.pop();
  m.push().translate(-1.25, 0.56, -1.7).rotate(0, 0.25, 0.33);
  wheel(m, 0, 0, 0, 0.62);
  m.pop();
  // the spill
  strongbox(m, -1.8, -0.4, 0, 0.7, true);
  sack(m, -1.5, 0.6, 0, 0xa39a84);
  sack(m, -2.2, 0.1, 0, 0x9a917c, 0.9);
  m.box(-1.2, 0.2, 2.3, 0.9, 0.4, 0.5, 0x5a3324, 0.15);
  m.push().translate(-1.2, 0.4, 2.05).rotate(-1.2, 0, 0);
  m.box(0, 0.03, 0.25, 0.9, 0.06, 0.5, 0x4a2a1e, 0.15);
  m.pop();
  for (const [x, z, c] of [[-0.6, 2.8, 0xd8ccb4], [-1.7, 2.9, 0x3a4a7a], [-0.9, 3.3, 0xa8322a]] as [number, number, number][]) m.box(x, 0.02, z, 0.6, 0.02, 0.4, c, 0);
  for (let i = 0; i < 6; i++) m.box(-2.6 + hash1(i * 13) * 2.2, 0.012, -1.2 + hash1(i * 7 + 2) * 1.6, 0.2, 0.01, 0.13, 0xe8e0cc, 0);
}

/** A moonshine still: a copper pot sat in a stone firebox, its cap and arm, the worm in a barrel, jugs. */
function still(d: Dresser, m: MeshBuilder): void {
  // the firebox: two rough courses with the gaps broken, open toward the yard, black inside
  const FIRE = Math.PI / 2;
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < 9; i++) {
      const a = ((i + c * 0.5) / 9) * Math.PI * 2;
      const door = Math.abs(Math.atan2(Math.sin(a - FIRE), Math.cos(a - FIRE)));
      if (door < 0.5) continue;
      const k = hash1(i * 7 + c * 31);
      m.push().translate(Math.cos(a) * 0.63, 0.12 + c * 0.25, Math.sin(a) * 0.63).rotate(0, Math.PI / 2 - a + (k - 0.5) * 0.2, 0);
      m.box(0, 0, 0, 0.4 + k * 0.08, 0.25, 0.27 + k * 0.06, shade([0x7a655a, 0x645248, 0x857064][Math.floor(k * 3)]!, 0.86 + hash1(i * 13 + c) * 0.3), 0);
      m.pop();
    }
  m.box(0, 0.45, 0.63, 0.62, 0.12, 0.26, 0x6b584e, 0); // the lintel over its mouth
  m.cyl(0, 0.0, 0.34, 0, 0.5, 0.5, 9, 0x1c1614, 0);
  m.blob(0, 0.08, 0.46, 0.2, 0.09, 0.16, 6, 2, [3.2, 0.9, 0.2], 0);
  for (const [x, a] of [[-0.12, 0.3], [0.1, -0.4], [0.02, 0.1]] as const) m.rod([x, 0.06, 0.4], [x + a * 0.6, 0.05, 1.05], 0.045, 0.04, 5, 0x3a2a22, 0);
  // the pot: hammered copper, brown with years of smoke, bright only where the cap is lifted off
  const SMOKE = 0x3c2a24;
  const OLD = 0x754434;
  const RED = 0x8c5238;
  m.loft(
    [
      { p: [0, 0.36, 0], rx: 0.52, rz: 0.52, col: SMOKE, gloss: 0.1 },
      { p: [0, 0.52, 0], rx: 0.57, rz: 0.57, col: SMOKE, gloss: 0.15 },
      { p: [0, 0.82, 0], rx: 0.58, rz: 0.58, col: OLD, gloss: 0.4 },
      { p: [0, 1.0, 0], rx: 0.53, rz: 0.53, col: RED, gloss: 0.45 },
      { p: [0, 1.12, 0], rx: 0.4, rz: 0.4, col: OLD, gloss: 0.45 },
      { p: [0, 1.2, 0], rx: 0.21, rz: 0.21, col: RED, gloss: 0.5 },
      { p: [0, 1.34, 0], rx: 0.19, rz: 0.19, col: OLD, gloss: 0.5 },
    ],
    14,
  );
  // two riveted bands and a seam down the side; paste in the joint of the cap, green where it wept
  for (const [y, r] of [[0.8, 0.594], [0.985, 0.548]] as const) m.cyl(0, y, y + 0.045, 0, r, r, 14, 0x5c382c, 0.4);
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * Math.PI * 2;
    m.box(Math.cos(a) * 0.588, 0.822, Math.sin(a) * 0.588, 0.026, 0.026, 0.026, 0xa8714a, 0.5);
  }
  m.cyl(0, 1.3, 1.37, 0, 0.225, 0.215, 12, 0x8e8468, 0);
  m.loft(
    [
      { p: [0, 1.36, 0], rx: 0.2, rz: 0.2, col: OLD, gloss: 0.5 },
      { p: [0, 1.46, 0], rx: 0.31, rz: 0.31, col: RED, gloss: 0.5 },
      { p: [0, 1.6, 0], rx: 0.32, rz: 0.32, col: RED, gloss: 0.5 },
      { p: [0, 1.72, 0], rx: 0.2, rz: 0.2, col: OLD, gloss: 0.5 },
      { p: [0, 1.78, 0], rx: 0.09, rz: 0.09, col: OLD, gloss: 0.5 },
    ],
    12,
  );
  for (const [x, y, z, s] of [[0.2, 1.17, 0.16, 0.1], [-0.33, 1.1, 0.28, 0.12], [0.45, 0.9, 0.32, 0.08]] as const) m.blob(x, y, z, s, s * 0.6, s * 0.5, 5, 2, 0x5f7a66, 0.1);
  // the arm over to the worm's barrel, the worm going down in it, and the spout with its jug
  m.rod([0.02, 1.72, 0], [0.86, 1.86, 0.05], 0.075, 0.05, 7, RED, 0.5);
  m.rod([0.86, 1.86, 0.05], [1.36, 1.12, 0.07], 0.05, 0.036, 7, OLD, 0.5);
  barrel(m, 1.55, 0.15, 0, WOOD.dark);
  let was: [number, number, number] = [1.36, 1.12, 0.07];
  for (let i = 1; i <= 10; i++) {
    const a = 2.8 + i * 0.63;
    const now: [number, number, number] = [1.55 + Math.cos(a) * 0.2, 1.1 - i * 0.018, 0.15 + Math.sin(a) * 0.2];
    m.rod(was, now, 0.026, 0.026, 5, OLD, 0.5);
    was = now;
  }
  m.rod([1.75, 0.36, 0.45], [1.93, 0.31, 0.72], 0.025, 0.025, 5, RED, 0.5);
  for (const [x, z] of [[1.97, 0.8], [2.4, 0.6], [1.2, 1.1], [2.5, 1.2]] as [number, number][]) {
    m.cyl(x, 0, 0.21, z, 0.13, 0.135, 9, 0x9c8c70, 0.35);
    m.cyl(x, 0.21, 0.27, z, 0.135, 0.06, 9, 0x6a4a30, 0.4);
    m.cyl(x, 0.27, 0.33, z, 0.04, 0.048, 7, 0x6a4a30, 0.4);
  }
  sack(m, -1.2, 0.5, 0, 0x9a8a6c);
  sack(m, -1.4, -0.2, 0, 0x8f8060, 0.9);
  d.lamps.push({ pos: m.xf(0, 0.5, 0.7), color: 0xff6a20, radius: 6, flicker: 0.3 });
}

/** A prisoner cage of timber and iron bar, padlocked, somebody's hat still in it. */
function cage(d: Dresser, x: number, z: number, yaw: number): void {
  const S = 1.0;
  const H = 2.1;
  d.place(x, z, yaw, (m) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) tbox(m, sx * S, H / 2, sz * S, 0.16, H + 0.1, 0.16, TIMBER);
      tbox(m, sx * S, 0.1, 0, 0.14, 0.14, 2 * S, TIMBER);
      tbox(m, sx * S, H, 0, 0.14, 0.14, 2 * S + 0.3, TIMBER);
      tbox(m, 0, 0.1, sx * S, 2 * S, 0.14, 0.14, TIMBER);
      tbox(m, 0, H, sx * S, 2 * S + 0.3, 0.14, 0.14, TIMBER);
    }
    for (let i = 0; i < 6; i++) tbox(m, -S + 0.17 + i * 0.333, 0.15, 0, 0.32, 0.05, 2 * S - 0.1, shade(PLANK, 0.6 + hash1(i * 9) * 0.3));
    for (let i = 0; i < 5; i++) tbox(m, -0.8 + i * 0.4, H + 0.08, 0, 0.3, 0.05, 2 * S + 0.2, shade(PLANK, 0.55 + hash1(i * 5 + 1) * 0.3));
    for (let i = 1; i < 8; i++) {
      const t = -S + (i * 2 * S) / 8;
      m.rod([t, 0.15, -S], [t, H, -S], 0.022, 0.022, 4, IRON, 0.5);
      m.rod([-S, 0.15, t], [-S, H, t], 0.022, 0.022, 4, IRON, 0.5);
      m.rod([S, 0.15, t], [S, H, t], 0.022, 0.022, 4, IRON, 0.5);
      m.rod([t, 0.15, S], [t, H, S], 0.022, 0.022, 4, IRON, 0.5);
    }
    for (const y of [0.75, 1.45]) {
      m.box(0, y, -S, 2 * S, 0.05, 0.03, IRON, 0.5);
      m.box(0, y, S, 2 * S, 0.05, 0.03, IRON, 0.5);
      m.box(-S, y, 0, 0.03, 0.05, 2 * S, IRON, 0.5);
      m.box(S, y, 0, 0.03, 0.05, 2 * S, IRON, 0.5);
    }
    m.box(0.55, 1.1, S + 0.05, 0.14, 0.18, 0.08, BRASS, 0.8);
    m.blob(-0.3, 0.22, -0.3, 0.6, 0.08, 0.5, 6, 2, STRAW, 0);
    m.box(-0.35, 0.3, -0.4, 0.8, 0.05, 0.6, 0x4a4a5a, 0);
    m.cyl(0.5, 0.18, 0.25, 0.4, 0.13, 0.1, 6, 0x9aa0a4, 0.7);
    m.cyl(0.35, 0.33, 0.35, -0.5, 0.24, 0.24, 8, 0x8a7a5a, 0);
    m.cyl(0.35, 0.35, 0.47, -0.5, 0.12, 0.1, 8, 0x8a7a5a, 0);
    rope(m, [[S - 0.05, 1.2, -S + 0.05], [0.7, 0.6, -0.7], [0.45, 0.2, -0.2]], 0.02, IRON, 3);
  });
  d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, H / 2, 0, S + 0.08, H / 2 + 0.1, S + 0.08);
}

/**
 * A palisade of sharpened logs along an arc (angles in radians, x = cos, z = sin,
 * so -PI/2 is north), with a gap at each gate angle. Logs are instanced; the
 * wall is solid in straight runs. Stakes bristle outside it.
 */
function palisadeArc(d: Dresser, cx: number, cz: number, r: number, a0: number, a1: number, gates: number[], seed = 1, stakes = true): void {
  const g = d.ground;
  const rng = new Rng(seed * 9173);
  const gateHalf = 2.25 / r;
  const stepA = 0.4 / r;
  const blocked = (a: number) => gates.some((ga) => Math.abs(a - ga) < gateHalf);
  let run: [number, number][] = [];
  const flush = (): void => {
    if (run.length < 2) {
      run = [];
      return;
    }
    bankRun(d, run, seed);
    // solid in chords of about two metres, with two lashing rails on the inside
    const per = 5;
    for (let i = 0; i < run.length - 1; i += per) {
      const a = run[i]!;
      const b = run[Math.min(run.length - 1, i + per)]!;
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const gy = g.heightAt(mx, mz);
      d.solid(mx, mz, yaw, gy, 0, 1.6, 0, len / 2 + 0.15, 1.7, 0.24);
      const inx = ((cx - mx) / r) * 0.22;
      const inz = ((cz - mz) / r) * 0.22;
      const shore = (i / per) % 3 === 1;
      d.place(
        mx,
        mz,
        0,
        (m) => {
          const pa: V3 = [a[0] - mx + inx, 0, a[1] - mz + inz];
          const pb: V3 = [b[0] - mx + inx, 0, b[1] - mz + inz];
          trod(m, [pa[0], 1.0, pa[2]], [pb[0], 1.05, pb[2]], 0.06, 0.055, shade(TIMBER, 1.1));
          trod(m, [pa[0], 2.3, pa[2]], [pb[0], 2.25, pb[2]], 0.055, 0.05, shade(TIMBER, 1.0));
          lash(m, pa[0], 1.02, pa[2], 0.1, 0.12);
          lash(m, pa[0], 2.28, pa[2], 0.1, 0.12);
          if (shore) trod(m, [inx * 2, 2.1, inz * 2], [inx * 9, -0.2, inz * 9], 0.07, 0.06, TIMBER);
          // a lantern on an iron hook outside the wall, every few chords: the wall is found by its lights at dusk
          if ((i / per) % 4 === 2) {
            const ox = -inx * 2.3;
            const oz = -inz * 2.3;
            m.box(ox * 0.75, 2.62, oz * 0.75, Math.abs(ox) * 0.6 + 0.04, 0.035, Math.abs(oz) * 0.6 + 0.04, IRON, 0.4);
            lantern(d, m, ox, 2.56, oz, true, 9);
          }
        },
        gy,
      );
    }
    run = [];
  };
  for (let a = a0; a <= a1 + 1e-6; a += stepA) {
    if (blocked(a)) {
      flush();
      continue;
    }
    const rr = r + rng.range(-0.07, 0.07);
    const x = cx + Math.cos(a) * rr;
    const z = cz + Math.sin(a) * rr;
    const y = g.heightAt(x, z);
    const broken = rng.chance(0.06);
    d.put('cc_pale', x, y, z, rng.next() * 6.28, 0.9 + rng.next() * 0.3, 0.7 + rng.next() * 0.5, broken ? 0.62 : 0.92 + rng.next() * 0.22, rng.range(-0.035, 0.035));
    run.push([x, z]);
    if (stakes && rng.chance(0.3)) {
      const sr = rr + 1.3 + rng.next() * 0.5;
      const sx = cx + Math.cos(a) * sr;
      const sz = cz + Math.sin(a) * sr;
      d.put('cc_stake', sx, g.heightAt(sx, sz), sz, Math.atan2(Math.cos(a), Math.sin(a)) + rng.range(-0.25, 0.25), 0.9 + rng.next() * 0.3, 0.8 + rng.next() * 0.4);
    }
  }
  flush();
}

/** The gate in a palisade at angle `a`: two great posts, a beam with the mark hung on it, leaves swung in. */
function campGate(d: Dresser, cx: number, cz: number, r: number, a: number, { lit = true, leftOverhang = 0.9 } = {}): void {
  const x = cx + Math.cos(a) * r;
  const z = cz + Math.sin(a) * r;
  const yaw = Math.atan2(Math.cos(a), Math.sin(a)); // local +z looks out of the camp
  const gy = d.ground.heightAt(x, z);
  const HW = 2.05;
  const swing = (sx: number) => sx * (1.25 + (sx > 0 ? 0.25 : 0));
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (const sx of [-1, 1]) {
        m.cyl(sx * HW, -0.8, 4.7, 0, 0.3, 0.24, 7, shade(BARK, sx < 0 ? 0.9 : 1.1), 0);
        m.cyl(sx * HW, 4.7, 5.25, 0, 0.24, 0.03, 7, CUT, 0);
        lash(m, sx * HW, 4.12, 0, 0.3, 0.3);
        // red cloth down the outside face of each post
        m.poly([[sx * HW - 0.32, 3.9, 0.3], [sx * HW + 0.32, 3.9, 0.3], [sx * HW + 0.3, 1.5, 0.34], [sx * HW, 1.15, 0.36], [sx * HW - 0.28, 1.6, 0.34]], shade(BLOOD, sx < 0 ? 0.85 : 1), 0, 0, true);
        handMark(m, (hx, hy) => [sx * HW + hx, 2.9 + hy, 0.38], 0.6, SOOT);
        skull(m, sx * (HW + 0.02), 3.98, 0.34, 0);
      }
      m.rod([-HW - leftOverhang, 4.2, 0], [HW + 0.9, 4.28, 0], 0.17, 0.15, 6, BARK, 0);
      for (const sx of [-0.4, 0.4]) m.rod([sx, 4.15, 0.06], [sx, 3.72, 0.1], 0.015, 0.015, 3, IRON, 0.5);
      handBoard(m, 0, 3.1, 0.12, 0.95, true);
      // the leaves: lashed poles, swung in and left open
      for (const sx of [-1, 1]) {
        m.push().translate(sx * (HW - 0.28), 0, -0.1).rotate(0, swing(sx), 0);
        for (let i = 0; i < 6; i++) {
          const px = -sx * (0.15 + i * 0.3);
          m.cyl(px, 0.08, 2.75 + (i % 2) * 0.2, 0, 0.075, 0.06, 5, shade(BARK, 0.85 + (i % 3) * 0.15), 0);
          m.cyl(px, 2.75 + (i % 2) * 0.2, 3.05 + (i % 2) * 0.2, 0, 0.06, 0.01, 5, CUT, 0);
        }
        for (const y of [0.6, 2.2]) trod(m, [-sx * 0.05, y, 0.07], [-sx * 1.8, y, 0.07], 0.045, 0.045, TIMBER_LT);
        trod(m, [-sx * 0.1, 0.6, 0.09], [-sx * 1.75, 2.2, 0.09], 0.04, 0.04, TIMBER_LT);
        m.pop();
      }
      if (lit) {
        m.rod([HW, 3.3, 0.2], [HW + 0.1, 3.45, 0.85], 0.03, 0.03, 4, IRON, 0.4);
        lantern(d, m, HW + 0.1, 3.1, 0.82, true, 11);
      }
    },
    gy,
  );
  for (const sx of [-1, 1]) {
    const [px, pz] = loc(x, z, yaw, sx * HW, 0);
    d.post(px, gy, pz, 0.3, 4.6);
    // the open leaf: a thin wall along where it stands
    const la = swing(sx);
    const [lx, lz] = loc(x, z, yaw, sx * (HW - 0.28) - sx * 0.9 * Math.cos(la), -0.1 + sx * 0.9 * Math.sin(la));
    d.solid(lx, lz, yaw + la, gy, 0, 1.4, 0, 0.95, 1.4, 0.1);
  }
}

/** A dark patched tent, solid, opening toward (tx, tz). */
function tinTent(d: Dresser, keep: KeepOut[], x: number, z: number, tx: number, tz: number, seed: number, hand = true): void {
  const yaw = toward(x, z, tx, tz);
  d.place(x, z, yaw, (m) => {
    aTent(m, { col: seed % 2 ? DARK_CANVAS : 0x4a403a, patches: PATCHES, hand: hand ? BLOOD : undefined, seed, bed: seed % 2 ? 0x4a4a5a : 0x5a3a2a });
    bottles(m, 1.9, 1.5, 3, seed);
  });
  d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 0.8, 0, 1.2, 0.8, 1.7);
  keep.push({ x, z, r: 3 });
}

/** The fire the gang stands round: stones, a spit with a haunch on it, logs, empties. */
function tinFire(d: Dresser, x: number, z: number, seed: number, site?: string): void {
  d.place(x, z, seed * 0.7, (m) => {
    campfire(d, m, 0, 0, 0, 1.45);
    for (const sx of [-1, 1]) {
      m.rod([sx * 1.05, -0.2, 0.1], [sx * 1.05, 1.2, 0], 0.04, 0.035, 4, IRON, 0.3);
      m.rod([sx * 1.05, 1.1, 0], [sx * 1.12, 1.28, 0.08], 0.03, 0.02, 4, IRON, 0.3);
    }
    m.rod([-1.3, 1.12, 0], [1.3, 1.12, 0], 0.02, 0.02, 4, IRON, 0.4);
    const roast = () => {
      m.blob(0, 1.1, 0, 0.36, 0.17, 0.2, 6, 2, 0x6a3222, 0.3);
      m.rod([0.3, 1.1, 0], [0.62, 1.16, 0], 0.05, 0.03, 5, BONE, 0.1);
    };
    if (site) d.retire.record(site, m, roast);
    else roast();
    logSeat(m, 0.3, 2.2, 0.1, 2.0, 0.2);
    logSeat(m, -2.2, -0.2, 1.5, 1.7, 0.19);
    bottles(m, 1.2, 2.0, 4, seed);
    bottles(m, -1.9, 1.1, 3, seed + 1);
  });
  d.post(x, d.ground.heightAt(x, z), z, 0.75, 0.5);
}

/** A weapons rack: rifles stood in a rail. */
function gunRack(m: MeshBuilder): void {
  for (const sx of [-1, 1]) m.box(sx * 0.9, 0.6, 0, 0.1, 1.3, 0.3, SOOT, 0);
  tbox(m, 0, 1.1, 0, 1.9, 0.08, 0.2, TIMBER);
  tbox(m, 0, 0.12, 0, 1.9, 0.1, 0.34, TIMBER);
  for (let i = 0; i < 5; i++) {
    const x = -0.7 + i * 0.35;
    m.rod([x, 0.17, 0.02], [x, 0.7, 0.06], 0.045, 0.035, 4, i % 2 ? 0x6b4428 : 0x5a3620, 0.15);
    m.rod([x, 0.7, 0.06], [x, 1.45, 0.1], 0.02, 0.016, 4, IRON, 0.5);
  }
}

/** A small outlying picket: fire, a lean-to, a banner, a pike. No walls: not a base. `held`: its banner and its pike are there only so long (game/data/town-stages.ts). */
function tinPicket(d: Dresser, keep: KeepOut[], x: number, z: number, faceX: number, faceZ: number, seed: number, held?: StandKey): void {
  tinFire(d, x, z, seed);
  const a = Math.atan2(z - faceZ, x - faceX); // behind the fire, away from what they watch
  const lx = x + Math.cos(a) * 6.4;
  const lz = z + Math.sin(a) * 6.4;
  const yaw = toward(lx, lz, x, z);
  d.place(lx, lz, yaw, (m) => {
    leanTo(m, seed % 2 ? DARK_CANVAS : 0x4a403a, seed, 3.2);
    bedroll(m, -0.6, -0.1, Math.PI, 0x4a4a5a, 0x6a2a22);
    bedroll(m, 0.5, -0.2, Math.PI - 0.1, 0x5a3a2a, 0x24262c);
    crate(m, 2.2, 0.2, 0, 0.7, 0.3, 0x5f6e58);
    keg(m, 2.3, -0.7);
    bottles(m, 1.6, 0.9, 4, seed + 5);
  });
  d.solid(lx, lz, yaw, d.ground.heightAt(lx, lz), 0, 0.7, -0.5, 1.7, 0.7, 0.9);
  const px = x + Math.cos(a + 1.9) * 5.6;
  const pz = z + Math.sin(a + 1.9) * 5.6;
  const kx = x + Math.cos(a - 2.0) * 5.8;
  const kz = z + Math.sin(a - 2.0) * 5.8;
  const marks = (): void => {
    d.place(px, pz, toward(px, pz, faceX, faceZ), (m) => banner(m, 4.6, SOOT, BLOOD, seed));
    d.post(px, d.ground.heightAt(px, pz), pz, 0.1, 4);
    d.place(kx, kz, seed, (m) => pike(m, 2.4, 0.1));
  };
  if (held) d.staged(held, marks);
  else marks();
  keep.push({ x, z, r: 4 }, { x: lx, z: lz, r: 3 });
}

/** A stack of the railroad's goods, lifted: crates, kegs, a barrel. */
function plunder(d: Dresser, x: number, z: number, yaw: number, seed: number): void {
  d.place(x, z, yaw, (m) => {
    rrCrate(m, 0.1, 0, 0, 0.8, 0, d);
    rrCrate(m, 0.91, 0.02, 0, 0.8, 0, d);
    crate(m, -0.71, 0.01, 0, 0.8, 0.01);
    freightChest(m);
    for (const side of [-1, 1]) {
      const p = m.xf(-0.055, 1.25, 0.04 + side * 0.454);
      d.packs.pin('st-ammo', p.x, p.y, p.z, yaw + (side < 0 ? Math.PI : 0), 0.31);
    }
    barrel(m, 0.93, 0.73, 0, WOOD.dark);
    keg(m, -0.13, 0.74);
    keg(m, -0.77, 0.75, 0, 1.56);
    bottles(m, 0.3, 0.77, 3, seed);
  });
  d.solid(x, z, yaw, d.ground.heightAt(x, z), 0.1, 0.7, 0.3, 1.25, 0.7, 0.75);
}

// ====================================================================== Tin Camp: The Narrows

/** The toll gate under the east trestle: a horseshoe of logs, the tall tower, a cage. */
function buildNarrows(d: Dresser, keep: KeepOut[]): void {
  const { x: CX, z: CZ, r: R, gate: N } = CAMP_YARDS.east;
  palisadeArc(d, CX, CZ, R, N - 1.95, N + 1.95, [N], 11);
  scree(d, 413, 175.35, -0.32, 11);
  woodpile(d, 377.78, 192.99, -1.79);
  campGate(d, CX, CZ, R, N);
  yardPaths(d, CAMP_YARDS.east);
  tinFire(d, CX, CZ, 1, 'tin_camp_east');
  // the tower inside the wall, west of the gate, its ladder toward the fire
  tower(d, 385.6, 188.4, toward(385.6, 188.4, CX, CZ), { H: 7.2, base: 3.2, top: 2.1, wood: 0x3f2e24, roof: 'plank', roofCol: 0x4a403a, lamp: true, hand: BLOOD, seed: 21 });
  // tents: two for the hands, the boss's with the banner by it
  tinTent(d, keep, 382.4, 197.4, CX, CZ, 31);
  tinTent(d, keep, 401.8, 198.2, CX, CZ, 32);
  {
    const x = 392.6;
    const z = 205.6;
    const yaw = toward(x, z, CX, CZ);
    d.place(x, z, yaw, (m) => wallTent(d, m, 0x453c37, true, 7));
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 1.2, 0, 1.9, 1.2, 2.2);
    d.place(388.6, 203.4, yaw, (m) => d.retire.record('tin_camp_east', m, () => banner(m, 6.2, BLOOD, SOOT, 4)));
    d.post(388.6, d.ground.heightAt(388.6, 203.4), 203.4, 0.1, 5);
  }
  // the cage, and a post with shackles beside it
  cage(d, 384.2, 204.6, 0.5);
  d.place(386.9, 207.2, 0, (m) => {
    m.rod([0, -0.5, 0], [0.03, 2.3, 0], 0.11, 0.09, 6, BARK, 0);
    m.cyl(0.02, 1.7, 1.78, 0, 0.13, 0.13, 6, IRON, 0.5);
    rope(m, [[0.12, 1.72, 0], [0.3, 1.1, 0.1], [0.22, 0.4, 0.2]], 0.02, IRON, 3);
  });
  d.post(386.9, 18, 207.2, 0.12, 2.2);
  // loot by the boss's tent, plunder stacked inside the gate, the guns racked
  d.place(397.8, 204.4, -0.5, (m) => lootPile(m, 3, false));
  d.solid(397.8, 204.4, -0.5, 18, -0.3, 0.6, -0.2, 1.3, 0.6, 0.9);
  plunder(d, 397.2, 185.4, 0.3, 5);
  d.place(387.6, 184.6, 0.9, (m) => {
    dynamiteCrate(m, 0, 0, 0, 0.2, true, true);
    dynamiteCrate(m, 0.8, 0.3, 0, -0.3, false, true);
    keg(m, -0.7, 0.4);
  });
  d.solid(387.6, 184.6, 0.9, 18, 0.2, 0.35, 0.1, 0.8, 0.35, 0.5);
  d.place(403.4, 193.2, toward(403.4, 193.2, CX, CZ), (m) => gunRack(m));
  d.solid(403.4, 193.2, toward(403.4, 193.2, CX, CZ), 18, 0, 0.7, 0, 1.0, 0.7, 0.25);
  // a rail for their saddles by the saddlebag
  d.place(402.4, 186.8, 1.0, (m) => saddleRail(m, 2.6, [[SOOT, BLOOD, SOOT], [0x4a403a, 0x6a5a3a, 0x4a403a]]));
  d.solid(402.4, 186.8, 1.0, 18, 0, 0.6, 0, 1.3, 0.6, 0.35);
  // outside: pikes either side of the way in, a banner over the wall
  for (const [x, z, s] of [[388.4, 178.9, 1], [395.8, 178.4, 2], [386.2, 180.4, 3]] as [number, number, number][]) d.place(x, z, s * 2.1, (m) => pike(m, 2.3 + s * 0.15, 0.08 * (s - 2)));
  d.place(397.6, 183.4, 0, (m) => d.retire.record('tin_camp_east', m, () => banner(m, 7.0, SOOT, BLOOD, 2)));
  d.post(397.6, 18, 183.4, 0.1, 5);
  keep.push({ x: CX, z: CZ, r: 15.5 }, { x: CX, z: 180, r: 4 });
}

// ====================================================================== Tin Camp: Widow's Bend

/** The loot camp on the bend: what came off the train, a robbed stage, a still. */
function buildWidowsBend(d: Dresser, keep: KeepOut[]): void {
  const { x: CX, z: CZ, r: R, gate: GATE } = CAMP_YARDS.basin; // north-east, toward the Needle and the footbridge
  palisadeArc(d, CX, CZ, R, -2.75, 0.3, [GATE], 12);
  woodpile(d, 260.48, 256.86, -2.85);
  yardPaths(d, CAMP_YARDS.basin);
  // Cut the beam off just beyond its lashing. The camera swings over
  // this post as the player climbs the bank outside the gate.
  campGate(d, CX, CZ, R, GATE, { leftOverhang: 0.34 });
  // The torn standard is visible from the cook fire as well as the approach.
  d.place(271, 261, 2.5, m => d.retire.record('tin_camp_basin', m, () => banner(m, 6.2, SOOT, BLOOD, 18)));
  tinFire(d, CX, CZ, 2, 'tin_camp_basin');
  // a squat crow's nest on the river side, where they watch the water
  tower(d, 270.6, 280.4, toward(270.6, 280.4, CX, CZ), { H: 4.6, base: 2.8, top: 2.2, wood: 0x3f2e24, roof: 'canvas', roofCol: 0x3f3733, lamp: true, hand: BLOOD, seed: 22 });
  tinTent(d, keep, 266.6, 259.8, CX, CZ, 33);
  tinTent(d, keep, 273.6, 267.6, CX, CZ, 34);
  {
    const x = 256.2;
    const z = 276.2;
    const yaw = toward(x, z, CX, CZ);
    d.place(x, z, yaw, (m) => wallTent(d, m, 0x453c37, true, 8));
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 1.2, 0, 1.9, 1.2, 2.2);
    keep.push({ x, z, r: 4 });
  }
  // the heap: everything off the pay car, the safe blown
  d.place(261.2, 278.8, 0.4, (m) => d.retire.record('tin_camp_basin', m, () => lootPile(m, 5, true)));
  d.solid(261.2, 278.8, 0.4, 16.8, 0.2, 0.6, -0.2, 1.9, 0.6, 0.9);
  // the stage they ran off the road
  d.place(275.8, 275.6, 2.2, (m) => robbedWagon(m));
  d.solid(275.8, 275.6, 2.2, 16.8, 0, 0.9, 0, 1.1, 0.9, 2.0);
  // the still against the west wall, and the corn for it
  d.place(256.6, 262.6, 0.8, (m) => still(d, m));
  d.solid(256.6, 262.6, 0.8, 16.8, 0.6, 0.6, 0.2, 1.4, 0.6, 0.7);
  plunder(d, 269.76, 261.01, -0.85, 7);
  d.place(258.2, 281.8, 1.4, (m) => gunRack(m));
  d.solid(258.2, 281.8, 1.4, 16.8, 0, 0.7, 0, 1.0, 0.7, 0.25);
  // their horses' rail and water on the open river side
  d.place(265.6, 282.6, 0.1, (m) => {
    saddleRail(m, 3.2, [[SOOT, BLOOD, SOOT], [0x4a403a, 0x6a5a3a, 0x4a403a], [0x24262c, BLOOD, 0x24262c]]);
  });
  d.solid(265.6, 282.6, 0.1, d.ground.heightAt(265.6, 282.6), 0, 0.6, 0, 1.6, 0.6, 0.35);
  // banners and pikes on the way in from the Needle
  d.place(277.8, 259.6, 0.8, (m) => d.retire.record('tin_camp_basin', m, () => banner(m, 6.6, BLOOD, SOOT, 6)));
  d.post(277.8, 16.8, 259.6, 0.1, 5);
  d.place(254.6, 258.4, -0.4, (m) => d.retire.record('tin_camp_basin', m, () => banner(m, 7.0, SOOT, BLOOD, 7)));
  d.post(254.6, 16.8, 258.4, 0.1, 5);
  for (const [x, z, s] of [[277.2, 257.4, 1], [279.6, 262.4, 2], [282.4, 266.8, 3]] as [number, number, number][]) d.place(x, z, s * 1.7, (m) => pike(m, 2.3 + s * 0.12, 0.07 * (s - 2)));
  keep.push({ x: CX, z: CZ, r: 14.5 });
}

// ====================================================================== Tin Camp: Gate Rock

/** The powder fort at the west ford: the biggest wall, the trestle powder dug into the rock. */
function buildGateRock(d: Dresser, keep: KeepOut[]): void {
  const { x: CX, z: CZ, r: R, gate: GATE } = CAMP_YARDS.west; // toward Gate Rock and the ford road
  palisadeArc(d, CX, CZ, R, -3.6, 0.25, [GATE], 13);
  scree(d, 130.4, 390.9, -2.91, 13);
  woodpile(d, 126.9, 364.45, -3.06);
  yardPaths(d, CAMP_YARDS.west);
  campGate(d, CX, CZ, R, GATE);
  tinFire(d, CX, CZ, 3, 'tin_camp_west');
  tower(d, 134.4, 386.2, toward(134.4, 386.2, CX, CZ), { H: 6.4, base: 3.0, top: 2.1, wood: 0x3f2e24, roof: 'plank', roofCol: 0x4a403a, lamp: true, hand: BLOOD, seed: 23 });
  tinTent(d, keep, 119.2, 373.2, CX, CZ, 35);
  tinTent(d, keep, 118.6, 382.0, CX, CZ, 36);
  {
    const x = 124.2;
    const z = 387.4;
    const yaw = toward(x, z, CX, CZ);
    d.place(x, z, yaw, (m) => wallTent(d, m, 0x453c37, true, 9));
    d.solid(x, z, yaw, d.ground.heightAt(x, z), 0, 1.2, 0, 1.9, 1.2, 2.2);
    keep.push({ x, z, r: 4 });
  }
  // dynamite under a tarp inside the wall: enough to drop both trestles
  d.place(131.0, 369.4, 0.3, (m) => {
    for (const [sx, sz] of [[-1.6, -1.1], [1.6, -1.1], [1.6, 1.1], [-1.6, 1.1]] as [number, number][]) trod(m, [sx, -0.3, sz], [sx, sz < 0 ? 2.3 : 1.8, sz], 0.06, 0.05, TIMBER);
    m.grid(
      [
        [{ p: [-1.85, 2.34, -1.3], col: shade(DARK_CANVAS, 1.1) }, { p: [0, 2.2, -1.3], col: DARK_CANVAS }, { p: [1.85, 2.34, -1.3], col: shade(DARK_CANVAS, 1.2) }],
        [{ p: [-1.85, 1.84, 1.3], col: shade(DARK_CANVAS, 0.9) }, { p: [0, 1.7, 1.3], col: shade(DARK_CANVAS, 0.8) }, { p: [1.85, 1.84, 1.3], col: DARK_CANVAS }],
      ],
      false,
      true,
    );
    dynamiteCrate(m, -0.9, -0.4, 0, 0.1);
    dynamiteCrate(m, -0.15, -0.5, 0, -0.1, false);
    dynamiteCrate(m, -0.5, -0.45, 0.62, 0.3, false);
    dynamiteCrate(m, 0.7, -0.4, 0, 0.2, false);
    keg(m, 1.0, 0.5);
    keg(m, 0.45, 0.7);
    keg(m, 0.75, 0.55, 0.56);
    keg(m, -0.9, 0.7, 0, 0.4);
    coil(m, -0.1, 0.03, 0.9, 0.24, false, 0x2a2422);
  });
  d.solid(131.0, 369.4, 0.3, 18, 0, 0.6, 0, 1.5, 0.6, 0.9);
  plunder(d, 136.2, 380.0, 1.9, 9);
  d.place(122.0, 368.6, toward(122.0, 368.6, CX, CZ), (m) => gunRack(m));
  d.solid(122.0, 368.6, toward(122.0, 368.6, CX, CZ), d.ground.heightAt(122.0, 368.6), 0, 0.7, 0, 1.0, 0.7, 0.25);
  // banners high enough to see from the train
  d.place(119.4, 369.0, -0.8, (m) => d.retire.record('tin_camp_west', m, () => banner(m, 7.4, BLOOD, SOOT, 8)));
  d.post(119.4, d.ground.heightAt(119.4, 369.0), 369.0, 0.1, 5);
  d.place(141.4, 374.2, 0.9, (m) => d.retire.record('tin_camp_west', m, () => banner(m, 6.8, SOOT, BLOOD, 9)));
  d.post(141.4, 18, 374.2, 0.1, 5);
  for (const [x, z, s] of [[141.6, 367.6, 1], [143.8, 371.6, 2], [140.4, 363.4, 3]] as [number, number, number][]) d.place(x, z, s * 1.3, (m) => pike(m, 2.3 + s * 0.12, 0.07 * (s - 2)));
  keep.push({ x: CX, z: CZ, r: 15 });

  // ---- the powder store, dug into the foot of Gate Rock (the quest's fuse is lit here)
  {
    const x = 145.5;
    const z = 368.6;
    const yaw = -Math.PI / 2; // door looks west, into the yard
    const y = 18.2;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        // the portal: two posts, a lintel, cribbing either side, logs over the top with rock on them
        for (const sx of [-1, 1]) {
          tbox(m, sx * 1.25, 1.25, 0, 0.3, 2.9, 0.3, shade(TIMBER, sx < 0 ? 0.9 : 1.05));
          for (let k = 0; k < 6; k++) m.rod([sx * 1.45, 0.2 + k * 0.42, 0.05], [sx * 3.0, 0.2 + k * 0.42, -0.5 - k * 0.1], 0.2, 0.18, 6, shade(BARK, 0.85 + (k % 3) * 0.14), 0);
        }
        tbox(m, 0, 2.62, 0, 3.2, 0.34, 0.36, TIMBER);
        for (let i = 0; i < 8; i++) m.rod([-1.6 + i * 0.46, 2.95, 0.4], [-1.6 + i * 0.46, 3.5, -2.6], 0.2, 0.18, 6, shade(BARK, 0.8 + (i % 3) * 0.16), 0);
        for (let i = 0; i < 6; i++) m.blob(-1.4 + i * 0.6 + hash1(i * 3) * 0.3, 3.35 + hash1(i * 7) * 0.2, -0.3 - hash1(i * 5) * 0.9, 0.4, 0.26, 0.36, 5, 2, i % 2 ? 0x8a4f34 : 0x7a4630, 0);
        // dark inside, and the door hung open
        m.box(0, 1.25, -0.2, 2.2, 2.5, 0.1, 0x100b09, 0);
        m.push().translate(-1.08, 0, 0.16).rotate(0, -1.1, 0);
        for (let i = 0; i < 4; i++) tbox(m, 0.27 + i * 0.5, 1.2, 0, 0.48, 2.35, 0.07, shade(PLANK, 0.6 + hash1(i * 11) * 0.3));
        for (const yy of [0.5, 1.9]) m.box(1.0, yy, 0.05, 2.0, 0.14, 0.05, IRON, 0.4);
        m.box(1.85, 1.2, 0.07, 0.16, 0.22, 0.08, BRASS, 0.7);
        m.pop();
        // kegs just inside the door, the red flag, a board with the mark
        keg(m, 0.5, 0.25);
        keg(m, 0.0, 0.1);
        keg(m, 0.25, 0.15, 0.56);
        keg(m, 0.75, 1.3, 0, 0.9);
        dynamiteCrate(m, 2.1, 1.2, 0, 0.4);
        dynamiteCrate(m, 2.2, 1.25, 0.62, -0.2, false);
        trod(m, [1.25, 2.7, 0.1], [1.9, 4.3, 0.5], 0.035, 0.025, TIMBER_LT);
        m.poly([[1.9, 4.3, 0.5], [1.78, 3.98, 0.42], [2.55, 3.9, 0.7], [2.5, 4.25, 0.72]], 0xb5302a, 0, 0, true);
        handBoard(m, 0, 3.05, 0.22, 0.7);
        // fuse run out along the ground to where a careful man would stand
        rope(m, [[0.3, 0.05, 0.5], [-0.4, 0.03, 1.6], [0.2, 0.03, 2.7], [-0.3, 0.03, 3.6]], 0.02, 0x2a2422, 3);
        lantern(d, m, -1.25, 2.2, 0.35, true, 9);
      },
      y,
    );
    d.solid(x, z, yaw, y, 0, 1.6, -1.2, 1.7, 1.9, 1.4);
    for (const sx of [-1, 1]) d.solid(x, z, yaw, y, sx * 2.2, 1.3, -0.2, 0.8, 1.3, 0.3);
    keep.push({ x: 146, z: 367, r: 4 });
  }

  // ---- the second fire, east of the rock: a picket watching the flats
  tinPicket(d, keep, 192, 368, 192, 350, 41);
}

// ====================================================================== footbridges

interface BridgeSpec {
  /** How far the deck runs onto each bank past the surveyed ends. */
  e0?: number;
  e1?: number;
  sag?: number;
  /** A lit lantern on the near / far end. */
  lamps?: [boolean, boolean];
  seed?: number;
}

/**
 * A plank-and-rope footbridge from (ax, az) to (bx, bz): two bearer ropes, a
 * plank deck that sags, hand ropes off four posts sunk in the banks. The deck
 * is solid in short level steps and the hand ropes are thin walls.
 */
function footbridge(d: Dresser, keep: KeepOut[], ax: number, az: number, bx: number, bz: number, o: BridgeSpec = {}): void {
  const g = d.ground;
  const L0 = Math.hypot(bx - ax, bz - az);
  const yaw = toward(ax, az, bx, bz);
  const E0 = o.e0 ?? 1.6;
  const E1 = o.e1 ?? 1.6;
  const W = 1.9;
  const hw = W / 2;
  const span = L0 + E0 + E1;
  const sag = o.sag ?? span * 0.03;
  const rng = new Rng((o.seed ?? 1) * 6007);
  const w0 = loc(ax, az, yaw, 0, -E0);
  const w1 = loc(ax, az, yaw, 0, L0 + E1);
  const y0 = g.heightAt(w0[0], w0[1]) + 0.12;
  const y1 = g.heightAt(w1[0], w1[1]) + 0.12;
  /** Deck top at t metres from the near surveyed end, relative to y0. */
  const deckY = (t: number): number => {
    const u = Math.min(1, Math.max(0, (t + E0) / span));
    return (y1 - y0) * u - 4 * sag * u * (1 - u);
  };
  const handY = (t: number, low = false): number => {
    const u = (t + E0) / span;
    const k = Math.abs(2 * u - 1) ** 3;
    return deckY(t) + (low ? 0.52 + 0.3 * k : 1.05 + 0.55 * k);
  };
  const tA = -E0 + 0.3;
  const tB = L0 + E1 - 0.3;
  const px = hw + 0.14;
  d.place(
    ax,
    az,
    yaw,
    (m) => {
      // ---- the deck
      const n = Math.round(span / 0.4);
      const dz = span / n;
      for (let i = 0; i < n; i++) {
        const t = -E0 + (i + 0.5) * dz;
        const slope = (deckY(t + 0.2) - deckY(t - 0.2)) / 0.4;
        const r = rng.next();
        const broken = r > 0.93 && i > 3 && i < n - 4;
        const w = broken ? W * (0.55 + rng.next() * 0.2) : W + rng.range(-0.08, 0.22);
        const off = broken ? (rng.chance(0.5) ? -1 : 1) * (W - w) * 0.5 : rng.range(-0.06, 0.06);
        const c = r < 0.07 ? shade(CUT, 0.9) : shade(PLANK, 0.62 + rng.next() * 0.46);
        m.push()
          .translate(off, deckY(t) - 0.03, t)
          .rotate(-Math.atan(slope), rng.range(-0.035, 0.035), rng.range(-0.012, 0.012));
        m.box(0, 0, 0, w, 0.055, dz - 0.035, c, 0);
        m.pop();
        // every third plank rides a cross stick that the suspenders tie to
        if (i % 3 === 1) {
          tbox(m, 0, deckY(t) - 0.1, t, W + 0.5, 0.07, 0.09, shade(TIMBER, 0.9 + rng.next() * 0.3));
          for (const sx of [-1, 1]) {
            const top = handY(t);
            const mid = handY(t, true);
            rope(m, [[sx * (hw + 0.2), deckY(t) - 0.08, t], [sx * (hw + 0.12), mid, t], [sx * (hw + 0.1), top, t]], 0.013);
          }
        }
      }
      // ---- bearer ropes under it, hand ropes either side
      const K = Math.max(8, Math.round(span / 1.3));
      for (const sx of [-1, 1]) {
        const bear: V3[] = [];
        const hi: V3[] = [];
        const lo: V3[] = [];
        for (let k = 0; k <= K; k++) {
          const t = tA + ((tB - tA) * k) / K;
          bear.push([sx * 0.7, deckY(t) - 0.12, t]);
          hi.push([sx * (hw + 0.1), handY(t), t]);
          lo.push([sx * (hw + 0.12), handY(t, true), t]);
        }
        rope(m, bear, 0.05, 0x7a6848, 4);
        rope(m, hi, 0.032, ROPE, 4);
        rope(m, lo, 0.02, shade(ROPE, 0.85), 3);
      }
      // rags knotted on the hand rope by people who got across
      for (let i = 0; i < Math.round(span / 6); i++) {
        const t = tA + 3 + rng.next() * (tB - tA - 6);
        const sx = rng.chance(0.5) ? -1 : 1;
        const c = rng.pick([0xa8322a, 0xd8ccb4, 0x2f6a6a, 0xe0c070]);
        const y = handY(t);
        m.poly([[sx * (hw + 0.1), y, t - 0.05], [sx * (hw + 0.1), y, t + 0.05], [sx * (hw + 0.16), y - 0.42, t + 0.09], [sx * (hw + 0.13), y - 0.34, t - 0.04]], c, 0, 0, true);
      }
      // ---- the four posts, their stays and deadmen
      const ends: [number, number, number][] = [
        [tA, -1, y0],
        [tB, 1, y1],
      ];
      ends.forEach(([t, dir], e) => {
        for (const sx of [-1, 1]) {
          const [wx, wz] = loc(ax, az, yaw, sx * px, t);
          const gy = g.heightAt(wx, wz) - y0;
          const top = deckY(t) + 1.75;
          m.rod([sx * px, gy - 1.2, t], [sx * px, top + 0.2, t], 0.13, 0.1, 6, shade(TIMBER, 0.85 + rng.next() * 0.25), 0);
          m.cyl(sx * px, top + 0.2, top + 0.24, t, 0.085, 0.085, 6, CUT, 0);
          lash(m, sx * px, top - 0.12, t, 0.15, 0.2);
          lash(m, sx * px, deckY(t) + 0.8, t, 0.15, 0.12);
          lash(m, sx * px, deckY(t) - 0.1, t, 0.16, 0.16);
          // back stay to a stake driven in behind
          const [sxw, szw] = loc(ax, az, yaw, sx * (px + 0.9), t + dir * 2.8);
          const sy = g.heightAt(sxw, szw) - y0;
          rope(m, [[sx * px, top - 0.1, t], [sx * (px + 0.9), sy + 0.25, t + dir * 2.8]], 0.03, ROPE, 4);
          trod(m, [sx * (px + 0.9), sy - 0.5, t + dir * 2.95], [sx * (px + 0.9), sy + 0.45, t + dir * 2.7], 0.09, 0.07, TIMBER);
        }
        // a sill log to step up on, and a lantern off one post
        const [wx, wz] = loc(ax, az, yaw, 0, t + dir * 0.5);
        const gy = g.heightAt(wx, wz) - y0;
        m.rod([-hw - 0.3, gy + 0.03, t + dir * 0.55], [hw + 0.3, gy + 0.03, t + dir * 0.55], 0.11, 0.1, 6, BARK, 0);
        const lit = o.lamps?.[e] ?? false;
        const sx = e === 0 ? 1 : -1;
        trod(m, [sx * px, deckY(t) + 1.7, t], [sx * (px + 0.6), deckY(t) + 1.86, t + dir * 0.1], 0.035, 0.03, TIMBER_LT);
        lantern(d, m, sx * (px + 0.55), deckY(t) + 1.5, t + dir * 0.1, lit, 11);
      });
    },
    y0,
  );
  // ---- walkable: level steps along the deck, thin walls along the hand ropes
  const SEG = 0.8;
  const ns = Math.ceil(span / SEG);
  const sl = span / ns;
  for (let i = 0; i < ns; i++) {
    const t = -E0 + (i + 0.5) * sl;
    const y = Math.max(deckY(t - sl / 2), deckY(t + sl / 2));
    d.solid(ax, az, yaw, y0, 0, y - 0.15, t, hw + 0.12, 0.15, sl / 2 + 0.01);
  }
  const nr = Math.ceil((tB - tA) / 2.2);
  const rl = (tB - tA) / nr;
  for (let i = 0; i < nr; i++) {
    const t = tA + (i + 0.5) * rl;
    for (const sx of [-1, 1]) d.rails(ax, az, yaw, y0, sx * (hw + 0.14), deckY(t) + 0.55, t, 0.05, 0.75, rl / 2, []);
  }
  keep.push({ x: w0[0], z: w0[1], r: 3 }, { x: w1[0], z: w1[1], r: 3 });
}

// ====================================================================== entry

// ====================================================================== the canyon floor: what people left

const ROCK: Col = 0x8e6f5c;
const ROCK_DK: Col = 0x6e5446;
const CAR_RED: Col = 0x7a3226;
const TIE: Col = 0x3d3028;
const RAIL: Col = 0x5a4238;
const CHAR: Col = 0x2a2420;

/** Build in world axes about (cx, cz): `h(x, z)` is the ground at an offset, relative to the ground at the origin. */
function onGround(d: Dresser, cx: number, cz: number, fn: (m: MeshBuilder, h: (x: number, z: number) => number) => void): void {
  const gy = d.ground.heightAt(cx, cz);
  d.place(cx, cz, 0, (m) => fn(m, (x, z) => d.ground.heightAt(cx + x, cz + z) - gy), gy);
}

/** A pile of stones about (x, z), `n` of them, up to `top` high. */
function cairn(m: MeshBuilder, x: number, y: number, z: number, r: number, top: number, n: number, seed: number): void {
  const rng = new Rng(seed * 313);
  for (let k = 0; k < n; k++) {
    const t = k / n;
    const a = rng.next() * Math.PI * 2;
    const q = r * (1 - t) * (0.5 + 0.5 * rng.next());
    const s = 0.2 + 0.16 * (1 - t) + 0.08 * rng.next();
    fieldStone(m, x + Math.cos(a) * q, y + s * 0.5 + top * t * 0.9, z + Math.sin(a) * q, s, s * 0.62, s * 0.85, shade(k % 2 ? ROCK : ROCK_DK, 0.82 + 0.3 * rng.next()));
  }
}

/** A steer's bones lying along local z, head toward +z: spine, ribs standing out of the sand, the skull and its horns. */
function steerBones(m: MeshBuilder, seed: number): void {
  const r = new Rng(seed * 97);
  m.rod([0, 0.34, -0.9], [0, 0.4, 0.7], 0.045, 0.04, 4, BONE, 0.1);
  for (let k = 0; k < 6; k++) {
    const z = -0.7 + k * 0.24;
    for (const sx of [-1, 1]) {
      if (r.next() < 0.2) continue;
      rope(
        m,
        [
          [0, 0.38, z],
          [sx * 0.26, 0.36, z],
          [sx * 0.36, 0.14, z + 0.03],
          [sx * 0.28, -0.05, z + 0.05],
        ],
        0.018,
        shade(BONE, 0.88 + 0.12 * r.next()),
        3,
      );
    }
  }
  m.blob(0, 0.3, -0.95, 0.2, 0.12, 0.12, 5, 2, BONE, 0.1);
  m.push()
    .translate(0.1 + 0.3 * (r.next() - 0.5), 0.1, 1.15)
    .rotate(0.2, r.next() - 0.5, 0);
  m.blob(0, 0.05, 0, 0.14, 0.11, 0.16, 6, 2, BONE, 0.1);
  m.taper(0, 0.0, 0.26, 0.15, 0.12, 0.32, 0.55, 0.6, shade(BONE, 0.93), 0.1);
  for (const sx of [-1, 1]) {
    m.rod([sx * 0.1, 0.1, -0.04], [sx * 0.42, 0.2, -0.1], 0.04, 0.025, 4, 0xc8bca0, 0.1);
    m.rod([sx * 0.42, 0.2, -0.1], [sx * 0.56, 0.42, 0.0], 0.025, 0.008, 4, 0xbcae90, 0.1);
    m.box(sx * 0.06, 0.07, 0.1, 0.05, 0.05, 0.03, 0x15100d, 0);
  }
  m.pop();
  for (let k = 0; k < 4; k++) {
    const x = (r.next() - 0.5) * 1.8;
    const z = (r.next() - 0.5) * 2.4;
    const a = r.next() * 3.1;
    m.rod([x, 0.04, z], [x + Math.cos(a) * 0.5, 0.05, z + Math.sin(a) * 0.5], 0.035, 0.03, 4, shade(BONE, 0.92), 0.1);
  }
}

/** Ties stacked crosswise beside the line, a length of spare rail on sleepers, a maul and a keg of spikes. Local z runs with the track. */
function tieStack(d: Dresser, keep: KeepOut[], x: number, z: number, yaw: number, seed: number, rails = true): void {
  const g = d.ground;
  const rng = new Rng(seed * 419);
  const layers = 3 + (seed % 3);
  d.place(x, z, yaw, (m) => {
    for (let l = 0; l < layers; l++) {
      const n = l === layers - 1 ? 3 : 5;
      for (let k = 0; k < n; k++) {
        const o = -0.96 + k * 0.48 + (rng.next() - 0.5) * 0.05;
        const c = shade(TIE, 0.8 + rng.next() * 0.5);
        if (l % 2) m.box(o, 0.1 + l * 0.2, 0, 0.24, 0.19, 2.5, c, 0);
        else m.box(0, 0.1 + l * 0.2, o, 2.5, 0.19, 0.24, c, 0);
      }
    }
    m.push().translate(-2.0, 0.1, 0.5).rotate(0, 0.5, 0.06);
    m.box(0, 0, 0, 0.24, 0.19, 2.5, shade(TIE, 1.15), 0);
    m.pop();
    m.rod([-1.5, 0, 1.6], [-1.35, 0.95, 1.4], 0.022, 0.02, 4, WOOD.tan, 0);
    m.box(-1.35, 0.98, 1.4, 0.2, 0.09, 0.09, IRON, 0.5);
    keg(m, -1.7, -1.5);
  });
  const gy = g.heightAt(x, z);
  d.solid(x, z, yaw, gy, 0, layers * 0.1, 0, 1.3, layers * 0.1 + 0.05, 1.3);
  keep.push({ x, z, r: 3.2 });
  if (!rails) return;
  // the rail goes on whichever side is level: away from the embankment
  const flat = (s: number): number => {
    let worst = 0;
    for (const lz of [-3.6, 0, 3.6]) {
      const [px, pz] = loc(x, z, yaw, s * 3.1, lz);
      worst = Math.max(worst, Math.abs(g.heightAt(px, pz) - gy));
    }
    return worst;
  };
  const s = flat(1) <= flat(-1) ? 1 : -1;
  const [rx, rz] = loc(x, z, yaw, s * 3.1, 0);
  const ry = g.heightAt(rx, rz);
  d.place(rx, rz, yaw, (m) => {
    for (const sz of [-2.4, 2.4]) m.box(0, 0.09, sz, 1.4, 0.18, 0.24, shade(TIE, 0.9), 0);
    for (let k = 0; k < 4; k++) m.box(-0.45 + k * 0.3, 0.24, (rng.next() - 0.5) * 0.4, 0.07, 0.12, 7.4, shade(RAIL, 0.85 + 0.3 * rng.next()), 0.45);
    m.push().translate(-0.1, 0.36, 0.4).rotate(0, 0.07, 0);
    m.box(0, 0, 0, 0.07, 0.12, 7.4, shade(RAIL, 1.1), 0.45);
    m.pop();
  });
  d.solid(rx, rz, yaw, ry, 0, 0.15, 0, 0.6, 0.17, 3.7);
  keep.push({ x: rx, z: rz, r: 0, hx: 1, hz: 4, yaw });
}

/** A lineman's shack by the track, its door toward local +z, with a semaphore mast at the line side. */
function linemanShack(d: Dresser, keep: KeepOut[], x: number, z: number, yaw: number, seed: number): void {
  const signal = seed === 1 ? 'east_portal' : 'west_portal';
  const g = d.ground;
  shed(d, x, z, yaw, { w: 3.2, dep: 2.8, hf: 2.6, hb: 2.1, wall: seed % 2 ? 0x6a5a4a : 0x74604a, front: 'door', doorU: -0.6 });
  d.place(x, z, yaw, (m) => {
    m.cyl(0.9, 2.1, 3.3, -2.0, 0.08, 0.08, 6, IRON, 0.4);
    m.cyl(0.9, 3.3, 3.42, -2.0, 0.16, 0.07, 6, IRON, 0.4);
    tbox(m, 0.8, 1.45, 0.02, 0.7, 0.6, 0.06, TIMBER);
    m.box(0.8, 1.45, 0.045, 0.56, 0.46, 0.03, 0x242026, 0);
    m.box(-0.6, 2.42, 0.22, 0.04, 0.04, 0.42, IRON, 0.4);
    d.retire.record(signal, m, () => lantern(d, m, -0.6, 2.12, 0.4, false));
    // the bench under the window, his flags, the tool chest, a butt of water, wire
    tbox(m, 0.8, 0.44, 0.45, 1.3, 0.06, 0.34, PLANK);
    for (const sx of [-0.55, 0.55]) tbox(m, 0.8 + sx, 0.21, 0.45, 0.06, 0.42, 0.3, TIMBER);
    for (const [fx, col] of [
      [1.75, 0xa83a2a],
      [1.95, 0x3f7a4a],
    ] as [number, Col][]) {
      m.rod([fx, 0, 0.14], [fx + 0.05, 1.5, 0.06], 0.014, 0.014, 3, WOOD.tan, 0);
      m.poly(
        [
          [fx + 0.05, 1.5, 0.07],
          [fx + 0.05, 1.14, 0.07],
          [fx + 0.5, 1.2, 0.14],
          [fx + 0.48, 1.46, 0.12],
        ],
        col,
        0,
        0,
        true,
      );
    }
    crate(m, -2.2, 0.5, 0, 0.6, 0.2, 0x5f6e58);
    barrel(m, -2.3, -1.2, 0, WOOD.dark);
    coil(m, -2.2, 0.62, 0.5, 0.2, false, 0x3a3431);
    // a spike maul, a claw bar and a track gauge leant on the wall
    m.rod([1.9, 0, -0.5], [1.68, 1.4, -0.9], 0.02, 0.02, 4, IRON, 0.5);
    m.rod([1.95, 0, -1.3], [1.68, 1.1, -1.5], 0.022, 0.02, 4, WOOD.tan, 0);
    m.box(1.68, 1.12, -1.5, 0.09, 0.09, 0.22, IRON, 0.5);
  });
  const gy = g.heightAt(x, z);
  d.solid(x, z, yaw, gy, 0.8, 0.25, 0.45, 0.7, 0.25, 0.2);
  d.solid(x, z, yaw, gy, -2.25, 0.45, -0.3, 0.4, 0.45, 1.0);
  const [mx, mz] = loc(x, z, yaw, 2.4, 2.6);
  d.place(mx, mz, yaw, (m) => {
    // the semaphore: a white mast with a black foot, the blade at danger, the spectacle and its lamp, rungs
    m.rod([0, -0.5, 0], [0, 1.2, 0], 0.14, 0.13, 6, 0x24201e, 0);
    m.rod([0, 1.2, 0], [0, 6.4, 0], 0.13, 0.085, 6, 0xd4c9b0, 0);
    m.taper(0, 6.5, 0, 0.2, 0.3, 0.2, 0.1, 0.1, 0x24201e, 0);
    d.retire.record(signal, m, () => semaphore(m, false));
    m.box(0, 5.25, 0.18, 0.2, 0.26, 0.2, IRON, 0.4);
    for (let k = 0; k < 9; k++) m.box(0, 1.5 + k * 0.42, -0.14, 0.34, 0.03, 0.03, IRON, 0.4);
    m.rod([0.12, 5.5, 0.1], [0.5, 0.9, 0.3], 0.008, 0.008, 3, IRON, 0.4);
    m.box(0.5, 0.6, 0.3, 0.08, 0.8, 0.08, IRON, 0.4);
    m.box(0.5, 0.9, 0.42, 0.04, 0.04, 0.5, IRON, 0.4);
  });
  d.post(mx, g.heightAt(mx, mz), mz, 0.16, 3);
  const [kx, kz] = loc(x, z, yaw, 0, -0.6);
  keep.push({ x: kx, z: kz, r: 4.4 }, { x: mx, z: mz, r: 1.6 });
}

/** A boxcar off the line and down the bank, canted over on its trucks, the door prised and the freight gone through. Local z is its length. */
function wreckedBoxcar(d: Dresser, keep: KeepOut[], x: number, z: number, yaw: number): void {
  const g = d.ground;
  const gy = g.heightAt(x, z);
  const L = 9.6;
  const HW = 1.3;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const rng = new Rng(733);
      m.push().translate(0.5, -0.25, 0).rotate(0.03, 0, -0.42);
      for (const tz of [-3.2, 3.2]) {
        for (const dz of [-0.8, 0.8]) {
          for (const sx of [-1, 1]) {
            m.push()
              .translate(sx * 0.78, 0.42, tz + dz)
              .rotate(0, 0, Math.PI / 2);
            m.cyl(0, -0.07, 0.07, 0, 0.42, 0.42, 10, IRON, 0.4);
            m.cyl(0, -0.09, 0.09, 0, 0.14, 0.14, 6, shade(RAIL, 0.8), 0.3);
            m.pop();
          }
          m.rod([-0.8, 0.42, tz + dz], [0.8, 0.42, tz + dz], 0.06, 0.06, 5, IRON, 0.3);
        }
        for (const sx of [-1, 1]) m.box(sx * 0.95, 0.52, tz, 0.1, 0.3, 2.3, IRON, 0.3);
        tbox(m, 0, 0.78, tz, 2.1, 0.2, 0.4, TIMBER);
      }
      for (const sx of [-1, 1]) {
        tbox(m, sx * 1.05, 0.98, 0, 0.2, 0.24, L, shade(TIMBER, 0.9 + 0.1 * sx));
        m.rod([sx * 0.9, 0.86, -3.6], [sx * 0.9, 0.5, -1.2], 0.02, 0.02, 4, IRON, 0.4);
        m.rod([sx * 0.9, 0.5, -1.2], [sx * 0.9, 0.5, 1.2], 0.02, 0.02, 4, IRON, 0.4);
        m.rod([sx * 0.9, 0.5, 1.2], [sx * 0.9, 0.86, 3.6], 0.02, 0.02, 4, IRON, 0.4);
      }
      for (let k = 0; k < 5; k++) tbox(m, 0, 0.96, -4.4 + k * 2.2, 2.3, 0.2, 0.22, TIMBER);
      for (let k = 0; k < 8; k++) m.box(-1.14 + k * 0.325, 1.13, 0, 0.32, 0.08, L, shade(0x4a3a30, 0.8 + 0.4 * rng.next()), 0);
      // the sides, board by board; the door gone from the low side
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 16; k++) {
          const zc = -L / 2 + 0.3 + k * 0.6;
          if (sx > 0 && k >= 6 && k <= 9) continue;
          const gone = rng.next() < 0.08;
          const hh = gone ? 0.9 + rng.next() : 2.3;
          m.box(sx * HW, 1.17 + hh / 2, zc, 0.06, hh, 0.58, shade(CAR_RED, 0.72 + 0.42 * rng.next()), 0);
        }
        m.box(sx * HW, 3.5, 0, 0.1, 0.1, L, shade(CAR_RED, 0.6), 0);
        m.box(sx * (HW + 0.03), 1.22, 0, 0.05, 0.12, L, shade(CAR_RED, 0.6), 0);
      }
      for (const sz of [-1, 1]) {
        for (let k = 0; k < 4; k++) m.box(-0.975 + k * 0.65, 2.32, (sz * L) / 2, 0.63, 2.3, 0.06, shade(CAR_RED, 0.7 + 0.4 * rng.next()), 0);
        for (const sx of [-1, 1]) m.box(sx * HW, 2.32, (sz * L) / 2, 0.12, 2.4, 0.12, shade(CAR_RED, 0.6), 0);
      }
      for (let k = 0; k < 6; k++) m.box(-0.8, 1.5 + k * 0.38, -L / 2 - 0.06, 0.4, 0.03, 0.03, IRON, 0.4);
      m.rod([0.6, 1.2, L / 2 + 0.16], [0.6, 4.2, L / 2 + 0.16], 0.022, 0.022, 4, IRON, 0.4);
      m.cyl(0.6, 4.2, 4.24, L / 2 + 0.16, 0.26, 0.26, 8, IRON, 0.4);
      // the roof: two falls of rusted tin and the running board
      for (const sx of [-1, 1]) {
        m.push()
          .translate(sx * 0.69, 3.68, 0)
          .rotate(0, 0, -sx * 0.2);
        for (let k = 0; k < 6; k++) m.box(0, 0, -L / 2 + 0.8 + k * 1.6, 1.52, 0.05, 1.58, shade(k % 3 ? 0x4a3d38 : 0x6a4634, 0.85 + 0.3 * rng.next()), 0.25);
        m.pop();
      }
      tbox(m, 0, 3.9, 0, 0.5, 0.05, L, shade(PLANK, 0.75));
      // the door: off its rail at one end and hanging
      m.box(HW + 0.07, 3.42, 0.9, 0.05, 0.06, 5.6, IRON, 0.4);
      m.push()
        .translate(HW + 0.12, 2.3, 2.5)
        .rotate(0.22, 0, 0.1);
      for (let k = 0; k < 4; k++) m.box(0, 0, -0.9 + k * 0.6, 0.05, 2.2, 0.58, shade(CAR_RED, 0.6 + 0.3 * rng.next()), 0);
      beam(m, [0.04, -1.0, -1.1], [0.04, 1.0, 1.1], 0.03, 0.14, shade(CAR_RED, 0.55), 0);
      m.pop();
      // the hand, slapped on both sides in red lead
      handMark(m, (px, py) => [-HW - 0.04, 2.35 + py, -2.4 - px], 1.5, BLOOD);
      handMark(m, (px, py) => [HW + 0.04, 2.35 + py, -3.3 + px], 1.3, BLOOD);
      m.pop();
      // what came out of the door
      rrCrate(m, 3.3, 0.5, 0, 0.9, 0.3);
      rrCrate(m, 4.1, -0.5, 0, 0.8, -0.2);
      rrCrate(m, 3.6, 1.6, 0, 0.7, 0.9);
      strongbox(m, 4.9, 1.0, 0, 0.6, true);
      keg(m, 4.3, 2.4, 0, 0.6);
      sack(m, 3.0, -1.3, 0);
      sack(m, 3.5, -1.7, 0, 0xa8946c, 0.9);
      bottles(m, 4.6, -1.6, 4, 12);
      for (let k = 0; k < 7; k++) tbox(m, 3.0 + rng.next() * 2.4, 0.02, -2.4 + rng.next() * 5, 0.5 + rng.next() * 0.5, 0.03, 0.09, shade(PLANK, 0.7 + 0.4 * rng.next()));
      // a wheelset thrown clear, rail kinked by the wreck, ties dragged down the bank
      m.push().translate(-2.2, 0.42, -6.6).rotate(0, 0.5, 0);
      for (const sx of [-0.72, 0.72]) {
        m.push()
          .translate(sx, 0, 0)
          .rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.07, 0.07, 0, 0.42, 0.42, 10, IRON, 0.4);
        m.pop();
      }
      m.rod([-0.85, 0, 0], [0.85, 0, 0], 0.06, 0.06, 5, IRON, 0.3);
      m.pop();
      m.push().translate(-2.8, 0.08, 2.0).rotate(0, 0.2, 0);
      m.box(0, 0, 0, 0.07, 0.12, 6.4, shade(RAIL, 0.9), 0.45);
      m.pop();
      m.rod([-2.2, 0.08, 5.1], [-1.2, 0.9, 7.6], 0.05, 0.05, 4, RAIL, 0.45);
      for (let k = 0; k < 5; k++) {
        m.push()
          .translate(-3.4 + rng.next() * 2.0, 0.1, -3.5 + k * 1.9)
          .rotate(0, 1.2 + rng.next(), 0.05);
        m.box(0, 0, 0, 0.24, 0.19, 2.5, shade(TIE, 0.85 + 0.4 * rng.next()), 0);
        m.pop();
      }
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 1.1, 1.75, 0, 1.7, 1.75, 4.95);
  d.solid(x, z, yaw, gy, 3.8, 0.4, 0.6, 1.0, 0.4, 1.3);
  const [wx, wz] = loc(x, z, yaw, -2.2, -6.6);
  d.post(wx, g.heightAt(wx, wz), wz, 0.6, 0.85);
  keep.push({ x, z, r: 0, hx: 6, hz: 8.4, yaw });
}

/** A placer claim on the lip of the east bank: a long tom on trestles, a sweep to lift the river to it, the owner's lean-to. His boots are at the water. */
function sluiceClaim(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const OX = 367;
  const OZ = 206;
  const gy = g.heightAt(OX, OZ);
  onGround(d, OX, OZ, (m, h) => {
    const X = -2.2;
    const Z0 = -4.0;
    const Z1 = 3.6;
    const Y0 = 1.45;
    const Y1 = 0.75;
    const at = (t: number, dy = 0): V3 => [X, Y0 + (Y1 - Y0) * t + dy, Z0 + (Z1 - Z0) * t];
    beam(m, at(0), at(1), 0.5, 0.05, shade(PLANK, 0.8), 0);
    beam(m, at(0.05, 0.05), at(1, 0.05), 0.42, 0.012, 0x5f7f8c, 0.8);
    for (const sx of [-1, 1]) beam(m, [X + sx * 0.27, Y0 + 0.14, Z0], [X + sx * 0.27, Y1 + 0.14, Z1], 0.05, 0.3, shade(PLANK, 0.95 + 0.1 * sx), 0);
    for (let k = 0; k < 10; k++) {
      const p = at(0.28 + k * 0.07, 0.06);
      tbox(m, p[0], p[1], p[2], 0.46, 0.05, 0.04, TIMBER);
    }
    for (const t of [0.05, 0.36, 0.68, 0.96]) {
      const p = at(t, -0.04);
      for (const sx of [-1, 1]) trod(m, [X + sx * 0.5, h(X + sx * 0.5, p[2]) - 0.2, p[2]], [X + sx * 0.14, p[1], p[2]], 0.045, 0.04, shade(TIMBER, 0.9 + 0.1 * sx));
      tbox(m, X, p[1] - 0.05, p[2], 0.76, 0.07, 0.09, TIMBER_LT);
    }
    // the hopper at the head with its punched plate, the tailings off the foot
    for (const sx of [-1, 1]) tbox(m, X + sx * 0.42, Y0 + 0.36, Z0 - 0.3, 0.05, 0.5, 0.8, shade(PLANK, 0.9));
    tbox(m, X, Y0 + 0.36, Z0 - 0.68, 0.86, 0.5, 0.05, shade(PLANK, 0.85));
    m.box(X, Y0 + 0.2, Z0 - 0.3, 0.8, 0.03, 0.74, shade(TIN, 0.6), 0.5);
    m.blob(X, Y0 + 0.36, Z0 - 0.3, 0.3, 0.14, 0.26, 5, 2, 0x8a7460, 0);
    m.blob(X + 0.1, h(X, Z1 + 1.0) + 0.15, Z1 + 1.0, 0.95, 0.34, 0.8, 6, 2, 0x9a8672, 0);
    m.blob(X - 0.7, h(X - 0.7, Z1 + 1.9) + 0.08, Z1 + 1.9, 0.7, 0.2, 0.6, 6, 2, 0x8c7866, 0);
    // the sweep: a forked post, a long counterweighted pole, the bucket down the bank on its rope
    const px = X - 1.0;
    const pz = -4.7;
    trod(m, [px, h(px, pz) - 0.4, pz], [px, 3.1, pz], 0.11, 0.085, TIMBER);
    for (const sz of [-1, 1]) trod(m, [px, 3.0, pz], [px, 3.5, pz + sz * 0.2], 0.05, 0.04, TIMBER);
    const A: V3 = [-8.2, 5.4, pz];
    const B: V3 = [1.2, 1.17, pz];
    trod(m, A, B, 0.05, 0.09, TIMBER_LT);
    fieldStone(m, B[0] - 0.2, B[1] - 0.26, pz, 0.34, 0.26, 0.3, ROCK_DK);
    lash(m, B[0] - 0.2, B[1] - 0.1, pz, 0.12, 0.2);
    const by = h(-8.2, pz) + 1.3;
    m.rod(A, [-8.2, by + 0.4, pz], 0.012, 0.012, 3, ROPE, 0);
    m.cyl(-8.2, by, by + 0.36, pz, 0.14, 0.18, 7, TIN, 0.5);
    // a rocker, pans, the pick and shovel where he put them down
    m.push().translate(0.6, h(0.6, 2.4), 2.4).rotate(0, 0.5, 0);
    tbox(m, 0, 0.42, 0, 0.5, 0.36, 1.0, shade(PLANK, 0.85));
    m.box(0, 0.63, -0.2, 0.44, 0.05, 0.5, shade(TIN, 0.6), 0.5);
    for (const sz of [-0.35, 0.35]) m.taper(0, 0.14, sz, 0.8, 0.2, 0.06, 0.6, 1, TIMBER, 0);
    m.rod([0.25, 0.6, 0.3], [0.3, 1.2, 0.36], 0.02, 0.02, 4, WOOD.tan, 0);
    m.pop();
    for (const [qx, qz] of [
      [1.3, 3.5],
      [0.2, 4.2],
    ] as [number, number][])
      m.cyl(qx, h(qx, qz), h(qx, qz) + 0.07, qz, 0.17, 0.25, 8, shade(TIN, 0.7), 0.6);
    m.rod([X + 0.7, 0, -1.0], [X + 0.32, 1.45, -1.2], 0.022, 0.02, 4, WOOD.tan, 0);
    m.box(X + 0.72, 0.1, -1.0, 0.2, 0.28, 0.04, IRON, 0.5);
    m.rod([X + 0.8, 0, 0.6], [X + 0.32, 1.25, 0.4], 0.022, 0.02, 4, WOOD.tan, 0);
    m.rod([X + 0.5, 1.2, 0.2], [X + 0.2, 1.24, 0.62], 0.025, 0.012, 4, IRON, 0.5);
    // the lean-to, open toward the work
    m.push().translate(5.0, h(5.0, 1.2), 1.2).rotate(0, -Math.PI / 2, 0);
    leanTo(m, 0xb8a888, 5, 3.0);
    bedroll(m, 0.2, -0.3, Math.PI, 0x5a4a3a, 0x8a3a2a);
    crate(m, 1.9, 0.5, 0, 0.6, 0.3);
    sack(m, -1.9, 0.3, 0);
    m.cyl(1.9, 0.6, 0.84, 0.5, 0.09, 0.07, 6, 0x3a3e44, 0.6);
    m.pop();
    m.push().translate(1.9, h(1.9, -1.4), -1.4);
    lanternPole(d, m, 2.5, true, 11);
    m.pop();
    // the notice
    m.push().translate(2.8, h(2.8, -5.8), -5.8).rotate(0, 2.2, 0);
    trod(m, [0, -0.3, 0], [0.02, 1.9, 0], 0.05, 0.04, TIMBER);
    // (three weathered planks on two battens: its back, which the trail sees first, was one blank pale sheet)
    for (let i = 0; i < 3; i++) tbox(m, i === 1 ? 0.03 : -0.01, 1.21 + i * 0.24, 0.04, 1.4 - (i === 2 ? 0.08 : 0), 0.235, 0.04, shade(TIMBER, 0.92 + 0.16 * ((i * 7) % 3) * 0.5));
    for (const sx of [-1, 1]) tbox(m, sx * 0.48, 1.45, 0.005, 0.09, 0.66, 0.035, shade(TIMBER, 0.72));
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) m.box(sx * 0.48, 1.21 + i * 0.24, -0.016, 0.03, 0.03, 0.012, IRON, 0.4);
    d.sign(m, 'Claim No. 9', 0, 1.45, 0.064, 1.3, 0.62, { bg: '#cfc3a4', ink: '#3a2a20', border: '#3a2a20', sub: 'E. Marsh · Keep off · This means you' });
    m.pop();
    // his boots and hat at the water, a pan gone in
    const wy = h(-9.9, 1.6);
    for (const sz of [0, 0.2]) {
      m.box(-9.9, wy + 0.14, 1.6 + sz, 0.24, 0.28, 0.1, 0x3a2a22, 0.2);
      m.box(-10.0, wy + 0.04, 1.6 + sz, 0.14, 0.08, 0.1, 0x3a2a22, 0.2);
    }
    const hy = h(-9.3, 2.5);
    m.cyl(-9.3, hy + 0.01, hy + 0.035, 2.5, 0.24, 0.24, 8, 0x6a5038, 0);
    m.cyl(-9.3, hy + 0.03, hy + 0.17, 2.5, 0.12, 0.1, 7, 0x6a5038, 0);
  });
  d.solid(OX, OZ, 0, gy, -2.2, 0.8, -0.3, 0.42, 0.85, 4.2);
  d.post(OX - 3.2, g.heightAt(OX - 3.2, OZ - 4.7), OZ - 4.7, 0.14, 3);
  d.solid(OX, OZ, 0, gy, 5.5, 0.7, 1.2, 0.9, 0.7, 1.6);
  d.post(OX + 1.9, g.heightAt(OX + 1.9, OZ - 1.4), OZ - 1.4, 0.1, 2.4);
  d.post(OX + 2.8, g.heightAt(OX + 2.8, OZ - 5.8), OZ - 5.8, 0.1, 2);
  d.post(OX + 0.6, g.heightAt(OX + 0.6, OZ + 2.4), OZ + 2.4, 0.45, 0.6);
  keep.push({ x: OX + 0.5, z: OZ - 0.5, r: 7.5 });
}

/** The emigrant wagon that went down the bank by the Widow's Needle: nose in the river, bows bare, the load up the slope behind it. */
function drownedWagon(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const WX = 318.3;
  const WZ = 256.2;
  const wy = g.heightAt(WX, WZ);
  const yaw = Math.PI / 2 + 0.12;
  d.place(
    WX,
    WZ,
    yaw,
    (m) => {
      m.push().translate(0, -0.3, 0).rotate(0.62, 0, 0.14);
      wagonBed(m, 7, { wheels: [true, false, true, true], col: 0x6f5a48 });
      for (let k = 0; k < 4; k++) {
        const z = -1.5 + k * 1.0;
        const pts: V3[] = [];
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * Math.PI;
          pts.push([-Math.cos(a) * 0.8, 1.45 + Math.sin(a) * 1.15, z]);
        }
        rope(m, pts, 0.022, WOOD.tan, 4);
      }
      m.poly(
        [
          [-0.8, 1.45, -1.5],
          [-0.4, 2.45, -1.5],
          [-0.4, 2.45, -0.5],
          [-0.8, 1.45, -0.5],
        ],
        shade(CANVAS, 0.8),
        0,
        0,
        true,
      );
      m.poly(
        [
          [-0.4, 2.45, -1.5],
          [0.3, 2.56, -1.5],
          [0.1, 2.6, -0.5],
          [-0.4, 2.45, -0.5],
        ],
        shade(CANVAS, 0.9),
        0,
        0,
        true,
      );
      m.poly(
        [
          [0.4, 2.45, 0.5],
          [0.8, 1.45, 0.5],
          [0.86, 0.9, 1.4],
          [0.6, 1.9, 1.5],
        ],
        shade(CANVAS, 0.7),
        0,
        0,
        true,
      );
      m.box(0.15, 1.3, -0.9, 0.9, 0.5, 0.6, 0x5a3a2a, 0.2);
      for (const sx of [-0.3, 0.3]) m.box(0.15 + sx, 1.3, -0.9, 0.05, 0.52, 0.62, BRASS, 0.6);
      m.box(-0.2, 1.15, 0.5, 0.6, 0.3, 0.9, 0x6a7a6a, 0);
      m.pop();
    },
    wy,
  );
  d.solid(WX, WZ, yaw, wy, 0, 0.9, 0, 1.0, 1.1, 2.0);
  onGround(d, 315, 256, (m, h) => {
    // the load, where it left the bed on the way down
    m.push().translate(1.3, h(1.3, 1.7) + 0.05, 1.7).rotate(0.2, 0.6, 0.3);
    m.box(0, 0.22, 0, 0.95, 0.5, 0.6, 0x4a3226, 0.2);
    for (const sx of [-0.3, 0.3]) m.box(sx, 0.22, 0, 0.05, 0.52, 0.62, BRASS, 0.6);
    m.box(0.1, 0.52, 0.1, 0.95, 0.06, 0.6, 0x4a3226, 0.2);
    m.pop();
    keg(m, 0.1, 2.8, h(0.1, 2.8), 0.7);
    crate(m, -0.9, -1.7, h(-0.9, -1.7), 0.6, 0.5);
    m.push().translate(1.9, h(1.9, -1.9) + 0.08, -1.9).rotate(0.1, 0.4, Math.PI / 2 - 0.3);
    wheel(m, 0, 0, 0, 0.5);
    m.pop();
    // a chair on its back, a doll, a spilled drawer of linen
    m.push().translate(-0.4, h(-0.4, 0.8) + 0.2, 0.8).rotate(-1.3, 0.8, 0);
    tbox(m, 0, 0.44, 0, 0.42, 0.04, 0.42, WOOD.tan);
    for (const sx of [-0.18, 0.18]) for (const sz of [-0.18, 0.18]) tbox(m, sx, sz < 0 ? 0.5 : 0.22, sz, 0.04, sz < 0 ? 1.0 : 0.44, 0.04, WOOD.dark);
    m.pop();
    m.blob(0.5, h(0.5, -0.5) + 0.08, -0.5, 0.07, 0.07, 0.07, 5, 2, 0xd8b890, 0);
    m.box(0.5, h(0.5, -0.3) + 0.05, -0.3, 0.12, 0.06, 0.28, 0x4a6a8a, 0);
    tbox(m, 2.4, h(2.4, 0.9) + 0.08, 0.9, 0.6, 0.14, 0.4, WOOD.tan);
    m.blob(2.6, h(2.6, 1.3) + 0.04, 1.3, 0.3, 0.05, 0.22, 5, 2, 0xd8d2c4, 0);
    // the yoke at the top of the bank, and the ox at the bottom
    m.push().translate(-2.4, h(-2.4, 2.0) + 0.1, 2.0).rotate(0, 0.9, 0.08);
    tbox(m, 0, 0, 0, 1.5, 0.12, 0.14, WOOD.grey);
    for (const sx of [-0.45, 0.45])
      rope(
        m,
        [
          [sx - 0.14, 0, 0],
          [sx - 0.16, -0.3, 0.02],
          [sx, -0.42, 0.03],
          [sx + 0.16, -0.3, 0.02],
          [sx + 0.14, 0, 0],
        ],
        0.02,
        WOOD.tan,
        4,
      );
    m.pop();
    m.push().translate(5.6, h(5.6, 1.6) + 0.05, 1.6).rotate(0.5, 1.3, 0);
    steerBones(m, 3);
    m.pop();
  });
  keep.push({ x: 316.8, z: 256.4, r: 4.6 });
}

/** A dry tank on the north flats with a herd's bones round it, and what was tipped in the water. */
function cattleBones(d: Dresser, keep: KeepOut[]): void {
  const OX = 432;
  const OZ = 157.5;
  onGround(d, OX, OZ, (m, h) => {
    const r = new Rng(88);
    // the pan: cracked mud in plates
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4;
      const q = 0.5 + (k % 5) * 0.55;
      const s = 0.7 + r.next() * 0.6;
      m.cyl(Math.cos(a) * q, 0.004 + k * 0.0005, 0.03, Math.sin(a) * q, s, s * 0.96, 5 + (k % 3), shade(0x7c6450, 0.8 + 0.3 * r.next()), 0);
    }
    for (const [x, z, yaw] of [
      [0.6, 0.4, 0.3],
      [-3.6, 1.9, 2.0],
      [2.9, -2.3, 4.2],
      [4.7, 2.7, 1.1],
      [-1.7, -4.1, 5.5],
      [-5.3, -2.3, 0.9],
      [1.2, 5.2, 3.3],
    ] as [number, number, number][]) {
      m.push().translate(x, h(x, z), z).rotate(0, yaw, 0);
      steerBones(m, Math.round(x * 7 + z * 3 + 40));
      m.pop();
    }
    // a snag with two crows on it
    const sx = -2.6;
    const sz = 4.6;
    m.rod([sx, -0.4, sz], [sx + 0.4, 3.2, sz + 0.2], 0.2, 0.12, 5, 0x6a5a4c, 0);
    m.rod([sx + 0.4, 3.2, sz + 0.2], [sx + 0.2, 5.2, sz - 0.3], 0.12, 0.04, 4, 0x6a5a4c, 0);
    m.rod([sx + 0.3, 2.4, sz + 0.15], [sx + 1.9, 3.5, sz + 0.5], 0.08, 0.03, 4, 0x74644f, 0);
    m.rod([sx + 0.36, 3.0, sz + 0.2], [sx - 1.2, 4.2, sz + 0.9], 0.07, 0.025, 4, 0x74644f, 0);
    m.rod([sx + 1.1, 2.96, sz + 0.34], [sx + 1.5, 3.9, sz - 0.2], 0.04, 0.015, 3, 0x74644f, 0);
    for (const [cx, cy, cz, cyaw] of [
      [sx + 1.7, 3.5, sz + 0.46, 0.6],
      [sx - 1.0, 4.14, sz + 0.82, -2.0],
    ] as [number, number, number, number][]) {
      m.push().translate(cx, cy, cz).rotate(0, cyaw, 0);
      m.blob(0, 0.13, 0, 0.09, 0.1, 0.17, 5, 2, 0x16141a, 0.3);
      m.blob(0, 0.24, 0.13, 0.06, 0.06, 0.07, 4, 2, 0x16141a, 0.3);
      m.taper(0, 0.23, 0.22, 0.03, 0.03, 0.1, 0.2, 0.2, 0x2a2622, 0.3);
      m.taper(0, 0.1, -0.2, 0.1, 0.02, 0.2, 0.5, 1, 0x16141a, 0.3);
      m.pop();
    }
    // the stake with a red cross daubed on its board, the keg they emptied in
    m.push().translate(3.4, h(3.4, 0.6), 0.6).rotate(0, -0.9, 0.05);
    trod(m, [0, -0.3, 0], [0, 1.5, 0], 0.045, 0.035, TIMBER);
    tbox(m, 0, 1.25, 0.04, 0.7, 0.5, 0.04, shade(PLANK, 0.8));
    for (const s of [-1, 1]) {
      m.push().translate(0, 1.25, 0.065).rotate(0, 0, s * 0.7);
      m.box(0, 0, 0, 0.52, 0.07, 0.004, BLOOD, 0);
      m.pop();
    }
    m.pop();
    keg(m, 1.9, 1.6, h(1.9, 1.6), 0.8);
    bottles(m, 2.4, 2.0, 3, 4, h(2.4, 2.0));
  });
  d.post(OX - 2.6, d.ground.heightAt(OX - 2.6, OZ + 4.6), OZ + 4.6, 0.22, 3);
  keep.push({ x: OX, z: OZ, r: 7 });
}

/** What the Tin Hand left of a cabin on the west flats: the chimney, the sills, a bedstead and a stove in the ash. */
function chimneyRuin(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const OX = 40;
  const OZ = 430;
  const HXW = 3.2;
  const ZN = -2.6;
  const ZS = 2.4;
  stoneChimney(d, OX, OZ + ZN, Math.PI, { shoulder: 2.5, top: 5.8, smoke: false, col: 0x7a685c });
  onGround(d, OX, OZ, (m) => {
    const r = new Rng(606);
    const stone = (x: number, z: number): void => {
      if (r.next() < 0.14) return;
      const s = 0.26 + 0.14 * r.next();
      mbox(m, x, s * 0.4, z, 0.5 + 0.2 * r.next(), s, 0.36, shade(r.next() < 0.3 ? CHAR : ROCK_DK, 0.75 + 0.4 * r.next()));
    };
    for (let x = -HXW; x <= HXW + 0.01; x += 0.64) {
      if (Math.abs(x) > 0.9) stone(x, ZN);
      if (Math.abs(x) > 0.7) stone(x, ZS);
    }
    for (let z = ZN + 0.6; z < ZS; z += 0.64) {
      m.push().translate(-HXW, 0, z).rotate(0, Math.PI / 2, 0);
      stone(0, 0);
      m.pop();
      m.push().translate(HXW, 0, z).rotate(0, Math.PI / 2, 0);
      stone(0, 0);
      m.pop();
    }
    // the floor: burnt boards and ash
    for (let k = 0; k < 9; k++) m.box(-2.7 + k * 0.67, 0.03, -0.1 + (r.next() - 0.5) * 0.5, 0.62, 0.04, 2.6 + r.next() * 1.8, shade(CHAR, 0.8 + 0.6 * r.next()), 0);
    m.blob(0.4, 0.05, -0.6, 1.5, 0.07, 1.1, 7, 2, 0x5a5450, 0);
    // posts still up at the corners, the door frame, what fell
    for (const [x, z, hh] of [
      [-HXW, ZN, 2.4],
      [HXW, ZN, 1.3],
      [HXW, ZS, 0.7],
      [-HXW, ZS, 1.8],
      [-HXW, -0.2, 1.1],
      [1.6, ZS, 1.4],
    ] as [number, number, number][])
      m.rod([x, 0, z], [x + (r.next() - 0.5) * 0.2, hh, z + (r.next() - 0.5) * 0.2], 0.09, 0.05, 4, shade(CHAR, 0.8 + 0.3 * r.next()), 0);
    for (const sx of [-0.5, 0.5]) m.box(sx, 1.05, ZS, 0.12, 2.1, 0.12, shade(CHAR, 1.2), 0);
    m.box(0, 2.14, ZS, 1.24, 0.12, 0.14, shade(CHAR, 1.1), 0);
    m.rod([-HXW, 2.3, ZN], [0.6, 0.2, 1.4], 0.08, 0.07, 4, CHAR, 0);
    m.rod([HXW, 1.2, ZN], [-0.6, 0.15, 0.2], 0.08, 0.07, 4, shade(CHAR, 1.2), 0);
    m.rod([-2.6, 0.12, 1.8], [2.7, 0.2, 1.1], 0.07, 0.07, 4, shade(CHAR, 0.9), 0);
    m.rod([-HXW, 1.7, ZS], [-1.4, 0.1, 0.4], 0.07, 0.06, 4, CHAR, 0);
    m.push().translate(0.4, 0.05, 3.8).rotate(0, 0.25, 0);
    for (let k = 0; k < 3; k++) m.box(-0.3 + k * 0.3, 0, 0, 0.29, 0.05, 1.9, shade(0x4a3a30, 0.8 + 0.3 * r.next()), 0);
    m.pop();
    // the iron bedstead and the stove
    m.push().translate(2.0, 0, -1.2).rotate(0, 0.1, 0.04);
    for (const [bz, bh] of [
      [-1.0, 1.1],
      [1.0, 0.8],
    ] as [number, number][]) {
      for (const sx of [-0.5, 0.5]) m.rod([sx, 0, bz], [sx, bh, bz], 0.025, 0.025, 4, IRON, 0.4);
      m.rod([-0.5, bh, bz], [0.5, bh, bz], 0.025, 0.025, 4, IRON, 0.4);
      for (const sx of [-0.25, 0, 0.25]) m.rod([sx, 0.38, bz], [sx, bh, bz], 0.012, 0.012, 3, IRON, 0.4);
    }
    for (const sx of [-0.5, 0.5]) m.rod([sx, 0.38, -1.0], [sx, 0.36, 1.0], 0.02, 0.02, 4, IRON, 0.4);
    for (let k = 0; k < 5; k++) m.rod([-0.5, 0.37, -0.8 + k * 0.4], [0.5, 0.33 - (k % 2) * 0.06, -0.8 + k * 0.4], 0.008, 0.008, 3, shade(RAIL, 0.9), 0.4);
    m.pop();
    m.cyl(-1.9, 0.14, 0.86, -1.8, 0.36, 0.32, 8, IRON, 0.4);
    m.cyl(-1.9, 0.86, 0.9, -1.8, 0.4, 0.4, 8, shade(RAIL, 0.7), 0.4);
    for (let k = 0; k < 3; k++) m.rod([-1.9 + Math.cos(k * 2.1) * 0.28, 0, -1.8 + Math.sin(k * 2.1) * 0.28], [-1.9 + Math.cos(k * 2.1) * 0.24, 0.16, -1.8 + Math.sin(k * 2.1) * 0.24], 0.025, 0.025, 4, IRON, 0.4);
    m.rod([-1.5, 0.1, -1.2], [-0.2, 0.1, 0.3], 0.07, 0.07, 6, shade(RAIL, 0.7), 0.3);
    m.cyl(-2.5, 0, 0.3, 0.9, 0.2, 0.24, 7, shade(TIN, 0.5), 0.4);
    // the hand, in soot on the breast of the chimney
    handMark(m, (px, py) => [px, 1.7 + py, ZN + 0.1], 1.2, 0x1c1614);
  });
  const gy = g.heightAt(OX, OZ);
  for (const sx of [-0.5, 0.5]) d.post(OX + sx, gy, OZ + ZS, 0.1, 2.1);
  d.post(OX - HXW, gy, OZ + ZN, 0.12, 2.3);
  d.post(OX - HXW, gy, OZ + ZS, 0.12, 1.7);
  d.solid(OX, OZ, 0.1, gy, 2.0, 0.4, -1.2, 0.55, 0.45, 1.05);
  d.post(OX - 1.9, gy, OZ - 1.8, 0.38, 0.9);
  keep.push({ x: OX, z: OZ - 0.2, r: 0, hx: 4.4, hz: 4.8, yaw: 0 });
}

/** One grave on the north bank, under the only big tree on the river: a cross, a hat, a lamp somebody still fills. */
function cottonwoodGrave(d: Dresser, keep: KeepOut[]): void {
  const OX = 158;
  const OZ = 300;
  onGround(d, OX, OZ, (m) => {
    const r = new Rng(909);
    m.rod([0, -0.4, 0], [0.3, 3.4, 0.1], 0.44, 0.3, 7, BARK, 0);
    for (let k = 0; k < 5; k++) m.rod([Math.cos(k * 1.26) * 0.3, 0.3, Math.sin(k * 1.26) * 0.3], [Math.cos(k * 1.26) * 1.1, -0.1, Math.sin(k * 1.26) * 1.1], 0.14, 0.06, 4, shade(BARK, 0.9), 0);
    const limbs: V3[] = [
      [-2.2, 6.0, 0.7],
      [1.9, 6.6, -1.1],
      [0.5, 7.6, 1.6],
      [-0.6, 6.9, -1.9],
    ];
    for (const p of limbs) m.rod([0.3, 3.3, 0.1], p, 0.22, 0.09, 5, shade(BARK, 1.05), 0);
    for (const [x, y, z, s] of [
      [-2.6, 6.6, 0.9, 2.0],
      [2.3, 7.2, -1.3, 2.2],
      [0.6, 8.4, 1.9, 2.1],
      [-0.7, 7.7, -2.3, 1.9],
      [0.1, 9.2, -0.2, 1.8],
      [-1.9, 8.2, -1.0, 1.6],
      [2.4, 6.2, 1.4, 1.5],
    ] as [number, number, number, number][])
      m.blob(x, y, z, s, s * 0.7, s * 0.95, 6, 3, shade(r.next() < 0.4 ? 0xb8a03a : 0x8a9a3c, 0.8 + 0.3 * r.next()), 0);
    // the low limb and the lamp on it
    m.rod([0.2, 2.6, 0.1], [2.6, 2.5, 1.0], 0.12, 0.05, 4, BARK, 0);
    m.rod([2.3, 2.5, 0.9], [2.3, 2.1, 0.9], 0.01, 0.01, 3, ROPE, 0);
    lantern(d, m, 2.3, 1.84, 0.9, true, 9);
    // the grave
    const gx = 3.0;
    const gz = 1.4;
    m.blob(gx, 0.1, gz, 0.6, 0.24, 1.1, 6, 2, 0x8a6a50, 0);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      fieldStone(m, gx + Math.cos(a) * 0.75, 0.06, gz + Math.sin(a) * 1.25, 0.13 + 0.05 * r.next(), 0.1, 0.12, shade(k % 2 ? ROCK : ROCK_DK, 0.85 + 0.25 * r.next()));
    }
    trod(m, [gx, -0.2, gz - 1.5], [gx + 0.03, 1.3, gz - 1.52], 0.05, 0.045, WOOD.grey);
    tbox(m, gx + 0.02, 0.95, gz - 1.51, 0.74, 0.09, 0.05, WOOD.grey);
    m.push()
      .translate(gx + 0.03, 1.3, gz - 1.5)
      .rotate(0.25, 0, 0.2);
    m.cyl(0, 0, 0.025, 0, 0.26, 0.26, 8, 0x4a3a2c, 0);
    m.cyl(0, 0.02, 0.17, 0, 0.13, 0.11, 7, 0x4a3a2c, 0);
    m.pop();
    m.cyl(gx - 0.3, 0.2, 0.36, gz - 1.1, 0.05, 0.05, 6, 0x8fb0a4, 0.8);
    for (let k = 0; k < 4; k++) m.rod([gx - 0.3, 0.34, gz - 1.1], [gx - 0.3 + (k - 1.5) * 0.07, 0.62, gz - 1.1 + (k % 2) * 0.06], 0.006, 0.006, 3, 0x8a7a4a, 0);
    for (let k = 0; k < 4; k++) m.blob(gx - 0.3 + (k - 1.5) * 0.07, 0.64, gz - 1.1 + (k % 2) * 0.06, 0.035, 0.035, 0.035, 4, 2, k % 2 ? 0xd8ccb4 : 0xc9a03a, 0);
    // the spade he was put down with, a log to sit on
    m.rod([gx + 1.1, 0.1, gz + 0.9], [gx + 1.2, 1.25, gz + 1.0], 0.022, 0.02, 4, WOOD.tan, 0);
    m.box(gx + 1.09, 0.04, gz + 0.89, 0.2, 0.3, 0.03, IRON, 0.5);
    logSeat(m, 0.9, 3.6, 1.2, 2.0, 0.22);
    for (let k = 0; k < 22; k++) m.box((r.next() - 0.5) * 9, 0.012, (r.next() - 0.5) * 9, 0.09, 0.004, 0.07, r.next() < 0.5 ? 0xb8a03a : 0xa8843a, 0);
  });
  d.post(OX + 0.1, d.ground.heightAt(OX, OZ), OZ, 0.46, 4);
  d.post(OX + 3.0, d.ground.heightAt(OX + 3, OZ - 0.1), OZ - 0.1, 0.08, 1.3);
  keep.push({ x: OX + 0.8, z: OZ + 0.6, r: 5.6 });
}

/** The foot of the Widow's Needle: a cairn and a cross against the rock, candles, and the chair she watched the river from. */
function widowsShrine(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const OX = 312.2;
  const OZ = 245.4;
  const yaw = Math.PI / 2; // local +z is east, toward the water; the rock is behind
  d.place(OX, OZ, yaw, (m) => {
    const r = new Rng(404);
    cairn(m, 0, 0, -0.7, 0.75, 0.9, 14, 5);
    trod(m, [0, 0.5, -0.8], [0, 2.4, -0.86], 0.05, 0.045, WOOD.grey);
    tbox(m, 0, 1.9, -0.84, 0.96, 0.09, 0.06, WOOD.grey);
    m.poly(
      [
        [-0.42, 1.88, -0.8],
        [0.12, 1.88, -0.8],
        [0.24, 1.0, -0.6],
        [-0.54, 0.86, -0.66],
      ],
      0x1c181c,
      0,
      0,
      true,
    );
    // a tintype in a brass frame, wreaths gone to straw, candles in their own wax
    m.push().translate(-0.3, 0.84, -0.42).rotate(-0.35, 0.2, 0);
    m.box(0, 0, 0, 0.22, 0.28, 0.03, BRASS, 0.6);
    m.box(0, 0, 0.017, 0.16, 0.22, 0.004, 0x5a5a5e, 0.7);
    m.pop();
    for (const [wx, wy, wz, tilt] of [
      [0.75, 0.42, -0.3, -0.5],
      [-0.9, 0.3, -0.1, -0.9],
    ] as [number, number, number, number][]) {
      m.push().translate(wx, wy, wz).rotate(tilt, 0.3, 0);
      for (let k = 0; k < 9; k++) m.blob(Math.cos(k * 0.7) * 0.26, Math.sin(k * 0.7) * 0.26, 0, 0.085, 0.085, 0.06, 4, 2, k % 4 === 0 ? 0xd8ccb4 : shade(0x8a7a4a, 0.8 + 0.3 * r.next()), 0);
      m.pop();
    }
    for (let k = 0; k < 9; k++) {
      const a = -0.2 + k * 0.42;
      const cx = Math.cos(a) * (0.9 + 0.25 * r.next());
      const cz = -0.5 + Math.sin(a) * (0.9 + 0.25 * r.next());
      const hh = 0.06 + 0.16 * r.next();
      m.cyl(cx, 0, 0.02, cz, 0.07, 0.06, 6, 0xd8d0b8, 0.2);
      m.cyl(cx, 0, hh, cz, 0.028, 0.028, 5, 0xe8dcc0, 0.2);
      if (k % 3 !== 1) m.blob(cx, hh + 0.035, cz, 0.018, 0.035, 0.018, 4, 2, FLAME, 0);
    }
    lantern(d, m, 0.55, 0.3, 0.25, true, 8);
    // her chair, a glass on a rock beside it, letters under a stone
    m.push().translate(-1.6, 0, 1.4).rotate(0, 0.25, 0);
    tbox(m, 0, 0.46, 0, 0.5, 0.04, 0.46, WOOD.tan);
    for (const sx of [-0.22, 0.22]) {
      tbox(m, sx, 0.26, 0.19, 0.04, 0.44, 0.04, WOOD.dark);
      tbox(m, sx, 0.62, -0.21, 0.04, 1.16, 0.04, WOOD.dark);
      m.rod([sx, 0.07, -0.42], [sx, 0.03, 0], 0.025, 0.025, 4, WOOD.dark, 0);
      m.rod([sx, 0.03, 0], [sx, 0.09, 0.4], 0.025, 0.025, 4, WOOD.dark, 0);
      tbox(m, sx, 0.7, 0, 0.04, 0.04, 0.44, WOOD.dark);
    }
    for (let k = 0; k < 3; k++) tbox(m, 0, 0.74 + k * 0.17, -0.21, 0.44, 0.08, 0.03, WOOD.tan);
    m.poly(
      [
        [-0.24, 1.2, -0.19],
        [0.24, 1.2, -0.19],
        [0.26, 0.5, 0.02],
        [-0.26, 0.5, 0.02],
      ],
      0x4a3a5a,
      0,
      0,
      true,
    );
    m.pop();
    fieldStone(m, 1.5, 0.2, 1.0, 0.42, 0.3, 0.36, ROCK_DK);
    m.rod([1.32, 0.52, 0.92], [1.7, 0.54, 1.1], 0.03, 0.022, 6, BRASS, 0.8);
    m.box(1.35, 0.5, 1.22, 0.16, 0.03, 0.11, 0xd8ccb4, 0);
    m.blob(1.35, 0.54, 1.22, 0.06, 0.04, 0.05, 4, 2, ROCK, 0);
    // a dead bush tied with black
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9;
      const tip: V3 = [2.4 + Math.cos(a) * 0.7, 0.9 + 0.5 * r.next(), -0.3 + Math.sin(a) * 0.7];
      m.rod([2.4, 0, -0.3], tip, 0.025, 0.008, 3, 0x5a4a3c, 0);
      if (k % 2 === 0)
        m.poly(
          [tip, [tip[0] + 0.05, tip[1] - 0.04, tip[2]], [tip[0] + 0.16, tip[1] - 0.5, tip[2] + 0.1], [tip[0] + 0.06, tip[1] - 0.46, tip[2] + 0.06]],
          k % 4 ? 0x1c181c : 0x3a2a4a,
          0,
          0,
          true,
        );
    }
  });
  const gy = g.heightAt(OX, OZ);
  d.post(OX - 0.7, gy, OZ, 0.6, 1.0);
  d.post(OX + 1.4, gy, OZ + 1.6, 0.36, 1.0);
  keep.push({ x: OX + 0.6, z: OZ + 0.4, r: 3.6 });
}

/** A fisherman's lean-to on the south bank below Rosa's: a rack of split fish, a fire, poles set over the water, a skiff on its painter. */
function fishingCamp(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const FX = 289.6;
  const FZ = 319.4;
  const yaw = toward(FX, FZ, 283, 313);
  d.place(FX, FZ, yaw, (m) => {
    leanTo(m, 0x8a7a5a, 9, 3.0);
    bedroll(m, -0.4, -0.3, Math.PI, 0x4a5a6a, 0xb8a27a);
    m.cyl(1.0, 0, 0.3, -0.2, 0.16, 0.2, 7, 0xa88a58, 0);
    m.box(1.0, 0.31, -0.2, 0.3, 0.03, 0.3, 0x8a6e44, 0);
    crate(m, 2.1, 0.3, 0, 0.6, 0.4);
    coil(m, 2.1, 0.62, 0.3, 0.2, false);
    for (let k = 0; k < 5; k++) m.blob(-1.9 + (k % 2) * 0.16, 0.06, 0.2 + k * 0.14, 0.06, 0.05, 0.06, 4, 2, k % 2 ? 0xa83a2a : 0xd8ccb4, 0);
  });
  d.solid(FX, FZ, yaw, g.heightAt(FX, FZ), 0, 0.7, -0.5, 1.6, 0.7, 0.9);
  const OX = 287;
  const OZ = 317;
  const gy = g.heightAt(OX, OZ);
  onGround(d, OX, OZ, (m, h) => {
    campfire(d, m, 0.7, 0.3, h(0.7, 0.3));
    for (const sx of [-1, 1]) m.rod([0.7 + sx * 0.55, h(0.7, 0.3) - 0.1, 0.3], [0.7 + sx * 0.5, h(0.7, 0.3) + 0.62, 0.3], 0.025, 0.02, 4, TIMBER, 0);
    m.rod([0.1, h(0.7, 0.3) + 0.58, 0.3], [1.3, h(0.7, 0.3) + 0.58, 0.3], 0.012, 0.012, 3, IRON, 0.4);
    for (const fx of [0.5, 0.9]) m.taper(fx, h(0.7, 0.3) + 0.56, 0.3, 0.07, 0.1, 0.34, 0.3, 0.2, 0x9a8a6a, 0.3);
    // the drying rack
    const ry = h(-0.6, 3.0);
    for (const sx of [-1.3, 1.3]) trod(m, [-0.6 + sx, ry - 0.2, 3.0 + sx * 0.3], [-0.6 + sx, ry + 1.6, 3.0 + sx * 0.3], 0.04, 0.03, TIMBER);
    m.rod([-2.0, ry + 1.55, 2.58], [0.8, ry + 1.55, 3.42], 0.025, 0.025, 4, TIMBER_LT, 0);
    for (let k = 0; k < 7; k++) {
      const t = 0.1 + k * 0.13;
      m.taper(-2.0 + 2.8 * t, ry + 1.32, 2.58 + 0.84 * t, 0.1, 0.4, 0.03, 0.25, 1, k % 3 ? 0x9aa6a8 : 0xb89a7a, 0.4);
    }
    // forked sticks at the lip, two poles out over the river, their lines down to the corks
    for (const [sx0, sz0, tx, tz] of [
      [-1.6, -2.4, -5.6, -6.6],
      [-0.4, -3.2, -3.8, -7.6],
    ] as [number, number, number, number][]) {
      const sy = h(sx0, sz0);
      m.rod([sx0, sy - 0.2, sz0], [sx0, sy + 0.7, sz0], 0.03, 0.025, 4, TIMBER, 0);
      const tip: V3 = [tx, sy + 2.2, tz];
      m.rod([sx0 + 0.5, sy + 0.1, sz0 + 0.6], tip, 0.022, 0.008, 4, 0xa88a58, 0);
      const wy = RIVER_Y - gy + 0.03;
      m.rod(tip, [tx, wy, tz], 0.004, 0.004, 3, 0xd8d2c4, 0);
      m.blob(tx, wy + 0.03, tz, 0.05, 0.05, 0.05, 5, 2, 0xa83a2a, 0.3);
    }
    // the skiff, afloat on its painter
    const wy = RIVER_Y - gy + 0.04;
    m.push().translate(-6.6, wy, -5.4).rotate(0, 0.9, 0.03);
    for (let k = 0; k < 3; k++) m.box(-0.3 + k * 0.3, 0.05, -0.1, 0.29, 0.05, 3.0, shade(0x6a5a48, 0.85 + 0.15 * k), 0);
    for (const sx of [-1, 1]) {
      m.box(sx * 0.5, 0.24, -0.1, 0.05, 0.36, 3.0, shade(0x4f6a5a, 0.9 + 0.1 * sx), 0);
      beam(m, [sx * 0.5, 0.24, 1.4], [0, 0.3, 2.1], 0.05, 0.36, shade(0x4f6a5a, 0.95), 0);
      m.box(sx * 0.53, 0.42, -0.1, 0.06, 0.05, 3.0, 0x3a3a34, 0);
    }
    m.box(0, 0.24, -1.6, 1.0, 0.36, 0.05, 0x4f6a5a, 0);
    for (const tz of [-0.7, 0.6]) tbox(m, 0, 0.3, tz, 0.96, 0.04, 0.24, shade(PLANK, 0.85));
    m.rod([-0.3, 0.34, -1.4], [0.2, 0.36, 1.5], 0.022, 0.022, 4, WOOD.tan, 0);
    tbox(m, 0.22, 0.36, 1.6, 0.14, 0.02, 0.4, WOOD.tan);
    m.cyl(0.2, 0.08, 0.3, -1.1, 0.13, 0.15, 7, shade(TIN, 0.6), 0.5);
    m.pop();
    const sty = h(-2.6, -1.6);
    trod(m, [-2.6, sty - 0.3, -1.6], [-2.6, sty + 0.6, -1.6], 0.04, 0.035, TIMBER);
    rope(
      m,
      [
        [-2.6, sty + 0.5, -1.6],
        [-3.8, h(-3.8, -2.6) + 0.08, -2.6],
        [-4.8, h(-4.8, -3.6) + 0.06, -3.6],
        [-5.4, wy + 0.3, -4.2],
      ],
      0.014,
      ROPE,
      3,
    );
  });
  keep.push({ x: 288.3, z: 318.4, r: 5.2 });
}

/** Everything on the floor of the Sorrow that is not a camp: wrecks, claims, graves, the railroad's leavings, the Tin Hand's pickets. */
function buildFloor(d: Dresser, keep: KeepOut[]): void {
  sluiceClaim(d, keep);
  wreckedBoxcar(d, keep, 262.5, 238.5, 0.05);
  drownedWagon(d, keep);
  widowsShrine(d, keep);
  fishingCamp(d, keep);
  cattleBones(d, keep);
  chimneyRuin(d, keep);
  cottonwoodGrave(d, keep);
  // the linemen's shacks at the two portals, doors to the track
  linemanShack(d, keep, 435.5, 191.5, Math.PI / 2, 1);
  linemanShack(d, keep, 106, 397.5, -Math.PI / 2, 2);
  // ties and spare rail along the line, ten metres off it
  for (const [x, z, yaw, seed] of [
    [405.7, 158.2, -1.75, 1],
    [312.1, 176.9, -1.23, 2],
    [293.8, 204.7, -1.21, 3],
    [249.3, 282.7, -0.12, 4],
    [207.6, 355.3, -1.2, 5],
    [166.9, 359.2, -1.44, 6],
    [90.3, 379.2, -0.49, 7],
  ] as [number, number, number, number][])
    tieStack(d, keep, x, z, yaw, seed);
  // pickets at the fires the Tin Hand keep on open sand
  tinPicket(d, keep, 366, 242, 350, 242, 51);
  tinPicket(d, keep, 354, 276, 336, 276, 52);
  tinPicket(d, keep, 96, 312, 96, 325, 53, 'houses-held'); // (at the foot of the Hanging Houses)
  tinPicket(d, keep, 468.3, 162.3, 468.3, 175, 54);
  tinPicket(d, keep, 72, 406, 97, 400, 55);
  tinPicket(d, keep, 24, 434, 50, 425, 56);
}

export const tinCamps = [buildNarrows, buildWidowsBend, buildGateRock] as const;

export function buildCanyonCamps(d: Dresser, keep: KeepOut[]): void {
  registerCampKinds(d);
  buildRosa(d, keep);
  for (const camp of tinCamps) camp(d, keep);
  buildFloor(d, keep);
  // Widow's Needle to Rosa's terrace, and the ford under Gate Rock
  footbridge(d, keep, 298.8, 268.3, 323.2, 295.0, { e0: 1.8, e1: 1.0, lamps: [true, false], seed: 1 });
  footbridge(d, keep, 149.3, 306, 152.1, 337.9, { e0: 1.6, e1: 1.6, lamps: [true, true], seed: 2 });
}
