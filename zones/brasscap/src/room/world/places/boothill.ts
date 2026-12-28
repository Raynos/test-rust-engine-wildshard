// Boot Hill: the vast graveyard ringing Mission Butte on the west mesa.
//
// Thousands of instanced markers stand in concentric, ragged arcs round the
// butte's foot (centre 92,236; the foot sits at r ≈ 45–48 all round), densest
// in the old east yard by the gate and breaking up into stray arcs out in the
// sage. Lanes are left clear so a horse can ride through: a ring lane that
// follows the gentle ground from the Graveyard Rim vista round the west and
// north, under the cemetery arch in the pass at the north-east foot and down
// to the Boot Hill yard, plus spokes out to the west trail head, the
// north-west mesa and the Preacher.
//
// Round the yard stand the things the living built: the arch and its picket
// fence, the undertaker's with its coffin shop and hearse, the little chapel
// ruin and its ossuary wall, and the Mission Gate at the head of a stone
// stair up the butte's foot. Out among the rows are the graves with a story.
import { dressGuards } from '../props/guards.ts';
import type { RailSegment } from '../rails-data.ts';
import { mbox, quad, tbox } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import * as THREE from 'three';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { fbm2, hash1, hash2, noise2, Rng } from '../../core/noise.ts';
import { bedColour, rock } from '../props/nature.ts';
import { GROUPS_WORLD } from '../../../cuts/solids.ts';
import { CELL } from '../dress.ts';
import type { Dresser } from '../dress.ts';
import { crag } from './crag.ts';
import { building } from './frontier.ts';
import { hillStages } from './hill-stages.ts';
import { WOOD, barrel, crate, lanternBody, made } from '../props/town.ts';
import { familyRail, gravePiece } from './graves.ts';
import { roadEdge } from '../roads.ts';
import type { KeepOut } from '../scatter.ts';
import { ashlar, plaster } from './used.ts';

/** The butte the graveyard rings. */
const CX = 92;
const CZ = 236;

/** Clear lanes through the graves (centrelines, [x, z]); 3.6 m wide. */
export const BOOT_HILL_PATHS: [number, number][][] = [
  // the ring lane: Graveyard Rim vista, round the west and north, through the pass, down to the yard
  [
    [64, 280],
    [50, 268],
    [41, 252],
    [37, 236],
    [40, 218],
    [50, 201],
    [64, 188],
    [80, 181],
    [96, 179],
    [110, 184],
    [118, 191],
    [123, 196.5],
    [127, 201],
    [133, 206],
    [139, 212],
    [143, 220],
    [146, 229],
  ],
  // west spoke to the trail head
  [
    [47, 244],
    [24, 247],
    [8, 250],
  ],
  // north-west spoke toward the mesa camps
  [
    [58, 206],
    [44, 192],
    [30, 180],
  ],
  // south-west spoke toward the Preacher
  [
    [58, 270],
    [44, 284],
    [36, 292],
  ],
  // north spoke from the foot to the draw rim
  [
    [90, 191],
    [89, 168],
  ],
  // the yard to the foot of the gate stair, and the yard to the undertaker's ground
  [
    [146, 232],
    [143.5, 243],
    [139.6, 251.6],
    [136.8, 253.2],
  ],
  [
    [146, 232],
    [157, 238],
  ],
];
const PATH_HALF = 1.8;

/**
 * Spots that must stay free of markers: spawn points (boot_hill region),
 * epitaph crosses and other collectibles, containers, happening sites, the
 * fast-travel yard and the quest posts / pickup round it, and everything
 * built by hand below.
 */
const CLEAR: [number, number, number][] = [
  // spawns
  [39, 235.9, 1.6], [34.1, 241, 1.6], [29, 236.1, 1.6], [33.9, 231, 1.6], [34, 236, 3.4],
  [94.1, 175.1, 1.6], [99.7, 181.7, 1.6], [91.2, 183.3, 1.6],
  [160.2, 250.4, 1.6], [157.1, 256.3, 1.6], [155.2, 247.2, 1.6],
  [30, 175, 1.6], [26.1, 174.2, 1.6], [33.9, 175.8, 1.6],
  [164.6, 228.9, 1.6], [163.4, 223.1, 1.6], [164, 226, 2],
  // epitaph crosses (the game draws its own cross and mound there)
  [150, 236, 2], [141, 204, 2], [109.5, 183, 2], [70, 180, 2], [40, 205, 2], [36, 250, 2], [60, 285, 2], [100, 174, 2],
  // other collectibles and containers
  [160, 250, 1.5], [50, 280, 1.5], [138, 220, 1.5], [67.5, 278.5, 2.5], [160, 217, 2.5], [30, 230, 2],
  // happening sites: open ground for a fight
  [42, 216, 5], [48, 276, 5], [144, 216, 5], [186, 240, 5], [6, 318, 5], [6, 150, 5],
  // the Boot Hill yard: hitching post, Ignacio, the ossuary post, the key pickup
  [146, 232, 8], [143, 235, 2], [148, 233.4, 2], [143, 228, 2], [142.3, 230.4, 2],
  // the chapel ruin and the ossuary wall
  [139.6, 229.8, 4.4], [140, 225.4, 3.2],
  // the Mission Gate, its terrace and the stair up to it
  [126.5, 238, 9], [137, 238, 4.5], [136.8, 244, 4], [136.8, 249.5, 3.6], [137, 254, 3],
  // the cemetery arch in the pass and the picket fence along the rim
  [125, 198.4, 4], [131.5, 199.6, 2], [135, 201.4, 2], [138.4, 202.2, 1.8],
  // the undertaker's: shack, coffin shop, hearse; the tool shed; the bell post
  [161.5, 236.5, 5.6], [160.6, 244, 4.2], [162.6, 219.9, 3], [151.5, 227.5, 1.6],
  // the graves with a story
  [145, 249.5, 4.3], // the family plot
  [80, 187.5, 2.8], // the angel
  [85, 185, 1.9], // the child
  [151.7, 252.4, 4.6], // three open graves
  [24, 212, 7], // the Tin Hand trench
  [109.5, 181, 2.6], // the hanging tree
  [135, 214, 4.2], // the crypt
];

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

function pathDist(x: number, z: number): number {
  let best = 1e9;
  for (const p of BOOT_HILL_PATHS) for (let i = 0; i < p.length - 1; i++) best = Math.min(best, segDist(x, z, p[i]![0], p[i]![1], p[i + 1]![0], p[i + 1]![1]));
  return best;
}

function cleared(x: number, z: number, pad = 0): boolean {
  for (const [cx, cz, r] of CLEAR) if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < (r + pad) * (r + pad)) return true;
  return false;
}

/** A repeatable 0..1 from any real number. */
const rnd = (n: number): number => hash1(Math.round(n * 131.7) + 17);

/** World position of a point given in the local frame of (x, z, yaw), as the Dresser lays it out. */
function toWorld(x: number, z: number, yaw: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

// ---------------------------------------------------------------- palette

const BLEACHED: Col = 0xc4b79e;
const GREYWOOD: Col = 0x8f8474;
const DARKWOOD: Col = 0x4a382a;
const BARK: Col = 0x6a5c50;
const STONE: Col = 0xa9a195;
const STONE_D: Col = 0x857c72;
const MARBLE: Col = 0xc3bdb0;
const ADOBE: Col = 0xc48f66;
const PLASTER: Col = 0xdcc7a2;
const TILE: Col = 0xa2492f;
const SANDSTONE: Col = 0xbd8660;
const EARTH: Col = 0x8a6454; // turned grave earth, a little paler and warmer than the soil it came out of (base/grounds.ts)
const IRON: Col = 0x2c2a29;
const RUST: Col = 0x6e3d26;
const BRASS: Col = 0xc9973a;
const BONE: Col = 0xd9cdb4;
const LEATHER: Col = 0x4a3222;
const HAT: Col = 0x3b2e25;
const BLACK: Col = 0x1d1a1a;
const DARK: Col = 0x0e0a08;
const CANDLE: Col = [6.5, 3.6, 1.1];
const WAX: Col = 0xe6dabd;

// ---------------------------------------------------------------- small parts

/**
 * A grave mound along local +z from z0 to z1: earth thrown up by the spade, higher at the head, no side of it a plane
 * (40 tris). (It was a tent of six triangles in one flat brown, the one plain thing on ground with grit in it.)
 */
function mound(m: MeshBuilder, z0: number, z1: number, w: number, h: number, col: Col): void {
  const wob = (i: number): number => hash1(i * 5.7 + w * 91 + h * 37) - 0.5;
  m.grainPush(4);
  const rings = [0, 0.14, 0.42, 0.74, 0.93].map((t, i) => {
    const full = [0.5, 0.94, 1, 0.9, 0.5][i]!;
    const top = [0.3, 0.96, 1.06, 0.88, 0.3][i]!;
    const z = z0 + (z1 - z0) * t;
    return [-1, -0.62, -0.08, 0.6, 1].map((u, k) => {
      const lift = [-0.05, 0.6, 1, 0.64, -0.05][k]!;
      const y = lift < 0 ? lift : h * lift * top * (1 + 0.3 * wob(i * 5 + k));
      return m.vert(w * full * (u + 0.16 * wob(i * 7 + k + 40)), y, z + 0.1 * wob(i * 3 + k + 80), shade(col, (lift < 0 ? 0.82 : 0.95 + 0.12 * lift) + 0.08 * wob(i + k * 11)), 0);
    });
  });
  const end = m.vert(0, -0.05, z1, shade(col, 0.8), 0);
  const head = m.vert(0, -0.05, z0 - 0.06, shade(col, 0.82), 0);
  for (let i = 1; i < rings.length; i++) for (let k = 1; k < 5; k++) m.quadI(rings[i - 1]![k]!, rings[i - 1]![k - 1]!, rings[i]![k - 1]!, rings[i]![k]!);
  const [a, b] = [rings[0]!, rings[rings.length - 1]!];
  for (let k = 1; k < 5; k++) m.tri(a[k - 1]!, a[k]!, head).tri(b[k]!, b[k - 1]!, end);
  m.grainPop();
}

/** A plank cross, base at the origin, facing +z (24 tris). */
function cross(m: MeshBuilder, h: number, arm: number, w: number, col: Col, armTilt = 0, armAt = 0.72): void {
  m.box(0, (h - 0.2) / 2, 0, w, h + 0.2, w * 0.42, col, 0);
  m.push().translate(0, h * armAt, w * 0.3).rotate(0, 0, armTilt);
  m.box(0, 0, 0, arm, w * 0.95, w * 0.36, shade(col, 1.07), 0);
  m.pop();
}

/** A board or stone with a rounded top, as a 7-sided prism (22 tris). */
function roundTop(m: MeshBuilder, w: number, h: number, t: number, col: Col): void {
  const hw = w / 2;
  const prof: [number, number][] = [
    [-hw, -0.12],
    [hw, -0.12],
    [hw, h * 0.8],
    [hw * 0.7, h * 0.94],
    [0, h],
    [-hw * 0.7, h * 0.94],
    [-hw, h * 0.8],
  ];
  const f = prof.map(([x, y]) => m.vert(x, y, t / 2, col, 0));
  const b = prof.map(([x, y]) => m.vert(x, y, -t / 2, shade(col, 0.9), 0));
  for (let i = 1; i < 6; i++) {
    m.tri(f[0]!, f[i]!, f[i + 1]!);
    m.tri(b[0]!, b[i + 1]!, b[i]!);
  }
  for (let i = 1; i < 7; i++) {
    const j = (i + 1) % 7;
    m.quadI(f[i]!, b[i]!, b[j]!, f[j]!);
  }
}

/** A frustum without a bottom (10 tris): hat crowns. */
function crown(m: MeshBuilder, y0: number, y1: number, r0: number, r1: number, col: Col): void {
  const lo = [m.vert(-r0, y0, -r0, col, 0), m.vert(r0, y0, -r0, col, 0), m.vert(r0, y0, r0, col, 0), m.vert(-r0, y0, r0, col, 0)];
  const hi = [m.vert(-r1, y1, -r1, col, 0), m.vert(r1, y1, -r1, col, 0), m.vert(r1, y1, r1, col, 0), m.vert(-r1, y1, r1, col, 0)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.quadI(lo[i]!, lo[j]!, hi[j]!, hi[i]!);
  }
  m.quadI(hi[0]!, hi[3]!, hi[2]!, hi[1]!);
}

/** A human skull, sat on y, looking along +z after `yaw`. */
function skull(m: MeshBuilder, x: number, y: number, z: number, yaw = 0, s = 1): void {
  if (made(m, 'skull', x, y, z, yaw, [s, s, s])) return; // (art/mission)
  m.push().translate(x, y, z).rotate(0, yaw, 0).scale(s);
  m.taper(0, 0.12, -0.02, 0.19, 0.17, 0.22, 0.72, 0.8, BONE, 0.1);
  m.box(0, 0.035, 0.05, 0.12, 0.07, 0.1, shade(BONE, 0.85), 0.1);
  m.box(0, 0.105, 0.092, 0.15, 0.05, 0.02, 0x15100d, 0);
  m.pop();
}

/** A crow, perched on y, looking along +z after `yaw`. */
function crow(m: MeshBuilder, x: number, y: number, z: number, yaw: number): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.taper(0, 0.13, -0.02, 0.14, 0.17, 0.3, 0.7, 0.6, 0x16141b, 0.25, 0, 0, 0.06);
  m.box(0, 0.27, 0.13, 0.09, 0.1, 0.11, 0x1c1a22, 0.25);
  m.box(0, 0.26, 0.225, 0.035, 0.035, 0.09, 0x2e2a26, 0.4);
  m.push().translate(0, 0.1, -0.2).rotate(0.35, 0, 0);
  m.box(0, 0, -0.08, 0.1, 0.025, 0.24, 0x121016, 0.2);
  m.pop();
  m.pop();
}

/** A shovel stuck blade-down in the ground at (x, y, z), leaning. */
function shovel(m: MeshBuilder, x: number, y: number, z: number, yaw: number, lean: number): void {
  m.push().translate(x, y, z).rotate(lean, yaw, 0);
  m.box(0, 0.1, 0, 0.2, 0.3, 0.02, 0x4a4744, 0.5);
  m.rod([0, 0.22, 0], [0, 1.32, 0], 0.022, 0.02, 4, WOOD.tan, 0);
  tbox(m, 0, 1.35, 0, 0.15, 0.04, 0.04, WOOD.tan);
  m.pop();
}

/** A miner's pick, head down. */
function pick(m: MeshBuilder, x: number, y: number, z: number, yaw: number, lean: number): void {
  m.push().translate(x, y, z).rotate(lean, yaw, 0);
  m.rod([0, 0.02, 0], [0, 0.98, 0], 0.024, 0.02, 4, WOOD.raw, 0);
  m.box(0, 0.06, 0, 0.62, 0.05, 0.045, 0x4a4744, 0.5);
  m.pop();
}

/** A storm lantern stood on y. Lit ones register a lamp. */
function lantern(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit: boolean, radius = 9): void {
  lanternBody(m, x, y + 0.22, z, lit, 0);
  if (lit) d.lamps.push({ pos: m.xf(x, y + 0.35, z), color: 0xffa040, radius, flicker: 0.14 });
}

/** A clutch of votive candles, some burnt down, round (x, y, z). */
function candles(m: MeshBuilder, x: number, y: number, z: number, n: number, seed: number, sx = 0.3, sz = 0.12): void {
  for (let i = 0; i < n; i++) {
    const px = x + (rnd(seed + i * 2.1) - 0.5) * 2 * sx;
    const pz = z + (rnd(seed + i * 5.3) - 0.5) * 2 * sz;
    const h = 0.05 + 0.2 * rnd(seed + i * 7.7);
    m.box(px, y + h / 2, pz, 0.05, h, 0.05, WAX, 0.2);
    if (rnd(seed + i * 3.9) < 0.72) m.box(px, y + h + 0.028, pz, 0.028, 0.055, 0.028, CANDLE, 0);
  }
}

/** A faceted heap of spoil. */
function heap(m: MeshBuilder, x: number, y: number, z: number, rx: number, h: number, rz: number, col: Col, seed: number): void {
  m.push().translate(x, y, z).rotate(0, rnd(seed) * 6.28, 0);
  m.loft(
    [
      { p: [0, -0.08, 0], rx, rz, col: shade(col, 0.8) },
      { p: [rx * 0.1, h * 0.62, 0.03], rx: rx * 0.56, rz: rz * 0.5, col },
      { p: [rx * 0.14, h, 0.05], rx: rx * 0.13, rz: rz * 0.12, col: shade(col, 1.12) },
    ],
    6,
    false,
    true,
    0.3,
  );
  m.pop();
}

/**
 * An open grave: the heightfield cannot be dug, so the hole is a black floor
 * framed by a berm of thrown-up earth with plumb inner faces. Long axis z.
 */
function pit(m: MeshBuilder, w: number, l: number, seed: number): void {
  if (gravePiece(m, 'open_grave', 0, 0, 0, 0, [w / 0.95, 1, l / 2.2])) return;
  m.box(0, 0.015, 0, w, 0.03, l, DARK, 0);
  const b = 0.5;
  const h = 0.34;
  const c = (k: number): Col => shade(EARTH, 0.8 + 0.25 * rnd(seed + k));
  m.taper(-(w + b) / 2, h / 2 - 0.06, 0, b, h + 0.12, l + b, 0.36, 0.9, c(1), 0, 0, b * 0.32, 0);
  m.taper((w + b) / 2, h / 2 - 0.06, 0, b, h + 0.12, l + b, 0.36, 0.9, c(2), 0, 0, -b * 0.32, 0);
  m.taper(0, h / 2 - 0.06, -(l + b) / 2, w + b, h + 0.12, b, 0.9, 0.36, c(3), 0, 0, 0, b * 0.32);
  m.taper(0, h / 2 - 0.06, (l + b) / 2, w + b, h + 0.12, b, 0.9, 0.36, c(4), 0, 0, 0, -b * 0.32);
  // the plumb sides of the cut, dark
  m.box(-w / 2 + 0.01, h * 0.42, 0, 0.02, h * 0.84, l, shade(EARTH, 0.3), 0);
  m.box(w / 2 - 0.01, h * 0.42, 0, 0.02, h * 0.84, l, shade(EARTH, 0.36), 0);
  m.box(0, h * 0.42, -l / 2 + 0.01, w, h * 0.84, 0.02, shade(EARTH, 0.26), 0);
  m.box(0, h * 0.42, l / 2 - 0.01, w, h * 0.84, 0.02, shade(EARTH, 0.4), 0);
}

/**
 * A toe-pincher coffin stood on its foot at the origin, lid facing +z. Lay it
 * down with a quarter turn about x. `open` shows the dark inside instead of a lid.
 */
function coffin(m: MeshBuilder, len: number, col: Col, open = false): void {
  const ws = len * 0.3; // across the shoulders
  const dp = len * 0.17;
  const fl = len * 0.74;
  m.taper(0, fl / 2, 0, ws * 0.58, fl, dp, 1 / 0.58, 1, shade(col, 0.9), 0);
  m.taper(0, fl + (len - fl) / 2, 0, ws, len - fl, dp, 0.6, 1, col, 0);
  const z = dp / 2;
  if (open) {
    m.taper(0, fl / 2 + 0.03, z, ws * 0.58 - 0.08, fl - 0.06, 0.012, (ws - 0.08) / (ws * 0.58 - 0.08), 1, DARK, 0);
    m.taper(0, fl + (len - fl) / 2 - 0.02, z, ws - 0.08, len - fl - 0.06, 0.012, 0.56, 1, DARK, 0);
  } else {
    // the lid stands proud, with a cross let into it
    m.taper(0, fl / 2, z + 0.012, ws * 0.58 + 0.03, fl, 0.03, (ws + 0.03) / (ws * 0.58 + 0.03), 1, shade(col, 1.12), 0);
    m.taper(0, fl + (len - fl) / 2, z + 0.012, ws + 0.03, len - fl, 0.03, 0.62, 1, shade(col, 1.16), 0);
    m.box(0, len * 0.62, z + 0.032, 0.035, len * 0.34, 0.012, shade(col, 0.5), 0);
    m.box(0, len * 0.68, z + 0.032, len * 0.13, 0.035, 0.012, shade(col, 0.5), 0);
  }
}

/**
 * Upright boards along local x on the plane z, with ragged tops when `rag` > 0. Each a finger in or out of the next,
 * dark at the foot where the damp climbs and bleached at the head, nailed twice; one in three has split from its end.
 */
function planks(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number, col: Col, seed: number, bw = 0.24, rag = 0): void {
  const n = Math.max(1, Math.round((x1 - x0) / bw));
  const w = (x1 - x0) / n;
  m.grainPush(1, 0, 1, 0);
  for (let i = 0; i < n; i++) {
    const u = rnd(seed + i * 3.7);
    const top = y1 - rag * rnd(seed * 2.3 + i * 1.9);
    const c = shade(mixCol(col, 0x7c5a44, 0.4 * rnd(seed * 1.7 + i * 5.1)), 0.7 + 0.42 * u);
    const [a, b] = [x0 + i * w + 0.007, x0 + (i + 1) * w - 0.007];
    const zc = z + (rnd(seed * 5.3 + i * 2.7) - 0.5) * 0.016;
    const tall = top - y0;
    const slope = Math.min(0.05, tall * 0.05) * (rnd(seed + i * 9.1) - 0.5);
    const at = (y: number): number => 0.62 + 0.38 * Math.min(1, (y - y0) / Math.min(0.55, tall)) + 0.12 * Math.max(0, (y - y0) / tall - 0.6);
    const beds = [y0, y0 + Math.min(0.28, tall * 0.3), y0 + tall * 0.62, top];
    for (const f of [1, -1]) {
      const zf = zc + f * 0.0175;
      const [l, r] = f > 0 ? [a, b] : [b, a];
      const cut = (x: number): number => (x === a ? slope : -slope);
      for (let k = 0; k < 3; k++) {
        const [p, q] = [beds[k]!, beds[k + 1]!];
        const last = k === 2;
        quad(m, [l, p, zf], [r, p, zf], [r, q + (last ? cut(r) : 0), zf], [l, q + (last ? cut(l) : 0), zf], shade(c, at(p) * 0.95), shade(c, at(p) * 1.04), shade(c, at(q) * 1.04), shade(c, at(q) * 0.95));
      }
      const mid = (a + b) / 2;
      const nail = shade(0x2a2422, 1);
      for (const t of [0.16, 0.82]) {
        const y = y0 + tall * t + 0.02 * (u - 0.5);
        quad(m, [mid - f * 0.011, y - 0.011, zf + f * 0.002], [mid + f * 0.011, y - 0.011, zf + f * 0.002], [mid + f * 0.011, y + 0.011, zf + f * 0.002], [mid - f * 0.011, y + 0.011, zf + f * 0.002], nail);
      }
      const s = rnd(seed * 3.9 + i * 6.7);
      if (s < 0.34) {
        // a split, from the head down or the foot up, closing as it goes
        const x = a + (b - a) * (0.25 + 1.5 * s);
        const long = tall * (0.18 + 0.9 * s);
        const [p, q] = s < 0.2 ? [top - 0.03, top - long] : [y0 + 0.02, y0 + long];
        const [o, e] = [0.007 * f * (q < p ? -1 : 1), zf + f * 0.0015];
        quad(m, [x - o, p, e], [x + o, p, e], [x + o * 0.2 + 0.012, q, e], [x - o * 0.2 + 0.012, q, e], shade(c, 0.24));
      }
    }
    for (const [x, zz] of [[a, -1], [b, 1]] as const) quad(m, [x, y0, zc - zz * 0.0175], [x, y0, zc + zz * 0.0175], [x, top, zc + zz * 0.0175], [x, top, zc - zz * 0.0175], shade(c, 0.5));
    quad(m, [a, top + slope, zc + 0.0175], [b, top - slope, zc + 0.0175], [b, top - slope, zc - 0.0175], [a, top + slope, zc - 0.0175], shade(c, 1.2));
  }
  m.grainPop();
}

/**
 * Coursed masonry along local x from x0 to x1, centred on z = 0: every block
 * its own shade and a little proud or shy of its neighbours. `base` and `top`
 * give the wall's foot and its (ragged) crest at each x.
 */
function masonry(m: MeshBuilder, x0: number, x1: number, base: (x: number) => number, top: (x: number) => number, t: number, col: Col, seed: number, bw = 1.0, bh = 0.5): void {
  let ymin = Infinity;
  let ymax = -Infinity;
  for (let x = x0; x <= x1 + 1e-3; x += 0.4) {
    ymin = Math.min(ymin, base(x));
    ymax = Math.max(ymax, top(x));
  }
  const rows = Math.min(60, Math.ceil((ymax - ymin) / bh));
  for (let r = 0; r < rows; r++) {
    const y = ymin + r * bh;
    let x = x0 - (r % 2 ? bw * 0.5 : 0) - rnd(seed + r * 7.7) * 0.3;
    const row: { a: number; b: number; h: number; k: number }[] = [];
    for (let k = 0; x < x1; k++) {
      const w = bw * (0.7 + 0.6 * rnd(seed * 3.1 + r * 13.7 + k * 5.3));
      const a = Math.max(x0, x);
      const b = Math.min(x1, x + w);
      x += w;
      if (b - a < 0.12) continue;
      const cx = (a + b) / 2;
      if (y + bh < base(cx)) continue; // wholly underground
      const h = Math.min(bh, top(cx) - y);
      if (h < 0.14) continue;
      row.push({ a, b, h, k });
    }
    row.forEach(({ a, b, h, k }, i) => {
      const cx = (a + b) / 2;
      const u = rnd(seed * 1.7 + r * 3.3 + k * 9.1);
      const v = rnd(seed * 0.7 + r * 5.9 + k * 2.3);
      // each block lit along its top and dark in its bed joint; the courses near the ground are stained by it
      const c = mixCol(shade(col, 0.86 + 0.2 * u), 0x8a4a30, 0.4 * Math.max(0, 1 - (y - base(cx)) / 1.2));
      // up to a hand over a rider's eye the weather has had each block: its edges gone round and a break across its face.
      // (All to one plane, so nothing shows between two; an end is drawn where the neighbour stops short of it.)
      if (y - base(cx) < 3.1 && b - a > 0.2 && t > 0.3) {
        const bare = (o: { a: number; b: number; h: number } | undefined, gap: (o: { a: number; b: number }) => number): boolean => !o || o.h < h - 0.01 || Math.abs(gap(o)) > 0.01;
        ashlar(m, cx, y + h / 2, 0, b - a, h, t, c, seed + r * 7.3 + k * 3.9, 'Zz' + (bare(row[i + 1], (o) => o.a - b) ? 'X' : '') + (bare(row[i - 1], (o) => o.b - a) ? 'x' : ''));
      } else mbox(m, cx, y + h / 2, (v - 0.5) * 0.06, b - a, h, t + (u - 0.5) * 0.08, c);
    });
  }
}

/**
 * A masonry wall between two world points, from below the ground up to
 * `top(s)` (absolute height, s = metres along it). Solid in short lengths.
 * `rock`: only its top courses are laid, on the butte's own rock, which shows on that side of it (local z).
 */
function wallBetween(d: Dresser, ax: number, az: number, bx: number, bz: number, top: (s: number) => number, t: number, col: Col, seed: number, bw = 1.0, bh = 0.5, solid = true, rock: 1 | -1 | 0 = 0): void {
  const len = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  const yaw = Math.atan2(-uz, ux);
  const g = d.ground;
  const y0 = g.heightAt(ax, az);
  const foot = (s: number): number => g.heightAt(ax + ux * s, az + uz * s) - 0.6;
  // (the rock's top follows the kerb, a metre under it, and not each step)
  const bed = (s: number): number => Math.min(top(Math.max(0, s - 0.2)), top(Math.min(len, s + 0.2))) - 1;
  d.place(ax, az, yaw, (m) => {
    masonry(m, 0, len, (s) => (rock ? Math.max(foot(s), bed(s) - 0.3) : foot(s)) - y0, (s) => top(s) - y0, t, col, seed, bw, bh);
    if (rock) crag(m, 0, len, (s) => foot(s) - y0, (s) => bed(s) - y0, rock, y0, seed);
  }, y0);
  if (!solid) return;
  const n = Math.max(1, Math.round(len / 1.2));
  for (let i = 0; i < n; i++) {
    const s0 = (i / n) * len;
    const s1 = ((i + 1) / n) * len;
    const sm = (s0 + s1) / 2;
    const tp = top(sm);
    const bs = foot(sm);
    if (tp - bs < 0.9) continue;
    d.solid(ax, az, yaw, 0, sm, (tp + bs) / 2, 0, (s1 - s0) / 2, (tp - bs) / 2, t / 2);
    if (rock && tp - 1 - bs > 0.4) d.solid(ax, az, yaw, 0, sm, (tp - 1 + bs) / 2, rock * 0.42, (s1 - s0) / 2, (tp - 1 - bs) / 2, 0.24);
  }
}

/** Tumbled blocks strewn round a spot, each sat on the ground. */
function rubble(d: Dresser, cx: number, cz: number, r: number, n: number, seed: number, col: Col, size = 0.5): void {
  const g = d.ground;
  for (let i = 0; i < n; i++) {
    const a = rnd(seed + i * 1.9) * 6.283;
    const rr = r * Math.sqrt(rnd(seed + i * 4.7));
    const x = cx + Math.cos(a) * rr;
    const z = cz + Math.sin(a) * rr;
    const s = size * (0.5 + rnd(seed + i * 8.3));
    // (on the gate's steep talus a block set at the height under its middle had half of itself in the air)
    const y = g.heightAt(x, z);
    const sunk = y + 0.7 * d.lie(x, z, 0, y)(0, 0, s * 0.6);
    d.place(x, z, rnd(seed + i * 6.1) * 6.28, (m) => {
      m.push().rotate((rnd(seed + i * 2.7) - 0.5) * 0.9, 0, (rnd(seed + i * 3.1) - 0.5) * 0.9);
      m.box(0, s * 0.2, 0, s * 1.5, s * 0.8, s, shade(col, 0.74 + 0.36 * rnd(seed + i * 9.9)), 0);
      m.pop();
    }, sunk);
  }
}

/** A flight of stone steps going down along `yaw` from (x, z) at yTop. Solid. */
function stoneFlight(d: Dresser, x: number, z: number, yaw: number, yTop: number, n: number, rise: number, run: number, width: number, seed: number): void {
  d.place(
    x,
    z,
    yaw,
    (m) => {
      for (let i = 0; i < n; i++) {
        const y = -(i + 1) * rise;
        const split = (rnd(seed * 1.3 + i * 7.1) - 0.5) * width * 0.5;
        const zc = (i + 0.5) * run;
        mbox(m, (-width / 2 + split) / 2, y - 0.3, zc, width / 2 + split, 0.6, run + 0.05, shade(SANDSTONE, 0.92 + 0.3 * rnd(seed + i * 3.1)));
        mbox(m, (width / 2 + split) / 2, y - 0.3 - 0.015, zc + 0.01, width / 2 - split, 0.6, run + 0.05, shade(SANDSTONE, 0.92 + 0.3 * rnd(seed + i * 5.7)));
      }
    },
    yTop,
  );
  // one smooth ramp under the nosings: steps this steep and shallow defeat the walker's auto-step
  const a = Math.atan2(rise, run);
  const len = n * Math.hypot(rise, run);
  const [wx, wz] = toWorld(x, z, yaw, 0, (n * run) / 2 - 0.3 * Math.sin(a));
  d.physics.addBox(
    new THREE.Vector3(wx, yTop - (n * rise) / 2 - 0.3 * Math.cos(a), wz),
    new THREE.Vector3(width / 2, 0.3, len / 2),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(a, yaw, 0, 'YXZ')),
    GROUPS_WORLD,
  );
}

/** Paving: a patch of irregular flags, tops at y, over local x0..x1, z0..z1. */
function flags(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, col: Col, seed: number, size = 1.1): void {
  const nx = Math.max(1, Math.round((x1 - x0) / size));
  const nz = Math.max(1, Math.round((z1 - z0) / size));
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const u = rnd(seed + i * 3.3 + k * 7.9);
      const w = (x1 - x0) / nx;
      const l = (z1 - z0) / nz;
      m.box(x0 + (i + 0.5) * w, y - 0.09 + (u - 0.5) * 0.025, z0 + (k + 0.5) * l, w - 0.03, 0.18, l - 0.03, shade(col, 0.78 + 0.32 * u), 0);
    }
  }
}

/** A run of wrought-iron railing along local x from 0 to len, with an optional gap for a gate. */
function ironRun(m: MeshBuilder, len: number, h: number, gap0 = -1, gap1 = -1): void {
  if (familyRail(m, len, h, gap0, gap1)) return;
  const rail = (a: number, b: number): void => {
    m.box((a + b) / 2, h * 0.84, 0, b - a, 0.04, 0.03, IRON, 0.4);
    m.box((a + b) / 2, 0.18, 0, b - a, 0.04, 0.03, IRON, 0.4);
  };
  if (gap0 < 0) rail(0, len);
  else {
    rail(0, gap0);
    rail(gap1, len);
  }
  const n = Math.round(len / 0.28);
  for (let i = 1; i < n; i++) {
    const x = (i / n) * len;
    if (x > gap0 - 0.08 && x < gap1 + 0.08) continue;
    m.box(x, (h + 0.14) / 2 + 0.03, 0, 0.024, h + 0.14, 0.024, i % 4 === 0 ? RUST : IRON, 0.4);
  }
}

/** Blocky wrought-iron capitals standing on y0, centred on cx. Only the letters Boot Hill needs. */
function ironLetters(m: MeshBuilder, text: string, cx: number, y0: number, h: number, w: number, gap: number, s: number, col: Col): void {
  const chars = [...text];
  const widths = chars.map((ch) => (ch === ' ' ? w * 0.6 : ch === 'I' ? s : w));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let x = cx - total / 2;
  chars.forEach((ch, i) => {
    const ww = widths[i]!;
    const v = (px: number, a: number, b: number): void => void m.box(x + px, y0 + (a + b) / 2, 0, s, b - a, s * 0.55, col, 0.4);
    const hb = (py: number, a: number, b: number): void => void m.box(x + (a + b) / 2, y0 + py, 0, b - a, s, s * 0.55, col, 0.4);
    const L = s / 2;
    const R = ww - s / 2;
    const T = h - s / 2;
    const B = s / 2;
    const M = h / 2;
    if (ch === 'B') {
      v(L, 0, h);
      hb(T, 0, ww * 0.86);
      hb(M, 0, ww * 0.9);
      hb(B, 0, ww);
      v(R - ww * 0.14, M, h);
      v(R, 0, M);
    } else if (ch === 'O') {
      v(L, 0, h);
      v(R, 0, h);
      hb(T, 0, ww);
      hb(B, 0, ww);
    } else if (ch === 'T') {
      hb(T, 0, ww);
      v(ww / 2, 0, h);
    } else if (ch === 'H') {
      v(L, 0, h);
      v(R, 0, h);
      hb(M, 0, ww);
    } else if (ch === 'I') {
      v(L, 0, h);
    } else if (ch === 'L') {
      v(L, 0, h);
      hb(B, 0, ww);
    }
    x += ww + gap;
  });
}

// ---------------------------------------------------------------- the markers

const KINDS = ['bh_cross', 'bh_lean', 'bh_tall', 'bh_hat', 'bh_board', 'bh_stone', 'bh_boot', 'bh_fallen'] as const;
type Kind = (typeof KINDS)[number];

function registerMarkers(d: Dresser): void {
  const FAR = 320; // whole rings still read from across the mesa
  // plain plank cross: 30 tris
  // These two rows are dense. A 50 m square would promote up to 78
  // markers to their closest shape just for passing one end of the row.
  d.kind('bh_cross', (m) => {
    cross(m, 1.42, 0.78, 0.13, BLEACHED);
    mound(m, 0.18, 2.0, 0.44, 0.19, EARTH);
  }, 'none', true, FAR, CELL / 2, { reach: [4, 15] });
  // the old leaning cross, arm knocked askew, mound sunk: 30 tris
  d.kind('bh_lean', (m) => {
    m.push().rotate(0.12, 0, 0.24);
    cross(m, 1.34, 0.72, 0.12, GREYWOOD, -0.2);
    m.pop();
    mound(m, 0.22, 1.95, 0.42, 0.1, shade(EARTH, 0.94));
  }, 'none', true, FAR);
  // a tall cross under its own little roof, for somebody who was missed: 54 tris
  d.kind('bh_tall', (m) => {
    cross(m, 2.05, 0.96, 0.15, GREYWOOD, 0, 0.66);
    for (const sx of [-1, 1]) {
      m.push().translate(sx * 0.27, 1.77, 0.05).rotate(0, 0, -sx * 0.82);
      m.box(0, 0, 0, 0.8, 0.07, 0.07, shade(GREYWOOD, 0.8), 0);
      m.pop();
    }
    mound(m, 0.2, 2.1, 0.46, 0.22, EARTH);
  }, 'none', true, FAR);
  // a gunman's cross: hat on the post, gun belt hung off the arm: 60 tris
  d.kind('bh_hat', (m) => {
    cross(m, 1.38, 0.74, 0.13, BLEACHED);
    m.push().translate(0, 1.4, 0).rotate(0.12, 0.4, -0.1);
    m.poly([[-0.3, 0.02, -0.26], [0.3, 0.02, -0.26], [0.36, 0, 0.0], [0.3, 0.02, 0.26], [-0.3, 0.02, 0.26], [-0.36, 0, 0]], HAT, 0, 0, true);
    crown(m, 0.0, 0.16, 0.13, 0.1, shade(HAT, 1.15));
    m.pop();
    m.push().translate(0.28, 0.72, 0.07).rotate(0, 0, 0.18);
    m.box(0, 0, 0, 0.06, 0.52, 0.025, LEATHER, 0.15);
    m.pop();
    mound(m, 0.18, 2.0, 0.44, 0.19, EARTH);
  }, 'none', true, FAR);
  // rounded headboard with a smudge of lettering: 40 tris
  d.kind('bh_board', (m) => {
    roundTop(m, 0.56, 0.98, 0.06, GREYWOOD);
    m.box(0, 0.6, 0.034, 0.34, 0.18, 0.01, shade(GREYWOOD, 0.55), 0);
    mound(m, 0.18, 2.0, 0.44, 0.16, EARTH);
  }, 'none', true, FAR, CELL / 2, { reach: [4, 15] });
  // stone slab on a plinth: 40 tris
  d.kind('bh_stone', (m) => {
    mbox(m, 0, 0.02, 0, 0.7, 0.2, 0.28, shade(STONE, 0.85));
    m.push().translate(0, 0.1, 0);
    roundTop(m, 0.56, 0.84, 0.14, STONE);
    m.pop();
    mound(m, 0.2, 2.0, 0.44, 0.13, shade(EARTH, 0.96));
  }, 'none', true, FAR, CELL, { reach: [4, 15] });
  // a boot sticking up out of a shallow grave, a stick cross at its head: 54 tris
  d.kind('bh_boot', (m) => {
    mound(m, 0.15, 1.9, 0.42, 0.22, shade(EARTH, 1.05));
    m.push().translate(0.08, 0.12, 1.5).rotate(-0.35, 0.3, 0.1);
    m.box(0, 0.17, 0, 0.13, 0.36, 0.15, LEATHER, 0.1);
    m.box(0, 0.38, 0.08, 0.12, 0.1, 0.32, shade(LEATHER, 0.85), 0.1);
    m.pop();
    m.push().rotate(0.05, 0, 0.1);
    cross(m, 0.9, 0.46, 0.07, GREYWOOD, 0.1);
    m.pop();
  }, 'none', true, FAR);
  // the cross rotted through and fallen across its own grave: 42 tris
  d.kind('bh_fallen', (m) => {
    m.push().rotate(0.2, 0, -0.16);
    m.box(0, 0.14, 0, 0.12, 0.5, 0.055, shade(GREYWOOD, 0.8), 0);
    m.pop();
    m.push().translate(0.12, 0.13, 0.28).rotate(1.44, 0.3, 0);
    cross(m, 1.2, 0.7, 0.12, shade(GREYWOOD, 0.9), 0.06, 0.6);
    m.pop();
    mound(m, 0.25, 1.95, 0.42, 0.08, shade(EARTH, 0.92));
  }, 'none', true, FAR);
  // a fence post the crows have taken: 60 tris
  d.kind('bh_crowpost', (m) => {
    m.push().rotate(0.05, 0, -0.07);
    m.box(0, 1.05, 0, 0.14, 2.5, 0.12, GREYWOOD, 0);
    m.box(0.02, 1.7, 0.07, 0.5, 0.1, 0.03, shade(GREYWOOD, 0.8), 0);
    crow(m, 0, 2.3, 0, 0.7);
    m.pop();
  }, 'none', true, 220);
  // a grave on ground too hard to dig: a short cross and the stones piled on him (about 110 tris)
  d.kind('bh_cairn', (m) => {
    cross(m, 1.3, 0.7, 0.12, GREYWOOD, 0.06);
    for (let i = 0; i < 8; i++) {
      const z = 0.22 + i * 0.19;
      const w = 0.24 + rnd(i * 1.1) * 0.2;
      m.push()
        .translate((rnd(i * 3.1) - 0.5) * 0.5, -0.2 + rnd(i * 1.7) * 0.08 + (i % 3 === 1 ? 0.1 : 0), z)
        .rotate((rnd(i * 2.3) - 0.5) * 0.5, rnd(i * 4.1) * 3, (rnd(i * 6.7) - 0.5) * 0.5);
      m.box(0, 0, 0, w, 0.56, w * (0.7 + 0.5 * rnd(i * 8.3)), shade(i % 3 ? 0x8a6c5a : 0x9a8474, 0.78 + 0.3 * rnd(i * 7.7)), 0);
      m.pop();
    }
  }, 'none', true, FAR, CELL, { reach: [4, 15] });
}

/** Sector density round the butte: densest in the east yard by the gate, thinner west. */
function sectorDensity(theta: number): number {
  // theta: 0 = east, +PI/2 = south (z), -PI/2 = north
  const east = Math.max(0, Math.cos(theta));
  return 0.86 + 0.14 * east;
}

/** Ground fit for a grave: gentle (2 m neighbours < 0.8 m apart), on the mesa top, not over a rim. */
function gentle(d: Dresser, x: number, z: number): number | null {
  const g = d.ground;
  const y = g.heightAt(x, z);
  if (y < 248.5 || y > 258) return null;
  const ex = g.heightAt(x + 1, z) - g.heightAt(x - 1, z);
  const ez = g.heightAt(x, z + 1) - g.heightAt(x, z - 1);
  if (Math.abs(ex) > 0.8 || Math.abs(ez) > 0.8) return null;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    if (g.heightAt(x + Math.cos(a) * 2, z + Math.sin(a) * 2) < y - 1.2) return null;
  }
  return y;
}

/** The lane through the pass, west end first; the arch stands at its east end. */
const PASS: [number, number][] = [
  [97, 179.4],
  [110, 184],
  [118, 191],
  [122.4, 195.8],
];

function passDist(x: number, z: number): number {
  let b = 1e9;
  for (let i = 0; i < PASS.length - 1; i++) b = Math.min(b, segDist(x, z, PASS[i]![0], PASS[i]![1], PASS[i + 1]![0], PASS[i + 1]![1]));
  return b;
}

/** The lane's z at a given x (it runs west to east). */
function passZ(x: number): number {
  for (let i = 0; i < PASS.length - 1; i++) {
    const [ax, az] = PASS[i]!;
    const [bx, bz] = PASS[i + 1]!;
    if (x <= bx || i === PASS.length - 2) return az + ((bz - az) * (x - ax)) / (bx - ax);
  }
  return PASS[0]![1];
}

/** The butte side of the pass belongs to the hand-set rows below, not to the rings. */
const inPass = (x: number, z: number): boolean => x > 97 && z > passZ(x) && passDist(x, z) < 16.5;

/**
 * The pass is where every funeral comes in, so it is the oldest and fullest
 * ground on the hill: files of graves set square to the lane,
 * heads away from the road, a pace and a half apart, on the butte side (the
 * rim side is the road's own edge); and where the butte's
 * foot is too steep and stony to dig, rock-piled graves stepping up the slope.
 */
function sowPassRows(d: Dresser): void {
  const g = d.ground;
  const PATTERN: Kind[] = ['bh_cross', 'bh_board', 'bh_cross', 'bh_stone', 'bh_tall', 'bh_cross', 'bh_lean', 'bh_board', 'bh_hat', 'bh_cross', 'bh_stone', 'bh_lean'];
  const STEP = 1.32;
  const placed: [number, number][] = [];
  const lamps: [number, number, number][] = [];
  let n = 0;
  for (const side of [1]) {
    for (let row = 0; row < 6; row++) {
      const head = 4.75 + row * 2.5;
      let carry = (row % 2) * STEP * 0.5;
      let idx = row * 5 + (side > 0 ? 0 : 3);
      for (let i = 0; i < PASS.length - 1; i++) {
        const [ax, az] = PASS[i]!;
        const [bx, bz] = PASS[i + 1]!;
        const len = Math.hypot(bx - ax, bz - az);
        const ux = (bx - ax) / len;
        const uz = (bz - az) / len;
        const nx = -uz * side; // side 1 is the butte side
        const nz = ux * side;
        let s = carry;
        for (; s < len; s += STEP) {
          idx++;
          const cx = ax + ux * s;
          const cz = az + uz * s;
          const hx = cx + nx * head;
          const hz = cz + nz * head;
          const fx = cx + nx * (head - 2.05);
          const fz = cz + nz * (head - 2.05);
          if (cleared(hx, hz, 0.4) || cleared(fx, fz, 0.4) || cleared((hx + fx) / 2, (hz + fz) / 2, 0.4)) continue;
          if (passDist(fx, fz) < 2.55 || passDist(hx, hz) < head - 0.6) continue;
          if (roadEdge(fx, fz) < 0.4) continue;
          if (placed.some(([px, pz]) => (px - hx) * (px - hx) + (pz - hz) * (pz - hz) < 1.1)) continue;
          const yaw = Math.atan2(-nx, -nz) + (rnd(idx * 3.7 + row) - 0.5) * 0.16;
          const tint = 0.7 + 0.36 * rnd(idx * 5.1 + 2);
          const sc = 0.95 + 0.16 * rnd(idx * 7.3 + 4);
          const yh = gentle(d, hx, hz);
          const yf = gentle(d, fx, fz);
          if (yh !== null && yf !== null && Math.abs(yh - yf) < 0.6) {
            const kind = PATTERN[idx % PATTERN.length]!;
            d.put(kind, hx, Math.min(yh, yf + 0.3) - 0.03, hz, yaw, sc, tint, sc * (0.92 + 0.2 * rnd(idx * 1.3)), (rnd(idx * 9.1) - 0.5) * 0.12);
            if (row === 0 && side > 0 && (idx % 9 === 4)) lamps.push([hx + ux * 0.66, yh, hz + uz * 0.66]);
          } else if (side > 0) {
            // too steep to dig: stones piled on the man where he lies
            const y = g.heightAt(hx, hz);
            const drop = y - g.heightAt(fx, fz);
            if (y < 249 || y > 262 || drop < -0.3 || drop > 1.05) continue;
            if (rnd(idx * 2.9 + row * 11) < 0.14) continue;
            // (the pile lies along the slope, down toward the lane: laid level, its foot was a yard or two in the air)
            const lies = new THREE.Euler(Math.atan2(drop, 2.05) * 0.85, yaw + (rnd(idx * 4.3) - 0.5) * 0.3, 0, 'YXZ').reorder('XYZ');
            d.put('bh_cairn', hx, y - 0.07, hz, lies.y, sc, tint, sc, lies.x, lies.z);
          } else continue;
          placed.push([hx, hz]);
          n++;
        }
        carry = s - len;
      }
    }
  }
  // lanterns on crooks between the heads of the front file: somebody still comes
  lamps.slice(0, 3).forEach(([x, y, z], k) => {
    d.place(
      x,
      z,
      k * 1.3,
      (m) => {
        m.rod([0, -0.3, 0], [0, 1.7, 0], 0.025, 0.022, 4, IRON, 0.4);
        m.rod([0, 1.7, 0], [0.26, 1.78, 0], 0.022, 0.02, 4, IRON, 0.4);
        lantern(d, m, 0.26, 1.42, 0, true, 7);
        candles(m, 0.1, 0, 0.35, 3, k + 3);
      },
      y,
    );
  });
  BOOT_HILL_STATS.markers += n;
}

/** What the last build placed (for review tooling). */
export const BOOT_HILL_STATS = { markers: 0, byKind: {} as Record<string, number> };

function sowGraves(d: Dresser): void {
  const ROW = 2.25;
  const STEP = 1.25;
  const R0 = 47.2;
  const ROWS = 24; // out to r ≈ 99
  let n = 0;
  const byKind: Record<string, number> = {};
  for (let k = 0; k < ROWS; k++) {
    const rBase = R0 + k * ROW;
    const dTheta = STEP / rBase;
    const steps = Math.floor((Math.PI * 2) / dTheta);
    for (let i = 0; i < steps; i++) {
      const h = hash2(k * 7919 + 13, i * 104729 + 7);
      const h2 = hash2(i * 31 + 5, k * 17 + 3);
      const theta = -Math.PI + (i + (h - 0.5) * 0.22) * dTheta;
      // ragged rows: the arc wanders in and out, and each grave sits a little off it
      const r = rBase + 0.5 * noise2(theta * rBase * 0.09, k * 1.7) + (h2 - 0.5) * 0.3;
      const ux = Math.cos(theta);
      const uz = Math.sin(theta);
      const x = CX + ux * r;
      const z = CZ + uz * r;
      if (x < 2 || x > 498 || z < 2 || z > 498) continue;
      // density: rows near the foot full; past r 66 the rings break into
      // stray arcs with open sage between, so they still read as rings
      const fall = r < 66 ? 1 : Math.max(0.1, 1 - (r - 66) / 36);
      const arc = 0.5 + 0.5 * noise2(theta * rBase * 0.055 + k * 3.3, k * 0.9 + 4.1);
      if (r >= 66 && arc > fall * 0.95 + 0.05) continue;
      const patch = 0.88 + 0.4 * fbm2(x / 14 + 3.1, z / 14 - 7.7, 2);
      const p = sectorDensity(theta) * (r < 66 ? 1 : 0.93) * patch;
      if (hash2(i * 13 + k * 101, 991) > p) continue;
      if (pathDist(x, z) < PATH_HALF + 0.5) continue;
      if (roadEdge(x, z) < 1) continue;
      if (inPass(x, z)) continue;
      if (cleared(x, z)) continue;
      const y = gentle(d, x, z);
      if (y === null) continue;
      // which marker: the old east yard has boards and stones, the outer rows are crosses and boots
      const u = hash2(i * 3 + 1, k * 5 + 2);
      const east = Math.cos(theta) > 0.5 && r < 70;
      let kind: Kind;
      if (east) kind = u < 0.3 ? 'bh_cross' : u < 0.46 ? 'bh_lean' : u < 0.56 ? 'bh_tall' : u < 0.72 ? 'bh_board' : u < 0.88 ? 'bh_stone' : u < 0.93 ? 'bh_hat' : u < 0.97 ? 'bh_fallen' : 'bh_boot';
      else if (r > 72) kind = u < 0.38 ? 'bh_cross' : u < 0.68 ? 'bh_lean' : u < 0.74 ? 'bh_tall' : u < 0.79 ? 'bh_board' : u < 0.85 ? 'bh_hat' : u < 0.94 ? 'bh_fallen' : 'bh_boot';
      else kind = u < 0.42 ? 'bh_cross' : u < 0.64 ? 'bh_lean' : u < 0.73 ? 'bh_tall' : u < 0.82 ? 'bh_board' : u < 0.87 ? 'bh_stone' : u < 0.92 ? 'bh_hat' : u < 0.97 ? 'bh_fallen' : 'bh_boot';
      // markers stand at the butte end of the grave, the mound running outward; a little yaw and lean each
      const yaw = Math.atan2(ux, uz) + (hash2(i, k * 3 + 11) - 0.5) * 0.44;
      const tilt = (hash2(i * 5 + 3, k + 77) - 0.5) * 0.2;
      const tint = 0.66 + 0.42 * hash2(i * 11 + 2, k * 13 + 5);
      const s = 0.92 + 0.22 * hash2(i + 41, k + 19);
      const sy = s * (0.9 + 0.26 * hash2(i + 7, k + 61));
      d.put(kind, x, y - 0.03, z, yaw, s, tint, sy, tilt);
      byKind[kind] = (byKind[kind] ?? 0) + 1;
      n++;
    }
  }
  BOOT_HILL_STATS.markers = n;
  BOOT_HILL_STATS.byKind = byKind;
}

/**
 * Nothing green grows here. The shared scatter is kept off the whole ring, and
 * the graveyard gets its own: dead cottonwoods in a broken ring, crows on old
 * posts, bleached grass, grey brush, skulls and stones off the butte.
 */
function sowTheDead(d: Dresser, keep: KeepOut[]): void {
  const R = 100;
  keep.push({ x: CX, z: CZ, r: R });
  for (const [x, z, r] of [[24, 212, 7.5], [161.5, 240, 9.5], [162.6, 219.9, 4], [152, 252.4, 6]] as const) keep.push({ x, z, r });
  // the dry floor between the rows
  const STEP = 2.1;
  for (let gz = CZ - R; gz < CZ + R; gz += STEP) {
    for (let gx = CX - R; gx < CX + R; gx += STEP) {
      const ix = Math.round(gx * 7);
      const iz = Math.round(gz * 7);
      const x = gx + hash2(ix, iz) * STEP;
      const z = gz + hash2(iz + 9, ix + 3) * STEP;
      const r = Math.hypot(x - CX, z - CZ);
      if (r > R - 0.5 || r < 40) continue;
      const u = hash2(ix + 71, iz + 13);
      if (u > 0.2 || (r > 80 && u > 0.12)) continue;
      const pd = pathDist(x, z);
      if (pd < PATH_HALF * 0.8 || cleared(x, z, -0.5) || roadEdge(x, z) < 0.6) continue;
      const g = d.ground;
      const y = g.heightAt(x, z);
      if (Math.abs(g.heightAt(x + 1, z) - g.heightAt(x - 1, z)) > 1.6 || Math.abs(g.heightAt(x, z + 1) - g.heightAt(x, z - 1)) > 1.6) continue;
      if (y < 246 || y > 262) continue;
      const v = hash2(ix + 5, iz + 91);
      const yaw = v * 6.283;
      const tint = 0.8 + 0.3 * hash2(ix + 33, iz + 7);
      const sc = 0.7 + 0.6 * hash2(ix + 17, iz + 57);
      if (u < 0.1) d.put(v < 0.5 ? 'grass_b' : 'grass_a', x, y, z, yaw, sc, tint);
      else if (u < 0.135) d.put('sage_b', x, y, z, yaw, sc * 0.9, tint * 0.9);
      else if (u < 0.165) d.put('pebbles', x, y, z, yaw, sc, tint);
      else if (u < 0.183) d.put(v < 0.35 ? 'boulder_a' : v < 0.7 ? 'boulder_b' : 'slab', x, y - 0.18, z, yaw, r < 50 ? 0.7 + sc : 0.35 + sc * 0.5, tint);
      else if (u < 0.19) d.put('skull', x, y, z, yaw, 1.1, 1);
    }
  }
  // The ground under the lower edge of a rock `w` wide: set by the ground under its middle, one on the butte's flared
  // foot stood half in the air like a shelf.
  const under = (x: number, z: number, w: number): number => {
    let low = d.ground.heightAt(x, z);
    for (let k = 0; k < 8; k++) low = Math.min(low, d.ground.heightAt(x + Math.cos(k * 0.785) * w, z + Math.sin(k * 0.785) * w));
    return low;
  };
  // talus boulders shed off the butte: each has rolled down its foot to where the slope could hold it
  for (let i = 0; i < 46; i++) {
    const th = (i / 46) * 6.283 + (rnd(i * 3.3) - 0.5) * 0.1;
    let r = 43.5 + rnd(i * 5.1) * 3.2;
    const s = 0.9 + 1.5 * rnd(i * 7.7);
    const high = s * (i % 3 === 0 ? 1.1 : i % 3 === 1 ? 0.8 : 0.6);
    const drop = (): number => d.ground.heightAt(CX + Math.cos(th) * r, CZ + Math.sin(th) * r) - under(CX + Math.cos(th) * r, CZ + Math.sin(th) * r, 0.8 * s);
    const from = r;
    while (r < from + 6 && drop() > 0.7 * high) r += 0.5;
    if (r >= from + 6) continue;
    const x = CX + Math.cos(th) * r;
    const z = CZ + Math.sin(th) * r;
    if (pathDist(x, z) < 3 || cleared(x, z, 1.5)) continue;
    const y = Math.min(d.ground.heightAt(x, z), under(x, z, 0.8 * s) + 0.2 * high);
    if (y > 262 || y < 248) continue;
    const tone = 0.85 + 0.25 * rnd(i * 9.1);
    // (the big ones at their own size: a small one drawn three times as large had its cracks and beds three times as wide)
    if (s > 1.5) {
      const c = bedColour(y + 4);
      const [w, h, l] = i % 3 === 0 ? [0.74, 1.12, 0.78] : i % 3 === 1 ? [0.92, 0.84, 0.74] : [1.2, 0.6, 0.9];
      d.place(x, z, rnd(i * 2.3) * 6.28, (m) => rock(m, new Rng(700 + i), w * s, h * s, l * s, [c[0] * 0.92 * tone, c[1] * 0.68 * tone, c[2] * 0.62 * tone], { style: 'block' }), y - 0.3);
    } else d.put(i % 3 === 0 ? 'boulder_c' : i % 3 === 1 ? 'boulder_a' : 'boulder_b', x, y - 0.3, z, rnd(i * 2.3) * 6.28, s, tone);
    if (s > 1.5) d.post(x, y - 0.3, z, 0.55 * s, 0.8 * s);
  }
  // the dead cottonwoods: a broken ring where the full rows end, a few among them
  for (let i = 0; i < 52; i++) {
    const th = (i / 52) * 6.283 + (rnd(i * 3.7) - 0.5) * 0.09;
    const r = i % 4 === 3 ? 51 + rnd(i * 9.1) * 12 : 67 + rnd(i * 7.7) * 8;
    const x = CX + Math.cos(th) * r;
    const z = CZ + Math.sin(th) * r;
    if (pathDist(x, z) < 3.2 || cleared(x, z, 2.2) || roadEdge(x, z) < 2) continue;
    const y = gentle(d, x, z);
    if (y === null) continue;
    const s = 1.6 + 1.2 * rnd(i * 5.1);
    d.put(i % 2 ? 'dead_a' : 'dead_b', x, y - 0.1, z, rnd(i * 2.9) * 6.28, s, 0.66 + 0.3 * rnd(i * 4.3), s * (0.9 + 0.3 * rnd(i * 6.7)));
    d.post(x, y, z, 0.17 * s, 3);
  }
  // crow posts along the lanes, a few strides off the verge
  for (const p of BOOT_HILL_PATHS) {
    let acc = 6;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i]!;
      const [bx, bz] = p[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      for (; acc < len; acc += 17) {
        const k = Math.round(ax * 3 + az * 7 + acc);
        const side = k % 2 ? 1 : -1;
        const off = 2.7 + rnd(k * 1.3) * 0.8;
        const x = ax + ((bx - ax) * acc) / len - ((bz - az) / len) * off * side;
        const z = az + ((bz - az) * acc) / len + ((bx - ax) / len) * off * side;
        if (cleared(x, z, 1) || pathDist(x, z) < 2.4) continue;
        const y = gentle(d, x, z);
        if (y === null) continue;
        d.put('bh_crowpost', x, y - 0.15, z, rnd(k * 2.1) * 6.28, 0.9 + 0.3 * rnd(k * 3.3), 0.7 + 0.3 * rnd(k * 5.9));
      }
      acc -= len;
    }
  }
}

/** Keep the lanes swept, as rectangles along each leg. */
function keepLanes(keep: KeepOut[]): void {
  for (const p of BOOT_HILL_PATHS) {
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i]!;
      const [bx, bz] = p[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      keep.push({ x: (ax + bx) / 2, z: (az + bz) / 2, r: 0, hx: len / 2 + 0.5, hz: PATH_HALF * 0.75, yaw: Math.atan2(-uz, ux) });
    }
  }
}

// ================================================================ the cemetery arch

/** A picket fence along a world polyline; it loses pickets, then rails, the further it goes. */
function picketFence(d: Dresser, pts: [number, number][], seed: number): void {
  const g = d.ground;
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  let run = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]!;
    const [bx, bz] = pts[i + 1]!;
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    const yaw = Math.atan2(-uz, ux);
    const y0 = g.heightAt(ax, az);
    const gy = (s: number): number => g.heightAt(ax + ux * s, az + uz * s) - y0;
    const decay = (s: number): number => Math.pow((run + s) / total, 1.6); // 0 whole .. 1 gone
    // what still stands of each bay, for the bullets (physics/fence.ts): pickets this close are a wall as high as they reach
    const nc = Math.max(1, Math.round(len / 2));
    const bays = Array.from({ length: nc }, (_, k) => {
      const [s0, s1] = [(k / nc) * len, ((k + 1) / nc) * len];
      const foot = (s: number): [number, number, number] => [ax + ux * s, y0 + gy(s), az + uz * s];
      return { s0, a: foot(s0), b: foot(s1), line: (s: number) => gy(s0) + ((gy(s1) - gy(s0)) * (s - s0)) / (s1 - s0), stakes: [] as [number, number, number][] };
    });
    d.place(
      ax,
      az,
      yaw,
      (m) => {
        const np = Math.max(1, Math.round(len / 1.9));
        for (let k = 0; k <= np; k++) {
          const s = (k / np) * len;
          if (k === np && i < pts.length - 2) break;
          const dk = decay(s);
          m.push().translate(s, gy(s), 0).rotate((rnd(seed + s * 3.1 + i) - 0.5) * 0.5 * dk, 0, (rnd(seed + s * 1.7 + i) - 0.5) * 0.6 * dk);
          m.box(0, 0.5, -0.06, 0.11, 1.4, 0.11, shade(GREYWOOD, 0.75 + 0.3 * rnd(seed + s)), 0);
          m.pop();
        }
        // rails, in post-to-post lengths that go missing
        for (let k = 0; k < np; k++) {
          const s0 = (k / np) * len;
          const s1 = ((k + 1) / np) * len;
          const dk = decay((s0 + s1) / 2);
          for (const ry of [0.32, 0.92]) {
            if (rnd(seed * 3 + s0 * 2.3 + ry * 9 + i) < dk * 1.3 - 0.15) continue;
            const sag = dk * 0.3 * (rnd(seed + s1 + ry) - 0.3);
            m.rod([s0, gy(s0) + ry, -0.01], [s1, gy(s1) + ry - sag, -0.01], 0.032, 0.032, 4, shade(GREYWOOD, 0.9), 0);
          }
        }
        // pickets
        const nk = Math.round(len / 0.19);
        for (let k = 0; k < nk; k++) {
          const s = ((k + 0.5) / nk) * len;
          const dk = decay(s);
          const u = rnd(seed * 7 + s * 5.3 + i * 13);
          if (u < dk * 1.25 - 0.06) {
            // a few lie where they fell
            if (u > dk * 0.9) {
              m.push().translate(s, gy(s) + 0.03, 0.2 + u).rotate(0, u * 9, 1.5);
              m.box(0, 0, 0, 0.09, 1.0, 0.025, shade(BLEACHED, 0.7), 0);
              m.pop();
            }
            continue;
          }
          const h = 1.12 + 0.1 * rnd(seed + s * 9.1) - (u > 0.9 ? 0.4 : 0);
          const bay = bays[Math.min(nc - 1, Math.floor((s / len) * nc))]!;
          bay.stakes.push([s - bay.s0, len / nk / 2, 0.1 + h + gy(s) - bay.line(s)]);
          m.push().translate(s, gy(s) + 0.1, 0.035).rotate(0, 0, (rnd(seed * 5 + s * 4.1) - 0.5) * (0.06 + dk * 0.5));
          m.box(0, h / 2, 0, 0.1, h, 0.025, shade(BLEACHED, 0.72 + 0.34 * rnd(seed * 2 + s * 6.7)), 0);
          m.pop();
        }
      },
      y0,
    );
    // solid while it still stands
    // (and nobody goes over it with the stick held: it stands a stride inside the rim, and from its top he cleared the rocks)
    bays.forEach(({ a, b, stakes }, k) => {
      const s = ((k + 0.5) / nc) * len;
      if (decay(s) > 0.55) return;
      d.solid(ax, az, yaw, y0, s, gy(s) + 0.55, 0, len / nc / 2, 0.6, 0.07, { a, b, rails: [], stakes });
      d.guard(a, b);
    });
    run += len;
  }
}

function buildArch(d: Dresser): void {
  const AX = 125;
  const AZ = 198.4;
  const HALF = 2.25; // posts at x 122.75 and 127.25
  const g = d.ground;
  d.place(AX, AZ, Math.PI, (m, gy) => {
    // local +x is world west, +z is north: the name reads from the pass
    const H = 6.5;
    for (const sx of [-1, 1]) {
      const px = sx * HALF;
      const fy = g.heightAt(AX - px, AZ) - gy;
      m.box(px, (H + fy - 0.8) / 2, 0, 0.36, H - fy + 0.8, 0.36, shade(DARKWOOD, sx > 0 ? 1.05 : 0.92), 0);
      m.taper(px, H + 0.12, 0, 0.5, 0.24, 0.5, 0.3, 0.3, shade(DARKWOOD, 1.2), 0);
      // a stone collar the post was set in, and a strut out to a deadman
      m.taper(px, fy + 0.22, 0, 1.0, 0.6, 1.0, 0.66, 0.66, shade(STONE_D, 0.95), 0);
      m.rod([px + sx * 1.5, fy - 0.2, 0], [px + sx * 0.12, 3.4, 0], 0.09, 0.08, 5, shade(DARKWOOD, 0.9), 0);
      mbox(m, px + sx * 1.5, fy + 0.1, 0, 0.5, 0.4, 0.5, STONE_D);
      // knee brace under the beam
      m.rod([px - sx * 0.1, 3.7, 0], [px - sx * 1.25, 4.82, 0], 0.075, 0.075, 4, DARKWOOD, 0);
      // iron straps
      m.box(px, 4.95, 0, 0.42, 0.1, 0.42, IRON, 0.4);
      m.box(px, 6.12, 0, 0.42, 0.08, 0.42, IRON, 0.4);
    }
    // the beam the name stands on and the rail that holds its head
    m.box(0, 4.95, 0, 6.5, 0.3, 0.3, shade(DARKWOOD, 1.1), 0);
    m.box(0, 6.14, 0, 6.1, 0.16, 0.18, DARKWOOD, 0);
    m.box(-3.25, 4.95, 0, 0.06, 0.4, 0.4, IRON, 0.4);
    m.box(3.25, 4.95, 0, 0.06, 0.4, 0.4, IRON, 0.4);
    // the name stands proud of a board of bleached plank, cut twice so it reads coming and going
    for (let k = 0; k < 5; k++) m.box((rnd(k * 3.3) - 0.5) * 0.12, 5.2 + k * 0.19, 0, 5.7 + rnd(k * 1.9) * 0.3, 0.18, 0.05, shade(BLEACHED, 0.72 + 0.22 * rnd(k * 7.1)), 0);
    for (const sx of [-2.2, 0, 2.2]) m.box(sx, 5.58, 0, 0.1, 0.96, 0.07, shade(DARKWOOD, 1.15), 0);
    for (const turn of [0, Math.PI]) {
      m.push().rotate(0, turn, 0).translate(0, 0, 0.075);
      ironLetters(m, 'BOOT HILL', 0, 5.11, 0.95, 0.5, 0.13, 0.105, IRON);
      m.pop();
    }
    // a steer skull under the name
    m.push().translate(0, 4.5, 0.19).rotate(-0.25, 0, 0);
    m.taper(0, 0, 0, 0.26, 0.5, 0.2, 0.5, 0.7, BONE, 0.1);
    m.box(0.08, 0.1, 0.1, 0.06, 0.07, 0.03, 0x1c1410, 0);
    m.box(-0.08, 0.1, 0.1, 0.06, 0.07, 0.03, 0x1c1410, 0);
    for (const sx of [-1, 1]) {
      m.rod([sx * 0.12, 0.2, 0], [sx * 0.52, 0.3, 0.02], 0.045, 0.028, 4, BONE, 0.1);
      m.rod([sx * 0.52, 0.3, 0.02], [sx * 0.72, 0.56, 0.04], 0.028, 0.006, 4, shade(BONE, 0.9), 0.1);
    }
    m.pop();
    // the lantern on its chain, lit for late funerals
    m.rod([-1.55, 4.8, 0], [-1.55, 4.1, 0], 0.012, 0.012, 3, IRON, 0.4);
    lanternBody(m, -1.55, 3.7, 0, true, 0, 1.2);
    d.lamps.push({ pos: m.xf(-1.55, 3.7, 0.3), color: 0xffa040, radius: 13, flicker: 0.12 });
    // a length of hemp somebody left on the other side
    m.rod([1.7, 4.8, 0.05], [1.74, 3.5, 0.05], 0.018, 0.018, 3, 0x9a8760, 0);
    m.box(1.74, 3.38, 0.05, 0.16, 0.24, 0.03, 0x9a8760, 0);
    // the congregation
    crow(m, 2.5, 6.22, 0, 2.3);
    crow(m, 1.2, 6.22, 0, -0.5);
    crow(m, -HALF, H + 0.24, 0, 0.9);
    // rules of the house, nailed to the west post
    m.box(HALF, 1.75, 0.2, 0.62, 0.5, 0.03, shade(BLEACHED, 0.9), 0);
    m.box(HALF, 1.83, 0.22, 0.44, 0.04, 0.01, shade(DARKWOOD, 0.8), 0);
    m.box(HALF, 1.73, 0.22, 0.38, 0.04, 0.01, shade(DARKWOOD, 0.8), 0);
    m.box(HALF, 1.63, 0.22, 0.42, 0.04, 0.01, shade(DARKWOOD, 0.8), 0);
  });
  for (const sx of [-1, 1]) {
    const px = AX + sx * HALF;
    d.post(px, g.heightAt(px, AZ) - 0.3, AZ, 0.34, 6.6);
  }
  // the fence: east along the rim until it gives up
  picketFence(d, [[127.55, 198.4], [129.5, 198.5], [130.3, 199.5], [133.2, 200.7], [136.4, 201.9], [139.6, 202.3]], 3);
}

// ================================================================ the undertaker's

/** The hearse: four wheels, a glass house, black plumes. Local +z is the way it would roll. */
function hearse(m: MeshBuilder): void {
  const wheel = (wx: number, wz: number, r: number): void => {
    m.push().translate(wx, r, wz).rotate(0, 0, Math.PI / 2);
    m.cyl(0, -0.045, 0.045, 0, r, r, 10, BLACK, 0.2);
    m.cyl(0, -0.1, 0.1, 0, 0.11, 0.11, 6, BRASS, 0.7);
    m.pop();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      const ox = wx + 0.06 * Math.sign(wx);
      m.rod([ox, r + Math.cos(a) * r * 0.9, wz + Math.sin(a) * r * 0.9], [ox, r - Math.cos(a) * r * 0.9, wz - Math.sin(a) * r * 0.9], 0.028, 0.028, 3, 0x8c2f24, 0);
    }
  };
  wheel(-0.86, 1.25, 0.5);
  wheel(0.86, 1.25, 0.5);
  wheel(-0.86, -1.2, 0.66);
  wheel(0.86, -1.2, 0.66);
  // bed and springs
  m.box(0, 1.02, -0.1, 1.46, 0.14, 3.5, BLACK, 0.3);
  m.box(0, 0.88, -0.1, 1.2, 0.14, 3.0, shade(BLACK, 0.8), 0.2);
  // the glass house: corner posts, a coffin inside, a valance of black crepe
  const Z0 = -1.78;
  const Z1 = 0.72;
  for (const sx of [-1, 1]) {
    for (const z of [Z0, (Z0 + Z1) / 2, Z1]) m.box(sx * 0.66, 1.8, z, 0.09, 1.42, 0.09, BLACK, 0.35);
    m.box(sx * 0.66, 2.34, (Z0 + Z1) / 2, 0.03, 0.26, Z1 - Z0, 0x2a2228, 0.1);
    for (let i = 0; i < 5; i++) m.box(sx * 0.665, 2.16, Z0 + 0.25 + i * 0.5, 0.03, 0.14, 0.34, 0x2a2228, 0.1);
    m.box(sx * 0.66, 1.16, (Z0 + Z1) / 2, 0.06, 0.16, Z1 - Z0, BLACK, 0.35);
    m.box(sx * 0.69, 1.16, (Z0 + Z1) / 2, 0.02, 0.05, Z1 - Z0 - 0.2, BRASS, 0.7);
  }
  m.box(0, 1.8, Z1, 1.3, 1.42, 0.06, shade(BLACK, 1.2), 0.3);
  m.box(0, 2.3, Z0, 1.3, 0.34, 0.05, 0x2a2228, 0.1);
  m.push().translate(0, 1.2, Z0 + 0.2).rotate(Math.PI / 2, 0, 0);
  coffin(m, 2.0, 0x5a3a26);
  m.pop();
  // roof: a cornice, a raised deck, urns at the corners and plumes
  m.box(0, 2.55, (Z0 + Z1) / 2, 1.62, 0.1, Z1 - Z0 + 0.3, BLACK, 0.35);
  m.taper(0, 2.7, (Z0 + Z1) / 2, 1.3, 0.2, Z1 - Z0 - 0.1, 0.8, 0.9, shade(BLACK, 1.15), 0.3);
  m.box(0, 2.6, (Z0 + Z1) / 2, 1.66, 0.03, Z1 - Z0 + 0.34, BRASS, 0.7);
  for (const sx of [-1, 1]) {
    for (const z of [Z0, Z1]) {
      m.cyl(sx * 0.68, 2.6, 2.78, z, 0.07, 0.04, 5, BRASS, 0.7);
      m.blob(sx * 0.68, 3.02, z, 0.11, 0.26, 0.11, 5, 3, 0x17141a, 0.1);
    }
  }
  // the box seat, footboard and lamps
  m.box(0, 1.72, 1.32, 1.3, 0.1, 0.5, BLACK, 0.3);
  m.box(0, 1.4, 1.1, 1.3, 0.6, 0.08, BLACK, 0.3);
  m.box(0, 2.0, 1.1, 1.3, 0.5, 0.06, shade(BLACK, 1.2), 0.3);
  m.push().translate(0, 1.2, 1.78).rotate(-0.5, 0, 0);
  m.box(0, 0, 0, 1.2, 0.06, 0.5, BLACK, 0.3);
  m.pop();
  for (const sx of [-1, 1]) {
    m.box(sx * 0.76, 1.95, 0.95, 0.14, 0.24, 0.14, 0x3c3a30, 0.7);
    m.box(sx * 0.76, 2.1, 0.95, 0.18, 0.05, 0.18, BRASS, 0.7);
  }
  // the pole, down on the ground since the horses were sold
  m.rod([0, 0.82, 1.6], [0, 0.12, 4.1], 0.05, 0.04, 4, BLACK, 0.2);
  m.box(0, 0.16, 3.7, 1.3, 0.06, 0.07, BLACK, 0.2);
}

function buildUndertaker(d: Dresser): void {
  const UX = 159;
  const UZ = 238;
  const YAW = -Math.PI / 2; // faces west, into the yard
  const W = 6.4;
  const D = 5.4;
  building(d, UX, UZ, YAW, {
    w: W,
    d: D,
    h: 3.4,
    wall: 0x6f665a,
    trim: 0x26211f,
    roof: 0x3d3430,
    front: 1.5,
    frontStyle: 'stepped',
    porch: 'roof',
    door: 'single',
    windows: 2,
    lit: 1,
    sign: 'Undertaker',
    signSub: 'Coffins · Headboards · Digging',
    signBg: '#1b1817',
    deck: 1.7,
    chimney: true,
    seed: 77,
  });
  const gy = d.ground.heightAt(UX, UZ);
  const lie = d.lie(UX, UZ, YAW, gy);
  // (the ground falls away south of the shack: the hearse stood a hand's breadth in the air on the shack's own level)
  const [fore, aft] = [lie(W / 2 + 2.9, -1.25, 0.86, 0.1), lie(W / 2 + 2.9, -3.7, 0.86, 0.1)];
  const hearseLean = -Math.atan2(fore - aft, 2.45);
  const hearseY = (fore + aft) / 2;
  // local frame of the shack: +z west (out of the door), +x south
  d.place(
    UX,
    UZ,
    YAW,
    (m) => {
      // ---- the coffin shop: a lean-to on the north wall, open to the yard
      const X0 = -W / 2 - 0.02; // the shack's north wall
      const X1 = X0 - 2.9;
      const Z0 = -0.5;
      const Z1 = -D + 0.3;
      for (const z of [Z0, (Z0 + Z1) / 2, Z1]) {
        m.box(X1 + 0.1, 1.1, z, 0.15, 2.6, 0.15, DARKWOOD, 0);
        m.rod([X1 + 0.1, 1.75, z], [X1 + 0.75, 2.4, z], 0.04, 0.04, 4, DARKWOOD, 0);
      }
      m.box(X1 + 0.1, 2.36, (Z0 + Z1) / 2, 0.16, 0.16, Z0 - Z1 + 0.5, shade(DARKWOOD, 1.15), 0);
      // roof boards, one missing
      const nb = 12;
      for (let i = 0; i < nb; i++) {
        if (i === 7) continue;
        const z = Z1 - 0.25 + ((i + 0.5) / nb) * (Z0 - Z1 + 0.5);
        const c = shade(0x4a403a, 0.8 + 0.35 * rnd(i * 3.3));
        m.poly([[X0, 3.05, z - 0.19], [X0, 3.05, z + 0.19], [X1 - 0.3, 2.42, z + 0.19], [X1 - 0.3, 2.42, z - 0.19]], c, 0, 0, true);
      }
      // back wall (east) boarded, so the wind stays off the shavings
      m.push().translate(0, 0, Z1);
      planks(m, X1 + 0.1, X0, 0, 2.5, 0, 0x6f665a, 5, 0.26, 0.35);
      m.pop();
      // coffins stood against the shack wall: two for grown men, one small
      const stand = (x: number, z: number, len: number, col: Col, open: boolean, lean: number, turn: number): void => {
        m.push().translate(x, 0.02, z).rotate(0, -Math.PI / 2 + turn, 0).rotate(-lean, 0, 0);
        coffin(m, len, col, open);
        m.pop();
      };
      stand(X0 - 0.2, -1.2, 2.0, 0x8a6642, false, 0.1, 0.05);
      stand(X0 - 0.2, -2.05, 1.92, 0x6b4a30, true, 0.08, -0.06);
      stand(X0 - 0.17, -2.85, 1.2, 0xa98860, false, 0.12, 0.1);
      stand(X0 - 0.22, -3.7, 2.05, 0x4f3826, false, 0.09, 0);
      // a lid leant by the door post, and one on the trestles half planed
      m.push().translate(X0 - 0.12, 0.02, -0.75).rotate(0, -Math.PI / 2, 0).rotate(-0.2, 0, 0.05);
      m.taper(0, 0.74, 0, 0.35, 1.48, 0.03, 1.72, 1, 0x8a6642, 0);
      m.taper(0, 1.74, 0, 0.6, 0.52, 0.03, 0.6, 1, 0x8a6642, 0);
      m.pop();
      for (const z of [-1.7, -3.3]) {
        tbox(m, X1 + 0.95, 0.72, z, 1.2, 0.08, 0.1, WOOD.raw);
        for (const sx of [-1, 1]) {
          m.rod([X1 + 0.95 + sx * 0.5, 0.72, z], [X1 + 0.95 + sx * 0.62, 0, z - 0.25], 0.035, 0.035, 4, WOOD.raw, 0);
          m.rod([X1 + 0.95 + sx * 0.5, 0.72, z], [X1 + 0.95 + sx * 0.62, 0, z + 0.25], 0.035, 0.035, 4, WOOD.raw, 0);
        }
      }
      m.push().translate(X1 + 0.95, 0.76 + 0.19, -3.5).rotate(Math.PI / 2, 0, 0).rotate(0, 0, 0);
      coffin(m, 2.0, 0xb89868, true);
      m.pop();
      m.box(X1 + 0.6, 1.17, -2.2, 0.5, 0.04, 0.1, 0x6a6660, 0.5); // the plane
      m.box(X1 + 1.3, 1.15, -2.9, 0.05, 0.02, 0.7, 0x6a6660, 0.5); // the saw
      // pine boards against the back wall, shavings, a keg of nails
      for (let i = 0; i < 6; i++) {
        m.push().translate(X1 + 0.5 + i * 0.07, 0, Z1 + 0.22 + i * 0.045).rotate(-0.12, 0, 0);
        m.box(0, 1.2 - i * 0.04, 0, 0.3, 2.4 - i * 0.08, 0.035, shade(0xc9a878, 0.8 + 0.3 * rnd(i * 2.2)), 0);
        m.pop();
      }
      heap(m, X1 + 1.0, 0, -2.5, 0.8, 0.14, 1.3, 0xd8bd8a, 3);
      barrel(m, X1 + 0.5, -0.9, 0, WOOD.dark);
      // headboards and crosses made up ahead, by the porch
      for (let i = 0; i < 4; i++) {
        m.push().translate(W / 2 + 0.35 + i * 0.12, lie(W / 2 + 0.35 + i * 0.12, -0.8 - i * 0.5, 0.2) - 0.02, -0.8 - i * 0.5).rotate(0, Math.PI / 2, 0).rotate(-0.22, 0, 0);
        if (i % 2) roundTop(m, 0.56, 1.05, 0.05, shade(BLEACHED, 0.9 + 0.1 * i));
        else cross(m, 1.4, 0.76, 0.12, shade(BLEACHED, 0.85 + 0.1 * i));
        m.pop();
      }
      // on the porch: a bench with a measuring stick, a crate of lamp oil
      crate(m, -W / 2 + 0.5, 1.0, 0.34, 0.6, 0.3, WOOD.dark);
      tbox(m, W / 2 - 1.1, 0.34 + 0.45, 0.5, 1.5, 0.07, 0.4, WOOD.raw);
      for (const sx of [-0.6, 0.6]) tbox(m, W / 2 - 1.1 + sx, 0.34 + 0.22, 0.5, 0.07, 0.45, 0.36, WOOD.dark);
      m.rod([W / 2 - 1.75, 0.34 + 0.5, 0.42], [W / 2 - 0.45, 0.34 + 0.5, 0.56], 0.015, 0.015, 3, 0xd8c890, 0);
      // ---- the hearse, drawn up along the south wall with its pole to the yard
      m.push().translate(W / 2 + 2.9, hearseY, -2.5).rotate(hearseLean, 0.06, 0);
      hearse(m);
      m.pop();
    },
    gy,
  );
  // coffins along the wall, the trestles, the lean-to posts, the hearse
  d.solid(UX, UZ, YAW, gy, -W / 2 - 0.3, 1.0, -2.45, 0.32, 1.0, 1.75);
  d.solid(UX, UZ, YAW, gy, -W / 2 - 1.95, 0.5, -2.5, 0.65, 0.5, 1.1);
  d.solid(UX, UZ, YAW, gy, -W / 2 - 1.5, 1.2, -D + 0.3, 1.45, 1.2, 0.08);
  d.solid(UX, UZ, YAW, gy, W / 2 + 2.9, 1.4 + hearseY, -2.6, 0.9, 1.4, 1.95);
}

function buildToolShed(d: Dresser): void {
  // front (open) at x 161.6 facing west toward the chest; the cliff is a few strides north
  const SX = 161.6;
  const SZ = 219.9;
  const YAW = -Math.PI / 2;
  const W = 2.8;
  const D = 2.0;
  const gy = d.ground.heightAt(SX + 1, SZ);
  const lie = d.lie(SX, SZ, YAW, gy);
  d.place(
    SX,
    SZ,
    YAW,
    (m) => {
      const H0 = 2.35; // at the open front
      const H1 = 1.85; // at the back
      for (const sx of [-1, 1]) {
        m.box((sx * W) / 2, H0 / 2 - 0.2, 0, 0.13, H0 + 0.4, 0.13, DARKWOOD, 0);
        m.box((sx * W) / 2, H1 / 2 - 0.2, -D, 0.13, H1 + 0.4, 0.13, DARKWOOD, 0);
        // side walls
        m.push().translate((sx * W) / 2, 0, -D / 2).rotate(0, Math.PI / 2, 0);
        planks(m, -D / 2, D / 2, 0.05, H1 - 0.05, 0, GREYWOOD, 20 + sx, 0.25, 0.25);
        m.pop();
      }
      m.push().translate(0, 0, -D);
      planks(m, -W / 2, W / 2, 0.05, H1, 0, GREYWOOD, 31, 0.25, 0.12);
      m.pop();
      m.box(0, H0 + 0.02, 0, W + 0.3, 0.1, 0.12, DARKWOOD, 0);
      // tin roof, three sheets, one curling
      for (let i = 0; i < 3; i++) {
        const x0 = -W / 2 - 0.2 + (i * (W + 0.4)) / 3;
        const x1 = x0 + (W + 0.4) / 3 - 0.03;
        const lift = i === 2 ? 0.16 : 0;
        m.poly([[x0, H0 + 0.1, 0.3], [x1, H0 + 0.1 + lift, 0.3], [x1, H1 + 0.06, -D - 0.2], [x0, H1 + 0.06, -D - 0.2]], shade(0x7f8388, 0.75 + 0.2 * i), 0.5, 0, true);
      }
      // inside: shovels, a pick, a coil of rope, a lime bucket
      shovel(m, -0.9, 0.02, -D + 0.2, 0.2, -0.2);
      shovel(m, -0.55, 0.02, -D + 0.22, -0.3, -0.24);
      shovel(m, -0.2, 0.02, -D + 0.2, 0.1, -0.18);
      pick(m, 0.4, 0.02, -D + 0.3, 0.4, -0.3);
      m.cyl(0.95, 1.3, 1.36, -D + 0.1, 0.24, 0.24, 8, 0x9a8760, 0);
      m.cyl(0.95, 1.36, 1.42, -D + 0.12, 0.2, 0.2, 8, 0x8a7750, 0);
      m.cyl(0.9, 0, 0.32, -0.6, 0.17, 0.2, 7, 0x6a6660, 0.4);
      m.cyl(0.9, 0.3, 0.33, -0.6, 0.17, 0.17, 7, 0xe8e2d2, 0);
      // rough crosses stacked for the paupers
      for (let i = 0; i < 3; i++) {
        m.push().translate(-0.4 + i * 0.3, 0.06 + i * 0.07, -0.8).rotate(Math.PI / 2 - 0.04, 0.3 * i - 0.2, 0);
        cross(m, 1.3, 0.7, 0.1, shade(BLEACHED, 0.8 + 0.1 * i));
        m.pop();
      }
      // the barrow outside, tipped on its nose, and a lantern on the corner post
      m.push().translate(W / 2 + 0.9, lie(W / 2 + 0.9, 0.9, 0.7), 0.9).rotate(0, -0.6, 0);
      m.taper(0, 0.5, 0, 0.7, 0.3, 1.0, 1.3, 1.15, WOOD.raw, 0);
      m.push().translate(0, 0.26, 0.62).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.04, 0.04, 0, 0.26, 0.26, 8, DARKWOOD, 0);
      m.pop();
      for (const sx of [-1, 1]) {
        m.rod([sx * 0.3, 0.4, 0.4], [sx * 0.42, 0.52, -1.3], 0.03, 0.03, 4, WOOD.raw, 0);
        m.rod([sx * 0.34, 0.4, -0.45], [sx * 0.34, 0, -0.5], 0.03, 0.03, 4, WOOD.raw, 0);
      }
      m.pop();
      lantern(d, m, -W / 2, H0 + 0.25, 0.0, false);
    },
    gy,
  );
  d.solid(SX, SZ, YAW, gy, 0, 1.0, -D, W / 2, 1.0, 0.08);
  d.solid(SX, SZ, YAW, gy, -W / 2, 1.0, -D / 2, 0.08, 1.0, D / 2);
  d.solid(SX, SZ, YAW, gy, W / 2, 1.0, -D / 2, 0.08, 1.0, D / 2);
}

function buildBellPost(d: Dresser): void {
  const x = 151.5;
  const z = 227.5;
  d.place(x, z, 0.5, (m) => {
    // a cairn round the foot
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283;
      m.push().translate(Math.cos(a) * 0.36, 0.1, Math.sin(a) * 0.36).rotate(0, a, 0.2);
      mbox(m, 0, 0, 0, 0.36, 0.28, 0.3, shade(STONE_D, 0.8 + 0.3 * rnd(i * 2.1)));
      m.pop();
    }
    m.box(0, 2.0, 0, 0.22, 4.6, 0.22, DARKWOOD, 0);
    m.box(0.42, 3.75, 0, 1.1, 0.16, 0.16, DARKWOOD, 0);
    m.rod([0.08, 3.0, 0], [0.8, 3.7, 0], 0.05, 0.05, 4, DARKWOOD, 0);
    // a little roof over the bell
    for (const sz of [-1, 1]) {
      m.push().translate(0.5, 4.12, sz * 0.2).rotate(sz * 0.7, 0, 0);
      m.box(0, 0, 0, 1.3, 0.04, 0.56, shade(0x4a403a, sz > 0 ? 1 : 0.8), 0);
      m.pop();
    }
    // the passing bell and its rope
    m.cyl(0.7, 3.3, 3.62, 0, 0.24, 0.11, 8, 0x9a7a3a, 0.7);
    m.cyl(0.7, 3.24, 3.3, 0, 0.27, 0.24, 8, 0xb08a40, 0.7);
    m.box(0.7, 3.66, 0, 0.05, 0.1, 0.05, IRON, 0.4);
    m.rod([0.7, 3.3, 0], [0.62, 1.3, 0.05], 0.014, 0.014, 3, 0x9a8760, 0);
    m.box(0.62, 1.22, 0.05, 0.05, 0.16, 0.05, 0x9a8760, 0);
    crow(m, -0.02, 4.3, 0, 2.2);
  });
  d.post(x, d.ground.heightAt(x, z), z, 0.22, 4);
}

// ================================================================ the chapel ruin and the ossuary

function buildChapel(d: Dresser): void {
  const g = d.ground;
  const FX = 140.8; // the open front
  const CZc = 229.8;
  const gy = g.heightAt(FX, CZc);
  const WX = 138.3; // the back wall
  // the back wall: a mission gable, stepped, a head taller than the walls it has outlived
  wallBetween(d, WX, 232.35, WX, 227.25, (s) => {
    const a = Math.abs(s - 2.55);
    return gy + (a < 0.8 ? 6.4 : a < 1.6 ? 5.4 : 4.3);
  }, 0.62, ADOBE, 41, 0.85, 0.46);
  // side walls falling away toward the yard
  wallBetween(d, WX + 0.2, 232.05, FX + 0.15, 232.05, (s) => gy + Math.max(0.5, 3.5 - s * 1.1 + 0.5 * (rnd(Math.floor(s * 1.4) + 3) - 0.5)), 0.52, ADOBE, 43, 0.8, 0.46);
  wallBetween(d, WX + 0.2, 227.55, FX + 0.25, 227.55, (s) => gy + Math.max(0.9, 3.9 - s * 0.85 + 0.5 * (rnd(Math.floor(s * 1.4) + 9) - 0.5)), 0.52, ADOBE, 47, 0.8, 0.46);
  // the ossuary: a thick wall of niches run north off the chapel's corner
  wallBetween(d, 140.2, 227.3, 140.2, 224.4, () => gy + 2.72, 0.8, shade(ADOBE, 0.94), 53, 0.9, 0.46);

  d.place(
    FX,
    CZc,
    Math.PI / 2,
    (m) => {
      // local +z east (out into the yard), +x north
      const BZ = WX - FX + 0.33; // the back wall's face
      // paving, worn and heaved
      flags(m, -2.0, 2.0, BZ + 0.02, 0.45, 0.05, STONE_D, 7, 1.0);
      // plaster still clinging to the gable, and the shadow where the cross hung
      plaster(m, [[-1.9, 0.5], [0.4, 0.3], [0.9, 2.2], [-0.2, 3.4], [-1.7, 2.9]], BZ + 0.045, PLASTER, ADOBE, 3);
      plaster(m, [[0.5, 3.7], [1.9, 3.3], [1.8, 4.2], [0.7, 5.2], [0.1, 4.6]], BZ + 0.045, shade(PLASTER, 0.92), ADOBE, 5);
      // a round window, blind
      m.push().translate(-0.05, 5.55, BZ + 0.05).rotate(Math.PI / 2, 0, 0);
      m.cyl(0, 0, 0.06, 0, 0.4, 0.4, 8, shade(ADOBE, 0.7), 0);
      m.cyl(0, 0.05, 0.08, 0, 0.3, 0.3, 8, DARK, 0);
      m.pop();
      // the crucifix, hung crooked
      m.push().translate(-0.05, 2.5, BZ + 0.12).rotate(0, 0, 0.07);
      m.box(0, 0.5, 0, 0.16, 2.0, 0.08, DARKWOOD, 0);
      m.box(0, 0.95, 0.01, 1.1, 0.15, 0.08, shade(DARKWOOD, 1.15), 0);
      m.pop();
      // a wooden cross on the gable, and what is left of two roof beams
      m.push().translate(-0.05, 6.4, BZ - 0.3).rotate(0.05, 0, -0.12);
      m.box(0, 0.6, 0, 0.14, 1.5, 0.12, DARKWOOD, 0);
      m.box(0, 0.9, 0, 0.8, 0.13, 0.12, DARKWOOD, 0);
      m.pop();
      crow(m, 0.86, 5.42, BZ - 0.3, 1.2);
      m.rod([2.2, 2.6, -1.0], [-1.6, 0.1, -0.2], 0.11, 0.1, 5, shade(DARKWOOD, 0.6), 0);
      // ---- the altar: a stone block, and the slab on it that has been lifted before
      const AX = -0.6; // z 230.4, behind the key
      const AZ = -0.78;
      mbox(m, AX, 0.45, AZ, 1.7, 0.9, 0.66, STONE);
      mbox(m, AX, 0.1, AZ, 1.86, 0.2, 0.8, STONE_D);
      mbox(m, AX, 0.5, AZ + 0.335, 0.5, 0.5, 0.02, shade(STONE, 0.75));
      mbox(m, AX, 0.5, AZ + 0.35, 0.08, 0.36, 0.02, shade(STONE, 1.1));
      mbox(m, AX, 0.56, AZ + 0.35, 0.26, 0.08, 0.02, shade(STONE, 1.1));
      m.push().translate(AX + 0.05, 0.9, AZ + 0.04).rotate(0, 0.13, 0.02);
      mbox(m, 0, 0.07, 0, 1.96, 0.14, 0.86, shade(MARBLE, 0.95), 0.15);
      m.pop();
      // the frayed altar cloth, candles, a tin cross
      m.box(AX - 0.3, 0.74, AZ + 0.44, 0.7, 0.56, 0.02, 0x7a2a26, 0);
      m.box(AX - 0.3, 1.05, AZ + 0.2, 0.7, 0.02, 0.5, 0x7a2a26, 0);
      candles(m, AX + 0.5, 1.04, AZ, 5, 3, 0.3, 0.2);
      candles(m, AX - 0.7, 1.04, AZ - 0.1, 3, 8, 0.14, 0.14);
      m.box(AX - 0.1, 1.27, AZ - 0.2, 0.05, 0.46, 0.04, 0x9aa0a4, 0.7);
      m.box(AX - 0.1, 1.36, AZ - 0.2, 0.24, 0.05, 0.04, 0x9aa0a4, 0.7);
      d.lamps.push({ pos: m.xf(AX + 0.5, 1.5, AZ + 0.3), color: 0xffa040, radius: 9, flicker: 0.2 });
      // a pew on its side, a hymn board, wax on the floor
      m.push().translate(1.45, 0.24, -0.9).rotate(0, 1.45, 1.35);
      tbox(m, 0, 0, 0, 1.6, 0.07, 0.42, WOOD.raw);
      tbox(m, 0, 0.38, -0.2, 1.6, 0.4, 0.06, WOOD.raw);
      m.box(-0.75, 0.1, 0, 0.07, 0.8, 0.42, DARKWOOD, 0);
      m.box(0.75, 0.1, 0, 0.07, 0.8, 0.42, DARKWOOD, 0);
      m.pop();
      candles(m, -1.75, 0.06, BZ + 0.3, 4, 21, 0.2, 0.2);
      skull(m, -1.75, 0.06, BZ + 0.62, 0.5);

      // ---- the ossuary face: six niches, a tile coping, a shelf of candles
      const OX0 = 2.55; // local x of its south end (z 227.25)
      const OX1 = 5.4;
      const OF = -0.2 + 0.02; // its face
      for (let i = 0; i < 9; i++) {
        const x = OX0 + 0.1 + (i / 8) * (OX1 - OX0 - 0.2);
        m.push().translate(x, 2.78, OF - 0.36).rotate(0, 0, 0);
        m.cyl(0, -0.02, 0.1, 0, 0.19, 0.17, 5, shade(TILE, 0.8 + 0.3 * rnd(i * 1.7)), 0);
        m.pop();
        m.box(x, 2.74, OF - 0.36, 0.3, 0.07, 1.0, shade(TILE, 0.75 + 0.3 * rnd(i * 3.1)), 0);
      }
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const x = OX0 + 0.5 + col * 0.9;
          const y = 0.62 + row * 1.0;
          const s = row * 3 + col;
          m.box(x, y + 0.34, OF + 0.035, 0.7, 0.68, 0.03, DARK, 0);
          mbox(m, x, y + 0.72, OF + 0.06, 0.82, 0.1, 0.1, shade(STONE, 0.9)); // lintel
          mbox(m, x, y - 0.03, OF + 0.12, 0.84, 0.07, 0.26, STONE); // sill
          for (const sx of [-1, 1]) mbox(m, x + sx * 0.38, y + 0.34, OF + 0.05, 0.07, 0.7, 0.06, shade(STONE, 0.82));
          // the tenants
          const apart = s % 2 === 0 ? 0.09 : 0.195; // (three of them are a pile: the third rests on the two)
          skull(m, x - apart, y, OF + 0.12, 0.2 * (rnd(s * 3.1) - 0.5) * 4, 1.05);
          skull(m, x + apart, y, OF + 0.1, 0.2 * (rnd(s * 4.7) - 0.5) * 4, 1.0);
          if (s % 2 === 0) skull(m, x - 0.01, y + 0.188, OF + 0.1, 0.3 * (rnd(s * 5.3) - 0.5), 0.95);
          else for (let b = 0; b < 3; b++) m.rod([x - 0.3, y + 0.24 + b * 0.05, OF + 0.1 + b * 0.02], [x + 0.3, y + 0.27 + b * 0.05, OF + 0.07], 0.022, 0.022, 4, shade(BONE, 0.9), 0.1);
        }
      }
      // an iron grille hanging off the north niches, rusted open
      m.push().translate(OX1 - 0.08, 0.55, OF + 0.1).rotate(0, 1.0, 0.05);
      for (let i = 0; i < 6; i++) m.box(-0.14 - i * 0.16, 0.95, 0, 0.025, 1.9, 0.025, RUST, 0.3);
      m.box(-0.5, 0.05, 0, 1.0, 0.04, 0.03, RUST, 0.3);
      m.box(-0.5, 1.85, 0, 1.0, 0.04, 0.03, RUST, 0.3);
      m.pop();
      // a shelf of candles and a brass dish for whatever is brought back
      mbox(m, OX0 + 1.4, 0.3, OF + 0.22, 2.3, 0.08, 0.34, STONE_D);
      mbox(m, OX0 + 0.45, 0.14, OF + 0.22, 0.2, 0.3, 0.3, STONE_D);
      mbox(m, OX0 + 2.35, 0.14, OF + 0.22, 0.2, 0.3, 0.3, STONE_D);
      candles(m, OX0 + 0.9, 0.34, OF + 0.22, 6, 33, 0.5, 0.1);
      m.cyl(OX0 + 2.0, 0.34, 0.4, OF + 0.24, 0.1, 0.17, 7, BRASS, 0.8);
      skull(m, OX0 + 2.75, 0.02, OF + 0.5, -0.6);
    },
    gy,
  );
  // the altar
  d.solid(FX, CZc, Math.PI / 2, gy, -0.6, 0.55, -0.78, 0.95, 0.55, 0.4);
}

// ================================================================ the Mission Gate

/**
 * The trail up the butte from the gate, where the scan's rails (rails-data.ts `mission-6` to `-59`) leave its outer
 * edge open: one walked off it on to a ledge under it, and from there no way leads up again. Here and not in
 * rails-hand.ts, which the bake reads.
 */
export const TRAIL_RAILS: readonly (readonly V3[])[] = [
  // the south-west corner, round the end of the balustrade
  [[67.8, 289.9, 246.2], [70.5, 289.9, 248.6], [72, 289.1, 251.2], [72.5, 288.9, 253.6], [73.8, 288.4, 255.2], [74.8, 288.5, 256.1], [76.3, 287.2, 257.1]],
  // its other end, to the first of the scan's
  [[67.3, 291.6, 232.3], [68.1, 291.5, 231.7], [69.21, 292.35, 229.21]],
  // the north-west corner
  [[69.21, 293.4, 225.71], [69.71, 294.56, 224.21]],
  [[71.21, 295.26, 221.71], [72.2, 296.7, 220.6]],
  // the north side, between two rocks
  [[96.4, 306.9, 211.2], [99.8, 307.9, 211.9]],
];
function railTrail(d: Dresser): void {
  const segs = TRAIL_RAILS.flatMap((l, i) => l.slice(1).map((b, k): RailSegment => ({ id: `trail-${i}-${k}`, place: 'mission', a: l[k]!, b, kind: 'rail', why: 'edge of the trail up Mission Butte, 15 m fall' })));
  // (solid half a metre over their tops as well, as the stair's are: at a run one gets up on a rail, and over)
  for (const { a, b } of segs) for (const up of [0, 0.5]) d.guard([a[0], a[1] + up, a[2]], [b[0], b[1] + up, b[2]]);
  // (and over the first length of the balustrade: off the end of the rail beside it one got on to its top)
  d.guard([67.5, 292, 232.2], [67.5, 292, 235]);
  dressGuards(d, segs);
}

function buildMissionGate(d: Dresser): void {
  const g = d.ground;
  const GX = 126.5; // the gate's east face
  const GZ = 238;
  const YAW = Math.PI / 2; // local +z east (down toward the yard), +x north
  const T = g.heightAt(GX + 0.1, GZ) + 0.05; // the terrace
  const HALF = 1.8; // opening z 236.2 – 239.8
  const TH = 1.1;
  const ZC = -TH / 2;
  const SPRING = 4.25;
  const CROWN = 5.05;
  const TD = 3.1; // terrace depth
  const TW = 4.0; // terrace half width

  d.place(
    GX,
    GZ,
    YAW,
    (m) => {
      m.push().translate(0, 0, ZC);
      // ---- the piers
      masonry(m, HALF, 3.7, () => -1.6, () => CROWN, TH, ADOBE, 61, 0.8, 0.47);
      masonry(m, -3.7, -HALF, () => -1.6, () => CROWN, TH, ADOBE, 67, 0.8, 0.47);
      // ---- the wall over the arch: a stepped mission gable, its north shoulder gone
      const crest = (x: number): number => {
        const a = Math.abs(x);
        let y = a < 1.05 ? 8.2 : a < 2.0 ? 7.35 : 6.5;
        if (x > 2.5) y = 6.1 - (x - 2.5) * 0.9;
        return y;
      };
      masonry(m, -3.7, 3.7, () => CROWN - 0.02, crest, TH, ADOBE, 71, 0.8, 0.47);
      // ---- the arch ring
      const R = (HALF * HALF + (CROWN - SPRING) * (CROWN - SPRING)) / (2 * (CROWN - SPRING));
      const cy = CROWN - R;
      const th0 = Math.asin(HALF / R);
      const NV = 9;
      for (let i = 0; i < NV; i++) {
        const a = -th0 + ((i + 0.5) / NV) * 2 * th0;
        m.push().translate(0, cy, 0).rotate(0, 0, -a);
        const key = i === (NV - 1) / 2;
        mbox(m, 0, R + (key ? 0.36 : 0.28), 0, (2 * th0 * (R + 0.3)) / NV + 0.01, key ? 0.72 : 0.56, TH + (key ? 0.26 : 0.14), shade(STONE, key ? 1.08 : 0.82 + 0.2 * rnd(i * 3.3)));
        m.pop();
      }
      // impost blocks the ring springs from
      for (const sx of [-1, 1]) mbox(m, sx * (HALF + 0.22), SPRING - 0.12, 0, 0.6, 0.26, TH + 0.2, shade(STONE, 0.9));
      // a string course, broken off with the shoulder
      mbox(m, -0.65, 6.5, 0, 6.3, 0.16, TH + 0.22, shade(STONE, 0.86));
      mbox(m, 0, 8.26, 0, 2.3, 0.14, TH + 0.2, shade(STONE, 0.9));
      for (const sx of [-1, 1]) mbox(m, sx * 1.55, 7.41, 0, 1.1, 0.12, TH + 0.16, shade(STONE, 0.84));
      // the bell niche, empty: the Deacon took the bell up top
      m.box(0, 7.2, TH / 2 + 0.03, 0.74, 1.0, 0.03, DARK, 0);
      mbox(m, 0, 7.74, TH / 2 + 0.05, 0.9, 0.1, 0.08, shade(STONE, 0.9));
      mbox(m, 0, 6.66, TH / 2 + 0.07, 0.96, 0.08, 0.14, shade(STONE, 0.9));
      m.rod([-0.3, 7.52, TH / 2 + 0.06], [0.3, 7.52, TH / 2 + 0.06], 0.035, 0.035, 4, DARKWOOD, 0);
      m.rod([0.05, 7.5, TH / 2 + 0.07], [0.09, 6.85, TH / 2 + 0.09], 0.012, 0.012, 3, 0x9a8760, 0);
      // the cross on top, one arm shot away
      m.push().translate(0, 8.32, 0).rotate(0, 0, -0.05);
      mbox(m, 0, 0.75, 0, 0.3, 1.5, 0.24, MARBLE);
      mbox(m, -0.36, 0.98, 0, 0.5, 0.26, 0.22, shade(MARBLE, 0.94));
      mbox(m, 0.2, 0.98, 0, 0.14, 0.22, 0.2, shade(MARBLE, 0.8));
      m.pop();
      crow(m, -1.5, 7.47, 0.1, 0.4);
      m.pop();

      // plaster hanging on in sheets
      const pf = 0.085;
      m.poly([[-3.6, 0.2, pf], [-2.0, 0.1, pf], [-1.95, 2.3, pf], [-2.6, 3.5, pf], [-3.5, 3.1, pf]], PLASTER, 0, 0);
      m.poly([[2.0, 2.4, pf], [3.5, 2.0, pf], [3.6, 4.4, pf], [2.9, 4.9, pf], [1.95, 4.0, pf]], shade(PLASTER, 0.93), 0, 0);
      m.poly([[-3.3, 5.3, pf], [-1.3, 5.6, pf], [-1.6, 6.35, pf], [-3.2, 6.3, pf]], shade(PLASTER, 0.96), 0, 0);

      // ---- the terrace and the threshold
      flags(m, -TW, TW, 0, TD, 0, shade(SANDSTONE, 1.1), 5, 1.15);
      flags(m, -HALF, HALF, -TH, 0, 0.02, STONE, 9, 0.95);

      // ---- the iron gate: one leaf hanging off its bottom hinge, the other stood against the wall
      const leaf = (): void => {
        const w = 1.76;
        const h = 3.7;
        m.box(w / 2, 0.14, 0, w, 0.07, 0.05, IRON, 0.45);
        m.box(w / 2, h * 0.52, 0, w, 0.07, 0.05, IRON, 0.45);
        m.box(w / 2, h - 0.5, 0, w, 0.07, 0.05, IRON, 0.45);
        m.box(0.04, h / 2, 0, 0.09, h, 0.07, IRON, 0.45);
        m.box(w - 0.04, h / 2 - 0.2, 0, 0.08, h - 0.4, 0.06, IRON, 0.45);
        for (let i = 1; i < 8; i++) {
          const bh = h - 0.45 + 0.42 * Math.sin((i / 8) * Math.PI);
          m.box((i / 8) * w, bh / 2 + 0.1, 0, 0.035, bh, 0.035, i % 3 === 0 ? RUST : IRON, 0.45);
        }
        m.rod([0.08, 0.2, 0.02], [w - 0.08, h * 0.5, 0.02], 0.02, 0.02, 4, RUST, 0.3);
        m.box(w * 0.75, h * 0.5, 0.04, 0.24, 0.32, 0.06, IRON, 0.45); // lock plate
      };
      m.push().translate(HALF + 0.02, 0.05, 0.06).rotate(0, -1.22, 0).rotate(0, 0, -0.13);
      leaf();
      m.pop();
      m.push().translate(-3.85, 0.02, 0.62).rotate(-0.16, 0.06, 0.03);
      leaf();
      m.pop();
      // the chain that held them, cut
      m.rod([HALF - 0.1, 1.9, 0.02], [HALF - 0.16, 0.9, 0.1], 0.02, 0.02, 3, IRON, 0.5);
      m.box(HALF - 0.17, 0.82, 0.1, 0.12, 0.16, 0.05, BRASS, 0.7);

      // ---- votive candles: a ledge on the north pier and wax down the stones
      mbox(m, 2.75, 1.05, 0.2, 1.3, 0.1, 0.34, shade(STONE, 0.9));
      mbox(m, 2.3, 0.9, 0.16, 0.12, 0.24, 0.22, STONE_D);
      mbox(m, 3.2, 0.9, 0.16, 0.12, 0.24, 0.22, STONE_D);
      m.box(2.75, 1.75, 0.07, 0.56, 0.9, 0.03, DARK, 0);
      m.box(2.75, 1.78, 0.1, 0.07, 0.56, 0.03, 0x9aa0a4, 0.7);
      m.box(2.75, 1.9, 0.1, 0.3, 0.07, 0.03, 0x9aa0a4, 0.7);
      candles(m, 2.75, 1.1, 0.2, 9, 51, 0.55, 0.11);
      candles(m, 2.6, 0.02, 0.4, 6, 57, 0.5, 0.22);
      skull(m, 3.3, 1.1, 0.2, -0.3);
      d.lamps.push({ pos: m.xf(2.75, 1.5, 0.6), color: 0xffa040, radius: 9, flicker: 0.24 });
      candles(m, -2.4, 0.02, 0.3, 4, 63, 0.3, 0.14);

      // ---- the board, and what it says (won.ts, once the Mission is won)
      m.box(-2.75, 2.05, 0.06, 1.74, 0.62, 0.05, DARKWOOD, 0);
      for (const sx of [-1, 1]) m.box(-2.75 + sx * 0.76, 2.26, 0.12, 0.04, 0.04, 0.03, IRON, 0.5);
      // the cross's lost arm, where it landed
      m.push().translate(1.1, 0.12, 2.3).rotate(0.2, 0.8, 0.1);
      mbox(m, 0, 0, 0, 0.52, 0.24, 0.22, shade(MARBLE, 0.9));
      m.pop();
    },
    T,
  );
  d.staged('mission-held', () => d.place(GX, GZ, YAW, (m) => d.sign(m, 'Turn back', -2.75, 2.05, 0.09, 1.66, 0.54, { bg: '#d9cdb0', ink: '#6a1a14', border: '#3a2a20', sub: 'The bell tolls for the Deacon now' }), T));
  // piers, the wall over the arch, the terrace, the hanging leaf
  for (const sx of [-1, 1]) d.solid(GX, GZ, YAW, T, sx * 2.75, 2.2, ZC, 0.95, 3.8, TH / 2);
  d.solid(GX, GZ, YAW, T, 0, 6.6, ZC, HALF, 1.6, TH / 2);
  d.solid(GX, GZ, YAW, T, 0, -2.5, TD / 2 - 0.1, TW, 2.5, TD / 2 + 0.1);
  d.solid(GX, GZ, YAW, T, HALF + 0.32, 1.8, 0.86, 0.06, 1.8, 0.86);

  // ---- the walls either side, crumbling off into the talus
  const wx = GX + ZC;
  wallBetween(d, wx, GZ - 3.65, wx - 0.25, GZ - 10.4, (s) => T + Math.max(0.3, (s < 1.7 ? 4.5 : s < 3.3 ? 3.3 : s < 4.8 ? 2.0 : 0.9) + 0.5 * (rnd(Math.floor(s * 1.6) + 5) - 0.5)), 0.85, ADOBE, 81, 0.85, 0.47);
  wallBetween(d, wx, GZ + 3.65, wx - 0.4, GZ + 9.4, (s) => T + Math.max(0.3, (s < 1.5 ? 3.8 : s < 3.0 ? 2.5 : s < 4.4 ? 1.3 : 0.6) + 0.5 * (rnd(Math.floor(s * 1.6) + 11) - 0.5)), 0.85, ADOBE, 83, 0.85, 0.47);
  rubble(d, GX + 0.9, GZ - 8.6, 2.4, 12, 3, ADOBE, 0.55);
  rubble(d, GX + 1.4, GZ + 8.2, 2.2, 9, 9, ADOBE, 0.5);
  rubble(d, GX + 3.6, GZ - 5.6, 1.6, 6, 13, ADOBE, 0.45);

  // ---- the terrace's retaining walls, with a kerb except where the stair leaves
  const EX = GX + TD + 0.25;
  wallBetween(d, EX, GZ - TW - 0.25, EX, GZ + TW + 0.25, (s) => T + (Math.abs(s - TW - 0.25) < 1.45 ? -0.25 : 0.55), 0.5, SANDSTONE, 91, 1.2, 0.55, true, -1);
  wallBetween(d, GX - 0.3, GZ - TW, EX + 0.25, GZ - TW, () => T + 0.55, 0.5, SANDSTONE, 93, 1.2, 0.55, true, -1);
  wallBetween(d, GX - 0.3, GZ + TW, EX + 0.25, GZ + TW, () => T + 0.55, 0.5, SANDSTONE, 95, 1.2, 0.55, true, 1);

  // ---- the stair: down east to a landing, then south along the foot of the butte to the yard
  const RUN = 0.3;
  const LY = 260; // the landing
  const n1 = Math.round((T - LY) / 0.25);
  const rise1 = (T - LY) / n1;
  const SX0 = GX + TD; // where the upper flight leaves the terrace
  const W1 = 2.8;
  stoneFlight(d, SX0, GZ, YAW, T, n1, rise1, RUN, W1, 3);
  const LX0 = SX0 + n1 * RUN;
  const LX1 = LX0 + 3.0;
  const LZ0 = GZ - 1.5;
  const LZ1 = GZ + 1.5;
  d.place((LX0 + LX1) / 2, GZ, 0, (m) => flags(m, -1.5, 1.5, -1.5, 1.5, 0, shade(SANDSTONE, 1.1), 17, 1.0), LY);
  d.solid((LX0 + LX1) / 2, GZ, 0, LY, 0, -2.5, 0, 1.5, 2.5, 1.5);
  const up = (x: number): number => (x <= SX0 ? T : x >= LX0 ? LY : T - Math.ceil((x - SX0) / RUN - 0.001) * rise1);
  // north cheek of the upper flight and the landing; south cheek as far as the lower flight
  wallBetween(d, EX, LZ0 - 0.22, LX1 + 0.45, LZ0 - 0.22, (s) => up(EX + s) + (EX + s > LX0 - 0.2 ? 0.95 : 0.5), 0.45, SANDSTONE, 101, 1.2, 0.55, true, -1);
  wallBetween(d, EX, LZ1 + 0.22, LX0 + 0.2, LZ1 + 0.22, (s) => up(EX + s) + 0.5, 0.45, SANDSTONE, 103, 1.2, 0.55, true, 1);
  // the landing's east face, a rampart over the yard
  wallBetween(d, LX1 + 0.22, LZ0 - 0.45, LX1 + 0.22, LZ1 + 0.1, () => LY + 0.95, 0.45, SANDSTONE, 105, 1.2, 0.55, true, -1);
  // lower flight
  const FXc = (LX0 + LX1) / 2;
  const W2 = 2.6;
  let n2 = 0;
  for (; n2 < 60; n2++) if (LY - (n2 + 1) * 0.25 <= g.heightAt(FXc, LZ1 + (n2 + 0.5) * RUN) + 0.05) break;
  n2 = Math.max(1, n2);
  stoneFlight(d, FXc, LZ1, 0, LY, n2, 0.25, RUN, W2, 7);
  const down = (s: number): number => LY - Math.max(0, Math.ceil(s / RUN - 0.001)) * 0.25;
  const L2 = n2 * RUN;
  wallBetween(d, LX1 + 0.22, LZ1, LX1 + 0.22, LZ1 + L2 + 0.4, (s) => down(s) + 0.5, 0.45, SANDSTONE, 107, 1.2, 0.55, true, -1);
  wallBetween(d, LX0 - 0.02, LZ1 + 0.3, LX0 - 0.02, LZ1 + L2 + 0.4, (s) => down(s + 0.3) + 0.5, 0.45, SANDSTONE, 109, 1.2, 0.55, true, 1);
  // The scan railed the north cheek and the rampart as far as z 242 (rails-data.ts, mission-104 to -107). The other sides
  // had half a metre of stone and up to nine metres of rock under it: one ran straight off them. The same rail goes on.
  {
    const [zs, xe, xw] = [LZ1 + 0.22, LX1 + 0.22, LX0 - 0.02];
    const line = (n: number, a: V3, b: V3): RailSegment => ({ id: `gatestair-${n}`, place: 'mission', a, b, kind: 'rail', why: 'edge of the stair to the Mission Gate' });
    const foot: V3 = [0, down(L2) + 0.5, LZ1 + L2 + 0.1];
    const mid = (z: number): number => LY + 0.5 - ((z - LZ1) / RUN) * 0.25;
    const segs = [
      line(1, [SX0 + 0.35, T + 0.4, zs], [xw, LY + 0.55, zs]),
      line(2, [xw, LY + 0.55, zs], [xw, foot[1], foot[2]]),
      line(3, [138.2, 258, 242], [xe, mid(245.6), 245.6]),
      line(4, [xe, mid(245.6), 245.6], [xe, foot[1], foot[2]]),
    ];
    // (their solids stand half a metre higher than they are drawn: running down along a side one gets up on its stones,
    // and from there went over; the first of them does the same for mission-107)
    d.guard([138.2, 261.25, 239], [138.2, 258.75, 242]);
    for (const { a, b } of segs) d.guard([a[0], a[1] + 0.5, a[2]], [b[0], b[1] + 0.5, b[2]]);
    dressGuards(d, segs);
  }
  // newel stones at the foot, one with a skull, and a marker cross for the first step
  const fz = LZ1 + L2 + 0.55;
  for (const sx of [-1, 1]) {
    const px = FXc + sx * (W2 / 2 + 0.22);
    d.place(px, fz, 0, (m) => {
      mbox(m, 0, 0.5, 0, 0.6, 1.4, 0.6, shade(STONE, 0.9));
      m.taper(0, 1.32, 0, 0.72, 0.24, 0.72, 0.5, 0.5, STONE, 0);
      if (sx > 0) skull(m, 0, 1.44, 0, 0.3, 1.2);
    });
    d.solid(px, fz, 0, g.heightAt(px, fz), 0, 0.6, 0, 0.3, 0.8, 0.3);
  }
}

// ================================================================ the graves with a story

/** The iron-railed family plot, east yard. */
function buildFamilyPlot(d: Dresser): void {
  const x = 145;
  const z = 249.5;
  const yaw = 0.24;
  const HW = 2.7;
  const HD = 2.1;
  const H = 1.1;
  const IRONS = [0.4, 0.22 + H * 0.84]; // the two rails of `ironRun` over the foot of its solid
  const gy = d.ground.heightAt(x, z);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // kerb
      for (const sz of [-1, 1]) mbox(m, 0, 0.06, sz * HD, HW * 2 + 0.3, 0.26, 0.26, shade(STONE_D, 0.95));
      for (const sx of [-1, 1]) mbox(m, sx * HW, 0.06, 0, 0.26, 0.26, HD * 2 + 0.3, shade(STONE_D, 0.88));
      // corner posts with ball tops
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          m.box(sx * HW, 0.75, sz * HD, 0.1, 1.5, 0.1, IRON, 0.45);
          m.blob(sx * HW, 1.58, sz * HD, 0.09, 0.1, 0.09, 5, 2, IRON, 0.5);
        }
      }
      // rails: north side has the gate gap
      m.push().translate(-HW, 0.12, -HD);
      ironRun(m, HW * 2, H, HW - 0.55, HW + 0.55);
      m.pop();
      m.push().translate(-HW, 0.12, HD);
      ironRun(m, HW * 2, H);
      m.pop();
      for (const sx of [-1, 1]) {
        m.push().translate(sx * HW, 0.12, HD).rotate(0, Math.PI / 2, 0);
        ironRun(m, HD * 2, H);
        m.pop();
      }
      // gate posts and the gate, ajar
      for (const sx of [-1, 1]) m.box(sx * 0.57, 0.75, -HD, 0.08, 1.5, 0.08, IRON, 0.45);
      m.push().translate(-0.55, 0.12, -HD).rotate(0, 0.9, 0);
      ironRun(m, 1.05, H);
      m.box(0.52, 1.2, 0, 1.05, 0.04, 0.03, IRON, 0.45);
      m.pop();
      // the obelisk for the father
      if (!gravePiece(m, 'obelisk', -1.2, 0, 0.6, Math.PI)) {
        mbox(m, -1.2, 0.2, 0.6, 1.1, 0.4, 1.1, STONE_D);
        mbox(m, -1.2, 0.6, 0.6, 0.8, 0.5, 0.8, MARBLE);
        m.taper(-1.2, 1.9, 0.6, 0.58, 2.1, 0.58, 0.62, 0.62, MARBLE, 0.1);
        m.taper(-1.2, 3.08, 0.6, 0.36, 0.3, 0.36, 0.05, 0.05, shade(MARBLE, 1.05), 0.1);
        mbox(m, -1.2, 0.62, 0.6 - 0.41, 0.5, 0.26, 0.02, shade(MARBLE, 0.7));
      }
      // the mother, the sons
      const stone = (sx: number, sz: number, w: number, h: number, c: Col, t: number): void => {
        m.push().translate(sx, 0.05, sz).rotate(t, Math.PI, t * 0.5);
        roundTop(m, w, h, 0.14, c);
        m.pop();
        m.push().translate(sx, 0, sz).rotate(0, 0, 0);
        mound(m, 0.25, 1.9, 0.4, 0.12, shade(EARTH, 0.95));
        m.pop();
      };
      stone(0.2, -0.3, 0.6, 1.1, MARBLE, 0.02);
      stone(1.15, -0.3, 0.5, 0.86, shade(STONE, 1.05), -0.05);
      stone(1.95, -0.3, 0.5, 0.82, STONE, 0.08);
      // a jar of dead flowers, a broken urn
      m.cyl(0.2, 0.05, 0.3, -0.75, 0.07, 0.09, 6, 0x6a7a80, 0.6);
      for (let i = 0; i < 4; i++) m.rod([0.2, 0.3, -0.75], [0.2 + (i - 1.5) * 0.09, 0.62, -0.75 + (i % 2) * 0.1 - 0.05], 0.01, 0.01, 3, 0x6a5a3a, 0);
      m.cyl(-2.1, 0.05, 0.5, -1.4, 0.12, 0.22, 6, shade(MARBLE, 0.85), 0);
    },
    gy,
  );
  d.rails(x, z, yaw, gy, 0, 0.6, HD, HW, 0.7, 0.07, IRONS, 0.02);
  for (const sx of [-1, 1]) {
    d.rails(x, z, yaw, gy, sx * HW, 0.6, 0, 0.07, 0.7, HD, IRONS, 0.02);
    d.rails(x, z, yaw, gy, sx * (HW / 2 + 0.3), 0.6, -HD, HW / 2 - 0.3, 0.7, 0.07, IRONS, 0.02);
  }
  d.solid(x, z, yaw, gy, -1.2, 1.5, 0.6, 0.45, 1.5, 0.45);
}

/** The stone angel with a broken wing, north of the butte, looking toward the pass. */
function buildAngel(d: Dresser): void {
  const x = 80;
  const z = 187.5;
  const yaw = Math.PI / 2 + 0.2;
  const gy = d.ground.heightAt(x, z);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      mbox(m, 0, 0.12, 0, 1.7, 0.36, 1.7, STONE_D);
      mbox(m, 0, 0.45, 0, 1.3, 0.34, 1.3, shade(STONE, 0.95));
      mbox(m, 0, 1.05, 0, 1.0, 0.9, 1.0, MARBLE);
      mbox(m, 0, 1.56, 0, 1.2, 0.14, 1.2, shade(MARBLE, 0.92));
      mbox(m, 0, 1.05, 0.51, 0.62, 0.5, 0.02, shade(MARBLE, 0.72));
      const B = 1.63;
      // robe
      m.loft(
        [
          { p: [0, B, 0], rx: 0.44, rz: 0.4, col: shade(MARBLE, 0.82) },
          { p: [0, B + 0.7, 0.02], rx: 0.33, rz: 0.3, col: shade(MARBLE, 0.9) },
          { p: [0, B + 1.25, 0.03], rx: 0.25, rz: 0.2, col: MARBLE },
          { p: [0, B + 1.62, 0.05], rx: 0.31, rz: 0.19, col: shade(MARBLE, 1.04) },
          { p: [0, B + 1.78, 0.08], rx: 0.1, rz: 0.1, col: MARBLE },
        ],
        6,
        true,
        true,
        0.5,
      );
      // bowed head, hands together
      m.blob(0, B + 1.95, 0.14, 0.14, 0.17, 0.15, 6, 3, shade(MARBLE, 1.05), 0.1);
      m.blob(0, B + 2.0, 0.06, 0.16, 0.14, 0.15, 6, 2, shade(MARBLE, 0.9), 0);
      for (const sx of [-1, 1]) {
        m.rod([sx * 0.3, B + 1.56, 0.06], [sx * 0.26, B + 1.2, 0.2], 0.075, 0.065, 5, shade(MARBLE, 0.95), 0);
        m.rod([sx * 0.26, B + 1.2, 0.2], [sx * 0.03, B + 1.4, 0.34], 0.06, 0.05, 5, MARBLE, 0);
      }
      mbox(m, 0, B + 1.44, 0.36, 0.1, 0.16, 0.1, shade(MARBLE, 1.05));
      // the whole wing: three ranks of feathers
      const wing = (sx: number): void => {
        m.push().translate(sx * 0.16, B + 1.5, -0.2).rotate(0.12, sx * 0.5, sx * -0.22);
        m.taper(sx * 0.3, 0.55, 0, 0.5, 1.5, 0.1, 0.5, 0.6, shade(MARBLE, 0.96), 0, 0, sx * 0.34, 0);
        m.taper(sx * 0.62, 0.1, -0.03, 0.4, 1.7, 0.08, 0.4, 0.6, shade(MARBLE, 0.88), 0, 0, sx * 0.12, 0);
        m.taper(sx * 0.86, -0.35, -0.05, 0.3, 1.5, 0.07, 0.3, 0.6, shade(MARBLE, 0.8), 0, 0, sx * -0.04, 0);
        m.pop();
      };
      wing(-1);
      // the broken one: a stump at the shoulder
      m.push().translate(0.18, B + 1.5, -0.2).rotate(0.12, 0.5, -0.3);
      m.taper(0.2, 0.2, 0, 0.42, 0.6, 0.1, 0.7, 0.6, shade(MARBLE, 0.84), 0, 0, 0.1, 0);
      m.pop();
      // and the rest of it in the dust
      m.push().translate(1.35, 0.14, -0.5).rotate(1.35, 0.7, 0.2);
      m.taper(0, 0.5, 0, 0.5, 1.3, 0.1, 0.4, 0.6, shade(MARBLE, 0.86), 0, 0, 0.2, 0);
      m.taper(0.3, 0.2, -0.03, 0.36, 1.2, 0.08, 0.3, 0.6, shade(MARBLE, 0.78), 0, 0, 0.05, 0);
      m.pop();
      m.push().translate(0.9, 0.1, -1.0).rotate(0.3, 2.0, 0.4);
      mbox(m, 0, 0, 0, 0.34, 0.2, 0.26, shade(MARBLE, 0.8));
      m.pop();
      crow(m, -0.14, B + 2.14, 0.08, 0.9);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, 1.3, 0, 0.7, 1.6, 0.7);
}

/** A child's grave with the toys left on it. */
function buildChildGrave(d: Dresser): void {
  d.place(85, 185, 2.2, (m) => {
    // a knee-high white fence, a gap at the foot
    const HW = 0.72;
    const HL = 1.0;
    const run = (ax: number, az: number, bx: number, bz: number, seed: number): void => {
      const len = Math.hypot(bx - ax, bz - az);
      m.push().translate(ax, 0, az).rotate(0, Math.atan2(-(bz - az), bx - ax), 0);
      mbox(m, len / 2, 0.36, 0, len, 0.04, 0.03, shade(PLASTER, 0.9));
      const n = Math.round(len / 0.17);
      for (let i = 0; i <= n; i++) {
        if (rnd(seed + i * 3.1) < 0.12) continue;
        mbox(m, (i / n) * len, 0.26, 0.02, 0.07, 0.52 + 0.06 * rnd(seed + i), 0.02, shade(PLASTER, 0.82 + 0.2 * rnd(seed * 2 + i)));
      }
      m.pop();
    };
    run(-HW, -HL, HW, -HL, 1);
    run(-HW, HL, -HW, -HL, 2);
    run(HW, -HL, HW, HL, 3);
    run(-HW, HL, -0.25, HL, 4);
    // a small white cross and a small mound
    m.push().translate(0, 0, -0.72).rotate(0.03, 0, -0.05);
    cross(m, 0.86, 0.5, 0.09, PLASTER);
    m.pop();
    m.push().translate(0, 0, -0.6);
    mound(m, 0, 1.25, 0.32, 0.14, EARTH);
    m.pop();
    // a rocking horse
    m.push().translate(0.34, 0, 0.5).rotate(0, 0.7, 0.08);
    for (const sx of [-1, 1]) {
      m.box(sx * 0.11, 0.03, 0, 0.03, 0.05, 0.62, 0x8c3a2a, 0);
      m.box(sx * 0.11, 0.07, 0.3, 0.03, 0.06, 0.1, 0x8c3a2a, 0);
      m.box(sx * 0.11, 0.07, -0.3, 0.03, 0.06, 0.1, 0x8c3a2a, 0);
      m.rod([sx * 0.1, 0.05, 0.16], [sx * 0.08, 0.3, 0.12], 0.02, 0.02, 4, 0xb8a078, 0);
      m.rod([sx * 0.1, 0.05, -0.16], [sx * 0.08, 0.3, -0.12], 0.02, 0.02, 4, 0xb8a078, 0);
    }
    m.box(0, 0.36, 0, 0.14, 0.14, 0.4, 0xb8a078, 0);
    m.push().translate(0, 0.46, 0.2).rotate(-0.5, 0, 0);
    m.box(0, 0.08, 0, 0.09, 0.24, 0.1, 0xb8a078, 0);
    m.box(0, 0.2, 0.06, 0.08, 0.09, 0.18, 0xb8a078, 0);
    m.pop();
    m.box(0, 0.44, -0.08, 0.15, 0.03, 0.14, 0x8c3a2a, 0);
    m.pop();
    // a rag doll sat against the cross, a tin drum
    m.push().translate(-0.14, 0.14, -0.58).rotate(-0.3, 0.3, 0);
    m.box(0, 0.1, 0, 0.1, 0.18, 0.06, 0x4f6478, 0);
    m.box(0, 0.24, 0, 0.09, 0.09, 0.08, 0xd8c8a8, 0);
    m.box(0, 0.3, -0.01, 0.11, 0.04, 0.09, 0x8a5a2a, 0);
    m.box(-0.07, 0.02, 0.07, 0.04, 0.04, 0.16, 0xd8c8a8, 0);
    m.box(0.07, 0.02, 0.07, 0.04, 0.04, 0.16, 0xd8c8a8, 0);
    m.pop();
    m.cyl(-0.36, 0, 0.14, 0.3, 0.1, 0.1, 7, 0xb53a2a, 0.4);
    m.cyl(-0.36, 0.14, 0.15, 0.3, 0.105, 0.105, 7, 0xe8dcc0, 0.2);
    // flowers in a tin, long dead
    m.cyl(0.3, 0, 0.14, -0.5, 0.05, 0.06, 6, 0x8a9094, 0.6);
    for (let i = 0; i < 4; i++) m.rod([0.3, 0.14, -0.5], [0.3 + (i - 1.5) * 0.07, 0.38, -0.5 + (i % 2) * 0.08], 0.008, 0.008, 3, 0x7a6a3a, 0);
  });
}

/** Three graves dug ahead of need by the yard, and a coffin waiting. */
function buildOpenGraves(d: Dresser): void {
  const z = 252.4;
  const gy = d.ground.heightAt(151.7, z);
  d.place(
    151.7,
    z,
    0,
    (m) => {
      for (let i = 0; i < 3; i++) {
        const px = (i - 1) * 2.1;
        m.push().translate(px, d.ground.heightAt(151.7 + px, z) - gy, 0).rotate(0, (rnd(i * 3.3) - 0.5) * 0.1, 0);
        pit(m, 0.95, 2.2, i * 7 + 1);
        m.pop();
        // spoil thrown out to the south end, a shovel left standing in it
        heap(m, px + 0.25, -0.02, 2.25, 0.95, 0.75, 0.8, EARTH, i * 5 + 2);
        heap(m, px - 0.5, -0.02, 2.0, 0.6, 0.45, 0.55, shade(EARTH, 0.9), i * 5 + 3);
        if (i !== 1) shovel(m, px + 0.3, 0.5, 2.1, 0.5 + i, 0.22);
        // a blank board at each head
        m.push().translate(px, 0, -1.75).rotate(-0.08 + i * 0.05, 0, (i - 1) * 0.05);
        roundTop(m, 0.56, 0.95, 0.06, shade(BLEACHED, 0.92));
        m.pop();
      }
      pick(m, 0.4, 0.42, 2.0, 0.3, 0.4);
      // a ladder up out of the middle one
      m.push().translate(0.1, 0.02, 0.3).rotate(-0.5, 0.2, 0);
      for (const sx of [-1, 1]) tbox(m, sx * 0.2, 0.9, 0, 0.05, 1.9, 0.04, WOOD.raw);
      for (let r = 0; r < 6; r++) tbox(m, 0, 0.25 + r * 0.3, 0, 0.4, 0.04, 0.03, WOOD.raw);
      m.pop();
      // the first tenant, waiting on two battens with his lid nailed down (where the ground has fallen away a little)
      const lie = d.lie(151.7, z, 0, gy);
      m.push().translate(0, lie(-3.5, 0.05, 0.45, 1), 0);
      tbox(m, -3.5, 0.06, -0.55, 0.9, 0.1, 0.1, WOOD.raw);
      tbox(m, -3.5, 0.06, 0.65, 0.9, 0.1, 0.1, WOOD.raw);
      m.push().translate(-3.5, 0.12 + 0.18, -1.0).rotate(Math.PI / 2, 0, 0).rotate(0, 0, 0.04);
      coffin(m, 2.05, 0x8a6642);
      m.pop();
      m.box(-3.5, 0.56, 0.1, 0.4, 0.05, 0.3, 0x3b2e25, 0); // his hat on the lid
      m.push().translate(-3.5, 0, 0.1);
      crown(m, 0.56, 0.7, 0.11, 0.09, 0x4a3a30);
      m.pop();
      m.pop();
      // rope coiled for the lowering, a lantern for digging late
      const coil = lie(-2.4, 1.5, 0.2);
      m.cyl(-2.4, coil, coil + 0.1, 1.5, 0.3, 0.3, 8, 0x9a8760, 0);
      m.cyl(-2.4, coil + 0.1, coil + 0.18, 1.5, 0.24, 0.24, 8, 0x8a7750, 0);
      lantern(d, m, 3.1, lie(3.1, -1.3), -1.3, false);
      // the reservation
      m.box(3.3, 0.6, -2.1, 0.1, 1.6, 0.1, DARKWOOD, 0);
      m.push().translate(3.3, 1.2, -2.03).rotate(0, 0, 0.04);
      m.box(0, 0, 0, 1.5, 0.56, 0.04, shade(BLEACHED, 0.9), 0);
      m.push().rotate(0, Math.PI, 0);
      d.sign(m, 'Reserved', 0, 0, 0.03, 1.44, 0.5, { bg: '#cfc3a4', ink: '#2c2420', border: '#2c2420', sub: 'for the Deacon and friends' });
      m.pop();
      m.pop();
    },
    gy,
  );
}

/** The Tin Hand trench out west: eleven in one hole, nobody at the funeral. */
function buildTrench(d: Dresser): void {
  const x = 24;
  const z = 212;
  const yaw = 0.34; // the trench runs along local z, roughly north-south on the ring
  const gy = d.ground.heightAt(x, z);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const L = 11.5;
      // the long mound, thrown back in a hurry, in five heaps
      for (let i = 0; i < 5; i++) {
        const zc = -L / 2 + (i + 0.5) * (L / 5);
        m.push().translate((rnd(i * 2.1) - 0.5) * 0.3, 0, zc - L / 10).rotate(0, (rnd(i * 5.3) - 0.5) * 0.12, 0);
        mound(m, -0.25, L / 5 + 0.25, 1.25 + 0.2 * rnd(i * 3.7), 0.55 + 0.2 * rnd(i * 1.3), shade(EARTH, 0.78 + 0.16 * rnd(i * 4.4)));
        m.pop();
      }
      // quicklime, spilled along the top
      for (let i = 0; i < 7; i++) {
        const zc = -L / 2 + 0.8 + i * 1.5;
        m.push().translate((rnd(i * 6.1) - 0.5) * 0.24, 0.5 + 0.05 * rnd(i * 2.9), zc).rotate(0, rnd(i) * 3, 0);
        m.box(0, 0, 0, 0.5 + 0.3 * rnd(i * 3.3), 0.04, 0.4, 0xe6dfcf, 0);
        m.pop();
      }
      // eleven stakes, no names: some hung with the tin they wore
      for (let i = 0; i < 11; i++) {
        const zc = -L / 2 + 0.6 + i * ((L - 1.2) / 10);
        m.push().translate(-1.75 + (rnd(i * 7.3) - 0.5) * 0.2, 0, zc).rotate((rnd(i * 3.1) - 0.5) * 0.3, Math.PI / 2 + (rnd(i * 2.2) - 0.5) * 0.5, (rnd(i * 4.9) - 0.5) * 0.36);
        cross(m, 0.95 + 0.25 * rnd(i * 1.9), 0.5, 0.075, shade(GREYWOOD, 0.75 + 0.3 * rnd(i * 8.1)));
        if (i % 3 === 0) {
          // a hammered tin breastplate nailed to it
          m.taper(0, 0.55, 0.05, 0.3, 0.34, 0.03, 0.8, 1, 0x9aa0a4, 0.75);
          m.box(0, 0.55, 0.07, 0.04, 0.2, 0.02, 0x6a7074, 0.6);
        } else if (i % 3 === 1) {
          // a tin mask
          m.taper(0, 0.82, 0.05, 0.2, 0.24, 0.05, 0.8, 1, 0x8a9094, 0.75);
          m.box(-0.05, 0.85, 0.08, 0.05, 0.03, 0.02, DARK, 0);
          m.box(0.05, 0.85, 0.08, 0.05, 0.03, 0.02, DARK, 0);
        }
        m.pop();
      }
      // the board, on two posts at the lane end
      m.push().translate(-3.4, 0, 0.4).rotate(0, Math.PI / 2 - 0.82, 0);
      for (const sx of [-1, 1]) m.box(sx * 1.25, 1.0, 0, 0.14, 2.6, 0.14, DARKWOOD, 0);
      m.box(0, 1.75, 0.06, 2.9, 0.82, 0.05, shade(BLEACHED, 0.8), 0);
      d.sign(m, 'Tin Hand — 11', 0, 1.75, 0.1, 2.8, 0.74, { bg: '#b9ad94', ink: '#2a1c16', border: '#4a3a2c', sub: 'Unmourned' });
      crow(m, 1.25, 2.3, 0, 2.6);
      m.pop();
      // a dented helmet, a boot, an empty lime barrel on its side
      m.push().translate(1.7, 0.02, 3.6).rotate(0, 0.6, Math.PI / 2);
      barrel(m, 0, 0, -0.35, 0xb0a890);
      m.pop();
      m.taper(1.9, 0.12, -2.6, 0.3, 0.24, 0.32, 0.6, 0.6, 0x8a9094, 0.75);
      m.box(1.4, 0.16, -4.4, 0.13, 0.32, 0.15, LEATHER, 0.1);
      shovel(m, 1.5, 0.02, 1.2, 0.4, 0.2);
    },
    gy,
  );
  const [sx, sz] = toWorld(x, z, yaw, -3.4, 0.4);
  d.post(sx, gy, sz, 0.5, 2);
}

/** The hanging tree on the lip of the draw. */
function buildHangingTree(d: Dresser): void {
  const x = 109.4;
  const z = 181.1;
  const yaw = (3 * Math.PI) / 4; // local +z points north-east, out over the drop
  const gy = d.ground.heightAt(x, z);
  const limb = (m: MeshBuilder, a: [number, number, number], dir: [number, number, number], len: number, r: number, depth: number, seed: number): void => {
    const b: [number, number, number] = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
    m.rod(a, b, r, r * 0.62, depth > 1 ? 6 : 4, depth % 2 ? BARK : shade(BARK, 1.18), 0);
    if (depth <= 0) return;
    for (let i = 0; i < 2; i++) {
      const dx = dir[0] + (rnd(seed + i * 3.3 + depth * 7.1) - 0.5) * 1.5;
      const dy = Math.max(0.12, dir[1] + (rnd(seed + i * 5.9 + depth * 2.3) - 0.55) * 0.9);
      const dz = dir[2] + (rnd(seed + i * 9.7 + depth * 4.1) - 0.5) * 1.5;
      const l = Math.hypot(dx, dy, dz);
      limb(m, b, [dx / l, dy / l, dz / l], len * 0.7, r * 0.6, depth - 1, seed * 1.37 + i * 11.1 + 1);
    }
  };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // roots, the bole, the fork
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.283 + 0.4;
        m.rod([Math.cos(a) * 1.1, -0.25, Math.sin(a) * 1.1], [Math.cos(a) * 0.2, 0.6, Math.sin(a) * 0.2], 0.1, 0.2, 5, shade(BARK, 0.85), 0);
      }
      m.rod([0, -0.4, 0], [0.15, 1.9, 0.15], 0.5, 0.4, 7, shade(BARK, 0.9), 0);
      m.rod([0.15, 1.9, 0.15], [0.25, 3.5, 0.4], 0.4, 0.33, 7, BARK, 0);
      // the hanging bough, level and long, out over the edge
      m.rod([0.25, 3.4, 0.4], [0.5, 4.5, 2.4], 0.28, 0.2, 6, shade(BARK, 1.1), 0);
      m.rod([0.5, 4.5, 2.4], [0.3, 4.75, 5.0], 0.2, 0.13, 6, BARK, 0);
      limb(m, [0.3, 4.75, 5.0], [-0.3, 0.45, 0.84], 1.6, 0.12, 2, 5);
      // the crown: two great limbs and their dead twigs
      limb(m, [0.25, 3.5, 0.4], [-0.5, 0.8, -0.34], 2.6, 0.26, 3, 11);
      limb(m, [0.25, 3.5, 0.4], [0.62, 0.74, -0.25], 2.3, 0.22, 3, 23);
      limb(m, [0.4, 4.0, 1.5], [0.1, 0.95, 0.3], 1.8, 0.13, 2, 31);
      // the rope, worn smooth where it goes over, and the noose
      m.box(0.36, 4.68, 3.7, 0.5, 0.08, 0.14, 0x9a8760, 0);
      m.rod([0.36, 4.56, 3.7], [0.36, 2.75, 3.7], 0.025, 0.025, 4, 0x9a8760, 0);
      m.box(0.36, 2.66, 3.7, 0.07, 0.3, 0.07, 0x8a7750, 0);
      for (const [ox, oy] of [[-0.14, -0.2], [0.14, -0.2], [-0.17, -0.45], [0.17, -0.45], [0, -0.66]] as const) m.box(0.36 + ox, 2.55 + oy, 3.7, 0.045, 0.24, 0.045, 0x9a8760, 0);
      m.box(0.36, 2.55 - 0.72, 3.7, 0.3, 0.045, 0.045, 0x9a8760, 0);
      // an older rope, cut
      m.rod([0.45, 4.5, 2.7], [0.47, 3.7, 2.7], 0.022, 0.022, 3, 0x8a7750, 0);
      // the audience
      crow(m, 0.4, 4.82, 4.5, 0.3);
      crow(m, 0.44, 4.72, 3.0, -2.6);
      crow(m, 0.46, 4.66, 1.9, 2.0);
      // a kicked-over keg, and a hat nobody came back for
      m.push().translate(-1.3, 0.38, 1.0).rotate(0, 0.4, Math.PI / 2);
      barrel(m, 0, 0, -0.4, WOOD.dark);
      m.pop();
      m.poly([[-0.9, 0.05, 2.0], [-0.4, 0.05, 2.0], [-0.34, 0.03, 2.25], [-0.4, 0.05, 2.5], [-0.9, 0.05, 2.5], [-0.96, 0.03, 2.25]], HAT, 0, 0, true);
      m.push().translate(-0.65, 0.04, 2.25);
      crown(m, 0, 0.15, 0.13, 0.1, shade(HAT, 1.15));
      m.pop();
    },
    gy,
  );
  d.post(x + 0.1, gy, z + 0.1, 0.5, 4.5);
}

/** The grave-robbers' dig out west: a coffin half out of the ground, a lantern, a sack. */
function buildRobbersDig(d: Dresser): void {
  // the camp's centre: nothing solid here, the robbers stand round it
  d.place(34, 236, 1.9, (m) => {
    pit(m, 1.0, 2.3, 41);
    heap(m, 1.6, -0.02, 0.4, 1.1, 0.8, 0.9, EARTH, 43);
    heap(m, 1.4, -0.02, -1.0, 0.7, 0.5, 0.6, shade(EARTH, 0.9), 44);
    // the box hauled up on end against the berm, its lid levered off
    m.push().translate(-0.1, 0.1, 0.9).rotate(-0.95, 0.12, 0.05);
    coffin(m, 1.95, 0x5a4332, true);
    // what is left of the tenant
    m.push().translate(0.02, 1.52, 0.17).rotate(0.2, 0, 0.3);
    skull(m, 0, 0, 0, 0, 1.05);
    m.pop();
    for (let i = 0; i < 4; i++) m.box(0, 1.34 - i * 0.09, 0.18, 0.3 - i * 0.02, 0.03, 0.03, BONE, 0.1);
    m.rod([0.16, 1.4, 0.17], [0.42, 0.9, 0.34], 0.022, 0.02, 4, BONE, 0.1);
    m.pop();
    m.push().translate(-1.5, 0.08, -0.6).rotate(Math.PI / 2 - 0.06, 0.5, 0);
    m.taper(0, 0.72, 0, 0.36, 1.44, 0.035, 1.7, 1, 0x5a4332, 0);
    m.taper(0, 1.7, 0, 0.61, 0.5, 0.035, 0.6, 1, 0x5a4332, 0);
    m.pop();
    // a crowbar, picks, a shovel
    m.rod([-1.1, 0.05, 0.3], [-0.5, 0.42, 1.0], 0.02, 0.02, 4, IRON, 0.5);
    pick(m, 1.7, 0.6, 0.5, 0.8, 0.35);
    shovel(m, 1.2, 0.3, -1.0, -0.5, 0.25);
    // the sack, the lantern, the takings laid out on a neckerchief
    m.blob(-1.2, 0.26, 1.7, 0.36, 0.3, 0.3, 6, 3, 0x9a8a68, 0);
    m.box(-1.2, 0.56, 1.7, 0.14, 0.12, 0.14, 0x8a7a58, 0);
    lantern(d, m, -0.75, 0, 2.1, true, 10);
    m.box(-1.9, 0.02, 2.5, 0.6, 0.02, 0.5, 0x8c3a2a, 0);
    m.box(-2.0, 0.045, 2.45, 0.08, 0.03, 0.08, BRASS, 0.9);
    m.box(-1.8, 0.045, 2.6, 0.12, 0.02, 0.05, 0xb8bcc0, 0.9);
    m.box(-1.86, 0.045, 2.38, 0.05, 0.03, 0.05, BRASS, 0.9);
    m.cyl(-1.7, 0.03, 0.06, 2.42, 0.05, 0.05, 6, BRASS, 0.9);
    // the next two on the list, already marked with rags
    for (const [px, pz] of [[2.6, 2.4], [-2.8, -2.2]] as const) {
      tbox(m, px, 0.5, pz, 0.05, 1.1, 0.05, WOOD.raw);
      m.box(px + 0.1, 0.92, pz, 0.2, 0.14, 0.02, 0x8c3a2a, 0);
    }
    // a whisky bottle
    m.cyl(-0.3, 0, 0.2, 2.6, 0.04, 0.04, 5, 0x3a5a3a, 0.8);
  });
}

/** The crypt door let into the butte's foot. */
function buildCrypt(d: Dresser): void {
  const x = 135.9;
  const z = 214;
  const yaw = Math.PI / 2 + 0.12; // faces east and a little north, onto the lane
  const gy = d.ground.heightAt(x + 0.4, z);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const HW = 1.85;
      const H = 3.0;
      m.push().translate(0, 0, -0.35);
      masonry(m, -HW, -0.62, () => -0.8, () => H, 0.7, STONE, 3, 0.75, 0.43);
      masonry(m, 0.62, HW, () => -0.8, () => H, 0.7, STONE, 5, 0.75, 0.43);
      masonry(m, -0.62, 0.62, () => 2.2, () => H, 0.7, STONE, 7, 0.75, 0.4);
      m.pop();
      // pilasters, lintel, pediment and its cross
      for (const sx of [-1, 1]) {
        mbox(m, sx * 0.78, 1.15, 0.05, 0.3, 2.3, 0.22, shade(MARBLE, 0.9));
        mbox(m, sx * 0.78, 0.12, 0.08, 0.4, 0.24, 0.3, shade(MARBLE, 0.8));
        mbox(m, sx * 0.78, 2.26, 0.08, 0.4, 0.14, 0.3, shade(MARBLE, 0.95));
      }
      mbox(m, 0, 2.48, 0.06, 2.2, 0.3, 0.3, MARBLE);
      mbox(m, 0, 2.48, 0.215, 1.3, 0.16, 0.02, shade(MARBLE, 0.7));
      mbox(m, 0, H + 0.08, -0.3, HW * 2 + 0.4, 0.18, 0.95, shade(STONE, 0.9));
      m.taper(0, H + 0.62, -0.3, HW * 2 + 0.2, 0.9, 0.8, 0.04, 0.9, shade(STONE, 1.02), 0);
      m.push().translate(0, H + 1.05, -0.3).rotate(0, 0, 0.06);
      mbox(m, 0, 0.4, 0, 0.16, 0.9, 0.14, MARBLE);
      mbox(m, 0, 0.52, 0, 0.56, 0.15, 0.14, MARBLE);
      m.pop();
      // the dark inside, and the door hanging open on it
      m.box(0, 1.1, -0.2, 1.24, 2.2, 0.06, DARK, 0);
      m.push().translate(-0.6, 0.06, 0.02).rotate(0, 1.05, 0);
      planks(m, 0, 1.15, 0, 2.1, 0, 0x4a3a2c, 13, 0.23, 0);
      for (const y of [0.4, 1.05, 1.7]) m.box(0.56, y, 0.03, 1.15, 0.09, 0.03, IRON, 0.45);
      m.box(1.0, 1.05, 0.06, 0.1, 0.22, 0.05, IRON, 0.45);
      m.pop();
      // the vault behind, going into the hill
      for (let i = 0; i < 4; i++) {
        const zc = -1.1 - i * 1.0;
        m.taper(0, 1.3, zc, HW * 2 - 0.2, 2.9, 1.02, 0.62, 1, shade(STONE_D, 0.85 + 0.2 * rnd(i * 3.1)), 0);
      }
      // two steps, urns either side (one down), a candle someone still lights
      mbox(m, 0, 0.06, 0.55, 2.3, 0.2, 0.6, STONE_D);
      mbox(m, 0, -0.06, 1.05, 2.9, 0.2, 0.6, shade(STONE_D, 0.9));
      m.cyl(-1.45, 0, 0.5, 0.35, 0.2, 0.14, 6, STONE, 0);
      m.cyl(-1.45, 0.5, 1.0, 0.35, 0.14, 0.3, 6, MARBLE, 0);
      m.push().translate(1.6, 0.2, 0.9).rotate(0, 0.4, 1.45);
      m.cyl(0, 0, 0.5, 0, 0.14, 0.3, 6, MARBLE, 0);
      m.pop();
      m.cyl(1.45, 0, 0.5, 0.35, 0.2, 0.14, 6, STONE, 0);
      candles(m, 0.45, 0.16, 0.6, 3, 71, 0.12, 0.1);
      skull(m, -0.3, 0.16, 0.62, 0.4);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, -1.24, 1.6, -0.35, 0.62, 2.2, 0.38);
  d.solid(x, z, yaw, gy, 1.24, 1.6, -0.35, 0.62, 2.2, 0.38);
  d.solid(x, z, yaw, gy, 0, 1.5, -2.6, 1.8, 2, 2.0);
}

export function buildBootHill(d: Dresser, keep: KeepOut[]): void {
  registerMarkers(d);
  buildArch(d);
  buildUndertaker(d);
  buildToolShed(d);
  buildBellPost(d);
  buildChapel(d);
  buildMissionGate(d);
  railTrail(d);
  buildFamilyPlot(d);
  buildAngel(d);
  buildChildGrave(d);
  buildOpenGraves(d);
  buildTrench(d);
  buildHangingTree(d);
  buildRobbersDig(d);
  buildCrypt(d);
  hillStages(d);
  sowGraves(d);
  sowPassRows(d);
  sowTheDead(d, keep);
  keepLanes(keep);
}
