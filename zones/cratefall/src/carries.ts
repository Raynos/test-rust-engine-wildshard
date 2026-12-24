import type { CarryList } from '../../../packages/sdk/src/carries.ts';

const deck = { from: 'drawn', boxed: true, least: .4, surface: 'metal' } as const;

/** The Movers Run, and the shuttles and lifts of the vault. The rope bridges only sway: their planks stand still. */
export const carries: CarryList = {
  'slider *': deck,
  'course lift': deck,
  'orbiting deck *': deck,
  'vault shuttle *': deck,
  'gallery lift': deck,
  'express lift': deck,
};
