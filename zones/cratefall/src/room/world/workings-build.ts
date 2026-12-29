import * as THREE from 'three';
import { Rng } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { addPool, SKY_FLOORS } from '../gfx/lighting.ts';
import { Geo } from '../gfx/geo.ts';
import { worldMat } from '../gfx/material.ts';
import { T } from '../gfx/textures.ts';
import { WORKINGS, WORKINGS_MOUTH } from './layout.ts';
import { plumbLine } from './yard-instruments.ts';
import { barrel, cloth, crate, pixelText, sack, workbench } from './props.ts';
import { sheave, stoneArch } from './west/millwork.ts';
import { amber, ascentMark, bronze, clerestory, nameplate, stairIron, steel } from './workings-ironwork.ts';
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

const OAK = 0x8b5938, OAK_DARK = 0x50312a, PLASTER = 0xa3a8a2, IRON = 0x36444e, BRICK = 0x834631;
const SAND = 0x93816e, SAND_DARK = 0x68584e, GRAVEL = 0x968977, ASHLAR = 0x849495, LIMESTONE = 0xc7b393, PAVER = 0x847f78;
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
  if (face > 0) g.box(d.w, 0.06, wallTh + 0.3, { at: [d.x, d.y + 0.03, d.z], color: IRON, layer: T.METAL, ...N });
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
  stairIron(g, w, h, run, n);
  // Project the rise onto the ramp normal. Move the centre down that
  // normal by half the depth so the top stays put. The surplus below
  // the foot and behind the head lies inside the solid benches.
  const depth = h * Math.cos(ang);
  g.colBox(w, depth, len, { at: [0, h / 2 - depth / 2 * Math.cos(ang), -run / 2 - depth / 2 * Math.sin(ang)], rot: [ang, 0, 0] });
}

// ---------------------------------------------------------------------------------------------
// outside: the climb to the mouth
// ---------------------------------------------------------------------------------------------
function mouthRail(game: Game, g: Geo, z0: number, z1: number) {
  const x = PITCH2.x - .025, y = MOUTH.y, z = PITCH2.z, half = .9;
  // A running step from here clears the lower bench entirely. The ladder's
  // scripted mantle crosses the rail, so retract the section above its rungs.
  g.colBox(.14, 1.14, z1 - z0, { at: [x, y + .57, (z0 + z1) / 2] });
  for (const [a, b] of [[z0, z - half], [z + half, z1]]) {
    const mid = (a + b) / 2;
    for (const h of [.14, .58, 1.06]) g.box(.12, .13, b - a, { ...steel, at: [x, y + h, mid] });
    g.box(.13, .045, b - a, { ...bronze, at: [x, y + 1.13, mid] });
    const spans = Math.ceil((b - a) / 1.65);
    for (let j = 0; j <= spans; j++) {
      const p = a + (b - a) * j / spans;
      g.box(.16, 1.19, .15, { ...steel, at: [x, y + .59, p] });
      g.box(.18, .08, .17, { ...amber, at: [x, y + 1.17, p] });
    }
  }
  const bar = new Geo();
  for (const h of [.5, 1.03]) bar.box(.1, .16, half * 2, { ...bronze, at: [0, h, 0] });
  for (const s of [-1, 1]) bar.box(.1, 1.1, .1, { ...steel, at: [0, .55, s * .68] });
  for (let i = -2; i <= 2; i++) bar.box(.11, .16, .13, { ...steel, at: [0, 1.03, i * .26] });
  const gate = bar.mesh(worldMat());
  gate.position.set(x, y, z);
  game.scene.add(gate);
  let warned = false;
  game.triggers.add({
    x, y, z: (z0 + z1) / 2, half: [1.3, 1.5, (z1 - z0) / 2],
    onStay(dt) {
      const p = game.player;
      const open = p.mode?.name === 'ladder';
      gate.position.y = Math.max(y - 1.2, Math.min(y, gate.position.y + (open ? -6 : 6) * dt));
      if (!warned && !p.mode && p.grounded && p.vel.x > 0) {
        warned = true;
        game.hud.toast('Steep drop', 'warn', 'Use Climb down at the striped ladder gate');
      }
    },
    onExit() { gate.position.y = y; },
  });
}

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
  g.at(b1.x1+.046, b1.y1-.27, 91.21, Math.PI/2, () => plumbLine(g));
  g.at(129.21, b1.y1-.41, b1.z1+.052, 0, () => plumbLine(g));
  // pitch one: hand-cut stances and iron dogs up the first bench's face
  g.at(PITCH1.x + 0.02, footY, PITCH1.z, Math.PI / 2, () => scrambleHolds(g, PITCH1.half * 2 - 0.2, b1.y1 - footY - 0.1, rng));
  // chalked stones and a coil of rope at the foot, a cairn to say "here"
  for (let i = 0; i < 5; i++) g.ico(0.35 + rng.range(0, 0.3), 1, { at: [PITCH1.x + 1.2 + rng.range(0, 1.5), terrain.h(PITCH1.x + 1.8, 85.4 + i * 0.3) + 0.15, 85.2 + i * 0.3], color: 0xbdb19a, layer: T.ROCK, lump: 0.2, seed: i, ...N });
  g.torus(0.38, 0.07, 6, 16, { at: [PITCH1.x + 1.4, footY + 0.08, 92.8], rot: [Math.PI / 2, 0, 0], color: 0xa78c65, layer: T.CANVAS, ...N });
  // pitch two: an iron-strapped timber ladder up the second bench
  g.at(PITCH2.x, b1.y1, PITCH2.z, Math.PI / 2, () => accessLadder(g, b2.y1 - b1.y1));
  mouthRail(game, g, b2.z0, b2.z1);
  // Mark the zigzag from the scramble to the ladder. Keep the grips free.
  for (const s of [-1, 1]) {
    g.at(PITCH1.x + 0.05, b1.y1 - 1.1, PITCH1.z + s * 1.55, Math.PI / 2, () => ascentMark(g, 0.82));
    g.box(0.12, 0.15, 1.06, { ...bronze, at: [PITCH1.x, b1.y1 - 0.12, PITCH1.z + s * 0.64] });
  }
  g.at(PITCH2.x + 0.05, b1.y1 + 2, PITCH2.z - 1.12, Math.PI / 2, () => ascentMark(g, 0.88));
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
  // An exposed winding wheel crowns the cut, visible above both pitches.
  g.at(LIFT_X + 0.88, my + 7.8, MOUTH.z, Math.PI / 2, () => {
    g.box(0.54, 2.05, 0.54, { ...steel, at: [0, -0.84, -0.41] });
    for (const s of [-1, 1]) {
      g.beam([s * 2.65, -1.69, -0.33], [0, 0.15, -0.33], 0.26, 0.26, bronze);
      g.box(0.09, 1.66, 0.09, { ...steel, at: [s * 1.42, -0.83, 0] });
    }
    sheave(g, 1.55);
  });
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
  wallZ(g, r.z1 + th / 2, th, r.x0 - th, r.x1 + th, 0, r.h, [], PLASTER, T.PLASTER);
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    g.box(0.2, 1.1, d, { at: [face - s * 0.1, 0.55, cz], color: BRICK, layer: T.REDBRICK, uvScale: 0.4, ...N });
    for (let z = r.z0 + 2; z <= r.z1 - 1; z += 4) g.box(0.34, r.h, 0.42, { at: [face - s * 0.17, r.h / 2, z], color: OAK, layer: T.TIMBER, uvScale: 0.5, ...N });
    g.box(0.3, 0.36, d, { at: [face - s * 0.15, 4.4, cz], color: OAK_DARK, layer: T.TIMBER, uvScale: 0.5, ...N });
    for (let z = 78; z <= 98; z += 4) {
      const x = face - s * 0.2;
      g.box(0.52, 1.35, 0.66, { ...steel, at: [x, 0.68, z] });
      g.box(0.54, 0.14, 0.7, { ...bronze, at: [x, 1.34, z] });
      g.beam([x, 13.4, z], [x - s * 2.65, 16.9, z], 0.32, 0.42, { ...N, color: OAK_DARK, layer: T.TIMBER });
      if (z < 98) g.at(face, 8.5, z + 2, -s * Math.PI / 2, () => clerestory(g, 2.5, 6.6));
    }
  }
  g.box(w, 1.1, 0.2, { at: [0, 0.55, r.z1 - 0.1], color: BRICK, layer: T.REDBRICK, uvScale: 0.4, ...N });
  // Recessed mill bays behind the load board. The low value here keeps
  // the ropes and brass fastenings distinct from the sunlit upper gallery.
  g.box(w, 6.55, 0.15, { ...N, at: [0, 3.28, r.z0 + 0.075], color: 0x345462, layer: T.PLANKS, grad: 0.32 });
  for (const x of [-8.6, -4.3, 0, 4.3, 8.6]) {
    g.at(x, 4.54, r.z0 + 0.15, 0, () => clerestory(g, 2.9, 2.45));
    g.box(4.27, 0.24, 0.27, { ...steel, at: [x, 3.05, r.z0 + 0.32] });
  }
  // the gallery along the north wall, on oak joists and three posts
  g.box(w, 0.4, r.galleryZ - r.z0, { at: [0, r.gallery - 0.2, (r.z0 + r.galleryZ) / 2], color: 0x8e6e4c, layer: T.PLANKS, col: true, uvScale: 0.45 });
  for (let x = r.x0 + 1; x < r.x1; x += 2.2) g.box(0.24, 0.42, r.galleryZ - r.z0, { at: [x, r.gallery - 0.6, (r.z0 + r.galleryZ) / 2], color: OAK_DARK, layer: T.TIMBER, ...N });
  const girder = r.galleryZ - 0.3;
  g.box(w, 0.52, 0.54, { ...steel, at: [0, r.gallery - 0.97, girder] });
  g.box(w, 0.12, 0.64, { ...bronze, at: [0, r.gallery - 1.23, girder] });
  for (const x of [-3.6, 4.2, 9.6]) {
    g.box(0.4, r.gallery - 0.4, 0.4, { at: [x, (r.gallery - 0.4) / 2, girder], color: OAK, layer: T.TIMBER, col: true, uvScale: 0.5 });
    for (const s of [-1, 1]) {
      if (x > 9 && s > 0) continue;
      g.beam([x, 3.97, girder], [x + s * 2, 5.85, girder], 0.32, 0.32, { ...N, color: OAK, layer: T.TIMBER });
    }
    for (const h of [0.32, 3.95, 5.86]) g.box(0.56, h < 1 ? 0.64 : 0.27, 0.58, { ...steel, at: [x, h, girder] });
  }
  // the gallery rail, open over the hoist
  const rail = (x0: number, x1: number) => {
    g.box(x1 - x0, 0.1, 0.12, { at: [(x0 + x1) / 2, r.gallery + 1.05, r.galleryZ - 0.08], color: OAK, layer: T.TIMBER, ...N });
    for (let x = x0 + 0.1; x <= x1; x += 1.4) g.box(0.1, 1.05, 0.1, { at: [x, r.gallery + 0.52, r.galleryZ - 0.08], color: OAK_DARK, layer: T.TIMBER, ...N });
    g.colBox(x1 - x0, 1.4, 0.14, { at: [(x0 + x1) / 2, r.gallery + 0.7, r.galleryZ - 0.08] });
  };
  rail(r.x0, HOIST.x - HOIST.half - 0.05); rail(HOIST.x + HOIST.half + 0.05, r.x1);
  // the hoist's frame: four posts under a cross-head, the head beam over to the well's rope with its sheaves
  const hp = HOIST.half + 0.3;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.3, HEAD, 0.3, { at: [HOIST.x + sx * hp, HEAD / 2, HOIST.z + sz * hp], color: OAK, layer: T.TIMBER, col: sz > 0, uvScale: 0.5 });
  for (const sx of [-1, 1]) g.box(0.4, 0.5, hp * 2 + 0.4, { at: [HOIST.x + sx * hp, HEAD + 0.25, HOIST.z], color: OAK_DARK, layer: T.TIMBER, ...N });
  const hx0 = HOIST.x - hp - 0.2, hx1 = CAGE.x + CAGE.rope + 0.25;
  g.box(hx1 - hx0, 0.5, 0.5, { at: [(hx0 + hx1) / 2, HEAD + 0.25, HOIST.z], color: OAK_DARK, layer: T.TIMBER, ...N });
  g.box(0.3, HEAD, 0.3, { at: [hx1 - 0.15, HEAD / 2, HOIST.z - 1.6], color: OAK, layer: T.TIMBER, col: true, uvScale: 0.5 });
  g.box(0.25, 0.25, 1.7, { at: [hx1 - 0.15, HEAD + 0.1, HOIST.z - 0.8], color: OAK_DARK, layer: T.TIMBER, ...N });
  const ropeY = HEAD - 0.1, end = CAGE.x + CAGE.rope;
  for (const x of [HOIST.x - 1.5, HOIST.x + 1.5, end]) {
    g.at(x, ropeY, HOIST.z + 0.31, 0, () => sheave(g, 0.54));
    g.box(0.19, 0.19, 0.55, { ...steel, at: [x, ropeY, HOIST.z + 0.13] });
  }
  g.box(end - HOIST.x + 1.5, 0.065, 0.065, { ...steel, at: [(end + HOIST.x - 1.5) / 2, ropeY + 0.5, HOIST.z + 0.31] });
  for (const s of [-1, 1]) {
    const x = HOIST.x + hp * s, z = HOIST.z + hp;
    for (const y of [0.54, r.gallery + 0.48]) {
      g.box(0.44, 0.48, 0.85, { ...steel, at: [x, y, HOIST.z - hp + 0.24] });
      g.box(0.34, 0.29, 0.34, { ...bronze, at: [x, y, HOIST.z - 1.48] });
    }
    for (const y of [0.5, 4, 7, 10.6]) g.box(0.42, 0.31, 0.42, { ...bronze, at: [x, y, z] });
    g.beam([x, 10.1, z], [HOIST.x, HEAD, z], 0.26, 0.28, steel);
    g.at(x, 2.3, z + 0.15, 0, () => ascentMark(g, 0.62));
  }
  g.box(4.25, 0.46, 0.42, { ...steel, at: [HOIST.x, HEAD, HOIST.z + hp] });
  g.box(3.8, 0.3, 0.31, { ...steel, at: [HOIST.x, 9.8, HOIST.z + hp] });
  for (const s of [-1, 1]) g.box(0.21, 1.58, 0.24, { ...amber, at: [HOIST.x + hp * s, 8.55, HOIST.z + hp + 0.1] });
  addPool(X + HOIST.x, Y + 4.4, HOIST.z, 1, 0.58, 0.19, 5, 8);
  g.box(3.6, 0.06, 3.6, { at: [HOIST.x, 0.04, HOIST.z], color: 0xd4b04a, layer: T.STRIPE, uvScale: 0.6, ...N });
  // the load board: what the counterweight must weigh (its six lamps light from world/workings.ts)
  g.box(0.16, BOARD.y + 0.6, 0.16, { at: [BOARD.x + 1.1, (BOARD.y + 0.6) / 2, BOARD.z - 0.1], color: IRON, layer: T.METAL, col: true });
  g.box(0.16, BOARD.y + 0.6, 0.16, { at: [BOARD.x - 1.1, (BOARD.y + 0.6) / 2, BOARD.z - 0.1], color: IRON, layer: T.METAL, col: true });
  g.box(2.5, 1.3, 0.1, { at: [BOARD.x, BOARD.y + 0.1, BOARD.z - 0.1], color: 0x3c3a36, layer: T.METAL, bevel: 0.02, ...N });
  for (const s of [-1, 1]) g.box(2.64, 0.085, 0.18, { ...bronze, at: [BOARD.x, BOARD.y + 0.1 + s * 0.62, BOARD.z - 0.1] });
  g.push().translate(BOARD.x, BOARD.y + 0.42, BOARD.z - 0.03); pixelText(g, 'HOIST LOAD 6 T', 0.045, { color: 0xffd27a, emit: 0.6 }); g.pop();
  for (let i = 0; i < 6; i++) g.cyl(0.16, 0.16, 0.065, 10, { ...bronze, at: [BOARD.x + (i - 2.5) * 0.36, BOARD.y - 0.12, BOARD.z - 0.035], rot: [Math.PI / 2, 0, 0] });
  // the jib crane's mast on its plinth (the boom and hook move: world/workings.ts)
  g.cyl(1.3, 1.5, 0.5, 16, { at: [MAST.x, 0.25, MAST.z], color: 0x8a8478, layer: T.CONCRETE, col: true });
  g.cyl(0.32, 0.4, MAST.boomY + 0.6, 12, { at: [MAST.x, (MAST.boomY + 0.6) / 2, MAST.z], color: IRON, layer: T.METAL, col: true });
  g.torus(0.55, 0.08, 6, 18, { ...bronze, at: [MAST.x, MAST.boomY - 0.4, MAST.z], rot: [Math.PI / 2, 0, 0] });
  g.at(MAST.x, 0, MAST.z, 0, () => {
    g.cyl(0.54, 1.15, 0.88, 12, { ...steel, at: [0, 0.92, 0] });
    for (let i = 0; i < 8; i++) g.at(0, 0, 0, i * Math.PI / 4, () => {
      g.beam([0, 0.51, 1.18], [0, 1.54, 0.42], 0.125, 0.21, bronze);
      g.cyl(0.087, 0.087, 0.12, 6, { ...steel, at: [0, 0.55, 1.29] });
    });
    for (const y of [1.45, 1.73, 5, 8.5, 12]) g.cyl(0.56, 0.56, 0.18, 12, { ...bronze, at: [0, y, 0] });
    for (const s of [-1, 1]) g.box(0.09, 3.24, 0.12, { ...bronze, at: [s * 0.32, 3.36, 0.22] });
  });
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
  for (const [x, z] of [[-8, 94], [8, 94], [-9.2, 86], [9.2, 86], [8.4, 82], [0, 98]] as const) pendant(g, x, r.h - 1.85, z, 6.4, 0xffc06a, 0, 6.5, 13);
  pendant(g, 0, r.h - 1.85, 74, 6.0, 0xffc06a, 7, 5, 10);
  // the works' kit along the walls
  g.at(r.x1 - 0.8, 0, 93, -Math.PI / 2, () => workbench(g, 2.4));
  g.at(r.x0 + 0.8, 0, 93.5, Math.PI / 2, () => workbench(g, 2.0));
  for (const [x, z] of [[9.6, 97.6], [9.8, 79.5]] as const) barrel(g, 1, { x, z, col: false });
  for (let i = 0; i < 4; i++) sack(g, 1, { x: -9.6 + (i % 2) * 0.55, z: 97.8 - Math.floor(i / 2) * 0.5, y: i > 1 ? 0.3 : 0 });
  crate(g, 1.1, { x: 9.5, z: 88.5, ry: 0.3, col: false }); crate(g, 1.1, { x: 9.5, y: 1.1, z: 88.5, ry: 0.7, alt: true, col: false });
  // what is through the gallery door
  g.at(DOOR12.x, DOOR12.y + DOOR12.h + 1.1, r.z0, 0, () => nameplate(g, 'THE BENCHES', 5.8));
  g.at(0, 7.8, r.z1, Math.PI, () => nameplate(g, 'WINDING ROOM', 6.3));
  // The deck arrives facing the end wall. Turn the ascent mark toward
  // the gallery door, visible even when the mast hides its lintel.
  g.at(HOIST.x, r.gallery + 2.2, r.z0, 0, () => {
    g.box(4.72, 4.4, 0.14, { ...N, at: [0, 0, 0.07], color: 0x345462, layer: T.PLANKS });
    for (const s of [-1, 1]) g.box(4.78, 0.19, 0.27, { ...steel, at: [0, s * 2.09, 0.135] });
    // Leave the central sightline for the gallery waypoint.
    g.push().translate(1.32, 0, 0.15).rotateZ(-Math.PI / 2);
    ascentMark(g, 1.15);
    g.pop();
  });
  for (const s of [-1, 1]) {
    g.at(s * 4, 9.8, r.z0, 0, () => clerestory(g, 1.74, 4.98));
    g.at(s * 5.8, 7.4, r.z1, Math.PI, () => clerestory(g, 3, 8));
  }
}

function buildBenches(g: Geo, roof: Geo) {
  const r = R2, th = 1.4, cz = (r.z0 + r.z1) / 2, d = r.z1 - r.z0;
  // the floor of the pit and the stone it is cut from
  g.box(r.x1 - r.x0 + th * 2, 1.2, d, { at: [0, -0.6, cz], color: 0x6a6258, layer: T.CONCRETE, col: true, uvScale: 0.3 });
  g.box(r.x1 - r.pitX, 0.06, d, { at: [(r.pitX + r.x1) / 2, 0.03, cz], color: 0x7d7466, layer: T.GRAVEL, uvScale: 0.5, ...N });
  // the benches: each a block of sandstone up to its top, its face cut with drill lines, its edge on the pit painted
  for (const [i, b] of BENCHES.entries()) {
    const w = r.pitX - r.x0, bx = (r.x0 + r.pitX) / 2, bz = (b.z0 + b.z1) / 2, bd = b.z1 - b.z0;
    g.box(w, b.y, bd, { at: [bx, b.y / 2, bz], color: i % 2 ? SAND : 0x897667, layer: T.ROCK, col: true, uvScale: 0.18, grad: 0.26 });
    g.box(w - 0.2, 0.08, bd - 0.1, { at: [bx, b.y + 0.03, bz], color: GRAVEL, layer: T.GRAVEL, uvScale: 0.55, ...N });
    for (let y = 1.6; y < b.y - 0.5; y += 1.7) g.box(0.06, 0.07, bd, { at: [r.pitX + 0.02, y, bz], color: SAND_DARK, layer: T.ROCK, ...N });
    for (let z = b.z0 + 0.3; z < b.z1 - 0.2; z += 1.2) g.box(0.32, 0.05, 0.7, { at: [r.pitX - 0.2, b.y + 0.08, z + 0.35], color: 0xd4b04a, layer: T.STRIPE, ...N });
    // A continuous dark lip separates the terraces in the view from below.
    // Drill clusters stop short of the stair and the marked end of the cap.
    g.box(0.21, 0.42, bd, { ...steel, at: [r.pitX - 0.03, b.y - 0.21, bz] });
    if (i > 0) {
      const z = b.z1, y = b.y;
      g.box(12.58, 0.42, 0.2, { ...steel, at: [-3.3, y - 0.21, z] });
      g.box(12.58, 0.09, 0.23, { ...bronze, at: [-3.3, y - 0.08, z] });
      for (const x of [-6.5, -1.6, 2.4]) {
        g.box(0.34, 0.92, 0.24, { ...steel, at: [x, y - 0.48, z] });
        g.box(0.14, 0.14, 0.12, { ...bronze, at: [x, y - 0.7, z + 0.12] });
        for (let k = 1; k <= 4; k++) g.box(0.055, 1.1 + 0.27 * k, 0.05, { ...N, at: [x - 0.42 * k, y - 0.98 - 0.135 * k, z + 0.01], color: SAND_DARK, layer: T.ROCK });
      }
      g.at(-8.58, y - 1.63, z + 0.06, 0, () => ascentMark(g, 1.27));
      g.at(1, y - 1.43, z + 0.04, 0, () => {
        g.box(1.42, 1.98, 0.085, { ...steel, color: 0x87332a });
        g.push().translate(0, 0, 0.05);
        pixelText(g, String(i + 1), 0.22, { color: 0xffdfa3, emit: 0.24 });
        g.pop();
      });
    }
    // the stair up from this bench to the next, against the west wall
    const next = BENCHES[i + 1];
    if (next) {
      const sw = 2.4, sx = r.x0 + sw / 2;
      g.at(sx, b.y, b.z0 + 6.3, 0, () => stairs(g, sw, next.y - b.y, 6.3, 0xb7a185, T.FREESTONE));
      flood(g, r.x0 + 0.5, b.y, b.z0 + 7.4, Math.PI / 2 + 0.4, 0xffbf68, 5.8, 11);
      // Only the pit ladder is climbable. Keep the work kit off the stair.
      for (let k = 0; k < 3; k++) {
        const h = 2.1 + k * 0.24;
        g.cyl(0.038, 0.038, h, 6, { ...steel, at: [-5.1 + k * 0.26 + i * 1.6, b.y + h * 0.48 + 0.07, b.z0 + h * 0.14], rot: [-0.28, 0, (k - 1) * 0.06] });
      }
      sack(g, 0.95, { x: -1.6 - i, z: b.z0 + 0.6, y: b.y }); sack(g, 0.85, { x: -2.2 - i, z: b.z0 + 0.75, y: b.y });
      barrel(g, 0.9, { x: -7 + i * 0.8, z: b.z0 + 0.8, y: b.y, col: false });
    }
  }
  flood(g, r.x0 + 0.6, BENCHES[3].y, 40, Math.PI / 2 + 0.3, 0xe4ecff, 6.5, 14);
  // the walls: raw rock to the roof
  wallX(g, r.x0 - th / 2, th, r.z0 - 1.6, r.z1 + 1.6, 0, r.top, 0x677480, T.ROCK);
  wallX(g, r.x1 + th / 2, th, r.z0 - 1.6, r.z1 + 1.6, 0, r.top, 0x435466, T.ROCK);
  for (const [z, y0, y1] of [[48, 2, 6], [60, 1, 3.5], [66, 3, 8]] as const) g.box(0.5, y1 - y0, 2.4, { at: [r.x1 - 0.2, (y0 + y1) / 2, z], color: ROCK_DARK, layer: T.ROCK, uvScale: 0.3, bevel: 0.12, ...N });
  // beds in the raw rock: harder courses stand proud of both walls, each running for a stretch and stopping
  const beds = new Rng(4127);
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    for (let yb = 3.2; yb < r.top - 1.5; yb += beds.range(2.6, 4.2)) {
      let z = r.z0 - 1 + beds.range(0, 4);
      while (z < r.z1) {
        const z1 = Math.min(r.z1 + 1, z + beds.range(6, 14)), out = s < 0 ? beds.range(0.14, 0.26) : beds.range(0.25, 0.55);
        g.box(out * 2, beds.range(0.9, 1.9), z1 - z, { at: [face, yb + beds.range(-0.3, 0.3), (z + z1) / 2], color: beds.chance(0.5) ? 0x586879 : 0x737d7e, layer: T.ROCK, uvScale: 0.16, bevel: 0.05, grad: 0.45, ...N });
        z = z1 + beds.range(1.5, 5);
      }
    }
  }
  // Full-height shoring. Four stages of bracing opposite the stairs let
  // the eye measure the drop all the way to the dark sole of the cut.
  const px = r.x1 - 0.67;
  for (const z of [37, 44, 51, 58, 65, 70]) {
    g.box(0.54, r.top, 0.52, { ...steel, at: [px, r.top / 2, z] });
    for (const y of [0.6, 6, 12, 18, 24]) g.box(0.62, 0.38, 0.76, { ...bronze, at: [px, y, z] });
    if (z >= 65) continue;
    for (let i = 0; i < 3; i++) {
      const a = i % 2 ? z + 7 : z;
      g.beam([px, i * 6 + 0.3, a], [px, i * 6 + 5.95, 2 * z + 7 - a], 0.28, 0.32, { ...N, color: OAK, layer: T.TIMBER });
    }
    g.at(px + 0.1, 21.1, z + 3.5, -Math.PI / 2, () => clerestory(g, 5.3, 4.85));
  }
  for (const y of [6, 12, 18, 24]) g.box(0.35, 0.34, d, { ...steel, at: [px - 0.24, y, cz] });
  for (const z of [44, 58]) {
    g.beam([px, 20.8, z], [7.5, r.top - 1.2, z], 0.4, 0.44, steel);
    g.beam([r.x0 + 0.22, 21.4, z], [-8.2, r.top - 1.2, z], 0.4, 0.44, steel);
    g.box(0.64, 5.8, 0.64, { ...steel, at: [r.x0 + 0.16, 23.55, z] });
  }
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
  for (const s of [-1, 1]) {
    const z = PIT_LADDER.z + s * 0.96;
    g.box(0.14, 6.8, 0.18, { ...steel, at: [r.pitX + 0.08, 3.45, z] });
    g.at(r.pitX + 0.15, 2, z, Math.PI / 2, () => ascentMark(g, 0.84));
    g.box(0.1, 3.6, 0.1, { ...amber, at: [r.pitX + 0.16, 4.62, z] });
  }
  addPool(X + r.pitX + 1, Y + 3, PIT_LADDER.z, 1, 0.57, 0.18, 4.8, 10);
  flood(g, r.x1 - 0.6, 0, 68.5, -Math.PI / 2 - 0.5, 0xe4ecff, 5, 12);
  // the roof: rock, with two iron tie bars
  roof.box(r.x1 - r.x0 + 3, 1.0, d + 3, { at: [0, r.top + 0.5, cz], color: ROCK_DARK, layer: T.ROCK, uvScale: 0.22 });
  for (const z of [44, 58]) roof.box(r.x1 - r.x0, 0.3, 0.3, { at: [0, r.top - 1.2, z], color: IRON, layer: T.METAL });
  // the end walls (the south one is the Winding Room's north wall; the north one is the Crown's south)
  wallZ(g, (R1.z0 + r.z1) / 2, R1.z0 - r.z1, r.x0 - th, r.x1 + th, 0, r.top, [{ ...DOOR12 }], 0x8b8980, T.ROCK);
  doorFrame(g, DOOR12, 1, OAK, T.TIMBER, R1.z0 - r.z1);
  doorFrame(g, DOOR12, -1, 0x9f8a6e, T.ROCK, R1.z0 - r.z1);
  // The pit's far end carries the same six-metre courses as its east wall.
  for (const x of [3.7, 10.7]) {
    g.box(0.46, r.top, 0.48, { ...steel, at: [x, r.top / 2, r.z1 - 0.21] });
    for (const y of [6, 12, 18, 24]) g.box(0.66, 0.46, 0.61, { ...bronze, at: [x, y, r.z1 - 0.25] });
  }
  for (const y of [6, 12, 18, 24]) g.box(7, 0.38, 0.42, { ...steel, at: [7.2, y, r.z1 - 0.3] });
  for (const y of [9, 21]) g.at(7.2, y, r.z1, Math.PI, () => clerestory(g, 5.1, 4.4));
  g.at(6.25, 2.8, r.z1, Math.PI, () => {
    g.rotateZ(-Math.PI / 2);
    ascentMark(g, 1.4);
  });
  wallZ(g, (R3.z1 + r.z0) / 2, r.z0 - R3.z1, R3.x0 - th, R3.x1 + th, 0, R3.y + R3.h, [{ ...DOOR23 }], 0xb8a689, T.ROCK);
  doorFrame(g, DOOR23, 1, 0x9f8a6e, T.ROCK, r.z0 - R3.z1);
  doorFrame(g, DOOR23, -1, IRON, T.METAL, r.z0 - R3.z1);
  g.at(DOOR23.x, DOOR23.y, r.z0, 0, () => crownGate(g));
}

function crownGate(g: Geo) {
  g.at(0, DOOR23.h + 1.12, 0, 0, () => nameplate(g, 'THE CROWN', 5.4));
  for (const s of [-1, 1]) {
    const x = s * 2.6;
    g.box(0.7, 6.6, 0.72, { ...steel, at: [x, 3.3, 0.34] });
    g.box(0.22, 4.45, 0.15, { ...amber, at: [x, 3.05, 0.71] });
    g.at(s * 4.45, 3.75, 0, 0, () => clerestory(g, 1.7, 6.3));
  }
  stoneArch(g, 2.34, 1.35, 6.55, 0.48, 0.88);
  addPool(X + DOOR23.x, Y + DOOR23.y + 4.6, R2.z0 + 0.95, 1, 0.6, 0.25, 6, 11);
}

function buildCrown(g: Geo, roof: Geo) {
  const r = R3, th = 1.4, y = r.y, w = r.x1 - r.x0, d = r.z1 - r.z0, cz = (r.z0 + r.z1) / 2;
  g.box(w + th * 2, 1.2, d, { at: [0, y - 0.6, cz], color: 0x6a6258, layer: T.CONCRETE, col: true, uvScale: 0.3 });
  g.box(w, 0.06, d, { at: [0, y + 0.03, cz], color: PAVER, layer: T.PAVER, uvScale: 0.32, ...N });
  // the hall: dressed ashlar with pilasters, the crane's rails on corbels along both long walls
  wallX(g, r.x0 - th / 2, th, r.z0 - th, r.z1, y, y + r.h, ASHLAR, T.FREESTONE);
  wallX(g, r.x1 + th / 2, th, r.z0 - th, r.z1, y, y + r.h, ASHLAR, T.FREESTONE);
  wallZ(g, r.z0 - th / 2, th, r.x0 - th, r.x1 + th, y, y + r.h, [], ASHLAR, T.FREESTONE);
  // Dress the reverse shot when the grille closes behind the boss fight.
  for (const [a, b] of [[r.x0, DOOR23.x - 2.2], [DOOR23.x + 2.2, r.x1]]) {
    g.box(b - a, r.h, 0.18, { ...N, at: [(a + b) / 2, y + r.h / 2, r.z1 - 0.09], color: ASHLAR, layer: T.FREESTONE, grad: 0.46 });
    g.box(b - a, 1.3, 0.28, { ...steel, at: [(a + b) / 2, y + 0.65, r.z1 - 0.14] });
  }
  for (const x of [-10, 2, 9.4]) g.at(x, y + 5.6, r.z1 - 0.18, Math.PI, () => clerestory(g, 3.1, 5.6));
  g.at(DOOR23.x, y + DOOR23.h + 1.1, r.z1, Math.PI, () => nameplate(g, 'THE BENCHES', 5.8));
  for (const s of [-1, 1]) {
    const face = s < 0 ? r.x0 : r.x1;
    for (let z = r.z0 + 3; z < r.z1; z += 5) {
      g.box(0.6, r.h, 0.9, { at: [face - s * 0.3, y + r.h / 2, z], color: LIMESTONE, layer: T.FREESTONE, uvScale: 0.35, ...N });
      g.box(1.0, 0.7, 1.0, { at: [face - s * 0.5, y + 8.1, z], color: LIMESTONE, layer: T.FREESTONE, bevel: 0.06, ...N });
      g.cyl(0.14, 0.18, 0.4, 8, { at: [face - s * 0.75, y + 3.6, z], color: 0x7fe0d4, emit: 1.5, ...N });
      g.box(0.36, 0.5, 0.36, { at: [face - s * 0.62, y + 3.25, z], color: IRON, layer: T.METAL, ...N });
      g.box(0.97, 1.36, 1.3, { ...steel, at: [face - s * 0.4, y + 0.68, z] });
      g.box(1.04, 0.16, 1.36, { ...bronze, at: [face - s * 0.42, y + 1.4, z] });
      g.beam([face - s * 0.38, y + 6.4, z], [face - s * 0.87, y + 8.1, z], 0.56, 0.36, steel);
      if (z < 32) g.at(face - s * 0.08, y, z + 2.5, -s * Math.PI / 2, () => {
        g.box(4.08, 6.25, 0.16, { ...N, at: [0, 3.93, 0], color: 0x344855, layer: T.FREESTONE, grad: 0.32 });
        stoneArch(g, 1.93, 1.36, 6.02, 0.4, 0.9, 9);
        g.at(0, 4.66, 0.09, 0, () => clerestory(g, 2.38, 3.58));
      });
      addPool(X + face - s * 1.4, Y + y + 3.6, z, 0.34, 0.77, 0.86, 3.6, 9);
    }
    g.box(0.5, 0.5, d, { at: [face - s * 0.55, y + 8.7, cz], color: IRON, layer: T.METAL, ...N });
    g.box(0.16, 0.16, d, { at: [face - s * 0.55, y + 9.03, cz], color: 0x9aa0a4, layer: T.METAL, ...N });
    g.box(0.25, 1.0, d, { at: [face - s * 0.13, y + 0.5, cz], color: 0x8a8070, layer: T.FREESTONE, uvScale: 0.4, ...N });
    // Twin inlaid sidelines keep the fighting floor open for the drop rings.
    g.box(1.25, 0.04, d, { ...steel, at: [s * 10.9, y + 0.05, cz] });
    for (const x of [10.22, 11.58]) g.box(0.095, 0.04, d, { ...bronze, at: [s * x, y + 0.052, cz] });
    for (let z = 7; z < 33; z += 5) g.box(0.66, 0.04, 0.66, { ...bronze, at: [s * 10.9, y + 0.06, z], rot: [0, Math.PI / 4, 0] });
  }
  // the roof: a flat ceiling on stone ribs
  roof.box(w + 3, 0.8, d + 3, { at: [0, y + r.h + 0.4, cz], color: 0x8c8170, layer: T.FREESTONE, uvScale: 0.25 });
  for (let z = r.z0 + 3; z < r.z1; z += 5) roof.box(w, 0.7, 0.6, { at: [0, y + r.h - 0.35, z], color: LIMESTONE, layer: T.FREESTONE });
  // the chest's plinth, the threshold of the way out, the warm braziers by it
  g.box(2.6, 0.5, 1.9, { at: [0, y + 0.25, 11], color: 0x55524c, layer: T.METAL, bevel: 0.08, col: true });
  for (const s of [-1, 1]) {
    g.cyl(0.45, 0.32, 0.9, 10, { at: [s * 3.6, y + 0.45, 7.6], color: IRON, layer: T.METAL, col: true });
    g.cyl(0.36, 0.36, 0.12, 10, { at: [s * 3.6, y + 0.95, 7.6], color: 0xff9a45, emit: 2.0, ...N });
    addPool(X + s * 3.6, Y + y + 1.6, 7.6, 1, 0.6, 0.3, 4.5, 10);
  }
  // Suspend above the highest point of the moving crab (+10.27).
  g.torus(3.2, 0.11, 6, 28, { ...bronze, at: [0, y + 11.32, 19.5], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (2 * i + 1) * Math.PI / 8;
    g.cyl(0.16, 0.11, 0.38, 6, { ...amber, at: [3.2 * Math.cos(a), y + 11.08, 19.5 + 3.2 * Math.sin(a)] });
  }
  for (const s of [-1, 1]) for (const z of [17, 22]) g.box(0.08, 1.14, 0.08, { ...steel, at: [s * 2, y + 11.84, z] });
  addPool(X, Y + y + 10.92, 19.5, 1, 0.9, 0.75, 9, 19);
  g.at(0, y + 11.42, r.z0, 0, () => nameplate(g, 'THE CROWN', 6.1));
  // the north wall: the way out is a cage, so its winding sheave hangs over the arch with both ropes down behind
  // it, between two pilasters; the plinth and a string course at the crane rails' height carry round, and a
  // banner hangs in each outer bay
  const nz = r.z0;
  // A backlit wheel at the end of the axis, nested inside a stone arch.
  g.at(0, y, nz + 0.36, 0, () => {
    g.box(10.9, 8.35, 0.3, { ...N, at: [0, 4.18, -0.17], color: 0x234458, layer: T.FREESTONE, grad: 0.28 });
    stoneArch(g, 5.42, 2.84, 6.65, 0.8, 1.06, 17);
    g.cyl(2.65, 2.65, 0.23, 32, { ...steel, at: [0, 6.6, 0.13], rot: [Math.PI / 2, 0, 0] });
    g.cyl(2.32, 2.32, 0.09, 32, { ...amber, at: [0, 6.6, 0.26], rot: [Math.PI / 2, 0, 0], emit: 0.82 });
    for (let i = 0; i < 8; i++) g.box(4.94, 0.11, 0.115, { ...steel, at: [0, 6.6, 0.35], rot: [0, 0, i * Math.PI / 8] });
    for (const s of [-1, 1]) g.at(s * 3.92, 4.45, 0, 0, () => clerestory(g, 1.46, 5.95));
  });
  g.box(w, 1.0, 0.25, { at: [0, y + 0.5, nz + 0.13], color: 0x8a8070, layer: T.FREESTONE, uvScale: 0.4, ...N });
  g.box(w, 0.5, 0.3, { at: [0, y + 8.7, nz + 0.15], color: LIMESTONE, layer: T.FREESTONE, uvScale: 0.35, ...N });
  for (const s of [-1, 1]) {
    g.box(0.9, r.h, 0.6, { at: [s * 6.2, y + r.h / 2, nz + 0.3], color: LIMESTONE, layer: T.FREESTONE, uvScale: 0.35, ...N });
    g.box(1.0, 0.7, 1.0, { at: [s * 6.2, y + 8.1, nz + 0.5], color: LIMESTONE, layer: T.FREESTONE, bevel: 0.06, ...N });
    g.box(2.7, 0.12, 0.12, { at: [s * 10.2, y + 8.2, nz + 0.22], color: IRON, layer: T.METAL, ...N });
    g.push().translate(s * 10.2, y + 8.14, nz + 0.22); cloth(g, 6.55, 2.56, 0xb63723, 'banner', 0, 0xfacc71); g.pop();
    g.box(0.08, 3.6, 0.08, { at: [s * 1.63, y + 4.8, nz + 1.22], color: 0x2e2a26, layer: T.METAL, ...N });
  }
  g.at(0, y + 6.6, nz + 1.22, 0, () => sheave(g, 1.78));
  g.box(0.6, 0.6, 1.1, { at: [0, y + 6.6, nz + 0.6], color: IRON, layer: T.METAL, bevel: 0.05, ...N });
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
