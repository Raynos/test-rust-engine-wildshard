// Driftwood: islands on a bright sea, and under the sea, held up by nothing, a second world: the Dry Deep.
import { Box3, Color } from 'three';
import { defineZone, solid, surface, type Space } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { CEIL, DAY, DEEP, HAZE, SEA, TRENCH, WATER } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { DEEP_LIFT, roomGrade } from './src/grade.ts';
import { WALK, WAYS, calm, roadY, travel } from './src/travel.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

export default defineZone({ slug: 'driftwood', name: 'Driftwood', seed: 1717, source: source.commit, ground: 0 }, async (zone) => {
  travel.on = zone.travel;
  const [{ buildRoom }, { pictures }, { convert, craft, maker, missing }, { skyPicture }, { sail }, { headroom }, { swimming, OPENING }, { air }] = await Promise.all([import('./src/build-room.ts'), import('./src/pictures.ts'), import('./src/convert.ts'), import('./src/sky-picture.ts'), import('./src/ways.ts'), import('./src/causeway.ts'), import('./src/sea-mesh.ts'), import('./src/air.ts')]);
  const room = await buildRoom(), { T, shore, kitHigh } = await pictures(room); T.panorama = await skyPicture(room.world.env);
  const make = maker(T), dome = surface(sky, { panorama: T.panorama, noise: T.noise } as any);
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.ambSky), light(DAY.ambGround));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: dome });
  // (who only passes through should see the far gate)
  const clear = zone.travel ? .6 : 1;
  zone.fog({ colour: plain(DAY.fog), density: HAZE.air.density * clear, most: HAZE.air.most });
  zone.loose(/^kit\/crate small$/, { shape: 'box', kg: 40 }); zone.loose(/^kit\/barrel small$/, { shape: 'drum', kg: 35 }); zone.loose(/^kit\/sack small$/, { shape: 'box', kg: 30 });
  zone.exposure(1); zone.glow(.27); zone.halo(plain(DAY.horizon)); zone.grade((c) => roomGrade(c));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-62, 4.5, 122], 0.49, -0.015); zone.music(110.76925);
  zone.underfoot('land', 'bed', 'floor');
  zone.hero('castaway'); zone.tryLook({ frame: { dark: .13, from: .15 } });
  zone.mustHave('shade');

  // the sea and the Trench are one water; the Dry Deep under them has air, and a sky of water
  const wet = (name: string, box: [number, number, number, number, number, number]): Space => zone.space(name, { box, exposure: 1, glow: .27, grade: (c) => roomGrade(c) }, (s) => {
    s.sun({ towards: DAY.towards, colour: light(DAY.sun) }); s.ambient(light(DAY.ambSky), light(DAY.ambGround));
    s.sky({ zenith: plain(WATER.shallow), horizon: plain(HAZE.sea.colour), ground: plain(WATER.deep), shader: dome }); s.fog({ colour: plain(HAZE.sea.colour), density: HAZE.sea.density * clear, most: HAZE.sea.most });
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

  const { report, solids, gull } = convert(room, { air: zone, sea, trench, deep }, make, shore, kitHigh, zone.travel ? calm : undefined);
  for (const m of solids) solid(m, { surface: 'stone' });
  zone.mover('the Grinning Gull', gull, { ...sail(room.world), samples: 432 });
  if (zone.travel) {
    const tall = new Box3().setFromObject(craft(room.ways.boat, make, kitHigh, 'sailboat')).max.y, air = headroom(room.causeway!, room.world, tall);
    if (process.env.DRIFTWOOD_TELL) console.log(`a mast of ${tall.toFixed(2)} m clears the bridges by ${air.toFixed(2)} m`);
    if (air < 1) throw new Error(`the sailboat's mast clears the bridges by ${air.toFixed(2)} m only: raise BRIDGE.high in src/travel.ts`);
    const boat = (name: string, x: number, z: number, facing: number): void => zone.ride(`sailboat ${name}`, { kind: 'boat', at: [x, SEA, z], facing, cruise: 13, boost: 31, craft: craft(room.ways.boat, make, kitHigh, 'sailboat') });
    const manta = (name: string, x: number, z: number, facing: number): void => zone.ride(`manta ${name}`, { kind: 'swimmer', at: [x, SEA - 2.2, z], facing, cruise: 15, boost: 24, craft: craft(room.ways.manta, make, kitHigh, 'manta') });
    for (const { gate, dir: [dx, dz] } of WAYS) {
      const points: [number, number, number][] = []; for (let r = 250; r >= 0; r -= 5) points.push([dx * r, roadY(r), dz * r]);
      zone.route(`${gate} boardwalk`, { from: gate, to: 'middle', width: WALK * 2 - .6, points });
      const facing = Math.atan2(dx, dz), r = 233; boat(gate, dx * r - dz * 22.5, dz * r + dx * 22.5, facing); manta(gate, dx * r + dz * 23, dz * r - dx * 23, facing);
    }
    boat('middle', 21, -21, Math.PI * 1.75); manta('middle', 21, 21, Math.PI * 1.25);
  }
  // The Dry Deep under the sea has air. Nothing stands in the Maelstrom's throat.
  zone.water.add(swimming(room.world));
  // Its throat is open on purpose, with a wall of water drawn round it.
  zone.water.open(OPENING);
  // To the shore, too, if there is water near.
  zone.mount('boat', { where: ['water', 'land'] });
  zone.mount('manta', { where: ['under'] });
  air(zone.winds, room.ways.travel, zone.travel);
  zone.spawn([-70, room.world.terrain.upperAt(-70, 103) + .1, 103], 0);
  zone.loss('people, beasts, enemies and quest things the game puts in the zone');
  zone.loss('storm fronts, waterspouts and rain: they need zone code');
  zone.loss('the tide and the hours, which stand still at their middle and at mid-morning');
  zone.loss('ink lines over the picture, the vignette, and the dark rim and slow wobble a diver sees');
  if (process.env.DRIFTWOOD_TELL) { console.table(report); console.log('tiles a place has no picture for:', Object.fromEntries(missing)); }
});
