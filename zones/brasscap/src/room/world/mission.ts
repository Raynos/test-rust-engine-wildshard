// The Mission of the Brass Bell: a ruin on top of a lone butte, and the
// Penitents' Stair cut up through the rock to reach it. Pure data, read by
// the bake (which cuts it), the dresser and the game.
//
// From the Mission Gate at the butte's east foot a passage goes in and winds
// once round inside the cliff, climbing all the way: past slit windows, through
// the Ossuary on the west side (its three great windows take the whole
// sunset), then turns inward and up through the Cistern, and comes out of the
// ground in the cloister on top.

import { Path, sampleSpline } from './spline.ts';
import type { P3 } from './spline.ts';

export const MISSION = {
  cx: 92,
  cz: 236,
  /** The butte's flat top. */
  top: 336,
  /** Floor of the gate hall (the terrace the gate stands on). */
  gateY: 265,
  /** Radii of the outer and inner turns of the stair. */
  outer: 23,
  inner: 12,
  w: 4.6,
  h: 4.4,
} as const;

const RAD = Math.PI / 180;
const at = (deg: number, r: number): [number, number] => [MISSION.cx + r * Math.cos(deg * RAD), MISSION.cz + r * Math.sin(deg * RAD)];

/** Stretches of the stair that are level (degrees round the butte, east = 0, south = 90): the two fight rooms. */
const LEVEL: [number, number][] = [
  [146, 184],
  [428, 472],
];
const isLevel = (deg: number): boolean => LEVEL.some(([a, b]) => deg >= a && deg <= b);

/** Radius of the stair at an angle: the outer turn, then a swing inward to the inner one. */
function radiusAt(deg: number): number {
  if (deg <= 300) return MISSION.outer;
  if (deg >= 360) return MISSION.inner;
  const u = (deg - 300) / 60;
  return MISSION.outer + (MISSION.inner - MISSION.outer) * (u * u * (3 - 2 * u));
}

function buildStair(): P3[] {
  const flat: { x: number; z: number; level: boolean }[] = [];
  // the gate hall: level, straight in from the terrace
  flat.push({ x: 129, z: 238, level: true }, { x: 124, z: 238, level: true }, { x: 119.5, z: 237.8, level: true });
  for (let deg = 4; deg <= 540; deg += 6) {
    const [x, z] = at(deg, radiusAt(deg));
    flat.push({ x, z, level: isLevel(deg) });
  }
  // out of the ground in the cloister, heading north
  flat.push({ x: 79.6, z: 232, level: false }, { x: 80.6, z: 228.2, level: false }, { x: 82, z: 225.4, level: true });
  let climb = 0;
  const run: number[] = [0];
  for (let i = 1; i < flat.length; i++) {
    const a = flat[i - 1]!;
    const b = flat[i]!;
    if (!(a.level && b.level)) climb += Math.hypot(b.x - a.x, b.z - a.z);
    run.push(climb);
  }
  return flat.map((p, i) => [p.x, MISSION.gateY + ((MISSION.top - MISSION.gateY) * run[i]!) / climb, p.z] as P3);
}

/** The stair's centre line along its floor, gate to cloister. */
export const STAIR: P3[] = buildStair();

let _path: Path | null = null;
/** Resampled exactly as the bake cuts it. */
export function stairPath(): Path {
  return (_path ??= new Path(sampleSpline(STAIR, 3) as P3[]));
}

/** Height of the stair floor where it passes an angle (degrees, may exceed 360 on the inner turn). */
export function stairY(deg: number): number {
  const [x, z] = at(deg, radiusAt(deg));
  let best = 0;
  let bd = Infinity;
  for (const p of STAIR) {
    const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = p[1];
    }
  }
  return best;
}

export interface MissionRoom {
  id: string;
  c: P3;
  r: P3;
  floorY: number;
  noise: number;
}

const ossuaryY = stairY(165);
const cisternY = stairY(450);

export const ROOMS: MissionRoom[] = [
  // west side: the long wall of skulls and the three sunset windows
  { id: 'ossuary', c: [73.4, ossuaryY + 3.6, 241.2], r: [6.6, 5.6, 9.2], floorY: ossuaryY, noise: 0.9 },
  // under the cloister: the padres' water, gone green (long enough to the north to walk round the pool;
  // no wider: at 7.4 across the east wall breaks into the stair)
  { id: 'cistern', c: [92, cisternY + 2.6, 245.4], r: [7, 4.4, 7.2], floorY: cisternY, noise: 0.7 },
];

/** The cloister well: a round hole from the garth down into the Cistern's roof, over its pool. */
export const OCULUS = { x: 92, z: 243.4, r: 1.3, y0: cisternY + 5.4, y1: MISSION.top + 2 } as const;

export const room = (id: string): MissionRoom => ROOMS.find((r) => r.id === id)!;

export interface MissionWindow {
  /** Inside end and outside end of the opening, at sill height. */
  a: P3;
  b: P3;
  w: number;
  h: number;
}

function slit(deg: number): MissionWindow {
  const y = stairY(deg) + 1.15;
  const [ax, az] = at(deg, MISSION.outer + 1.4);
  const [bx, bz] = at(deg, MISSION.outer + 14);
  return { a: [ax, y, az], b: [bx, y, bz], w: 1.7, h: 2.5 };
}

export const WINDOWS: MissionWindow[] = [
  // slits along the outer turn: south-east over the graves, south, north-west, north
  slit(48),
  slit(96),
  slit(222),
  slit(262),
  // the Ossuary's three: west, into the sun
  ...[234.4, 241.2, 248].map((z): MissionWindow => ({ a: [68.6, ossuaryY + 1.1, z], b: [54, ossuaryY + 1.1, z], w: 2.3, h: 3.5 })),
];

/** The ruin on top: where things stand (see places/mission.ts). */
export const TOP = {
  /** Nave of the church: inside faces of its walls. */
  nave: { x0: 80, x1: 103, z0: 213.6, z1: 222.8 },
  /** Bell tower, at the nave's east end (seen from Brasscap). */
  tower: { x: 107.4, z: 218.2, half: 3.3, height: 19 },
  /** Cloister garth, south of the nave; the stair comes up at its north-west corner. */
  cloister: { x0: 76.5, x1: 98, z0: 226, z1: 247 },
} as const;
