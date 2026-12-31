// The village: thatched houses round a crossroads in a sea of grass, with fields, hedges, woods and a windmill.
// The grassy middle of the trailer, without its people, its broken rim, its floating rocks and the mist below it.
import { Color } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import { EXPOSURE, develop } from './trailer/develop.js';
import { PLACES } from './trailer/ground.js';
import { boards } from './parts/board.ts';
import { ground } from './parts/ground.ts';
import { height } from './parts/land.ts';
import { plants } from './parts/plants.ts';
import { trees } from './parts/trees.ts';
import { table, village } from './parts/village.ts';
import { SKY, heaped, sky } from './shaders/index.ts';
import { AZIMUTH, ELEVATION } from './shaders/sun.ts';

/** Linear light, not a screen colour. */
const colour = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({
  slug: 'village', name: 'Village', seed: 7,
  source: 'shard-showcase@65485a9eae81d17b8ed151f5bb06dcb715a9dc3e',
}, (zone) => {
  // A clear late morning. The numbers are the trailer's: sunlight, and its sky added up over the half dome.
  zone.sun({ azimuth: AZIMUTH, elevation: ELEVATION, colour: colour([1, 0.9, 0.74]), intensity: 5 });
  zone.ambient(colour([0.368, 0.66, 1.387]), colour([0.34, 0.34, 0.17]));
  zone.sky({ zenith: colour(SKY.zenith), horizon: colour(SKY.horizon), ground: colour(SKY.below), shader: surface(sky, { clouds: heaped.paint() }) });
  zone.fog({ colour: colour([0.52, 0.68, 0.88]), density: 0.00023, start: 60, low: { density: 0.00022, height: 60 } });
  zone.halo(colour([0.9, 0.85, 0.6]));
  // The trailer's own film curve, in place of the engine's.
  zone.exposure(EXPOSURE);
  zone.grade((light) => develop(light) as [number, number, number]);
  // The crowns' number is calculated from the trailer's oaks and lindens, with the leaves they have there.
  zone.view([-74, 2.433, 88], -0.785, 0); zone.music(115.2);
  zone.underfoot('village_ground');
  zone.inside('in the village');
  // Without the world's air, which is how the Village is online. `air: { far: 1, light: 1, clouds: 1 }` gives it warmer sun, cooler shade and the shade of clouds. It was built and measured in
  // December 2026: about 0.4 ms a picture at the start and 0.75 in the meadow, and only a thinner meadow paid for that, which was plainer near the houses. So it waits until it costs less.
  zone.look({ shade: 'sky', sunShadows: true, crowns: 0.8 });

  ground(zone);
  trees(zone);
  plants(zone);
  village(zone);
  boards(zone);
  table(zone);
  const [x, z] = PLACES.walkIn[2];
  zone.spawn([x, height(x, z) + 0.1, z], -Math.PI / 4);

  for (const text of [
    'people: left out, as asked; so are the elder and the spirit',
    'the broken rim, the floating rocks and the mist below: left out, as asked; the land runs smooth to its edge',
    'drifting seeds: left out; the smoke is one ribbon from each chimney, not puffs; the birds fly in circles, not ovals',
    'animals: sheep stand still; in the trailer they shift their weight',
    'houses: a tenth of the triangles; most straws of a roof are painted, the loose ones are fewer and gone from 60 m on; walls and roofs coarser',
    'trees: about a third of the leaves near to, each bigger by the same measure; the apples are gone',
    'grass: a blade no longer leans with its neighbours; tufts share a height instead, and a steady wind leans them all',
    'relief: fine bumps on stone, wood and earth are shades of colour, not dents that catch the light',
    'table: the nine stones are plain slabs with a faint glow; their carved signs and the way they wake are gone',
    'sky: the heaped clouds are marched through once, for a picture, and drift past in it; their shade on the land stands still',
    'haze: one colour in all directions; in the trailer it warms towards the sun',
    'light: no bloom, depth of field or film grain',
  ]) zone.loss(text);
});
