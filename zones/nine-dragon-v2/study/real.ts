// The whole plain city in V2's own surfaces and evening, and nothing else: what one sees of Nine Dragon from some 160 m on.
import { image, surface, type Zone } from '@engine2/sdk';
import { Color, Group, type Texture } from 'three';
import { block, land, sign, water } from '../shaders/city.ts';
import { HOUR, MIDDLE } from '../shaders/common.ts';
import { home } from '../shaders/home.ts';
import { sky } from '../shaders/sky.ts';
import { suns } from '../shaders/sun.ts';
import { light } from '../src/air.ts';
import { dark } from '../src/grade.ts';
import { Boxes } from '../src/hidden.ts';
import { plain, stand, standIns } from '../src/plain.ts';
import { plainCity, room } from '../src/room.ts';

const table = (t: Texture): Texture => { t.flipY = false; return t; }, colour = (c: readonly number[]): Color => new Color(c[0]!, c[1]!, c[2]!);
/** V2's evening, as zone.ts has it */
export function dusk(zone: Zone): Texture {
  const noise = room.bakeNoise() as Texture; noise.name = 'noise';
  zone.sun({ towards: HOUR.towards, colour: colour(HOUR.sun) }); zone.ambient(colour(HOUR.sky), colour(HOUR.ground));
  zone.sky({ zenith: colour(HOUR.zenith), horizon: colour(HOUR.skyline), ground: colour(HOUR.under), shader: surface(sky, {}) });
  zone.fog({ colour: colour([.08, .078, .14]), density: .0002, start: 45, low: { density: .0042, height: 187 }, most: .7 });   // V2's haze number for number: half as thick every 130 m up, and from outside a house keeps .3 of its own
  zone.halo(colour(HOUR.skyline)); zone.exposure(.95); zone.glow(.25); zone.grade((c) => dark(c)); return noise;
}
export async function farCity(zone: Zone, noise: Texture): Promise<void> {
  const city = await plainCity(), round = process.env.REAL_ROUND?.split(',').map(Number); if (round) city.solids.splice(0, city.solids.length, ...city.solids.filter((b) => Math.hypot(b.x - round[0]!, b.z - round[1]!) < round[2]!));   // (REAL_ROUND=x,z,m: a part alone, for a first try in minutes)
  const world = new Group(), lit = light(city), sunny = { ...lit, ...suns() }, scans = { colour: table(image('assets/scans-colour.jpg')), slope: table(image('assets/scans-slope.jpg', { srgb: false })) }, sheet = image('assets/signs.png'); sheet.flipY = false; world.position.y = -MIDDLE; world.name = 'world'; zone.add(world);
  const materials = { home: surface(home, { noise, stands: 0, ...scans, ...sunny }, { ownLight: true, far: { look: 'windows', turns: {} } }), sign: surface(sign, { sheet, noise, stands: 0, ...sunny }, { ownLight: true }), block: surface(block, { noise, stands: 0, ...sunny }, { ownLight: true }), land: surface(land, { noise, ...sunny }, { ownLight: true }), water: surface(water, { ...lit }) };
  const boxes = new Boxes(); stand(city, boxes); console.log(plain(city, world, materials, () => materials, boxes), standIns(city, world, materials, () => materials));
}
