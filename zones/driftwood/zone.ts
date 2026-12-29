// Driftwood: islands on a bright sea, and under the sea, held up by nothing, a second world: the Dry Deep.
import { Color } from 'three';
import { defineZone, solid, surface, type Space } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { CEIL, DAY, DEEP, HAZE, SEA, TRENCH, WATER } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { DEEP_LIFT, EXPOSURE, proveGrade, shown } from './src/grade.ts';

/** Where the room's docks end in open water, and which way it is out: Driftwood Isle's own mooring, Port Barnacle's quay, Stiltwick, Emberpeak and Mossback. */
const BOATS: readonly (readonly [string, number, number, readonly [number, number]])[] = [
  ['Driftwood Isle', -49, 121, [-20, 140]], ['Port Barnacle', .5, -166, [.5, -140]], ['Stiltwick', -193, -4, [-170, -4]], ['Emberpeak', 126, 22, [100, 22]], ['Mossback', -3, 147, [20, 144]],
];
const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

/** In Low all is painted, and our shaders' own veils are gone: these stand for them. Reckoned from them, not yet seen in a picture. */
const VEIL = { sea: { density: .017, colour: [.08, .49, .57] }, trench: { density: .015, colour: [.018, .05, .2] }, deep: { density: .0045 } } as const;

export default defineZone({ slug: 'driftwood', name: 'Driftwood', seed: 1717, source: source.commit, ground: 0,
  budget: { groups: 9, steps: 1600, why: "the land's cliffs are painted stone by stone from the room's five drawings, on one sheet with sand, turf and quay; and there are three places, air, sea and Deep, with light of their own" } }, async (zone) => {
  const [{ buildRoom }, { pictures }, { convert, craft, maker, missing }, { skyPicture }, { sail }, { swimming, OPENING }, { SEA_PAST }, { skyLife, rainbow }, { air }, { groundCover }, { glimmer }, { KEEP_RISER }, { shafts }] = await Promise.all([import('./src/build-room.ts'), import('./src/pictures.ts'), import('./src/convert.ts'), import('./src/sky-picture.ts'), import('./src/ways.ts'), import('./src/sea-mesh.ts'), import('./src/beach.ts'), import('./src/sky-life.ts'), import('./src/air.ts'), import('./src/ground-cover.ts'), import('./src/glimmer.ts'), import('./src/ways.ts'), import('./src/shafts.ts')]);
  const room = await buildRoom(), { T, shore, kitHigh } = await pictures(room); T.panorama = await skyPicture(room.world.env);
  const make = maker(T), dome = surface(sky, { panorama: T.panorama, noise: T.noise, mood: T.mood } as any);
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.ambSky), light(DAY.ambGround));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: dome });
  zone.fog({ colour: plain(DAY.fog), density: HAZE.air.density, most: HAZE.air.most, beyond: 1 });
  zone.loose(/^kit\/crate small$/, { shape: 'box', kg: 40 }); zone.loose(/^kit\/barrel small$/, { shape: 'drum', kg: 35 }); zone.loose(/^kit\/sack small$/, { shape: 'box', kg: 30 });
  proveGrade(); zone.exposure(EXPOSURE); zone.glow(.27); zone.halo(plain(DAY.horizon)); zone.grade(shown());
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-62, 4.5, 122], 0.49, -0.015); zone.music(110.76925);
  // Emberpeak is cut through at the border. Its skin is basalt: metres along the wall and up it, the kind of stone (2, basalt), and each column its own violet grey.
  zone.cliffs({ rock: 'cliff', flank: true, shell: true, pillars: { wide: 2.5, colour: [.18, .145, .185], at: 'aRk', stone: 2 } });
  zone.underfoot('land', 'bed', 'floor');
  zone.hero('castaway'); zone.look({ sunShadows: true }); zone.tryLook({ frame: { dark: .13, from: .15 } });
  zone.mustHave('shade');

  // the sea and the Trench are one water; the Dry Deep under them has air, and a sky of water
  const wet = (name: 'sea' | 'trench', box: [number, number, number, number, number, number]): Space => zone.space(name, { box, exposure: EXPOSURE, glow: .27, grade: shown() }, (s) => {
    // (what is painted knows only this one haze: with the sea's, the Trench was bright turquoise on phones, where the room is nearly black blue)
    const air = name === 'trench' ? VEIL.trench.colour : HAZE.sea.colour;
    s.sun({ towards: DAY.towards, colour: light(DAY.sun) }); s.ambient(light(DAY.ambSky), light(DAY.ambGround));
    s.sky({ zenith: plain(WATER.shallow), horizon: plain(air), ground: plain(WATER.deep), shader: dome }); s.fog({ colour: plain(air), density: HAZE.sea.density, most: HAZE.sea.most, veil: { colour: plain(VEIL[name].colour), density: VEIL[name].density } });
  });
  // (it goes on to the beach round the room, src/beach.ts)
  const W = 250 + SEA_PAST, sea = wet('sea', [-W, CEIL, -W, W, SEA, W]);
  const trench = wet('trench', [TRENCH.x - TRENCH.rx, -249, TRENCH.z - TRENCH.rz, TRENCH.x + TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz]);
  const deep = zone.space('dry deep', { box: [-250, -249, -250, 250, CEIL, 250], exposure: EXPOSURE, glow: .27, grade: shown(DEEP_LIFT) }, (s) => {
    s.sun({ towards: DEEP.towards, colour: light(DEEP.sun) }); s.ambient(light(DEEP.ambSky), light(DEEP.ambGround));
    s.sky({ zenith: plain(DEEP.zenith), horizon: plain(DEEP.mid), ground: plain(DEEP.fog), shader: dome }); s.fog({ colour: plain(DEEP.fog), density: HAZE.deep.density, most: HAZE.deep.most, veil: { colour: plain(DEEP.fog), density: VEIL.deep.density } });
  });
  zone.opening({ from: 'outside', to: 'sea', quad: [[-W, SEA, -W], [-W, SEA, W], [W, SEA, W], [W, SEA, -W]] });
  zone.opening({ from: 'sea', to: 'trench', quad: [[TRENCH.x - TRENCH.rx, CEIL, TRENCH.z - TRENCH.rz], [TRENCH.x - TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz], [TRENCH.x + TRENCH.rx, CEIL, TRENCH.z + TRENCH.rz], [TRENCH.x + TRENCH.rx, CEIL, TRENCH.z - TRENCH.rz]] });
  zone.opening({ from: 'sea', to: 'dry deep', quad: [[-250, CEIL, -250], [-250, CEIL, 250], [250, CEIL, 250], [250, CEIL, -250]] });

  const { report, solids, gull } = convert(room, { air: zone, sea, trench, deep }, make, shore, kitHigh);
  for (const m of solids) solid(m, { surface: 'stone' });
  zone.mover('the Grinning Gull', gull, { ...sail(room.world), samples: 432 });
  const ground = (x: number, z: number): number => room.world.terrain.lowerAt(x, z); skyLife(zone, deep, make); rainbow(deep, ground, make); groundCover(deep, solids, ground, make, kitHigh);
  glimmer(zone, { sea, trench, deep }, room.ways.travel, KEEP_RISER, make, kitHigh, room.ways.feet); shafts({ sea, deep }, (x, z) => room.world.terrain.upperRawAt(x, z), make);
  // Boats lie at the room's own docks, bows to the open sea, and a manta waits off each.
  for (const [name, x, z, to] of BOATS) {
    const facing = Math.atan2(x - to[0], z - to[1]), way = Math.hypot(to[0] - x, to[1] - z), out = (m: number): [number, number] => [x + (to[0] - x) / way * m, z + (to[1] - z) / way * m], [mx, mz] = out(14);
    for (const [px, pz, least] of [[x, z, 1.8], [mx, mz, 3.5]]) if (SEA - room.world.terrain.upperAt(px, pz) < least) throw new Error(`driftwood: only ${(SEA - room.world.terrain.upperAt(px, pz)).toFixed(1)} m of water for the rides at ${name}`);
    zone.ride(`sailboat ${name}`, { kind: 'boat', at: [x, SEA, z], facing, craft: craft(room.ways.boat, make, kitHigh, 'sailboat') });
    zone.ride(`manta ${name}`, { kind: 'swimmer', at: [mx, SEA - 2.2, mz], facing, craft: craft(room.ways.manta, make, kitHigh, 'manta') });
  }
  // The Dry Deep under the sea has air. Nothing stands in the Maelstrom's throat.
  zone.water.add(swimming(room.world));
  // Its throat is open on purpose, with a wall of water drawn round it.
  zone.water.open(OPENING);
  // To the shore, too, if there is water near.
  zone.mount('boat', { where: ['water', 'land'] });
  zone.mount('manta', { where: ['under'] });
  air(zone.winds, room.ways.travel);
  zone.spawn([-70, room.world.terrain.upperAt(-70, 103) + .1, 103], 0);
  zone.loss('people, beasts, enemies and quest things the game puts in the zone');
  zone.loss('storm fronts, waterspouts and rain: they need zone code');
  zone.loss('the tide and the hours, which stand still at their middle and at mid-morning');
  zone.loss('ink lines over the picture, the vignette, and the dark rim and slow wobble a diver sees');
  if (process.env.DRIFTWOOD_TELL) { console.table(report); console.log('tiles a place has no picture for:', Object.fromEntries(missing)); }
});
