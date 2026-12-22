// The Unfinished Giant: a stone giant the old masons were carving out of the
// Hollowstone Quarry's north-east wall and never finished. He kneels on his
// right knee with his left boot planted on the pit floor, holds his right
// hand out palm-up as if for a bird to land on, and his left arm is still a
// rough block of the cliff. His back is the cliff itself.
//
// The climb (the mini dungeon) goes boots to crown in four beats, each ended
// by a flat arena with low kerbs:
//   (a) the boots yard, on the pit floor in front of his boots;
//   (b) the knee terrace, on his levelled left thigh, by a stair tower of
//       cut blocks and scaffold against the east wall;
//   (c) the palm, across the belt ledge and up stone steps in his sleeve;
//   (d) the shoulder, back along the forearm, through a tunnel in the crook
//       of the elbow and up a masons' scaffold on the arm;
//   then past his ear by a scaffold stair to the crown, a round platform of
//   unfinished blocks where The Foreman waits.
// Two rope lifts (boots ↔ knee, palm ↔ shoulder) unlock once you reach
// their tops; catch nets sit under the most exposed walks.
//
// Everything is modelled in the Giant's own frame: x across his body (his
// left is +x), z out of the cliff toward the pit (he faces +z), y up from the
// quarry floor. `giantToWorld` maps it onto the map.
import * as THREE from 'three';
import { Geo } from '../art/geo.ts';
import type { FireId } from '../data/roster.ts';
import { hewnStone, PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';
import { ZIPLINES } from '../game/data/rigs.ts';
import type { ZipLine } from '../game/data/rigs.ts';
import { plantedBoot, yardOffcut } from './giantBoot.ts';
import { dressQuarry } from './giantQuarry.ts';
import { BOWL_FLAME_H, C_BRACE, chiselLines, FAINT, flameBowl, flight, hayCart, hayStack, HS, kerb, liftGear, littleTree, masonsMark, mossPatch, nest, net, plankDeck, PLINTH_H, post, stoneDeck, wardenPlinth } from './giantKit.ts';
import type { V3 } from './giantKit.ts';
import type { Heights } from './heights.ts';
import { QUARRY_FLOOR_Y } from './layout.ts';

export { BOWL_FLAME_H, PLINTH_H };
export type { V3 };

// ------------------------------------------------------------------ the frame
/** Where the Giant's frame sits: on the quarry floor at the foot of the north-east wall. */
export const GIANT_ORIGIN = { x: 173.5, y: QUARRY_FLOOR_Y, z: -166.6 } as const;
/** He faces south-south-west, straight out of the wall toward the ramp road. */
export const GIANT_YAW = -Math.PI / 6;
const CS = Math.cos(GIANT_YAW), SN = Math.sin(GIANT_YAW);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Giant frame → world. */
export function giantToWorld(x: number, y: number, z: number): V3 {
  return [r2(GIANT_ORIGIN.x + x * CS + z * SN), r2(GIANT_ORIGIN.y + y), r2(GIANT_ORIGIN.z - x * SN + z * CS)];
}
/** World → Giant frame (for tests and tools). */
export function worldToGiant(x: number, y: number, z: number): V3 {
  const dx = x - GIANT_ORIGIN.x, dz = z - GIANT_ORIGIN.z;
  return [dx * CS - dz * SN, y - GIANT_ORIGIN.y, dx * SN + dz * CS];
}

// ------------------------------------------------------------------ the data
export type GiantArenaId = 'boots' | 'knee' | 'palm' | 'shoulder' | 'crown';
export interface GiantArena { id: GiantArenaId; x: number; y: number; z: number; r: number }
export interface GiantSpot { x: number; y: number; z: number; yaw: number }
export interface GiantLift {
  id: string;
  /** the rope's ends, as registered in ZIPLINES (ROPE_HANG above the floor you stand on) */
  a: V3; b: V3;
  /** where you stand to grab each end */
  aFoot: V3; bFoot: V3;
  from: GiantArenaId; to: GiantArenaId;
  /** locked until the player has stood in this arena once (see rigLock in game/rigs.ts) */
  unlocksAt: GiantArenaId;
}
export interface GiantData {
  /** the four beats and the crown, in climbing order; y is the floor */
  arenas: GiantArena[];
  /** the walkable line from the entry to the crown, points ≤ 4 m apart */
  route: V3[];
  entry: V3;
  crown: V3;
  bossSpot: GiantSpot;
  /** off the main path: small rewards for exploring */
  chestSpots: GiantSpot[];
  /** where the flame sits in each arena's cold stone bowl (the bowl stands BOWL_FLAME_H below) */
  braziers: { x: number; y: number; z: number }[];
  lifts: GiantLift[];
  /** empty plinths where dormant stone wardens stand: y is the plinth top (the floor is PLINTH_H below) */
  wardenSpots: GiantSpot[];
}

// Local (Giant frame) layout. Every number here is also what the colliders use.
const A_BOOTS = { x: 12, y: 0, z: 28, r: 7.5 };
const A_KNEE = { x: 16, y: 34, z: 18.5, r: 7 };
const A_PALM = { x: -21, y: 46.5, z: 26, r: 7 };
const A_SHOULDER = { x: -21, y: 66, z: 8, r: 7 };
const A_CROWN = { x: 6, y: 88, z: 12, r: 11 };

// the climb, as local waypoints (each pair is a straight walk on one surface)
const ROUTE_L: V3[] = [
  [12, 0, 28], [22.6, 0, 22.4], [33.5, 0, 20.5],
  // stair tower: stone flights, then scaffold
  [33.5, 0, 18.5], [33.5, 8.5, 6.5], [33.5, 8.5, 5], [38.5, 8.5, 5], [38.5, 8.5, 6.5], [38.5, 17, 18.5], [38.5, 17, 20],
  [33.5, 17, 20], [33.5, 17, 18.5], [33.5, 25.5, 6.5], [33.5, 25.5, 5], [38.5, 25.5, 5], [38.5, 25.5, 6.5], [38.5, 34, 18.5],
  [38.5, 34, 20], [31.5, 34, 20], [23, 34, 20],
  // the knee terrace
  [16, 34, 18.5],
  // up the plank stair to the belt, along the belt walk, up the sleeve steps to the palm
  [9.3, 34, 17], [-3.7, 43, 17], [-9.5, 43, 21], [-14, 46.5, 21],
  [-21, 46.5, 26],
  // up the wrist, along the forearm, through the crook of the elbow
  [-20.6, 46.5, 22.4], [-20, 47.5, 18.6], [-18.3, 47.5, 13], [-25, 47.5, 4.5], [-27, 47.5, 4.5],
  // the arm scaffold
  [-27, 47.5, 6.5], [-27, 56.75, 18.5], [-27, 56.75, 20], [-30.75, 56.75, 20], [-30.75, 56.75, 18.5], [-30.75, 66, 6.5], [-30.75, 66, 4.5],
  [-27, 66, 5],
  // the shoulder
  [-21, 66, 8],
  // past the ear to the crown
  [-14, 66, 2], [-11.5, 66, 2], [-11.5, 66, 3.5], [-11.5, 77, 19], [-11.5, 77, 20.5], [-8, 77, 20.5], [-8, 77, 19], [-8, 88, 5.5], [-8, 88, 3.8], [-3, 88, 4],
  [6, 88, 12],
];

/** A rope lift's rope runs this far above the floor at each end (the rider hangs 2.42 m below it). */
export const ROPE_HANG = 2.5;
// where you stand to grab each lift (bottom a, top b)
const LIFT1 = { a: [13, 0, 30] as V3, b: [13, 34, 25.5] as V3 };
const LIFT2 = { a: [-21.5, 46.5, 30] as V3, b: [-20, 66, 14.4] as V3 };
/** The rope's end above a foot, pushed `out` m away from the other end: the top ends hang just past their deck edge so the rider never passes through the deck. */
const ropeAt = (foot: V3, other: V3, out = 0): V3 => {
  const dx = foot[0] - other[0], dz = foot[2] - other[2], l = Math.hypot(dx, dz) || 1;
  return giantToWorld(foot[0] - (dx / l) * out, foot[1] + ROPE_HANG, foot[2] - (dz / l) * out);
};

const CHESTS_L: [x: number, y: number, z: number, yaw: number][] = [
  [-1.6, 9.05, 2.5, -Math.PI / 2], // on his kneeling calf, up a mason's plank from the floor
  [19, 43, 13, 0], // at the far end of the belt ledge, over the buckle
  [26.5, 25.5, 7.6, Math.PI / 2], // on the rough fist of the unfinished arm, off the stair tower
];
const BOWLS_L: V3[] = [[18, 0, 34], [21.5, 34, 13.5], [-26.5, 46.5, 31.2], [-23.5, 66, 3.6], [6, 88, 3.6]];
const WARDENS_L: [x: number, y: number, z: number, yaw: number][] = [
  [4.5, 0, 33, 0.3], [20.5, 0, 33.5, -0.3], // flanking the boots yard
  [21.5, 34, 24.5, -0.6], // the knee terrace
  [-6, 43, 12.2, 0], // on the belt
  [-26.6, 46.5, 21.2, 0.7], [-16, 46.5, 31.6, -2.6], // the palm
  [-27.5, 66, 13.5, 0.5], [-14, 66, 13.5, -0.4], // the shoulder
  [0, 88, 18, 2.6], [12, 88, 18, -2.6], // either side of the crown
];

function densify(pts: V3[], step: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
    for (let k = 0; k < n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const arena = (id: GiantArenaId, a: { x: number; y: number; z: number; r: number }): GiantArena => {
  const [x, y, z] = giantToWorld(a.x, a.y, a.z);
  return { id, x, y, z, r: a.r };
};
const spot = (s: readonly [number, number, number, number]): GiantSpot => {
  const [x, y, z] = giantToWorld(s[0], s[1], s[2]);
  return { x, y, z, yaw: r2(s[3] + GIANT_YAW) };
};
const BOSS_L: [number, number, number, number] = [6, 88, 13.5, Math.atan2(-7.5, -9.5)];

export const GIANT: GiantData = {
  arenas: [arena('boots', A_BOOTS), arena('knee', A_KNEE), arena('palm', A_PALM), arena('shoulder', A_SHOULDER), arena('crown', A_CROWN)],
  route: densify(ROUTE_L, 4).map(([x, y, z]) => giantToWorld(x, y, z)),
  entry: giantToWorld(A_BOOTS.x, A_BOOTS.y, A_BOOTS.z),
  crown: giantToWorld(A_CROWN.x, A_CROWN.y, A_CROWN.z),
  bossSpot: spot(BOSS_L),
  chestSpots: CHESTS_L.map(spot),
  braziers: BOWLS_L.map(([x, y, z]) => { const w = giantToWorld(x, y + BOWL_FLAME_H, z); return { x: w[0], y: w[1], z: w[2] }; }),
  lifts: [
    { id: 'giant_lift_1', a: ropeAt(LIFT1.a, LIFT1.b), b: ropeAt(LIFT1.b, LIFT1.a, 0.8), aFoot: giantToWorld(...LIFT1.a), bFoot: giantToWorld(...LIFT1.b), from: 'boots', to: 'knee', unlocksAt: 'knee' },
    { id: 'giant_lift_2', a: ropeAt(LIFT2.a, LIFT2.b), b: ropeAt(LIFT2.b, LIFT2.a, 0.9), aFoot: giantToWorld(...LIFT2.a), bFoot: giantToWorld(...LIFT2.b), from: 'palm', to: 'shoulder', unlocksAt: 'shoulder' },
  ],
  wardenSpots: WARDENS_L.map(([x, y, z, yaw]) => spot([x, y + PLINTH_H, z, yaw])),
};

/** The fires in the Giant's five bowls, in climbing order: the last is the old beacon on his head. */
export const GIANT_FIRES: FireId[] = ['quarry_boots', 'giant_knee', 'giant_palm', 'giant_shoulder', 'beacon_quarry'];
/** Where one of the Giant's fires burns ([x, z]), or undefined for any other fire. */
export function giantFireXZ(id: FireId): [number, number] | undefined {
  const b = GIANT.braziers[GIANT_FIRES.indexOf(id)];
  return b ? [b.x, b.z] : undefined;
}

// the two rope lifts on the Giant (two-way, locked until their tops are reached)
function register(z: ZipLine): void { if (!ZIPLINES.some((o) => o.id === z.id)) ZIPLINES.push(z); }
register({ id: 'giant_lift_1', a: GIANT.lifts[0].a, b: GIANT.lifts[0].b, speed: 7, twoWay: true, label: 'Ride the rope lift' });
register({ id: 'giant_lift_2', a: GIANT.lifts[1].a, b: GIANT.lifts[1].b, speed: 7, twoWay: true, label: 'Ride the rope lift' });

// ------------------------------------------------------------------ build
/** The Giant, his climb, and the dressing of the whole quarry, in one PropSet. */
export function buildGiant(H: Heights): PropSet {
  const ps = new PropSet();
  const ground = (lx: number, lz: number) => { const [x, , z] = giantToWorld(lx, 0, lz); return H.h(x, z) - GIANT_ORIGIN.y; };
  ps.at(GIANT_ORIGIN.x, GIANT_ORIGIN.y, GIANT_ORIGIN.z, GIANT_YAW, 1, () => {
    giantBody(ps, ground);
    giantFace(ps);
    giantClimb(ps, ground);
    giantLife(ps);
  });
  dressQuarry(ps, H);
  return ps;
}

// ------------------------------------------------------------------ his body
const stone = (lumpy = 0.3, seed = 1) => ({ color: HS.lo, colorTop: HS.hi, flat: true, lumpy, seed, speckle: 0.04 });
const warmStone = (lumpy = 0.3, seed = 1) => ({ color: HS.warm, colorTop: HS.hi, flat: true, lumpy, seed, speckle: 0.04 });
const rough = (lumpy = 0.5, seed = 1) => ({ color: HS.roughLo, colorTop: HS.roughHi, flat: true, lumpy, seed, speckle: 0.07 });

function giantBody(ps: PropSet, ground: (x: number, z: number) => number): void {
  const S = ps.stone;

  // ---- the left boot, planted on the floor
  plantedBoot(ps, ground);
  ps.at(22.7, 4.6, 6, Math.PI / 2, 1, () => masonsMark(ps, 0, 1.6));
  ps.box(16, 4.5, 7.5, 6.5, 4.5, 10.5);

  // ---- left shin, knee and the levelled thigh (the knee terrace)
  S.limb(16, 9, 8.5, 16, 27, 16, 6.2, 5.6, 9, stone(0.25, 7));
  for (let i = 0; i < 3; i++) S.box(11.8, 0.7, 1.6, [16, 14 + i * 4, 13.6 + i * 1.6, -0.4, 0, 0], { color: HS.lo, colorTop: HS.mid, lumpy: 0.1 });
  S.ico(1, 1, [16, 28.2, 19, 0, 0, 0, 6, 5.2, 5.4], warmStone(0.25, 8));
  S.box(14, 9.6, 21, [16, 29, 13.5], stone(0, 9));
  for (const sx of [-1, 1]) S.ico(1, 1, [16 + sx * 6.9, 28.6, 14, 0, 0, 0, 1.6, 4.6, 9.8], stone(0.2, 10 + sx));
  S.box(13.6, 0.5, 13.6, [16, 33.75, 17.6], { color: HS.mid, colorTop: HS.hi, speckle: 0.05 }); // the dressed top
  ps.box(16, 18.5, 12.5, 5.8, 8.5, 5);
  ps.box(16, 28, 21.5, 5, 5, 3);
  ps.box(16, 29, 13.5, 7, 5, 10.5);

  // ---- the right leg, kneeling: calf flat on the floor, heel up against the cliff
  S.box(12, 8.4, 15, [-3, 4.2, 4.2], stone(0.3, 12));
  S.box(10.4, 0.6, 9, [-3, 8.75, 3.6], { color: HS.mid, colorTop: HS.hi });
  hewnStone(S, -3, -.22, -2.4, 12.4, 12.72, 5, HS.roughLo, 0xc2b095);
  S.ico(1, 1, [-3, 7, 12.8, 0, 0, 0, 6.2, 6.6, 5.4], warmStone(0.3, 14));
  S.limb(-3, 9, 12.5, -3, 31, 3, 6.6, 7.2, 9, stone(0.3, 15));
  ps.box(-3, 4.5, 4.2, 6, 4.5, 7.5);
  ps.box(-3, 6.8, 13.2, 5.6, 6.8, 4.6);
  ps.box(-3, 17.5, 9.5, 6.2, 5.5, 4);
  ps.box(-3, 27.5, 5, 6.6, 5, 5);

  // ---- tunic skirt, belt and buckle
  S.cyl(14.4, 16, 11, 12, [6, 27.4, -4.6], { color: HS.lo, colorTop: HS.mid, flat: true, lumpy: 0.3, seed: 16 });
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.24;
    S.box(1.3, 10.4, 1.1, [6 + Math.sin(a) * 15.3, 32.6, -4.6 + Math.cos(a) * 15.3, 0.05, a, 0], { color: HS.roughLo, colorTop: HS.mid });
  }
  ps.box(6, 31.5, 2, 15.5, 6.5, 9);
  S.box(35.2, 5, 20, [5.6, 40.5, 5], { color: 0x998a72, colorTop: 0xbfae90, flat: true, lumpy: 0.15, seed: 17 });
  for (let i = 0; i < 9; i++) S.box(1.2, 1.2, 0.5, [-9 + i * 1.9 + (i > 3 ? 11 : 0), 40.5, 15.1], { color: HS.mid, colorTop: HS.hi });
  S.box(7.4, 4.6, 1.2, [6, 40.4, 15.3], { color: 0xb59a64, colorTop: 0xd9bf80, lumpy: 0.05 });
  S.box(3.4, 1.8, 0.4, [6, 40.4, 15.95], { color: 0x6f5f45 });
  ps.at(-8, 40.4, 15.1, 0, 0.9, () => masonsMark(ps, 3));
  ps.box(5.6, 40.5, 5, 17.6, 2.5, 10);

  // ---- belly, chest, collar and neck (the collarbone shelf is flush with his shoulder)
  S.ico(1, 1, [6, 48, 2, 0, 0, 0, 15.5, 7.6, 9], stone(0.35, 18));
  S.ico(1, 1, [6, 57.5, 3.5, 0, 0, 0, 16.5, 8.5, 10.5], stone(0.35, 19));
  for (const sx of [-1, 1]) S.ico(1, 1, [6 + sx * 6, 57.8, 10.8, 0, 0, 0, 6.2, 4.6, 3.6], warmStone(0.25, 20 + sx));
  S.cyl(8.4, 9.2, 2.2, 10, [6, 63.4, 6.5], { color: HS.mid, colorTop: HS.hi, flat: true, lumpy: 0.2 });
  S.cyl(6.8, 7.2, 6, 9, [6, 63, 7], stone(0.2, 22));
  ps.box(6, 47.5, 3.5, 15, 4.5, 7.5);
  ps.box(6, 59, 4.5, 16.5, 7, 9.5);
  ps.box(6, 67, 6, 7, 1.5, 7);

  // ---- the right arm: shoulder terrace, upper arm, the elbow with its tunnel, forearm and open hand
  S.ico(1, 1, [-18, 59.4, 7, 0, 0, 0, 8.2, 6.4, 8.2], stone(0.3, 23));
  S.box(15.5, 1, 15, [-17.75, 65.5, 7.5], { color: HS.mid, colorTop: HS.hi, speckle: 0.05 });
  ps.box(-17.75, 60.5, 7.5, 7.75, 5.5, 7.5);
  S.limb(-18, 54.5, 6.5, -18, 61, 6.5, 6.1, 6.6, 9, stone(0.3, 24));
  elbow(ps);
  S.limb(-18.6, 43.5, 12, -20, 43.5, 19.2, 3.9, 3.9, 9, stone(0.2, 25));
  S.ico(1, 1, [-20.2, 44.4, 19.4, 0, 0, 0, 4.6, 3.4, 2.6], warmStone(0.2, 26));
  ps.box(-19.3, 43.5, 15.6, 3.9, 3.9, 3.8, Math.atan2(-1.4, 7.2));
  hand(ps);

  // ---- the left arm: still a rough block of the cliff, its fist resting on a ledge of rock
  S.box(9.4, 33, 8.85, [26.5, 41.6, 0.08], rough(0.5, 27));
  S.box(11.5, 10.5, 14, [27, 61, 3], rough(0.5, 28));
  S.box(9.6, 7.8, 13.5, [26.5, 21.6, 3.3], rough(0.4, 29));
  S.box(9.2, 0.4, 7.6, [26.4, 25.3, 6.3], { color: HS.mid, colorTop: HS.hi });
  S.box(9.8, 17.8, 10.5, [26.5, 8.9, 1.75], rough(0.5, 30));
  ps.at(26.5, 41.6, 4.5, 0, 1, () => chiselLines(ps, 8.4, 30, 1.2, 0.15, 31));
  ps.at(26.5, 9, 7.05, 0, 1, () => chiselLines(ps, 8.6, 15, 1.3, 0.2, 32));
  ps.at(31.25, 41, 3, Math.PI / 2, 1, () => chiselLines(ps, 11, 28, 1.4, 0.1, 33));
  // the masons' guide lines for the arm they meant to carve, faintly lit
  for (const [x, y0, y1] of [[23.6, 27, 56], [29.4, 27, 56]] as const) S.box(0.14, y1 - y0, 0.1, [x, (y0 + y1) / 2, 4.55], { color: HS.mark, glow: FAINT });
  ps.at(26.5, 50, 4.55, 0, 1.4, () => masonsMark(ps, 1));
  ps.box(26.5, 41.6, 0.08, 4.7, 16.5, 4.43);
  ps.box(27, 61, 3, 5.75, 5.25, 7);
  ps.box(26.5, 21.6, 3.3, 4.8, 3.9, 6.75);
  ps.box(26.5, 8.9, 1.75, 4.9, 8.9, 5.25);
}

/** The elbow, built around the tunnel through its crook. */
function elbow(ps: PropSet): void {
  const S = ps.stone;
  S.box(12, 8.5, 13, [-18, 43.25, 6.5], stone(0.3, 40));
  S.box(12.6, 3.8, 13.4, [-18, 53.4, 6.5], stone(0.3, 41));
  S.box(4, 4.2, 13, [-14, 49.5, 6.5], stone(0.25, 42));
  S.box(4, 4.2, 8, [-18, 49.5, 4], stone(0.25, 43));
  S.box(1.8, 4.2, 2, [-23.1, 49.5, 12], stone(0.2, 44));
  ps.box(-18, 43.25, 6.5, 6, 4.25, 6.5);
  ps.box(-18, 53.4, 6.5, 6.3, 1.9, 6.7);
  ps.box(-14, 49.5, 6.5, 2, 2, 6.5);
  ps.box(-18, 49.5, 4, 2, 2, 4);
  ps.box(-23.1, 49.5, 12, 0.9, 2, 1);
  // the tunnel: floor, lining walls, ceiling, and an arch at each mouth
  const m0: V3 = [-18.3, 47.5, 13], m1: V3 = [-25, 47.5, 4.5];
  const dx = m1[0] - m0[0], dz = m1[2] - m0[2], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  const nx = dz / len, nz = -dx / len, mx = (m0[0] + m1[0]) / 2, mz = (m0[2] + m1[2]) / 2;
  ps.ramp(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], 1.6, 0.5);
  S.box(3.4, 0.3, len, [mx, 47.35, mz, 0, yaw, 0], { color: HS.roughLo, colorTop: HS.lo, speckle: 0.06 });
  for (const s of [-1, 1]) {
    S.box(0.5, 4.2, len, [mx + nx * s * 1.85, 49.6, mz + nz * s * 1.85, 0, yaw, 0], { color: HS.roughLo, colorTop: HS.lo, lumpy: 0.05 });
    ps.box(mx + nx * s * 1.85, 49.6, mz + nz * s * 1.85, 0.25, 2.1, len / 2, yaw);
  }
  S.box(4.2, 0.5, len, [mx, 51.6, mz, 0, yaw, 0], { color: HS.roughLo, colorTop: HS.lo });
  for (const [p, k] of [[m0, 0], [m1, 1]] as const) {
    for (let i = 0; i <= 6; i++) {
      const a = (Math.PI * i) / 6;
      const ox = Math.cos(a) * 2.1, oy = Math.sin(a) * 2.4;
      S.box(1.1, 0.9, 1.0, [p[0] + nx * ox, 47.6 + oy + (i === 0 || i === 6 ? 0.4 : 0.9), p[2] + nz * ox, 0, yaw, a - Math.PI / 2], { color: HS.lo, colorTop: HS.hi, lumpy: 0.05, seed: i + k * 7 });
    }
  }
  // marks inside, to find your way by
  for (let i = 0; i < 3; i++) {
    const t = (i + 0.5) / 3;
    ps.at(m0[0] + dx * t + nx * 1.55, 49.8, m0[2] + dz * t + nz * 1.55, yaw - Math.PI / 2, 0.5, () => masonsMark(ps, i + 2));
  }
}

// A mineral joint runs obliquely across the hand. Subdivide only faces
// traversed by its edge; all new vertices lie in the original knuckle planes.
function weatherFinger(stone: Geo, shell: THREE.BufferGeometry, center: number, rise: number): void {
  const points = shell.getAttribute('position'), normals = shell.getAttribute('normal');
  const out: number[] = [], colors: number[] = [], indices: number[] = [];
  const shade = new THREE.Color(0xa5937c), crown = new THREE.Color(HS.hi);
  const iron = new THREE.Color(0xbc9877), seam = new THREE.Color(0x756855);
  const pigment = new THREE.Color();
  type Sample = { p: THREE.Vector3; bed: number };
  function split(poly: Sample[], level: number): [Sample[], Sample[]] {
    const low: Sample[] = [], high: Sample[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      (a.bed < level ? low : high).push(a);
      if ((a.bed < level) === (b.bed < level)) continue;
      const cut = { p: a.p.clone().lerp(b.p, (level-a.bed)/(b.bed-a.bed)), bed: level };
      low.push(cut);
      high.push(cut);
    }
    return [low, high];
  }
  for (let v = 0; v < points.count; v += 3) {
    let face: Sample[] = [];
    for (let j = v; j < v + 3; j++) {
      const p = new THREE.Vector3().fromBufferAttribute(points, j);
      const across = p.x - center;
      // The joint breaks direction at the central facet, then runs under the lip.
      const dip = 0.76 * across + 0.18 * Math.abs(across - 0.23)
        + 0.21 * Math.sin(p.y * 2.7 + center * 0.65) + 0.48 * Math.sin(center * 0.81);
      face.push({ p, bed: 0.59 * (p.y - 48.21 - rise) - dip - 0.36 * (p.z - 34.15) });
    }
    const pieces: Sample[][] = [];
    for (const level of [-0.075, -0.014, 0.032]) {
      if (!face.some(q => q.bed < level) || !face.some(q => q.bed >= level)) continue;
      const [low, high] = split(face, level);
      pieces.push(low);
      face = high;
    }
    pieces.push(face);
    for (const poly of pieces) {
      const start = out.length / 3;
      for (const {p, bed} of poly) {
        const height = THREE.MathUtils.clamp((p.y - 44.7) / 5.4, 0, 1);
        const ridge = Math.max(0, 1 - Math.abs(bed - 0.6) / 1.6);
        const fracture = Math.max(0, 1 - Math.abs(bed + 0.014) / (bed < -0.014 ? 0.061 : 0.046));
        const rim = Math.max(0, 1 - Math.abs(bed - 0.032) / 0.09);
        const exposure = 0.35 + 0.65 * Math.max(0, Math.cos(p.y * 1.7 + p.z * 0.59 + center));
        pigment.copy(shade).lerp(crown, 0.22 + height * 0.70)
          .lerp(iron, ridge * (0.24 + 0.10 * normals.getX(v)))
          .lerp(crown, rim * 0.23).lerp(seam, fracture * exposure * 0.66);
        out.push(p.x,p.y,p.z);
        colors.push(pigment.r,pigment.g,pigment.b);
      }
      for (let i = 1; i < poly.length - 1; i++) indices.push(start,start+i,start+i+1);
    }
  }
  const painted = new THREE.BufferGeometry();
  painted.setAttribute('position',new THREE.Float32BufferAttribute(out,3));
  painted.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  painted.setIndex(indices);
  stone.add(painted, { painted: true, flat: true, megalith: true });
  painted.dispose();
}

/** The open right hand, palm up: the third beat. */
function hand(ps: PropSet): void {
  const S = ps.stone;
  S.box(14, 4, 14.4, [-21, 44.5, 26.2], { color: HS.warm, colorTop: HS.hi, flat: true, lumpy: 0.12, seed: 50 });
  S.ico(1, 1, [-21, 42.8, 26.2, 0, 0, 0, 7.4, 2.6, 7.6], stone(0.2, 51));
  // palm lines, chiselled shallow into the walking surface
  const lines: [number, number, number, number][] = [[-24, 23.5, 9, 0.5], [-20, 27.5, 10, -0.35], [-17.5, 24, 6, 1.1]];
  for (const [x, z, l, ry] of lines) S.box(0.3, 0.06, l, [x, 46.52, z, 0, ry, 0], { color: HS.chisel });
  // fingers curling up at the far end: a kerb you can lean on
  // Each finger rises from the palm into a knuckle, then curls
  // back toward the open hand. The shorter little finger leaves the bowl clear.
  const fingers = [
    [-26.2, -0.19, -0.47, 0.91], [-22.7, -0.06, 0.12, 0.99],
    [-19.2, 0.07, 0.42, 1.02], [-15.8, 0.18, -0.12, 0.98],
  ];
  fingers.forEach(([x, splay, rise, width]) => {
    const shell = new Geo().sweep([
      [x, 44.45, 31.95, 1.48 * width], [x, 45.15, 33.52, 1.67 * width],
      [x + splay, 46.36, 35.03, 1.46 * width], [x + splay, 47.30 + rise, 35.67, 1.50 * width],
      [x + splay, 48.18 + rise, 35.72, 1.34 * width], [x + splay, 48.67 + rise, 35.26, 1.24 * width],
      [x + splay * 1.25, 48.65 + rise, 34.55, 1.09 * width],
      [x + splay * 1.25, 48.46 + rise, 34.15, 0.76 * width],
    ], 8, { flat: true }, 0.84).build();
    weatherFinger(S, shell, x, rise);
    shell.dispose();
  });
  ps.box(-21, 45.5, 34.6, 7, 3, 1.3);
  // the thumb along the inner edge
  S.limb(-13.2, 44.6, 23.6, -12.6, 47.4, 29.6, 1.9, 1.7, 7, warmStone(0.1, 60));
  S.ico(1, 1, [-12.7, 48.2, 30.3, 0, 0, 0, 1.7, 1.5, 1.7], warmStone(0.1, 61));
  ps.box(-12.8, 46.5, 27.5, 1.6, 2.2, 3.4);
  ps.box(-21, 44.5, 26.2, 7, 2, 7.2);
  // low kerbs: the outer edge of the hand and the heel
  kerb(ps, -28.15, 19.2, -28.15, 33.2, 46.5, 'stone', 0.45);
  kerb(ps, -27.9, 19.15, -22.3, 19.15, 46.5, 'stone', 0.45);
  kerb(ps, -18.3, 19.15, -14.3, 19.15, 46.5, 'stone', 0.45);
}

// ------------------------------------------------------------------ his face and crown
function giantFace(ps: PropSet): void {
  const S = ps.stone, L = ps.leaf;
  // head: cranium, jaw, the dressed face plane, brow
  S.ico(1, 1, [6, 78.4, 9.5, 0, 0, 0, 8.6, 8, 10], stone(0.35, 70));
  S.box(15.4, 10, 15, [6, 70.5, 11.5], stone(0.35, 71));
  S.box(13.6, 14, 3, [6, 75, 18.6], { color: HS.warm, colorTop: HS.hi, flat: true, lumpy: 0.15, seed: 72 });
  S.box(14.4, 5, 4, [6, 81.4, 17.2], stone(0.2, 73));
  S.box(13.6, 1.4, 2.2, [6, 79.4, 20.1, 0.1, 0, 0], { color: HS.lo, colorTop: HS.hi, lumpy: 0.08 });
  // closed eyes: soft lids and a gentle downward curve
  for (const ex of [2.4, 9.6]) {
    S.ico(1, 1, [ex, 77.3, 19.95, 0, 0, 0, 2.2, 1.15, 0.9], { color: HS.mid, colorTop: HS.hi, flat: true });
    S.box(1.5, 0.24, 0.3, [ex - 1.3, 76.75, 20.8, 0, 0, -0.35], { color: HS.dark });
    S.box(1.4, 0.24, 0.3, [ex, 76.5, 20.9], { color: HS.dark });
    S.box(1.5, 0.24, 0.3, [ex + 1.3, 76.75, 20.8, 0, 0, 0.35], { color: HS.dark });
  }
  // nose, cheeks, a small smile
  S.box(2.6, 5.4, 2.4, [6, 73.8, 20.4, -0.3, 0, 0], { color: HS.warm, colorTop: HS.hi, lumpy: 0.05 });
  S.ico(1, 1, [6, 71.5, 21.5, 0, 0, 0, 1.8, 1.3, 1.4], { color: 0xe0bd9c, colorTop: HS.hi, flat: true });
  S.ico(1, 1, [1.4, 71.4, 18.6, 0, 0, 0, 3.2, 2.6, 2.4], { color: 0xe2bca0, colorTop: 0xf0d8c0, flat: true, lumpy: 0.1 });
  S.box(4.6, 5.2, 3.6, [11, 71.2, 18, 0, -0.2, 0], rough(0.25, 74)); // his left cheek is still a rough block
  S.box(1.8, 0.26, 0.3, [4.3, 68.95, 20.15, 0, 0, 0.25], { color: HS.dark });
  S.box(1.6, 0.26, 0.3, [6, 68.7, 20.25], { color: HS.dark });
  S.box(1.8, 0.26, 0.3, [7.7, 68.95, 20.15, 0, 0, -0.25], { color: HS.dark });
  // ears: the right one finished, the left one a block with guide lines
  S.ico(1, 1, [-2.6, 76.5, 8.5, 0, 0, 0, 1.6, 4.2, 2.8], warmStone(0.1, 75));
  S.ico(1, 1, [-3.5, 76.3, 8.6, 0, 0, 0, 0.6, 2.8, 1.7], { color: HS.chisel, colorTop: HS.lo, flat: true });
  S.box(2.4, 7.5, 5.6, [14.7, 76.5, 8.5], rough(0.3, 76));
  ps.at(15.95, 76.5, 8.5, Math.PI / 2, 1, () => chiselLines(ps, 4.8, 7, 0.8, 0.1, 77));
  // the unfinished left side of his head: a rough block with chisel lines and a guide mark
  S.box(5, 15, 13, [13.2, 78, 7.5], rough(0.55, 78));
  ps.at(15.75, 78, 8, Math.PI / 2, 1, () => { chiselLines(ps, 11, 13, 1.1, 0.12, 79); masonsMark(ps, 4, 1.2); });
  ps.at(6, 82.6, 19.2, 0, 1.1, () => masonsMark(ps, 2));
  ps.box(6, 75.5, 10.5, 8.6, 10, 10.5);

  // the moss beard, a moustache, and moss trailing down his chest
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, sag = Math.sin(Math.PI * t);
    L.ico(1.8 + sag * 1.2, 1, [-0.6 + t * 13.2, 67 - sag * 3.6, 16.2 + sag * 3.8, 0, i, 0, 1, 1.15, 0.9], { color: HS.beard, colorTop: HS.beardHi, flat: true, lumpy: 0.25, seed: 80 + i });
  }
  for (let i = 0; i < 7; i++) {
    const x = 1 + i * 1.7, len = 3 + Math.sin((i / 6) * Math.PI) * 4;
    L.cone(1.1, len, 5, [x, 63.2, 18.6 - Math.abs(i - 3) * 0.4, Math.PI, i * 0.7, 0.05 * (i - 3)], { color: HS.beard, colorTop: HS.beardHi, flat: true, sway: [0, 0.15] });
  }
  for (const sx of [-1, 1]) L.ico(1, 1, [6 + sx * 1.6, 70.1, 21.1, 0, 0, sx * 0.25, 1.9, 0.75, 0.9], { color: HS.beard, colorTop: HS.beardHi, flat: true });

  // the crown: a thick round platform ringed by unfinished blocks
  S.cyl(11.5, 11, 2.4, 18, [6, 85.6, 12], { color: HS.lo, colorTop: HS.mid, flat: true, lumpy: 0.12, seed: 90 });
  // the floor the masons did finish: a dark kerb, a paved field with radial joints, and a sun wheel at the centre
  S.cyl(10.2, 10.2, 0.01, 28, [6, 88, 12], { color: HS.roughLo, colorTop: HS.roughLo, flat: true });
  S.cyl(9.5, 9.5, 0.02, 28, [6, 88, 12], { color: HS.lo, colorTop: 0xb3a88e, flat: true, speckle: 0.06 });
  S.cyl(6.3, 6.3, 0.03, 24, [6, 88, 12], { color: HS.chisel, colorTop: HS.chisel, flat: true });
  S.cyl(6.1, 6.1, 0.04, 24, [6, 88, 12], { color: HS.lo, colorTop: 0xbfb096, flat: true, speckle: 0.06 });
  S.cyl(3.2, 3.2, 0.05, 18, [6, 88, 12], { color: HS.chisel, colorTop: HS.chisel, flat: true });
  S.cyl(2.95, 2.95, 0.06, 18, [6, 88, 12], { color: 0x9c8460, colorTop: 0xb99f78, flat: true });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2, inner = i % 2 === 0 ? 3.2 : 6.3, len = 9.5 - inner, mid = inner + len / 2;
    S.box(0.1, 0.03, len, [6 + Math.sin(a) * mid, 88.033, 12 + Math.cos(a) * mid, 0, a, 0], { color: HS.chisel });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    S.box(0.16, 0.03, 1.5, [6 + Math.sin(a) * 1.75, 88.052, 12 + Math.cos(a) * 1.75, 0, a, 0], { color: HS.mark, glow: FAINT });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    S.box(0.16, 0.03, 0.72, [6 + Math.sin(a) * 0.62, 88.052, 12 + Math.cos(a) * 0.62, 0, a + Math.PI / 2, 0], { color: HS.mark, glow: FAINT });
  }
  S.cyl(11.9, 11.6, 0.6, 18, [6, 85.4, 12], { color: HS.roughLo, colorTop: HS.mid, flat: true });
  ps.cyl(6, 86.8, 12, 11.5, 1.2);
  const r = mulberry32(91);
  const gapA = Math.atan2(4 - 12, -1.8 - 6); // where the stair arrives from behind his ear
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    let d = a - gapA;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 0.32) continue;
    const x = 6 + Math.cos(a) * 10.9, z = 12 + Math.sin(a) * 10.9;
    const back = Math.sin(a) < -0.15; // toward the cliff
    // (the front blocks are a parapet, breast high and shoulder to shoulder: at half a metre with gaps between,
    // a dodge roll in the Foreman's fight went over or through them and 80 m down to the boots,
    // docs/PLAYTHROUGH-R1.md problem 36)
    const h = back ? 1.6 + r() * 2.8 : i % 2 ? 1.2 : 0.95;
    const w = back ? 2.4 + r() * 0.6 : 3.06;
    const ry = -a + Math.PI / 2;
    S.box(w, h, 1.4, [x, 88 + h / 2 - 0.05, z, 0, ry, (r() - 0.5) * 0.06], back ? rough(0.12, 92 + i) : { color: HS.lo, colorTop: HS.mid, lumpy: 0.06, seed: 92 + i });
    if (back && r() > 0.45) S.cone(w * 0.45, 1.6, 4, [x, 88 + h - 0.1, z, 0, ry + Math.PI / 4, 0], { color: HS.mid, colorTop: HS.hi, flat: true }); // a point carved, the rest left
    // (and what stops a body stands a little over the stone, so a hop off a roll does not clear it)
    const stop = back ? h : 1.7;
    ps.box(x, 88 + stop / 2, z, (back ? w : 3.2) / 2, stop / 2, 0.7, ry);
    if (back && i % 3 === 0) ps.at(x - Math.cos(a) * 0.72, 88 + h * 0.5, z - Math.sin(a) * 0.72, ry + Math.PI, 0.45, () => masonsMark(ps, i));
  }
}

// ------------------------------------------------------------------ the climb
function giantClimb(ps: PropSet, ground: (x: number, z: number) => number): void {
  const S = ps.stone;

  // (a) the boots yard: worn flagstones on the floor, a lift foot, wardens, a cold bowl
  const r = mulberry32(100);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (A_BOOTS.r + 1);
    const x = A_BOOTS.x + Math.cos(a) * d, z = A_BOOTS.z + Math.sin(a) * d;
    yardOffcut(ps, ground, x, z, 1.3 + r() * .9, 1.1 + r() * .8, r() * 3, i);
  }

  // (a→b) the stair tower against the east wall: two stone flights, then scaffold
  flight(ps, [33.5, 0, 18.5], [33.5, 8.5, 6.5], 1.6, 'stone', { base: -0.5 });
  stoneDeck(ps, 31.5, 40.5, 3.5, 6.5, 8.5, -0.5, 101);
  kerb(ps, 31.6, 3.65, 40.4, 3.65, 8.5);
  kerb(ps, 40.35, 3.6, 40.35, 6.4, 8.5);
  flight(ps, [38.5, 8.5, 6.5], [38.5, 17, 18.5], 1.6, 'stone', { base: -0.5 });
  plankDeck(ps, 31.5, 40.5, 18.5, 21.5, 17, { along: 'x' });
  kerb(ps, 31.6, 21.4, 40.4, 21.4, 17, 'wood');
  kerb(ps, 31.6, 18.6, 31.6, 21.4, 17, 'wood');
  kerb(ps, 40.4, 18.6, 40.4, 21.4, 17, 'wood');
  flight(ps, [33.5, 17, 18.5], [33.5, 25.5, 6.5], 1.6, 'timber');
  plankDeck(ps, 31, 40.5, 3.5, 6.5, 25.5, { along: 'x' });
  kerb(ps, 31.2, 3.6, 40.4, 3.6, 25.5, 'wood');
  kerb(ps, 40.4, 3.6, 40.4, 6.4, 25.5, 'wood');
  flight(ps, [38.5, 25.5, 6.5], [38.5, 34, 18.5], 1.6, 'timber');
  plankDeck(ps, 31.5, 40.5, 18.5, 21.5, 34, { along: 'x' });
  kerb(ps, 31.6, 21.4, 40.4, 21.4, 34, 'wood');
  kerb(ps, 40.4, 18.6, 40.4, 21.4, 34, 'wood');
  flight(ps, [31.5, 34, 20], [23, 34, 20], 1.5, 'plank');
  // the tower's poles, ledgers and braces
  const poles: [number, number][] = [[31.2, 3.2], [40.8, 3.2], [31.2, 21.8], [40.8, 21.8], [36, 21.8], [36, 3.2]];
  for (const [x, z] of poles) post(ps, x, z, ground(x, z) - 0.3, 36, 0.24);
  for (const y of [12.75, 21.25, 29.75, 36.4]) {
    ps.wood.limb(31.2, y, 3.2, 31.2, y, 21.8, 0.12, 0.12, 4, { color: 0x6a4d32 });
    ps.wood.limb(40.8, y, 3.2, 40.8, y, 21.8, 0.12, 0.12, 4, { color: 0x6a4d32 });
  }
  ps.wood.limb(40.8, 1, 3.2, 40.8, 34, 21.8, 0.1, 0.1, 4, { color: C_BRACE });
  ps.wood.limb(31.2, 17.5, 21.8, 31.2, 34, 3.2, 0.1, 0.1, 4, { color: C_BRACE });
  // a pulley wheel up top, and a basket of chisels on the landing
  ps.wood.cyl(0.8, 0.8, 0.25, 10, [36, 37.2, 21.9, Math.PI / 2, 0, 0], { color: C_BRACE, flat: true });
  ps.wood.limb(31.2, 36, 21.8, 40.8, 36, 21.8, 0.14, 0.14, 4, { color: 0x6a4d32 });

  // (b) the knee terrace: the apron, kerbs, a catch net between his legs
  plankDeck(ps, 9, 23, 22, 26, 34, { along: 'x' });
  for (const x of [10, 22]) ps.wood.limb(x, 28, 22.4, x, 33.6, 25.7, 0.14, 0.12, 4, { color: 0x6a4d32 });
  kerb(ps, 23.05, 11.6, 23.05, 18.35, 34);
  kerb(ps, 23.05, 21.65, 23.05, 25.9, 34, 'wood');
  kerb(ps, 9.15, 25.9, 11.3, 25.9, 34, 'wood');
  kerb(ps, 14.7, 25.9, 22.9, 25.9, 34, 'wood');
  kerb(ps, 9.1, 21.2, 9.1, 25.8, 34, 'wood');
  net(ps, -8, 9, 11.2, 21, 33.8);
  for (const [x, z] of [[-8, 21], [9, 21]] as const) post(ps, x, z, x < 0 ? 13 : 0, 34.2, 0.18);

  // (b→c) plank stair up to the belt, the belt walk, stone steps in the sleeve fold
  flight(ps, [9.3, 34, 17], [-3.7, 43, 17], 1.6, 'timber');
  plankDeck(ps, -12, -3.7, 15, 22.6, 43, { along: 'x' });
  for (const x of [-11, -4.6]) ps.wood.limb(x, 38.6, 15.1, x, 42.6, 22, 0.16, 0.13, 5, { color: C_BRACE }); // struts back to the belt
  kerb(ps, -11.9, 22.5, -3.8, 22.5, 43, 'wood');
  kerb(ps, -3.8, 19, -3.8, 22.4, 43, 'wood');
  kerb(ps, -3.4, 14.8, 22.9, 14.8, 43);
  kerb(ps, 22.9, 11.2, 22.9, 14.6, 43);
  flight(ps, [-9.5, 43, 21], [-14, 46.5, 21], 1.5, 'stone', { base: 41.5 });

  // (c) the palm: the wrist steps and the forearm path to the elbow tunnel
  flight(ps, [-20.6, 46.5, 22.4], [-20, 47.5, 18.6], 1.6, 'stone', { base: 44.5, kerbs: false });
  ps.ramp(-20, 47.5, 18.6, -18.3, 47.5, 13, 1.6, 0.5);
  S.box(3.4, 0.5, 5.9, [-19.15, 47.25, 15.8, 0, Math.atan2(1.7, -5.6), 0], { color: HS.mid, colorTop: HS.hi, lumpy: 0.03 });
  for (let i = 0; i < 5; i++) S.box(3.2, 0.06, 0.12, [-19.6 + i * 0.34, 47.52, 18 - i * 1.1, 0, Math.atan2(1.7, -5.6) + Math.PI / 2 - Math.PI / 2, 0], { color: HS.chisel });

  // (c→d) the arm scaffold: tunnel landing, two flights, the top landing
  plankDeck(ps, -32.5, -25, 2.5, 6.5, 47.5, { along: 'x' });
  kerb(ps, -32.4, 2.6, -25.2, 2.6, 47.5, 'wood');
  kerb(ps, -32.4, 2.6, -32.4, 6.4, 47.5, 'wood');
  flight(ps, [-27, 47.5, 6.5], [-27, 56.75, 18.5], 1.5, 'timber');
  plankDeck(ps, -32.5, -25.5, 18.5, 21.5, 56.75, { along: 'x' });
  kerb(ps, -32.4, 21.4, -25.6, 21.4, 56.75, 'wood');
  kerb(ps, -32.4, 18.6, -32.4, 21.4, 56.75, 'wood');
  kerb(ps, -25.6, 18.6, -25.6, 21.4, 56.75, 'wood');
  flight(ps, [-30.75, 56.75, 18.5], [-30.75, 66, 6.5], 1.5, 'timber');
  plankDeck(ps, -32.5, -29.2, 2.5, 6.5, 66, { along: 'z' });
  net(ps, -32.5, -25.2, 6.6, 18.4, 47.2);
  const armPoles: [number, number][] = [[-32.8, 2.2], [-24.8, 2.1], [-32.8, 21.8], [-29.1, 21.8]];
  for (const [x, z] of armPoles) post(ps, x, z, ground(x, z) - 0.3, 67.5, 0.24);
  for (const y of [12, 24, 36, 47, 52, 61.4, 67]) {
    ps.wood.limb(-32.8, y, 2.2, -32.8, y, 21.8, 0.12, 0.12, 4, { color: 0x6a4d32 });
    if (y < 45) ps.wood.limb(-32.8, y, 21.8, -29.1, y, 21.8, 0.12, 0.12, 4, { color: 0x6a4d32 });
  }
  for (let k = 0; k < 6; k++) ps.wood.limb(-32.8, k * 11, k % 2 ? 2.2 : 21.8, -32.8, k * 11 + 11, k % 2 ? 21.8 : 2.2, 0.1, 0.1, 4, { color: C_BRACE });

  // (d) the shoulder terrace: a timber extension over the arm scaffold, kerbs
  plankDeck(ps, -29.2, -25.5, 2.5, 15, 66, { along: 'z' });
  kerb(ps, -29.0, 6.7, -29.0, 14.9, 66, 'wood');
  kerb(ps, -29.1, 14.95, -21.7, 14.95, 66, 'wood');
  kerb(ps, -18.3, 14.95, -10.2, 14.95, 66);
  kerb(ps, -32.4, 2.6, -11, 0.3, 66);
  kerb(ps, -32.4, 2.6, -32.4, 6.4, 66, 'wood');

  // (d→crown) up beside his ear: two flights, a landing at his cheek, the top landing
  flight(ps, [-11.5, 66, 3.5], [-11.5, 77, 19], 1.5, 'timber');
  plankDeck(ps, -13.2, -6.4, 19, 22, 77, { along: 'x' });
  kerb(ps, -13.1, 21.9, -6.5, 21.9, 77, 'wood');
  kerb(ps, -13.1, 19.1, -13.1, 21.9, 77, 'wood');
  kerb(ps, -6.5, 19.1, -6.5, 21.9, 77, 'wood');
  for (const x of [-12.8, -6.8]) ps.wood.limb(x, 67, 14.2, x, 76.6, 21.7, 0.15, 0.13, 4, { color: C_BRACE });
  flight(ps, [-8, 77, 19], [-8, 88, 5.5], 1.5, 'timber');
  plankDeck(ps, -9.5, -1, 2, 5.5, 88, { along: 'x' });
  kerb(ps, -9.4, 2.1, -2, 2.1, 88, 'wood');
  kerb(ps, -9.4, 2.1, -9.4, 5.4, 88, 'wood');
  kerb(ps, -6.3, 5.4, -2.5, 5.4, 88, 'wood');
  for (const [x, z] of [[-9.3, 2.2], [-6.6, 2.2]] as const) post(ps, x, z, 66, 87.6, 0.2);

  // the rope lifts: a jib at each top, a winch post at each foot
  liftGear(ps, LIFT1.a, LIFT1.b, ground(LIFT1.a[0], LIFT1.a[2]));
  liftGear(ps, LIFT2.a, LIFT2.b, LIFT2.a[1]);

  // soft landings: hay under the palm and the scaffolds, a net under the stair past his ear
  ps.at(-24, ground(-24, 23), 23, 0.3, 1, () => hayCart(ps, 1));
  ps.at(-18, ground(-18, 27), 27, -0.4, 1, () => hayCart(ps, 2));
  ps.at(37, ground(37, 25.5), 25.5, 0, 1, () => hayStack(ps, 3, 3));
  ps.at(-29.5, ground(-29.5, 24.5), 24.5, 0, 1, () => hayStack(ps, 3, 4));
  net(ps, -14.5, -5, 15.4, 23.5, 63.5);
  for (const [x, z] of [[-14.5, 23.5], [-5, 23.5]] as const) post(ps, x, z, ground(x, z) - 0.3, 63.9, 0.2);
  // the chest on his calf is reached by a mason's plank from the floor
  flight(ps, [-20, 0, 7], [-8.8, 9, 7], 1.2, 'plank', { postsTo: 0 });

  // cold flame bowls, empty warden plinths
  BOWLS_L.forEach(([x, y, z], i) => ps.at(x, y, z, i * 1.3, 1, () => flameBowl(ps, i + 1)));
  WARDENS_L.forEach(([x, y, z, yaw], i) => ps.at(x, y, z, yaw, 1, () => wardenPlinth(ps, i + 1)));
}
// ------------------------------------------------------------------ moss, little trees, nests, marks
function giantLife(ps: PropSet): void {
  // a little wood on his rough left shoulder, and moss over it
  const trees: [number, number, number, number][] = [[24, 66.2, 1, 4.2], [29.5, 66.2, 3, 5.4], [26.5, 66.2, 7.5, 3.6], [31, 66.2, 8.5, 3]];
  trees.forEach(([x, y, z, h], i) => ps.at(x, y, z, 0, 1, () => littleTree(ps, h, 200 + i)));
  ps.at(27, 66.25, 3, 0, 1, () => mossPatch(ps, 5, 14, 210));
  ps.at(22.5, 66.3, 8, 0, 1, () => nest(ps, 211, true));
  // moss and a tree at the back of the right shoulder, away from the fighting
  ps.at(-29.5, 66, 0.9, 0, 1, () => littleTree(ps, 3.2, 220));
  ps.at(-18, 66, 2, 0, 1, () => mossPatch(ps, 3, 6, 221, 0.2));
  // a nest in his ear, nests in the crown blocks, a tree growing out of the crown
  ps.at(-2.7, 80.6, 8.5, 0, 0.8, () => nest(ps, 230, true));
  ps.at(1, 88.1, 2.2, 0, 1, () => littleTree(ps, 3.4, 231));
  ps.at(12.5, 88.1, 2.6, 0, 1, () => nest(ps, 232));
  ps.at(-4.2, 88.1, 7.5, 0, 1, () => mossPatch(ps, 1.6, 4, 233, 0.25));
  // moss along the belt ledge and in the folds of his knee
  ps.at(14, 43.05, 12.5, 0, 1, () => mossPatch(ps, 2.6, 6, 240, 0.25));
  ps.at(16, 33.5, 24.6, 0, 1, () => mossPatch(ps, 2, 5, 241, 0.3));
  ps.at(-3, 13.6, 13.6, 0, 1, () => mossPatch(ps, 3, 7, 242, 0.3));
  // ferns in the crook of the elbow
  for (let i = 0; i < 5; i++) ps.leaf.cone(0.5, 1.6, 4, [-23.6 + i * 0.4, 55.3, 11.6 - i * 0.2, 0.4 - i * 0.2, i, 0.3], { color: HS.moss, colorTop: HS.mossHi, sway: [0, 0.5] });
}
