import type { CarryList } from '../../../packages/sdk/src/carries.ts';

/** The root lift between the village and the Lantern Market, and the back of the walking hill. */
export const carries: CarryList = {
  'root lift': { from: 'drawn', surface: 'wood' },
  'walking hill, body': { from: 'drawn', least: .8, coarse: [.5, .15], surface: 'grass' },
};
