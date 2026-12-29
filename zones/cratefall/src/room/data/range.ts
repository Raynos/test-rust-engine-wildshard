import type { State } from '../../cuts/types.ts';
import { questXp } from './balance.ts';

export const RANGE_RING = { x: -56, z: -70.5 };
export const BELL_TARGET = { ...RANGE_RING, label: 'Roll drill' };
export const BELL_DRILL = 'range_bell';
export const BELL_XP = questXp(2, 1/3);

/** A one-time lesson. The repeat is available for practice at every level. */
export function drillXp(st: State) {
  return st.flag(BELL_DRILL) ? 0 : st.rewardXp(BELL_XP);
}
