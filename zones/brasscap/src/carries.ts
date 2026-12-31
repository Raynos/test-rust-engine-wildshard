import type { Carry, CarryList } from '../../../packages/sdk/src/carries.ts';

/** CAGE_HW and CAGE_H of rides.ts, which would bring the whole room with it. */
const HW = 1.2, H = 2.5;

/** A lift's cage: its floor and its two blind sides, and a third one if it is `shut` on the south. The roof is air: at the
 * bottom of the Powder Hoist the rock rises so steeply that nobody would get out under it. */
const cage = (shut: boolean): Carry => ({
  boxes: [
    { at: [0, -.12, 0], size: [2 * HW + .1, .24, 2 * HW + .1] },
    ...[-1, 1].map((s): Box => ({ at: [s * (HW - .06), H / 2, 0], size: [.12, H, 2 * HW] })),
    ...shut ? [{ at: [0, H / 2, HW - .06], size: [2 * HW, H, .12] } satisfies Box] : [],
  ],
  // The blind sides are bars that one sees through, and the camera mustn't sit on the roof and look at its tin.
  sight: [{ at: [0, -.12, 0], size: [2 * HW + .1, .24, 2 * HW + .1] }, { at: [0, H + .26, 0], size: [2 * HW + .3, .52, 2 * HW + .3] }],
  surface: 'metal',
});

type Box = NonNullable<Carry['boxes']>[number];
/** A box in the middle of a car: how far it reaches to either side, from where to where along the car, and from which height to which. */
const block = (half: number, [back, front]: readonly [number, number], [low, high]: readonly [number, number]): Box => ({ at: [0, (low + high) / 2, (back + front) / 2], size: [2 * half, high - low, front - back] });
/** A round or pitched roof as steps: `[how far to either side, how high]`. Each step's edge lies at most 3 cm over what is drawn. */
const steps = (along: readonly [number, number], low: number, tops: readonly (readonly [number, number])[]) => tops.map(([half, high]) => block(half, along, [low, high]));

const car: Carry = { from: 'drawn', boxed: true, least: 1.5, surface: 'metal' };
/** One box round boiler, bands and lagging was flat on top and up to a metre too high at its sides, and so was the cab's round roof with its bows. */
const loco: Carry = { ...car, air: [block(1.02, [-1.05, 5.25], [1.09, 3.39]), block(1.62, [-3.3, -.45], [3.51, 3.94])],
  boxes: [...steps([-3.3, -.45], 3.51, [[.3, 3.93], [.9, 3.87], [1.05, 3.81], [1.2, 3.75], [1.35, 3.69], [1.5, 3.64], [1.62, 3.59]]),
    ...steps([-.8, 5.08], 1.1, [[.2, 3.2], [.4, 3.13], [.5, 3.08], [.6, 3.01], [.65, 2.94], [.7, 2.87], [.75, 2.8], [.8, 2.73], [.85, 2.5], [.9, 2.2], [.95, 1.53]])] };
/** The pitched roof was a flat box as high as the running board on its ridge, and the end walls under it were as high as their gables. */
const boxcar: Carry = { ...car, air: [block(1.54, [-5.08, 5.08], [3.65, 4.08]), ...[-4.95, 4.95].map((z) => block(1.53, [z - .04, z + .04], [1.11, 4.02]))],
  boxes: [...[-4.95, 4.95].map((z) => block(1.42, [z - .04, z + .04], [1.11, 3.68])), block(.31, [-4.95, 4.95], [3.66, 4.07]), ...steps([-5.05, 5.05], 3.66, [[.55, 3.92], [.8, 3.87], [1.05, 3.82], [1.3, 3.77], [1.52, 3.72]])] };
/** What is drawn of the coach fills one box with its end platforms, .8 m over their boards. These are the room's own three: the raised roof, the
 * body and the floor that reaches out to both platforms. Nobody gets inside, there neither. Only the eaves fall in steps, as they are drawn. */
const coach: Carry = { surface: 'metal',
  boxes: [...steps([-5.1, 5.1], 1.11, [[1.02, 4], [1.18, 3.55], [1.34, 3.5], [1.47, 3.45]]), block(1.35, [-6.4, 6.4], [.93, 1.19])] };

/** The five lifts down into the mine, and the train that goes round it. */
export const carries: CarryList = {
  'lift the *': cage(true),
  'lift Consolidated *': cage(false),
  'lift The Hollis *': cage(false),
  'lift No. 2 *': cage(false),
  'train 1 loco': loco, 'train 2 tender': car, 'train 3 boxcar': boxcar, 'train 4 flatcar': car,
  'train 5 coach': coach, 'train 6 boxcar': boxcar, 'train 7 flatcar': car, 'train 8 caboose': car,
};
