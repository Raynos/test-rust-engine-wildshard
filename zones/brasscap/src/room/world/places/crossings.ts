// Ways across and things on the skyline: the bridges, the telegraph line, the
// trail heads, the vistas. Everything here stands on the mesa tops (y ~250 and
// up) and is surveyed against the baked ground at build time.
import { fieldStone } from '../props/nature.ts';
import { PRUITT_LINE, LONGROPE } from '../place-data.ts';
export { PRUITT_LINE, LONGROPE } from '../place-data.ts';
import { baulk, beam, mbox, plate, tbox, trod } from '../props/joinery.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Fence } from '../../../cuts/types.ts';
import { GROUPS_GUARD_FENCE } from '../../../cuts/solids.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { WOOD, barrel, crate, fireRing, hitchingPost, lanternBody, trough } from '../props/town.ts';
import { coffeePot } from './furniture.ts';
import { house } from './homestead.ts';
import { shed } from './ranches.ts';

type V3 = [number, number, number];
interface Frame {
  x: number;
  z: number;
  yaw: number;
}

const IRON: Col = 0x2f2c2a;
const PLANK: Col = 0x58392f;
const TIMBER: Col = 0x3c2421;
const TIMBER_LT: Col = 0x4c3129;
const STONE: Col = 0x8e6f5c;
const STONE_DK: Col = 0x6e5446;
const ROPE: Col = 0x9a8460;
const CABLE: Col = 0x3a3431;
const BRASS: Col = 0xc9973a;
const FLAME: Col = [6.5, 3.4, 1.0];

/** World (x, z) of a point in a frame's local space (x right, z forward). */
function loc(f: Frame, lx: number, lz: number): [number, number] {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}

/** Frame at (ax, az) looking toward (bx, bz). */
function facing(ax: number, az: number, bx: number, bz: number): Frame {
  return { x: ax, z: az, yaw: Math.atan2(bx - ax, bz - az) };
}

/** A rope or wire through points (one rod per piece). */
function line(m: MeshBuilder, pts: V3[], r: number, col: Col, sides = 3, gloss = 0): void {
  for (let i = 0; i < pts.length - 1; i++) m.rod(pts[i]!, pts[i + 1]!, r, r, sides, col, gloss);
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

const _sc = new THREE.Vector3();
const _sh = new THREE.Vector3();
const _sq = new THREE.Quaternion();
const _se = new THREE.Euler();
/**
 * A solid slab whose top runs from world point a to world point b (a ramp, a
 * cambered or sagging deck piece): `hw` half the width, `th` thick, `over`
 * extra length at each end so neighbours overlap.
 */
function slab(d: Dresser, a: V3, b: V3, hw: number, th: number, over = 0.06, fence?: Fence, groups?: number): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const run = Math.hypot(dx, dz);
  const len = Math.hypot(run, dy);
  if (len < 1e-4) return;
  _sq.setFromEuler(_se.set(-Math.atan2(dy, run), Math.atan2(dx, dz), 0, 'YXZ'));
  // the centre sits half a thickness down the slab's own normal
  _sc.set(0, -th / 2, 0).applyQuaternion(_sq);
  _sc.x += (a[0] + b[0]) / 2;
  _sc.y += (a[1] + b[1]) / 2;
  _sc.z += (a[2] + b[2]) / 2;
  _sh.set(hw, th / 2, len / 2 + over);
  d.physics.addBox(_sc, _sh, _sq, groups, fence);
}

/** A hanging lantern (glass, cap, bail) with its light; `lit` false for a cold one. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit = true, radius = 11): void {
  lanternBody(m, x, y - 0.09, z, lit, 0.12);
  if (lit) d.lamps.push({ pos: m.xf(x, y - 0.1, z), color: 0xffa040, radius, flicker: 0.12 });
}

/** A rough-dressed stone block (slightly tapered so courses read). */
function block(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, dd: number, seed: number): void {
  const v = 0.8 + 0.34 * hash1(seed);
  m.taper(x, y, z, w, h, dd, 0.94, 0.94, shade(seed % 2 ? STONE : STONE_DK, v), 0);
}

/** A board on two legs facing local +z, lettered both sides. */
function signBoard(d: Dresser, m: MeshBuilder, text: string, sub: string | undefined, w: number, h: number, y: number, style: { bg?: string; ink?: string; border?: string } = {}, back = true): void {
  for (const sx of [-1, 1]) tbox(m, (sx * (w + 0.1)) / 2, (y + h / 2 + 0.15) / 2, 0, 0.13, y + h / 2 + 0.15, 0.13, shade(WOOD.dark, 0.9 + 0.1 * sx));
  tbox(m, 0, y, -0.02, w + 0.1, h + 0.1, 0.05, shade(WOOD.dark, 0.8));
  m.taper(0, y + h / 2 + 0.1, -0.02, w + 0.3, 0.08, 0.22, 0.85, 1, WOOD.dark, 0);
  d.sign(m, text, 0, y, 0.012, w, h, { ...style, sub });
  if (back) {
    m.push().translate(0, 0, -0.04).rotate(0, Math.PI, 0);
    d.sign(m, text, 0, y, 0.012, w, h, { ...style, sub });
    m.pop();
  }
}

// ====================================================================== Coach Bridge

/** The stage road over Stagecoach Draw: a stiffened timber suspension bridge, rim to rim. */
function coachBridge(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // surveyed across the narrowest sound rock: NE lip at z ~1.5, SW lip at z ~55.5
  const f: Frame = { x: 139, z: 133, yaw: -Math.PI / 4 };
  const gAt = (lx: number, lz: number) => {
    const [wx, wz] = loc(f, lx, lz);
    return g.heightAt(wx, wz);
  };
  const wAt = (lx: number, y: number, lz: number): V3 => {
    const [wx, wz] = loc(f, lx, lz);
    return [wx, y, wz];
  };
  const ZN = -3.5;
  const ZS = 59.5;
  const HW = 2.25; // half the road
  // the highest ground under the road between two stations
  const maxG = (z0: number, z1: number) => {
    let mx = -1e9;
    for (let z = z0; z <= z1 + 1e-6; z += 0.25) for (let x = -HW - 0.5; x <= HW + 0.51; x += 0.25) mx = Math.max(mx, gAt(x, z));
    return mx;
  };
  // each end clears every bit of rock it lies on (the NE rim falls 0.6 m across the road)
  const yN = maxG(ZN - 0.4, 1.2) + 0.04;
  const yS = maxG(55, ZS + 0.4) + 0.04;
  const Y0 = yN; // the place's base height: everything below is relative to it
  const CAMBER = 0.3;
  const deck = (z: number) => {
    const t = Math.max(0, Math.min(1, (z - ZN) / (ZS - ZN)));
    return yN + (yS - yN) * t + 4 * CAMBER * t * (1 - t) - Y0;
  };
  // the town-side approach: a planked ramp on stone, from the high side of the rim down to the road
  const RAMP_N = 8;
  const yToe = maxG(ZN - RAMP_N - 0.6, ZN - RAMP_N + 0.6) + 0.04 - Y0;
  const ramp: [number, number][] = []; // [z, y] from the deck end outward
  for (let k = 0; k <= RAMP_N; k++) {
    const z = ZN - k;
    const lin = (yToe * k) / RAMP_N;
    ramp.push([z, k === 0 ? 0 : Math.max(lin, maxG(z - 0.6, z + 0.6) + 0.04 - Y0)]);
  }
  ramp.push([ZN - RAMP_N - 3.4, yToe - 0.7]); // the toe dives into the sand
  // the far side is level rock: a short apron let into it
  const apron: [number, number][] = [
    [ZS, deck(ZS)],
    [ZS + 2.4, deck(ZS) - 0.34],
  ];
  /** Planks across the road from station a to station b, pitched to the grade. */
  const plankRun = (m: MeshBuilder, a: [number, number], b: [number, number], seed: number) => {
    const dz = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dz, dy);
    const n = Math.max(1, Math.round(len / 0.31));
    m.push().translate(0, a[1], a[0]).rotate(-Math.atan2(dy, Math.abs(dz)), dz < 0 ? Math.PI : 0, 0);
    for (let k = 0; k < n; k++) {
      const h = hash1(k * 7.31 + seed * 13.7);
      const c = h > 0.92 ? shade(0xb08a5a, 0.9 + 0.2 * hash1(k + seed)) : shade(PLANK, 0.7 + 0.34 * h);
      m.box((hash1(k * 3.3 + seed) - 0.5) * 0.12, -0.05, (k + 0.5) * (len / n), 5.05 + (hash1(k * 1.7 + seed) - 0.5) * 0.2, 0.1, len / n - 0.025, c, 0);
    }
    for (const sx of [-1, 1]) m.box(sx * 0.95, 0.025, len / 2, 0.62, 0.05, len - 0.04, shade(0x6e5038, 0.78 + 0.3 * hash1(seed * 5.1 + sx)), 0);
    for (const sx of [-1, 1]) tbox(m, sx * (HW + 0.13), 0.13, len / 2, 0.24, 0.24, len - 0.03, shade(TIMBER, 0.85 + 0.25 * hash1(seed * 2.1 + sx)));
    m.pop();
  };
  const TX = 2.75; // truss planes
  const CX = 3.08; // cables and hangers
  const T0 = -0.8;
  const T1 = 56.4;
  const NP = 18;
  const PL = (T1 - T0) / NP;
  const BOT = -0.42; // bottom chord centre below the deck top
  const TOP = 1.78; // top chord centre above it
  const TWN = -2.0; // tower stations
  const TWS = 57.6;
  const TH = 13.5; // tower height above the deck
  // back-stay deadmen [z, x]: the far pair is splayed wide of the graveyard lanes that meet at the bridge end
  const DEAD_N: [number, number] = [-14, 4.4];
  const DEAD_S: [number, number] = [67.5, 5.4];
  const TOLL_X = 5.0; // the toll house front wall, right of the ramp
  const TOLL_Z = -9.5;
  const FR_X = 6.6; // freight pile
  const FR_Z = -13.4;

  // where the rock gives out under a line of constant lx, walking from z0 by dir
  const lipZ = (lx: number, z0: number, dir: number, below: number) => {
    for (let z = z0; Math.abs(z - z0) < 12; z += dir * 0.1) if (gAt(lx, z) < deck(z) + Y0 - below) return z;
    return z0 + dir * 12;
  };

  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      // ---------------------------------------------------- the deck: planks across, runners for the wheels
      const nPl = Math.round((ZS - ZN) / 0.31);
      for (let k = 0; k < nPl; k++) {
        const z = ZN + (k + 0.5) * ((ZS - ZN) / nPl);
        const h = hash1(k * 7.31 + 3);
        const fresh = h > 0.93; // a few new boards
        const c = fresh ? shade(0xb08a5a, 0.9 + 0.2 * hash1(k)) : shade(PLANK, 0.7 + 0.34 * h);
        m.box((hash1(k * 3.3) - 0.5) * 0.12, deck(z) - 0.05, z, 5.05 + (hash1(k * 1.7) - 0.5) * 0.2, 0.1, (ZS - ZN) / nPl - 0.025, c, 0);
      }
      const nR = Math.round((ZS - ZN) / 2.6);
      for (let k = 0; k < nR; k++) {
        const za = ZN + 0.1 + (k * (ZS - ZN - 0.2)) / nR;
        const zb = ZN + 0.1 + ((k + 1) * (ZS - ZN - 0.2)) / nR - 0.04;
        for (const sx of [-1, 1]) {
          const c = shade(0x6e5038, 0.78 + 0.3 * hash1(k * 5.1 + sx));
          beam(m, [sx * 0.95, deck(za) + 0.025, za], [sx * 0.95, deck(zb) + 0.025, zb], 0.62, 0.05, c);
        }
      }
      // kerbs (wheel guards) on blocks
      for (let p = 0; p < Math.ceil((ZS - ZN) / 4); p++) {
        const za = ZN + p * 4;
        const zb = Math.min(ZS, za + 4) - 0.03;
        for (const sx of [-1, 1]) {
          beam(m, [sx * (HW + 0.13), deck(za) + 0.13, za], [sx * (HW + 0.13), deck(zb) + 0.13, zb], 0.24, 0.24, shade(TIMBER, 0.85 + 0.25 * hash1(p * 2.1 + sx)));
          m.box(sx * (HW + 0.13), deck(za + 2) + 0.27, za + 2, 0.05, 0.03, 0.05, IRON, 0.4);
        }
      }
      // ---------------------------------------------------- the approaches
      for (let k = 0; k < ramp.length - 1; k++) plankRun(m, ramp[k]!, ramp[k + 1]!, k + 1);
      plankRun(m, apron[0]!, apron[1]!, 31);
      // sills where the deck lands, strapped down
      for (const [z, y] of [
        [ZN, 0],
        [ZS, deck(ZS)],
      ] as [number, number][]) {
        tbox(m, 0, y - 0.2, z, 2 * CX + 0.9, 0.34, 0.4, shade(TIMBER, 0.8));
        for (const sx of [-1, 1]) m.box(sx * (CX + 0.3), y - 0.02, z, 0.12, 0.04, 0.46, IRON, 0.4);
      }
      // the ramp rides on dressed stone where the rim falls away from under it
      for (let k = 0; k < ramp.length - 1; k++) {
        const [za, ya] = ramp[k]!;
        const [zb, yb] = ramp[k + 1]!;
        const n = Math.max(1, Math.round(Math.abs(zb - za) / 1.0));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          const z = za + (zb - za) * t;
          const top = ya + (yb - ya) * t - 0.1;
          for (const sx of [-1, 1]) {
            const gy = gAt(sx * (HW + 0.35), z) - Y0;
            if (top - gy < 0.03) continue;
            block(m, sx * (HW + 0.28), (top + gy - 0.4) / 2, z, 0.5, top - gy + 0.4, Math.abs(zb - za) / n - 0.03, k * 17 + i * 3 + sx);
          }
          // bearers under the planks, seen from the low side
          tbox(m, 0, top - 0.09, z, 5.0, 0.16, 0.2, shade(TIMBER, 0.7));
        }
      }
      // stringers under the planks, floor beams at every panel point
      for (let p = 0; p < NP; p++) {
        const za = T0 + p * PL;
        const zb = za + PL;
        for (const sx of [-1.8, -0.9, 0, 0.9, 1.8]) beam(m, [sx, deck(za) - 0.22, za], [sx, deck(zb) - 0.22, zb], 0.2, 0.24, shade(TIMBER, 0.75 + 0.2 * hash1(p + sx * 3)));
      }
      for (let p = 0; p <= NP; p++) {
        const z = T0 + p * PL;
        tbox(m, 0, deck(z) + BOT, z, 2 * CX + 0.5, 0.36, 0.32, shade(TIMBER, 0.85 + 0.2 * hash1(p * 1.9)));
      }
      // lateral X bracing under the floor, seen from the draw
      for (let p = 0; p < NP; p++) {
        const za = T0 + p * PL;
        const zb = za + PL;
        m.rod([-TX, deck(za) + BOT - 0.2, za], [TX, deck(zb) + BOT - 0.2, zb], 0.035, 0.035, 3, IRON, 0.3);
        m.rod([TX, deck(za) + BOT - 0.2, za], [-TX, deck(zb) + BOT - 0.2, zb], 0.035, 0.035, 3, IRON, 0.3);
      }

      // ---------------------------------------------------- Howe trusses, one each side
      for (const sx of [-1, 1]) {
        const x = sx * TX;
        for (let p = 0; p < NP; p++) {
          const za = T0 + p * PL;
          const zb = za + PL;
          const tone = 0.82 + 0.26 * hash1(p * 4.7 + sx);
          beam(m, [x, deck(za) + TOP, za], [x, deck(zb) + TOP, zb], 0.32, 0.3, shade(TIMBER_LT, tone));
          beam(m, [x, deck(za) + BOT, za], [x, deck(zb) + BOT, zb], 0.34, 0.36, shade(TIMBER, tone));
          // a main brace and its counter, both timber
          const up = p < NP / 2;
          const a: V3 = [x, deck(za) + (up ? BOT + 0.18 : TOP - 0.15), za + 0.2];
          const b: V3 = [x, deck(zb) + (up ? TOP - 0.15 : BOT + 0.18), zb - 0.2];
          beam(m, a, b, 0.2, 0.24, shade(TIMBER_LT, tone * 0.95));
          const c: V3 = [x, deck(za) + (up ? TOP - 0.15 : BOT + 0.18), za + 0.2];
          const e: V3 = [x, deck(zb) + (up ? BOT + 0.18 : TOP - 0.15), zb - 0.2];
          beam(m, c, e, 0.14, 0.16, shade(TIMBER, tone * 0.9));
        }
        for (let p = 0; p <= NP; p++) {
          const z = T0 + p * PL;
          const end = p === 0 || p === NP;
          if (end) {
            // heavy end posts
            tbox(m, x, deck(z) + (TOP + BOT) / 2, z, 0.36, TOP - BOT + 0.3, 0.36, shade(TIMBER, 0.9));
          } else {
            // Howe verticals: paired iron rods with nuts on the chords
            for (const dz of [-0.09, 0.09]) m.rod([x, deck(z) + BOT - 0.24, z + dz], [x, deck(z) + TOP + 0.2, z + dz], 0.028, 0.028, 3, IRON, 0.35);
          }
          // angle blocks and bolt plates at the joints
          tbox(m, x, deck(z) + TOP, z, 0.38, 0.36, 0.42, shade(TIMBER, 0.7));
          tbox(m, x, deck(z) + BOT, z, 0.4, 0.42, 0.42, shade(TIMBER, 0.7));
          for (const yy of [TOP + 0.21, BOT - 0.24]) m.box(x, deck(z) + yy, z, 0.42, 0.05, 0.36, IRON, 0.35);
          // knee braces from the floor beam ends, every other panel
          if (!end && p % 2 === 0) beam(m, [sx * (CX + 0.12), deck(z) + BOT + 0.1, z], [x + sx * 0.16, deck(z) + TOP - 0.5, z], 0.13, 0.13, shade(TIMBER, 0.85));
        }
      }

      // ---------------------------------------------------- towers at the rims, cables, hangers, back stays
      const towerTop = (zt: number) => deck(zt) + TH;
      for (const zt of [TWN, TWS]) {
        const ty = towerTop(zt);
        for (const sx of [-1, 1]) {
          const fx = sx * 3.75;
          const gyF = Math.min(gAt(fx, zt - 0.45), gAt(fx, zt + 0.45)) - Y0;
          // a leg of two posts tied with blocks and iron straps
          for (const dz of [-0.32, 0.32]) {
            trod(m, [fx, gyF - 0.4, zt + dz], [sx * CX, ty - 0.15, zt + dz * 0.6], 0.2, 0.17, shade(TIMBER, 0.85 + 0.15 * (dz > 0 ? 1 : 0)));
          }
          for (let y = gyF + 1.2; y < ty - 0.8; y += 2.4) {
            const u = (y - gyF) / (ty - gyF);
            const xx = fx + (sx * CX - fx) * u;
            tbox(m, xx, y, zt, 0.46, 0.3, 0.6, shade(TIMBER, 0.7));
            m.box(xx, y + 0.5, zt, 0.5, 0.08, 0.92, IRON, 0.35);
          }
          // stone footing: three courses stepping in
          for (let c = 0; c < 3; c++) {
            const w = 1.9 - c * 0.3;
            for (const bx of [-1, 1]) for (const bz of [-1, 1]) block(m, fx + (bx * w) / 4, gyF - 0.15 + c * 0.42, zt + (bz * (w + 0.3)) / 4, w / 2 - 0.02, 0.42, (w + 0.3) / 2 - 0.02, 31 + sx * 3 + c * 7 + bx + bz * 2 + zt);
          }
          m.box(fx, gyF + 1.12, zt, 0.9, 0.1, 1.25, IRON, 0.35);
          // the saddle on top, under a shingled cap with a finial
          m.box(sx * CX, ty + 0.05, zt, 0.55, 0.3, 1.0, IRON, 0.4);
          m.cyl(sx * CX, ty + 0.2, ty + 0.36, zt, 0.22, 0.12, 6, IRON, 0.4);
          for (const dx of [-0.3, 0.3]) for (const dz of [-0.5, 0.5]) tbox(m, sx * CX + dx, ty + 0.5, zt + dz, 0.08, 0.7, 0.08, TIMBER);
          tbox(m, sx * CX, ty + 0.88, zt, 1.1, 0.08, 1.6, shade(TIMBER, 0.8));
          m.taper(sx * CX, ty + 1.3, zt, 1.3, 0.76, 1.8, 0.08, 0.08, 0x5a4334, 0);
          m.rod([sx * CX, ty + 1.6, zt], [sx * CX, ty + 2.9, zt], 0.035, 0.02, 4, IRON, 0.4);
          m.blob(sx * CX, ty + 1.9, zt, 0.1, 0.1, 0.1, 5, 2, BRASS, 0.7);
          if (sx > 0) {
            // a pennant, snapped out down the draw
            const py = ty + 2.8;
            m.poly(
              [
                [sx * CX, py, zt],
                [sx * CX + 0.5, py - 0.22, zt + 0.75],
                [sx * CX + 0.9, py - 0.2, zt + 1.5],
                [sx * CX + 0.45, py - 0.52, zt + 0.7],
                [sx * CX, py - 0.55, zt],
              ],
              zt < 20 ? 0xa83a2a : 0xc9973a,
              0,
              0,
              true,
            );
          }
        }
        // the portal over the road: two cross beams, knee braces, an X between
        const yLo = deck(zt) + 6.2;
        const yHi = ty - 0.5;
        const xAt = (y: number) => {
          const gyF = Math.min(gAt(3.75, zt - 0.45), gAt(3.75, zt + 0.45)) - Y0;
          const u = (y - gyF) / (ty - gyF);
          return 3.75 + (CX - 3.75) * u;
        };
        for (const y of [yLo, yHi]) beam(m, [-xAt(y) - 0.35, y, zt], [xAt(y) + 0.35, y, zt], 0.34, 0.4, shade(TIMBER_LT, 0.95));
        for (const sx of [-1, 1]) {
          beam(m, [sx * xAt(yLo - 1.4), yLo - 1.4, zt], [sx * (xAt(yLo) - 1.3), yLo - 0.15, zt], 0.16, 0.16, TIMBER);
          beam(m, [sx * xAt(yLo + 0.3), yLo + 0.3, zt], [-sx * xAt(yHi - 0.3), yHi - 0.3, zt], 0.16, 0.18, shade(TIMBER, 0.9));
        }
        // name board on the lower beam, facing whoever comes on
        const outward = zt < 20 ? -1 : 1;
        m.push().translate(0, yLo + 0.85, zt + outward * 0.22).rotate(0, outward < 0 ? Math.PI : 0, 0);
        tbox(m, 0, 0, -0.03, 4.3, 1.05, 0.06, shade(WOOD.dark, 0.8));
        d.sign(m, 'Coach Bridge', 0, 0, 0.01, 4.1, 0.9, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: zt < 20 ? 'Stagecoach Draw · 1879' : 'Walk your horses' });
        m.pop();
        tbox(m, 0, yLo + 0.85, zt - outward * 0.2, 4.3, 1.05, 0.05, shade(WOOD.dark, 0.7));
        // a lantern under the portal, over the road
        m.box(0, yLo - 0.35, zt, 0.04, 0.5, 0.04, IRON, 0.3);
        lantern(d, m, 0, yLo - 0.85, zt, true, 13);
        // back stays to deadmen in the rock
        const [zd, xd] = zt < 20 ? DEAD_N : DEAD_S;
        for (const sx of [-1, 1]) {
          const gy = gAt(sx * xd, zd) - Y0;
          m.rod([sx * CX, ty + 0.2, zt], [sx * xd, gy + 0.9, zd], 0.07, 0.07, 4, CABLE, 0.45);
          for (const bx of [-1, 1]) for (const bz of [-1, 1]) block(m, sx * xd + bx * 0.36, gy + 0.1, zd + bz * 0.36, 0.7, 0.9, 0.7, 7 + sx + zd + bx * 2 + bz * 5);
          block(m, sx * xd, gy + 0.72, zd, 1.0, 0.36, 1.0, 9 + sx);
          // the anchor eye and a turnbuckle on the stay
          m.box(sx * xd, gy + 0.98, zd, 0.14, 0.26, 0.3, IRON, 0.4);
          const k = 0.12;
          m.rod([sx * xd + (sx * CX - sx * xd) * (k - 0.035), gy + 0.9 + (ty - gy - 0.7) * (k - 0.035), zd + (zt - zd) * (k - 0.035)], [sx * xd + (sx * CX - sx * xd) * (k + 0.035), gy + 0.9 + (ty - gy - 0.7) * (k + 0.035), zd + (zt - zd) * (k + 0.035)], 0.13, 0.13, 5, IRON, 0.4);
        }
      }
      // the main cables: a parabola from saddle to saddle, low point just over the top chord
      const yA = towerTop(TWN) + 0.2;
      const yB = towerTop(TWS) + 0.2;
      const zMid = (TWN + TWS) / 2;
      const yLow = deck(zMid) + TOP + 0.55;
      const sag = (yA + yB) / 2 - yLow;
      const cableY = (z: number) => {
        const t = (z - TWN) / (TWS - TWN);
        return yA + (yB - yA) * t - 4 * sag * t * (1 - t);
      };
      for (const sx of [-1, 1]) {
        const pts: V3[] = [];
        for (let k = 0; k <= 30; k++) {
          const z = TWN + ((TWS - TWN) * k) / 30;
          pts.push([sx * CX, cableY(z), z]);
        }
        line(m, pts, 0.075, CABLE, 5, 0.45);
        // hangers to the floor beam ends, with clamps on the cable
        for (let p = 1; p < NP; p++) {
          const z = T0 + p * PL;
          const yc = cableY(z);
          m.rod([sx * CX, yc, z], [sx * CX, deck(z) + BOT - 0.1, z], 0.025, 0.025, 3, CABLE, 0.4);
          m.box(sx * CX, yc, z, 0.16, 0.16, 0.22, IRON, 0.4);
        }
      }

      // two lanterns out over the drop, on iron standards off the top chords
      for (const [p, sx] of [
        [6, 1],
        [12, -1],
      ] as [number, number][]) {
        const z = T0 + p * PL;
        const y = deck(z) + TOP;
        m.rod([sx * TX, y, z], [sx * TX, y + 1.45, z], 0.035, 0.03, 4, IRON, 0.35);
        m.rod([sx * TX, y + 1.45, z], [sx * (TX - 0.5), y + 1.6, z], 0.025, 0.025, 4, IRON, 0.35);
        m.rod([sx * TX, y + 0.9, z], [sx * (TX - 0.3), y + 1.5, z], 0.018, 0.018, 3, IRON, 0.35);
        lantern(d, m, sx * (TX - 0.5), y + 1.25, z, true, 12);
      }

      // ---------------------------------------------------- abutments: coursed stone to the lip of each rim
      for (const [zIn, dir] of [
        [ZN, 1],
        [ZS, -1],
      ] as [number, number][]) {
        let n = 0;
        for (let ix = -4; ix < 4; ix++) {
          const x = (ix + 0.5) * 0.86;
          const lip = lipZ(x, dir > 0 ? 0 : 54, dir, 1.4) - dir * 0.15;
          const z0 = zIn;
          const len = Math.abs(lip - z0);
          const top = deck(lip) - 0.62;
          const bottom = gAt(x, lip - dir * 0.3) - Y0 - 0.6;
          // the face, course by course down to the rock
          let y = top;
          let c = 0;
          while (y > bottom && c < 9) {
            const h = 0.55 + 0.15 * hash1(n * 3.1 + c);
            block(m, x + (c % 2) * 0.12, y - h / 2, lip - dir * 0.45, 0.84, h - 0.03, 0.9, n * 13 + c);
            y -= h;
            c++;
          }
          // the bed behind, under the deck
          block(m, x, top - 0.3, (z0 + lip) / 2 - dir * 0.4, 0.84, 0.6, Math.max(0.5, len - 0.9), n * 7 + 5);
          n++;
        }
        // wing walls flaring out beside the road
        for (const sx of [-1, 1]) {
          const lip = lipZ(sx * 3.4, dir > 0 ? 0 : 54, dir, 1.4) - dir * 0.2;
          for (let k = 0; k < 4; k++) {
            const z = lip - dir * (0.6 + k * 1.1);
            const gy = gAt(sx * (3.5 + k * 0.25), z) - Y0;
            const top = deck(z) + 0.45 - k * 0.18;
            block(m, sx * (3.5 + k * 0.25), (top + gy - 0.3) / 2, z, 0.7, top - gy + 0.3, 1.05, k * 5 + sx + dir * 3);
          }
        }
      }

      // ---------------------------------------------------- raking struts into the walls under each end
      for (const [pA, pB, dir, z0] of [
        [2, 4, 1, 0],
        [NP - 2, NP - 4, -1, 54],
      ] as [number, number, number, number][]) {
        for (const sx of [-1, 1]) {
          const x = sx * TX;
          for (const [p, below] of [
            [pA, 11],
            [pB, 17],
          ] as [number, number][]) {
            const zt = T0 + p * PL;
            const zw = lipZ(x, z0, dir, below);
            const yw = deck(zw) - below;
            trod(m, [x, yw, zw - dir * 0.5], [x, deck(zt) + BOT - 0.15, zt], 0.19, 0.22, shade(TIMBER, 0.8 + 0.1 * sx));
            mbox(m, x, yw + 0.1, zw - dir * 0.55, 0.6, 0.5, 0.6, STONE_DK);
          }
          // a tie halfway along the long strut, braced to its partner
          const zt = T0 + pB * PL;
          const zw = lipZ(x, z0, dir, 17);
          const yw = deck(zw) - 17;
          const zm = (zt + zw) / 2;
          const ym = (deck(zt) + BOT + yw) / 2;
          if (sx > 0) beam(m, [-TX - 0.3, ym, zm], [TX + 0.3, ym, zm], 0.22, 0.22, TIMBER);
        }
      }

      // ---------------------------------------------------- the toll house on the town side
      m.push().translate(TOLL_X, gAt(TOLL_X + 1.2, TOLL_Z) - Y0, TOLL_Z).rotate(0, -Math.PI / 2, 0);
      // local frame: +z faces the road (west of the booth)
      const bw = 2.6;
      const bd = 2.4;
      const bh = 2.45;
      // stone footing, stepping out of the slope
      for (let i = 0; i < 4; i++) for (const zz of [-0.45, -bd + 0.45]) block(m, -bw / 2 + (i + 0.5) * (bw / 4), 0.0, zz, bw / 4 + 0.06, 0.7, 1.0, i * 5 + zz * 3);
      tbox(m, 0, 0.38, -bd / 2, bw + 0.24, 0.1, bd + 0.24, shade(TIMBER, 0.8));
      // board-and-batten walls, each board its own shade
      const wall = (x0: number, x1: number, z: number, along: 'x' | 'z', seed: number, y0 = 0.43, y1 = bh + 0.43) => {
        const n = Math.max(1, Math.round(Math.abs(x1 - x0) / 0.26));
        for (let i = 0; i < n; i++) {
          const u = x0 + ((x1 - x0) * (i + 0.5)) / n;
          const c = shade(WOOD.grey, 0.74 + 0.3 * hash1(i * 9.1 + seed));
          const w = Math.abs(x1 - x0) / n - 0.015;
          if (along === 'x') m.box(u, (y0 + y1) / 2, z, w, y1 - y0, 0.05, c, 0);
          else m.box(z, (y0 + y1) / 2, u, 0.05, y1 - y0, w, c, 0);
          if (i % 2 === 0) {
            if (along === 'x') tbox(m, u + w / 2, (y0 + y1) / 2, z + 0.03 * Math.sign(z + 0.01), 0.05, y1 - y0, 0.03, shade(WOOD.dark, 0.9));
            else tbox(m, z + 0.03 * Math.sign(z), (y0 + y1) / 2, u + w / 2, 0.03, y1 - y0, 0.05, shade(WOOD.dark, 0.9));
          }
        }
      };
      // front: the toll window between two piers of boards
      wall(-bw / 2, -0.62, 0, 'x', 1);
      wall(0.62, bw / 2, 0, 'x', 2);
      wall(-0.62, 0.62, 0, 'x', 3, 0.43, 1.42);
      wall(-0.62, 0.62, 0, 'x', 4, 2.3, bh + 0.43);
      wall(-bw / 2, bw / 2, -bd, 'x', 5);
      wall(-bd, 0, -bw / 2, 'z', 6);
      wall(-bd, -1.5, bw / 2, 'z', 7);
      wall(-0.55, 0, bw / 2, 'z', 8);
      wall(-1.5, -0.55, bw / 2, 'z', 9, 2.5, bh + 0.43);
      for (const sx of [-1, 1]) for (const zz of [0, -bd]) tbox(m, (sx * bw) / 2, bh / 2 + 0.43, zz, 0.14, bh, 0.14, shade(WOOD.dark, 0.95));
      // the keeper's door, ajar, on the bridge side
      m.push().translate(bw / 2 + 0.02, 0.43, -0.58).rotate(0, 0.5, 0);
      m.box(0, 1.03, -0.46, 0.05, 2.04, 0.92, shade(WOOD.red, 0.8), 0);
      for (const yy of [0.35, 1.7]) m.box(0.03, yy, -0.46, 0.02, 0.1, 0.86, IRON, 0.3);
      m.box(0.05, 1.0, -0.82, 0.04, 0.06, 0.06, BRASS, 0.6);
      m.pop();
      tbox(m, bw / 2 + 0.3, 0.3, -1.0, 0.6, 0.12, 1.1, shade(PLANK, 0.8));
      tbox(m, bw / 2 + 0.7, 0.12, -1.0, 0.4, 0.12, 1.0, shade(PLANK, 0.7));
      // lit window, frame, mullion, shelf on brackets
      m.box(0, 1.86, -0.06, 1.2, 0.86, 0.02, [2.4, 1.35, 0.5], 0);
      for (const sx of [-1, 1]) tbox(m, sx * 0.62, 1.86, 0.03, 0.08, 1.0, 0.06, WOOD.dark);
      for (const yy of [1.4, 2.32]) tbox(m, 0, yy, 0.03, 1.34, 0.08, 0.06, WOOD.dark);
      tbox(m, 0, 1.86, 0.02, 0.04, 0.86, 0.04, WOOD.dark);
      tbox(m, 0, 1.4, 0.24, 1.4, 0.06, 0.42, WOOD.raw);
      for (const sx of [-1, 1]) m.rod([sx * 0.55, 1.37, 0.4], [sx * 0.55, 1.0, 0.03], 0.025, 0.025, 4, IRON, 0.3);
      // strong-box, ledger, brass bell on the shelf
      m.box(-0.42, 1.52, 0.24, 0.32, 0.18, 0.24, 0x4a3a2a, 0);
      m.box(-0.42, 1.62, 0.24, 0.33, 0.02, 0.25, BRASS, 0.6);
      m.box(0.2, 1.45, 0.26, 0.3, 0.04, 0.22, 0xd8ccb4, 0);
      m.cyl(0.52, 1.43, 1.53, 0.3, 0.07, 0.03, 6, BRASS, 0.7);
      // hip roof with deep eaves, shingled in courses, and a stovepipe
      const ry = bh + 0.43;
      tbox(m, 0, ry + 0.04, -bd / 2, bw + 0.2, 0.1, bd + 0.2, shade(TIMBER, 0.85));
      for (let c = 0; c < 4; c++) {
        const k0 = 1 - c * 0.24;
        const k1 = 1 - (c + 1) * 0.24;
        m.taper(0, ry + 0.2 + c * 0.25, -bd / 2 + 0.15, (bw + 1.3) * k0, 0.27, (bd + 1.5) * k0, (k1 - 0.03) / k0, (k1 - 0.03) / k0, shade(0x5a4334, 0.82 + 0.12 * (c % 2) + 0.08 * hash1(c)), 0);
      }
      m.cyl(-0.7, ry + 0.3, ry + 1.75, -bd + 0.6, 0.09, 0.09, 6, IRON, 0.3);
      m.taper(-0.7, ry + 1.85, -bd + 0.6, 0.34, 0.14, 0.34, 0.2, 0.2, IRON, 0.3);
      // a lantern on a bracket by the window
      m.box(0.95, ry - 0.22, 0.3, 0.05, 0.05, 0.62, IRON, 0.3);
      m.rod([0.95, ry - 0.6, 0.04], [0.95, ry - 0.24, 0.5], 0.015, 0.015, 3, IRON, 0.3);
      lantern(d, m, 0.95, ry - 0.52, 0.56, true, 10);
      // the keeper's bench and a scatter-gun leaned in the corner
      m.push().translate(-0.75, 0, 0.42);
      tbox(m, 0, 0.45, 0, 1.0, 0.06, 0.36, WOOD.raw);
      for (const sx of [-1, 1]) tbox(m, sx * 0.42, 0.22, 0, 0.07, 0.44, 0.3, WOOD.dark);
      m.pop();
      m.rod([-1.22, 0.05, 0.3], [-1.26, 1.15, 0.08], 0.022, 0.018, 4, 0x2a2622, 0.5);
      m.box(-1.22, 0.22, 0.27, 0.05, 0.36, 0.1, 0x5a3a24, 0);
      m.pop();
      // the toll board, square to the road for anyone coming from town
      m.push().translate(-4.6, gAt(-4.6, -13) - Y0, -13).rotate(0, Math.PI, 0);
      signBoard(d, m, 'Coach Bridge', 'Toll · Coach 50¢ · Rider 10¢ · Foot 2¢', 2.6, 0.75, 1.9, { bg: '#e8dcc0', ink: '#2c2420', border: '#5a1c16' }, false);
      m.pop();
      // the barrier pole, swung up, on a post with a counterweight
      m.push().translate(-3.5, gAt(-3.5, -6.5) - Y0, -6.5);
      tbox(m, 0, 0.6, 0, 0.26, 1.6, 0.26, WOOD.dark);
      m.box(0, 1.42, 0, 0.32, 0.08, 0.32, IRON, 0.3);
      m.box(0, 1.2, 0.16, 0.34, 0.2, 0.04, IRON, 0.35);
      m.push().translate(0, 1.2, 0.2).rotate(0, 0, 1.22);
      m.box(1.9, 0, 0, 4.6, 0.12, 0.12, 0xd8ccb4, 0);
      for (let k = 0; k < 4; k++) m.box(0.9 + k * 1.1, 0, 0, 0.5, 0.125, 0.125, 0xa83a2a, 0);
      m.box(-0.6, 0, 0, 0.5, 0.4, 0.3, 0x5a5048, 0);
      m.rod([4.1, 0, 0], [3.4, -0.9, 0], 0.012, 0.012, 3, ROPE, 0); // the pull rope, hanging
      m.pop();
      m.pop();
      // freight left for the toll: a crate stack, barrels, a coil of rope
      m.push().translate(FR_X, gAt(FR_X, FR_Z) - Y0, FR_Z);
      crate(m, 0, 0, 0, 0.75, 0.2);
      crate(m, 0.15, 0.1, 0.75, 0.55, -0.3, WOOD.raw);
      crate(m, -0.85, 0.5, 0, 0.6, 0.6, WOOD.raw);
      barrel(m, 1.0, -0.2);
      barrel(m, 1.2, 0.6, 0, WOOD.dark);
      m.cyl(-0.3, 0, 0.16, 1.1, 0.38, 0.32, 8, ROPE, 0);
      m.cyl(-0.3, 0.16, 0.3, 1.1, 0.32, 0.28, 8, shade(ROPE, 0.9), 0);
      m.pop();
      // the far side: a trough and a rail to rest the team before the grade
      m.push().translate(-7.2, gAt(-7.2, 62) - Y0, 62);
      trough(m, 0, 0, Math.PI / 2);
      hitchingPost(m, -1.6, 0.2, Math.PI / 2, 2.6);
      barrel(m, 0.2, -2.0);
      m.pop();
      // a spare wheel leaned on the far footing
      m.push().translate(4.9, gAt(4.9, 58.4) - Y0, 58.4).rotate(-0.25, -0.3, 0);
      m.push().translate(0, 0.55, 0).rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.04, 0.04, 0, 0.55, 0.55, 10, shade(WOOD.dark, 0.9), 0);
      m.cyl(0, -0.045, 0.045, 0, 0.42, 0.42, 10, shade(TIMBER_LT, 0.9), 0);
      m.cyl(0, -0.08, 0.08, 0, 0.1, 0.1, 6, IRON, 0.4);
      m.pop();
      m.pop();
    },
    Y0,
  );

  // ------------------------------------------------------------ collision
  // the road: slabs pitched to the camber, the ramp and the apron
  for (let z = ZN; z < ZS - 0.01; z += 2) {
    const zb = Math.min(ZS, z + 2);
    slab(d, wAt(0, deck(z) + Y0, z), wAt(0, deck(zb) + Y0, zb), HW + 0.3, 0.3);
    for (const sx of [-1, 1]) slab(d, wAt(sx * (HW + 0.13), deck(z) + Y0 + 0.26, z), wAt(sx * (HW + 0.13), deck(zb) + Y0 + 0.26, zb), 0.12, 0.3);
  }
  for (const run of [ramp, apron]) {
    for (let k = 0; k < run.length - 1; k++) {
      const [za, ya] = run[k]!;
      const [zb, yb] = run[k + 1]!;
      slab(d, wAt(0, ya + Y0, za), wAt(0, yb + Y0, zb), HW + 0.3, 0.5);
    }
  }
  for (let p = 0; p < NP; p++) {
    const zc = T0 + (p + 0.5) * PL;
    for (const sx of [-1, 1]) d.solid(f.x, f.z, f.yaw, Y0, sx * TX, deck(zc) + 0.95, zc, 0.18, 1.1, PL / 2 + 0.06);
  }
  for (const zt of [TWN, TWS]) {
    for (const sx of [-1, 1]) {
      const [wx, wz] = loc(f, sx * 3.6, zt);
      const gy = g.heightAt(wx, wz);
      d.post(wx, gy - 0.5, wz, 0.5, deck(zt) + Y0 + TH - gy + 0.5);
      d.solid(wx, wz, f.yaw, gy, 0, 0.5, 0, 0.85, 0.6, 1.0);
    }
    const [zd, xd] = zt < 20 ? DEAD_N : DEAD_S;
    for (const sx of [-1, 1]) {
      const [wx, wz] = loc(f, sx * xd, zd);
      d.solid(wx, wz, f.yaw, g.heightAt(wx, wz), 0, 0.5, 0, 0.65, 0.65, 0.65);
    }
  }
  {
    const [bx, bz] = loc(f, TOLL_X + 1.2, TOLL_Z);
    d.solid(bx, bz, f.yaw, g.heightAt(bx, bz), 0, 1.6, 0, 1.25, 1.9, 1.35);
    const [tx, tz] = loc(f, -4.6, -13);
    d.solid(tx, tz, f.yaw, g.heightAt(tx, tz), 0, 1.2, 0, 1.4, 1.2, 0.1);
    const [px, pz] = loc(f, -3.5, -6.5);
    d.post(px, g.heightAt(px, pz), pz, 0.18, 1.5);
    const [cx, cz] = loc(f, FR_X + 0.2, FR_Z + 0.2);
    d.solid(cx, cz, f.yaw, g.heightAt(cx, cz), 0, 0.5, 0, 1.3, 0.5, 0.8);
    const [hx, hz] = loc(f, -7.2, 62);
    d.solid(hx, hz, f.yaw, g.heightAt(hx, hz), 0, 0.3, 0, 0.4, 0.3, 1.15);
    d.solid(hx, hz, f.yaw, g.heightAt(hx, hz), -1.6, 0.5, 0.2, 0.1, 0.5, 1.4);
  }

  // ------------------------------------------------------------ keep the scrub off the ends
  for (const [z, r] of [
    [-8, 10],
    [-14, 5],
    [2, 6],
    [56, 6],
    [64, 8],
  ] as [number, number][]) {
    const [wx, wz] = loc(f, 0, z);
    keep.push({ x: wx, z: wz, r });
  }
}

/** The middle of the draw road where it goes along the bank, from the flat by the hill's foot to the flat in the west. */
export const SHELF: readonly (readonly [number, number])[] = [[73, 67], [67.5, 67.2], [62, 66.6], [56.3, 62.3], [52.4, 58.8], [48.5, 55.4], [43.6, 49], [39.7, 43.3], [35.5, 39.2], [32, 36]];

/**
 * The draw road's west end: a timber shelf along a bank too steep to stand on (45 degrees, over a fall of 17 m and
 * more). Its inner edge lies in the bank; posts carry the outer one, with a rail. It climbs one in three at most.
 */
function drawShelf(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const HW = 1.7;
  const GRADE = 0.33;
  const curve = new THREE.CatmullRomCurve3(SHELF.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = Math.round(curve.getLength());
  const mid = curve.getSpacedPoints(n);
  // to the walker's left going west, which is down the bank
  const out = mid.map((_, i) => {
    const [a, b] = [mid[Math.max(0, i - 1)]!, mid[Math.min(n, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    return [(b.z - a.z) / l, -(b.x - a.x) / l] as const;
  });
  const under = (i: number, o: number): number => g.heightAt(mid[i]!.x + out[i]![0] * o, mid[i]!.z + out[i]![1] * o);
  // as high as the bank a foot in from its inner edge, and no steeper than a horse likes
  const need = mid.map((_, i) => Math.max(under(i, -1.4), under(i, 0), under(i, 1.4)) + 0.06);
  const y = mid.map((_, i) => need.reduce((top, v, k) => Math.max(top, v - GRADE * Math.abs(i - k)), -1e9));
  // it begins and ends where it comes down to the flat
  let i0 = 0;
  while (y[i0 + 1]! - under(i0 + 1, 0) < 0.2) i0++;
  let i1 = n;
  while (y[i1 - 1]! - under(i1 - 1, 0) < 0.2) i1--;
  // (the last plank at either end dives into the sand)
  i0 = Math.max(0, i0 - 1);
  i1 = Math.min(n, i1 + 1);
  for (const i of [i0, i1]) y[i] = Math.min(under(i, -HW), under(i, 0), under(i, HW)) - 0.12;
  const at = (i: number, o: number, up = 0): V3 => [mid[i]!.x + out[i]![0] * o, y[i]! + up, mid[i]!.z + out[i]![1] * o];
  const tcol = (s: number): Col => shade(TIMBER, 0.8 + 0.4 * hash1(s));
  d.place(
    0,
    0,
    0,
    (m) => {
      for (let i = i0; i < i1; i++) {
        // three planks to the metre, runners for the wheels, a baulk under either edge
        for (let k = 0; k < 3; k++) {
          const t = (k + 0.5) / 3;
          const p = (o: number): V3 => {
            const [a, b] = [at(i, o, -0.035), at(i + 1, o, -0.035)];
            return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          };
          const more = 0.1 * hash1(i * 5.3 + k);
          beam(m, p(-HW - more), p(HW + 0.05 + more), 0.36, 0.07, shade(PLANK, 0.7 + 0.36 * hash1(i * 7.1 + k * 3.7)), 0);
        }
        for (const o of [-HW + 0.15, HW - 0.15]) beam(m, at(i, o, -0.18), at(i + 1, o, -0.18), 0.16, 0.2, tcol(i + o), 0);
        slab(d, at(i, 0), at(i + 1, 0), HW, 0.3, 0.12);
      }
      for (let i = i0 + 1; i < i1; i += 3) {
        // a cap across, a post in the bank, a knee out to the edge
        const o = 0.9;
        const drop = y[i]! - under(i, o);
        if (drop < 0.5) continue;
        beam(m, at(i, -HW, -0.36), at(i, HW + 0.1, -0.36), 0.2, 0.2, tcol(i * 3), 0);
        beam(m, at(i, o, -0.4), at(i, o, -drop - 0.5), 0.2, 0.2, tcol(i * 3 + 1), 0);
        if (drop > 1.6) beam(m, at(i, o, -1.5), at(i, HW, -0.42), 0.12, 0.12, tcol(i * 3 + 2), 0);
      }
      // the rail, wherever a step off the edge is a fall
      let from = -1;
      for (let i = i0; i <= i1; i++) {
        const falls = i < i1 && y[i]! - Math.min(under(i, HW + 0.6), under(i, HW + 1.6)) > 0.7;
        if (falls && from < 0) from = i;
        if (from >= 0 && (!falls || i - from === 3)) {
          guard(d, m, at(from, HW - 0.05), at(i, HW - 0.05));
          from = falls ? i : -1;
        }
      }
    },
    0,
  );
  for (let i = i0; i <= i1; i += 2) keep.push({ x: mid[i]!.x, z: mid[i]!.z, r: HW + 0.8 });
}

// ====================================================================== Gulch Bridge

const RAGS: Col[] = [0xa83a2a, 0xc9973a, 0x4f6478, 0xd8ccb4, 0x4f6b54, 0x7a3a5a, 0xb8683a];

/** A prayer rag knotted at (x, y, z), blown toward local +x. */
function rag(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  const len = 0.26 + 0.3 * hash1(seed * 3.7);
  const w = 0.1 + 0.08 * hash1(seed * 1.3);
  const bx = 0.1 + 0.16 * hash1(seed * 5.1);
  const bz = (hash1(seed * 2.9) - 0.5) * 0.12;
  const c = shade(RAGS[Math.floor(hash1(seed * 7.7) * RAGS.length) % RAGS.length]!, 0.75 + 0.4 * hash1(seed));
  m.poly(
    [
      [x, y, z - w / 2],
      [x, y, z + w / 2],
      [x + bx * 0.5, y - len * 0.55, z + w / 2 + bz],
      [x + bx, y - len, z + bz + w * 0.3],
      [x + bx * 0.85, y - len * 0.9, z - w / 2 + bz],
    ],
    c,
    0,
    0,
    true,
  );
}

/** The footbridge over Rattlesnake Gulch: planks on rope, fifty metres of sag over a ninety metre drop. */
function gulchBridge(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // surveyed lip to lip: SW (384.7, 408.9) to NE (429.6, 383.0)
  const f = facing(384.7, 408.9, 429.6, 383.0);
  const gAt = (lx: number, lz: number) => {
    const [wx, wz] = loc(f, lx, lz);
    return g.heightAt(wx, wz);
  };
  const wAt = (lx: number, y: number, lz: number): V3 => {
    const [wx, wz] = loc(f, lx, lz);
    return [wx, y, wz];
  };
  const HW = 0.7; // half the deck
  const RX = 0.8; // hand ropes
  // a boarded landing on each lip, then the hanging span between them
  const LA0 = -3.7;
  const LA1 = -0.5;
  const LB1 = 52.2;
  const LB0 = 55.4;
  const ZP0 = -3.3; // the anchor posts
  const ZP1 = 55.0;
  const maxG = (z0: number, z1: number) => {
    let mx = -1e9;
    for (let z = z0; z <= z1 + 1e-6; z += 0.25) for (let x = -HW - 0.2; x <= HW + 0.21; x += 0.15) mx = Math.max(mx, gAt(x, z));
    return mx;
  };
  const yA = maxG(LA0, LA1) + 0.06;
  const yB = maxG(LB1, LB0) + 0.06;
  const Y0 = yA;
  const SAG = 3.3;
  const deck = (z: number) => {
    const t = Math.max(0, Math.min(1, (z - LA1) / (LB1 - LA1)));
    return yA + (yB - yA) * t - 4 * SAG * t * (1 - t) - Y0;
  };
  // hand ropes hang post to post, 1.7 m up the posts, a little over a metre above the planks at mid span
  const HP = 1.7;
  const hand = (z: number) => {
    const u = Math.max(0, Math.min(1, (z - ZP0) / (ZP1 - ZP0)));
    return yA + (yB - yA) * u + HP - 4 * (SAG + HP - 1.08) * u * (1 - u) - Y0;
  };
  const STEP = 0.3;
  const nPl = Math.round((LB1 - LA1) / STEP);
  const missing = (k: number) => k > 6 && k < nPl - 6 && hash1(k * 12.7 + 4.1) < 0.07 && !(hash1((k - 1) * 12.7 + 4.1) < 0.07);

  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      // ---------------------------------------------------- landings: planks on sleepers on stacked stone
      for (const [z0, z1, seed] of [
        [LA0, LA1, 1],
        [LB1, LB0, 2],
      ] as [number, number, number][]) {
        const y = deck(z0);
        const n = Math.round((z1 - z0) / 0.3);
        for (let k = 0; k < n; k++) {
          const z = z0 + (k + 0.5) * ((z1 - z0) / n);
          tbox(m, (hash1(k * 3.1 + seed) - 0.5) * 0.08, y - 0.035, z, 1.7 + (hash1(k * 1.9 + seed) - 0.5) * 0.14, 0.07, (z1 - z0) / n - 0.03, shade(PLANK, 0.66 + 0.36 * hash1(k * 7.3 + seed * 11)));
        }
        for (const sx of [-1, 1]) trod(m, [sx * 0.7, y - 0.17, z0 - 0.15], [sx * 0.7, y - 0.17, z1 + 0.15], 0.1, 0.1, shade(TIMBER, 0.85 + 0.1 * sx));
        for (let k = 0; k < 4; k++) {
          const z = z0 + 0.3 + k * ((z1 - z0 - 0.6) / 3);
          for (const sx of [-1, 1]) {
            const gy = gAt(sx * 0.7, z) - Y0;
            if (gy < y - 3) continue;
            block(m, sx * 0.7, (y - 0.26 + gy - 0.3) / 2, z, 0.6, Math.max(0.2, y - 0.26 - gy + 0.3), 0.66, k * 7 + sx + seed * 31);
          }
        }
        // a flat stone to step up by
        const zs = seed === 1 ? z0 - 0.45 : z1 + 0.45;
        fieldStone(m, 0.05, gAt(0, zs) - Y0 + 0.02, zs, 0.6, 0.12, 0.42, shade(STONE, 0.9));
        // the sill log the ropes bear on, at the brink
        const zb = seed === 1 ? z1 : z0;
        trod(m, [-1.15, y - 0.12, zb], [1.15, y - 0.12, zb], 0.13, 0.13, shade(TIMBER, 0.75));
      }

      // ---------------------------------------------------- the span: three foot ropes, planks lashed across
      const fpts: V3[] = [];
      for (let k = 0; k <= 48; k++) {
        const z = LA1 + ((LB1 - LA1) * k) / 48;
        fpts.push([0, deck(z) - 0.08, z]);
      }
      for (const x of [-0.6, 0, 0.6]) {
        line(m, fpts.map((p) => [x, p[1], p[2]] as V3), x === 0 ? 0.03 : 0.045, shade(ROPE, x === 0 ? 0.8 : 0.9), 4);
        // the tails run back over the sill to the foot of the posts
        m.rod([x, deck(LA1) - 0.08, LA1], [x * 1.5, deck(LA0) - 0.1, ZP0], 0.04, 0.04, 4, shade(ROPE, 0.85), 0);
        m.rod([x, deck(LB1) - 0.08, LB1], [x * 1.5, deck(LB0) - 0.1, ZP1], 0.04, 0.04, 4, shade(ROPE, 0.85), 0);
      }
      for (let k = 0; k < nPl; k++) {
        if (missing(k)) continue;
        const z = LA1 + (k + 0.5) * STEP;
        const slope = (deck(z + 0.15) - deck(z - 0.15)) / 0.3;
        const h = hash1(k * 5.77 + 1.3);
        const fresh = h > 0.9;
        const broken = !fresh && hash1(k * 9.1 + 7) < 0.045 && k > 8 && k < nPl - 8;
        const c = fresh ? shade(0xb89466, 0.9 + 0.15 * hash1(k)) : shade(PLANK, 0.58 + 0.42 * h);
        m.push()
          .translate((hash1(k * 2.3) - 0.5) * 0.07, deck(z), z)
          .rotate(-Math.atan(slope) + (hash1(k * 3.9) - 0.5) * 0.05, (hash1(k * 4.3) - 0.5) * 0.07, (hash1(k * 6.1) - 0.5) * 0.06);
        if (broken) {
          // snapped short: half a board and a splintered stub
          const sx = hash1(k * 1.7) > 0.5 ? 1 : -1;
          m.box(sx * 0.3, -0.025, 0, 0.82, 0.05, STEP - 0.07, c, 0);
          m.box(-sx * 0.6, -0.04, 0, 0.2, 0.05, STEP - 0.1, shade(c, 0.8), 0);
        } else {
          m.box(0, -0.025, 0, 2 * HW + (hash1(k * 8.3) - 0.5) * 0.12, 0.05, STEP - 0.06 - 0.02 * hash1(k * 2.9), c, 0);
        }
        // lashings round the outer ropes, every other board
        if (k % 2 === 0) for (const sx of [-1, 1]) m.box(sx * 0.6, -0.04, 0, 0.09, 0.1, 0.07, shade(ROPE, 0.7), 0);
        m.pop();
      }

      // ---------------------------------------------------- hand ropes, hangers, rags
      for (const sx of [-1, 1]) {
        const pts: V3[] = [];
        for (let k = 0; k <= 56; k++) {
          const z = ZP0 + ((ZP1 - ZP0) * k) / 56;
          pts.push([sx * (RX + 0.2 * Math.pow(Math.abs(2 * (k / 56) - 1), 6)), hand(z), z]);
        }
        line(m, pts, 0.032, ROPE, 4);
        // hangers: a vertical and a diagonal at every pace, down to the outer foot rope
        const HS = 0.9;
        const nh = Math.floor((LB1 - LA1) / HS);
        for (let k = 0; k <= nh; k++) {
          const z = LA1 + k * HS;
          m.rod([sx * RX, hand(z), z], [sx * 0.62, deck(z) - 0.06, z], 0.011, 0.011, 3, shade(ROPE, 0.85), 0);
          if (k < nh) m.rod([sx * RX, hand(z), z], [sx * 0.62, deck(z + HS) - 0.06, z + HS], 0.009, 0.009, 3, shade(ROPE, 0.75), 0);
          // a knot where it hitches on
          if (k % 3 === 0) m.box(sx * RX, hand(z), z, 0.07, 0.07, 0.07, shade(ROPE, 0.7), 0);
        }
        // prayer rags knotted along the rope, thick near the middle where the nerve goes
        for (let k = 0; k < 64; k++) {
          const u = hash1(k * 3.3 + sx * 17);
          const z = LA1 + 1 + (LB1 - LA1 - 2) * (0.5 + (u - 0.5) * (0.55 + 0.45 * hash1(k * 1.1 + sx)));
          rag(m, sx * RX, hand(z) - 0.02, z, k * 2.7 + sx * 5);
        }
      }

      // ---------------------------------------------------- twin anchor posts each end, lintel, guys to deadmen
      for (const [zp, out, seed] of [
        [ZP0, -1, 1],
        [ZP1, 1, 2],
      ] as [number, number, number][]) {
        const yl = deck(zp);
        for (const sx of [-1, 1]) {
          const px = sx * 1.02;
          const gy = gAt(px, zp) - Y0;
          const top: V3 = [px + sx * 0.1, yl + 4.5, zp + out * 0.25];
          trod(m, [px, gy - 0.7, zp], top, 0.18, 0.11, shade(TIMBER, 0.82 + 0.16 * hash1(seed * 3 + sx)));
          // stones wedged round the foot
          for (let k = 0; k < 5; k++) {
            const a = k * 1.3 + seed;
            fieldStone(m, px + Math.cos(a) * 0.34, gy + 0.08, zp + Math.sin(a) * 0.34, 0.2, 0.16, 0.18, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k + seed)));
          }
          // rope turns where the hand rope and the guys make off
          for (const yy of [yl + HP, yl + 4.15]) {
            const u = (yy - (gy - 0.7)) / (yl + 4.5 - (gy - 0.7));
            m.cyl(px + sx * 0.1 * u, yy - 0.09, yy + 0.09, zp + out * 0.25 * u, 0.2 - 0.07 * u, 0.2 - 0.07 * u, 6, shade(ROPE, 0.8), 0);
          }
          // the back guy to a deadman: a log buried under a pile of stone
          const dz = zp + out * 4.8;
          const dx = sx * 2.1;
          const dgy = gAt(dx, dz) - Y0;
          m.rod([top[0], yl + 4.15, top[2]], [dx, dgy + 0.35, dz], 0.03, 0.03, 4, ROPE, 0);
          m.rod([px, yl + HP, zp], [dx, dgy + 0.3, dz], 0.03, 0.03, 4, shade(ROPE, 0.85), 0);
          trod(m, [dx - 0.6, dgy + 0.22, dz - out * 0.1], [dx + 0.6, dgy + 0.3, dz + out * 0.1], 0.13, 0.13, shade(TIMBER, 0.7));
          for (let k = 0; k < 6; k++) {
            const a = k * 1.05 + seed * 2 + sx;
            fieldStone(m, dx + Math.cos(a) * 0.42, dgy + 0.12 + (k % 2) * 0.16, dz + Math.sin(a) * 0.36 + out * 0.2, 0.3, 0.2, 0.26, shade(k % 2 ? STONE : STONE_DK, 0.8 + 0.25 * hash1(k * 3 + seed + sx)));
          }
          // a string of rags from the post head down to the hand rope
          const zr = zp - out * 9;
          const a: V3 = [top[0], yl + 4.4, top[2]];
          const b: V3 = [sx * RX, hand(zr), zr];
          const sp = sagPts(a, b, 0.5, 10);
          line(m, sp, 0.012, shade(ROPE, 0.9), 3);
          for (let k = 1; k < 20; k++) {
            const t = k / 20;
            const i = Math.min(9, Math.floor(t * 10));
            const w = t * 10 - i;
            const p0 = sp[i]!;
            const p1 = sp[i + 1]!;
            rag(m, p0[0] + (p1[0] - p0[0]) * w, p0[1] + (p1[1] - p0[1]) * w, p0[2] + (p1[2] - p0[2]) * w, k * 4.1 + seed * 9 + sx * 3);
          }
        }
        // the lintel, lashed on, with the warning hung under it
        trod(m, [-1.5, yl + 3.25, zp + out * 0.16], [1.5, yl + 3.32, zp + out * 0.16], 0.1, 0.09, shade(TIMBER, 0.9));
        for (const sx of [-1, 1]) m.cyl(sx * 1.1, yl + 3.1, yl + 3.46, zp + out * 0.12, 0.17, 0.17, 5, shade(ROPE, 0.75), 0);
        m.push().translate(0, yl + 2.78, zp + out * 0.2).rotate(0.06, out < 0 ? Math.PI : 0, 0.02);
        tbox(m, 0, 0, -0.025, 1.56, 0.44, 0.04, shade(WOOD.grey, 0.8));
        for (const sx of [-1, 1]) m.rod([sx * 0.66, 0.2, -0.02], [sx * 0.7, 0.5, -0.02], 0.012, 0.012, 3, ROPE, 0);
        d.sign(m, 'One at a time', 0, 0, 0.002, 1.5, 0.4, { bg: '#d8ccb4', ink: '#5a1c16', border: '#5a1c16' });
        m.pop();
        // a lantern on the gulch side of the lintel
        m.box(0.62, yl + 3.1, zp - out * 0.02, 0.02, 0.3, 0.02, IRON, 0.3);
        lantern(d, m, 0.62, yl + 2.72, zp - out * 0.02, true, 11);
      }
      // a steer skull on the near lintel: it is called Rattlesnake Gulch for the other thing
      m.push().translate(-0.45, deck(ZP0) + 3.5, ZP0 - 0.2).rotate(0.3, Math.PI, 0);
      m.blob(0, 0, 0, 0.13, 0.1, 0.12, 6, 2, 0xd8d0bc, 0);
      m.taper(0, -0.16, 0.05, 0.16, 0.26, 0.12, 0.5, 0.7, 0xcfc6b0, 0);
      for (const sx of [-1, 1]) m.rod([sx * 0.1, 0.03, 0], [sx * 0.42, 0.2, -0.02], 0.035, 0.012, 4, 0xbfb6a0, 0);
      m.pop();

      // ---------------------------------------------------- wind guys from the quarter points back to the lips
      for (const [zq, zl] of [
        [LA1 + (LB1 - LA1) * 0.24, -2.6],
        [LB1 - (LB1 - LA1) * 0.24, 54.4],
      ] as [number, number][]) {
        for (const sx of [-1, 1]) {
          const lx = sx * 6.2;
          const gy = gAt(lx, zl) - Y0;
          if (gy < -2.5) continue;
          m.rod([sx * 0.62, deck(zq) - 0.08, zq], [lx, gy + 0.25, zl], 0.022, 0.022, 3, shade(ROPE, 0.8), 0);
          trod(m, [lx - sx * 0.12, gy - 0.3, zl], [lx + sx * 0.14, gy + 0.5, zl], 0.06, 0.045, shade(TIMBER, 0.8));
          fieldStone(m, lx - sx * 0.25, gy + 0.08, zl + 0.2, 0.26, 0.18, 0.22, STONE_DK);
        }
      }

      // ---------------------------------------------------- what the menders left: boards, a rope coil, a cairn
      m.push().translate(2.6, gAt(2.6, -6.2) - Y0, -6.2).rotate(0, 0.5, 0);
      for (let k = 0; k < 7; k++) m.box((hash1(k * 3.3) - 0.5) * 0.1, 0.04 + Math.floor(k / 3) * 0.06, (k % 3) * 0.27 - 0.27, 1.5 + (hash1(k) - 0.5) * 0.2, 0.05, 0.24, shade(0xb89466, 0.82 + 0.25 * hash1(k * 2.1)), 0);
      m.cyl(1.2, 0, 0.14, 0.3, 0.34, 0.3, 8, ROPE, 0);
      m.cyl(1.2, 0.14, 0.26, 0.3, 0.3, 0.26, 8, shade(ROPE, 0.88), 0);
      m.box(-0.2, 0.2, 0.1, 0.08, 0.06, 0.3, IRON, 0.4); // a maul head
      m.rod([-0.2, 0.2, 0.1], [0.5, 0.26, 0.5], 0.02, 0.02, 4, WOOD.raw, 0);
      m.pop();
      for (const [cx, cz, s] of [
        [-2.6, -5.4, 1],
        [-2.4, 57.4, 0.8],
      ] as [number, number, number][]) {
        m.push().translate(cx, gAt(cx, cz) - Y0, cz);
        let y = 0;
        for (let k = 0; k < 6; k++) {
          const r = (0.46 - k * 0.06) * s;
          fieldStone(m, (hash1(k * 3.1 + cx) - 0.5) * 0.08, y + r * 0.35, (hash1(k * 5.3 + cz) - 0.5) * 0.08, r, r * 0.42, r * 0.9, shade(k % 2 ? STONE : STONE_DK, 0.82 + 0.26 * hash1(k * 7 + cx)));
          y += r * 0.62;
        }
        m.rod([0, y - 0.1, 0], [0.06, y + 1.1, 0], 0.02, 0.014, 4, WOOD.grey, 0);
        for (let k = 0; k < 4; k++) rag(m, 0.04, y + 1.05 - k * 0.2, 0, k * 3.3 + cx);
        m.pop();
      }
    },
    Y0,
  );

  // ------------------------------------------------------------ collision
  slab(d, wAt(0, deck(LA0) + Y0, LA0), wAt(0, deck(LA1) + Y0, LA1), 0.85, 0.5);
  slab(d, wAt(0, deck(LB1) + Y0, LB1), wAt(0, deck(LB0) + Y0, LB0), 0.85, 0.5);
  const NS = 30;
  for (let k = 0; k < NS; k++) {
    const za = LA1 + ((LB1 - LA1) * k) / NS;
    const zb = LA1 + ((LB1 - LA1) * (k + 1)) / NS;
    slab(d, wAt(0, deck(za) + Y0, za), wAt(0, deck(zb) + Y0, zb), HW + 0.06, 0.16, 0.1);
  }
  // thin solid rails under the hand ropes, post to post
  const NR = 32;
  for (let k = 0; k < NR; k++) {
    const za = ZP0 + ((ZP1 - ZP0) * k) / NR;
    const zb = ZP0 + ((ZP1 - ZP0) * (k + 1)) / NR;
    for (const sx of [-1, 1]) slab(d, wAt(sx * (RX + 0.03), hand(za) + Y0, za), wAt(sx * (RX + 0.03), hand(zb) + Y0, zb), 0.04, 1.5, 0.08);
  }
  for (const zp of [ZP0, ZP1]) {
    for (const sx of [-1, 1]) {
      const [wx, wz] = loc(f, sx * 1.04, zp);
      d.post(wx, g.heightAt(wx, wz) - 0.3, wz, 0.2, 5);
      const [dx, dz] = loc(f, sx * 2.1, zp + (zp < 20 ? -4.8 : 4.8));
      d.solid(dx, dz, f.yaw, g.heightAt(dx, dz), 0, 0.2, 0, 0.6, 0.3, 0.45);
    }
  }
  {
    const [bx, bz] = loc(f, 2.9, -6.1);
    d.solid(bx, bz, f.yaw + 0.5, g.heightAt(bx, bz), 0, 0.1, 0, 1.0, 0.14, 0.5);
    for (const [cx, cz] of [
      [-2.6, -5.4],
      [-2.4, 57.4],
    ] as [number, number][]) {
      const [wx, wz] = loc(f, cx, cz);
      d.post(wx, g.heightAt(wx, wz), wz, 0.4, 0.9);
    }
  }
  for (const z of [-4, 56]) {
    const [wx, wz] = loc(f, 0, z);
    keep.push({ x: wx, z: wz, r: 6 });
  }
}

// ====================================================================== Telegraph Hill

/** Model in world coordinates, filed under the cell of (cx, cz). */
function world(d: Dresser, cx: number, cz: number, fn: (m: MeshBuilder) => void): void {
  d.place(
    cx,
    cz,
    0,
    (m) => {
      m.push().translate(-cx, 0, -cz);
      fn(m);
      m.pop();
    },
    0,
  );
}

/**
 * A post-and-two-rail guard from a to b (world points on the deck), with its collision. `held`: nobody hops over it with
 * the stick held, for these stand on stairs and landings up to a hundred metres high.
 */
function guard(d: Dresser, m: MeshBuilder, a: V3, b: V3, col: Col = TIMBER, held = true, groups?: number): void {
  if (held) d.guard(a, b);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.max(1, Math.round(len / 1.7));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    m.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.5, a[2] + (b[2] - a[2]) * t, 0.09, 1.1, 0.09, shade(col, 0.85 + 0.25 * hash1(k * 3.3 + a[0] + a[2])), 0);
  }
  baulk(m, [a[0], a[1] + 1.02, a[2]], [b[0], b[1] + 1.02, b[2]], 0.1, 0.07, shade(col, 1.2), { caps: 0 });
  baulk(m, [a[0], a[1] + 0.52, a[2]], [b[0], b[1] + 0.52, b[2]], 0.05, 0.09, shade(col, 1.0), { caps: 0 });
  // (a bullet goes between the rails: physics/fence.ts)
  const drawn: Fence = { a, b, rails: [[1.02, 1.02, 0.035], [0.52, 0.52, 0.045]], stakes: Array.from({ length: n + 1 }, (_, k) => [(len * k) / n, 0.045, 1.05] as const) };
  // upright walls only: a tilted slab would poke an unseen corner out past the head of a flight
  const ns = Math.max(1, Math.ceil(Math.abs(b[1] - a[1]) / 1.0));
  for (let k = 0; k < ns; k++) {
    const p = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const p0 = p(k / ns);
    const p1 = p((k + 1) / ns);
    const hi = Math.max(p0[1], p1[1]) + 1.1;
    const lo = Math.min(p0[1], p1[1]) - 0.15;
    slab(d, [p0[0], hi, p0[2]], [p1[0], hi, p1[2]], 0.05, hi - lo, 0.02, drawn, groups);
  }
}

/**
 * The lineman's stair up the south-east face of Telegraph Hill: twelve flights
 * of fifteen risers. Eight fold back and forth in a two-lane tower pinned to
 * the cliff, four more step out down the talus on trestles, and a last short
 * run of steps comes down to the flat. Each flight walks on one ramp.
 */
function hillStair(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const X0 = 93.0;
  const XA = 94.6;
  const XB = 99.7;
  const X1 = 101.3;
  const LANE = 1.6;
  const ZE = (j: number) => 44.6 + j * LANE;
  const NF = 12;
  const NS = 15;
  const TOP = g.heightAt(93.8, 39.6);
  const FOOT = g.heightAt(93.8, ZE(5) + 0.8) + 0.15;
  const H = (TOP - FOOT) / NF;
  const RISE = H / NS;
  const laneOf = (i: number) => (i < 8 ? i % 2 : i - 6);
  const yTop = (i: number) => TOP - i * H;
  // the last run: south off the foot landing, down the talus to the flat
  const TZ0 = ZE(6);
  let TZ1 = TZ0 + 2;
  while (TZ1 < TZ0 + 7 && FOOT - (TZ1 - TZ0) * 0.74 > g.heightAt(93.8, TZ1) + 0.12) TZ1 += 0.25;
  const TY1 = g.heightAt(93.8, TZ1) + 0.1;

  // every deck corner tells the column under it how high to stand
  const tops = new Map<string, number>();
  const corner = (x: number, j: number, y: number) => {
    const k = `${x},${j}`;
    tops.set(k, Math.max(tops.get(k) ?? -1e9, y));
  };
  interface Landing {
    xa: number;
    xb: number;
    j0: number;
    j1: number;
    y: number;
    east: boolean;
  }
  const landings: Landing[] = [{ xa: X0, xb: XA, j0: 0, j1: 1, y: TOP, east: false }];
  for (let i = 0; i < NF; i++) {
    const l = laneOf(i);
    const east = i % 2 === 0;
    corner(east ? XA : XB, l, yTop(i));
    corner(east ? XA : XB, l + 1, yTop(i));
    corner(east ? XB : XA, l, yTop(i + 1));
    corner(east ? XB : XA, l + 1, yTop(i + 1));
    const ln = i < NF - 1 ? laneOf(i + 1) : l;
    landings.push({ xa: east ? XB : X0, xb: east ? X1 : XA, j0: Math.min(l, ln), j1: Math.max(l, ln) + 1, y: yTop(i + 1), east });
  }
  for (const L of landings) for (const x of [L.xa, L.xb]) for (let j = L.j0; j <= L.j1; j++) corner(x, j, L.y);
  // the tower proper stands full height on all twelve legs
  for (const x of [X0, XA, XB, X1]) for (let j = 0; j <= 2; j++) corner(x, j, TOP);

  world(d, 97, 49, (m) => {
    const tcol = (seed: number) => shade(seed % 3 ? TIMBER : TIMBER_LT, 0.82 + 0.3 * hash1(seed * 1.7));
    // ---------------------------------------------------- columns
    for (const [k, y] of tops) {
      const [xs, js] = k.split(',');
      const x = Number(xs);
      const j = Number(js);
      const z = ZE(j);
      const gy = g.heightAt(x, z);
      if (y + 1.15 - gy < 0.6) continue;
      m.box(x, (gy - 0.7 + y + 1.15) / 2, z, 0.17, y + 1.15 - gy + 0.7, 0.17, tcol(x * 7 + j * 13), 0);
      // a stone under each foot
      fieldStone(m, x, gy + 0.05, z, 0.34, 0.2, 0.34, shade(STONE_DK, 0.85 + 0.2 * hash1(x + j)));
    }
    // ---------------------------------------------------- the tower: ring beams at every landing, diagonals in every panel
    const zN = ZE(0);
    const zS = ZE(2);
    for (let k = 0; k <= 8; k++) {
      const y = TOP - k * H - 0.22;
      for (const z of [zN, zS]) beam(m, [X0 - 0.15, y, z], [X1 + 0.15, y, z], 0.12, 0.16, tcol(k * 5 + z), 0);
      for (const x of [X0, X1]) beam(m, [x, y, zN - 0.15], [x, y, zS + 0.15], 0.12, 0.16, tcol(k * 3 + x), 0);
      if (k === 8) break;
      const y1 = y - H;
      const flip = k % 2 === 0;
      // long faces
      for (const z of [zN - 0.02, zS + 0.02]) {
        m.rod([flip ? XA : XB, y - 0.1, z], [flip ? XB : XA, y1 + 0.1, z], 0.05, 0.05, 4, tcol(k * 11 + z), 0);
        m.rod([flip ? XB : XA, y - 0.1, z], [(XA + XB) / 2, (y + y1) / 2, z], 0.04, 0.04, 4, tcol(k * 17 + z), 0);
      }
      // end faces
      for (const x of [X0 - 0.02, X1 + 0.02]) m.rod([x, y - 0.1, flip ? zN : zS], [x, y1 + 0.1, flip ? zS : zN], 0.05, 0.05, 4, tcol(k * 7 + x), 0);
      // tie-backs: struts let into the cliff
      if (k > 0) {
        for (const x of [XA, XB]) {
          let z = zN;
          while (z > zN - 7 && g.heightAt(x, z) < y - 0.2) z -= 0.25;
          if (z > zN - 7) {
            m.rod([x, y, zN], [x, y + 0.1, z - 0.3], 0.07, 0.07, 5, tcol(k * 23 + x), 0);
            m.box(x, y + 0.1, z + 0.05, 0.34, 0.34, 0.1, IRON, 0.4);
          }
        }
      }
    }
    // ---------------------------------------------------- the trestles under the talus flights
    for (let j = 3; j <= 6; j++) {
      const z = ZE(j);
      const ya = tops.get(`${XA},${j}`);
      const yb = tops.get(`${XB},${j}`);
      if (ya === undefined || yb === undefined) continue;
      const ga = g.heightAt(XA, z);
      const gb = g.heightAt(XB, z);
      const t = Math.min(ya, yb) - 0.5;
      if (t - Math.max(ga, gb) > 2.2) {
        m.rod([XA, ga + 0.4, z], [XB, t, z], 0.045, 0.045, 4, tcol(j * 31), 0);
        m.rod([XB, gb + 0.4, z], [XA, t, z], 0.045, 0.045, 4, tcol(j * 37), 0);
      }
      for (const x of [X0, XA, XB, X1]) {
        const y0 = tops.get(`${x},${j - 1}`);
        const y1 = tops.get(`${x},${j}`);
        if (y0 === undefined || y1 === undefined) continue;
        const gg = Math.max(g.heightAt(x, z), g.heightAt(x, ZE(j - 1)));
        for (let y = Math.min(y0, y1) - 0.3; y > gg + 1.2; y -= 3.2) beam(m, [x, y, ZE(j - 1)], [x, y, z], 0.09, 0.13, tcol(j * 3 + x + y), 0);
      }
    }

    // ---------------------------------------------------- flights
    for (let i = 0; i < NF; i++) {
      const east = i % 2 === 0;
      const xT = east ? XA : XB;
      const xB = east ? XB : XA;
      const zc = ZE(laneOf(i)) + LANE / 2;
      const yT = yTop(i);
      const yB = yTop(i + 1);
      const run = (xB - xT) / (NS - 1);
      for (let s = 0; s < NS - 1; s++) tbox(m, xT + run * (s + 0.5), yT - (s + 1) * RISE - 0.03, zc, Math.abs(run) + 0.03, 0.06, LANE - 0.16, shade(PLANK, 0.7 + 0.4 * hash1(i * 17 + s * 3.1)));
      for (const sz of [-1, 1]) {
        const z = zc + sz * (LANE / 2 - 0.07);
        beam(m, [xT, yT - 0.26, z], [xB, yB - 0.26, z], 0.07, 0.26, tcol(i * 5 + sz), 0);
        guard(d, m, [xT, yT - RISE / 2, z], [xB, yB + RISE / 2, z]);
      }
      slab(d, [xT, yT - RISE / 2 + 0.03, zc], [xB, yB + RISE / 2 + 0.03, zc], LANE / 2 - 0.04, 0.25);
    }

    // ---------------------------------------------------- landings
    landings.forEach((L, li) => {
      const z0 = ZE(L.j0);
      const z1 = ZE(L.j1);
      const n = Math.round((z1 - z0) / 0.27);
      for (let k = 0; k < n; k++) tbox(m, (L.xa + L.xb) / 2 + (hash1(k * 3.3 + li) - 0.5) * 0.05, L.y - 0.035, z0 + ((k + 0.5) * (z1 - z0)) / n, L.xb - L.xa - 0.04, 0.07, (z1 - z0) / n - 0.02, shade(PLANK, 0.68 + 0.4 * hash1(k * 5.1 + li * 9)));
      for (const x of [L.xa + 0.22, L.xb - 0.22]) beam(m, [x, L.y - 0.16, z0], [x, L.y - 0.16, z1], 0.1, 0.18, tcol(li * 3 + x), 0);
      for (const z of [z0, z1]) beam(m, [L.xa, L.y - 0.16, z], [L.xb, L.y - 0.16, z], 0.1, 0.18, tcol(li * 7 + z), 0);
      d.solid((L.xa + L.xb) / 2, (z0 + z1) / 2, 0, L.y, 0, -0.15, 0, (L.xb - L.xa) / 2, 0.15, (z1 - z0) / 2);
      const xo = L.east ? L.xb - 0.05 : L.xa + 0.05;
      const first = li === 0;
      const last = li === landings.length - 1;
      guard(d, m, [xo, L.y, z0], [xo, L.y, z1]);
      if (!first) guard(d, m, [L.xa, L.y, z0 + 0.05], [L.xb, L.y, z0 + 0.05]);
      if (!last) guard(d, m, [L.xa, L.y, z1 - 0.05], [L.xb, L.y, z1 - 0.05]);
    });

    // ---------------------------------------------------- the gangway from the head of the stair onto the hill
    let gz = zN;
    while (gz > zN - 8 && g.heightAt(93.8, gz) < TOP - 0.12) gz -= 0.2;
    gz -= 0.3;
    {
      const n = Math.round((zN - gz) / 0.27);
      for (let k = 0; k < n; k++) tbox(m, 93.8, TOP - 0.035, gz + ((k + 0.5) * (zN - gz)) / n, LANE - 0.04, 0.07, (zN - gz) / n - 0.02, shade(PLANK, 0.68 + 0.4 * hash1(k * 4.7)));
      for (const x of [X0 + 0.1, XA - 0.1]) {
        beam(m, [x, TOP - 0.17, gz], [x, TOP - 0.17, zN], 0.12, 0.2, tcol(x), 0);
        guard(d, m, [x, TOP, gz + 0.4], [x, TOP, zN]);
        // a knee from the cliff under each stringer
        const zk = (gz + zN) / 2;
        let yk = TOP - 0.3;
        while (yk > TOP - 6 && g.heightAt(x, zk - 1.2) < yk) yk -= 0.25;
        m.rod([x, TOP - 0.25, zk + 0.6], [x, yk - 0.2, zk - 1.2], 0.07, 0.07, 5, tcol(x * 3), 0);
      }
      d.solid(93.8, (gz + zN) / 2, 0, TOP, 0, -0.15, 0, LANE / 2, 0.15, (zN - gz) / 2 + 0.1);
    }

    // ---------------------------------------------------- the foot: steps down the talus to the flat
    {
      const drop = FOOT - TY1;
      const n = Math.max(3, Math.round(drop / 0.22));
      const run = (TZ1 - TZ0) / n;
      for (let s = 0; s < n; s++) {
        const z = TZ0 + run * (s + 0.5);
        const y = FOOT - ((s + 1) * drop) / (n + 1);
        tbox(m, 93.8, y - 0.04, z, LANE - 0.1, 0.08, run + 0.04, shade(PLANK, 0.7 + 0.4 * hash1(s * 2.7)));
        if (s % 3 === 1) for (const sx of [-1, 1]) m.box(93.8 + sx * 0.72, (y + g.heightAt(93.8 + sx * 0.72, z)) / 2 - 0.3, z, 0.12, Math.max(0.3, y - g.heightAt(93.8 + sx * 0.72, z)) + 0.6, 0.12, tcol(s), 0);
      }
      for (const sx of [-1, 1]) {
        beam(m, [93.8 + sx * 0.72, FOOT - 0.26, TZ0], [93.8 + sx * 0.72, TY1 - 0.2, TZ1], 0.07, 0.24, tcol(sx + 9), 0);
        guard(d, m, [93.8 + sx * 0.76, FOOT - 0.1, TZ0], [93.8 + sx * 0.76, TY1 + 0.1, TZ1 - 0.3]);
      }
      slab(d, [93.8, FOOT - 0.06, TZ0], [93.8, TY1 + 0.02, TZ1], LANE / 2 - 0.04, 0.3, 0.2);
    }

    // ---------------------------------------------------- the head: a tin canopy and the stair lantern, the hoist
    {
      const cy = TOP + 2.55;
      for (const [x, z] of [
        [X0, ZE(0)],
        [XA, ZE(0)],
        [X0, ZE(1)],
        [XA, ZE(1)],
      ] as [number, number][])
        m.box(x, TOP + 1.9, z, 0.13, 1.5, 0.13, tcol(x + z), 0);
      for (let k = 0; k < 4; k++) {
        const xa = X0 - 0.3 + (k * (XA - X0 + 0.6)) / 4;
        const xb = X0 - 0.3 + ((k + 1) * (XA - X0 + 0.6)) / 4;
        m.poly(
          [
            [xa, cy + 0.35, ZE(0) - 0.3],
            [xb, cy + 0.35, ZE(0) - 0.3],
            [xb, cy, ZE(1) + 0.35],
            [xa, cy, ZE(1) + 0.35],
          ],
          shade(k === 2 ? 0x8a5a3a : 0x7f8388, 0.8 + 0.3 * hash1(k * 3.1)),
          0.4,
          0,
          true,
        );
      }
      tbox(m, 93.8, cy + 0.12, ZE(0) + 0.8, 1.9, 0.08, 0.08, TIMBER);
      lantern(d, m, 93.8, cy - 0.35, ZE(0) + 1.0, true, 14);
      // the davit: a boom over the east end, its fall hanging the height of the cliff to the sling at the bottom
      const bx = X1 + 1.5;
      const bz = ZE(1);
      beam(m, [X1 - 1.4, TOP + 1.25, bz], [bx, TOP + 1.9, bz], 0.14, 0.16, TIMBER_LT, 0);
      trod(m, [X1, TOP + 0.2, bz], [bx - 0.3, TOP + 1.7, bz], 0.05, 0.05, TIMBER);
      m.cyl(bx - 0.1, TOP + 1.62, TOP + 1.84, bz, 0.14, 0.14, 7, IRON, 0.5);
      const gyb = g.heightAt(bx, bz);
      m.rod([bx - 0.1, TOP + 1.62, bz], [bx - 0.1, gyb + 3.4, bz], 0.014, 0.014, 3, ROPE, 0);
      // the sling: a crate of insulators that never got to the top
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as [number, number][])
        m.rod([bx - 0.1, gyb + 3.4, bz], [bx - 0.1 + sx * 0.36, gyb + 2.7, bz + sz * 0.36], 0.012, 0.012, 3, ROPE, 0);
      m.push().translate(bx - 0.1, gyb + 2.0, bz).rotate(0.05, 0.4, 0.04);
      crate(m, 0, 0, 0, 0.72, 0);
      m.pop();
    }
    // lanterns at the turn of the tower onto the trestles, and at the foot
    tbox(m, X0 + 0.05, yTop(8) + 1.9, ZE(1) + 0.1, 0.09, 1.8, 0.09, TIMBER);
    tbox(m, X0 + 0.35, yTop(8) + 2.7, ZE(1) + 0.1, 0.7, 0.07, 0.07, TIMBER);
    lantern(d, m, X0 + 0.6, yTop(8) + 2.35, ZE(1) + 0.1, true, 12);
    const fz = TZ1 + 0.5;
    const fy = g.heightAt(95.0, fz);
    tbox(m, 95.0, fy + 1.3, fz, 0.13, 3.0, 0.13, TIMBER);
    tbox(m, 95.3, fy + 2.7, fz, 0.7, 0.07, 0.07, TIMBER);
    lantern(d, m, 95.55, fy + 2.35, fz, true, 12);
  });
  d.post(95.0, g.heightAt(95.0, TZ1 + 0.5), TZ1 + 0.5, 0.12, 2.6);
  // tower legs stop a body as well as a bullet
  for (const [k, y] of tops) {
    const [xs, js] = k.split(',');
    const x = Number(xs);
    const z = ZE(Number(js));
    const gy = g.heightAt(x, z);
    if (y + 1.15 - gy > 2) d.post(x, gy - 0.3, z, 0.12, y + 1.15 - gy);
  }
  keep.push({ x: 97.2, z: 50.5, r: 0, hx: 5.6, hz: 7, yaw: 0 });
  keep.push({ x: 94.4, z: (TZ0 + TZ1) / 2 + 1, r: 3 });
}

// ====================================================================== the telegraph line

const GLASS: Col = 0x8fb0a4;
const POLE_H = 7.3;
const WIRE_R = 0.02;

/** A line pole: two cross-arms on braces, glass insulators, step pegs. Arms lie along local x. */
function linePole(m: MeshBuilder, x: number, y: number, z: number, yaw: number, h = POLE_H, seed = 0): void {
  m.push()
    .translate(x, y, z)
    .rotate((hash1(seed * 3.1) - 0.5) * 0.05, yaw, (hash1(seed * 5.7) - 0.5) * 0.05);
  const c = shade(TIMBER, 0.8 + 0.3 * hash1(seed * 1.3));
  m.rod([0, -1.1, 0], [0, h, 0], 0.15, 0.09, 6, c, 0);
  for (const [ay, half, n] of [
    [h - 0.6, 0.95, 4],
    [h - 1.2, 0.7, 2],
  ] as [number, number, number][]) {
    m.box(0, ay, 0.1, half * 2, 0.11, 0.11, shade(c, 0.9), 0);
    for (const sx of [-1, 1]) m.rod([0, ay - 0.55, 0.1], [sx * half * 0.7, ay - 0.04, 0.1], 0.025, 0.025, 3, IRON, 0.4);
    for (let k = 0; k < n; k++) {
      const ox = n === 4 ? [-0.8, -0.3, 0.3, 0.8][k]! : [-0.55, 0.55][k]!;
      m.cyl(ox, ay + 0.05, ay + 0.1, 0.1, 0.022, 0.022, 4, IRON, 0.4);
      m.cyl(ox, ay + 0.1, ay + 0.22, 0.1, 0.05, 0.035, 5, GLASS, 0.85);
    }
  }
  for (let k = 0; k < 6; k++) m.rod([0, 2.4 + k * 0.62, 0], [(k % 2 ? 1 : -1) * 0.3, 2.42 + k * 0.62, 0], 0.016, 0.016, 3, IRON, 0.4);
  m.box(0, 1.7, 0.14, 0.22, 0.16, 0.02, 0xd8ccb4, 0);
  m.pop();
}

/** Where a wire sits on a pole's insulator: `off` along the arm; `lower` for the second arm. */
function armPt(x: number, y: number, z: number, yaw: number, off: number, lower = false, h = POLE_H): V3 {
  return [x + off * Math.cos(yaw) + 0.1 * Math.sin(yaw), y + h - (lower ? 1.2 : 0.6) + 0.2, z - off * Math.sin(yaw) + 0.1 * Math.cos(yaw)];
}

/** One wire from a to b with `sag` of belly, filed in the cell of its middle. */
function wire(d: Dresser, a: V3, b: V3, sag: number, r = WIRE_R, col: Col = CABLE): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  world(d, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (m) => line(m, sagPts(a, b, sag, Math.max(4, Math.min(14, Math.round(len / 4)))), r, col, 3, 0.3));
}

interface Pole {
  x: number;
  y: number;
  z: number;
  yaw: number;
  h: number;
}

/** Poles through `pts` with three wires strung between them; the first may stand taller. */
function poleLine(d: Dresser, pts: [number, number][], seed: number, first = POLE_H): Pole[] {
  const g = d.ground;
  const poles: Pole[] = pts.map(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    return { x, y: g.heightAt(x, z), z, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), h: i ? POLE_H : first };
  });
  poles.forEach((p, i) => {
    d.place(p.x, p.z, 0, (m) => linePole(m, 0, 0, 0, p.yaw, p.h, seed + i), p.y);
    d.post(p.x, p.y - 0.3, p.z, 0.16, 4.5);
  });
  for (let i = 0; i < poles.length - 1; i++) {
    const p = poles[i]!;
    const q = poles[i + 1]!;
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const sag = Math.min(1.6, (len * len) / 720);
    for (const [off, low] of [
      [-0.8, false],
      [0.8, false],
      [0.55, true],
    ] as [number, boolean][])
      wire(d, armPt(p.x, p.y, p.z, p.yaw, off, low, p.h), armPt(q.x, q.y, q.z, q.yaw, off, low, q.h), sag * (low ? 1.12 : 1));
  }
  return poles;
}

/**
 * The Western Territorial's wire: out of Brasscap west to the relay under
 * Telegraph Hill and up the cliff to the mast, and east along the rim road to
 * the Needles. The town's own pole at the telegraph office is the junction.
 */
function telegraphLine(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const TOWN: [number, number] = [243.5, 47];
  // A topmast spliced to the town pole, with a junction arm square to the rim line. The wires cross
  // Main Street from it ten metres up: at five and a half they hung under the eye of a camera behind a
  // rider and ruled three lines through every roof in town.
  const UP = 10.1;
  d.place(TOWN[0], TOWN[1], 0, (m) => {
    m.rod([0.17, 5.0, 0], [0.12, UP + 0.45, 0], 0.075, 0.055, 6, shade(TIMBER, 0.85), 0);
    for (const y of [5.25, 5.75, 7.0]) m.cyl(0.08, y, y + 0.07, 0, 0.2, 0.2, 6, IRON, 0.4);
    tbox(m, 0.12, UP, 0.12, 0.11, 0.11, 2.0, shade(TIMBER, 0.9));
    for (const oz of [-0.8, 0.8]) m.cyl(0.12, UP + 0.05, UP + 0.21, oz + 0.12, 0.05, 0.035, 5, GLASS, 0.85);
    for (const sz of [-1, 1]) m.rod([0.12, UP - 0.55, 0.12], [0.12, UP - 0.05, 0.12 + sz * 0.6], 0.025, 0.025, 3, IRON, 0.4);
  });
  const ty = g.heightAt(TOWN[0], TOWN[1]);
  const junction = (sz: number): V3 => [TOWN[0] + 0.12, ty + UP + 0.21, TOWN[1] + sz * 0.8 + 0.12];

  // ---------------------------------------------------- west: along the north side of the draw road to the relay cabin
  const west = poleLine(
    d,
    [
      [219.5, 44.5],
      [195.5, 46.5],
      [171.5, 48.5],
      [148, 49.5],
      [127, 42.8],
      [116.2, 51.8],
    ],
    20,
    10.7,
  );
  // ---------------------------------------------------- east: the rim road, round the foot of the first spire, up into the Needles
  const east = poleLine(
    d,
    [
      [262.5, 53.5],
      [286, 58.5],
      [310.5, 61],
      [337.5, 65],
      [361, 61.5],
      [381.5, 63],
      [404.5, 65.5],
      [427.5, 64.3],
      [438, 53.2], // (hard against the wall's foot: a metre out from it, horse and rider wedged behind the pole)
      [441.6, 44.9],
    ],
    40,
  );
  for (const [p, flip] of [
    [west[0]!, 1],
    [east[0]!, -1],
  ] as [Pole, number][]) {
    for (const sz of [-1, 1]) wire(d, junction(sz), armPt(p.x, p.y, p.z, p.yaw, sz * flip * 0.8, false, p.h), 0.7);
  }

  // ---------------------------------------------------- the mast on the hill, and the span up the cliff to it
  const MX = 98.2;
  const MZ = 36.2;
  const MH = 15;
  const my = g.heightAt(MX, MZ);
  const T1: [number, number] = [82.2, 28.2];
  const myaw = Math.atan2(T1[0] - MX, T1[1] - MZ);
  d.place(
    MX,
    MZ,
    myaw,
    (m) => {
      m.rod([0, -1.4, 0], [0, MH, 0], 0.23, 0.11, 7, shade(TIMBER, 0.95), 0);
      // stones wedged round the foot
      for (let k = 0; k < 7; k++) fieldStone(m, Math.cos(k * 0.9) * 0.5, 0.1, Math.sin(k * 0.9) * 0.5, 0.26, 0.2, 0.24, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k)));
      for (const [ay, half, ins] of [
        [MH - 0.7, 1.3, [-1.15, -0.7, -0.3, 0.3, 0.7, 1.15]],
        [MH - 1.5, 1.1, [-0.9, -0.4, 0.4, 0.9]],
        [MH - 2.3, 0.85, [-0.65, 0.65]],
      ] as [number, number, number[]][]) {
        tbox(m, 0, ay, 0.12, half * 2, 0.13, 0.13, shade(TIMBER, 0.85));
        for (const sx of [-1, 1]) m.rod([0, ay - 0.7, 0.12], [sx * half * 0.75, ay - 0.05, 0.12], 0.028, 0.028, 3, IRON, 0.4);
        for (const ox of ins) {
          m.cyl(ox, ay + 0.06, ay + 0.12, 0.12, 0.024, 0.024, 4, IRON, 0.4);
          m.cyl(ox, ay + 0.12, ay + 0.26, 0.12, 0.055, 0.038, 5, GLASS, 0.85);
        }
      }
      // the crow's nest and the pegs up to it
      const NY = 8.6;
      for (let k = 0; k < 5; k++) tbox(m, -0.64 + k * 0.32, NY, 0, 0.3, 0.06, 1.5, shade(PLANK, 0.7 + 0.35 * hash1(k * 2.9)));
      for (const sx of [-1, 1]) {
        trod(m, [sx * 0.7, NY - 0.05, 0], [0, NY - 1.5, 0], 0.045, 0.045, TIMBER);
        for (const sz of [-1, 1]) tbox(m, sx * 0.74, NY + 0.5, sz * 0.7, 0.06, 1.0, 0.06, TIMBER);
        m.rod([sx * 0.74, NY + 0.98, -0.7], [sx * 0.74, NY + 0.98, 0.7], 0.025, 0.025, 4, TIMBER_LT, 0);
      }
      for (const sz of [-1, 1]) m.rod([-0.74, NY + 0.98, sz * 0.7], [0.74, NY + 0.98, sz * 0.7], 0.025, 0.025, 4, TIMBER_LT, 0);
      for (let k = 0; k < 22; k++) m.rod([0, 1.0 + k * 0.56, 0], [(k % 2 ? 1 : -1) * 0.34, 1.02 + k * 0.56, 0], 0.018, 0.018, 3, IRON, 0.4);
      // the night lamp on its iron arm: the light Brasscap reads the hill by
      m.rod([0, 5.2, 0], [0, 5.5, 1.1], 0.03, 0.03, 4, IRON, 0.4);
      m.rod([0, 4.5, 0], [0, 5.4, 0.9], 0.02, 0.02, 3, IRON, 0.4);
      lantern(d, m, 0, 5.1, 1.1, true, 16);
      // a company pennant at the truck
      m.rod([0, MH, 0], [0, MH + 1.2, 0], 0.03, 0.02, 4, TIMBER, 0);
      m.poly(
        [
          [0, MH + 1.15, 0],
          [0, MH + 0.6, 0],
          [0.5, MH + 0.8, 1.5],
        ],
        0xa83a2a,
        0,
        0,
        true,
      );
    },
    my,
  );
  d.post(MX, my, MZ, 0.26, 7);
  // four guys to pins in the cap rock
  world(d, MX, MZ, (m) => {
    for (let k = 0; k < 4; k++) {
      const a = 0.5 + k * (Math.PI / 2);
      let r = 6.4;
      while (r > 3 && g.heightAt(MX + Math.cos(a) * r, MZ + Math.sin(a) * r) < my - 0.6) r -= 0.4;
      const px = MX + Math.cos(a) * r;
      const pz = MZ + Math.sin(a) * r;
      const py = g.heightAt(px, pz);
      m.rod([MX, my + 11.6, MZ], [px, py + 0.25, pz], 0.014, 0.014, 3, CABLE, 0.3);
      m.rod([px - Math.cos(a) * 0.12, py - 0.2, pz - Math.sin(a) * 0.12], [px + Math.cos(a) * 0.1, py + 0.4, pz + Math.sin(a) * 0.1], 0.035, 0.03, 4, IRON, 0.5);
      fieldStone(m, px + 0.25, py + 0.08, pz + 0.1, 0.24, 0.16, 0.22, STONE_DK);
    }
  });
  const mastPt = (off: number, lower = false): V3 => [MX + off * Math.cos(myaw) + 0.12 * Math.sin(myaw), my + MH - (lower ? 1.5 : 0.7) + 0.24, MZ - off * Math.sin(myaw) + 0.12 * Math.cos(myaw)];
  const foot = west[west.length - 1]!;
  for (const [off, low] of [
    [-0.8, false],
    [0.8, false],
    [0.55, true],
  ] as [number, boolean][])
    wire(d, armPt(foot.x, foot.y, foot.z, foot.yaw, off, low), mastPt(off * (low ? 0.7 : 0.9), low), 1.4);

  // ---------------------------------------------------- on across the hilltop, off the north-west corner to the next county
  const top = poleLine(
    d,
    [
      T1,
      [69.5, 20.5],
      [58, 8],
      [46, -6],
      [34, -21],
    ],
    60,
  );
  // the cut: both wires down between the mast and the first pole, the ends lying by the splice post
  const t1 = top[0]!;
  world(d, 88, 31, (m) => {
    for (const off of [-0.8, 0.8]) {
      const a = mastPt(off * 0.9);
      const dropX = MX + (T1[0] - MX) * 0.34 + off * 0.5;
      const dropZ = MZ + (T1[1] - MZ) * 0.34 - off * 0.6;
      const b: V3 = [dropX, my + 0.04, dropZ];
      const pts = sagPts(a, b, 2.2, 8);
      // along the ground toward the post, in loose kinks
      for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        pts.push([dropX + (81.4 + off * 0.5 - dropX) * t + Math.sin(k * 2.3 + off) * 0.35, my + 0.03 + (k === 5 ? 0.25 : 0), dropZ + (30.4 - off * 0.3 - dropZ) * t + Math.cos(k * 1.9) * 0.3]);
      }
      line(m, pts, WIRE_R, CABLE, 3, 0.3);
      // the stub left on the pole, hanging dead and curling at the ground
      const s0 = armPt(t1.x, t1.y, t1.z, t1.yaw, off);
      line(
        m,
        [s0, [s0[0] + 0.5, s0[1] - 2.4, s0[2] + 0.3], [s0[0] + 0.7, t1.y + 1.2, s0[2] + 0.45], [s0[0] + 0.55, t1.y + 0.05, s0[2] + 0.5], [s0[0] + 0.1 - off * 0.6, t1.y + 0.04, s0[2] + 1.1], [s0[0] - 0.5 - off * 0.5, t1.y + 0.3, s0[2] + 1.3]],
        WIRE_R,
        CABLE,
        3,
        0.3,
      );
    }
    // what the cutters dropped: a pair of bolt cutters
    m.rod([81.9, my + 0.04, 30.9], [82.5, my + 0.05, 31.3], 0.02, 0.02, 4, IRON, 0.6);
    m.rod([81.95, my + 0.04, 31.0], [82.5, my + 0.05, 31.15], 0.02, 0.02, 4, IRON, 0.6);
    m.box(81.85, my + 0.05, 30.92, 0.12, 0.05, 0.08, IRON, 0.6);
  });

  // ---------------------------------------------------- the lineman's hut on the cap, backs to the wind
  const HX = 88.5;
  const HZ = 33.4;
  const HY = 0.65;
  shed(d, HX, HZ, HY, { w: 3.4, dep: 2.8, hf: 2.6, hb: 2.1, wall: shade(WOOD.grey, 0.95), front: 'door', doorU: -0.7 });
  d.place(HX, HZ, HY, (m) => {
    // the stove pipe, a window square with a lamp behind it, the bench under it
    m.cyl(1.1, 2.2, 3.5, -2.0, 0.09, 0.09, 6, IRON, 0.4);
    m.cyl(1.1, 3.5, 3.62, -2.0, 0.17, 0.07, 6, IRON, 0.4);
    tbox(m, 0.75, 1.5, 0.02, 0.78, 0.7, 0.06, WOOD.dark);
    m.box(0.75, 1.5, 0.045, 0.62, 0.54, 0.03, [3.4, 2.0, 0.75], 0);
    tbox(m, 0.75, 1.5, 0.065, 0.04, 0.54, 0.02, WOOD.dark);
    tbox(m, 0.75, 0.45, 0.4, 1.3, 0.06, 0.34, shade(PLANK, 0.9));
    for (const sx of [-0.55, 0.55]) tbox(m, 0.75 + sx, 0.22, 0.4, 0.07, 0.44, 0.3, TIMBER);
    // a reel of wire on its side, a coil, a coffee pot on a cold ring of stones
    m.push().translate(2.6, 0.5, -0.6).rotate(0, 0.4, 0);
    for (const sx of [-0.3, 0.3]) {
      m.push().translate(sx, 0, 0).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.03, 0.03, 0, 0.5, 0.5, 10, shade(PLANK, 0.9), 0);
      m.pop();
    }
    m.rod([-0.3, 0, 0], [0.3, 0, 0], 0.3, 0.3, 8, 0x8a5a3a, 0.5);
    m.pop();
    m.cyl(-2.3, 0, 0.1, 0.5, 0.36, 0.34, 8, CABLE, 0.3);
    m.cyl(-2.3, 0.1, 0.18, 0.5, 0.32, 0.3, 8, shade(CABLE, 1.3), 0.3);
    if (!fireRing(m, -0.6, 0, 2.4, 0.85)) for (let k = 0; k < 6; k++) fieldStone(m, -0.6 + Math.cos(k * 1.05) * 0.42, 0.07, 2.4 + Math.sin(k * 1.05) * 0.42, 0.16, 0.11, 0.14, shade(k % 2 ? STONE : STONE_DK, 0.9));
    coffeePot(m, -0.6, 0.04, 3.2, 0.8);
    crate(m, -2.2, -0.9, 0, 0.6, 0.3);
    // a low wall of cap rock on the weather side
    for (let k = 0; k < 9; k++) block(m, -2.2 - (k % 2) * 0.1, 0.18 + (k % 3 === 2 ? 0.34 : 0), -1.9 - Math.floor(k / 1.5) * 0.42, 0.5, 0.36, 0.44, k * 3 + 1);
  });
  keep.push({ x: 88.5, z: 32.6, r: 4.2 });
  keep.push({ x: MX, z: MZ, r: 1.6 });

  // ---------------------------------------------------- the relay cabin at the foot, where the line comes in
  const RX = 112.5;
  const RZ = 56.5;
  const FL = 0.36;
  house(d, RX, RZ, 0, {
    w: 4.6,
    dep: 3.6,
    h: 2.85,
    pitch: 0.5,
    gable: 'front',
    style: 'board',
    wall: WOOD.ochre,
    trim: WOOD.dark,
    tin: true,
    porch: 1.5,
    porchH: 2.05,
    rail: false,
    steps: [-0.9],
    front: [
      { u: -0.9, k: 'door', w: 0.95 },
      { u: 1.1, k: 'win', lit: 2, w: 0.95 },
    ],
    right: [{ u: 0, k: 'win', lit: 1, w: 0.8 }],
    left: [{ u: 0.3, k: 'win', lit: 0, w: 0.8 }],
  });
  d.place(RX, RZ, 0, (m) => {
    lantern(d, m, 0.2, FL + 1.9, 1.3, true, 11);
    // the battery shelf under the window: a row of glass jars, the lead-in wire down the wall
    tbox(m, 1.1, FL + 0.62, 0.22, 1.5, 0.05, 0.3, shade(PLANK, 0.9));
    for (let k = 0; k < 5; k++) {
      m.cyl(0.5 + k * 0.3, FL + 0.65, FL + 0.9, 0.22, 0.09, 0.09, 6, GLASS, 0.85);
      m.cyl(0.5 + k * 0.3, FL + 0.9, FL + 0.95, 0.22, 0.03, 0.03, 4, BRASS, 0.7);
      if (k) m.rod([0.5 + (k - 1) * 0.3, FL + 0.95, 0.22], [0.5 + k * 0.3, FL + 0.95, 0.22], 0.008, 0.008, 3, BRASS, 0.6);
    }
    m.rod([1.7, FL + 0.95, 0.22], [2.05, 3.4, -0.2], 0.01, 0.01, 3, CABLE, 0.3);
    // the stove pipe, a stool on the porch
    m.cyl(-1.2, 3.0, 4.3, -2.4, 0.09, 0.09, 6, IRON, 0.4);
    m.cyl(-1.2, 4.3, 4.42, -2.4, 0.17, 0.07, 6, IRON, 0.4);
    m.cyl(-0.1, FL, FL + 0.46, 0.9, 0.16, 0.14, 7, shade(PLANK, 0.85), 0);
    // against the east wall: a ladder, spare cross-arms, a crate of insulators
    for (const sx of [-0.2, 0.2]) trod(m, [2.9, 0, -1.6 + sx], [2.36, 3.0, -1.6 + sx], 0.035, 0.035, WOOD.grey);
    for (let k = 1; k < 9; k++) m.rod([2.9 - k * 0.06, k * 0.33, -1.8], [2.9 - k * 0.06, k * 0.33, -1.4], 0.02, 0.02, 3, WOOD.tan, 0);
    for (let k = 0; k < 4; k++) tbox(m, 2.75, 0.07 + k * 0.12, -2.9 + (k % 2) * 0.08, 0.11, 0.11, 1.9, shade(TIMBER, 0.8 + 0.2 * hash1(k)));
    crate(m, 2.9, -0.2, 0, 0.6, 0.2);
    for (let k = 0; k < 5; k++) m.cyl(2.72 + (k % 3) * 0.17, 0.6, 0.72, -0.34 + Math.floor(k / 3) * 0.2, 0.05, 0.035, 5, GLASS, 0.85);
    // out front: a great reel of wire on its trestle, a barrel
    m.push().translate(-3.6, 0, 1.6).rotate(0, -0.3, 0);
    for (const sx of [-0.45, 0.45]) {
      trod(m, [sx, 0, -0.5], [sx, 0.85, 0], 0.045, 0.045, TIMBER);
      trod(m, [sx, 0, 0.5], [sx, 0.85, 0], 0.045, 0.045, TIMBER);
      m.push().translate(sx * 0.82, 0.85, 0).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.03, 0.03, 0, 0.62, 0.62, 10, shade(PLANK, 0.85), 0);
      m.pop();
    }
    m.rod([-0.37, 0.85, 0], [0.37, 0.85, 0], 0.4, 0.4, 9, 0x8a5a3a, 0.5);
    m.rod([-0.6, 0.85, 0], [0.6, 0.85, 0], 0.03, 0.03, 4, IRON, 0.5);
    m.pop();
    barrel(m, -2.9, 0.4);
  });
  d.solid(RX, RZ, 0, g.heightAt(RX, RZ), -3.6, 0.6, 1.6, 0.6, 0.7, 0.6);
  d.solid(RX, RZ, 0, g.heightAt(RX, RZ), 2.8, 0.3, -1.9, 0.3, 0.4, 1.5);
  // the company's board by the trail
  d.place(118.6, 59.4, 0.5, (m) => signBoard(d, m, 'Hill Relay', 'Western Territorial Telegraph', 2.3, 0.62, 1.75, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a' }, false));
  for (const sx of [-1, 1]) d.post(118.6 + sx * 1.2 * Math.cos(0.5), g.heightAt(118.6, 59.4), 59.4 - sx * 1.2 * Math.sin(0.5), 0.1, 2.2);
  d.place(119.6, 55.2, 1.2, (m) => {
    hitchingPost(m, 0, 0, 0, 2.8);
    trough(m, 0.2, 1.2, 0.05);
  });
  d.solid(119.6, 55.2, 1.2, g.heightAt(119.6, 55.2), 0, 0.6, 0, 1.5, 0.6, 0.1);
  d.solid(119.6, 55.2, 1.2, g.heightAt(119.6, 55.2), 0.2, 0.3, 1.2, 1.1, 0.4, 0.38);
  keep.push({ x: 113.2, z: 56, r: 0, hx: 6.6, hz: 4.6, yaw: 0 });
  keep.push({ x: 119.4, z: 57.4, r: 3 });

  // ---------------------------------------------------- the wire ride: a tall pole by the cabin, the old Pruitt wire running off it downhill
  const [zx, zy, zz] = PRUITT_LINE.top;
  const zg = g.heightAt(zx, zz);
  const zyaw = Math.atan2(PRUITT_LINE.bottom[0] - zx, PRUITT_LINE.bottom[2] - zz);
  d.place(
    zx,
    zz,
    zyaw,
    (m) => {
      const h = zy - zg;
      m.rod([0, -1.2, 0], [0, h + 0.5, 0], 0.19, 0.11, 7, shade(TIMBER, 0.9), 0);
      for (let k = 0; k < 6; k++) fieldStone(m, Math.cos(k * 1.05) * 0.42, 0.08, Math.sin(k * 1.05) * 0.42, 0.24, 0.18, 0.22, shade(k % 2 ? STONE : STONE_DK, 0.9));
      // a back stay against the pull of the long wire, and a strut
      m.rod([0, h, 0], [0, 0.1, -4.4], 0.016, 0.016, 3, CABLE, 0.3);
      m.rod([0, 0.4, -4.3], [0, -0.3, -4.5], 0.04, 0.035, 4, IRON, 0.5);
      trod(m, [0, h * 0.55, 0], [0, -0.3, 2.3], 0.08, 0.08, TIMBER_LT);
      tbox(m, 0, h - 0.5, 0.1, 1.5, 0.11, 0.11, shade(TIMBER, 0.85));
      for (const ox of [-0.6, 0.6]) m.cyl(ox, h - 0.42, h - 0.28, 0.1, 0.05, 0.035, 5, GLASS, 0.85);
      m.box(0, h, 0.14, 0.14, 0.16, 0.2, IRON, 0.5);
      // the riders' perch: pegs up the pole to a board, a hand bar on its strap waiting on the wire
      for (let k = 0; k < 13; k++) m.rod([0, 0.9 + k * 0.5, 0], [(k % 2 ? 1 : -1) * 0.32, 0.92 + k * 0.5, 0], 0.018, 0.018, 3, IRON, 0.4);
      tbox(m, 0, h - 2.1, 0.5, 0.9, 0.06, 0.9, shade(PLANK, 0.9));
      trod(m, [0, h - 2.15, 0.9], [0, h - 2.9, 0.05], 0.035, 0.035, TIMBER);
      m.rod([0, h - 0.1, 0.9], [0, h - 0.75, 0.9], 0.012, 0.012, 3, 0x5a3a2a, 0.2);
      m.rod([-0.16, h - 0.75, 0.9], [0.16, h - 0.75, 0.9], 0.022, 0.022, 4, WOOD.tan, 0);
      m.cyl(0, h - 0.16, h - 0.04, 0.9, 0.07, 0.07, 6, IRON, 0.6);
    },
    zg,
  );
  d.post(zx, zg - 0.3, zz, 0.2, 5);
  wire(d, PRUITT_LINE.top, PRUITT_LINE.bottom, PRUITT_LINE.sag, 0.024);
  // the branch from the relay's own pole across to it
  wire(d, armPt(foot.x, foot.y, foot.z, foot.yaw, -0.8), [zx, zy - 0.2, zz], 0.8);
  // spare poles on bearers behind it
  d.place(104.6, 57.2, 0.25, (m) => {
    for (const sx of [-1.6, 1.6]) tbox(m, sx, 0.12, 0, 0.2, 0.24, 1.3, TIMBER);
    for (let k = 0; k < 3; k++) trod(m, [-3.4, 0.36 + (k === 2 ? 0.24 : 0), -0.3 + (k % 2) * 0.34 + (k === 2 ? 0.14 : 0)], [3.5, 0.36 + (k === 2 ? 0.24 : 0), -0.26 + (k % 2) * 0.34 + (k === 2 ? 0.14 : 0)], 0.14, 0.1, shade(TIMBER, 0.85 + 0.12 * k));
  });
  d.solid(104.6, 57.2, 0.25, g.heightAt(104.6, 57.2), 0, 0.3, 0, 3.5, 0.34, 0.4);
  keep.push({ x: 105.6, z: 58.4, r: 3.4 });
}

// ====================================================================== the Longrope

/** A big rag pennant knotted on a cable at (x, y, z), hanging and blown toward local +x. */
function pennant(m: MeshBuilder, x: number, y: number, z: number, seed: number, s = 1): void {
  const len = (0.5 + 0.45 * hash1(seed * 3.7)) * s;
  const w = (0.28 + 0.18 * hash1(seed * 1.3)) * s;
  const bx = (0.12 + 0.3 * hash1(seed * 5.1)) * s;
  const c = shade(RAGS[Math.floor(hash1(seed * 7.7) * RAGS.length) % RAGS.length]!, 0.8 + 0.35 * hash1(seed));
  m.poly(
    [
      [x, y, z - w / 2],
      [x, y, z + w / 2],
      [x + bx, y - len, z + (hash1(seed * 2.9) - 0.5) * 0.24],
    ],
    c,
    0,
    0,
    true,
  );
}

/**
 * The Longrope: a hundred and fifty metres of plank and wire from the north
 * rim to the Lazy K, with the carrying cable of the old ropeway slung over it
 * from a stair tower. The only way onto the ranch mesa from the north.
 */
function longrope(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // (its own timber, paler than the mine crossings': near black, the posts at its foot were two holes in the sunset)
  const POST: Col = 0x7a5640;
  const DECK: Col = 0x7c5844;
  const HAND: Col = 0x7d6446;
  const [tx, ty, tz] = LONGROPE.top;
  const [bx, by, bz] = LONGROPE.bottom;
  const f = facing(tx, tz, bx, bz);
  const LEN = Math.hypot(bx - tx, bz - tz);
  const gW = (lx: number, lz: number) => {
    const [wx, wz] = loc(f, lx, lz);
    return g.heightAt(wx, wz);
  };
  const HW = 0.75; // half the deck
  const RX = 0.86; // hand cables
  // local z runs from the saddle (0) to the landing lintel (LEN); the lips are at about 6.2 and LEN - 0.6
  const LA0 = 1.6;
  const LA1 = 5.0;
  const LB1 = LEN - 0.8;
  const LB0 = LEN + 2.0;
  const ZPA = 2.0; // the portals
  const ZPB = LEN;
  const maxG = (z0: number, z1: number) => {
    let mx = -1e9;
    for (let z = z0; z <= z1 + 1e-6; z += 0.25) for (let x = -HW - 0.2; x <= HW + 0.21; x += 0.15) mx = Math.max(mx, gW(x, z));
    return mx;
  };
  const yA = maxG(LA0, LA1) + 0.06;
  const yB = maxG(LB1 + 0.6, LB0) + 0.06;
  const Y0 = yA;
  const gAt = (lx: number, lz: number) => gW(lx, lz) - Y0;
  const wAt = (lx: number, y: number, lz: number): V3 => {
    const [wx, wz] = loc(f, lx, lz);
    return [wx, y + Y0, wz];
  };
  const SAG = 6.5;
  const SPAN = LB1 - LA1;
  const deck = (z: number) => {
    const t = Math.max(0, Math.min(1, (z - LA1) / SPAN));
    return (yB - yA) * t - 4 * SAG * t * (1 - t);
  };
  const hand = (z: number) => deck(z) + 1.08 + 0.55 * Math.exp(-Math.max(0, Math.min(z - ZPA, ZPB - z)) / 3);
  const cab = (z: number) => {
    const t = Math.max(0, Math.min(1, z / LEN));
    return ty - Y0 + (by - ty) * t - 4 * LONGROPE.sag * t * (1 - t);
  };
  /** Geometry filed at local z `zc`, written in the crossing's own frame. */
  const part = (zc: number, fn: (m: MeshBuilder) => void): void => {
    const [wx, wz] = loc(f, 0, zc);
    d.place(
      wx,
      wz,
      f.yaw,
      (m) => {
        m.push().translate(0, 0, -zc);
        fn(m);
        m.pop();
      },
      Y0,
    );
  };

  // ------------------------------------------------------------ the span, in six lengths
  const STEP = 0.36;
  const nPl = Math.round(SPAN / STEP);
  const gone = (k: number) => k > 8 && k < nPl - 8 && hash1(k * 12.7 + 9.1) < 0.035 && !(hash1((k - 1) * 12.7 + 9.1) < 0.035);
  const NCH = 6;
  for (let c = 0; c < NCH; c++) {
    const z0 = LA1 + (SPAN * c) / NCH;
    const z1 = LA1 + (SPAN * (c + 1)) / NCH;
    part((z0 + z1) / 2, (m) => {
      const along = (a: number, b: number, n: number, fn: (z: number) => V3): V3[] => {
        const out: V3[] = [];
        for (let k = 0; k <= n; k++) out.push(fn(a + ((b - a) * k) / n));
        return out;
      };
      // a dark stringer along either side under the planks: a board deck a hand thick, seen edge on from
      // the far rim, was a dotted hair that came and went against the red wall
      for (const x of [-0.7, 0.7]) {
        const n = 10;
        for (let i = 0; i < n; i++) {
          const a = z0 + ((z1 - z0) * i) / n;
          const b = z0 + ((z1 - z0) * (i + 1)) / n;
          m.rod([x, deck(a) - 0.26, a], [x, deck(b) - 0.26, b], 0.17, 0.17, 4, 0x2a1b17, 0);
        }
      }
      // three foot cables, the planks lashed across them
      for (const x of [-0.62, 0, 0.62]) line(m, along(z0, z1, 9, (z) => [x, deck(z) - 0.08, z]), x === 0 ? 0.03 : 0.045, x === 0 ? shade(ROPE, 0.8) : CABLE, 4, 0.2);
      for (let k = Math.round((z0 - LA1) / STEP); k < Math.round((z1 - LA1) / STEP); k++) {
        if (gone(k)) continue;
        const z = LA1 + (k + 0.5) * STEP;
        const slope = (deck(z + 0.15) - deck(z - 0.15)) / 0.3;
        const h = hash1(k * 5.77 + 2.9);
        const fresh = h > 0.9;
        const broken = !fresh && hash1(k * 9.1 + 3) < 0.03 && k > 8 && k < nPl - 8;
        const col = fresh ? shade(0xb89466, 0.9 + 0.15 * hash1(k)) : shade(DECK, 0.62 + 0.42 * h);
        m.push()
          .translate((hash1(k * 2.3) - 0.5) * 0.07, deck(z), z)
          .rotate(-Math.atan(slope) + (hash1(k * 3.9) - 0.5) * 0.05, (hash1(k * 4.3) - 0.5) * 0.06, (hash1(k * 6.1) - 0.5) * 0.05);
        if (broken) {
          const sx = hash1(k * 1.7) > 0.5 ? 1 : -1;
          m.box(sx * 0.32, -0.025, 0, 0.86, 0.05, STEP - 0.07, col, 0);
          m.box(-sx * 0.64, -0.04, 0, 0.2, 0.05, STEP - 0.1, shade(col, 0.8), 0);
        } else {
          m.box(0, -0.025, 0, 2 * HW + (hash1(k * 8.3) - 0.5) * 0.12, 0.05, STEP - 0.06 - 0.02 * hash1(k * 2.9), col, 0);
        }
        if (k % 3 === 0) for (const sx of [-1, 1]) m.box(sx * 0.62, -0.04, 0, 0.09, 0.1, 0.07, shade(ROPE, 0.7), 0);
        m.pop();
      }
      // hand cables, a hanger and a diagonal at every pace, rags where the nerve goes
      for (const sx of [-1, 1]) {
        line(m, along(z0, z1, 9, (z) => [sx * RX, hand(z), z]), 0.034, HAND, 5);
        line(m, along(z0, z1, 9, (z) => [sx * (RX - 0.02), deck(z) + 0.55, z]), 0.016, ROPE, 3);
        const HS = 1.2;
        for (let k = Math.ceil((z0 - LA1) / HS); k * HS + LA1 < z1; k++) {
          const z = LA1 + k * HS;
          m.rod([sx * RX, hand(z), z], [sx * 0.64, deck(z) - 0.06, z], 0.012, 0.012, 3, shade(ROPE, 0.85), 0);
          m.rod([sx * RX, hand(z), z], [sx * 0.64, deck(z + HS) - 0.06, z + HS], 0.009, 0.009, 3, shade(ROPE, 0.75), 0);
          if (k % 3 === 0) m.box(sx * RX, hand(z), z, 0.08, 0.08, 0.08, IRON, 0.4);
        }
        const mid = 1 - Math.abs((z0 + z1) / 2 - (LA1 + LB1) / 2) / (SPAN / 2);
        const n = Math.round(4 + 22 * mid * mid);
        for (let k = 0; k < n; k++) {
          const z = z0 + (z1 - z0) * hash1(k * 3.3 + sx * 17 + c * 5.1);
          rag(m, sx * RX, hand(z) - 0.02, z, k * 2.7 + sx * 5 + c);
        }
      }
      // overhead: the carrying cable with its rag flags, and the slack haul rope under it
      const c0 = c === 0 ? 0 : z0;
      const c1 = c === NCH - 1 ? LEN : z1;
      line(m, along(c0, c1, 8, (z) => [0, cab(z), z]), 0.05, CABLE, 6, 0.4);
      line(m, along(c0, c1, 8, (z) => [0.22, cab(z) - 0.35 - 6 * (z / LEN) * (1 - z / LEN), z]), 0.018, shade(ROPE, 0.8), 3);
      for (let z = Math.ceil(c0 / 2.3) * 2.3 + 1.2; z < c1 - 0.5; z += 2.3) pennant(m, 0, cab(z) - 0.04, z, z * 1.7, 1.25);
      // a carrier left hanging out over the drop on the third length
      if (c === 2) {
        const z = (z0 + z1) / 2;
        const y = cab(z);
        m.box(0, y - 0.1, z, 0.08, 0.3, 0.34, IRON, 0.5);
        for (const sz of [-0.12, 0.12]) m.cyl(0, y - 0.05, y + 0.07, z + sz, 0.07, 0.07, 6, IRON, 0.6);
        for (const sx of [-0.3, 0.3]) m.rod([0, y - 0.25, z], [sx, y - 1.5, z], 0.014, 0.014, 3, ROPE, 0);
        tbox(m, 0, y - 1.52, z, 0.72, 0.04, 0.26, shade(PLANK, 0.8));
        m.rod([0.22, cab(z) - 0.35 - 6 * (z / LEN) * (1 - z / LEN), z], [0, y - 0.25, z], 0.014, 0.014, 3, ROPE, 0);
      }
    });
  }

  // ------------------------------------------------------------ portals, landings, wind guys (both heads)
  const head = (m: MeshBuilder, z0: number, z1: number, zp: number, out: number, text: string, sub: string, lintelY: number): void => {
    const y = deck(z0);
    const n = Math.round((z1 - z0) / 0.3);
    for (let k = 0; k < n; k++) {
      const z = z0 + (k + 0.5) * ((z1 - z0) / n);
      tbox(m, (hash1(k * 3.1 + out) - 0.5) * 0.08, y - 0.035, z, 1.76 + (hash1(k * 1.9 + out) - 0.5) * 0.14, 0.07, (z1 - z0) / n - 0.03, shade(DECK, 0.68 + 0.36 * hash1(k * 7.3 + out * 11)));
    }
    for (const sx of [-1, 1]) trod(m, [sx * 0.72, y - 0.17, z0 - 0.15], [sx * 0.72, y - 0.17, z1 + 0.15], 0.1, 0.1, shade(TIMBER, 0.85 + 0.1 * sx));
    for (let k = 0; k < 4; k++) {
      const z = z0 + 0.3 + k * ((z1 - z0 - 0.6) / 3);
      for (const sx of [-1, 1]) {
        const gy = gAt(sx * 0.72, z);
        if (gy < y - 3 || gy > y - 0.2) continue;
        block(m, sx * 0.72, (y - 0.26 + gy - 0.3) / 2, z, 0.6, Math.max(0.2, y - 0.26 - gy + 0.3), 0.66, k * 7 + sx + out * 31);
      }
    }
    // the sill log at the brink, the cable tails run back over it to the post feet
    const zb = out < 0 ? z1 : z0;
    const zl = out < 0 ? z0 : z1;
    trod(m, [-1.2, y - 0.12, zb], [1.2, y - 0.12, zb], 0.14, 0.14, shade(TIMBER, 0.75));
    for (const x of [-0.62, 0, 0.62]) m.rod([x, y - 0.08, zb], [x * 1.5, y - 0.1, zl], 0.04, 0.04, 4, CABLE, 0.2);
    for (const sx of [-1, 1]) {
      const pts: V3[] = [];
      for (let k = 0; k <= 5; k++) {
        const z = zp + ((zb - zp) * k) / 5;
        pts.push([sx * (RX + (1.02 - RX) * (1 - k / 5)), hand(z), z]);
      }
      line(m, pts, 0.034, HAND, 5);
      // the portal post, stones at its foot, turns of cable where things make off
      const px = sx * 1.02;
      const gy = gAt(px, zp);
      const top: V3 = [px + sx * 0.08, lintelY + 1.2, zp];
      // (a whole tree trunk, barked and gone pale at the shoulder, darker where it goes into the ground)
      const post = shade(POST, 0.9 + 0.16 * hash1(out * 3 + sx));
      const mid: V3 = [px + sx * 0.03, hand(zp), zp];
      m.rod([px, gy - 0.8, zp], [px, gy + 0.5, zp], 0.225, 0.212, 11, shade(post, 0.72), 0);
      m.rod([px, gy + 0.45, zp], mid, 0.213, 0.196, 11, post, 0);
      m.rod(mid, top, 0.196, 0.15, 11, shade(post, 1.08), 0);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + out;
        fieldStone(m, px + Math.cos(a) * 0.36, gy + 0.08, zp + Math.sin(a) * 0.36, 0.22, 0.17, 0.2, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k + out)));
      }
      // an iron collar with a bolt through it where the hand rope makes off, and the turns of rope under it
      m.cyl(mid[0], mid[1] - 0.02, mid[1] + 0.12, zp, 0.214, 0.212, 11, mixCol(IRON, 0x5a3a2a, 0.35), 0.35);
      for (const s of [-1, 1]) m.box(mid[0], mid[1] + 0.05, zp + s * 0.215, 0.075, 0.075, 0.05, IRON, 0.5);
      for (let k = 0; k < 3; k++) m.cyl(mid[0], mid[1] - 0.09 - k * 0.065, mid[1] - 0.03 - k * 0.065, zp, 0.232, 0.232, 11, shade(HAND, 1.1 - k * 0.12), 0);
      // a string of pennants from the post head out to the hand cable
      const zr = zp - out * 12;
      const sp = sagPts(top, [sx * RX, hand(zr), zr], 0.7, 10);
      line(m, sp, 0.012, shade(ROPE, 0.9), 3);
      for (let k = 1; k < 16; k++) {
        const t = k / 16;
        const i = Math.min(9, Math.floor(t * 10));
        const w = t * 10 - i;
        const p0 = sp[i]!;
        const p1 = sp[i + 1]!;
        pennant(m, p0[0] + (p1[0] - p0[0]) * w, p0[1] + (p1[1] - p0[1]) * w, p0[2] + (p1[2] - p0[2]) * w, k * 4.1 + out * 9 + sx * 3, 0.7);
      }
      // a wind guy from the fifth point of the span back to a pin on the lip
      const zq = out < 0 ? LA1 + SPAN * 0.2 : LB1 - SPAN * 0.2;
      const lx = sx * 8.5;
      const lz = out < 0 ? 4.4 : LEN + 0.9;
      const ly = gAt(lx, lz);
      if (ly > y - 2.5) {
        m.rod([sx * 0.64, deck(zq) - 0.08, zq], [lx, ly + 0.25, lz], 0.022, 0.022, 3, CABLE, 0.2);
        m.rod([lx - sx * 0.12, ly - 0.3, lz], [lx + sx * 0.14, ly + 0.5, lz], 0.06, 0.045, 5, IRON, 0.4);
        fieldStone(m, lx - sx * 0.25, ly + 0.08, lz + 0.2, 0.28, 0.2, 0.24, STONE_DK);
      }
    }
    // the lintel with the name under it, a lantern on the canyon side
    m.rod([-1.55, lintelY, zp], [1.55, lintelY + 0.06, zp], 0.125, 0.11, 9, shade(POST, 0.94), 0);
    for (const sx of [-1, 1]) m.cyl(sx * 1.08, lintelY - 0.16, lintelY + 0.2, zp, 0.18, 0.18, 5, shade(ROPE, 0.75), 0);
    m.push().translate(0, lintelY - 0.52, zp + out * 0.14).rotate(0.05, out < 0 ? Math.PI : 0, 0.015);
    tbox(m, 0, 0, -0.025, 1.76, 0.56, 0.04, shade(WOOD.dark, 0.85));
    for (const sx of [-1, 1]) m.rod([sx * 0.74, 0.26, -0.02], [sx * 0.78, 0.52, -0.02], 0.012, 0.012, 3, ROPE, 0);
    d.sign(m, text, 0, 0, 0.002, 1.7, 0.5, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub });
    m.pop();
    m.box(0.66, lintelY - 0.2, zp - out * 0.04, 0.02, 0.3, 0.02, IRON, 0.3);
    lantern(d, m, 0.66, lintelY - 0.58, zp - out * 0.04, true, 12);
  };

  // ------------------------------------------------------------ north head: the landing and the tower
  const GT = gAt(0, -3.6);
  const TD = ty - 2.6 - Y0; // the loading deck
  const H = (TD - GT) / 4;
  const LEGX = 2.3;
  const LZS = -0.05;
  const LZN = -7.15;
  const ZS = -1.5; // flights run between these
  const ZN = -5.7;
  const LANE = 1.52;
  const NR = 13;
  const flights = [0, 1, 2, 3].map((i) => {
    const up = i % 2 === 0;
    return { x: up ? LANE : -LANE, za: up ? ZS : ZN, zb: up ? ZN : ZS, ya: GT + i * H, yb: GT + (i + 1) * H };
  });
  const APEX: V3 = [0, TD + 6.6, -5.2];
  const ANCH: V3 = [0, gAt(0, -13.5) + 0.35, -13.5];
  part(-3, (m) => {
    head(m, LA0, LA1, ZPA, -1, 'The Longrope', 'Lazy K · one at a time', 3.3);
    // ---- the tower: four legs, a girt at every landing, cross braces
    for (const sx of [-1, 1]) {
      for (const lz of [LZS, LZN]) {
        const gy = gAt(sx * LEGX, lz);
        trod(m, [sx * LEGX, gy - 0.9, lz], [sx * LEGX, TD + 1.15, lz], 0.19, 0.14, shade(TIMBER, 0.8 + 0.2 * hash1(sx * 3 + lz)));
        for (let k = 0; k < 5; k++) fieldStone(m, sx * LEGX + Math.cos(k * 1.3) * 0.38, gy + 0.1, lz + Math.sin(k * 1.3) * 0.38, 0.24, 0.2, 0.22, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k + lz)));
      }
    }
    for (let L = 0; L < 4; L++) {
      const y0 = GT + L * H;
      const y1 = y0 + H;
      const gy = y1 - 0.2;
      for (const sx of [-1, 1]) {
        beam(m, [sx * LEGX, gy, LZN], [sx * LEGX, gy, LZS], 0.12, 0.18, shade(TIMBER, 0.95), 0);
        // side faces: a full cross in every bay
        beam(m, [sx * (LEGX + 0.08), y0 + 0.25, LZN], [sx * (LEGX + 0.08), y1 - 0.4, LZS], 0.07, 0.13, shade(TIMBER_LT, 0.85 + 0.1 * L), 0);
        beam(m, [sx * (LEGX - 0.08), y0 + 0.25, LZS], [sx * (LEGX - 0.08), y1 - 0.4, LZN], 0.07, 0.13, shade(TIMBER_LT, 0.95 - 0.08 * L), 0);
      }
      for (const lz of [LZS, LZN]) {
        beam(m, [-LEGX, gy, lz], [LEGX, gy, lz], 0.12, 0.18, shade(TIMBER, 0.9), 0);
        if (L === 0) {
          // the foot stays open to walk through: knees only
          for (const sx of [-1, 1]) beam(m, [sx * LEGX, gy - 1.0, lz], [sx * (LEGX - 0.95), gy - 0.05, lz], 0.08, 0.12, TIMBER_LT, 0);
        } else {
          const s = L % 2 ? 1 : -1;
          beam(m, [-s * LEGX, y0 + 0.2, lz + (lz === LZS ? 0.08 : -0.08)], [s * LEGX, y1 - 0.4, lz + (lz === LZS ? 0.08 : -0.08)], 0.07, 0.13, shade(TIMBER_LT, 0.9), 0);
          if (lz === LZN) beam(m, [s * LEGX, y0 + 0.2, lz + 0.08], [-s * LEGX, y1 - 0.4, lz + 0.08], 0.07, 0.13, shade(TIMBER_LT, 0.8), 0);
        }
      }
    }
    // ---- the flights and their landings
    for (const [i, fl] of flights.entries()) {
      for (const sx of [-1, 1]) beam(m, [fl.x + sx * 0.7, fl.ya - 0.14, fl.za], [fl.x + sx * 0.7, fl.yb - 0.14, fl.zb], 0.07, 0.26, shade(TIMBER, 0.9 + 0.1 * sx), 0);
      for (let k = 1; k < NR; k++) tbox(m, fl.x, fl.ya + (H * k) / NR - 0.025, fl.za + ((fl.zb - fl.za) * k) / NR, 1.42, 0.05, 0.31, shade(PLANK, 0.6 + 0.4 * hash1(k * 3.7 + i * 11)));
      if (i < 3) {
        // the landing at this flight's head
        const zc = i % 2 === 0 ? (ZN + LZN - 0.8) / 2 : (ZS + 0) / 2;
        const hz = i % 2 === 0 ? (ZN - (LZN - 0.8)) / 2 : (0 - ZS) / 2;
        for (let k = 0; k < 5; k++) tbox(m, 0, fl.yb - 0.03, zc - hz + (k + 0.5) * ((2 * hz) / 5), 2 * LEGX + 0.1 + (hash1(k + i) - 0.5) * 0.1, 0.06, (2 * hz) / 5 - 0.02, shade(PLANK, 0.62 + 0.38 * hash1(k * 5.1 + i * 3)));
        for (const sx of [-1.5, 0, 1.5]) tbox(m, sx, fl.yb - 0.14, zc, 0.1, 0.16, 2 * hz + 0.1, TIMBER);
      }
    }
    // ---- the loading deck (the stair comes up through the west side)
    for (let k = 0; k < 26; k++) {
      const z = LZN - 0.8 + (k + 0.5) * 0.3;
      const hole = z > ZN && z < ZS;
      const x0 = hole ? -0.75 : -2.5;
      tbox(m, (x0 + 2.5) / 2 + (hash1(k * 2.1) - 0.5) * 0.05, TD - 0.03, z, 2.5 - x0, 0.06, 0.28, shade(PLANK, 0.6 + 0.4 * hash1(k * 4.7 + 1)));
    }
    for (const x of [-2.3, -0.75, 0.9, 2.3]) tbox(m, x, TD - 0.15, (LZN - 0.8 + 0.4) / 2, 0.1, 0.18, 0.4 - (LZN - 0.8), TIMBER);
    // ---- the gallows over the brink edge of the deck: the saddle the cable rides in, the lamp
    for (const sx of [-1, 1]) {
      tbox(m, sx * 0.9, TD + 1.55, 0.15, 0.16, 3.1, 0.16, shade(TIMBER, 0.9));
      beam(m, [sx * 0.9, TD + 2.2, 0.15], [sx * 0.3, TD + 2.95, 0.15], 0.08, 0.1, TIMBER_LT, 0);
      beam(m, [sx * 0.9, TD + 1.6, 0.15], [sx * 0.9, TD + 0.1, -1.2], 0.08, 0.1, TIMBER_LT, 0);
    }
    tbox(m, 0, TD + 3.02, 0.15, 2.5, 0.18, 0.18, shade(TIMBER, 0.8));
    m.box(0, TD + 2.74, 0.05, 0.1, 0.4, 0.36, IRON, 0.5);
    m.box(0, TD + 2.56, 0.05, 0.16, 0.06, 0.44, IRON, 0.5);
    m.box(0.72, TD + 2.86, 0.15, 0.02, 0.3, 0.02, IRON, 0.3);
    lantern(d, m, 0.72, TD + 2.5, 0.15, true, 18);
    // the chair waiting on the cable, just off the edge
    {
      const z = 0.95;
      const y = cab(z);
      m.box(0, y - 0.12, z, 0.08, 0.3, 0.34, IRON, 0.5);
      for (const sx of [-0.3, 0.3]) m.rod([0, y - 0.25, z], [sx, y - 1.75, z], 0.014, 0.014, 3, ROPE, 0);
      tbox(m, 0, y - 1.77, z, 0.72, 0.04, 0.26, shade(PLANK, 0.8));
      m.rod([0, y - 0.3, z], [0, TD + 1.05, 0.42], 0.012, 0.012, 3, ROPE, 0);
    }
    // ---- sheer legs over the back of the deck, the boom, the cable up from its anchor
    for (const sx of [-1, 1]) trod(m, [sx * LEGX, TD + 1.0, LZN], [sx * 0.08, APEX[1], APEX[2]], 0.13, 0.085, shade(TIMBER, 0.85));
    trod(m, APEX, [0, TD + 3.1, 0.15], 0.09, 0.07, TIMBER_LT);
    m.cyl(0, APEX[1] - 0.3, APEX[1] + 0.12, APEX[2], 0.2, 0.2, 6, shade(ROPE, 0.75), 0);
    line(m, [ANCH, [0, APEX[1] + 0.05, APEX[2]], [0, TD + 2.6, 0]], 0.05, CABLE, 6, 0.4);
    for (const sx of [-1, 1]) {
      const a: V3 = [sx * 3.8, gAt(sx * 3.8, -12.6) + 0.3, -12.6];
      m.rod([0, APEX[1], APEX[2]], a, 0.022, 0.022, 3, CABLE, 0.3);
      trod(m, [a[0] - 0.6, a[1] - 0.08, a[2] - 0.1], [a[0] + 0.6, a[1], a[2] + 0.1], 0.14, 0.14, shade(TIMBER, 0.7));
      for (let k = 0; k < 6; k++) fieldStone(m, a[0] + Math.cos(k * 1.05 + sx) * 0.44, a[1] - 0.18 + (k % 2) * 0.16, a[2] + Math.sin(k * 1.05 + sx) * 0.38 - 0.2, 0.32, 0.22, 0.28, shade(k % 2 ? STONE : STONE_DK, 0.8 + 0.25 * hash1(k * 3 + sx)));
    }
    // the main anchor: a crib of logs loaded with rock
    for (let k = 0; k < 4; k++) {
      const y = ANCH[1] - 0.35 + 0.12 + k * 0.2;
      if (k % 2) for (const sz of [-0.7, 0.7]) trod(m, [-1.1, y, ANCH[2] + sz], [1.1, y, ANCH[2] + sz], 0.11, 0.11, shade(TIMBER, 0.7 + 0.1 * k));
      else for (const sx of [-0.8, 0.8]) trod(m, [sx, y, ANCH[2] - 1.0], [sx, y, ANCH[2] + 1.0], 0.11, 0.11, shade(TIMBER, 0.75 + 0.1 * k));
    }
    for (let k = 0; k < 9; k++) fieldStone(m, Math.cos(k * 2.1) * 0.45, ANCH[1] + 0.2 + (k % 3) * 0.12, ANCH[2] + Math.sin(k * 1.7) * 0.5, 0.34, 0.24, 0.3, shade(k % 2 ? STONE : STONE_DK, 0.8 + 0.25 * hash1(k * 3.3)));
    // a pennant staff at the apex
    trod(m, [0, APEX[1], APEX[2]], [0, APEX[1] + 2.0, APEX[2]], 0.035, 0.02, TIMBER);
    m.poly(
      [
        [0, APEX[1] + 1.95, APEX[2]],
        [0, APEX[1] + 1.2, APEX[2]],
        [1.5, APEX[1] + 1.35, APEX[2] + 0.25],
        [1.0, APEX[1] + 1.6, APEX[2] + 0.1],
        [1.6, APEX[1] + 1.85, APEX[2] + 0.3],
      ],
      0xa83a2a,
      0,
      0,
      true,
    );
    // ---- the winch on the deck, its haul rope up to the gallows
    m.push().translate(1.45, TD, -3.4);
    for (const sx of [-0.42, 0.42]) {
      trod(m, [sx, 0, -0.4], [sx, 0.72, 0], 0.05, 0.05, TIMBER);
      trod(m, [sx, 0, 0.4], [sx, 0.72, 0], 0.05, 0.05, TIMBER);
      tbox(m, sx, 0.04, 0, 0.1, 0.08, 1.0, TIMBER);
    }
    m.rod([-0.36, 0.72, 0], [0.36, 0.72, 0], 0.2, 0.2, 8, shade(ROPE, 0.85), 0);
    m.rod([-0.62, 0.72, 0], [0.62, 0.72, 0], 0.03, 0.03, 4, IRON, 0.5);
    for (const sx of [-1, 1]) {
      m.rod([sx * 0.62, 0.72, 0], [sx * 0.62, 0.72 + sx * 0.3, 0.16], 0.022, 0.022, 4, IRON, 0.5);
      m.rod([sx * 0.62, 0.72 + sx * 0.3, 0.16], [sx * 0.84, 0.72 + sx * 0.3, 0.16], 0.026, 0.026, 4, WOOD.tan, 0);
    }
    m.pop();
    m.rod([1.45, TD + 0.9, -3.3], [0.22, TD + 2.7, 0.1], 0.018, 0.018, 3, shade(ROPE, 0.8), 0);
    crate(m, 1.7, -6.3, TD, 0.6, 0.3);
    m.cyl(0.4, TD, TD + 0.14, -6.4, 0.34, 0.3, 8, ROPE, 0);
    m.cyl(0.4, TD + 0.14, TD + 0.26, -6.4, 0.3, 0.26, 8, shade(ROPE, 0.88), 0);
    // ---- at the foot: the keeper's lamp on the leg, a barrel, spare planks, a coil
    m.box(LEGX - 0.3, GT + 2.5, LZS + 0.2, 0.5, 0.05, 0.05, IRON, 0.4);
    lantern(d, m, LEGX - 0.5, GT + 2.2, LZS + 0.2, true, 12);
    barrel(m, -3.1, -1.4, gAt(-3.1, -1.4));
    crate(m, -3.2, -2.5, gAt(-3.2, -2.5), 0.7, 0.3);
    m.push().translate(3.4, gAt(3.4, -4), -4).rotate(0, 0.2, 0);
    for (let k = 0; k < 8; k++) m.box((hash1(k * 3.3) - 0.5) * 0.1, 0.04 + Math.floor(k / 3) * 0.06, (k % 3) * 0.27 - 0.27, 0.24, 0.05, 2.0 + (hash1(k) - 0.5) * 0.3, shade(0xb89466, 0.82 + 0.25 * hash1(k * 2.1)), 0);
    m.pop();
  });

  // ------------------------------------------------------------ south head: the landing frame on the Lazy K rim
  const LY = by - Y0 + 0.14;
  part(LEN + 0.5, (m) => {
    head(m, LB1, LB0, ZPB, 1, 'The Longrope', 'Brasscap · one at a time', LY);
    // the cable makes off on the lintel: an iron band, a buffer of stuffed sacks for whoever comes in fast
    m.box(0, by - Y0, ZPB - 0.02, 0.2, 0.16, 0.26, IRON, 0.5);
    for (let k = 0; k < 3; k++) m.blob(-0.3 + k * 0.3, LY + 0.36, ZPB - 0.16, 0.2, 0.26, 0.14, 6, 2, shade(0xb8a27a, 0.8 + 0.12 * k), 0);
    // raking struts behind the posts (no room for guys: the bunkhouse is at their backs)
    for (const sx of [-1, 1]) trod(m, [sx * 1.04, deck(LB0) + 2.7, ZPB], [sx * 1.25, gAt(sx * 1.25, ZPB + 2.2) - 0.3, ZPB + 2.2], 0.08, 0.08, TIMBER_LT);
    // a cairn with rags, the ranch's own warning nailed to a stake (well inside the rim's fence: from a cairn against it he
    // jumped over)
    m.push().translate(-2.4, gAt(-2.4, LEN + 2.6), LEN + 2.6);
    let y = 0;
    for (let k = 0; k < 6; k++) {
      const r = 0.42 - k * 0.055;
      fieldStone(m, (hash1(k * 3.1) - 0.5) * 0.08, y + r * 0.35, (hash1(k * 5.3) - 0.5) * 0.08, r, r * 0.42, r * 0.9, shade(k % 2 ? STONE : STONE_DK, 0.82 + 0.26 * hash1(k * 7)));
      y += r * 0.62;
    }
    m.rod([0, y - 0.1, 0], [0.06, y + 1.2, 0], 0.02, 0.014, 4, WOOD.grey, 0);
    for (let k = 0; k < 4; k++) pennant(m, 0.04, y + 1.15 - k * 0.22, 0, k * 3.3 + 2, 0.5);
    m.pop();
  });

  // ------------------------------------------------------------ collision
  slab(d, wAt(0, deck(LA0), LA0), wAt(0, deck(LA1), LA1), 0.9, 0.5);
  slab(d, wAt(0, deck(LB1), LB1), wAt(0, deck(LB0), LB0), 0.9, 0.5);
  const NS = 52;
  for (let k = 0; k < NS; k++) {
    const za = LA1 + (SPAN * k) / NS;
    const zb = LA1 + (SPAN * (k + 1)) / NS;
    slab(d, wAt(0, deck(za), za), wAt(0, deck(zb), zb), HW + 0.06, 0.16, 0.1);
  }
  const NR2 = 54;
  for (let k = 0; k < NR2; k++) {
    const za = ZPA + ((ZPB - ZPA) * k) / NR2;
    const zb = ZPA + ((ZPB - ZPA) * (k + 1)) / NR2;
    for (const sx of [-1, 1]) slab(d, wAt(sx * (RX + 0.03), hand(za), za), wAt(sx * (RX + 0.03), hand(zb), zb), 0.04, 1.6, 0.08);
  }
  for (const zp of [ZPA, ZPB]) {
    for (const sx of [-1, 1]) {
      const [wx, wz] = loc(f, sx * 1.04, zp);
      d.post(wx, g.heightAt(wx, wz) - 0.3, wz, 0.22, 4.6);
    }
  }
  // the tower: legs, flights, landings, deck, and a rail round everything a body could step off
  for (const sx of [-1, 1]) {
    for (const lz of [LZS, LZN]) {
      const [wx, wz] = loc(f, sx * LEGX, lz);
      d.post(wx, g.heightAt(wx, wz) - 0.3, wz, 0.19, TD + 1.6);
    }
  }
  const flat = (x0: number, x1: number, z0: number, z1: number, y: number): void => d.solid(tx, tz, f.yaw, Y0, (x0 + x1) / 2, y - 0.1, (z0 + z1) / 2, (x1 - x0) / 2, 0.1, (z1 - z0) / 2);
  for (const fl of flights) slab(d, wAt(fl.x, fl.ya, fl.za), wAt(fl.x, fl.yb, fl.zb), 0.76, 0.3, 0.1);
  flat(-LEGX - 0.05, LEGX + 0.05, LZN - 0.8, ZN + 0.05, GT + H);
  flat(-LEGX - 0.05, LEGX + 0.05, ZS - 0.05, 0, GT + 2 * H);
  flat(-LEGX - 0.05, LEGX + 0.05, LZN - 0.8, ZN + 0.05, GT + 3 * H);
  flat(-0.75, 2.5, LZN - 0.8, 0.4, TD);
  flat(-2.5, -0.75, LZN - 0.8, ZN, TD);
  flat(-2.5, -0.75, ZS - 0.05, 0.4, TD);
  world(d, tx, tz, (m) => {
    const gd = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void => guard(d, m, wAt(x0, y0, z0), wAt(x1, y1, z1));
    for (const fl of flights) for (const sx of [-1, 1]) gd(fl.x + sx * 0.78, fl.ya, fl.za, fl.x + sx * 0.78, fl.yb, fl.zb);
    for (const L of [1, 3]) {
      const y = GT + L * H;
      gd(-LEGX, y, LZN - 0.78, LEGX, y, LZN - 0.78);
      for (const sx of [-1, 1]) gd(sx * LEGX, y, LZN - 0.78, sx * LEGX, y, ZN);
      gd(-0.74, y, ZN, 0.74, y, ZN);
    }
    {
      const y = GT + 2 * H;
      gd(-LEGX, y, -0.02, LEGX, y, -0.02);
      for (const sx of [-1, 1]) gd(sx * LEGX, y, ZS, sx * LEGX, y, -0.02);
      gd(-0.74, y, ZS, 0.74, y, ZS);
    }
    gd(-2.48, TD, LZN - 0.78, 2.48, TD, LZN - 0.78);
    for (const sx of [-1, 1]) {
      gd(sx * 2.48, TD, LZN - 0.78, sx * 2.48, TD, 0.38);
      gd(sx * 2.48, TD, 0.38, sx * 0.9, TD, 0.38);
    }
    gd(-0.75, TD, ZN, -0.75, TD, ZS);
    gd(-2.48, TD, ZN, -0.75, TD, ZN);
    // a chain across the gallows mouth
    const a = wAt(-0.9, TD + 1.0, 0.38);
    const b = wAt(0.9, TD + 1.0, 0.38);
    line(m, sagPts(a, b, 0.14, 6), 0.022, IRON, 4, 0.5);
    slab(d, [a[0], a[1] + 0.1, a[2]], [b[0], b[1] + 0.1, b[2]], 0.05, 1.25, 0.02);
  });
  d.solid(tx, tz, f.yaw, Y0, 1.45, TD + 0.4, -3.4, 0.6, 0.4, 0.45);
  d.solid(tx, tz, f.yaw, Y0, 0, ANCH[1], ANCH[2], 1.1, 0.6, 1.0);
  for (const sx of [-1, 1]) d.solid(tx, tz, f.yaw, Y0, sx * 3.8, gAt(sx * 3.8, -12.6) + 0.2, -12.6, 0.7, 0.35, 0.5);
  d.solid(tx, tz, f.yaw, Y0, -3.15, gAt(-3.15, -2) + 0.5, -2, 0.45, 0.5, 0.9);
  {
    const [cx, cz] = loc(f, -2.4, LEN + 2.6);
    d.post(cx, g.heightAt(cx, cz), cz, 0.4, 0.9);
  }
  const kn = loc(f, 0, -5);
  keep.push({ x: kn[0], z: kn[1], r: 0, hx: 5, hz: 10.5, yaw: f.yaw });
  const kl = loc(f, 0, 3);
  keep.push({ x: kl[0], z: kl[1], r: 3.2 });
  const ks = loc(f, 0, LEN + 1);
  keep.push({ x: ks[0], z: ks[1], r: 3.4 });
}

// ====================================================================== stair towers and gangways (shared)

export interface StairTowerSpec {
  /** Flights (each rises (yTop - yBase) / n over a 4.2 m run). */
  n: number;
  /** World y of the top landing. */
  yTop: number;
  /** World y of the foot of the first flight (default: the ground there). */
  yBase?: number;
  /** A deck at the foot, open on this side (for a tower entered off a gangway). */
  baseDeck?: 'left' | 'right' | 'ahead';
  /** The open side of the top landing. */
  exit: 'left' | 'right' | 'ahead';
  /** Tie-backs into a cliff on this side. */
  tie?: 'left' | 'right';
  /** Landings (1..n) that carry a lit lantern. */
  lamps?: number[];
}

const ST_LEGX = 2.3;
const ST_LANE = 1.52;
const ST_RUN = 4.2;
const ST_LD = 1.5;

/**
 * A two-lane switchback stair in an open timber tower. Local frame: the first
 * flight starts at (x = +1.52, z = 0) and climbs toward -z; landings hang off
 * both ends (z 0..1.5 in front, -5.7..-4.2 behind); 'left' is local -x. Each
 * flight is one ramp collider; every edge has a rail. Returns the frame.
 */
export function stairTower(d: Dresser, x: number, z: number, yaw: number, s: StairTowerSpec): { at: (lx: number, y: number, lz: number) => V3; yBase: number; topZ: number } {
  const g = d.ground;
  const f = { x, z, yaw };
  const at = (lx: number, y: number, lz: number): V3 => {
    const [wx, wz] = loc(f, lx, lz);
    return [wx, y, wz];
  };
  const gl = (lx: number, lz: number) => {
    const [wx, wz] = loc(f, lx, lz);
    return g.heightAt(wx, wz);
  };
  const y0 = s.yBase ?? gl(ST_LANE, 0.4) + 0.05;
  const H = (s.yTop - y0) / s.n;
  const NR = Math.max(8, Math.round(H / 0.23));
  const lvl = (i: number) => y0 + i * H;
  const ZF = 0;
  const ZB = -ST_RUN;
  const flights = Array.from({ length: s.n }, (_, i) => {
    const up = i % 2 === 0;
    return { x: up ? ST_LANE : -ST_LANE, za: up ? ZF : ZB, zb: up ? ZB : ZF, ya: lvl(i), yb: lvl(i + 1) };
  });
  /** Landing L sits behind when L is odd, in front when even: its z range. */
  const span = (L: number): [number, number] => (L % 2 ? [ZB - ST_LD, ZB] : [ZF, ZF + ST_LD]);
  const legs: [number, number][] = [
    [-ST_LEGX, ZF + ST_LD],
    [ST_LEGX, ZF + ST_LD],
    [-ST_LEGX, ZB - ST_LD],
    [ST_LEGX, ZB - ST_LD],
  ];
  const topY = s.yTop + 1.15;
  const L0 = s.baseDeck ? 0 : 1;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (const [lx, lz] of legs) {
        const gy = gl(lx, lz);
        if (gy > topY - 1) continue;
        baulk(m, [lx, gy - 0.9, lz], [lx, topY, lz], 0.32, 0.32, shade(TIMBER, 0.8 + 0.2 * hash1(lx * 3 + lz + x)), { arris: true, k0: 0.66, k1: 1.08, caps: 2 });
        for (let k = 0; k < 5; k++) fieldStone(m, lx + Math.cos(k * 1.3) * 0.38, gy + 0.1, lz + Math.sin(k * 1.3) * 0.38, 0.24, 0.2, 0.22, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k + lz)));
      }
      const clear = (lx: number, lz: number, y: number) => gl(lx, lz) < y - 0.3;
      for (let L = L0; L <= s.n; L++) {
        const y = lvl(L) - 0.2;
        for (const [lx, lz] of legs) {
          if (!clear(lx, lz, y)) continue;
          plate(m, [lx + Math.sign(lx) * 0.165, y, lz], [Math.sign(lx), 0, 0], [0, 0, 1], 0.3, 0.26, 4);
          plate(m, [lx, y, lz + (lz > -2 ? 0.165 : -0.165)], [0, 0, lz > -2 ? 1 : -1], [1, 0, 0], 0.3, 0.26, 4);
        }
        for (const sx of [-1, 1]) {
          if (clear(sx * ST_LEGX, ZF + ST_LD, y) || clear(sx * ST_LEGX, ZB - ST_LD, y)) beam(m, [sx * ST_LEGX, y, ZB - ST_LD], [sx * ST_LEGX, y, ZF + ST_LD], 0.12, 0.18, shade(TIMBER, 0.95), 0);
          if (L < s.n && clear(sx * ST_LEGX, ZF + ST_LD, y) && clear(sx * ST_LEGX, ZB - ST_LD, y)) {
            const y1 = y + H - 0.2;
            beam(m, [sx * (ST_LEGX + 0.08), y + 0.4, ZB - ST_LD], [sx * (ST_LEGX + 0.08), y1, ZF + ST_LD], 0.07, 0.13, shade(TIMBER_LT, 0.82 + 0.16 * hash1(L * 3.1 + sx)), 0);
            beam(m, [sx * (ST_LEGX - 0.08), y + 0.4, ZF + ST_LD], [sx * (ST_LEGX - 0.08), y1, ZB - ST_LD], 0.07, 0.13, shade(TIMBER_LT, 0.82 + 0.16 * hash1(L * 5.3 + sx)), 0);
          }
        }
        for (const lz of [ZF + ST_LD, ZB - ST_LD]) {
          if (!clear(-ST_LEGX, lz, y) && !clear(ST_LEGX, lz, y)) continue;
          beam(m, [-ST_LEGX, y, lz], [ST_LEGX, y, lz], 0.12, 0.18, shade(TIMBER, 0.9), 0);
          if (L < s.n && L > L0) {
            const sg = L % 2 ? 1 : -1;
            beam(m, [-sg * ST_LEGX, y + 0.4, lz], [sg * ST_LEGX, y + H - 0.2, lz], 0.07, 0.13, shade(TIMBER_LT, 0.9), 0);
          }
        }
        // a tie into the wall at every other landing
        if (s.tie && L % 2 === 0) {
          const sx = s.tie === 'left' ? -1 : 1;
          for (const lz of [ZF + ST_LD, ZB - ST_LD]) {
            let r = 0.5;
            while (r < 7 && gl(sx * (ST_LEGX + r), lz) < y + 0.4) r += 0.25;
            if (r < 7) beam(m, [sx * ST_LEGX, y, lz], [sx * (ST_LEGX + r + 0.4), y + 0.5, lz], 0.1, 0.14, shade(TIMBER, 0.75), 0);
          }
        }
      }
      for (const [i, fl] of flights.entries()) {
        for (const sx of [-1, 1]) beam(m, [fl.x + sx * 0.7, fl.ya - 0.14, fl.za], [fl.x + sx * 0.7, fl.yb - 0.14, fl.zb], 0.07, 0.26, shade(TIMBER, 0.9 + 0.1 * sx), 0);
        for (let k = 1; k < NR; k++) {
          if (hash1(k * 7.1 + i * 13.3 + x) < 0.03) continue; // a tread gone
          tbox(m, fl.x, fl.ya + (H * k) / NR - 0.025, fl.za + ((fl.zb - fl.za) * k) / NR, 1.42, 0.05, 0.31, shade(PLANK, 0.55 + 0.45 * hash1(k * 3.7 + i * 11)));
        }
      }
      for (let L = L0; L <= s.n; L++) {
        const [za, zb] = span(L);
        const y = lvl(L);
        for (let k = 0; k < 5; k++) tbox(m, 0, y - 0.03, za + (k + 0.5) * 0.3, 2 * ST_LEGX + 0.1 + (hash1(k + L) - 0.5) * 0.1, 0.06, 0.28, shade(PLANK, 0.58 + 0.42 * hash1(k * 5.1 + L * 3)));
        for (const sx of [-1.5, 0, 1.5]) tbox(m, sx, y - 0.14, (za + zb) / 2, 0.1, 0.16, zb - za + 0.1, TIMBER);
        if (s.lamps?.includes(L)) {
          const lz = L % 2 ? za : zb;
          m.box(ST_LEGX - 0.3, y + 2.5, lz, 0.6, 0.05, 0.05, IRON, 0.4);
          lantern(d, m, ST_LEGX - 0.55, y + 2.2, lz, true, 13);
        }
      }
    },
    0,
  );
  // ---- collision
  for (const [lx, lz] of legs) {
    const [wx, wz] = loc(f, lx, lz);
    const gy = g.heightAt(wx, wz);
    if (gy < topY - 1) d.post(wx, gy - 0.3, wz, 0.19, topY - gy + 0.3);
  }
  for (const fl of flights) slab(d, at(fl.x, fl.ya, fl.za), at(fl.x, fl.yb, fl.zb), 0.76, 0.3, 0.1);
  for (let L = L0; L <= s.n; L++) {
    const [za, zb] = span(L);
    d.solid(x, z, yaw, 0, 0, lvl(L) - 0.1, (za + zb) / 2, ST_LEGX + 0.05, 0.1, (zb - za) / 2 + 0.05);
  }
  world(d, x, z, (m) => {
    const gd = (x0: number, y0b: number, z0: number, x1: number, y1: number, z1: number): void => guard(d, m, at(x0, y0b, z0), at(x1, y1, z1));
    for (const fl of flights) for (const sx of [-1, 1]) gd(fl.x + sx * 0.78, fl.ya, fl.za, fl.x + sx * 0.78, fl.yb, fl.zb);
    for (let L = L0; L <= s.n; L++) {
      const [za, zb] = span(L);
      const y = lvl(L);
      const open = L === s.n ? s.exit : L === 0 ? s.baseDeck : undefined;
      const zEnd = L % 2 ? za : zb;
      const zIn = L % 2 ? zb : za;
      if (open !== 'ahead') gd(-ST_LEGX, y, zEnd, ST_LEGX, y, zEnd);
      if (open !== 'left') gd(-ST_LEGX, y, za, -ST_LEGX, y, zb);
      if (open !== 'right') gd(ST_LEGX, y, za, ST_LEGX, y, zb);
      // the well between the lanes, and any lane no flight leaves by
      let x0 = -0.74;
      let x1 = 0.74;
      if (L === 0) x0 = -ST_LEGX;
      if (L === s.n) {
        if ((s.n - 1) % 2 === 0) x0 = -ST_LEGX;
        else x1 = ST_LEGX;
      }
      gd(x0, y, zIn, x1, y, zIn);
    }
  });
  return { at, yBase: y0, topZ: (span(s.n)[0] + span(s.n)[1]) / 2 };
}

/** A railed plank gangway from a to b (world points on its deck), with its collision. */
export function gangway(d: Dresser, a: V3, b: V3, hw = 0.75, rails: 'both' | 'none' = 'both'): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  world(d, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (m) => {
    const n = Math.max(1, Math.round(len / 0.3));
    m.push()
      .translate(a[0], a[1], a[2])
      .rotate(0, Math.atan2(dx, dz), 0);
    const slope = (b[1] - a[1]) / len;
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * len;
      tbox(m, (hash1(k * 3.1 + a[0]) - 0.5) * 0.06, t * slope - 0.03, t, 2 * hw + 0.1 + (hash1(k * 1.9 + a[2]) - 0.5) * 0.12, 0.06, len / n - 0.03, shade(PLANK, 0.58 + 0.42 * hash1(k * 7.3 + a[0])));
    }
    for (const sx of [-1, 1]) baulk(m, [sx * (hw - 0.1), -0.16, -0.1], [sx * (hw - 0.1), len * slope - 0.16, len + 0.1], 0.14, 0.2, shade(TIMBER, 0.85 + 0.1 * sx));
    m.pop();
    if (rails === 'both') {
      for (const sx of [-1, 1]) {
        const ox = uz * sx * (hw + 0.03);
        const oz = -ux * sx * (hw + 0.03);
        const [p, q]: [V3, V3] = [[a[0] + ox, a[1], a[2] + oz], [b[0] + ox, b[1], b[2] + oz]];
        guard(d, m, p, q);
      }
    }
  });
  slab(d, a, b, hw + 0.06, 0.2, 0.08);
}

// ====================================================================== the four trail heads

/** A rail fence over the ground through `pts` (world x, z), with its collision. */
/** The fence at the end of the country. Nobody goes over it: past it the country stops them where nothing is seen (a newcomer hung there for six seconds, and woke there). */
function edgeFence(d: Dresser, pts: [number, number][], col: Col = WOOD.grey): void {
  const g = d.ground;
  world(d, pts[0]![0], pts[0]![1], (m) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i]!;
      const [bx, bz] = pts[i + 1]!;
      guard(d, m, [ax, g.heightAt(ax, az), az], [bx, g.heightAt(bx, bz), bz], col, false, GROUPS_GUARD_FENCE);
    }
  });
}

/**
 * A gateway across a trail at the edge of the map: two tall posts `hw` either
 * side of (x, z), a cross-beam, the name hung under it facing local +z (into
 * the zone), a lamp, and a bar shut across the way out.
 */
function trailGate(d: Dresser, x: number, z: number, yaw: number, hw: number, text: string, sub: string, o: { h?: number; col?: Col; bar?: 'pole' | 'gate'; lit?: boolean } = {}): void {
  const g = d.ground;
  const H = o.h ?? 4.6;
  const col = o.col ?? TIMBER;
  const gy = g.heightAt(x, z);
  const f = { x, z, yaw };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (const sx of [-1, 1]) {
        const [wx, wz] = loc(f, sx * hw, 0);
        const py = g.heightAt(wx, wz) - gy;
        m.rod([sx * hw, py - 0.9, 0], [sx * hw, H + 0.5, 0], 0.2, 0.13, 6, shade(col, 0.85 + 0.15 * sx), 0);
        for (let k = 0; k < 6; k++) fieldStone(m, sx * hw + Math.cos(k * 1.05) * 0.4, py + 0.1, Math.sin(k * 1.05) * 0.4, 0.26, 0.2, 0.24, shade(k % 2 ? STONE : STONE_DK, 0.85 + 0.2 * hash1(k + x)));
        beam(m, [sx * hw, H - 1.3, 0], [sx * (hw - 1.3), H, 0], 0.09, 0.12, TIMBER_LT, 0);
      }
      m.rod([-hw - 0.5, H, 0], [hw + 0.5, H + 0.06, 0], 0.13, 0.12, 6, shade(col, 0.9), 0);
      // the board on two chains
      const bw = Math.min(2 * hw - 1.6, 4.4);
      m.push().translate(0, H - 0.72, 0.06).rotate(0.04, 0, 0.01);
      tbox(m, 0, 0, -0.03, bw + 0.14, 0.86, 0.05, shade(WOOD.dark, 0.85));
      m.taper(0, 0.47, -0.03, bw + 0.3, 0.07, 0.2, 0.9, 1, WOOD.dark, 0);
      for (const sx of [-1, 1]) m.rod([sx * (bw / 2 - 0.2), 0.43, -0.03], [sx * (bw / 2 - 0.15), 0.72, -0.05], 0.014, 0.014, 3, IRON, 0.4);
      d.sign(m, text, 0, 0, 0.002, bw, 0.76, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub });
      m.pop();
      m.box(hw - 0.55, H - 0.25, 0.1, 0.02, 0.4, 0.02, IRON, 0.3);
      lantern(d, m, hw - 0.55, H - 0.72, 0.1, o.lit !== false, 14);
      if (o.bar === 'gate') {
        // a five-bar gate, shut and chained
        for (let k = 0; k < 5; k++) trod(m, [-hw + 0.2, 0.3 + k * 0.27, 0.05], [hw - 0.2, 0.3 + k * 0.27 + 0.03, 0.05], 0.04, 0.035, shade(WOOD.grey, 0.8 + 0.25 * hash1(k * 3.1)));
        for (const u of [-hw + 0.3, 0, hw - 0.3]) tbox(m, u, 0.82, 0.05, 0.08, 1.3, 0.06, WOOD.grey);
        beam(m, [-hw + 0.3, 0.25, 0.09], [hw - 0.3, 1.4, 0.09], 0.05, 0.08, shade(WOOD.grey, 0.85), 0);
        m.cyl(hw - 0.22, 0.95, 1.05, 0.05, 0.14, 0.14, 6, IRON, 0.5);
      } else {
        // a counterweighted pole, down, banded red and white
        const n = 9;
        for (let k = 0; k < n; k++) m.rod([-hw - 0.9 + ((2 * hw + 0.9) * k) / n, 1.02, 0.3], [-hw - 0.9 + ((2 * hw + 0.9) * (k + 1)) / n, 1.02, 0.3], 0.06, 0.06, 6, k % 2 ? 0xa83a2a : 0xd8ccb4, 0);
        m.box(-hw - 1.0, 1.0, 0.3, 0.5, 0.5, 0.4, IRON, 0.4);
        for (const u of [-hw - 0.2, hw - 0.15]) {
          const low = d.lie(x, z, yaw, gy)(u, 0.3, 0.05, 0.15) - 0.1;
          for (const sz of [0.18, 0.42]) m.box(u, (1.1 + low) / 2, sz, 0.08, 1.1 - low, 0.06, shade(col, 0.9), 0);
        }
      }
    },
    gy,
  );
  for (const sx of [-1, 1]) {
    const [wx, wz] = loc(f, sx * hw, 0);
    d.post(wx, g.heightAt(wx, wz) - 0.3, wz, 0.22, H + 0.8);
  }
  if (o.bar === 'gate') d.rails(x, z, yaw, gy, 0, 0.7, 0.05, hw, 0.75, 0.08, [0.365, 0.635, 0.905, 1.175, 1.445], 0.04, GROUPS_GUARD_FENCE);
  else d.rails(x, z, yaw, gy, 0, 0.7, 0.3, hw, 0.75, 0.08, [1.07], 0.06, GROUPS_GUARD_FENCE);
}

function trailHeads(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // ---------------------------------------------------- north: the stage stop on the Fort Mercy road
  trailGate(d, 250.4, 2.6, 0, 4.7, 'Brasscap Mesa', 'Stage road north · Fort Mercy 41 miles', { bar: 'pole' });
  edgeFence(d, [
    [245.7, 2.6],
    [241.5, 3.2],
    [237, 3],
    [232.5, 3.6],
  ]);
  edgeFence(d, [
    [255.1, 2.6],
    [259.5, 2.2],
    [264, 2.8],
    [268.5, 2.4],
  ]);
  shed(d, 243.2, 8.6, Math.PI / 2, { w: 4.2, dep: 2.4, hf: 2.7, hb: 2.2, wall: shade(WOOD.grey, 0.95), front: 'open' });
  d.place(243.2, 8.6, Math.PI / 2, (m) => {
    // the waiting bench, a trunk and a carpet bag nobody came back for, the mail sack on its hook
    tbox(m, 0, 0.45, -1.7, 3.2, 0.06, 0.4, shade(PLANK, 0.9));
    for (const sx of [-1.4, 0, 1.4]) tbox(m, sx, 0.22, -1.7, 0.07, 0.44, 0.36, TIMBER);
    m.box(-1.3, 0.3, -0.7, 0.9, 0.6, 0.55, 0x5a3a2a, 0.2);
    for (const sx of [-0.3, 0.3]) m.box(-1.3 + sx, 0.3, -0.7, 0.05, 0.62, 0.57, BRASS, 0.6);
    m.blob(-0.4, 0.2, -0.75, 0.3, 0.22, 0.2, 6, 2, 0x7a3a5a, 0);
    m.blob(1.5, 1.3, -2.1, 0.22, 0.4, 0.2, 6, 3, 0xb8a27a, 0);
    m.rod([1.5, 1.7, -2.1], [1.5, 2.0, -2.2], 0.012, 0.012, 3, ROPE, 0);
    // the timetable board on the end post, a water butt, a mounting block
    m.box(2.16, 1.6, 0, 0.04, 0.7, 0.5, 0xd8ccb4, 0);
    for (let k = 0; k < 5; k++) m.box(2.185, 1.82 - k * 0.11, 0, 0.004, 0.02, 0.38, 0x3a3431, 0);
    barrel(m, 2.9, -1.2);
    // (the block to mount from is two steps of plank with iron over the edge: as one bare stone it looked like a thing left unpainted)
    for (const [y, z, dep] of [[0.4, 0.46, 0.38], [0.2, 0.82, 0.34]] as const) {
      for (const sx of [-0.33, 0.33]) tbox(m, -2.9 + sx, y / 2 - 0.08, z, 0.07, y + 0.1, dep - 0.05, TIMBER);
      tbox(m, -2.9, y / 2 - 0.05, z + dep / 2 - 0.06, 0.62, y, 0.04, shade(PLANK, 0.75));
      for (const k of [-1, 1]) tbox(m, -2.9, y, z + (k * dep) / 4, 0.84, 0.06, dep / 2 - 0.012, shade(PLANK, k > 0 ? 1.08 : 0.92));
      for (const sx of [-0.27, 0.27]) m.box(-2.9 + sx, y + 0.004, z, 0.05, 0.066, dep + 0.012, IRON, 0.4);
    }
  });
  d.solid(243.2, 8.6, Math.PI / 2, g.heightAt(243.2, 8.6), 0, 0.3, -1.7, 1.6, 0.3, 0.22);
  d.place(256.2, 6.6, -0.3, (m) => {
    // the milestone
    m.taper(0, 0.45, 0, 0.5, 0.9, 0.28, 0.8, 0.8, 0xcfc6b0, 0);
    m.box(0, 0.55, 0.146, 0.3, 0.3, 0.004, 0x3a3431, 0);
  });
  d.post(256.2, g.heightAt(256.2, 6.6), 6.6, 0.3, 0.9);
  keep.push({ x: 250.4, z: 2.6, r: 0, hx: 6, hz: 1.4, yaw: 0 });
  keep.push({ x: 242.2, z: 8.6, r: 3.4 });

  // ---------------------------------------------------- east: the Lazy K's drift fence and its gate
  trailGate(d, 496.6, 250.2, -Math.PI / 2, 3.6, 'Lazy K Range', 'East trail · Shut the gate', { bar: 'gate', h: 4.2, col: 0x7c6a56 });
  edgeFence(d, [
    [496.6, 246.6],
    [496.9, 242.5],
    [496.5, 238],
    [496.8, 233.5],
    [496.4, 229],
  ]);
  edgeFence(d, [
    [496.6, 253.8],
    [496.3, 258],
    [496.7, 262.5],
    [496.4, 267],
    [496.8, 271.5],
  ]);
  d.place(496.6, 250.2, -Math.PI / 2, (m) => {
    // a steer skull on the beam, the brand burned on a hide nailed to the post, a salt block, a cairn of horseshoes
    m.blob(0, 4.55, 0.14, 0.15, 0.12, 0.13, 6, 2, 0xd8d0bc, 0);
    m.taper(0, 4.36, 0.2, 0.18, 0.28, 0.13, 0.5, 0.7, 0xcfc6b0, 0);
    for (const sx of [-1, 1]) m.rod([sx * 0.11, 4.6, 0.14], [sx * 0.62, 4.86, 0.1], 0.04, 0.012, 4, 0xbfb6a0, 0);
    m.box(-3.6, 1.7, 0.2, 0.7, 0.8, 0.02, 0x8a6a48, 0);
    m.rod([-3.78, 1.55, 0.215], [-3.42, 1.55, 0.215], 0.022, 0.022, 3, 0x2c201a, 0);
    m.rod([-3.74, 1.7, 0.215], [-3.74, 1.95, 0.215], 0.022, 0.022, 3, 0x2c201a, 0);
    m.box(2.4, 0.15, 2.2, 0.36, 0.3, 0.36, 0xd8d4cc, 0.2);
    for (let k = 0; k < 7; k++) m.cyl(-2.6 + (hash1(k) - 0.5) * 0.3, 0.02 + k * 0.035, 0.05 + k * 0.035, 2.4 + (hash1(k * 3) - 0.5) * 0.3, 0.1, 0.1, 5, IRON, 0.5);
  });
  keep.push({ x: 496.6, z: 250.2, r: 0, hx: 1.4, hz: 5, yaw: 0 });

  // ---------------------------------------------------- west: the toll bar on the Boot Hill road
  trailGate(d, 3.4, 250.5, Math.PI / 2, 3.4, 'Toll', 'Foot 2c · Horse 5c · Hearse free', { bar: 'pole', h: 4.0 });
  edgeFence(d, [
    [3.4, 247.1],
    [3.1, 243],
    [3.5, 238.5],
    [3.2, 234],
  ]);
  edgeFence(d, [
    [3.4, 253.9],
    [3.7, 258],
    [3.3, 262.5],
    [3.6, 267],
  ]);
  shed(d, 7.4, 244.6, 0, { w: 2.2, dep: 1.9, hf: 2.5, hb: 2.1, wall: 0x5a6a5a, front: 'door', doorU: 0 });
  d.place(7.4, 244.6, 0, (m) => {
    // the keeper's stool, his tin cash box on a shelf under the hatch, a tally of crosses chalked on the wall
    m.cyl(1.6, 0, 0.46, 0.5, 0.16, 0.14, 7, shade(PLANK, 0.85), 0);
    tbox(m, -0.75, 1.1, 0.14, 0.5, 0.04, 0.26, shade(PLANK, 0.9));
    m.box(-0.75, 1.2, 0.16, 0.3, 0.16, 0.2, 0x7f8388, 0.6);
    for (let k = 0; k < 7; k++) m.box(0.62 + (k % 4) * 0.09, 1.7 - Math.floor(k / 4) * 0.2, 0.012, 0.012, 0.14, 0.004, 0xd8ccb4, 0);
    m.cyl(0.9, 2.3, 3.2, -1.4, 0.07, 0.07, 6, IRON, 0.4);
    // a wreath left against the post by someone going through
    const lay = d.lie(7.4, 244.6, 0, g.heightAt(7.4, 244.6))(-2.6, 2.5, 0.2);
    m.push().translate(-2.6, lay + 0.33, 2.5);
    const ring = (k: number): V3 => [Math.cos((k * Math.PI) / 6) * 0.28, Math.sin((k * Math.PI) / 6) * 0.28, 0];
    for (let k = 0; k < 12; k++) {
      m.rod(ring(k), ring(k + 1), 0.05, 0.05, 5, shade(0x4f6b54, k % 2 ? 0.7 : 0.85), 0);
      m.blob(...ring(k), 0.09, 0.085, 0.07, 5, 2, k % 3 ? shade(0x4f6b54, 0.8 + 0.3 * hash1(k * 3.1)) : 0xd8ccb4, 0);
    }
    m.pop();
  });
  keep.push({ x: 3.4, z: 250.5, r: 0, hx: 1.4, hz: 4.8, yaw: 0 });
  keep.push({ x: 7.4, z: 243.6, r: 2.4 });

  // ---------------------------------------------------- south: the survey's station where the rim runs out under the wall
  // (the map's south_trailhead point is on top of the wall; this is the open ground a rider leaves by)
  const SX = 219.5;
  const SZ = 496.2;
  const sy = g.heightAt(SX, SZ);
  d.place(
    SX,
    SZ,
    Math.PI,
    (m) => {
      // the signal: three poles lashed over a cairn, a quartered target at the truck
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094 + 0.4;
        trod(m, [Math.cos(a) * 2.3, -0.3, Math.sin(a) * 2.3], [Math.cos(a) * 0.08, 7.4, Math.sin(a) * 0.08], 0.11, 0.06, shade(TIMBER, 0.85 + 0.1 * k));
        fieldStone(m, Math.cos(a) * 2.3, 0.1, Math.sin(a) * 2.3 + 0.2, 0.3, 0.22, 0.26, STONE_DK);
      }
      m.cyl(0, 6.9, 7.2, 0, 0.16, 0.16, 6, shade(ROPE, 0.8), 0);
      trod(m, [0, 7.2, 0], [0, 9.2, 0], 0.045, 0.03, TIMBER);
      for (const [qx, qy, c] of [
        [-0.3, 8.9, 0xd8ccb4],
        [0.3, 8.9, 0xa83a2a],
        [-0.3, 8.3, 0xa83a2a],
        [0.3, 8.3, 0xd8ccb4],
      ] as [number, number, number][])
        m.box(qx, qy, 0, 0.6, 0.6, 0.03, c, 0);
      let y = 0;
      for (let k = 0; k < 7; k++) {
        const r = 0.7 - k * 0.08;
        fieldStone(m, (hash1(k * 3.1) - 0.5) * 0.1, y + r * 0.35, (hash1(k * 5.3) - 0.5) * 0.1, r, r * 0.42, r * 0.9, shade(k % 2 ? STONE : STONE_DK, 0.82 + 0.26 * hash1(k * 7)));
        y += r * 0.6;
      }
      m.cyl(0, y - 0.05, y + 0.02, 0, 0.11, 0.11, 8, BRASS, 0.8);
      // the station board, facing the trail
      m.push().translate(-3.0, 0, 1.0).rotate(0, 0.25, 0);
      signBoard(d, m, 'U.S. Survey', 'High Rim Station · elev. 6,120 ft', 2.4, 0.66, 1.7, { bg: '#d8ccb4', ink: '#3a3431', border: '#3a3431' }, false);
      m.pop();
      // the party's fly, a transit on its legs, the chain and its pins, a lamp for the night shots
      m.poly(
        [
          [2.0, 1.9, -0.8],
          [4.8, 1.9, -0.6],
          [5.0, 0.5, 1.6],
          [1.9, 0.5, 1.4],
        ],
        0xcfc3a4,
        0,
        0,
        true,
      );
      for (const px of [2.0, 4.8]) trod(m, [px, 0, -0.75], [px, 1.95, -0.75], 0.035, 0.035, TIMBER_LT);
      m.rod([2.0, 1.9, -0.8], [4.8, 1.9, -0.6], 0.03, 0.03, 4, TIMBER_LT, 0);
      crate(m, 3.0, 0.2, 0, 0.6, 0.2);
      m.box(4.0, 0.06, 0.4, 0.75, 0.12, 1.8, 0x4f6478, 0);
      for (let k = 0; k < 3; k++) m.rod([-1.6 + Math.cos(k * 2.094) * 0.5, 0, 3.0 + Math.sin(k * 2.094) * 0.5], [-1.6, 1.35, 3.0], 0.022, 0.018, 4, TIMBER_LT, 0);
      m.box(-1.6, 1.42, 3.0, 0.16, 0.12, 0.3, BRASS, 0.8);
      m.cyl(-1.6, 1.36, 1.4, 3.0, 0.1, 0.1, 7, BRASS, 0.7);
      m.cyl(0.9, 0, 0.08, 2.6, 0.26, 0.24, 8, IRON, 0.5);
      for (let k = 0; k < 5; k++) m.rod([1.4 + k * 0.12, 0, 2.3], [1.42 + k * 0.12, 0.34, 2.32], 0.008, 0.008, 3, IRON, 0.5);
      m.rod([2.0, 1.6, -0.75], [2.0, 1.6, -0.45], 0.02, 0.02, 3, IRON, 0.4);
      lantern(d, m, 2.0, 1.3, -0.45, true, 14);
    },
    sy,
  );
  d.post(SX, sy, SZ, 0.8, 1.6);
  d.solid(SX, SZ, Math.PI, sy, -3.0, 1.0, 1.0, 1.3, 1.0, 0.12);
  // a line of flagged stakes and rope along the brink
  world(d, 211, 499.3, (m) => {
    const xs = [199.5, 202.5, 205.5, 208.5, 211.5, 214.5, 217.5, 220.5, 223.5];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]!;
      const z = 499.3 + (hash1(i * 3.3) - 0.5) * 0.3;
      const y = g.heightAt(x, z);
      trod(m, [x, y - 0.3, z], [x + 0.03, y + 1.15, z], 0.035, 0.03, WOOD.grey);
      pennant(m, x, y + 1.12, z, i * 4.1, 0.6);
      const nx = xs[i + 1];
      if (nx) line(m, sagPts([x, y + 1.0, z], [nx, g.heightAt(nx, 499.3) + 1.0, 499.3 + (hash1((i + 1) * 3.3) - 0.5) * 0.3], 0.12, 4), 0.014, ROPE, 3);
    }
  });
  slab(d, [199.5, g.heightAt(211, 499.3) + 1.1, 499.3], [223.5, g.heightAt(211, 499.3) + 1.1, 499.3], 0.06, 1.6, 0.1);
  keep.push({ x: SX - 1, z: SZ, r: 5.5 });
  // the far station: a target on the lip of the wall, for the transit to sight on
  d.place(247.2, 492, -2.2, (m) => {
    trod(m, [0, -0.4, 0], [0, 6.2, 0], 0.09, 0.05, TIMBER);
    for (const [qx, qy, c] of [
      [-0.45, 5.9, 0xd8ccb4],
      [0.45, 5.9, 0xa83a2a],
      [-0.45, 5.0, 0xa83a2a],
      [0.45, 5.0, 0xd8ccb4],
    ] as [number, number, number][])
      m.box(qx, qy, 0, 0.9, 0.9, 0.04, c, 0);
    for (let k = 0; k < 5; k++) fieldStone(m, Math.cos(k * 1.26) * 0.5, 0.2, Math.sin(k * 1.26) * 0.5, 0.42, 0.3, 0.38, shade(k % 2 ? STONE : STONE_DK, 0.9));
    for (let k = 0; k < 3; k++) m.rod([0, 4.4, 0], [Math.cos(k * 2.094) * 2.2, 0, Math.sin(k * 2.094) * 2.2], 0.012, 0.012, 3, ROPE, 0);
  });
}

// ====================================================================== the edge of the range

/** Side of the zone (the cube's footprint). */
const EDGE = 500;
/** How far inside the edge the wire runs, and where the wall nobody sees stands behind it. */
const WIRE_IN = 2.3;
const WALL_IN = 1.9;

/**
 * The range fence: three strands of wire on cedar posts along the edge of the
 * map wherever the high ground runs out of it (the trail heads keep their own
 * rails), and behind it, on all four sides and from the floor of the canyon
 * to the sky, the wall that keeps a rider in the zone.
 */
function rangeFence(d: Dresser): void {
  const g = d.ground;
  const BAY = 4;
  const POST: Col = 0x6a5746;
  const WIRE: Col = 0x26221f;
  const steep = (x: number, z: number): boolean => {
    const h = g.heightAt(x, z);
    for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as [number, number][]) if (Math.abs(g.heightAt(x + ox, z + oz) - h) > 1.5) return true;
    return false;
  };
  // each edge as a walk along it; `skip` is where a trail head's own fence and gate stand
  const edges: { at: (t: number, o: number) => [number, number]; skip: [number, number] }[] = [
    { at: (t, o) => [t, WIRE_IN + o], skip: [230.5, 270.5] },
    { at: (t, o) => [EDGE - WIRE_IN - o, t], skip: [227, 273.5] },
    { at: (t, o) => [t, EDGE - WIRE_IN - o], skip: [197.5, 225.5] },
    { at: (t, o) => [WIRE_IN + o, t], skip: [232, 269] },
  ];
  edges.forEach((e, ei) => {
    let prev: V3 | null = null;
    for (let t = WIRE_IN; t <= EDGE - WIRE_IN + 0.01; t += BAY) {
      const q = hash1(t * 3.7 + ei * 91.3);
      const [x, z] = e.at(t, (q - 0.5) * 0.3);
      const y = g.heightAt(x, z);
      if (y < 200 || steep(x, z) || (t > e.skip[0] && t < e.skip[1])) {
        prev = null;
        continue;
      }
      const lean = (hash1(t * 9.1 + ei) - 0.5) * 0.14;
      const top: V3 = [x + lean, y + 1.32 + 0.1 * q, z + lean * 0.6];
      const from = prev;
      world(d, x, z, (m) => {
        m.rod([x, y - 0.3, z], top, 0.07, 0.05, 4, shade(POST, 0.75 + 0.4 * q), 0);
        if (from) {
          for (const f of [0.34, 0.63, 0.92]) {
            const a: V3 = [from[0], from[1] - (1 - f) * 1.3, from[2]];
            const b: V3 = [top[0], top[1] - (1 - f) * 1.3, top[2]];
            const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.05 - 0.05 * hash1(t + f * 7), (a[2] + b[2]) / 2];
            m.rod(a, mid, 0.011, 0.011, 3, WIRE, 0.3);
            m.rod(mid, b, 0.011, 0.011, 3, WIRE, 0.3);
          }
          // now and then a rag on the top wire, a tin on a post, a stay
          if (q > 0.86) m.box((from[0] + top[0]) / 2, (from[1] + top[1]) / 2 - 0.26, (from[2] + top[2]) / 2, 0.05, 0.3, 0.16, q > 0.93 ? 0xa83a2a : 0xd8ccb4, 0);
          else if (q < 0.1) m.cyl(top[0], top[1], top[1] + 0.13, top[2], 0.05, 0.05, 6, 0x7f8388, 0.5);
        } else {
          // the end of a run: a stay post leaned into the pull
          m.rod([x, y + 1.0, z], [x + (ei % 2 ? 0 : -1.1), y - 0.2, z + (ei % 2 ? -1.1 : 0)], 0.055, 0.05, 4, shade(POST, 0.8), 0);
        }
      });
      prev = top;
    }
  });
  // the wall behind the wire
  const H = 270;
  const L = EDGE / 2 + 60;
  const q = new THREE.Quaternion();
  for (const [cx, cz, hx, hz] of [
    [EDGE / 2, WALL_IN - 0.5, L, 0.5],
    [EDGE / 2, EDGE - WALL_IN + 0.5, L, 0.5],
    [WALL_IN - 0.5, EDGE / 2, 0.5, L],
    [EDGE - WALL_IN + 0.5, EDGE / 2, 0.5, L],
  ] as [number, number, number, number][])
    d.physics.addBox(_sc.set(cx, H, cz), _sh.set(hx, H, hz), q);
}

// ====================================================================== entry

/** The pieces, by name, for offline checks. */
export const PIECES: Record<string, (d: Dresser, keep: KeepOut[]) => void> = {
  coach: coachBridge,
  gulch: gulchBridge,
  drawShelf,
  hillStair,
  telegraphLine,
  longrope,
  trailHeads,
  rangeFence,
};

export function buildCrossings(d: Dresser, keep: KeepOut[]): void {
  for (const k of Object.keys(PIECES)) PIECES[k]!(d, keep);
}
