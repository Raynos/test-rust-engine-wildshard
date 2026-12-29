import type { Carry, CarryList } from '../../../packages/sdk/src/carries.ts';

const deck = { from: 'drawn', boxed: true, least: .4, surface: 'metal' } as const;

/** One of a rope bridge's pieces, `long` metres of it: the boxes that the room gives it (room/world/west/climb.ts), 3 cm longer at each end so that no gap opens as they sway,
 *  and the ropes at both sides, which hold whoever would stroll off. The camera looks between the ropes. */
const planks = (long: number, alongX: boolean): Carry => {
  const l = long + .06, turn = (x: number, y: number, z: number): [number, number, number] => (alongX ? [z, y, x] : [x, y, z]), floor = { at: turn(0, -.08, 0), size: turn(1.7, .16, l) };
  return { boxes: [floor, ...[-1, 1].map((s) => ({ at: turn(s * .88, .7, 0), size: turn(.08, 1.5, l) }))], sight: [floor], surface: 'wood' };
};
/** A leaf of the vault's doors, `wide` and `high`. They stand open, and nothing shuts them: a switch keeps its first stop. */
const leaf = (side: -1 | 1, wide: number, high: number): Carry => ({ boxes: [{ at: [side * wide / 2, high / 2, 0], size: [wide, high, .4] }], surface: 'wood' });

/** The Movers Run, the shuttles, lifts and doors of the vault, and the two rope bridges of the Climb Yard. The cook makes nothing solid that moves: what isn't named here is air.
 *  Left out: the freight on the dock's hoist, 3.5 m over the berth at its lowest, and what nobody comes near. */
export const carries: CarryList = {
  'slider *': deck,
  'course lift': deck,
  'orbiting deck *': deck,
  'vault shuttle *': deck,
  'gallery lift': deck,
  'express lift': deck,
  'rope bridge 1 *': planks(18.7 / 9, false),
  'rope bridge 2 *': planks(1.99, true),
  ...Object.fromEntries([1, 2, 3, 4].flatMap((n) => ([['left', -1], ['right', 1]] as const).map(([name, side]) => [`vault door ${n} ${name}`, leaf(side, n === 4 ? 3 : 2.5, n === 4 ? 5.5 : 5)]))),
};
