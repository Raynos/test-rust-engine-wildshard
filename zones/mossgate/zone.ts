// Mossgate: green hills round a turf-roofed village, on a clear morning.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, type Texture } from 'three';
import { defineZone, solid, surface, unseenWalls } from '@engine2/sdk';
import { AIR, BROOK, DAY, HAZE, MOST, UP } from './shaders/common.ts';
import { ground } from './shaders/land.ts';
import { sky } from './shaders/sky.ts';
import source from './source.json' with { type: 'json' };
import { roomGrade } from './src/grade.ts';
import { UPDRAFT_FOOT as FOOT, UPDRAFT_TOP as RIM } from './src/room/game/updraftride.ts';

/** The room's light has no 1/pi in it, so the same light in the pack is pi times larger. */
const light = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]).multiplyScalar(Math.PI);
const colour = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

/** Decks of the Canopy Walk where people walked over the rim, seen on release 56: a place on the floor, and how far round it. */
const DECKS = [[-175.7, 36, 42.2, 7.7], [-156.7, 45.5, 21.4, 4.2], [-138.2, 38.4, 30, 6.2], [-161.1, 29.1, 63.7, 7.6], [-136.6, 38.4, 22.5, 3.2], [-143.2, 28.6, 75, 2.5], [-114.1, 30.1, 37.1, 2.5], [-118.6, 30.1, 30.8, 5.5]] as const;

export default defineZone({ slug: 'mossgate', name: 'Mossgate', seed: 2026, source: source.commit, ground: 0 }, async (zone) => {
  const [{ buildRoom }, { convert }, { landMaps }, { heavens, ranges }, { HOLE_A, HOLE_B }, { BOG_WATER_Y, MILLPOND_Y, P, POND_Y, TARN_Y }, { poolOf }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/heavens.ts'), import('./src/room/world/heights.ts'), import('./src/room/world/layout.ts'), import('./src/pools.ts')]);
  const { sameHour } = await import('./src/hour.ts'), room = buildRoom(), H = room.world.H, terrain = room.scene.getObjectByName('terrain')!.children[0] as Mesh, land = landMaps(H, (terrain.material as any).uniforms, room.world.maps.maskTex as Texture);
  // The room's gates stand at 250 m, the zone's at 0.
  const world = new Group(); world.name = 'world'; world.position.y = -UP;
  zone.sun({ towards: DAY.towards, colour: light(DAY.sun) });
  zone.ambient(light(DAY.sky), light(DAY.ground));
  const { picture: far, wall, tall } = ranges(zone);
  zone.sky({ zenith: colour(DAY.zenith), horizon: colour(DAY.horizon), ground: colour(DAY.fog), shader: surface(sky, { heavens: heavens(), ranges: far, wall, tall }) });
  // The room thins its air by a third as the eye climbs to the ridge; here the air itself thins with height.
  zone.fog({ colour: colour(AIR), density: 0, low: { density: HAZE, height: 330 }, most: MOST, beyond: 1 });
  zone.exposure(1);
  zone.halo(colour(DAY.fogSun));
  zone.grade((c) => roomGrade(c));
  // As the room has it: shadows that the sun throws live, and the dark corners of its last step, fitted to its own formula.
  zone.view([-60, 22.32, 110], -0.838, -0.1932); zone.music(115.2);
  // The room has no pieces of wall: the land's own shader paints big jointed blocks wherever it is steep, by place and slope alone.
  zone.cliffs({ rock: 'ground' });
  zone.underfoot('ground');
  zone.steepest(56); // as in the original: game/physics.ts
  zone.hero('lamplighter'); zone.look({ sunShadows: true, frame: { dark: .037, from: .3 } });
  const earth = surface(ground, Object.fromEntries(ground.textures.map((t) => [t, land.textures[t as keyof typeof land.textures]])) as any, { far: { look: 'cliffs', turns: {} } });
  const top = zone.ground((x, z) => H.h(x, z) - UP, { step: 500 / 320, surface: 'grass', name: 'land', material: earth });
  // The land is open over the shafts and at the mouths of the stairs. Its grid and its diagonals are the room's.
  const m = H.n - 1, all = top.geometry.index!.array; top.geometry.setIndex([...all].filter((_v, i) => !(H.hole[Math.floor(i / 6)] & (i % 6 < 3 ? HOLE_A : HOLE_B)))); if (all.length !== m * m * 6) throw new Error('the land has another grid than the room');
  zone.add(world);
  sameHour();
  const { report, boar, dress } = convert(room, zone, land, earth, world);
  solids();
  // Two pitches of its roads are steeper than a walker here climbs: ground for the feet only, never drawn.
  const { geometry: footing, tell: lifted } = (await import('./src/footing.ts')).footing(H), sheet = solid(new Mesh(footing.translate(0, -UP, 0)), { surface: 'grass', always: true }); sheet.name = 'footing'; sheet.visible = false; zone.add(sheet);
  const { walkingHill } = await import('./src/walking-hill.ts'), hill = walkingHill((x, z) => Math.max(H.h(x, z), room.world.waterAt(x, z) - 1.2));
  for (const { name, mesh, poses } of hill.parts) zone.mover(`walking hill, ${name}`, dress(`walking hill ${name}`, mesh), { seconds: hill.lap, samples: hill.steps, pose: (t, o) => { const { p, q } = poses[Math.min(hill.steps, Math.round(t * hill.steps))]; o.position.set(p.x, p.y - UP, p.z); o.quaternion.copy(q); } });
  if (process.env.MOSSGATE_TELL) console.log(`the Walking Hill: ${hill.lap.toFixed(1)} s a round, ${hill.steps} poses, feet put right by ${hill.seam.toFixed(2)} m`);
  zone.mount('boar', { where: ['land'] });
  zone.loss('under the hills: fires that go in and out, the glowworms wheeling round the flame, and the water\'s glints');
  zone.loss('people, herds, beasts, chests, signs and rigs that the game puts in the land');
  zone.loss('night, rain and the sleeping grey land: it is always half past seven on a clear morning, the hour at which the room begins, with every fire lit');
  zone.loss('the pen lines round things and glow round bright ones');
  zone.loss('the hills and woods beyond the square as solid land: the far ones are painted in the sky');
  zone.loss('in the ponds: whoever stands on the bank, and clouds; the banks themselves are mirrored from a picture');
  // Up from the Updraft Hall through the chimney in the rock, high over the quarry's pit and down onto its west rim.
  const rim = H.h(RIM.x, RIM.z) - UP;
  zone.winds.lift('updraft hall', { at: [FOOT.x, H.floorAt(FOOT.x, FOOT.z) - UP, FOOT.z], top: rim + 14, radius: 2.6, speed: 30, lands: [RIM.x, rim, RIM.z] });
  zone.winds.dark('updraft hall', { at: [FOOT.x, H.ceilAt(FOOT.x, FOOT.z) - UP - 3, FOOT.z], top: H.h(FOOT.x, FOOT.z) - UP + 3, radius: 6 });
  // Ponds, the millpond, the tarn and the bog. There are halls under them, so they end at their beds.
  // None over a shaft, and the brook as it is drawn.
  const still: number[] = [POND_Y, MILLPOND_Y, TARN_Y, BOG_WATER_Y], mill = poolOf((x, z) => H.h(x, z), P.millpond, 27, MILLPOND_Y), wet = (x: number, z: number): number => { const y = room.world.waterAt(x, z); return y === MILLPOND_Y && !mill(x, z) ? -Infinity : still.includes(y) || y > MILLPOND_Y - 1 ? y : Math.min(y, H.h(x, z) + BROOK); };
  zone.water.add({ high: (x, z) => (H.isHole(x, z) ? undefined : wet(x, z) - UP), bed: (x, z) => H.h(x, z) - UP });
  zone.spawn([3, H.h(3, 236) - UP + .1, 236], 0);
  // Boars to ride: beside the road near each border, and one by the village's south gap. [name, x, z, facing]
  const spots = [['south', 4.5, 224, 0], ['north', -4.5, -224, Math.PI], ['east', 224, 4.5, Math.PI / 2], ['west', -224, -4.5, -Math.PI / 2], ['middle', -6, 41, .5]] as const;
  for (const [name, x, z, facing] of spots) { const craft = new Group(); craft.add(boar()); zone.ride(`boar ${name}`, { kind: 'animal', at: [x, H.h(x, z) - UP, z], facing, craft }); }
  if (process.env.MOSSGATE_TELL) { console.table(report); console.table(lifted); }

  /** What the room's people stand on and walk into, as hidden shapes: boxes, posts and slopes. */
  function solids(): void {
    const pos: number[] = [], index: number[] = [], m = new Matrix4(), turn = new Matrix4(), slopes: BufferGeometry[] = [];
    const put = (g: BufferGeometry): void => { const base = pos.length / 3, p = g.attributes.position; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i) - UP, p.getZ(i)); for (const i of g.index!.array) index.push(base + i); };
    for (const c of room.world.colliders) {
      const [x, y, z] = c.type === 'ramp' ? [(c.ax + c.bx) / 2, (c.ay + c.by) / 2, (c.az + c.bz) / 2] : [c.x, c.y, c.z];
      if (Math.max(Math.abs(x), Math.abs(z)) > 250) continue;
      if (c.type === 'box') put(new BoxGeometry(c.hx * 2, c.hy * 2, c.hz * 2).applyMatrix4(m.makeTranslation(x, y, z).multiply(turn.makeRotationY(c.ry))));
      else if (c.type === 'cyl') put(new CylinderGeometry(c.r, c.r, c.hh * 2, 8).translate(x, y, z));
      else {
        const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az, run = Math.hypot(dx, dz) || .01, long = Math.hypot(run, dy);
        const slab = new BoxGeometry(c.hw * 2, c.thick, long).translate(0, -c.thick / 2, 0).applyMatrix4(m.makeTranslation(x, y, z).multiply(turn.makeRotationY(Math.atan2(dx, dz))).multiply(new Matrix4().makeRotationX(-Math.atan2(dy, run))));
        put(slab); if (c.holds) slopes.push(slab.clone().translate(0, -UP, 0));
      }
    }
    for (const t of room.world.trunks) if (Math.max(Math.abs(t.x), Math.abs(t.z)) < 250) put(new CylinderGeometry(t.r, t.r, t.h, 6).translate(t.x, t.y + t.h / 2, t.z));
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(index); g.computeVertexNormals();
    const mesh = solid(new Mesh(g), { surface: 'stone' }); mesh.name = 'solid things'; mesh.visible = false; zone.add(mesh);
    // The cook makes solid what is drawn, and of a ladder those are only its rungs. Its slope holds whatever is drawn there.
    for (const slope of slopes) { const held = solid(new Mesh(slope), { surface: 'wood', always: true }); held.name = 'slope of a ladder'; held.visible = false; zone.add(held); }
    console.log(`mossgate: ${slopes.length} slope of a ladder holds people`);
    // Round the decks of the Canopy Walk the room has walls 1.1 m high that it doesn't draw. The cook makes solid what is drawn, so people walked over the rim there, 11 to 17 m down.
    const land = (x: number, z: number): number[] => (Math.max(Math.abs(x), Math.abs(z)) > 249 ? [] : [...(H.isHole(x, z) ? [] : [H.h(x, z)]), ...(H.caveContains(x, H.floorAt(x, z) + 1, z) ? [H.floorAt(x, z)] : [])].map((y) => y - UP));
    const walls = unseenWalls([{ points: pos, index }], { name: 'rims of the Canopy Walk', surface: 'wood', ground: land, only: DECKS.map(([x, y, z, radius]) => ({ at: [x, y, z], radius })) });
    zone.add(walls.mesh!); console.log(`mossgate: ${walls.metres.toFixed(0)} m of the room's unseen walls at ${walls.places.length} places`);
  }
});
