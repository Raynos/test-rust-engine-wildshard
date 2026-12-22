// Brasscap: a boom town, its mines and a river canyon in red mesas, at the end of a long sunset.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from 'three';
import { defineZone, solid, surface, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { convert, pictures } from './src/convert.ts';
import { roomGrade } from './src/grade.ts';
import { HAZE, MIDDLE, SKY } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';

const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => plain(c).multiplyScalar(Math.PI);

export default defineZone({ slug: 'brasscap', name: 'Brasscap', seed: 1881, source: source.commit, ground: 0 }, async (zone) => {
  const room = await buildRoom(), T = pictures(), world = new Group();
  world.name = 'world';
  zone.sun({ towards: SKY.towards, colour: light(SKY.sun) });
  zone.ambient(light([.62, .41, .54]), light(SKY.ground));
  zone.sky({ zenith: plain(SKY.zenith), horizon: plain(SKY.horizon), ground: plain(SKY.fog), shader: surface(sky, { cloud: T.cloud }) });
  zone.fog({ colour: plain(SKY.fog), density: HAZE.density, low: { density: HAZE.low, height: HAZE.height }, most: HAZE.most });
  zone.exposure(SKY.exposure);
  zone.halo(plain(SKY.horizon));
  zone.grade((c) => roomGrade(c));
  zone.add(world);
  const { report, edge } = convert(room, world, T);
  for (const m of edge) solid(m, { surface: 'stone' });
  solids(zone, room.terrain.chunks, room.physics.solids);
  zone.loss('people, riders, beasts, enemies and quest things the game puts in the zone');
  zone.loss('the eye that adapts, sun shafts, vignette, grain and screen shading in creases');
  zone.loss('flames, smoke and dust; lamps that flicker');
  zone.spawn([-22, room.terrain.heightAt(228, 36) - MIDDLE + .1, -214], Math.PI);
  if (process.env.BRASSCAP_TELL) { console.table(report); const sum = Object.values(report).reduce((s, r) => [s[0] + r.stored, s[1] + r.placed], [0, 0]); console.log('stored', sum[0], 'placed', sum[1]); }
});

/** The rock, and what the room's physics stood on besides it, as hidden shapes. */
function solids(zone: Zone, rock: readonly { positions: Float32Array; indices: Uint16Array }[], from: readonly { group: number; verts: readonly number[]; index: readonly number[] }[]): void {
  const put = (name: string, surfaceName: string, v: Float32Array, i: ArrayLike<number>): void => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(v, 3)); g.setIndex(new BufferAttribute(Uint32Array.from(i), 1)); g.computeVertexNormals();
    const mesh = solid(new Mesh(g), { surface: surfaceName }); mesh.name = `solid ${name}`; mesh.visible = false; zone.add(mesh);
  };
  const within = (v: Float32Array, i: number): boolean => Math.abs(v[i * 3]) <= MIDDLE && Math.abs(v[i * 3 + 2]) <= MIDDLE;
  for (const c of rock) {
    const v = c.positions.map((q) => q - MIDDLE), keep: number[] = [];
    for (let t = 0; t < c.indices.length; t += 3) if (within(v, c.indices[t]) && within(v, c.indices[t + 1]) && within(v, c.indices[t + 2])) keep.push(c.indices[t], c.indices[t + 1], c.indices[t + 2]);
    if (keep.length) put('rock', 'stone', v, keep);
  }
  // (what only the camera keeps out of, and unseen rails, stay behind)
  const v: number[] = [], i: number[] = [];
  for (const s of from) {
    const member = s.group >>> 16; if (member !== 1 && member !== 2) continue;
    if (s.verts[0] < 0 || s.verts[0] > 500 || s.verts[2] < 0 || s.verts[2] > 500) continue;
    const at = v.length / 3; for (const q of s.verts) v.push(q - MIDDLE); for (const q of s.index) i.push(at + q);
  }
  put('things', 'wood', Float32Array.from(v), i);
}
