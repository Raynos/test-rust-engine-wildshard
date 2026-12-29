// Brasscap: a boom town, its mines and a river canyon in red mesas, at the end of a long sunset.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from 'three';
import { defineZone, solid, surface, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { beyond } from './src/beyond.ts';
import { convert, pictures } from './src/convert.ts';
import { fires } from './src/fires.ts';
import { LADDERS } from './src/room/world/houses.ts';
import { roomGrade } from './src/grade.ts';
import { movers } from './src/movers.ts';
import { HAZE, MIDDLE, SKY } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';
import { mover } from './shaders/things.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

export default defineZone({ slug: 'brasscap', name: 'Brasscap', seed: 1881, source: source.commit, ground: 0, budget: { groups: 11, steps: 1560, why: "its rock and ground wear the room's own shader code, one group for each of nine kinds" },
  open: [{ side: 'south', from: 166, to: 168, why: 'the rim of the cliff, 155 m up, dips by 19 cm there: land and edge share their points, and only the sky is behind' }] }, async (zone) => {
  const room = await buildRoom(), T = pictures(), world = new Group();
  world.name = 'world';
  zone.sun({ towards: SKY.towards, colour: light(SKY.sun) });
  zone.ambient(light([.62, .41, .54]), light(SKY.ground));
  const { picture, wall, tall } = beyond(zone, T);
  zone.sky({ zenith: plain(SKY.zenith), horizon: plain(SKY.horizon), ground: plain(SKY.fog), shader: surface(sky, { cloud: T.cloud, beyond: picture, wall, tall }) });
  // Dusty mauve away from the sun and warm towards it: fitted to the room's own haze within the country, to 0.03.
  zone.fog({ colour: plain([.48, .29, .31]), sun: { colour: plain([.66, .38, .29]), power: 2 }, density: HAZE.density, low: { density: HAZE.low, height: HAZE.height }, most: HAZE.most, beyond: 1 });
  zone.exposure(SKY.exposure);
  zone.glow(.22);
  zone.loose(/^world\/ms_tincrate$/, { shape: 'box', kg: 30 });
  zone.halo(plain(SKY.horizon));
  zone.grade((c) => roomGrade(c));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-21, 3.4, -196], 3.088, 0.011); zone.music(101.052625);
  // As the zone's own cut edge has it (src/convert.ts): no lamp's light, open sky, and the sun wherever it reaches.
  zone.cliffs({ rock: 'wall', colour: [0, 0, 0, 1], extra: { aTone: [.5], aWest: [0], aSky: [.62], aShade: [0] } });
  zone.underfoot('flat', 'soils', 'slope', 'slabs', 'corral', 'street', 'channel', 'under'); // all of shaders/land.ts that one stands on; its 'wall' stands upright
  zone.hero('drifter'); zone.look({ sunShadows: true, shadowsFrom: 250 }); zone.tryLook({ frame: { dark: .18, from: 0 } });
  zone.add(world);
  const { report, rock } = convert(room, world, T);
  for (const m of rock) solid(m, { surface: 'stone' });
  solids(zone, room.physics.solids);
  const moving = surface(mover, { cloud: T.cloud, air: T.air, thrown: T.thrown } as any);
  movers(zone, moving, (x, z) => room.terrain.heightAt(x, z));
  fires(zone, room.world.dresser.fires);
  for (const l of LADDERS) {
    const [dx, dz] = [Math.sin(l.yaw), Math.cos(l.yaw)], at = (y: number) => [l.x + dx * .36 - MIDDLE, y - MIDDLE, l.z + dz * .36 - MIDDLE] as const;
    zone.winds.ladder(l.id, { foot: at(l.y0), head: at(l.y1), out: [-dx, -dz], width: .8 });
  }
  zone.mount('horse', { where: ['land'] });
  zone.loss('people, riders, beasts and enemies the game puts in the zone, and what a quest or a contest brings while it runs');
  zone.loss('the eye that adapts, sun shafts, vignette, grain and screen shading in creases');
  zone.loss('dust in the air and the steam at the cylinders; lamps that flicker, and the light the train and the lifts carry with them');
  zone.spawn([-22, room.terrain.heightAt(228, 36) - MIDDLE + .1, -214], Math.PI);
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
