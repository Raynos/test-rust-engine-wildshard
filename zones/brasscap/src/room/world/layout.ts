// The authored shape of Brasscap Mesa. Pure data + pure functions: imported by
// the offline bake (node) and by the runtime, so no three.js / DOM in here.
//
// Coordinates: x = east, z = south, y = up. The zone is the cube
// [0,500]^3. Mesa tops sit at y ~ 250, the canyon floor at y ~ 18, the river
// at y ~ 8, the high rim and spires climb to ~490.

import { CHAMBERS, GALLERIES, SHAFTS } from './mines.ts';
import { HOUSES } from './houses.ts';
import { MISSION, OCULUS, ROOMS, STAIR, WINDOWS } from './mission.ts';
import { Path, sampleSpline } from './spline.ts';
import type { P3 } from './spline.ts';

export const ZONE = 500;
export const MESA_Y = 250;
export const BENCH_Y = 123;
export const FLOOR_Y = 18;
export const RIVER_Y = 8.2; // water surface
export const RAIL_Y = 20.6; // top of rail on the open floor

/** Visual-only terrain continues this far outside the cube. */
export const APRON = 110;

// ---------------------------------------------------------------- canyons

export interface CanyonDef {
  name: string;
  /** [x, z, halfWidthAtRim, floorY, benchLeft, benchRight] */
  ctrl: number[][];
}

export const CANYONS: CanyonDef[] = [
  {
    name: 'main',
    ctrl: [
      [700, 108, 72, 18, 0, 0],
      [600, 118, 72, 18, 0, 0],
      [500, 130, 72, 18, 0, 16],
      [410, 150, 74, 18, 0, 0],
      [345, 195, 76, 18, 0, 0],
      [310, 250, 80, 18, 0, 0],
      [265, 300, 76, 18, 0, 0],
      [195, 330, 80, 18, 0, 26],
      [115, 340, 78, 18, 0, 0],
      [45, 385, 72, 18, 0, 14],
      [-60, 432, 72, 18, 0, 0],
      [-180, 470, 72, 18, 0, 0],
    ],
  },
  {
    // Stagecoach Draw: the hanging side canyon the coach road climbs.
    name: 'draw',
    ctrl: [
      [236, 226, 34, 123, 0, 0],
      [178, 190, 30, 150, 0, 0],
      [118, 152, 28, 186, 0, 0],
      [62, 102, 26, 220, 0, 0],
      [12, 46, 22, 240, 0, 0],
      [-50, -20, 18, 247, 0, 0],
      [-120, -90, 16, 249, 0, 0],
    ],
  },
  {
    // Rattlesnake Gulch.
    name: 'gulch',
    ctrl: [
      [348, 322, 32, 123, 0, 0],
      [394, 380, 28, 150, 0, 0],
      [442, 440, 26, 190, 0, 0],
      [500, 502, 24, 226, 0, 0],
      [560, 566, 20, 244, 0, 0],
      [640, 640, 16, 249, 0, 0],
    ],
  },
];

/** Round basins that widen the canyon (smooth-unioned with the canyon field). */
export const BASINS: { x: number; z: number; r: number; floorY: number }[] = [
  { x: 300, z: 258, r: 102, floorY: 18 },
];

/** The river's meander along the canyon floor: [x, z]. */
export const RIVER_CTRL: number[][] = [
  [700, 112],
  [600, 120],
  [520, 122],
  [455, 138],
  [400, 134],
  [360, 166],
  [346, 204],
  [340, 240],
  [312, 282],
  [262, 308],
  [215, 326],
  [185, 326],
  [150, 322],
  [118, 332],
  [84, 352],
  [40, 390],
  [-60, 434],
  [-180, 472],
];

/** Where the river spreads into a broad pool: [x, z, radius, extra half-width]. */
export const RIVER_POOLS: number[][] = [[236, 318, 46, 9]];

// ---------------------------------------------------------------- risers

/** Buttes, spires, fins and the high rim: anything that stands above. */
export interface RiserDef {
  name: string;
  /** Spine points [x, z, radius]. One point = round butte / spire. */
  spine: number[][];
  base: number;
  top: number;
  /** Width of the talus apron at the foot. */
  talus?: number;
  /**
   * Metres its carved faces stand out past its line (density.ts): for a butte with something inside
   * it, where rock may be added and never taken, so its buttresses have to stand proud to show.
   */
  proud?: number;
}

export const RISERS: RiserDef[] = [
  // West mesa: the lone butte the mission stands on.
  { name: 'mission-butte', spine: [[92, 236, 30]], base: 250, top: 336, talus: 16, proud: 5.5 },
  { name: 'preacher', spine: [[30, 296, 7]], base: 250, top: 402, talus: 8 },
  // South mesa: the high rim and its spires.
  {
    name: 'high-rim',
    spine: [
      [262, 492, 20],
      [330, 486, 30],
      [400, 478, 34],
      [462, 468, 30],
    ],
    base: 250,
    top: 372,
    talus: 18,
  },
  {
    name: 'high-rim-crown',
    spine: [
      [352, 492, 14],
      [420, 484, 18],
    ],
    base: 368,
    top: 436,
    talus: 8,
  },
  { name: 'sentinel', spine: [[474, 478, 9]], base: 360, top: 492, talus: 8 },
  { name: 'sentinel-2', spine: [[448, 494, 7]], base: 360, top: 470, talus: 6 },
  { name: 'south-fin', spine: [[36, 476, 9], [96, 484, 12], [150, 478, 9]], base: 250, top: 322, talus: 10 },
  { name: 'south-knob', spine: [[205, 440, 13]], base: 250, top: 290, talus: 10 },
  // North mesa: the Needles in the north-east, Telegraph Hill in the north-west.
  { name: 'needle-1', spine: [[432, 28, 9]], base: 250, top: 452, talus: 9 },
  { name: 'needle-2', spine: [[462, 52, 12]], base: 250, top: 404, talus: 10 },
  { name: 'needle-3', spine: [[478, 16, 8]], base: 250, top: 486, talus: 8 },
  { name: 'needle-4', spine: [[402, 44, 8]], base: 250, top: 352, talus: 8 },
  { name: 'needle-5', spine: [[492, 70, 8]], base: 250, top: 418, talus: 7 },
  { name: 'needle-6', spine: [[376, 20, 6]], base: 250, top: 318, talus: 6 },
  { name: 'telegraph-hill', spine: [[70, 34, 20], [104, 26, 14]], base: 250, top: 298, talus: 12 },
  { name: 'chimney', spine: [[146, 22, 6]], base: 250, top: 334, talus: 7 },
  // East mesa.
  { name: 'anvil', spine: [[462, 286, 18], [476, 312, 14]], base: 250, top: 318, talus: 12 },
  { name: 'sister-1', spine: [[420, 352, 8]], base: 250, top: 376, talus: 8 },
  { name: 'sister-2', spine: [[436, 366, 7]], base: 250, top: 350, talus: 7 },
  // In the canyon: islands of rock the river runs round.
  { name: 'widow', spine: [[292, 244, 10]], base: 18, top: 168, talus: 9 },
  { name: 'widow-2', spine: [[276, 228, 6]], base: 18, top: 96, talus: 6 },
  { name: 'gate-rock', spine: [[160, 376, 7]], base: 18, top: 110, talus: 7 },
];

/** Areas of mesa top levelled for building: [x, z, radius, y]. */
export const PADS: number[][] = [
  [226, 80, 78, 250.4], // Brasscap depot town
  [430, 250, 44, 250.6], // Lazy K ranch
  [92, 236, 78, 250.2], // graveyard ring round the mission butte
];

// ---------------------------------------------------------------- railroad

/** Closed loop. The first part runs in the open canyon, the rest in tunnel. */
export const TRACK_CTRL: P3[] = [
  [462, RAIL_Y, 210],
  [440, RAIL_Y, 183],
  [404, RAIL_Y, 168],
  [368, RAIL_Y, 170],
  [334, RAIL_Y, 180],
  [300, RAIL_Y, 192],
  [272, RAIL_Y, 204],
  [252, RAIL_Y, 230],
  [242, RAIL_Y, 264],
  [237, RAIL_Y, 296],
  [227, RAIL_Y, 326],
  [204, RAIL_Y, 346],
  [168, RAIL_Y, 349],
  [132, RAIL_Y, 356],
  [104, RAIL_Y, 376],
  [92, RAIL_Y, 412],
  [112, RAIL_Y, 446],
  [162, RAIL_Y, 470],
  [240, RAIL_Y, 479],
  [330, RAIL_Y, 477],
  [408, RAIL_Y, 462],
  [456, RAIL_Y, 422],
  [477, RAIL_Y, 362],
  [479, RAIL_Y, 300],
  [476, RAIL_Y, 250],
];

/** Depth of ballast and ties between the graded rock and the top of the rail. */
export const BALLAST = 0.24;

let _track: Path | null = null;
export function trackPath(): Path {
  return (_track ??= Path.fromControl(TRACK_CTRL, 2.5, true));
}

let _river: Path | null = null;
export function riverPath(): Path {
  if (!_river) {
    const pts = sampleSpline(RIVER_CTRL, 4).map((p) => [p[0]!, RIVER_Y, p[1]!] as P3);
    _river = new Path(pts);
  }
  return _river;
}

// ---------------------------------------------------------------- ops

export const MAT = {
  ROCK: 0,
  DIRT: 1,
  TUNNEL: 2,
  MINE: 3,
  SILVER: 4,
  RIVERBED: 5,
  PLANK: 6,
  /** The pale cap bed over a tunnel's mouth (ledges.ts). */
  CAP: 7,
} as const;

/** Materials whose surfaces are underground (rendered as the "interior" set). */
export const INTERIOR_MATS = new Set<number>([MAT.TUNNEL, MAT.MINE, MAT.SILVER]);

/**
 * A graded path through the rock. Above the path the rock is cut away for
 * `h` metres (an arch when `arch`), and below it the ground is filled for
 * `fill` metres, so the path is a floor wherever it goes.
 */
export interface TubeOp {
  kind: 'tube';
  pts: P3[];
  w: number;
  h: number;
  fill: number;
  arch: boolean;
  mat: number;
}

/** A noisy ellipsoid cavern, optionally with a flat floor at floorY. */
export interface CavernOp {
  kind: 'cavern';
  c: P3;
  r: P3;
  floorY?: number;
  noise: number;
  mat: number;
}

/** A vertical shaft. */
export interface ShaftOp {
  kind: 'shaft';
  x: number;
  z: number;
  y0: number;
  y1: number;
  r: number;
  mat: number;
}

export type Op = TubeOp | CavernOp | ShaftOp;

function tube(pts: P3[], w: number, h: number, mat: number, opts: Partial<TubeOp> = {}): TubeOp {
  return { kind: 'tube', pts: sampleSpline(pts, 3) as P3[], w, h, fill: 0, arch: true, mat, ...opts };
}

let _ops: Op[] | null = null;
export function worldOps(): Op[] {
  if (_ops) return _ops;
  const ops: Op[] = [];
  // The railroad: a grade on the open floor, a bore through the mesas.
  const tr = trackPath();
  const grade = tr.pts.concat([tr.pts[0]!]).map((p) => [p[0], p[1] - BALLAST, p[2]] as P3);
  ops.push({ kind: 'tube', pts: grade, w: 7.5, h: 8.6, fill: 5, arch: true, mat: MAT.TUNNEL });
  // The coach road: off the lip of Stagecoach Draw, along the wall, onto the Perdition bench.
  ops.push(tube([[217, 131.5, 214], [210, 127, 232], [206, 123.6, 250], [203, 123, 264]], 6.5, 6.5, MAT.DIRT, { fill: 6 }));
  // The mines: shafts, levels, winzes, caverns.
  for (const s of SHAFTS) ops.push({ kind: 'shaft', x: s.x, z: s.z, y0: s.stops[0]!, y1: s.open ? s.stops[s.stops.length - 1]! + 3 : s.stops[s.stops.length - 1]! + 6, r: s.r, mat: MAT.MINE });
  for (const c of CHAMBERS) ops.push({ kind: 'cavern', c: c.c, r: c.r, floorY: c.floorY, noise: c.noise, mat: c.silver ? MAT.SILVER : MAT.MINE });
  for (const g of GALLERIES) ops.push(tube(g.pts, g.w, g.h, MAT.MINE));
  // The Penitents' Stair up through Mission Butte: the passage, its two rooms, its windows.
  // the Hanging Houses: the alcove in the south face of the west mesa, the chimney down into it, the ledge to the chimney
  ops.push({ kind: 'cavern', c: HOUSES.alcove.c, r: HOUSES.alcove.r, floorY: HOUSES.alcove.floorY, noise: HOUSES.alcove.noise, mat: MAT.ROCK });
  ops.push({ kind: 'shaft', x: HOUSES.chimney.x, z: HOUSES.chimney.z, y0: HOUSES.chimney.y0, y1: HOUSES.chimney.y1, r: HOUSES.chimney.r, mat: MAT.ROCK });
  ops.push(tube(HOUSES.approach, 3.6, 5, MAT.DIRT, { fill: 6, arch: false }));
  // a ramp off the foot of the powder hoist, down the talus to the canyon floor
  ops.push(tube([[HOUSES.hoist.x, HOUSES.hoist.bottom - 0.1, HOUSES.hoist.z + 3.2], [HOUSES.hoist.x - 0.5, 19.2, HOUSES.hoist.z + 7.5], [HOUSES.hoist.x - 2, 18.1, HOUSES.hoist.z + 12]], 4.2, 6, MAT.DIRT, { fill: 6, arch: false }));
  ops.push(tube(STAIR, MISSION.w, MISSION.h, MAT.TUNNEL));
  for (const r of ROOMS) ops.push({ kind: 'cavern', c: r.c, r: r.r, floorY: r.floorY, noise: r.noise, mat: MAT.TUNNEL });
  ops.push({ kind: 'shaft', x: OCULUS.x, z: OCULUS.z, y0: OCULUS.y0, y1: OCULUS.y1, r: OCULUS.r, mat: MAT.TUNNEL });
  for (const w of WINDOWS) ops.push({ kind: 'tube', pts: [w.a, w.b], w: w.w, h: w.h, fill: 0, arch: true, mat: MAT.TUNNEL });
  _ops = ops;
  return ops;
}
