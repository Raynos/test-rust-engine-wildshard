// The ruin on top of Mission Butte: the church and its bell tower, the
// atrium the sunset falls into, the cloister and its well, and what the
// Deacon's flock has made of them. The butte's top is flat (y 336) and about
// 28 m in radius; everything here stays inside 26 m of its centre.
//
// The way through it: the Penitents' Stair comes up out of the ground at the
// cloister's north-west corner, against the nave's south wall. West round the
// corner is the atrium and the great west front; through its door the nave
// runs east to the sanctuary, under the tower where the Brass Bell hangs.
import { fieldStone } from '../props/nature.ts';
import { MISSION_TOP } from '../place-data.ts';
export { MISSION_TOP } from '../place-data.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Hinges } from '../hinges.ts';
import type { Dresser } from '../dress.ts';
import { MISSION } from '../mission.ts';
import { TOWER_BELL } from '../mission-bell.ts';
import type { KeepOut } from '../scatter.ts';
import { lanternBody } from '../props/town.ts';
import { gravePiece } from './graves.ts';
import { mbox, plasterFace, slab } from '../props/joinery.ts';
import { CLAY, LIME, brokenWindow, courtyard, gableBell, naveFace } from './mission-front.ts';
import { ADOBE, BRASS, CLOTH, EMBER, FLAME, IRON, STONE, STONE_D, STONE_L, TIMBER, TORCH, banner, candle, skull, strip } from './mission.ts';
import { buildGarth } from './garth.ts';
import { buildWellHead } from './well-head.ts';

const WALL = 0.9;
const TILE: Col = 0x8f3f2a;
const PLASTER: Col = 0xb97243;
const SOOT: Col = 0x3a2a22;

interface Opening {
  /** Metres along the wall. */
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  brokenArch?: boolean;
}

/**
 * A ruined adobe wall from A to B: built in 0.8 m columns so its top can be
 * broken to any profile, with a stone footing, plaster that has fallen off in
 * sheets, and holes where windows and doors were.
 */
function wall(d: Dresser, ax: number, az: number, bx: number, bz: number, y: number, height: (u: number) => number, openings: Opening[] = [], th = WALL, seed = 1, finish?: 'nave' | 'gable' | 'dormitory'): void {
  const len = Math.hypot(bx - ax, bz - az);
  const yaw = Math.atan2(-(bz - az), bx - ax);
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const n = Math.max(1, Math.round(len / 0.8));
  const cw = len / n;
  const crown = openings.find(o => o.brokenArch);
  const cuts = Array.from({ length: n + 1 }, (_, i) => i * cw);
  // Cut the window to its measured jambs. Keep the original columns for collision.
  if (crown) cuts.push(crown.u0, crown.u1);
  cuts.sort((a, b) => a - b);
  d.place(
    mx,
    mz,
    yaw,
    (m) => {
      for (let i = 0; i < cuts.length - 1; i++) {
        const width = cuts[i + 1]! - cuts[i]!;
        const u = cuts[i]! + width / 2;
        const x = u - len / 2;
        let h = height(u);
        if (crown) {
          const past = Math.max(crown.u0 - u, u - crown.u1, 0);
          h = Math.min(h, crown.y0 + 3.08 + Math.floor(past * 3) * 0.34);
        }
        const belfry = finish === 'gable' && h > 10 && x < -0.9;
        if (belfry) {
          h = 8.9;
          m.push().translate(x, h, 0).rotate(0, -Math.PI / 2, 0);
          gableBell(m);
          m.pop();
        }
        if (h <= 0.05) continue;
        // The courtyard sees the gable end-on. Return the courses and
        // limewash over the exposed ends of each step of the parapet.
        if (finish === 'gable' && x < 0) {
          const ledge = i ? height(u - cw) : 0;
          if (h > ledge) {
            m.push().translate(x - width / 2 - 0.014, 0, 0).rotate(0, -Math.PI / 2, 0);
            naveFace(m, -th / 2, th / 2, ledge, h, 0, seed + i);
            m.pop();
          }
        }
        const k = hash1(i * 3.71 + seed * 11.3);
        const col = shade(finish ? CLAY : ADOBE, 0.86 + 0.2 * k);
        const op = openings.find((o) => u > o.u0 && u < o.u1);
        const piece = (y0: number, y1: number): void => {
          if (y1 - y0 < 0.08) return;
          // the brick core where it shows (the broken top, the ends where the wall steps), and a skin of plaster on both faces:
          // stained at the foot, cracked, fallen under the crest and in patches to the courses behind
          slab(m, x, (y0 + y1) / 2, 0, width + 0.02, y1 - y0, th, shade(col, 0.86), y0 > 0.01 ? 'xXyY' : 'xXY');
          for (const s of [1, -1] as const) {
            if (s === 1 && (finish === 'nave' || (finish === 'dormitory' && x > 1.4 && x < 6.6))) naveFace(m, x - width / 2, x + width / 2, y0, y1, th / 2, seed);
            else plasterFace(m, x - width / 2 - 0.01, x + width / 2 + 0.01, y0, y1, (s * th) / 2, s, { plaster: finish ? LIME : PLASTER, brick: finish ? CLAY : ADOBE, seed, crest: y1 > h - 0.01, bare: finish ? 0.69 : 0.3, stainH: 1.5 });
          }
        };
        if (op) {
          piece(0, Math.min(h, op.y0));
          if (h > op.y1 + 0.25) piece(op.y1, h);
        } else piece(0, h);
        // footing
        if (!op || op.y0 > 0.3) mbox(m, x, 0.2, 0, width + 0.02, 0.56, th + 0.24, shade(STONE_D, 0.9 + 0.2 * k));
        // the broken top: a course or two of loose brick
        if (!belfry && (!op || h > op.y1 + 0.25) && width > 0.22) {
          if (finish === 'dormitory' && x > 1.4 && x < 6.6) {
            // The exposed lintel has lost its front corner. Lay the broken
            // pieces across the bed rather than leaving a level coping.
            m.push().translate(x - 0.14, h + 0.052, -0.022).rotate(-0.074, k * 0.36, -0.11);
            mbox(m, 0, 0, 0, width * 0.62, 0.167, 0.58, CLAY);
            mbox(m, 0.328, -0.037, -0.074, 0.183, 0.119, 0.402, 0x77382b);
            m.pop();
            continue;
          }
          if (k > 0.3) mbox(m, x + 0.08 * (k - 0.5), h + 0.09, 0.05 * (k - 0.5), width * (0.5 + 0.4 * k), 0.18, th * 0.8, shade(finish ? CLAY : ADOBE, 0.74 + 0.2 * k));
          if (k > 0.72) mbox(m, x - 0.1, h + 0.27, 0, width * 0.4, 0.18, th * 0.6, shade(finish ? CLAY : ADOBE, 0.7));
        }
      }
      // lintels and sills
      for (const o of openings) {
        const x = (o.u0 + o.u1) / 2 - len / 2;
        const w = o.u1 - o.u0;
        if (o.brokenArch) brokenWindow(m, x, o.y0, w, th);
        else if (height((o.u0 + o.u1) / 2) > o.y1 + 0.25) m.box(x, o.y1 + 0.1, 0, w + 0.5, 0.22, th + 0.1, TIMBER, 0);
        if (o.y0 > 0.3) mbox(m, x, o.y0 - 0.06, 0, w + 0.3, 0.14, th + 0.16, STONE_L);
      }
    },
    y,
  );
  // colliders: runs of columns between openings that reach the ground
  let run0 = 0;
  const flush = (u1: number, hMax: number): void => {
    if (u1 - run0 > 0.2 && hMax > 0.3) d.solid(mx, mz, yaw, y, (run0 + u1) / 2 - len / 2, hMax / 2, 0, (u1 - run0) / 2, hMax / 2, th / 2);
  };
  let hMax = 0;
  for (let i = 0; i <= n; i++) {
    const u = (i + 0.5) * cw;
    const door = i < n ? openings.find((o) => u > o.u0 && u < o.u1 && o.y0 < 0.3) : undefined;
    const h = i < n ? height(u) : 0;
    // split at doors, at gaps, and where the height steps a lot (so nobody stands on air)
    if (i === n || door || h < 0.3 || Math.abs(h - hMax) > 1.6) {
      flush(i * cw, hMax);
      run0 = door || h < 0.3 ? (i + 1) * cw : i * cw;
      hMax = door || h < 0.3 ? 0 : h;
    } else hMax = Math.max(hMax, h);
  }
}

/** A buttress leaning on a wall at (x, z); `yaw` points away from the wall. */
function buttress(d: Dresser, x: number, z: number, yaw: number, y: number, h: number): void {
  d.place(
    x,
    z,
    yaw,
    (m) => {
      m.taper(0, 0, 0.75, 1.3, h * 0.55, 1.5, 0.9, 0.62, shade(CLAY, 0.9), 0);
      m.taper(0, h * 0.55, 0.47, 1.17, h * 0.45, 0.93, 0.85, 0.4, shade(CLAY, 0.98), 0);
      mbox(m, 0, 0.22, 0.8, 1.5, 0.5, 1.7, STONE_D);
    },
    y,
  );
  d.solid(x, z, yaw, y, 0, h * 0.3, 0.7, 0.65, h * 0.3, 0.75);
}

/** A round arch of voussoirs in the plane of local x, spanning `w`, springing at `spring`. */
function archX(m: MeshBuilder, x: number, spring: number, z: number, w: number, depth: number, col: Col, n = 11): void {
  const R = w / 2 + 0.2;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI;
    m.push().translate(x + Math.cos(a) * R, spring + Math.sin(a) * R, z).rotate(0, 0, a - Math.PI / 2);
    mbox(m, 0, 0, 0, (Math.PI * R) / n + 0.05, 0.44, depth, shade(i === (n - 1) / 2 ? STONE_L : col, 0.88 + 0.2 * hash1(i * 3.3 + x)));
    m.pop();
  }
}

/** A pew, whole or broken, running along local x. */
function pew(m: MeshBuilder, x: number, z: number, yaw: number, broken = false): void {
  if (!broken && gravePiece(m, 'pew', x, 0, z, yaw)) return;
  m.push().translate(x, 0, z).rotate(0, yaw, broken ? 0.5 : 0);
  m.box(0, 0.43, 0, 2.5, 0.07, 0.42, TIMBER, 0);
  m.box(0, 0.8, -0.2, 2.5, 0.7, 0.06, shade(TIMBER, 0.85), 0);
  for (const sx of [-1.2, 1.2]) m.box(sx, 0.38, 0, 0.07, 0.76, 0.46, shade(TIMBER, 0.75), 0);
  m.pop();
}

/** An iron brazier on three legs, burning. */
function brazier(d: Dresser, x: number, z: number, y: number, radius = 12): void {
  d.place(
    x,
    z,
    hash1(x + z) * 3,
    (m) => {
      m.taper(0, 0.62, 0, 0.5, 0.3, 0.5, 1.7, 1.7, IRON, 0.3);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        m.rod([Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4], [Math.cos(a) * 0.2, 0.66, Math.sin(a) * 0.2], 0.025, 0.025, 4, IRON, 0.3);
      }
      m.blob(0, 0.96, 0, 0.3, 0.1, 0.3, 6, 2, EMBER, 0);
      m.blob(0.04, 1.14, 0, 0.15, 0.24, 0.15, 5, 3, FLAME, 0);
      m.blob(-0.07, 1.26, 0.05, 0.08, 0.16, 0.08, 4, 2, FLAME, 0);
    },
    y,
  );
  d.post(x, y, z, 0.42, 1.0);
  d.lamps.push({ pos: new THREE.Vector3(x, y + 1.5, z), color: TORCH, radius, flicker: 0.3 });
}

/** The flock's bell-tree: a gallows of small brass bells and rags. */
function bellTree(d: Dresser, x: number, z: number, yaw: number, y: number): void {
  d.place(
    x,
    z,
    yaw,
    (m) => {
      m.rod([0, -0.3, 0], [0.06, 3.3, 0], 0.07, 0.055, 5, TIMBER, 0);
      m.rod([-1.0, 2.9, 0], [1.05, 3.05, 0], 0.045, 0.04, 4, shade(TIMBER, 0.85), 0);
      m.rod([0.04, 2.2, 0], [0.7, 2.98, 0], 0.03, 0.03, 4, shade(TIMBER, 0.8), 0);
      for (let i = 0; i < 4; i++) {
        const bx = -0.85 + i * 0.56;
        const drop = 0.35 + 0.3 * hash1(i * 4.1 + x);
        m.rod([bx, 2.96, 0], [bx, 2.96 - drop, 0], 0.008, 0.008, 3, 0x9a8a70, 0);
        m.taper(bx, 2.96 - drop - 0.22, 0, 0.2, 0.22, 0.2, 0.4, 0.4, BRASS, 0.4);
        m.blob(bx, 2.96 - drop - 0.2, 0.1, 0.025, 0.025, 0.01, 4, 2, [2.6, 1.9, 0.6], 0);
      }
      strip(m, -0.5, 2.5, 0.02, 0.2, 0.7, 0.02);
      strip(m, 0.75, 2.45, 0.02, 0.16, 0.5, 0.02, shade(CLOTH, 0.8));
      skull(m, 0.03, 3.3, 0.02, 1.1);
    },
    y,
  );
  d.post(x, y, z, 0.16, 3);
}

// ====================================================================== the church

function church(d: Dresser, y: number): void {
  const N = MISSION_TOP.nave;
  const len = N.x1 - N.x0;
  const cz = (N.z0 + N.z1) / 2;

  // ---- the long walls: the north one stands nearly whole, the south has come down in the middle
  const north = (u: number): number => 5.9 + 0.5 * Math.sin(u * 0.9) + (u > 3 && u < 7.5 ? -2.4 * Math.sin(((u - 3) / 4.5) * Math.PI) : 0);
  const south = (u: number): number => (u > 6.2 && u < 10.8 ? 0.9 + 0.7 * hash1(Math.floor(u / 0.8) * 3.3) : 5.4 - 0.9 * Math.exp(-((u - 6.2) ** 2) / 6) - 1.2 * Math.exp(-((u - 10.8) ** 2) / 6) + 0.3 * Math.sin(u * 1.7));
  const windows = (us: number[]): Opening[] => us.map((u) => ({ u0: u - 0.65, u1: u + 0.65, y0: 2.4, y1: 4.6 }));
  const far = windows([4.4, 9.4, 14.4]);
  far[1] = { u0: 8.05, u1: 10.75, y0: 0.85, y1: 6.6, brokenArch: true };
  wall(d, N.x0 - WALL, N.z0 - WALL / 2, N.x1 + WALL, N.z0 - WALL / 2, y, north, far, WALL, 1, 'nave');
  wall(d, N.x0 - WALL, N.z1 + WALL / 2, N.x1 + WALL, N.z1 + WALL / 2, y, south, windows([3.6, 14.2]), WALL, 2, 'nave');
  for (const u of [1.8, 6.27, 11.9, 15.6]) buttress(d, N.x0 + u, N.z0 - WALL, Math.PI, y, 4.6);
  for (const u of [1.2, 12.4, 15.6]) buttress(d, N.x0 + u, N.z1 + WALL, 0, y, 4.2);

  // ---- the east wall, behind the altar: whole, with the tower built against its back
  wall(d, N.x1 + WALL / 2, N.z0 - WALL, N.x1 + WALL / 2, N.z1 + WALL, y, (u) => 7.6 + 1.6 * Math.max(0, 1 - Math.abs(u - 5.1) / 4.2), [], WALL, 3);

  // ---- the west front: a stepped gable with the great door, a round window, and two niches
  const fx = N.x0 - WALL / 2;
  const fw = N.z1 - N.z0 + 2 * WALL;
  const front = (u: number): number => {
    const a = Math.abs(u - fw / 2);
    return a < 1.7 ? 10.4 : a < 3.3 ? 8.9 : a < 4.6 ? 7.4 : 6.2;
  };
  wall(
    d,
    fx,
    N.z1 + WALL,
    fx,
    N.z0 - WALL,
    y,
    front,
    [
      { u0: fw / 2 - 1.35, u1: fw / 2 + 1.35, y0: 0, y1: 3.2 },
      // the round window: a square hole behind its ring, so the low sun comes down the nave
      { u0: fw / 2 - 0.74, u1: fw / 2 + 0.74, y0: 5.86, y1: 7.34 },
    ],
    WALL + 0.1,
    4,
    'gable',
  );
  d.place(
    fx,
    cz,
    -Math.PI / 2, // local +z = west, toward the atrium; local x runs north
    (m) => {
      const zf = WALL / 2 + 0.1;
      // door surround: jambs, a round arch over the timber lintel, the tympanum bricked
      for (const sx of [-1, 1]) {
        mbox(m, sx * 1.6, 1.6, zf, 0.5, 3.2, 0.36, STONE);
        mbox(m, sx * 1.6, 3.28, zf, 0.62, 0.18, 0.46, STONE_L);
        mbox(m, sx * 1.6, 0.2, zf, 0.66, 0.4, 0.5, STONE_D);
      }
      archX(m, 0, 3.36, zf, 2.7, 0.4, STONE);
      // one leaf of the door still hangs; the other lies in the dust
      m.push().translate(-1.3, 0, zf - 0.3).rotate(0, 0.9, 0);
      if (!gravePiece(m, 'nave_door', 0.62, 0, 0, 0)) {
        m.box(0.62, 1.55, 0, 1.24, 3.1, 0.1, TIMBER, 0);
        for (let i = 0; i < 3; i++) m.box(0.62, 0.5 + i * 1.05, 0.06, 1.2, 0.09, 0.03, IRON, 0.3);
      }
      m.pop();
      m.push().translate(1.9, 0.08, 2.4).rotate(-Math.PI / 2 + 0.06, 0.3, 0);
      if (!gravePiece(m, 'nave_door', 0, 0, 0, 0)) {
        m.box(0, 1.55, 0, 1.24, 3.1, 0.1, shade(TIMBER, 0.85), 0);
      }
      m.pop();
      // the round window, its rim of brick, the sun coming through it
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        m.push().translate(Math.cos(a) * 1.05, 6.6 + Math.sin(a) * 1.05, zf - 0.05).rotate(0, 0, a);
        mbox(m, 0, 0, 0, 0.3, 0.46, 0.3, shade(i % 2 ? STONE : STONE_L, 0.95));
        m.pop();
      }
      for (const a of [0, Math.PI / 2]) {
        m.push().translate(0, 6.6, zf - 0.08).rotate(0, 0, a);
        m.box(0, 0, 0, 1.7, 0.06, 0.06, IRON, 0.3);
        m.pop();
      }
      // niches either side, a saint in one, the other empty
      for (const sx of [-1, 1]) {
        m.box(sx * 3.45, 4.2, zf - 0.02, 0.9, 1.7, 0.1, 0x241a16, 0);
        mbox(m, sx * 3.45, 3.28, zf + 0.06, 1.1, 0.14, 0.3, STONE_L);
        archX(m, sx * 3.45, 5.05, zf, 0.66, 0.2, STONE, 7);
      }
      if (!gravePiece(m, 'praying_saint', -3.45, 3.36, zf + 0.12, 0)) {
        m.taper(-3.45, 3.36, zf + 0.06, 0.36, 1.1, 0.26, 0.6, 0.7, PLASTER, 0);
        m.blob(-3.45, 4.6, zf + 0.06, 0.12, 0.14, 0.12, 5, 3, PLASTER, 0);
      }
      // string courses and the cross on the gable
      mbox(m, 0, 5.2, zf, fw, 0.16, 0.2, STONE_L);
      mbox(m, 0, 8.25, zf, 5.8, 0.14, 0.2, STONE_L);
      m.box(0, 11.4, 0, 0.16, 1.9, 0.16, IRON, 0.3);
      m.box(0, 11.75, 0, 0.9, 0.14, 0.14, IRON, 0.3);
      // the flock's colours down the front
      banner(m, -2.55, 8.2, zf + 0.12, 0.9, 3.4);
      banner(m, 2.55, 8.2, zf + 0.12, 0.9, 3.0);
    },
    y,
  );
  for (const sx of [-1, 1]) buttress(d, fx - WALL / 2 - 0.05, cz + sx * (fw / 2 - 0.5), -Math.PI / 2, y, 5.4);

  // ---- the roof: gone, but for the vigas at the east end and what fell
  d.place(
    N.x0,
    cz,
    0,
    (m) => {
      const half = (N.z1 - N.z0) / 2 + 0.7;
      // The last two vigas fell with the crown of the nave window.
      for (let i = 0; i < 4; i++) {
        const x = len - 0.9 - i * 1.5;
        m.rod([x, 5.7 + 0.1 * hash1(i), -half], [x + 0.1 * (hash1(i * 3) - 0.5), 5.75, half], 0.13, 0.12, 6, shade(i % 3 ? TIMBER : SOOT, 0.9 + 0.3 * hash1(i * 2.2)), 0);
      }
      // a patch of plank and tile still on them
      m.box(len - 2.4, 5.94, -1.0, 3.3, 0.07, 4.6, shade(TIMBER, 0.75), 0);
      for (let i = 0; i < 5; i++) m.box(len - 3.6 + i * 0.6, 6.02, -1.3, 0.56, 0.08, 3.6, shade(TILE, 0.85 + 0.25 * hash1(i * 6.1)), 0);
      // fallen: charred beams across the floor, at the sides, never in the middle
      m.rod([4.5, 0.14, -half + 0.9], [8.6, 0.16, -half + 1.7], 0.14, 0.12, 6, SOOT, 0);
      m.rod([8.2, 0.14, half - 0.7], [11.4, 0.75, half - 0.5], 0.13, 0.12, 6, SOOT, 0);
      m.rod([2.2, 0.14, half - 1.5], [5.0, 0.14, half - 0.6], 0.12, 0.11, 6, shade(TIMBER, 0.7), 0);
      // rubble where the south wall came down
      for (let i = 0; i < 16; i++) {
        const rx = 6.2 + 4.4 * hash1(i * 2.7);
        const rz = half - 0.4 - 1.5 * hash1(i * 5.9) ** 2;
        const s = 0.2 + 0.32 * hash1(i * 9.3);
        m.push().translate(rx, s * 0.4, rz).rotate(hash1(i) * 2, hash1(i * 3) * 6, 0);
        mbox(m, 0, 0, 0, s * 1.6, s, s * 1.1, shade(ADOBE, 0.72 + 0.3 * hash1(i * 4.4)));
        m.pop();
      }
    },
    y,
  );

  // ---- the floor: flags, some heaved, a long ox-blood runner up the aisle
  for (let ix = 0; ix < len; ix++) {
    for (let iz = 0; iz < 8; iz++) {
      const k = hash1(ix * 7.3 + iz * 13.1);
      if (k < 0.12) continue;
      d.put('mission_flag', N.x0 + 0.5 + ix * 1.0, y + 0.012 + (k > 0.94 ? 0.05 : 0), N.z0 + 0.55 + iz * 1.04, (k > 0.94 ? 0.2 : 0) + (k - 0.5) * 0.04, 1, 0.8 + 0.3 * k, 1, k > 0.94 ? 0.05 : 0);
    }
  }
  d.place(N.x0 + 6.2, cz, 0, (m) => {
    m.box(0, 0.05, 0, 11.4, 0.03, 1.5, CLOTH, 0);
    for (const s of [-1, 1]) m.box(0, 0.055, s * 0.68, 11.4, 0.03, 0.1, BRASS, 0.2);
  }, y);

  // ---- pews pushed to the walls: cover at the sides, the middle left to fight in
  d.place(
    N.x0,
    cz,
    0,
    (m) => {
      const zs = (N.z1 - N.z0) / 2 - 0.75;
      pew(m, 2.6, -zs, 0);
      pew(m, 5.6, -zs + 0.1, 0.06);
      pew(m, 9.8, -zs, -0.05);
      pew(m, 3.0, zs, Math.PI);
      pew(m, 10.4, zs - 0.4, Math.PI + 0.3, true);
      pew(m, 7.6, -zs + 0.9, 0.6, true);
    },
    y,
  );
  const zs = (N.z1 - N.z0) / 2 - 0.75;
  for (const [px, pz] of [
    [2.6, -zs],
    [5.6, -zs],
    [9.8, -zs],
    [3.0, zs],
  ] as const)
    d.solid(N.x0 + px, cz + pz, 0, y, 0, 0.45, 0, 1.25, 0.45, 0.28);

  // ---- the sanctuary: two steps, the altar, the retablo up the east wall, candles by the hundred
  const A = MISSION_TOP.altar;
  d.place(
    N.x1,
    cz,
    -Math.PI / 2, // local +z = west, down the nave; local x runs north
    (m) => {
      const w = N.z1 - N.z0;
      mbox(m, 0, 0.09, 2.1, w, 0.18, 4.2, STONE);
      mbox(m, 0, 0.27, 1.8, w, 0.18, 3.6, STONE_L);
      // the altar: a stone table, its cloth, the Deacon's ledger and a hand bell
      if (!gravePiece(m, 'high_altar', 0, 0.36, 1.8, 0)) {
        mbox(m, 0, 0.86, 1.8, 2.8, 1.0, 1.0, shade(STONE, 0.94));
        mbox(m, 0, 1.39, 1.8, 3.1, 0.07, 1.16, STONE_L);
        m.box(0, 1.2, 2.32, 2.6, 0.5, 0.03, CLOTH, 0);
      }
      m.taper(0.9, 1.43, 1.8, 0.2, 0.24, 0.2, 0.4, 0.4, BRASS, 0.4);
      // the retablo: three tiers of carved wood, the gilt mostly gone, a figure in every niche but one
      m.box(0, 4.0, 0.22, 5.6, 7.0, 0.3, 0x6a3220, 0);
      for (let tier = 0; tier < 3; tier++) {
        const ty = 0.9 + tier * 2.2;
        m.box(0, ty + 2.0, 0.42, 5.8 - tier * 0.5, 0.16, 0.34, BRASS, 0.3);
        for (let c = -1; c <= 1; c++) {
          if (tier === 2 && c !== 0) continue;
          const nx = c * 1.8;
          m.box(nx, ty + 1.0, 0.39, 1.1, 1.7, 0.08, tier === 2 ? 0x7a2a1e : 0x1d3a44, 0);
          m.box(nx, ty + 1.92, 0.4, 1.3, 0.14, 0.1, BRASS, 0.3);
          for (const s of [-1, 1]) m.cyl(nx + s * 0.66, ty + 0.1, ty + 1.9, 0.44, 0.07, 0.06, 6, shade(BRASS, 0.8), 0.3);
          if (tier === 1 && c === 1) continue;
          if (tier === 2 || !gravePiece(m, 'praying_saint', nx, ty + 0.2, 0.62, 0)) {
            m.taper(nx, ty + 0.2, 0.46, 0.34, 0.95, 0.24, 0.6, 0.7, tier === 2 ? [1.8, 1.3, 0.5] : shade(PLASTER, 0.8 + 0.1 * c), 0);
            m.blob(nx, ty + 1.28, 0.46, 0.11, 0.13, 0.11, 5, 3, tier === 2 ? [2.2, 1.6, 0.6] : PLASTER, 0);
          }
        }
      }
      m.taper(0, 7.5, 0.3, 4.6, 1.2, 0.3, 0.3, 1, 0x6a3220, 0);
      m.blob(0, 8.0, 0.48, 0.34, 0.34, 0.04, 8, 2, [2.4, 1.7, 0.5], 0);
      // (the bell rope hangs at -3.02, 0.5, down through the wall from the tower: it moves, so it is in props/held.ts)
      // candle banks either side of the altar
      for (const sx of [-1, 1]) {
        for (let r = 0; r < 3; r++) m.box(sx * 2.9, 0.5 + r * 0.26, 1.0 + r * 0.22, 1.5, 0.05, 0.22, IRON, 0.3);
        for (let i = 0; i < 18; i++) {
          const r = i % 3;
          candle(m, sx * 2.9 - 0.65 + ((i / 3) | 0) * 0.26, 0.53 + r * 0.26, 1.0 + r * 0.22, 0.08 + 0.14 * hash1(i * 3.1 + sx), hash1(i * 7.7 + sx) > 0.2);
        }
      }
      for (let i = 0; i < 9; i++) {
        const x = -1.2 + i * 0.3, z = 1.46 + 0.09 * (i % 2);
        const h = 0.1 + 0.16 * hash1(i * 5.3);
        if (!gravePiece(m, 'votive', x, 1.43, z, 0, [1, h / 0.22, 1])) candle(m, x, 1.43, z, h);
      }
    },
    y,
  );
  d.solid(N.x1, cz, 0, y, -1.8, 0.18, 0, 1.8, 0.18, (N.z1 - N.z0) / 2);
  d.solid(A.x, A.z, 0, y, 0, 0.9, 0, 0.55, 0.55, 1.5);
  d.lamps.push({ pos: new THREE.Vector3(A.x - 0.9, y + 2.4, A.z), color: 0xffb468, radius: 15, flicker: 0.15 });
  brazier(d, N.x0 + 4.1, N.z0 + 1.0, y, 11);
  brazier(d, N.x0 + 11.2, N.z1 - 1.0, y, 11);
}

// ====================================================================== the bell tower
function tower(d: Dresser, y: number): void {
  const T = MISSION_TOP.tower;
  const W = T.half * 2;
  d.place(
    T.x,
    T.z,
    0,
    (m) => {
      // the shaft: three stages, each a little narrower, a string course between
      const stage = (y0: number, h: number, w: number, k: number): void => {
        mbox(m, 0, y0 + h / 2, 0, w, h, w, shade(ADOBE, k));
        mbox(m, 0, y0 + h + 0.09, 0, w + 0.3, 0.2, w + 0.3, STONE_L);
        // plaster fields and slit windows on each face
        for (let f = 0; f < 4; f++) {
          m.push().rotate(0, (f * Math.PI) / 2, 0);
          plasterFace(m, -w / 2, w / 2, y0, y0 + h, w / 2 + 0.002, 1, { plaster: shade(PLASTER, 0.96), brick: shade(ADOBE, k), seed: Math.round(f * 7 + y0 * 3), bare: 0.32, stainH: y0 < 1 ? 1.5 : 0 });
          m.box(0, y0 + h * 0.6, w / 2 + 0.03, 0.34, 1.3, 0.06, 0x17100e, 0);
          m.pop();
        }
      };
      mbox(m, 0, 0.4, 0, W + 0.6, 0.8, W + 0.6, STONE_D);
      stage(0.8, 5.4, W, 0.94);
      stage(6.4, 4.6, W - 0.4, 1.0);
      stage(11.2, 2.6, W - 0.8, 0.96);
      // the belfry: four corner piers, an arch on every side, the Brass Bell in the middle of it
      const by = 14.0;
      const bw = W - 0.9;
      if (!gravePiece(m, 'belfry', 0, by, 0, 0)) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) mbox(m, sx * (bw / 2 - 0.5), by + 1.7, sz * (bw / 2 - 0.5), 1.0, 3.4, 1.0, shade(ADOBE, 0.98));
        for (let f = 0; f < 4; f++) {
          m.push().rotate(0, (f * Math.PI) / 2, 0);
          archX(m, 0, by + 2.3, bw / 2 - 0.5, bw - 2.2, 0.9, ADOBE, 9);
          mbox(m, 0, by + 0.5, bw / 2 - 0.5, bw - 2.0, 0.16, 0.5, STONE_L);
          m.pop();
        }
        mbox(m, 0, by + 4.25, 0, bw + 0.1, 1.0, bw + 0.1, shade(ADOBE, 0.92));
        mbox(m, 0, by + 4.85, 0, bw + 0.5, 0.22, bw + 0.5, STONE_L);
        // the bell: headstock, crown, waist, lip, and the low sun on its shoulder
        m.box(0, by + 3.35, 0, bw - 1.2, 0.3, 0.34, TIMBER, 0);
        d.hinges.piece(TOWER_BELL, m, true, () => {
          m.cyl(0, by + 2.95, by + 3.25, 0, 0.3, 0.2, 8, shade(BRASS, 0.8), 0.5);
          m.cyl(0, by + 1.85, by + 2.95, 0, 0.72, 0.42, 10, BRASS, 0.5);
          m.cyl(0, by + 1.3, by + 1.85, 0, 1.0, 0.72, 10, shade(BRASS, 1.1), 0.5);
          m.cyl(0, by + 1.18, by + 1.3, 0, 1.06, 1.0, 10, shade(BRASS, 0.9), 0.5);
          m.blob(-0.66, by + 2.2, 0.3, 0.1, 0.34, 0.08, 4, 3, [3.4, 2.4, 0.8], 0);
          m.blob(-0.9, by + 1.5, 0.36, 0.07, 0.16, 0.06, 4, 2, [3.0, 2.0, 0.6], 0);
          m.cyl(0, by + 0.9, by + 1.3, 0, 0.09, 0.05, 5, IRON, 0.4);
        });
        // the dome and its cross; a corner of the cornice gone
        m.cyl(0, by + 4.96, by + 6.3, 0, bw / 2 - 0.1, bw / 2 - 0.9, 8, shade(TILE, 0.95), 0);
        m.cyl(0, by + 6.3, by + 7.2, 0, bw / 2 - 0.9, 0.5, 8, TILE, 0);
        m.cyl(0, by + 7.2, by + 7.6, 0, 0.5, 0.2, 8, shade(TILE, 1.1), 0);
        m.blob(0, by + 7.8, 0, 0.26, 0.26, 0.26, 6, 4, BRASS, 0.4);
        m.box(0, by + 9.0, 0, 0.14, 2.2, 0.14, IRON, 0.3);
        m.box(0, by + 9.4, 0, 1.1, 0.14, 0.14, IRON, 0.3);
        mbox(m, bw / 2 + 0.1, by + 4.85, -bw / 2 - 0.1, 1.1, 0.3, 1.1, shade(ADOBE, 0.6));
      }
      // crows on the cornice
      for (let i = 0; i < 5; i++) {
        const a = hash1(i * 3.7) * Math.PI * 2;
        const cx = Math.cos(a) * (bw / 2 + 0.1) * (i % 2 ? 1 : 0.4);
        const cz = Math.sin(a) > 0 ? bw / 2 + 0.1 : -bw / 2 - 0.1;
        m.blob(cx, by + 5.1, cz, 0.09, 0.1, 0.16, 5, 3, 0x14110f, 0);
        m.blob(cx, by + 5.2, cz + 0.13, 0.05, 0.05, 0.06, 4, 2, 0x14110f, 0);
      }
    },
    y,
  );
  d.solid(T.x, T.z, 0, y, 0, 7, 0, T.half + 0.1, 7, T.half + 0.1);
  // a lantern left burning under the bell: the whole zone can find the mission after dark
  d.lamps.push({ pos: new THREE.Vector3(T.x, y + 15.0, T.z), color: 0xffb468, radius: 20, flicker: 0.1 });
}

// ====================================================================== the atrium

function atrium(d: Dresser, y: number): void {
  const C = MISSION_TOP.cross;
  // the atrium cross on its stepped base, where the sun sets behind it from the door
  d.place(
    C.x,
    C.z,
    0,
    (m) => {
      for (let i = 0; i < 3; i++) mbox(m, 0, 0.15 + i * 0.3, 0, 2.6 - i * 0.7, 0.3, 2.6 - i * 0.7, shade(STONE, 0.9 + 0.08 * i));
      mbox(m, 0, 2.9, 0, 0.36, 4.0, 0.36, STONE_L);
      mbox(m, 0, 3.9, 0, 0.36, 0.36, 1.9, STONE_L);
      mbox(m, 0, 4.92, 0, 0.5, 0.1, 0.5, STONE);
      // the flock have hung it with bells and tied it with red
      for (const s of [-1, 1]) {
        m.rod([0, 3.74, s * 0.8], [0, 3.2, s * 0.8], 0.008, 0.008, 3, 0x9a8a70, 0);
        m.taper(0, 3.0, s * 0.8, 0.18, 0.2, 0.18, 0.4, 0.4, BRASS, 0.4);
      }
      strip(m, 0.19, 2.2, 0, 0.02, 1.1, 0.3);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        candle(m, Math.cos(a) * 1.05, 0.3, Math.sin(a) * 1.05, 0.07 + 0.15 * hash1(i * 4.7), i % 4 !== 1);
      }
    },
    y,
  );
  d.solid(C.x, C.z, 0, y, 0, 0.45, 0, 1.3, 0.45, 1.3);
  d.post(C.x, y, C.z, 0.3, 4.6);

  // the flock's fire, and what they sit round it on
  const fx = 72.4;
  const fz = 227.2;
  d.place(
    fx,
    fz,
    0,
    (m) => {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        fieldStone(m, Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8, 0.2, 0.14, 0.17, shade(STONE_D, 0.8 + 0.3 * hash1(i)));
      }
      for (let i = 0; i < 4; i++) m.rod([Math.cos(i * 1.6) * 0.5, 0.08, Math.sin(i * 1.6) * 0.5], [-Math.cos(i * 1.6) * 0.3, 0.4, -Math.sin(i * 1.6) * 0.3], 0.07, 0.06, 5, SOOT, 0);
      m.blob(0, 0.2, 0, 0.42, 0.1, 0.42, 6, 2, EMBER, 0);
      m.blob(0, 0.55, 0, 0.22, 0.4, 0.22, 5, 3, FLAME, 0);
      m.blob(0.1, 0.8, -0.05, 0.12, 0.3, 0.12, 4, 3, FLAME, 0);
      // a pew for a bench, a sawn drum of column for a seat
      pew(m, 0.4, 2.1, Math.PI + 0.2);
      m.cyl(-2.0, 0, 0.5, 0.3, 0.36, 0.36, 8, STONE, 0);
      m.cyl(1.9, 0, 0.44, -0.9, 0.34, 0.34, 8, shade(STONE, 0.9), 0);
    },
    y,
  );
  d.fires.push(new THREE.Vector3(fx, y + 0.5, fz));
  d.lamps.push({ pos: new THREE.Vector3(fx, y + 1.1, fz), color: TORCH, radius: 16, flicker: 0.35 });
  d.post(fx, y, fz, 0.8, 0.3);

  bellTree(d, 81.6, 213.8, 0.9, y);
  bellTree(d, 75.4, 223.4, -0.5, y);
  bellTree(d, 70.2, 231.2, 2.0, y);
}

// ====================================================================== the cloister

function cloister(d: Dresser, y: number): void {
  const G = MISSION_TOP.garth;
  // ---- the arcade: the east walk still stands, the south walk is drums in the weeds
  const column = (m: MeshBuilder, x: number, z: number, h = 2.7): void => {
    mbox(m, x, 0.15, z, 0.74, 0.3, 0.74, STONE_D);
    m.cyl(x, 0.3, h, z, 0.27, 0.23, 8, shade(STONE, 0.92 + 0.14 * hash1(x * 3 + z)), 0);
    if (h > 2.6) mbox(m, x, h + 0.1, z, 0.7, 0.2, 0.7, STONE_L);
  };
  const ex = G.x1 + 0.3;
  d.place(
    0,
    0,
    0,
    (m) => {
      const n = 6;
      const step = (G.z1 - G.z0 - 1) / (n - 1);
      for (let i = 0; i < n; i++) column(m, ex, G.z0 + 0.5 + i * step);
      for (let i = 0; i < n - 1; i++) {
        if (i === 3) continue; // one arch has dropped out
        m.push().translate(ex, 0, G.z0 + 0.5 + (i + 0.5) * step).rotate(0, Math.PI / 2, 0);
        if (!gravePiece(m, 'cloister_arch', 0, 2.9, 0, 0)) {
          archX(m, 0, 2.9, 0, step - 0.75, 0.6, ADOBE, 9);
          mbox(m, 0, 2.9 + step / 2 + 0.36, 0, step + 0.1, 0.5, 0.6, shade(ADOBE, 0.9));
        }
        m.pop();
      }
      // the walk's back wall and what is left of its roof poles
      for (let i = 0; i < 5; i++) m.rod([ex, 4.3 + 0.1 * hash1(i), G.z0 + 1.4 + i * 3.3], [ex + 3.1, 4.5, G.z0 + 1.5 + i * 3.3], 0.09, 0.08, 5, shade(TIMBER, 0.8 + 0.3 * hash1(i * 2)), 0);
      // the south walk: three stumps, drums rolled where they fell
      for (let i = 0; i < 5; i++) {
        const x = G.x0 + 1 + i * 3.1;
        if (i % 2 === 0) column(m, x, G.z1 + 0.3, 0.8 + 1.1 * hash1(i * 5.5));
        else {
          m.push().translate(x + 0.4, 0.26, G.z1 - 0.7 - hash1(i) * 1.2).rotate(Math.PI / 2, 0.4 + i, 0);
          m.cyl(0, -0.5, 0.5, 0, 0.26, 0.24, 8, shade(STONE, 0.9), 0);
          m.pop();
        }
      }
    },
    y,
  );
  buildGarth(d, y, G.x0, G.z0, G.z1);
  {
    const n = 6;
    const step = (G.z1 - G.z0 - 1) / (n - 1);
    for (let i = 0; i < n; i++) d.post(ex, y, G.z0 + 0.5 + i * step, 0.34, 2.8);
  }
  d.post(G.x0 + 3.3, y, G.z1 - 4.25, 0.36, 2.4);
  // the walk's back wall, east of the columns
  wall(d, ex + 3.2, G.z0 - 0.5, ex + 3.2, G.z1 + 0.5, y, (u) => 3.6 + 0.9 * Math.sin(u * 0.7) - (u > 8 && u < 11 ? 2.2 : 0), [{ u0: 4.2, u1: 5.6, y0: 0, y1: 2.3 }], 0.7, 5);

  buildWellHead(d, y);

  // ---- the dormitory range, south: stubs of wall, a doorway, a cell with its cot
  wall(d, 80, 250.2, 96, 250.2, y, (u) => (u > 5 && u < 9.4 ? 0.7 : 2.6 + 1.1 * Math.sin(u * 0.8)), [{ u0: 11.6, u1: 12.9, y0: 0, y1: 2.2 }], 0.7, 6, 'dormitory');
  wall(d, 86, 250.5, 86, 255.2, y, (u) => 2.4 - u * 0.3, [], 0.6, 7);
  wall(d, 92, 250.5, 92, 254.8, y, (u) => 1.9 - u * 0.25, [], 0.6, 8);
  d.place(89, 252.6, 0, (m) => {
    m.box(0, 0.3, 0, 0.9, 0.08, 1.9, TIMBER, 0);
    for (const sx of [-0.4, 0.4]) for (const sz of [-0.9, 0.9]) m.box(sx, 0.15, sz, 0.07, 0.3, 0.07, TIMBER, 0);
    m.box(0, 0.36, 0.1, 0.8, 0.06, 1.5, shade(CLOTH, 0.7), 0);
  }, y);

  brazier(d, G.x0 + 7.4, G.z0 + 5.6, y, 12);
}

// ====================================================================== the stair mouth

function stairMouth(d: Dresser, y: number): void {
  // The stair comes up out of the ground heading north, from about (80, 236) to (82, 225.4).
  // A parapet down both sides of the well, an iron arch at the head of it.
  const pts: [number, number][] = [
    [80.1, 237.4],
    [79.7, 233.2],
    [80.2, 229.6],
    [81.4, 226.6],
  ];
  for (const side of [-1, 1]) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      const nx = (dz / l) * side * 2.75;
      const nz = (-dx / l) * side * 2.75;
      wall(d, a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz, y, (u) => 0.95 + 0.14 * Math.sin(u * 2 + i), [], 0.5, 9 + i + side);
    }
  }
  // closed across the low end, so the only way in is from the north
  wall(d, 77.3, 238.2, 82.9, 238.0, y, () => 1.0, [], 0.5, 15);
  d.place(
    81.9,
    225.9,
    0.42,
    (m) => {
      for (const sx of [-1, 1]) mbox(m, sx * 2.0, 1.4, 0, 0.3, 2.8, 0.3, STONE);
      for (let i = 0; i < 9; i++) {
        const a0 = (i / 9) * Math.PI;
        const a1 = ((i + 1) / 9) * Math.PI;
        m.rod([Math.cos(a0) * 2.0, 2.8 + Math.sin(a0) * 0.9, 0], [Math.cos(a1) * 2.0, 2.8 + Math.sin(a1) * 0.9, 0], 0.03, 0.03, 4, IRON, 0.3);
      }
      m.box(0, 4.05, 0, 0.06, 0.7, 0.06, IRON, 0.3);
      m.box(0, 4.15, 0, 0.4, 0.06, 0.06, IRON, 0.3);
      // a lantern hung in the arch, to find the way down by
      m.rod([0, 3.7, 0], [0, 3.2, 0], 0.01, 0.01, 3, IRON, 0.3);
      lanternBody(m, 0, 2.9, 0, true, 0, 1.15);
    },
    y,
  );
  for (const sx of [-1, 1]) d.post(81.9 + Math.cos(0.42) * 2.0 * sx, y, 225.9 - Math.sin(0.42) * 2.0 * sx, 0.2, 2.8);
  d.lamps.push({ pos: new THREE.Vector3(81.9, y + 2.9, 226.3), color: TORCH, radius: 9, flicker: 0.2 });
}

// ====================================================================== the rim

function rim(d: Dresser, y: number): void {
  // What is left of the wall round the top: a run here and there, never where the ground gives out.
  const R = 26.2;
  for (let i = 0; i < 26; i++) {
    const a0 = (i / 26) * Math.PI * 2;
    const a1 = ((i + 0.82) / 26) * Math.PI * 2;
    const k = hash1(i * 5.31);
    if (k < 0.42) continue;
    const ax = MISSION.cx + Math.cos(a0) * R;
    const az = MISSION.cz + Math.sin(a0) * R;
    const bx = MISSION.cx + Math.cos(a1) * R;
    const bz = MISSION.cz + Math.sin(a1) * R;
    // only on ground that is really the top, with a metre to spare outside it
    const ok = [0, 0.5, 1].every((u) => {
      const px = ax + (bx - ax) * u;
      const pz = az + (bz - az) * u;
      const ox = (px - MISSION.cx) * (1 + 1.2 / R) + MISSION.cx;
      const oz = (pz - MISSION.cz) * (1 + 1.2 / R) + MISSION.cz;
      return d.ground.heightAt(ox, oz) > MISSION.top - 0.6;
    });
    if (!ok) continue;
    wall(d, ax, az, bx, bz, y, (u) => 0.7 + 1.0 * hash1(Math.floor(u / 0.8) * 1.7 + i) * k, [], 0.6, 20 + i);
  }
}

export function buildMissionTop(d: Dresser, keep: KeepOut[]): void {
  const y = MISSION.top;
  keep.push({ x: MISSION.cx, z: MISSION.cz, r: 27 });
  d.kind(
    'mission_flag',
    (m) => {
      m.box(0, 0, 0, 0.94, 0.05, 0.98, 0x9a735a, 0);
    },
    'none',
    false,
    70,
  );
  church(d, y);
  courtyard(d, y);
  tower(d, y);
  atrium(d, y);
  cloister(d, y);
  stairMouth(d, y);
  rim(d, y);
}
