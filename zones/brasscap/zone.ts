// Brasscap: a boom town, its mines and a river canyon in red mesas, at the end of a long sunset.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from 'three';
import { defineZone, solid, surface, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { arch, bridges } from './src/bridges.ts';
import { fires } from './src/fires.ts';
import { LADDERS } from './src/room/world/houses.ts';
import { roomGrade } from './src/grade.ts';
import { steed } from './src/steed.ts';
import { HALF_WAY, HUB, ROAD_Y, WAYS, travel } from './src/travel.ts';
import { HAZE, MIDDLE, SKY } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { mover } from './shaders/things.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

export default defineZone({ slug: 'brasscap', name: 'Brasscap', seed: 1881, source: source.commit, ground: 0 }, async (zone) => {
  // The room lays its roads out while its modules load, so they load after the switch is set.
  travel.on = zone.travel;
  const [{ buildRoom }, { convert, pictures }, { movers }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/movers.ts')]);
  const room = await buildRoom(), T = pictures(), world = new Group();
  world.name = 'world';
  zone.sun({ towards: SKY.towards, colour: light(SKY.sun) });
  zone.ambient(light([.62, .41, .54]), light(SKY.ground));
  zone.sky({ zenith: plain(SKY.zenith), horizon: plain(SKY.horizon), ground: plain(SKY.fog), shader: surface(sky, { cloud: T.cloud }) });
  zone.fog({ colour: plain(SKY.fog), density: HAZE.density, low: { density: HAZE.low, height: HAZE.height }, most: HAZE.most });
  zone.exposure(SKY.exposure);
  zone.glow(.22);
  zone.loose(/^world\/ms_tincrate$/, { shape: 'box', kg: 30 });
  zone.halo(plain(SKY.horizon));
  zone.grade((c) => roomGrade(c));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-21, 3.4, -196], 3.088, 0.011); zone.music(101.052625);
  zone.underfoot('land');
  zone.hero('drifter'); zone.tryLook({ frame: { dark: .18, from: 0 } });
  zone.add(world);
  const { report, rock } = convert(room, world, T);
  for (const m of rock) solid(m, { surface: 'stone' });
  solids(zone, room.physics.solids);
  const moving = surface(mover, { cloud: T.cloud, air: T.air } as any);
  movers(zone, moving, (x, z) => room.terrain.heightAt(x, z));
  fires(zone, room.world.dresser.fires);
  for (const l of LADDERS) {
    const [dx, dz] = [Math.sin(l.yaw), Math.cos(l.yaw)], at = (y: number) => [l.x + dx * .36 - MIDDLE, y - MIDDLE, l.z + dz * .36 - MIDDLE] as const;
    zone.winds.ladder(l.id, { foot: at(l.y0), head: at(l.y1), out: [-dx, -dz], width: .8 });
  }
  zone.mount('horse', { where: ['land'] });
  zone.loss('people, riders, beasts, enemies and quest things the game puts in the zone');
  zone.loss('the eye that adapts, sun shafts, vignette, grain and screen shading in creases');
  zone.loss('dust in the air and the steam at the cylinders; lamps that flicker, and the light the train and the lifts carry with them');
  zone.spawn([-22, room.terrain.heightAt(228, 36) - MIDDLE + .1, -214], Math.PI);
  if (zone.travel) {
    const list = bridges((x, z) => room.terrain.heightAt(x, z)), hide = surface(mover, { cloud: T.cloud, air: T.air } as any);
    const horse = (name: string, coat: string, x: number, y: number, z: number, facing: number): void => { const craft = new Group(), body = new Mesh(steed(coat), moving); body.name = 'horse'; craft.add(body); zone.ride(`horse ${name}`, { kind: 'animal', at: [x - MIDDLE, y - MIDDLE, z - MIDDLE], facing, cruise: 25, boost: 40, craft }); };
    const coats = { north: 'horse_palomino', east: 'horse_wild', south: 'horse_grey', west: 'horse_black' };
    for (const b of list) {
      const { way, from: [x, z], along: [ax, az], long } = b, n = Math.ceil(long / 8), points = way.land.map(([px, pz]): [number, number, number] => [px, ROAD_Y, pz]);
      for (let k = 0; k <= n; k++) { const s = long * k / n; points.push([x + ax * s, ROAD_Y + arch(b, s), z + az * s]); }
      points.push([HUB[0], ROAD_Y + .09, HUB[1]]);
      zone.route(way.name, { from: way.gate, to: 'middle', width: HALF_WAY * 2 - 1, points: points.map(([px, py, pz]) => [px - MIDDLE, py - MIDDLE, pz - MIDDLE] as const) });
      // One 27 m in from each gate, 3 m to the right of the road's middle and looking along it.
      let left = 27, k = 1; const L = way.land, gap = (i: number): number => Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); while (left > gap(k)) left -= gap(k++);
      const dx = (L[k][0] - L[k - 1][0]) / gap(k), dz = (L[k][1] - L[k - 1][1]) / gap(k); horse(way.gate, coats[way.gate], L[k - 1][0] + dx * left - dz * 3, ROAD_Y, L[k - 1][1] + dz * left + dx * 3, Math.atan2(-dx, -dz));
    }
    horse('middle', 'horse_bay', HUB[0] + 4.6, ROAD_Y + .09, HUB[1] - 4.6, 2.36);
  }
  if (process.env.BRASSCAP_TELL) { console.table(report); const sum = Object.values(report).reduce((s, r) => [s[0] + r.stored, s[1] + r.placed], [0, 0]); console.log('stored', sum[0], 'placed', sum[1]); }
});

/** What the room's physics stood on besides the rock, as one hidden shape. (The rock is solid as it is drawn.) */
function solids(zone: Zone, from: readonly { group: number; verts: readonly number[]; index: readonly number[] }[]): void {
  const put = (name: string, surfaceName: string, v: Float32Array, i: ArrayLike<number>): void => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(v, 3)); g.setIndex(new BufferAttribute(Uint32Array.from(i), 1)); g.computeVertexNormals();
    const mesh = solid(new Mesh(g), { surface: surfaceName }); mesh.name = `solid ${name}`; mesh.visible = false; zone.add(mesh);
  };
  // (what only the camera keeps out of, and unseen rails, stay behind)
  const v: number[] = [], i: number[] = [];
  for (const s of from) {
    const member = s.group >>> 16; if (member !== 1 && member !== 2) continue;
    if (s.verts[0] < 0 || s.verts[0] > 500 || s.verts[2] < 0 || s.verts[2] > 500) continue;
    const at = v.length / 3; for (const q of s.verts) v.push(q - MIDDLE); for (const q of s.index) i.push(at + q);
  }
  put('things', 'wood', Float32Array.from(v), i);
}
