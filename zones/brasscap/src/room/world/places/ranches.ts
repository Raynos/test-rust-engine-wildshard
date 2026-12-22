// The rim country: the Lazy K, the homesteads, the trail heads.
//
// Everything here stands on the mesa tops outside Brasscap. The game runs
// routes through these yards (the stampede, the Rim Race, the wire ride, the
// bottle fence), so each spread is laid out round its routes, never on them.
import { either } from '../../../travel.ts';
import { mbox, tbox } from '../props/joinery.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { WOOD, barrel, campfire, cartWheel, crate, hitchingPost, lanternBody, tent, trough, well } from '../props/town.ts';
import { stairs } from './canyon.ts';

const E = Math.PI / 2; // facing east (+x)
const W = -Math.PI / 2; // facing west
const S = 0; // facing south (+z)
const N = Math.PI;

const IRON: Col = 0x33302e;
const TIN: Col = 0x7f8388;
const RUST: Col = 0x8a4a2a;
const SHINGLE: Col = 0x5a4334;
const STONE: Col = 0x8a7a6a;
const HAY: Col = 0xb09558;
const ROPE: Col = 0xb89b68;
const LEATHER: Col = 0x5a3a2a;
const CANVAS: Col = 0xcfc3a4;
const DIRT: Col = 0x8a5a3c;
const GLASS_LIT: Col = [3.4, 2.0, 0.75];
const GLASS_DIM: Col = [1.5, 0.85, 0.34];
const GLASS_DARK: Col = 0x2a3340;
const FLAME: Col = [6.5, 3.4, 1.0];

type V3 = [number, number, number];
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** One shared stream of variation: every plank a little different, the same every load. */
let rg = new Rng(1873);
const vary = (c: Col, lo = 0.82, span = 0.32): [number, number, number] => shade(c, lo + span * rg.next());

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

// ====================================================================== carpentry

/** Vertical boards on the local XY plane at z = 0, facing +z. `topY` cuts a gable. */
function boardsV(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, col: Col, bw = 0.3, topY?: (x: number) => number, z = 0): void {
  const n = Math.max(1, Math.round((x1 - x0) / bw));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w;
    const b = a + w;
    const c = vary(col);
    const ya = topY ? topY(a) : y1;
    const yb = topY ? topY(b) : y1;
    if (ya - y0 < 0.01 && yb - y0 < 0.01) continue;
    const i0 = m.vert(a, y0, z, shade(c, 0.84), 0);
    const i1 = m.vert(b, y0, z, shade(c, 0.84), 0);
    const i2 = m.vert(b, yb, z, c, 0);
    const i3 = m.vert(a, ya, z, c, 0);
    m.tri(i0, i1, i2);
    m.tri(i0, i2, i3);
  }
}

/** Horizontal clapboards, broken into lengths so no course is one flat strip. */
function boardsH(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, col: Col, bh = 0.2, z = 0): void {
  const n = Math.max(1, Math.round((y1 - y0) / bh));
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    let a = x0;
    while (a < x1 - 0.01) {
      const b = Math.min(x1, a + 1.4 + rg.next() * 2.2);
      const c = vary(col, 0.84, 0.26);
      const ya = y0 + i * h;
      const i0 = m.vert(a, ya, z + 0.025, shade(c, 0.8), 0);
      const i1 = m.vert(b, ya, z + 0.025, shade(c, 0.8), 0);
      const i2 = m.vert(b, ya + h, z, c, 0);
      const i3 = m.vert(a, ya + h, z, c, 0);
      m.tri(i0, i1, i2);
      m.tri(i0, i2, i3);
      a = b;
    }
  }
}

/** Stacked logs with the ends running past the corners; `half` staggers alternate walls so they notch. */
function logsH(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, col: Col, half: boolean): void {
  const r = 0.16;
  m.poly(
    [
      [x0, y0, -0.06],
      [x1, y0, -0.06],
      [x1, y1, -0.06],
      [x0, y1, -0.06],
    ],
    0xa39474,
    0,
  );
  for (let y = y0 + (half ? r * 2 : r); y < y1 + r * 0.5; y += r * 2) {
    const c = vary(col, 0.8, 0.36);
    const over = 0.22 + rg.next() * 0.16;
    m.rod([x0 - over, y, -0.02], [x1 + over, y, -0.02], r, r * 0.94, 6, c, 0);
  }
}

/** Sod bricks laid in courses, grass side down, a little ragged. */
function sodWall(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, thick = 0.5): void {
  const bh = 0.24;
  const n = Math.max(1, Math.round((y1 - y0) / bh));
  for (let i = 0; i < n; i++) {
    let a = x0 - (i % 2) * 0.3;
    const y = y0 + (i + 0.5) * ((y1 - y0) / n);
    const batter = 0.1 * (1 - i / n); // sod walls lean in as they rise
    while (a < x1 - 0.05) {
      const b = Math.min(x1, a + 0.8 + rg.next() * 0.7);
      const aa = Math.max(x0, a);
      const c = rg.chance(0.16) ? mixCol(0x6b5a3c, 0x7c8048, 0.5) : vary(0x6f5a3e, 0.78, 0.36);
      m.box((aa + b) / 2, y, -thick / 2 + batter + (rg.next() - 0.5) * 0.05, b - aa - 0.02, (y1 - y0) / n - 0.02, thick, c, 0);
      a = b;
    }
  }
}

/**
 * A roof plane laid in courses from the eave edge (e0→e1) up to the ridge edge
 * (r0→r1), each course broken into `cols` pieces. Two-sided, so porches and
 * overhangs have an underside.
 */
function slope(m: MeshBuilder, e0: V3, e1: V3, r0: V3, r1: V3, courses: number, cols: number, col: Col, gloss = 0, rust = 0): void {
  const LIP = 0.05;
  for (let c = 0; c < courses; c++) {
    const t0 = c / courses;
    const t1 = (c + 1) / courses;
    const a0 = lerp3(e0, r0, t0);
    const a1 = lerp3(e1, r1, t0);
    // each course runs on under the next, so the lifted lip never opens a slot
    const tb = c === courses - 1 ? 1 : t1 + 0.35 / courses;
    const b0 = lerp3(e0, r0, tb);
    const b1 = lerp3(e1, r1, tb);
    for (let k = 0; k < cols; k++) {
      const u0 = k / cols;
      const u1 = (k + 1) / cols;
      const p0 = lerp3(a0, a1, u0);
      const p1 = lerp3(a0, a1, u1);
      const q1 = lerp3(b0, b1, u1);
      const q0 = lerp3(b0, b1, u0);
      p0[1] += LIP;
      p1[1] += LIP;
      const cc = rust > 0 && rg.chance(rust) ? mixCol(col, RUST, 0.35 + rg.next() * 0.4) : vary(col, 0.8, 0.34);
      m.poly([p0, p1, q1, q0], cc, gloss, 0, true);
    }
  }
}

export interface Feat {
  /** Position along the wall (0 = middle; + is to the wall's own right seen from outside). */
  u: number;
  k: 'door' | 'open' | 'win';
  w?: number;
  h?: number;
  /** Sill height above the floor (windows). */
  y?: number;
  /** 0 dark, 1 dim, 2 lit. */
  lit?: 0 | 1 | 2;
  shut?: Col;
  /** Planks nailed across it. */
  boarded?: boolean;
}

function windowAt(m: MeshBuilder, u: number, y: number, w: number, h: number, trim: Col, f: Feat): void {
  const glass = f.lit === 2 ? GLASS_LIT : f.lit === 1 ? GLASS_DIM : GLASS_DARK;
  m.box(u, y, 0.03, w + 0.2, h + 0.2, 0.08, trim, 0);
  m.box(u, y, 0.06, w, h, 0.05, glass, f.lit ? 0 : 0.8);
  m.box(u, y, 0.09, 0.05, h, 0.02, trim, 0);
  m.box(u, y, 0.09, w, 0.05, 0.02, trim, 0);
  m.box(u, y - h / 2 - 0.13, 0.1, w + 0.34, 0.07, 0.18, trim, 0);
  if (f.shut !== undefined) {
    const sw = w * 0.5;
    for (const sx of [-1, 1]) {
      const cx = u + sx * (w / 2 + 0.12 + sw / 2);
      m.box(cx, y, 0.04, sw, h + 0.12, 0.05, vary(f.shut, 0.9, 0.2), 0);
      m.box(cx, y + h * 0.3, 0.07, sw, 0.07, 0.02, shade(f.shut, 0.7), 0);
      m.box(cx, y - h * 0.3, 0.07, sw, 0.07, 0.02, shade(f.shut, 0.7), 0);
    }
  }
  if (f.boarded) {
    for (const [dy, a] of [
      [0.28, 0.1],
      [-0.05, -0.16],
      [-0.36, 0.07],
    ] as [number, number][]) {
      m.push().translate(u, y + dy * h, 0.13).rotate(0, 0, a);
      tbox(m, 0, 0, 0, w + 0.55, 0.17, 0.03, vary(WOOD.grey, 0.75, 0.3));
      m.pop();
    }
  }
}

function doorAt(m: MeshBuilder, u: number, y0: number, w: number, h: number, col: Col, trim: Col, open: boolean): void {
  m.box(u, y0 + h / 2, 0.03, w + 0.22, h + 0.12, 0.08, trim, 0);
  if (open) {
    m.box(u, y0 + h / 2, 0.06, w, h, 0.05, 0x120d0a, 0);
    m.push().translate(u - w / 2, y0, 0.1).rotate(0, -1.9, 0);
    m.box(w / 2, h / 2, 0, w, h - 0.06, 0.05, shade(col, 0.9), 0);
    m.box(w / 2, h * 0.75, 0.03, w * 0.9, 0.1, 0.02, shade(col, 0.65), 0);
    m.box(w / 2, h * 0.25, 0.03, w * 0.9, 0.1, 0.02, shade(col, 0.65), 0);
    m.pop();
    return;
  }
  const n = 4;
  for (let i = 0; i < n; i++) m.box(u - w / 2 + ((i + 0.5) * w) / n, y0 + h / 2, 0.06, w / n - 0.015, h - 0.06, 0.05, vary(col, 0.85, 0.25), 0);
  m.box(u, y0 + h * 0.82, 0.095, w * 0.92, 0.11, 0.025, shade(col, 0.62), 0);
  m.box(u, y0 + h * 0.2, 0.095, w * 0.92, 0.11, 0.025, shade(col, 0.62), 0);
  m.push().translate(u, y0 + h * 0.51, 0.095).rotate(0, 0, Math.atan2(h * 0.62, w * 0.92));
  m.box(0, 0, 0, Math.hypot(h * 0.62, w * 0.92) * 0.96, 0.1, 0.025, shade(col, 0.62), 0);
  m.pop();
  m.box(u + w * 0.36, y0 + h * 0.47, 0.12, 0.05, 0.14, 0.05, IRON, 0.6);
}

/** A hanging lantern; lit ones join the light list. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit = true, radius = 10): void {
  lanternBody(m, x, y - 0.1, z, lit, 0.11);
  if (lit) d.lamps.push({ pos: m.xf(x, y - 0.1, z), color: 0xffa040, radius, flicker: 0.12 });
}

export interface HouseSpec {
  w: number;
  dep: number;
  /** Eave height above the ground. */
  h: number;
  fl?: number;
  pitch?: number;
  /** 'side': ridge runs along the front (the classic porch house). 'front': gable faces the yard. */
  gable?: 'side' | 'front';
  style: 'board' | 'clap' | 'log' | 'sod';
  wall: Col;
  trim: Col;
  roof: Col;
  roofGloss?: number;
  roofRust?: number;
  door?: Col;
  /** Front porch depth (0 = none), and its clear height. */
  porch?: number;
  porchH?: number;
  /** Wrap the porch round one side: -1 = the building's own left (seen from inside looking out the front, local -x). */
  side?: -1 | 0 | 1;
  sideD?: number;
  rail?: boolean;
  /** Where the porch steps are (front: u along the front; side: u along the side wall). */
  steps?: number[];
  sideSteps?: number[];
  front?: Feat[];
  back?: Feat[];
  left?: Feat[];
  right?: Feat[];
}

/**
 * A house. Local frame: origin on the ground at the middle of the front wall,
 * front facing +z, the body running back along -z. Returns the ground height.
 */
export function house(d: Dresser, x: number, z: number, yaw: number, s: HouseSpec): number {
  const gy = d.ground.heightAt(x, z);
  const { w, dep, h } = s;
  const fl = s.fl ?? 0.36;
  const pitch = s.pitch ?? 0.5;
  const sideGable = s.gable !== 'front';
  const rise = ((sideGable ? dep : w) / 2) * pitch;
  const pd = s.porch ?? 0;
  const dir = s.side ?? 0;
  const sd = dir ? (s.sideD ?? 2) : 0;
  const ph = s.porchH ?? 2.3;
  const xl = -w / 2 - (dir === -1 ? sd : 0);
  const xr = w / 2 + (dir === 1 ? sd : 0);
  const steps = s.steps ?? (pd ? [0] : []);
  const sideSteps = s.sideSteps ?? [];
  const doorCol = s.door ?? shade(s.wall, 0.6);
  // posts along the porch fronts (shared by the model and the rail colliders)
  const np = Math.max(2, Math.round((xr - xl) / 2.7));
  const postX = (i: number) => xl + 0.14 + ((xr - xl - 0.28) * i) / np;
  const ns = Math.max(1, Math.round(dep / 2.7));
  const postZ = (j: number) => -dep + 0.14 + ((dep - 0.14) * j) / ns;

  d.place(
    x,
    z,
    yaw,
    (m) => {
      // ---- footing
      mbox(m, 0, fl / 2 - 0.4, -dep / 2, w + 0.14, fl + 0.8, dep + 0.14, shade(STONE, 0.62));

      // ---- four walls, each modelled in its own outward-facing frame
      const walls = [
        { f: s.front, len: w, tx: 0, tz: 0, ry: 0, gable: !sideGable },
        { f: s.back, len: w, tx: 0, tz: -dep, ry: Math.PI, gable: !sideGable },
        { f: s.left, len: dep, tx: -w / 2, tz: -dep / 2, ry: -Math.PI / 2, gable: sideGable },
        { f: s.right, len: dep, tx: w / 2, tz: -dep / 2, ry: Math.PI / 2, gable: sideGable },
      ];
      walls.forEach((wd, wi) => {
        m.push().translate(wd.tx, 0, wd.tz).rotate(0, wd.ry, 0);
        const L = wd.len;
        const top = (u: number) => h + Math.max(0, 1 - Math.abs(u) / (L / 2)) * rise;
        if (s.style === 'board') boardsV(m, -L / 2, L / 2, fl, h, s.wall, 0.3, wd.gable ? top : undefined);
        else {
          if (s.style === 'clap') boardsH(m, -L / 2, L / 2, fl, h, s.wall);
          else if (s.style === 'log') logsH(m, -L / 2, L / 2, fl, h, s.wall, wi >= 2);
          else sodWall(m, -L / 2 - 0.25, L / 2 + 0.25, fl - 0.3, h);
          if (wd.gable) boardsV(m, -L / 2, L / 2, h, h, s.style === 'clap' ? s.wall : shade(WOOD.grey, 0.9), 0.3, top);
        }
        if (s.style === 'board' || s.style === 'clap') {
          for (const sx of [-1, 1]) m.box((sx * L) / 2, (fl + h) / 2, 0.02, 0.17, h - fl, 0.1, s.trim, 0);
          m.box(0, fl + 0.07, 0.03, L, 0.16, 0.07, shade(s.trim, 0.85), 0);
        }
        const zOut = s.style === 'log' ? 0.08 : s.style === 'sod' ? 0.06 : 0;
        for (const f of wd.f ?? []) {
          m.push().translate(0, 0, zOut);
          if (f.k === 'win') {
            const wh = f.h ?? 1.25;
            windowAt(m, f.u, fl + (f.y ?? 0.95) + wh / 2, f.w ?? 1.0, wh, s.trim, f);
          } else doorAt(m, f.u, fl, f.w ?? 1.05, f.h ?? 2.15, doorCol, s.trim, f.k === 'open');
          m.pop();
        }
        m.pop();
      });

      // ---- roof
      const LIFT = 0.06;
      const ovG = 0.45;
      const ry = h + rise + LIFT;
      if (sideGable) {
        const ovF = pd ? 0.08 : 0.5;
        const ovB = 0.5;
        const cols = Math.max(3, Math.round(w / 1.3));
        const courses = Math.max(3, Math.round(dep / 2 / 1.0));
        slope(m, [-w / 2 - ovG, h - ovF * pitch + LIFT, ovF], [w / 2 + ovG, h - ovF * pitch + LIFT, ovF], [-w / 2 - ovG, ry, -dep / 2], [w / 2 + ovG, ry, -dep / 2], courses, cols, s.roof, s.roofGloss, s.roofRust);
        slope(m, [w / 2 + ovG, h - ovB * pitch + LIFT, -dep - ovB], [-w / 2 - ovG, h - ovB * pitch + LIFT, -dep - ovB], [w / 2 + ovG, ry, -dep / 2], [-w / 2 - ovG, ry, -dep / 2], courses, cols, s.roof, s.roofGloss, s.roofRust);
        m.box(0, ry + 0.06, -dep / 2, w + ovG * 2 + 0.1, 0.12, 0.3, shade(s.roof, 0.66), 0);
        m.box(0, h - ovB * pitch - 0.03, -dep - ovB, w + ovG * 2, 0.14, 0.05, shade(s.trim, 0.9), 0);
        if (!pd) m.box(0, h - ovF * pitch - 0.03, ovF, w + ovG * 2, 0.14, 0.05, shade(s.trim, 0.9), 0);
        for (const sx of [-1, 1]) {
          const gx = sx * (w / 2 + ovG);
          m.rod([gx, h - ovF * pitch, ovF], [gx, ry - 0.02, -dep / 2], 0.07, 0.07, 4, s.trim, 0);
          m.rod([gx, h - ovB * pitch, -dep - ovB], [gx, ry - 0.02, -dep / 2], 0.07, 0.07, 4, s.trim, 0);
        }
      } else {
        const ovE = 0.45;
        const cols = Math.max(3, Math.round(dep / 1.3));
        const courses = Math.max(3, Math.round(w / 2 / 1.0));
        const zf = pd ? ovG * 0.6 : ovG;
        for (const sx of [-1, 1]) {
          const ex = sx * (w / 2 + ovE);
          slope(m, [ex, h - ovE * pitch + LIFT, -dep - ovG], [ex, h - ovE * pitch + LIFT, zf], [0, ry, -dep - ovG], [0, ry, zf], courses, cols, s.roof, s.roofGloss, s.roofRust);
          m.box(ex, h - ovE * pitch - 0.03, (zf - dep - ovG) / 2, 0.05, 0.14, dep + ovG + zf, shade(s.trim, 0.9), 0);
          for (const gz of [zf, -dep - ovG]) m.rod([ex, h - ovE * pitch, gz], [0, ry - 0.02, gz], 0.07, 0.07, 4, s.trim, 0);
        }
        m.box(0, ry + 0.06, (zf - dep - ovG) / 2, 0.3, 0.12, dep + ovG + zf + 0.1, shade(s.roof, 0.66), 0);
      }

      // ---- porch
      const ey = fl + ph + 0.2;
      const hy = Math.min(h - 0.04, ey + 0.75);
      if (pd) {
        const nb = Math.round((xr - xl) / 0.42);
        const bw = (xr - xl) / nb;
        for (let i = 0; i < nb; i++) tbox(m, xl + (i + 0.5) * bw, fl - 0.05, pd / 2, bw - 0.025, 0.1, pd, vary(WOOD.grey, 0.74, 0.34));
        tbox(m, (xl + xr) / 2, fl / 2 - 0.25, pd - 0.07, xr - xl, fl + 0.3, 0.08, shade(WOOD.dark, 0.72));
        for (const ex of [xl + 0.05, xr - 0.05]) tbox(m, ex, fl / 2 - 0.25, pd / 2, 0.08, fl + 0.3, pd, shade(WOOD.dark, 0.72));
        for (let i = 0; i <= np; i++) {
          const px = postX(i);
          m.box(px, fl + ph / 2, pd - 0.14, 0.13, ph, 0.13, vary(s.trim, 0.9, 0.2), 0);
          for (const sx of [-1, 1]) {
            if ((i === 0 && sx < 0) || (i === np && sx > 0)) continue;
            m.rod([px, fl + ph - 0.42, pd - 0.14], [px + sx * 0.4, fl + ph - 0.02, pd - 0.14], 0.035, 0.035, 4, shade(s.trim, 0.85), 0);
          }
          if (i < np && s.rail !== false) {
            const a = px;
            const b = postX(i + 1);
            if (!steps.some((u) => u > a && u < b)) {
              for (const [ry2, t] of [
                [0.92, 0.08],
                [0.55, 0.06],
                [0.2, 0.06],
              ] as [number, number][])
                m.box((a + b) / 2, fl + ry2, pd - 0.14, b - a, t, t, shade(s.trim, 0.95), 0);
            }
          }
        }
        m.box((xl + xr) / 2, fl + ph + 0.07, pd - 0.14, xr - xl, 0.15, 0.15, shade(s.trim, 0.88), 0);
        for (const u of steps) tbox(m, u, fl / 2 - 0.1, pd + 0.24, 1.7, fl / 2 + 0.2, 0.46, vary(WOOD.grey, 0.7, 0.2));
        const e0: V3 = [xl - 0.3, ey, pd + 0.3];
        const e1: V3 = [xr + 0.3, ey, pd + 0.3];
        const r0: V3 = dir === -1 ? [-w / 2, hy, 0] : [xl - 0.3, hy, 0];
        const r1: V3 = dir === 1 ? [w / 2, hy, 0] : [xr + 0.3, hy, 0];
        slope(m, e0, e1, r0, r1, 3, Math.max(3, Math.round((xr - xl) / 1.3)), s.roof, s.roofGloss, s.roofRust);
        m.box((xl + xr) / 2, ey - 0.06, pd + 0.3, xr - xl + 0.6, 0.12, 0.05, shade(s.trim, 0.9), 0);
      }
      if (dir) {
        const x0 = (dir * w) / 2;
        const x1 = dir * (w / 2 + sd);
        const nb = Math.round(dep / 0.42);
        const bw = dep / nb;
        for (let i = 0; i < nb; i++) tbox(m, (x0 + x1) / 2, fl - 0.05, -dep + (i + 0.5) * bw, sd, 0.1, bw - 0.025, vary(WOOD.grey, 0.74, 0.34));
        tbox(m, x1 - dir * 0.07, fl / 2 - 0.25, -dep / 2, 0.08, fl + 0.3, dep, shade(WOOD.dark, 0.72));
        tbox(m, (x0 + x1) / 2, fl / 2 - 0.25, -dep + 0.05, sd, fl + 0.3, 0.08, shade(WOOD.dark, 0.72));
        const px = x1 - dir * 0.14;
        for (let j = 0; j <= ns; j++) {
          const pz = postZ(j);
          m.box(px, fl + ph / 2, pz, 0.13, ph, 0.13, vary(s.trim, 0.9, 0.2), 0);
          if (j < ns && s.rail !== false) {
            const a = pz;
            const b = postZ(j + 1);
            // side steps are given as u along the side wall (0 = its middle)
            if (!sideSteps.some((u) => -dep / 2 - dir * u > a && -dep / 2 - dir * u < b)) {
              for (const [ry2, t] of [
                [0.92, 0.08],
                [0.55, 0.06],
                [0.2, 0.06],
              ] as [number, number][])
                m.box(px, fl + ry2, (a + b) / 2, t, t, b - a, shade(s.trim, 0.95), 0);
            }
          }
        }
        // the last bay, from the corner of the house out to the front porch's end post
        if (pd && s.rail !== false) {
          for (const [ry2, t] of [
            [0.92, 0.08],
            [0.55, 0.06],
            [0.2, 0.06],
          ] as [number, number][])
            m.box(px, fl + ry2, (pd - 0.14) / 2, t, t, pd - 0.14, shade(s.trim, 0.95), 0);
        }
        m.box(px, fl + ph + 0.07, (-dep + pd) / 2, 0.15, 0.15, dep + pd, shade(s.trim, 0.88), 0);
        for (const u of sideSteps) tbox(m, x1 + dir * 0.24, fl / 2 - 0.1, -dep / 2 - dir * u, 0.46, fl / 2 + 0.2, 1.7, vary(WOOD.grey, 0.7, 0.2));
        const ex = x1 + dir * 0.3;
        const zFront = pd ? pd + 0.3 : 0.3;
        slope(m, [ex, ey, zFront], [ex, ey, -dep - 0.3], [x0, hy, pd ? 0 : 0.3], [x0, hy, -dep - 0.3], 3, Math.max(3, Math.round(dep / 1.3)), s.roof, s.roofGloss, s.roofRust);
        m.box(ex, ey - 0.06, (zFront - dep - 0.3) / 2, 0.05, 0.12, dep + 0.3 + zFront, shade(s.trim, 0.9), 0);
      }
    },
    gy,
  );

  // ---- collision: the body, the decks (walkable), the steps, the rails
  d.solid(x, z, yaw, gy, 0, (h + rise) / 2, -dep / 2, w / 2 + (s.style === 'sod' ? 0.3 : 0), (h + rise) / 2 + 0.5, dep / 2 + (s.style === 'sod' ? 0.3 : 0));
  if (pd) {
    d.solid(x, z, yaw, gy, (xl + xr) / 2, fl / 2 - 0.3, pd / 2, (xr - xl) / 2, fl / 2 + 0.3, pd / 2);
    for (const u of steps) d.solid(x, z, yaw, gy, u, fl / 4 - 0.3, pd + 0.24, 0.85, fl / 4 + 0.3, 0.23);
    if (s.rail !== false) {
      for (let i = 0; i < np; i++) {
        const a = postX(i);
        const b = postX(i + 1);
        if (steps.some((u) => u > a && u < b)) continue;
        d.solid(x, z, yaw, gy, (a + b) / 2, fl + 0.5, pd - 0.14, (b - a) / 2, 0.5, 0.06);
      }
    }
  }
  if (dir) {
    const x1 = dir * (w / 2 + sd);
    d.solid(x, z, yaw, gy, (dir * (w + sd)) / 2, fl / 2 - 0.3, -dep / 2, sd / 2, fl / 2 + 0.3, dep / 2);
    for (const u of sideSteps) d.solid(x, z, yaw, gy, x1 + dir * 0.24, fl / 4 - 0.3, -dep / 2 - dir * u, 0.23, fl / 4 + 0.3, 0.85);
    if (s.rail !== false) {
      const px = x1 - dir * 0.14;
      for (let j = 0; j < ns; j++) {
        const a = postZ(j);
        const b = postZ(j + 1);
        if (sideSteps.some((u) => -dep / 2 - dir * u > a && -dep / 2 - dir * u < b)) continue;
        d.solid(x, z, yaw, gy, px, fl + 0.5, (a + b) / 2, 0.06, 0.5, (b - a) / 2);
      }
      if (pd) d.solid(x, z, yaw, gy, px, fl + 0.5, (pd - 0.14) / 2, 0.06, 0.5, (pd - 0.14) / 2);
    }
  }
  return gy;
}

/**
 * A fieldstone chimney built against a wall. Local frame: origin at the foot of
 * the wall, the stack standing out along +z. Smoke rises from it when `smoke`.
 */
export function stoneChimney(d: Dresser, x: number, z: number, yaw: number, o: { w?: number; shoulder: number; top: number; smoke?: boolean; col?: Col }): void {
  const gy = d.ground.heightAt(x, z);
  const bw = o.w ?? 1.6;
  const col = o.col ?? STONE;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const CH = 0.32;
      for (let y = -0.4; y < o.top; y += CH) {
        const t = y < o.shoulder ? 0 : Math.min(1, (y - o.shoulder) / 0.9);
        const wv = bw + (0.85 - bw) * t;
        const dv = 0.8 + (0.62 - 0.8) * t;
        let a = -wv / 2;
        while (a < wv / 2 - 0.05) {
          const b = Math.min(wv / 2, a + 0.3 + rg.next() * 0.4);
          const c = vary(rg.chance(0.3) ? 0x9a8468 : col, 0.74, 0.4);
          m.box((a + b) / 2, y + CH / 2, dv / 2 - 0.04 + (rg.next() - 0.5) * 0.04, b - a + 0.01, CH + 0.01, dv, c, 0);
          a = b;
        }
      }
      m.box(0, o.top + 0.06, 0.27, 1.05, 0.14, 0.8, shade(col, 0.6), 0);
      m.box(0, o.top + 0.2, 0.27, 0.6, 0.16, 0.44, 0x1a1512, 0);
      if (o.smoke) d.fires.push(m.xf(0, o.top - 0.75, 0.27));
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, o.top / 2, 0.36, bw / 2, o.top / 2 + 0.3, 0.4);
}

// ====================================================================== fences and yards

/** Break a polyline into post positions about `spacing` apart. */
function posts(pts: [number, number][], spacing = 2.4): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!;
    const [bx, bz] = pts[i + 1]!;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / spacing));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

interface FenceOpts {
  /** Rail heights above the ground. */
  rails?: number[];
  postH?: number;
  col?: Col;
  /** Indices of spans (post i → i+1) left open as gateways. */
  gaps?: number[];
  solid?: boolean;
  r?: number;
}

/** A pole fence through the given posts, following the ground. Solid unless told otherwise. */
function poleFence(d: Dresser, pp: [number, number][], o: FenceOpts = {}): void {
  const g = d.ground;
  const rails = o.rails ?? [0.42, 0.84, 1.26];
  const postH = o.postH ?? 1.5;
  const col = o.col ?? WOOD.grey;
  const r = o.r ?? 0.05;
  world(d, pp[0]![0], pp[0]![1], (m) => {
    for (let i = 0; i < pp.length; i++) {
      const [ax, az] = pp[i]!;
      const ay = g.heightAt(ax, az);
      const ph = postH + (rg.next() - 0.5) * 0.14;
      m.box(ax, ay + ph / 2 - 0.25, az, 0.15, ph + 0.5, 0.15, vary(col, 0.7, 0.3), 0);
      if (i === pp.length - 1 || o.gaps?.includes(i)) continue;
      const [bx, bz] = pp[i + 1]!;
      const by = g.heightAt(bx, bz);
      for (const rh of rails) {
        const j0 = (rg.next() - 0.5) * 0.07;
        const j1 = (rg.next() - 0.5) * 0.07;
        m.rod([ax, ay + rh + j0, az], [bx, by + rh + j1, bz], r, r * 0.85, 4, vary(col, 0.8, 0.34), 0);
      }
    }
  });
  if (o.solid === false) return;
  for (let i = 0; i < pp.length - 1; i++) {
    if (o.gaps?.includes(i)) continue;
    const [ax, az] = pp[i]!;
    const [bx, bz] = pp[i + 1]!;
    const len = Math.hypot(bx - ax, bz - az);
    const y = Math.min(g.heightAt(ax, az), g.heightAt(bx, bz));
    d.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), y, 0, 0.7, 0, len / 2, 0.75, 0.07);
  }
}

/** A plank gate leaf hinged at the origin, swung along local +x. */
function gateLeaf(m: MeshBuilder, len: number, col: Col = WOOD.grey): void {
  for (const y of [0.3, 0.72, 1.14]) m.box(len / 2, y, 0, len, 0.12, 0.04, vary(col, 0.8, 0.3), 0);
  for (const x of [0.06, len - 0.06]) m.box(x, 0.72, 0, 0.1, 1.1, 0.06, shade(col, 0.75), 0);
  m.push().translate(len / 2, 0.72, 0.03).rotate(0, 0, Math.atan2(0.84, len));
  m.box(0, 0, 0, Math.hypot(0.84, len), 0.1, 0.03, shade(col, 0.85), 0);
  m.pop();
}

// ====================================================================== ranch clutter

function hayBale(m: MeshBuilder, x: number, y: number, z: number, yaw = 0, tilt = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, tilt);
  m.box(0, 0.23, 0, 1.0, 0.46, 0.5, vary(HAY, 0.8, 0.34), 0);
  for (const sx of [-0.28, 0.28]) m.box(sx, 0.23, 0, 0.03, 0.48, 0.52, shade(ROPE, 0.7), 0);
  m.pop();
}

/** A loose heap of hay. */
function hayHeap(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number): void {
  m.blob(x, y + h * 0.36, z, r, h * 0.62, r * 0.9, 7, 3, vary(HAY, 0.86, 0.2), 0);
  m.blob(x + r * 0.3, y + h * 0.62, z - r * 0.1, r * 0.62, h * 0.42, r * 0.6, 6, 3, vary(HAY, 0.98, 0.2), 0);
}

/** A weathered stack: a lumpy dome lofted in rings, dark and damp at the foot, bleached on the crown. */
function hayStack(m: MeshBuilder, r: number, h: number): void {
  const rings: { p: V3; rx: number; rz: number; col: Col; twist: number }[] = [];
  const prof: [number, number, number][] = [
    [0, 0.92, 0.62],
    [0.1, 1.0, 0.72],
    [0.3, 1.04, 0.84],
    [0.52, 0.9, 0.94],
    [0.72, 0.66, 1.02],
    [0.88, 0.4, 1.1],
    [1, 0.1, 1.16],
  ];
  for (const [t, k, c] of prof) rings.push({ p: [(rg.next() - 0.5) * 0.25 * r * t, t * h - 0.1, (rg.next() - 0.5) * 0.25 * r * t], rx: r * k * (0.94 + rg.next() * 0.12), rz: r * k * (0.9 + rg.next() * 0.12), col: shade(HAY, c * (0.94 + rg.next() * 0.1)), twist: rg.next() * 0.4 });
  m.loft(rings, 9, false, true);
}

function wheel(m: MeshBuilder, x: number, y: number, z: number, r: number, yaw = 0, lean = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, lean);
  cartWheel(m, r);
  m.pop();
}

/** A flat-bed wagon heaped with hay, stake sides, tongue on the ground. Length along local z. */
function hayWagon(m: MeshBuilder): void {
  wheel(m, -0.92, 0.5, 1.15, 0.5);
  wheel(m, 0.92, 0.5, 1.15, 0.5);
  wheel(m, -0.92, 0.62, -1.15, 0.62);
  wheel(m, 0.92, 0.62, -1.15, 0.62);
  for (let i = 0; i < 5; i++) tbox(m, -0.64 + i * 0.32, 0.98, 0, 0.3, 0.1, 3.5, vary(WOOD.raw, 0.78, 0.3));
  for (const z of [-1.15, 1.15]) tbox(m, 0, 0.86, z, 1.9, 0.14, 0.14, WOOD.dark);
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) tbox(m, sx * 0.78, 1.55, -1.5 + k * 1.0, 0.07, 1.1, 0.07, vary(WOOD.grey, 0.8, 0.2));
    tbox(m, sx * 0.78, 1.5, 0, 0.05, 0.1, 3.4, vary(WOOD.grey, 0.8, 0.2));
    tbox(m, sx * 0.78, 1.95, 0, 0.05, 0.1, 3.4, vary(WOOD.grey, 0.8, 0.2));
  }
  hayHeap(m, 0, 1.0, -0.2, 0.95, 1.5);
  m.blob(0.1, 1.5, 1.0, 0.7, 0.5, 0.7, 6, 3, vary(HAY, 0.9, 0.2), 0);
  m.rod([0, 0.82, 1.7], [0, 0.12, 4.1], 0.055, 0.045, 4, WOOD.grey, 0);
  tbox(m, 0, 0.14, 4.0, 1.3, 0.07, 0.09, WOOD.grey);
  // a fork stuck in the load
  m.rod([0.35, 1.9, -0.6], [0.6, 3.2, -0.9], 0.025, 0.025, 4, WOOD.tan, 0);
}

/** A stock saddle thrown over a rail (the rail runs along local z through the origin). */
function saddle(m: MeshBuilder, x: number, y: number, z: number, yaw: number, blanket: Col): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.taper(0, -0.14, 0, 0.74, 0.44, 0.7, 0.5, 1, blanket, 0);
  m.taper(0, -0.1, 0, 0.66, 0.4, 0.56, 0.52, 1, vary(LEATHER, 0.9, 0.2), 0.25);
  m.taper(0, 0.15, 0, 0.36, 0.12, 0.5, 0.8, 0.9, shade(LEATHER, 1.25), 0.3);
  m.box(0, 0.26, -0.24, 0.34, 0.16, 0.06, shade(LEATHER, 1.1), 0.3);
  m.box(0, 0.24, 0.2, 0.2, 0.12, 0.08, shade(LEATHER, 1.1), 0.3);
  m.cyl(0, 0.28, 0.42, 0.22, 0.035, 0.055, 5, shade(LEATHER, 0.8), 0.3);
  for (const sx of [-1, 1]) {
    m.rod([sx * 0.33, -0.2, 0.06], [sx * 0.37, -0.66, 0.06], 0.022, 0.022, 3, shade(LEATHER, 0.7), 0);
    tbox(m, sx * 0.37, -0.72, 0.06, 0.05, 0.12, 0.16, WOOD.tan);
  }
  m.pop();
}

/** A coil of rope hung on a peg or laid flat. */
function ropeCoil(m: MeshBuilder, x: number, y: number, z: number, r: number, flat = false, col: Col = ROPE): void {
  m.push().translate(x, y, z);
  if (!flat) m.rotate(Math.PI / 2, 0, 0);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    m.rod([Math.cos(a0) * r, 0, Math.sin(a0) * r], [Math.cos(a1) * r, 0.02, Math.sin(a1) * r], 0.035, 0.035, 4, i % 2 ? col : shade(col, 0.85), 0);
  }
  m.pop();
}

/** A V-shaped slatted hay rack on legs. Length along local x. */
function feedRack(m: MeshBuilder, len = 2.6): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) m.rod([sx * (len / 2 - 0.1), -0.2, sz * 0.5], [sx * (len / 2 - 0.1), 1.45, sz * 0.62], 0.055, 0.05, 4, vary(WOOD.grey, 0.75, 0.2), 0);
    tbox(m, sx * (len / 2 - 0.1), 0.55, 0, 0.08, 0.08, 1.1, WOOD.grey);
  }
  for (const sz of [-1, 1]) {
    tbox(m, 0, 1.4, sz * 0.62, len, 0.08, 0.07, vary(WOOD.grey, 0.8, 0.2));
    const n = Math.round(len / 0.26);
    for (let i = 0; i <= n; i++) m.rod([-len / 2 + 0.1 + ((len - 0.2) * i) / n, 0.55, sz * 0.08], [-len / 2 + 0.1 + ((len - 0.2) * i) / n, 1.4, sz * 0.62], 0.022, 0.022, 3, vary(WOOD.tan, 0.8, 0.3), 0);
  }
  tbox(m, 0, 0.55, 0, len, 0.07, 0.2, WOOD.grey);
  m.blob(0, 1.2, 0, len * 0.42, 0.42, 0.44, 7, 3, vary(HAY, 0.9, 0.2), 0);
}

/** A salt block in a low box on a post, licked hollow. */
function saltLick(m: MeshBuilder, x: number, z: number): void {
  tbox(m, x, 0.2, z, 0.14, 0.7, 0.14, WOOD.dark);
  tbox(m, x, 0.56, z, 0.5, 0.06, 0.5, WOOD.grey);
  m.taper(x, 0.72, z, 0.36, 0.26, 0.36, 0.7, 0.6, 0xd9cfc6, 0.35);
}

/** A split-log woodpile. Length along local x, stacked against local -z. */
function woodpile(m: MeshBuilder, len: number, rows: number): void {
  for (let r = 0; r < rows; r++) {
    const n = Math.round(len / 0.3) - (r % 2);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + 0.15 + (r % 2) * 0.15 + i * 0.3;
      const c = vary(0x8a6a48, 0.72, 0.4);
      m.rod([x, 0.14 + r * 0.25, -0.3], [x, 0.14 + r * 0.25, 0.3], 0.13, 0.13, 5, c, 0);
    }
  }
  for (const sx of [-1, 1]) tbox(m, sx * (len / 2 + 0.05), 0.5, 0, 0.09, 1.2, 0.09, WOOD.dark);
}

function choppingBlock(m: MeshBuilder, x: number, z: number): void {
  m.cyl(x, 0, 0.5, z, 0.34, 0.3, 8, vary(0x8a6a48, 0.8, 0.2), 0);
  m.cyl(x, 0.5, 0.51, z, 0.3, 0.3, 8, 0xc4a070, 0);
  // the axe, bitten into the block
  m.push().translate(x + 0.05, 0.5, z).rotate(0, 0.6, -0.5);
  m.rod([0, 0.1, 0], [0, 0.95, 0], 0.025, 0.03, 4, WOOD.tan, 0);
  m.box(0.08, 0.14, 0, 0.22, 0.16, 0.04, IRON, 0.6);
  m.pop();
  for (const [dx, dz, a] of [
    [0.7, 0.2, 0.4],
    [-0.5, 0.6, 1.3],
    [0.3, -0.7, 2.2],
  ] as [number, number, number][]) {
    m.push().translate(x + dx, 0.08, z + dz).rotate(0, a, 0);
    m.box(0, 0, 0, 0.5, 0.14, 0.18, vary(0xc4a070, 0.8, 0.3), 0);
    m.pop();
  }
}

/** A round stave stock tank brimming with water. */
function stockTank(m: MeshBuilder, r: number, h: number): void {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    m.push().rotate(0, a, 0);
    tbox(m, 0, h / 2 - 0.1, r, 2 * r * Math.tan(Math.PI / n) + 0.02, h + 0.2, 0.07, vary(WOOD.raw, 0.7, 0.36));
    m.pop();
  }
  m.cyl(0, h * 0.25, h * 0.25 + 0.06, 0, r + 0.05, r + 0.05, n, IRON, 0.5);
  m.cyl(0, h * 0.8, h * 0.8 + 0.06, 0, r + 0.05, r + 0.05, n, IRON, 0.5);
  m.cyl(0, h - 0.2, h - 0.12, 0, r - 0.02, r - 0.02, n, 0x3c5a66, 0.9);
}

/** A tall iron-vaned windmill on a timber tower, the wheel facing local +z. */
function ranchWindmill(d: Dresser, x: number, z: number, yaw: number, H = 10): void {
  const gy = d.ground.heightAt(x, z);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const B = 1.5;
      const T = 0.28;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const;
      for (const [sx, sz] of corners) m.rod([sx * B, -0.5, sz * B], [sx * T, H, sz * T], 0.1, 0.075, 4, vary(WOOD.grey, 0.75, 0.2), 0);
      const tiers = 4;
      for (let k = 0; k < tiers; k++) {
        const y0 = 0.5 + (k * (H - 1)) / tiers;
        const y1 = 0.5 + ((k + 1) * (H - 1)) / tiers;
        const r0 = B - ((B - T) * (y0 + 0.5)) / (H + 0.5);
        const r1 = B - ((B - T) * (y1 + 0.5)) / (H + 0.5);
        for (let c = 0; c < 4; c++) {
          const [ax, az] = corners[c]!;
          const [bx, bz] = corners[(c + 1) % 4]!;
          m.rod([ax * r0, y0, az * r0], [bx * r1, y1, bz * r1], 0.035, 0.035, 3, vary(WOOD.grey, 0.8, 0.2), 0);
          m.rod([ax * r1, y1, az * r1], [bx * r1, y1, bz * r1], 0.04, 0.04, 3, WOOD.grey, 0);
        }
      }
      // the platform under the head, and a ladder up one face
      tbox(m, 0, H - 1.5, 0, 1.5, 0.07, 1.5, vary(WOOD.grey, 0.7, 0.2));
      for (let y = 0.4; y < H - 1.6; y += 0.42) {
        const rr = B - ((B - T) * (y + 0.5)) / (H + 0.5);
        tbox(m, 0, y, rr + 0.02, 0.44, 0.04, 0.04, WOOD.dark);
      }
      // the wheel
      m.push().translate(0, H + 0.25, 0.55);
      const blades = 16;
      for (let i = 0; i < blades; i++) {
        m.push().rotate(0, 0, (i / blades) * Math.PI * 2 + 0.1);
        m.push().translate(0, 1.05, 0).rotate(0, 0.5, 0);
        m.taper(0, 0, 0, 0.36, 1.3, 0.02, 0.45, 1, i % 4 === 3 ? mixCol(TIN, RUST, 0.5) : shade(TIN, i % 2 ? 1.05 : 0.85), 0.5);
        m.pop();
        m.pop();
      }
      m.push().rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.02, 0.02, 0, 1.72, 1.72, 16, IRON, 0.4);
      m.cyl(0, -0.03, 0.03, 0, 1.64, 1.64, 16, 0x15110f, 0);
      m.cyl(0, -0.2, 0.25, 0, 0.13, 0.13, 6, IRON, 0.4);
      m.pop();
      m.pop();
      m.box(0, H + 0.25, 0, 0.3, 0.34, 0.6, IRON, 0.4);
      // tail vane
      m.rod([0, H + 0.25, 0], [0, H + 0.25, -2.1], 0.03, 0.03, 3, IRON, 0.4);
      m.poly(
        [
          [0, H - 0.3, -1.5],
          [0, H + 0.8, -1.5],
          [0, H + 0.55, -2.8],
          [0, H - 0.05, -2.8],
        ],
        0x8c3a2a,
        0.3,
        0,
        true,
      );
      // the sucker rod down to the pump
      m.rod([0, H, 0], [0, 0.9, 0], 0.02, 0.02, 3, IRON, 0.4);
      m.cyl(0, 0, 0.9, 0, 0.09, 0.07, 6, IRON, 0.5);
      tbox(m, 0, -0.05, 0, 1.1, 0.14, 1.1, vary(WOOD.dark, 0.8, 0.2));
    },
    gy,
  );
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = sx * 1.35;
    const lz = sz * 1.35;
    d.post(x + lx * c + lz * s, gy - 0.3, z - lx * s + lz * c, 0.16, 3);
  }
  d.post(x, gy, z, 0.5, 1.0);
}

/** A steer skull hung up to face local +z. */
function cowSkull(m: MeshBuilder, x: number, y: number, z: number, s = 1): void {
  const BONE: Col = 0xe2d8c0;
  m.push().translate(x, y, z).scale(s);
  m.taper(0, 0, 0, 0.3, 0.5, 0.2, 1.7, 1.2, BONE, 0.1);
  m.box(0, -0.3, 0.02, 0.15, 0.16, 0.16, shade(BONE, 0.9), 0.1);
  for (const sx of [-1, 1]) {
    m.box(sx * 0.12, 0.1, 0.1, 0.09, 0.1, 0.05, 0x1c1410, 0);
    m.rod([sx * 0.2, 0.22, 0], [sx * 0.62, 0.3, 0.04], 0.05, 0.035, 5, BONE, 0.1);
    m.rod([sx * 0.62, 0.3, 0.04], [sx * 0.86, 0.62, 0.1], 0.035, 0.006, 5, shade(BONE, 0.9), 0.1);
  }
  m.pop();
}

/** A feed sack slumped on the ground. */
function sack(m: MeshBuilder, x: number, y: number, z: number, yaw = 0, col: Col = CANVAS): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.2, 0, 0.36, 0.22, 0.26, 6, 3, vary(col, 0.8, 0.25), 0);
  m.box(0.34, 0.26, 0, 0.1, 0.1, 0.14, shade(col, 0.7), 0);
  m.pop();
}

/** An anvil on a stump. */
function anvil(m: MeshBuilder, x: number, z: number, yaw = 0): void {
  m.push().translate(x, 0, z).rotate(0, yaw, 0);
  m.cyl(0, -0.1, 0.52, 0, 0.3, 0.27, 8, vary(0x7a5c40, 0.8, 0.2), 0);
  m.taper(0, 0.6, 0, 0.3, 0.16, 0.24, 0.6, 0.7, IRON, 0.5);
  m.box(0, 0.75, 0, 0.52, 0.14, 0.2, 0x3e3b39, 0.7);
  m.push().translate(0.26, 0.75, 0).rotate(0, 0, -Math.PI / 2);
  m.taper(0, 0.16, 0, 0.13, 0.32, 0.17, 0.15, 0.2, 0x3e3b39, 0.7);
  m.pop();
  // a hammer left on the face
  m.rod([-0.2, 0.85, 0.02], [0.12, 0.85, -0.1], 0.018, 0.018, 4, WOOD.tan, 0);
  m.box(-0.2, 0.85, 0.02, 0.07, 0.07, 0.16, IRON, 0.6);
  m.pop();
}

/**
 * An open-fronted smithy: three board walls under a tin shed roof, the forge
 * in the back corner. Local frame: origin at the middle of the open front (+z).
 */
function smithy(d: Dresser, x: number, z: number, yaw: number, lit: boolean): void {
  const gy = d.ground.heightAt(x, z);
  const w = 6.4;
  const dep = 5.4;
  const hf = 3.3;
  const hb = 2.5;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const wallCol = shade(WOOD.dark, 1.25);
      // back wall, and both sides cut to the fall of the roof: outside and inside faces
      for (const inside of [false, true]) {
        const c = inside ? shade(wallCol, 0.62) : wallCol;
        m.push().translate(0, 0, -dep + (inside ? 0.06 : 0)).rotate(0, inside ? 0 : Math.PI, 0);
        boardsV(m, -w / 2, w / 2, -0.9, hb, c, 0.32);
        m.pop();
        for (const sx of [-1, 1]) {
          m.push().translate(sx * (w / 2 - (inside ? 0.06 : 0)), 0, -dep / 2).rotate(0, (inside ? -sx : sx) * (Math.PI / 2), 0);
          // along this wall u runs front-to-back or back-to-front depending on the side and face
          const flip = (inside ? -sx : sx) > 0 ? -1 : 1;
          boardsV(m, -dep / 2, dep / 2, -0.9, hb, c, 0.32, (u) => hb + ((flip * u + dep / 2) / dep) * (hf - hb));
          m.pop();
        }
      }
      // frame: corner posts, a front beam, knee braces
      for (const sx of [-1, 1]) {
        tbox(m, sx * (w / 2 - 0.08), hf / 2 - 0.4, -0.1, 0.2, hf + 0.8, 0.2, vary(WOOD.dark, 0.8, 0.2));
        tbox(m, sx * (w / 2 - 0.08), hb / 2 - 0.4, -dep + 0.1, 0.18, hb + 0.8, 0.18, vary(WOOD.dark, 0.8, 0.2));
        m.rod([sx * (w / 2 - 0.1), hf - 0.9, -0.1], [sx * (w / 2 - 1.0), hf - 0.08, -0.1], 0.06, 0.06, 4, WOOD.dark, 0);
      }
      tbox(m, 0, hf, -0.1, w + 0.3, 0.2, 0.2, shade(WOOD.dark, 0.9));
      for (let i = 0; i < 4; i++) m.rod([-w / 2 + 0.4 + i * ((w - 0.8) / 3), hf + 0.08, 0.2], [-w / 2 + 0.4 + i * ((w - 0.8) / 3), hb + 0.08, -dep - 0.1], 0.05, 0.05, 4, shade(WOOD.dark, 0.8), 0);
      slope(m, [-w / 2 - 0.4, hb + 0.02, -dep - 0.45], [w / 2 + 0.4, hb + 0.02, -dep - 0.45], [-w / 2 - 0.4, hf + 0.24, 0.7], [w / 2 + 0.4, hf + 0.24, 0.7], 2, 7, TIN, 0.45, 0.4);

      // ---- the forge: a stone hearth, coals, an iron hood and flue
      const fx = -w / 2 + 1.25;
      const fz = -dep + 0.95;
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 3; i++) mbox(m, fx - 0.55 + i * 0.55 + (k % 2) * 0.1, 0.15 + k * 0.3, fz, 0.56, 0.3, 1.3, vary(STONE, 0.7, 0.36));
      }
      m.box(fx, 0.93, fz, 1.5, 0.08, 1.2, 0x1c1815, 0);
      m.blob(fx, 0.98, fz, 0.42, 0.1, 0.36, 6, 2, lit ? [3.2, 0.9, 0.16] : 0x2a1a14, 0);
      m.blob(fx + 0.2, 1.0, fz + 0.12, 0.16, 0.08, 0.14, 5, 2, lit ? [6, 2.2, 0.4] : 0x3a2018, 0);
      m.taper(fx, 2.1, fz, 1.6, 0.8, 1.3, 0.25, 0.3, IRON, 0.4);
      m.cyl(fx, 2.4, hb + 1.5, fz, 0.2, 0.18, 7, IRON, 0.4);
      m.cyl(fx, hb + 1.5, hb + 1.66, fz, 0.32, 0.14, 7, IRON, 0.4);
      for (const [px, pz] of [
        [-0.72, 0.6],
        [0.72, 0.6],
      ] as [number, number][])
        m.rod([fx + px, 0.95, fz + pz], [fx + px * 0.95, 1.72, fz + pz * 0.9], 0.03, 0.03, 4, IRON, 0.4);
      if (lit) d.lamps.push({ pos: m.xf(fx, 1.5, fz + 0.3), color: 0xff6a20, radius: 8, flicker: 0.35 });
      // bellows on a frame beside the hearth
      m.push().translate(fx + 1.35, 0.95, fz - 0.05).rotate(0, 0, 0.12);
      m.taper(0, 0, 0, 0.9, 0.34, 0.6, 0.35, 0.8, LEATHER, 0.2, 0, -0.2);
      tbox(m, 0, 0.19, 0, 0.92, 0.04, 0.62, WOOD.raw);
      tbox(m, 0, -0.19, 0, 0.92, 0.04, 0.62, WOOD.raw);
      m.pop();
      for (const sx of [-0.3, 0.3]) tbox(m, fx + 1.35 + sx, 0.4, fz - 0.05, 0.07, 0.8, 0.5, WOOD.dark);
      m.rod([fx + 1.7, 1.2, fz], [fx + 2.4, 1.75, fz + 0.5], 0.025, 0.025, 4, WOOD.tan, 0);

      // ---- the anvil, the slack tub, a bench of tools
      anvil(m, 0.5, -2.1, 0.5);
      m.cyl(1.35, 0, 0.62, -2.9, 0.36, 0.4, 9, vary(WOOD.raw, 0.75, 0.2), 0);
      m.cyl(1.35, 0.55, 0.57, -2.9, 0.34, 0.34, 9, 0x26343a, 0.9);
      m.rod([1.2, 0.5, -2.9], [1.0, 1.3, -3.3], 0.016, 0.016, 4, IRON, 0.5);
      const bx = w / 2 - 0.55;
      tbox(m, bx, 0.86, -2.9, 0.8, 0.08, 3.2, vary(WOOD.raw, 0.75, 0.2));
      for (const bz of [-4.3, -1.5]) for (const sx of [-0.3, 0.3]) tbox(m, bx + sx, 0.42, bz, 0.09, 0.84, 0.09, WOOD.dark);
      tbox(m, bx, 0.3, -2.9, 0.7, 0.05, 3.0, shade(WOOD.raw, 0.7));
      m.box(bx - 0.1, 1.0, -1.9, 0.18, 0.22, 0.26, IRON, 0.6); // vise
      m.box(bx - 0.1, 1.14, -1.9, 0.3, 0.05, 0.05, IRON, 0.6);
      for (let i = 0; i < 4; i++) {
        m.rod([bx - 0.2 + (i % 2) * 0.2, 0.92, -2.5 - i * 0.42], [bx + 0.2 - (i % 2) * 0.15, 0.92, -2.75 - i * 0.42], 0.02, 0.02, 4, i % 2 ? IRON : WOOD.tan, 0.4);
      }
      m.box(bx + 0.05, 0.42, -3.6, 0.5, 0.2, 0.5, IRON, 0.5);
      // horseshoes and tongs on the back wall
      for (let i = 0; i < 6; i++) {
        const hx = -0.3 + i * 0.42;
        const hy2 = 1.75 + (i % 2) * 0.1;
        const hz = -dep + 0.12;
        m.rod([hx - 0.09, hy2 - 0.2, hz], [hx - 0.1, hy2, hz], 0.018, 0.018, 4, IRON, 0.6);
        m.rod([hx - 0.1, hy2, hz], [hx + 0.1, hy2, hz], 0.018, 0.018, 4, IRON, 0.6);
        m.rod([hx + 0.1, hy2, hz], [hx + 0.09, hy2 - 0.2, hz], 0.018, 0.018, 4, IRON, 0.6);
      }
      tbox(m, 1.0, 1.95, -dep + 0.1, 3.0, 0.07, 0.05, WOOD.dark);
      // bar stock leaning in the corner, a wheel waiting for its tyre, a grindstone out front
      for (let i = 0; i < 4; i++) m.rod([w / 2 - 0.3 - i * 0.1, 0, -dep + 0.5 + i * 0.06], [w / 2 - 0.2, 2.2 - i * 0.2, -dep + 0.15], 0.02, 0.02, 4, i % 2 ? IRON : mixCol(IRON, RUST, 0.5), 0.4);
      wheel(m, -w / 2 - 0.2, 0.6, -1.4, 0.62, 0.05, 0.22);
      wheel(m, -1.6, 0.56, -0.9, 0.6, Math.PI / 2 + 0.2, 0.3);
      m.push().translate(1.9, 0, 0.9).rotate(0, 0.3, 0);
      for (const sx of [-0.3, 0.3]) {
        m.rod([sx, 0, -0.35], [sx, 0.75, 0], 0.04, 0.04, 4, WOOD.dark, 0);
        m.rod([sx, 0, 0.35], [sx, 0.75, 0], 0.04, 0.04, 4, WOOD.dark, 0);
      }
      m.push().translate(0, 0.75, 0).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.07, 0.07, 0, 0.4, 0.4, 10, 0x9a9388, 0.2);
      m.cyl(0, -0.36, 0.36, 0, 0.03, 0.03, 4, IRON, 0.4);
      m.pop();
      m.pop();
      // coal heap, kindling
      m.blob(fx - 0.2, 0.12, fz + 1.5, 0.6, 0.26, 0.5, 6, 2, 0x18140f, 0.2);
      barrel(m, -w / 2 + 0.5, -0.6);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, 1.3, -dep, w / 2, 1.6, 0.12);
  for (const sx of [-1, 1]) d.solid(x, z, yaw, gy, sx * (w / 2 - 0.03), 1.3, -dep / 2, 0.12, 1.6, dep / 2);
  d.solid(x, z, yaw, gy, -w / 2 + 1.25, 0.6, -dep + 0.95, 0.8, 0.8, 0.7);
  d.solid(x, z, yaw, gy, w / 2 - 0.55, 0.45, -2.9, 0.42, 0.5, 1.6);
  d.solid(x, z, yaw, gy, 0.5, 0.4, -2.1, 0.3, 0.5, 0.3);
}

/**
 * The big red barn: gambrel roof with a hay hood, half-open sliding doors,
 * loft door and hoist, a lean-to down one side. Local frame: origin at the
 * middle of the front wall, front facing +z; the lean-to is on local -x.
 */
function barn(d: Dresser, x: number, z: number, yaw: number): void {
  const gy = d.ground.heightAt(x, z);
  const w = 10;
  const dep = 14;
  const h = 4.4;
  const KX = 3.0;
  const KY = 7.0;
  const RY = 8.5;
  const RED: Col = 0x8a3526;
  const TRIM: Col = 0xd6caae;
  const ROOF: Col = 0x4d4038;
  const top = (u: number): number => {
    const a = Math.abs(u);
    return a >= KX ? h + ((w / 2 - a) / (w / 2 - KX)) * (KY - h) : KY + ((KX - a) / KX) * (RY - KY);
  };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const F = 0.3;
      mbox(m, 0, -0.2, -dep / 2, w + 0.2, 1.0, dep + 0.2, shade(STONE, 0.66));
      // ---- walls
      boardsV(m, -w / 2, w / 2, F, h, RED, 0.25, top);
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      boardsV(m, -w / 2, w / 2, F, h, shade(RED, 0.9), 0.25, top);
      for (const sx of [-1, 1]) m.box((sx * w) / 2, (F + h) / 2, 0.02, 0.2, h - F, 0.1, TRIM, 0);
      m.pop();
      for (const sx of [-1, 1]) {
        m.push().translate((sx * w) / 2, 0, -dep / 2).rotate(0, (sx * Math.PI) / 2, 0);
        boardsV(m, -dep / 2, dep / 2, F, h, shade(RED, 0.93), 0.35);
        for (const u of [-4.4, 0, 4.4]) {
          if (sx < 0 && u < 3) continue; // the lean-to covers these
          windowAt(m, u, 2.7, 0.8, 0.8, TRIM, { u, k: 'win', lit: 0 });
        }
        m.pop();
      }
      for (const sx of [-1, 1]) m.box((sx * w) / 2, (F + h) / 2, 0.02, 0.2, h - F, 0.1, TRIM, 0);
      m.box(0, h + 0.05, 0.03, w, 0.16, 0.06, TRIM, 0);

      // ---- the great doorway: one leaf shut, the other slid back along its rail
      const DW = 3.6;
      const DH = 3.5;
      m.box(0, F + DH / 2, 0.02, DW, DH, 0.05, 0x0e0a08, 0);
      m.box(0, F + DH + 0.1, 0.05, DW + 0.4, 0.2, 0.08, TRIM, 0);
      for (const sx of [-1, 1]) m.box(sx * (DW / 2 + 0.1), F + DH / 2, 0.05, 0.2, DH, 0.08, TRIM, 0);
      m.box(0.9, F + DH + 0.32, 0.16, DW * 2 + 0.2, 0.07, 0.07, IRON, 0.4);
      const leaf = (cx: number, zz: number): void => {
        const lw = DW / 2;
        boardsV(m, cx - lw / 2, cx + lw / 2, F + 0.06, F + DH, shade(RED, 0.84), 0.3, undefined, zz);
        for (const y of [F + 0.14, F + DH - 0.08]) m.box(cx, y, zz + 0.02, lw, 0.16, 0.04, TRIM, 0);
        for (const sx of [-1, 1]) m.box(cx + sx * (lw / 2 - 0.08), F + DH / 2, zz + 0.02, 0.16, DH, 0.04, TRIM, 0);
        for (const sx of [-1, 1]) {
          m.push().translate(cx, F + DH / 2, zz + 0.025).rotate(0, 0, sx * Math.atan2(lw - 0.3, DH - 0.3));
          m.box(0, 0, 0, 0.14, Math.hypot(lw - 0.3, DH - 0.3), 0.03, TRIM, 0);
          m.pop();
        }
        for (const sx of [-0.5, 0.5]) m.box(cx + sx * lw * 0.7, F + DH + 0.2, zz + 0.03, 0.08, 0.3, 0.04, IRON, 0.4);
      };
      leaf(-DW / 4, 0.1);
      leaf(DW / 2 + DW / 4 + 0.1, 0.17);
      // what shows in the gap: bales stacked inside, a lantern burning low
      hayBale(m, 0.7, F, -0.25, 0.1);
      hayBale(m, 1.2, F + 0.46, -0.3, -0.1);
      hayBale(m, 0.6, F + 0.92, -0.32, 0.05);
      m.box(1.5, 2.3, 0.05, 0.12, 0.2, 0.04, FLAME, 0);

      // ---- the loft door, thrown open, and the hoist
      m.box(0, 5.75, 0.02, 1.5, 1.7, 0.05, 0x0e0a08, 0);
      m.box(0, 4.86, 0.08, 1.9, 0.1, 0.2, TRIM, 0);
      for (const sx of [-1, 1]) {
        m.box(sx * 0.82, 5.75, 0.05, 0.12, 1.8, 0.08, TRIM, 0);
        m.push().translate(sx * 0.88, 4.92, 0.08).rotate(0, sx * -0.35, 0);
        m.box(sx * 0.38, 0.84, 0, 0.75, 1.66, 0.05, shade(RED, 0.8), 0);
        m.box(sx * 0.38, 0.84, sx > 0 ? 0.03 : 0.03, 0.75, 0.12, 0.03, TRIM, 0);
        m.pop();
      }
      m.blob(0.1, 5.1, 0.12, 0.62, 0.3, 0.3, 6, 3, vary(HAY, 0.9, 0.2), 0);
      tbox(m, 0, RY - 0.62, 0.95, 0.2, 0.24, 2.5, WOOD.dark);
      m.rod([0, RY - 1.9, 0.05], [0, RY - 0.72, 1.5], 0.06, 0.06, 4, WOOD.dark, 0);
      m.push().translate(0, RY - 0.92, 1.95).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.05, 0.05, 0, 0.16, 0.16, 8, IRON, 0.5);
      m.pop();
      m.rod([0, RY - 1.0, 1.95], [0, 4.62, 1.95], 0.018, 0.018, 4, ROPE, 0);
      hayBale(m, 0, 4.1, 1.95, 0.35);
      for (const sx of [-0.28, 0.28]) m.rod([sx, 4.56, 1.95], [0, 4.86, 1.95], 0.014, 0.014, 3, ROPE, 0);

      // ---- the roof: four planes, the ridge thrown forward into a hood
      const L = 0.06;
      const EX = w / 2 + 0.4;
      const EY = h - 0.52 + L;
      const ZB = -dep - 0.5;
      const ZF = 0.5;
      const ZH = 1.7;
      for (const sx of [-1, 1]) {
        slope(m, [sx * EX, EY, ZB], [sx * EX, EY, ZF], [sx * KX, KY + L, ZB], [sx * KX, KY + L, ZF], 3, 8, ROOF);
        slope(m, [sx * KX, KY + L, ZB], [sx * KX, KY + L, ZF], [0, RY + L, ZB], [0, RY + L, ZH], 3, 8, ROOF);
        m.rod([sx * EX, EY - 0.04, ZF], [sx * KX, KY, ZF], 0.08, 0.08, 4, TRIM, 0);
        m.rod([sx * KX, KY, ZF], [0, RY, ZH], 0.08, 0.08, 4, TRIM, 0);
        m.rod([sx * EX, EY - 0.04, ZB], [sx * KX, KY, ZB], 0.08, 0.08, 4, TRIM, 0);
        m.rod([sx * KX, KY, ZB], [0, RY, ZB], 0.08, 0.08, 4, TRIM, 0);
        m.box(sx * EX, EY - 0.08, (ZB + ZF) / 2, 0.06, 0.14, ZF - ZB, shade(TRIM, 0.9), 0);
      }
      m.box(0, RY + 0.12, (ZB + ZH) / 2, 0.34, 0.12, ZH - ZB, shade(ROOF, 0.7), 0);
      // cupola and weather vane
      const cz = -dep * 0.5;
      m.box(0, RY + 0.55, cz, 1.1, 0.9, 1.1, shade(RED, 0.9), 0);
      for (let i = 0; i < 3; i++) {
        m.box(0, RY + 0.35 + i * 0.22, cz, 1.16, 0.06, 0.8, 0x1a1512, 0);
        m.box(0, RY + 0.35 + i * 0.22, cz, 0.8, 0.06, 1.16, 0x1a1512, 0);
      }
      m.taper(0, RY + 1.4, cz, 1.6, 0.8, 1.6, 0.04, 0.04, ROOF, 0);
      m.rod([0, RY + 1.7, cz], [0, RY + 2.9, cz], 0.02, 0.02, 4, IRON, 0.5);
      m.box(0, RY + 2.3, cz, 0.7, 0.03, 0.03, IRON, 0.5);
      m.box(0, RY + 2.3, cz, 0.03, 0.03, 0.7, IRON, 0.5);
      m.push().translate(0, RY + 2.7, cz).rotate(0, 0.7, 0);
      m.box(0, 0, 0, 1.0, 0.03, 0.03, IRON, 0.5);
      m.taper(0.5, 0, 0, 0.2, 0.2, 0.02, 0.1, 1, 0xb8893a, 0.7);
      m.box(-0.42, 0, 0, 0.26, 0.24, 0.02, 0xb8893a, 0.7);
      m.pop();

      // ---- the lean-to down the east side: a tin roof on posts, stalls under it
      const LZ0 = -3;
      const LW = 3.3;
      const lx = -w / 2 - LW;
      slope(m, [lx - 0.35, 2.4, ZB + 0.2], [lx - 0.35, 2.4, LZ0 + 0.35], [-w / 2, 3.75, ZB + 0.2], [-w / 2, 3.75, LZ0 + 0.35], 2, 7, TIN, 0.45, 0.4);
      const npost = 4;
      for (let i = 0; i < npost; i++) {
        const pz = LZ0 - 0.1 + (i * (-dep - LZ0 + 0.2)) / (npost - 1);
        tbox(m, lx + 0.1, 1.0, pz, 0.18, 3.0, 0.18, vary(WOOD.dark, 0.8, 0.25));
        m.rod([lx + 0.1, 2.52, pz], [-w / 2, 3.6, pz], 0.06, 0.06, 4, shade(WOOD.dark, 0.85), 0);
        if (i < npost - 1) m.rod([lx + 0.1, 1.75, pz], [lx + 0.1, 2.45, pz - 0.7], 0.045, 0.045, 4, WOOD.dark, 0);
      }
      tbox(m, lx + 0.1, 2.46, (LZ0 - dep) / 2, 0.16, 0.16, dep + LZ0 + 0.4, shade(WOOD.dark, 0.9));
      m.push().translate(-w / 2 - LW / 2, 0, -dep + 0.08).rotate(0, Math.PI, 0);
      boardsV(m, -LW / 2, LW / 2, 0, 2.4, shade(RED, 0.8), 0.33, (u) => 2.45 + ((u + LW / 2) / LW) * 1.25);
      m.pop();
      m.push().translate(-w / 2 - LW / 2, 0, -dep + 0.1);
      boardsV(m, -LW / 2, LW / 2, 0, 2.4, shade(RED, 0.5), 0.33, (u) => 2.45 + ((LW / 2 - u) / LW) * 1.25);
      m.pop();
      // a stall rail, bales, sacks, a plough, a wheel against the wall
      m.rod([lx + 0.1, 1.1, -dep + 0.1], [lx + 0.1, 1.1, -dep + 4.6], 0.05, 0.05, 4, WOOD.grey, 0);
      m.rod([lx + 0.1, 0.6, -dep + 0.1], [lx + 0.1, 0.6, -dep + 4.6], 0.05, 0.05, 4, WOOD.grey, 0);
      m.rod([lx + 0.1, 1.1, -dep + 4.6], [-w / 2, 1.1, -dep + 4.6], 0.05, 0.05, 4, WOOD.grey, 0);
      hayHeap(m, -w / 2 - 1.5, 0, -dep + 2.2, 1.2, 1.3);
      for (const [bx, by, bz, a] of [
        [-0.8, 0, -6.0, 0.1],
        [-0.8, 0, -7.1, -0.05],
        [-0.8, 0.46, -6.5, 0.2],
        [-1.9, 0, -6.4, 1.5],
      ] as [number, number, number, number][])
        hayBale(m, -w / 2 + bx, by, bz, Math.PI / 2 + a);
      sack(m, -w / 2 - 0.5, 0, -4.2, 0.3);
      sack(m, -w / 2 - 0.55, 0.3, -4.5, 1.2);
      sack(m, -w / 2 - 1.2, 0, -4.4, -0.5, 0xbfae8a);
      wheel(m, -w / 2 - 0.18, 0.6, -8.6, 0.62, 0.05, 0.2);
      // the plough
      m.push().translate(lx + 1.0, 0, -9.0).rotate(0, 0.25, 0);
      m.rod([0, 0.35, -0.9], [0, 0.5, 0.9], 0.045, 0.045, 4, WOOD.raw, 0);
      for (const sx of [-1, 1]) m.rod([0, 0.4, -0.5], [sx * 0.3, 0.95, -1.5], 0.03, 0.03, 4, WOOD.raw, 0);
      m.taper(0.05, 0.16, 0.1, 0.2, 0.34, 0.6, 0.3, 0.6, IRON, 0.6);
      m.pop();
      // a lantern by the door, a fork and a barrel
      m.box(-2.5, 3.1, 0.2, 0.06, 0.06, 0.4, IRON, 0.3);
      lantern(d, m, -2.5, 2.8, 0.38, true, 11);
      m.rod([2.9, 0, 0.45], [3.1, 1.75, 0.12], 0.025, 0.025, 4, WOOD.tan, 0);
      for (const sx of [-0.07, 0, 0.07]) m.rod([3.1 + sx, 1.75, 0.12], [3.13 + sx * 1.5, 2.1, 0.1], 0.012, 0.012, 3, IRON, 0.5);
      barrel(m, 4.3, 0.55);
      hayBale(m, -3.5, 0, 0.9, 0.1);
      hayBale(m, -3.6, 0, 1.5, -0.1);
      hayBale(m, -3.5, 0.46, 1.2, 0.3);
      hayBale(m, -4.6, 0, 1.1, 1.4);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, RY / 2, -dep / 2, w / 2, RY / 2 + 0.5, dep / 2);
  for (let i = 0; i < 4; i++) {
    const pz = -3.1 + (i * (-dep + 3 + 0.2)) / 3;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = -w / 2 - 3.2;
    d.post(x + lx * c + pz * s, gy, z - lx * s + pz * c, 0.14, 2.6);
  }
  d.solid(x, z, yaw, gy, -w / 2 - 1.65, 1.2, -dep + 0.08, 1.65, 1.4, 0.1);
  d.solid(x, z, yaw, gy, -w / 2 - 0.9, 0.5, -6.5, 0.8, 0.5, 1.0);
  d.solid(x, z, yaw, gy, -3.7, 0.45, 1.2, 1.0, 0.45, 0.6);
}

/** The ranch gate: two tall posts, a cross pole, the name board swinging under it, a skull over all. */
function ranchGate(d: Dresser, x: number, z: number, yaw: number, name: string, sub: string): void {
  const gy = d.ground.heightAt(x, z);
  const HW = 3.4;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (const sx of [-1, 1]) {
        m.rod([sx * HW, -0.8, 0], [sx * HW * 0.99, 5.9, 0], 0.21, 0.15, 6, vary(0x6a5038, 0.85, 0.2), 0);
        m.rod([sx * HW, 3.9, 0], [sx * (HW - 1.25), 5.1, 0], 0.07, 0.07, 4, 0x5a4330, 0);
        // stones heaped at the foot
        m.blob(sx * HW + 0.3, 0.1, 0.25, 0.4, 0.26, 0.34, 5, 2, vary(STONE, 0.7, 0.3), 0);
        m.blob(sx * HW - 0.32, 0.08, -0.2, 0.34, 0.22, 0.3, 5, 2, vary(STONE, 0.7, 0.3), 0);
        m.blob(sx * HW + 0.05, 0.08, -0.4, 0.3, 0.2, 0.3, 5, 2, vary(0x9a6a4a, 0.7, 0.3), 0);
        // rope lashings where the pole sits
        m.cyl(sx * HW * 0.99, 5.0, 5.3, 0, 0.19, 0.18, 6, ROPE, 0);
      }
      m.rod([-HW - 0.9, 5.22, 0], [HW + 0.9, 5.14, 0], 0.15, 0.12, 6, vary(0x6a5038, 0.9, 0.2), 0);
      // the board, on two chains
      for (const sx of [-1, 1]) m.rod([sx * 1.55, 5.1, 0], [sx * 1.55, 4.62, 0], 0.02, 0.02, 4, IRON, 0.5);
      tbox(m, 0, 4.12, 0, 3.7, 1.02, 0.08, shade(WOOD.dark, 0.8));
      d.sign(m, name, 0, 4.12, 0.045, 3.56, 0.89, { bg: '#3a2418', ink: '#f0dca8', border: '#b8893a', sub });
      m.push().rotate(0, Math.PI, 0);
      d.sign(m, name, 0, 4.12, 0.045, 3.56, 0.89, { bg: '#3a2418', ink: '#f0dca8', border: '#b8893a', sub });
      m.pop();
      cowSkull(m, 0, 5.72, 0.16, 1.25);
      m.push().rotate(0, Math.PI, 0);
      cowSkull(m, 0, 5.72, 0.16, 1.25);
      m.pop();
      // a lantern on an iron arm
      m.box(HW - 0.45, 3.3, 0, 0.9, 0.05, 0.05, IRON, 0.4);
      lantern(d, m, HW - 0.85, 3.0, 0, true, 12);
    },
    gy,
  );
  for (const sx of [-1, 1]) d.post(x + sx * HW * Math.cos(yaw), gy - 0.5, z - sx * HW * Math.sin(yaw), 0.24, 4);
}

// ====================================================================== The Lazy K

function buildLazyK(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const RED: Col = 0x7e3226;
  const WHITE: Col = 0xd2c6aa;

  // ------------------------------------------------ the ranch house, facing west over the yard
  const HX = 448;
  const HZ = either(248.75, 252);   // travel
  house(d, HX, HZ, W, {
    w: 8.5,
    dep: 10.5,
    h: 3.3,
    pitch: 0.5,
    style: 'clap',
    wall: WHITE,
    trim: RED,
    roof: SHINGLE,
    door: 0x6a2c22,
    porch: 2.6,
    side: -1,
    sideD: 2,
    steps: [0],
    sideSteps: [-2.6],
    front: [
      { u: 0, k: 'door' },
      { u: -2.7, k: 'win', lit: 2, w: 1.1, boarded: true },
      { u: 2.7, k: 'win', lit: 2, w: 1.1, shut: 0x4f6b54 },
    ],
    left: [
      { u: 2.9, k: 'win', lit: 1, shut: 0x4f6b54 },
      { u: 0, k: 'door', w: 0.95 },
      { u: -3.2, k: 'win', lit: 0, boarded: true },
    ],
    right: [
      { u: -3.4, k: 'win', lit: 2, w: 0.9 },
      { u: 3.4, k: 'win', lit: 0, w: 0.9 },
    ],
    back: [
      { u: -2.2, k: 'win', lit: 1, w: 0.9 },
      { u: 1.8, k: 'door', w: 0.95 },
    ],
  });
  stoneChimney(d, HX + 5.25, HZ + 4.25, S, { shoulder: 2.5, top: 7.1, smoke: true });
  keep.push({ x: HX + 4, z: HZ - 0.6, r: 0, hx: 8, hz: 7.4, yaw: 0 });
  // the porch: Kessler's chair, a barricade of bales, two lanterns
  d.place(HX, HZ, W, (m) => {
    const FL = 0.36;
    lantern(d, m, -1.0, FL + 2.1, 2.3, true, 11);
    lantern(d, m, -5.4, FL + 2.1, -2.2, true, 9);
    // rocking chair
    m.push().translate(2.6, FL, 1.1).rotate(0, 0.35, 0);
    tbox(m, 0, 0.42, 0, 0.5, 0.05, 0.46, WOOD.raw);
    tbox(m, 0, 0.8, -0.22, 0.5, 0.7, 0.05, WOOD.raw);
    for (const sx of [-0.24, 0.24]) {
      tbox(m, sx, 0.24, 0, 0.05, 0.44, 0.05, WOOD.dark);
      tbox(m, sx, 0.04, 0, 0.05, 0.05, 0.8, WOOD.dark);
      tbox(m, sx, 0.62, 0.02, 0.05, 0.05, 0.5, WOOD.dark);
    }
    m.pop();
    // the siege: bales stacked behind the rail, a table tipped on its side
    hayBale(m, -2.6, FL, 2.05, 0.05);
    hayBale(m, -1.6, FL, 2.1, -0.04);
    hayBale(m, -2.1, FL + 0.46, 2.08, 0.1);
    m.push().translate(1.6, FL, 2.05).rotate(0, 0.08, 0);
    tbox(m, 0, 0.5, 0, 1.5, 1.0, 0.07, vary(WOOD.raw, 0.8, 0.2));
    for (const sx of [-0.65, 0.65]) tbox(m, sx, 0.5, -0.36, 0.07, 0.07, 0.7, WOOD.dark);
    m.pop();
    crate(m, 3.4, 1.9, FL, 0.6, 0.3);
    barrel(m, -3.7, 0.5, FL);
    // a box of shells and a scattergun leaning by the door
    m.box(-0.9, FL + 0.08, 0.3, 0.3, 0.16, 0.2, 0x7a2e22, 0);
    m.rod([0.85, FL, 0.2], [0.8, FL + 1.15, 0.08], 0.025, 0.02, 4, 0x2a2420, 0.5);
    m.box(0.845, FL + 0.2, 0.19, 0.05, 0.4, 0.09, WOOD.raw, 0.2);
    // north porch: a bench, boots, a wash stand
    m.push().translate(-4.9, FL, -6.0).rotate(0, W, 0);
    tbox(m, 0, 0.44, 0, 1.6, 0.07, 0.4, WOOD.raw);
    for (const sx of [-0.7, 0.7]) tbox(m, sx, 0.22, 0, 0.08, 0.44, 0.36, WOOD.dark);
    m.pop();
    tbox(m, -4.75, FL + 0.4, -8.6, 0.5, 0.8, 0.5, vary(WOOD.grey, 0.8, 0.2));
    m.cyl(-4.75, FL + 0.8, FL + 0.92, -8.6, 0.2, 0.26, 8, 0xc8c8c0, 0.6);
  });

  // ------------------------------------------------ the bunkhouse on the north rim (empty now: dark windows)
  const BX = 445;
  const BZ = 231;
  house(d, BX, BZ, S, {
    w: 9,
    dep: 6.4,
    h: 2.9,
    pitch: 0.42,
    style: 'board',
    wall: WOOD.raw,
    trim: WOOD.dark,
    roof: TIN,
    roofGloss: 0.45,
    roofRust: 0.3,
    porch: 1.8,
    porchH: 2.15,
    rail: false,
    steps: [0],
    front: [
      { u: 0, k: 'door' },
      { u: -2.8, k: 'win', lit: 0 },
      { u: 2.8, k: 'win', lit: 0 },
    ],
    left: [{ u: 0, k: 'win', lit: 0, w: 0.8 }],
    right: [{ u: 0, k: 'win', lit: 0, w: 0.8 }],
    back: [
      { u: -2.5, k: 'win', lit: 0, w: 0.8 },
      { u: 2.5, k: 'win', lit: 0, w: 0.8 },
    ],
  });
  keep.push({ x: BX, z: BZ - 2.4, r: 0, hx: 5.6, hz: 5.4, yaw: 0 });
  d.place(BX, BZ, S, (m) => {
    const FL = 0.36;
    // a stove pipe through the tin
    m.cyl(2.6, 3.4, 5.0, -4.2, 0.11, 0.11, 6, IRON, 0.4);
    m.cyl(2.6, 5.0, 5.14, -4.2, 0.2, 0.09, 6, IRON, 0.4);
    // the chuck bell: an iron triangle on the porch beam
    const ty = FL + 1.95;
    m.rod([-1.4, ty + 0.25, 1.62], [-1.4, ty + 0.05, 1.62], 0.012, 0.012, 3, IRON, 0.3);
    m.rod([-1.4, ty + 0.05, 1.62], [-1.62, ty - 0.33, 1.62], 0.022, 0.022, 4, IRON, 0.7);
    m.rod([-1.62, ty - 0.33, 1.62], [-1.18, ty - 0.33, 1.62], 0.022, 0.022, 4, IRON, 0.7);
    m.rod([-1.18, ty - 0.33, 1.62], [-1.36, ty - 0.02, 1.62], 0.022, 0.022, 4, IRON, 0.7);
    lantern(d, m, 1.4, FL + 1.95, 1.6, false);
    // a long bench, a wash stand, bedrolls nobody came back for
    tbox(m, -2.9, FL + 0.44, 0.4, 2.2, 0.07, 0.4, WOOD.grey);
    for (const sx of [-3.8, -2.0]) tbox(m, sx, FL + 0.22, 0.4, 0.08, 0.44, 0.36, WOOD.dark);
    for (const [bx, col] of [
      [-3.4, 0x7a3a2c],
      [-2.6, 0x4f6478],
    ] as [number, number][]) {
      m.push().translate(bx, FL + 0.6, 0.4).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.28, 0.28, 0, 0.13, 0.13, 7, col, 0);
      m.pop();
    }
    tbox(m, 3.3, FL + 0.4, 0.4, 0.6, 0.8, 0.5, vary(WOOD.grey, 0.8, 0.2));
    m.cyl(3.3, FL + 0.8, FL + 0.92, 0.4, 0.2, 0.27, 8, 0xc8c8c0, 0.6);
    barrel(m, 4.0, 1.2, FL);
    // boots by the door, a hat on a peg
    for (const sx of [0.8, 1.02]) m.box(sx, FL + 0.16, 0.25, 0.12, 0.32, 0.26, 0x2c201a, 0.2);
    m.cyl(-0.95, FL + 1.75, FL + 1.8, 0.12, 0.2, 0.2, 8, 0x8a7a5a, 0);
    m.cyl(-0.95, FL + 1.8, FL + 1.93, 0.12, 0.11, 0.09, 8, 0x8a7a5a, 0);
  });

  // ------------------------------------------------ smithy, windmill and stock tank along the north rim
  smithy(d, 455.3, 229, S, true);
  keep.push({ x: 455.3, z: 226.6, r: 0, hx: 4.4, hz: 4.2, yaw: 0 });
  ranchWindmill(d, 462.5, 223.5, 2.2, 10.5);
  keep.push({ x: 463.5, z: 223, r: 5 });
  d.place(465.7, 222.2, 0.3, (m) => {
    stockTank(m, 1.5, 0.8);
    // the pipe from the pump, propped on a crotch
    m.rod([-3.0, 0.75, 1.2], [-1.1, 0.98, 0.45], 0.05, 0.05, 5, IRON, 0.5);
    m.rod([-1.9, -0.1, 0.78], [-1.9, 0.85, 0.78], 0.04, 0.04, 4, WOOD.grey, 0);
  });
  d.post(465.7, g.heightAt(465.7, 222.2), 222.2, 1.55, 0.8);

  // ------------------------------------------------ the cattle pen on the rim, gate standing open
  const pen = posts(
    [
      [433.1, 236],
      [424.5, 236],
      [424.5, 230.5],
      [436.6, 230.5],
      [436.6, 236],
    ],
    2.45,
  );
  poleFence(d, pen, { rails: [0.4, 0.8, 1.2, 1.55], postH: 1.8 });
  keep.push({ x: 430.55, z: 233.25, r: 0, hx: 6.4, hz: 3.1, yaw: 0 });
  d.place(436.6, 236, 2.2, (m) => gateLeaf(m, 2.9));
  d.place(431, 231.5, 0, (m) => trough(m, 0, 0, 0));
  d.solid(431, 231.5, 0, g.heightAt(431, 231.5), 0, 0.3, 0, 1.1, 0.4, 0.38);
  d.place(427.6, 233.4, 0.08, (m) => feedRack(m, 2.6));
  d.solid(427.6, 233.4, 0.08, g.heightAt(427.6, 233.4), 0, 0.7, 0, 1.3, 0.8, 0.6);
  d.place(434.8, 232.2, 0, (m) => {
    saltLick(m, 0, 0);
    // trodden straw and dung
    for (const [dx, dz, r] of [
      [-2.6, 1.6, 1.3],
      [-7.5, -0.2, 1.0],
      [-4.6, 2.4, 0.8],
      [-10.6, 2.2, 1.1],
    ] as [number, number, number][])
      m.blob(dx, 0.01, dz, r, 0.05, r * 0.8, 7, 2, vary(HAY, 0.7, 0.2), 0);
    for (const [dx, dz] of [
      [-3.4, 0.2],
      [-8.6, 1.8],
      [-1.2, 2.6],
    ] as [number, number][])
      m.blob(dx, 0.04, dz, 0.22, 0.09, 0.2, 5, 2, 0x3a2c20, 0);
  });
  // branding irons on the rail, a cold fire ring outside the gate
  d.place(436.85, 233.2, 0, (m) => {
    for (let i = 0; i < 3; i++) {
      m.rod([0.3, 0, -0.5 + i * 0.3], [0.05, 1.6, -0.45 + i * 0.3], 0.016, 0.016, 4, IRON, 0.5);
      m.box(0.32, 0.06, -0.5 + i * 0.3, 0.14, 0.12, 0.03, IRON, 0.5);
    }
    ropeCoil(m, 0.1, 1.45, 1.6, 0.26);
  });

  // ------------------------------------------------ the round breaking corral behind the house
  const CX = 468;
  const CZ = either(248.5, 252.2);   // travel
  const CR = 5.5;
  const ring: [number, number][] = [];
  for (let i = 0; i < 12; i++) {
    const a = Math.PI + ((i + 0.5) / 12) * Math.PI * 2;
    ring.push([CX + Math.cos(a) * CR, CZ + Math.sin(a) * CR]);
  }
  poleFence(d, ring, { rails: [0.4, 0.8, 1.2, 1.62], postH: 1.95, col: 0x7c6a56, r: 0.058 });
  keep.push({ x: CX, z: CZ, r: CR + 1 });
  d.place(CX, CZ, 0, (m) => {
    // the snubbing post, rope-burned, a lariat dropped at its foot
    m.cyl(0, -0.5, 1.9, 0, 0.17, 0.14, 7, vary(0x6a5038, 0.8, 0.2), 0);
    m.cyl(0, 1.0, 1.25, 0, 0.165, 0.16, 7, shade(0x6a5038, 0.6), 0);
    ropeCoil(m, 0.7, 0.04, 0.5, 0.34, true);
    // hoof-churned ground
    m.blob(0.4, -0.02, -0.3, 3.6, 0.07, 3.3, 9, 2, shade(DIRT, 0.92), 0);
  });
  d.post(CX, g.heightAt(CX, CZ), CZ, 0.2, 1.9);
  d.place(ring[11]![0], ring[11]![1], -1.77, (m) => gateLeaf(m, 2.75, 0x7c6a56));
  // saddles and blankets thrown over the top rail, a bridle on a post
  const onRail = (span: number, t: number, fn: (m: MeshBuilder) => void): void => {
    const a = ring[span]!;
    const b = ring[span + 1]!;
    const px = a[0] + (b[0] - a[0]) * t;
    const pz = a[1] + (b[1] - a[1]) * t;
    d.place(px, pz, Math.atan2(b[0] - a[0], b[1] - a[1]), fn);
  };
  onRail(0, 0.5, (m) => saddle(m, 0, 1.62, 0, 0, 0x8c3a2a));
  onRail(1, 0.3, (m) => saddle(m, 0, 1.62, 0, Math.PI, 0x4f6478));
  onRail(1, 0.75, (m) => {
    m.taper(0, 1.42, 0, 0.5, 0.5, 0.8, 0.2, 1, 0xb8893a, 0);
    m.box(0, 1.5, 0.2, 0.3, 0.36, 0.1, 0x7a2e22, 0);
    m.box(0, 1.5, -0.2, 0.3, 0.36, 0.1, 0x7a2e22, 0);
  });
  onRail(10, 0.5, (m) => saddle(m, 0, 1.62, 0, 0, 0x4f6b54));
  d.place(ring[1]![0], ring[1]![1], 0, (m) => {
    ropeCoil(m, -0.12, 1.5, -0.1, 0.24);
    m.rod([0.1, 1.9, 0.05], [0.16, 1.2, 0.12], 0.014, 0.014, 3, LEATHER, 0.2);
    m.rod([0.1, 1.9, -0.05], [0.2, 1.25, -0.1], 0.014, 0.014, 3, LEATHER, 0.2);
  });
  d.place(461.2, 254.6, 0.5, (m) => trough(m, 0, 0, 0));
  d.solid(461.2, 254.6, 0.5, g.heightAt(461.2, 254.6), 0, 0.3, 0, 1.1, 0.4, 0.38);

  // ------------------------------------------------ the barn, south across the yard
  barn(d, 422.5, 268, N);
  keep.push({ x: 424, z: 275, r: 0, hx: 8.4, hz: 9, yaw: 0 });

  // ------------------------------------------------ the well in the yard
  d.place(432.5, 255.9, 0.5, (m) => {
    well(m, 0, 0);
    trough(m, -2.3, 0.4, 1.3);
    m.cyl(1.5, 0, 0.34, 0.6, 0.17, 0.2, 7, WOOD.raw, 0);
    m.cyl(1.5, 0.3, 0.31, 0.6, 0.17, 0.17, 7, 0x3c5a66, 0.9);
  });
  d.solid(432.5, 255.9, 0.5, g.heightAt(432.5, 255.9), 0, 0.5, 0, 1.15, 0.7, 1.15);
  d.solid(432.5, 255.9, 0.5, g.heightAt(432.5, 255.9), -2.3, 0.3, 0.4, 0.4, 0.4, 1.1);
  keep.push({ x: 432, z: 256.2, r: 3.6 });

  // ------------------------------------------------ south of the house: woodpile, block and axe, the hay wagon
  const PZ = either(253.45, 256.7);   // travel
  d.place(450.3, PZ, N, (m) => woodpile(m, 3.0, 4));
  d.solid(450.3, PZ, N, g.heightAt(450.3, PZ), 0, 0.5, 0, 1.6, 0.6, 0.35);
  d.place(448.8, 255.3, 0, (m) => choppingBlock(m, 0, 0));
  d.post(448.8, g.heightAt(448.8, 255.3), 255.3, 0.32, 0.5);
  d.place(444.3, 257.5, Math.PI + 0.25, (m) => hayWagon(m));
  d.solid(444.3, 257.5, Math.PI + 0.25, g.heightAt(444.3, 257.5), 0, 1.0, 0, 1.0, 1.1, 1.85);
  d.place(446.6, 258.8, 0.4, (m) => {
    hayBale(m, 0, 0, 0, 0);
    hayBale(m, 0.2, 0, 0.62, 0.15);
    hayBale(m, 0.1, 0.46, 0.3, 1.5);
  });
  d.solid(446.6, 258.8, 0.4, g.heightAt(446.6, 258.8), 0.1, 0.45, 0.3, 0.6, 0.5, 0.6);
  keep.push({ x: 445.5, z: 256.5, r: 5.5 });

  // ------------------------------------------------ the west feed ground: haystack, racks, salt
  const YZ = either(238, 235.8);   // travel
  d.place(420.5, YZ, 0.4, (m) => {
    hayStack(m, 2.25, 3.2);
    m.blob(-1.7, 0.2, 1.6, 1.0, 0.36, 0.8, 6, 2, shade(HAY, 0.74), 0);
    m.blob(1.2, 0.12, -2.0, 0.8, 0.26, 0.6, 6, 2, shade(HAY, 0.7), 0);
    // a tarp roped over the crown, stones on the ropes
    m.grid(
      [
        [{ p: [-1.0, 2.55, -1.0], col: shade(CANVAS, 0.7) }, { p: [0.1, 3.2, -1.0], col: shade(CANVAS, 0.85) }, { p: [1.2, 2.55, -0.9], col: shade(CANVAS, 0.75) }],
        [{ p: [-1.3, 2.65, 0.1], col: shade(CANVAS, 0.8) }, { p: [0.1, 3.3, 0.1], col: shade(CANVAS, 0.95) }, { p: [1.5, 2.65, 0.1], col: shade(CANVAS, 0.8) }],
        [{ p: [-1.0, 2.5, 1.1], col: shade(CANVAS, 0.7) }, { p: [0.1, 3.16, 1.2], col: shade(CANVAS, 0.85) }, { p: [1.2, 2.5, 1.1], col: shade(CANVAS, 0.75) }],
      ],
      false,
      true,
    );
    for (const sz of [-1, 1]) {
      m.rod([-1.1, 2.55, sz * 0.7], [-2.5, 0.2, sz * 0.9], 0.016, 0.016, 3, ROPE, 0);
      m.rod([1.3, 2.55, sz * 0.7], [2.6, 0.2, sz * 0.9], 0.016, 0.016, 3, ROPE, 0);
      m.blob(-2.5, 0.1, sz * 0.9, 0.22, 0.16, 0.2, 5, 2, vary(STONE, 0.7, 0.3), 0);
      m.blob(2.6, 0.1, sz * 0.9, 0.22, 0.16, 0.2, 5, 2, vary(STONE, 0.7, 0.3), 0);
    }
    // a ladder against it
    for (const sx of [-0.25, 0.25]) m.rod([1.9 + sx * 0.2, 0, 2.3 + sx], [0.9 + sx * 0.2, 2.9, 1.0 + sx], 0.035, 0.035, 4, WOOD.grey, 0);
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      m.rod([1.85 - t, t * 2.9, 2.05 - t * 1.3], [1.95 - t, t * 2.9, 2.55 - t * 1.3], 0.022, 0.022, 3, WOOD.tan, 0);
    }
  });
  d.post(420.5, g.heightAt(420.5, YZ), YZ, 2.0, 2.6);
  keep.push({ x: 420.5, z: 238.5, r: 4.2 });
  d.place(424.6, 240.6, 0.35, (m) => feedRack(m, 2.8));
  d.solid(424.6, 240.6, 0.35, g.heightAt(424.6, 240.6), 0, 0.7, 0, 1.4, 0.8, 0.6);
  d.place(416.6, 243, -0.5, (m) => feedRack(m, 2.4));
  d.solid(416.6, 243, -0.5, g.heightAt(416.6, 243), 0, 0.7, 0, 1.2, 0.8, 0.6);
  d.place(421.6, 242.6, 0, (m) => saltLick(m, 0, 0));
  d.place(419.2, 243.4, 0.4, (m) => trough(m, 0, 0, 0));
  d.solid(419.2, 243.4, 0.4, g.heightAt(419.2, 243.4), 0, 0.3, 0, 1.1, 0.4, 0.38);
  d.place(414.6, 239.6, 0, (m) => saltLick(m, 0, 0));

  // ------------------------------------------------ the gate on the trail from the east
  ranchGate(d, 482, 246.7, E, 'Lazy K', 'W. Kessler & Daughter');
  poleFence(d, posts([[482, 243.3], [482.3, 240.4]], 2.9), { rails: [0.5, 1.0], postH: 1.35 });
  poleFence(d, posts([[482, 250.1], [481.8, 255.4], [481, 262.5]], 2.6), { rails: [0.5, 1.0], postH: 1.35 });
  // the last panel down, a rail on the ground
  world(d, 481, 263, (m) => {
    const y = g.heightAt(480.8, 264.5);
    m.rod([481, y + 0.9, 262.6], [480.4, y + 0.08, 265.2], 0.045, 0.04, 4, WOOD.grey, 0);
    m.rod([481.3, y + 0.06, 263.4], [480.9, y + 0.06, 266.0], 0.045, 0.04, 4, shade(WOOD.grey, 0.85), 0);
  });
  keep.push({ x: 484, z: 247.2, r: 0, hx: 8, hz: 3.4, yaw: 0 });
  // the yard itself stays trodden bare
  keep.push({ x: 437, z: 244, r: 8 });
}

// ====================================================================== The Rim Race

const FLAGS: Col[] = [0xb53a2a, 0xe2d4b0, 0x3f5f86, 0xd09a3a];

/** A rope from a to b with a belly in it, hung with pennants. */
function bunting(m: MeshBuilder, a: V3, b: V3, sag: number, n: number, size = 0.42): void {
  let prev = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
    m.rod(prev, p, 0.014, 0.014, 3, ROPE, 0);
    const mid = lerp3(prev, p, 0.5);
    const hw = Math.hypot(p[0] - prev[0], p[2] - prev[2]) * 0.36;
    const dx = (p[0] - prev[0]) / (hw / 0.36);
    const dz = (p[2] - prev[2]) / (hw / 0.36);
    const drift = (rg.next() - 0.5) * 0.16;
    m.poly(
      [
        [mid[0] - dx * hw, mid[1] - 0.01, mid[2] - dz * hw],
        [mid[0] + dx * hw, mid[1] - 0.01, mid[2] + dz * hw],
        [mid[0] - dz * drift, mid[1] - size, mid[2] + dx * drift],
      ],
      vary(FLAGS[i % FLAGS.length]!, 0.9, 0.2),
      0,
      0,
      true,
    );
    prev = p;
  }
}

/** A tall pole flying a long pennant, for marking the course. */
function pennantPole(m: MeshBuilder, h: number, col: Col, lean = 0): void {
  m.push().rotate(lean, 0, lean * 0.6);
  m.rod([0, -0.5, 0], [0, h, 0], 0.06, 0.035, 5, vary(WOOD.grey, 0.8, 0.2), 0);
  m.poly(
    [
      [0, h - 0.06, 0],
      [0, h - 0.62, 0],
      [1.5, h - 0.5, 0.18],
    ],
    col,
    0,
    0,
    true,
  );
  m.poly(
    [
      [0, h - 0.7, 0],
      [0, h - 0.98, 0],
      [0.8, h - 0.9, 0.1],
    ],
    0xe2d4b0,
    0,
    0,
    true,
  );
  m.pop();
}

/** A barrel hooped in race colours. */
function markerBarrel(m: MeshBuilder, x: number, z: number): void {
  barrel(m, x, z, 0, 0xcfc4ae);
  m.cyl(x, 0.36, 0.56, z, 0.385, 0.385, 8, 0xb53a2a, 0);
}

/** A turn marker out on the course: a pennant pole, a hooped barrel, a few stones. */
function turnMarker(d: Dresser, x: number, z: number, yaw: number, col: Col): void {
  d.place(x, z, yaw, (m) => {
    pennantPole(m, 4.6, col, 0.03);
    markerBarrel(m, 0.75, 0.2);
    m.blob(-0.4, 0.08, 0.3, 0.3, 0.2, 0.26, 5, 2, vary(STONE, 0.7, 0.3), 0);
    m.blob(-0.2, 0.06, -0.4, 0.24, 0.16, 0.22, 5, 2, vary(0x9a6a4a, 0.7, 0.3), 0);
  });
  d.post(x + 0.75 * Math.cos(yaw) + 0.2 * Math.sin(yaw), d.ground.heightAt(x, z), z - 0.75 * Math.sin(yaw) + 0.2 * Math.cos(yaw), 0.4, 0.9);
  d.post(x, d.ground.heightAt(x, z), z, 0.09, 3);
}

function buildRimRace(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const SX = 413;
  const SZ = 262;
  // the arch stands square to the home straight and the first leg alike
  const AY = -0.558;
  const ax = Math.cos(AY);
  const az = -Math.sin(AY);
  const HALF = 5;
  const g0 = g.heightAt(SX, SZ);
  const pole = [-1, 1].map((sx) => {
    const px = SX + sx * HALF * ax;
    const pz = SZ + sx * HALF * az;
    return { sx, px, pz, dy: g.heightAt(px, pz) - g0 };
  });
  const PH = 6.6;
  d.place(
    SX,
    SZ,
    AY,
    (m) => {
      for (const p of pole) {
        const x = p.sx * HALF;
        m.rod([x, p.dy - 0.8, 0], [x, p.dy + PH, 0], 0.17, 0.1, 6, vary(0x6a5038, 0.85, 0.2), 0);
        // painted bands, a brace, stones at the foot
        for (let k = 0; k < 3; k++) m.cyl(x, p.dy + 0.5 + k * 0.7, p.dy + 0.85 + k * 0.7, 0, 0.165 - k * 0.006, 0.16 - k * 0.006, 6, k % 2 ? 0xe2d4b0 : 0xb53a2a, 0);
        m.rod([x, p.dy + 1.6, 0], [x + p.sx * 1.5, p.dy - 0.2, 0], 0.05, 0.05, 4, WOOD.grey, 0);
        m.blob(x + 0.2, p.dy + 0.08, 0.3, 0.3, 0.2, 0.26, 5, 2, vary(STONE, 0.7, 0.3), 0);
        m.blob(x - 0.25, p.dy + 0.06, -0.25, 0.26, 0.16, 0.24, 5, 2, vary(0x9a6a4a, 0.7, 0.3), 0);
        // a pennant at each masthead
        m.poly(
          [
            [x, p.dy + PH - 0.05, 0],
            [x, p.dy + PH - 0.6, 0],
            [x + 0.3, p.dy + PH - 0.4, 1.3],
          ],
          0xb53a2a,
          0,
          0,
          true,
        );
      }
      const a: V3 = [-HALF, pole[0]!.dy + PH - 0.3, 0];
      const b: V3 = [HALF, pole[1]!.dy + PH - 0.3, 0];
      bunting(m, a, b, 0.55, 18, 0.5);
      bunting(m, [a[0], a[1] - 1.5, 0], [b[0], b[1] - 1.5, 0], 0.5, 6, 0.4);
      // the banner, laced to a pole slung under the rope
      const by = (a[1] + b[1]) / 2 - 1.25;
      m.rod([-2.6, by + 0.62, 0], [2.6, by + 0.62, 0], 0.04, 0.04, 4, WOOD.tan, 0);
      for (const sx of [-1, 1]) {
        m.rod([sx * 2.5, by + 0.62, 0], [sx * 3.6, lerp3(a, b, 0.5 + sx * 0.36)[1] - 0.42, 0], 0.012, 0.012, 3, ROPE, 0);
        m.rod([sx * 2.5, by - 0.6, 0], [sx * HALF, (sx < 0 ? a[1] : b[1]) - 2.6, 0], 0.012, 0.012, 3, ROPE, 0);
      }
      m.box(0, by, 0, 5.0, 1.2, 0.03, 0xd8caa6, 0);
      d.sign(m, 'Rim Race', 0, by, 0.02, 4.9, 1.2, { bg: '#e6d8b4', ink: '#8a1e16', border: '#8a1e16', sub: 'Round the rim and home' });
      m.push().rotate(0, Math.PI, 0);
      d.sign(m, 'Rim Race', 0, by, 0.02, 4.9, 1.2, { bg: '#e6d8b4', ink: '#8a1e16', border: '#8a1e16', sub: 'Round the rim and home' });
      m.pop();
      // the line, limed across the dirt
      const n = 12;
      for (let i = 0; i < n; i++) {
        const x0 = -HALF + 0.5 + ((2 * HALF - 1) * i) / n;
        const x1 = -HALF + 0.5 + ((2 * HALF - 1) * (i + 1)) / n;
        const y0 = g.heightAt(SX + x0 * ax, SZ + x0 * az) - g0 + 0.035;
        const y1 = g.heightAt(SX + x1 * ax, SZ + x1 * az) - g0 + 0.035;
        const c = shade(0xe6dcc4, 0.8 + rg.next() * 0.25);
        const hw = 0.1 + rg.next() * 0.06;
        m.poly(
          [
            [x0, y0, hw],
            [x1, y1, hw],
            [x1, y1, -hw],
            [x0, y0, -hw],
          ],
          c,
          0,
        );
      }
    },
    g0,
  );
  for (const p of pole) d.post(p.px, g.heightAt(p.px, p.pz) - 0.5, p.pz, 0.2, 4);

  // ------------------------------------------------ the judge's stand, west of the home straight
  const JX = 405.8;
  const JZ = 267;
  const jy = g.heightAt(JX, JZ);
  const DECK = 1.34;
  d.place(
    JX,
    JZ,
    E,
    (m) => {
      const HW = 1.2;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          tbox(m, sx * (HW - 0.08), DECK / 2 - 0.3, sz * (HW - 0.08), 0.16, DECK + 0.6, 0.16, vary(WOOD.dark, 0.85, 0.2));
          m.rod([sx * (HW - 0.08), DECK, sz * (HW - 0.08)], [sx * (HW - 0.08), DECK + 2.3, sz * (HW - 0.08)], 0.045, 0.04, 4, WOOD.grey, 0);
        }
        m.rod([sx * (HW - 0.08), 0.1, -HW + 0.1], [sx * (HW - 0.08), DECK - 0.2, HW - 0.1], 0.04, 0.04, 4, WOOD.grey, 0);
        m.rod([sx * (HW - 0.08), DECK - 0.2, -HW + 0.1], [sx * (HW - 0.08), 0.1, HW - 0.1], 0.04, 0.04, 4, WOOD.grey, 0);
      }
      for (let i = 0; i < 6; i++) tbox(m, -HW + 0.2 + i * 0.4, DECK - 0.05, 0, 0.38, 0.1, 2 * HW, vary(WOOD.raw, 0.75, 0.3));
      // rails: front (toward the track) and both sides; the back is open to the steps
      for (const y of [0.5, 0.95]) {
        tbox(m, 0, DECK + y, HW - 0.08, 2 * HW, 0.07, 0.07, WOOD.grey);
        tbox(m, HW - 0.08, DECK + y, 0, 0.07, 0.07, 2 * HW, WOOD.grey);
        tbox(m, -HW + 0.08, DECK + y, 0.5, 0.07, 0.07, HW + 0.2, WOOD.grey);
      }
      // bunting along the front rail
      bunting(m, [-HW, DECK + 0.95, HW], [HW, DECK + 0.95, HW], 0.12, 6, 0.3);
      // a striped awning
      const rows: { p: V3; col: Col }[][] = [];
      for (let k = 0; k <= 6; k++) {
        const x = -HW - 0.25 + (k * (2 * HW + 0.5)) / 6;
        const c = k % 2 ? 0xb53a2a : 0xe2d4b0;
        rows.push([
          { p: [x, DECK + 2.2, HW + 0.45], col: shade(c, 0.8) },
          { p: [x, DECK + 2.5 - Math.abs(k - 3) * 0.02, 0], col: c },
          { p: [x, DECK + 2.28, -HW - 0.3], col: shade(c, 0.86) },
        ]);
      }
      m.grid(rows, false, true);
      // the bell, the chair, the speaking trumpet
      m.box(HW - 0.08, DECK + 1.75, HW - 0.3, 0.05, 0.05, 0.5, IRON, 0.4);
      m.cyl(HW - 0.08, DECK + 1.42, DECK + 1.7, HW - 0.5, 0.14, 0.05, 7, 0xc9973a, 0.8);
      tbox(m, -0.3, DECK + 0.42, -0.3, 0.44, 0.05, 0.44, WOOD.raw);
      tbox(m, -0.3, DECK + 0.72, -0.5, 0.44, 0.6, 0.05, WOOD.raw);
      for (const sx of [-0.2, 0.2]) for (const sz of [-0.2, 0.2]) tbox(m, -0.3 + sx, DECK + 0.2, -0.3 + sz, 0.05, 0.42, 0.05, WOOD.dark);
      m.push().translate(0.5, DECK + 1.0, HW - 0.1).rotate(0.5, 0.3, 0);
      m.cyl(0, 0, 0.5, 0, 0.03, 0.13, 7, 0xc9973a, 0.7);
      m.pop();
      // the flag staff
      m.rod([-HW + 0.08, DECK, -HW + 0.08], [-HW + 0.08, DECK + 4.6, -HW + 0.08], 0.05, 0.03, 5, WOOD.grey, 0);
      m.grid(
        [
          [{ p: [-HW + 0.08, DECK + 4.5, -HW + 0.08], col: 0xb53a2a }, { p: [-HW + 0.3, DECK + 4.42, -HW + 0.9], col: 0xb53a2a }, { p: [-HW + 0.1, DECK + 4.5, -HW + 1.7], col: shade(0xb53a2a, 0.85) }],
          [{ p: [-HW + 0.08, DECK + 3.6, -HW + 0.08], col: 0xe2d4b0 }, { p: [-HW + 0.3, DECK + 3.52, -HW + 0.9], col: 0xe2d4b0 }, { p: [-HW + 0.1, DECK + 3.62, -HW + 1.7], col: shade(0xe2d4b0, 0.85) }],
        ],
        false,
        true,
      );
      lantern(d, m, 0.4, DECK + 2.1, HW + 0.2, true, 11);
    },
    jy,
  );
  d.solid(JX, JZ, E, jy, 0, DECK / 2 - 0.3, 0, 1.2, DECK / 2 + 0.3, 1.2);
  d.solid(JX, JZ, E, jy, 0, DECK + 0.5, 1.12, 1.2, 0.5, 0.06);
  d.solid(JX, JZ, E, jy, 1.12, DECK + 0.5, 0, 0.06, 0.5, 1.2);
  d.solid(JX, JZ, E, jy, -1.12, DECK + 0.5, 0.5, 0.06, 0.5, 0.7);
  stairs(d, JX - 1.2, JZ + 0.55, W, jy + DECK, 1.1);
  keep.push({ x: JX - 0.5, z: JZ, r: 3.6 });

  // ------------------------------------------------ the chalk board of best times, June's corner
  const CBX = 410.7;
  const CBZ = 257.2;
  d.place(CBX, CBZ, 0.35, (m) => {
    for (const sx of [-1, 1]) tbox(m, sx * 1.15, 1.3, 0, 0.12, 3.0, 0.12, vary(WOOD.dark, 0.85, 0.2));
    m.box(0, 1.45, 0, 2.2, 1.5, 0.06, 0x22231f, 0);
    tbox(m, 0, 2.24, 0, 2.5, 0.1, 0.12, WOOD.raw);
    tbox(m, 0, 0.66, 0.04, 2.3, 0.07, 0.16, WOOD.raw);
    m.taper(0, 2.92, 0, 2.7, 0.24, 0.5, 0.92, 0.2, SHINGLE, 0);
    // (a plank behind the heading: with open air behind it, the lettering read back to front from the yard)
    m.box(0, 2.52, 0.03, 2.24, 0.5, 0.05, 0x3a2418, 0);
    d.sign(m, 'Best Times', 0, 2.52, 0.07, 2.2, 0.46, { bg: '#3a2418', ink: '#f0dca8', border: '#b8893a' });
    // chalked names and times: rows of scrawl, some rubbed out
    for (let r = 0; r < 6; r++) {
      const y = 2.02 - r * 0.22;
      const wname = 0.5 + rg.next() * 0.5;
      m.box(-0.95 + wname / 2, y, 0.035, wname, 0.05, 0.01, shade(0xe6e2d6, 0.75 + rg.next() * 0.3), 0);
      m.box(0.72, y, 0.035, 0.36, 0.05, 0.01, shade(0xe6e2d6, r === 0 ? 1.15 : 0.8), 0);
      m.box(-1.02, y, 0.035, 0.05, 0.09, 0.01, 0xe6e2d6, 0);
    }
    m.box(0, 1.88, 0.036, 2.0, 0.012, 0.01, 0xe6e2d6, 0);
    m.box(0.6, 0.72, 0.1, 0.1, 0.04, 0.04, 0xf2efe6, 0); // chalk on the ledge
    lantern(d, m, 1.45, 2.5, 0.1, true, 10);
    m.box(1.3, 2.75, 0.1, 0.4, 0.05, 0.05, IRON, 0.4);
    // the stakes: a keg for a table, a bottle and tin cups
    barrel(m, -2.1, 0.6);
    m.cyl(-2.1, 0.92, 1.18, 0.55, 0.045, 0.04, 6, 0x3f6a4a, 0.8);
    m.cyl(-2.1, 1.18, 1.3, 0.55, 0.018, 0.018, 5, 0x3f6a4a, 0.8);
    for (const [cx, cz] of [
      [-2.28, 0.72],
      [-1.95, 0.75],
    ] as [number, number][])
      m.cyl(cx, 0.92, 1.0, cz, 0.04, 0.045, 6, 0xb0b4b8, 0.7);
    // a saddle on a sawhorse, waiting
    m.push().translate(2.6, 0, 0.5).rotate(0, 0.6, 0);
    for (const sz of [-0.5, 0.5]) for (const sx of [-1, 1]) m.rod([sx * 0.4, 0, sz], [0, 1.0, sz * 0.9], 0.04, 0.04, 4, WOOD.grey, 0);
    m.rod([0, 1.0, -0.65], [0, 1.0, 0.65], 0.06, 0.06, 5, WOOD.grey, 0);
    saddle(m, 0, 1.04, 0, 0, 0xd09a3a);
    m.pop();
  });
  d.solid(CBX, CBZ, 0.35, g.heightAt(CBX, CBZ), 0, 1.3, 0, 1.25, 1.4, 0.12);
  keep.push({ x: 411, z: 258, r: 4.5 });

  // ------------------------------------------------ rail and water for the runners, benches for the crowd
  d.place(407.2, 263.2, E, (m) => hitchingPost(m, 0, 0, 0, 3.2));
  d.solid(407.2, 263.2, E, g.heightAt(407.2, 263.2), 0, 0.6, 0, 1.7, 0.6, 0.1);
  d.place(405.5, 261.2, 1.2, (m) => trough(m, 0, 0, 0));
  d.solid(405.5, 261.2, 1.2, g.heightAt(405.5, 261.2), 0, 0.3, 0, 1.1, 0.4, 0.38);
  for (const [bx, bz, yaw] of [
    [416.9, 266.8, -1.5],
    [416.4, 270.9, -1.5],
  ] as [number, number, number][]) {
    d.place(bx, bz, yaw, (m) => {
      barrel(m, -1.1, 0);
      barrel(m, 1.1, 0);
      tbox(m, 0, 0.96, 0, 3.0, 0.07, 0.42, vary(WOOD.raw, 0.8, 0.2));
      tbox(m, 0, 0.96, -0.3, 2.8, 0.07, 0.2, vary(WOOD.grey, 0.8, 0.2));
    });
    d.solid(bx, bz, yaw, g.heightAt(bx, bz), 0, 0.5, 0, 1.5, 0.5, 0.35);
  }

  // ------------------------------------------------ pennants down the home straight, markers at the turns
  const flags: [number, number, number][] = [
    [406.2, 273, 0],
    [404.4, 281, 1],
    [402.4, 289, 2],
    [414.5, 277, 3],
    [412.6, 285.5, 0],
  ];
  for (const [fx, fz, k] of flags) {
    d.place(fx, fz, 1.2 + k * 0.4, (m) => pennantPole(m, 3.6 + (k % 2) * 0.4, FLAGS[k]!, 0.04));
    d.post(fx, g.heightAt(fx, fz), fz, 0.08, 2.5);
  }
  // Pa's fence: a pole lashed to the corner of the cattle pen, a barrel outside it
  d.place(439, 236, 0.4, (m) => {
    m.translate(0.12, 0, 0.12);
    pennantPole(m, 5.2, 0xb53a2a, 0.02);
    m.cyl(0, 1.0, 1.25, 0, 0.1, 0.1, 5, ROPE, 0);
  });
  d.place(439.9, 235.1, 0, (m) => markerBarrel(m, 0, 0));
  d.post(439.9, g.heightAt(439.9, 235.1), 235.1, 0.4, 0.9);
  turnMarker(d, 435.6, 333.4, 0.8, 0x3f5f86);
  turnMarker(d, 398.6, 307.6, 2.4, 0xd09a3a);
}

// ====================================================================== homestead kit

const EARTH: Col = 0x96482c;

/**
 * A three-walled board shed under a tin roof that falls to the back. Local
 * frame: origin at the middle of the front (+z), the body running back -z.
 * `front`: 'open' leaves the whole face open, 'door' boards it up round a doorway.
 */
export function shed(d: Dresser, x: number, z: number, yaw: number, o: { w: number; dep: number; hf: number; hb: number; wall: Col; roof?: Col; front?: 'open' | 'door'; doorU?: number; y?: number }): number {
  const gy = o.y ?? d.ground.heightAt(x, z);
  const { w, dep, hf, hb } = o;
  const doorU = o.doorU ?? 0;
  const DW = 1.0;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (const inside of [false, true]) {
        const c = inside ? shade(o.wall, 0.6) : o.wall;
        m.push().translate(0, 0, -dep + (inside ? 0.06 : 0)).rotate(0, inside ? 0 : Math.PI, 0);
        boardsV(m, -w / 2, w / 2, -0.9, hb, c, 0.3);
        m.pop();
        for (const sx of [-1, 1]) {
          m.push().translate(sx * (w / 2 - (inside ? 0.06 : 0)), 0, -dep / 2).rotate(0, (inside ? -sx : sx) * (Math.PI / 2), 0);
          const flip = (inside ? -sx : sx) > 0 ? -1 : 1;
          boardsV(m, -dep / 2, dep / 2, -0.9, hb, c, 0.3, (u) => hb + ((flip * u + dep / 2) / dep) * (hf - hb));
          m.pop();
        }
        if (o.front === 'door') {
          m.push().translate(0, 0, inside ? -0.06 : 0).rotate(0, inside ? Math.PI : 0, 0);
          const du = inside ? -doorU : doorU;
          boardsV(m, -w / 2, du - DW / 2, -0.9, hf, c, 0.3);
          boardsV(m, du + DW / 2, w / 2, -0.9, hf, c, 0.3);
          boardsV(m, du - DW / 2, du + DW / 2, 2.05, hf, c, 0.3);
          m.pop();
        }
      }
      for (const sx of [-1, 1]) {
        tbox(m, sx * (w / 2 - 0.07), hf / 2 - 0.4, -0.08, 0.17, hf + 0.8, 0.17, vary(WOOD.dark, 0.8, 0.2));
        tbox(m, sx * (w / 2 - 0.07), hb / 2 - 0.4, -dep + 0.08, 0.15, hb + 0.8, 0.15, vary(WOOD.dark, 0.8, 0.2));
        if (o.front !== 'door') m.rod([sx * (w / 2 - 0.1), hf - 0.8, -0.08], [sx * (w / 2 - 0.85), hf - 0.06, -0.08], 0.05, 0.05, 4, WOOD.dark, 0);
      }
      tbox(m, 0, hf, -0.08, w + 0.24, 0.17, 0.17, shade(WOOD.dark, 0.9));
      const nr = Math.max(2, Math.round(w / 1.3));
      for (let i = 0; i <= nr; i++) m.rod([-w / 2 + 0.2 + (i * (w - 0.4)) / nr, hf + 0.08, 0.3], [-w / 2 + 0.2 + (i * (w - 0.4)) / nr, hb + 0.08, -dep - 0.15], 0.045, 0.045, 4, shade(WOOD.dark, 0.8), 0);
      slope(m, [-w / 2 - 0.35, hb + 0.03, -dep - 0.4], [w / 2 + 0.35, hb + 0.03, -dep - 0.4], [-w / 2 - 0.35, hf + 0.22, 0.6], [w / 2 + 0.35, hf + 0.22, 0.6], 2, Math.max(3, Math.round(w / 1.1)), o.roof ?? TIN, 0.45, 0.4);
      if (o.front === 'door') {
        tbox(m, doorU, 2.1, 0.03, DW + 0.24, 0.14, 0.08, WOOD.dark);
        for (const sx of [-1, 1]) tbox(m, doorU + sx * (DW / 2 + 0.06), 1.0, 0.03, 0.12, 2.1, 0.08, WOOD.dark);
        m.box(doorU, 1.0, -0.1, DW, 2.1, 0.04, 0x120d0a, 0);
        // the door, standing ajar
        m.push().translate(doorU - DW / 2, 0, 0.06).rotate(0, -1.2, 0);
        for (let i = 0; i < 3; i++) m.box(DW / 6 + (i * DW) / 3, 1.02, 0, DW / 3 - 0.015, 2.0, 0.045, vary(o.wall, 0.8, 0.25), 0);
        m.box(DW / 2, 1.65, 0.035, DW * 0.92, 0.1, 0.025, shade(o.wall, 0.6), 0);
        m.box(DW / 2, 0.4, 0.035, DW * 0.92, 0.1, 0.025, shade(o.wall, 0.6), 0);
        m.pop();
      }
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, hb / 2, -dep, w / 2, hb / 2 + 0.4, 0.1);
  for (const sx of [-1, 1]) d.solid(x, z, yaw, gy, sx * (w / 2 - 0.03), hb / 2, -dep / 2, 0.1, hb / 2 + 0.4, dep / 2);
  if (o.front === 'door') {
    const a = (doorU - DW / 2 + w / 2) / 2;
    const b = (w / 2 - doorU - DW / 2) / 2;
    if (a > 0.05) d.solid(x, z, yaw, gy, -w / 2 + a, hf / 2, -0.03, a, hf / 2 + 0.3, 0.1);
    if (b > 0.05) d.solid(x, z, yaw, gy, w / 2 - b, hf / 2, -0.03, b, hf / 2 + 0.3, 0.1);
  }
  return gy;
}

/**
 * A root cellar: a stone face and a plank door let into a mound of earth.
 * Local frame: origin at the foot of the door, the door facing +z, the mound
 * running back along -z.
 */
export function rootCellar(d: Dresser, x: number, z: number, yaw: number, o: { len?: number; door?: Col; lit?: boolean; y?: number } = {}): void {
  const gy = o.y ?? d.ground.heightAt(x, z);
  const L = o.len ?? 5.4;
  const doorCol = o.door ?? WOOD.grey;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // the mound: earth heaped over the vault, turfed with whatever would grow
      const cz = -L / 2 - 0.5;
      m.loft(
        [
          { p: [0, -0.7, cz], rx: 3.4, rz: L / 2 + 0.9, col: shade(EARTH, 0.8) },
          { p: [0.05, 0.6, cz], rx: 3.0, rz: L / 2 + 0.5, col: shade(EARTH, 0.92) },
          { p: [-0.05, 1.5, cz - 0.1], rx: 2.3, rz: L / 2 - 0.1, col: EARTH },
          { p: [0, 2.15, cz - 0.15], rx: 1.4, rz: L / 2 - 0.9, col: mixCol(EARTH, 0x8a8a4a, 0.3) },
          { p: [0, 2.45, cz - 0.2], rx: 0.4, rz: L / 2 - 1.9, col: mixCol(EARTH, 0x8a8a4a, 0.45) },
        ],
        9,
        false,
        true,
        0.2,
      );
      // the stone face, coursed round the doorway
      const CH = 0.3;
      const FW = 3.3;
      for (let k = 0; k * CH < 2.1; k++) {
        const y = -0.3 + k * CH;
        const half = FW / 2 - Math.max(0, y - 1.2) * 0.75;
        let a = -half;
        while (a < half - 0.05) {
          const b = Math.min(half, a + 0.32 + rg.next() * 0.38);
          const mid = (a + b) / 2;
          if (!(Math.abs(mid) < 0.72 && y < 1.75)) mbox(m, mid, y + CH / 2, -0.26 + (rg.next() - 0.5) * 0.05, b - a + 0.01, CH + 0.01, 0.52, vary(rg.chance(0.3) ? 0x9a8468 : STONE, 0.72, 0.4));
          a = b;
        }
      }
      // wing walls stepping down either side of the dug way
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 3; k++) mbox(m, sx * 0.98, 0.42 - k * 0.24, 0.42 + k * 0.52, 0.42, 1.15 - k * 0.3, 0.56, vary(STONE, 0.7, 0.36));
      }
      // lintel, jambs, and the door leaning back into the bank
      tbox(m, 0, 1.84, -0.12, 2.1, 0.22, 0.4, vary(WOOD.dark, 0.85, 0.2));
      for (const sx of [-1, 1]) tbox(m, sx * 0.66, 0.85, -0.1, 0.15, 1.8, 0.3, vary(WOOD.dark, 0.8, 0.2));
      m.box(0, 0.85, -0.42, 1.2, 1.8, 0.05, 0x120d0a, 0);
      m.push().translate(0, 0, -0.06).rotate(-0.16, 0, 0);
      for (let i = 0; i < 4; i++) m.box(-0.435 + i * 0.29, 0.86, 0, 0.275, 1.72, 0.05, vary(doorCol, 0.8, 0.3), 0);
      m.box(0, 1.42, 0.04, 1.12, 0.1, 0.03, shade(doorCol, 0.6), 0);
      m.box(0, 0.34, 0.04, 1.12, 0.1, 0.03, shade(doorCol, 0.6), 0);
      for (const y of [1.42, 0.34]) m.box(-0.46, y, 0.06, 0.26, 0.05, 0.02, IRON, 0.5);
      m.box(0.4, 0.9, 0.07, 0.06, 0.2, 0.05, IRON, 0.6);
      m.pop();
      // a vent pipe through the crown
      m.cyl(0.5, 1.9, 3.05, cz - 0.6, 0.09, 0.09, 6, IRON, 0.4);
      m.cyl(0.5, 3.05, 3.17, cz - 0.6, 0.17, 0.07, 6, IRON, 0.4);
      // the lantern on its hook by the door
      m.box(1.05, 1.72, 0.12, 0.05, 0.05, 0.5, IRON, 0.4);
      lantern(d, m, 1.05, 1.42, 0.32, o.lit !== false, 8);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, 0.6, -L / 2 - 0.5, 2.5, 0.75, L / 2 + 0.3);
  d.solid(x, z, yaw, gy, 0, 1.5, -L / 2 - 0.6, 1.5, 0.6, L / 2 - 0.6);
  d.solid(x, z, yaw, gy, 0, 0.9, -0.26, 1.65, 1.2, 0.3);
  for (const sx of [-1, 1]) d.solid(x, z, yaw, gy, sx * 0.98, 0.2, 0.7, 0.22, 0.6, 0.7);
}

/** A hen (or the rooster): a handful of facets, pecking or looking about. */
function hen(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col, peck = false, rooster = false): void {
  const s = rooster ? 1.25 : 1;
  m.push().translate(x, y, z).rotate(0, yaw, 0).scale(s);
  m.blob(0, 0.21, 0, 0.11, 0.1, 0.17, 6, 3, col, 0);
  m.poly(
    [
      [0, 0.2, -0.12],
      [0, 0.42 + (rooster ? 0.1 : 0), -0.24],
      [0, 0.26, -0.3],
    ],
    rooster ? 0x1f2a24 : shade(col, 0.7),
    rooster ? 0.4 : 0,
    0,
    true,
  );
  const hy = peck ? 0.1 : 0.36;
  const hz = peck ? 0.24 : 0.16;
  m.rod([0, 0.24, 0.1], [0, hy, hz], 0.05, 0.04, 5, shade(col, 1.05), 0);
  m.blob(0, hy, hz + 0.02, 0.045, 0.045, 0.055, 5, 2, shade(col, 1.1), 0);
  m.box(0, hy - 0.005, hz + 0.085, 0.025, 0.02, 0.05, 0xd09a3a, 0);
  m.box(0, hy + 0.055, hz + 0.01, 0.015, 0.045, 0.07, 0xb53a2a, 0);
  for (const sx of [-0.04, 0.04]) m.rod([sx, 0.13, 0], [sx, 0, 0.02], 0.01, 0.01, 3, 0xd09a3a, 0);
  m.pop();
}

/** A milk cow with her head down to the feed. Faces local +z. */
function cow(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col, patch: Col): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  // the barrel of her, lofted nose-to-tail (rings stacked along the spine)
  m.push().translate(0, 1.02, 0).rotate(Math.PI / 2, 0, 0);
  m.loft(
    [
      { p: [0, -0.95, 0.02], rx: 0.2, rz: 0.26, col: shade(col, 0.85) },
      { p: [0, -0.72, 0], rx: 0.33, rz: 0.39, col },
      { p: [0, -0.15, 0.06], rx: 0.39, rz: 0.43, col: patch },
      { p: [0, 0.45, 0.02], rx: 0.33, rz: 0.39, col },
      { p: [0, 0.78, -0.06], rx: 0.22, rz: 0.29, col: shade(col, 0.92) },
    ],
    7,
    true,
    true,
    0.5,
  );
  m.pop();
  // hips and shoulders standing proud of the back
  m.box(0, 1.38, -0.68, 0.46, 0.1, 0.3, shade(col, 0.95), 0);
  m.box(0, 1.4, 0.5, 0.34, 0.1, 0.3, shade(col, 0.95), 0);
  for (const [lx, lz] of [
    [-0.22, -0.66],
    [0.22, -0.66],
    [-0.2, 0.52],
    [0.2, 0.52],
  ] as [number, number][]) {
    m.taper(lx, 0.62, lz, 0.17, 0.5, 0.2, 0.7, 0.7, col, 0, 0, 0, 0);
    m.box(lx, 0.22, lz + 0.01, 0.1, 0.44, 0.11, lz > 0 ? patch : col, 0);
    m.box(lx, 0.04, lz + 0.02, 0.12, 0.08, 0.14, 0x2a221c, 0);
  }
  // neck down to the manger, the head, horns and ears
  m.rod([0, 1.1, 0.68], [0, 0.72, 1.1], 0.2, 0.14, 6, col, 0);
  m.push().translate(0, 0.62, 1.22).rotate(0.95, 0, 0);
  m.taper(0, 0, 0, 0.26, 0.46, 0.24, 0.62, 0.7, patch, 0);
  m.box(0, 0.24, 0.0, 0.17, 0.08, 0.17, 0xd8a8a0, 0);
  m.pop();
  for (const sx of [-1, 1]) {
    m.rod([sx * 0.1, 0.84, 1.08], [sx * 0.27, 0.95, 1.06], 0.03, 0.012, 4, 0xe2d8c0, 0.2);
    m.box(sx * 0.2, 0.78, 1.04, 0.14, 0.05, 0.08, shade(col, 0.8), 0);
  }
  // udder, tail
  m.blob(0, 0.6, -0.4, 0.16, 0.13, 0.19, 5, 2, 0xd8a8a0, 0);
  m.rod([0, 1.3, -0.94], [0.05, 0.55, -1.02], 0.025, 0.015, 4, shade(col, 0.8), 0);
  m.blob(0.05, 0.48, -1.02, 0.04, 0.09, 0.04, 4, 2, 0x2a221c, 0);
  m.pop();
}

/** A scarecrow on a cross pole: sacking head, a dead man's hat and coat, a crow that is not fooled. */
function scarecrow(m: MeshBuilder): void {
  m.push().rotate(0.05, 0, -0.06);
  m.rod([0, -0.5, 0], [0, 2.25, 0], 0.045, 0.04, 5, vary(WOOD.grey, 0.8, 0.2), 0);
  m.rod([-0.95, 1.68, 0], [0.95, 1.74, 0], 0.035, 0.035, 4, vary(WOOD.grey, 0.8, 0.2), 0);
  // the coat: a body and two sleeves, straw at the cuffs and hem
  const COAT: Col = 0x4a4f5e;
  m.taper(0, 1.28, 0, 0.5, 0.95, 0.24, 1.15, 1, vary(COAT, 0.85, 0.2), 0);
  m.poly(
    [
      [-0.3, 0.84, 0.13],
      [-0.02, 0.84, 0.13],
      [-0.1, 0.5, 0.16],
      [-0.36, 0.46, 0.1],
    ],
    shade(COAT, 0.8),
    0,
    0,
    true,
  );
  m.poly(
    [
      [0.04, 0.84, 0.13],
      [0.3, 0.84, 0.13],
      [0.4, 0.52, 0.08],
      [0.12, 0.42, 0.18],
    ],
    shade(COAT, 0.72),
    0,
    0,
    true,
  );
  for (const sx of [-1, 1]) {
    m.rod([sx * 0.28, 1.72, 0], [sx * 0.86, 1.7 + sx * 0.03, 0], 0.085, 0.07, 5, vary(COAT, 0.8, 0.2), 0);
    for (let k = 0; k < 4; k++) m.rod([sx * 0.86, 1.7, 0], [sx * (1.02 + rg.next() * 0.1), 1.55 + k * 0.1, (rg.next() - 0.5) * 0.2], 0.012, 0.005, 3, vary(HAY, 0.9, 0.2), 0);
  }
  for (let k = 0; k < 6; k++) m.rod([-0.2 + k * 0.08, 0.84, 0], [-0.26 + k * 0.1, 0.56 + rg.next() * 0.1, (rg.next() - 0.5) * 0.2], 0.012, 0.005, 3, vary(HAY, 0.9, 0.2), 0);
  // head and hat
  m.blob(0, 2.02, 0.02, 0.17, 0.2, 0.17, 6, 3, vary(0xb8a070, 0.9, 0.15), 0);
  m.box(-0.06, 2.05, 0.17, 0.035, 0.035, 0.02, 0x1c1410, 0);
  m.box(0.06, 2.05, 0.17, 0.035, 0.035, 0.02, 0x1c1410, 0);
  m.box(0, 1.96, 0.17, 0.12, 0.018, 0.02, 0x1c1410, 0);
  m.cyl(0, 1.84, 1.9, 0, 0.1, 0.14, 6, ROPE, 0);
  m.push().translate(0, 2.17, 0).rotate(0.1, 0, 0.12);
  m.cyl(0, 0, 0.035, 0, 0.36, 0.34, 9, 0x3a3028, 0);
  m.cyl(0, 0.035, 0.24, 0, 0.17, 0.15, 8, 0x3a3028, 0);
  m.cyl(0, 0.04, 0.085, 0, 0.175, 0.175, 8, 0x7a2e22, 0);
  m.pop();
  // the crow on his arm
  m.push().translate(0.62, 1.8, 0).rotate(0, 0.9, 0);
  m.blob(0, 0.09, 0, 0.065, 0.07, 0.13, 5, 3, 0x17161a, 0.35);
  m.blob(0, 0.2, 0.1, 0.045, 0.045, 0.055, 5, 2, 0x17161a, 0.35);
  m.box(0, 0.19, 0.17, 0.02, 0.02, 0.07, 0x2a2622, 0.4);
  m.poly(
    [
      [0, 0.1, -0.1],
      [0.03, 0.06, -0.28],
      [-0.03, 0.06, -0.28],
    ],
    0x17161a,
    0.3,
    0,
    true,
  );
  m.pop();
  m.pop();
}

/**
 * A washing line between two T posts, hung with the week's wash. Runs along
 * local x from -len/2 to len/2; the far post stands `dy` higher or lower.
 */
function washLine(m: MeshBuilder, len: number, dy: number): void {
  const H = 2.05;
  const ends: V3[] = [
    [-len / 2, 0, 0],
    [len / 2, dy, 0],
  ];
  for (const [ex, ey] of ends) {
    m.rod([ex, ey - 0.5, 0], [ex, ey + H + 0.1, 0], 0.055, 0.045, 5, vary(WOOD.grey, 0.8, 0.2), 0);
    tbox(m, ex, ey + H, 0, 0.09, 0.08, 0.9, vary(WOOD.grey, 0.8, 0.2));
    m.rod([ex, ey + H - 0.5, 0], [ex, ey + H - 0.04, 0.36], 0.025, 0.025, 4, WOOD.grey, 0);
    m.rod([ex, ey + H - 0.5, 0], [ex, ey + H - 0.04, -0.36], 0.025, 0.025, 4, WOOD.grey, 0);
  }
  const SAG = 0.2;
  const lineY = (t: number, off: number) => H + dy * t - Math.sin(t * Math.PI) * (SAG + off);
  for (const [lz, off] of [
    [0.38, 0],
    [-0.38, 0.06],
  ] as [number, number][]) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      m.rod([-len / 2 + len * t0, lineY(t0, off), lz], [-len / 2 + len * t1, lineY(t1, off), lz], 0.011, 0.011, 3, ROPE, 0);
    }
  }
  // cloth: each piece a little grid, bellied by the wind (toward +z)
  const cloth = (t0: number, t1: number, lz: number, off: number, drop: number, col: Col, belly: number) => {
    const rows: { p: V3; col: Col }[][] = [];
    const NU = 3;
    const NV = 3;
    for (let u = 0; u <= NU; u++) {
      const t = t0 + ((t1 - t0) * u) / NU;
      const row: { p: V3; col: Col }[] = [];
      for (let v = 0; v <= NV; v++) {
        const k = v / NV;
        row.push({ p: [-len / 2 + len * t, lineY(t, off) - 0.01 - drop * k, lz + belly * k * k * (0.7 + 0.3 * Math.sin(u * 2.1 + lz * 5))], col: shade(col, 0.82 + 0.2 * ((u + v) % 2) + 0.06 * k) });
      }
      rows.push(row);
    }
    m.grid(rows, false, true);
    for (const t of [t0 + 0.012, t1 - 0.012]) tbox(m, -len / 2 + len * t, lineY(t, off) + 0.02, lz, 0.025, 0.09, 0.035, WOOD.tan);
  };
  cloth(0.06, 0.34, 0.38, 0, 1.25, 0xe2dccc, 0.32); // a sheet
  cloth(0.4, 0.53, 0.38, 0, 0.72, 0x6f86a4, 0.2); // his blue shirt, still washed
  cloth(0.6, 0.71, 0.38, 0, 0.5, 0xd8ccb4, 0.16);
  cloth(0.78, 0.93, 0.38, 0, 0.9, 0xa8483a, 0.26); // red flannel
  cloth(0.14, 0.3, -0.38, 0.06, 0.86, 0xcfc3a4, 0.22);
  cloth(0.5, 0.86, -0.38, 0.06, 1.2, 0xe6dfd0, 0.36); // the other sheet
  // the basket at the foot of the near post
  m.cyl(-len / 2 + 0.7, 0, 0.3, 0.5, 0.26, 0.33, 8, vary(0xb09060, 0.85, 0.2), 0);
  m.blob(-len / 2 + 0.7, 0.3, 0.5, 0.26, 0.1, 0.26, 6, 2, 0xdcd4c0, 0);
}

/** The hen house: a little board box on legs with a ramp, nest boxes on the back. Door faces local +z. */
function henHouse(m: MeshBuilder): void {
  const W2 = 1.0;
  const D2 = 0.75;
  const F = 0.55;
  const H = 1.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * (W2 - 0.07), F / 2 - 0.2, sz * (D2 - 0.07), 0.11, F + 0.4, 0.11, vary(WOOD.dark, 0.8, 0.2));
  tbox(m, 0, F, 0, W2 * 2, 0.08, D2 * 2, vary(WOOD.grey, 0.75, 0.2));
  m.push().translate(0, 0, D2);
  boardsV(m, -W2, W2, F, H, WOOD.raw, 0.22, (u) => H + (1 - Math.abs(u) / W2) * 0.5);
  m.pop();
  m.push().translate(0, 0, -D2).rotate(0, Math.PI, 0);
  boardsV(m, -W2, W2, F, H, shade(WOOD.raw, 0.85), 0.22, (u) => H + (1 - Math.abs(u) / W2) * 0.5);
  m.pop();
  for (const sx of [-1, 1]) {
    m.push().translate(sx * W2, 0, 0).rotate(0, (sx * Math.PI) / 2, 0);
    boardsV(m, -D2, D2, F, H, shade(WOOD.raw, 0.92), 0.22);
    m.pop();
  }
  slope(m, [-W2 - 0.18, H - 0.06, D2 + 0.22], [-W2 - 0.18, H - 0.06, -D2 - 0.22], [0, H + 0.56, D2 + 0.22], [0, H + 0.56, -D2 - 0.22], 2, 2, SHINGLE);
  slope(m, [W2 + 0.18, H - 0.06, -D2 - 0.22], [W2 + 0.18, H - 0.06, D2 + 0.22], [0, H + 0.56, -D2 - 0.22], [0, H + 0.56, D2 + 0.22], 2, 2, SHINGLE);
  // the pop hole and its ramp
  m.box(-0.35, F + 0.24, D2 + 0.01, 0.36, 0.44, 0.03, 0x120d0a, 0);
  tbox(m, -0.35, F + 0.49, D2 + 0.03, 0.46, 0.06, 0.05, WOOD.dark);
  m.push().translate(-0.35, F, D2 + 0.02).rotate(0.52, 0, 0);
  tbox(m, 0, -0.02, 0.55, 0.34, 0.035, 1.1, vary(WOOD.grey, 0.8, 0.2));
  for (let i = 1; i < 6; i++) tbox(m, 0, 0.01, i * 0.18, 0.34, 0.025, 0.03, WOOD.dark);
  m.pop();
  // nest boxes with a lifting lid
  tbox(m, W2 + 0.2, F + 0.3, 0, 0.4, 0.5, 1.1, vary(WOOD.raw, 0.8, 0.2));
  m.push().translate(W2 + 0.2, F + 0.57, 0).rotate(0, 0, -0.3);
  tbox(m, 0, 0, 0, 0.5, 0.04, 1.2, vary(WOOD.grey, 0.8, 0.2));
  m.pop();
  // a pelt nailed to the gable: one coyote that will not be back
  m.taper(0.42, F + 0.62, D2 + 0.03, 0.34, 0.6, 0.02, 0.5, 1, 0x9a7a54, 0);
  m.box(0.42, F + 0.98, D2 + 0.03, 0.13, 0.14, 0.03, 0x8a6a48, 0);
}

/** A paling fence for small stock: close-set stakes on two rails. `pts` is the ring or run; `gap` spans are gateways. */
function paling(d: Dresser, pts: [number, number][], h = 1.35, gaps: number[] = [], col: Col = WOOD.grey): void {
  const g = d.ground;
  world(d, pts[0]![0], pts[0]![1], (m) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i]!;
      const [bx, bz] = pts[i + 1]!;
      const ay = g.heightAt(ax, az);
      const by = g.heightAt(bx, bz);
      tbox(m, ax, ay + h / 2 - 0.2, az, 0.11, h + 0.5, 0.11, vary(WOOD.dark, 0.85, 0.2));
      if (i === pts.length - 2) tbox(m, bx, by + h / 2 - 0.2, bz, 0.11, h + 0.5, 0.11, vary(WOOD.dark, 0.85, 0.2));
      if (gaps.includes(i)) continue;
      const len = Math.hypot(bx - ax, bz - az);
      for (const rh of [0.3, h - 0.3]) m.rod([ax, ay + rh, az], [bx, by + rh, bz], 0.03, 0.03, 4, vary(col, 0.8, 0.2), 0);
      const n = Math.round(len / 0.17);
      const yawS = Math.atan2(-(bz - az), bx - ax);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        const jh = h + (rg.next() - 0.5) * 0.16;
        m.push().translate(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t).rotate(0, yawS, (rg.next() - 0.5) * 0.06);
        m.box(0, jh / 2, 0.035, 0.075, jh, 0.02, vary(col, 0.72, 0.4), 0);
        m.pop();
      }
    }
  });
  for (let i = 0; i < pts.length - 1; i++) {
    if (gaps.includes(i)) continue;
    const [ax, az] = pts[i]!;
    const [bx, bz] = pts[i + 1]!;
    const y = Math.min(g.heightAt(ax, az), g.heightAt(bx, bz));
    d.solid((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), y, 0, h / 2, 0, Math.hypot(bx - ax, bz - az) / 2, h / 2 + 0.1, 0.06);
  }
}

/** A grave for one of the family: a board cross, a ring of stones, something of theirs left on it. */
function familyGrave(m: MeshBuilder, hat: boolean): void {
  m.blob(0, 0.04, 0.95, 0.5, 0.2, 1.0, 7, 2, shade(EARTH, 0.9), 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    m.blob(Math.cos(a) * 0.62, 0.05, 0.95 + Math.sin(a) * 1.15, 0.13 + rg.next() * 0.05, 0.1, 0.12, 5, 2, vary(STONE, 0.75, 0.35), 0);
  }
  m.push().rotate(-0.04, 0, 0.03);
  m.box(0, 0.7, 0, 0.11, 1.7, 0.07, vary(0xd8ccb4, 0.85, 0.15), 0);
  m.box(0, 1.12, 0, 0.78, 0.11, 0.07, vary(0xd8ccb4, 0.85, 0.15), 0);
  if (hat) {
    m.push().translate(0, 1.56, 0).rotate(0.25, 0, 0.1);
    m.cyl(0, 0, 0.03, 0, 0.3, 0.28, 8, 0x6a5a44, 0);
    m.cyl(0, 0.03, 0.2, 0, 0.14, 0.12, 7, 0x6a5a44, 0);
    m.pop();
  }
  m.pop();
  // a jar of wild flowers
  m.cyl(0.24, 0, 0.16, 0.3, 0.05, 0.05, 6, 0x7f9aa0, 0.8);
  for (const [fx, fz, c] of [
    [0.22, 0.28, 0xd8b83a],
    [0.27, 0.33, 0xe6dfd0],
    [0.24, 0.31, 0xb8507a],
  ] as [number, number, number][]) {
    m.rod([0.24, 0.14, 0.3], [fx, 0.36, fz], 0.006, 0.006, 3, 0x5f7a44, 0);
    m.blob(fx, 0.37, fz, 0.03, 0.025, 0.03, 5, 2, c, 0);
  }
}

/** A rocking chair facing local +z. */
function rockingChair(m: MeshBuilder, x: number, y: number, z: number, yaw: number): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  tbox(m, 0, 0.42, 0, 0.5, 0.05, 0.46, WOOD.raw);
  tbox(m, 0, 0.8, -0.22, 0.5, 0.7, 0.05, WOOD.raw);
  for (const sx of [-0.24, 0.24]) {
    tbox(m, sx, 0.24, 0, 0.05, 0.44, 0.05, WOOD.dark);
    tbox(m, sx, 0.04, 0, 0.05, 0.05, 0.8, WOOD.dark);
    tbox(m, sx, 0.62, 0.02, 0.05, 0.05, 0.5, WOOD.dark);
  }
  m.pop();
}

/** A bottle standing at (x, y, z). */
function bottle(m: MeshBuilder, x: number, y: number, z: number, col: Col = 0x3f6a4a): void {
  m.cyl(x, y, y + 0.2, z, 0.04, 0.04, 6, col, 0.8);
  m.cyl(x, y + 0.2, y + 0.3, z, 0.04, 0.015, 6, col, 0.8);
}

// ====================================================================== Pruitt Homestead

/** Where the old wire off Telegraph Hill is made fast: the foot of the frame, and the height of its ring. */
export const PRUITT_WIRE = { x: 154.5, z: 82.1, h: 3.9 };

function buildPruitt(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const LOG: Col = 0x7c5a3c;
  const GREEN: Col = 0x4f6b54;

  // ------------------------------------------------ the cabin, porch to the morning and the road from town
  const HX = 140;
  const HZ = 66.5;
  const FL = 0.36;
  house(d, HX, HZ, E, {
    w: 7.6,
    dep: 5.4,
    h: 2.7,
    pitch: 0.55,
    style: 'log',
    wall: LOG,
    trim: WOOD.dark,
    roof: SHINGLE,
    door: GREEN,
    porch: 2.2,
    porchH: 2.15,
    steps: [0],
    front: [
      { u: 0, k: 'door' },
      { u: -2.45, k: 'win', lit: 2, w: 0.95, shut: GREEN },
      { u: 2.45, k: 'win', lit: 2, w: 0.95, shut: GREEN },
    ],
    left: [{ u: 0, k: 'win', lit: 1, w: 0.85, shut: GREEN }],
    back: [
      { u: -2.2, k: 'win', lit: 0, w: 0.8 },
      { u: 2.0, k: 'win', lit: 1, w: 0.8 },
    ],
  });
  stoneChimney(d, HX - 2.7, HZ - 3.8, N, { shoulder: 2.3, top: 5.6, smoke: true });
  keep.push({ x: HX - 1.6, z: HZ, r: 0, hx: 5.4, hz: 5.6, yaw: 0 });
  d.place(HX, HZ, E, (m) => {
    lantern(d, m, 0.95, FL + 2.0, 2.0, true, 11);
    rockingChair(m, -2.5, FL, 1.0, 0.3);
    // a quilt over the chair arm, her knitting on the boards
    m.box(-2.24, FL + 0.66, 1.02, 0.07, 0.3, 0.44, 0x8c3a2a, 0);
    m.blob(-1.9, FL + 0.08, 1.3, 0.09, 0.08, 0.09, 5, 2, 0xb8507a, 0);
    // the scattergun by the door, a box of shells on the sill log
    m.rod([0.86, FL, 0.2], [0.8, FL + 1.15, 0.1], 0.025, 0.02, 4, 0x2a2420, 0.5);
    m.box(0.855, FL + 0.2, 0.19, 0.05, 0.4, 0.09, WOOD.raw, 0.2);
    m.box(-0.85, FL + 0.08, 0.32, 0.3, 0.16, 0.2, 0x7a2e22, 0);
    // the saddle rack, bare since the rustlers came: a coiled rope and a bridle is all that is left on it
    m.push().translate(2.75, FL, 1.05).rotate(0, 0.25, 0);
    for (const sz of [-0.45, 0.45]) for (const sx of [-1, 1]) m.rod([sx * 0.36, 0, sz], [0, 0.95, sz * 0.9], 0.035, 0.035, 4, WOOD.grey, 0);
    m.rod([0, 0.95, -0.6], [0, 0.95, 0.6], 0.055, 0.055, 5, WOOD.grey, 0);
    ropeCoil(m, 0.07, 0.72, 0.42, 0.2, false);
    m.rod([0, 0.95, -0.3], [0.08, 0.5, -0.34], 0.012, 0.012, 3, LEATHER, 0.2);
    m.rod([0, 0.95, -0.36], [-0.1, 0.46, -0.3], 0.012, 0.012, 3, LEATHER, 0.2);
    m.pop();
    // the boy's stick horse leaning on the rail, a churn, a water butt at the corner
    m.rod([-3.3, FL, 1.95], [-3.5, FL + 1.1, 1.75], 0.02, 0.02, 4, WOOD.tan, 0);
    m.taper(-3.52, FL + 1.16, 1.78, 0.07, 0.2, 0.3, 0.8, 0.6, 0x6a5038, 0);
    m.cyl(1.9, FL, FL + 0.62, 1.55, 0.2, 0.15, 8, vary(WOOD.raw, 0.8, 0.2), 0);
    m.rod([1.9, FL + 0.6, 1.55], [1.9, FL + 1.15, 1.55], 0.018, 0.018, 4, WOOD.tan, 0);
    barrel(m, -4.25, 0.6, 0);
    // a hen that knows where the crumbs fall
    hen(m, 1.3, FL, 1.2, 2.2, 0x9a6a44, true);
  });
  // woodpile under the south eave (rattlers like it), the block and axe
  d.place(137.3, 70.98, S, (m) => woodpile(m, 3.2, 4));
  d.solid(137.3, 70.98, S, g.heightAt(137.3, 70.98), 0, 0.5, 0, 1.7, 0.6, 0.35);
  d.place(139.9, 73.6, 0.4, (m) => choppingBlock(m, 0, 0));
  d.post(139.9, g.heightAt(139.9, 73.6), 73.6, 0.32, 0.5);

  // ------------------------------------------------ the root cellar, dug into its mound south-west of the house
  rootCellar(d, 135, 75, E, { len: 5.2, lit: true });
  keep.push({ x: 132, z: 75, r: 0, hx: 4.6, hz: 3.6, yaw: 0 });
  d.place(135.6, 77.3, 0.2, (m) => {
    sack(m, 0, 0, 0, 0.3, 0xb09a70);
    sack(m, 0.5, 0, 0.45, 1.8, 0xa58c62);
    sack(m, 0.15, 0.3, 0.2, 1.0, 0xb09a70);
    // a few potatoes got away
    for (const [px, pz] of [
      [0.9, -0.1],
      [1.1, 0.3],
      [0.7, 0.75],
    ] as [number, number][])
      m.blob(px, 0.05, pz, 0.07, 0.05, 0.055, 5, 2, 0x9a7a54, 0);
    crate(m, -0.5, -4.1, 0, 0.6, 0.4);
  });

  // ------------------------------------------------ his grave on the rise beyond the cellar, where the evening reaches it
  d.place(130.3, 83.2, E, (m) => familyGrave(m, true));
  d.put('juniper_a', 128.9, g.heightAt(128.9, 84.9), 84.9, 1.1, 1.15, 0.95);
  d.post(128.9, g.heightAt(128.9, 84.9), 84.9, 0.25, 3);
  d.post(130.3, g.heightAt(130.3, 83.2), 83.2, 0.12, 1.5);
  keep.push({ x: 131, z: 83.3, r: 2.6 });

  // ------------------------------------------------ the washing line
  const wy = g.heightAt(137.2, 78.6);
  d.place(140.5, 78.55, 0.02, (m) => washLine(m, 6.6, g.heightAt(143.8, 78.5) - wy), wy);
  d.post(137.2, wy, 78.6, 0.08, 2);
  d.post(143.8, g.heightAt(143.8, 78.5), 78.5, 0.08, 2);

  // ------------------------------------------------ the kitchen garden
  const GX0 = 137.6;
  const GX1 = 145.4;
  const GZ0 = 80.9;
  const GZ1 = 87.6;
  paling(
    d,
    [
      [GX0, GZ0],
      [140.4, GZ0],
      [141.7, GZ0],
      [GX1, GZ0],
      [GX1, GZ1],
      [GX0, GZ1],
      [GX0, GZ0],
    ],
    1.05,
    [1],
  );
  world(d, 141.5, 84.2, (m) => {
    // the gate, open on its leather hinges
    m.push().translate(140.4, g.heightAt(140.4, GZ0), GZ0).rotate(0, 1.1, 0);
    for (let i = 0; i < 6; i++) tbox(m, 0.12 + i * 0.21, 0.52, 0, 0.17, 0.95 + (i % 2) * 0.06, 0.025, vary(WOOD.grey, 0.75, 0.3));
    tbox(m, 0.65, 0.3, 0.02, 1.3, 0.06, 0.03, WOOD.dark);
    tbox(m, 0.65, 0.78, 0.02, 1.3, 0.06, 0.03, WOOD.dark);
    m.pop();
    const rows = [82.0, 83.1, 84.25, 85.4, 86.55];
    rows.forEach((rz, ri) => {
      // the ridged earth, in short lengths that follow the fall of the ground
      for (let x = GX0 + 0.7; x < GX1 - 0.9; x += 1.2) {
        const y = g.heightAt(x + 0.6, rz);
        m.taper(x + 0.6, y + 0.04, rz, 1.24, 0.2, 0.62, 0.92, 0.45, shade(0x5e3626, 0.85 + rg.next() * 0.3), 0);
      }
      for (let x = GX0 + 1.0; x < GX1 - 0.7; x += ri === 4 ? 0.62 : ri === 3 ? 1.45 : 0.72) {
        const px = x + (rg.next() - 0.5) * 0.14;
        const pz = rz + (rg.next() - 0.5) * 0.1;
        const y = g.heightAt(px, pz) + 0.12;
        if (ri === 0) {
          // cabbages
          m.blob(px, y + 0.11, pz, 0.19, 0.15, 0.19, 6, 2, vary(0x6f9a5a, 0.8, 0.3), 0);
          m.blob(px, y + 0.17, pz, 0.11, 0.11, 0.11, 5, 2, vary(0xa8c080, 0.9, 0.15), 0);
        } else if (ri === 1) {
          // potatoes: low dark tops
          for (let k = 0; k < 3; k++) m.blob(px + (rg.next() - 0.5) * 0.24, y + 0.12, pz + (rg.next() - 0.5) * 0.2, 0.13, 0.13, 0.13, 5, 2, vary(0x4f6b3c, 0.8, 0.3), 0);
        } else if (ri === 2) {
          // onions and carrots: feathery tops
          for (let k = 0; k < 4; k++) m.rod([px, y, pz], [px + (rg.next() - 0.5) * 0.24, y + 0.3 + rg.next() * 0.14, pz + (rg.next() - 0.5) * 0.24], 0.016, 0.004, 3, vary(0x7fa85a, 0.8, 0.3), 0);
        } else if (ri === 3) {
          // pumpkins on their vines
          m.blob(px, y + 0.15, pz, 0.24, 0.17, 0.24, 7, 3, vary(0xd07a2a, 0.85, 0.25), 0);
          m.cyl(px, y + 0.3, y + 0.39, pz, 0.025, 0.02, 4, 0x5f7a44, 0);
          m.rod([px, y + 0.02, pz], [px + 0.6, y + 0.02, pz + (rg.next() - 0.5) * 0.4], 0.02, 0.015, 3, 0x5f7a44, 0);
          m.poly(
            [
              [px + 0.3, y + 0.08, pz - 0.14],
              [px + 0.52, y + 0.12, pz],
              [px + 0.3, y + 0.08, pz + 0.16],
              [px + 0.14, y + 0.1, pz],
            ],
            vary(0x5f8a4a, 0.85, 0.2),
            0,
            0,
            true,
          );
        } else {
          // corn, taller than Hester
          const hh = 1.55 + rg.next() * 0.5;
          m.rod([px, y - 0.1, pz], [px + (rg.next() - 0.5) * 0.1, y + hh, pz + (rg.next() - 0.5) * 0.1], 0.022, 0.012, 4, vary(0x8a9a4a, 0.85, 0.2), 0);
          for (let k = 0; k < 4; k++) {
            const a = rg.next() * Math.PI * 2;
            const ly = y + 0.35 + k * 0.32;
            m.poly(
              [
                [px, ly, pz],
                [px + Math.cos(a) * 0.3, ly + 0.2, pz + Math.sin(a) * 0.3],
                [px + Math.cos(a) * 0.56, ly - 0.04, pz + Math.sin(a) * 0.56],
              ],
              vary(k > 2 ? 0xb8a85a : 0x7f9a4a, 0.85, 0.25),
              0,
              0,
              true,
            );
          }
          m.blob(px + 0.05, y + hh * 0.56, pz, 0.04, 0.12, 0.04, 4, 2, 0xd8c070, 0);
        }
      }
    });
    // bean poles at the east end, a hoe left standing, the can
    for (const bz of [83.1, 84.25]) {
      const y = g.heightAt(144.5, bz);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.4;
        m.rod([144.5 + Math.cos(a) * 0.4, y, bz + Math.sin(a) * 0.4], [144.5 - Math.cos(a) * 0.05, y + 2.0, bz - Math.sin(a) * 0.05], 0.018, 0.014, 3, WOOD.tan, 0);
      }
      for (let k = 0; k < 5; k++) m.blob(144.5 + (rg.next() - 0.5) * 0.3, y + 0.3 + k * 0.3, bz + (rg.next() - 0.5) * 0.3, 0.2 - k * 0.02, 0.17, 0.2 - k * 0.02, 5, 2, vary(0x5f8a4a, 0.8, 0.3), 0);
      m.cyl(144.5, y + 1.76, y + 1.84, bz, 0.05, 0.05, 5, ROPE, 0);
    }
    const hy = g.heightAt(139.0, 84.8);
    m.rod([139.0, hy, 84.8], [139.2, hy + 1.45, 84.6], 0.02, 0.018, 4, WOOD.tan, 0);
    m.box(139.02, hy + 0.06, 84.82, 0.2, 0.12, 0.03, IRON, 0.5);
    const cy = g.heightAt(141.6, 81.5);
    m.cyl(141.6, cy, cy + 0.3, 81.5, 0.13, 0.11, 7, 0x8a9098, 0.6);
    m.rod([141.7, cy + 0.12, 81.5], [141.98, cy + 0.34, 81.5], 0.02, 0.014, 4, 0x8a9098, 0.6);
    m.rod([141.5, cy + 0.3, 81.5], [141.42, cy + 0.2, 81.5], 0.012, 0.012, 3, 0x8a9098, 0.6);
  });
  d.place(141.5, 84.8, 0.5, (m) => scarecrow(m));
  d.post(141.5, g.heightAt(141.5, 84.8), 84.8, 0.1, 2);
  keep.push({ x: 141.4, z: 83.2, r: 0, hx: 4.9, hz: 5.4, yaw: 0 });

  // ------------------------------------------------ the chicken run, north of the yard
  const RX0 = 143;
  const RX1 = 148.6;
  const RZ0 = 58.4;
  const RZ1 = 62.4;
  paling(
    d,
    [
      [RX0, RZ0],
      [RX1, RZ0],
      [RX1, RZ1],
      [146.4, RZ1],
      [145.4, RZ1],
      [RX0, RZ1],
      [RX0, RZ0],
    ],
    1.5,
    [3],
  );
  d.place(144.3, 59.75, 0.25, (m) => {
    henHouse(m);
    hen(m, 0.1, 2.06, 0.1, 1.2, 0xb04a2a, false, true);
  });
  d.solid(144.3, 59.75, 0.25, g.heightAt(144.3, 59.75), 0, 1.0, 0, 1.05, 1.1, 0.8);
  world(d, 146, 60.5, (m) => {
    const at = (x: number, z: number, yaw: number, col: Col, peck: boolean) => hen(m, x, g.heightAt(x, z), z, yaw, col, peck);
    at(146.3, 60.2, 0.4, 0xd8ccb4, true);
    at(147.1, 61.1, 2.6, 0x9a6a44, false);
    at(146.9, 59.4, 4.0, 0x3a3430, true);
    at(145.6, 61.5, 1.2, 0xd8ccb4, false);
    at(147.8, 60.3, 5.2, 0x9a6a44, true);
    // one out through the open gate, heading for the garden
    at(146.2, 63.9, 0.2, 0xb8a078, true);
    at(149.4, 64.6, 1.9, 0x3a3430, false);
    // the feed pan, the water crock, scattered corn
    const y = g.heightAt(146.8, 60.4);
    m.cyl(146.8, y, y + 0.07, 60.4, 0.3, 0.34, 8, 0x8a9098, 0.5);
    m.cyl(146.8, y + 0.06, y + 0.075, 60.4, 0.28, 0.28, 8, 0xd8c070, 0);
    m.cyl(148.0, y, y + 0.2, 61.7, 0.17, 0.2, 8, 0x8a6a58, 0.3);
    // the gate leaf, hooked back
    m.push().translate(145.4, g.heightAt(145.4, RZ1), RZ1).rotate(0, -2.3, 0);
    for (let i = 0; i < 5; i++) tbox(m, 0.1 + i * 0.2, 0.72, 0, 0.15, 1.4, 0.025, vary(WOOD.grey, 0.75, 0.3));
    tbox(m, 0.5, 0.35, 0.02, 1.0, 0.06, 0.03, WOOD.dark);
    tbox(m, 0.5, 1.1, 0.02, 1.0, 0.06, 0.03, WOOD.dark);
    m.pop();
  });
  keep.push({ x: 145.8, z: 60.4, r: 0, hx: 3.5, hz: 2.8, yaw: 0 });

  // ------------------------------------------------ the well, and the cottonwood her husband planted
  d.place(146.3, 65.9, 0.4, (m) => {
    well(m, 0, 0);
    m.cyl(1.45, 0, 0.34, 0.5, 0.17, 0.2, 7, WOOD.raw, 0);
    m.cyl(1.45, 0.3, 0.31, 0.5, 0.17, 0.17, 7, 0x3c5a66, 0.9);
  });
  d.solid(146.3, 65.9, 0.4, g.heightAt(146.3, 65.9), 0, 0.5, 0, 1.15, 0.7, 1.15);
  d.put('cottonwood_a', 152.6, g.heightAt(152.6, 59.6), 59.6, 0.7, 1.3, 1);
  d.post(152.6, g.heightAt(152.6, 59.6), 59.6, 0.34, 4);
  d.place(151.6, 61.3, 2.5, (m) => {
    // a plank seat between two stumps in its shade
    for (const sx of [-0.7, 0.7]) m.cyl(sx, 0, 0.42, 0, 0.2, 0.18, 7, vary(0x7a5c40, 0.8, 0.2), 0);
    tbox(m, 0, 0.45, 0, 1.9, 0.06, 0.36, vary(WOOD.raw, 0.8, 0.2));
  });
  d.solid(151.6, 61.3, 2.5, g.heightAt(151.6, 61.3), 0, 0.24, 0, 0.95, 0.24, 0.2);
  keep.push({ x: 152.2, z: 60.4, r: 2.4 });

  // ------------------------------------------------ the yard: the wagon, a rail and water for a visitor's horse, the board at the lane
  d.place(154.2, 71.6, 2.5, (m) => {
    hayWagon(m);
  });
  d.solid(154.2, 71.6, 2.5, g.heightAt(154.2, 71.6), 0, 1.0, 0, 1.0, 1.1, 1.85);
  d.place(151.8, 74.2, 0.25, (m) => {
    hitchingPost(m, 0, 0, 0, 3);
    trough(m, 0.2, -1.3, 0.05);
  });
  d.solid(151.8, 74.2, 0.25, g.heightAt(151.8, 74.2), 0, 0.6, 0, 1.6, 0.6, 0.1);
  d.solid(151.8, 74.2, 0.25, g.heightAt(151.8, 74.2), 0.2, 0.3, -1.3, 1.1, 0.4, 0.38);
  d.place(157.4, 61.6, 2.15, (m) => {
    for (const sx of [-1, 1]) tbox(m, sx * 1.05, 0.9, 0, 0.11, 2.6, 0.11, vary(WOOD.dark, 0.85, 0.2));
    tbox(m, 0, 1.72, 0, 2.3, 0.78, 0.06, shade(WOOD.grey, 0.7));
    d.sign(m, 'Pruitt', 0, 1.72, 0.035, 2.2, 0.7, { bg: '#d8ccb0', ink: '#3a2418', border: '#7a4a2a', sub: 'Eggs  Milk  No credit' });
    m.push().translate(0, 0, -0.01).rotate(0, Math.PI, 0);
    boardsH(m, -1.1, 1.1, 1.36, 2.08, WOOD.grey, 0.18);
    m.pop();
    // a milk can waiting for the town wagon
    m.cyl(1.7, 0, 0.5, 0.3, 0.17, 0.17, 8, 0x8a9098, 0.6);
    m.cyl(1.7, 0.5, 0.62, 0.3, 0.17, 0.09, 8, 0x8a9098, 0.6);
    m.cyl(1.7, 0.62, 0.66, 0.3, 0.11, 0.11, 8, 0x8a9098, 0.6);
  });
  for (const sx of [-1, 1]) d.post(157.4 + sx * 1.05 * Math.cos(2.15), g.heightAt(157.4, 61.6), 61.6 - sx * 1.05 * Math.sin(2.15), 0.1, 2.4);
  keep.push({ x: 147, z: 69.5, r: 6.5 });
  keep.push({ x: 153.5, z: 72.5, r: 4 });

  // ------------------------------------------------ the fence: the bottle rail is the game's own stretch (x 143.3..156.2 on z 90); this is the rest of it
  const railOpts: FenceOpts = { rails: [0.53, 1.0], postH: 1.2, r: 0.045 };
  poleFence(d, posts([[143.14, 90.02], [135, 89.5], [127, 89.1], [126.4, 97.4]], 2.6), railOpts);
  const east = posts([[156.36, 90.02], [163, 90.3], [169, 90.1], [169.5, 97], [169.1, 103.6]], 2.6);
  poleFence(d, east, railOpts);
  // where they drove the nine head out: two panels down, the rails in the dirt, the ground cut up
  world(d, 168.5, 106.5, (m) => {
    const y = (x: number, z: number) => g.heightAt(x, z);
    m.rod([169.1, y(169.1, 103.6) + 0.95, 103.6], [168.2, y(168.2, 106.3) + 0.07, 106.3], 0.045, 0.04, 4, WOOD.grey, 0);
    m.rod([169.6, y(169.6, 104.4) + 0.06, 104.4], [169.9, y(169.9, 107.2) + 0.06, 107.2], 0.045, 0.04, 4, shade(WOOD.grey, 0.85), 0);
    m.rod([167.6, y(167.6, 107.6) + 0.06, 107.6], [170.1, y(170.1, 108.6) + 0.06, 108.6], 0.045, 0.04, 4, shade(WOOD.grey, 0.9), 0);
    m.push().translate(168.7, y(168.7, 109.2), 109.2).rotate(0.5, 0.3, 0.9);
    tbox(m, 0, 0.4, 0, 0.12, 1.5, 0.12, vary(WOOD.grey, 0.75, 0.2));
    m.pop();
  });
  poleFence(d, posts([[168.6, 111.6], [168.2, 116.4]], 2.4), railOpts);
  // the stub's own collision, span by span down the fall of the ground
  for (let i = 0; i < 5; i++) {
    const a = 143.3 + i * 2.58;
    d.solid(a + 1.29, 90, 0, Math.min(g.heightAt(a, 90), g.heightAt(a + 2.58, 90)), 0, 0.48, 0, 1.29, 0.5, 0.06);
  }
  // the empties: a crate of them at the east end, a row waiting on the ground, last week's glass under the rail
  d.place(157.6, 88.9, 0.3, (m) => {
    crate(m, 0, 0, 0, 0.62, 0);
    for (let i = 0; i < 5; i++) bottle(m, -0.2 + (i % 3) * 0.2, 0.62, -0.16 + Math.floor(i / 3) * 0.26, i % 2 ? 0x8a5a2a : 0x3f6a4a);
    for (let i = 0; i < 4; i++) bottle(m, -0.9 - i * 0.22, 0, 0.5 + (i % 2) * 0.08, i % 2 ? 0x3f6a4a : 0x8a5a2a);
    sack(m, 0.8, 0, 0.3, 0.6);
  });
  d.solid(157.6, 88.9, 0.3, g.heightAt(157.6, 88.9), 0, 0.3, 0, 0.32, 0.32, 0.32);
  world(d, 150, 90.3, (m) => {
    for (let i = 0; i < 26; i++) {
      const x = 144 + rg.next() * 11.6;
      const z = 89.7 + rg.next() * 1.3;
      const y = g.heightAt(x, z) + 0.02;
      const a = rg.next() * 6.3;
      const s = 0.04 + rg.next() * 0.05;
      m.poly(
        [
          [x, y, z],
          [x + Math.cos(a) * s, y + 0.02, z + Math.sin(a) * s],
          [x + Math.cos(a + 2) * s, y, z + Math.sin(a + 2) * s],
        ],
        rg.chance(0.5) ? 0x5f9a6a : 0xb07a3a,
        0.9,
        0,
        true,
      );
    }
  });
  // the firing line: a keg to rest a cartridge box on, a plank toed into the dirt
  d.place(152.4, 76.9, 0.2, (m) => {
    barrel(m, 0, 0);
    m.box(0.02, 0.97, 0, 0.26, 0.1, 0.18, 0x7a2e22, 0);
    for (let i = 0; i < 5; i++) m.cyl(-0.14 + i * 0.05, 0.92, 0.98, 0.2, 0.012, 0.012, 4, 0xc9973a, 0.8);
  });
  d.post(152.4, g.heightAt(152.4, 76.9), 76.9, 0.38, 0.9);
  keep.push({ x: 150, z: 84.6, r: 0, hx: 7.4, hz: 7.6, yaw: 0 });

  // ------------------------------------------------ the foot of the old wire: an A-frame, a back stay, bales to land in
  const WY = 1.126; // the line of the wire, hill to homestead
  d.place(PRUITT_WIRE.x, PRUITT_WIRE.z, WY, (m) => {
    const H = PRUITT_WIRE.h;
    for (const sx of [-1, 1]) {
      m.rod([sx * 1.15, -0.6, 0], [sx * 0.07, H + 0.25, 0], 0.11, 0.08, 6, vary(WOOD.dark, 0.9, 0.2), 0);
      m.blob(sx * 1.2, 0.08, 0.25, 0.3, 0.2, 0.28, 5, 2, vary(STONE, 0.7, 0.3), 0);
    }
    m.rod([-0.62, H * 0.5, 0], [0.62, H * 0.5, 0], 0.06, 0.06, 5, vary(WOOD.grey, 0.8, 0.2), 0);
    m.cyl(0, H - 0.2, H + 0.08, 0, 0.14, 0.14, 6, ROPE, 0);
    m.box(0, H, -0.14, 0.12, 0.12, 0.2, IRON, 0.5);
    // the back stay to a deadman under a heap of stones
    m.rod([0, H, 0], [0, 0.1, 3.1], 0.02, 0.02, 4, IRON, 0.5);
    tbox(m, 0, 0.1, 3.1, 0.9, 0.2, 0.2, WOOD.dark);
    for (const [sx, sz] of [
      [-0.3, 3.0],
      [0.3, 3.25],
      [0, 3.4],
    ] as [number, number][])
      m.blob(sx, 0.16, sz, 0.3, 0.2, 0.26, 5, 2, vary(STONE, 0.7, 0.3), 0);
    // insulators left on a stub cross-arm from when this was the company's line
    tbox(m, 0, H - 0.75, 0.03, 1.1, 0.09, 0.09, WOOD.dark);
    for (const sx of [-0.45, 0.45]) m.cyl(sx, H - 0.7, H - 0.56, 0.03, 0.04, 0.03, 5, 0x8fb0a4, 0.8);
    lantern(d, m, 0.5, H - 1.05, 0.03, true, 10);
    // the landing: bales and an old tick mattress
    hayBale(m, -0.3, 0, -1.3, 0.1);
    hayBale(m, 0.75, 0, -1.2, -0.15);
    hayBale(m, 0.2, 0.46, -1.25, 0.05);
    m.box(0.2, 0.16, -2.2, 1.2, 0.2, 0.9, vary(0xb8a888, 0.85, 0.15), 0);
    for (let i = 0; i < 4; i++) m.box(-0.3 + i * 0.34, 0.265, -2.2, 0.05, 0.01, 0.9, 0x5a6a8a, 0);
  });
  {
    const c = Math.cos(WY);
    const s = Math.sin(WY);
    const y = g.heightAt(PRUITT_WIRE.x, PRUITT_WIRE.z);
    for (const sx of [-1, 1]) d.post(PRUITT_WIRE.x + sx * 1.0 * c, y, PRUITT_WIRE.z - sx * 1.0 * s, 0.14, 1.2);
    d.solid(PRUITT_WIRE.x, PRUITT_WIRE.z, WY, y, 0.2, 0.45, -1.25, 1.0, 0.45, 0.35);
  }

  // ------------------------------------------------ the cow shed east of the range, the one cow they did not get
  const CX = 159.8;
  const CZ = 84.4;
  shed(d, CX, CZ, W, { w: 4.8, dep: 3.4, hf: 2.75, hb: 2.1, wall: vary(WOOD.raw, 0.9, 0.1), front: 'open' });
  d.place(CX, CZ, W, (m) => {
    // the manger along the back wall, racked with hay
    tbox(m, 0, 0.62, -3.02, 4.2, 0.08, 0.6, vary(WOOD.raw, 0.75, 0.2));
    tbox(m, 0, 0.42, -2.74, 4.2, 0.5, 0.06, vary(WOOD.raw, 0.8, 0.2));
    for (const sx of [-2.0, 0, 2.0]) tbox(m, sx, 0.3, -2.76, 0.09, 0.7, 0.09, WOOD.dark);
    m.blob(-0.5, 0.82, -3.0, 1.5, 0.26, 0.26, 7, 2, vary(HAY, 0.9, 0.2), 0);
    cow(m, -0.7, 0, -1.6, Math.PI, 0x8a5434, 0xe2d8c8);
    // the stool and pail, the tether
    m.cyl(0.35, 0.3, 0.36, -1.4, 0.17, 0.17, 7, WOOD.raw, 0);
    for (let k = 0; k < 3; k++) m.rod([0.35, 0.3, -1.4], [0.35 + Math.cos(k * 2.1) * 0.16, 0, -1.4 + Math.sin(k * 2.1) * 0.16], 0.02, 0.02, 3, WOOD.dark, 0);
    m.cyl(0.05, 0, 0.28, -0.9, 0.13, 0.16, 8, 0x8a9098, 0.6);
    m.cyl(0.05, 0.24, 0.25, -0.9, 0.14, 0.14, 8, 0xe8e2d4, 0.3);
    m.rod([-0.7, 0.9, -2.74], [-0.7, 0.75, -2.5], 0.012, 0.012, 3, ROPE, 0);
    // hay in the dry corner, a fork, a lantern on the beam
    hayHeap(m, 1.6, 0, -2.3, 0.8, 1.0);
    hayBale(m, 1.7, 0, -0.9, 0.2);
    m.rod([2.1, 0, -1.4], [2.2, 1.7, -1.9], 0.022, 0.022, 4, WOOD.tan, 0);
    lantern(d, m, -1.4, 2.4, 0.0, true, 9);
    // nine tally marks chalked on the post, eight struck through
    for (let i = 0; i < 9; i++) m.box(2.2 - 0.001, 1.5 - i * 0.07, 0.01, 0.1, 0.014, 0.012, 0xe6e2d6, 0);
    // the muck heap and barrow round the side
    m.blob(-3.4, 0.2, -1.6, 0.9, 0.42, 0.75, 6, 2, 0x4a3626, 0);
    m.push().translate(-3.6, 0, 0.2).rotate(0, 0.5, 0);
    m.taper(0, 0.5, 0, 0.7, 0.34, 1.0, 1.25, 1.15, vary(WOOD.raw, 0.75, 0.2), 0);
    wheel(m, 0, 0.26, 0.66, 0.26, 0, 0);
    for (const sx of [-1, 1]) {
      m.rod([sx * 0.3, 0.42, -0.4], [sx * 0.36, 0.62, -1.3], 0.025, 0.025, 4, WOOD.grey, 0);
      tbox(m, sx * 0.3, 0.18, -0.35, 0.05, 0.36, 0.05, WOOD.dark);
    }
    m.pop();
  });
  d.solid(CX, CZ, W, g.heightAt(CX, CZ), 0, 0.4, -3.0, 2.1, 0.45, 0.34);
  d.solid(CX, CZ, W, g.heightAt(CX, CZ), -0.7, 0.7, -1.5, 0.4, 0.7, 1.1);
  keep.push({ x: 161.4, z: 84, r: 0, hx: 3.4, hz: 5.2, yaw: 0 });
  d.place(161.2, 78.9, 0.8, (m) => {
    hayStack(m, 1.5, 2.3);
    m.blob(1.3, 0.14, 0.9, 0.7, 0.26, 0.6, 6, 2, shade(HAY, 0.74), 0);
  });
  d.post(161.2, g.heightAt(161.2, 78.9), 78.9, 1.3, 1.8);
  keep.push({ x: 161.2, z: 78.9, r: 2.6 });
}

// ====================================================================== the Hollis homestead

/** An apple tree in fruit: a forked trunk and three clumps. */
function appleTree(m: MeshBuilder, seed: number, s = 1): void {
  const r = new Rng(seed * 131 + 7);
  const bark: Col = 0x5a4636;
  m.rod([0, -0.2, 0], [0.1 * s, 1.3 * s, 0.05], 0.14 * s, 0.1 * s, 5, bark, 0);
  for (const [x, y, z, q] of [
    [-0.6, 2.2, 0.2, 0.95],
    [0.65, 2.45, -0.3, 1.0],
    [0.1, 2.95, 0.45, 0.8],
  ] as [number, number, number, number][]) {
    m.rod([0.1 * s, 1.25 * s, 0.05], [x * s * 0.8, (y - 0.3) * s, z * s * 0.8], 0.07 * s, 0.04 * s, 4, bark, 0);
    m.blob(x * s, y * s, z * s, q * s, q * 0.72 * s, q * 0.95 * s, 6, 3, shade(0x5d7a3c, 0.82 + 0.3 * r.next()), 0);
    for (let k = 0; k < 5; k++) {
      const a = r.next() * Math.PI * 2;
      m.blob(x * s + Math.cos(a) * q * s * 0.86, y * s - q * 0.3 * s + (r.next() - 0.5) * 0.5 * s, z * s + Math.sin(a) * q * s * 0.82, 0.075, 0.075, 0.075, 4, 2, k % 3 ? 0xb8402a : 0xc9a03a, 0.3);
    }
  }
}

/**
 * The Hollis place on the High Rim: a whitewashed cabin with Ruth's blue door,
 * up on a stone base where the ground falls away, the storm cellar the family
 * went down into, the orchard, the windmill, and the Tin Hand's leavings in
 * the yard.
 */
function buildHollis(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const HX = 295.5;
  const HZ = 424;
  const YAW = -0.87; // the porch looks south-west down the slope
  const FL = 1.15;
  const Wd = 7.2;
  const Dp = 5.2;
  const PD = 2.0;
  const BLUE: Col = 0x3d6a92;
  const WHITE: Col = 0xd6ccb2;
  const c = Math.cos(YAW);
  const s = Math.sin(YAW);
  const at = (lx: number, lz: number): [number, number] => [HX + lx * c + lz * s, HZ - lx * s + lz * c];
  const gy = g.heightAt(HX, HZ);
  house(d, HX, HZ, YAW, {
    w: Wd,
    dep: Dp,
    h: FL + 2.55,
    fl: FL,
    pitch: 0.55,
    style: 'clap',
    wall: WHITE,
    trim: shade(BLUE, 0.8),
    roof: SHINGLE,
    door: BLUE,
    porch: PD,
    porchH: 2.25,
    rail: true,
    steps: [-0.9],
    front: [
      { u: -0.9, k: 'door', w: 0.95 },
      { u: 1.7, k: 'win', lit: 2, w: 1.0 },
    ],
    left: [{ u: 0.2, k: 'win', lit: 1, w: 0.9 }],
    back: [{ u: -1.6, k: 'win', lit: 0, w: 0.9 }],
  });
  d.place(
    HX,
    HZ,
    YAW,
    (m) => {
      // the stone base: three courses under the walls and the porch
      const course = (x0: number, z0: number, x1: number, z1: number, seed: number): void => {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.round(len / 0.85);
        const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
        const r = new Rng(seed);
        for (let row = 0; row < 3; row++) {
          const h = (FL + 0.9) / 3;
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5 + (row % 2 ? 0.25 : -0.25) * (k > 0 && k < n - 1 ? 1 : 0)) / n;
            mbox(m, x0 + (x1 - x0) * t, -0.9 + (row + 0.5) * h, z0 + (z1 - z0) * t, alongX ? len / n - 0.04 : 0.46, h - 0.04, alongX ? 0.46 : len / n - 0.04, shade(STONE, 0.72 + 0.4 * r.next()));
          }
        }
      };
      const hw = Wd / 2 - 0.1;
      course(-hw, -Dp + 0.1, hw, -Dp + 0.1, 11);
      course(hw, -Dp + 0.1, hw, PD - 0.15, 12);
      course(hw, PD - 0.15, -hw, PD - 0.15, 13);
      course(-hw, PD - 0.15, -hw, -Dp + 0.1, 14);
      // a boarded landing over the step, and what is on the porch
      tbox(m, -0.9, FL - 0.03, PD + 0.24, 1.9, 0.06, 0.52, vary(WOOD.grey, 0.8, 0.15));
      lantern(d, m, 0.3, FL + 2.0, PD - 0.3, true, 12);
      rockingChair(m, 2.3, FL, 0.9, -0.5);
      // a chair kicked over, a rifle by the door, bottles along the rail: the Tin Hand have the house
      m.push().translate(0.6, FL + 0.22, 1.2).rotate(1.5, 0.6, 0);
      tbox(m, 0, 0.44, 0, 0.42, 0.04, 0.42, WOOD.tan);
      for (const sx of [-0.18, 0.18]) for (const sz of [-0.18, 0.18]) tbox(m, sx, sz < 0 ? 0.5 : 0.22, sz, 0.04, sz < 0 ? 1.0 : 0.44, 0.04, WOOD.dark);
      m.pop();
      m.rod([-1.6, FL, 0.12], [-1.55, FL + 1.25, 0.05], 0.022, 0.018, 4, 0x2c201a, 0.3);
      for (let k = 0; k < 5; k++) m.cyl(1.0 + k * 0.42, FL + 1.02, FL + 1.26, PD - 0.14, 0.04, 0.03, 5, k % 2 ? 0x4a5a3a : 0x6a4a2a, 0.7);
      // a board swing on the porch beam for the children
      for (const sx of [-0.28, 0.28]) m.rod([-2.6 + sx, FL + 2.2, PD - 0.5], [-2.6 + sx, FL + 0.55, PD - 0.5], 0.012, 0.012, 3, ROPE, 0);
      tbox(m, -2.6, FL + 0.53, PD - 0.5, 0.7, 0.04, 0.22, WOOD.tan);
    },
    gy,
  );
  d.solid(HX, HZ, YAW, gy, -0.9, FL - 0.1, PD + 0.24, 0.95, 0.1, 0.26);
  {
    const [sx, sz] = at(-0.9, PD + 0.5);
    stairs(d, sx, sz, YAW, gy + FL, 1.8, 10);
    const [kx, kz] = at(0, -1.2);
    keep.push({ x: kx, z: kz, r: 0, hx: Wd / 2 + 1.2, hz: Dp / 2 + 2.6, yaw: YAW });
    const [cx, cz] = at(Wd / 2, -2.6);
    stoneChimney(d, cx, cz, YAW + Math.PI / 2, { shoulder: FL + 2.3, top: FL + 5.4, smoke: false });
  }
  // the woodpile and the block against the north-west wall
  {
    const [wx, wz] = at(-Wd / 2 - 0.55, -2.4);
    d.place(wx, wz, YAW + Math.PI / 2, (m) => woodpile(m, 2.8, 4));
    d.solid(wx, wz, YAW + Math.PI / 2, g.heightAt(wx, wz), 0, 0.5, 0, 1.4, 0.5, 0.3);
    const [bx, bz] = at(-Wd / 2 - 2.4, 0.4);
    d.place(bx, bz, 0, (m) => choppingBlock(m, 0, 0));
    d.post(bx, g.heightAt(bx, bz), bz, 0.3, 0.5);
  }

  // ------------------------------------------------ the storm cellar: the door faces the yard, shut from inside
  const CX = 306.7;
  const CZ = 430.0;
  rootCellar(d, CX, CZ, W, { len: 5.2, door: shade(BLUE, 0.75), lit: false });
  d.place(CX, CZ, W, (m) => {
    // scratches of light under the door, a lantern left cold on its hook, a doll dropped on the way down
    m.box(0, 0.05, 0.3, 0.9, 0.02, 0.05, GLASS_DIM, 0);
    m.blob(0.9, 0.08, 1.3, 0.07, 0.07, 0.07, 5, 2, 0xd8b890, 0);
    m.box(0.9, 0.05, 1.12, 0.12, 0.06, 0.26, 0x9a3a3a, 0);
    // the Tin Hand tried the door: a pry bar, an axe sunk in the frame
    m.rod([-0.8, 0.03, 0.9], [-0.1, 0.06, 1.5], 0.018, 0.018, 4, IRON, 0.6);
    m.rod([0.55, 1.0, 0.3], [0.9, 1.5, 0.75], 0.022, 0.022, 4, WOOD.tan, 0);
    m.box(0.55, 1.0, 0.28, 0.05, 0.2, 0.14, IRON, 0.6);
  });
  keep.push({ x: CX + 2.6, z: CZ, r: 4.2 });

  // ------------------------------------------------ the orchard: nine trees in a paling, the gate left open
  const trees: [number, number, number][] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) trees.push([301.1 + i * 2.5 + (j % 2) * 0.2, 435.1 + j * 2.5 + (i % 2) * 0.15, 0.82 + ((i * 3 + j * 5) % 4) * 0.07]);
  trees.forEach(([x, z, sc], k) => {
    if (k === 4) {
      // one cut down for firewood by the visitors
      d.place(x, z, 0.7, (m) => {
        m.cyl(0, -0.1, 0.35, 0, 0.15, 0.13, 6, 0x5a4636, 0);
        m.cyl(0, 0.35, 0.36, 0, 0.13, 0.13, 6, 0xc9b088, 0);
        m.rod([0.3, 0.12, 0.2], [1.9, 0.2, 0.9], 0.1, 0.06, 5, 0x5a4636, 0);
        m.blob(2.2, 0.4, 1.0, 0.7, 0.4, 0.6, 6, 3, shade(0x5d7a3c, 0.7), 0);
      });
      return;
    }
    d.place(x, z, k * 1.7, (m) => appleTree(m, k + 1, sc));
    d.post(x, g.heightAt(x, z), z, 0.16, 1.4);
  });
  paling(
    d,
    [
      [301.5, 433.5],
      [307.4, 433.5],
      [307.4, 441.4],
      [299.5, 441.4],
      [299.5, 433.5],
      [300.0, 433.5],
    ],
    1.2,
    [],
    WHITE,
  );
  d.place(303.4, 436.4, 0.4, (m) => {
    // the picking ladder, baskets, windfalls
    for (const sx of [-0.22, 0.22]) m.rod([sx, 0, 0.9], [sx * 0.7, 2.5, 0], 0.03, 0.03, 4, WOOD.grey, 0);
    for (let k = 1; k < 8; k++) m.rod([-0.22 + k * 0.008, k * 0.31, 0.9 - k * 0.112], [0.22 - k * 0.008, k * 0.31, 0.9 - k * 0.112], 0.018, 0.018, 3, WOOD.tan, 0);
    for (const [bx, bz, full] of [
      [0.9, 1.4, true],
      [1.5, 1.1, false],
      [-1.6, 2.6, true],
    ] as [number, number, boolean][]) {
      m.cyl(bx, 0, 0.3, bz, 0.2, 0.27, 8, 0xa88a58, 0);
      if (full) for (let k = 0; k < 6; k++) m.blob(bx + Math.cos(k) * 0.12, 0.31, bz + Math.sin(k) * 0.12, 0.07, 0.07, 0.07, 4, 2, k % 3 ? 0xb8402a : 0xc9a03a, 0.3);
    }
    const r = new Rng(77);
    for (let k = 0; k < 16; k++) m.blob(-2.2 + r.next() * 5.5, 0.05, -1.4 + r.next() * 5.4, 0.065, 0.06, 0.065, 4, 2, k % 3 ? 0xa8382a : 0xb89a3a, 0.2);
  });
  keep.push({ x: 303.4, z: 437.4, r: 0, hx: 4.4, hz: 4.4, yaw: 0 });

  // ------------------------------------------------ the windmill and its tank above the house
  ranchWindmill(d, 289.5, 416.5, 0.5, 9.5);
  d.place(292.1, 418.0, 0, (m) => stockTank(m, 1.25, 0.75));
  d.post(292.1, g.heightAt(292.1, 418.0), 418.0, 1.3, 0.8);
  keep.push({ x: 290.5, z: 417.2, r: 4.4 });

  // ------------------------------------------------ the barn: a tin-roofed shed, the cow gone, the Tin Hand's horses' rail
  shed(d, 284.5, 427.4, E, { w: 6.2, dep: 4.4, hf: 3.3, hb: 2.5, wall: 0x8a4a34, front: 'door', doorU: -1.2 });
  d.place(284.5, 427.4, E, (m) => {
    lantern(d, m, 1.6, 2.5, 0.3, true, 10);
    m.box(1.6, 2.72, 0.16, 0.05, 0.05, 0.34, IRON, 0.4);
    hayBale(m, 2.2, 0, 1.2, 0.3);
    hayBale(m, 2.4, 0.42, 1.25, 0.1);
    hayBale(m, 1.2, 0, 1.6, -0.5);
    m.push().translate(-2.4, 0, 1.2).rotate(0, 0.4, 0);
    hayStack(m, 1.1, 1.5);
    m.pop();
    // a pitchfork, a milk pail, a feed sack
    m.rod([0.3, 0, 0.3], [0.2, 1.7, 0.06], 0.02, 0.018, 4, WOOD.tan, 0);
    m.cyl(-0.6, 0, 0.3, 0.6, 0.14, 0.17, 7, TIN, 0.6);
    sack(m, -0.2, 0, 0.9, 0.4);
  });
  d.solid(284.5, 427.4, E, g.heightAt(284.5, 427.4), 2.0, 0.45, 1.3, 1.0, 0.45, 0.5);
  d.post(284.5 + 1.2, g.heightAt(285.7, 429.8), 427.4 + 2.4, 1.0, 1.4);
  keep.push({ x: 283.4, z: 427.4, r: 0, hx: 4.4, hz: 4.6, yaw: 0 });
  d.place(289.2, 432.4, 1.9, (m) => {
    hitchingPost(m, 0, 0, 0, 3.0);
    trough(m, 0.2, 1.1, 0.05);
    saddle(m, -0.8, 1.02, 0, 0.2, 0x4f6478);
  });
  d.solid(289.2, 432.4, 1.9, g.heightAt(289.2, 432.4), 0, 0.6, 0, 1.6, 0.6, 0.1);
  d.solid(289.2, 432.4, 1.9, g.heightAt(289.2, 432.4), 0.2, 0.3, 1.1, 1.1, 0.4, 0.38);

  // ------------------------------------------------ the yard: wash still on the line, a cold fire where the gang cooked Ruth's hens
  d.place(293.0, 431.6, 0.9, (m) => washLine(m, 6.2, 0.0));
  d.post(293.0 + Math.sin(0.9 + Math.PI / 2) * 3.1, g.heightAt(295, 430), 431.6 + Math.cos(0.9 + Math.PI / 2) * 3.1, 0.08, 2);
  d.place(297.8, 428.6, 0, (m) => {
    for (let k = 0; k < 8; k++) m.blob(Math.cos(k * 0.79) * 0.5, 0.07, Math.sin(k * 0.79) * 0.5, 0.17, 0.12, 0.15, 5, 2, shade(STONE, 0.6 + 0.3 * (k % 2)), 0);
    m.blob(0, 0.05, 0, 0.36, 0.06, 0.36, 7, 2, 0x2a2420, 0);
    for (let k = 0; k < 3; k++) m.rod([Math.cos(k * 2.1) * 0.3, 0.06, Math.sin(k * 2.1) * 0.3], [-Math.cos(k * 2.1) * 0.25, 0.14, -Math.sin(k * 2.1) * 0.25], 0.05, 0.04, 4, 0x1c1714, 0);
    // feathers, bottles, a pair of upturned crates
    for (let k = 0; k < 9; k++) m.box(0.9 + Math.cos(k * 1.9) * 0.6, 0.015, 0.4 + Math.sin(k * 2.3) * 0.7, 0.1, 0.004, 0.04, 0xe8e0d0, 0);
    for (let k = 0; k < 4; k++) m.cyl(-0.9 + k * 0.16, 0, 0.24, 0.8 + (k % 2) * 0.2, 0.04, 0.03, 5, k % 2 ? 0x4a5a3a : 0x6a4a2a, 0.7);
    crate(m, -1.3, -0.5, 0, 0.55, 0.4);
    crate(m, 1.4, -0.9, 0, 0.5, -0.3);
  });
  keep.push({ x: 297.8, z: 428.6, r: 2.2 });
  // the hen run by the barn, door torn off, empty
  paling(
    d,
    [
      [287.6, 421.6],
      [283.2, 421.6],
      [283.2, 418.4],
      [287.6, 418.4],
      [287.6, 420.4],
    ],
    1.3,
    [],
    WOOD.grey,
  );
  d.place(284.4, 419.6, 0.2, (m) => henHouse(m));
  d.solid(284.4, 419.6, 0.2, g.heightAt(284.4, 419.6), 0, 0.6, 0, 0.8, 0.7, 0.6);
  keep.push({ x: 285.4, z: 420, r: 3 });

  // ------------------------------------------------ the cider stand under the orchard fence: where Hollis does his trade (he stands at 303.2, 431.4)
  {
    const SX = 303.6;
    const SZ = 432.75;
    const sy = g.heightAt(SX, SZ);
    d.place(
      SX,
      SZ,
      Math.PI,
      (m) => {
        // local +z is north, into the yard; +x is west
        // the trestle table: two boards on sawhorses, a cloth half off it
        for (const sx of [-0.85, 0.85]) {
          for (const sz of [-0.28, 0.28]) m.rod([sx, 0, sz * 1.5], [sx, 0.8, sz * 0.5], 0.035, 0.035, 4, WOOD.grey, 0);
          tbox(m, sx, 0.8, 0, 0.09, 0.07, 0.6, WOOD.grey);
        }
        for (const sz of [-0.17, 0.17]) tbox(m, 0, 0.87, sz, 2.5, 0.05, 0.32, shade(WOOD.tan, sz > 0 ? 0.95 : 1.1));
        m.box(0.5, 0.9, 0.02, 1.1, 0.012, 0.7, 0xb8ae96, 0);
        m.box(0.5, 0.72, 0.36, 1.1, 0.36, 0.012, 0xa89e86, 0);
        // stone jugs, tin cups, a bushel of apples, a cheese under a cloth, the cash tin
        for (const [jx, jz, s] of [
          [-0.95, 0.05, 1],
          [-0.68, -0.1, 0.85],
          [-0.45, 0.08, 1.1],
        ] as V3[]) {
          m.cyl(jx, 0.9, 0.9 + 0.3 * s, jz, 0.1 * s, 0.085 * s, 7, shade(0x8a6a48, 0.8 + 0.3 * s), 0.3);
          m.cyl(jx, 0.9 + 0.3 * s, 0.9 + 0.4 * s, jz, 0.04 * s, 0.035 * s, 5, 0x5a4636, 0.3);
        }
        for (let k = 0; k < 4; k++) m.cyl(-0.1 + k * 0.13, 0.9, 0.98, -0.14 + (k % 2) * 0.1, 0.04, 0.035, 6, TIN, 0.6);
        m.cyl(0.55, 0.91, 1.12, 0.0, 0.2, 0.26, 8, 0xa88a58, 0);
        for (let k = 0; k < 7; k++) m.blob(0.55 + Math.cos(k * 0.9) * 0.13, 1.14 + (k % 2) * 0.03, Math.sin(k * 0.9) * 0.13, 0.07, 0.07, 0.07, 4, 2, k % 3 ? 0xb8402a : 0xc9a03a, 0.3);
        m.cyl(1.0, 0.91, 1.02, 0.08, 0.14, 0.14, 8, 0xd8c070, 0.2);
        m.box(0.2, 0.95, 0.12, 0.2, 0.09, 0.13, 0x4f6478, 0.5);
        // the press: a screw in a stout frame over a slatted tub, the pomace heaped by it, a keg under the spout
        m.push().translate(-2.25, 0, -0.1);
        for (const sx of [-0.45, 0.45]) tbox(m, sx, 0.85, 0, 0.12, 1.7, 0.14, WOOD.dark);
        tbox(m, 0, 1.72, 0, 1.14, 0.14, 0.18, WOOD.dark);
        tbox(m, 0, 0.3, 0, 1.2, 0.1, 0.7, WOOD.dark);
        m.cyl(0, 0.35, 0.95, 0, 0.36, 0.4, 10, 0x9a7450, 0);
        for (const y of [0.5, 0.82]) m.cyl(0, y, y + 0.04, 0, 0.415, 0.415, 10, IRON, 0.4);
        m.cyl(0, 0.95, 1.0, 0, 0.3, 0.3, 8, WOOD.dark, 0);
        m.cyl(0, 1.0, 1.95, 0, 0.045, 0.045, 6, IRON, 0.5);
        m.rod([-0.5, 1.9, 0.1], [0.5, 1.9, -0.1], 0.03, 0.03, 4, IRON, 0.5);
        m.rod([0, 0.36, 0.36], [0, 0.3, 0.6], 0.03, 0.03, 4, TIN, 0.5);
        m.cyl(0, 0, 0.36, 0.72, 0.16, 0.18, 8, 0x6a5038, 0);
        m.blob(-0.85, 0.1, 0.5, 0.4, 0.16, 0.34, 6, 2, 0x8a7a3a, 0);
        m.pop();
        // a lamp on a crook over the table, and the price chalked on a slate hung from the pales
        m.rod([1.5, 0, -0.3], [1.5, 2.2, -0.3], 0.04, 0.035, 4, WOOD.grey, 0);
        m.rod([1.5, 2.2, -0.3], [1.15, 2.3, -0.2], 0.025, 0.025, 4, IRON, 0.4);
        lantern(d, m, 1.15, 2.02, -0.2, true, 11);
        m.box(0.1, 1.0, -0.62, 1.5, 0.5, 0.03, 0x24262a, 0);
        d.sign(m, 'Cider 5c', 0.1, 1.0, -0.6, 1.4, 0.42, { bg: '#24262a', ink: '#e8e0d0', border: '#5a5a5a', sub: 'Apples · Eggs · Ask Ruth' });
        // empties and a full keg waiting, windfalls in a crate
        m.cyl(1.9, 0, 0.5, 0.4, 0.2, 0.2, 8, 0x6a5038, 0);
        for (const y of [0.1, 0.38]) m.cyl(1.9, y, y + 0.03, 0.4, 0.21, 0.21, 8, IRON, 0.4);
        crate(m, 1.25, 0.5, 0, 0.5, 0.2, WOOD.tan);
        for (let k = 0; k < 5; k++) m.blob(1.15 + (k % 3) * 0.1, 0.52, 0.42 + (k % 2) * 0.12, 0.065, 0.065, 0.065, 4, 2, k % 2 ? 0xb8402a : 0xc9a03a, 0.3);
      },
      sy,
    );
    d.solid(SX, SZ, Math.PI, sy, 0, 0.45, 0, 1.25, 0.45, 0.3);
    d.solid(SX, SZ, Math.PI, sy, -2.25, 0.9, -0.1, 0.6, 0.9, 0.4);
    d.post(SX - 1.9, sy, SZ - 0.4, 0.22, 0.5);
    keep.push({ x: SX + 0.6, z: SZ, r: 3.2 });
  }

  // ------------------------------------------------ the gate on the track up from the rim, and the fence either side
  ranchGate(d, 291, 440.2, -Math.PI / 4, 'Hollis', 'Apples · Cider · Eggs');
  poleFence(d, posts([[288.4, 437.6], [284.6, 434.6], [280.4, 432.4]], 2.5), { rails: [0.5, 1.0], postH: 1.35 });
  poleFence(d, posts([[293.6, 442.8], [296.8, 444.2]], 2.5), { rails: [0.5, 1.0], postH: 1.35 });
  keep.push({ x: 291, z: 440.2, r: 4.2 });
}

// ====================================================================== the Needles camp

/** The drovers' camp in the pocket under the Needles, and the telegraph line rider's shack at its mouth. */
function buildNeedlesCamp(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // ---- the fire, with the coffee on and nobody at it
  d.place(426.4, 52.4, 0, (m) => {
    campfire(d, m, 0, 0);
    for (const sx of [-0.8, 0.8]) m.rod([sx, 0, 0.1], [sx * 0.95, 1.1, 0.05], 0.03, 0.025, 4, WOOD.dark, 0);
    m.rod([-0.78, 1.05, 0.05], [0.78, 1.05, 0.05], 0.016, 0.016, 3, IRON, 0.4);
    m.rod([0, 1.05, 0.05], [0, 0.6, 0.05], 0.008, 0.008, 3, IRON, 0.4);
    m.cyl(0, 0.36, 0.6, 0.05, 0.13, 0.1, 7, 0x3a3e44, 0.6);
    // log seats, tin plates, a Dutch oven
    for (const [a, len] of [
      [0.5, 2.0],
      [2.4, 1.7],
      [4.2, 1.9],
    ] as [number, number][]) {
      const cx = Math.cos(a) * 1.9;
      const cz = Math.sin(a) * 1.9;
      m.rod([cx - (Math.sin(a) * len) / 2, 0.2, cz + (Math.cos(a) * len) / 2], [cx + (Math.sin(a) * len) / 2, 0.2, cz - (Math.cos(a) * len) / 2], 0.2, 0.18, 6, vary(0x6a5038, 0.85, 0.2), 0);
    }
    m.cyl(0.9, 0, 0.2, -0.7, 0.2, 0.18, 8, IRON, 0.5);
    for (let k = 0; k < 3; k++) m.cyl(-0.9 + k * 0.3, 0.02, 0.04, 1.0 + (k % 2) * 0.2, 0.12, 0.12, 7, TIN, 0.6);
  });
  keep.push({ x: 426.4, z: 52.4, r: 3.2 });
  // ---- two tents and a fly
  d.place(421.8, 50.4, 0.9, (m) => tent(m, 0, 0, 0, 0xcfc3a4));
  d.solid(421.8, 50.4, 0.9, g.heightAt(421.8, 50.4), 0, 0.7, 0, 1.3, 0.7, 1.5);
  d.place(430.8, 49.8, -0.5, (m) => tent(m, 0, 0, 0, 0xb8ac8c));
  d.solid(430.8, 49.8, -0.5, g.heightAt(430.8, 49.8), 0, 0.7, 0, 1.3, 0.7, 1.5);
  keep.push({ x: 421.8, z: 50.4, r: 2.6 });
  keep.push({ x: 430.8, z: 49.8, r: 2.6 });
  // ---- the remuda's rope corral, saddles on a rail, the grub box
  poleFence(d, posts([[419.6, 52.9], [423.6, 52.7], [423.9, 55.4], [419.8, 55.6], [419.6, 52.9]], 2.1), { rails: [0.6, 1.1], postH: 1.4, col: 0x7c6a56 });
  d.place(421.7, 54.2, 0.3, (m) => {
    hayBale(m, 0, 0, 0, 0.2);
    hayBale(m, 0.9, 0, 0.4, 1.2);
    m.cyl(-1.1, 0, 0.36, -0.6, 0.3, 0.26, 8, TIN, 0.5);
  });
  keep.push({ x: 421.7, z: 54.2, r: 3 });
  d.place(434.2, 53.6, 1.2, (m) => {
    for (const sx of [-1.2, 1.2]) tbox(m, sx, 0.5, 0, 0.1, 1.0, 0.1, WOOD.dark);
    m.rod([-1.4, 1.0, 0], [1.4, 1.0, 0], 0.06, 0.06, 5, WOOD.grey, 0);
    saddle(m, -0.6, 1.04, 0, 0, 0x8c3a2a);
    saddle(m, 0.55, 1.04, 0, 0, 0x4f6478);
    crate(m, 0.2, 1.2, 0, 0.7, 0.3);
    sack(m, -0.9, 0, 1.1, 0.6);
    barrel(m, 1.5, 1.0);
  });
  d.solid(434.2, 53.6, 1.2, g.heightAt(434.2, 53.6), 0, 0.6, 0, 1.4, 0.6, 0.12);
  keep.push({ x: 434.2, z: 53.9, r: 2.4 });

  // ---- the line rider's shack at the mouth of the pocket, wired to the pole outside its door
  const LX = 431.6;
  const LZ = 65.4;
  shed(d, LX, LZ, W, { w: 3.4, dep: 2.8, hf: 2.5, hb: 2.0, wall: vary(WOOD.grey, 0.9, 0.08), front: 'door', doorU: -0.7 });
  d.place(LX, LZ, W, (m) => {
    m.cyl(1.0, 2.1, 3.3, -2.0, 0.08, 0.08, 6, IRON, 0.4);
    m.cyl(1.0, 3.3, 3.42, -2.0, 0.16, 0.07, 6, IRON, 0.4);
    tbox(m, 0.75, 1.45, 0.02, 0.74, 0.66, 0.06, WOOD.dark);
    m.box(0.75, 1.45, 0.045, 0.6, 0.52, 0.03, GLASS_LIT, 0);
    lantern(d, m, -0.1, 2.05, 0.35, true, 10);
    m.box(-0.1, 2.3, 0.2, 0.04, 0.04, 0.34, IRON, 0.4);
    // climbing irons and a belt on a nail, a coil of wire, a box of insulators, the lead-in up to the pole
    m.rod([1.5, 1.6, 0.04], [1.5, 0.9, 0.06], 0.018, 0.018, 3, LEATHER, 0.2);
    m.cyl(-2.2, 0, 0.1, 0.6, 0.34, 0.32, 8, 0x3a3431, 0.3);
    m.cyl(-2.2, 0.1, 0.18, 0.6, 0.3, 0.28, 8, 0x4a4441, 0.3);
    crate(m, 2.3, 0.7, 0, 0.55, 0.2);
    for (let k = 0; k < 4; k++) m.cyl(2.15 + (k % 2) * 0.2, 0.55, 0.67, 0.6 + Math.floor(k / 2) * 0.2, 0.05, 0.035, 5, 0x8fb0a4, 0.85);
    m.rod([1.2, 2.3, 0.02], [0.5, 6.55, 4.0], 0.012, 0.012, 3, 0x3a3431, 0.3);
    // the drop pole
    m.rod([0.5, -0.6, 4.0], [0.5, 6.9, 4.0], 0.13, 0.085, 6, 0x4a3a2c, 0);
    m.box(0.5, 6.5, 4.0, 1.5, 0.1, 0.1, 0x4a3a2c, 0);
    for (const sx of [-0.6, 0.6]) m.cyl(0.5 + sx, 6.55, 6.72, 4.0, 0.05, 0.035, 5, 0x8fb0a4, 0.85);
    for (let k = 0; k < 6; k++) m.box(0.5, 1.4 + k * 0.5, 4.0 + (k % 2 ? 0.14 : -0.14), 0.04, 0.03, 0.14, IRON, 0.4);
    tbox(m, 0.75, 0.42, 0.42, 1.2, 0.06, 0.32, WOOD.grey);
    for (const sx of [-0.5, 0.5]) tbox(m, 0.75 + sx, 0.2, 0.42, 0.06, 0.4, 0.28, WOOD.dark);
  });
  keep.push({ x: LX + 1.4, z: LZ, r: 3.2 });
  d.post(LX - 4.0, g.heightAt(LX - 4.0, LZ + 0.5), LZ + 0.5, 0.16, 3);
  // the drop wire, from the last pole of the line on the ledge down over the camp
  world(d, 434, 55, (m) => {
    const a: [number, number, number] = [LX - 4.0 - 0, g.heightAt(LX - 4.0, LZ + 0.5) + 6.72, LZ + 0.5 + 0.6];
    const b: [number, number, number] = [441.6, g.heightAt(441.6, 44.9) + 7.0, 44.9];
    const n = 12;
    let p = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const q: [number, number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * 1.6 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      m.rod(p, q, 0.014, 0.014, 3, 0x3a3431, 0.3);
      p = q;
    }
  });
}

export function buildRanches(d: Dresser, keep: KeepOut[]): void {
  buildNeedlesCamp(d, keep);
  buildHollis(d, keep);
  rg = new Rng(1873);
  buildLazyK(d, keep);
  buildRimRace(d, keep);
  buildPruitt(d, keep);
}
