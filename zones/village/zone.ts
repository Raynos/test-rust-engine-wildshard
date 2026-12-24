// The village: thatched houses round a crossroads in a sea of grass, with fields, hedges, woods and a windmill.
// The grassy middle of the trailer, without its people, its broken rim, its floating rocks and the mist below it.
import { Color } from 'three';
import { defineZone, lightOn, splitFlat, surface, thinLand } from '@engine2/sdk';
import { PLACES } from './trailer/ground.js';
import { ground } from './parts/ground.ts';
import { height } from './parts/land.ts';
import { plants } from './parts/plants.ts';
import { crossing } from './parts/travel.ts';
import { trees } from './parts/trees.ts';
import { table, village } from './parts/village.ts';
import { SKY, sky } from './shaders/index.ts';

/** Linear light, not a screen colour. */
const colour = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({
  slug: 'village', name: 'Village', seed: 7,
  source: 'shard-showcase@65485a9eae81d17b8ed151f5bb06dcb715a9dc3e',
}, (zone) => {
  const clear = crossing(zone);

  // A clear late morning. The numbers are the trailer's: sunlight, and its sky added up over the half dome.
  zone.sun({ azimuth: 128, elevation: 42, colour: colour([1, 0.9, 0.74]), intensity: 5 });
  zone.ambient(colour([0.368, 0.66, 1.387]), colour([0.34, 0.34, 0.17]));
  zone.sky({ zenith: colour(SKY.zenith), horizon: colour(SKY.horizon), ground: colour(SKY.below), shader: surface(sky) });
  zone.fog({ colour: colour([0.52, 0.68, 0.88]), density: 0.00023, start: 60, low: { density: 0.00022, height: 60 } });
  zone.halo(colour([0.9, 0.85, 0.6]));
  zone.exposure(1);

  const land = ground(zone);
  trees(zone, clear);
  plants(zone);
  village(zone, clear);
  table(zone);
  // Large triangles where the land is even, unless a shadow's edge lies there: its light is stored at its points.
  land.geometry = thinLand(land.geometry, { light: lightOn(zone, land, Math.round(Math.sqrt(land.geometry.getAttribute('position').count))), height: .015 });
  splitFlat(zone.scene);
  const [x, z] = PLACES.walkIn[2];
  zone.spawn([x, height(x, z) + 0.1, z], -Math.PI / 4);

  for (const text of [
    'people: left out, as asked; so are the elder and the spirit',
    'the broken rim, the floating rocks and the mist below: left out, as asked; the land runs smooth to its edge',
    'smoke, birds, butterflies and drifting seeds: the engine has no soft particles',
    'animals: hens and sheep stand still; in the trailer hens peck and sheep shift their weight',
    'houses: a fifteenth of the triangles; loose straws are fewer and wider, walls and roofs coarser',
    'trees: about a third of the leaves near to, each bigger by the same measure; the apples are gone',
    'grass: a blade no longer leans with its neighbours; tufts share a height instead',
    'relief: fine bumps on stone, wood and earth are shades of colour, not dents that catch the light',
    'table: the nine stones are plain slabs with a faint glow; their carved signs and the way they wake are gone',
    'sky: heaped clouds are painted on the dome, not marched through; their shadows on the land are gone',
    'haze: one colour in all directions; in the trailer it warms towards the sun',
    'light: no bloom, depth of field or film grain',
  ]) zone.loss(text);
});
