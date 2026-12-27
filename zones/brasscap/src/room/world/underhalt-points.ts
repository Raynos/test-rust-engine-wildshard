// The points in the yard at Underhalt, by name, for whoever throws them while
// the game runs. They are modelled in places/mines-south.ts; nothing of the
// builders comes in here, for the running game must not carry them.
import type { Hinges } from './hinges.ts';

/** The lever with the lamp of its stand, the blades with their rodding, the signal's arm with its glass. */
export const POINTS = { lever: 'underhalt-lever', blades: 'underhalt-blades', signal: 'underhalt-signal' } as const;

/**
 * The points at Underhalt, 0 as they lie (red), 1 thrown for the high loop (green), or anything between. A scene that
 * wants the lever to go before the arm drops moves the three by themselves: hinges.set(POINTS.lever, t). They stand at
 * 0 when a game is loaded, so whoever knows the quest's step says so again.
 */
export function setPoints(hinges: Hinges, t: number): void {
  for (const key of Object.values(POINTS)) hinges.set(key, t);
}
