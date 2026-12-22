// The roundabout where four squares meet. Its four corners rise to the height the edges share there (../bend.ts).
import { defineZone } from '@engine2/sdk';
import { air, SOURCE } from '../parts/air.ts';
import { round } from '../parts/pieces.ts';

export default defineZone({ slug: 'road-round', name: 'Roundabout', seed: 12, source: SOURCE }, (zone) => {
  air(zone);
  round(zone, zone.scene);
  zone.spawn([0, 0.1, 12]);
});
