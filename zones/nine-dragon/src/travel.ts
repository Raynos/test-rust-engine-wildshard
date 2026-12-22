// What changes in the travel version (docs/crossing-zones.md): `wshard build zones/nine-dragon --variant travel`.
import { floorY, LEVEL_COUNT } from './room/core/constants.ts';

/** Set once, before anything is built. */
export const travel = { on: false };

/** Where the zone's cell ends: half of the 562.5 m from one square to the next. Nothing reaches past it. */
export const CELL_EDGE = 281.25;
/** Half the width kept free of street clutter along both roads. */
const CLEAR = 8;
/** Is this spot on street level 5's two through roads? */
export const onRoad = (level: number, x: number, z: number): boolean => travel.on && level === 5 && (Math.abs(x) < CLEAR || Math.abs(z) < CLEAR);

/**
 * Two columns of lifts in the Dragon's Throat, just inside its rim where no bridge crosses. Nine discs in each, a
 * level apart, all move one level at the same time: up in one column, down in the other. So half the time
 * there is a disc waiting on every level, whichever way you want to go.
 */
export const LIFTS = [{ name: 'up', x: -34.4, z: 12.1, up: true }, { name: 'down', x: 34.4, z: -12.1, up: false }] as const;
export const LIFT_R = 3, LIFT_MOVE = 5, LIFT_WAIT = 5, LIFT_LOOP = (LIFT_MOVE + LIFT_WAIT) * LEVEL_COUNT;
/** How high disc `i` is at `t`, 0 to 1 through the loop. From the last level it starts over at the first. */
export function liftY(i: number, t: number, up: boolean): number {
  const steps = (t * LEVEL_COUNT + i) % LEVEL_COUNT, at = Math.floor(steps + 1e-9), f = Math.max(0, (steps - at) * (LIFT_MOVE + LIFT_WAIT) - LIFT_WAIT) / LIFT_MOVE;
  const go = at === LEVEL_COUNT - 1 ? 0 : f * f * (3 - 2 * f), level = up ? 1 + at + go : LEVEL_COUNT - at - go;
  return floorY(1) + (level - 1) * (floorY(2) - floorY(1));
}
