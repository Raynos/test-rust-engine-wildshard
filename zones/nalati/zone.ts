// Nalati: a river meadow under snow ranges, late on a clear afternoon.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Material } from 'three';
import { defineZone, keepShade, lightOn, solid, splitFlat, surface, thinLand, type Space, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { horse } from './src/horse.ts';
import { slim } from './src/slim.ts';
import { roomGrade } from './src/grade.ts';
import { HALF_ROAD, MAIN, travel } from './src/travel.ts';
import { AIR, DAY } from './shaders/common.ts';
import { ground } from './shaders/land.ts';
import { sky } from './shaders/sky.ts';
import { hide } from './shaders/things.ts';

/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]).multiplyScalar(Math.PI);
const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'nalati', name: 'Nalati', seed: 2026, source: source.commit, ground: 0 }, async (zone) => {
  // The room lays its roads out while its modules load, so they load after the switch is set.
  travel.on = zone.travel;
  const [{ buildRoom }, { convert }, { meadow, ranges }, { ROADS, WATER_Y }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/room/world/layout.ts')]);
  const room = await buildRoom(), maps = meadow(), T = maps.textures, world = new Group();
  world.name = 'world';
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.up), light(DAY.down));
  zone.sky({ zenith: plain(DAY.zenith), horizon: plain(DAY.horizon), ground: plain(DAY.fog), shader: surface(sky, { clouds: T.clouds, ranges: ranges() }) });
  // The room's air gathers slowly near the eye and thins with height: this is the same amount, split the engine's way. Travel sees a third further.
  zone.fog({ colour: plain(AIR), density: zone.travel ? .0005 : .00078, low: { density: zone.travel ? .0004 : .00051, height: 80 }, most: .96 });
  zone.exposure(DAY.exposure);
  zone.halo(plain(DAY.fogSun));
  zone.grade((c) => roomGrade(c));
  const height = (x: number, z: number): number => room.world.zone.heightAt(x, z);
  const land = zone.ground(height, { step: 2, surface: 'grass', name: 'valley', material: surface(ground, { level: WATER_Y, meadow: T.meadow, cover: T.cover, lines: T.lines, soil: T.soil, relief: T.relief, stones: T.stones, noise: T.noise, clouds: T.clouds }) });
  // The way into the barrow goes through the land behind its door: four squares are left out there, under the porch.
  { const g = land.geometry, p = g.getAttribute('position'), all = g.index!.array, kept: number[] = []; for (let t = 0; t < all.length; t += 3) { const x = (p.getX(all[t]) + p.getX(all[t + 1]) + p.getX(all[t + 2])) / 3, z = (p.getZ(all[t]) + p.getZ(all[t + 1]) + p.getZ(all[t + 2])) / 3; if (!(Math.abs(x - 112) < 2 && z > 58 && z < 62)) kept.push(all[t], all[t + 1], all[t + 2]); } if (all.length - kept.length !== 24) throw new Error(`nalati: ${(all.length - kept.length) / 3} triangles left out of the land at the barrow, not 8`); g.setIndex(kept); }
  zone.add(world);
  const report = await convert(room, zone, maps, world);
  const cave = (s: { group: number }): boolean => s.group === 16, barrow = zone.spaces.find((s) => s.name === 'barrow')!;
  (room.barrow as any).goldHandle.setEnabled(false);   // the door itself is solid, and moves
  solids(zone, room.physics.solids.filter((s) => !cave(s))); solids(barrow, room.physics.solids.filter(cave));
  zone.loss('people, horse herds, beasts, archery targets, the grates in the barrow and other things the game puts in the valley');
  zone.loss('night and weather: it is always five on a clear afternoon, so torches, lanterns and hearths outside are unlit');
  zone.loss('glow round bright things, light shafts, contact shadows, the dark frame and grain');
  zone.loss('far woods and hills beyond the square as solid land: they are painted in the sky');
  zone.loss('the land mirrored in the river and lake, grass pressed down by feet, drops thrown by the waterfall, sparks');
  zone.loss('on rocks the finest joints, grain and lichen, and the wet wall behind the waterfall');
  zone.spawn([1.5, height(1.5, 238) + .1, 238], 0);
  // Second place to start: the foot of the barrow's stair. In the room too, opening its door puts you here.
  zone.spawn([112, -5.9, 49], 0);
  if (zone.travel) {
    const top = (x: number, z: number): number => room.world.ground(x, z);
    for (const id of MAIN) {
      const r = ROADS.find((q) => q.id === id)!, line = r.pts.filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) <= 250), out = id === 'south' ? line : [...line].reverse();      // the south road is drawn from its gate, the others from the middle
      zone.route(r.name, { from: id, to: 'middle', width: HALF_ROAD * 2 - 1, points: out.map((p) => [p.x, top(p.x, p.z), p.z] as const) });
    }
    // One at each gate, 27 m in and looking along the road, and one by the cairn. Each its own coat.
    const spots = [['south', 3, 223, 0, '#7a4526', '#15100d'], ['north', -3, -223, Math.PI, '#9c8468', '#2a2018'], ['east', 223, 3, Math.PI / 2, '#1c1a1b', '#0a0909'], ['west', -223, -3, -Math.PI / 2, '#d8d6d0', '#8a8886'], ['middle', 12.5, 11, .6, '#9a5a2c', '#8a5028']] as const;
    const shape = slim(horse(), .005), dyed = (coat: string, points: string): Material => surface(hide, { noise: T.noise, clouds: T.clouds, brush: .04, sheen: .3, wrap: .2, coat: new Color(coat), points: new Color(points) });
    for (const [name, x, z, facing, coat, points] of spots) { const craft = new Group(), body = new Mesh(shape, dyed(coat, points)); body.name = 'horse'; craft.add(body); zone.ride(`horse ${name}`, { kind: 'animal', at: [x, top(x, z), z], facing, cruise: 25, boost: 40, craft }); }
  }
  // The two crags that the room climbs are round: three flat strips beside each other. The snow crag is as wide on top as
  // at its foot. The eagle's is a pile of blocks that gets narrower, so its strips lean, and stand where no block juts out
  // too far to climb round. [angle from where the climb begins, metres from the middle at the foot, and at the head]
  const { EYRIE, SNOW_CRAG, climbRoutes } = await import('./src/room/game/data/climbs.ts');
  for (const r of climbRoutes(height)) {
    const crag = { eyrie: EYRIE, snow: SNOW_CRAG }[r.id];
    if (!crag) continue;   // the wall behind the waterfall leans back too unevenly
    const begins = Math.atan2(r.foot.x - crag.x, r.foot.z - crag.z);
    const strips = r.id === 'eyrie' ? [[-1.17, 3.2, 1.4], [-.77, 3.2, 1.4], [.36, 3.2, 1.4]] as const : [-.36, 0, .36].map((turn) => [turn, crag.r, crag.r] as const);
    for (const [k, [turn, low, high]] of strips.entries()) {
      const out = [Math.sin(begins + turn), Math.cos(begins + turn)] as const, at = (far: number) => [crag.x + out[0] * far, crag.z + out[1] * far] as const, [x, z] = at(low), [hx, hz] = at(high);
      zone.winds.wall(`${r.id} ${k + 1}`, { foot: [x, height(x + out[0] * .4, z + out[1] * .4), z], head: [hx, r.top.y, hz], out, width: 1.2 });
    }
  }
  // Large triangles where the land is even, unless a shadow's edge lies there: its light is stored at its points.
  land.geometry = thinLand(land.geometry, { light: lightOn(zone, land, Math.round(Math.sqrt(land.geometry.getAttribute('position').count))) });
  for (const s of zone.spaces) splitFlat(s.scene);
  // A warrior with the edge of a shadow across it can't be a copy, which has one light for all of it.
  const shade = keepShade(zone, { only: (m) => !!m.userData.alone, carries: () => true, weldedAs: (m) => m.userData.alone });
  if (process.env.NALATI_TELL) { console.table(report); console.log(JSON.stringify(shade)); }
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
