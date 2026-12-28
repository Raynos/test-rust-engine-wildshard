// Dimensions read by play and by the builders. Keep this module independent
// of the builders so only a failed placement worker downloads them twice.
import type { V3 } from './props/joinery.ts';

/** Where the old wire off Telegraph Hill is made fast: the foot of the frame, and the height of its ring. */
export const PRUITT_WIRE = { x: 154.5, z: 82.1, h: 3.9 };

/** The old wire down to the Pruitt place (the wire ride): its two ends and the sag of its belly (see sagPts). */
export const PRUITT_LINE = { top: [106.4, 260.1, 59.3] as V3, bottom: [PRUITT_WIRE.x, 254.24, PRUITT_WIRE.z] as V3, sag: 1.0 };

/**
 * The Longrope's carrying cable, the zone's long wire ride: `top` is the saddle
 * over the loading deck of the tower on the north rim, `bottom` the lintel of
 * the landing frame on the Lazy K rim. The curve is sagPts(): the point a
 * fraction t of the way along is lerp(top, bottom, t) with its y lowered by
 * 4 * sag * t * (1 - t). With sag under a quarter of the drop it runs downhill
 * all the way and comes in level.
 */
export const LONGROPE = { top: [376.02, 263.85, 77.87] as V3, bottom: [436.29, 253.5, 225.66] as V3, sag: 2.4 };

/** The Long Drop's shaft of air: where the cage hangs, and its two stops (floor heights). */
export const LONG_DROP = { x: 258, z: 187, top: 250.42, bottom: 22.6 };

/** Its wheel and its winding drum: their axles, from the cage's axis and the top landing's floor, and how far out the rope lies. */
export const WINDING = { wheel: { y: 7.2, z: -0.95, r: 0.95 }, drum: { y: 1.03, z: -33.2, r: 0.755 } } as const;

/**
 * The platform: its floor over the rail (level with the cars' end platforms);
 * the strip along the line, from `edge` back to `back`, `half` metres of it
 * each way; and the square yard behind, x0..x1 by z0..z1. Past the yard the strip
 * runs back to `wing` and stops square at `end`: the lamps and the name boards
 * stand out there, and stood on air while it kept to its curve.
 */
export const PLATFORM = { floor: 1.15, edge: -1.9, back: -6.6, half: 15.4, wing: -6.75, end: 16, x0: -15.6, x1: -6.0, z0: -10.5, z1: 10.5 } as const;

/** Where things stand on the top (world x, z). Game code reads this for the boss, spawns and posts. */
export const MISSION_TOP = {
  /** Inside faces of the nave walls. */
  nave: { x0: 86, x1: 102, z0: 215, z1: 223.4 },
  /** The great door, in the west front. */
  door: { x: 85.5, z: 219.2 },
  /** The sanctuary step and the altar on it. */
  altar: { x: 100.2, z: 219.2 },
  tower: { x: 106.2, z: 219.2, half: 3.2 },
  /** The atrium cross, west of the door. */
  cross: { x: 78.6, z: 219.2 },
  /** Cloister garth. */
  garth: { x0: 84.5, x1: 98.5, z0: 228.5, z1: 247 },
} as const;

/** How deep the water stands in the Sump before the pumps run. */
export const SUMP_WL = 0.5;
/**
 * The parts of the Sump that go down with the water once the pumps run, and
 * how far each can fall before it grounds: the water itself goes under the
 * floor, the boat settles on its keel, the flotsam lies where it is left.
 */
export const SUMP_MOVERS: { name: string; drop: number }[] = [
  { name: 'sump_water', drop: SUMP_WL + 0.14 },
  { name: 'sump_afloat', drop: SUMP_WL - 0.02 },
  { name: 'sump_boat', drop: SUMP_WL - 0.17 },
];
/** How far the water falls in all, and how long the pumps take over it (seconds). */
export const SUMP_DROP = SUMP_WL + 0.14;
export const SUMP_DRAIN_S = 45;
