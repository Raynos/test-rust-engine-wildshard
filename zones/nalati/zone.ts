// Nalati: a river meadow under snow ranges, on a clear day at the hour that shaders/common.ts names.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from 'three';
import { defineZone, solid, surface, type Space, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { bars, turnSplits } from './src/gravel.ts';
import { horse } from './src/horse.ts';
import { roomGrade } from './src/grade.ts';
import { AIR, DAY } from './shaders/common.ts';
import { ground } from './shaders/land.ts';
import { sky } from './shaders/sky.ts';
import { paint } from './shaders/things.ts';

/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]).multiplyScalar(Math.PI);
const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'nalati', name: 'Nalati', seed: 2026, source: source.commit, ground: 0 }, async (zone) => {
  const [{ buildRoom }, { sameHour, clock }, { convert }, { meadow, country }, { WATER_Y }] = await Promise.all([import('./src/build-room.ts'), import('./src/hour.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/room/world/layout.ts')]);
  const room = await buildRoom(), maps = meadow(), T = maps.textures, world = new Group();
  world.name = 'world';
  sameHour();
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.up), light(DAY.down));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: surface(sky, { clouds: T.clouds, ...country() }) });
  // The room's air gathers slowly near the eye and thins with height: this is the same amount, split the engine's way.
  zone.fog({ colour: plain(AIR), density: .00078, low: { density: .00051, height: 80 }, most: .96, beyond: 1 });
  zone.exposure(DAY.exposure);
  zone.halo(plain(DAY.fogSun));
  zone.grade((c) => roomGrade(c));
  // As the room has it: a plain light of sky and ground that nothing dims, shadows that the sun throws live, and the dark corners of its
  // last step, fitted to its own formula.
  zone.view([30, 24, 120], 0.359, -0.039); zone.music(120);
  zone.cliffs({ rock: 'rock', colour: [.75, .5, .15, 1], wall: { near: 'cliffs', far: 'far cliffs', kinds: 2, ribs: .8, strata: true }, tuft: 'ledge grass', flank: true });
  zone.underfoot('ground');
  zone.steepest(54.4); // as in the original, 0.95 rad: actors/player.ts
  zone.hero('rider'); zone.look({ shade: 'undimmed', sunShadows: true, frame: { dark: .354, from: .2 } });
  const height = (x: number, z: number): number => room.world.zone.heightAt(x, z);
  const wears = { level: WATER_Y, meadow: T.meadow, cover: T.cover, lines: T.lines, soil: T.soil, relief: T.relief, stones: T.stones, noise: T.noise, clouds: T.clouds };
  const land = zone.ground(height, { step: 2, surface: 'grass', name: 'valley', material: surface(ground, wears) });
  turnSplits(land.geometry);
  // The way into the barrow goes through the land behind its door: four squares are left out there, under the porch.
  { const g = land.geometry, p = g.getAttribute('position'), all = g.index!.array, kept: number[] = []; for (let t = 0; t < all.length; t += 3) { const x = (p.getX(all[t]) + p.getX(all[t + 1]) + p.getX(all[t + 2])) / 3, z = (p.getZ(all[t]) + p.getZ(all[t + 1]) + p.getZ(all[t + 2])) / 3; if (!(Math.abs(x - 112) < 2 && z > 58 && z < 62)) kept.push(all[t], all[t + 1], all[t + 2]); } if (all.length - kept.length !== 24) throw new Error(`nalati: ${(all.length - kept.length) / 3} triangles left out of the land at the barrow, not 8`); g.setIndex(kept); }
  // The bars wear the very same, in low graphics too: there one sees their stones only by it.
  { const shore = new Mesh(bars(land.geometry, maps.gravel, (x, z) => room.world.zone.waterDepthAt(x, z)), surface(ground, wears, { painted: false })); shore.name = 'river bars'; zone.add(solid(shore, { surface: 'grass' })); }
  zone.add(world);
  const report = await convert(room, zone, maps, world);
  const cave = (s: { group: number }): boolean => s.group === 16, barrow = zone.spaces.find((s) => s.name === 'barrow')!;
  (room.barrow as any).goldHandle.setEnabled(false);   // the door itself is solid, and moves
  solids(zone, room.physics.solids.filter((s) => !cave(s))); solids(barrow, room.physics.solids.filter(cave));
  zone.mount('horse', { where: ['land'] });
  zone.loss('people, horse herds, beasts, archery targets, the grates in the barrow and other things the game puts in the valley');
  zone.loss(`night and weather: it is always ${clock()} on a clear ${DAY.words}, so torches, lanterns and hearths outside are unlit`);
  zone.loss('glow round bright things, light shafts, contact shadows and grain');
  zone.loss('far woods and hills beyond the square as solid land: they are painted in the sky');
  zone.loss('the land mirrored in the river (the lake has its bank as a picture), grass pressed down by feet, drops thrown by the waterfall, sparks');
  zone.loss('on granite the finest relief of its grain');
  zone.mustHave('hides');   // far cards and walls stand inside the full ones: see the cook sheet, `cook shown`
  zone.spawn([1.5, height(1.5, 238) + .1, 238], 0);
  // Second place to start: the foot of the barrow's stair. In the room too, opening its door puts you here.
  zone.spawn([112, -5.9, 49], 0);
  // Horses, for whoever wants one: beside the roads near each border, at the crossroads, at the camp's corral and at the herd's
  // yard. Each its own coat. [name, x, z, facing, coat, points]
  const spots = [['south', 4.5, 223, 0, '#7a4526', '#15100d'], ['north', -4.5, -223, Math.PI, '#9c8468', '#2a2018'], ['east', 223, 4.5, Math.PI / 2, '#1c1a1b', '#0a0909'], ['west', -223, -4.5, -Math.PI / 2, '#d8d6d0', '#8a8886'], ['middle', 12.5, 11, .6, '#9a5a2c', '#8a5028'], ['corral', 58, 101, 2.2, '#5a3a24', '#120d0a'], ['herd', 144, -143, 2.4, '#b89a72', '#3a2c1e']] as const;
  const hide = surface(paint, { noise: T.noise, clouds: T.clouds, brush: .04, sheen: .3, wrap: .2 });
  for (const [name, x, z, facing, coat, points] of spots) { const craft = new Group(), body = new Mesh(horse(coat, points), hide); body.name = 'horse'; craft.add(body); zone.ride(`horse ${name}`, { kind: 'animal', at: [x, room.world.ground(x, z), z], facing, craft }); }
  // The two crags that the room climbs are round: three flat strips beside each other. The snow crag is as wide on top as
  // at its foot. The eagle's is a pile of blocks that gets narrower, so its strips lean, and stand where no block juts out
  // too far to climb round. [angle from where the climb begins, metres from the middle at the foot, and at the head, width,
  // metres aside]. The first one keeps off the block at its left, which reached 6 cm into whoever climbed along there. The
  // foot's height is the ground's before it is moved aside: 9 cm lower, 4 of 306 people touch that block again.
  const { EYRIE, SNOW_CRAG, climbRoutes } = await import('./src/room/game/data/climbs.ts');
  for (const r of climbRoutes(height)) {
    const crag = { eyrie: EYRIE, snow: SNOW_CRAG }[r.id];
    if (!crag) continue;   // the wall behind the waterfall leans back too unevenly
    const begins = Math.atan2(r.foot.x - crag.x, r.foot.z - crag.z);
    const strips = r.id === 'eyrie' ? [[-1.17, 3.2, 1.4, .9, .155], [-.77, 3.2, 1.4, 1.2, 0], [.36, 3.2, 1.4, 1.2, 0]] as const : [-.36, 0, .36].map((turn) => [turn, crag.r, crag.r, 1.2, 0] as const);
    for (const [k, [turn, low, high, width, aside]] of strips.entries()) {
      const out = [Math.sin(begins + turn), Math.cos(begins + turn)] as const, at = (far: number, by: number) => [crag.x + out[0] * far + out[1] * by, crag.z + out[1] * far - out[0] * by] as const, [x, z] = at(low, aside), [hx, hz] = at(high, aside), [gx, gz] = at(low + .4, 0);
      zone.winds.wall(`${r.id} ${k + 1}`, { foot: [x, height(gx, gz), z], head: [hx, r.top.y, hz], out, width });
    }
  }
  if (process.env.NALATI_TELL) console.table(report);
});

/** What the room's physics stood on besides the land, as hidden shapes, one for each surface. Its unseen edge walls stay behind. */
function solids(zone: Space, from: readonly { group: number; user?: unknown; verts: Float32Array; index: Uint32Array; on: boolean }[]): void {
  const EDGE = 128, TRUNK = 64, kinds = new Map<string, { v: number[]; i: number[] }>();
  for (const s of from) {
    if (!s.on || s.group === EDGE || Math.max(Math.abs(s.verts[0]), Math.abs(s.verts[2])) > 250) continue;
    const name = s.group === TRUNK ? 'wood' : s.user ? 'stone' : 'wood', k = kinds.get(name) ?? { v: [], i: [] }; kinds.set(name, k);
    const base = k.v.length / 3; for (const v of s.verts) k.v.push(v); for (const i of s.index) k.i.push(base + i);
  }
  for (const [name, { v, i }] of kinds) {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(v), 3)); g.setIndex(i); g.computeVertexNormals();
    const mesh = solid(new Mesh(g), { surface: name }); mesh.name = `solid ${name}`; mesh.visible = false; zone.add(mesh);
  }
}
