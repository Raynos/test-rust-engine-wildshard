// Cratefall: a foundry town, its freight yards and its works, on a clear morning.
import { Color, Group } from 'three';
import { defineZone, solid, surface, type Space } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { roomGrade } from './src/grade.ts';
import { HAZE, HAZE_COLOUR } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { grass } from './shaders/things.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'cratefall', name: 'Cratefall', seed: 5447, source: source.commit, ground: 0 }, async (zone) => {
  const [{ buildRoom }, { convert, PLACES }, { pictures }, { cloudPicture }, { meadow }, { movers }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/cards.ts'), import('./src/meadow.ts'), import('./src/movers.ts')]);
  const room = await buildRoom(), maps = pictures(room), light = room.light.spaces;
  if (room.trouble.length || room.missing.length) throw new Error(`cratefall: ${[...room.trouble, ...room.missing].join('; ')}`);
  const spaces = {} as Record<(typeof PLACES)[number], Space>;
  const worlds = Object.fromEntries(PLACES.map((p) => [p, Object.assign(new Group(), { name: p })])) as Record<(typeof PLACES)[number], Group>;
  for (const p of PLACES) {
    const space: Space = (spaces[p] = p === 'outside' ? zone : zone.space(p)), l = light[p];
    space.sun({ towards: l.towards, colour: plain(l.sun) }); space.ambient(plain(l.up), plain(l.down)); space.exposure(l.exposure); space.glow(.32); space.grade(roomGrade(l));
    if (p === 'outside') {
      space.sky({ zenith: plain(l.zenith), horizon: plain(l.horizon), ground: plain(l.ground), shader: surface(sky, { noise: maps.world.noise, cards: cloudPicture(room.scene, room.light.sky) }) });
      space.fog({ colour: plain(HAZE_COLOUR), density: HAZE.even, low: { density: HAZE.low, height: HAZE.height }, most: HAZE.most });
    } else {
      space.sky({ zenith: plain(l.zenith), horizon: plain(l.horizon), ground: plain(l.ground) });
      space.fog({ colour: plain(l.fog), low: { density: l.fogDensity + l.fogEven, height: 1e6 } });
    }
    space.add(worlds[p]);
  }
  zone.halo(plain(room.light.sky.horizon));
  const { report, land, loose, dress, material, picture } = convert(room, maps, worlds);
  const moving = movers(zone, spaces, room, loose, dress);
  meadow(zone, room, maps.world.noise, material(grass, { base: picture(room.tufts) }, { side: 'double', alpha: 'mask', cutoff: .36 }));
  for (const m of land) solid(m, { surface: 'ground' });
  zone.loss('people, robots, enemies, quests and what they need');
  zone.loss('the eye that adapts, sun shafts, vignette, sharpening, grain and shade in creases drawn over the finished picture');
  zone.loss('worn pale edges on what is built; streaks of lamps on wet ground');
  zone.loss('the hills, firs and yards the room paints beyond its square');
  zone.spawn([-30, .1, 6], Math.PI / 2);
  if (process.env.CRATEFALL_TELL) { console.log(moving.join('\n')); console.table(report); const sum = Object.values(report).reduce((s, r) => [s[0] + r.stored, s[1] + r.placed], [0, 0]); console.log('triangles stored', sum[0], 'placed', sum[1]); }
});
