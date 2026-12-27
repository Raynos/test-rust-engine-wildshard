// The south workings under the High Rim: Underhalt, the Deep Workings, the Mother Lode.
import { soft } from '../../../cuts/soft.ts';
import { baulk, planks as boards, slab, tbox } from '../props/joinery.ts';
import { stationEquipment } from '../props/rolling-stops.ts';
import * as THREE from 'three';
import type { MeshBuilder, Ring } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { fbm3, hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { nameBoard } from './boards.ts';
import { hopper, kneeBrace, stagePost, stageRail, steps as treads } from './candlewick.ts';
import { luggageTruck } from './halt.ts';
import { house } from './homestead.ts';
import { POINTS, deckFrame, gantry, handWheel, shore, strip, wheelOfLamps } from './underhalt.ts';
import { UNDERHALT_Y, chamber, galleryPath } from '../mines.ts';
import type { Chamber } from '../mines.ts';
import { WOOD, barrel, bench, crate, lanternBody, made, telegraphPole } from '../props/town.ts';
import { cup } from './furniture.ts';
import { bedding, boots } from './used.ts';
import { levelOf } from '../props/packs.ts';
import { nearestTrackS, trackFrame } from '../rail.ts';
import type { KeepOut } from '../scatter.ts';
import { chamberLamps, hang, oreCart, sheave } from './workings.ts';
import { winchStand } from '../props/held.ts';

const TIM: Col = 0x5a4130;
const TIM_D: Col = 0x46321f;
const PLANK: Col = 0x8a6a48;
const IRON: Col = 0x2f2c2a;
const STEEL: Col = 0x5a544e;
const RUST: Col = 0x6a3d2a;
const TIN: Col = 0xb9bec2;
const CONCRETE: Col = 0x8a867c;
const FLAME: Col = [6.5, 3.4, 1.0];
/** Lantern glass, as the north workings have it (mines-north.ts says why it is no brighter). */
const GLASS: Col = [3.0, 2.05, 1.05];
const RED_LENS: Col = [7.0, 0.5, 0.3];
const GREEN_LENS: Col = [0.4, 5.0, 1.6];
const LAMP = 0xffa550;

type V3 = [number, number, number];

/** A steady random number in [0, 1) from any number. */
const R = (n: number): number => hash1(Math.round(n * 131.7) + 977);

// ====================================================================== the shape of the caves
// The bake cuts each chamber as a noisy ellipsoid; the same sum here tells the
// dressing where the walls, the roof and the foot of the slopes really are.

/** Distance into the rock of a chamber's wall at a point (negative in its air). */
export function rockDist(c: Chamber, x: number, y: number, z: number): number {
  const k = Math.hypot((x - c.c[0]) / c.r[0], (y - c.c[1]) / c.r[1], (z - c.c[2]) / c.r[2]);
  return Math.max((k - 1) * Math.min(c.r[0], c.r[1], c.r[2]) + c.noise * fbm3(x / 9, y / 9, z / 9, 2), c.floorY - y);
}

/** Height of the rock under a chamber's air at (x, z): its floor, or the wall where it has begun to climb. NaN outside. */
export function bowlY(c: Chamber, x: number, z: number): number {
  for (let y = c.floorY; y <= c.c[1] + 0.5; y += 0.2) if (rockDist(c, x, y + 0.02, z) < 0) return y;
  return NaN;
}

/** Height of the roof over (x, z), NaN where there is no cave. */
export function roofY(c: Chamber, x: number, z: number): number {
  const b = bowlY(c, x, z);
  if (Number.isNaN(b)) return NaN;
  for (let y = b + 0.4; y < c.c[1] + c.r[1] + 8; y += 0.2) if (rockDist(c, x, y, z) > 0) return y;
  return c.c[1] + c.r[1];
}

/** How far a chamber's air runs from a point along a direction before it meets rock. */
export function reach(c: Chamber, o: V3, dir: V3, max = 70): number {
  for (let t = 0.3; t < max; t += 0.3) if (rockDist(c, o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t) > 0) return t;
  return max;
}

/**
 * A lamp's place, moved toward the middle of its chamber until it hangs in clear air, `clear`
 * metres from any rock. (A lamp set in the wall, or a hand off it, lights the rock round it from
 * behind: the facets it sits against come out black in a ring of light.)
 */
export function inAir(c: Chamber, p: THREE.Vector3, clear = 1.4): THREE.Vector3 {
  const to = new THREE.Vector3(c.c[0] - p.x, c.c[1] - p.y, c.c[2] - p.z).normalize().multiplyScalar(0.3);
  for (let i = 0; i < 40 && rockDist(c, p.x, p.y, p.z) > -clear; i++) p.add(to);
  return p;
}

/** The builder with world x/z as its own x/z and y measured up from `y` (a chamber's floor). */
export function stage(d: Dresser, x: number, z: number, y: number, fn: (m: MeshBuilder) => void): void {
  const m = d.at(x, z, 0, y);
  m.translate(-x, 0, -z);
  fn(m);
  m.pop();
}

/** A colour that shines by itself: the radiance wanted, whatever light falls on it. */
export const emit = (r: number, g: number, b: number): Col => [(r / 5 + 1) / 0.78, (g / 5 + 1) / 0.78, (b / 5 + 1) / 0.78];

/** A square bar from a to b with open ends: half the triangles of a rod, for things made of many short lengths. */
export function tube(m: MeshBuilder, a: V3, b: V3, r: number, col: Col, gloss = 0): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) return;
  m.push().translate(a[0], a[1], a[2]).rotate(Math.acos(dy / len), Math.atan2(dx, dz), 0);
  m.loft(
    [
      { p: [0, 0, 0], rx: r * 1.3, rz: r * 1.3, col, gloss },
      { p: [0, len, 0], rx: r * 1.3, rz: r * 1.3, col, gloss },
    ],
    4,
    false,
    false,
  );
  m.pop();
}

/** A chain (or a rope, or a hose) sagging from a to b in the builder's frame. */
export function sagLine(m: MeshBuilder, a: V3, b: V3, sag: number, r: number, col: Col, seg = 0.5, links = true): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(2, Math.round(L / seg));
  let prev = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    tube(m, prev, p, r, links ? shade(col, i % 2 ? 0.8 : 1.25) : col);
    prev = p;
  }
}

/** World position of a point given in a frame's local space (x right of heading, z along it). */
function loc(f: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}

/** A lantern that glows but lights nothing (the renderer only has eight real lights to spend). */
function spark(m: MeshBuilder, x: number, y: number, z: number, col: Col = FLAME): void {
  lanternBody(m, x, y - 0.06, z, true, 0.11, 1, col);
}

function kinds(d: Dresser): void {
  d.kind(
    'ms_sandbag',
    (m) => {
      // a slumped burlap bag: fat in the middle, pinched at the tied end
      // (a roll of cloth along x, flattened where it lies, its seam down the front and the ear where it was sewn shut)
      const rings: [number, number, number][] = [[-0.335, 0.05, 0.085], [-0.29, 0.1, 0.165], [-0.13, 0.128, 0.205], [0.1, 0.13, 0.21], [0.27, 0.105, 0.17], [0.325, 0.045, 0.1]];
      const n = 9;
      const P = (k: number, i: number): [number, number, number] => {
        const [x, ry, rz] = rings[k]!;
        const a = (i / n) * Math.PI * 2 + 0.2;
        const [c, q] = [Math.cos(a), Math.sin(a)];
        const lump = 1 + 0.09 * (hash1(k * 5.3 + (i % n) * 2.9) - 0.5);
        return [x + 0.02 * (hash1(k * 3.1 + (i % n) * 7.7) - 0.5), 0.118 + Math.max(-0.112, Math.sign(q) * Math.abs(q) ** 0.8 * ry) * lump, Math.sign(c) * Math.abs(c) ** 0.72 * rz * lump];
      };
      for (let k = 0; k + 1 < rings.length; k++)
        for (let i = 0; i < n; i++) {
          const c = shade(0x82745a, 0.9 + 0.2 * hash1(k * 1.9 + i * 4.7));
          const [a, b, e, f] = [P(k + 1, i), P(k + 1, i + 1), P(k, i + 1), P(k, i)];
          const t = (v: number[]): number => 0.56 + 2.1 * v[1]!;
          const at = (v: [number, number, number]): number => m.vert(v[0], v[1], v[2], shade(c, t(v)), 0);
          const [i0, i1, i2, i3] = [at(a), at(b), at(e), at(f)];
          m.tri(i0, i1, i2);
          m.tri(i0, i2, i3);
        }
      m.poly(Array.from({ length: n }, (_, i) => P(0, i)), 0x6e624b, 0);
      m.poly(Array.from({ length: n }, (_, i) => P(rings.length - 1, n - i)), 0x6e624b, 0);
      m.poly([[0.32, 0.09, -0.1], [0.385, 0.075, -0.115], [0.375, 0.12, 0.02], [0.39, 0.1, 0.12], [0.32, 0.12, 0.1]], 0x8c7e62, 0, 0, true);
    },
    'none',
    false,
    90,
  );
  // a packing case with the Tin Hand's mark stencilled on two faces
  d.kind(
    'ms_tincrate',
    (m) => {
      // boards inside a frame of battens, so the faces are not flat
      m.box(0, 0.43, 0, 0.8, 0.84, 0.8, 0x7d6648, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 0.39, 0.43, sz * 0.39, 0.09, 0.86, 0.09, 0x57452f, 0);
      for (const y of [0.05, 0.81]) {
        for (const sz of [-1, 1]) m.box(0, y, sz * 0.41, 0.7, 0.1, 0.04, 0x614d35, 0);
        for (const sx of [-1, 1]) m.box(sx * 0.41, y, 0, 0.04, 0.1, 0.7, 0x614d35, 0);
      }
      // paint has no thickness: the stencil is flat cards a hair off the boards (a seventh of the triangles the same marks cost as blocks)
      const card = (x: number, y: number, w: number, h: number, col: Col, gloss: number): void => {
        m.poly([[x - w / 2, y - h / 2, 0], [x + w / 2, y - h / 2, 0], [x + w / 2, y + h / 2, 0], [x - w / 2, y + h / 2, 0]], col, gloss);
      };
      for (const turn of [0, Math.PI / 2]) {
        // the hand, palm out, in tin paint; a consignment bar under it
        m.push().rotate(0, turn, 0).translate(0.02, 0.4, 0.41);
        card(0, -0.02, 0.25, 0.2, TIN, 0.5);
        for (let k = 0; k < 4; k++) card(-0.096 + k * 0.064, 0.17 + (k === 1 || k === 2 ? 0.035 : k === 3 ? -0.03 : 0), 0.048, 0.22, TIN, 0.5);
        m.push().translate(-0.17, -0.01, 0).rotate(0, 0, 0.75);
        card(0, 0.04, 0.055, 0.19, TIN, 0.5);
        m.pop();
        card(0, -0.22, 0.5, 0.035, 0x2a2420, 0);
        m.pop();
      }
    },
    'none',
    false,
    90,
  );
}

/** A wall of sandbags from (x0, z0) to (x1, z1) standing on y. */
function sandbags(d: Dresser, x0: number, z0: number, x1: number, z1: number, y: number, courses: number, solid = true): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const yw = Math.atan2(-(z1 - z0), x1 - x0);
  const n = Math.max(1, Math.round(len / 0.66));
  for (let c = 0; c < courses; c++) {
    const odd = c % 2;
    for (let i = 0; i < n - odd; i++) {
      const t = (i + 0.5 + odd * 0.5) / n;
      const j = hash1(i * 7.3 + c * 3.1 + x0);
      d.put('ms_sandbag', x0 + (x1 - x0) * t, y + c * 0.235, z0 + (z1 - z0) * t, yw + (j - 0.5) * 0.3, 1, 0.72 + 0.36 * hash1(i * 1.7 + c * 9.1 + z0));
    }
  }
  if (solid) d.solid((x0 + x1) / 2, (z0 + z1) / 2, yw, y, 0, (courses * 0.235) / 2, 0, len / 2, (courses * 0.235) / 2 + 0.05, 0.3);
}

/** Planks side by side filling a rectangle in the builder's frame; `along` is the way the boards run. */
function planks(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, along: 'x' | 'z', seed: number, col: Col = PLANK): void {
  const o = { bw: 0.29, gap: 0.014, th: 0.1, ends: 3, edges: true, under: true, k0: 0.88, k1: 1.02 };
  if (along === 'x') boards(m, [x0, y, z0], [0, 0, z1 - z0], [x1 - x0, 0, 0], shade(col, 0.92), seed, o);
  else boards(m, [x1, y, z0], [x0 - x1, 0, 0], [0, 0, z1 - z0], shade(col, 0.92), seed, o);
}

/** A flight of plank steps from (x, z) at yTop down along `yaw` to yBot. Solid. */
function steps(d: Dresser, x: number, z: number, yaw: number, yTop: number, yBot: number, width: number, rail: -1 | 0 | 1 | 2 = 0): number {
  const n = Math.max(2, Math.round((yTop - yBot) / 0.235));
  const rise = (yTop - yBot) / n;
  const RUN = 0.34;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // (built from its foot, climbing back toward the deck)
      m.push().translate(0, yBot - yTop, (n - 1) * RUN).rotate(0, Math.PI, 0);
      treads(m, n - 1, rise, RUN, width, rail === 0 || rail === 2 ? rail : ((-rail) as -1 | 1), Math.round(x) % 50);
      // a board behind every tread
      for (let i = 0; i < n; i++) slab(m, 0, (i + 0.5) * rise - 0.03, i * RUN + 0.02, width - 0.12, rise - 0.05, 0.02, shade(TIM_D, 1.15 + 0.3 * hash1(i * 2.7 + x)), 'z');
      m.pop();
    },
    yTop,
  );
  for (let i = 1; i < n; i++) {
    const h = yTop - i * rise - yBot;
    d.solid(x, z, yaw, yBot, 0, h / 2, (i - 0.5) * RUN, width / 2, h / 2, RUN / 2 + 0.02);
  }
  return (n - 1) * RUN;
}

/** A run of post-and-rail along local z at x, from z0 to z1, standing on y. */
function railing(m: MeshBuilder, x: number, y: number, z0: number, z1: number, col: Col = TIM): void {
  stageRail(m, [x, y, z0], [x, y, z1], shade(col, 1.2), Math.round(x * 3 + z0 * 5) + 100, 1.6);
}

/** Narrow ore-cart track through points given in the builder's frame. */
function cartTrack(m: MeshBuilder, pts: V3[], seed = 1): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = dz / l;
    const nz = -dx / l;
    for (const s of [-1, 1]) m.rod([a[0] + nx * 0.305 * s, a[1] + 0.14, a[2] + nz * 0.305 * s], [b[0] + nx * 0.305 * s, b[1] + 0.14, b[2] + nz * 0.305 * s], 0.045, 0.045, 4, STEEL, 0.5);
    const len = Math.hypot(dx, b[1] - a[1], dz);
    const nt = Math.max(1, Math.round(len / 0.7));
    for (let k = 0; k < nt; k++) {
      const u = (k + 0.5) / nt;
      m.push().translate(a[0] + dx * u, a[1] + (b[1] - a[1]) * u + 0.05, a[2] + dz * u).rotate(0, Math.atan2(dx, dz), 0);
      tbox(m, 0, 0, 0, 1.05, 0.09, 0.17, shade(TIM_D, 0.8 + 0.4 * hash1(k * 3.1 + i * 7 + seed)));
      m.pop();
    }
  }
}

/** A wagon-wheel of lanterns on a chain from the roof: the motivated source of a big fill light. */
function chandelier(d: Dresser, x: number, y: number, z: number, chain: number, radius: number, color = 0xffb468): void {
  d.place(
    x,
    z,
    hash1(x + z) * 3,
    (m) => {
      // the made one (art/lamps): the chain takes its ring, and its lamps stand on the wheel, just under the light
      if (made(m, 'chandelier', 0, 0.5, 0, 0, [1.25, 1.25, 1.25])) {
        m.rod([0, 0.47, 0], [0, chain, 0], 0.025, 0.025, 4, IRON, 0.3);
      } else wheelOfLamps(m, 1.35, chain, GLASS);
    },
    y,
  );
  d.lamps.push({ pos: new THREE.Vector3(x, y - 0.4, z), color, radius, flicker: 0.05 });
}

// ====================================================================== Underhalt

function underhalt(d: Dresser): void {
  const FY = UNDERHALT_Y;
  const sm = nearestTrackS(317, 478);
  stationEquipment(d, sm, 1);
  const f = trackFrame(sm);
  // In the track's frame local +x is north (into the cavern) and +z is east along the line.
  const fl = FY - f.y; // the cavern floor
  const DECK = 1.15; // above the rail: level with the cars' end platforms
  const top = f.y + DECK;
  const SEG = 3.75;

  // ---- the trackside strip follows the line, a hand's width off the cars
  d.place(f.x, f.z, f.yaw, (m) => strip(m, f, sm, { edge: 1.95, back: 6.24, half: SEG * 2, y: DECK, floor: fl, against: [-3.4, 7.5] }), f.y);
  for (let i = 0; i < 4; i++) {
    const fs = trackFrame(sm + (i - 1.5) * SEG);
    d.solid(fs.x, fs.z, fs.yaw, fs.y, 4.1, (DECK + fl) / 2, 0, 2.15, (DECK - fl) / 2, SEG / 2 + 0.02);
  }

  // ---- the freight deck behind it
  const X0 = 6.2;
  const X1 = 11.8;
  const Z0 = -3.4;
  const Z1 = 7.5;
  const STAIR_Z = 2.2; // main stairs, off the north edge toward the shaft
  const STAIR_W = 3.2;
  const ESTAIR_X = 7.4; // side stairs, off the east end toward the yard
  const HUT = [9.9, -1.75] as const; // the telegraph hut, at the west end of the deck
  {
    const [hx, hz] = loc(f, HUT[0], HUT[1] + 1.45);
    house(d, hx, hz, f.yaw, {
      w: 3.2, dep: 2.9, h: 2.7, fl: 0.3, y: top - 0.3, onDeck: true, gable: 'front', pitch: 0.7, style: 'board', wall: WOOD.tan, trim: 0x4f6b54, door: 0x3d5a4a, tin: true, paint: 0x5a4c46, age: 0.7, seed: 23,
      front: [{ k: 'door', u: 0 }],
      left: [{ k: 'win', u: 0, w: 1.1, h: 1.0, y: 1.0, lit: 2 }],
      right: [{ k: 'win', u: 0, w: 1.1, h: 1.0, y: 1.0, lit: 2 }],
    });
  }
  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      planks(m, X0, X1, Z0, Z1, DECK, 'x', 3.3);
      deckFrame(m, X0, X1, Z0, Z1, DECK, fl);
      // rails round the open sides, gaps at the stairs
      railing(m, X1 - 0.08, DECK, Z0, STAIR_Z - STAIR_W / 2);
      railing(m, X1 - 0.08, DECK, STAIR_Z + STAIR_W / 2, Z1);
      m.push().rotate(0, Math.PI / 2, 0);
      // (after the turn, local z runs along the old x and local x along the old -z)
      railing(m, -Z1 + 0.08, DECK, ESTAIR_X + 1.0, X1);
      railing(m, -Z0 - 0.08, DECK, 9.4, X1);
      m.pop();

      // ---- the name board on a gantry over the back of the strip, lettered for the train and for the cavern
      gantry(m, X0 + 0.1, -0.6, 5.0, DECK, 4.2, { w: 5.2, h: 0.92, y: DECK + 3.3 });
      for (const turn of [Math.PI / 2, -Math.PI / 2]) {
        m.push().translate(X0 + 0.1, DECK + 3.3, 2.2).rotate(0, turn, 0);
        d.sign(m, 'UNDERHALT', 0, 0, 0.055, 5.1, 0.82, { bg: '#e8dcc0', ink: '#2c2420', border: '#2c2420', sub: 'Brasscap & Sorrow R.R. · 750 ft below the rim' });
        m.pop();
      }
      hang(d, m, X0 + 0.1, DECK + 2.55, -0.05, 15);
      spark(m, X0 + 0.1, DECK + 2.55, 4.45);

      // ---- the telegraph hut at the west end of the deck
      {
        // (the hut itself is a house, and stands by itself below)
        const [hx, hz] = HUT;
        m.push().translate(hx, DECK + 2.72, hz + 1.45 + 0.05);
        nameBoard(d, m, 'TELEGRAPH', 0, 0, 0.03, 1.35, 0.31, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a' });
        m.pop();
        // the wire: a pole by the hut, and the line running off along the tunnel roof
        telegraphPole(m, hx - 2.0, hz - 0.4, 0, fl);
        m.rod([hx - 2.0, fl + 6.6, hz - 0.4], [hx - 0.9, DECK + 2.98, hz - 0.2], 0.012, 0.012, 3, IRON, 0.2);
        m.rod([hx - 2.0, fl + 6.6, hz - 0.4], [1.2, 6.2, -22], 0.012, 0.012, 3, IRON, 0.2);
        m.rod([hx - 2.0, fl + 6.6, hz + 0.3], [1.0, 6.3, 30], 0.012, 0.012, 3, IRON, 0.2);
      }

      // ---- freight on the deck: cases for the train, a bench, the barrow
      bench(m, 8.2, 0.5, -Math.PI / 2, DECK);
      barrel(m, 11.2, 0.25, DECK);
      barrel(m, 10.5, 4.3, DECK, WOOD.dark);
      barrel(m, 11.2, 4.9, DECK);
      crate(m, 11.0, 6.7, DECK, 0.9, 0.1, WOOD.raw);
      crate(m, 10.0, 6.85, DECK, 0.75, -0.2);
      crate(m, 10.95, 6.7, DECK + 0.9, 0.65, 0.5);
      // mail sacks by the edge of the strip
      for (let k = 0; k < 4; k++) {
        const sx = 3.0 + (k % 2) * 0.5;
        const sz = 5.0 + k * 0.4;
        m.blob(sx, DECK + 0.2 + (k > 2 ? 0.28 : 0), sz, 0.3, 0.22, 0.24, 6, 3, shade(0x6e6048, 0.8 + 0.25 * hash1(k * 3)), 0);
        m.box(sx + 0.24, DECK + 0.3 + (k > 2 ? 0.28 : 0), sz, 0.12, 0.08, 0.1, 0x4a4030, 0);
      }
      // a baggage barrow
      m.push().translate(4.6, DECK, -1.6).rotate(0, 1.2, 0);
      luggageTruck(m);
      m.pop();
      // a green starting signal at the west end of the strip
      tbox(m, 5.9, DECK + 1.5, -7.2, 0.14, 3.0, 0.14, TIM_D);
      tbox(m, 5.6, DECK + 2.9, -7.2, 0.7, 0.08, 0.08, TIM_D);
      spark(m, 5.3, DECK + 2.6, -7.2, GREEN_LENS);
    },
    f.y,
  );
  d.solid(f.x, f.z, f.yaw, f.y, (X0 + X1) / 2, (DECK + fl) / 2, (Z0 + Z1) / 2, (X1 - X0) / 2, (DECK - fl) / 2, (Z1 - Z0) / 2);
  // rails and stacks are solid too (the hut's own walls and roof come with it)
  const RAILS = [0.56, 1.02];
  d.rails(f.x, f.z, f.yaw, f.y, X1 - 0.08, DECK + 0.55, (Z0 + STAIR_Z - STAIR_W / 2) / 2, 0.07, 0.55, (STAIR_Z - STAIR_W / 2 - Z0) / 2, RAILS);
  d.rails(f.x, f.z, f.yaw, f.y, X1 - 0.08, DECK + 0.55, (Z1 + STAIR_Z + STAIR_W / 2) / 2, 0.07, 0.55, (Z1 - STAIR_Z - STAIR_W / 2) / 2, RAILS);
  d.rails(f.x, f.z, f.yaw, f.y, (ESTAIR_X + 1.0 + X1) / 2, DECK + 0.55, Z1 - 0.08, (X1 - ESTAIR_X - 1.0) / 2, 0.55, 0.07, RAILS);
  d.rails(f.x, f.z, f.yaw, f.y, (9.4 + X1) / 2, DECK + 0.55, Z0 + 0.08, (X1 - 9.4) / 2, 0.55, 0.07, RAILS);
  d.solid(f.x, f.z, f.yaw, f.y, 10.6, DECK + 0.6, 6.7, 1.0, 0.6, 0.6);
  {
    const [px, pz] = loc(f, 7.9, -2.15);
    d.post(px, FY, pz, 0.16, 6);
    let [sx, sz] = loc(f, X1, STAIR_Z);
    steps(d, sx, sz, f.yaw + Math.PI / 2, top, FY, STAIR_W, 2);
    [sx, sz] = loc(f, ESTAIR_X, Z1);
    steps(d, sx, sz, f.yaw, top, FY, 2.0, -1);
  }

  // ---- the ore bin at the west end and the incline that feeds it
  const BX = 8.9;
  const BZ = -5.7;
  const BH = 6.9; // tipping deck above the floor
  const RUNX = 19; // length of the incline
  const footX = BX + 1.5 + RUNX;
  d.place(
    f.x,
    f.z,
    f.yaw,
    (m) => {
      m.translate(0, fl, 0); // y = 0 is the cavern floor from here on
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          stagePost(m, BX + sx * 1.5, BZ + sz * 1.5, BH + 0.1, 0.28, shade(TIM, 1.2 + 0.1 * sx), 7 + sx * 2 + sz);
          kneeBrace(m, [BX + sx * 1.5, 2.6, BZ + sz * 1.5], [BX + sx * 0.6, 3.82, BZ + sz * 1.5], shade(TIM, 1.15), 12 + sz);
        }
        // a cross of boards on all four sides, one lapped over the other
        baulk(m, [BX + sx * 1.6, 0.3, BZ - 1.45], [BX + sx * 1.6, 3.7, BZ + 1.45], 0.07, 0.17, shade(TIM, 1.15), { caps: 0, seed: 14 + sx });
        baulk(m, [BX + sx * 1.53, 3.7, BZ - 1.45], [BX + sx * 1.53, 0.3, BZ + 1.45], 0.07, 0.17, shade(TIM, 1.0), { caps: 0, seed: 16 + sx });
        baulk(m, [BX - 1.45, 0.3, BZ + sx * 1.6], [BX + 1.45, 3.7, BZ + sx * 1.6], 0.07, 0.17, shade(TIM, 1.1), { caps: 0, seed: 18 + sx });
        baulk(m, [BX + 1.45, 0.3, BZ + sx * 1.53], [BX - 1.45, 3.7, BZ + sx * 1.53], 0.07, 0.17, shade(TIM, 0.95), { caps: 0, seed: 20 + sx });
        for (const y of [3.95, BH - 0.1]) {
          baulk(m, [BX + sx * 1.5, y, BZ - 1.75], [BX + sx * 1.5, y, BZ + 1.75], 0.19, 0.25, shade(TIM, 1.25), { arris: true, seed: 22 + sx + y });
          baulk(m, [BX - 1.75, y + 0.02, BZ + sx * 1.5], [BX + 1.75, y + 0.02, BZ + sx * 1.5], 0.19, 0.23, shade(TIM, 1.15), { seed: 25 + sx + y });
        }
      }
      // the hopper: a box of planks on a funnel of planks, a heap of ore on top
      m.push().translate(BX, 0, 0);
      hopper(m, BZ, 4.1, 5.3, 6.62, [0.75, 0.75], [1.34, 1.34]);
      m.pop();
      m.blob(BX + 0.1, 6.6, BZ, 1.2, 0.42, 1.2, 7, 3, 0x6a5a52, 0);
      // the chute over the platform to the cars
      m.push().translate(BX - 0.9, 4.45, BZ + 0.3);
      const run = BX - 0.9 - 2.3;
      const ang = Math.atan2(1.0, run);
      m.rotate(0, 0, ang);
      const L = Math.hypot(run, 1.0);
      m.box(-L / 2, 0, 0, L, 0.06, 0.9, shade(RUST, 0.9), 0.25);
      for (const sz of [-1, 1]) m.box(-L / 2, 0.2, sz * 0.45, L, 0.4, 0.05, shade(RUST, 0.75), 0.25);
      for (let k = 0; k < 3; k++) m.box(-0.6 - k * 2.0, 0.1, 0, 0.08, 0.5, 1.02, IRON, 0.4);
      m.blob(-1.0, 0.14, 0, 0.5, 0.12, 0.3, 5, 2, 0x6a5a52, 0);
      m.blob(-3.4, 0.12, 0.1, 0.3, 0.1, 0.25, 5, 2, 0x8a8a96, 0.3);
      m.pop();
      // chute hangers off a post on the back of the strip
      tbox(m, 6.05, 2.4, BZ + 0.3, 0.18, 4.9, 0.18, TIM_D);
      tbox(m, 4.8, 4.75, BZ + 0.3, 2.9, 0.14, 0.14, TIM_D);
      for (const x of [3.6, 5.6]) m.rod([x, 4.7, BZ + 0.3], [x, 4.0 - (x - 2.3) * -0.14, BZ + 0.3], 0.015, 0.015, 3, IRON, 0.3);
      // gate lever
      m.rod([BX - 0.95, 4.5, BZ - 0.3], [BX - 1.4, 3.0, BZ - 0.5], 0.03, 0.03, 4, IRON, 0.4);

      // ---- tipping deck over the bin, and the incline down to the floor
      planks(m, BX - 1.8, BX + 1.6, BZ - 1.0, BZ + 1.0, BH + 0.12, 'z', 9.1, shade(PLANK, 0.85));
      tbox(m, BX - 1.75, BH + 0.5, BZ, 0.2, 0.7, 1.5, TIM_D); // the stop block
      for (const sz of [-1, 1]) tbox(m, BX, BH + 1.1, BZ + sz * 1.0, 3.3, 0.07, 0.07, shade(TIM, 1.15));
      for (const sz of [-1, 1]) for (const x of [BX - 1.6, BX, BX + 1.5]) tbox(m, x, BH + 0.6, BZ + sz * 1.0, 0.09, 1.0, 0.09, TIM);
      const x0 = BX + 1.5;
      const hAt = (x: number) => (BH * (footX - x)) / RUNX;
      // stringers, rails and ties
      for (const sz of [-1, 1]) baulk(m, [x0, BH - 0.08, BZ + sz * 0.5], [footX, -0.05, BZ + sz * 0.5], 0.17, 0.24, shade(TIM, 1.2), { arris: true, caps: 0, seed: 40 + sz });
      cartTrack(m, [[BX - 1.5, BH + 0.1, BZ], [x0, BH + 0.1, BZ]], 3);
      cartTrack(m, [[x0, BH + 0.08, BZ], [footX, 0.0, BZ]], 5);
      // the haulage rope up the middle to a sheave over the bin
      m.rod([footX + 1.2, 0.5, BZ], [BX - 0.2, BH + 1.75, BZ], 0.018, 0.018, 3, 0x8a7a5a, 0);
      for (const sz of [-1, 1]) m.rod([BX - 0.6, BH + 0.1, BZ + sz * 0.95], [BX - 0.2, BH + 1.9, BZ + sz * 0.3], 0.07, 0.07, 4, TIM_D, 0);
      m.push().translate(BX - 0.2, BH + 1.8, BZ).rotate(0, Math.PI / 2, 0);
      sheave(m, 0, 0, 0, 0.42);
      m.pop();
      // bents
      for (let x = x0 + 3.1; x < footX - 3; x += 3.1) {
        const h = hAt(x);
        const k = Math.round(x * 3);
        for (const sz of [-1, 1]) baulk(m, [x, -0.2, BZ + sz * (0.75 + h * 0.07)], [x, h - 0.24, BZ + sz * 0.6], 0.2, 0.2, shade(TIM, 1.0 + 0.25 * hash1(x)), { arris: true, caps: 0, seed: k + sz, k0: 0.68 });
        baulk(m, [x, h - 0.28, BZ - 0.88], [x, h - 0.28, BZ + 0.88], 0.2, 0.22, shade(TIM, 1.25), { arris: true, seed: k + 3 });
        if (h > 2.2) {
          baulk(m, [x + 0.12, 0.3, BZ - 0.75 - h * 0.06], [x + 0.12, h - 0.5, BZ + 0.6], 0.06, 0.15, shade(TIM, 1.1), { caps: 0, seed: k + 5 });
          baulk(m, [x - 0.12, 0.3, BZ + 0.75 + h * 0.06], [x - 0.12, h - 0.5, BZ - 0.6], 0.06, 0.15, shade(TIM, 0.98), { caps: 0, seed: k + 6 });
        }
        if (h > 3.6) baulk(m, [x, h * 0.5, BZ - 0.85 - h * 0.035], [x, h * 0.5, BZ + 0.85 + h * 0.035], 0.11, 0.16, shade(TIM, 1.1), { seed: k + 7 });
      }
      // carts: one tipping into the bin, one on its way up
      m.push().translate(BX - 0.75, BH + 0.22, BZ).rotate(0.5, -Math.PI / 2, 0);
      oreCart(m, 0, 0, 0, 0, false);
      m.pop();
      const cx = x0 + 8.4;
      m.push().translate(cx, hAt(cx) + 0.1, BZ).rotate(Math.atan2(BH, RUNX), Math.PI / 2, 0);
      oreCart(m, 0, 0, 0, 0, true);
      m.pop();
      // the foot of the incline: a turnplate, and the track on to the cage
      m.cyl(footX + 1.5, 0, 0.07, BZ, 0.95, 0.95, 12, STEEL, 0.4);
      cartTrack(m, [[footX, 0, BZ], [footX + 0.6, 0, BZ]], 7);
      cartTrack(m, [[footX + 2.3, 0, BZ + 0.5], [footX + 6.2, 0, BZ + 4.6]], 11);
      oreCart(m, footX + 3.6, 0, BZ + 1.85, Math.atan2(3.9, 4.1), true);
      oreCart(m, footX + 4.9, 0, BZ + 3.25, Math.atan2(3.9, 4.1), true);
      // a hand winch for the rope
      m.push().translate(footX + 1.4, 0, BZ - 1.9);
      for (const sz of [-1, 1]) m.taper(0, 0.45, sz * 0.5, 0.9, 0.9, 0.1, 0.3, 1, TIM_D, 0);
      m.push().translate(0, 0.7, 0).rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.45, 0.45, 0, 0.22, 0.22, 8, 0x8a7a5a, 0);
      m.cyl(0, 0.5, 0.56, 0, 0.42, 0.42, 10, IRON, 0.4);
      m.pop();
      m.rod([0, 0.7, 0.56], [0.1, 1.1, 0.75], 0.03, 0.03, 4, IRON, 0.4);
      m.pop();
    },
    f.y,
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [px, pz] = loc(f, BX + sx * 1.5, BZ + sz * 1.5);
      d.post(px, FY, pz, 0.2, 6);
    }
  }
  {
    const hAt = (x: number) => (BH * (footX - x)) / RUNX;
    for (let x = BX + 1.5 + 3.1; x < footX - 3; x += 3.1) {
      const h = hAt(x);
      for (const sz of [-1, 1]) {
        const [px, pz] = loc(f, x, BZ + sz * (0.7 + h * 0.035));
        d.post(px, FY, pz, 0.14, Math.min(h, 3));
      }
    }
    // the low end of the incline is a ramp you can't walk through
    const [rx, rz] = loc(f, footX - 2.6, BZ);
    d.solid(rx, rz, f.yaw, FY, 0, 0.5, 0, 2.4, 0.5, 0.6);
    const [wx, wz] = loc(f, footX + 1.4, BZ - 1.9);
    d.post(wx, FY, wz, 0.55, 1.1);
    const [qx, qz] = loc(f, 6.05, BZ + 0.3);
    d.post(qx, FY, qz, 0.14, 5);
  }

  // ---- Crowe's Own hold the platforms: sandbags and overturned carts across both ends of the strip
  {
    const fe = trackFrame(sm + 2 * SEG - 0.5);
    let [ax, az] = loc(fe, 2.9, 0);
    let [bx, bz] = loc(fe, 6.1, 0);
    sandbags(d, ax, az, bx, bz, top, 4);
    const fw = trackFrame(sm - 2 * SEG + 0.6);
    [ax, az] = loc(fw, 2.2, 0);
    [bx, bz] = loc(fw, 4.4, 0.2);
    sandbags(d, ax, az, bx, bz, top, 3);
    d.place(
      fw.x,
      fw.z,
      fw.yaw,
      (m) => {
        m.push().translate(5.3, DECK + 0.5, 0.5).rotate(0, 0.3, Math.PI / 2 - 0.12);
        oreCart(m, 0, -0.5, 0, 0, false);
        m.pop();
        crate(m, 3.4, 1.0, DECK, 0.7, 0.4);
      },
      fw.y,
    );
    d.solid(fw.x, fw.z, fw.yaw, fw.y, 5.3, DECK + 0.5, 0.5, 0.6, 0.5, 0.8);
    // what the men holding each end keep to hand: a loophole plate on the bags, the standard, a rifle, cartridges, a lamp
    const held = (m: MeshBuilder, xm: number, topH: number, back: number, flagX: number): void => {
      const bt = DECK + topH;
      m.push().translate(xm, bt - 0.04, 0).rotate(back * 0.16, 0, 0);
      m.box(0, 0.29, 0, 1.25, 0.58, 0.04, shade(TIN, 0.3), 0.35);
      for (const sz of [-1, 1]) m.box(0, 0.34, sz * 0.024, 0.42, 0.07, 0.012, 0x0c0b0a, 0);
      for (const sx of [-1, 1]) for (const y of [0.07, 0.5]) m.box(sx * 0.56, y, -back * 0.025, 0.05, 0.05, 0.02, IRON, 0.6);
      m.pop();
      for (const sx of [-1, 1]) m.rod([xm + sx * 0.5, bt + 0.48, back * 0.1], [xm + sx * 0.56, DECK, back * 0.8], 0.03, 0.03, 4, TIM_D, 0);
      // the standard: the hand on a black board, facing up the line
      const fz = back * 0.5;
      tbox(m, flagX, DECK + 1.75, fz, 0.08, 3.5, 0.08, TIM_D);
      m.box(flagX, DECK + 3.05, fz - back * 0.06, 0.66, 0.8, 0.04, 0x2c2420, 0);
      m.box(flagX, DECK + 2.97, fz - back * 0.09, 0.24, 0.22, 0.02, TIN, 0.5);
      for (let k = 0; k < 4; k++) m.box(flagX - 0.09 + k * 0.06, DECK + 3.19 + (k === 1 || k === 2 ? 0.03 : 0), fz - back * 0.09, 0.045, 0.22, 0.02, TIN, 0.5);
      // a rifle stood against the bags
      m.rod([xm - 0.75, DECK + 0.02, back * 0.62], [xm - 0.77, bt + 0.22, back * 0.27], 0.03, 0.022, 4, 0x3a2416, 0);
      m.rod([xm - 0.77, bt + 0.22, back * 0.27], [xm - 0.78, bt + 0.62, back * 0.16], 0.014, 0.012, 4, STEEL, 0.6);
      // cartridges, the lid off
      m.box(xm + 0.5, DECK + 0.11, back * 0.8, 0.42, 0.22, 0.3, 0x5a4630, 0);
      m.box(xm + 0.5, DECK + 0.2, back * 0.8, 0.34, 0.05, 0.22, 0xb8893a, 0.6);
      m.box(xm + 0.5, DECK + 0.16, back * 1.0, 0.42, 0.3, 0.03, 0x4a3a28, 0);
      m.box(xm + 0.5, DECK + 0.15, back * 0.645, 0.1, 0.09, 0.012, TIN, 0.5);
      // their lamp on the top course, a bedroll behind
      m.box(xm + 0.85, bt + 0.03, 0, 0.14, 0.04, 0.14, IRON, 0.4);
      spark(m, xm + 0.85, bt + 0.17, 0);
      m.box(xm + 0.85, bt + 0.31, 0, 0.12, 0.04, 0.12, IRON, 0.4);
      m.push().translate(xm - 0.2, DECK + 0.13, back * 1.25).rotate(0, 0.4, Math.PI / 2);
      m.cyl(0, -0.36, 0.36, 0, 0.13, 0.13, 7, 0x6a3a30, 0);
      m.pop();
    };
    d.place(fe.x, fe.z, fe.yaw, (m) => held(m, 4.5, 0.9, -1, 5.85), fe.y);
    d.place(fw.x, fw.z, fw.yaw, (m) => held(m, 3.3, 0.68, 1, 2.45), fw.y);
  }
  // ... and a redoubt on the cavern floor facing the cage: two walls with the way between them
  {
    sandbags(d, 308.6, 457.6, 313.4, 456.6, FY, 4);
    sandbags(d, 318.4, 456.4, 323.4, 457.4, FY, 4);
    sandbags(d, 323.4, 457.4, 324.6, 459.6, FY, 3);
    sandbags(d, 308.6, 457.6, 307.8, 459.4, FY, 3);
    d.place(
      316,
      457,
      0,
      (m) => {
        // boiler-plate mantlets with loopholes, propped behind the bags
        for (const [x, z, yaw] of [
          [-4.7, 1.0, 0.2],
          [5.0, 0.7, -0.15],
        ] as V3[]) {
          mantlet(m, x, 0, z, yaw);
        }
        // an overturned cart blocks the west end, ammunition cases behind the east wall
        m.push().translate(-8.2, 0.5, 2.6).rotate(0, 1.1, Math.PI / 2 + 0.1);
        oreCart(m, 0, -0.5, 0, 0, false);
        m.pop();
        m.blob(-7.6, 0.14, 1.7, 0.5, 0.18, 0.4, 6, 2, 0x6a5a52, 0);
        crate(m, 6.6, 1.6, 0, 0.6, 0.3, WOOD.green);
        crate(m, 7.2, 2.3, 0, 0.6, -0.2, WOOD.green);
        crate(m, 6.7, 1.75, 0.6, 0.55, 0.7, WOOD.green);
        barrel(m, 3.4, 1.7, 0);
      },
      FY,
    );
    d.solid(316, 457, 0, FY, -8.2, 0.5, 2.6, 0.6, 0.5, 0.8);
    d.put('ms_tincrate', 320.2, FY, 459.2, 0.3, 1, 0.95);
    d.put('ms_tincrate', 312.0, FY, 458.9, -0.2, 1, 0.85);
  }

  // ---- the yard east of the platform: the points, a signal, the water crane
  {
    const fsw = trackFrame(sm + 18.4);
    d.place(
      fsw.x,
      fsw.z,
      fsw.yaw,
      (m) => {
        // head blocks out from under the rail, the stand bolted to them
        for (const z of [-0.32, 0.32]) m.box(1.6, -0.2, z, 3.4, 0.17, 0.26, shade(0x3b2a20, 0.9 + z), 0);
        m.taper(2.5, 0.12, 0, 0.62, 0.5, 0.62, 0.55, 0.55, IRON, 0.45);
        m.cyl(2.5, 0.35, 2.9, 0, 0.07, 0.05, 6, IRON, 0.45);
        // the target: a red disc and a white arrow, and the lamp over them
        m.push().translate(2.5, 2.45, 0).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.03, 0.03, 0, 0.36, 0.36, 10, 0xa82a20, 0.3);
        m.pop();
        m.box(2.5, 1.85, 0, 0.05, 0.22, 0.8, 0xd8ccb4, 0.2);
        m.box(2.5, 3.02, 0, 0.26, 0.3, 0.26, IRON, 0.4);
        // (the glass toward the yard goes green when they are thrown: `setPoints`)
        d.hinges.part(POINTS.lever, m, { to: 0.5 }, () => m.box(2.5, 3.02, 0.14, 0.14, 0.16, 0.03, RED_LENS, 0));
        d.hinges.part(POINTS.lever, m, { from: 0.5 }, () => m.box(2.5, 3.02, 0.14, 0.14, 0.16, 0.03, GREEN_LENS, 0));
        m.box(2.5, 3.02, -0.14, 0.14, 0.16, 0.03, GREEN_LENS, 0);
        m.cyl(2.5, 3.17, 3.3, 0, 0.1, 0.03, 6, IRON, 0.4);
        // the lever with its ball weight, up; thrown, it comes down away from the rails to the height of a hand
        d.hinges.part(POINTS.lever, m, { turn: { at: [2.5, 0.4, 0], axis: [0, 0, 1], angle: -0.7 }, hand: [3.3, 1.42, 0.37] }, () => {
          m.rod([2.5, 0.4, 0], [3.25, 1.35, 0.35], 0.04, 0.035, 5, STEEL, 0.5);
          m.blob(3.02, 1.05, 0.25, 0.17, 0.17, 0.17, 6, 3, IRON, 0.5);
          m.box(3.3, 1.42, 0.37, 0.07, 0.24, 0.07, 0x8a2a20, 0.2);
        });
        // rodding to the blades, and the blades themselves inside the gauge: the one lies against its rail, and thrown,
        // the other. The toes go over by the 0.1 m there is, the heels stay where they are.
        const SLIP = 0.05;
        d.hinges.part(POINTS.blades, m, { by: [2 * SLIP, 0, 0] }, () => {
          m.rod([2.3, -0.06, 0], [0.5, -0.06, 0], 0.03, 0.03, 4, STEEL, 0.5);
          m.box(-SLIP, -0.1, 0.4, 1.3, 0.04, 0.1, STEEL, 0.5);
        });
        for (const s of [-1, 1])
          d.hinges.part(POINTS.blades, m, { turn: { at: [s * 0.69, 0, 5.5], axis: [0, 1, 0], angle: -Math.atan((2 * SLIP) / 5.5) } }, () =>
            m.rod([s * 0.6 - SLIP, -0.04, 0], [s * 0.69, -0.04, 5.5], 0.035, 0.02, 4, STEEL, 0.6));
      },
      fsw.y,
    );
    const [px, pz] = loc(fsw, 2.5, 0);
    d.post(px, FY, pz, 0.32, 1.6);

    const fsg = trackFrame(sm + 13.6);
    d.place(
      fsg.x,
      fsg.z,
      fsg.yaw,
      (m) => {
        m.translate(2.75, fl, 0);
        m.rod([0, -0.3, 0], [0, 6.4, 0], 0.15, 0.1, 6, TIM_D, 0);
        for (let y = 0.5; y < 5.4; y += 0.4) m.box(0.2, y, 0, 0.3, 0.035, 0.035, IRON, 0.3);
        m.rod([0.33, 0.2, 0], [0.33, 5.5, 0], 0.02, 0.02, 3, IRON, 0.3);
        // the arm, at danger, and its spectacle: both drop with the points, and the glass goes from red to green
        const turn = { at: [0, 5.85, 0.08], axis: [0, 0, 1], angle: -Math.PI / 4 } as const;
        d.hinges.part(POINTS.signal, m, { turn }, () => {
          m.box(0.85, 5.85, 0.08, 1.5, 0.26, 0.04, 0xa82a20, 0.2);
          m.box(1.3, 5.85, 0.09, 0.16, 0.27, 0.045, 0xd8ccb4, 0.2);
          m.box(-0.22, 5.85, 0.08, 0.4, 0.34, 0.05, IRON, 0.4);
        });
        for (const [glass, seen] of [[RED_LENS, { to: 0.5 }], [GREEN_LENS, { from: 0.5 }]] as const)
          d.hinges.part(POINTS.signal, m, { turn, ...seen }, () => {
            for (const z of [0.11, 0.05]) m.box(-0.22, 5.85, z, 0.2, 0.2, 0.02, glass, 0);
          });
        m.cyl(0, 6.4, 6.6, 0, 0.13, 0.02, 6, IRON, 0.4);
        // balance weight (it lifts as the arm drops) and the wire down to the lever frame
        d.hinges.part(POINTS.signal, m, { turn: { at: [0, 1, 0.12], axis: [0, 0, 1], angle: 0.45 } }, () => {
          m.rod([0, 1.0, 0.12], [0.5, 0.9, 0.12], 0.03, 0.03, 4, IRON, 0.4);
          m.box(0.55, 0.9, 0.12, 0.2, 0.2, 0.12, IRON, 0.4);
        });
        m.rod([0.1, 1.0, 0.12], [0.1, 5.7, 0.12], 0.01, 0.01, 3, IRON, 0.3);
      },
      fsg.y,
    );
    const [gx, gz] = loc(fsg, 2.75, 0);
    d.post(gx, FY, gz, 0.2, 4);

    const fwc = trackFrame(sm + 22.6);
    d.place(
      fwc.x,
      fwc.z,
      fwc.yaw,
      (m) => {
        m.translate(3.0, fl, 0);
        // the column, its swivel head and the jib parked along the line
        m.cyl(0, 0, 0.3, 0, 0.42, 0.34, 8, IRON, 0.45);
        m.cyl(0, 0.3, 4.3, 0, 0.19, 0.16, 8, 0x5a2a22, 0.35);
        m.cyl(0, 4.3, 4.6, 0, 0.24, 0.24, 8, IRON, 0.45);
        m.cyl(0, 4.6, 4.95, 0, 0.16, 0.03, 6, IRON, 0.45);
        m.rod([0, 4.45, 0.2], [-0.15, 4.55, 3.1], 0.13, 0.11, 6, 0x5a2a22, 0.35);
        m.rod([0, 4.45, -0.2], [0, 4.4, -1.1], 0.06, 0.06, 5, IRON, 0.4);
        m.box(0, 4.3, -1.2, 0.34, 0.4, 0.3, IRON, 0.4);
        m.rod([0, 4.95, 0], [-0.15, 4.62, 2.9], 0.012, 0.012, 3, IRON, 0.3);
        // the leather bag on the spout, the pull chain, the valve wheel
        m.cyl(-0.15, 3.5, 4.5, 3.1, 0.13, 0.16, 6, 0x4a3828, 0);
        m.rod([-0.15, 4.5, 2.5], [-0.15, 2.2, 2.4], 0.01, 0.01, 3, IRON, 0.3);
        m.push().translate(0.26, 1.15, 0).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.02, 0.02, 0, 0.24, 0.24, 8, 0xa82a20, 0.3);
        m.pop();
        // the main, up the wall to a tank in the rock
        m.rod([0.2, 0.2, 0], [3.2, 0.2, -0.4], 0.09, 0.09, 6, 0x5a2a22, 0.3);
        m.rod([3.2, 0.2, -0.4], [3.6, 6.5, -0.6], 0.09, 0.09, 6, 0x5a2a22, 0.3);
        // a puddle under the spout
        m.cyl(-0.3, 0.005, 0.02, 2.9, 1.1, 1.0, 9, 0x14181c, 0.9);
      },
      fwc.y,
    );
    const [cx, cz] = loc(fwc, 3.0, 0);
    d.post(cx, FY, cz, 0.3, 4);
  }

  // ---- the rock held back where one runs into it: the ledge that juts into the yard, hollow underneath (the floor rises
  // under it, and he stood there with his head against it: boards from the rock beside it, slanting to where the yard is
  // open), and the foot of the wall past the points
  shore(d, 343.3, 467.6, 341.0, 471.6, 21.2, 2.0, 0.7, 5);
  shore(d, 340.2, 479.0, 333.2, 479.4, 21.2, 1.9, 0.5, 9);
  // ---- stacked rail and ties, and the Tin Hand's freight
  d.place(
    336.2,
    469.3,
    0.07,
    (m) => {
      for (const x of [-3.2, 0, 3.2]) tbox(m, x, 0.09, 0, 0.22, 0.18, 1.5, TIM_D);
      for (let l = 0; l < 3; l++) {
        if (l > 0) for (const x of [-2.6, 2.6]) tbox(m, x, 0.18 + l * 0.22 - 0.02, 0, 0.1, 0.04, 1.3, TIM);
        for (let k = 0; k < 6 - l; k++) {
          const z = -0.55 + k * 0.22 + l * 0.11;
          const y = 0.18 + l * 0.22;
          const c = hash1(k * 3.7 + l * 5.1) > 0.6 ? shade(RUST, 0.9) : shade(STEEL, 0.8 + 0.3 * hash1(k + l));
          const off = (hash1(k * 9.3 + l) - 0.5) * 0.5;
          m.box(off, y + 0.015, z, 8.4, 0.03, 0.14, c, 0.4);
          m.box(off, y + 0.08, z, 8.4, 0.1, 0.03, c, 0.4);
          m.box(off, y + 0.15, z, 8.4, 0.045, 0.075, shade(c, 1.3), 0.6);
        }
      }
      // a keg of spikes and a track gauge leaning on the stack
      barrel(m, -4.8, 0.3, 0, WOOD.dark);
      m.rod([4.5, 0, 0.9], [4.5, 0.85, 0.2], 0.03, 0.03, 4, STEEL, 0.5);
    },
    FY,
  );
  d.solid(336.2, 469.3, 0.07, FY, 0, 0.42, 0, 4.2, 0.42, 0.75);
  d.place(
    338.4,
    464.9,
    0.35,
    (m) => {
      for (let l = 0; l < 5; l++) {
        for (let k = 0; k < 5; k++) {
          const c = shade(0x3b2a20, 0.85 + 0.5 * hash1(k * 3.3 + l * 7.7));
          if (l % 2) m.box(-1.0 + k * 0.5, 0.1 + l * 0.2, (hash1(k + l) - 0.5) * 0.15, 0.24, 0.19, 2.5, c, 0);
          else m.box((hash1(k * 2 + l) - 0.5) * 0.15, 0.1 + l * 0.2, -1.0 + k * 0.5, 2.5, 0.19, 0.24, c, 0);
        }
      }
      m.box(1.9, 0.1, 0.4, 0.24, 0.19, 2.5, 0x3b2a20, 0);
      m.push().translate(-1.9, 0.5, 0.3).rotate(0, 0, 0.42);
      m.box(0, 0, 0, 0.19, 2.5, 0.24, shade(0x3b2a20, 1.2), 0);
      m.pop();
    },
    FY,
  );
  d.solid(338.4, 464.9, 0.35, FY, 0, 0.55, 0, 1.3, 0.55, 1.3);
  // cases with the Tin Hand's mark, stacked for the next train
  {
    const S = 0.88;
    const spots: [number, number, number, number][] = [
      [331.6, 464.6, 0, 0.1],
      [332.5, 464.7, 0, -0.05],
      [333.4, 464.5, 0, 0.2],
      [331.7, 465.55, 0, 0.0],
      [332.6, 465.6, 0, 0.12],
      [332.0, 464.65, 1, 0.3],
      [332.95, 464.6, 1, -0.2],
      [332.1, 465.6, 1, 0.05],
      [332.5, 464.7, 2, 0.5],
      [334.9, 465.8, 0, 0.7],
      [327.3, 462.2, 0, 0.4],
      [328.3, 462.0, 0, -0.1],
      [327.7, 462.1, 1, 0.2],
    ];
    spots.forEach(([x, z, l, yaw], i) => d.put('ms_tincrate', x, FY + l * S * 0.98, z, yaw, 1, 0.8 + 0.3 * hash1(i * 3.7)));
    d.solid(332.5, 465.1, 0.05, FY, 0, 0.9, 0, 1.45, 0.9, 1.0);
    d.solid(327.8, 462.1, 0.1, FY, 0, 0.8, 0, 0.95, 0.8, 0.5);
    d.solid(334.9, 465.8, 0.7, FY, 0, 0.43, 0, 0.43, 0.43, 0.43);
    d.place(
      330.4,
      463.6,
      0,
      (m) => {
        // (a way between them and the crates: they stood a hand apart, and he ran into the notch)
        barrel(m, -0.9, -0.4, 0, WOOD.dark);
        barrel(m, -1.7, -0.2, 0);
        barrel(m, -1.3, -1.0, 0, WOOD.dark);
        // a tarpaulin thrown over the low end of the stack
        if (!made(m, 'tarp', 334.9 - 330.4, 0, 465.8 - 463.6, 0.7)) m.taper(3.9, 0.5, 2.3, 1.2, 0.95, 1.1, 0.8, 0.8, 0x5a5c4a, 0);
        // an open case: rifles in straw
        m.push().translate(-2.0, 0, 1.0).rotate(0, 0.5, 0);
        m.box(0, 0.2, 0, 1.5, 0.4, 0.55, 0x7d6648, 0);
        m.box(0, 0.41, 0, 1.36, 0.03, 0.42, 0xb8a060, 0);
        for (let k = 0; k < 3; k++) m.box(0, 0.45, -0.13 + k * 0.13, 1.2, 0.05, 0.05, k % 2 ? 0x4a2a1a : IRON, 0.4);
        m.push().translate(0.2, 0.42, -0.5).rotate(0.9, 0, 0);
        m.box(0, 0.25, 0, 1.5, 0.5, 0.04, 0x7d6648, 0);
        m.pop();
        m.pop();
      },
      FY,
    );
    d.post(329.1, FY, 463.05, 0.7, 0.9);
  }

  // ---- the blacksmith's corner, against the north-east wall
  d.place(
    339.2,
    445.2,
    -0.5,
    (m) => {
      // the hearth: a stone box, a bed of coals, a tin hood and flue up into the dark
      for (let k = 0; k < 3; k++) m.box(0, 0.16 + k * 0.32, -1.6, 2.0 - k * 0.04, 0.3, 1.4 - k * 0.04, shade(0x6a625a, 0.8 + 0.25 * hash1(k * 3)), 0);
      m.box(0, 0.98, -1.6, 1.5, 0.06, 0.95, 0x1a1614, 0);
      m.blob(0.1, 1.02, -1.6, 0.5, 0.1, 0.34, 6, 2, [7, 2.2, 0.4], 0);
      m.blob(-0.3, 1.04, -1.5, 0.25, 0.08, 0.2, 5, 2, [9, 4.2, 0.9], 0);
      m.taper(0, 2.5, -1.6, 2.1, 0.9, 1.5, 0.22, 0.3, shade(0x7f8388, 0.6), 0.3);
      m.cyl(0, 2.9, 9.5, -1.6, 0.2, 0.2, 6, shade(0x7f8388, 0.5), 0.3);
      for (const sx of [-1, 1]) m.box(sx * 1.0, 1.55, -2.2, 0.1, 1.2, 0.1, IRON, 0.3);
      d.lamps.push({ pos: m.xf(0.3, 1.7, -0.9), color: 0xff6a22, radius: 16, flicker: 0.3 });
      d.fires.push(m.xf(0, 1.0, -1.6));
      // bellows on a frame, worked by a pole
      m.push().translate(-1.9, 1.0, -1.6).rotate(0, 0, 0.1);
      m.taper(0, 0, 0, 1.5, 0.12, 0.9, 0.3, 0.5, 0x4a3020, 0);
      m.taper(0, 0.2, 0, 1.5, 0.3, 0.9, 0.3, 0.5, 0x2a2018, 0);
      m.taper(0, 0.4, 0, 1.5, 0.1, 0.9, 0.3, 0.5, 0x4a3020, 0);
      m.pop();
      for (const sz of [-1, 1]) tbox(m, -2.1, 0.5, -1.6 + sz * 0.4, 0.1, 1.0, 0.1, TIM_D);
      m.rod([-2.3, 1.5, -1.6], [-0.6, 2.6, -0.6], 0.03, 0.03, 4, TIM_D, 0);
      // the anvil on its stump, hammer laid across it
      m.cyl(0.3, 0, 0.6, 0.4, 0.34, 0.3, 7, 0x5a4634, 0);
      m.box(0.3, 0.68, 0.4, 0.26, 0.16, 0.5, IRON, 0.6);
      m.box(0.3, 0.82, 0.4, 0.3, 0.14, 0.78, 0x3a3836, 0.7);
      m.taper(0.3, 0.82, 0.92, 0.26, 0.12, 0.34, 0.2, 0.1, 0x3a3836, 0.7);
      m.rod([0.1, 0.92, 0.3], [0.65, 0.93, 0.55], 0.02, 0.02, 4, 0x8a6a48, 0);
      m.box(0.1, 0.93, 0.3, 0.1, 0.08, 0.2, IRON, 0.5);
      // quench tub and a bar still glowing in the tongs
      barrel(m, 1.5, 0.2, 0, WOOD.dark);
      m.cyl(1.5, 0.9, 0.93, 0.2, 0.3, 0.3, 8, 0x1c2a30, 0.9);
      m.rod([0.9, 1.0, -1.4], [1.7, 1.1, -0.7], 0.018, 0.018, 4, [5, 1.4, 0.3], 0);
      // bench with a vise, and drill steels racked for sharpening
      tbox(m, 2.9, 0.82, -1.0, 0.8, 0.08, 2.2, shade(PLANK, 0.8));
      for (const sz of [-1, 1]) for (const sx of [-1, 1]) tbox(m, 2.9 + sx * 0.32, 0.4, -1.0 + sz * 1.0, 0.09, 0.8, 0.09, TIM_D);
      m.box(2.9, 0.98, -0.2, 0.2, 0.24, 0.3, IRON, 0.5);
      m.rod([2.9, 1.02, -0.4], [2.9, 1.02, 0.15], 0.015, 0.015, 4, STEEL, 0.6);
      m.box(2.8, 0.9, -1.5, 0.3, 0.08, 0.14, IRON, 0.4);
      m.box(3.0, 0.9, -1.8, 0.1, 0.06, 0.36, STEEL, 0.5);
      for (const sz of [-2.6, -0.4]) tbox(m, 4.0, 0.9, sz, 0.1, 1.8, 0.1, TIM_D);
      tbox(m, 4.0, 1.5, -1.5, 0.08, 0.1, 2.3, TIM_D);
      tbox(m, 4.0, 0.25, -1.5, 0.3, 0.1, 2.3, TIM_D);
      for (let k = 0; k < 8; k++) m.rod([3.92, 0.3, -2.4 + k * 0.26], [3.7 - 0.02 * k, 2.0 + 0.2 * hash1(k * 5), -2.4 + k * 0.26], 0.018, 0.018, 4, k % 3 ? STEEL : RUST, 0.5);
      // pick heads and horseshoes on a board, coal in a bin
      tbox(m, -0.6, 1.5, 2.2, 1.8, 0.9, 0.05, shade(PLANK, 0.7));
      for (const sx of [-1, 1]) tbox(m, -0.6 + sx * 0.85, 0.95, 2.2, 0.09, 1.9, 0.09, TIM_D);
      for (let k = 0; k < 4; k++) m.box(-1.2 + k * 0.4, 1.55, 2.16, 0.3, 0.06, 0.03, STEEL, 0.5);
      for (let k = 0; k < 4; k++) m.box(-1.2 + k * 0.4, 1.3, 2.16, 0.05, 0.3, 0.03, 0x8a6a48, 0);
      tbox(m, -2.3, 0.3, 0.8, 1.0, 0.6, 0.8, shade(TIM_D, 0.9));
      m.blob(-2.3, 0.6, 0.8, 0.42, 0.14, 0.32, 6, 2, 0x0e0c0c, 0.2);
      // a lean-to of posts and tin over the work
      for (const [x, z] of [
        [-2.9, -2.5],
        [4.4, -2.9],
        [-2.9, 2.6],
        [4.4, 2.6],
      ] as [number, number][]) tbox(m, x, 1.75, z, 0.16, 3.6, 0.16, TIM_D);
      tbox(m, 0.75, 3.5, -2.7, 7.6, 0.16, 0.16, TIM);
      tbox(m, 0.75, 3.5, 2.6, 7.6, 0.16, 0.16, TIM);
      spark(m, 3.3, 3.1, 2.6);
    },
    FY,
  );
  {
    const fr = { x: 339.2, z: 445.2, yaw: -0.5 };
    d.solid(fr.x, fr.z, fr.yaw, FY, 0, 0.55, -1.6, 1.0, 0.55, 0.7);
    d.solid(fr.x, fr.z, fr.yaw, FY, 2.9, 0.45, -1.0, 0.4, 0.45, 1.1);
    for (const [x, z, r] of [
      [0.3, 0.4, 0.4],
      [1.5, 0.2, 0.4],
      [-2.9, -2.5, 0.12],
      [4.4, -2.9, 0.12],
      [-2.9, 2.6, 0.12],
      [4.4, 2.6, 0.12],
      [-2.1, -1.6, 0.6],
      [4.0, -1.5, 0.5],
    ] as V3[]) {
      const [px, pz] = loc(fr, x, z);
      d.post(px, FY, pz, r, r > 0.3 ? 1.0 : 3.4);
    }
  }

  // ---- the back door: an iron blast door standing open in a concrete collar
  {
    const path = galleryPath('back_door');
    const p: V3 = [0, 0, 0];
    const t: V3 = [0, 0, 0];
    const s = path.length - 2.4;
    path.at(s, p);
    path.tangent(s, t);
    const yaw = Math.atan2(t[0], t[2]);
    const fr = { x: p[0], z: p[2], yaw };
    const HINGE_X = 2.25;
    const OPEN = 1.36;
    d.place(
      p[0],
      p[2],
      yaw,
      (m) => {
        // the collar: jambs keyed into the rock, a deep lintel, the marks of the form boards
        for (const sx of [-1, 1]) {
          m.box(sx * 3.0, 2.2, 0, 1.5, 5.6, 1.1, shade(CONCRETE, 0.95 + 0.05 * sx), 0);
          for (let k = 0; k < 6; k++) m.box(sx * 3.0, 0.5 + k * 0.72, 0.56, 1.5, 0.03, 0.02, shade(CONCRETE, 0.7), 0);
          m.box(sx * 2.28, 2.0, 0.5, 0.08, 4.1, 0.14, IRON, 0.4);
        }
        m.box(0, 4.75, 0, 7.5, 1.5, 1.1, CONCRETE, 0);
        m.box(0, 4.06, 0.5, 4.6, 0.12, 0.14, IRON, 0.4);
        for (let k = 0; k < 2; k++) m.box(0, 4.4 + k * 0.6, 0.56, 7.5, 0.03, 0.02, shade(CONCRETE, 0.7), 0);
        m.box(0, -0.2, 0, 4.6, 0.3, 1.2, shade(CONCRETE, 0.8), 0);
        // cribbing wedged between the lintel and the rock over it: sleepers laid lengthways and across, a course each
        for (let l = 0; l < 7; l++) {
          const y = 5.62 + l * 0.24;
          if (l % 2) for (let k = 0; k < 9; k++) tbox(m, -3.4 + k * 0.85 + (hash1(k * 3.1 + l) - 0.5) * 0.2, y, 0, 0.24, 0.24, 1.2 + hash1(k + l) * 0.25, shade(TIM_D, 0.8 + 0.5 * hash1(k * 1.7 + l)));
          else for (const z of [-0.42, 0, 0.42]) for (const s of [-1, 1]) tbox(m, s * 1.9 + (hash1(l + z) - 0.5) * 0.2, y, z, 3.75, 0.23, 0.24, shade(TIM_D, 0.8 + 0.5 * hash1(l * 2.3 + z + s)));
        }
        // hazard stripes on the jamb edges
        for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) m.box(sx * 2.28, 0.35 + k * 0.8, 0.58, 0.1, 0.4, 0.02, k % 2 ? 0x1a1816 : 0xd0a020, 0);
        m.push().translate(0, 4.85, 0.57);
        d.sign(m, 'MOTHER LODE', 0, 0, 0, 3.8, 0.8, { bg: '#2c2420', ink: '#d8dce0', border: '#8a8e92', sub: 'No man below this door without C. Crowe’s word' });
        m.pop();
        // the leaf, swung out into the cavern
        m.push().translate(HINGE_X, 0, 0.62).rotate(0, OPEN, 0);
        const W = 4.4;
        const H = 3.95;
        m.box(-W / 2, H / 2 + 0.05, 0, W, H, 0.16, 0x3a3634, 0.45);
        for (let k = 0; k < 4; k++) m.box(-W / 2, 0.3 + k * 1.15, 0, W + 0.04, 0.16, 0.24, IRON, 0.5);
        for (const x of [-0.12, -W / 2, -W + 0.12]) m.box(x, H / 2 + 0.05, 0, 0.16, H, 0.24, IRON, 0.5);
        for (const side of [-1, 1]) {
          for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) m.box(-0.3 - i * 0.48, 0.3 + k * 1.15, side * 0.13, 0.06, 0.06, 0.03, 0x5a5856, 0.7);
          // the locking wheel and its bars
          m.push().translate(-W / 2 - 0.9, 2.0, side * 0.3).rotate(0, side > 0 ? 0 : Math.PI, 0);
          handWheel(m, 0.62, 0x8a4a30);
          m.pop();
          m.box(-W / 2 - 0.9, 2.0, side * 0.14, 2.6, 0.08, 0.04, STEEL, 0.5);
          // rust weeping from the bottom rail
          m.box(-W / 2, 0.18, side * 0.09, W - 0.3, 0.26, 0.02, shade(RUST, 0.8), 0.1);
        }
        for (const y of [0.5, 2.0, 3.5]) m.cyl(0, y - 0.25, y + 0.25, 0, 0.13, 0.13, 6, IRON, 0.5);
        m.pop();
        hang(d, m, -1.2, 3.75, 0.9, 16);
        spark(m, 1.4, 3.75, 0.9);
      },
      p[1],
    );
    for (const sx of [-1, 1]) d.solid(fr.x, fr.z, yaw, p[1], sx * 3.0, 2.2, 0, 0.75, 2.8, 0.55);
    // (the lintel and the cribbing on it: the mare went up the bank beside the door, stood on the collar and fell off it)
    d.solid(fr.x, fr.z, yaw, p[1], 0, 5.6, 0, 3.8, 1.6, 0.6);
    const [hx, hz] = loc(fr, HINGE_X, 0.62);
    d.solid(hx, hz, yaw + OPEN, p[1], -2.2, 2.0, 0, 2.2, 2.0, 0.14);
  }

  // ---- the west side of the cavern: what came down the shaft and has not gone out yet
  for (let i = 0; i < 9; i++) {
    const a = 2.3 + i * 0.26 + hash1(i * 3.3) * 0.15;
    const fr = 0.66 + 0.2 * hash1(i * 7.7);
    d.put('ore_heap', 322 + Math.cos(a) * 32 * fr, FY - 0.05, 452 + Math.sin(a) * 22 * fr, a * 3, 0.9 + 0.8 * hash1(i * 9.1), 0.8 + 0.3 * hash1(i));
  }
  for (let i = 0; i < 5; i++) {
    const a = -1.2 + i * 0.3;
    d.put('ore_heap', 324 + Math.cos(a) * 20, FY - 0.05, 450 + Math.sin(a) * 15, a * 5, 0.8 + 0.6 * hash1(i * 4.1), 0.8 + 0.3 * hash1(i * 2));
  }
  d.place(
    303.5,
    455.5,
    0.3,
    (m) => {
      // spare timber for sets, stacked on bolsters; lagging boards; a row of empties
      for (const z of [-1.6, 1.6]) tbox(m, 0, 0.1, z, 2.4, 0.2, 0.22, TIM_D);
      for (let l = 0; l < 3; l++) for (let k = 0; k < 6 - l; k++) tbox(m, -0.85 + k * 0.34 + l * 0.17, 0.36 + l * 0.3, (hash1(k * 3 + l) - 0.5) * 0.4, 0.3, 0.28, 4.4, shade(TIM, 0.8 + 0.4 * hash1(k * 2.7 + l * 5)));
      for (let k = 0; k < 7; k++) tbox(m, 2.6, 0.06 + k * 0.07, 0.3 + (hash1(k) - 0.5) * 0.3, 0.9, 0.06, 3.2, shade(PLANK, 0.7 + 0.4 * hash1(k * 3.9)));
      oreCart(m, -3.4, 0, -4.2, 0.9, false);
      oreCart(m, -2.2, 0, -5.4, 0.7, false);
    },
    FY,
  );
  d.solid(303.5, 455.5, 0.3, FY, 0, 0.6, 0, 1.2, 0.6, 2.3);

  // ---- light: two wheels of lanterns high over the platform and the yard
  chandelier(d, 319.5, FY + 9.5, 468.5, 10.5, 60, 0xffd9ae);
  chandelier(d, 329, FY + 11.5, 452.5, 7.6, 56, 0xffe8d2);
  // the south-east corner, past the reach of both wheels: the storekeeper's lamps on their posts among the cases
  for (const [lx, lz] of [
    [339.5, 466.0],
    [345.5, 458.5],
  ] as [number, number][]) {
    const ly = (bowlY(chamber('underhalt'), lx, lz) || FY) - FY;
    stage(d, lx, lz, FY, (m) => {
      tbox(m, lx, ly + 1.5, lz, 0.14, 3.2, 0.14, TIM_D);
      tbox(m, lx - 0.3, ly + 3.0, lz, 0.75, 0.09, 0.09, TIM_D);
      hang(d, m, lx - 0.6, ly + 2.65, lz, 27);
    });
    d.post(lx, FY + ly, lz, 0.14, 3);
  }
  // and the one cold thing down here: the blue lamp that says the cage is manned, on its post by the landing
  stage(d, 313.0, 444.4, FY, (m) => {
    tbox(m, 313.0, 1.5, 444.4, 0.14, 3.0, 0.14, TIM_D);
    tbox(m, 313.0, 0.2, 444.4, 0.3, 0.4, 0.3, shade(TIM_D, 0.8));
    m.rod([313.0, 2.9, 444.4], [313.75, 2.9, 444.75], 0.035, 0.035, 4, IRON, 0.4);
    m.rod([313.0, 2.3, 444.4], [313.55, 2.9, 444.66], 0.025, 0.025, 4, IRON, 0.4);
    m.box(313.75, 2.82, 444.75, 0.26, 0.05, 0.26, IRON, 0.4);
    m.box(313.75, 2.6, 444.75, 0.2, 0.36, 0.2, [0.5, 1.9, 6.5], 0);
    m.box(313.75, 2.4, 444.75, 0.24, 0.05, 0.24, IRON, 0.4);
    m.box(313.0, 1.7, 444.48, 0.5, 0.3, 0.03, 0x1c2c4a, 0);
    m.box(313.0, 1.7, 444.5, 0.36, 0.05, 0.012, 0xd8dce0, 0);
  });
  d.post(313.0, FY, 444.4, 0.12, 3.0);
  d.lamps.push({ pos: new THREE.Vector3(313.9, FY + 2.6, 444.95), color: 0x4a98ff, radius: 30, flicker: 0.02 });
}

// ====================================================================== the Mother Lode

const SILV: Col = [0.84, 0.85, 0.88];
const PLATE: Col = 0x3a3634;
const BRASS: Col = 0xc9973a;
const COPPER: Col = 0x9a5a3a;
const BRICK: Col = 0x7a4636;
const LEATHER: Col = 0x5a1e18;
const EMBER: Col = [5.5, 1.7, 0.4];
const FIRE: Col = [7, 2.2, 0.4];
const GLINT = emit(3.4, 4.0, 5.2);
const GLINT_HOT = emit(6, 7.5, 10);
const SEAM = emit(0.5, 0.95, 1.8);
const COLD = 0xb0c6f0;

/**
 * Native silver as it stands in the dark, root to point: blue-black where it
 * leaves the rock, steel blue up the shaft, and a cold light of its own at the
 * tip. (Mossgate's crystals: deep and saturated at the root, lit at the point,
 * never chalk. Pale all the way up, a column took the lamps' orange and read
 * as plaster.)
 */
const LODE: [number, V3][] = [
  [0, [0.13, 0.14, 0.3]],
  // (each face has its own tone now, so the shaft can be the painting's pale ice: at one tone a wall
  // of them was one sheet of blue, 81,103,212 in the frame where the painting's stand at 98,102,155)
  [0.5, [0.4, 0.42, 0.63]],
  // (the prop tint takes these to 0.78: blue passes 1 under the shoulder and green at the point,
  // so the glow comes up the column from blue to ice and its red stays in the dark)
  [0.82, [0.6, 0.67, 1.02]],
  [1, [1.7, 2.1, 2.5]],
];
function lode(t: number, k = 1): V3 {
  let i = 1;
  while (i < LODE.length - 1 && t > LODE[i]![0]) i++;
  const a = LODE[i - 1]!;
  const b = LODE[i]!;
  const u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  return shade(mixCol(a[1], b[1], u), k);
}
/** The light inside a column, seen as a streak through a face; and the light along an edge. */
const INNER = emit(0.35, 0.6, 1.2);
const ARRIS = emit(0.34, 0.56, 1.05);
const ARRIS_LOW = emit(0.1, 0.18, 0.42);

/**
 * A column of native silver standing on (x, y, z): a few-sided prism, pinched
 * and twisted, with a chisel tip, dark at the root and alight at the point.
 * It is built face by face, as a cut stone is: every face has its own tone, from
 * a bright side round to a dark one, and is parted by a slanting line into two
 * planes (the far side of the stone, seen through it); some carry a streak of
 * the light inside, and some edges catch it. (Lofted as one skin, each column
 * was a single flat pastel from root to shoulder.)
 */
export function shard(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number, seed: number, o: { sides?: number; lx?: number; lz?: number; glint?: number; col?: Col; hot?: boolean } = {}): void {
  const n = o.sides ?? 5;
  const q = (k: number) => R(seed * 7.13 + k * 1.7);
  const lx = (o.lx ?? (q(1) - 0.5) * 0.16) * h;
  const lz = (o.lz ?? (q(2) - 0.5) * 0.16) * h;
  const tw = (q(3) - 0.5) * 1.2;
  const ez = 0.72 + 0.3 * q(4);
  const tx = (q(5) - 0.5) * r * 1.1;
  const tz = (q(6) - 0.5) * r * 1.1;
  const t0 = (-0.6 * r) / h;
  // rings: root, belly, shoulder, neck, point
  const T = [t0, 0.28, 0.6, 0.86, 1];
  // (a long point: the last two fifths of it taper, as a quartz does; shouldered at seven tenths it was a pencil)
  const RR = [1.16, 1.16 - (0.26 * (0.28 - t0)) / (0.6 - t0), 0.9, 0.5, 0.03];
  const SH = [0.22, 0.6, 0.88, 1.05, 1.22];
  // where each ring sits on the way from root to point, and how much of the lamps it throws back
  const AT = [0, 0.26, 0.5, 0.82, 1];
  const GL = [0.1, 0.18, 0.22, 0.28, 0.3]; // (duller: at 0.55 and up every face threw back all the lamps at once and the stand was one sheet of light)
  const OFF = [0, 0, 0, 0.45, 1];
  // no two columns quite the same blue: some lean to violet, some to ice
  const hue = q(7);
  const tint = (c: V3): V3 => [c[0] * (0.86 + 0.5 * hue), c[1] * (1.06 - 0.16 * hue), c[2]];
  const base = (k: number): V3 => (o.col ? shade(o.col, SH[k]!) : tint(lode(AT[k]!, o.hot && k === 4 ? 1.25 : 1)));
  // the corners of each ring
  const P: V3[][] = T.map((t, k) => {
    const cx = x + lx * t + tx * OFF[k]!;
    const cz = z + lz * t + tz * OFF[k]!;
    const rx = r * RR[k]!;
    const out: V3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + tw * t;
      out.push([cx + Math.cos(a) * rx, y + h * t, cz + Math.sin(a) * rx * ez]);
    }
    return out;
  });
  const lerp = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  const key = q(11) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // this face's own tone: bright on the column's lit side, deep on the other, and never quite its neighbour's
    const c = Math.cos(((i + 0.5) / n) * Math.PI * 2 - key);
    // (and face about, light and deep: lit by the lamps alone, two faces side by side came out one tone)
    const f = (0.44 + 0.9 * ((c + 1) / 2) ** 1.4) * (i % 2 ? 0.3 : 1.4) + 0.16 * (q(20 + i * 3) - 0.5);
    // the far side of the stone shows through as a second plane, lighter or deeper, parted on a slant
    const g = q(50 + i * 3) < 0.5 ? 0.42 : 1.35;
    const s0 = 0.24 + 0.52 * q(30 + i * 3);
    const s1 = 0.24 + 0.52 * q(40 + i * 3);
    const streak = !o.col && q(60 + i * 3) < (o.hot ? 0.6 : 0.42) ? 0.025 + 0.035 * q(61 + i * 3) : 0;
    const face = (k: number, u: number, col: Col) => {
      const p = lerp(P[k]![i]!, P[k]![j]!, u);
      return m.vert(p[0], p[1], p[2], col, GL[k]!);
    };
    // (the point keeps its own light whatever the face's tone)
    const tone = (k: number, mul: number): V3 => shade(base(k), k === 4 ? 1 : mul);
    for (let k = 0; k < 3; k++) {
      const sa = s0 + ((s1 - s0) * k) / 3;
      const sb = s0 + ((s1 - s0) * (k + 1)) / 3;
      const cols: [number, number, number][] = streak ? [[0, -streak, f], [streak, 1, f * g]] : [[0, 0, f], [0, 1, f * g]];
      for (const [d0, d1, mul] of cols) {
        // one plane of the face, from the edge (or the split) to the split (or the far edge)
        const a0 = d1 === 1 ? sa + d0 : 0;
        const a1 = d1 === 1 ? 1 : sa + d1;
        const b0 = d1 === 1 ? sb + d0 : 0;
        const b1 = d1 === 1 ? 1 : sb + d1;
        // (a plane is a shade lighter toward the edge it shares with the next face: the edge catches the light)
        const e0 = d1 === 1 ? 1 : 1.25;
        const e1 = d1 === 1 ? 1.25 : 1;
        m.quadI(face(k, a0, tone(k, mul * e0)), face(k + 1, b0, tone(k + 1, mul * e0)), face(k + 1, b1, tone(k + 1, mul * e1)), face(k, a1, tone(k, mul * e1)));
      }
      if (streak) {
        // the light inside: nothing at the root, full at the shoulder
        const lo: Col = k === 0 ? tone(0, f) : k === 1 ? mixCol(tone(1, f), INNER, 0.55) : INNER;
        const hi: Col = k === 0 ? mixCol(tone(1, f), INNER, 0.55) : k === 1 ? INNER : mixCol(tone(3, f), INNER, 0.4);
        m.quadI(face(k, sa - streak, lo), face(k + 1, sb - streak, hi), face(k + 1, sb + streak, hi), face(k, sa + streak, lo));
      }
    }
    // neck to point: one plane
    m.quadI(face(3, 0, tone(3, f)), face(4, 0, tone(4, f)), face(4, 1, tone(4, f)), face(3, 1, tone(3, f * g)));
    // an edge that catches the light: thin, and dying away toward the root
    if (!o.col && q(70 + i * 3) < (o.hot ? 0.8 : 0.5)) {
      // (two pixels broad from across the cave: a hair of it broke into dashes)
      const w = 0.02 * r + 0.008;
      m.rod(P[1]![i]!, P[2]![i]!, w * 0.5, w, 3, ARRIS_LOW, 0);
      m.rod(P[2]![i]!, P[3]![i]!, w, w * 0.8, 3, ARRIS, 0);
    }
  }
  // the point is shut (the Heart hangs point down over the floor); the root is in the rock
  const pc = m.vert(x + lx + tx, y + h, z + lz + tz, base(4), GL[4]!);
  for (let i = 0; i < n; i++) {
    const a = P[4]![(i + 1) % n]!;
    const b = P[4]![i]!;
    m.tri(pc, m.vert(a[0], a[1], a[2], base(4), GL[4]!), m.vert(b[0], b[1], b[2], base(4), GL[4]!));
  }
}

function lodeKinds(d: Dresser): void {
  d.kind('ml_shard', (m) => shard(m, 0, 0, 0, 0.5, 3, 3, { lx: 0, lz: 0 }), 'none', false, 150);
  d.kind('ml_shard6', (m) => shard(m, 0, 0, 0, 0.5, 2.2, 8, { sides: 6, lx: 0.06, lz: -0.04, glint: 2 }), 'none', false, 150);
  // what hangs from the roof: the same silver, point down, with a spark at the tip
  d.kind(
    'ml_hang',
    (m) => {
      // A point of the same silver, cut face by face as the columns are, with two lesser ones
      // crowding its root and a knuckle of the roof's own stone round all three. (A bare spike with
      // an open top, hung by the roof's height at one spot, stood clear of a sloping roof and
      // floated in the dark.)
      m.push().rotate(Math.PI, 0, 0);
      shard(m, 0, -0.7, 0, 0.52, 3.0, 31, { sides: 5, lx: 0.012, lz: -0.01 });
      shard(m, 0.5, -0.7, 0.22, 0.3, 1.7, 32, { sides: 4, lx: 0.12, lz: 0.05 });
      shard(m, -0.42, -0.7, -0.3, 0.26, 1.3, 33, { sides: 4, lx: -0.13, lz: -0.09 });
      m.pop();
      m.blob(0.05, 0.62, 0, 1.15, 0.55, 1.05, 6, 2, [0.034, 0.031, 0.058], 0);
      m.blob(-0.7, 0.7, 0.45, 0.6, 0.4, 0.55, 5, 2, [0.05, 0.046, 0.082], 0);
      // the spark at the tip: one small point, seen from twenty metres below
      m.loft(
        [
          { p: [0, -2.27, 0], rx: 0.07, rz: 0.07, col: GLINT_HOT },
          { p: [0, -2.46, 0], rx: 0.004, rz: 0.004, col: GLINT_HOT },
        ],
        3,
        true,
        false,
      );
    },
    'none',
    false,
    170,
  );
  // a spray of wire silver and quartz needles
  d.kind(
    'ml_spray',
    (m) => {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + R(i) * 0.8;
        const el = 0.35 + 1.1 * R(i * 3 + 1);
        const len = 0.5 + 0.9 * R(i * 5 + 2);
        const dx = Math.cos(a) * Math.cos(el);
        const dz = Math.sin(a) * Math.cos(el);
        const dy = Math.sin(el);
        // The colour interpolates along the whole needle. A lamp's glint
        // at this vertex bleached most of the shaft, even at a distance.
        const root = shade([0.035, 0.061, 0.2], 0.8 + 0.4 * R(i));
        const tip = shade([0.98, 1.39, 1.83], 0.88 + 0.2 * R(i * 7));
        // Stand the section square to the needle, including the nearly
        // horizontal ones. A closed root and four facets meeting at a
        // point cost the same six triangles as the old open-ended taper.
        const run = (len - 0.05) * Math.cos(el);
        const rise = dy * len + 0.1;
        m.push().translate(dx * 0.05, -0.1, dz * 0.05).rotate(Math.atan2(run, rise), Math.PI / 2 - a, 0);
        const x = m.vert(0.078, 0, 0, root);
        const z = m.vert(0, 0, 0.078, root);
        const nx = m.vert(-0.078, 0, 0, root);
        const nz = m.vert(0, 0, -0.078, root);
        const p = m.vert(0, Math.hypot(run, rise), 0, tip);
        m.quadI(x, z, nx, nz).tri(x, p, z).tri(z, p, nx).tri(nx, p, nz).tri(nz, p, x);
        m.pop();
      }
    },
    'none',
    false,
    110,
  );
  // a pile of cast ingots
  d.kind(
    'ml_ingots',
    (m) => {
      let k = 0;
      for (let l = 0; l < 3; l++) {
        for (let i = 0; i < 3 - l; i++) {
          for (const sz of l ? [0] : [-1, 1]) {
            const c = shade(SILV, 0.62 + 0.4 * R(k++ * 3.3));
            m.taper((i - (2 - l) / 2) * 0.4, 0.06 + l * 0.115, sz * 0.19 + (R(k) - 0.5) * 0.04, 0.37, 0.11, 0.33, 0.82, 0.8, c, 0);
          }
        }
      }
      m.box(0.02, 0.352, 0, 0.2, 0.012, 0.05, GLINT, 0);
    },
    'none',
    false,
    90,
  );
  // a bright facet in the rock
  d.kind(
    'ml_glint',
    (m) => {
      // a facet is flat: one diamond, seen from both sides, that flashes as you pass and is gone edge-on
      m.poly(
        [
          [0, -0.5, 0],
          [0.42, 0, 0],
          [0, 0.5, 0],
          [-0.42, 0, 0],
        ],
        undefined,
        undefined,
        undefined,
        true,
      );
    },
    'none',
    false,
    130,
  );
}

/** A rivet head or a stud on a face that looks along local +z: one flat card, since nothing ever sees its sides. */
function stud(m: MeshBuilder, x: number, y: number, z: number, s: number, col: Col, gloss: number): void {
  const h = s / 2;
  m.poly([[x - h, y - h, z + 0.011], [x + h, y - h, z + 0.011], [x + h, y + h, z + 0.011], [x - h, y + h, z + 0.011]], col, gloss);
}

/** A hoop round a pipe or a barrel: a cylinder with no ends, since the thing it binds hides them. */
function band(m: MeshBuilder, x: number, y0: number, y1: number, z: number, r: number, sides: number, col: Col, gloss: number): void {
  m.loft(
    [
      { p: [x, y0, z], rx: r, rz: r, col, gloss },
      { p: [x, y1, z], rx: r, rz: r, col, gloss },
    ],
    sides,
    false,
    false,
  );
}

/** A pan of coals on an iron tripod. */
function brazier(m: MeshBuilder, x: number, y: number, z: number, h = 1.5): void {
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4;
    m.rod([x + Math.cos(a) * 0.42, y, z + Math.sin(a) * 0.42], [x - Math.cos(a) * 0.12, y + h, z - Math.sin(a) * 0.12], 0.03, 0.03, 4, IRON, 0.4);
  }
  m.cyl(x, y + h - 0.06, y + h + 0.22, z, 0.2, 0.36, 7, PLATE, 0.4);
  m.cyl(x, y + h * 0.45, y + h * 0.45 + 0.03, z, 0.22, 0.22, 6, IRON, 0.4);
  m.blob(x, y + h + 0.24, z, 0.28, 0.1, 0.28, 6, 2, EMBER, 0);
  m.blob(x + 0.05, y + h + 0.3, z - 0.04, 0.13, 0.09, 0.13, 5, 2, FLAME, 0);
}

/** An iron-bound strongbox on the frame's floor. */
function strongbox(m: MeshBuilder, x: number, y: number, z: number, yaw: number, open = false): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.box(0, 0.26, 0, 0.92, 0.52, 0.58, 0x27302c, 0.3);
  for (const sx of [-0.33, 0.33]) m.box(sx, 0.26, 0, 0.07, 0.55, 0.61, BRASS, 0.5);
  m.box(0, 0.3, 0.3, 0.14, 0.18, 0.03, BRASS, 0.5);
  for (const sx of [-1, 1]) m.box(sx * 0.47, 0.34, 0, 0.03, 0.05, 0.22, IRON, 0.4);
  if (open) {
    m.push().translate(0, 0.52, -0.29).rotate(-1.15, 0, 0);
    m.box(0, 0.07, 0.29, 0.92, 0.14, 0.58, 0x27302c, 0.3);
    for (const sx of [-0.33, 0.33]) m.box(sx, 0.07, 0.29, 0.07, 0.16, 0.6, BRASS, 0.5);
    m.pop();
    for (let i = 0; i < 6; i++) m.taper(-0.26 + (i % 3) * 0.26, 0.5 + Math.floor(i / 3) * 0.02, -0.12 + Math.floor(i / 3) * 0.24, 0.22, 0.09, 0.2, 0.8, 0.8, shade(SILV, 0.7 + 0.3 * R(i)), 0);
    m.box(0, 0.555, 0.12, 0.12, 0.012, 0.04, GLINT, 0);
  } else {
    m.box(0, 0.55, 0, 0.94, 0.07, 0.6, 0x1f2824, 0.3);
  }
  m.pop();
}

/** Keep the same 345 mm rise in the layered stacks, including without the pack. */
function silverBars(d: Dresser, x: number, y: number, z: number, yaw: number, tint: number): void {
  if (levelOf('cast_silver', 0)) d.packs.place('cast_silver', x, z, yaw, y, 1, { solid: false, bare: true, tint });
  else d.put('ml_ingots', x, y, z, yaw, 1, tint);
}

/** The dais at the east end: plate over cribbing, the throne of machinery against the silver wall, his table and his boxes. */
function croweDais(d: Dresser, c: Chamber): void {
  const FY = c.floorY;
  const X = 409.2;
  const Z = 422;
  const YAW = -Math.PI / 2; // local +z is west, toward the floor; +x is south
  const H = 1.2;
  const FRONT = 4.1;
  const BACK = -2.6;
  const HW = 5;
  const SW = 1.5;
  const N = 5;
  const RUN = 0.34;
  const WELL = FRONT - N * RUN; // where the steps reach the deck
  const PF = 1.5; // front of the throne's plinth (its risers carry straight on from the steps)
  const H2 = H + 0.75;
  const TZ = 0.4; // the throne's seat
  const DZ = (FRONT - BACK) / 5;
  d.place(
    X,
    Z,
    YAW,
    (m) => {
      // ---- the deck: boiler plates, no two alike
      for (let ix = 0; ix < 8; ix++) {
        for (let iz = 0; iz < 5; iz++) {
          const px = -HW + (ix + 0.5) * 1.25;
          const pz = BACK + (iz + 0.5) * DZ;
          if (Math.abs(px) < SW && pz > WELL) continue;
          // only a plate's top is ever seen: one card each, and three slabs under the lot for the deck's edge
          const y = H + 0.01 * ((ix + iz) % 2);
          const hx = 1.23 / 2;
          const hz = (DZ - 0.02) / 2;
          m.poly(
            [
              [px - hx, y, pz + hz],
              [px + hx, y, pz + hz],
              [px + hx, y, pz - hz],
              [px - hx, y, pz - hz],
            ],
            shade(PLATE, 0.75 + 0.6 * R(ix * 3.3 + iz * 7.1)),
            0.4,
          );
        }
      }
      for (const sx of [-1, 1]) m.box((sx * (SW + HW)) / 2, H - 0.05, (FRONT + BACK) / 2, HW - SW, 0.09, FRONT - BACK, shade(PLATE, 0.6), 0.4);
      m.box(0, H - 0.05, (WELL + BACK) / 2, SW * 2, 0.09, WELL - BACK, shade(PLATE, 0.6), 0.4);
      for (const sx of [-1, 1]) {
        // cribbing under the wings, plated on the face
        for (let k = 0; k < 4; k++) tbox(m, (sx * (SW + HW)) / 2, 0.14 + k * 0.29, FRONT - 0.14, HW - SW, 0.27, 0.26, shade(TIM, 0.75 + 0.4 * R(k * 3 + sx)));
        for (let k = 0; k < 3; k++) m.box(sx * (SW + 0.62 + k * 1.16), 0.6, FRONT + 0.01, 1.08, 0.86, 0.04, shade(PLATE, 0.8 + 0.5 * R(k * 5 + sx * 2)), 0.4);
        for (let k = 0; k < 4; k++) for (const y of [0.25, 0.95]) stud(m, sx * (SW + 0.12 + k * 1.16), y, FRONT + 0.035, 0.05, 0x5a5856, 0.6);
        tbox(m, sx * (HW - 0.12), H / 2 - 0.05, (FRONT + BACK) / 2, 0.24, H, FRONT - BACK, shade(TIM, 0.85));
        tbox(m, sx * (SW + 0.1), H / 2 - 0.05, (FRONT + WELL) / 2, 0.2, H, FRONT - WELL, TIM_D);
        m.box((sx * (SW + HW)) / 2, H + 0.02, FRONT - 0.03, HW - SW, 0.05, 0.08, BRASS, 0.5);
        // stanchions and chain along the edge
        const posts = [SW + 0.25, (SW + HW) / 2 + 0.1, HW - 0.2];
        posts.forEach((px, i) => {
          m.cyl(sx * px, H, H + 0.95, FRONT - 0.2, 0.04, 0.03, 5, IRON, 0.4);
          m.blob(sx * px, H + 1.0, FRONT - 0.2, 0.07, 0.07, 0.07, 5, 2, BRASS, 0.5);
          if (i > 0) sagLine(m, [sx * posts[i - 1]!, H + 0.9, FRONT - 0.2], [sx * px, H + 0.9, FRONT - 0.2], 0.16, 0.022, IRON, 0.28);
        });
        brazier(m, sx * (HW - 0.55), H, FRONT - 0.75, 1.5);
      }
      // ---- the steps, let into the front, and the runner up them to the seat
      for (let i = 0; i < N; i++) {
        const y = ((i + 1) * H) / N;
        const z = FRONT - (i + 0.5) * RUN;
        tbox(m, 0, y - 0.04, z, 2 * SW - 0.2, 0.08, RUN + 0.04, shade(PLANK, 0.7 + 0.3 * R(i * 3)));
        m.box(0, y - H / N / 2 - 0.04, z + RUN / 2 - 0.01, 2 * SW - 0.2, H / N, 0.04, shade(PLATE, 0.9), 0.4);
        m.box(0, y + 0.006, z, 1.1, 0.012, RUN + 0.05, shade(LEATHER, 0.9 + 0.2 * (i % 2)), 0);
      }

      // ---- the plinth: three risers more
      for (let i = 0; i < 3; i++) {
        const y = H + (i + 1) * 0.25;
        const z = PF + (2 - i) * 0.3 + 0.15;
        m.box(0, y - 0.125, z, 4.6, 0.25, 0.3, shade(PLATE, 1.0 + 0.25 * (i % 2)), 0.4);
        m.box(0, y + 0.004, z, 1.1, 0.012, 0.32, shade(LEATHER, 0.9 + 0.2 * (i % 2)), 0);
        m.box(0, y - 0.01, z + 0.14, 4.6, 0.03, 0.03, BRASS, 0.5);
      }
      m.box(0, H + 0.375, (PF + BACK) / 2, 4.6, 0.75, PF - BACK, shade(PLATE, 0.9), 0.4);
      for (let k = 0; k < 4; k++) m.box(-1.725 + k * 1.15, H2 + 0.012, (PF + BACK) / 2, 1.13, 0.025, PF - BACK, shade(PLATE, 1.0 + 0.4 * R(k * 9)), 0.4);
      m.box(0, H2 + 0.03, PF - 0.5, 1.1, 0.014, 1.0, LEATHER, 0);

      // ---- the throne
      m.push().translate(0, H2, TZ);
      // the seat is a firebox: he sits on his own boiler
      m.box(0, 0.45, 0, 2.1, 0.9, 1.5, PLATE, 0.4);
      for (const y of [0.08, 0.84]) m.box(0, y, 0, 2.16, 0.1, 1.56, IRON, 0.5);
      m.box(0, 0.43, 0.76, 0.96, 0.44, 0.03, FIRE, 0);
      m.box(0, 0.26, 0.77, 0.9, 0.08, 0.03, [9, 4.2, 0.9], 0);
      for (let k = 0; k < 6; k++) m.box(-0.4 + k * 0.16, 0.43, 0.79, 0.035, 0.48, 0.03, IRON, 0.5);
      m.box(0, 0.69, 0.79, 1.08, 0.07, 0.06, IRON, 0.5);
      m.box(0, 0.18, 0.79, 1.08, 0.07, 0.06, IRON, 0.5);
      for (let k = 0; k < 7; k++) for (const sx of [-1, 1]) stud(m, sx * (0.62 + (k % 2) * 0.3), 0.14 + Math.floor(k / 2) * 0.2, 0.76, 0.05, 0x5a5856, 0.6);
      m.box(0, 0.97, 0.12, 1.5, 0.14, 1.16, LEATHER, 0);
      m.box(0, 0.99, 0.72, 1.5, 0.12, 0.08, shade(LEATHER, 0.7), 0);
      for (const sx of [-1, 1]) {
        // arms: a steam cylinder each, the piston rod run out to a brass ball under the hand
        m.box(sx * 0.95, 1.3, 0.05, 0.16, 0.82, 1.4, shade(PLATE, 1.15), 0.4);
        m.push().translate(sx * 0.95, 1.92, 0.0).rotate(Math.PI / 2, 0, 0);
        m.cyl(0, -0.72, 0.72, 0, 0.25, 0.25, 8, 0x4a4642, 0.5);
        for (const y of [-0.7, -0.05, 0.6]) band(m, 0, y, y + 0.1, 0, 0.28, 8, BRASS, 0.6);
        m.cyl(0, 0.72, 0.84, 0, 0.2, 0.13, 8, BRASS, 0.6);
        m.cyl(0, 0.84, 1.2, 0, 0.045, 0.045, 5, STEEL, 0.6);
        m.blob(0, 1.26, 0, 0.11, 0.11, 0.11, 6, 3, BRASS, 0.6);
        m.pop();
        // a gauge on the face of each arm
        m.push().translate(sx * 0.95, 1.36, 0.76).rotate(Math.PI / 2, 0, 0);
        m.cyl(0, 0, 0.04, 0, 0.15, 0.15, 8, BRASS, 0.6);
        m.cyl(0, 0.04, 0.05, 0, 0.115, 0.115, 8, emit(1.5, 1.2, 0.7), 0);
        m.pop();
        // the stacks behind, three a side, organ-fashion
        for (let k = 0; k < 3; k++) {
          const px = sx * (1.5 + k * 0.52);
          const pz = -1.25 - k * 0.14;
          const hs = [5.0, 6.3, 7.7][k]!;
          m.cyl(px, -0.6, hs, pz, 0.19, 0.16, 7, shade(0x4a4642, 0.8 + 0.3 * R(k * 3 + sx)), 0.4);
          m.cyl(px, hs, hs + 0.34, pz, 0.16, 0.27, 7, IRON, 0.4);
          m.cyl(px, hs + 0.3, hs + 0.345, pz, 0.2, 0.2, 7, emit(5, 1.6, 0.3), 0);
          for (const y of [1.6, hs * 0.55, hs - 0.5]) band(m, px, y, y + 0.1, pz, 0.21, 7, BRASS, 0.6);
          // steam pipe from the foot of each stack round to the cylinders
          m.rod([px, 1.9 + k * 0.25, pz], [sx * 1.12, 1.9 + k * 0.1, -0.7 + k * 0.1], 0.055, 0.055, 5, COPPER, 0.5);
        }
        m.push().translate(sx * 1.3, 2.6, -0.85).rotate(Math.PI / 2, 0, 0);
        m.cyl(0, 0, 0.04, 0, 0.2, 0.2, 8, 0xa82a20, 0.3);
        m.pop();
      }
      // the back: a tapering slab of plate, ribbed and banded, the Hand at its head
      const BH = 4.7;
      const wAt = (y: number) => 2.3 * (1 - (0.4 * (y - 0.9)) / BH);
      m.taper(0, 0.9 + BH / 2, -0.86, 2.3, BH, 0.22, 0.6, 1, PLATE, 0.4);
      for (const sx of [-1, 1]) m.rod([sx * 1.16, 0.9, -0.76], [sx * 0.7, 0.9 + BH, -0.76], 0.045, 0.045, 4, BRASS, 0.6);
      m.box(0, 0.9 + BH + 0.02, -0.8, 1.5, 0.09, 0.3, BRASS, 0.6);
      for (const y of [1.5, 2.6, 3.7, 4.8]) m.box(0, y, -0.74, wAt(y) + 0.06, 0.12, 0.05, IRON, 0.5);
      for (const y of [1.5, 2.6, 3.7, 4.8]) for (let k = 0; k < 5; k++) stud(m, (k - 2) * wAt(y) * 0.22, y, -0.705, 0.05, 0x5a5856, 0.6);
      m.box(0, 2.05, -0.72, 1.3, 1.9, 0.07, LEATHER, 0);
      for (let k = 0; k < 6; k++) stud(m, -0.4 + (k % 3) * 0.4, 1.6 + Math.floor(k / 3) * 0.9, -0.68, 0.06, BRASS, 0.5);
      // the Hand
      m.push().translate(0, 4.25, -0.72);
      m.box(0, -0.05, 0, 0.5, 0.46, 0.05, TIN, 0.5);
      for (let k = 0; k < 4; k++) m.box(-0.19 + k * 0.127, 0.4 + (k === 1 || k === 2 ? 0.07 : 0), 0, 0.1, 0.46, 0.05, TIN, 0.5);
      m.push().translate(-0.36, -0.04, 0).rotate(0, 0, 0.7);
      m.box(0, 0.08, 0, 0.11, 0.36, 0.05, TIN, 0.5);
      m.pop();
      m.pop();
      // the cog behind his head
      {
        const CY = 4.5;
        const CZ0 = -1.05;
        const RR = 2.05;
        const NT = 18;
        for (let i = 0; i < NT; i++) {
          const a0 = (i / NT) * Math.PI * 2;
          const a1 = ((i + 1) / NT) * Math.PI * 2;
          tube(m, [Math.cos(a0) * RR, CY + Math.sin(a0) * RR, CZ0], [Math.cos(a1) * RR, CY + Math.sin(a1) * RR, CZ0], 0.11, shade(PLATE, 1.2), 0.5);
          tube(m, [Math.cos(a0) * (RR - 0.42), CY + Math.sin(a0) * (RR - 0.42), CZ0 + 0.06], [Math.cos(a1) * (RR - 0.42), CY + Math.sin(a1) * (RR - 0.42), CZ0 + 0.06], 0.04, BRASS, 0.6);
          m.push().translate(Math.cos(a0 + 0.17) * (RR + 0.2), CY + Math.sin(a0 + 0.17) * (RR + 0.2), CZ0).rotate(0, 0, a0 + 0.17);
          m.box(0, 0, 0, 0.34, 0.3, 0.22, shade(PLATE, 1.0 + 0.3 * (i % 2)), 0.5);
          m.pop();
          if (i % 3 === 0) m.rod([Math.cos(a0) * 0.5, CY + Math.sin(a0) * 0.5, CZ0], [Math.cos(a0) * RR, CY + Math.sin(a0) * RR, CZ0], 0.07, 0.06, 4, IRON, 0.5);
        }
      }
      d.lamps.push({ pos: m.xf(0, 3.3, 2.3), color: 0xffa050, radius: 21, flicker: 0.12 });
      d.fires.push(m.xf(0, 0.5, 0.8));
      m.pop();

      // ---- the south wing: his survey table
      m.push().translate(3.65, H, 2.0).rotate(0, 0.22, 0);
      tbox(m, 0, 0.8, 0, 2.0, 0.07, 1.05, shade(PLANK, 0.8));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 0.88, 0.4, sz * 0.42, 0.09, 0.8, 0.09, TIM_D);
      tbox(m, 0, 0.3, 0, 1.7, 0.05, 0.05, TIM_D);
      // the survey: every drift bending to one point, the vein coiled like a serpent
      m.box(0, 0.842, 0, 1.6, 0.012, 0.86, [0.74, 0.66, 0.46], 0);
      const coil = (t: number): V3 => [Math.cos(t * 13) * (0.06 + 0.3 * t) + 0.25, 0.853, Math.sin(t * 13) * (0.05 + 0.27 * t)];
      // (inked on the sheet: a flat line, drawn as flat)
      for (let i = 0; i < 20; i++) {
        const a = coil(i / 20);
        const b = coil((i + 1) / 20);
        const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
        const nx = ((b[2] - a[2]) / l) * 0.009;
        const nz = (-(b[0] - a[0]) / l) * 0.009;
        m.poly(
          [
            [a[0] - nx, a[1], a[2] - nz],
            [a[0] + nx, a[1], a[2] + nz],
            [b[0] + nx, b[1], b[2] + nz],
            [b[0] - nx, b[1], b[2] - nz],
          ],
          0xa82a20,
          0,
          0,
          true,
        );
      }
      for (let i = 0; i < 6; i++) m.rod([-0.72, 0.853, -0.36 + i * 0.14], [0.2 + 0.03 * i, 0.853, -0.05 + i * 0.02], 0.005, 0.005, 3, 0x1a1614, 0);
      if (!levelOf('assay_tray', 0) || !made(m, 'assay_tray', -0.57, 0.85, 0.265, -0.12))
        m.box(-0.55, 0.875, 0.25, 0.28, 0.05, 0.2, 0x3a2a20, 0);
      else {
        made(m, 'split_geode', -0.41, 0.85, -0.12, 0.1);
        made(m, 'silver_dust', -0.135, 0.85, 0.266, 0);
      }
      m.push().translate(0.75, 0.87, -0.28).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.3, 0.3, 0, 0.045, 0.045, 6, [0.78, 0.72, 0.55], 0);
      m.pop();
      m.push().translate(0.82, 0.87, -0.16).rotate(0, 0.3, Math.PI / 2);
      m.cyl(0, -0.34, 0.34, 0, 0.04, 0.04, 6, [0.7, 0.64, 0.5], 0);
      m.pop();
      shard(m, -0.7, 0.84, -0.3, 0.07, 0.22, 91, { glint: 1 });
      m.cyl(0.55, 0.84, 0.94, 0.3, 0.045, 0.035, 6, 0x1a1c2a, 0.5);
      spark(m, -0.2, 1.3, -0.38);
      m.box(-0.2, 1.06, -0.38, 0.03, 0.44, 0.03, IRON, 0.3);
      m.pop();
      // the theodolite he read the rock with, and a camp chair
      m.push().translate(4.2, H, 0.2);
      for (let i = 0; i < 3; i++) m.rod([Math.cos(i * 2.094) * 0.5, 0, Math.sin(i * 2.094) * 0.5], [0, 1.32, 0], 0.03, 0.022, 4, shade(WOOD.tan, 0.8), 0);
      m.cyl(0, 1.3, 1.42, 0, 0.1, 0.1, 8, BRASS, 0.6);
      m.push().translate(0, 1.55, 0).rotate(0.25, 0.8, Math.PI / 2);
      m.cyl(0, -0.26, 0.26, 0, 0.05, 0.04, 6, BRASS, 0.6);
      m.pop();
      m.box(0, 1.47, 0, 0.05, 0.14, 0.2, BRASS, 0.6);
      m.pop();
      m.push().translate(2.4, H, 3.0).rotate(0, 2.7, 0);
      m.box(0, 0.45, 0, 0.46, 0.05, 0.44, shade(LEATHER, 1.2), 0);
      m.box(0, 0.8, -0.2, 0.46, 0.5, 0.04, shade(LEATHER, 1.2), 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 0.2, 0.22, sz * 0.19, 0.04, 0.45, 0.04, TIM_D);
      m.pop();

      // ---- the north wing: what the lode has paid him so far
      strongbox(m, -3.9, H, 1.2, 0.2);
      strongbox(m, -2.85, H, 1.05, -0.1);
      strongbox(m, -3.4, H + 0.59, 1.12, 0.05);
      strongbox(m, -3.2, H, 2.55, 0.5, true);
      strongbox(m, -4.3, H, 3.0, 1.3);
      for (let k = 0; k < 4; k++) m.blob(-2.2 + (k % 2) * 0.4, H + 0.2 + (k > 2 ? 0.26 : 0), 2.9 + k * 0.22, 0.26, 0.2, 0.22, 6, 3, shade(0x6e6048, 0.8 + 0.3 * R(k * 3)), 0);
      // a balance for weighing it
      m.push().translate(-4.2, H, -0.2);
      crate(m, 0, 0, 0, 0.8, 0.2, WOOD.dark);
      m.cyl(0, 0.8, 1.35, 0, 0.03, 0.02, 5, BRASS, 0.6);
      m.box(0, 1.35, 0, 0.8, 0.03, 0.03, BRASS, 0.6);
      for (const sx of [-1, 1]) {
        m.rod([sx * 0.38, 1.35, 0], [sx * 0.38, 1.02 + sx * 0.06, 0], 0.006, 0.006, 3, IRON, 0.3);
        m.cyl(sx * 0.38, 1.0 + sx * 0.06, 1.02 + sx * 0.06, 0, 0.14, 0.16, 7, BRASS, 0.6);
      }
      m.taper(-0.38, 0.98, 0, 0.2, 0.08, 0.12, 0.8, 0.8, SILV, 0);
      m.pop();
    },
    FY,
  );
  // ingots stacked along the back of the north wing
  const at = (lx: number, lz: number) => loc({ x: X, z: Z, yaw: YAW }, lx, lz);
  const piles: V3[] = [
    [-3.65, 0, 0.2],
    [-2.8, 0, 0.12],
    [-3.2, 0.345, 0.16],
    [-4.4, 0, 1.95],
    [4.45, 0, 3.3],
  ];
  piles.forEach(([lx, ly, lz], i) => {
    const [ix, iz] = at(lx, lz);
    silverBars(d, ix, FY + H + ly, iz, (R(i) - 0.5) * 0.3, 0.9 + 0.3 * R(i * 3));
  });
  // ---- what can be stood on, and what can't be walked through
  for (const sx of [-1, 1]) d.solid(X, Z, YAW, FY, (sx * (SW + HW)) / 2, H / 2, (FRONT + BACK) / 2, (HW - SW) / 2, H / 2, (FRONT - BACK) / 2);
  d.solid(X, Z, YAW, FY, 0, H / 2, (WELL + BACK) / 2, SW, H / 2, (WELL - BACK) / 2);
  for (let i = 0; i < N; i++) {
    const y = ((i + 1) * H) / N;
    d.solid(X, Z, YAW, FY, 0, y / 2, FRONT - (i + 0.5) * RUN, SW, y / 2, RUN / 2 + 0.02);
  }
  for (let i = 0; i < 3; i++) d.solid(X, Z, YAW, FY, 0, H + ((i + 1) * 0.25) / 2, PF + (2 - i) * 0.3 + 0.15, 2.3, ((i + 1) * 0.25) / 2, 0.17);
  d.solid(X, Z, YAW, FY, 0, H + 0.375, (PF + BACK) / 2, 2.3, 0.375, (PF - BACK) / 2);
  d.solid(X, Z, YAW, FY, 0, H2 + 1.6, TZ - 0.1, 1.25, 1.6, 0.95);
  d.solid(X, Z, YAW, FY, 3.65, H + 0.45, 2.0, 1.05, 0.45, 0.6);
  d.solid(X, Z, YAW, FY, -3.4, H + 0.55, 1.15, 1.1, 0.55, 0.4);
  d.solid(X, Z, YAW, FY, -3.2, H + 0.3, 2.55, 0.5, 0.3, 0.45);
  for (const sx of [-1, 1]) {
    const [bx, bz] = at(sx * (HW - 0.55), FRONT - 0.75);
    d.post(bx, FY + H, bz, 0.3, 1.6);
    d.fires.push(new THREE.Vector3(bx, FY + H + 1.8, bz));
  }
}

/** The smelter on its staging in the north-east: a brick furnace, the pour, the moulds, the day's ingots. */
function croweFurnace(d: Dresser, c: Chamber): void {
  const FY = c.floorY;
  const fr = { x: 403.7, z: 412.6, yaw: -0.894 }; // local +z looks at the middle of the floor
  const HF = 2.0;
  const X0 = -3.2;
  const X1 = 2.6;
  const Z0 = -1.9;
  const Z1 = 1.4;
  const FX = -0.9;
  const FZ = -0.6;
  const under = (lx: number, lz: number) => {
    const [wx, wz] = loc(fr, lx, lz);
    const b = bowlY(c, wx, wz);
    return Number.isNaN(b) ? HF : b - FY;
  };
  d.place(
    fr.x,
    fr.z,
    fr.yaw,
    (m) => {
      planks(m, X0, X1, Z0, Z1, HF, 'x', 71.3);
      // posts down to the slope, girts, braces
      const px = [X0 + 0.15, -1.3, 0.7, X1 - 0.15];
      px.forEach((x, i) => {
        for (const z of [Z1 - 0.12, -0.2]) {
          const b = under(x, z);
          if (b < HF - 0.3) tbox(m, x, (HF + b) / 2 - 0.25, z, 0.22, HF - b + 0.3, 0.22, shade(TIM, 0.8 + 0.3 * R(i * 3 + z)));
        }
        if (i > 0) {
          const x0 = px[i - 1]!;
          const lo = Math.max(under(x0, Z1), under(x, Z1)) + 0.15;
          if (lo < HF - 0.7) {
            m.rod([x0, lo, Z1 - 0.1], [x, HF - 0.3, Z1 - 0.1], 0.05, 0.05, 4, shade(TIM, 0.8), 0);
            m.rod([x0, HF - 0.3, Z1 - 0.1], [x, lo, Z1 - 0.1], 0.05, 0.05, 4, shade(TIM, 0.8), 0);
          }
        }
      });
      tbox(m, (X0 + X1) / 2, HF - 0.22, Z1 - 0.12, X1 - X0 + 0.2, 0.24, 0.2, shade(TIM, 1.1));
      tbox(m, (X0 + X1) / 2, HF - 0.22, -0.2, X1 - X0 + 0.2, 0.24, 0.2, TIM);
      for (const x of [X0, X1]) tbox(m, x, HF - 0.22, (Z0 + Z1) / 2, 0.2, 0.24, Z1 - Z0, TIM);
      tbox(m, (X0 + X1) / 2, HF + 0.06, Z1 - 0.04, X1 - X0, 0.12, 0.06, TIM_D);

      // ---- the furnace
      for (let k = 0; k < 6; k++) m.box(FX, HF + 0.18 + k * 0.36, FZ, 2.7 - (k % 2) * 0.05, 0.345, 2.1 - (k % 2) * 0.05, shade(BRICK, 0.7 + 0.4 * R(k * 3.7)), 0);
      m.taper(FX, HF + 2.16 + 0.42, FZ, 2.66, 0.84, 2.06, 0.4, 0.46, shade(BRICK, 0.72), 0);
      for (const y of [0.5, 1.5, 2.1]) m.box(FX, HF + y, FZ, 2.76, 0.07, 2.16, IRON, 0.4);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(FX + sx * 1.36, HF + 1.08, FZ + sz * 1.06, 0.09, 2.16, 0.09, IRON, 0.4);
      // the fire door, swung open: the one hot thing in a cold room
      m.box(FX, HF + 0.98, FZ + 1.045, 1.0, 0.84, 0.04, FIRE, 0);
      m.box(FX, HF + 0.72, FZ + 1.05, 0.9, 0.3, 0.04, [9, 4.2, 0.9], 0);
      m.box(FX, HF + 1.46, FZ + 1.07, 1.24, 0.12, 0.09, IRON, 0.4);
      m.box(FX, HF + 0.52, FZ + 1.07, 1.24, 0.1, 0.09, IRON, 0.4);
      for (const sx of [-1, 1]) m.box(FX + sx * 0.56, HF + 0.98, FZ + 1.07, 0.12, 0.9, 0.09, IRON, 0.4);
      m.push().translate(FX - 0.62, HF + 0.98, FZ + 1.1).rotate(0, -1.9, 0);
      m.box(-0.5, 0, 0, 1.0, 0.86, 0.06, PLATE, 0.4);
      m.box(-0.5, 0, 0.04, 0.8, 0.07, 0.03, IRON, 0.4);
      m.pop();
      m.box(FX, HF + 0.24, FZ + 1.05, 0.7, 0.2, 0.04, EMBER, 0);
      // the flue, up into the dark and away through the rock
      m.cyl(FX, HF + 2.9, HF + 9.0, FZ - 0.2, 0.33, 0.27, 8, 0x3a3836, 0.3);
      for (const y of [4.2, 6.0, 7.8]) m.cyl(FX, HF + y, HF + y + 0.1, FZ - 0.2, 0.35, 0.35, 8, IRON, 0.4);
      m.rod([FX, HF + 8.9, FZ - 0.2], [FX + 0.6, HF + 11.5, FZ - 4.5], 0.27, 0.25, 8, 0x3a3836, 0.3);
      // the tap, the pour, and a row of moulds going from white heat to silver
      m.box(FX + 1.5, HF + 0.95, FZ + 0.6, 0.4, 0.14, 0.2, IRON, 0.4);
      m.rod([FX + 1.66, HF + 0.93, FZ + 0.6], [FX + 1.9, HF + 0.42, FZ + 0.62], 0.028, 0.02, 4, [10, 6.5, 2.2], 0);
      tbox(m, FX + 2.6, HF + 0.13, FZ + 0.62, 2.0, 0.26, 0.74, TIM_D);
      const fill: Col[] = [emit(12, 7, 2.2), emit(8, 3.2, 0.8), emit(3, 1.0, 0.3), shade(SILV, 0.9), shade(SILV, 1.05)];
      for (let k = 0; k < 5; k++) {
        const x = FX + 1.9 + k * 0.36;
        m.box(x, HF + 0.32, FZ + 0.62, 0.3, 0.12, 0.58, IRON, 0.4);
        m.box(x, HF + 0.385, FZ + 0.62, 0.22, 0.012, 0.48, fill[k]!, 0);
      }
      // the crucible on its crane
      tbox(m, X1 - 0.3, HF + 1.7, Z0 + 0.5, 0.16, 3.4, 0.16, TIM_D);
      tbox(m, X1 - 1.0, HF + 3.3, Z0 + 0.5, 1.8, 0.14, 0.14, TIM_D);
      m.rod([X1 - 0.3, HF + 2.3, Z0 + 0.5], [X1 - 1.5, HF + 3.25, Z0 + 0.5], 0.04, 0.04, 4, IRON, 0.4);
      sagLine(m, [X1 - 1.7, HF + 3.25, Z0 + 0.5], [X1 - 1.7, HF + 1.75, Z0 + 0.5], 0, 0.02, IRON, 0.16);
      m.taper(X1 - 1.7, HF + 1.45, Z0 + 0.5, 0.4, 0.5, 0.4, 1.35, 1.35, PLATE, 0.4);
      m.box(X1 - 1.7, HF + 1.69, Z0 + 0.5, 0.44, 0.02, 0.44, emit(9, 5, 1.6), 0);
      // bellows, coal, tongs, a quench barrel
      m.push().translate(X0 + 0.6, HF + 0.9, FZ + 0.1).rotate(0, Math.PI / 2, 0.1);
      m.taper(0, 0, 0, 1.3, 0.1, 0.8, 0.3, 0.5, 0x4a3020, 0);
      m.taper(0, 0.17, 0, 1.3, 0.26, 0.8, 0.3, 0.5, 0x2a2018, 0);
      m.taper(0, 0.35, 0, 1.3, 0.1, 0.8, 0.3, 0.5, 0x4a3020, 0);
      m.pop();
      for (const sz of [-1, 1]) tbox(m, X0 + 0.6, HF + 0.42, FZ + 0.1 + sz * 0.5, 0.1, 0.84, 0.1, TIM_D);
      tbox(m, X0 + 0.6, HF + 0.28, Z1 - 0.6, 0.9, 0.56, 0.8, shade(TIM_D, 0.9));
      m.blob(X0 + 0.6, HF + 0.56, Z1 - 0.6, 0.38, 0.14, 0.34, 6, 2, 0x0e0c0c, 0.2);
      m.rod([X0 + 1.2, HF + 0.02, Z1 - 0.3], [X0 + 1.05, HF + 1.3, Z1 - 0.9], 0.02, 0.02, 4, 0x8a6a48, 0);
      m.rod([FX + 0.9, HF + 0.02, Z1 - 0.2], [FX + 1.1, HF + 1.2, FZ + 1.1], 0.016, 0.016, 4, STEEL, 0.5);
      m.rod([FX + 1.0, HF + 0.02, Z1 - 0.2], [FX + 1.16, HF + 1.2, FZ + 1.1], 0.016, 0.016, 4, STEEL, 0.5);
      barrel(m, X1 - 0.5, Z1 - 0.5, HF, WOOD.dark);
      d.lamps.push({ pos: m.xf(FX, HF + 1.3, FZ + 2.2), color: 0xff6a22, radius: 21, flicker: 0.26 });
      d.fires.push(m.xf(FX, HF + 1.0, FZ + 0.95));
    },
    FY,
  );
  // the day's ingots along the front of the deck
  for (let i = 0; i < 7; i++) {
    const [ix, iz] = loc(fr, -2.0 + (i % 4) * 0.9 + (i > 3 ? 0.45 : 0), Z1 - 0.42);
    silverBars(d, ix, FY + HF + (i > 3 ? 0.345 : 0), iz, fr.yaw + (R(i * 3) - 0.5) * 0.25, 0.9 + 0.3 * R(i));
  }
  d.solid(fr.x, fr.z, fr.yaw, FY, (X0 + X1) / 2, HF / 2, (Z0 + Z1) / 2, (X1 - X0) / 2, HF / 2, (Z1 - Z0) / 2);
  d.solid(fr.x, fr.z, fr.yaw, FY, FX, HF + 1.3, FZ, 1.4, 1.3, 1.1);
}

/** The steam drill in the south-east, at work on a boss of silver: boiler, derrick, hoses, spoil. */
function croweDrill(d: Dresser, c: Chamber): void {
  const FY = c.floorY;
  const fr = { x: 402.4, z: 431.4, yaw: 0.921 }; // local +z runs out to the boss it is cutting
  const base = (bowlY(c, fr.x, fr.z) || FY) - FY;
  const TOP: V3 = [0, 6.6, 1.7];
  // Retract the cylinder along the steel. Leave a length of bare steel
  // in the light between the nose of the slide and the face it cuts.
  const feedY = 1.99 - 0.68 * Math.sin(0.2);
  const feedZ = -0.27 - 0.68 * Math.cos(0.2);
  d.place(
    fr.x,
    fr.z,
    fr.yaw,
    (m) => {
      m.translate(0, base, 0);
      // a mat of sleepers to stand it on
      for (let k = 0; k < 9; k++) tbox(m, -0.6, 0.02, -0.75 + k * 0.42, 5.6 + 0.4 * R(k), 0.16, 0.36, shade(TIM_D, 0.8 + 0.45 * R(k * 3.1)));
      // The drill meets the foot of the bank at y 8.5. Its old target
      // at the crest is eight metres above it. Bed the vein on that slope.
      if (levelOf('silver_seam', 0)) {
        m.push().translate(-0.37, 1.01, 0.94).rotate(-0.465, Math.PI - 0.18, 0);
        made(m, 'silver_seam', 0, 0, 0, 0, [1.54, 1.72, 1.08]);
        m.pop();
      }
      // ---- the derrick: three legs to a head block
      const feet: V3[] = [
        [-1.7, 0, -0.5],
        [1.7, 0, -0.5],
        [0, 0.6, 3.6],
      ];
      // Rack the frame back over its original footings. The head sits
      // on three braced shoulders so there is daylight across the bit.
      const shoulders: V3[] = [
        [-1.48, 4, 0.66],
        [1.48, 4, 0.66],
        [0, 4, 2.52],
      ];
      for (let i = 0; i < 3; i++) {
        const p = shoulders[i]!;
        m.rod(feet[i]!, p, 0.14, 0.12, 5, TIM, 0);
        m.rod(p, TOP, 0.12, 0.1, 5, TIM, 0);
        m.rod(p, shoulders[(i + 1) % 3]!, 0.08, 0.08, 4, shade(TIM, 1.15), 0);
        m.box(...p, 0.28, 0.28, 0.28, IRON, 0.45);
      }
      m.box(TOP[0], TOP[1] + 0.1, TOP[2], 0.5, 0.36, 0.5, IRON, 0.4);
      // chain fall down to the drill's cradle
      sagLine(m, [0, TOP[1] - 0.1, TOP[2]], [0, feedY + 0.34, feedZ + 0.1], 0, 0.028, IRON, 0.3);
      m.box(0, TOP[1] - 0.5, TOP[2], 0.22, 0.4, 0.3, IRON, 0.5);
      // ---- the drill: a steam cylinder on a slide, the steel run into the silver
      m.push().translate(0, feedY, feedZ).rotate(-0.2, 0, 0);
      m.box(0, -0.22, 0.63, 0.2, 0.12, 3.06, STEEL, 0.5);
      m.push().rotate(Math.PI / 2, 0, 0);
      m.cyl(0, -0.5, 0.7, 0, 0.24, 0.24, 8, 0x4a4642, 0.5);
      for (const y of [-0.5, 0.05, 0.6]) m.cyl(0, y, y + 0.1, 0, 0.27, 0.27, 8, BRASS, 0.6);
      m.cyl(0, 0.7, 0.95, 0, 0.14, 0.09, 6, IRON, 0.5);
      m.cyl(0, 0.95, 4.6, 0, 0.05, 0.045, 6, SILV, 0.9);
      m.cyl(0, -0.72, -0.5, 0, 0.1, 0.2, 6, IRON, 0.5);
      m.pop();
      // valve chest and feed crank
      m.box(0, 0.3, 0.1, 0.22, 0.18, 0.5, IRON, 0.5);
      m.rod([0.14, -0.22, -0.9], [0.4, -0.1, -0.9], 0.02, 0.02, 4, STEEL, 0.5);
      m.push().translate(0.42, -0.1, -0.9).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.015, 0.015, 0, 0.16, 0.16, 8, 0xa82a20, 0.3);
      m.pop();
      m.pop();
      // Seat the column against the underside of the slide, below the bit.
      m.cyl(0, 0.1, 1.97, 1.1, 0.09, 0.08, 6, STEEL, 0.5);
      m.box(0, 1.97, 1.1, 0.31, 0.14, 0.24, IRON, 0.45);
      m.cyl(0, 0.1, 0.24, 1.1, 0.3, 0.2, 6, IRON, 0.4);
      // ---- the boiler on its skid
      m.push().translate(-2.7, 0.1, 0.5);
      for (const sz of [-1, 1]) tbox(m, 0, 0.12, sz * 0.6, 2.2, 0.22, 0.24, TIM);
      m.cyl(0, 0.24, 2.7, 0, 0.78, 0.78, 10, 0x3f3b38, 0.4);
      for (const y of [0.3, 1.1, 1.9, 2.58]) band(m, 0, y, y + 0.1, 0, 0.81, 10, IRON, 0.5);
      m.cyl(0, 2.7, 3.0, 0, 0.78, 0.3, 10, shade(0x3f3b38, 0.85), 0.4);
      m.cyl(0, 3.0, 5.0, 0, 0.2, 0.18, 7, IRON, 0.4);
      m.cyl(0, 5.0, 5.4, 0, 0.18, 0.34, 7, IRON, 0.4);
      // fire door toward the floor, gauge glass, safety valve, the whistle
      m.box(0, 0.75, -0.79, 0.56, 0.44, 0.05, FIRE, 0);
      for (let k = 0; k < 4; k++) m.box(-0.2 + k * 0.135, 0.75, -0.82, 0.03, 0.46, 0.03, IRON, 0.5);
      m.box(0, 1.0, -0.82, 0.68, 0.07, 0.06, IRON, 0.5);
      m.box(0, 0.5, -0.82, 0.68, 0.07, 0.06, IRON, 0.5);
      m.push().translate(0.42, 1.9, -0.68).rotate(Math.PI / 2, -0.55, 0);
      m.cyl(0, 0, 0.04, 0, 0.15, 0.15, 8, BRASS, 0.6);
      m.cyl(0, 0.04, 0.05, 0, 0.115, 0.115, 8, emit(1.5, 1.2, 0.7), 0);
      m.pop();
      m.box(-0.5, 1.6, -0.62, 0.04, 0.6, 0.04, emit(0.9, 1.3, 1.6), 0);
      m.cyl(0.4, 2.9, 3.3, 0.3, 0.05, 0.05, 5, BRASS, 0.6);
      m.blob(0.4, 3.36, 0.3, 0.09, 0.09, 0.09, 5, 2, BRASS, 0.6);
      m.pop();
      // ---- hoses: steam to the drill, water from a barrel
      const hose: V3[] = [
        [-1.95, 1.7, 0.6],
        [-1.5, 0.5, 0.9],
        [-0.9, 0.22, 1.5],
        [-0.3, 0.6, 1.9],
        [0, feedY + 0.1, feedZ],
      ];
      for (let i = 0; i < hose.length - 1; i++) m.rod(hose[i]!, hose[i + 1]!, 0.05, 0.05, 5, i % 2 ? 0x2a2622 : 0x3a322a, 0);
      const hose2: V3[] = [
        [-3.2, 0.5, -0.6],
        [-2.0, 0.2, -0.7],
        [-0.8, 0.2, 0.2],
        [-0.1, 0.5, 0.9],
        [0, 2.0, 1.2],
      ];
      for (let i = 0; i < hose2.length - 1; i++) m.rod(hose2[i]!, hose2[i + 1]!, 0.035, 0.035, 4, 0x4a3a2a, 0);
      barrel(m, -3.6, -0.7, 0.1);
      m.cyl(-3.6, 1.0, 1.03, -0.7, 0.3, 0.3, 8, 0x1c2a30, 0);
      // coal, and what the steel has shaken loose
      m.blob(-3.9, 0.35, 0.9, 0.6, 0.3, 0.5, 6, 2, 0x0e0c0c, 0.2);
      m.rod([-3.4, 0.1, 1.3], [-3.2, 1.2, 0.9], 0.02, 0.02, 4, 0x8a6a48, 0);
      if (levelOf('seam_chip', 0)) {
        // What falls from the drill lands on the sleepers, at the foot
        // of the slope. The old spoil 4.3 m out lay in solid rock.
        tbox(m, -1.03, 0.21, -0.5, 1.16, 0.22, 0.58, TIM);
        made(m, 'seam_chip', -1.17, 0.32, -0.46, Math.PI + 0.28, [0.86, 0.86, 0.86]);
        made(m, 'native_ore', -0.72, 0.32, -0.58, 0.31);
        made(m, 'native_ore', 0.72, 0.1, -0.45, 1.7, [1.35, 1.35, 1.35]);
        made(m, 'native_ore', 1.14, 0.1, -0.21, 0.4, [0.77, 0.77, 0.77]);
      } else {
        for (let k = 0; k < 9; k++) {
          const a = k * 1.9;
          m.blob(Math.cos(a) * (0.5 + 0.8 * R(k)), 0.17, -0.33 + Math.sin(a) * 0.28, 0.16 + 0.2 * R(k * 5), 0.12 + 0.1 * R(k), 0.2, 5, 2, shade(SILV, 0.5 + 0.5 * R(k * 7)), 0);
        }
      }
      // a tub half full of it
      oreCart(m, 1.9, 0.08, 1.6, 0.5, false);
      m.push().translate(1.9, 0.08, 1.6).rotate(0, 0.5, 0);
      m.blob(0, 1.08, 0, 0.4, 0.2, 0.58, 6, 2, shade(SILV, 0.8), 0);
      m.blob(0.1, 1.2, 0.15, 0.2, 0.14, 0.22, 5, 2, SILV, 0);
      m.box(-0.05, 1.3, -0.2, 0.1, 0.012, 0.05, GLINT, 0);
      m.pop();
      // picks and steels against a leg, and the lamp they work by
      for (let k = 0; k < 4; k++) m.rod([1.55 + k * 0.12, 0.1, -0.35], [1.35 + k * 0.05, 1.9 + 0.3 * R(k), -0.42], 0.018, 0.018, 4, k % 2 ? STEEL : RUST, 0.5);
      tbox(m, 1.25, 4.0, 0.3, 0.7, 0.06, 0.06, TIM_D);
      m.rod([1.48, 4, 0.66], [1.48, 4, 0.3], 0.046, 0.046, 5, TIM_D, 0);
      hang(d, m, 1.5, 3.7, 0.3, 15);
    },
    FY,
  );
  for (const [lx, lz, r, h] of [
    [-1.7, -0.5, 0.18, 2.2],
    [1.7, -0.5, 0.18, 2.2],
    [0, 3.6, 0.2, 2.2],
    [-2.7, 0.5, 0.85, 3],
    [0, 1.1, 0.25, 2.8],
    [-3.6, -0.7, 0.4, 1.1],
    [1.9, 1.6, 0.7, 1.3],
  ] as [number, number, number, number][]) {
    const [wx, wz] = loc(fr, lx, lz);
    d.post(wx, FY + base - 0.3, wz, r, h + 0.3);
  }
}

/** They have chained the Heart: great chains from a collar on it to ring-bolts in the walls. */
function croweChains(d: Dresser, c: Chamber, tip: number): void {
  const FY = c.floorY;
  const CX = 393;
  const CZ = 422;
  const CY = tip + 6.5;
  const CR = 3.25;
  stage(d, CX, CZ, FY, (m) => {
    const NS = 14;
    for (let i = 0; i < NS; i++) {
      const a0 = (i / NS) * Math.PI * 2;
      const a1 = ((i + 1) / NS) * Math.PI * 2;
      m.rod([CX + Math.cos(a0) * CR, CY, CZ + Math.sin(a0) * CR], [CX + Math.cos(a1) * CR, CY, CZ + Math.sin(a1) * CR], 0.2, 0.2, 5, PLATE, 0.4);
      if (i % 2 === 0) m.box(CX + Math.cos(a0) * (CR + 0.05), CY, CZ + Math.sin(a0) * (CR + 0.05), 0.3, 0.5, 0.3, IRON, 0.5);
    }
    // bearing (turns), height of the ring in the wall, sag
    const ends: V3[] = [
      [0.0, 10.5, 0.02],
      [0.13, 8.5, 0.05],
      [0.37, 9.5, 0.04],
      [0.56, 8.0, 0.05],
      [0.82, 10.0, 0.04],
    ];
    for (const [turn, h, sg] of ends) {
      const a = turn * Math.PI * 2;
      const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
      const t = reach(c, [CX, FY + h, CZ], dir) + 0.4;
      const from: V3 = [CX + dir[0] * (CR + 0.15), CY, CZ + dir[2] * (CR + 0.15)];
      const to: V3 = [CX + dir[0] * t, h, CZ + dir[2] * t];
      sagLine(m, from, to, t * sg * 3, 0.085, 0x34302e, 0.9);
      // the ring-bolt and its plate
      m.push().translate(to[0] - dir[0] * 0.5, to[1], to[2] - dir[2] * 0.5).rotate(0, -a + Math.PI / 2, 0);
      m.box(0, 0, 0, 0.9, 0.9, 0.12, PLATE, 0.4);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) m.box(sx * 0.34, sy * 0.34, 0.07, 0.1, 0.1, 0.06, IRON, 0.5);
      m.pop();
    }
  });
}

/** A stand of silver columns round (x, z) on a chamber's floor or slope; the big ones are solid. */
function silverStand(d: Dresser, c: Chamber, x: number, z: number, h: number, seed: number, n = 4, spread = 1): void {
  const FY = c.floorY;
  stage(d, x, z, FY, (m) => {
    for (let i = 0; i <= n; i++) {
      const main = i === 0;
      const a = seed * 2.1 + i * 2.4 + R(seed + i) * 0.9;
      const rad = main ? 0 : (0.7 + 1.5 * R(seed * 3 + i)) * spread * (0.6 + h * 0.07);
      const px = x + Math.cos(a) * rad;
      const pz = z + Math.sin(a) * rad;
      const by = bowlY(c, px, pz);
      if (Number.isNaN(by)) continue;
      const hh = main ? h : h * (0.25 + 0.5 * R(seed * 5 + i * 3));
      const r = 0.22 + hh * (main ? 0.1 : 0.085 + 0.05 * R(seed + i * 7));
      // the satellites lean away from the tall one
      shard(m, px, by - FY, pz, r, hh, seed * 11 + i, { sides: main ? 6 : 5, lx: main ? undefined : Math.cos(a) * 0.14, lz: main ? undefined : Math.sin(a) * 0.14, glint: main ? 2 : 1, hot: main });
      if (r > 0.4) d.post(px, by - 0.3, pz, r * 0.92, Math.min(hh * 0.7, 5));
      // broken rock and a chip or two of the silver at the foot of the tall one
      if (main) {
        rubble(m, px, by - FY - 0.1, pz, 1.1 + h * 0.12, 1.1 + h * 0.12, 0.5, seed * 3 + 1, 7, [0.07, 0.066, 0.115]);
        for (let j = 0; j < 3; j++) {
          const ca = seed + j * 2.3;
          const cr = 0.9 + 0.5 * R(seed * 9 + j) + h * 0.06;
          const cx = px + Math.cos(ca) * cr;
          const cz = pz + Math.sin(ca) * cr;
          const cy = bowlY(c, cx, cz);
          if (Number.isNaN(cy)) continue;
          const cluster = ['quartz_sprout', 'quartz_fan', 'quartz_spear'][(seed + j) % 3];
          if (levelOf(cluster, 0) && made(m, cluster, cx, cy - FY - 0.055, cz, -ca)) continue;
          shard(m, cx, cy - FY, cz, 0.1 + 0.06 * R(seed + j * 5), 0.5 + 0.5 * R(seed * 5 + j), seed * 17 + j, { sides: 4, lx: Math.cos(ca) * 0.3, lz: Math.sin(ca) * 0.3 });
        }
      }
    }
  });
  // each stand lights the rock and the floor about its foot (without it the silver lit nothing but itself)
  const fy = bowlY(c, x, z);
  if (!Number.isNaN(fy)) {
    const dx = c.c[0] - x;
    const dz = c.c[2] - z;
    const l = Math.hypot(dx, dz) || 1;
    d.lamps.push({ pos: inAir(c, new THREE.Vector3(x + (dx / l) * 1.6, fy + 1.4 + h * 0.12, z + (dz / l) * 1.6)), color: 0x8fb2ff, radius: 7.5 + h * 0.45, flicker: 0.02, intensity: 0.8 });
  }
}

function motherLode(d: Dresser): void {
  const c = chamber('mother_lode');
  const FY = c.floorY;
  const CX = 393;
  const CZ = 422;
  lodeKinds(d);

  // ---- the Heart: the lode itself, a hanging mass of silver over the middle of the floor
  const TIP = 13.5; // above the floor
  {
    const top = roofY(c, CX, CZ) + 2;
    const L = top - FY - TIP;
    d.place(
      CX,
      CZ,
      0,
      (m) => {
        m.rotate(Math.PI, 0, 0.0);
        shard(m, 0, 0, 0, 3.6, L, 1, { sides: 6, lx: 0, lz: 0, glint: 6, hot: true });
        for (let i = 0; i < 11; i++) {
          const a = i * 0.61 * Math.PI + R(i) * 0.5;
          const rad = 2.6 + 4.6 * R(i * 3 + 1);
          const len = L * (0.3 + 0.52 * R(i * 5 + 2)) * (1 - rad * 0.045);
          const r = 0.8 + 1.5 * R(i * 7 + 3);
          shard(m, Math.cos(a) * rad, -1 + 2 * R(i), Math.sin(a) * rad, r, len, 20 + i, { sides: i % 2 ? 5 : 6, lx: Math.cos(a) * 0.05, lz: Math.sin(a) * 0.05, glint: 2, hot: i % 3 === 0 });
        }
        // roots: knuckles of silver where it leaves the rock
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9;
          m.blob(Math.cos(a) * 6.5, 0.6, Math.sin(a) * 6.5, 3.4, 2.2, 3.0, 6, 3, lode(0.22 + 0.16 * R(i)), 0.5);
        }
      },
      top,
    );
  }

  // ---- columns round the rim of the floor (cover in the fight) and up the first of the slope
  const stands: [number, number, number, number, number][] = [
    // x, z, height, seed, satellites
    [379.2, 414.4, 8.5, 1, 5],
    [384.8, 409.8, 5.5, 2, 4],
    [391.0, 408.3, 6.8, 3, 3],
    [378.2, 421.6, 4.6, 5, 4],
    [378.4, 428.2, 7.5, 6, 4],
    [387.2, 435.6, 5.2, 7, 4],
    [394.6, 436.4, 9.5, 8, 5],
    [405.4, 429.2, 5.2, 10, 2],
    // higher up, out of reach
    [412.2, 414.4, 11, 12, 4],
    [412.4, 429.8, 12.5, 13, 4],
    [375.6, 409.8, 10, 14, 4],
    [389.6, 440.6, 11, 15, 5],
    [374.2, 425.4, 9, 16, 4],
    [402.6, 439.0, 8, 17, 4],
  ];
  for (const [x, z, h, seed, n] of stands) silverStand(d, c, x, z, h, seed, n);

  // ---- bosses: great knuckles of the stuff bulging from the foot of the walls
  stage(d, CX, CZ, FY, (m) => {
    const bosses: [number, number, number, number][] = [
      [407.4, 435.2, 3.4, 1],
      [381.0, 411.2, 2.6, 2],
      [396.6, 439.6, 3.0, 3],
      [373.6, 419.6, 3.6, 4],
      [409.6, 411.0, 2.8, 5],
    ];
    for (const [x, z, r, k] of bosses) {
      const by = (bowlY(c, x, z) || FY + 3) - FY;
      // each knuckle lights the rock it stands in: without it the lode was blue paint in a dark room
      d.lamps.push({ pos: inAir(c, new THREE.Vector3(x + (CX - x) * 0.12, FY + by + r * 0.9, z + (CZ - z) * 0.12)), color: 0xa2b6f0, radius: 8 + r * 2, flicker: 0.02 });
      // a knuckle: fat stubs of it crowding out of one root, like a fist coming through the wall
      m.push().translate(x, by - r * 0.25, z);
      shard(m, 0, 0, 0, r * 0.62, r * 1.15, k * 13, { sides: 6, lx: 0.1, lz: 0.05, glint: 2 });
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + k;
        const out = 0.55 + 0.5 * R(i * 3 + k);
        shard(m, Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45, r * (0.3 + 0.2 * R(i + k)), r * (0.55 + 0.6 * R(i * 5 + k)), k * 9 + i, { sides: i % 2 ? 5 : 6, lx: Math.cos(a) * out, lz: Math.sin(a) * out, glint: 1 });
      }
      m.pop();
    }
  });
  // where nothing of the lode's own may grow: the doors and the works
  const KEEP: V3[] = [
    [396, 405, 4],
    [376, 434, 4],
    [409, 422, 7],
    [403.7, 412.6, 4.6],
    [402, 432.2, 4.6],
  ];
  const kept = (x: number, z: number, grow = 0) => KEEP.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + grow);

  // ---- the walls and the roof: columns standing out of the slope, sprays, hanging points, bright facets
  const axis = new THREE.Vector3();
  const lean = new THREE.Euler();
  for (let i = 0; i < 46; i++) {
    const a = R(i * 3.1) * Math.PI * 2;
    const h = 2.5 + 15 * R(i * 5.3 + 1);
    const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
    const t = reach(c, [CX, FY + h, CZ], dir);
    const x = CX + dir[0] * (t + 0.3);
    const z = CZ + dir[2] * (t + 0.3);
    // leave the doors and the works alone
    if (kept(x, z, 1) && h < 9) continue;
    const s = 0.9 + 1.9 * R(i * 7.7);
    // A column stands in the cave's air, all of it. (Leaning into an overhanging wall, or with its
    // point up in the roof, one showed only a wedge of its dark root: a spike of nothing, afloat.)
    const yaw = a * 3;
    const tall = i % 3 ? 3 : 2.2;
    const fits = (tilt: number, sy: number): boolean => {
      axis.set(0, 1, 0).applyEuler(lean.set(tilt, yaw, tilt * 0.6));
      for (const f of [0.4, 0.7, 1]) {
        const l = tall * sy * f;
        if (rockDist(c, x + axis.x * l, FY + h - 0.8 + axis.y * l, z + axis.z * l) > -0.25 * s) return false;
      }
      return true;
    };
    let tilt = (R(i * 11) - 0.5) * 0.7;
    let sy = s * (0.8 + 0.9 * R(i * 9));
    if (!fits(tilt, sy)) tilt = 0;
    for (let k = 0; k < 6 && !fits(tilt, sy); k++) sy *= 0.82;
    if (!fits(tilt, sy)) continue;
    d.put(i % 3 ? 'ml_shard' : 'ml_shard6', x, FY + h - 0.8, z, yaw, s, 0.95 + 0.4 * R(i), sy, tilt);
  }
  for (let i = 0; i < 70; i++) {
    const a = R(i * 2.3 + 40) * Math.PI * 2;
    const h = 0.6 + 9 * R(i * 4.1 + 41) ** 1.6;
    const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
    const t = reach(c, [CX, FY + h, CZ], dir);
    if (t < 13.2) continue;
    const x = CX + dir[0] * (t + 0.1);
    const z = CZ + dir[2] * (t + 0.1);
    if (kept(x, z)) continue;
    d.put('ml_spray', x, FY + h - 0.15, z, a * 5, 0.7 + 1.3 * R(i * 6.1), 0.85 + 0.3 * R(i), undefined, (R(i * 13) - 0.5) * 0.9);
  }
  for (let i = 0; i < 52; i++) {
    const a = R(i * 1.9 + 80) * Math.PI * 2;
    const f = Math.sqrt(R(i * 3.7 + 81)) * 0.9;
    const x = c.c[0] + Math.cos(a) * c.r[0] * f;
    const z = c.c[2] + Math.sin(a) * c.r[2] * f;
    if (Math.hypot(x - CX, z - CZ) < 8) continue;
    const ry = roofY(c, x, z);
    if (Number.isNaN(ry) || ry < FY + 12) continue;
    const s = 0.8 + 2.4 * R(i * 5.9) ** 2;
    // hung from the highest rock about it, so the root is in the roof all the way round; and none
    // where the roof falls too steeply to hang anything from
    let hi = ry;
    let lo = ry;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      const r2 = roofY(c, x + ox * s * 0.7, z + oz * s * 0.7);
      hi = Math.max(hi, Number.isNaN(r2) ? 1e9 : r2);
      lo = Math.min(lo, Number.isNaN(r2) ? -1e9 : r2);
    }
    if (hi - lo > 2.2 + s) continue;
    d.put('ml_hang', x, hi + 0.1, z, a * 7, s, 0.8 + 0.4 * R(i * 2), s * (1 + 1.4 * R(i * 8.3)));
  }
  for (let i = 0; i < 170; i++) {
    const a = R(i * 1.3 + 200) * Math.PI * 2;
    const el = -0.35 + 1.75 * R(i * 2.9 + 201);
    const dir: V3 = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
    const o: V3 = [CX, FY + 9, CZ];
    const t = reach(c, o, dir) - 0.15;
    if (t < 6) continue;
    d.put('ml_glint', o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t, R(i) * 6, 0.05 + 0.15 * R(i * 4.4) ** 2, R(i * 6.6) < 0.25 ? 9 : 5, undefined, R(i * 9) * 3);
  }

  // ---- the floor: seams of light running out from under the Heart, and a still pool along the west wall
  stage(d, CX, CZ, FY, (m) => {
    const Y = 0.04;
    const strip = (a: V3, b: V3, w0: number, w1: number, col: Col) => {
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l;
      const nz = dx / l;
      m.poly(
        [
          [a[0] - nx * w0, a[1], a[2] - nz * w0],
          [a[0] + nx * w0, a[1], a[2] + nz * w0],
          [b[0] + nx * w1, b[1], b[2] + nz * w1],
          [b[0] - nx * w1, b[1], b[2] - nz * w1],
        ],
        col,
        0,
      );
    };
    // (No seams of light run out from it: as strips of one colour, however short, they were ribbons laid on the floor.
    // The rock's own plates part and hold the light: base/lode.ts)
    // the socket: a ring of light directly under the point
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2;
      const a1 = ((i + 0.7) / 10) * Math.PI * 2;
      const rr = 1.5 + 0.35 * R(i * 3);
      strip([CX + Math.cos(a0) * rr, Y, CZ + Math.sin(a0) * rr], [CX + Math.cos(a1) * (rr + 0.2), Y, CZ + Math.sin(a1) * (rr + 0.2)], 0.04, 0.025, SEAM);
    }

    // the pool: black water lying against the west wall, the Heart drawn in it in broken light
    const PY = 0.055;
    const A0 = 2.55;
    const A1 = 4.1;
    const N = 22;
    const WATER: Col = [0.012, 0.026, 0.05];
    const SHORE: Col = [0.04, 0.085, 0.14];
    const inner = (t: number) => 14.4 - 0.3 - 3.5 * Math.sin(Math.PI * t) ** 0.7 + 0.35 * Math.sin(t * 17);
    for (let i = 0; i < N; i++) {
      const t0 = i / N;
      const t1 = (i + 1) / N;
      const a0 = A0 + (A1 - A0) * t0;
      const a1 = A0 + (A1 - A0) * t1;
      const v = [
        m.vert(CX + Math.cos(a0) * inner(t0), PY, CZ + Math.sin(a0) * inner(t0), SHORE, 0),
        m.vert(CX + Math.cos(a0) * 16.5, PY, CZ + Math.sin(a0) * 16.5, WATER, 0),
        m.vert(CX + Math.cos(a1) * 16.5, PY, CZ + Math.sin(a1) * 16.5, WATER, 0),
        m.vert(CX + Math.cos(a1) * inner(t1), PY, CZ + Math.sin(a1) * inner(t1), SHORE, 0),
      ];
      m.quadI(v[3]!, v[2]!, v[1]!, v[0]!);
      // the water's edge holds a line of light
      strip([CX + Math.cos(a0) * inner(t0), PY + 0.008, CZ + Math.sin(a0) * inner(t0)], [CX + Math.cos(a1) * inner(t1), PY + 0.008, CZ + Math.sin(a1) * inner(t1)], 0.022, 0.022, emit(0.3, 0.62, 1.0));
    }
    for (let i = 0; i < 60; i++) {
      const t = 0.08 + 0.84 * R(i * 3.3 + 7);
      const a = A0 + (A1 - A0) * t;
      const r0 = inner(t) + 0.3;
      const rr = r0 + (15.2 - r0) * R(i * 5.1 + 8);
      const len = 0.15 + 0.45 * R(i * 7.7);
      const px = CX + Math.cos(a) * rr;
      const pz = CZ + Math.sin(a) * rr;
      // dashes lie along the shore, as a light does on water seen from across it
      const tx = -Math.sin(a) * len * 0.5;
      const tz = Math.cos(a) * len * 0.5;
      strip([px - tx, PY + 0.012, pz - tz], [px + tx, PY + 0.012, pz + tz], 0.035, 0.012, R(i * 9.9) < 0.22 ? GLINT : emit(0.25, 0.5, 0.95));
    }
  });

  // ---- light: the Heart's own cold glow, hung high, and a second under the vault
  d.lamps.push({ pos: new THREE.Vector3(CX, FY + TIP - 1.5, CZ), color: COLD, radius: 50, flicker: 0.02, intensity: 0.5 });
  d.lamps.push({ pos: new THREE.Vector3(386, FY + 26, 429), color: 0xa9aed0, radius: 40, flicker: 0.02, intensity: 0.7 });
  d.lamps.push({ pos: new THREE.Vector3(380.5, FY + 1.6, 424.5), color: 0x7fd4ff, radius: 14, flicker: 0.03 });

  // ---- and against all that cold, Tinplate Crowe's works
  croweDais(d, c);
  croweFurnace(d, c);
  croweDrill(d, c);
  croweChains(d, c, TIP);
  winchStand(d); // where Sam works it

  // ---- by the back door: cases marked for the next train out, and a lamp to load by
  {
    const spots: [number, number, number, number][] = [
      [381.1, 431.9, 0, 0.3],
      [381.5, 432.2, 1, 0.5],
      [380.3, 433.0, 0, 0.9],
    ];
    spots.forEach(([x, z, l, yaw], i) => d.put('ms_tincrate', x, (bowlY(c, x, z) || FY) + l * 0.86, z, yaw, 1, 0.8 + 0.3 * R(i * 3.7)));
    // Two crib timbers give the bars a level shelf above the sloping rock.
    const ledge = (bowlY(c, 382.9, 431.7) || FY) + 0.4;
    d.place(382.9, 431.7, 0.7, (m) => {
      for (const x of [-0.32, 0.32]) tbox(m, x, -0.48, 0, 0.19, 0.72, 0.48, TIM_D);
      tbox(m, 0, -0.06, 0, 1.02, 0.12, 0.54, TIM);
    }, ledge);
    silverBars(d, 382.9, ledge, 431.7, 0.7, 1.1);
    silverBars(d, 381.55, (bowlY(c, 381.5, 432.2) || FY) + 1.72, 432.2, 0.2, 1);
    d.solid(381.5, 432.3, 0.4, FY, 0, 0.9, 0, 1.0, 0.9, 0.7);
    const px = 379.8;
    const pz = 431.3;
    const py = (bowlY(c, px, pz) || FY) - FY;
    stage(d, px, pz, FY, (m) => {
      tbox(m, px, py + 1.5, pz, 0.14, 3.3, 0.14, TIM_D);
      tbox(m, px + 0.3, py + 3.0, pz, 0.75, 0.09, 0.09, TIM_D);
      m.rod([px, py + 2.3, pz], [px + 0.5, py + 2.95, pz], 0.04, 0.04, 4, TIM_D, 0);
      hang(d, m, px + 0.6, py + 2.65, pz, 14);
    });
    d.post(px, FY + py, pz, 0.14, 3);
  }

  // ---- the back door's mouth in the chamber wall: a timbered portal, lagged to either side and
  // overhead with boards that lean back with the rock. (Bare, the passage's own dark rock came
  // through the silver wall in a ragged black patch of saw teeth, lit by nothing.)
  {
    const path = galleryPath('back_door');
    const p: V3 = [0, 0, 0];
    const t: V3 = [0, 0, 0];
    path.at(0, p);
    path.tangent(0.5, t);
    const yaw = Math.atan2(t[0], t[2]);
    const fr = { x: p[0], z: p[2], yaw };
    const Y0 = p[1];
    // how far along the heading the chamber's wall stands, at a point across the mouth and a height
    const face = (lx: number, ly: number): number => {
      for (let lz = -9; lz < 3; lz += 0.1) {
        const [wx, wz] = loc(fr, lx, lz);
        if (rockDist(c, wx, Y0 + ly, wz) > -0.3) return lz;
      }
      return 3;
    };
    d.place(
      p[0],
      p[2],
      yaw,
      (m) => {
        const LO = 0.4;
        const HEAD = 3.25;
        const TOP = 4.9;
        const at = (lx: number, ly: number, out = 0): V3 => [lx, ly, face(lx, Math.max(ly, LO)) - out];
        // a sheet of boards from the wall's line at one height to its line at another
        const sheet = (x0: number, x1: number, y0: number, y1: number, seed: number, tone: number): void => {
          const o = at(x1, y0);
          const a = at(x0, y0);
          const b = at(x1, y1);
          boards(m, o, [a[0] - o[0], 0, a[2] - o[2]], [0, y1 - y0, b[2] - o[2]], shade(TIM, tone), seed, { bw: 0.3, gap: 0.03, th: 0.05, uneven: 0.12 });
        };
        sheet(1.6, 2.9, -1.2, TOP, 3, 0.95);
        sheet(2.9, 4.3, -1.2, TOP - 0.5, 4, 0.82);
        sheet(-2.9, -1.6, -1.2, TOP, 5, 0.88);
        sheet(-4.3, -2.9, -1.2, TOP - 0.4, 6, 1.0);
        sheet(-1.6, 1.6, HEAD, TOP, 7, 0.8);
        // the set that carries it: posts at the door, a cap across them, a waler over the boards
        for (const sx of [-1, 1]) {
          baulk(m, at(sx * 1.78, -0.8, 0.2), at(sx * 1.6, HEAD + 0.1, 0.2), 0.34, 0.34, TIM, { arris: true, k0: 0.75, up: [0, 0, 1] });
          baulk(m, at(sx * 4.3, -0.8, 0.14), at(sx * 4.3, TOP - 0.7, 0.14), 0.26, 0.26, shade(TIM, 0.9), { k0: 0.75, up: [0, 0, 1] });
          baulk(m, at(sx * 1.66, 2.3, 0.26), at(sx * 0.75, HEAD + 0.1, 0.26), 0.16, 0.16, shade(TIM, 0.85));
        }
        baulk(m, at(-2.3, HEAD + 0.28, 0.24), at(2.3, HEAD + 0.28, 0.24), 0.38, 0.36, shade(TIM, 1.08), { arris: true });
        baulk(m, at(-4.5, TOP - 1.0, 0.12), at(-1.9, TOP - 0.2, 0.12), 0.2, 0.2, shade(TIM, 0.92));
        baulk(m, at(1.9, TOP - 0.2, 0.12), at(4.5, TOP - 1.1, 0.12), 0.2, 0.2, shade(TIM, 0.92));
      },
      Y0,
    );
  }
}

// ====================================================================== the Deep Workings

const BLANKETS: Col[] = [0x7a2e24, 0x3f5468, 0x5a5a3a, 0x6a5a7a, 0x8a6a3a];
const BONE: Col = 0xd8d0b8;

/** A flat strip lying on the frame's floor from a to b (half widths w0, w1), facing up. */
export function flat(m: MeshBuilder, a: V3, b: V3, w0: number, w1: number, col: Col): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l = Math.hypot(dx, dz) || 1;
  const nx = -dz / l;
  const nz = dx / l;
  m.poly(
    [
      [a[0] - nx * w0, a[1], a[2] - nz * w0],
      [a[0] + nx * w0, a[1], a[2] + nz * w0],
      [b[0] + nx * w1, b[1], b[2] + nz * w1],
      [b[0] - nx * w1, b[1], b[2] - nz * w1],
    ],
    col,
    0,
  );
}

/** A two-high miner's bunk, 2 m long along local x. */
function bunk(m: MeshBuilder, x: number, y: number, z: number, yaw: number, seed: number): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, sx * 0.96, 0.95, sz * 0.4, 0.09, 1.9, 0.09, shade(TIM_D, 0.9 + 0.2 * R(seed + sx + sz * 3)));
  for (let k = 0; k < 2; k++) {
    const by = 0.42 + k * 0.9;
    tbox(m, 0, by, 0, 1.92, 0.06, 0.8, shade(PLANK, 0.65 + 0.3 * R(seed * 3 + k)));
    for (const sz of [-1, 1]) tbox(m, 0, by + 0.09, sz * 0.41, 1.92, 0.16, 0.04, TIM);
    if (R(seed * 5 + k) > 0.22) {
      // a straw tick, a blanket thrown back, a pillow
      m.push().translate(0, by + 0.03, 0);
      bedding(m, 1.82, 0.76, seed * 3 + k, shade(BLANKETS[Math.floor(R(seed * 7 + k) * BLANKETS.length)]!, 0.9), R(seed * 11 + k) < 0.3);
      m.pop();
    } else {
      m.push().translate(0.5, by + 0.13, 0).rotate(0, 0.2, Math.PI / 2);
      m.cyl(0, -0.3, 0.3, 0, 0.1, 0.1, 6, BLANKETS[Math.floor(R(seed * 9) * BLANKETS.length)]!, 0);
      m.pop();
    }
  }
  // the ladder at the foot
  for (const sz of [-0.2, 0.2]) tbox(m, 1.03, 0.9, sz, 0.04, 1.8, 0.04, TIM);
  for (let k = 0; k < 4; k++) tbox(m, 1.03, 0.3 + k * 0.38, 0, 0.03, 0.03, 0.4, shade(PLANK, 0.9));
  // boots under it
  boots(m, -0.42 + 0.6 * R(seed), 0, 0.6, 0.3 * R(seed * 3) - 0.1, seed);
  m.pop();
}

/** A pot-bellied stove with its pipe run up to pipeTop. */
export function potStove(m: MeshBuilder, x: number, y: number, z: number, pipeTop: number): void {
  // (art/mine: with the pipe's first length)
  const there = made(m, 'pot_stove', x, y, z, 0);
  if (!there) {
    for (let i = 0; i < 3; i++) m.rod([x + Math.cos(i * 2.094) * 0.3, y, z + Math.sin(i * 2.094) * 0.3], [x + Math.cos(i * 2.094) * 0.22, y + 0.2, z + Math.sin(i * 2.094) * 0.22], 0.03, 0.03, 4, IRON, 0.4);
    m.cyl(x, y + 0.16, y + 0.22, z, 0.36, 0.36, 8, IRON, 0.4);
    m.cyl(x, y + 0.22, y + 0.72, z, 0.25, 0.35, 8, 0x2a2624, 0.3);
    m.cyl(x, y + 0.72, y + 1.12, z, 0.35, 0.24, 8, 0x322c28, 0.3);
    m.cyl(x, y + 1.12, y + 1.18, z, 0.28, 0.28, 8, IRON, 0.4);
    m.box(x, y + 0.6, z + 0.32, 0.24, 0.22, 0.05, FIRE, 0);
    for (let k = 0; k < 3; k++) m.box(x - 0.08 + k * 0.08, y + 0.6, z + 0.35, 0.02, 0.24, 0.02, IRON, 0.4);
    m.box(x, y + 0.36, z + 0.33, 0.2, 0.06, 0.04, EMBER, 0);
  }
  m.cyl(x, y + (there ? 1.44 : 1.18), pipeTop, z - 0.1, 0.075, 0.075, 8, IRON, 0.3);
  for (let h = y + 2.6; h < pipeTop - 0.4; h += 1.4) m.cyl(x, h, h + 0.07, z - 0.1, 0.09, 0.09, 8, 0x4a4642, 0.3);
  // the kettle
  if (made(m, 'coffee_pot', x + 0.08, y + 1.18, z + 0.12, 0.4)) return;
  m.blob(x + 0.08, y + 1.3, z + 0.02, 0.13, 0.11, 0.13, 6, 3, 0x1e1c1c, 0.4);
  m.rod([x + 0.18, y + 1.3, z + 0.02], [x + 0.3, y + 1.38, z + 0.02], 0.02, 0.012, 4, 0x1e1c1c, 0.4);
}

/** A rack of track tools leaning along local x, their heads to local +z. */
export function toolRack(m: MeshBuilder, x: number, y: number, z: number, yaw: number, len: number, seed: number): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  // (art/mine: one for each two metres)
  const racks = Math.max(1, Math.round(len / 2));
  let there = true;
  for (let i = 0; i < racks && there; i++) there = made(m, 'tool_rack', ((i + 0.5) / racks - 0.5) * len, 0, 0, 0);
  if (there) {
    m.pop();
    return;
  }
  for (const sx of [-1, 1]) {
    tbox(m, (sx * len) / 2, 0.9, 0, 0.1, 1.8, 0.1, TIM_D);
    m.rod([(sx * len) / 2, 0, 0.55], [(sx * len) / 2, 1.2, 0.04], 0.04, 0.04, 4, TIM_D, 0);
  }
  tbox(m, 0, 1.45, 0, len + 0.2, 0.09, 0.09, TIM);
  tbox(m, 0, 0.12, 0.3, len, 0.07, 0.34, TIM_D);
  const n = Math.floor((len - 0.3) / 0.3);
  for (let i = 0; i < n; i++) {
    const tx = -len / 2 + 0.3 + i * 0.3;
    const kind = Math.floor(R(seed * 3.1 + i * 1.7) * 4);
    const top = 1.56 + 0.12 * R(seed + i * 5);
    if (kind === 3) {
      m.rod([tx, 0.16, 0.34], [tx, top + 0.3, 0.02], 0.018, 0.014, 4, STEEL, 0.5);
      continue;
    }
    m.rod([tx, 0.16, 0.34], [tx, top, 0.03], 0.021, 0.021, 4, shade(0x8a6a48, 0.8 + 0.3 * R(i + seed)), 0);
    if (kind === 0) {
      // a pick
      m.box(tx, top, 0.03, 0.52, 0.05, 0.05, STEEL, 0.5);
      for (const sx of [-1, 1]) m.taper(tx + sx * 0.3, top - 0.03, 0.03, 0.1, 0.05, 0.04, 0.3, 0.6, STEEL, 0.5);
    } else if (kind === 1) {
      // a shovel, blade down
      m.taper(tx, 0.3, 0.33, 0.2, 0.3, 0.03, 0.6, 1, shade(STEEL, 0.9), 0.5);
    } else {
      // a spike maul
      m.box(tx, top, 0.03, 0.3, 0.08, 0.08, IRON, 0.5);
    }
  }
  m.pop();
}

/** A boiler-plate mantlet with a loophole, propped from behind; its face is local -z. */
function mantlet(m: MeshBuilder, x: number, y: number, z: number, yaw: number): void {
  m.push().translate(x, y, z).rotate(-0.16, yaw, 0);
  const seed = x * 3.7 + z;
  const r = (k: number): number => R(seed + k * 2.3);
  for (const s of [-1, 1]) {
    // a sheet cut from a boiler: its corners nipped off, scale and rust in panels, the rust running down from every rivet
    const c = shade(mixCol(0x4c4644, 0x6a4632, 0.25 + 0.3 * r(s)), 0.92 + 0.2 * r(s + 3));
    const cx = s * 0.49;
    const [w, h] = [0.47, 1.9];
    const [nx, ny] = [4, 6];
    const P = (i: number, j: number, zz: number): V3 => {
      const [u, v] = [(i / nx) * 2 - 1, j / ny];
      const nip = v > 0.99 && Math.abs(u) > 0.99 ? 0.07 : 0;
      return [cx + u * (w - nip), v * h - nip * 0.6, zz + 0.008 * (r(i * 3 + j * 7 + s) - 0.5) - 0.012 * (1 - u * u)];
    };
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        // (toned at the corners, so that the rust runs from one into the next: a tone to a panel read as patchwork)
        const flat = (at: readonly (readonly [number, number])[], zz: number, k: number): void => {
          const v = at.map(([a, b]) => {
            const p = P(a, b, zz);
            const rust = 0.5 * r(a * 5 + b * 11 + s) ** 2 + (b === 0 ? 0.45 : b === 1 ? 0.15 : 0);
            return m.vert(p[0], p[1], p[2], shade(mixCol(c, 0x7a4428, rust), k * (0.9 + 0.18 * r(a + b * 3 + s * 5))), 0.3);
          });
          m.tri(v[0]!, v[1]!, v[2]!);
          m.tri(v[0]!, v[2]!, v[3]!);
        };
        flat([[i + 1, j], [i, j], [i, j + 1], [i + 1, j + 1]], -0.022, 1);
        flat([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], 0.022, 0.8);
      }
    m.box(cx, h - 0.004, 0, w * 1.84, 0.012, 0.05, shade(c, 1.5), 0.4);
    for (const e of [-1, 1]) m.box(cx + e * (w - 0.004), h / 2 - 0.03, 0, 0.012, h - 0.09, 0.05, shade(c, 1.25), 0.4);
    // straps top and bottom, round rivets, a streak under each
    for (const y1 of [0.2, 1.0, 1.72]) {
      m.box(cx, y1, -0.036, w * 1.9, 0.09, 0.014, shade(c, 0.74), 0.4);
      for (let k = 0; k < 4; k++) {
        const rx = cx - w * 0.8 + (k * w * 1.6) / 3;
        m.rod([rx, y1, -0.04], [rx, y1, -0.062], 0.021, 0.012, 6, shade(c, 1.35), 0.55);
        const l = 0.12 + 0.3 * r(k * 7 + y1 * 5 + s);
        m.poly([[rx + 0.014, y1 - 0.045, -0.0385], [rx - 0.014, y1 - 0.045, -0.0385], [rx - 0.004, y1 - 0.045 - l, -0.037], [rx + 0.005, y1 - 0.045 - l, -0.037]], 0x7a4224, 0, 0, true);
      }
    }
    // where it has been shot at: bright dents that did not go through
    for (let k = 0; k < 5; k++) {
      const [px, py] = [cx + (r(k * 3 + s * 9) - 0.5) * 0.74, 0.4 + 1.2 * r(k * 5 + s * 7)];
      m.rod([px, py, -0.033], [px, py, -0.039], 0.03, 0.02, 7, shade(c, 1.9), 0.7);
      m.rod([px, py, -0.036], [px, py, -0.041], 0.013, 0.01, 6, shade(c, 0.4), 0.2);
    }
    // the prop behind, its foot against a cleat
    m.rod([s * 0.6, 1.5, 0.03], [s * 0.7, 0.0, 0.9], 0.045, 0.05, 6, shade(TIM, 0.8), 0);
    m.box(s * 0.6, 1.5, 0.035, 0.16, 0.14, 0.03, shade(c, 0.9), 0.4);
    m.box(s * 0.7, 0.12, 1.0, 0.3, 0.09, 0.12, TIM_D, 0);
  }
  // the loophole, its shutter slid half across on two runners
  m.box(0, 1.5, -0.034, 0.5, 0.13, 0.02, 0x0c0b0a, 0);
  for (const e of [-1, 1]) m.box(0.06, 1.5 + e * 0.085, -0.045, 0.74, 0.03, 0.03, IRON, 0.5);
  m.box(0.3, 1.5, -0.05, 0.26, 0.135, 0.014, 0x5a4a42, 0.4);
  m.rod([0.22, 1.5, -0.055], [0.22, 1.5, -0.085], 0.012, 0.016, 6, IRON, 0.6);
  m.pop();
}

/** A heap of broken rock: n angular lumps piled to h over an ellipse. */
export function rubble(m: MeshBuilder, x: number, y: number, z: number, rx: number, rz: number, h: number, seed: number, n: number, col: Col): void {
  for (let i = 0; i < n; i++) {
    const a = R(seed * 3.3 + i * 1.9) * Math.PI * 2;
    const f = Math.sqrt(R(seed * 5.1 + i * 2.7));
    const px = x + Math.cos(a) * rx * f;
    const pz = z + Math.sin(a) * rz * f;
    const s = (0.35 + 0.75 * R(seed + i * 7.3)) * (1.25 - f * 0.6) * Math.min(1, h / 2 + 0.3);
    const py = y + h * (1 - f) * (1 - f) * 0.85 + s * 0.2;
    m.push().translate(px, py, pz).rotate(R(i + seed) * 2, R(i * 3 + seed) * 6, R(i * 5 + seed) * 2);
    m.blob(0, 0, 0, s, s * (0.55 + 0.3 * R(i * 9)), s * (0.7 + 0.4 * R(i * 11)), 5, 2, shade(col, 0.6 + 0.55 * R(seed * 2 + i * 3.7)), 0);
    m.pop();
  }
}

/** A timber prop from the floor to a head board (jammed against whatever is above). */
export function stull(m: MeshBuilder, x: number, y0: number, y1: number, z: number, r = 0.15, seed = 1): void {
  const lean = (R(seed) - 0.5) * 0.3;
  m.rod([x, y0 - 0.2, z], [x + lean, y1, z + (R(seed * 3) - 0.5) * 0.3], r, r * 0.85, 5, shade(TIM, 0.8 + 0.3 * R(seed * 5)), 0);
  tbox(m, x + lean, y1 - 0.02, z, r * 5.5, 0.12, r * 3.2, shade(TIM, 0.7));
  tbox(m, x, y0 + 0.04, z, r * 4, 0.08, r * 4, TIM_D);
}

/** A ladder from a to b with its rungs running along (nx, nz). */
export function rungs(m: MeshBuilder, a: V3, b: V3, nx: number, nz: number, w = 0.44): void {
  for (const s of [-1, 1]) tube(m, [a[0] + nx * w * 0.5 * s, a[1], a[2] + nz * w * 0.5 * s], [b[0] + nx * w * 0.5 * s, b[1], b[2] + nz * w * 0.5 * s], 0.028, TIM);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.floor(len / 0.36);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    tube(m, [x - nx * w * 0.5, y, z - nz * w * 0.5], [x + nx * w * 0.5, y, z + nz * w * 0.5], 0.018, shade(PLANK, 0.9));
  }
}

/** deep_1: the track gang's old camp at the head of the workings, with Crowe's guard dug in across the way from the shaft. */
function deepCamp(d: Dresser): void {
  const c = chamber('deep_1');
  const FY = c.floorY;
  // ---- the barricade: bags across the west door with a gap, wings turned back
  sandbags(d, 359.0, 430.4, 359.5, 434.2, FY, 4);
  sandbags(d, 359.5, 437.8, 359.0, 441.4, FY, 4);
  sandbags(d, 359.0, 430.4, 360.7, 429.6, FY, 3);
  sandbags(d, 359.0, 441.4, 360.7, 442.2, FY, 3);
  d.put('ms_tincrate', 361.7, FY, 439.2, 0.3, 1, 0.95);
  d.put('ms_tincrate', 361.5, FY, 431.6, -0.2, 1, 0.85);
  d.put('ms_tincrate', 361.6, FY + 0.86, 431.5, 0.4, 1, 1.0);
  d.solid(361.7, 439.2, 0.3, FY, 0, 0.43, 0, 0.43, 0.43, 0.43);
  d.solid(361.5, 431.6, -0.2, FY, 0, 0.86, 0, 0.43, 0.86, 0.43);
  stage(d, 366, 434, FY, (m) => {
    mantlet(m, 360.3, 0, 432.5, Math.PI / 2 + 0.15);
    mantlet(m, 360.3, 0, 439.9, Math.PI / 2 - 0.12);
    // a tub on its side narrows the gap
    m.push().translate(360.1, 0.5, 437.3).rotate(0, 0.35, Math.PI / 2 + 0.1);
    oreCart(m, 0, -0.5, 0, 0, false);
    m.pop();
    // the Tin Hand's standard
    tbox(m, 360.9, 1.7, 434.0, 0.08, 3.4, 0.08, TIM_D);
    m.push().translate(360.9, 3.0, 434.0).rotate(0, -Math.PI / 2, 0);
    m.box(0, 0, 0.06, 0.66, 0.8, 0.04, 0x2c2420, 0);
    m.box(0, -0.08, 0.09, 0.24, 0.22, 0.02, TIN, 0.5);
    for (let k = 0; k < 4; k++) m.box(-0.09 + k * 0.06, 0.14 + (k === 1 || k === 2 ? 0.03 : 0), 0.09, 0.045, 0.22, 0.02, TIN, 0.5);
    m.pop();
    tbox(m, 360.8, 1.5, 441.0, 0.12, 3.0, 0.12, TIM_D);
    tbox(m, 361.05, 2.9, 441.0, 0.6, 0.07, 0.07, TIM_D);
    spark(m, 361.3, 2.6, 441.0);
    // the guard's fire
    brazier(m, 362.0, 0, 438.4, 1.1);
    d.lamps.push({ pos: m.xf(362.0, 1.7, 438.4), color: 0xff8a3a, radius: 16, flicker: 0.22 });
    d.fires.push(m.xf(362.0, 1.4, 438.4));
    tbox(m, 363.0, 0.25, 438.9, 0.5, 0.5, 0.5, shade(WOOD.dark, 0.9));
    crate(m, 362.4, 440.4, 0, 0.6, 0.4, WOOD.green);
    barrel(m, 361.4, 433.2, 0, WOOD.dark);

    // ---- the bunks along the north wall, as the gang left them
    bunk(m, 361.0, 0, 426.3, 0.05, 1);
    bunk(m, 363.9, 0, 425.8, -0.04, 2);
    bunk(m, 366.8, 0, 426.2, 0.03, 3);
    // a canvas fly stretched over them against the drip
    {
      const CANVAS: Col = 0xcfc3a4;
      const X0 = 359.6;
      const X1 = 368.4;
      const n = 8;
      for (let i = 0; i < n; i++) {
        const xa = X0 + ((X1 - X0) * i) / n;
        const xb = X0 + ((X1 - X0) * (i + 1)) / n;
        const sag = (t: number) => 0.22 * Math.sin(Math.PI * t);
        const ta = i / n;
        const tb = (i + 1) / n;
        const col = shade(CANVAS, 0.62 + 0.3 * R(i * 3.3));
        // back edge high on the wall, front edge on the pole line
        m.poly(
          [
            [xa, 3.5 - sag(ta), 425.1],
            [xa, 2.75 - sag(ta) * 1.6, 427.9],
            [xb, 2.75 - sag(tb) * 1.6, 427.9],
            [xb, 3.5 - sag(tb), 425.1],
          ],
          col,
          0,
          0,
          true,
        );
      }
      for (const x of [X0, 364.0, X1]) {
        tbox(m, x, 1.4, 427.95, 0.09, 2.8, 0.09, TIM_D);
        m.rod([x, 2.78, 427.95], [x + (x - 364) * 0.12, 0, 429.3], 0.012, 0.012, 3, 0x8a7a5a, 0);
      }
      tbox(m, (X0 + X1) / 2, 2.78, 427.95, X1 - X0 + 0.3, 0.07, 0.07, TIM);
    }
    // a kit box and a lamp on a post between them
    crate(m, 362.5, 427.3, 0, 0.5, 0.2, WOOD.dark);
    tbox(m, 365.35, 1.3, 426.9, 0.1, 2.6, 0.1, TIM_D);
    tbox(m, 365.35, 2.5, 427.15, 0.07, 0.07, 0.6, TIM_D);
    hang(d, m, 365.35, 2.2, 427.4, 15);
    // coats on pegs
    for (let k = 0; k < 3; k++) m.box(365.42, 1.5 - 0.02 * k, 426.75 - k * 0.13, 0.06, 0.7, 0.3, shade(BLANKETS[k]!, 0.7), 0);

    // ---- the stove and the mess table
    const roofS = (roofY(c, 364.8, 429.0) || FY + 12) - FY;
    potStove(m, 364.8, 0, 429.0, Math.min(roofS + 0.5, 14));
    tbox(m, 362.2, 0.76, 430.0, 1.9, 0.06, 0.85, shade(PLANK, 0.85));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tbox(m, 362.2 + sx * 0.85, 0.37, 430.0 + sz * 0.34, 0.08, 0.75, 0.08, TIM_D);
    bench(m, 362.2, 430.85, Math.PI, 0);
    bench(m, 362.2, 429.15, 0, 0);
    for (let k = 0; k < 4; k++) {
      m.cyl(361.6 + k * 0.4, 0.79, 0.81, 429.85 + (k % 2) * 0.3, 0.11, 0.12, 7, shade(TIN, 0.8), 0.4);
      m.cyl(361.75 + k * 0.4, 0.79, 0.88, 430.2 - (k % 2) * 0.35, 0.04, 0.045, 6, shade(TIN, 0.7), 0.4);
    }
    m.cyl(362.95, 0.79, 1.05, 430.0, 0.045, 0.03, 6, 0x2a4030, 0.6);
    spark(m, 362.2, 1.25, 430.0);
    m.box(362.2, 1.0, 430.0, 0.03, 0.42, 0.03, IRON, 0.3);
    // firewood and a coal scuttle
    for (let k = 0; k < 6; k++) m.rod([365.6 + (k % 3) * 0.16, 0.08 + Math.floor(k / 3) * 0.15, 429.4], [365.7 + (k % 3) * 0.16, 0.08 + Math.floor(k / 3) * 0.15, 430.2], 0.07, 0.07, 5, shade(0x7a5a3c, 0.8 + 0.3 * R(k)), 0);

    // ---- the south wall: the gang's tools, rail and ties, the handcar
    toolRack(m, 362.6, 0, 442.9, Math.PI, 4.0, 5);
    tbox(m, 365.2, 1.5, 442.8, 0.12, 3.0, 0.12, TIM_D);
    tbox(m, 365.2, 2.9, 442.5, 0.07, 0.07, 0.7, TIM_D);
    hang(d, m, 365.2, 2.6, 442.2, 15);
    m.push().translate(367.0, 0, 441.7).rotate(0, 0.08, 0);
    for (const x of [-1.5, 0, 1.5]) tbox(m, x, 0.08, 0, 0.2, 0.16, 1.3, TIM_D);
    for (let l = 0; l < 2; l++) {
      for (let k = 0; k < 5 - l; k++) {
        const z = -0.45 + k * 0.22 + l * 0.11;
        const y = 0.16 + l * 0.2;
        const col = R(k * 3.7 + l * 5.1) > 0.55 ? shade(RUST, 0.9) : shade(STEEL, 0.8 + 0.3 * R(k + l));
        const off = (R(k * 9.3 + l) - 0.5) * 0.4;
        m.box(off, y + 0.015, z, 4.2, 0.03, 0.13, col, 0.4);
        m.box(off, y + 0.08, z, 4.2, 0.1, 0.03, col, 0.4);
        m.box(off, y + 0.15, z, 4.2, 0.04, 0.07, shade(col, 1.3), 0.6);
      }
    }
    m.pop();
    barrel(m, 369.7, 441.9, 0, WOOD.dark);
    barrel(m, 370.3, 442.6, 0);
    for (let l = 0; l < 4; l++) for (let k = 0; k < 3; k++) m.box(358.8 + (l % 2 ? 0 : (k - 1) * 0.3), 0.1 + l * 0.2, 443.0 + (l % 2 ? (k - 1) * 0.3 : 0) - 0.4, l % 2 ? 1.0 : 0.26, 0.19, l % 2 ? 0.26 : 1.0, shade(0x3b2a20, 0.85 + 0.5 * R(k * 3.3 + l * 7.7)), 0);
    // the handcar, off the rails for good
    m.push().translate(361.9, 0, 440.95).rotate(0, -0.2, 0);
    tbox(m, 0, 0.5, 0, 1.25, 0.1, 2.1, shade(PLANK, 0.8));
    for (const sx of [-1, 1]) tbox(m, sx * 0.5, 0.4, 0, 0.1, 0.14, 2.2, TIM_D);
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 0.6, 0.26, sz * 0.7).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.04, 0.04, 0, 0.26, 0.26, 8, IRON, 0.45);
        m.pop();
      }
      m.box(0, 0.26, sz * 0.7, 1.2, 0.06, 0.06, IRON, 0.4);
      m.rod([0, 0.55, sz * 0.32], [0, 1.45, 0], 0.045, 0.04, 4, 0x8c3a2a, 0);
    }
    m.push().translate(0, 1.45, 0).rotate(0.3, 0, 0);
    m.box(0, 0, 0, 0.08, 0.08, 2.0, 0x8c3a2a, 0);
    for (const sz of [-1, 1]) m.box(0, 0, sz * 1.0, 0.9, 0.05, 0.05, shade(0x8a6a48, 1.1), 0);
    m.pop();
    m.box(0, 0.6, 0, 0.3, 0.3, 0.4, IRON, 0.4);
    m.pop();

    // ---- the tag board: eleven brass tags still on the DOWN side
    m.push().translate(370.8, 0, 431.4).rotate(0, -1.245, 0);
    for (const sx of [-1, 1]) tbox(m, sx * 0.8, 1.15, 0, 0.1, 2.3, 0.1, TIM_D);
    m.box(0, 1.4, 0.02, 1.7, 0.95, 0.05, 0x2c2420, 0);
    m.box(0, 1.4, 0.05, 0.02, 0.9, 0.01, 0xcfc3a4, 0);
    nameBoard(d, m, 'Section Gang No. 7', 0, 2.08, 0.06, 1.7, 0.32, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a' });
    for (let i = 0; i < 11; i++) {
      const tx = -0.7 + (i % 4) * 0.19;
      const ty = 1.72 - Math.floor(i / 4) * 0.27;
      m.box(tx, ty + 0.07, 0.055, 0.02, 0.02, 0.03, IRON, 0.4);
      m.box(tx, ty, 0.06, 0.075, 0.1, 0.012, BRASS, 0.6);
    }
    for (let i = 0; i < 12; i++) m.box(0.16 + (i % 4) * 0.19, 1.79 - Math.floor(i / 4) * 0.27, 0.055, 0.02, 0.02, 0.03, IRON, 0.4);
    // lunch pails on the shelf under it, a hat on the post
    tbox(m, 0, 0.8, 0.14, 1.7, 0.05, 0.26, shade(PLANK, 0.8));
    for (let k = 0; k < 4; k++) {
      m.cyl(-0.6 + k * 0.36, 0.83, 1.05, 0.14, 0.09, 0.09, 7, shade(TIN, 0.7 + 0.2 * R(k)), 0.4);
      m.rod([-0.69 + k * 0.36, 1.05, 0.14], [-0.51 + k * 0.36, 1.05, 0.14], 0.008, 0.008, 3, IRON, 0.3);
    }
    tbox(m, -0.8, 2.5, 0.2, 0.06, 0.06, 0.5, TIM_D);
    hang(d, m, -0.8, 2.2, 0.4, 12);
    m.cyl(0.8, 2.3, 2.34, 0, 0.2, 0.2, 8, 0x4a3a2a, 0);
    m.cyl(0.8, 2.34, 2.46, 0, 0.11, 0.1, 7, 0x4a3a2a, 0);
    m.pop();

    // ---- what holds the roof: stulls near the walls
    const props: [number, number][] = [
      [357.8, 428.4],
      [375.2, 438.6],
      [358.4, 443.0],
      [375.6, 430.6],
      [369.4, 425.0],
    ];
    props.forEach(([x, z], i) => stull(m, x, 0, Math.min((roofY(c, x, z) || FY + 8) - FY + 0.1, 13), z, 0.16, i + 1));
  });
  for (const [x, z] of [[357.8, 428.4], [375.2, 438.6], [358.4, 443.0], [375.6, 430.6], [369.4, 425.0], [360.9, 434.0], [360.8, 441.0], [365.35, 426.9], [365.2, 442.8], [359.6, 427.95], [364.0, 427.95], [368.4, 427.95]] as [number, number][]) d.post(x, FY, z, 0.16, 3);
  d.post(362.0, FY, 438.4, 0.35, 1.3);
  d.solid(360.3, 432.5, Math.PI / 2 + 0.15, FY, 0, 0.9, 0.15, 0.95, 0.9, 0.2);
  d.solid(360.3, 439.9, Math.PI / 2 - 0.12, FY, 0, 0.9, 0.15, 0.95, 0.9, 0.2);
  d.solid(360.1, 437.3, 0.35, FY, 0, 0.5, 0, 0.6, 0.5, 0.8);
  d.solid(361.0, 426.3, 0.05, FY, 0, 0.95, 0, 1.02, 0.95, 0.45);
  d.solid(363.9, 425.8, -0.04, FY, 0, 0.95, 0, 1.02, 0.95, 0.45);
  d.solid(366.8, 426.2, 0.03, FY, 0, 0.95, 0, 1.02, 0.95, 0.45);
  d.post(364.8, FY, 429.0, 0.38, 1.3);
  d.solid(362.2, 430.0, 0, FY, 0, 0.4, 0, 0.95, 0.4, 0.9);
  d.solid(362.6, 442.9, 0, FY, 0, 0.8, -0.15, 2.1, 0.8, 0.3);
  d.solid(367.0, 441.7, 0.08, FY, 0, 0.3, 0, 2.1, 0.3, 0.6);
  d.solid(361.9, 440.95, -0.2, FY, 0, 0.5, 0, 0.65, 0.5, 1.1);
  d.post(370.0, FY, 442.2, 0.6, 0.9);
  d.post(361.4, FY, 433.2, 0.35, 0.9);
  {
    // the tag board's two posts
    const c0 = Math.cos(-1.245);
    const s0 = Math.sin(-1.245);
    for (const sx of [-1, 1]) d.post(370.8 + sx * 0.8 * c0, FY, 431.4 - sx * 0.8 * s0, 0.08, 2.3);
  }
  // ---- light: a wheel of lanterns under the roof, the stove's glow
  const roofC = (roofY(c, 367, 435) || FY + 14) - FY;
  chandelier(d, 367, FY + 6.2, 435, roofC - 6.2 + 0.5, 38, 0xffc890);
  d.lamps.push({ pos: new THREE.Vector3(364.8, FY + 0.9, 429.7), color: 0xff7a30, radius: 13, flicker: 0.25 });
}

/** deep_2: a square-set stope climbing the west wall, its chutes and track, and the No. 2 Winze. */
function deepStope(d: Dresser): void {
  const c = chamber('deep_2');
  const FY = c.floorY;
  const X0 = 330.5;
  const Z0 = 436.4;
  const S = 2;
  const NX = 4;
  const NZ = 6;
  const NT = 6;
  const XF = X0 + S * NX; // the face of the stope
  // a cube of the lattice stands where there is air for it; the upper tiers step back from the face
  const open = (i: number, j: number, k: number): boolean => {
    if (i < 0 || j < 0 || k < 0 || j >= NZ || k >= NT) return false;
    if (i > NX - 1 - Math.floor(Math.max(0, k - 2) / 1.5)) return false;
    if (k >= 4 && (j === 0 || j === NZ - 1)) return false;
    return rockDist(c, X0 + S * i + 1, FY + S * k + 1.2, Z0 + S * j + 1) < -0.3;
  };
  const node = (i: number, j: number, k: number) => open(i - 1, j - 1, k) || open(i, j - 1, k) || open(i - 1, j, k) || open(i, j, k);
  stage(d, 336, 442, FY, (m) => {
    for (let k = 0; k < NT; k++) {
      const y1 = S * (k + 1);
      for (let i = 0; i <= NX; i++) {
        for (let j = 0; j <= NZ; j++) {
          const px = X0 + S * i;
          const pz = Z0 + S * j;
          const q = R(i * 3.1 + j * 7.7 + k * 13.3);
          if (node(i, j, k)) tbox(m, px, y1 - S / 2, pz, 0.2, S, 0.2, shade(TIM, 0.72 + 0.4 * q));
          // caps run in to the wall, girts along the face
          if (i < NX && (open(i, j - 1, k) || open(i, j, k))) tbox(m, px + S / 2, y1 - 0.1, pz, S, 0.2, 0.2, shade(TIM, 0.85 + 0.35 * q));
          if (j < NZ && (open(i - 1, j, k) || open(i, j, k))) tbox(m, px, y1 - 0.12, pz + S / 2, 0.18, 0.18, S, shade(TIM, 0.7 + 0.35 * q));
          // a floor of lagging on most sets, left open where the ore is drawn down
          if (open(i, j, k) && (R(i * 5.3 + j * 3.9 + k * 2.1) < 0.62 || !open(i, j, k + 1)) && !(i === NX - 1 && (j === 1 || j === 4) && k < 2)) {
            for (let p = 0; p < 4; p++) tbox(m, px + S / 2, y1 + 0.03, pz + 0.25 + p * 0.5, S - 0.04, 0.05, 0.46, shade(PLANK, 0.6 + 0.4 * R(i + j * 3 + k * 5 + p * 1.7)));
            // broken ore lying on it
            if (R(i * 9.1 + j * 4.3 + k * 6.7) < 0.3) m.blob(px + 1, y1 + 0.3, pz + 1, 0.7, 0.3, 0.6, 5, 2, shade(0xb89a7a, 0.7 + 0.3 * q), 0);
          }
        }
      }
    }
    // sway braces on the face, and ladders from set to set
    for (let j = 0; j < NZ; j += 2) {
      if (!open(NX - 1, j, 0)) continue;
      m.rod([XF + 0.02, 0.1, Z0 + S * j], [XF + 0.02, S - 0.2, Z0 + S * (j + 1)], 0.05, 0.05, 4, shade(TIM, 0.8), 0);
    }
    rungs(m, [XF + 0.5, 0, Z0 + 1.0], [XF + 0.14, S * 2 + 0.6, Z0 + 1.0], 0, 1);
    rungs(m, [XF - 0.3, S * 2, Z0 + 7.0], [XF - S - 0.6, S * 4 + 0.6, Z0 + 7.0], 0, 1);
    // ---- the chutes: troughs from the second floor down to cart height, a gate on each
    for (const j of [1, 4]) {
      const zc = Z0 + S * j + 1;
      m.push().translate(XF - 0.4, S * 2 - 0.3, zc).rotate(0, 0, -0.62);
      tbox(m, 1.5, 0, 0, 3.2, 0.06, 0.95, shade(PLANK, 0.7));
      for (const sz of [-1, 1]) tbox(m, 1.5, 0.22, sz * 0.47, 3.2, 0.44, 0.05, shade(PLANK, 0.6 + 0.1 * sz));
      for (const x of [0.5, 2.6]) m.box(x, 0.2, 0, 0.07, 0.5, 1.06, IRON, 0.4);
      m.box(3.05, 0.25, 0, 0.05, 0.46, 0.9, RUST, 0.3);
      m.blob(1.2, 0.2, 0, 0.9, 0.14, 0.34, 5, 2, 0xa88a6e, 0);
      m.pop();
      // the gate's lever and the posts that carry the lip
      for (const sz of [-1, 1]) tbox(m, XF + 1.9, 1.05, zc + sz * 0.6, 0.14, 2.1, 0.14, TIM_D);
      tbox(m, XF + 1.9, 2.05, zc, 0.14, 0.14, 1.4, TIM);
      m.rod([XF + 2.1, 2.3, zc + 0.5], [XF + 2.7, 1.5, zc + 0.75], 0.025, 0.025, 4, IRON, 0.4);
    }
    // ---- the track along the face, round to the cage
    const TX = XF + 2.15;
    cartTrack(
      m,
      [
        [TX, 0, Z0 + 0.6],
        [TX, 0, 446.6],
      ],
      21,
    );
    m.cyl(TX, 0, 0.07, 447.0, 0.9, 0.9, 12, STEEL, 0.4);
    cartTrack(
      m,
      [
        [TX + 0.6, 0, 447.0],
        [349.4, 0, 447.0],
      ],
      23,
    );
    m.cyl(350, 0, 0.07, 447.0, 0.9, 0.9, 12, STEEL, 0.4);
    cartTrack(
      m,
      [
        [350, 0, 446.4],
        [350, 0, 443.9],
      ],
      25,
    );
    oreCart(m, TX, 0, Z0 + S * 1 + 1, 0, true);
    oreCart(m, TX, 0, Z0 + S * 4 + 1, 0, false);
    oreCart(m, 345.6, 0, 447.0, Math.PI / 2, true);
    // ---- new timber for the next lift, framed and stacked by the north wall
    m.push().translate(343.6, 0, 436.5).rotate(0, 0.06, 0);
    for (const x of [-1.2, 1.2]) tbox(m, x, 0.09, 0, 0.2, 0.18, 1.5, TIM_D);
    for (let l = 0; l < 3; l++) for (let k = 0; k < 5 - l; k++) m.box((R(k * 3 + l) - 0.5) * 0.3, 0.29 + l * 0.22, -0.5 + k * 0.25 + l * 0.12, 3.4, 0.2, 0.2, shade(0x9a7450, 0.75 + 0.4 * R(k * 2.7 + l * 5)), 0);
    m.pop();
    // wedges, a saw horse, the framer's adze
    m.push().translate(341.2, 0, 437.3).rotate(0, 0.7, 0);
    tbox(m, 0, 0.7, 0, 1.4, 0.1, 0.12, TIM);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.rod([sx * 0.55, 0.7, 0], [sx * 0.6, 0, sz * 0.3], 0.03, 0.03, 4, TIM_D, 0);
    m.box(0.1, 0.85, 0, 0.9, 0.2, 0.2, shade(0x9a7450, 1.0), 0);
    m.pop();
    // ---- lamps hung in the timber: one that lights, the rest only glow
    hang(d, m, XF - 1.0, S * 2 - 0.5, Z0 + S * 3 + 0.4, 20);
    spark(m, XF - 1.0, S * 1 - 0.5, Z0 + S * 1 + 0.4);
    spark(m, XF - 3.0, S * 3 - 0.5, Z0 + S * 4 + 0.4);
    spark(m, XF - 1.0, S * 3 - 0.5, Z0 + S * 5 - 0.4);
    spark(m, XF - 5.0, S * 5 - 0.5, Z0 + S * 2 + 0.4);
    spark(m, XF + 0.3, S * 1 - 0.3, Z0 + S * 5 + 0.2);
  });
  // what stops a body: the ground-floor posts, the tubs, the timber stack
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) if (node(i, j, 0)) d.post(X0 + S * i, FY, Z0 + S * j, 0.14, 2);
  for (const j of [1, 4]) {
    d.post(XF + 2.15, FY, Z0 + S * j + 1, 0.62, 1.2);
    for (const sz of [-1, 1]) d.post(XF + 1.9, FY, Z0 + S * j + 1 + sz * 0.6, 0.1, 2.1);
  }
  d.solid(345.6, 447.0, 0, FY, 0, 0.6, 0, 0.75, 0.6, 0.5);
  d.solid(343.6, 436.5, 0.06, FY, 0, 0.45, 0, 1.75, 0.45, 0.7);
  d.lamps.push({ pos: new THREE.Vector3(341.5, FY + 9.5, 441.5), color: 0xffc080, radius: 30, flicker: 0.04 });
}

/** deep_3: the level the water is winning. A timbered way across it, broken by a roof fall; a drill carriage left where it stuck; the powder magazine. */
function deepFlooded(d: Dresser): void {
  const c = chamber('deep_3');
  const FY = c.floorY;
  const ROCK3: Col = 0x8a3e2c;
  const WZ = 440.7; // the travelling way's centre line
  const setsAt = [355.4, 357.9, 360.4, 362.9, 365.4];
  stage(d, 358, 440, FY, (m) => {
    // ---- black water over the east half
    const WY = 0.07;
    const WATER: Col = [0.014, 0.02, 0.03];
    const SHORE: Col = [0.06, 0.055, 0.06];
    const shore = (z: number) => 356.4 + 1.3 * Math.sin(z * 0.45) + 0.7 * Math.sin(z * 1.3 + 1) - (z > 444 ? (z - 444) * 0.55 : 0) + (z < 435 ? (435 - z) * 0.5 : 0);
    // (ours: still water, which nobody stands on)
    soft(m, () => { for (let z = 429; z < 451; z += 1.1) {
      const v = [m.vert(shore(z), WY, z, SHORE, 0), m.vert(375, WY, z, WATER, 0), m.vert(375, WY, z + 1.1, WATER, 0), m.vert(shore(z + 1.1), WY, z + 1.1, SHORE, 0)];
      m.quadI(v[3]!, v[2]!, v[1]!, v[0]!);
      flat(m, [shore(z), WY + 0.008, z], [shore(z + 1.1), WY + 0.008, z + 1.1], 0.05, 0.05, 0x5a4038);
    } });
    // lamplight lying broken on it, and rings where the roof drips
    for (let i = 0; i < 46; i++) {
      const z = 431 + 18 * R(i * 3.3 + 7);
      const x = shore(z) + 0.5 + (371 - shore(z)) * R(i * 5.1 + 8) ** 1.3;
      const len = 0.1 + 0.3 * R(i * 7.7);
      flat(m, [x - len, WY + 0.012, z], [x + len, WY + 0.012, z + (R(i) - 0.5) * 0.1], 0.018, 0.006, R(i * 9.9) < 0.3 ? emit(0.9, 0.5, 0.18) : emit(0.24, 0.15, 0.08));
    }
    for (const [x, z, r] of [
      [362.2, 437.6, 0.5],
      [367.4, 443.2, 0.7],
      [359.6, 445.6, 0.4],
      [365.6, 436.4, 0.35],
    ] as V3[]) {
      for (const rr of [r, r * 1.9]) {
        for (let i = 0; i < 10; i++) {
          const a0 = (i / 10) * Math.PI * 2;
          const a1 = ((i + 0.8) / 10) * Math.PI * 2;
          flat(m, [x + Math.cos(a0) * rr, WY + 0.012, z + Math.sin(a0) * rr], [x + Math.cos(a1) * rr, WY + 0.012, z + Math.sin(a1) * rr], 0.01, 0.01, emit(0.1, 0.14, 0.2));
        }
      }
    }

    // ---- duckboards from the cage to the winze, awash at the far end
    for (let x = 354.2; x < 368.6; x += 0.42) {
      const q = R(x * 3.7);
      if (q < 0.1) continue;
      const drift = x > 363 ? (q - 0.5) * 0.5 : (q - 0.5) * 0.1;
      m.push().translate(x, 0.1 + (x > 361 ? -0.02 : 0), WZ + drift).rotate(0, (q - 0.5) * (x > 363 ? 0.5 : 0.08), 0);
      tbox(m, 0, 0, 0, 0.36, 0.05, 1.5 + 0.2 * q, shade(PLANK, 0.5 + 0.35 * R(x * 9.1)));
      m.pop();
    }
    for (const sz of [-1, 1]) tbox(m, 358.2, 0.04, WZ + sz * 0.5, 8.0, 0.08, 0.12, TIM_D);

    // ---- the travelling way's sets: those still standing are cracked and shored on jacks
    const post = (x: number, z: number, h: number, cracked: boolean, seed: number) => {
      // a screw jack under the foot
      m.cyl(x, 0, 0.06, z, 0.24, 0.24, 6, IRON, 0.4);
      m.cyl(x, 0.06, 0.42, z, 0.07, 0.07, 6, STEEL, 0.5);
      m.cyl(x, 0.3, 0.38, z, 0.13, 0.13, 6, IRON, 0.5);
      m.rod([x - 0.3, 0.34, z], [x + 0.3, 0.34, z], 0.018, 0.018, 4, STEEL, 0.5);
      m.cyl(x, 0.42, 0.48, z, 0.2, 0.2, 6, IRON, 0.4);
      if (!cracked) {
        tbox(m, x, 0.48 + (h - 0.48) / 2, z, 0.26, h - 0.48, 0.26, shade(TIM, 0.8 + 0.3 * R(seed)));
        return;
      }
      // split a third of the way up: the top has slipped, splinters stand out of the break, a chain is cinched round it
      const b = 0.48 + (h - 0.48) * (0.3 + 0.25 * R(seed));
      tbox(m, x, (0.48 + b) / 2, z, 0.26, b - 0.48, 0.26, shade(TIM, 0.8));
      m.push().translate(x + 0.07, b, z + 0.03).rotate(0.03, 0.1, -0.05);
      tbox(m, 0, (h - b) / 2, 0, 0.26, h - b, 0.26, shade(TIM, 0.95));
      m.pop();
      for (let k = 0; k < 4; k++) m.taper(x + (k - 1.5) * 0.07, b + 0.14, z + (R(k + seed) - 0.5) * 0.2, 0.05, 0.4, 0.04, 0.1, 0.3, 0xb89a6a, 0);
      m.box(x + 0.03, b - 0.2, z, 0.34, 0.07, 0.34, IRON, 0.4);
      m.box(x + 0.05, b + 0.45, z, 0.34, 0.07, 0.34, IRON, 0.4);
    };
    const H = 3.3;
    const W = 1.75; // half width of a set
    setsAt.forEach((x, i) => {
      const fallen = i === 2 || i === 3;
      if (!fallen) {
        post(x, WZ - W, H, i !== 0, i * 3 + 1);
        post(x, WZ + W, H, i === 1 || i === 4, i * 3 + 2);
        tbox(m, x, H + 0.14, WZ, 0.3, 0.28, 2 * W + 0.7, shade(TIM, 1.05));
        for (const sz of [-1, 1]) tbox(m, x, H + 0.02, WZ + sz * (W - 0.1), 0.34, 0.08, 0.36, shade(TIM, 1.3));
        // a raking shore against the cap from the dry side
        if (i === 1 || i === 4) m.rod([x - 1.6, 0, WZ + W + 0.9], [x - 0.15, H - 0.1, WZ + W - 0.4], 0.1, 0.09, 5, shade(0x9a7450, 0.9), 0);
      } else {
        // under the fall: the south post stands, the cap is snapped and lies with one end on the rock
        post(x, WZ + W, H * (i === 2 ? 1 : 0.62), true, i * 3 + 2);
        m.push().translate(x, i === 2 ? H * 0.72 : 1.15, WZ + (i === 2 ? 0.3 : 0.5)).rotate(i === 2 ? 0.52 : -0.3, i === 2 ? 0.1 : 0.25, 0);
        tbox(m, 0, 0, 0, 0.3, 0.28, i === 2 ? 2.6 : 2.2, shade(TIM, 0.9));
        m.taper(0, 0, i === 2 ? -1.45 : 1.25, 0.26, 0.24, 0.5, 0.2, 0.3, 0xb89a6a, 0);
        m.pop();
      }
      // lagging from cap to cap, where there are two caps to carry it
      if (i < setsAt.length - 1 && !fallen && !(i + 1 === 2)) {
        const x1 = setsAt[i + 1]!;
        for (let k = 0; k < 6; k++) {
          if (R(i * 7 + k * 3) < 0.25) continue;
          tbox(m, (x + x1) / 2, H + 0.32, WZ - 1.5 + k * 0.6, x1 - x + 0.3, 0.06, 0.5, shade(PLANK, 0.5 + 0.4 * R(i * 3 + k * 5)));
        }
      }
    });
    // lagging boards hanging by one end over the gap
    for (let k = 0; k < 4; k++) {
      m.push().translate(358.3 + k * 0.1, H + 0.25, WZ - 1.2 + k * 0.8).rotate(0, 0, -0.9 - 0.3 * R(k));
      tbox(m, 1.0, 0, 0, 2.0, 0.06, 0.45, shade(PLANK, 0.5 + 0.3 * R(k * 5)));
      m.pop();
    }

    // ---- the roof fall: a tongue of broken rock down from the north wall and through the way
    rubble(m, 361.2, 0, 435.6, 4.4, 3.6, 4.2, 3, 46, ROCK3);
    rubble(m, 361.8, 0, 439.4, 2.6, 2.0, 1.9, 5, 20, ROCK3);
    rubble(m, 359.4, 3.2, 432.6, 2.8, 2.2, 2.6, 7, 14, ROCK3);
    // timbers it brought down with it
    const sticks: [V3, V3][] = [
      [
        [359.0, 0.6, 436.2],
        [361.6, 3.9, 434.2],
      ],
      [
        [363.8, 0.3, 437.6],
        [362.0, 3.0, 435.8],
      ],
      [
        [360.2, 1.2, 438.6],
        [363.4, 1.9, 439.6],
      ],
      [
        [358.2, 0.2, 434.8],
        [357.4, 2.6, 433.2],
      ],
    ];
    sticks.forEach(([a, b], i) => m.rod(a, b, 0.15, 0.13, 5, shade(TIM, 0.7 + 0.3 * R(i * 3)), 0));
    // dust still hanging: a dead lamp half buried, and one that has not gone out yet
    m.push().translate(364.6, 0.9, 438.2).rotate(0.9, 0.4, 0.3);
    spark(m, 0, 0, 0, 0x3a3a32);
    m.pop();

    // ---- the drill carriage, left where it stuck
    m.push().translate(363.6, 0.02, 445.3).rotate(0.05, -1.25, 0.07);
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 0.42, 0.3, sz * 0.75).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.05, 0.05, 0, 0.3, 0.3, 8, shade(RUST, 0.8), 0.3);
        m.pop();
      }
      m.box(0, 0.3, sz * 0.75, 0.95, 0.07, 0.07, IRON, 0.4);
    }
    tbox(m, 0, 0.52, 0, 1.0, 0.16, 2.3, shade(TIM_D, 0.9));
    m.box(0, 0.63, 0, 1.06, 0.06, 2.36, RUST, 0.3);
    m.cyl(0, 0.6, 2.9, 0.5, 0.1, 0.09, 6, shade(RUST, 1.1), 0.3);
    m.cyl(0, 0.6, 0.8, 0.5, 0.26, 0.2, 6, IRON, 0.4);
    m.box(0, 2.3, 0.5, 2.3, 0.14, 0.14, shade(RUST, 0.9), 0.3);
    m.rod([0, 0.7, -0.6], [0, 2.2, 0.4], 0.05, 0.05, 4, IRON, 0.4);
    for (const sx of [-1, 1]) {
      m.push().translate(sx * 0.95, 2.3, 0.7).rotate(Math.PI / 2 - 0.12 * sx, 0, 0);
      m.cyl(0, -0.3, 0.75, 0, 0.19, 0.19, 7, sx > 0 ? 0x4a4642 : shade(RUST, 0.9), 0.4);
      for (const y of [-0.3, 0.65]) m.cyl(0, y, y + 0.09, 0, 0.215, 0.215, 7, shade(BRASS, 0.6), 0.5);
      m.cyl(0, 0.75, 0.95, 0, 0.11, 0.07, 6, IRON, 0.5);
      if (sx > 0) m.cyl(0, 0.95, 2.6, 0, 0.03, 0.025, 5, STEEL, 0.5);
      m.pop();
      // its hoses trail off into the water
      m.rod([sx * 0.95, 2.2, 0.4], [sx * 1.2, 0.5, -0.5], 0.04, 0.04, 4, 0x2a2622, 0);
      m.rod([sx * 1.2, 0.5, -0.5], [sx * 1.5, 0.08, -2.2], 0.04, 0.04, 4, 0x2a2622, 0);
    }
    m.box(0.2, 0.75, -0.7, 0.5, 0.2, 0.36, IRON, 0.4);
    m.pop();

    // ---- the powder magazine in the south-west wall: a strapped door, a board, the red lamp
    m.push().translate(352.4, 0, 447.6).rotate(0, Math.PI - 0.25, 0);
    for (const sx of [-1, 1]) {
      tbox(m, sx * 1.15, 1.25, 0, 0.3, 2.6, 0.34, shade(TIM, 0.9 + 0.1 * sx));
      // cribs of rock either side, to turn a blast
      for (let k = 0; k < 4; k++) {
        tbox(m, sx * 2.25, 0.16 + k * 0.4, 0.05, 1.6, 0.2, 0.22, shade(TIM_D, 0.85 + 0.3 * R(k + sx)));
        tbox(m, sx * 1.6, 0.36 + k * 0.4, -0.5, 0.2, 0.2, 1.3, shade(TIM_D, 0.8 + 0.3 * R(k * 3 + sx)));
        tbox(m, sx * 2.95, 0.36 + k * 0.4, -0.5, 0.2, 0.2, 1.3, shade(TIM_D, 0.8 + 0.3 * R(k * 5 + sx)));
      }
      rubble(m, sx * 2.25, 0.2, -0.55, 0.55, 0.45, 1.5, sx + 3, 7, ROCK3);
    }
    tbox(m, 0, 2.7, 0, 3.0, 0.34, 0.4, shade(TIM, 1.1));
    tbox(m, 0, 3.02, -0.3, 3.4, 0.12, 1.0, TIM_D);
    // the door: tarred plank, three iron straps, a hasp and a padlock the size of a fist
    for (let k = 0; k < 5; k++) m.box(-0.8 + k * 0.4, 1.2, 0.06, 0.38, 2.4, 0.08, shade(0x2c2620, 0.9 + 0.4 * R(k * 3.3)), 0);
    for (const y of [0.4, 1.25, 2.1]) m.box(0, y, 0.11, 2.0, 0.12, 0.03, IRON, 0.5);
    for (const y of [0.4, 1.25, 2.1]) for (let k = 0; k < 6; k++) m.box(-0.85 + k * 0.34, y, 0.13, 0.05, 0.05, 0.02, 0x5a5856, 0.6);
    m.box(0.82, 1.25, 0.15, 0.2, 0.1, 0.05, IRON, 0.5);
    m.box(0.86, 1.1, 0.16, 0.14, 0.18, 0.06, BRASS, 0.6);
    d.sign(m, 'Powder', 0, 3.42, 0.22, 2.1, 0.56, { bg: '#7a1c14', ink: '#f0e2c0', border: '#f0e2c0', sub: 'No naked light beyond this board' });
    m.box(0, 3.42, 0.19, 2.2, 0.64, 0.05, 0x2c2420, 0);
    // the lamp: red glass, in a cage, on an iron bracket
    m.rod([1.15, 2.5, 0.15], [1.15, 2.6, 0.75], 0.025, 0.025, 4, IRON, 0.4);
    spark(m, 1.15, 2.26, 0.75, RED_LENS);
    d.lamps.push({ pos: m.xf(1.15, 2.2, 1.0), color: 0xff2a1a, radius: 12, flicker: 0.05 });
    // kegs and a case of caps outside, where they should not be
    for (const [kx, kz, lay] of [
      [-1.9, 0.9, 0],
      [-2.5, 1.2, 0],
      [-2.2, 1.05, 1],
      [1.9, 1.3, 0],
    ] as V3[]) {
      m.push().translate(kx, lay ? 0.62 : 0, kz).scale(0.62);
      barrel(m, 0, 0, 0, 0x4a3a2c);
      m.pop();
    }
    crate(m, 2.4, 0.9, 0, 0.55, 0.3, 0x8c3a2a);
    // a coil of fuse on a nail
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2;
      const a1 = ((i + 1) / 10) * Math.PI * 2;
      tube(m, [-1.15 + Math.cos(a0) * 0.2, 1.7 + Math.sin(a0) * 0.2, 0.2], [-1.15 + Math.cos(a1) * 0.2, 1.7 + Math.sin(a1) * 0.2, 0.2], 0.02, 0x1a1816);
    }
    m.pop();

    // ---- a few stulls round the edge, one lamp that has not gone out
    const props: [number, number][] = [
      [349.6, 434.2],
      [367.6, 446.2],
      [369.2, 436.6],
    ];
    props.forEach(([x, z], i) => stull(m, x, 0, Math.min((roofY(c, x, z) || FY + 7) - FY + 0.1, 12), z, 0.16, i + 11));
    tbox(m, 366.4, 2.6, WZ + W + 0.1, 0.06, 0.06, 0.6, TIM_D);
    hang(d, m, 366.4, 2.3, WZ + W + 0.35, 16);
    hang(d, m, 355.4, 2.7, WZ, 17);
  });
  // ---- colliders
  setsAt.forEach((x, i) => {
    if (i !== 2 && i !== 3) d.post(x, FY, WZ - 1.75, 0.16, 3.3);
    d.post(x, FY, WZ + 1.75, 0.16, i === 3 ? 2 : 3.3);
  });
  d.post(361.2, FY, 435.4, 3.0, 2.2);
  d.post(361.0, FY, 432.6, 2.6, 4);
  d.post(361.9, FY, 439.0, 1.5, 1.0);
  d.solid(363.6, 445.3, -1.25, FY, 0, 0.9, 0, 0.7, 0.9, 1.3);
  d.solid(352.4, 447.6, Math.PI - 0.25, FY, 0, 1.4, -0.3, 3.1, 1.4, 0.55);
  for (const [x, z] of [[349.6, 434.2], [367.6, 446.2], [369.2, 436.6]] as [number, number][]) d.post(x, FY, z, 0.16, 3);
  d.lamps.push({ pos: new THREE.Vector3(360.5, FY + 9, 441.5), color: 0xc8b098, radius: 38, flicker: 0.03 });
}

/** deep_4: the Widowmaker's den. Old stope timbers hung with web, the dead in their wrappings, egg sacs, one lantern still alight. */
function deepDen(d: Dresser): void {
  const c = chamber('deep_4');
  const FY = c.floorY;
  const WEB = emit(0.1, 0.13, 0.18);
  const WEB_D: Col = [0.78, 0.82, 0.92];
  const EGG = emit(1.0, 2.4, 2.6);
  // old props left standing round the room: what the webs are strung from
  const posts: [number, number, number, number][] = [
    // x, z, height, lean seed
    [347.4, 437.0, 5.2, 1],
    [349.2, 444.6, 4.4, 2],
    [353.0, 434.6, 6.0, 3],
    [358.6, 434.2, 5.0, 4],
    [362.4, 444.4, 5.6, 5],
    [357.0, 448.6, 4.2, 6],
    [346.6, 441.0, 3.6, 7],
    [362.8, 438.6, 4.6, 8],
  ];
  const head = (i: number): V3 => {
    const [x, z, h, s] = posts[i]!;
    return [x + (R(s) - 0.5) * 0.3, h, z];
  };
  stage(d, 354, 440, FY, (m) => {
    posts.forEach(([x, z, h, s]) => {
      m.rod([x, -0.2, z], [x + (R(s) - 0.5) * 0.3, h, z], 0.16, 0.13, 5, shade(TIM, 0.55 + 0.25 * R(s * 5)), 0);
      tbox(m, x + (R(s) - 0.5) * 0.3, h + 0.05, z, 0.9, 0.14, 0.5, shade(TIM, 0.5));
    });
    // two caps still up
    m.rod(head(2), head(3), 0.13, 0.13, 5, shade(TIM, 0.6), 0);
    m.rod(head(0), head(6), 0.12, 0.12, 5, shade(TIM, 0.55), 0);

    // ---- web: strands from every head to its neighbours and to the rock, sheets in the angles
    const strand = (a: V3, b: V3, sag: number, r = 0.012) => sagLine(m, a, b, sag, r, WEB, 0.9, false);
    const sheet = (a: V3, b: V3, o: V3, seed: number) => {
      // a fan of web from a point to a line, ragged along its free edge
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const p0: V3 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0 - 0.5 * Math.sin(Math.PI * t0), a[2] + (b[2] - a[2]) * t0];
        const p1: V3 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1 - 0.5 * Math.sin(Math.PI * t1), a[2] + (b[2] - a[2]) * t1];
        if (R(seed * 3 + i) < 0.22) continue;
        m.poly([o, p0, p1], shade(WEB_D, 0.45 + 0.4 * R(seed + i * 3)), 0, 0, true);
        strand(o, p0, 0.1, 0.008);
      }
      strand(a, b, 0.5, 0.014);
    };
    const wall = (from: V3, a: number, up: number): V3 => {
      const dir: V3 = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)];
      const t = reach(c, [from[0], FY + from[1], from[2]], dir) + 0.2;
      return [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t];
    };
    const pairs: [number, number][] = [
      [0, 2],
      [0, 1],
      [1, 6],
      [3, 7],
      [4, 7],
      [4, 5],
      [1, 5],
      [2, 3],
    ];
    pairs.forEach(([a, b], i) => strand(head(a), head(b), 0.5 + 0.6 * R(i * 3), 0.011));
    posts.forEach(([x, z], i) => {
      const a = Math.atan2(z - 440, x - 354);
      const h = head(i);
      const w0 = wall(h, a - 0.5, 0.5);
      const w1 = wall(h, a + 0.5, 0.35);
      const w2 = wall(h, a, 1.0);
      strand(h, w0, 0.3);
      strand(h, w1, 0.4);
      strand(h, w2, 0.2, 0.018);
      sheet(w0, w1, h, i * 7 + 1);
      // and down to the floor, like guy lines
      strand(h, [x + Math.cos(a + 1.3) * 1.6, 0, z + Math.sin(a + 1.3) * 1.6], 0.15, 0.008);
      strand([h[0], h[1] * 0.6, h[2]], [x + Math.cos(a - 1.2) * 2.0, 0, z + Math.sin(a - 1.2) * 2.0], 0.1, 0.008);
    });
    sheet(head(2), head(3), wall(head(2), -1.6, 0.9), 41);
    sheet(head(0), head(6), wall(head(6), 3.1, 0.6), 43);
    sheet(head(4), head(7), wall(head(4), 0.3, 0.7), 47);
    // a great wheel of it high across the middle, where she waits
    {
      const hub: V3 = [354.5, 9.2, 440.4];
      const rim: V3[] = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        rim.push(wall(hub, a, 0.12 * Math.sin(i * 2.3)));
      }
      rim.forEach((p) => strand(hub, p, 0.25, 0.014));
      for (const f of [0.22, 0.4, 0.6]) {
        for (let i = 0; i < 9; i++) {
          const a = rim[i]!;
          const b = rim[(i + 1) % 9]!;
          const pa: V3 = [hub[0] + (a[0] - hub[0]) * f, hub[1] + (a[1] - hub[1]) * f - 0.25 * 4 * f * (1 - f), hub[2] + (a[2] - hub[2]) * f];
          const pb: V3 = [hub[0] + (b[0] - hub[0]) * f, hub[1] + (b[1] - hub[1]) * f - 0.25 * 4 * f * (1 - f), hub[2] + (b[2] - hub[2]) * f];
          if (R(i * 3 + f * 10) > 0.2) strand(pa, pb, 0.12, 0.009);
        }
      }
      // threads let down from it
      for (let i = 0; i < 6; i++) strand([hub[0] + (R(i) - 0.5) * 7, 8.6 - R(i * 3), hub[2] + (R(i * 5) - 0.5) * 6], [hub[0] + (R(i) - 0.5) * 7.4, 2.6 + 3 * R(i * 7), hub[2] + (R(i * 5) - 0.5) * 6.4], 0, 0.006);
    }

    // ---- the dead: miners wound in silk, hung from the caps and stood against the wall
    const cocoon = (x: number, y: number, z: number, len: number, tiltX: number, tiltZ: number, seed: number, from?: V3) => {
      m.push().translate(x, y, z).rotate(tiltX, R(seed) * 6, tiltZ);
      m.blob(0, 0, 0, 0.3, len / 2, 0.26, 8, 5, shade(WEB_D, 0.9 + 0.2 * R(seed * 3)), 0);
      for (let k = 0; k < 5; k++) m.cyl(0, -len * 0.36 + k * len * 0.18, -len * 0.36 + k * len * 0.18 + 0.03, 0, 0.3 * Math.cos((k - 2) * 0.42) + 0.012, 0.3 * Math.cos((k - 2) * 0.42) + 0.012, 8, shade(WEB_D, 0.55), 0);
      // a boot out of the bottom, a hand out of the side
      m.box(0.05, -len / 2 - 0.08, 0.06, 0.11, 0.24, 0.26, 0x2a1e18, 0);
      if (R(seed * 7) < 0.6) m.box(0.3, 0.1, 0.02, 0.16, 0.07, 0.08, 0x8a6a52, 0);
      m.pop();
      if (from) strand(from, [x, y + len / 2, z], 0, 0.02);
    };
    {
      const a = head(2);
      const b = head(3);
      for (let k = 0; k < 3; k++) {
        const t = 0.22 + k * 0.28;
        const top: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.1, a[2] + (b[2] - a[2]) * t];
        cocoon(top[0], top[1] - 1.5 - 0.6 * R(k * 3), top[2] + 0.1, 1.85, (R(k) - 0.5) * 0.2, (R(k * 5) - 0.5) * 0.2, k + 1, top);
      }
      const e = head(0);
      const f = head(6);
      cocoon((e[0] + f[0]) / 2, 2.0, (e[2] + f[2]) / 2, 1.8, 0.1, 0.1, 9, [(e[0] + f[0]) / 2, (e[1] + f[1]) / 2, (e[2] + f[2]) / 2]);
    }
    cocoon(346.2, 0.95, 444.4, 1.8, 0.25, -0.2, 11);
    cocoon(363.6, 0.5, 441.6, 1.8, 1.35, 0.1, 12);
    cocoon(351.0, 0.42, 434.2, 1.7, 1.45, 0.3, 13);
    // a mule, by the size of it
    m.push().translate(360.4, 0.6, 447.6).rotate(0, 0.6, 0);
    m.blob(0, 0, 0, 1.2, 0.55, 0.6, 8, 5, shade(WEB_D, 0.95), 0);
    for (let k = 0; k < 4; k++) m.cyl(-0.7 + k * 0.45, -0.5, 0.5, 0, 0.03, 0.03, 3, shade(WEB_D, 0.6), 0);
    m.pop();

    // ---- egg sacs: clutches in the north-west angle and along the east wall, each with a cold light in it
    const clutch = (x: number, z: number, n: number, seed: number, climb: number) => {
      for (let i = 0; i < n; i++) {
        const a = R(seed * 3 + i * 1.9) * Math.PI * 2;
        const f = Math.sqrt(R(seed * 5 + i * 2.3));
        const px = x + Math.cos(a) * 1.3 * f;
        const pz = z + Math.sin(a) * 1.0 * f;
        const by = bowlY(c, px, pz);
        if (Number.isNaN(by)) continue;
        const s = 0.2 + 0.24 * R(seed + i * 7.1);
        const py = by - FY + s * 0.7 + climb * R(seed * 9 + i) * (1 - f);
        // a pale sac with the light of what is in it showing through, darker at the root
        const g = 0.5 + 0.9 * R(i * 3 + seed);
        m.blob(px, py, pz, s, s * 1.3, s, 8, 5, emit(0.16 * g, 0.5 * g, 0.58 * g), 0);
        m.cyl(px, py - s * 1.1, py - s * 0.55, pz, s * 0.95, s * 0.8, 7, [0.3, 0.34, 0.34], 0);
        if (i % 3 === 0) m.blob(px, py + s * 0.15, pz, s * 0.5, s * 0.7, s * 0.5, 6, 3, EGG, 0);
        if (i % 4 === 0) strand([px, py + s, pz], [px + (R(i) - 0.5) * 1.5, py + 1.6 + R(i * 3), pz + (R(i * 5) - 0.5) * 1.5], 0.1, 0.006);
      }
    };
    clutch(347.2, 435.0, 16, 1, 1.4);
    clutch(363.0, 446.6, 11, 2, 1.0);
    clutch(355.8, 433.6, 7, 3, 0.8);
    clutch(345.6, 446.2, 6, 4, 0.5);

    // ---- bones, and what the last shift dropped
    const bones = (x: number, z: number, seed: number) => {
      m.push().translate(x, 0, z).rotate(0, R(seed) * 6, 0);
      // a rib cage on its side, the spine, a skull a little way off
      tube(m, [-0.5, 0.07, 0], [0.45, 0.09, 0.05], 0.03, BONE);
      for (let k = 0; k < 5; k++) {
        const rx = -0.3 + k * 0.15;
        tube(m, [rx, 0.08, 0], [rx, 0.3, 0.16], 0.014, BONE);
        tube(m, [rx, 0.3, 0.16], [rx + 0.02, 0.34, 0.36], 0.012, BONE);
        tube(m, [rx, 0.08, 0], [rx, 0.07, -0.26], 0.014, shade(BONE, 0.8));
      }
      m.blob(0.75, 0.1, 0.25, 0.11, 0.1, 0.13, 6, 3, BONE, 0);
      m.box(0.75, 0.04, 0.34, 0.1, 0.05, 0.08, shade(BONE, 0.8), 0);
      for (let k = 0; k < 3; k++) {
        const a = R(seed * 3 + k) * 6;
        const px = -0.2 + (R(seed + k * 5) - 0.5) * 1.6;
        const pz = 0.5 + (R(seed + k * 7) - 0.5) * 1.2;
        tube(m, [px, 0.035, pz], [px + Math.cos(a) * 0.42, 0.035, pz + Math.sin(a) * 0.42], 0.022, BONE);
        m.blob(px, 0.04, pz, 0.04, 0.04, 0.04, 4, 2, BONE, 0);
      }
      m.pop();
    };
    bones(350.6, 447.2, 1);
    bones(358.6, 436.6, 2);
    bones(347.8, 439.4, 3);
    bones(361.8, 442.8, 4);
    // a pick, a hat, a dinner pail on its side
    m.rod([352.0, 0.04, 448.0], [353.0, 0.06, 447.6], 0.02, 0.02, 4, 0x8a6a48, 0);
    m.box(353.0, 0.06, 447.6, 0.06, 0.05, 0.5, STEEL, 0.5);
    m.cyl(349.4, 0.02, 0.05, 446.0, 0.2, 0.2, 8, 0x4a3a2a, 0);
    m.cyl(349.4, 0.05, 0.16, 446.0, 0.11, 0.1, 7, 0x4a3a2a, 0);
    m.push().translate(354.2, 0.09, 446.2).rotate(0, 0.5, Math.PI / 2);
    m.cyl(0, -0.11, 0.11, 0, 0.09, 0.09, 7, shade(TIN, 0.7), 0.4);
    m.pop();
    // the lantern he dropped, on its side and still burning
    m.push().translate(352.4, 0.12, 446.6).rotate(0, 0.7, 1.35);
    lanternBody(m, 0, 0, 0, true, 0);
    m.pop();
    d.lamps.push({ pos: m.xf(352.4, 0.6, 446.5), color: 0xffa040, radius: 17, flicker: 0.35 });

    // ---- a skin she has outgrown, lying along the south-east wall
    {
      const pts: V3[] = [];
      for (let i = 0; i <= 13; i++) {
        const t = i / 13;
        pts.push([358.4 + 5.4 * t - 1.2 * Math.sin(t * 5), 0.26 + 0.1 * Math.sin(t * 9), 449.6 - 3.4 * t * t - 0.9 * Math.sin(t * 6.5)]);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        if (i === 5 || i === 9) continue; // torn
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const r = 0.42 * Math.sin(Math.PI * (0.12 + 0.8 * (i / 13)));
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        m.push().translate(a[0], a[1], a[2]).rotate(Math.PI / 2, Math.atan2(dx, dz), 0);
        const L = Math.hypot(dx, dz);
        const col = shade([0.62, 0.64, 0.7], 0.5 + 0.3 * R(i * 3));
        m.loft(
          [
            { p: [0, 0, 0], rx: r, rz: r * 0.55, col },
            { p: [0, L * 0.5, 0], rx: r * 1.06, rz: r * 0.6, col: shade(col, 1.3) },
            { p: [0, L, 0], rx: r, rz: r * 0.55, col },
          ],
          6,
          false,
          false,
        );
        m.pop();
      }
    }
  });
  posts.forEach(([x, z]) => d.post(x, FY, z, 0.17, 3.2));
  d.post(360.4, FY, 447.6, 0.9, 1.0);
  // ---- light: the eggs' own cold glow, and barely enough else to see the shape of the room
  d.lamps.push({ pos: new THREE.Vector3(347.9, FY + 1.8, 436.0), color: 0x58d8e8, radius: 18, flicker: 0.06 });
  d.lamps.push({ pos: new THREE.Vector3(362.4, FY + 1.7, 445.8), color: 0x58d8e8, radius: 16, flicker: 0.06 });
  d.lamps.push({ pos: new THREE.Vector3(354.5, FY + 8.2, 440.4), color: 0xd8c4dc, radius: 42, flicker: 0.02 });
  d.lamps.push({ pos: new THREE.Vector3(355.8, FY + 1.6, 434.4), color: 0x58d8e8, radius: 13, flicker: 0.06 });
}

// ====================================================================== the gulch adit mouth

/** Where the 160 level comes out in the west wall of Rattlesnake Gulch: the portal, a cribbed apron, the trestle and its tipple over the spoil. */
function aditMouth(d: Dresser, keep: KeepOut[]): void {
  const OX = 391.3;
  const OZ = 404.6;
  const Y0 = 159.5;
  const YAW = 2.339; // local +z runs out of the hill (north-east), +x down the slope (north-west)
  const cs = Math.cos(YAW);
  const sn = Math.sin(YAW);
  const W = (lx: number, lz: number): [number, number] => [OX + lx * cs + lz * sn, OZ - lx * sn + lz * cs];
  /** Ground height in the frame (0 = the adit's sill). */
  const G = (lx: number, lz: number): number => {
    const [x, z] = W(lx, lz);
    return d.ground.heightAt(x, z) - Y0;
  };
  const SPOIL: Col = 0x8e7868;
  const WEATHERED: Col = 0x8a7a68;
  const PW = 2.3; // half the portal's clear width
  const AX = 2.7; // half the apron
  const AZ = 4.8; // its front
  const T: V3[] = [
    [0, 0, -4],
    [0, 0, 2.5],
    [0.45, 0, 4.2],
    [1.5, 0, 5.7],
    [3.0, 0, 6.7],
    [5.2, 0, 7.3],
  ];
  const E = T[T.length - 1]!;
  const RY = Math.atan2(E[0] - T[4]![0], E[2] - T[4]![2]); // the tipple's own frame: +z on along the track
  const TP = (x: number, z: number): [number, number] => [E[0] + x * Math.cos(RY) + z * Math.sin(RY), E[2] - x * Math.sin(RY) + z * Math.cos(RY)];
  const CONE = TP(0, 4.1);
  {
    const [kx, kz] = W(3, 5);
    keep.push({ x: kx, z: kz, r: 12 });
  }
  d.place(
    OX,
    OZ,
    YAW,
    (m) => {
      // ---- the portal: two heavy sets standing out of the face, lagged over, the board above
      for (const z of [0.25, 2.5]) {
        for (const s of [-1, 1]) {
          const g = Math.min(G(s * PW, z), 0) - 0.3;
          m.box(s * PW, (3.4 + g) / 2, z, 0.38, 3.4 - g, 0.38, shade(WEATHERED, 0.85 + 0.2 * R(z + s)), 0);
          m.rod([s * PW, 2.2, z], [s * (PW - 1.0), 3.3, z], 0.09, 0.09, 4, shade(WEATHERED, 0.7), 0);
        }
        m.box(0, 3.6, z, 2 * PW + 1.5, 0.4, 0.42, shade(WEATHERED, 1.0), 0);
        for (const s of [-1, 1]) m.box(s * PW, 3.39, z, 0.5, 0.06, 0.5, shade(WEATHERED, 1.25), 0);
      }
      for (const s of [-1, 1]) {
        m.box(s * (PW + 0.1), 3.86, 1.2, 0.26, 0.2, 3.6, shade(WEATHERED, 0.8), 0);
        // side lagging, boards missing
        for (let k = 0; k < 4; k++) if (R(k * 3.3 + s) > 0.2) m.box(s * (PW + 0.22), 0.5 + k * 0.78, 1.35, 0.05, 0.6, 2.5 + 0.2 * R(k), shade(WEATHERED, 0.7 + 0.4 * R(k * 5 + s)), 0);
      }
      for (let k = 0; k < 9; k++) m.box((R(k * 3.1) - 0.5) * 0.2, 3.99, -0.5 + k * 0.42, 2 * PW + 1.2 + 0.4 * R(k), 0.06, 0.38, shade(WEATHERED, 0.65 + 0.5 * R(k * 7.7)), 0);
      rubble(m, -0.6, 4.0, 0.3, 2.0, 0.8, 0.9, 61, 9, 0xb8552f);
      // the board
      for (const s of [-1, 1]) m.box(s * 1.9, 4.45, 2.72, 0.12, 1.5, 0.1, shade(WEATHERED, 0.8), 0);
      m.box(0, 4.6, 2.79, 4.5, 1.16, 0.06, 0x2c2420, 0);
      d.sign(m, 'Deep Workings', 0, 4.6, 2.83, 4.3, 1.06, { bg: '#2c2420', ink: '#e8c060', border: '#b8893a', sub: 'Consolidated Property' });
      m.box(1.5, 3.1, 2.95, 0.05, 0.05, 0.6, IRON, 0.4);
      hang(d, m, 1.5, 2.8, 3.2, 17);
      // ---- wing cribs holding the face either side
      for (const s of [-1, 1]) {
        for (let k = 0; k < 6; k++) {
          const x0 = s * (PW + 0.3);
          const x1 = s * (PW + 3.4 - k * 0.3);
          const g = Math.min(G(x0, 0.3), G(x1, 0.3), 0.4) - 0.2;
          if (g + k * 0.32 > 2.2) continue;
          m.rod([x0, g + 0.16 + k * 0.32, 0.45], [x1, g + 0.16 + k * 0.32, 0.1 - 0.5 * R(k + s)], 0.16, 0.15, 5, shade(WEATHERED, 0.7 + 0.4 * R(k * 3 + s * 7)), 0);
        }
        for (const x of [PW + 1.2, PW + 2.5]) m.box(s * x, 0.6, 0.7, 0.24, 2.6, 0.24, shade(WEATHERED, 0.8), 0);
      }

      // ---- the apron: waste tipped level and cribbed up on the low side
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const x0 = -AX + (2 * AX * i) / 4;
          const z0 = 0.2 + ((AZ - 0.2) * j) / 4;
          flat(m, [x0, -0.02, z0 + (AZ - 0.2) / 8], [x0 + (2 * AX) / 4, -0.02, z0 + (AZ - 0.2) / 8], (AZ - 0.2) / 8, (AZ - 0.2) / 8, shade(SPOIL, 0.72 + 0.3 * R(i * 3.7 + j * 9.1)));
        }
      }
      const crib = (a: [number, number], b: [number, number], seed: number) => {
        // a wall of logs from the ground up to the apron, headers poking out
        const g = Math.min(G(a[0], a[1]), G(b[0], b[1])) - 0.3;
        const n = Math.ceil(-g / 0.34);
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const l = Math.hypot(dx, dz);
        const ox = dz / l; // outward
        const oz = -dx / l;
        for (let k = 0; k < n; k++) {
          const y = -0.17 - k * 0.34;
          m.rod([a[0] - (dx / l) * 0.3, y, a[1] - (dz / l) * 0.3], [b[0] + (dx / l) * 0.3, y, b[1] + (dz / l) * 0.3], 0.17, 0.16, 5, shade(WEATHERED, 0.65 + 0.45 * R(seed + k * 3.3)), 0);
          if (k % 2 === 0) for (let t = 0.12; t < 1; t += 1.5 / l) m.rod([a[0] + dx * t - ox * 0.9, y - 0.17, a[1] + dz * t - oz * 0.9], [a[0] + dx * t + ox * 0.4, y - 0.17, a[1] + dz * t + oz * 0.4], 0.15, 0.15, 5, shade(WEATHERED, 0.9), 0);
        }
      };
      crib([AX, 0.6], [AX, AZ], 1);
      crib([AX, AZ], [-AX, AZ], 2);
      // waste spilled over the wall's foot
      rubble(m, AX + 0.9, G(AX + 0.9, 2.6), 2.6, 1.0, 2.0, 0.9, 63, 10, SPOIL);
      rubble(m, 0, G(0, AZ + 0.9), AZ + 0.9, 2.2, 0.9, 0.8, 65, 9, SPOIL);

      // ---- the track, out over the trestle to the tipple
      cartTrack(m, T, 71);
      oreCart(m, 0.05, 0, 3.0, 0.1, true);
      for (let i = 2; i < T.length - 1; i++) {
        const a = T[i]!;
        const b = T[i + 1]!;
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        const l = Math.hypot(dx, dz);
        const nx = dz / l;
        const nz = -dx / l;
        {
          // stringers and a plank walk
          for (const s of [-0.5, 0.5]) m.rod([a[0] + nx * s, -0.24, a[2] + nz * s], [b[0] + nx * s, -0.24, b[2] + nz * s], 0.13, 0.13, 4, shade(WEATHERED, 0.8), 0);
          for (let t = 0.1; t < l; t += 0.34) {
            if (R(i * 7 + t * 3) < 0.12) continue;
            const px = a[0] + (dx / l) * t;
            const pz = a[2] + (dz / l) * t;
            m.rod([px - nx * 1.15, -0.08, pz - nz * 1.15], [px + nx * (1.1 + 0.15 * R(t * 5)), -0.08, pz + nz * 1.15], 0.045, 0.045, 4, shade(WEATHERED, 0.75 + 0.5 * R(t * 9 + i)), 0);
          }
        }
        // a bent under the far end of each span
        const g = G(b[0], b[2]) - 0.2;
        for (const s of [-1, 1]) m.rod([b[0] + nx * s * (1.0 - g * 0.12), g, b[2] + nz * s * (1.0 - g * 0.12)], [b[0] + nx * s * 0.85, -0.36, b[2] + nz * s * 0.85], 0.15, 0.13, 5, shade(WEATHERED, 0.85), 0);
        m.rod([b[0] - nx * 1.35, -0.42, b[2] - nz * 1.35], [b[0] + nx * 1.35, -0.42, b[2] + nz * 1.35], 0.14, 0.14, 4, shade(WEATHERED, 1.0), 0);
        if (g < -1.6) {
          m.rod([b[0] - nx * (1.0 - g * 0.11), g + 0.3, b[2] - nz * (1.0 - g * 0.11)], [b[0] + nx * 0.85, -0.6, b[2] + nz * 0.85], 0.05, 0.05, 4, shade(WEATHERED, 0.7), 0);
          m.rod([b[0] + nx * (1.0 - g * 0.11), g + 0.3, b[2] + nz * (1.0 - g * 0.11)], [b[0] - nx * 0.85, -0.6, b[2] - nz * 0.85], 0.05, 0.05, 4, shade(WEATHERED, 0.7), 0);
        }
      }

      // ---- the tipple
      m.push().translate(E[0], 0, E[2]).rotate(0, RY, 0);
      {
        const HT = 4.3;
        const legs: [number, number][] = [
          [-1.5, 0.1],
          [1.5, 0.1],
          [-1.5, 2.7],
          [1.5, 2.7],
        ];
        const lg = legs.map(([x, z]) => G(...TP(x, z)) - 0.3);
        legs.forEach(([x, z], i) => m.rod([x * 1.12, lg[i]!, z + (z > 1 ? 0.5 : -0.3)], [x, HT, z], 0.17, 0.14, 5, shade(WEATHERED, 0.8 + 0.2 * R(i)), 0));
        for (const z of [0.1, 2.7]) m.box(0, HT + 0.1, z, 3.6, 0.26, 0.26, shade(WEATHERED, 1.0), 0);
        for (const x of [-1.5, 1.5]) {
          m.box(x, HT - 0.1, 1.4, 0.22, 0.22, 3.2, shade(WEATHERED, 0.9), 0);
          m.box(x, -0.3, 1.4, 0.22, 0.26, 3.0, shade(WEATHERED, 0.8), 0);
          // sway braces down the sides
          m.rod([x * 1.02, -0.3, 0.1], [x * 1.1, Math.max(lg[2]!, -4.6) * 0.6, 2.9], 0.05, 0.05, 4, shade(WEATHERED, 0.7), 0);
          m.rod([x, HT - 0.2, 0.1], [x, 0.9, 2.7], 0.06, 0.06, 4, shade(WEATHERED, 0.75), 0);
          m.rod([x, HT - 0.2, 2.7], [x, 0.9, 0.1], 0.06, 0.06, 4, shade(WEATHERED, 0.7), 0);
        }
        m.rod([-1.6, Math.max(lg[2]!, -4.4) * 0.55, 2.95], [1.6, -0.5, 2.75], 0.05, 0.05, 4, shade(WEATHERED, 0.7), 0);
        m.rod([1.6, Math.max(lg[3]!, -4.4) * 0.55, 2.95], [-1.6, -0.5, 2.75], 0.05, 0.05, 4, shade(WEATHERED, 0.7), 0);
        // the deck, and a rail on the open sides
        for (let k = 0; k < 9; k++) m.box((R(k * 3.3) - 0.5) * 0.12, -0.12, -0.2 + k * 0.34, 3.0, 0.06, 0.3, shade(WEATHERED, 0.7 + 0.5 * R(k * 5.1)), 0);
        for (const x of [-1.5, 1.5]) m.box(x, 1.0, 1.4, 0.08, 0.08, 2.6, shade(WEATHERED, 0.9), 0);
        m.box(0, 1.0, 2.72, 3.0, 0.1, 0.1, shade(WEATHERED, 0.95), 0);
        m.box(0, 0.45, 2.72, 3.0, 0.08, 0.08, shade(WEATHERED, 0.8), 0);
        // the ridge, its sheave and the chain that rights the tub
        m.box(0, HT + 0.5, 1.4, 0.24, 0.24, 3.6, shade(WEATHERED, 0.9), 0);
        for (const z of [0.1, 2.7]) for (const s of [-1, 1]) m.rod([s * 0.9, HT + 0.2, z], [0, HT + 0.5, z], 0.06, 0.06, 4, shade(WEATHERED, 0.8), 0);
        sheave(m, 0, HT + 0.05, 1.7, 0.34);
        sagLine(m, [0, HT - 0.28, 1.7], [0, 1.25, 1.75], 0, 0.02, IRON, 0.3);
        // the kick-up at the rail end, and a tub over on its nose
        for (const s of [-0.3, 0.3]) {
          m.rod([s, 0.1, 1.9], [s, 0.3, 2.5], 0.04, 0.04, 4, RUST, 0.3);
          m.rod([s, 0.3, 2.5], [s, 0.8, 2.85], 0.04, 0.04, 4, RUST, 0.3);
        }
        m.push().translate(0, 0.5, 1.7).rotate(0.85, 0, 0);
        oreCart(m, 0, -0.42, 0, 0, false);
        m.pop();
        // the chute
        m.push().translate(0, -0.2, 2.5).rotate(0.72, 0, 0);
        m.box(0, 0, 1.3, 1.5, 0.06, 2.9, shade(WEATHERED, 0.8), 0);
        for (const s of [-1, 1]) m.box(s * 0.75, 0.22, 1.3, 0.05, 0.44, 2.9, shade(WEATHERED, 0.65 + 0.1 * s), 0);
        m.box(0, 0.1, 1.5, 0.9, 0.12, 1.6, shade(SPOIL, 0.9), 0);
        for (const z of [0.3, 2.4]) m.box(0, -0.08, z, 1.7, 0.1, 0.12, IRON, 0.4);
        m.pop();
        m.rod([-0.7, -0.3, 2.7], [-0.7, -1.9, 4.4], 0.06, 0.06, 4, shade(WEATHERED, 0.8), 0);
        m.rod([0.7, -0.3, 2.7], [0.7, -1.9, 4.4], 0.06, 0.06, 4, shade(WEATHERED, 0.8), 0);
        // the lamp the night shift tips by
        m.box(1.5, HT - 0.9, -0.2, 0.05, 0.05, 0.7, IRON, 0.4);
        hang(d, m, 1.5, HT - 1.2, -0.5, 18);
      }
      m.pop();

      // ---- the spoil: a cone under the chute, run out down the slope
      {
        const [cx, cz] = CONE;
        const g0 = G(cx, cz);
        const apex: V3 = [cx - 0.3, g0 + 3.0, cz - 0.4];
        const N = 11;
        const ring = (f: number, lift: number): V3[] =>
          Array.from({ length: N }, (_, i) => {
            const a = (i / N) * Math.PI * 2;
            const r = 3.4 * f * (0.82 + 0.36 * R(i * 3.7 + f * 11));
            // it runs further where the ground falls away
            const px = cx + Math.cos(a) * r * (Math.cos(a) > 0 ? 1.35 : 1);
            const pz = cz + Math.sin(a) * r;
            return [px, G(px, pz) + lift * (1 + 0.25 * (R(i * 5.3) - 0.5)) - 0.05, pz] as V3;
          });
        const mid = ring(0.45, 1.75);
        const rim = ring(1, 0);
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          const c0 = shade(SPOIL, 0.62 + 0.4 * R(i * 3.3));
          const c1 = shade(SPOIL, 0.55 + 0.4 * R(i * 7.1 + 1));
          m.poly([apex, mid[i]!, mid[j]!], shade(SPOIL, 0.85 + 0.25 * R(i * 9)), 0, 0, true);
          m.poly([mid[i]!, rim[i]!, rim[j]!], c0, 0, 0, true);
          m.poly([mid[i]!, rim[j]!, mid[j]!], c1, 0, 0, true);
        }
        for (let i = 0; i < 16; i++) {
          const a = R(i * 3.9) * Math.PI * 2;
          const r = 1.2 + 3.6 * R(i * 5.7);
          const px = cx + Math.cos(a) * r * (Math.cos(a) > 0 ? 1.4 : 1);
          const pz = cz + Math.sin(a) * r;
          const s = 0.2 + 0.4 * R(i * 7.3);
          m.push().translate(px, G(px, pz) + Math.max(0, 1.75 * (1 - r / 3.4)) + s * 0.3, pz).rotate(R(i) * 3, R(i * 3) * 6, 0);
          m.blob(0, 0, 0, s, s * 0.7, s * 0.85, 5, 2, shade(SPOIL, 0.6 + 0.5 * R(i * 11)), 0);
          m.pop();
        }
      }

      // ---- the yard on the high side: a tub off the road, timber for the sets, the powder box, a bench
      {
        const y = (x: number, z: number) => Math.max(G(x, z), 0) - 0.03;
        m.push().translate(-4.3, y(-4.3, 3.6) + 0.35, 3.6).rotate(0.1, 0.8, 1.2);
        oreCart(m, 0, -0.4, 0, 0, false);
        m.pop();
        m.push().translate(-4.6, y(-4.6, 6.6), 6.6).rotate(0, 0.5, 0.0);
        for (const x of [-1.3, 1.3]) tbox(m, x, 0.1, 0, 0.2, 0.2, 1.5, TIM_D);
        for (let l = 0; l < 3; l++) for (let k = 0; k < 4 - l; k++) m.rod([-1.9 + 0.3 * R(k + l), 0.36 + l * 0.3, -0.45 + k * 0.32 + l * 0.16], [1.9 + 0.3 * R(k * 3 + l), 0.36 + l * 0.3, -0.45 + k * 0.32 + l * 0.16], 0.15, 0.14, 5, shade(0x9a7450, 0.75 + 0.4 * R(k * 2.7 + l * 5)), 0);
        m.pop();
        // the powder box, red, well away from the lamp
        m.push().translate(-3.6, y(-3.6, 0.9), 0.9).rotate(0, 0.3, 0);
        if (!made(m, 'powder_chest', 0, 0, 0, 0)) {
          m.box(0, 0.35, 0, 1.0, 0.7, 0.6, 0x8c2a1e, 0);
          m.box(0, 0.72, 0, 1.08, 0.06, 0.68, 0x6a2018, 0);
          for (const sx of [-0.35, 0.35]) m.box(sx, 0.35, 0.31, 0.06, 0.7, 0.02, IRON, 0.4);
          m.box(0, 0.5, 0.32, 0.12, 0.14, 0.04, BRASS, 0.5);
        }
        m.pop();
        bench(m, -3.3, 2.6, Math.PI / 2 - 0.2, y(-3.3, 2.6));
        m.cyl(-3.2, y(-3.2, 3.5), y(-3.2, 3.5) + 0.22, 3.5, 0.09, 0.09, 7, shade(TIN, 0.7), 0.4);
        barrel(m, -3.0, 4.7, y(-3.0, 4.7), WOOD.dark);
        // picks leaning on the wing
        for (let k = 0; k < 3; k++) {
          m.rod([-PW - 0.9 - k * 0.3, y(-PW - 1, 1) + 0.02, 1.15], [-PW - 0.8 - k * 0.3, y(-PW - 1, 1) + 1.0, 0.75], 0.02, 0.02, 4, 0x8a6a48, 0);
          m.box(-PW - 0.8 - k * 0.3, y(-PW - 1, 1) + 1.0, 0.75, 0.5, 0.05, 0.05, STEEL, 0.5);
        }
      }
    },
    Y0,
  );
  // ---- what is solid
  const solid = (lx: number, lz: number, ry: number, y: number, hx: number, hy: number, hz: number) => {
    const [x, z] = W(lx, lz);
    d.solid(x, z, YAW + ry, Y0 + y - 2 * hy, 0, hy, 0, hx, hy, hz); // y is the top
  };
  const post = (lx: number, lz: number, r: number, y0: number, h: number) => {
    const [x, z] = W(lx, lz);
    d.post(x, Y0 + y0, z, r, h);
  };
  for (const z of [0.25, 2.5]) for (const s of [-1, 1]) post(s * PW, z, 0.2, -0.5, 4);
  for (const s of [-1, 1]) solid(s * (PW + 1.7), 0.3, 0, 1.8, 1.5, 1.6, 0.35);
  solid(0, 0.2 + (AZ - 0.2) / 2, 0, 0, AX + 0.15, 2.0, (AZ - 0.2) / 2 + 0.15);
  post(0.05, 3.0, 0.62, 0, 1.2);
  for (let i = 2; i < T.length - 1; i++) {
    const a = T[i]!;
    const b = T[i + 1]!;
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    solid((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, Math.atan2(b[0] - a[0], b[2] - a[2]), -0.03, 1.15, 0.2, l / 2 + 0.25);
    {
      const g = G(b[0], b[2]);
      const nx = (b[2] - a[2]) / l;
      const nz = -(b[0] - a[0]) / l;
      for (const s of [-1, 1]) post(b[0] + nx * s * 0.95, b[2] + nz * s * 0.95, 0.16, g, -g - 0.4);
    }
  }
  {
    const tp = (x: number, z: number, ry: number, y: number, hx: number, hy: number, hz: number) => {
      const [lx, lz] = TP(x, z);
      solid(lx, lz, RY + ry, y, hx, hy, hz);
    };
    tp(0, 1.25, 0, -0.03, 1.55, 0.14, 1.6); // the deck
    for (const x of [-1.5, 1.5]) tp(x, 1.4, 0, 1.1, 0.06, 0.55, 1.35); // rails
    tp(0, 2.2, 0, 1.3, 0.6, 0.65, 0.75); // the tub on its nose
    tp(0, 2.74, 0, 1.1, 1.5, 0.55, 0.07); // the end rail
    for (const [x, z] of [[-1.5, 0.1], [1.5, 0.1], [-1.5, 2.7], [1.5, 2.7]] as [number, number][]) {
      const [lx, lz] = TP(x, z);
      const g = G(lx, lz);
      post(lx, lz, 0.18, g, 4.3 - g);
    }
    const g0 = G(CONE[0], CONE[1]);
    post(CONE[0], CONE[1], 2.3, g0 - 0.5, 1.5);
    post(CONE[0] - 0.2, CONE[1] - 0.3, 1.1, g0 - 0.5, 2.8);
  }
  // the yard
  solid(-4.3, 3.6, 0.8, 0.9 + Math.max(G(-4.3, 3.6), 0), 0.75, 0.45, 0.6);
  solid(-4.6, 6.6, 0.5, 1.0 + Math.max(G(-4.6, 6.6), 0), 2.0, 0.5, 0.7);
  solid(-3.6, 0.9, 0.3, 0.75 + Math.max(G(-3.6, 0.9), 0), 0.52, 0.38, 0.32);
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

// ====================================================================== the shaft stations

type Spot = [x: number, z: number, yaw: number];

/**
 * What stands round a cage landing, clear of its plank collar: the tally board the shift hangs its
 * tags on, a bench with the lunch pails, the powder box and a tub waiting for the cage.
 * Every piece faces its own local +z; the tub stands along it.
 */
export function shaftStation(d: Dresser, id: string, at: { board: Spot; bench: Spot; powder: Spot; cart: Spot; full: boolean; seed: number }): void {
  const c = chamber(id);
  // everything stands on the level floor; where the rock has begun to rise behind, it buries the back feet
  const gy = (_x: number, _z: number): number => c.floorY;
  const { seed } = at;

  // ---- the tally board: IN on the left, OUT on the right, a tag on a nail for every man below
  {
    const [x, z, yaw] = at.board;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        for (const sx of [-1, 1]) tbox(m, sx * 1.0, 1.25, -0.06, 0.12, 2.5, 0.12, shade(TIM_D, 0.9 + 0.1 * sx));
        m.box(0, 1.55, 0, 2.1, 1.3, 0.05, 0x241c18, 0);
        tbox(m, 0, 2.24, 0, 2.2, 0.09, 0.09, TIM);
        tbox(m, 0, 0.88, 0.04, 2.1, 0.06, 0.14, TIM);
        // the headings, painted: white for in, red for out, and the rule between
        m.box(-0.52, 2.06, 0.03, 0.5, 0.1, 0.012, 0xd8ccb4, 0);
        m.box(0.52, 2.06, 0.03, 0.5, 0.1, 0.012, 0xa82a20, 0);
        m.box(0, 1.5, 0.03, 0.025, 1.18, 0.012, 0xd8ccb4, 0);
        for (let r = 0; r < 4; r++) {
          for (let k = 0; k < 4; k++) {
            for (const side of [-1, 1]) {
              const nx = side * (0.2 + k * 0.21);
              const ny = 1.9 - r * 0.24;
              m.box(nx, ny, 0.035, 0.018, 0.018, 0.03, IRON, 0.5);
              // most of the shift is still down: tags on the IN side, a few gone home
              const on = side < 0 ? R(seed + r * 4.1 + k * 1.7) < 0.7 : R(seed * 3 + r * 2.3 + k * 5.1) < 0.2;
              if (on) m.cyl(nx, ny - 0.085, ny - 0.005, 0.05, 0.036, 0.036, 6, shade(BRASS, 0.8 + 0.4 * R(seed + r + k * 7)), 0.6);
            }
          }
        }
        // chalk on the ledge, the cage count chalked beside the tags in fives
        m.box(-0.7, 0.93, 0.06, 0.1, 0.03, 0.03, 0xe8e4dc, 0);
        for (let g = 0; g < 2; g++) {
          for (let k = 0; k < 4; k++) m.box(-0.95 + k * 0.035, 1.12 + g * 0.2, 0.03, 0.01, 0.12, 0.01, 0xcfc8bc, 0);
          m.push().translate(-0.9, 1.12 + g * 0.2, 0.031).rotate(0, 0, 1.0);
          m.box(0, 0, 0, 0.01, 0.2, 0.01, 0xcfc8bc, 0);
          m.pop();
        }
        // the shifter's lamp, out, on its hook, and his slicker
        m.box(1.0, 1.7, 0.06, 0.04, 0.04, 0.12, IRON, 0.4);
        hang(d, m, 1.0, 1.42, 0.12, 0, false);
        m.box(-1.0, 1.45, 0.07, 0.3, 0.9, 0.1, 0x3a3424, 0);
        m.box(-1.0, 1.95, 0.07, 0.36, 0.14, 0.12, 0x2e2a1c, 0);
      },
      gy(x, z),
    );
    d.solid(x, z, yaw, gy(x, z), 0, 1.2, -0.03, 1.1, 1.2, 0.12);
  }

  // ---- the bench where the shift waits on the cage, its dinner under it
  {
    const [x, z, yaw] = at.bench;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        for (let k = 0; k < 2; k++) tbox(m, 0, 0.46, -0.11 + k * 0.22, 2.3, 0.05, 0.2, shade(PLANK, 0.8 + 0.25 * R(seed + k)));
        for (const sx of [-0.95, 0, 0.95]) {
          tbox(m, sx, 0.22, 0, 0.09, 0.44, 0.38, TIM_D);
          tbox(m, sx, 0.72, -0.2, 0.08, 0.56, 0.06, TIM_D);
        }
        tbox(m, 0, 0.9, -0.2, 2.3, 0.16, 0.04, shade(PLANK, 0.75));
        // dinner pails: the tall round kind, a cup for a lid and a wire bail
        const pail = (px: number, py: number, pz: number, lean: number, k: number): void => {
          m.push().translate(px, py, pz).rotate(0, k * 1.3, lean);
          m.cyl(0, 0, 0.24, 0, 0.1, 0.1, 8, shade(TIN, 0.7 + 0.25 * R(seed + k * 3)), 0.6);
          m.cyl(0, 0.24, 0.3, 0, 0.085, 0.07, 8, shade(TIN, 0.55), 0.6);
          m.box(0, 0.12, 0.101, 0.2, 0.012, 0.012, IRON, 0.4);
          for (const sx of [-1, 1]) m.rod([sx * 0.1, 0.2, 0], [sx * 0.06, 0.38, 0], 0.008, 0.008, 3, IRON, 0.4);
          m.box(0, 0.38, 0, 0.12, 0.012, 0.012, IRON, 0.4);
          m.pop();
        };
        pail(-0.7, 0.485, 0.02, 0, 0);
        pail(-0.42, 0.485, -0.03, 0, 1);
        pail(0.55, 0.485, 0.0, 0, 2);
        pail(0.2, 0, 0.42, 0, 3);
        pail(-0.25, 0.1, 0.52, Math.PI / 2, 4);
        // a tin cup, a folded coat, somebody's cap
        cup(m, 0.85, 0.485, 0.05, 0.9, true);
        m.box(0.12, 0.53, -0.02, 0.4, 0.09, 0.3, 0x3a3424, 0);
        m.cyl(0.12, 0.575, 0.65, -0.02, 0.11, 0.1, 7, 0x2a2622, 0);
        // candle stubs stuck on the back rail
        for (let k = 0; k < 3; k++) m.box(-0.8 + k * 0.7 + 0.2 * R(seed + k * 9), 1.02, -0.2, 0.03, 0.08 * (0.5 + R(k + seed)), 0.03, 0xe8dcc0, 0);
      },
      gy(x, z),
    );
    d.solid(x, z, yaw, gy(x, z), 0, 0.5, -0.05, 1.15, 0.5, 0.22);
  }

  // ---- the powder box: red, strapped, locked, chocked up off the wet, the fuse coiled on its lid
  {
    const [x, z, yaw] = at.powder;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        if (!made(m, 'powder_chest', 0, 0, 0, 0)) {
          for (const sx of [-1, 1]) tbox(m, sx * 0.32, 0.05, 0, 0.12, 0.1, 0.66, TIM_D);
          m.box(0, 0.36, 0, 1.0, 0.52, 0.6, 0x8a2a20, 0);
          m.push().translate(0, 0.62, -0.3).rotate(0.14, 0, 0);
          m.box(0, 0.03, 0.31, 1.06, 0.06, 0.66, 0x7a241c, 0);
          m.pop();
          for (const sx of [-1, 1]) {
            m.box(sx * 0.32, 0.36, 0.305, 0.07, 0.54, 0.012, IRON, 0.5);
            m.box(sx * 0.32, 0.36, -0.305, 0.07, 0.54, 0.012, IRON, 0.5);
          }
          m.box(0, 0.56, 0.31, 0.08, 0.14, 0.03, IRON, 0.5);
          m.box(0, 0.47, 0.33, 0.07, 0.08, 0.03, BRASS, 0.6);
          // the white diamond that means powder
          m.push().translate(0, 0.33, 0.306).rotate(0, 0, Math.PI / 4);
          m.box(0, 0, 0, 0.2, 0.2, 0.01, 0xe0d8c8, 0);
          m.box(0, 0, 0.004, 0.11, 0.11, 0.01, 0x8a2a20, 0);
          m.pop();
        }
        // fuse, and the wooden tamping stick laid across
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * Math.PI * 2;
          const a1 = ((k + 1) / 8) * Math.PI * 2;
          tube(m, [-0.22 + Math.cos(a0) * 0.14, 0.7 + 0.004 * k, -0.02 + Math.sin(a0) * 0.14], [-0.22 + Math.cos(a1) * 0.14, 0.7 + 0.004 * (k + 1), -0.02 + Math.sin(a1) * 0.14], 0.014, 0x2a2622);
        }
        m.rod([0.0, 0.7, 0.18], [0.5, 0.675, -0.2], 0.018, 0.018, 4, PLANK, 0);
        // a keg of blasting powder beside it and the copper scoop
        m.cyl(0.82, 0, 0.42, 0.05, 0.19, 0.19, 8, 0x4a3a28, 0);
        for (const y of [0.07, 0.35]) m.cyl(0.82, y, y + 0.03, 0.05, 0.195, 0.195, 8, BRASS, 0.6);
        m.cyl(0.82, 0.42, 0.44, 0.05, 0.03, 0.03, 5, 0x2a2622, 0);
      },
      gy(x, z),
    );
    d.solid(x, z, yaw, gy(x, z), 0.1, 0.35, 0, 0.75, 0.35, 0.36);
  }

  // ---- a tub waiting its turn on a stub of track, a sprag through the wheel
  {
    const [x, z, yaw] = at.cart;
    d.place(
      x,
      z,
      yaw,
      (m) => {
        for (const sx of [-1, 1]) m.box(sx * 0.3, 0.07, 0, 0.05, 0.07, 3.0, STEEL, 0.5);
        for (let k = 0; k < 5; k++) m.box(0, 0.02, -1.3 + k * 0.65, 1.0, 0.06, 0.16, shade(0x3b2a20, 0.85 + 0.3 * R(seed + k * 2.1)), 0);
        tbox(m, 0, 0.2, 1.52, 0.9, 0.3, 0.14, TIM);
        oreCart(m, 0, 0.1, 0.15, 0, at.full);
        m.rod([0.48, 0.1, -0.5], [0.12, 0.34, 0.05], 0.03, 0.03, 4, PLANK, 0);
        m.box(0.62, 0.05, 0.9, 0.3, 0.1, 0.24, 0x5a4a3a, 0);
        m.box(0.8, 0.04, 1.1, 0.2, 0.08, 0.16, 0x4a3c30, 0);
      },
      gy(x, z),
    );
    d.solid(x, z, yaw, gy(x, z), 0, 0.6, 0.15, 0.55, 0.6, 0.9);
  }
}

export function buildMinesSouth(d: Dresser, keep: KeepOut[]): void {
  kinds(d);
  aditMouth(d, keep);
  underhalt(d);
  deepCamp(d);
  deepStope(d);
  deepFlooded(d);
  deepDen(d);
  motherLode(d);
  // the 160 landing of the Hollis shaft: the board on the west wall, the bench at the south end
  shaftStation(d, 'station_160', { board: [309.6, 438.6, Math.PI / 2], bench: [317.0, 445.0, Math.PI], powder: [321.5, 442.8, -2.3], cart: [313.3, 444.2, Math.PI / 2 + 0.12], full: true, seed: 3 });
}
