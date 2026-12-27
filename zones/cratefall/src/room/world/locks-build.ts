import * as THREE from 'three';
import { noLift } from '../../travel.ts';
import { clamp, Rng } from '../core/util.ts';
import type { Game } from '../../cuts/types.ts';
import { addPool, SKY_FLOORS } from '../gfx/lighting.ts';
import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { LOCKS, LOCKS_OUTFALL } from './layout.ts';
import { barrel, crate, pixelText } from './props.ts';
import { accessLadder } from './west/climb-works.ts';
import { courseBoard } from './west/kitA.ts';

/**
 * The Drowned Locks' static build: Culvert Nine's headwall on the Pallet Docks, and the three rooms 60 m under the
 * docks. Local x and y are from LOCKS; z is the world's. The player goes in at the north end and works south:
 *   THE LOCK (z 102.5..150): a low quay at 0 by the lower basin, a high quay at +4 by the lock chamber and the
 *     upper canal (x 2..8); the way on is a ledge across the upper canal (x 8..11.5), reached on the pontoon
 *   THE BILGE (x 14..42, z 118..162): a flooded floor at +3 (water to +3.3) with raised grates at +3.42
 *   THE GRAVING DOCK (x 10..46, z 166..214): a dry stone floor at +3.42 and the flooded dock end (z 200..214)
 */
export const X = LOCKS.x, Y = LOCKS.y;
export const OUT = LOCKS_OUTFALL;
export const R1 = { x0: -14, x1: 8, z0: 102.5, z1: 150, h: 16, hi: 4, cx0: 2, cx1: 8, bed: -4.5, lowGate: 118, upGate: 132 };
export const LEDGE = { x0: 8, x1: 11.5, z0: 136, z1: 144 };
/** water surfaces either side of the lock, and how far a pontoon's deck rides above the water */
export const LOW_W = -1, HIGH_W = 3, DECK = 1;
export const PONTOON = { w: 5.8, l: 5.0, x: 5, basin: 109.5, chamber: 125, slot: 140 };
export const STAIR = { x0: -14, x1: -9, z0: 108, z1: 116 };
/** the lock's controls, all on the high quay's rim (a capstan a step back from it) */
export const CTRL = {
  lowGate: { x: 1.0, z: 116.8 }, lowPad: { x: 1.0, z: 120.2 }, haulIn: { x: -1.4, z: 123.5 },
  upPad: { x: 1.0, z: 129.8 }, upGate: { x: 1.0, z: 133.4 }, haulOut: { x: -1.4, z: 141 },
};
export const GATE_H = 9.5, GATE_LIFT = 10;
export const ARRIVE = { x: -6, z: 106, yaw: 0 };
export const R2 = { x0: 14, x1: 42, z0: 118, z1: 162, floor: 3.0, water: 3.3, grate: 3.42, h: 13 };
export const ENTRY2 = { x0: 14, x1: 17.5, z0: 135, z1: 145 };
export const ISLANDS = [
  { x: 21, z: 124, hx: 2.2, hz: 2.0 }, { x: 34.5, z: 123.5, hx: 2.4, hz: 1.8 }, { x: 27.5, z: 131.5, hx: 1.8, hz: 2.4 },
  { x: 37.5, z: 136.5, hx: 1.8, hz: 1.8 }, { x: 28.5, z: 142.5, hx: 1.6, hz: 1.6 }, { x: 22, z: 150, hx: 2.4, hz: 2.0 },
  { x: 35.5, z: 148, hx: 2.0, hz: 2.4 },
];
export const EXIT2 = { x0: 24, x1: 32, z0: 157.5, z1: 162 };
export const DOOR23 = { x: 28, z: 162.5, w: 3.4, h: 4.4, y: 3.42 };
export const R3 = { x0: 10, x1: 46, z0: 166, z1: 214, floor: 3.42, pool: 200, water: 2.9, bed: -1.5, h: 14 };
export const CHEST3 = { x: 39, z: 171 }, LIFT3 = { x: 16.5, z: 169.4 };
/** where the switchgear arcs into the bilge */
export const SWITCH = { x: 41.4, y: 6, z: 140 };

const STONE = 0x7d8288, STONE_DARK = 0x5f656c, BRICK = 0x8a5a48, IRON = 0x3f4448, OAK = 0x6e5741, SLIME = 0x55603f;
const WATER = 0x24403f, BILGE = 0x3a4528, DOCKW = 0x1d3438, GRATE = 0x5d6268, YEL = 0xd4b04a;
const N = { col: 'none' } as const;

/** Floor under (local x, z) at or below local height `y` (the highest one there when y is omitted). */
export function floorAt(x: number, z: number, y = 1e9): number {
  if (z >= DOOR23.z - 0.5) return z > R3.pool && x > R3.x0 && x < R3.x1 ? R3.bed : R3.floor;
  if (x >= LEDGE.x1 - 0.01) {
    const inEntry = z > ENTRY2.z0 && z < ENTRY2.z1;
    if (x < R2.x0 || (inEntry && x < ENTRY2.x1)) return 4;
    if (inEntry && x < ENTRY2.x1 + 0.8) return 3.67;
    if (inEntry && x < ENTRY2.x1 + 1.6) return 3.34;
    if (z > EXIT2.z0 && x > EXIT2.x0 && x < EXIT2.x1) return R2.grate;
    for (const i of ISLANDS) if (Math.abs(x - i.x) <= i.hx && Math.abs(z - i.z) <= i.hz) return R2.grate;
    return R2.floor;
  }
  if (x >= LEDGE.x0) return R1.hi;
  if (x >= R1.cx0) return R1.bed;
  if (z >= STAIR.z1) return R1.hi;
  if (x < STAIR.x1 && z > STAIR.z0) { const ramp = clamp((z - STAIR.z0) / (STAIR.z1 - STAIR.z0), 0, 1) * R1.hi; return y >= ramp - 0.6 ? ramp : 0; }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// pieces
// ---------------------------------------------------------------------------------------------
interface Hole { at: number; w: number; y: number; h: number }
/** A wall along one axis, with door holes, as solid boxes: `along` 'x' runs the wall across x at plane `p`. */
function wall(g: Geo, along: 'x' | 'z', p: number, th: number, a0: number, a1: number, y0: number, y1: number, holes: Hole[], color: number, layer: number) {
  const o = { color, layer, col: true, uvScale: 0.3, grad: 0.75 } as const;
  const put = (a: number, b: number, ya: number, yb: number) => {
    if (b - a < 0.01 || yb - ya < 0.01) return;
    const c = (a + b) / 2, cy = (ya + yb) / 2;
    if (along === 'x') g.box(b - a, yb - ya, th, { ...o, at: [c, cy, p] });
    else g.box(th, yb - ya, b - a, { ...o, at: [p, cy, c] });
  };
  let a = a0;
  for (const d of [...holes].sort((m, n) => m.at - n.at)) {
    const l = d.at - d.w / 2, r = d.at + d.w / 2;
    put(a, l, y0, y1); put(l, r, y0, d.y); put(l, r, d.y + d.h, y1);
    a = r;
  }
  put(a, a1, y0, y1);
}
/** Visual steps over a smooth ramp collider, rising `h` over `run` toward local -z from the origin. */
function stairs(g: Geo, w: number, h: number, run: number, color: number, layer: number) {
  const n = Math.round(h / 0.25), sh = h / n, sd = run / n;
  for (let i = 0; i < n; i++) g.box(w, sh * (i + 1), sd + 0.02, { at: [0, sh * (i + 1) / 2, -(i + 0.5) * sd], color: i % 2 ? color : STONE_DARK, layer, uvScale: 0.45, ...N });
  const len = Math.hypot(h, run), ang = Math.atan2(h, run);
  g.colBox(w, 0.3, len, { at: [0, h / 2 - 0.15 * Math.cos(ang), -run / 2 - 0.15 * Math.sin(ang)], rot: [ang, 0, 0] });
}
/** A caged bulkhead lamp on a wall (facing +z in its frame) and its pool of light. */
function bulkhead(g: Geo, x: number, y: number, z: number, yaw: number, color: number, power = 6, reach = 12) {
  g.at(x, y, z, yaw, () => {
    g.box(0.5, 0.36, 0.16, { at: [0, 0, 0.08], color: IRON, layer: T.METAL, bevel: 0.03, ...N });
    g.box(0.38, 0.24, 0.1, { at: [0, 0, 0.2], color, emit: 1.8, ...N });
    for (const s of [-1, 0, 1]) g.box(0.03, 0.3, 0.03, { at: [s * 0.13, 0, 0.27], color: IRON, ...N });
  });
  const c = new THREE.Color(color);
  addPool(X + x + Math.sin(yaw) * 1.2, Y + y - 0.4, z + Math.cos(yaw) * 1.2, c.r, c.g, c.b, power, reach);
}
/** A pendant lamp under the roof and its pool below. */
function pendant(g: Geo, x: number, y: number, z: number, drop: number, color: number, power = 7, reach = 14) {
  g.box(0.04, drop, 0.04, { at: [x, y - drop / 2, z], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.2, 0.5, 0.34, 10, { at: [x, y - drop - 0.1, z], color: IRON, layer: T.METAL, ...N });
  g.cyl(0.3, 0.14, 0.22, 10, { at: [x, y - drop - 0.34, z], color, emit: 1.7, ...N });
  const c = new THREE.Color(color);
  addPool(X + x, Y + y - drop - 0.5, z, c.r, c.g, c.b, power, reach);
}
const water = (g: Geo, x0: number, x1: number, z0: number, z1: number, y: number, color: number) =>
  g.box(x1 - x0, 0.06, z1 - z0, { at: [(x0 + x1) / 2, y - 0.03, (z0 + z1) / 2], color, layer: T.FLAT, emit: 0.12, ...N });
/** An iron lever stand (gates), a paddle wheel on a post (paddles) and a capstan (hauling): the lock's controls. */
function leverStand(g: Geo, x: number, y: number, z: number) {
  g.box(0.5, 1.0, 0.5, { at: [x, y + 0.5, z], color: IRON, layer: T.METAL, bevel: 0.04, ...N });
  g.box(0.1, 0.9, 0.1, { at: [x - 0.1, y + 1.3, z], rot: [0, 0, 0.5], color: 0x8a8f94, layer: T.METAL, ...N });
  g.sphere(0.1, 8, 6, { at: [x - 0.32, y + 1.68, z], color: 0xb83a2a, ...N });
  g.box(0.6, 0.04, 0.6, { at: [x, y + 0.02, z], color: YEL, layer: T.STRIPE, ...N });
}
function wheelPost(g: Geo, x: number, y: number, z: number) {
  g.cyl(0.14, 0.18, 1.0, 8, { at: [x, y + 0.5, z], color: IRON, layer: T.METAL, ...N });
  g.torus(0.42, 0.05, 6, 16, { at: [x, y + 1.08, z], rot: [Math.PI / 2, 0, 0], color: 0x8a8f94, layer: T.METAL, ...N });
  for (let i = 0; i < 3; i++) g.box(0.82, 0.04, 0.04, { at: [x, y + 1.08, z], rot: [0, (i * Math.PI) / 3, 0], color: 0x8a8f94, layer: T.METAL, ...N });
  g.box(0.6, 0.04, 0.6, { at: [x, y + 0.02, z], color: YEL, layer: T.STRIPE, ...N });
}
function capstan(g: Geo, x: number, y: number, z: number) {
  g.cyl(0.42, 0.5, 0.9, 12, { at: [x, y + 0.45, z], color: OAK, layer: T.TIMBER, col: true });
  g.cyl(0.52, 0.52, 0.12, 12, { at: [x, y + 0.95, z], color: IRON, layer: T.METAL, ...N });
  for (let i = 0; i < 4; i++) g.box(1.9, 0.08, 0.08, { at: [x, y + 0.82, z], rot: [0, (i * Math.PI) / 4, 0], color: OAK, layer: T.TIMBER, ...N });
  g.torus(0.48, 0.05, 6, 14, { at: [x, y + 0.5, z], rot: [Math.PI / 2, 0, 0], color: 0xa78c65, layer: T.CANVAS, ...N });
}

// ---------------------------------------------------------------------------------------------
// outside: Culvert Nine's headwall
// ---------------------------------------------------------------------------------------------
function buildOutfall(game: Game) {
  const { chunks, terrain } = game, rng = new Rng(9091);
  const g = chunks.solid(OUT.x, OUT.z);
  const zf = OUT.z, th = 1.4, zc = zf - th / 2, top = OUT.top, sill = OUT.sill;
  // the headwall, its arch, and the dark of the culvert behind
  wall(g, 'x', zc, th, OUT.x - 7, OUT.x + 7, -1, top, [{ at: OUT.x, w: 3, y: sill, h: 3 }], STONE, T.FREESTONE);
  for (const s of [-1, 1]) g.box(0.9, top + 1, 5.2, { at: [OUT.x + s * 7.4, (top - 1) / 2, zf - 2.6], color: STONE_DARK, layer: T.FREESTONE, col: true, uvScale: 0.3, grad: 0.7 });
  g.box(3.2, 3.3, 2.3, { at: [OUT.x, sill + 1.6, zf - th - 1.12], color: 0x0b0d0e, layer: T.FLAT, ...N });
  g.colBox(3.0, 3.0, 0.3, { at: [OUT.x, sill + 1.5, zf - th + 0.1] });
  // voussoirs over the arch, the name cut above
  for (let i = -3; i <= 3; i++) g.box(0.48, 0.62, 0.3, { at: [OUT.x + i * 0.5, sill + 3.32, zf + 0.12], rot: [0, 0, -i * 0.06], color: 0x9a9fa4, layer: T.FREESTONE, bevel: 0.03, ...N });
  g.push().translate(OUT.x, sill + 4.25, zf + 0.06); pixelText(g, 'CULVERT 9', 0.05, { color: 0xe8e2cf, emit: 0.4 }); g.pop();
  // the gate's guides, either side of the arch, up past the wall top
  for (const s of [-1, 1]) g.box(0.16, top + 1.2 - sill, 0.3, { at: [OUT.x + s * 1.66, (sill + top + 1.2) / 2, zf + 0.2], color: IRON, layer: T.METAL, ...N });
  g.box(3.6, 0.22, 0.34, { at: [OUT.x, top + 1.2, zf + 0.2], color: IRON, layer: T.METAL, ...N });
  // the walk along the top: a parapet behind, a rail in front, the handwheel's pedestal over the gate
  g.box(14, 0.5, 2.3, { at: [OUT.x, top - 0.25, zf - 1.15], color: STONE_DARK, layer: T.FREESTONE, col: true, uvScale: 0.3 });
  g.box(14, 1.1, 0.35, { at: [OUT.x, top + 0.55, zf - 2.15], color: STONE, layer: T.FREESTONE, col: true, uvScale: 0.3 });
  g.box(0.35, 1.1, 2.3, { at: [OUT.x - 6.85, top + 0.55, zf - 1.15], color: STONE, layer: T.FREESTONE, col: true });
  for (let x = OUT.x - 6.6; x < OUT.ladderX - 0.6; x += 1.4) g.box(0.07, 1.0, 0.07, { at: [x, top + 0.5, zf - 0.12], color: IRON, layer: T.METAL, ...N });
  g.box(OUT.ladderX - 0.6 - (OUT.x - 6.7), 0.07, 0.07, { at: [(OUT.ladderX - 0.6 + OUT.x - 6.7) / 2, top + 1.0, zf - 0.12], color: YEL, layer: T.STRIPE, ...N });
  g.colBox(OUT.ladderX - 0.6 - (OUT.x - 6.7), 1.1, 0.12, { at: [(OUT.ladderX - 0.6 + OUT.x - 6.7) / 2, top + 0.55, zf - 0.12] });
  g.box(0.35, 1.1, 2.3, { at: [OUT.x + 6.85, top + 0.55, zf - 1.15], color: STONE, layer: T.FREESTONE, col: true });
  g.box(0.7, 0.9, 0.7, { at: [OUT.x, top + 0.45, zf - 0.8], color: IRON, layer: T.METAL, bevel: 0.05, ...N });
  // the ladder up the wall's east end
  g.at(OUT.ladderX, sill, zf, 0, () => accessLadder(g, top - sill));
  // the apron the culvert empties onto, its drain, a lamp either side of the arch
  g.box(13, 1.2, 6, { at: [OUT.x, sill - 0.6, zf + 3], color: 0x8e8a80, layer: T.PAVER, col: true, uvScale: 0.5, grad: 0.8 });
  g.box(3.2, 0.04, 6, { at: [OUT.x, sill + 0.01, zf + 3], color: 0x5f665f, layer: T.GRATE, uvScale: 0.6, ...N });
  g.box(13, 0.06, 0.5, { at: [OUT.x, sill + 0.02, zf + 5.6], color: 0x4a4f52, layer: T.GRATE, ...N });
  for (const s of [-1, 1]) {
    g.box(0.24, 0.12, 0.3, { at: [OUT.x + s * 2.6, sill + 2.9, zf + 0.18], color: IRON, layer: T.METAL, ...N });
    g.cyl(0.13, 0.17, 0.42, 8, { at: [OUT.x + s * 2.6, sill + 2.65, zf + 0.32], color: 0xcfe8ff, emit: 1.6, ...N });
  }
  addPool(OUT.x, sill + 2.6, zf + 1.2, 0.8, 0.9, 1, 4, 9);
  // slime where the water stood, a tide line on the gate's face
  g.box(3.0, 0.5, 0.05, { at: [OUT.x, sill + 0.25, zf + 0.02], color: SLIME, layer: T.ROCK, ...N });
  // a board at the foot says what is down there; dock gear the drain crews left
  g.at(OUT.x - 8.6, terrain.h(OUT.x - 8.6, zf + 3.4), zf + 3.4, -0.9, () => courseBoard(g, 'THE DROWNED LOCKS', ['DOCK DUNGEON  ·  LEVELS 5-6', 'OPEN THE CULVERT'], { color: 0x6fa9b0 }));
  for (const [x, z, n] of [[OUT.x + 8.4, zf + 1.6, 2], [OUT.x + 9.3, zf + 3.0, 1]] as const) for (let i = 0; i < n; i++)
    crate(g, 1.0, { x, y: terrain.h(x, z) + i * 1.0, z, ry: x * 0.3 + i * 0.6, color: i % 2 ? 0x8f6f4c : 0xad8e68, alt: i % 2 === 0, col: i === 0 });
  barrel(g, 0.9, { x: OUT.x - 5.6, z: zf + 1.2, y: sill, col: false });
  void rng;
}

// ---------------------------------------------------------------------------------------------
// inside
// ---------------------------------------------------------------------------------------------
function buildLock(g: Geo, roof: Geo) {
  const r = R1, lamp = 0xcfe6ff;
  // the quays, the canal bed, the ledge across the upper canal
  g.box(r.cx0 - r.x0, 5, STAIR.z1 - r.z0, { at: [(r.x0 + r.cx0) / 2, -2.5, (r.z0 + STAIR.z1) / 2], color: STONE, layer: T.FREESTONE, col: true, uvScale: 0.3, grad: 0.75 });
  g.box(r.cx0 - r.x0, 9, r.z1 - STAIR.z1, { at: [(r.x0 + r.cx0) / 2, -0.5, (STAIR.z1 + r.z1) / 2], color: STONE, layer: T.FREESTONE, col: true, uvScale: 0.3, grad: 0.75 });
  g.box(r.cx1 - r.cx0, 1.5, r.z1 - r.z0, { at: [(r.cx0 + r.cx1) / 2, r.bed - 0.75, (r.z0 + r.z1) / 2], color: SLIME, layer: T.ROCK, col: true, uvScale: 0.3 });
  g.box(LEDGE.x1 - LEDGE.x0, 9, LEDGE.z1 - LEDGE.z0, { at: [(LEDGE.x0 + LEDGE.x1) / 2, -0.5, (LEDGE.z0 + LEDGE.z1) / 2], color: STONE, layer: T.FREESTONE, col: true, uvScale: 0.3 });
  // walls: brick above the quays, slimed stone where the water stands
  wall(g, 'z', r.x0 - 0.5, 1, r.z0 - 1, r.z1 + 1, -5, r.h, [], BRICK, T.REDBRICK);
  wall(g, 'z', r.cx1 + 0.5, 1, r.z0 - 1, LEDGE.z0 - 1, -6, r.h, [], BRICK, T.REDBRICK);
  wall(g, 'z', r.cx1 + 0.5, 1, LEDGE.z1 + 1, r.z1 + 1, -6, r.h, [], BRICK, T.REDBRICK);
  for (const z of [LEDGE.z0 - 0.5, LEDGE.z1 + 0.5]) wall(g, 'x', z, 1, r.cx1, LEDGE.x1 + 2.5, -6, r.h, [], BRICK, T.REDBRICK);
  wall(g, 'z', LEDGE.x1 + 1.25, 2.5, LEDGE.z0, LEDGE.z1, -1, r.h, [{ at: 140, w: 3.2, y: 4, h: 4.2 }], BRICK, T.REDBRICK);
  wall(g, 'x', r.z0 - 0.5, 1, r.x0 - 1, r.cx1 + 1, -6, r.h, [{ at: ARRIVE.x, w: 3.2, y: 0, h: 4.2 }], BRICK, T.REDBRICK);
  wall(g, 'x', r.z1 + 0.5, 1, r.x0 - 1, r.cx1 + 1, -6, r.h, [], BRICK, T.REDBRICK);
  roof.box(LEDGE.x1 + 3.5 - r.x0, 1, r.z1 - r.z0 + 2, { at: [(r.x0 + LEDGE.x1 + 2.5) / 2, r.h + 0.5, (r.z0 + r.z1) / 2], color: STONE_DARK, layer: T.FREESTONE, col: true, uvScale: 0.25 });
  for (const [z0, z1] of [[r.z0, r.lowGate], [r.upGate, r.z1]]) g.box(0.1, 0.6, z1 - z0, { at: [r.cx1 - 0.04, z0 < 120 ? LOW_W + 0.3 : HIGH_W + 0.3, (z0 + z1) / 2], color: SLIME, layer: T.ROCK, ...N });
  // the culvert steps up out of the room, into the dark
  g.at(ARRIVE.x, 0, r.z0 - 1, Math.PI * 0, () => stairs(g, 3.0, 2.4, 3.2, STONE, T.FREESTONE));
  const dark = !noLift('locks');          // (the travel version's tunnel comes in here, with room to stand on the top step)
  if (dark) g.box(3.4, 4.6, 0.4, { at: [ARRIVE.x, 2.3, r.z0 - 4.4], color: 0x0b0d0e, layer: T.FLAT, ...N });
  g.colBox(3.2, 4.2, 0.3, { at: [ARRIVE.x, 2.1, r.z0 - 1.1] });
  for (const s of [-1, 1]) g.box(0.5, dark ? 5 : 6, 4.2, { at: [ARRIVE.x + s * 1.85, dark ? 2.5 : 3, r.z0 - 2.6], color: BRICK, layer: T.REDBRICK, ...N });
  g.box(4.2, 0.5, 4.2, { at: [ARRIVE.x, dark ? 4.6 : 5.5, r.z0 - 2.6], color: STONE_DARK, layer: T.FREESTONE, ...N });
  // the stair from the low quay to the high one, against the west wall
  g.at((STAIR.x0 + STAIR.x1) / 2, 0, STAIR.z0, Math.PI, () => stairs(g, STAIR.x1 - STAIR.x0, r.hi, STAIR.z1 - STAIR.z0, STONE, T.FREESTONE));
  // quay edges: a yellow lip, bollards, the high quay's rail where it overlooks the low one
  for (const [z0, z1, y] of [[r.z0, STAIR.z1, 0], [STAIR.z1, r.z1, r.hi]] as const) {
    g.box(0.3, 0.06, z1 - z0, { at: [r.cx0 - 0.18, y + 0.03, (z0 + z1) / 2], color: YEL, layer: T.STRIPE, ...N });
    for (let z = z0 + 3; z < z1 - 1; z += 7) g.cyl(0.2, 0.24, 0.6, 8, { at: [r.cx0 - 0.5, y + 0.3, z], color: IRON, layer: T.METAL, col: true });
  }
  for (let x = STAIR.x1 + 0.4; x < r.cx0 - 0.2; x += 1.6) g.box(0.06, 1.0, 0.06, { at: [x, r.hi + 0.5, STAIR.z1 + 0.15], color: IRON, layer: T.METAL, ...N });
  g.box(r.cx0 - STAIR.x1 - 0.2, 0.06, 0.06, { at: [(STAIR.x1 + r.cx0 - 0.2) / 2, r.hi + 1.0, STAIR.z1 + 0.15], color: YEL, layer: T.STRIPE, ...N });
  g.colBox(r.cx0 - STAIR.x1 - 0.2, 1.1, 0.1, { at: [(STAIR.x1 + r.cx0 - 0.2) / 2, r.hi + 0.55, STAIR.z1 + 0.15] });
  // the lock: still water either side of it, the gate towers over each end
  water(g, r.cx0, r.cx1, r.z0, r.lowGate, LOW_W, WATER);
  water(g, r.cx0, r.cx1, r.upGate, r.z1, HIGH_W, WATER);
  for (const z of [r.lowGate, r.upGate]) {
    g.box(0.6, r.h - 1 - r.hi, 0.6, { at: [r.cx0 - 0.4, (r.hi + r.h - 1) / 2, z], color: IRON, layer: T.METAL, col: true, bevel: 0.04 });
    g.box(r.cx1 - r.cx0 + 1.2, 0.7, 0.8, { at: [(r.cx0 + r.cx1) / 2, r.h - 1.2, z], color: IRON, layer: T.METAL, bevel: 0.04, ...N });
    g.cyl(0.5, 0.5, 0.4, 12, { at: [r.cx0 + 0.6, r.h - 1.2, z + 0.6], rot: [Math.PI / 2, 0, 0], color: 0x6b6f72, layer: T.METAL, ...N });
    for (const s of [r.cx0 + 0.3, r.cx1 - 0.3]) g.box(0.25, 0.25 + r.h - 1.5 - r.bed, 0.25, { at: [s, (r.bed + r.h - 1.5) / 2, z - 0.4], color: IRON, layer: T.METAL, ...N });
  }
  // the chamber's ladder, for anyone left in it at low water
  g.at(r.cx0, LOW_W, 126.5, Math.PI / 2, () => accessLadder(g, r.hi - LOW_W));
  // the controls
  leverStand(g, CTRL.lowGate.x, r.hi, CTRL.lowGate.z); wheelPost(g, CTRL.lowPad.x, r.hi, CTRL.lowPad.z); capstan(g, CTRL.haulIn.x, r.hi, CTRL.haulIn.z);
  wheelPost(g, CTRL.upPad.x, r.hi, CTRL.upPad.z); leverStand(g, CTRL.upGate.x, r.hi, CTRL.upGate.z); capstan(g, CTRL.haulOut.x, r.hi, CTRL.haulOut.z);
  // names on the walls
  g.push().translate(r.cx1 - 0.02, 9, 125); g.rotateY(-Math.PI / 2); pixelText(g, 'LOCK 9', 0.09, { color: 0xe8e2cf, emit: 0.5 }); g.pop();
  g.push().translate(LEDGE.x1 - 0.02, 9.2, 140); g.rotateY(-Math.PI / 2); pixelText(g, 'BILGE', 0.06, { color: 0xc8e07a, emit: 0.6 }); g.pop();
  for (const [x, z, t] of [[-0.6, 116.2, 'LOWER'], [-0.6, 134.2, 'UPPER']] as const) { g.push().translate(x, r.hi + 0.05, z); g.rotateX(-Math.PI / 2); pixelText(g, t, 0.05, { color: YEL }); g.pop(); }
  // the lamps: cold mercury light down the quays, a green one over the ledge's door
  for (const z of [108, 122, 136, 147]) pendant(g, -6, r.h, z, 2.2, lamp, 7, 15);
  pendant(g, (r.cx0 + r.cx1) / 2, r.h, 125, 3.0, lamp, 6, 13);
  bulkhead(g, LEDGE.x1 - 0.08, 8.9, 137.4, -Math.PI / 2, 0x8cffb0, 5, 9);
  bulkhead(g, r.x0 + 0.02, 2.6, 104.5, Math.PI / 2, 0xffd08a, 4, 8);
  // a barge's gear on the low quay
  crate(g, 1.0, { x: -11, y: 0, z: 104.4, ry: 0.3, color: 0xad8e68, col: true });
  barrel(g, 0.9, { x: -12.4, z: 105.4, y: 0, col: true });
  g.torus(0.45, 0.08, 6, 16, { at: [-9.6, 0.08, 104.2], rot: [Math.PI / 2, 0, 0], color: 0xa78c65, layer: T.CANVAS, ...N });
}

function buildBilge(g: Geo, roof: Geo) {
  const r = R2, lamp = 0xd8e890, cz = (r.z0 + r.z1) / 2;
  g.box(r.x1 - r.x0, r.floor + 1, r.z1 - r.z0, { at: [(r.x0 + r.x1) / 2, (r.floor - 1) / 2, cz], color: 0x4f5244, layer: T.CONCRETE, col: true, uvScale: 0.3 });
  wall(g, 'z', r.x0 - 0.5, 1, r.z0 - 1, ENTRY2.z0, -1, r.h, [], STONE_DARK, T.CONCRETE);
  wall(g, 'z', r.x0 - 0.5, 1, ENTRY2.z1, r.z1 + 1, -1, r.h, [], STONE_DARK, T.CONCRETE);
  wall(g, 'z', r.x1 + 0.5, 1, r.z0 - 1, r.z1 + 1, -1, r.h, [], STONE_DARK, T.CONCRETE);
  wall(g, 'x', r.z0 - 0.5, 1, r.x0 - 1, r.x1 + 1, -1, r.h, [], STONE_DARK, T.CONCRETE);
  wall(g, 'x', DOOR23.z, 1, r.x0 - 1, r.x1 + 1, -1, r.h, [{ at: DOOR23.x, w: DOOR23.w, y: DOOR23.y, h: DOOR23.h }], STONE_DARK, T.CONCRETE);
  // the way in from the lock's ledge: a passage, a dry landing, three steps down into the water
  roof.box(r.x1 - r.x0 + 2, 1, r.z1 - r.z0 + 2, { at: [(r.x0 + r.x1) / 2, r.h + 0.5, cz], color: STONE_DARK, layer: T.CONCRETE, col: true, uvScale: 0.25 });
  g.box(ENTRY2.x1 - ENTRY2.x0, 1.0, ENTRY2.z1 - ENTRY2.z0, { at: [(ENTRY2.x0 + ENTRY2.x1) / 2, 3.5, 140], color: GRATE, layer: T.GRATE, col: true, uvScale: 0.6 });
  for (const [x, y] of [[ENTRY2.x1 + 0.4, 3.67], [ENTRY2.x1 + 1.2, 3.34]] as const) g.box(0.8, y - r.floor, ENTRY2.z1 - ENTRY2.z0, { at: [x, (y + r.floor) / 2, 140], color: GRATE, layer: T.GRATE, col: true, uvScale: 0.6 });
  // the grates: raised dry islands in the bilge, striped at their edges
  for (const i of [...ISLANDS, { x: (EXIT2.x0 + EXIT2.x1) / 2, z: (EXIT2.z0 + EXIT2.z1) / 2, hx: (EXIT2.x1 - EXIT2.x0) / 2, hz: (EXIT2.z1 - EXIT2.z0) / 2 }]) {
    g.box(i.hx * 2, r.grate - r.floor, i.hz * 2, { at: [i.x, (r.floor + r.grate) / 2, i.z], color: GRATE, layer: T.GRATE, col: true, uvScale: 0.6 });
    for (const s of [-1, 1]) {
      g.box(i.hx * 2, 0.03, 0.14, { at: [i.x, r.grate + 0.015, i.z + s * (i.hz - 0.07)], color: YEL, layer: T.STRIPE, ...N });
      g.box(0.14, 0.03, i.hz * 2, { at: [i.x + s * (i.hx - 0.07), r.grate + 0.015, i.z], color: YEL, layer: T.STRIPE, ...N });
    }
  }
  water(g, r.x0, r.x1, r.z0, r.z1, r.water, BILGE);
  // the pumps along the east wall, the switchgear between them that arcs into the water
  for (const z of [126, 154]) {
    g.cyl(1.5, 1.5, 5.2, 14, { at: [r.x1 - 2.2, r.floor + 2.6, z], color: 0x5c6b63, layer: T.PLATE, col: true, grad: 0.7 });
    g.cyl(1.6, 1.6, 0.3, 14, { at: [r.x1 - 2.2, r.floor + 5.3, z], color: IRON, layer: T.METAL, ...N });
    g.cyl(0.35, 0.35, 7, 8, { at: [r.x1 - 2.2, r.floor + 8.6, z], color: IRON, layer: T.METAL, ...N });
  }
  g.box(0.6, 4.2, 5.4, { at: [SWITCH.x, SWITCH.y, SWITCH.z], color: 0x3a4a52, layer: T.PANEL, col: true, bevel: 0.05 });
  for (let i = 0; i < 4; i++) g.cyl(0.22, 0.22, 0.06, 10, { at: [SWITCH.x - 0.33, SWITCH.y + 1.2, SWITCH.z - 1.8 + i * 1.2], rot: [0, 0, Math.PI / 2], color: 0xe8e2cf, emit: 0.6, ...N });
  for (const dz of [-1.6, 0, 1.6]) g.tube([[SWITCH.x - 0.3, SWITCH.y - 2.0, SWITCH.z + dz], [SWITCH.x - 1.2, r.floor + 0.6, SWITCH.z + dz * 1.4], [SWITCH.x - 2.6, r.floor + 0.1, SWITCH.z + dz * 2]], 0.08, 6, { color: 0x1d2026, layer: T.RUBBER, ...N });
  g.push().translate(SWITCH.x - 0.32, SWITCH.y + 2.6, SWITCH.z); g.rotateY(-Math.PI / 2); pixelText(g, 'DANGER  LIVE', 0.04, { color: 0xffd23a, emit: 0.7 }); g.pop();
  // pipes along the walls, a hull's worth of crates against the north one
  for (const y of [8.5, 9.4]) g.cyl(0.25, 0.25, r.z1 - r.z0, 8, { at: [r.x0 + 0.5, y, cz], rot: [Math.PI / 2, 0, 0], color: 0x6b5a48, layer: T.METAL, ...N });
  for (const [x, z, n] of [[17, 120.2, 2], [18.2, 120.4, 1], [40.4, 160.4, 2]] as const) for (let i = 0; i < n; i++) crate(g, 1.1, { x, y: r.floor + i * 1.1, z, ry: i * 0.4, color: i % 2 ? 0x7d6a4c : 0x8f6f4c, alt: i % 2 === 0, col: true });
  for (const [x, z] of [[21, 128], [35, 128], [21, 150], [35, 150], [28, 140]] as const) pendant(g, x, r.h, z, 2.6, lamp, 6.5, 14);
  bulkhead(g, DOOR23.x - 2.6, 7.2, DOOR23.z - 0.52, Math.PI, 0xff9a6a, 4, 9);
}

function buildDock(g: Geo, roof: Geo) {
  const r = R3, lamp = 0xffa070, top = r.floor + r.h;
  g.box(r.x1 - r.x0, r.floor + 2.5, r.pool - r.z0, { at: [(r.x0 + r.x1) / 2, (r.floor - 2.5) / 2, (r.z0 + r.pool) / 2], color: 0x8a8a84, layer: T.FREESTONE, col: true, uvScale: 0.25, grad: 0.8 });
  g.box(r.x1 - r.x0, 1, r.z1 - r.pool, { at: [(r.x0 + r.x1) / 2, r.bed - 0.5, (r.pool + r.z1) / 2], color: SLIME, layer: T.ROCK, col: true, uvScale: 0.3 });
  water(g, r.x0, r.x1, r.pool, r.z1, r.water, DOCKW);
  g.box(r.x1 - r.x0, 0.04, 0.4, { at: [(r.x0 + r.x1) / 2, r.floor + 0.02, r.pool - 0.25], color: YEL, layer: T.STRIPE, ...N });
  wall(g, 'z', r.x0 - 0.5, 1, r.z0 - 1, r.z1 + 1, -2.5, top, [], STONE, T.FREESTONE);
  wall(g, 'z', r.x1 + 0.5, 1, r.z0 - 1, r.z1 + 1, -2.5, top, [], STONE, T.FREESTONE);
  wall(g, 'x', r.z1 + 0.5, 1, r.x0 - 1, r.x1 + 1, -2.5, top, [], STONE, T.FREESTONE);
  wall(g, 'x', r.z0 - 0.5, 1, r.x0 - 1, r.x1 + 1, -1, top, [{ at: DOOR23.x, w: 3.6, y: r.floor, h: 4.6 }], STONE, T.FREESTONE);
  // the passage from the bilge
  g.box(3.6, r.floor + 1, r.z0 - DOOR23.z, { at: [DOOR23.x, (r.floor - 1) / 2, (DOOR23.z + r.z0) / 2], color: STONE, layer: T.FREESTONE, col: true });
  for (const s of [-1, 1]) g.box(0.6, 4.8, r.z0 - DOOR23.z + 1, { at: [DOOR23.x + s * 2.1, r.floor + 2.4, (DOOR23.z + r.z0) / 2], color: STONE_DARK, layer: T.FREESTONE, col: true });
  roof.box(4.8, 0.6, r.z0 - DOOR23.z + 1, { at: [DOOR23.x, r.floor + 5.0, (DOOR23.z + r.z0) / 2], color: STONE_DARK, layer: T.FREESTONE, ...N });
  roof.box(r.x1 - r.x0 + 2, 1, r.z1 - r.z0 + 2, { at: [(r.x0 + r.x1) / 2, top + 0.5, (r.z0 + r.z1) / 2], color: STONE_DARK, layer: T.FREESTONE, col: true, uvScale: 0.25 });
  // the dock's stepped sides (altars), its keel blocks down the middle, mooring posts on the edge of the flooded end
  for (const [x0, x1] of [[r.x0, r.x0 + 1.4], [r.x1 - 1.4, r.x1]] as const) {
    g.box(x1 - x0, 0.4, r.pool - r.z0, { at: [(x0 + x1) / 2, r.floor + 0.2, (r.z0 + r.pool) / 2], color: 0x9a9a92, layer: T.FREESTONE, col: true, uvScale: 0.3 });
    g.box((x1 - x0) / 2, 0.8, r.pool - r.z0, { at: [x0 < 20 ? x0 + (x1 - x0) / 4 : x1 - (x1 - x0) / 4, r.floor + 0.4, (r.z0 + r.pool) / 2], color: 0xa4a49c, layer: T.FREESTONE, col: true, uvScale: 0.3 });
  }
  for (const z of [180, 188, 196]) g.box(1.4, 0.4, 2.2, { at: [28, r.floor + 0.2, z], color: OAK, layer: T.TIMBER, col: true, bevel: 0.03 });
  for (let x = r.x0 + 4; x < r.x1 - 2; x += 8) g.cyl(0.26, 0.3, 0.7, 8, { at: [x, r.floor + 0.35, r.pool - 0.9], color: IRON, layer: T.METAL, ...N });
  // the chest's plinth
  g.box(2.4, 0.3, 1.8, { at: [CHEST3.x, r.floor + 0.15, CHEST3.z], color: 0x2b2d30, layer: T.METAL, col: true, bevel: 0.04 });
  // the lamps: red dock lamps along both walls, floods on the flooded end
  for (const z of [174, 190, 206]) for (const s of [-1, 1]) bulkhead(g, s < 0 ? r.x0 + 0.02 : r.x1 - 0.02, r.floor + 4.6, z, s < 0 ? Math.PI / 2 : -Math.PI / 2, z > r.pool ? 0xbfe8f4 : lamp, 12, 16);
  for (const x of [18, 38]) pendant(g, x, top, 205, 3.4, 0xd0f0ff, 8, 15);
  pendant(g, 28, top, 182, 3.0, lamp, 9, 17);
  pendant(g, 28, top, 197, 3.0, lamp, 8, 16);
  g.push().translate((r.x0 + r.x1) / 2, r.floor + 9.7, r.z1 - 0.02); g.rotateY(Math.PI); pixelText(g, 'GRAVING DOCK', 0.2, { color: 0xe8e2cf, emit: 0.45 }); g.pop();
  dockFittings(g, roof);
}

/**
 * What makes the graving dock a dock and gives its walls a size: stone piers and a string course down both
 * sides, the caisson gate that holds the tide out at the flooded end, draught marks beside it, iron roof
 * girders, and a travelling crane on rails over the floor. The floor itself stays clear for the fight: the
 * only solid pieces are the piers on the altars and the stores against the east altar.
 */
function dockFittings(g: Geo, roof: Geo) {
  const r = R3, top = r.floor + r.h, PIER = 0x8e9198, CAP = 0xa3a59f, GATE = 0x34454a, RIB = 0x283438, CRANE = 0xb08a2c, mid = (r.x0 + r.x1) / 2;
  const course = r.floor + 9.5;
  // ---- both side walls: a pier every eight metres, standing on the altar (or in the water), under a string course
  for (const s of [-1, 1]) {
    const xw = s < 0 ? r.x0 : r.x1;
    for (const z of [170, 178, 186, 194, 202, 210]) {
      const y0 = z > r.pool ? r.bed : r.floor + 0.8;
      g.box(0.7, course - y0, 1.3, { at: [xw - s * 0.35, (course + y0) / 2, z], color: PIER, layer: T.FREESTONE, col: z < r.pool, uvScale: 0.3, grad: 0.7, bevel: 0.04 });
      g.box(0.95, 0.4, 1.6, { at: [xw - s * 0.47, course - 0.2, z], color: CAP, layer: T.FREESTONE, bevel: 0.05, ...N });
      // the corbel that carries the crane rail
      g.box(1.5, 0.5, 0.7, { at: [xw - s * 0.75, course + 0.45, z], color: PIER, layer: T.FREESTONE, bevel: 0.05, ...N });
    }
    g.box(0.34, 0.5, r.z1 - r.z0, { at: [xw - s * 0.17, course + 0.05, (r.z0 + r.z1) / 2], color: CAP, layer: T.FREESTONE, uvScale: 0.3, ...N });
    // the crane rail, a riveted girder from end to end
    g.box(0.36, 0.7, r.z1 - r.z0 - 0.4, { at: [xw - s * 1.25, course + 1.05, (r.z0 + r.z1) / 2], color: IRON, layer: T.METAL, ...N });
    g.box(0.6, 0.08, r.z1 - r.z0 - 0.4, { at: [xw - s * 1.25, course + 1.44, (r.z0 + r.z1) / 2], color: 0x5a6066, layer: T.METAL, ...N });
    // a gutter at the altar's foot
    g.box(0.4, 0.014, r.pool - r.z0, { at: [xw - s * 1.62, r.floor + 0.007, (r.z0 + r.pool) / 2], color: 0x2c3033, layer: T.FLAT, ...N });
    // shores left leaning in two bays: oak baulks against the wall
    for (const [z, n] of [[182, 3], [198, 2]] as const) for (let i = 0; i < n; i++)
      g.box(0.26, 5.4 - i * 0.5, 0.26, { at: [xw - s * (1.05 + i * 0.05), r.floor + 0.8 + (5.4 - i * 0.5) * 0.48, z + s * 0.6 + (i - 1) * 0.42], rot: [0, 0, s * (0.2 + i * 0.03)], color: i % 2 ? 0x7b6247 : OAK, layer: T.TIMBER, ...N });
  }
  // ---- joints in the floor, bay by bay
  for (const z of [174, 182, 190]) g.box(r.x1 - r.x0 - 3.6, 0.012, 0.08, { at: [mid, r.floor + 0.006, z], color: 0x4a4e52, layer: T.FLAT, ...N });
  // ---- the flooded end: the caisson gate between its jambs, holding the tide out
  const gw = 17, gy0 = r.bed, gy1 = r.floor + 7.2, zf = r.z1 - 0.3;
  g.box(gw, gy1 - gy0, 0.5, { at: [mid, (gy0 + gy1) / 2, zf], color: GATE, layer: T.METAL, uvScale: 0.35, ...N });
  for (let x = -gw / 2 + 0.2; x <= gw / 2 - 0.1; x += 2.075) g.box(0.3, gy1 - gy0, 0.34, { at: [mid + x, (gy0 + gy1) / 2, zf - 0.38], color: RIB, layer: T.METAL, ...N });
  for (const y of [r.water + 0.5, r.floor + 3.2, gy1 - 0.25]) g.box(gw, 0.36, 0.42, { at: [mid, y, zf - 0.42], color: RIB, layer: T.METAL, ...N });
  // weed and rust below the old high-water line
  g.box(gw - 0.4, 2.1, 0.06, { at: [mid, r.water + 1.9, zf - 0.27], color: SLIME, layer: T.ROCK, uvScale: 0.5, ...N });
  for (const s of [-1, 1]) {
    g.box(1.7, gy1 - gy0 + 1.2, 1.1, { at: [mid + s * (gw / 2 + 0.85), (gy0 + gy1 + 1.2) / 2, r.z1 - 0.55], color: PIER, layer: T.FREESTONE, uvScale: 0.3, grad: 0.7, bevel: 0.05, ...N });
    // a valve wheel on each jamb, and the pipe it closes
    g.torus(0.55, 0.06, 6, 16, { at: [mid + s * (gw / 2 + 0.85), r.floor + 2.2, r.z1 - 1.22], color: 0xa33c2c, layer: T.METAL, ...N });
    for (let i = 0; i < 2; i++) g.box(1.06, 0.06, 0.06, { at: [mid + s * (gw / 2 + 0.85), r.floor + 2.2, r.z1 - 1.22], rot: [0, 0, (i * Math.PI) / 2 + 0.4], color: 0xa33c2c, layer: T.METAL, ...N });
    g.cyl(0.2, 0.2, r.floor + 2.2 - r.bed, 10, { at: [mid + s * (gw / 2 + 0.85), (r.floor + 2.2 + r.bed) / 2, r.z1 - 1.18], color: IRON, layer: T.METAL, ...N });
  }
  g.box(gw + 5, 1.1, 1.2, { at: [mid, gy1 + 0.65, r.z1 - 0.6], color: CAP, layer: T.FREESTONE, uvScale: 0.3, bevel: 0.06, ...N });
  // draught marks up the west jamb, from the water to the coping
  for (let i = 0; i < 5; i++) {
    const y = r.water + 1.0 + i * 1.5;
    g.box(0.7, 0.07, 0.03, { at: [mid - gw / 2 - 0.85, y, r.z1 - 1.12], color: 0xe8e2cf, emit: 0.25, ...N });
    g.push().translate(mid - gw / 2 - 0.85, y + 0.24, r.z1 - 1.11); g.rotateY(Math.PI); pixelText(g, String((i + 1) * 2), 0.07, { color: 0xe8e2cf, emit: 0.25 }); g.pop();
  }
  // ---- the roof: iron girders across, bay by bay
  for (const z of [170, 178, 186, 194, 202, 210]) {
    roof.box(r.x1 - r.x0, 1.0, 0.24, { at: [mid, top - 0.5, z], color: IRON, layer: T.METAL, ...N });
    roof.box(r.x1 - r.x0, 0.1, 0.7, { at: [mid, top - 1.0, z], color: 0x4d5358, layer: T.METAL, ...N });
  }
  // ---- the travelling crane, parked over the keel blocks: two girders, end carriages, a crab and its hook
  const cz = 188, cy = course + 1.48, span = r.x1 - r.x0 - 2.5;
  for (const dz of [-0.9, 0.9]) {
    g.box(span, 1.1, 0.34, { at: [mid, cy + 0.75, cz + dz], color: CRANE, layer: T.METAL, uvScale: 0.4, ...N });
    g.box(span, 0.1, 0.6, { at: [mid, cy + 0.2, cz + dz], color: 0x8a6c22, layer: T.METAL, ...N });
  }
  for (const s of [-1, 1]) {
    g.box(0.8, 0.9, 3.4, { at: [mid + s * span / 2, cy + 0.5, cz], color: IRON, layer: T.METAL, bevel: 0.05, ...N });
    g.box(0.5, 0.36, 3.0, { at: [mid + s * (span / 2 - 0.6), cy + 1.1, cz], color: YEL, layer: T.STRIPE, ...N });
  }
  const tx = mid - 4;
  g.box(2.2, 0.9, 2.3, { at: [tx, cy + 1.6, cz], color: IRON, layer: T.METAL, bevel: 0.06, ...N });
  g.cyl(0.45, 0.45, 1.5, 12, { at: [tx, cy + 1.1, cz], rot: [0, 0, Math.PI / 2], color: 0x6a7076, layer: T.METAL, ...N });
  for (const dx of [-0.22, 0.22]) g.box(0.05, 4.6, 0.05, { at: [tx + dx, cy - 1.5, cz], color: 0x8a8f94, layer: T.METAL, ...N });
  g.box(0.7, 0.6, 0.36, { at: [tx, cy - 4.0, cz], color: YEL, layer: T.STRIPE, bevel: 0.05, ...N });
  g.torus(0.26, 0.07, 6, 12, { at: [tx, cy - 4.6, cz], color: IRON, layer: T.METAL, ...N });
  // ---- stores against the east altar, out of the way of the fight
  for (const [x, z, n] of [[43.6, 177, 2], [43.7, 178.5, 1]] as const) for (let i = 0; i < n; i++) crate(g, 1.1, { x, y: r.floor + i * 1.1, z, ry: 0.1 + i * 0.35, alt: i === 1, col: true });
  barrel(g, 0.95, { x: 43.7, y: r.floor, z: 175.4, col: true }); barrel(g, 0.9, { x: 12.5, y: r.floor, z: 176.6, col: true });
  // a cool flood on the gate, so the far end reads from the door
  addPool(X + mid, Y + r.floor + 5.5, r.z1 - 3.5, 0.55, 0.82, 0.92, 7, 14);
}

export function buildLocksShell(game: Game) {
  buildOutfall(game);
  const g = game.chunks.named('locks'), roof = game.chunks.named('locks_roof');
  g.at(X, Y, 0, 0, () => {
    roof.push().translate(X, Y, 0);
    buildLock(g, roof);
    buildBilge(g, roof);
    buildDock(g, roof);
    roof.pop();
  });
  // the lamp bake lays this interior's light on its own floors
  SKY_FLOORS.push((x, z) => {
    const lx = x - X;
    if (lx < R1.x0 - 2 || lx > R3.x1 + 2 || z < R1.z0 - 2 || z > R3.z1 + 2) return null;
    return Y + floorAt(lx, z);
  });
}
