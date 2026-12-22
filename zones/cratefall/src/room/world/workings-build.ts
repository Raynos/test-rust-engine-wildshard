import * as THREE from 'three';
import { noLift } from '../../travel.ts';
import { Rng } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { addPool, SKY_FLOORS } from '../gfx/lighting.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { WORKINGS, WORKINGS_MOUTH } from './layout.ts';
import { barrel, cloth, crate, gear, ladderProp, pixelText, sack, workbench } from './props.ts';
import { accessLadder } from './west/climb-works.ts';
import { courseBoard } from './west/kitA.ts';
import { scrambleHolds } from './west/quarry-rock.ts';

/**
 * The High Workings' static build: the climb to the mouth on the Plumb Heights' west cliff, and the three rooms
 * 150 m up in the cube. Local x and y are from WORKINGS; z is the world's. The rooms run north, each higher:
 *   WINDING ROOM (z 72..100, floor 0): the jib crane, the counterweight and the hoist to the gallery at +7
 *   THE BENCHES  (z 36..70.4): four quarry benches at +7, +10.5, +14 and +17.5 above a pit at 0 (x 3..12)
 *   THE CROWN    (z 4..34.4, floor +17.5): the boss hall under a travelling crane, the chest and the way out
 */
export const X = WORKINGS.x, Y = WORKINGS.y;
export const R1 = { x0: -11, x1: 11, z0: 72, z1: 100, h: 18.5, gallery: 7, galleryZ: 76.8 };
export const R2 = { x0: -12, x1: 12, z0: 36, z1: 70.4, pitX: 3, top: 26.5 };
export const R3 = { x0: -14, x1: 14, z0: 4, z1: 34.4, y: 17.5, h: 13 };
export const BENCHES = [
  { y: 7, z0: 62, z1: 70.4 }, { y: 10.5, z0: 53, z1: 62 }, { y: 14, z0: 44, z1: 53 }, { y: 17.5, z0: 36, z1: 44 },
];
/**
 * The jib crane's mast, the four ballast bays (tons painted on each), the counterweight cage, the hoist. The boom
 * swings above everything else in the room (the hoist's head beam tops out at HEAD + 0.5), so a block carried at
 * CARRY clears it; the cage hangs from one rope at its west side, so the hook drops into it from straight above.
 */
export const MAST = { x: 0, z: 85, boomY: 15.3, boom: 7.6 };
export const HEAD = 12, CARRY = 14.3;
export const BAYS = [{ x: -6.6, z: 85, t: 1 }, { x: -4.8, z: 90.6, t: 5 }, { x: 4.8, z: 90.6, t: 2 }, { x: 6.6, z: 85, t: 4 }];
export const CAGE = { x: -2.6, z: 78.4, rope: -1.0, well: 1.3, depth: 8.4 };
export const HOIST = { x: -8.6, z: 78.4, half: 1.6 };
/** the load board: a lamp a ton, six of them */
export const BOARD = { x: 2.8, z: 78.6, y: 2.9 };
/** the doors: R1's gallery into the Benches, the top bench into the Crown */
export const DOOR12 = { x: 0, y: 7, z: 71.2, w: 3.6, h: 4.5 };
export const DOOR23 = { x: -4, y: 17.5, z: 35.2, w: 3.4, h: 4.6 };
/** the Benches' pit ladder: up the first bench's face from the pit floor */
export const PIT_LADDER = { x: 3, z: 66.5 };
/** the mouth: the lift station at its back, the landing, the two climbing pitches */
export const MOUTH = WORKINGS_MOUTH;
export const LIFT_X = 124.8;
// (the scramble keeps to the south half of the first bench: quarry dressing stands against its north half)
export const PITCH1 = { x: 131, z: 88, half: 1.6 }, PITCH2 = { x: 127.5, z: 92.3 };

const OAK = 0x7a5c40, OAK_DARK = 0x56412e, PLASTER = 0xd9c9ab, IRON = 0x4c4944, BRASS = 0xb08d57, BRICK = 0x9a6a50;
const SAND = 0xb59d7f, SAND_DARK = 0x8d7860, GRAVEL = 0x9d917d, ASHLAR = 0xc4b497, ASHLAR_DARK = 0xa8987e, PAVER = 0x8e877a;
const ROCK = 0xa99478, ROCK_DARK = 0x8c7a63;
const N = { col: 'none' } as const;

/** Floor under (local x, z) at or below local height `y` (the highest one there when y is omitted). */
export function floorAt(x: number, z: number, y = 1e9): number {
  if (z < R3.z1 + 0.8) return R3.y;
  if (z < R2.z1 + 0.8) {
    if (x > R2.pitX) return 0;
    for (const b of BENCHES) if (z >= b.z0 - 0.01 && z <= b.z1 + 0.81 && b.y <= y + 0.6) return b.y;
    return y >= 7 - 0.6 ? 7 : 0;
  }
  if (z < R1.galleryZ && y > R1.gallery - 0.6) return R1.gallery;
  return 0;
}

// ---------------------------------------------------------------------------------------------
// shells
// ---------------------------------------------------------------------------------------------
interface Hole { x: number; w: number; y: number; h: number }
/** A wall across z (between x0 and x1, from y0 to y1, `th` thick) with door holes, as solid boxes. */
function wallZ(g: Geo, z: number, th: number, x0: number, x1: number, y0: number, y1: number, holes: Hole[], color: number, layer: number) {
  const o = { color, layer, col: true, uvScale: 0.3, grad: 0.75 } as const;
  let x = x0;
  const sorted = [...holes].sort((a, b) => a.x - b.x);
  for (const d of sorted) {
    const a = d.x - d.w / 2, b = d.x + d.w / 2;
    if (a > x) g.box(a - x, y1 - y0, th, { ...o, at: [(x + a) / 2, (y0 + y1) / 2, z] });
    if (d.y > y0) g.box(d.w, d.y - y0, th, { ...o, at: [d.x, (y0 + d.y) / 2, z] });
    if (d.y + d.h < y1) g.box(d.w, y1 - d.y - d.h, th, { ...o, at: [d.x, (d.y + d.h + y1) / 2, z] });
    x = b;
  }
  if (x1 > x) g.box(x1 - x, y1 - y0, th, { ...o, at: [(x + x1) / 2, (y0 + y1) / 2, z] });
}
function wallX(g: Geo, x: number, th: number, z0: number, z1: number, y0: number, y1: number, color: number, layer: number) {
  g.box(th, y1 - y0, z1 - z0, { at: [x, (y0 + y1) / 2, (z0 + z1) / 2], color, layer, col: true, uvScale: 0.3, grad: 0.75 });
}
/** A doorway's dressing on one face (+1: facing +z, -1: facing -z): two jambs and a lintel. */
function doorFrame(g: Geo, d: { x: number; y: number; z: number; w: number; h: number }, face: number, color: number, layer: number, wallTh: number) {
  const z = d.z + face * (wallTh / 2 + 0.12);
  for (const s of [-1, 1]) g.box(0.5, d.h + 0.1, 0.3, { at: [d.x + s * (d.w / 2 + 0.25), d.y + d.h / 2, z], color, layer, uvScale: 0.4, bevel: 0.03, ...N });
  g.box(d.w + 1.3, 0.55, 0.36, { at: [d.x, d.y + d.h + 0.27, z], color, layer, uvScale: 0.4, bevel: 0.04, ...N });
  g.box(d.w, 0.06, wallTh + 0.3, { at: [d.x, d.y + 0.03, d.z], color: IRON, layer: T.METAL, ...N });
}
/** A pendant lamp under a beam: a chain, an iron hood, a glowing bowl, and its pool on the floor below. */
function pendant(g: Geo, x: number, y: number, z: number, drop: number, color: number, floor: number, power = 6, reach = 13) {
  g.box(0.04, drop, 0.04, { at: [x, y - drop / 2, z], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.18, 0.42, 0.32, 10, { at: [x, y - drop - 0.1, z], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.26, 0.12, 0.22, 10, { at: [x, y - drop - 0.33, z], color, emit: 1.6, ...N });
  const c = new THREE.Color(color);
  addPool(X + x, Y + y - drop - 0.4, z, c.r, c.g, c.b, power, reach);
  void floor;
}
/** A work flood on a short iron pole, aimed out over a bench. */
function flood(g: Geo, x: number, y: number, z: number, face: number, color: number, power = 7, reach = 14) {
  g.box(0.14, 3.0, 0.14, { at: [x, y + 1.5, z], color: IRON, layer: T.METAL, ...N });
  g.at(x, y + 3.05, z, face, () => {
    g.box(0.7, 0.46, 0.34, { at: [0, 0, 0.05], color: IRON, layer: T.METAL, bevel: 0.03, ...N });
    g.box(0.58, 0.34, 0.05, { at: [0, 0, 0.24], color, emit: 1.9, ...N });
  });
  const c = new THREE.Color(color);
  addPool(X + x + Math.sin(face) * 3, Y + y + 3, z + Math.cos(face) * 3, c.r, c.g, c.b, power, reach);
}
/** Visual steps over a smooth ramp collider, rising `h` over `run` toward local -z from the origin. */
function stairs(g: Geo, w: number, h: number, run: number, color: number, layer: number) {
  const n = Math.round(h / 0.25), sh = h / n, sd = run / n;
  for (let i = 0; i < n; i++) g.box(w, sh * (i + 1), sd + 0.02, { at: [0, sh * (i + 1) / 2, -(i + 0.5) * sd], color: i % 2 ? color : 0xa5927a, layer, uvScale: 0.45, ...N });
  const len = Math.hypot(h, run), ang = Math.atan2(h, run);
  g.colBox(w, 0.3, len, { at: [0, h / 2 - 0.15 * Math.cos(ang), -run / 2 - 0.15 * Math.sin(ang)], rot: [ang, 0, 0] });
}

// ---------------------------------------------------------------------------------------------
// outside: the climb to the mouth
// ---------------------------------------------------------------------------------------------
function buildApproach(game: Game) {
  const { chunks, terrain } = game, rng = new Rng(81923);
  const g = chunks.solid(128, 90);
  const footY = terrain.h(PITCH1.x + 0.6, PITCH1.z);
  // the first bench: a quarried block standing out of the slope, its east face the scramble pitch
  const b1 = { x0: 127.5, x1: PITCH1.x, z0: 86, z1: 94, y0: 2.5, y1: MOUTH.bench };
  const b2 = { x0: 122.2, x1: PITCH2.x, z0: 86.6, z1: 93.6, y0: 7.5, y1: MOUTH.y };
  for (const b of [b1, b2]) {
    g.box(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, { at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2], color: ROCK, layer: T.ROCK, col: true, uvScale: 0.22, grad: 0.7, bevel: 0.12 });
    // bedding joints and the drill lines the quarrymen left on each cut face
    for (let y = b.y0 + 1.7; y < b.y1 - 0.6; y += 1.55 + rng.range(0, 0.5)) {
      g.box(0.08, 0.07, b.z1 - b.z0 + 0.02, { at: [b.x1 + 0.01, y, (b.z0 + b.z1) / 2], color: ROCK_DARK, layer: T.ROCK, ...N });
      g.box(b.x1 - b.x0, 0.07, 0.08, { at: [(b.x0 + b.x1) / 2, y, b.z0 - 0.01], color: ROCK_DARK, layer: T.ROCK, ...N });
      g.box(b.x1 - b.x0, 0.07, 0.08, { at: [(b.x0 + b.x1) / 2, y, b.z1 + 0.01], color: ROCK_DARK, layer: T.ROCK, ...N });
    }
    for (let z = b.z0 + 0.5; z < b.z1; z += 0.62) g.box(0.05, Math.min(2.2, b.y1 - b.y0 - 0.3), 0.05, { at: [b.x1 + 0.02, b.y1 - 1.2, z], color: 0x7a6a56, layer: T.ROCK, ...N });
    // a gravel skin and a lip of loose stone along the top
    g.box(b.x1 - b.x0 - 0.3, 0.08, b.z1 - b.z0 - 0.3, { at: [(b.x0 + b.x1) / 2, b.y1 + 0.03, (b.z0 + b.z1) / 2], color: GRAVEL, layer: T.GRAVEL, uvScale: 0.6, ...N });
  }
  // pitch one: hand-cut stances and iron dogs up the first bench's face
  g.at(PITCH1.x + 0.02, footY, PITCH1.z, Math.PI / 2, () => scrambleHolds(g, PITCH1.half * 2 - 0.2, b1.y1 - footY - 0.1, rng));
  // chalked stones and a coil of rope at the foot, a cairn to say "here"
  for (let i = 0; i < 5; i++) g.ico(0.35 + rng.range(0, 0.3), 1, { at: [PITCH1.x + 1.2 + rng.range(0, 1.5), terrain.h(PITCH1.x + 1.8, 85.4 + i * 0.3) + 0.15, 85.2 + i * 0.3], color: 0xbdb19a, layer: T.ROCK, lump: 0.2, seed: i, ...N });
  g.torus(0.38, 0.07, 6, 16, { at: [PITCH1.x + 1.4, footY + 0.08, 92.8], rot: [Math.PI / 2, 0, 0], color: 0xa78c65, layer: T.CANVAS, ...N });
  // pitch two: an iron-strapped timber ladder up the second bench
  g.at(PITCH2.x, b1.y1, PITCH2.z, Math.PI / 2, () => accessLadder(g, b2.y1 - b1.y1));
  // the mouth: a timber adit set into the cut, dark behind; the cage that rides up to the workings waits in there
  const my = MOUTH.y;
  for (const s of [-1, 1]) {
    const z = MOUTH.z + s * 3.3;
    g.box(0.5, 5.6, 0.5, { at: [LIFT_X + 0.6, my + 2.8, z], color: OAK, layer: T.TIMBER, col: true, uvScale: 0.5, bevel: 0.04 });
    g.box(0.36, 0.36, 2.0, { at: [LIFT_X + 0.6, my + 4.6, z - s * 0.8], rot: [s * 0.7, 0, 0], color: OAK_DARK, layer: T.TIMBER, ...N });
    g.box(2.6, 13.9, 1.6, { at: [LIFT_X - 0.9, my - 0.75, z + s * 0.95], color: ROCK, layer: T.ROCK, col: true, uvScale: 0.3, bevel: 0.15, grad: 0.7 });
  }
  g.box(2.4, 5.7, 6.9, { at: [LIFT_X - 1.25, my + 2.85, MOUTH.z], color: 0x15120f, layer: T.ROCK, col: true, uvScale: 0.5 });
  for (let z = MOUTH.z - 2.6; z <= MOUTH.z + 2.7; z += 0.65) g.box(0.07, 4.4, 0.07, { at: [LIFT_X - 0.4, my + 2.2, z], color: IRON, layer: T.METAL, ...N });
  g.box(0.1, 0.12, 5.6, { at: [LIFT_X - 0.4, my + 4.4, MOUTH.z], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.14, 0.18, 0.36, 8, { at: [LIFT_X - 0.2, my + 4.2, MOUTH.z], color: 0xffc777, emit: 1.6, ...N });
  addPool(LIFT_X + 0.6, my + 3.9, MOUTH.z, 1, 0.75, 0.45, 4, 9);
  g.box(0.62, 0.62, 8.0, { at: [LIFT_X + 0.6, my + 5.85, MOUTH.z], color: OAK_DARK, layer: T.TIMBER, uvScale: 0.5, bevel: 0.05, ...N });
  g.box(3.4, 1.6, 8.6, { at: [LIFT_X - 1.0, my + 6.9, MOUTH.z], color: ROCK, layer: T.ROCK, uvScale: 0.28, bevel: 0.2, ...N });
  g.push().translate(LIFT_X + 0.92, my + 5.85, MOUTH.z); g.rotateY(Math.PI / 2); pixelText(g, 'HIGH WORKINGS', 0.05, { color: 0xf0dcb0, emit: 0.5 }); g.pop();
  // lanterns either side of the mouth, and the landing's edge
  for (const s of [-1, 1]) {
    g.cyl(0.13, 0.17, 0.42, 8, { at: [LIFT_X + 0.95, my + 3.6, MOUTH.z + s * 3.3], color: 0xffc777, emit: 1.6, ...N });
    g.box(0.3, 0.1, 0.3, { at: [LIFT_X + 0.95, my + 3.88, MOUTH.z + s * 3.3], color: IRON, layer: T.METAL, ...N });
  }
  for (let z = b2.z0 + 0.4; z < b2.z1; z += 1.1) g.box(0.18, 0.12, 0.9, { at: [b2.x1 - 0.12, my + 0.08, z + 0.45], color: 0xd4b04a, layer: T.STRIPE, ...N });
  // the foot: a board says what is up there, crates and a winch the quarry left
  g.at(MOUTH.foot.x + 1.6, terrain.h(MOUTH.foot.x + 1.6, 85.2), 85.2, Math.PI / 2 + 0.35, () => courseBoard(g, 'THE HIGH WORKINGS', ['QUARRY DUNGEON  ·  LEVELS 8-9', 'CLIMB TO THE MOUTH'], { color: 0xd8a15a }));
  for (const [x, z, n] of [[133.4, 95.6, 2], [134.6, 94.2, 1]] as const) for (let i = 0; i < n; i++)
    crate(g, 1.05, { x, y: terrain.h(x, z) + i * 1.05, z, ry: x * 0.4 + i * 0.5, color: i % 2 ? 0xb98548 : 0xad8e68, alt: i % 2 === 0, col: i === 0 });
  barrel(g, 0.9, { x: 132.6, z: 84.8, y: terrain.h(132.6, 84.8), col: false });
}

// ---------------------------------------------------------------------------------------------
// inside
// ---------------------------------------------------------------------------------------------
function buildWindingRoom(g: Geo, roof: Geo) {
  const r = R1, th = 1.2, w = r.x1 - r.x0, d = r.z1 - r.z0, cz = (r.z0 + r.z1) / 2;
  // floor: a stone sole under oak boards, open over the counterweight's well
  const W = { x0: CAGE.x - CAGE.well, x1: CAGE.x + CAGE.well, z0: CAGE.z - CAGE.well, z1: CAGE.z + CAGE.well };
  const around = (x0: number, x1: number, z0: number, z1: number, f: (x: number, z: number, a: number, b: number) => void) => {
    f((x0 + W.x0) / 2, (z0 + z1) / 2, W.x0 - x0, z1 - z0); f((W.x1 + x1) / 2, (z0 + z1) / 2, x1 - W.x1, z1 - z0);
    f((W.x0 + W.x1) / 2, (z0 + W.z0) / 2, W.x1 - W.x0, W.z0 - z0); f((W.x0 + W.x1) / 2, (W.z1 + z1) / 2, W.x1 - W.x0, z1 - W.z1);
  };
  around(r.x0 - th, r.x1 + th, r.z0 - th, r.z1 + th, (x, z, a, b) => g.box(a, 1.2, b, { at: [x, -0.6, z], color: 0x6f665a, layer: T.CONCRETE, col: true, uvScale: 0.3 }));
  around(r.x0, r.x1, r.z0, r.z1, (x, z, a, b) => g.box(a, 0.06, b, { at: [x, 0.03, z], color: 0x9b7a55, layer: T.PLANKS, uvScale: 0.42, ...N }));
  // the well: a brick-lined shaft the cage sinks into as the hoist rises, fenced at the top
  const wd = CAGE.depth, wc = (W.x0 + W.x1) / 2, wz = (W.z0 + W.z1) / 2, ww = W.x1 - W.x0;
  g.box(ww + 0.8, 0.4, ww + 0.8, { at: [wc, -wd - 0.2, wz], color: 0x4f4840, layer: T.CONCRETE, col: true });
  for (const s of [-1, 1]) {
    g.box(0.4, wd, ww + 0.8, { at: [wc + s * (ww / 2 + 0.2), -wd / 2, wz], color: BRICK, layer: T.REDBRICK, col: true, uvScale: 0.4 });
    g.box(ww, wd, 0.4, { at: [wc, -wd / 2, wz + s * (ww / 2 + 0.2)], color: BRICK, layer: T.REDBRICK, col: true, uvScale: 0.4 });
    g.box(ww + 0.3, 0.1, 0.1, { at: [wc, 1.1, wz + s * (ww / 2 + 0.1)], color: 0xd4b04a, layer: T.STRIPE, ...N });
    g.box(0.1, 0.1, ww + 0.3, { at: [wc + s * (ww / 2 + 0.1), 1.1, wz], color: 0xd4b04a, layer: T.STRIPE, ...N });
    g.colBox(ww + 0.3, 1.5, 0.12, { at: [wc, 0.75, wz + s * (ww / 2 + 0.1)] });
    g.colBox(0.12, 1.5, ww + 0.3, { at: [wc + s * (ww / 2 + 0.1), 0.75, wz] });
    for (const t of [-1, 1]) g.box(0.1, 1.1, 0.1, { at: [wc + s * (ww / 2 + 0.1), 0.55, wz + t * (ww / 2 + 0.1)], color: IRON, layer: T.METAL, ...N });
  }
  // whitewashed walls on a brick plinth, oak posts every bay
  wallX(g, r.x0 - th / 2, th, r.z0, r.z1 + th, 0, r.h, PLASTER, T.PLASTER);
  wallX(g, r.x1 + th / 2, th, r.z0, r.z1 + th, 0, r.h, PLASTER, T.PLASTER);
  wallZ(g, r.z1 + th / 2, th, r.x0 - th, r.x1 + th, 0, r.h, noLift('workings') ? [{ x: 0, w: 5, y: 0, h: 5 }] : [], PLASTER, T.PLASTER);
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    g.box(0.2, 1.1, d, { at: [face - s * 0.1, 0.55, cz], color: BRICK, layer: T.REDBRICK, uvScale: 0.4, ...N });
    for (let z = r.z0 + 2; z <= r.z1 - 1; z += 4) g.box(0.34, r.h, 0.42, { at: [face - s * 0.17, r.h / 2, z], color: OAK, layer: T.TIMBER, uvScale: 0.5, ...N });
    g.box(0.3, 0.36, d, { at: [face - s * 0.15, 4.4, cz], color: OAK_DARK, layer: T.TIMBER, uvScale: 0.5, ...N });
  }
  if (noLift('workings')) for (const s of [-1, 1]) g.box(w / 2 - 2.5, 1.1, 0.2, { at: [s * (w / 4 + 1.25), 0.55, r.z1 - 0.1], color: BRICK, layer: T.REDBRICK, uvScale: 0.4, ...N });
  else g.box(w, 1.1, 0.2, { at: [0, 0.55, r.z1 - 0.1], color: BRICK, layer: T.REDBRICK, uvScale: 0.4, ...N });
  // the gallery along the north wall, on oak joists and two posts
  g.box(w, 0.4, r.galleryZ - r.z0, { at: [0, r.gallery - 0.2, (r.z0 + r.galleryZ) / 2], color: 0x8e6e4c, layer: T.PLANKS, col: true, uvScale: 0.45 });
  for (let x = r.x0 + 1; x < r.x1; x += 2.2) g.box(0.24, 0.42, r.galleryZ - r.z0, { at: [x, r.gallery - 0.6, (r.z0 + r.galleryZ) / 2], color: OAK_DARK, layer: T.TIMBER, ...N });
  for (const x of [-3.6, 4.2, 9.6]) g.box(0.4, r.gallery - 0.4, 0.4, { at: [x, (r.gallery - 0.4) / 2, r.galleryZ - 0.3], color: OAK, layer: T.TIMBER, col: true, uvScale: 0.5 });
  // the gallery rail, open over the hoist
  const rail = (x0: number, x1: number) => {
    g.box(x1 - x0, 0.1, 0.12, { at: [(x0 + x1) / 2, r.gallery + 1.05, r.galleryZ - 0.08], color: OAK, layer: T.TIMBER, ...N });
    for (let x = x0 + 0.1; x <= x1; x += 1.4) g.box(0.1, 1.05, 0.1, { at: [x, r.gallery + 0.52, r.galleryZ - 0.08], color: OAK_DARK, layer: T.TIMBER, ...N });
    g.colBox(x1 - x0, 1.4, 0.14, { at: [(x0 + x1) / 2, r.gallery + 0.7, r.galleryZ - 0.08] });
  };
  rail(r.x0, HOIST.x - HOIST.half - 0.05); rail(HOIST.x + HOIST.half + 0.05, noLift('workings') ? 8.5 : r.x1);   // (the travel version's stairs come up at the east end)
  // the hoist's frame: four posts under a cross-head, the head beam over to the well's rope with its sheaves
  const hp = HOIST.half + 0.3;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.3, HEAD, 0.3, { at: [HOIST.x + sx * hp, HEAD / 2, HOIST.z + sz * hp], color: OAK, layer: T.TIMBER, col: sz > 0, uvScale: 0.5 });
  for (const sx of [-1, 1]) g.box(0.4, 0.5, hp * 2 + 0.4, { at: [HOIST.x + sx * hp, HEAD + 0.25, HOIST.z], color: OAK_DARK, layer: T.TIMBER, ...N });
  const hx0 = HOIST.x - hp - 0.2, hx1 = CAGE.x + CAGE.rope + 0.25;
  g.box(hx1 - hx0, 0.5, 0.5, { at: [(hx0 + hx1) / 2, HEAD + 0.25, HOIST.z], color: OAK_DARK, layer: T.TIMBER, ...N });
  g.box(0.3, HEAD, 0.3, { at: [hx1 - 0.15, HEAD / 2, HOIST.z - 1.6], color: OAK, layer: T.TIMBER, col: true, uvScale: 0.5 });
  g.box(0.25, 0.25, 1.7, { at: [hx1 - 0.15, HEAD + 0.1, HOIST.z - 0.8], color: OAK_DARK, layer: T.TIMBER, ...N });
  for (const x of [HOIST.x, CAGE.x + CAGE.rope]) g.at(x, HEAD - 0.1, HOIST.z, 0, () => { g.rotateY(Math.PI / 2); g.rotateZ(Math.PI / 2); gear(g, 0.6, 14, 0.16, BRASS, { spokes: true, ring: true }); });
  g.box(3.6, 0.06, 3.6, { at: [HOIST.x, 0.04, HOIST.z], color: 0xd4b04a, layer: T.STRIPE, uvScale: 0.6, ...N });
  // the load board: what the counterweight must weigh (its six lamps light from world/workings.ts)
  g.box(0.16, BOARD.y + 0.6, 0.16, { at: [BOARD.x + 1.1, (BOARD.y + 0.6) / 2, BOARD.z - 0.1], color: IRON, layer: T.METAL, col: true });
  g.box(0.16, BOARD.y + 0.6, 0.16, { at: [BOARD.x - 1.1, (BOARD.y + 0.6) / 2, BOARD.z - 0.1], color: IRON, layer: T.METAL, col: true });
  g.box(2.5, 1.3, 0.1, { at: [BOARD.x, BOARD.y + 0.1, BOARD.z - 0.1], color: 0x3c3a36, layer: T.METAL, bevel: 0.02, ...N });
  g.push().translate(BOARD.x, BOARD.y + 0.42, BOARD.z - 0.03); pixelText(g, 'HOIST LOAD 6 T', 0.045, { color: 0xffd27a, emit: 0.6 }); g.pop();
  // the jib crane's mast on its plinth (the boom and hook move: world/workings.ts)
  g.cyl(1.3, 1.5, 0.5, 16, { at: [MAST.x, 0.25, MAST.z], color: 0x8a8478, layer: T.CONCRETE, col: true });
  g.cyl(0.32, 0.4, MAST.boomY + 0.6, 12, { at: [MAST.x, (MAST.boomY + 0.6) / 2, MAST.z], color: IRON, layer: T.METAL, col: true });
  g.torus(0.55, 0.08, 6, 18, { at: [MAST.x, MAST.boomY - 0.4, MAST.z], rot: [Math.PI / 2, 0, 0], color: BRASS, layer: T.METAL, ...N });
  // the bays: a painted square and the block's tons on the boards beside it
  for (const b of BAYS) {
    g.box(1.9, 0.04, 1.9, { at: [b.x, 0.07, b.z], color: 0x3e3b36, layer: T.METAL, ...N });
    for (const s of [-1, 1]) {
      g.box(1.9, 0.05, 0.1, { at: [b.x, 0.09, b.z + s * 0.95], color: 0xd4b04a, layer: T.STRIPE, ...N });
      g.box(0.1, 0.05, 1.9, { at: [b.x + s * 0.95, 0.09, b.z], color: 0xd4b04a, layer: T.STRIPE, ...N });
    }
  }
  // the ceiling: boards over trusses, the lamps hung from the tie beams
  roof.box(w + 2, 0.4, d + 2, { at: [0, r.h + 0.2, cz], color: 0x6b513a, layer: T.PLANKS, uvScale: 0.4 });
  for (let z = r.z0 + 2; z <= r.z1 - 1; z += 4) {
    roof.box(w, 0.5, 0.42, { at: [0, r.h - 1.6, z], color: OAK, layer: T.TIMBER, uvScale: 0.5 });
    for (const s of [-1, 1]) roof.beam([s * (w / 2 - 0.3), r.h - 1.6, z], [s * 2.2, r.h - 0.1, z], 0.32, 0.3, { color: OAK_DARK, layer: T.TIMBER });
  }
  // the lamps hang outside the jib's sweep (radius MAST.boom about the mast)
  for (const [x, z] of [[-8, 95], [8, 95], [-9.2, 87.5], [9.2, 87.5], [noLift('workings') ? 5.6 : 8.4, 80], [0, 96.5]] as const) pendant(g, x, r.h - 1.85, z, 6.4, 0xffc06a, 0, 6.5, 13);
  pendant(g, 0, r.h - 1.85, 74, 6.0, 0xffc06a, 7, 5, 10);
  // the works' kit along the walls
  g.at(r.x1 - 0.8, 0, 93, -Math.PI / 2, () => workbench(g, 2.4));
  g.at(r.x0 + 0.8, 0, 93.5, Math.PI / 2, () => workbench(g, 2.0));
  for (const [x, z] of [[9.6, 97.6], [9.8, 79.5]] as const) barrel(g, 1, { x, z, col: false });
  for (let i = 0; i < 4; i++) sack(g, 1, { x: -9.6 + (i % 2) * 0.55, z: 97.8 - Math.floor(i / 2) * 0.5, y: i > 1 ? 0.3 : 0 });
  if (!noLift('workings')) { crate(g, 1.1, { x: 9.5, z: 88.5, ry: 0.3, col: false }); crate(g, 1.1, { x: 9.5, y: 1.1, z: 88.5, ry: 0.7, alt: true, col: false }); }
  // what is through the gallery door
  g.push().translate(DOOR12.x, DOOR12.y + DOOR12.h + 1.1, r.z0 + 0.06); pixelText(g, 'THE BENCHES', 0.1, { color: 0xe8d4a8, emit: 0.3 }); g.pop();
  g.push().translate(0, 7.8, r.z1 - 0.06); g.rotateY(Math.PI); pixelText(g, 'WINDING ROOM', 0.12, { color: 0xe8d4a8, emit: 0.3 }); g.pop();
}

function buildBenches(g: Geo, roof: Geo) {
  const r = R2, th = 1.4, cz = (r.z0 + r.z1) / 2, d = r.z1 - r.z0;
  // the floor of the pit and the stone it is cut from
  g.box(r.x1 - r.x0 + th * 2, 1.2, d, { at: [0, -0.6, cz], color: 0x6a6258, layer: T.CONCRETE, col: true, uvScale: 0.3 });
  g.box(r.x1 - r.pitX, 0.06, d, { at: [(r.pitX + r.x1) / 2, 0.03, cz], color: 0x7d7466, layer: T.GRAVEL, uvScale: 0.5, ...N });
  // the benches: each a block of sandstone up to its top, its face cut with drill lines, its edge on the pit painted
  for (const [i, b] of BENCHES.entries()) {
    const w = r.pitX - r.x0, bx = (r.x0 + r.pitX) / 2, bz = (b.z0 + b.z1) / 2, bd = b.z1 - b.z0;
    g.box(w, b.y, bd, { at: [bx, b.y / 2, bz], color: i % 2 ? SAND : 0xae967a, layer: T.ROCK, col: true, uvScale: 0.25, grad: 0.65 });
    g.box(w - 0.2, 0.08, bd - 0.1, { at: [bx, b.y + 0.03, bz], color: GRAVEL, layer: T.GRAVEL, uvScale: 0.55, ...N });
    for (let y = 1.6; y < b.y - 0.5; y += 1.7) g.box(0.06, 0.07, bd, { at: [r.pitX + 0.02, y, bz], color: SAND_DARK, layer: T.ROCK, ...N });
    for (let z = b.z0 + 0.3; z < b.z1 - 0.2; z += 1.2) g.box(0.32, 0.05, 0.7, { at: [r.pitX - 0.2, b.y + 0.08, z + 0.35], color: 0xd4b04a, layer: T.STRIPE, ...N });
    // the face up to the next bench: drill lines across it
    if (i > 0) for (let x = r.x0 + 0.6; x < r.pitX; x += 0.6) g.box(0.05, Math.min(2.2, b.y - BENCHES[i - 1].y - 0.2), 0.05, { at: [x, b.y - 1.2, b.z1 + 0.02], color: SAND_DARK, layer: T.ROCK, ...N });
    // the stair up from this bench to the next, against the west wall
    const next = BENCHES[i + 1];
    if (next) {
      const sw = 2.4, sx = r.x0 + sw / 2;
      g.at(sx, b.y, b.z0 + 6.3, 0, () => stairs(g, sw, next.y - b.y, 6.3, 0xb7a185, T.ROCK));
      g.box(0.12, 1.0, 6.4, { at: [sx + sw / 2 + 0.05, b.y + (next.y - b.y) / 2 + 0.9, b.z0 + 3.15], rot: [Math.atan2(next.y - b.y, 6.3), 0, 0], color: IRON, layer: T.METAL, ...N });
      flood(g, r.x0 + 0.5, b.y, b.z0 + 7.4, Math.PI / 2 + 0.4, 0xe4ecff, 6.5, 14);
      // what the crew left at the foot of the next face: a ladder, drill steels, sacks and a barrel (none solid)
      g.at(-4 + i * 1.3, b.y, b.z0 + 0.95, 0, () => ladderProp(g, next.y - b.y + 0.7));
      for (let k = 0; k < 3; k++) g.cyl(0.025, 0.025, 2.6 + k * 0.3, 5, { at: [0.6 + k * 0.22 - i, b.y + 1.25, b.z0 + 0.42], rot: [-0.24, 0, (k - 1) * 0.06], color: IRON, layer: T.METAL, ...N });
      sack(g, 0.95, { x: -1.6 - i, z: b.z0 + 0.6, y: b.y }); sack(g, 0.85, { x: -2.2 - i, z: b.z0 + 0.75, y: b.y });
      barrel(g, 0.9, { x: -7 + i * 0.8, z: b.z0 + 0.8, y: b.y, col: false });
    }
  }
  flood(g, r.x0 + 0.6, BENCHES[3].y, 40, Math.PI / 2 + 0.3, 0xe4ecff, 6.5, 14);
  // the walls: raw rock to the roof
  wallX(g, r.x0 - th / 2, th, r.z0 - 1.6, r.z1 + 1.6, 0, r.top, ROCK, T.ROCK);
  wallX(g, r.x1 + th / 2, th, r.z0 - 1.6, r.z1 + 1.6, 0, r.top, ROCK, T.ROCK);
  for (const [z, y0, y1] of [[48, 2, 6], [60, 1, 3.5], [66, 3, 8]] as const) g.box(0.5, y1 - y0, 2.4, { at: [r.x1 - 0.2, (y0 + y1) / 2, z], color: ROCK_DARK, layer: T.ROCK, uvScale: 0.3, bevel: 0.12, ...N });
  // beds in the raw rock: harder courses stand proud of both walls, each running for a stretch and stopping
  const beds = new Rng(4127);
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    for (let yb = 3.2; yb < r.top - 1.5; yb += beds.range(2.6, 4.2)) {
      let z = r.z0 - 1 + beds.range(0, 4);
      while (z < r.z1) {
        const z1 = Math.min(r.z1 + 1, z + beds.range(6, 14)), out = s < 0 ? beds.range(0.14, 0.26) : beds.range(0.25, 0.55);
        g.box(out * 2, beds.range(0.9, 1.9), z1 - z, { at: [face, yb + beds.range(-0.3, 0.3), (z + z1) / 2], color: beds.chance(0.5) ? ROCK_DARK : ROCK, layer: T.ROCK, uvScale: 0.3, bevel: 0.05, grad: 0.6, ...N });
        z = z1 + beds.range(1.5, 5);
      }
    }
  }
  // the pit wall is shored: oak props on two walers
  for (let z = r.z0 + 3; z < r.z1 - 1; z += 5.6) g.box(0.32, 10, 0.32, { at: [r.x1 - 0.2, 5, z], color: OAK, layer: T.TIMBER, uvScale: 0.5, ...N });
  for (const yy of [4.8, 9.2]) g.box(0.24, 0.3, d - 3, { at: [r.x1 - 0.44, yy, cz], color: OAK_DARK, layer: T.TIMBER, uvScale: 0.5, ...N });
  // two warm lamps hang over the pit from the tie bars, against the benches' cold floods
  for (const z of [44, 58]) pendant(g, 7.6, r.top - 1.35, z, 12, 0xffc06a, 0, 7, 16);
  // the pit: a red lamp to say "down here", a broken tub, spoil
  g.cyl(0.18, 0.18, 0.3, 8, { at: [r.x1 - 0.4, 3.2, 52], color: 0xff5a3a, emit: 1.8, ...N });
  addPool(X + r.x1 - 1.2, Y + 3.2, 52, 1, 0.35, 0.2, 4, 12);
  g.at(8.5, 0, 45, 0.5, () => {
    g.box(1.6, 0.9, 1.0, { at: [0, 0.75, 0], color: 0x6a5a48, layer: T.METAL, bevel: 0.05, ...N });
    for (const s of [-1, 1]) g.cyl(0.28, 0.28, 0.1, 10, { at: [s * 0.55, 0.28, 0.55], rot: [Math.PI / 2, 0, 0], color: IRON, layer: T.METAL, ...N });
  });
  for (let i = 0; i < 9; i++) g.ico(0.4 + (i % 3) * 0.25, 0, { at: [5 + (i * 1.37) % 6, 0.25, 40 + i * 3.1], color: i % 2 ? SAND : ROCK_DARK, layer: T.ROCK, lump: 0.25, seed: i, ...N });
  // the ladder out of the pit, up the first bench's face
  g.at(PIT_LADDER.x, 0, PIT_LADDER.z, Math.PI / 2, () => accessLadder(g, BENCHES[0].y));
  flood(g, r.x1 - 0.6, 0, 68.5, -Math.PI / 2 - 0.5, 0xe4ecff, 5, 12);
  // the roof: rock, with two iron tie bars
  roof.box(r.x1 - r.x0 + 3, 1.0, d + 3, { at: [0, r.top + 0.5, cz], color: ROCK_DARK, layer: T.ROCK, uvScale: 0.22 });
  for (const z of [44, 58]) roof.box(r.x1 - r.x0, 0.3, 0.3, { at: [0, r.top - 1.2, z], color: IRON, layer: T.METAL });
  // the end walls (the south one is the Winding Room's north wall; the north one is the Crown's south)
  wallZ(g, (R1.z0 + r.z1) / 2, R1.z0 - r.z1, r.x0 - th, r.x1 + th, 0, r.top, [{ ...DOOR12 }], 0xb8a689, T.ROCK);
  doorFrame(g, DOOR12, 1, OAK, T.TIMBER, R1.z0 - r.z1);
  doorFrame(g, DOOR12, -1, 0x9f8a6e, T.ROCK, R1.z0 - r.z1);
  wallZ(g, (R3.z1 + r.z0) / 2, r.z0 - R3.z1, R3.x0 - th, R3.x1 + th, 0, R3.y + R3.h, [{ ...DOOR23 }], 0xb8a689, T.ROCK);
  doorFrame(g, DOOR23, 1, 0x9f8a6e, T.ROCK, r.z0 - R3.z1);
  g.push().translate(DOOR23.x, DOOR23.y + DOOR23.h + 1.2, r.z0 + 0.06); pixelText(g, 'THE CROWN', 0.1, { color: 0xe8d4a8, emit: 0.3 }); g.pop();
}

function buildCrown(g: Geo, roof: Geo) {
  const r = R3, th = 1.4, y = r.y, w = r.x1 - r.x0, d = r.z1 - r.z0, cz = (r.z0 + r.z1) / 2;
  g.box(w + th * 2, 1.2, d, { at: [0, y - 0.6, cz], color: 0x6a6258, layer: T.CONCRETE, col: true, uvScale: 0.3 });
  g.box(w, 0.06, d, { at: [0, y + 0.03, cz], color: PAVER, layer: T.PAVER, uvScale: 0.32, ...N });
  // the hall: dressed ashlar with pilasters, the crane's rails on corbels along both long walls
  wallX(g, r.x0 - th / 2, th, r.z0 - th, r.z1, y, y + r.h, ASHLAR, T.FREESTONE);
  wallX(g, r.x1 + th / 2, th, r.z0 - th, r.z1, y, y + r.h, ASHLAR, T.FREESTONE);
  wallZ(g, r.z0 - th / 2, th, r.x0 - th, r.x1 + th, y, y + r.h, [], ASHLAR, T.FREESTONE);
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    for (let z = r.z0 + 3; z < r.z1; z += 5) {
      g.box(0.6, r.h, 0.9, { at: [face - s * 0.3, y + r.h / 2, z], color: ASHLAR_DARK, layer: T.FREESTONE, uvScale: 0.35, ...N });
      g.box(1.0, 0.7, 1.0, { at: [face - s * 0.5, y + 8.1, z], color: ASHLAR_DARK, layer: T.FREESTONE, bevel: 0.06, ...N });
      g.cyl(0.14, 0.18, 0.4, 8, { at: [face - s * 0.75, y + 3.6, z], color: 0x7fe0d4, emit: 1.5, ...N });
      g.box(0.36, 0.5, 0.36, { at: [face - s * 0.62, y + 3.25, z], color: IRON, layer: T.METAL, ...N });
      addPool(X + face - s * 1.4, Y + y + 3.6, z, 0.5, 0.88, 0.83, 4.5, 11);
    }
    g.box(0.5, 0.5, d, { at: [face - s * 0.55, y + 8.7, cz], color: IRON, layer: T.METAL, ...N });
    g.box(0.16, 0.16, d, { at: [face - s * 0.55, y + 9.03, cz], color: 0x9aa0a4, layer: T.METAL, ...N });
    g.box(0.25, 1.0, d, { at: [face - s * 0.13, y + 0.5, cz], color: 0x8a8070, layer: T.FREESTONE, uvScale: 0.4, ...N });
  }
  // the roof: a flat ceiling on stone ribs
  roof.box(w + 3, 0.8, d + 3, { at: [0, y + r.h + 0.4, cz], color: 0x8c8170, layer: T.FREESTONE, uvScale: 0.25 });
  for (let z = r.z0 + 3; z < r.z1; z += 5) roof.box(w, 0.7, 0.6, { at: [0, y + r.h - 0.35, z], color: ASHLAR_DARK, layer: T.FREESTONE });
  // the chest's plinth, the threshold of the way out, the warm braziers by it
  g.box(2.6, 0.5, 1.9, { at: [0, y + 0.25, 11], color: 0x55524c, layer: T.METAL, bevel: 0.08, col: true });
  for (const s of [-1, 1]) {
    g.cyl(0.45, 0.32, 0.9, 10, { at: [s * 3.6, y + 0.45, 7.6], color: IRON, layer: T.METAL, col: true });
    g.cyl(0.36, 0.36, 0.12, 10, { at: [s * 3.6, y + 0.95, 7.6], color: 0xff9a45, emit: 2.0, ...N });
    addPool(X + s * 3.6, Y + y + 1.6, 7.6, 1, 0.6, 0.3, 4.5, 10);
  }
  // a centre lamp ring hung from the middle rib, over where the fight goes
  g.torus(3.2, 0.07, 6, 28, { at: [0, y + 9.6, 20], rot: [Math.PI / 2, 0, 0], color: IRON, layer: T.METAL, ...N });
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.cyl(0.1, 0.08, 0.3, 6, { at: [3.2 * Math.cos(a), y + 9.35, 20 + 3.2 * Math.sin(a)], color: 0xffe2b0, emit: 1.5, ...N }); }
  addPool(X, Y + y + 9.3, 20, 1, 0.9, 0.75, 8, 18);
  g.push().translate(0, y + 10.6, r.z0 + 0.06); pixelText(g, 'THE CROWN', 0.14, { color: 0xe8d4a8, emit: 0.3 }); g.pop();
  // the north wall: the way out is a cage, so its winding sheave hangs over the arch with both ropes down behind
  // it, between two pilasters; the plinth and a string course at the crane rails' height carry round, and a
  // banner hangs in each outer bay
  const nz = r.z0;
  g.box(w, 1.0, 0.25, { at: [0, y + 0.5, nz + 0.13], color: 0x8a8070, layer: T.FREESTONE, uvScale: 0.4, ...N });
  g.box(w, 0.5, 0.3, { at: [0, y + 8.7, nz + 0.15], color: ASHLAR_DARK, layer: T.FREESTONE, uvScale: 0.35, ...N });
  for (const s of [-1, 1]) {
    g.box(0.9, r.h, 0.6, { at: [s * 6.2, y + r.h / 2, nz + 0.3], color: ASHLAR_DARK, layer: T.FREESTONE, uvScale: 0.35, ...N });
    g.box(1.0, 0.7, 1.0, { at: [s * 6.2, y + 8.1, nz + 0.5], color: ASHLAR_DARK, layer: T.FREESTONE, bevel: 0.06, ...N });
    g.box(2.7, 0.12, 0.12, { at: [s * 10.2, y + 8.2, nz + 0.22], color: IRON, layer: T.METAL, ...N });
    g.push().translate(s * 10.2, y + 8.14, nz + 0.22); cloth(g, 5.4, 2.3, 0x764a36, 'banner', 0, 0xc7a875); g.pop();
    g.box(0.05, y + 6.6 - (y + 3.0), 0.05, { at: [s * 1.36, y + 4.8, nz + 0.75], color: 0x2e2a26, layer: T.METAL, ...N });
  }
  g.at(0, y + 6.6, nz + 0.75, 0, () => gear(g, 1.5, 18, 0.22, BRASS, { spokes: true, ring: true }));
  g.box(0.6, 0.6, 0.8, { at: [0, y + 6.6, nz + 0.4], color: IRON, layer: T.METAL, bevel: 0.05, ...N });
}

/** Static shell. */
export function buildWorkingsShell(game: Game) {
  buildApproach(game);
  const g = game.chunks.named('workings'), roof = game.chunks.named('workings_roof');
  g.at(X, Y, 0, 0, () => {
    roof.push().translate(X, Y, 0);
    buildWindingRoom(g, roof);
    buildBenches(g, roof);
    buildCrown(g, roof);
    roof.pop();
  });
  // the lamp bake lays this interior's light on its own floors
  SKY_FLOORS.push((x, z) => {
    const lx = x - X;
    if (lx < R3.x0 - 2 || lx > R3.x1 + 2 || z < R3.z0 - 2 || z > R1.z1 + 2) return null;
    return Y + floorAt(lx, z);
  });
}
