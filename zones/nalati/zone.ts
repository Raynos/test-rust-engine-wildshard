// Nalati: a river meadow under snow ranges, late on a clear afternoon.
import { Color, Group } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { convert } from './src/convert.ts';
import { roomGrade } from './src/grade.ts';
import { meadow, ranges } from './src/maps.ts';
import { AIR, DAY } from './shaders/common.ts';
import { ground } from './shaders/land.ts';
import { sky } from './shaders/sky.ts';
import { WATER_Y } from './src/room/world/layout.ts';

/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]).multiplyScalar(Math.PI);
const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'nalati', name: 'Nalati', seed: 2026, source: source.commit, ground: 0 }, async (zone) => {
  const room = await buildRoom(), maps = meadow(), T = maps.textures, world = new Group();
  world.name = 'world';
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.up), light(DAY.down));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: surface(sky, { clouds: T.clouds, ranges: ranges() }) });
  // The room's air gathers slowly near the eye and thins with height: this is the same amount, split the engine's way.
  zone.fog({ colour: plain(AIR), density: .00078, low: { density: .00051, height: 80 } });
  zone.exposure(DAY.exposure);
  zone.halo(plain(DAY.fogSun));
  zone.grade((c) => roomGrade(c));
  const height = (x: number, z: number): number => room.world.zone.heightAt(x, z);
  zone.ground(height, { step: 2, surface: 'grass', name: 'valley', material: surface(ground, { level: WATER_Y, meadow: T.meadow, cover: T.cover, lines: T.lines, soil: T.soil, relief: T.relief, stones: T.stones, noise: T.noise, clouds: T.clouds }) });
  zone.add(world);
  const report = convert(room, zone, maps, world);
  zone.spawn([1.5, height(1.5, 238) + .1, 238], 0);
  if (process.env.NALATI_TELL) console.table(report);
});
