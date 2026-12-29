// Cratefall: a foundry town, its freight yards and its works, on a clear morning.
import { Color, Group, Mesh } from 'three';
import { defineZone, solid, unseenWalls, type RoomShape, type Space } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { roomGrade } from './src/grade.ts';
import { HAZE } from './shaders/common.ts';
import { grass } from './shaders/things.ts';

/** What the room lets somebody climb. */
type Climb = { id: string; kind: 'wall' | 'ladder'; x: number; z: number; nx: number; nz: number; half: number; y0: number; y1: number };
/** Where people got past the room's walls at a deep drop, 8 to 23 m, seen on release 56: a place on the floor, and how far round it. */
const DROPS = [[-76.2, 7.7, 114.4, 9.6], [-161.9, 24.1, -205, 8.4], [-6.5, 23.4, -66.6, 5.7], [-1.8, 22.8, -72.3, 2.7], [-11.2, 22.8, -72.3, 2.7], [12.5, 12.7, -0.3, 6]] as const;
const plain = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]);

export default defineZone({ slug: 'cratefall', name: 'Cratefall', seed: 5447, source: source.commit, ground: 0,
  budget: { steps: 1320, why: "the land's one shader also faces the south dock's flood bank with coursed stone; its steps for that are only taken there" } }, async (zone) => {
  const [{ buildRoom }, { convert, leavesIn, PLACES }, { pictures }, { meadow }, { movers }, { walls, rim }, { solids }, { fewer }, { doors }] = await Promise.all([import('./src/build-room.ts'), import('./src/convert.ts'), import('./src/maps.ts'), import('./src/meadow.ts'), import('./src/movers.ts'), import('./src/edge.ts'), import('./src/solids.ts'), import('./src/fewer.ts'), import('./src/doors.ts')]);
  const room = await buildRoom(), maps = pictures(room), light = room.light.spaces;
  if (room.trouble.length || room.missing.length) throw new Error(`cratefall: ${[...room.trouble, ...room.missing].join('; ')}`);
  const spaces = {} as Record<(typeof PLACES)[number], Space>;
  const worlds = Object.fromEntries(PLACES.map((p) => [p, Object.assign(new Group(), { name: p })])) as Record<(typeof PLACES)[number], Group>;
  for (const p of PLACES) {
    const space: Space = (spaces[p] = p === 'outside' ? zone : zone.space(p)), l = light[p];
    space.sun({ towards: l.towards, colour: plain(l.sun) }); space.ambient(plain(l.up), plain(l.down)); space.exposure(l.exposure); space.glow(.32); space.grade(roomGrade(l));
    if (p === 'outside') {
      space.sky({ zenith: plain(l.zenith), horizon: plain(l.horizon), ground: plain(l.ground) });
      space.fog({ colour: plain(HAZE.colour), low: { density: HAZE.low, height: HAZE.height }, most: HAZE.most, sun: { colour: plain(HAZE.sun), power: HAZE.power }, beyond: 1 });
    } else {
      space.sky({ zenith: plain(l.zenith), horizon: plain(l.horizon), ground: plain(l.ground) });
      space.fog({ colour: plain(l.fog), low: { density: l.fogDensity + l.fogEven, height: 1e6 } });
    }
    space.add(worlds[p]);
  }
  zone.halo(plain(room.light.sky.horizon));
  // The dark corners of the room's last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.view([-10, 3, 1.5], 1.541, 0.08); zone.music(114.2856875);
  zone.underfoot('land', 'paving', 'thing'); // the square's top layer wears 'thing', as signs do
  // As in the room, nothing but the zone's own shaders dims the light of sky and ground. Without this a shadow is black where the cook found no open sky.
  zone.look({ shade: 'undimmed', sunShadows: true });
  zone.steepest(52); // as in the original: entities/player.ts
  zone.hero('rook'); zone.tryLook({ frame: { dark: .166, from: .2 } });
  const { report, land, loose, dress, material, picture, board } = convert(room, maps, worlds, spaces);
  const moving = movers(zone, spaces, room, loose, dress);
  for (const p of PLACES) if (p !== 'outside') { const f = fewer(worlds[p], leavesIn(p)); moving.push(`${p}: ${f.things} little things in ${f.shapes} shapes, ${f.more} triangles more`); }
  meadow(zone, room, maps.world.noise, material(grass, { base: picture(room.tufts) }, { side: 'double', alpha: 'mask', cutoff: .36 }));
  for (const m of land) solid(m, { surface: 'ground' });
  const top = (x: number, z: number): number => room.terrain.h(x, z), shapes: RoomShape[] = [], stood = solids(spaces, room.physics, shapes);
  // The cook makes solid what is drawn, and at these drops the room holds people with walls that nobody sees: there they stand again.
  const rims = unseenWalls(shapes, { name: 'walls at deep drops', tall: 2.6, surface: 'metal', ground: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) > 249 ? [] : top(x, z)), only: DROPS.map(([x, y, z, radius]) => ({ at: [x, y, z], radius })) });
  zone.add(rims.mesh!); console.log(`cratefall: ${rims.metres.toFixed(0)} m of the room's unseen walls at ${rims.places.length} places`);
  // Poles of 5 cm are too thin for the cook: people walked through the rails of the scaffolds and of the survey towers.
  const { decks, platforms, scaffoldRails } = await import('./src/rails.ts'), rails = scaffoldRails(room.physics); if (rails) zone.add(rails); console.log(`cratefall: rails at ${decks(room.physics).length} decks of scaffolds and ${platforms(room.physics).length} survey towers`);
  for (const g of walls(rim(land))) zone.add(solid(Object.assign(new Mesh(g, land[0].material), { name: 'cut edge' }), { surface: 'stone' }));
  // One trail is steeper than a walker here climbs: ground for the feet only, never drawn.
  const { geometry: under, tell: lifted } = (await import('./src/footing.ts')).footing(room.terrain), sheet = solid(new Mesh(under), { surface: 'ground', always: true }); sheet.name = 'footing'; sheet.visible = false; zone.add(sheet);
  doors(zone.winds, top);
  // Hoverboards: one beside the road 25 m in from each border, looking along it, and one by the fountain.
  for (const [name, x, z, facing] of [['west', -225, 5.6, -Math.PI / 2], ['east', 225, -5.6, Math.PI / 2], ['north', -4.6, -226, Math.PI], ['south', 1.8, 226, 0], ['Mainspring', -29.4, 3.2, -2.2]] as const)
    zone.ride(`hoverboard ${name}`, { kind: 'board', at: [x, top(x, z) + .42, z], facing, craft: board() });
  // The room has the ladders at the halls on the wall behind them: their rungs stand 14 cm before it.
  for (const c of room.game.climbs as Climb[]) {
    const off = c.kind === 'ladder' && /^(hw|dl)_/.test(c.id) ? .14 : 0, x = c.x + c.nx * off, z = c.z + c.nz * off;
    zone.winds[c.kind](c.id, { foot: [x, c.y0, z], head: [x, c.y1, z], out: [c.nx, c.nz], width: c.half * 2 });
  }
  zone.mount('horse', { where: ['land'] });
  zone.loss('people, robots, enemies, quests and what they need');
  zone.loss('the eye that adapts, sun shafts, vignette, sharpening, grain and shade in creases drawn over the finished picture');
  zone.loss('worn pale edges on what is built; streaks of lamps on wet ground in the open');
  zone.loss('the country beyond the square: its crags, hills, freight yard and mountains, with their firs, lights and traffic');
  zone.spawn([-30, .1, 6], Math.PI / 2);
  if (process.env.CRATEFALL_TELL) { console.log(moving.join('\n')); console.log(stood); console.table(report); console.table(lifted); const sum = Object.values(report).reduce((s, r) => [s[0] + r.stored, s[1] + r.placed], [0, 0]); console.log('triangles stored', sum[0], 'placed', sum[1]); }
});
