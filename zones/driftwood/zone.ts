// Driftwood: islands on a bright sea, and under the sea, held up by nothing, a second world: the Dry Deep.
import { Color } from 'three';
import { defineZone, solid, surface, type Space } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { CEIL, DAY, DEEP, HAZE, SEA, TRENCH, WATER } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { DEEP_LIFT, roomGrade } from './src/grade.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

export default defineZone({ slug: 'driftwood', name: 'Driftwood', seed: 1717, source: source.commit, ground: 0 }, async (zone) => {
  const [{ buildRoom }, { pictures }, { convert, maker, missing }, { skyPicture }, { sail }] = await Promise.all([import('./src/build-room.ts'), import('./src/pictures.ts'), import('./src/convert.ts'), import('./src/sky-picture.ts'), import('./src/ways.ts')]);
  const room = await buildRoom(), { T, shore, kitHigh } = await pictures(room); T.panorama = await skyPicture(room.world.env);
  const make = maker(T), dome = surface(sky, { panorama: T.panorama, noise: T.noise } as any);
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.ambSky), light(DAY.ambGround));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: dome });
  zone.fog({ colour: plain(DAY.fog), density: HAZE.air.density, most: HAZE.air.most });
  zone.exposure(1); zone.glow(.27); zone.halo(plain(DAY.horizon)); zone.grade((c) => roomGrade(c));

  // the sea and the Trench are one water; the Dry Deep under them has air, and a sky of water
  const wet = (name: string, box: [number, number, number, number, number, number]): Space => zone.space(name, { box, exposure: 1, glow: .27, grade: (c) => roomGrade(c) }, (s) => {
    s.sun({ towards: DAY.towards, colour: light(DAY.sun) }); s.ambient(light(DAY.ambSky), light(DAY.ambGround));
    s.sky({ zenith: plain(WATER.shallow), horizon: plain(HAZE.sea.colour), ground: plain(WATER.deep), shader: dome }); s.fog({ colour: plain(HAZE.sea.colour), density: HAZE.sea.density, most: HAZE.sea.most });
  });
  const sea = wet('sea', [-250, CEIL, -250, 250, SEA, 250]);
  const trench = wet('trench', [TRENCH.x - TRENCH.rx, -249, TRENCH.z - TRENCH.rz, TRENCH.x + TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz]);
  const deep = zone.space('dry deep', { box: [-250, -249, -250, 250, CEIL, 250], exposure: 1, glow: .27, grade: (c) => roomGrade(c, DEEP_LIFT) }, (s) => {
    s.sun({ towards: DEEP.towards, colour: light(DEEP.sun) }); s.ambient(light(DEEP.ambSky), light(DEEP.ambGround));
    s.sky({ zenith: plain(DEEP.zenith), horizon: plain(DEEP.mid), ground: plain(DEEP.fog), shader: dome }); s.fog({ colour: plain(DEEP.fog), density: HAZE.deep.density, most: HAZE.deep.most });
  });
  zone.opening({ from: 'outside', to: 'sea', quad: [[-250, SEA, -250], [-250, SEA, 250], [250, SEA, 250], [250, SEA, -250]] });
  zone.opening({ from: 'sea', to: 'trench', quad: [[TRENCH.x - TRENCH.rx, CEIL, TRENCH.z - TRENCH.rz], [TRENCH.x - TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz], [TRENCH.x + TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz], [TRENCH.x + TRENCH.rx, CEIL, TRENCH.z - TRENCH.rz]] });
  zone.opening({ from: 'sea', to: 'dry deep', quad: [[-250, CEIL, -250], [-250, CEIL, 250], [250, CEIL, 250], [250, CEIL, -250]] });

  const { report, solids, gull } = convert(room, { air: zone, sea, trench, deep }, make, shore, kitHigh);
  for (const m of solids) solid(m, { surface: 'stone' });
  zone.mover('the Grinning Gull', gull, { ...sail(room.world), samples: 432 });
  zone.spawn([-70, room.world.terrain.upperAt(-70, 103) + .1, 103], 0);
  zone.loss('people, beasts, enemies and quest things the game puts in the zone');
  zone.loss('the Maelstrom, storm fronts, waterspouts and rain: they need zone code');
  zone.loss('the tide and the hours, which stand still at their middle and at mid-morning');
  zone.loss('ink lines over the picture, the vignette, and the dark rim and slow wobble a diver sees');
  if (process.env.DRIFTWOOD_TELL) { console.table(report); console.log('tiles a place has no picture for:', Object.fromEntries(missing)); }
});
