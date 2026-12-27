import type { Dresser } from '../dress.ts';

// Leave the Longrope landing and the pen gate free west of the wagon.
// The water trough fits between the foreman's run and June's first turn.
// Both packs provide their collision boxes with the placement.
export function ranchCover(d: Dresser): void {
  d.packs.place('freight_wagon', 439.35, 235.05, -0.12);
  d.packs.place('trough', 434.1, 262.98, -0.65);
}
