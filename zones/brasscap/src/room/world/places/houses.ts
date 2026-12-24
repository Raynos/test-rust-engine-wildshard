// The Hanging Houses. The rock is cut by the bake from world/houses.ts (the
// alcove, the chimney, the ledge to it); this file builds what the old people
// built in the alcove, and what the Tin Hand has bolted to the cliff under it:
// the ladders, the decks of the Walk, the powder hoist and the Landing.
import { tbox, trod } from '../props/joinery.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { HATCH_Z, HOUSES, LADDERS, hatchX } from '../houses.ts';
import type { Ladder } from '../houses.ts';
import { lanternBody } from '../props/town.ts';
import type { KeepOut } from '../scatter.ts';

const TIM: Col = 0x5c4230;
const TIM_D: Col = 0x3a2a1e;
const TIM_L: Col = 0x80603e;
const PLANK: Col = 0x8a6846;
const ROPE: Col = 0xa08c62;
const IRON: Col = 0x2c2826;
const RUST: Col = 0x6e4534;
const TIN: Col = 0x7c8086;
/** The old masonry: sandstone slabs in mud mortar, the same rock as the cliff. */
const MASON: Col = 0xa3623c;
const MASON_L: Col = 0xc07c4c;
const MASON_D: Col = 0x7a4630;
const DARK: Col = 0x1a1210;
const CLAY: Col = 0x9a5234;
const FLAME: Col = [6.8, 3.4, 1.0];
const LANTERN = 0xffa550;
/** Tin Hand colours: a grey rag with a black hand. */
const RAG: Col = 0x8e8a80;

const H = HOUSES;

/** Where the alcove's floor ends over the drop, by x (read off the bake). */
function lipZ(x: number): number {
  const pts: [number, number][] = [
    [78, 281.6],
    [84, 282.4],
    [88, 282.7],
    [92, 282.5],
    [96, 281.7],
    [100, 281.0],
    [104, 280.1],
    [108, 279.8],
    [113, 279.0],
  ];
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return pts[pts.length - 1]![1];
}

// ====================================================================== parts

/** A hanging lantern on its bail at (x, y, z) in the current frame; registers the light in world space. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, wx: number, wy: number, wz: number, radius = 11): void {
  lanternBody(m, x, y, z, true, 0.02, 0.9);
  d.lamps.push({ pos: new THREE.Vector3(wx, wy, wz), color: LANTERN, radius, flicker: 0.15 });
}

function crate(m: MeshBuilder, x: number, y: number, z: number, s = 0.7, yaw = 0, col: Col = PLANK): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.box(0, s / 2, 0, s, s, s, shade(col, 0.9), 0);
  for (const sx of [-1, 1]) m.box(sx * (s / 2 - 0.04), s / 2, 0, 0.07, s + 0.03, s + 0.03, shade(col, 0.7), 0);
  m.box(0, s / 2, 0, s + 0.03, 0.08, s + 0.03, shade(col, 0.7), 0);
  m.pop();
}

function keg(m: MeshBuilder, x: number, y: number, z: number, s = 1, red = false): void {
  m.cyl(x, y, y + 0.3 * s, z, 0.25 * s, 0.31 * s, 8, shade(red ? 0x8a3226 : TIM, 0.95), 0);
  m.cyl(x, y + 0.3 * s, y + 0.6 * s, z, 0.31 * s, 0.25 * s, 8, shade(red ? 0x8a3226 : TIM, 1.05), 0);
  for (const yy of [0.1, 0.5]) m.cyl(x, y + yy * s, y + (yy + 0.04) * s, z, 0.305 * s, 0.305 * s, 8, IRON, 0.4);
}

function sack(m: MeshBuilder, x: number, y: number, z: number, yaw = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.16, 0, 0.42, 0.17, 0.26, 6, 3, 0x86704a, 0);
  m.pop();
}

function pot(m: MeshBuilder, x: number, y: number, z: number, s = 1, col: Col = CLAY): void {
  m.cyl(x, y, y + 0.22 * s, z, 0.12 * s, 0.24 * s, 8, col, 0);
  m.cyl(x, y + 0.22 * s, y + 0.4 * s, z, 0.24 * s, 0.14 * s, 8, shade(col, 1.08), 0);
  m.cyl(x, y + 0.4 * s, y + 0.46 * s, z, 0.14 * s, 0.17 * s, 8, shade(col, 0.9), 0);
  m.box(x, y + 0.26 * s, z + 0.235 * s, 0.2 * s, 0.03, 0.01, 0x2a1c16, 0);
}

/** The Tin Hand's rag: grey cloth, a black hand on it, hung from (x, y, z) facing local +z. */
function rag(m: MeshBuilder, x: number, y: number, z: number, w = 1, h = 1.6): void {
  tbox(m, x, y, z, w + 0.24, 0.05, 0.05, TIM_D);
  m.box(x, y - h / 2, z, w, h, 0.03, RAG, 0);
  // palm and fingers
  m.box(x, y - h * 0.62, z + 0.02, 0.34 * w, 0.3 * w, 0.02, DARK, 0);
  for (let i = 0; i < 4; i++) m.box(x - 0.13 * w + i * 0.087 * w, y - h * 0.62 + 0.27 * w - 0.03 * Math.abs(i - 1.5) * w, z + 0.02, 0.06 * w, 0.26 * w, 0.02, DARK, 0);
  m.box(x + 0.21 * w, y - h * 0.62 + 0.02, z + 0.02, 0.14 * w, 0.07 * w, 0.02, DARK, 0);
  for (let i = 0; i < 3; i++) m.box(x - w / 2 + (i + 0.5) * (w / 3), y - h - 0.08 * (i % 2), z, w / 3 - 0.02, 0.2, 0.03, shade(RAG, 0.85), 0);
}

function kinds(d: Dresser): void {
  // a metre of pole ladder: two rails, three rungs lashed on
  d.kind(
    'hh_ladder',
    (m) => {
      for (const sx of [-1, 1]) tbox(m, sx * 0.25, 0.5, 0, 0.07, 1.02, 0.07, TIM);
      for (let i = 0; i < 3; i++) {
        m.push().translate(0, 0.16 + i * 0.333, -0.01).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.31, 0.31, 0, 0.028, 0.028, 5, TIM_L, 0);
        m.pop();
      }
    },
    'none',
    true,
    260,
  );
  // a metre of rope ladder
  d.kind(
    'hh_rope_ladder',
    (m) => {
      for (const sx of [-1, 1]) m.box(sx * 0.25, 0.5, 0, 0.035, 1.02, 0.035, ROPE, 0);
      for (let i = 0; i < 3; i++) tbox(m, 0, 0.16 + i * 0.333, 0, 0.62, 0.045, 0.09, TIM_L);
    },
    'none',
    true,
    260,
  );
  // a roof beam end sticking out of a wall
  d.kind(
    'hh_viga',
    (m) => {
      m.push().rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.3, 0.55, 0, 0.1, 0.09, 6, TIM_D, 0);
      m.pop();
    },
    'none',
    false,
    150,
  );
  // one stone standing proud of a wall face (facing local +z)
  d.kind(
    'hh_stone',
    (m) => {
      m.box(0, 0, 0.03, 0.62, 0.26, 0.1, MASON_L, 0);
    },
    'none',
    false,
    130,
  );
}

function hangLadder(d: Dresser, l: Ladder, above = 1): void {
  // the ladder stands a forearm in front of the climber
  const lx = l.x + Math.sin(l.yaw) * 0.42;
  const lz = l.z + Math.cos(l.yaw) * 0.42;
  const top = l.y1 + above;
  for (let y = l.y0; y < top - 0.01; y += 1) d.put(l.rope ? 'hh_rope_ladder' : 'hh_ladder', lx, y, lz, l.yaw, 1, 0.85 + 0.25 * hash1(y * 3.1 + l.x), Math.min(1, top - y));
}

/**
 * A timber deck: planks along x on joists run out from the cliff, with a
 * hatch if one is given. `rails`: which edges get a rail ('s', 'e', 'w').
 */
function deck(d: Dresser, x0: number, x1: number, z0: number, z1: number, y: number, hatch: { x: number; z: number } | null, rails = 'sew', seed = 0): void {
  const HS = 0.56; // half the hatch
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  d.place(
    cx,
    cz,
    0,
    (m) => {
      const lx = (x: number): number => x - cx;
      const lz = (z: number): number => z - cz;
      // planks
      const rows = Math.round((z1 - z0) / 0.27);
      const pw = (z1 - z0) / rows;
      for (let i = 0; i < rows; i++) {
        const z = z0 + (i + 0.5) * pw;
        const k = hash1(i * 5.7 + seed * 13.1);
        const col = shade(PLANK, 0.74 + 0.36 * k);
        const dy = -0.04 + 0.012 * (k - 0.5);
        if (hatch && Math.abs(z - hatch.z) < HS) {
          m.box(lx((x0 + hatch.x - HS) / 2), dy, lz(z), hatch.x - HS - x0, 0.08, pw - 0.02, col, 0);
          m.box(lx((hatch.x + HS + x1) / 2), dy, lz(z), x1 - hatch.x - HS, 0.08, pw - 0.02, col, 0);
        } else {
          // a plank now and then stops short, or is a newer board
          const short = k > 0.9 ? 0.5 : 0;
          tbox(m, lx(cx) + short / 2, dy, lz(z), x1 - x0 - short, 0.08, pw - 0.02, k < 0.08 ? shade(TIM_L, 1.1) : col);
        }
      }
      // joists and the struts that carry them back to the rock
      // The hoist's pier is shorter than the small strut is long: there it would stand in the shaft, and hold up whoever
      // rides down. Its joists end with its planks for the same reason.
      const pier = z1 - z0 < 3.8;
      const nj = Math.max(2, Math.round((x1 - x0) / 1.9));
      for (let j = 0; j <= nj; j++) {
        const x = x0 + 0.25 + (j / nj) * (x1 - x0 - 0.5);
        tbox(m, lx(x), -0.24, lz(cz) + (pier ? -0.05 : 0.1), 0.2, 0.3, z1 - z0 + (pier ? 0.1 : 0.4), TIM_D);
        trod(m, [lx(x), -0.36, lz(z1 - 0.3)], [lx(x), -4.6, lz(z0 + 2.2)], 0.11, 0.1, TIM);
        if (!pier) trod(m, [lx(x), -0.36, lz(z0 + 3.8)], [lx(x), -2.5, lz(z0 + 2.9)], 0.07, 0.07, TIM_D);
      }
      tbox(m, lx(cx), -0.46, lz(z1 - 0.25), x1 - x0 + 0.3, 0.2, 0.2, TIM);
      // hatch coaming
      if (hatch) {
        for (const s of [-1, 1]) {
          tbox(m, lx(hatch.x + s * (HS + 0.05)), 0.05, lz(hatch.z), 0.1, 0.12, 2 * HS + 0.2, TIM_D);
          tbox(m, lx(hatch.x), 0.05, lz(hatch.z + s * (HS + 0.05)), 2 * HS + 0.2, 0.12, 0.1, TIM_D);
        }
      }
      // rails: posts, a top rail, a slack rope under it
      const rail = (ax: number, az: number, bx: number, bz: number): void => {
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.round(len / 2.4));
        for (let i = 0; i <= n; i++) {
          const px = ax + ((bx - ax) * i) / n;
          const pz = az + ((bz - az) * i) / n;
          tbox(m, lx(px), 0.5, lz(pz), 0.1, 1.1, 0.1, shade(TIM, 0.9 + 0.2 * hash1(i + seed)));
          if (i < n) {
            const qx = ax + ((bx - ax) * (i + 1)) / n;
            const qz = az + ((bz - az) * (i + 1)) / n;
            trod(m, [lx(px), 1.0, lz(pz)], [lx(qx), 1.0, lz(qz)], 0.045, 0.045, TIM_L);
            const mx = (px + qx) / 2;
            const mz = (pz + qz) / 2;
            m.rod([lx(px), 0.6, lz(pz)], [lx(mx), 0.46, lz(mz)], 0.018, 0.018, 3, ROPE, 0);
            m.rod([lx(mx), 0.46, lz(mz)], [lx(qx), 0.6, lz(qz)], 0.018, 0.018, 3, ROPE, 0);
          }
        }
      };
      if (rails.includes('s')) rail(x0 + 0.08, z1 - 0.08, x1 - 0.08, z1 - 0.08);
      if (rails.includes('w')) rail(x0 + 0.08, z0 + 3.2, x0 + 0.08, z1 - 0.08);
      if (rails.includes('e')) rail(x1 - 0.08, z0 + 3.2, x1 - 0.08, z1 - 0.08);
    },
    y,
  );
  // solids: the deck (round its hatch) and the rails
  const T = 0.14;
  if (hatch) {
    d.solid(cx, cz, 0, y, (x0 + hatch.x - HS) / 2 - cx, -T, 0, (hatch.x - HS - x0) / 2, T, (z1 - z0) / 2);
    d.solid(cx, cz, 0, y, (hatch.x + HS + x1) / 2 - cx, -T, 0, (x1 - hatch.x - HS) / 2, T, (z1 - z0) / 2);
    d.solid(cx, cz, 0, y, hatch.x - cx, -T, (z0 + hatch.z - HS) / 2 - cz, HS, T, (hatch.z - HS - z0) / 2);
    d.solid(cx, cz, 0, y, hatch.x - cx, -T, (hatch.z + HS + z1) / 2 - cz, HS, T, (z1 - hatch.z - HS) / 2);
  } else d.solid(cx, cz, 0, y, 0, -T, 0, (x1 - x0) / 2, T, (z1 - z0) / 2);
  if (rails.includes('s')) d.solid(cx, cz, 0, y, 0, 0.55, z1 - 0.08 - cz, (x1 - x0) / 2, 0.55, 0.07);
  if (rails.includes('w')) d.solid(cx, cz, 0, y, x0 + 0.08 - cx, 0.55, (z0 + 3.2 + z1) / 2 - cz, 0.07, 0.55, (z1 - z0 - 3.2) / 2);
  if (rails.includes('e')) d.solid(cx, cz, 0, y, x1 - 0.08 - cx, 0.55, (z0 + 3.2 + z1) / 2 - cz, 0.07, 0.55, (z1 - z0 - 3.2) / 2);
}

/** A plank shack on a deck: board walls, a tin roof falling to the south, a door in the south wall. Solid. */
function shack(d: Dresser, x0: number, x1: number, z0: number, z1: number, y: number, h: number, seed: number, pipe = false, lit = false): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const dp = z1 - z0;
  d.place(
    cx,
    cz,
    0,
    (m) => {
      // boards
      const nb = Math.round(w / 0.3);
      for (let i = 0; i < nb; i++) {
        const x = -w / 2 + (i + 0.5) * (w / nb);
        const k = hash1(i * 3.3 + seed * 7.7);
        const door = Math.abs(x - w * 0.18) < 0.5;
        if (!door) tbox(m, x, h / 2 - 0.1 * k, dp / 2, w / nb - 0.015, h - 0.2 * k, 0.05, shade(PLANK, 0.66 + 0.3 * k));
        else tbox(m, x, h - 0.25, dp / 2, w / nb - 0.015, 0.5, 0.05, shade(PLANK, 0.7));
      }
      m.box(w * 0.18, 1.0, dp / 2 - 0.06, 1.0, 2.0, 0.04, DARK, 0);
      // a blanket for a door, pinned back
      m.box(w * 0.18 + 0.3, 1.05, dp / 2 + 0.02, 0.44, 1.9, 0.03, shade(0x7a4a3a, 0.9), 0);
      for (const sx of [-1, 1]) {
        const ns = Math.round(dp / 0.3);
        for (let i = 0; i < ns; i++) tbox(m, sx * (w / 2), h / 2 + 0.2, -dp / 2 + (i + 0.5) * (dp / ns), 0.05, h + 0.5, dp / ns - 0.015, shade(PLANK, 0.6 + 0.3 * hash1(i * 5.1 + sx + seed)));
      }
      // a window with one shutter
      m.box(-w * 0.26, 1.35, dp / 2 + 0.01, 0.6, 0.5, 0.05, lit ? [3.4, 1.9, 0.6] : DARK, 0);
      if (lit) {
        tbox(m, -w * 0.26, 1.35, dp / 2 + 0.04, 0.04, 0.5, 0.02, TIM_D);
        tbox(m, -w * 0.26, 1.35, dp / 2 + 0.04, 0.6, 0.04, 0.02, TIM_D);
      }
      tbox(m, -w * 0.26 - 0.42, 1.35, dp / 2 + 0.05, 0.28, 0.56, 0.03, shade(PLANK, 0.6));
      // tin roof: sheets, lapped, rusting at the laps
      const ns = Math.max(2, Math.round(w / 0.9));
      for (let i = 0; i < ns; i++) {
        m.push().translate(-w / 2 + (i + 0.5) * (w / ns), h + 0.36, 0.2).rotate(0.2, 0, 0);
        m.box(0, 0, 0, w / ns + 0.06, 0.03, dp + 1.0, shade(i % 3 === 1 ? RUST : TIN, 0.85 + 0.25 * hash1(i * 2.9 + seed)), 0.25);
        m.pop();
      }
      if (pipe) {
        m.cyl(-w * 0.3, h + 0.3, h + 1.5, -0.3, 0.09, 0.09, 6, IRON, 0.3);
        m.cyl(-w * 0.3, h + 1.5, h + 1.62, -0.3, 0.14, 0.14, 6, IRON, 0.3);
      }
    },
    y,
  );
  d.solid(cx, cz, 0, y, 0, h / 2, 0, w / 2, h / 2, dp / 2);
}

/**
 * A block of the old houses: coursed sandstone, T-shaped doors, little square
 * windows, roof beams poking out under the parapet. Its roof is a terrace. Solid.
 * Faces listed in `faces` ('s', 'e', 'w') get doors and detail.
 */
function block(d: Dresser, x0: number, x1: number, z0: number, z1: number, y: number, h: number, storeys: number, seed: number, faces = 'sew'): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const dp = z1 - z0;
  d.place(
    cx,
    cz,
    0,
    (m) => {
      // the mass, in three lifts of slightly different stone so it reads as built
      const lifts = 3 * storeys;
      for (let i = 0; i < lifts; i++) {
        const y0 = (i / lifts) * h;
        m.box(0, y0 + h / lifts / 2, 0, w - 0.03 * (i % 2), h / lifts, dp - 0.03 * (i % 2), shade(MASON, 0.9 + 0.16 * hash1(i * 3.7 + seed)), 0);
      }
      // roof: an earth floor inside a low kerb, worn pale where feet go
      m.box(0, h + 0.02, 0, w - 0.5, 0.06, dp - 0.5, shade(0xb07850, 1.0), 0);
      for (const s of [-1, 1]) {
        m.box(0, h + 0.1, s * (dp / 2 - 0.14), w, 0.24, 0.3, shade(MASON_L, 0.94), 0);
        m.box(s * (w / 2 - 0.14), h + 0.1, 0, 0.3, 0.24, dp, shade(MASON_L, 0.9), 0);
      }
      // south face: doors, windows
      if (faces.includes('s')) {
        const bays = Math.max(1, Math.round(w / 4.2));
        for (let st = 0; st < storeys; st++) {
          const fy = (st / storeys) * h;
          const sh = h / storeys;
          for (let b = 0; b < bays; b++) {
            const bx = -w / 2 + (b + 0.5) * (w / bays) + (hash1(b * 9.1 + st * 3 + seed) - 0.5) * 1.2;
            const k = hash1(b * 4.3 + st * 7.7 + seed * 2);
            if (k < 0.6) {
              // a T door: wide at the shoulders, narrow at the feet
              m.box(bx, fy + 0.55, dp / 2 - 0.02, 0.52, 1.1, 0.12, DARK, 0);
              m.box(bx, fy + 1.4, dp / 2 - 0.02, 0.9, 0.7, 0.12, DARK, 0);
              tbox(m, bx, fy + 1.82, dp / 2 + 0.03, 1.2, 0.14, 0.16, TIM_D);
              m.box(bx, fy + 0.02, dp / 2 + 0.06, 0.7, 0.08, 0.2, MASON_L, 0);
            } else {
              m.box(bx, fy + sh * 0.56, dp / 2 - 0.02, 0.46, 0.46, 0.12, DARK, 0);
              tbox(m, bx, fy + sh * 0.56 + 0.3, dp / 2 + 0.03, 0.7, 0.1, 0.14, TIM_D);
            }
          }
        }
      }
      if (faces.includes('e')) {
        m.box(w / 2 - 0.02, h * 0.3, 0.3, 0.12, 0.46, 0.46, DARK, 0);
        if (storeys > 1) m.box(w / 2 - 0.02, h * 0.74, -0.6, 0.12, 0.46, 0.46, DARK, 0);
      }
      if (faces.includes('w')) m.box(-w / 2 + 0.02, h * 0.6, 0.2, 0.12, 0.46, 0.46, DARK, 0);
    },
    y,
  );
  // vigas under each floor line, and stones standing proud
  for (let st = 1; st <= storeys; st++) {
    const vy = y + (st / storeys) * h - 0.42;
    for (let x = x0 + 0.7; x < x1 - 0.5; x += 1.25) d.put('hh_viga', x + 0.2 * (hash1(x * 3.3 + st) - 0.5), vy, z1, 0, 0.85 + 0.3 * hash1(x * 1.7 + seed), 0.8 + 0.3 * hash1(x + st));
  }
  const n = Math.round(w * h * 0.5);
  for (let i = 0; i < n; i++) {
    const sx = x0 + 0.5 + hash1(i * 2.3 + seed) * (w - 1);
    const sy = y + 0.2 + Math.floor(hash1(i * 5.9 + seed * 3) * (h / 0.3 - 1)) * 0.3;
    d.put('hh_stone', sx, sy, z1, 0, 0.7 + 0.7 * hash1(i * 7.1), hash1(i * 3.3 + seed) > 0.5 ? 1.0 : 0.72);
  }
  d.solid(cx, cz, 0, y, 0, h / 2, 0, w / 2, h / 2, dp / 2);
}

// ====================================================================== the rim and the chimney

function buildChimney(d: Dresser): void {
  const c = H.chimney;
  // ---- the head: a tripod and windlass over the crack, a warning for anyone who has come this far
  d.place(
    c.x,
    c.z,
    0,
    (m) => {
      // a kerb of logs round the east lip, and the ladder's stiles standing up out of the hole
      trod(m, [2.9, 0.15, -2.4], [3.3, 0.15, 2.4], 0.16, 0.15, TIM);
      trod(m, [3.4, 0.12, -2.6], [5.6, 0.12, -2.9], 0.14, 0.13, TIM_D);
      // the tripod
      const apex: [number, number, number] = [0.4, 5.2, 0];
      for (const [fx, fz] of [
        [3.4, -2.2],
        [3.4, 2.2],
        [-2.9, 0.4],
      ] as const)
        trod(m, [fx, fx > 0 ? 0 : 3.2, fz], apex, 0.12, 0.09, TIM);
      m.cyl(0.4, 4.5, 4.62, 0, 0.3, 0.3, 8, IRON, 0.3);
      m.rod([0.4, 4.5, 0], [0.4, -9, 0], 0.02, 0.02, 3, ROPE, 0);
      m.rod([0.4, 4.6, 0], [4.4, 1.0, 1.6], 0.02, 0.02, 3, ROPE, 0);
      // the windlass
      for (const sz of [-1, 1]) tbox(m, 4.4, 0.55, 1.6 + sz * 0.55, 0.14, 1.1, 0.14, TIM_D);
      m.push().translate(4.4, 0.95, 1.6).rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.5, 0.5, 0, 0.18, 0.18, 8, TIM_L, 0);
      m.pop();
      m.rod([4.4, 0.95, 2.2], [4.75, 1.25, 2.3], 0.03, 0.03, 4, IRON, 0.3);
      // a skull on a stake, and the hand
      trod(m, [5.2, 0, -1.6], [5.25, 2.1, -1.6], 0.05, 0.04, TIM_D);
      m.blob(5.25, 2.2, -1.6, 0.1, 0.12, 0.12, 5, 3, 0xe2d6b8, 0);
      m.push().translate(5.25, 1.75, -1.55).rotate(0, Math.PI / 2, 0);
      rag(m, 0, 0, 0, 0.7, 1.0);
      m.pop();
      crate(m, 5.0, 0, 2.9, 0.6, 0.3);
      keg(m, 5.9, 0, 2.5, 0.9);
      lantern(d, m, 0.9, 3.7, 0.3, c.x + 0.9, H.head + 3.4, c.z + 0.3, 12);
    },
    H.head,
  );
  d.post(c.x + 4.4, H.head, c.z + 1.6, 0.5, 1.1);

  // ---- the landings: timber rounds jammed across the crack, a hatch in each
  const land = (y: number, hx: number, seed: number): void => {
    const R = c.r + 0.5;
    d.place(
      c.x,
      c.z,
      0,
      (m) => {
        const HS = 0.56;
        const n = 22;
        for (let i = 0; i < n; i++) {
          const z = -R + (i + 0.5) * ((2 * R) / n);
          const half = Math.sqrt(Math.max(0, R * R - z * z));
          const col = shade(PLANK, 0.66 + 0.32 * hash1(i * 4.1 + seed));
          if (Math.abs(z) < HS) {
            if (hx - HS > -half) m.box((-half + hx - HS) / 2, -0.04, z, hx - HS + half, 0.08, (2 * R) / n - 0.02, col, 0);
            if (half > hx + HS) m.box((hx + HS + half) / 2, -0.04, z, half - hx - HS, 0.08, (2 * R) / n - 0.02, col, 0);
          } else m.box(0, -0.04, z, 2 * half, 0.08, (2 * R) / n - 0.02, col, 0);
        }
        for (const s of [-1, 1]) {
          tbox(m, 0, -0.26, s * 1.5, 2 * R, 0.3, 0.22, TIM_D);
          tbox(m, hx + s * (HS + 0.05), 0.05, 0, 0.1, 0.12, 2 * HS + 0.2, TIM_D);
          tbox(m, hx, 0.05, s * (HS + 0.05), 2 * HS + 0.2, 0.12, 0.1, TIM_D);
        }
        // what a sentry leaves on a landing
        crate(m, -0.3, 0, -1.9, 0.55, 0.4);
        m.rod([0.9, 0, -2.3], [1.0, 1.25, -2.6], 0.02, 0.02, 4, IRON, 0.4);
        lantern(d, m, 0.2, 2.5, 1.8, c.x + 0.2, y + 2.4, c.z + 1.8, 10);
        m.rod([0.2, 2.84, 1.8], [0.2, 2.84, 3.0], 0.02, 0.02, 3, IRON, 0.3);
      },
      y,
    );
    const T = 0.14;
    const HS = 0.56;
    d.solid(c.x, c.z, 0, y, (-R + hx - HS) / 2, -T, 0, (hx - HS + R) / 2, T, R);
    d.solid(c.x, c.z, 0, y, (hx + HS + R) / 2, -T, 0, (R - hx - HS) / 2, T, R);
    d.solid(c.x, c.z, 0, y, hx, -T, (-R - HS) / 2, HS, T, (R - HS) / 2);
    d.solid(c.x, c.z, 0, y, hx, -T, (R + HS) / 2, HS, T, (R - HS) / 2);
  };
  land(H.landings[0], -2.35, 1);
  land(H.landings[1], 1.55, 2);
}

// ====================================================================== the alcove

function buildAlcove(d: Dresser): void {
  const y = H.floor;
  const t = H.tower;

  // ---- the Round Tower: three storeys of the best masonry in the alcove, under the hole in the roof
  const th = t.roof - y;
  d.place(
    t.x,
    t.z,
    0,
    (m) => {
      const lifts = 9;
      for (let i = 0; i < lifts; i++) {
        const y0 = (i / lifts) * th;
        const r0 = t.r + 0.18 - 0.24 * (i / lifts);
        const r1 = t.r + 0.18 - 0.24 * ((i + 1) / lifts);
        m.cyl(0, y0, y0 + th / lifts, 0, r0, r1, 14, shade(MASON, 0.88 + 0.18 * hash1(i * 5.3)), 0);
      }
      // roof and parapet, open to the east where the ladder goes down
      m.cyl(0, th, th + 0.05, 0, t.r - 0.35, t.r - 0.35, 14, 0xb07850, 0);
      for (let i = 0; i < 14; i++) {
        const a = ((i + 0.5) / 14) * Math.PI * 2;
        if (Math.abs(Math.atan2(Math.sin(a - 5.85), Math.cos(a - 5.85))) < 0.5) continue;
        m.push().translate(Math.cos(a) * (t.r - 0.2), th, Math.sin(a) * (t.r - 0.2)).rotate(0, -a, 0);
        m.box(0, 0.3 + 0.1 * (i % 2), 0, 0.42, 0.6 + 0.2 * (i % 2), (2 * Math.PI * t.r) / 14 - 0.05, shade(MASON_L, 0.86 + 0.14 * hash1(i * 3.1)), 0);
        m.pop();
      }
      // windows up the south-east, a T door at the foot
      for (let s = 0; s < 3; s++) {
        const a = 0.9 - s * 0.25;
        m.push().rotate(0, -a + Math.PI / 2, 0);
        if (s === 0) {
          m.box(0, 0.55, t.r + 0.12, 0.5, 1.1, 0.16, DARK, 0);
          m.box(0, 1.4, t.r + 0.1, 0.9, 0.7, 0.16, DARK, 0);
        } else m.box(0, s * (th / 3) + 1.6, t.r + 0.02 - 0.06 * s, 0.42, 0.5, 0.2, DARK, 0);
        m.pop();
      }
      // the Tin Hand's lookout: a rag, a rifle rest, a lamp
      m.push().translate(0.2, th + 0.9, t.r - 0.1).rotate(0, 0, 0);
      rag(m, 0, 0.9, 0.24, 0.9, 1.5);
      m.pop();
      crate(m, -1.3, th + 0.05, -1.2, 0.6, 0.5);
      sack(m, -1.6, th + 0.05, 0.6, 0.6);
      sack(m, -1.5, th + 0.36, 0.5, 1.1);
      lantern(d, m, -0.9, th + 1.9, 1.5, t.x - 0.9, t.roof + 1.8, t.z + 1.5, 13);
      trod(m, [-0.9, th, 1.5], [-0.9, th + 2.26, 1.5], 0.035, 0.03, TIM_D);
    },
    y,
  );
  d.post(t.x, y, t.z, t.r, th);
  // parapet solids, with the gap on the east
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a - 5.85), Math.cos(a - 5.85))) < 0.5) continue;
    d.solid(t.x + Math.cos(a) * (t.r - 0.2), t.z + Math.sin(a) * (t.r - 0.2), -a, t.roof, 0, 0.4, 0, 0.2, 0.4, 0.75);
  }

  // ---- the house rows: the back row two storeys, the front row one, each roof a terrace
  const b = H.back;
  const f = H.front;
  block(d, b.x0, b.x1, b.z0, b.z1, y, b.roof - y, 2, 3);
  block(d, f.x0, f.x1, f.z0, f.z1, y, f.roof - y, 1, 5);
  // a third, ruined room on the back roof at its east end: walls waist high
  d.place(
    104.6,
    272,
    0,
    (m) => {
      for (const [x, z, w, dp, hh] of [
        [0, -1.9, 4.6, 0.4, 1.9],
        [-2.1, 0, 0.4, 3.6, 1.2],
        [2.1, -0.4, 0.4, 2.6, 2.3],
        [1.0, 1.7, 2.4, 0.4, 0.7],
      ] as const)
        m.box(x, hh / 2, z, w, hh, dp, shade(MASON, 0.92 + 0.1 * hash1(x + z)), 0);
      trod(m, [-2.0, 1.2, -1.7], [1.9, 2.2, -1.2], 0.09, 0.08, TIM_D);
      pot(m, 0.9, 0, -1.2, 1.3);
      pot(m, 1.4, 0, -0.5, 0.9, shade(CLAY, 0.8));
    },
    b.roof,
  );
  d.solid(104.6, 272, 0, b.roof, 0, 0.95, -1.9, 2.3, 0.95, 0.2);
  d.solid(104.6, 272, 0, b.roof, 2.1, 1.1, -0.4, 0.2, 1.1, 1.3);
  d.solid(104.6, 272, 0, b.roof, -2.1, 0.6, 0, 0.2, 0.6, 1.8);

  // ---- life on the roofs and in the plaza: the old people's, and the gang's on top of it
  d.place(
    96,
    276,
    0,
    (m) => {
      const X = (x: number): number => x - 96;
      const Z = (z: number): number => z - 276;
      const by = b.roof - y;
      const fy = f.roof - y;
      // back roof: bedrolls, a rifle rack, crates of tinned beef
      for (let i = 0; i < 3; i++) {
        m.push().translate(X(90 + i * 1.2), by + 0.06, Z(271.6)).rotate(0, 0.1 * (i - 1), 0);
        m.box(0, 0.05, 0, 0.7, 0.1, 1.8, shade(i % 2 ? 0x6a5a48 : 0x7a4a3a, 0.9), 0);
        m.blob(0, 0.14, -0.7, 0.24, 0.1, 0.14, 5, 2, 0x8a7a64, 0);
        m.pop();
      }
      tbox(m, X(99.4), by + 0.6, Z(270.4), 1.6, 0.08, 0.1, TIM_D);
      for (const s of [-1, 1]) tbox(m, X(99.4 + s * 0.8), by + 0.4, Z(270.4), 0.08, 0.8, 0.1, TIM_D);
      for (let i = 0; i < 4; i++) m.rod([X(98.8 + i * 0.4), by + 0.06, Z(270.6)], [X(98.8 + i * 0.4), by + 1.3, Z(270.36)], 0.02, 0.016, 4, i % 2 ? IRON : TIM, 0.3);
      crate(m, X(93.6), by + 0.06, Z(270.6), 0.7, 0.2);
      crate(m, X(94.4), by + 0.06, Z(270.5), 0.6, -0.3);
      crate(m, X(93.9), by + 0.76, Z(270.6), 0.5, 0.5);
      // a washing line from the tower to the ruined room
      m.rod([X(86.5), by + 2.0, Z(272.6)], [X(95), by + 1.75, Z(272.2)], 0.012, 0.012, 3, ROPE, 0);
      m.rod([X(95), by + 1.75, Z(272.2)], [X(102.4), by + 2.1, Z(271.8)], 0.012, 0.012, 3, ROPE, 0);
      for (let i = 0; i < 7; i++) {
        const lx = 88 + i * 2.0;
        m.box(X(lx), by + 1.45 + 0.03 * (i % 3), Z(272.5 - i * 0.07), 0.5 + 0.2 * (i % 2), 0.56, 0.02, [0x9a3a2a, 0xcfc4a6, 0x4a5a6a, 0xcfc4a6, 0x8a6a3a][i % 5]!, 0);
      }
      // front roof: the old people's pots and grinding stones, a ladder left lying, a cook fire ring
      for (let i = 0; i < 5; i++) pot(m, X(88 + i * 0.55 + 0.2 * (i % 2)), fy + 0.06, Z(275.2 + 0.3 * (i % 2)), 0.9 + 0.5 * hash1(i * 3.3), shade(CLAY, 0.8 + 0.3 * hash1(i)));
      m.box(X(93.4), fy + 0.14, Z(277.4), 0.9, 0.16, 0.5, shade(MASON_D, 1.1), 0);
      m.blob(X(93.4), fy + 0.27, Z(277.4), 0.2, 0.07, 0.13, 6, 2, MASON_L, 0);
      m.push().translate(X(97.4), fy + 0.12, Z(277.3)).rotate(0, 0.25, Math.PI / 2);
      for (const s of [-1, 1]) tbox(m, 0, 0, s * 0.25, 0.06, 3.4, 0.06, TIM);
      for (let i = 0; i < 9; i++) tbox(m, 0, -1.5 + i * 0.37, 0, 0.04, 0.04, 0.5, TIM_L);
      m.pop();
      // plaza: the kiva, half filled; water jars; the gang's table
      const kx = X(84.6);
      const kz = Z(280.0);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        m.push().translate(kx + Math.cos(a) * 1.7, 0, kz + Math.sin(a) * 1.7).rotate(0, -a, 0);
        m.box(0, 0.16, 0, 0.34, 0.32 + 0.1 * (i % 2), 0.92, shade(MASON, 0.86 + 0.2 * hash1(i * 2.9)), 0);
        m.pop();
      }
      m.cyl(kx, 0.02, 0.05, kz, 1.55, 1.55, 12, shade(MASON_D, 0.5), 0);
      trod(m, [kx - 0.4, -0.2, kz + 0.2], [kx + 0.2, 2.3, kz - 0.5], 0.05, 0.05, TIM);
      trod(m, [kx - 0.0, -0.2, kz + 0.5], [kx + 0.6, 2.3, kz - 0.2], 0.05, 0.05, TIM);
      for (let i = 0; i < 3; i++) pot(m, X(101.4 + i * 0.7), 0, Z(275.2 + 0.25 * (i % 2)), 1.5 - 0.2 * i, shade(CLAY, 0.9 + 0.1 * i));
      // the table: a door on two kegs, cards and bottles
      keg(m, X(107.4), 0, Z(276.6), 1.1);
      keg(m, X(109.0), 0, Z(276.4), 1.1);
      tbox(m, X(108.2), 0.72, Z(276.5), 2.4, 0.07, 1.0, shade(PLANK, 0.8));
      for (let i = 0; i < 3; i++) m.cyl(X(107.6 + i * 0.5), 0.76, 1.02, Z(276.4 + 0.2 * (i % 2)), 0.04, 0.03, 5, [0.25, 0.5, 0.3], 0.6);
      for (const [sx, sz] of [
        [107.2, 277.7],
        [109.2, 277.6],
        [108.3, 275.3],
      ] as const)
        crate(m, X(sx), 0, Z(sz), 0.5, hash1(sx) * 2);
      // powder kegs against the east wall, the red ones
      for (let i = 0; i < 4; i++) keg(m, X(110.6 + 0.6 * (i % 2)), 0, Z(274.2 + i * 0.62), 1, true);
      keg(m, X(110.9), 0.6, Z(274.8), 1, true);
    },
    y,
  );
  d.post(84.6, y, 280.0, 1.9, 0.4);
  d.solid(108.2, 276.5, 0, y, 0, 0.4, 0, 1.2, 0.4, 0.5);
  d.post(110.9, y, 275.0, 0.9, 1.1);
  d.lamps.push({ pos: new THREE.Vector3(108.2, y + 2.4, 276.6), color: LANTERN, radius: 13, flicker: 0.15 });
  d.lamps.push({ pos: new THREE.Vector3(93, f.roof + 2.2, 276.5), color: LANTERN, radius: 12, flicker: 0.15 });
  d.lamps.push({ pos: new THREE.Vector3(99, b.roof + 2.2, 272), color: LANTERN, radius: 12, flicker: 0.15 });
  d.place(96, 276, 0, (m) => {
    for (const [x, yy, z] of [
      [108.2, 2.4, 276.6],
      [93, f.roof - y + 2.2, 276.5],
      [99, b.roof - y + 2.2, 272],
    ] as const) {
      trod(m, [x - 96, yy - 2.3, z - 276 - 0.5], [x - 96, yy + 0.4, z - 276 - 0.5], 0.04, 0.035, TIM_D);
      m.rod([x - 96, yy + 0.36, z - 276 - 0.5], [x - 96, yy + 0.36, z - 276], 0.02, 0.02, 3, IRON, 0.3);
      lanternBody(m, x - 96, yy, z - 276, true, 0.02, 0.9);
    }
  }, y);

  // ---- the parapet along the lip: the old wall, waist high, gone where the Walk's head deck is
  const W = H.walk;
  for (let x = 79.5; x < 114.2; x += 1.6) {
    if (x + 1.6 > W.x0 - 0.2 && x < W.x1 + 0.2) continue;
    const x1 = Math.min(x + 1.6, 114.2);
    const za = lipZ(x) - 0.55;
    const zb = lipZ(x1) - 0.55;
    const yaw = Math.atan2(-(zb - za), x1 - x);
    const len = Math.hypot(x1 - x, zb - za);
    const k = hash1(x * 3.7);
    const hh = 0.55 + 0.5 * k;
    d.place((x + x1) / 2, (za + zb) / 2, yaw, (m) => {
      // the wall goes down past the floor: it is a retaining wall, the plaza is built up behind it
      m.box(0, hh / 2 - 1.2, 0, len + 0.04, hh + 2.4, 0.5, shade(MASON, 0.86 + 0.2 * k), 0);
      if (k > 0.4) m.box(0.2 * (k - 0.5), hh + 0.1, 0, len * 0.6, 0.2, 0.42, shade(MASON_L, 0.9), 0);
    }, y);
    d.solid((x + x1) / 2, (za + zb) / 2, yaw, y, 0, -0.6, 0, len / 2, 1.2, 0.25);
    // the plaza behind it: flags laid level out to the wall
    const zm = (za + zb) / 2;
    const z0 = 278.4;
    d.place((x + x1) / 2, (z0 + zm) / 2, 0, (m) => {
      const rows = Math.max(1, Math.round((zm - z0) / 0.9));
      for (let r = 0; r < rows; r++) {
        const kk = hash1(x * 5.1 + r * 3.3);
        m.box(0, -0.74 + 0.012 * (kk - 0.5), -(zm - z0) / 2 + (r + 0.5) * ((zm - z0) / rows), x1 - x - 0.03, 1.5, (zm - z0) / rows - 0.03, shade(0xa86a44, 0.86 + 0.2 * kk), 0);
      }
    }, y);
    d.solid((x + x1) / 2, (z0 + zm) / 2, 0, y, 0, -0.75, 0, (x1 - x) / 2, 0.75, (zm - z0) / 2 + 0.1);
  }
}

// ====================================================================== the Walk

function buildWalk(d: Dresser): void {
  const W = H.walk;
  const ys = [H.floor, ...W.ys];
  for (let i = 0; i < ys.length; i++) {
    const y = ys[i]!;
    const last = i === ys.length - 1;
    const hx = last ? null : { x: hatchX(i), z: HATCH_Z };
    // the head deck only begins at the lip; the rest go back into the rock
    deck(d, W.x0, W.x1, i === 0 ? 279.6 : W.z0, W.z1, y + (i === 0 ? 0.05 : 0), hx, 'sew', i * 7 + 1);
    // every deck: a lamp on a post at the end the ladder comes down to
    const lx = i === 0 ? 100 : hatchX(i - 1) + (i % 2 ? -1.5 : 1.5);
    d.place(lx, 287.9, 0, (m) => {
      tbox(m, 0, 1.3, 0, 0.1, 2.6, 0.1, TIM_D);
      m.rod([0, 2.5, 0], [0, 2.56, -0.7], 0.025, 0.025, 4, IRON, 0.3);
      lantern(d, m, 0, 2.2, -0.7, lx, y + 2.1, 287.2, 12);
    }, y);
  }
  for (const l of LADDERS) if (l.id.startsWith('walk_')) hangLadder(d, l, 0);
  d.solid((W.x0 + W.x1) / 2, 279.3, 0, H.floor, 0, -0.75, 0, (W.x1 - W.x0) / 2 + 0.3, 0.75, 1.0);

  const [y1, y2, y3, y4, y5, y6] = W.ys as unknown as [number, number, number, number, number, number];

  // ---- deck 1: the bunkhouse, hard against the rock
  shack(d, 99.6, 103.4, 282.0, 284.3, y1, 2.3, 1, true);
  d.place(101, 286, 0, (m) => {
    crate(m, -3.6, 0, 1.6, 0.7, 0.2);
    crate(m, -2.8, 0, 1.7, 0.6, -0.2);
    sack(m, 3.6, 0, 1.5, 0.3);
    sack(m, 3.7, 0.3, 1.4, 1.2);
    m.push().translate(4.9, 0, -1.6).rotate(0, -Math.PI / 2, 0);
    rag(m, 0, 2.4, 0, 0.9, 1.4);
    m.pop();
  }, y1);
  d.solid(101, 286, 0, y1, -3.2, 0.35, 1.65, 0.8, 0.35, 0.4);

  // ---- deck 2: the powder magazine
  d.place(101.5, 285, 0, (m) => {
    // a lean-to of tin over the kegs, hard to the rock
    for (let i = 0; i < 4; i++) {
      m.push().translate(-1.5 + i * 0.95, 2.2, -1.9).rotate(0.3, 0, 0);
      m.box(0, 0, 0, 1.0, 0.03, 2.6, shade(i % 2 ? RUST : TIN, 0.9), 0.25);
      m.pop();
    }
    for (const sx of [-2, 1.9]) tbox(m, sx, 0.95, -0.8, 0.1, 1.9, 0.1, TIM_D);
    for (let i = 0; i < 9; i++) keg(m, -1.5 + (i % 5) * 0.66 + (i > 4 ? 0.33 : 0), i > 4 ? 0.6 : 0, -2.2 + 0.25 * (i % 2) + (i > 4 ? 0.1 : 0), 1, true);
    for (let i = 0; i < 3; i++) crate(m, -1.2 + i * 0.9, 0, -1.2, 0.62, 0.1 * i, 0x7a5236);
    d.sign(m, 'POWDER', 0, 2.2, -0.62, 1.7, 0.5, { bg: '#7a2018', ink: '#f0dcae', border: '#2a0f0a', sub: 'NO LIGHT · NO SPARK' });
    tbox(m, 0, 2.2, -0.66, 1.8, 0.6, 0.04, TIM_D);
    // fuse on a reel
    m.push().translate(3.3, 0.5, 1.4).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.2, 0.2, 0, 0.34, 0.34, 10, TIM_L, 0);
    m.cyl(0, -0.24, 0.24, 0, 0.14, 0.14, 8, 0x2a2420, 0);
    m.pop();
    for (const s of [-1, 1]) tbox(m, 3.3 + s * 0.28, 0.3, 1.4, 0.06, 0.6, 0.5, TIM_D);
  }, y2);
  d.solid(101.5, 285, 0, y2, 0.1, 0.6, -2.0, 2.0, 0.6, 0.75);

  // ---- deck 3: the cookhouse
  shack(d, 97.2, 100.6, 282.2, 284.4, y3, 2.2, 3, true);
  d.place(102, 286, 0, (m) => {
    // a table and two benches, tin plates, a side of something hanging
    tbox(m, 0.2, 0.74, 0.9, 2.2, 0.07, 0.8, shade(PLANK, 0.8));
    for (const sx of [-0.8, 1.2]) for (const sz of [0.6, 1.2]) tbox(m, sx, 0.36, sz, 0.08, 0.72, 0.08, TIM_D);
    for (const sz of [0.2, 1.6]) tbox(m, 0.2, 0.42, sz, 2.0, 0.06, 0.26, shade(PLANK, 0.7));
    for (let i = 0; i < 4; i++) m.cyl(-0.5 + i * 0.5, 0.78, 0.8, 0.8 + 0.2 * (i % 2), 0.13, 0.13, 8, TIN, 0.5);
    m.rod([-1.8, 2.3, -1.4], [3.9, 2.4, -1.5], 0.012, 0.012, 3, ROPE, 0);
    for (let i = 0; i < 5; i++) m.box(-1.2 + i * 1.1, 1.95, -1.42 - 0.02 * i, 0.5, 0.6, 0.02, [0xcfc4a6, 0x4a5a6a, 0x9a3a2a, 0xcfc4a6, 0x6a5a48][i]!, 0);
    tbox(m, 3.9, 1.2, -1.5, 0.1, 2.4, 0.1, TIM_D);
  }, y3);
  d.solid(102, 286, 0, y3, 0.2, 0.4, 0.9, 1.1, 0.4, 0.4);

  // ---- deck 4: the lookout: sandbags, a spyglass on a tripod, an awning
  d.place(101.5, 287.3, 0, (m) => {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 5 - (r % 2); i++) sack(m, -1.7 + i * 0.85 + (r % 2) * 0.42, r * 0.3, 0.6, 0.05 * (i - 2));
    for (let i = 0; i < 3; i++) m.rod([Math.cos(i * 2.1) * 0.4, 0, -0.9 + Math.sin(i * 2.1) * 0.4], [0, 1.25, -0.9], 0.025, 0.02, 4, TIM_D, 0);
    m.push().translate(0, 1.32, -0.9).rotate(-0.12, 0.3, 0);
    m.cyl(0, -0.04, 0.04, 0, 0.05, 0.05, 6, 0xb8893a, 0.6);
    m.box(0, 0.06, 0.1, 0.07, 0.07, 0.7, 0xb8893a, 0.6);
    m.pop();
    // awning on four poles
    for (const sx of [-2.2, 2.2]) for (const sz of [-2.2, 0.9]) tbox(m, sx, 1.25, sz, 0.08, 2.5, 0.08, TIM_D);
    m.push().translate(0, 2.55, -0.65).rotate(0.1, 0, 0);
    m.box(0, 0, 0, 4.7, 0.03, 3.5, shade(0x9a8a68, 0.9), 0);
    m.pop();
    crate(m, 2.9, 0, -1.8, 0.6, 0.3);
    m.rod([2.6, 0, -1.4], [2.7, 1.3, -1.7], 0.02, 0.02, 4, IRON, 0.4);
  }, y4);
  d.solid(101.5, 287.3, 0, y4, 0, 0.45, 0.6, 2.1, 0.45, 0.3);

  // ---- deck 5: the cages. Empty, all but one.
  d.place(101.5, 286, 0, (m) => {
    tbox(m, 0, 3.3, 0.6, 7.6, 0.2, 0.2, TIM);
    for (const sx of [-3.7, 3.7]) {
      tbox(m, sx, 1.65, 0.6, 0.18, 3.3, 0.18, TIM_D);
      trod(m, [sx, 2.3, 0.6], [sx * 0.72, 3.25, 0.6], 0.06, 0.06, TIM_D);
    }
    for (let c = 0; c < 3; c++) {
      const cxx = -2.2 + c * 2.2;
      const cy = 1.2 + 0.25 * (c % 2);
      m.rod([cxx, 3.2, 0.6], [cxx, cy + 1.25, 0.6], 0.015, 0.015, 3, IRON, 0.4);
      m.cyl(cxx, cy - 0.04, cy, 0.6, 0.42, 0.42, 8, IRON, 0.4);
      m.cyl(cxx, cy + 1.2, cy + 1.26, 0.6, 0.42, 0.1, 8, IRON, 0.4);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        m.rod([cxx + Math.cos(a) * 0.4, cy, 0.6 + Math.sin(a) * 0.4], [cxx + Math.cos(a) * 0.4, cy + 1.2, 0.6 + Math.sin(a) * 0.4], 0.014, 0.014, 3, IRON, 0.4);
      }
      // the middle one has what is left of a company man in it
      if (c === 1) {
        m.blob(cxx, cy + 0.2, 0.6, 0.2, 0.2, 0.18, 5, 3, 0x4a4a52, 0);
        m.blob(cxx + 0.05, cy + 0.5, 0.62, 0.09, 0.1, 0.1, 5, 3, 0xe2d6b8, 0);
      }
    }
    crate(m, 3.0, 0, -1.6, 0.7, 0.2);
    keg(m, -3.2, 0, -1.4, 1);
  }, y5);
  for (const sx of [-3.7, 3.7]) d.post(101.5 + sx, y5, 286.6, 0.14, 3.3);

  // ---- deck 6: the hoist house
  const ho = H.hoist;
  // the pier out to the cage
  deck(d, ho.x - 1.75, ho.x + 1.75, W.z1 - 0.3, ho.z - 1.25, y6, null, '', 77);
  d.place(ho.x, ho.z, 0, (m) => {
    // two king posts and a boom over the cage, braced back to the deck
    for (const sx of [-1, 1]) {
      tbox(m, sx * 1.65, (ho.head + 0.6) / 2 - 0.3, -1.5, 0.26, ho.head + 1.2, 0.26, TIM);
      trod(m, [sx * 1.65, ho.head * 0.55, -1.5], [sx * 1.65, 0.1, -4.2], 0.1, 0.09, TIM_D);
      trod(m, [sx * 1.65, ho.head + 0.3, -1.5], [sx * 1.2, ho.head + 0.3, 1.5], 0.13, 0.11, TIM);
      trod(m, [sx * 1.65, ho.head * 0.5, -1.5], [sx * 1.25, ho.head + 0.2, 1.1], 0.08, 0.07, TIM_D);
    }
    tbox(m, 0, ho.head + 0.3, -1.5, 3.6, 0.26, 0.26, TIM);
    tbox(m, 0, ho.head + 0.3, 1.5, 2.7, 0.22, 0.22, TIM);
    tbox(m, 0, ho.head + 0.3, 0, 0.3, 0.26, 3.2, TIM_D);
    // the sheave
    m.push().translate(0, ho.head, 0).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.07, 0.07, 0, 0.5, 0.5, 12, IRON, 0.4);
    m.cyl(0, -0.1, 0.1, 0, 0.12, 0.12, 6, RUST, 0.3);
    m.pop();
    // the rope back to the winch drum on the deck
    m.rod([0, ho.head + 0.45, -0.3], [-0.2, 1.0, -5.6], 0.022, 0.022, 3, ROPE, 0);
    m.push().translate(-0.2, 0.9, -5.6).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.7, 0.7, 0, 0.42, 0.42, 10, TIM_L, 0);
    for (const s of [-1, 1]) m.cyl(0, s * 0.7 - 0.04, s * 0.7 + 0.04, 0, 0.62, 0.62, 10, IRON, 0.35);
    m.pop();
    for (const sx of [-1, 1]) {
      tbox(m, -0.2 + sx * 0.86, 0.6, -5.6, 0.14, 1.2, 0.9, TIM_D);
    }
    m.rod([0.72, 0.9, -5.6], [1.3, 1.25, -5.4], 0.035, 0.035, 4, IRON, 0.35);
    m.rod([1.3, 1.25, -5.4], [1.3, 1.25, -4.9], 0.03, 0.03, 4, IRON, 0.35);
    lantern(d, m, 1.4, ho.head - 1.2, -1.5, ho.x + 1.4, ho.top + ho.head - 1.3, ho.z - 1.5, 13);
    rag(m, -1.65, ho.head - 0.4, -1.3, 0.8, 1.3);
  }, y6);
  for (const sx of [-1, 1]) d.post(ho.x + sx * 1.65, y6, ho.z - 1.5, 0.16, ho.head);
  d.solid(ho.x - 0.2, ho.z - 5.6, 0, y6, 0, 0.6, 0, 1.0, 0.6, 0.5);
  d.place(98.2, 283.6, 0, (m) => {
    for (let i = 0; i < 3; i++) crate(m, i * 0.8, 0, 0.1 * (i % 2), 0.7, 0.15 * i);
    crate(m, 0.4, 0.7, 0.05, 0.6, 0.4);
    for (let i = 0; i < 3; i++) keg(m, 0.2 + i * 0.66, 0, 1.0, 1, true);
  }, y6);
  d.solid(98.2, 283.6, 0, y6, 0.8, 0.6, 0.5, 1.2, 0.6, 0.8);

  // ---- the foot of the hoist: a stage on the talus, the rope's dead end
  d.place(ho.x, ho.z, 0, (m) => {
    for (let i = 0; i < 12; i++) tbox(m, -2.6 + (i + 0.5) * (5.2 / 12), -0.05, 1.2, 5.2 / 12 - 0.02, 0.09, 4.6, shade(PLANK, 0.7 + 0.3 * hash1(i * 3.9)));
    for (const sx of [-2.4, 0, 2.4]) tbox(m, sx, -0.8, 1.2, 0.2, 1.5, 4.4, TIM_D);
    for (const sx of [-2.5, 2.5]) for (const sz of [-1.0, 3.4]) tbox(m, sx, -0.6, sz, 0.22, 2.6, 0.22, TIM);
    for (const sx of [-2.5, 2.5]) trod(m, [sx, 0.65, -1.0], [sx, 0.65, 3.4], 0.04, 0.04, TIM_L);
    crate(m, -1.9, 0, 2.8, 0.7, 0.2);
    keg(m, 1.9, 0, 2.9, 1, true);
    keg(m, 1.4, 0, 3.2, 1, true);
    lantern(d, m, -2.5, 1.9, 3.4, ho.x - 2.5, ho.bottom + 1.9, ho.z + 3.4, 12);
    tbox(m, -2.5, 1.0, 3.4, 0.08, 2.5, 0.08, TIM_D);
  }, ho.bottom);
  d.solid(ho.x, ho.z, 0, ho.bottom, -1.95, -0.6, 1.2, 0.65, 0.6, 2.3);
  d.solid(ho.x, ho.z, 0, ho.bottom, 1.95, -0.6, 1.2, 0.65, 0.6, 2.3);
  d.solid(ho.x, ho.z, 0, ho.bottom, 0, -0.6, 2.4, 1.3, 0.6, 1.1);
}

// ====================================================================== the houses hung either side of the Walk

/** Where the cliff face is at (x, y): the first z, going south, at which the rock top has dropped below y. */
function faceZ(d: Dresser, x: number, y: number): number {
  for (let z = 277; z < 300; z += 0.25) if (d.ground.heightAt(x, z) < y) return z;
  return 300;
}

function buildHung(d: Dresser): void {
  const W = H.walk;
  H.hung.forEach(([x, y], i) => {
    const fz = Math.max(faceZ(d, x - 1.5, y), faceZ(d, x + 1.5, y), faceZ(d, x, y - 3));
    const z0 = fz - 1.6;
    const z1 = fz + 3.4;
    deck(d, x - 2.5, x + 2.5, z0, z1, y, null, 'sew', 40 + i);
    shack(d, x - 1.8, x + 1.8, fz - 0.3, fz + 2.1, y, 2.2 + 0.3 * hash1(i * 3.3), 20 + i, i % 2 === 0, true);
    d.place(x, fz + 2.6, 0, (m) => {
      // a rope ladder off the deck's edge, going nowhere good; a bucket on a line
      const side = x < W.x0 ? 1 : -1;
      for (let k = 0; k < 7; k++) tbox(m, side * 2.2, -0.5 - k * 0.34, 0.9, 0.5, 0.04, 0.07, TIM_L);
      for (const s of [-0.25, 0.25]) m.rod([side * 2.2 + s, 0, 0.9], [side * 2.2 + s, -2.8, 0.9], 0.014, 0.014, 3, ROPE, 0);
      m.rod([-side * 1.9, 1.0, 0.7], [-side * 1.9, -5.5 - 2 * hash1(i), 0.75], 0.012, 0.012, 3, ROPE, 0);
      m.cyl(-side * 1.9, -5.9 - 2 * hash1(i), -5.5 - 2 * hash1(i), 0.75, 0.14, 0.17, 6, TIM, 0);
      if (i % 3 === 0) {
        m.push().translate(0, 0, 0.72).rotate(0, 0, 0);
        rag(m, 1.2, 2.3, 0, 0.7, 1.1);
        m.pop();
      }
      crate(m, 1.7 * side, 0, -0.1, 0.5, 0.3 * i);
    }, y);
    // a line of washing or a slack rope back to the nearest deck of the Walk
    const wy = W.ys.reduce((best, v) => (Math.abs(v - y) < Math.abs(best - y) ? v : best), W.ys[0]!);
    const ax = x < W.x0 ? x + 2.4 : x - 2.4;
    const bx = x < W.x0 ? W.x0 : W.x1;
    d.place((ax + bx) / 2, 288, 0, (m) => {
      const cx = (ax + bx) / 2;
      const N = 6;
      let px = ax - cx;
      let py = y + 1.0;
      let pz = z1 - 0.1 - 288;
      for (let k = 1; k <= N; k++) {
        const u = k / N;
        const qx = ax + (bx - ax) * u - cx;
        const qy = y + 1.0 + (wy + 1.0 - y - 1.0) * u - Math.sin(u * Math.PI) * 0.9;
        const qz = z1 - 0.1 + (W.z1 - 0.1 - (z1 - 0.1)) * u - 288;
        m.rod([px, py, pz], [qx, qy, qz], 0.016, 0.016, 3, ROPE, 0);
        px = qx;
        py = qy;
        pz = qz;
      }
    }, 0);
  });
}

// ====================================================================== the rim

function buildRim(d: Dresser): void {
  // where the ledge leaves the mesa top: the gang's notice, and what happened to the last man who ignored it
  d.place(102.2, 277.6, -0.5, (m) => {
    tbox(m, 0, 1.1, 0, 0.12, 2.2, 0.12, TIM_D);
    d.sign(m, 'TURN BACK', 0, 1.75, 0.09, 1.5, 0.5, { bg: '#2a2420', ink: '#e8dcc0', border: '#0c0a08', sub: 'THE TIN HAND HANGS THIEVES' });
    tbox(m, 0, 1.75, 0.05, 1.6, 0.6, 0.05, TIM_D);
    // a gibbet arm and a boot swinging from it
    tbox(m, 0.9, 2.15, 0, 1.9, 0.1, 0.1, TIM_D);
    m.rod([1.7, 2.1, 0], [1.7, 1.3, 0], 0.01, 0.01, 3, ROPE, 0);
    m.box(1.7, 1.15, 0.03, 0.12, 0.3, 0.26, 0x2a1c14, 0);
  }, undefined);
  d.post(102.2, d.ground.heightAt(102.2, 277.6), 277.6, 0.14, 2.2);
  // a lookout's nest half way along the ledge: sandbags, a stool, a lamp
  d.place(94.6, 277.5, 0, (m) => {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4 - r; i++) sack(m, -1.2 + i * 0.85 + r * 0.42, r * 0.3, 0.4, 0.06 * (i - 1.5));
    m.cyl(1.9, 0, 0.45, -0.5, 0.2, 0.2, 6, TIM, 0);
    tbox(m, -2.2, 1.2, -0.9, 0.09, 2.4, 0.09, TIM_D);
    m.rod([-2.2, 2.36, -0.9], [-2.2, 2.36, -0.3], 0.02, 0.02, 3, IRON, 0.3);
    lantern(d, m, -2.2, 2.0, -0.3, 94.6 - 2.2, 260.2 + 2.0, 277.2, 11);
  }, 260.2);
}

// ====================================================================== the Landing

function buildLanding(d: Dresser): void {
  const L = H.wharf;
  const y = L.y;
  const cx = (L.x0 + L.x1) / 2;
  const cz = (L.z0 + L.z1) / 2;
  const w = L.x1 - L.x0;
  const dp = L.z1 - L.z0;
  d.place(cx, cz, 0, (m, gy) => {
    void gy;
    // the deck: heavy planks across the river end of the yard, out over the bank on piles
    const rows = Math.round(dp / 0.34);
    for (let i = 0; i < rows; i++) {
      const k = hash1(i * 4.7);
      const short = k > 0.92 ? 1.4 : 0;
      tbox(m, short / 2, -0.06 + 0.014 * (k - 0.5), -dp / 2 + (i + 0.5) * (dp / rows), w - short, 0.12, dp / rows - 0.025, shade(PLANK, 0.66 + 0.34 * k));
    }
    for (let j = 0; j <= 4; j++) tbox(m, -w / 2 + 0.3 + (j / 4) * (w - 0.6), -0.3, 0, 0.28, 0.36, dp + 0.2, TIM_D);
    // piles: down past the water, cross-braced, the tide-line dark on them
    for (let ix = 0; ix <= 4; ix++) {
      for (let iz = 0; iz <= 3; iz++) {
        const px = -w / 2 + 0.3 + (ix / 4) * (w - 0.6);
        const pz = -dp / 2 + 0.4 + (iz / 3) * (dp - 0.8);
        const ground = d.ground.heightAt(cx + px, cz + pz);
        if (ground > y - 0.6) continue;
        const foot = Math.min(ground, 8.2) - 1.5 - y;
        m.cyl(px, foot, -0.3, pz, 0.22, 0.19, 7, shade(TIM, 0.85 + 0.2 * hash1(ix * 3 + iz)), 0);
        m.cyl(px, foot, Math.min(-0.3, 9.4 - y), pz, 0.235, 0.235, 7, shade(TIM_D, 0.7), 0);
        m.cyl(px, -0.3, 0.9, pz, 0.2, 0.17, 7, TIM, 0);
        if (ix < 4 && ground < y - 3) trod(m, [px, -1.2, pz], [-w / 2 + 0.3 + ((ix + 1) / 4) * (w - 0.6), Math.max(foot + 1, -6.5), pz], 0.08, 0.08, TIM_D);
      }
    }
    // bollards along the river edge, rope coiled on one
    for (let i = 0; i < 5; i++) {
      m.cyl(-w / 2 + 1.5 + i * 3.8, 0, 0.7, dp / 2 - 0.5, 0.17, 0.2, 7, TIM_D, 0);
      m.cyl(-w / 2 + 1.5 + i * 3.8, 0.7, 0.78, dp / 2 - 0.5, 0.24, 0.24, 7, IRON, 0.3);
    }
    for (let k = 0; k < 4; k++) m.cyl(-w / 2 + 5.3, 0.02 + k * 0.07, 0.09 + k * 0.07, dp / 2 - 0.5, 0.5 - k * 0.04, 0.5 - k * 0.04, 10, ROPE, 0);

    // ---- the derrick at the south-east corner: a mast, a boom out over the river, the powder barge under it
    const dx = w / 2 - 1.6;
    const dz = dp / 2 - 1.8;
    m.cyl(dx, 0, 7.4, dz, 0.2, 0.15, 7, TIM, 0);
    trod(m, [dx, 1.2, dz], [dx + 3.6, 6.4, dz + 4.4], 0.14, 0.1, TIM);
    m.rod([dx, 7.3, dz], [dx + 3.6, 6.4, dz + 4.4], 0.02, 0.02, 3, ROPE, 0);
    m.rod([dx, 7.3, dz], [dx - 4.6, 0.2, dz - 3.2], 0.02, 0.02, 3, ROPE, 0);
    m.rod([dx, 7.3, dz], [dx - 0.4, 0.2, dz - 6.4], 0.02, 0.02, 3, ROPE, 0);
    m.rod([dx + 3.6, 6.4, dz + 4.4], [dx + 3.6, -5.2, dz + 4.4], 0.018, 0.018, 3, ROPE, 0);
    // a sling of kegs on the hook, half way down
    for (let i = 0; i < 3; i++) keg(m, dx + 3.6 + 0.3 * Math.cos(i * 2.1), -6.0, dz + 4.4 + 0.3 * Math.sin(i * 2.1), 1, true);
    tbox(m, dx + 3.6, -6.06, dz + 4.4, 1.1, 0.06, 1.1, TIM_D);
    // the barge: flat, tarred, low in the water with powder
    const by = 8.2 - y;
    m.push().translate(dx + 3.4, by, dz + 5.4).rotate(0, 0.5, 0);
    m.taper(0, -0.5, 0, 3.0, 1.0, 8.6, 1.14, 1.06, 0x2c2420, 0);
    tbox(m, 0, 0.52, 0, 3.3, 0.1, 9.0, shade(TIM_D, 0.9));
    tbox(m, 0, 0.6, 0, 2.6, 0.06, 8.0, shade(PLANK, 0.6));
    for (let i = 0; i < 10; i++) keg(m, -0.7 + (i % 3) * 0.7, 0.63, -3.2 + Math.floor(i / 3) * 0.75, 1, i % 4 !== 3);
    m.box(0.2, 1.0, 1.9, 2.0, 0.7, 2.6, shade(0x7a6a50, 0.9), 0);
    m.cyl(-1.2, 0.63, 2.2, 3.6, 0.06, 0.06, 5, TIM_D, 0);
    lanternBody(m, -1.2, 2.3, 3.6, true, 0);
    m.pop();
    // a skiff tied alongside
    m.push().translate(-w / 2 + 6.5, by, dp / 2 + 2.2).rotate(0, 1.35, 0);
    m.taper(0, -0.2, 0, 1.2, 0.55, 3.6, 1.2, 1.1, shade(TIM, 0.8), 0);
    tbox(m, 0, 0.2, -0.4, 1.1, 0.05, 0.3, PLANK);
    tbox(m, 0, 0.2, 0.9, 1.0, 0.05, 0.3, PLANK);
    m.pop();
    m.rod([-w / 2 + 5.3, 0.5, dp / 2 - 0.5], [-w / 2 + 6.2, by + 0.3, dp / 2 + 1.4], 0.016, 0.016, 3, ROPE, 0);

    // ---- Wen Li's cage, in the middle of the deck where Ma Hobb can see it from her chair
    const wx = 87.5 - cx;
    const wz = 335.5 - cz;
    m.box(wx, 0.04, wz, 2.0, 0.08, 2.0, IRON, 0.35);
    m.box(wx, 2.3, wz, 2.0, 0.08, 2.0, IRON, 0.35);
    for (let i = 0; i < 20; i++) {
      const u = i / 20;
      const side = Math.floor(u * 4);
      const v = (u * 4 - side) * 1.9 - 0.95;
      const [bx, bz] = side === 0 ? [v, -0.95] : side === 1 ? [0.95, v] : side === 2 ? [-v, 0.95] : [-0.95, -v];
      // the door is in the east side, and stands a hand open
      if (side === 1 && Math.abs(v) < 0.4) continue;
      m.rod([wx + bx, 0.08, wz + bz], [wx + bx, 2.3, wz + bz], 0.022, 0.022, 4, IRON, 0.4);
    }
    m.push().translate(wx + 0.95, 0, wz + 0.4).rotate(0, -0.5, 0);
    for (let i = 0; i < 4; i++) m.rod([0, 0.1, -i * 0.21], [0, 2.26, -i * 0.21], 0.022, 0.022, 4, IRON, 0.4);
    m.box(0, 1.2, -0.32, 0.04, 0.06, 0.7, IRON, 0.4);
    m.pop();
    m.box(wx - 0.4, 0.14, wz - 0.5, 0.9, 0.1, 0.5, 0x6a5a48, 0);
    m.cyl(wx + 0.5, 0.08, 0.3, wz - 0.6, 0.12, 0.14, 6, TIN, 0.4);

    // ---- Ma Hobb's end of it: a rocking chair, a table of fuses and caps, kegs enough to move the mesa
    const hx = 83.2 - cx;
    const hz = 330.6 - cz;
    tbox(m, hx, 0.45, hz, 0.6, 0.06, 0.55, TIM_L);
    tbox(m, hx, 0.95, hz - 0.27, 0.6, 1.0, 0.05, TIM_L);
    for (const s of [-1, 1]) {
      m.rod([hx + s * 0.3, 0.05, hz - 0.5], [hx + s * 0.3, 0.05, hz + 0.5], 0.03, 0.03, 4, TIM_D, 0);
      tbox(m, hx + s * 0.3, 0.25, hz + 0.2, 0.05, 0.4, 0.05, TIM_D);
      tbox(m, hx + s * 0.3, 0.25, hz - 0.2, 0.05, 0.4, 0.05, TIM_D);
    }
    tbox(m, hx + 1.6, 0.75, hz, 1.4, 0.07, 0.9, shade(PLANK, 0.8));
    for (const sx of [-0.6, 0.6]) for (const sz of [-0.35, 0.35]) tbox(m, hx + 1.6 + sx, 0.37, hz + sz, 0.07, 0.74, 0.07, TIM_D);
    for (let i = 0; i < 5; i++) m.cyl(hx + 1.2 + i * 0.2, 0.79, 0.99, hz + 0.1 * (i % 2), 0.035, 0.035, 5, 0x9a3226, 0);
    m.cyl(hx + 2.0, 0.79, 0.85, hz - 0.2, 0.16, 0.16, 8, 0x2a2420, 0);
    for (let i = 0; i < 14; i++) {
      const kx = -w / 2 + 0.9 + (i % 5) * 0.7;
      const kz = -dp / 2 + 0.9 + Math.floor(i / 5) * 0.7;
      keg(m, kx, i > 9 ? 0.6 : 0, kz + (i > 9 ? -0.7 : 0), 1, i % 3 !== 1);
    }
    for (let i = 0; i < 6; i++) crate(m, w / 2 - 1.0 - (i % 3) * 0.85, i > 2 ? 0.7 : 0, -dp / 2 + 1.0 + (i > 2 ? 0.1 : 0), 0.72, 0.1 * i, i % 2 ? 0x7a5236 : PLANK);
    // lamps on tall posts at three corners
    for (const [lx, lz] of [
      [-w / 2 + 0.4, dp / 2 - 0.4],
      [w / 2 - 0.4, -dp / 2 + 0.4],
      [-w / 2 + 0.4, -dp / 2 + 3.4],
    ] as const) {
      tbox(m, lx, 1.6, lz, 0.12, 3.2, 0.12, TIM_D);
      m.rod([lx, 3.1, lz], [lx + (lx < 0 ? 0.6 : -0.6), 3.16, lz], 0.025, 0.025, 4, IRON, 0.3);
      lantern(d, m, lx + (lx < 0 ? 0.6 : -0.6), 2.8, lz, cx + lx + (lx < 0 ? 0.6 : -0.6), y + 2.7, cz + lz, 14);
    }
    // the hand, big, on a mast over all of it
    m.cyl(-w / 2 + 3.6, 0, 6.5, -dp / 2 + 3.2, 0.12, 0.08, 6, TIM_D, 0);
    m.push().translate(-w / 2 + 3.6, 6.2, -dp / 2 + 3.2).rotate(0, 0.4, 0);
    rag(m, 0.9, 0, 0.1, 1.5, 2.2);
    m.pop();
  }, y);
  // solids: the deck, the cage (three sides and the roof), the table, the keg stack, the crates, the mast and the derrick
  d.solid(cx, cz, 0, y, 0, -0.2, 0, w / 2, 0.2, dp / 2);
  const wx = 87.5;
  const wz = 335.5;
  d.solid(wx, wz, 0, y, 0, 1.2, -0.95, 1.0, 1.2, 0.06);
  d.solid(wx, wz, 0, y, 0, 1.2, 0.95, 1.0, 1.2, 0.06);
  d.solid(wx, wz, 0, y, -0.95, 1.2, 0, 0.06, 1.2, 1.0);
  d.solid(wx, wz, 0, y, 0.95, 1.2, -0.68, 0.06, 1.2, 0.28);
  d.solid(wx, wz, 0, y, 0.95, 1.2, 0.72, 0.06, 1.2, 0.24);
  d.solid(84.8, 330.6, 0, y, 0, 0.4, 0, 0.7, 0.4, 0.45);
  d.solid(L.x0 + 2.3, L.z0 + 1.6, 0, y, 0, 0.6, 0, 1.9, 0.6, 1.2);
  d.solid(L.x1 - 1.9, L.z0 + 1.0, 0, y, 0, 0.7, 0, 1.4, 0.7, 0.5);
  d.post(L.x1 - 1.6, y, L.z1 - 1.8, 0.24, 7);
  d.post(L.x0 + 3.6, y, L.z0 + 3.2, 0.16, 6);
  // a low kerb on the river edges so nobody rolls into the Sorrow by accident (the bank side is open)
  d.solid(cx, L.z1 - 0.08, 0, y, 0, 0.18, 0, w / 2, 0.18, 0.08);
  d.solid(L.x1 - 0.08, cz + 2, 0, y, 0, 0.18, 0, 0.08, 0.18, dp / 2 - 2);
  d.place(cx, cz, 0, (m) => {
    tbox(m, 0, 0.16, dp / 2 - 0.08, w, 0.22, 0.2, TIM_D);
    tbox(m, w / 2 - 0.08, 0.16, 2, 0.2, 0.22, dp - 4, TIM_D);
  }, y);
}

export function buildHouses(d: Dresser, keep: KeepOut[]): void {
  keep.push({ x: 92, z: 276, r: 14 });
  keep.push({ x: H.hoist.x, z: H.hoist.z + 2, r: 6 });
  keep.push({ x: (H.wharf.x0 + H.wharf.x1) / 2, z: (H.wharf.z0 + H.wharf.z1) / 2, r: 14 });
  kinds(d);
  buildChimney(d);
  for (const l of LADDERS) if (!l.id.startsWith('walk_')) hangLadder(d, l, l.rope || l.id === 'chimney_2' ? 0 : 1.1);
  buildAlcove(d);
  buildWalk(d);
  buildHung(d);
  buildRim(d);
  buildLanding(d);
}
