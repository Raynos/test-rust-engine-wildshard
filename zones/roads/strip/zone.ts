// 500 m of road between two squares, along z. The verges lie flat here; the cook bends them to the lands beside it (../bend.ts).
import { defineZone } from '@engine2/sdk';
import { air, SOURCE } from '../parts/air.ts';
import { strip } from '../parts/pieces.ts';

export default defineZone({ slug: 'road-strip', name: 'Road', seed: 11, source: SOURCE }, (zone) => {
  air(zone);
  strip(zone, zone.scene);
  zone.spawn([0, 0.1, 0]);
  zone.loss('road signs: they name the squares beside them, so they belong to the world file, not to a piece used everywhere');
  zone.loss('sand and dust that blow over the asphalt beside the desert squares');
  zone.loss('lamps give no light of their own: only the panes glow');
});
