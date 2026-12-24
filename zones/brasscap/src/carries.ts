import type { Carry, CarryList } from '../../../packages/sdk/src/carries.ts';

/** CAGE_HW and CAGE_H of rides.ts, which would bring the whole room with it. */
const HW = 1.2, H = 2.5;

/** A lift's cage: its floor and its two blind sides, and a third one if it is `shut` on the south. The roof is air: at the
 * bottom of the Powder Hoist the rock rises so steeply that nobody would get out under it. */
const cage = (shut: boolean): Carry => ({
  boxes: [
    { at: [0, -.12, 0], size: [2 * HW + .1, .24, 2 * HW + .1] },
    ...[-1, 1].map((s) => ({ at: [s * (HW - .06), H / 2, 0], size: [.12, H, 2 * HW] }) as const),
    ...shut ? [{ at: [0, H / 2, HW - .06], size: [2 * HW, H, .12] } as const] : [],
  ],
  // The blind sides are bars that one sees through, and the camera mustn't sit on the roof and look at its tin.
  sight: [{ at: [0, -.12, 0], size: [2 * HW + .1, .24, 2 * HW + .1] }, { at: [0, H + .26, 0], size: [2 * HW + .3, .52, 2 * HW + .3] }],
  surface: 'metal',
});

/** The five lifts down into the mine, and the train that goes round it. */
export const carries: CarryList = {
  'lift the *': cage(true),
  'lift Consolidated *': cage(false),
  'lift The Hollis *': cage(false),
  'lift No. 2 *': cage(false),
  'train *': { from: 'drawn', boxed: true, least: 1.5, surface: 'metal' },
};
