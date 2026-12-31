// Sky Reach: floating islands over a cloud sea, at the end of a golden afternoon.
import { BufferAttribute, BufferGeometry, Color, Group, LatheGeometry, Mesh, Quaternion, Vector2, Vector3, type Object3D } from 'three';
import { defineZone, solid, surface, tone, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import motions from './src/motion.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { convert } from './src/convert.ts';
import { lamps } from './src/lamps.ts';
import { G, type Physics } from './src/cuts/solids.ts';
import type { TrunkCollider } from './src/room/world/flora.ts';
import type { Zone as RoomZone } from './src/room/world/zone.ts';
import { applyMotions, type Loop, type Motions } from './src/motion.ts';
import { cutAcross, endBehindWalls } from './src/edge.ts';
import { shutBelow } from './src/shut.ts';
import * as air from './shaders/air.ts';
import { mistFloor, mistWalls } from './src/mist.ts';
import { lightenMovers } from './src/aboard.ts';
import { gatherMoving, gatherSmall } from './src/leave.ts';
import { pairUp } from './src/pairs.ts';
import { keepPosts } from './src/posts.ts';
import { lookFromAfar, partByDistance } from './src/tiers.ts';
import { coarser, ground } from './src/slim.ts';
import { boats } from './src/boats.ts';
import { southLip } from './src/lip.ts';
import { returnCage } from './src/cage.ts';
import { winds } from './src/winds.ts';
import { ROAD, roomGrade } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';

const SUN = [1, .25, -.185] as const;
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (r: number, g: number, b: number): Color => new Color(r, g, b).multiplyScalar(Math.PI);

export default defineZone({ slug: 'sky-reach', name: 'Sky Reach', seed: 4177, source: source.commit, ground: 0 }, (zone) => {
  const grass = Number(process.env.SKY_REACH_GRASS ?? 1), afar = lookFromAfar(buildRoom(grass)), room = buildRoom(grass), world = new Group(), loops = new Map<Object3D, Loop>();
  // Movers first: they are found by their place in the room's own scene.
  applyMotions(room.scene, motions as unknown as Motions, (name, object, loop) => { loops.set(object, loop); zone.mover(name, moves(object), {
    seconds: loop.seconds, keys: loop.keys.map(([at, x, y, z, ...q]) => ({ at, position: [x, y, z] as const, rotation: new Quaternion(...q).normalize() })), ...(loop.spin ? { spin: loop.spin } : {}),
  }); });
  returnCage(zone, room.scene, room.zone, moves, loops);
  const parted = partByDistance(room.scene, afar); if (process.env.SKY_REACH_TELL) console.log('the room\'s own distances, in triangles', parted);
  // Southgate's lip is drawn here and taken out of the finished pack again (tools outside this folder). Its solid never goes in: the ring lays its path, its cliff and its
  // tongue of land against the solid ground it finds at the gate, so with the lip in, they would be made for ground that no pack has.
  southLip(room.scene, room.world.islands);      // (not before: the lines above find things by their place in the room's scene)
  world.name = 'world';
  world.position.y = -ROAD;      // the room's roads run at y 250; the engine's run at 0
  world.add(...room.scene.children);
  zone.add(world);
  rides(zone, room.zone);
  const report = convert(zone.scene, zone);
  const ended = endBehindWalls(world), pairs = pairUp(world), posts = keepPosts(world), small = gatherSmall(world), moving = gatherMoving(world), aboard = lightenMovers(world, loops, ROAD); if (process.env.SKY_REACH_TELL) console.log('behind the walls of the passages', ended, 'pairs of a fine and a plain shape', pairs, 'posts kept from afar', posts, 'small things that leave', small, 'and on what moves', moving, 'the whale and the ship', aboard);
  // A trial, off: seen from outside, the walls of mist have straight edges against the clouds. Until a shape can keep
  // its shader at every distance, and so show only what it should from there, they stay out. SKY_REACH_MIST=walls or outside shows them.
  if (process.env.SKY_REACH_MIST) {
    const outside = process.env.SKY_REACH_MIST === 'outside', mist = surface(air.mist, { outside: outside ? 1 : 0 }, outside ? { alpha: 'mask', cutoff: .5 } : {});
    zone.add(mistWalls(mist)); if (outside) zone.add(mistFloor(mist));
  }
  solids(room.solids, world); pierRails(room.solids, world); shutBelow(world, ROAD);
  zone.mount('ship', { where: ['land', 'air'] });
  winds(zone.winds, room);
  caps(room.world.trunkColliders, world);
  report.lamps = lamps((room.zone as any).lamps.all, world, loops);

  zone.sun({ towards: SUN, colour: light(3.23, 2.04, .99) });
  zone.sky({ zenith: '#5a7fc8', horizon: '#f0b48c', ground: '#c08a9c', shader: surface(sky) });
  zone.ambient(light(.244, .263, .456), light(.296, .161, .239));
  zone.grade((light) => tone.srgb(tone.aces(roomGrade(light))));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([15.7, 1.6, 212.5], -0.927, 0); zone.music(91.4285625);
  zone.cliffs({ clouds: 'ground' });
  zone.underfoot('ground');
  zone.steepest(52); // as in the original: core/physics.ts
  zone.hero('windrider'); zone.tryLook({ frame: { dark: .118, from: .3 } });
  zone.look({ sunShadows: true, below: true, evenGlow: true });   // The sea of cloud under the islands is its own.
  // evenGlow: its ground hands over finished light. Without it Low mixed colour and strength apart where the floor picture ends, and a line far too bright ran round every lawn.
  // The room's own air, fitted.
  zone.fog({ colour: new Color(.476, .335, .53), density: .000242, low: { density: .0014, height: 325 }, most: .913, beyond: 1 });
  zone.halo('#ffb070');
  zone.spawn([-227, 1, 0], -Math.PI / 2);
  for (const [why, n] of report.dropped) zone.loss(`${n} meshes left out: ${why}`);
  for (const l of motions.losses) zone.loss(l);
  zone.loss(`${report.lamps.left} of ${report.lamps.left + report.lamps.given} lamps stay out: all they reach is finished light, which takes none (src/lamps.ts)`);
  if (process.env.SKY_REACH_TELL) console.log(report);
});

/** Marks what moves, so that nothing is taken out of it later. */
const moves = <T extends Object3D>(o: T): T => { o.userData.moves = true; return o; };

/** The free boats: src/boats.ts says where they wait. */
function rides(zone: Zone, built: RoomZone): void {
  const craft = new Group(); craft.name = 'boats'; zone.add(craft);
  for (const { berth: b, craft: boat } of boats(built)) { craft.add(boat); zone.ride(b.name, { kind: 'flyer', at: [b.x, b.y - ROAD, b.z], facing: b.facing, craft: boat }); }
}

/**
 * One lands on the caps of the giant mushrooms. They are drawn with the leaves' look, and the cook makes nothing solid of leaves, so each gets
 * the drawn dome once more as a hidden solid shape (`mushroom` in room/world/flora.ts).
 */
function caps(trunks: readonly TrunkCollider[], world: Object3D): void {
  const all = new Group(); all.name = 'caps'; world.add(all);
  for (const { x, y, z, cap } of trunks) {
    if (!cap) continue;
    const R = cap.r / .8, tall = cap.y + R * .12 - y, side = (d: number): number => d / (tall * .14) * .16, rows = [[.9, -.05], [1, 0], [.96, .1], [.72, .32], [.35, .48], [.001, .52]] as const;
    const dome = solid(new Mesh(new LatheGeometry(rows.map(([r, h]) => new Vector2(r * R, h * R)), 12)), { surface: 'wood', always: true });
    dome.position.set(cap.x, y + tall - R * .08, cap.z); dome.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), -side(cap.x - x)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), side(cap.z - z)));
    dome.name = 'solid cap'; dome.visible = false; all.add(dome);
  }
  if (!all.children.length) throw new Error('no caps of mushrooms found: what are they called now?');
}

/**
 * The landing piers have ropes for railings, and the room holds people there with a box along each side (`pier` in room/world/windfall/pier.ts).
 * The cook makes solid what is drawn, and ropes are too thin for that: people ran through them and fell. So these boxes stand here once more,
 * for whoever is on foot. Boats, gliders and the camera pass.
 */
function pierRails(from: Physics, world: Object3D): void {
  const verts: number[] = [], index: number[] = [];
  for (const s of from.solids) {
    if (s.gone || s.mover || s.box?.h[0] !== .08 || s.box.h[1] !== .6) continue;
    const base = verts.length / 3; verts.push(...s.verts); for (const i of s.index) index.push(base + i);
  }
  // Five piers with two sides each: the ferries' at Kitewick, Anchorhold and Eastgate, the fishers' wharf, and the dock in the Heights.
  if (verts.length !== 10 * 24) throw new Error(`${verts.length / 24} railings of piers found, not 10: how large are they now?`);
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(Float32Array.from(verts), 3)); geometry.setIndex(index); geometry.computeVertexNormals();
  const mesh = solid(new Mesh(geometry), { surface: 'wood', onFoot: true }); mesh.name = 'solid pier rails'; mesh.visible = false; world.add(mesh);
}

/** What the room's own physics stood on, as hidden shapes: one for each surface, and one for each deck that moves. */
function solids(from: Physics, world: Object3D): void {
  const groups = new Map<string, { surface: string; on: Object3D; verts: number[]; index: number[] }>();
  for (const s of from.solids) {
    // A bridge of light: the room lights it by a quest, and here it holds from the start. Nothing solid is drawn there, so it says so itself.
    if (s.gone) continue;
    const key = `${s.surface} ${s.mover ?? ''}`; let g = groups.get(key);
    if (!g) groups.set(key, (g = { surface: s.surface, on: s.mover ? from.platforms.get(s.mover)!.object : world, verts: [], index: [] }));
    const lawn = s.kind === 'mesh' && s.surface === 'grass', { verts, index } = s.kind !== 'mesh' ? s : lawn ? { verts: s.verts, index: ground(s.verts, s.index) } : coarser(s.verts, s.index, .02);
    // The barred bridges end behind the walls of the passages, what is solid of them as well. (the room's heights are 250 m over the zone's)
    const base = g.verts.length / 3, at = [...verts], over = s.mover ? null : cutAcross(at.map((v, i) => (i % 3 === 1 ? v - ROAD : v)), index, (a, b, t) => { for (let k = 0; k < 3; k++) at.push(at[a * 3 + k]! + (at[b * 3 + k]! - at[a * 3 + k]!) * t); });
    for (const v of at) g.verts.push(v); for (const i of over?.index ?? index) g.index.push(base + i);
    // The light's strip faces down. It is a sheet, so it gets a side for whoever comes from above.
    if (s.group === G.GLOW) for (let i = 0; i < index.length; i += 3) g.index.push(base + index[i], base + index[i + 2], base + index[i + 1]);
  }
  for (const [key, g] of groups) {
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(Float32Array.from(g.verts), 3)); geometry.setIndex(g.index); geometry.computeVertexNormals();
    // The bridges of light, and the ponds' floors for wading, 18 cm under the water: only light and water are drawn there.
    const mesh = solid(new Mesh(geometry), { surface: g.surface, always: g.surface === 'glow' || g.surface === 'water' }); mesh.name = `solid ${key.trim()}`; mesh.visible = false; g.on.add(mesh);
  }
}
