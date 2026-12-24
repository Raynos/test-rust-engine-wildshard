// Sky Reach: floating islands over a cloud sea, at the end of a golden afternoon.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Quaternion, type Object3D } from 'three';
import { defineZone, solid, surface, tone, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import motionsFull from './src/motion.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { buildRoom } from './src/build-room.ts';
import { convert, lamps } from './src/convert.ts';
import { settleArt } from './src/room/world/artDistance.ts';
import { placeStamps } from './src/stamps.ts';
import { G, type Physics } from './src/cuts/solids.ts';
import type { Zone as RoomZone } from './src/room/world/zone.ts';
import { applyMotions, type Motions } from './src/motion.ts';
import { endAtBorder, layDownSills } from './src/edge.ts';
import * as air from './shaders/air.ts';
import { mistFloor, mistWalls } from './src/mist.ts';
import { gatherMoving, gatherSmall } from './src/leave.ts';
import { coarser, land } from './src/slim.ts';
import { boats } from './src/sky-roads.ts';
import { line, ROADS, travel, WIDTH } from './src/travel.ts';
import { winds } from './src/winds.ts';
import { ROAD, roomGrade } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';

const SUN = [1, .25, -.185] as const;
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (r: number, g: number, b: number): Color => new Color(r, g, b).multiplyScalar(Math.PI);

export default defineZone({ slug: 'sky-reach', name: 'Sky Reach', seed: 4177, source: source.commit, ground: 0 }, (zone) => {
  travel.on = zone.travel;
  const motions = zone.travel ? JSON.parse(readFileSync(new URL('src/motion.travel.json', import.meta.url), 'utf8')) as typeof motionsFull : motionsFull;
  const room = buildRoom(Number(process.env.SKY_REACH_GRASS ?? 1)), world = new Group();
  // Movers first: they are found by their place in the room's own scene.
  applyMotions(room.scene, motions as unknown as Motions, (name, object, loop) => zone.mover(name, moves(object), {
    seconds: loop.seconds, keys: loop.keys.map(([at, x, y, z, ...q]) => ({ at, position: [x, y, z] as const, rotation: new Quaternion(...q).normalize() })), ...(loop.spin ? { spin: loop.spin } : {}),
  }));
  settleArt(); placeStamps();
  world.name = 'world';
  world.position.y = -ROAD;      // the room's roads run at y 250; the engine's run at 0
  world.add(...room.scene.children);
  zone.add(world);
  if (zone.travel) roads(zone, room.zone);
  const report = convert(zone.scene, zone);
  if (zone.travel) { const ended = endAtBorder(world); layDownSills(world); const small = gatherSmall(world), moving = gatherMoving(world); if (process.env.SKY_REACH_TELL) console.log('cut at the border', ended, 'small things that leave', small, 'and on what moves', moving); }
  // A trial, off in every version for a world: seen from outside, the walls of mist have straight edges against the clouds. Until a shape can keep
  // its shader at every distance, and so show only what it should from there, they stay out. SKY_REACH_MIST=walls or outside shows them.
  if (zone.travel && process.env.SKY_REACH_MIST) {
    const outside = process.env.SKY_REACH_MIST === 'outside', mist = surface(air.mist, { outside: outside ? 1 : 0 }, outside ? { alpha: 'mask', cutoff: .5 } : {});
    zone.add(mistWalls(mist)); if (outside) zone.add(mistFloor(mist));
  }
  solids(room.solids, world);
  winds(zone.winds, room);
  report.lamps = lamps((room.zone as any).lamps?.all ?? [], world);

  zone.sun({ towards: SUN, colour: light(3.23, 2.04, .99) });
  zone.sky({ zenith: '#5a7fc8', horizon: '#f0b48c', ground: '#c08a9c', shader: surface(sky) });
  zone.ambient(light(.244, .263, .456), light(.296, .161, .239));
  zone.grade((light) => tone.srgb(tone.aces(roomGrade(light))));
  // The room's own air, fitted. Travel has 0.6 of it, so the far gate shows from the near one.
  const thick = zone.travel ? 1 : 1 / .6;
  zone.fog({ colour: new Color(.476, .335, .53), density: .000145 * thick, low: { density: .000842 * thick, height: 325 }, most: .913 });
  zone.halo('#ffb070');
  zone.spawn([-227, 1, 0], -Math.PI / 2);
  for (const [why, n] of report.dropped) zone.loss(`${n} meshes left out: ${why}`);
  for (const l of motions.losses) zone.loss(l);
  if (process.env.SKY_REACH_TELL) console.log(report);
});

/** Marks what moves, so that nothing is taken out of it later. */
const moves = <T extends Object3D>(o: T): T => { o.userData.moves = true; return o; };

/** The travel version's two roads and five free boats. */
function roads(zone: Zone, built: RoomZone): void {
  const craft = new Group(); craft.name = 'boats'; zone.add(craft);
  for (const r of ROADS) zone.route(r.name, { from: r.from, to: r.to, width: WIDTH - .4, points: line(r).map((p) => [p.x, p.y - ROAD, p.z] as const) });
  for (const { berth: b, craft: boat } of boats(built)) { craft.add(boat); zone.ride(b.name, { kind: 'flyer', at: [b.x, b.y - ROAD, b.z], facing: b.facing, cruise: 25, boost: 40, craft: boat }); }
}

/** What the room's own physics stood on, as hidden shapes: one for each surface, and one for each deck that moves. */
function solids(from: Physics, world: Object3D): void {
  const groups = new Map<string, { surface: string; on: Object3D; verts: number[]; index: number[] }>();
  for (const s of from.solids) {
    if (s.gone || s.group === G.GLOW) continue;     // the bridges of light are only solid once a quest lights them
    const key = `${s.surface} ${s.mover ?? ''}`; let g = groups.get(key);
    if (!g) groups.set(key, (g = { surface: s.surface, on: s.mover ? from.platforms.get(s.mover)!.object : world, verts: [], index: [] }));
    const lawn = s.kind === 'mesh' && s.surface === 'grass', { verts, index } = s.kind !== 'mesh' ? s : lawn && travel.on ? { verts: s.verts, index: land(s.verts, s.index, .1, .9) } : coarser(s.verts, s.index, lawn ? .1 : .02);
    const base = g.verts.length / 3; for (const v of verts) g.verts.push(v); for (const i of index) g.index.push(base + i);
  }
  for (const [key, g] of groups) {
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(Float32Array.from(g.verts), 3)); geometry.setIndex(g.index); geometry.computeVertexNormals();
    const mesh = solid(new Mesh(geometry), { surface: g.surface }); mesh.name = `solid ${key.trim()}`; mesh.visible = false; g.on.add(mesh);
  }
}
