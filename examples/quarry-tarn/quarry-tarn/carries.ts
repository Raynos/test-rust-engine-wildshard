import type { CarryList } from '@engine2/sdk';

/** Without this one would fall through the hoist. */
export const carries: CarryList = { hoist: { from: 'solid', surface: 'wood' } };
