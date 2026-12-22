// Sky Reach: floating islands over a cloud sea, at the end of a golden afternoon.
import { Color, Group } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { convert, lamps } from './src/convert.ts';
import { ROAD } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';

const SUN = [1, .25, -.185] as const;
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (r: number, g: number, b: number): Color => new Color(r, g, b).multiplyScalar(Math.PI);

export default defineZone({ slug: 'sky-reach', name: 'Sky Reach', seed: 4177, source: source.commit, ground: 0 }, (zone) => {
  const room = buildRoom(Number(process.env.SKY_REACH_GRASS ?? 1)), world = new Group();
  world.name = 'world';
  world.position.y = -ROAD;      // the room's roads run at y 250; the engine's run at 0
  world.add(...room.scene.children);
  zone.add(world);
  const report = convert(world, zone);
  report.lamps = lamps((room.zone as any).lamps?.all ?? [], world);

  zone.sun({ towards: SUN, colour: light(3.23, 2.04, .99) });
  zone.sky({ zenith: '#5a7fc8', horizon: '#f0b48c', ground: '#c08a9c', shader: surface(sky) });
  zone.ambient(light(.244, .263, .456), light(.296, .161, .239));
  zone.fog({ colour: '#d9a08f', density: .0011, start: 40 });
  zone.halo('#ffb070');
  zone.spawn([-227, 1, 0], -Math.PI / 2);
  for (const [why, n] of report.dropped) zone.loss(`${n} meshes left out: ${why}`);
  if (process.env.SKY_REACH_TELL) console.log(report);
});
