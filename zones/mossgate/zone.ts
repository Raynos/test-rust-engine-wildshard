// Mossgate: green hills round a turf-roofed village, on a clear morning.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, type Texture } from 'three';
import { defineZone, solid, surface } from '@engine2/sdk';
import { AIR, BROOK, DAY, HAZE, MOST, UP } from './shaders/common.ts';
import { ground } from './shaders/land.ts';
import { sky } from './shaders/sky.ts';
import source from './source.json' with { type: 'json' };
import { roomGrade } from './src/grade.ts';
import { HALF_ROAD, RING, WIDE, travel } from './src/travel.ts';
import { UPDRAFT_FOOT as FOOT, UPDRAFT_TOP as RIM } from './src/room/game/updraftride.ts';

/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]).multiplyScalar(Math.PI);
const colour = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'mossgate', name: 'Mossgate', seed: 2026, source: source.commit, ground: 0 }, async (zone) => {
  // The room lays its roads out while its modules load, so they load after the switch is set.
  travel.on = zone.travel;
  const [{ buildRoom }, { convert }, { landMaps }, { heavens }, { HOLE_A, HOLE_B }, { BOG_WATER_Y, MILLPOND_Y, P, POND_Y, TARN_Y }, { poolOf }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/heavens.ts'), import('./src/room/world/heights.ts'), import('./src/room/world/layout.ts'), import('./src/pools.ts')]);
  const room = buildRoom(), H = room.world.H, terrain = room.scene.getObjectByName('terrain')!.children[0] as Mesh, land = landMaps(H, (terrain.material as any).uniforms, room.world.maps.maskTex as Texture);
  // The room's gates stand at 250 m, the zone's at 0.
  const world = new Group(); world.name = 'world'; world.position.y = -UP;
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.sky), light(DAY.ground));
  zone.sky({ zenith: colour(DAY.zenith), horizon: colour(DAY.horizon), ground: colour(DAY.fog), shader: surface(sky, { heavens: heavens() }) });
  // The room thins its air by a third as the eye climbs to the ridge; here the air itself thins with height.
  zone.fog({ colour: colour(AIR), density: 0, low: { density: HAZE, height: 330 }, most: MOST });
  zone.exposure(1);
  zone.halo(colour(DAY.fogSun));
  zone.grade((c) => roomGrade(c));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-14, -8, 52], -1.004, -0.096); zone.music(115.2);
  zone.underfoot('ground');
  zone.hero('lamplighter'); zone.tryLook({ frame: { dark: .037, from: .3 } });
  const earth = surface(ground, land.textures as any);
  const top = zone.ground((x, z) => H.h(x, z) - UP, { step: 500 / 320, surface: 'grass', name: 'land', material: earth });
  // The land is open over the shafts and at the mouths of the stairs. Its grid and its diagonals are the room's.
  const m = H.n - 1, all = top.geometry.index!.array; top.geometry.setIndex([...all].filter((_v, i) => !(H.hole[Math.floor(i / 6)] & (i % 6 < 3 ? HOLE_A : HOLE_B)))); if (all.length !== m * m * 6) throw new Error('the land has another grid than the room');
  zone.add(world);
  const { report, boar, dress } = convert(room, zone, land, earth, world);
  solids();
  const { walkingHill } = await import('./src/walking-hill.ts'), hill = walkingHill((x, z) => Math.max(H.h(x, z), room.world.waterAt(x, z) - 1.2));
  for (const { name, mesh, poses } of hill.parts) zone.mover(`walking hill, ${name}`, dress(`walking hill ${name}`, mesh), { seconds: hill.lap, samples: hill.steps, pose: (t, o) => { const { p, q } = poses[Math.min(hill.steps, Math.round(t * hill.steps))]; o.position.set(p.x, p.y - UP, p.z); o.quaternion.copy(q); } });
  if (process.env.MOSSGATE_TELL) console.log(`the Walking Hill: ${hill.lap.toFixed(1)} s a round, ${hill.steps} poses, feet put right by ${hill.seam.toFixed(2)} m`);
  zone.mount('boar', { where: ['land'] });
  zone.loss('under the hills: fires that go in and out, the glowworms wheeling round the flame, and the water\'s glints');
  zone.loss('people, herds, beasts, chests, signs and rigs that the game puts in the land');
  zone.loss('night, rain and the sleeping grey land: it is always half past eight on a clear morning with every fire lit');
  zone.loss('the pen lines round things, glow round bright ones, and the dark frame of the picture');
  zone.loss('the hills and woods beyond the square as solid land: the far ones are painted in the sky');
  zone.loss('the banks and the village mirrored in the ponds');
  // Up from the Updraft Hall through the chimney in the rock, high over the quarry's pit and down onto its west rim.
  const rim = H.h(RIM.x, RIM.z) - UP;
  zone.winds.lift('updraft hall', { at: [FOOT.x, H.floorAt(FOOT.x, FOOT.z) - UP, FOOT.z], top: rim + 14, radius: 2.6, speed: 30, lands: [RIM.x, rim, RIM.z] });
  zone.winds.dark('updraft hall', { at: [FOOT.x, H.ceilAt(FOOT.x, FOOT.z) - UP - 3, FOOT.z], top: H.h(FOOT.x, FOOT.z) - UP + 3, radius: 6 });
  // Ponds, the millpond, the tarn and the bog. There are halls under them, so they end at their beds.
  // None over a shaft, and the brook as it is drawn.
  const still: number[] = [POND_Y, MILLPOND_Y, TARN_Y, BOG_WATER_Y], mill = poolOf((x, z) => H.h(x, z), P.millpond, 27, MILLPOND_Y), wet = (x: number, z: number): number => { const y = room.world.waterAt(x, z); return y === MILLPOND_Y && !mill(x, z) ? -Infinity : still.includes(y) || y > MILLPOND_Y - 1 ? y : Math.min(y, H.h(x, z) + BROOK); };
  zone.water.add({ high: (x, z) => (H.isHole(x, z) ? undefined : wet(x, z) - UP), bed: (x, z) => H.h(x, z) - UP });
  zone.spawn([3, H.h(3, 236) - UP + .1, 236], 0);
  if (zone.travel) {
    const y = (x: number, z: number): number => H.h(x, z) - UP, turn = RING.length - 1;
    /** Part of the ring, from one of its points to another: it starts in the east and goes round by the south. */
    const round = (from: number, to: number): (readonly [number, number])[] => { const out: (readonly [number, number])[] = [], step = Math.sign(to - from); for (let i = from; i !== to + step; i += step) out.push(RING[((i % turn) + turn) % turn]); return out; };
    const cut = (l: readonly (readonly [number, number])[]): (readonly [number, number])[] => l.map(([x, z]) => [Math.max(-250, Math.min(250, x)), Math.max(-250, Math.min(250, z))] as const);
    // A point every 2 m, so the line keeps to the land.
    const line = (l: (readonly [number, number])[]): (readonly [number, number, number])[] => l.flatMap(([x, z], i) => { if (!i) return [[x, y(x, z), z] as const]; const [ax, az] = l[i - 1], n = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 2)); return Array.from({ length: n }, (_, k) => { const t = (k + 1) / n, px = ax + (x - ax) * t, pz = az + (z - az) * t; return [px, y(px, pz), pz] as const; }); });
    const width = HALF_ROAD * 2 - 1, back = <T>(l: readonly T[]): T[] => [...l].reverse();
    zone.route('the north and south road', { from: 'north', to: 'south', width, points: line([...back(cut(WIDE.north)), ...round(turn * .75, turn * 1.25).slice(1, -1), ...cut(WIDE.south)]) });
    zone.route('the east and west road', { from: 'east', to: 'west', width, points: line([...back(cut(WIDE.east)), ...round(0, turn / 2).slice(1, -1), ...cut(WIDE.west)]) });
    // One at each gate, 26 m in and at the road's side, and one on the ring by the village's south gap.
    const spots = [['south', 3.5, 224, 0], ['north', -3.5, -224, Math.PI], ['east', 224, 3.5, Math.PI / 2], ['west', -224, -3.5, -Math.PI / 2], ['middle', -6, 41, .5]] as const;
    for (const [name, x, z, facing] of spots) { const craft = new Group(); craft.add(boar()); zone.ride(`boar ${name}`, { kind: 'animal', at: [x, y(x, z), z], facing, cruise: 25, boost: 40, craft }); }
  }
  if (process.env.MOSSGATE_TELL) console.table(report);

  /** What the room's people stand on and walk into, as hidden shapes: boxes, posts and slopes. */
  function solids(): void {
    const pos: number[] = [], index: number[] = [], m = new Matrix4(), turn = new Matrix4();
    const put = (g: BufferGeometry): void => { const base = pos.length / 3, p = g.attributes.position; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i) - UP, p.getZ(i)); for (const i of g.index!.array) index.push(base + i); };
    for (const c of room.world.colliders) {
      const [x, y, z] = c.type === 'ramp' ? [(c.ax + c.bx) / 2, (c.ay + c.by) / 2, (c.az + c.bz) / 2] : [c.x, c.y, c.z];
      if (Math.max(Math.abs(x), Math.abs(z)) > 250) continue;
      if (c.type === 'box') put(new BoxGeometry(c.hx * 2, c.hy * 2, c.hz * 2).applyMatrix4(m.makeTranslation(x, y, z).multiply(turn.makeRotationY(c.ry))));
      else if (c.type === 'cyl') put(new CylinderGeometry(c.r, c.r, c.hh * 2, 8).translate(x, y, z));
      else { const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az, run = Math.hypot(dx, dz) || .01, long = Math.hypot(run, dy); put(new BoxGeometry(c.hw * 2, c.thick, long).translate(0, -c.thick / 2, 0).applyMatrix4(m.makeTranslation(x, y, z).multiply(turn.makeRotationY(Math.atan2(dx, dz))).multiply(new Matrix4().makeRotationX(-Math.atan2(dy, run))))); }
    }
    for (const t of room.world.trunks) if (Math.max(Math.abs(t.x), Math.abs(t.z)) < 250) put(new CylinderGeometry(t.r, t.r, t.h, 6).translate(t.x, t.y + t.h / 2, t.z));
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(index); g.computeVertexNormals();
    const mesh = solid(new Mesh(g), { surface: 'stone' }); mesh.name = 'solid things'; mesh.visible = false; zone.add(mesh);
  }
});
