import type { CarryList } from '../../../packages/sdk/src/carries.ts';

/** The lift up to the town in the trees, and the one down into the lost mine, with its ore cart. */
export const carries: CarryList = {
  'whisper lift': { from: 'drawn', boxed: true, least: .8, without: ['rope', 'moon'], surface: 'wood' },
  'deep lift': { from: 'drawn', boxed: true, least: .8, without: ['rope', 'glow'], surface: 'wood' },
  'ore cart': { from: 'drawn', boxed: true, least: .8, surface: 'metal' },
};
