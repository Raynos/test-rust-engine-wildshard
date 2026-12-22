// A rock face 500 m long and one metre tall, on the border of the square at positive x. The cook stretches it from the
// verge to the land, up or down (../bend.ts). Only sides that need it get one.
import { defineZone } from '@engine2/sdk';
import { air, SOURCE } from '../parts/air.ts';
import { cliff } from '../parts/pieces.ts';

export default defineZone({ slug: 'road-cliff', name: 'Cliff', seed: 13, source: SOURCE }, (zone) => {
  air(zone);
  cliff(zone.scene);
  zone.spawn([0, 0.1, 0]);
});
