// Sky Reach: floating islands over a cloud sea, at the end of a golden afternoon.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Quaternion, type Object3D } from 'three';
import { defineZone, solid, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import motions from './src/motion.json' with { type: 'json' };
import { buildRoom } from './src/build-room.ts';
import { convert, lamps } from './src/convert.ts';
import { G, type Physics } from './src/cuts/solids.ts';
import { applyMotions, type Motions } from './src/motion.ts';
import { ROAD } from './shaders/common.ts';
import { sky } from './shaders/sky.ts';

const SUN = [1, .25, -.185] as const;
/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (r: number, g: number, b: number): Color => new Color(r, g, b).multiplyScalar(Math.PI);

export default defineZone({ slug: 'sky-reach', name: 'Sky Reach', seed: 4177, source: source.commit, ground: 0 }, (zone) => {
  const room = buildRoom(Number(process.env.SKY_REACH_GRASS ?? 1)), world = new Group();
  // Movers first: they are found by their place in the room's own scene.
  applyMotions(room.scene, motions as unknown as Motions, (name, object, loop) => zone.mover(name, object, {
    seconds: loop.seconds, keys: loop.keys.map(([at, x, y, z, ...q]) => ({ at, position: [x, y, z] as const, rotation: new Quaternion(...q).normalize() })), ...(loop.spin ? { spin: loop.spin } : {}),
  }));
  world.name = 'world';
  world.position.y = -ROAD;      // the room's roads run at y 250; the engine's run at 0
  world.add(...room.scene.children);
  zone.add(world);
  const report = convert(world, zone);
  solids(room.solids, world);
  report.lamps = lamps((room.zone as any).lamps?.all ?? [], world);

  zone.sun({ towards: SUN, colour: light(3.23, 2.04, .99) });
  zone.sky({ zenith: '#5a7fc8', horizon: '#f0b48c', ground: '#c08a9c', shader: surface(sky) });
  zone.ambient(light(.244, .263, .456), light(.296, .161, .239));
  zone.fog({ colour: '#d9a08f', density: .0011, start: 40 });
  zone.halo('#ffb070');
  zone.spawn([-227, 1, 0], -Math.PI / 2);
  for (const [why, n] of report.dropped) zone.loss(`${n} meshes left out: ${why}`);
  for (const l of motions.losses) zone.loss(l);
  if (process.env.SKY_REACH_TELL) console.log(report);
});

/** What the room's own physics stood on, as hidden shapes: one for each surface, and one for each deck that moves. */
function solids(from: Physics, world: Object3D): void {
  const groups = new Map<string, { surface: string; on: Object3D; verts: number[]; index: number[] }>();
  for (const s of from.solids) {
    if (s.gone || s.group === G.GLOW) continue;     // the bridges of light are only solid once a quest lights them
    const key = `${s.surface} ${s.mover ?? ''}`; let g = groups.get(key);
    if (!g) groups.set(key, (g = { surface: s.surface, on: s.mover ? from.platforms.get(s.mover)!.object : world, verts: [], index: [] }));
    const base = g.verts.length / 3; for (const v of s.verts) g.verts.push(v); for (const i of s.index) g.index.push(base + i);
  }
  for (const [key, g] of groups) {
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(Float32Array.from(g.verts), 3)); geometry.setIndex(g.index); geometry.computeVertexNormals();
    const mesh = solid(new Mesh(geometry), { surface: g.surface }); mesh.name = `solid ${key.trim()}`; mesh.visible = false; g.on.add(mesh);
  }
}
