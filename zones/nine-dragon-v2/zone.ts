// Nine Dragon V2: a walled city in a gorge, 500 m high, at dusk. The room draws it (src/room), the zone turns it into meshes, copies and light.
import { Color, Group, type Texture } from 'three';
import { defineZone, image, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
// (the main ways between the districts, as walked with crates/physics/examples/routes.rs, in the zone's metres)
import ways from './assets/ways.json' with { type: 'json' };
import calmed from './assets/calm.json' with { type: 'json' };
import { suns } from './shaders/sun.ts';
import { flames } from './src/flames.ts';
import { steams } from './src/steam.ts';
import { prop } from './shaders/prop.ts';
import { things } from './src/things.ts';
import { light, byPlace, districts } from './src/air.ts';
import { ALWAYS, convert, hid } from './src/convert.ts';
import { dress } from './src/dressed.ts';
import { fronts } from './src/fronts.ts';
import { own as byHand } from './src/own.ts';
import { flat, type Pane } from './src/flat.ts';
import { flats, SINKS } from './src/flats.ts';
import { cleared, HALL_SOLIDS, inPass, ramped } from './src/gates.ts';
import { quarter } from './src/quarter.ts';
import { whole, type Stood } from './src/whole.ts';
import { dark } from './src/grade.ts';
import { halved } from './src/halved.ts';
import { calmly } from './src/calm.ts';
import { panes } from './src/panes.ts';
import { leafPicture } from './src/leaf-picture.ts';
import { Boxes } from './src/hidden.ts';
import { FILLED } from './src/filled.ts';
import { LARGE_OF } from './src/large.ts';
import { besides, deep, opened, plain, stand, standIns, stays } from './src/plain.ts';
import { plainCity, room } from './src/room.ts';
import { counted } from './src/simpler.ts';
import { bodies } from './src/bodies.ts';
import { sideRails } from './src/side-rails.ts';
import { besideWays, solids } from './src/solids.ts';
import { towers } from './src/towers.ts';
import { block, land, sign, water } from './shaders/city.ts';
import { board } from './shaders/boards.ts';
import { bars, front } from './shaders/front.ts';
import { home } from './shaders/home.ts';
import { GATES } from './src/edges.ts';
import { outside } from './src/outside.ts';
import { DISTRICT, HOUR, MIDDLE } from './shaders/common.ts';
import { boards } from './src/boards.ts';
import { skies } from './src/heaven.ts';
import { streets } from './src/streets.ts';
import { sky } from './shaders/sky.ts';
import { tower } from './shaders/tower.ts';
import { pane, print } from './shaders/flat.ts';
import { hung, PART } from './shaders/hung.ts';
import { moving } from './src/moving.ts';
import { awning, bar, cloth, glow, lantern, leaf, outer, paved, rock, stuff } from './shaders/things.ts';

const colour = (c: readonly number[], k = 1): Color => new Color(c[0]! * k, c[1]! * k, c[2]! * k);
const table = (t: Texture): Texture => { t.flipY = false; return t; };

export default defineZone({ slug: 'nine-dragon-v2', name: 'Nine Dragon City', seed: 9, source: source.commit, ground: 0, open: GATES, budget: { groups: 12, steps: 1350, why: 'districts, plain city, far towers, moving things, straight bars and the riverside each need their own, and the lamps that lie in every street\'s damp paving and its western stair in the plain city\'s light from afar, 122 steps more in one of them; for computers only, the city for phones is cooked by itself with fewer' } }, async (zone) => {
  const only = process.env.NINE_ONLY?.split(','), city = await plainCity(), world = new Group(), lit = light(city), own_ = districts(), noise = room.bakeNoise() as Texture; byPlace(lit, own_); noise.name = 'noise'; const signs = table(image('assets/signs.png'));
  world.name = 'world'; world.position.y = -MIDDLE; zone.add(world);
  // (the shadows near the eye fall as the sun of the DISTRICTS throws them: it stands 8 degrees from the plain city's, and the room too draws one picture of shade, in a district by that one)
  zone.sun({ towards: DISTRICT.towards, colour: colour(HOUR.sun) }); zone.ambient(colour(HOUR.sky), colour(HOUR.ground));
  const painted = skies();
  zone.sky({ zenith: colour(HOUR.zenith), horizon: colour(HOUR.skyline), ground: colour(HOUR.under), shader: surface(sky, { ...painted, streets: streets() }) });
  zone.fog({ colour: colour([.13, .12, .21]), density: .0008, start: 45, low: { density: .0022, height: 187 }, most: .9 });
  zone.halo(colour(HOUR.skyline)); zone.exposure(1.32 * 1.3); /* (the room's own; what its lens does with it: `lens` below) */ zone.glow(.05); zone.grade((c) => dark(c));
  zone.hero('ren-tao');
  zone.look({
    // Its houses go up as far as one flies, with walls all round: live shadows at every height.
    sunShadows: true, tall: true,
    // The room's last step darkens the corners so (src/look/dark.ts, fitted to its own formula).
    frame: { dark: .18, from: .23 },
    // Its glow: what is brighter than 2 before the exposure glows whole. Strength .156 and radius .72 give its five sizes .066, .089, .094, .106 and .121 of the light, the last two of them wide. With `glow` above that leaves 1.5 for these.
    glowFrom: 2 * 1.32 * 1.3, wideGlow: 1.5,
    // Its lens, src/look/dark.ts, by the numbers that pages/city/hours.ts has for the evening. The whole exposure is in `exposure` above.
    lens: { exposure: 1, key: .057, share: .86 * .6, most: 1.5 },
    // From outside its lens closes: in five pictures from 60 to 600 m before its walls it was open to .40, .41, .42, .46 and .50.
    outside: .45,
    // The world's sky over it is dimmed to its evening: its clouds have four fifths of the brightness on the screen that they have by day.
    evening: .55,
    // The Night Market is too much for the card at the usual smallest picture. Here it is to be faster and less sharp.
    least: .55,
  });
  /* (its places are counted from the top) */ const upright = (t: Texture): Texture => { t.flipY = false; return t; };
  const own = { ownLight: true } as const, double = { ...own, side: 'double' } as const, sun = suns(), sunny = { ...lit, ...sun };
  const scans = { colour: table(image('assets/scans-colour.jpg')), slope: table(image('assets/scans-slope.jpg', { srgb: false })) };
  // (roughness at half size: 530 tiles less on the card, and the finest pores of a surface show in its colour and relief)
  const roughs = table(halved(image('assets/scans-rough.jpg', { srgb: false }))), streaks = image('assets/streaks.jpg', { srgb: false }), stone = { ...scans, rough: roughs, noise, streaks, ...own_ };
  // (what the districts are built of stands in the plain city too, on its fronts: there it has that city's light. It never reads a district's then, and with these pictures in their place it loads none of them)
  const afar = { ...own_, ours: noise, back: noise, far: noise, way: noise }, rooms = image('assets/rooms.jpg', { wrap: 'clamp' }), shops = image('assets/shops.jpg', { wrap: 'clamp' }), glass = (city: 0 | 1) => surface(pane, { rooms, shops, noise, ...lit, ...(({ ours, back, far, high }) => ({ ours, back, far, high }))(city ? afar : own_), city }, own);
  const kinds = (city: 0 | 1) => { const at = { ...sunny, ...(city ? afar : own_), city }, sheet = (file: string, more = {}, look = {}) => surface(cloth, { sheet: sheets[file as 'cloth'], form: sheets.goods, ...at, ...more }, { ...own, ...look }); return {
    stuff: surface(city ? outer : stuff, { ...stone, ...at }, own), bar: surface(bar, { ...stone, ...at }, own), paved: surface(paved, stone, own), glow: city ? glows : lanterns, leaf: surface(leaf, { ...own_, sheet: sheets.leaf }, double), cloth: sheet('cloth', {}, double), awning: surface(awning, { ...canvas, ...at }, double), goods: sheet('goods', { through: 0, dim: 1.55 * 1.12, piled: 1, form: image('assets/goods-form.jpg', { srgb: false }) }), rock: rocks,
  }; };
  const sheets = { leaf: image('assets/leaves.jpg'), cloth: image('assets/cloth.jpg'), goods: image('assets/goods.jpg') }, canvas = { sheet: image('assets/awnings.jpg'), wear: image('assets/wear.png'), creases: image('assets/creases.jpg', { srgb: false }) }, glows = surface(glow, {}, own), lanterns = surface(lantern, { ...own_ }, own), gorge = image('assets/rock.jpg'), rocks = surface(rock, { sheet: gorge, ...sunny }, own), materials = kinds(0), fronted = kinds(1);
  const sinks = <T>(made: (o: { from: number; to: number }) => T) => ({ large: made({ from: SINKS.large[0], to: SINKS.large[1] }), small: made({ from: SINKS.small[0], to: SINKS.small[1] }) });
  // For quick looks: only what is near these places has its fronts (NINE_NEAR=metres x y z x y z ..., as the room counts)
  const [reach = 0, ...spots] = (process.env.NINE_NEAR ?? '').split(/[ ,]+/).filter(Boolean).map(Number), near = (x: number, y: number, z: number): boolean => !reach || spots.some((_, i) => i % 3 === 0 && Math.hypot(x - spots[i]!, y - spots[i + 1]!, z - spots[i + 2]!) < reach);
  // (and 100 m past that the plain city is only its large bodies)
  if (reach) for (const k of ['solids', 'under'] as const) city[k] = city[k].filter((b) => stays([b.hx * 2, b.hy * 2, b.hz * 2]) || spots.some((_, i) => i % 3 === 0 && Math.hypot(b.x - spots[i]!, b.y - spots[i + 1]!, b.z - spots[i + 2]!) < reach + 100));
  // (1: what stands in for a district from afar. It vanishes near by, and what has holes keeps no picture for afar)
  const walls = (stands: number) => { const look = { ...own, ...(stands ? { alpha: 'mask' } as const : {}) } as const, /* (it dissolves between 118 and 138 m, `comes` in shaders/common.ts, and is whole where the far picture begins) */ whole = stands ? { whole: true } as const : {}; return { home: surface(home, { noise, ...scans, streaks, stands, ...sunny }, { ...look, far: { look: 'windows' as const, turns: {}, ...whole } }), sign: surface(sign, { sheet: signs, noise, stands, ...sunny }, look), block: surface(block, { noise, streaks, ...painted, stands, ...sunny }, { ...look, /* (once round is all the ways one can look: so often a metre at 530 m) */ far: { look: 'rock' as const, turns: { line: .0003, down: .0003, clouds: .0003 }, ...whole } }), land: ground, water: wet }; };
  const ground = surface(land, { noise, sheet: gorge, ...sunny }, { ...own, far: { look: 'rock', turns: {} } }), wet = surface(water, { ...lit }, own);
  const drawn = walls(0), kept = new Map<number, ReturnType<typeof walls>>(), goes = (way: 1 | -1) => (till: number) => { let w = kept.get(way * till); if (!w) kept.set(way * till, (w = walls(way * till))); return w; };
  const wanted = (id: string): boolean => { if (only) return only.includes(id); const q = room.EVERY.find((c: any) => c.id === id)?.box; return !reach || !q || spots.some((_, i) => i % 3 === 0 && Math.hypot(...['x', 'y', 'z'].map((a, k) => Math.max(q.min[a] - spots[i + k]!, 0, spots[i + k]! - q.max[a]))) < reach); };
  const thing = { ...own_, sheet: upright(image('assets/things.jpg')), noise };
  const stood: Stood = {}, boxes = new Boxes(); stand(city, boxes); const dressed = dress(wanted, boxes); dressed.pieces.push(...byHand(wanted)); const homes: Pane[] = [], leaves = await leafPicture(), told = convert({ ...dressed, pieces: dressed.pieces.filter((p) => !p.city && p.district !== ALWAYS) }, world, materials, leaves), always = convert({ ...dressed, pieces: dressed.pieces.filter((p) => p.district === ALWAYS) }, world, fronted, leaves, true), /* (what lies on the plain city's own steps and rails has its light) */ worn = convert({ ...dressed, pieces: dressed.pieces.filter((p) => p.city && p.district !== ALWAYS) }, world, fronted, leaves), close = (x: number, y: number, z: number): boolean => !reach || spots.some((_, i) => i % 3 === 0 && Math.hypot(x - spots[i]!, y - spots[i + 1]!, z - spots[i + 2]!) < reach + 25), cut = reach ? quarter(world, close) : undefined, out = await things(world, surface(prop, thing, own), surface(prop, thing, double), close, stood), more = plain(city, world, drawn, goes(1), boxes), named = boards(world, surface(board, { noise, letters: table(image('assets/letters.png', { srgb: false })), ...sunny }, own), close, boxes), stands = standIns(city, world, walls(1), goes(-1)), houses = fronts(city, world, fronted, leaves, dressed.boards, near), boxed = flats(city, world, { front: sinks((o) => surface(front, { noise, ...sunny, ...o }, own)), bars: sinks((o) => surface(bars, { noise, ...sunny, ...o }, { ...own, side: 'double', alpha: 'mask' })) }, near), pictures = flat(dressed, homes, world, { pane: glass(1), room: glass(0), board: surface(print, { ...own_, sheet: signs, noise }, own), print: surface(print, { ...own_, sheet: signs, noise }, { ...own, alpha: 'mask' }), market: surface(print, { ...own_, sheet: signs, noise }, { ...double, alpha: 'mask' }), more: surface(print, { ...own_, sheet: table(image('assets/prints.png')), noise }, { ...own, alpha: 'mask' }) }, wanted);
  // (awake and asleep: how many homes have a light, and how far signs are up, as each of the room's districts asks for them)
  const behind = towers(world, { awake: surface(tower, { lit: .75, power: 1 }, own), asleep: surface(tower, { lit: .12, power: .5 }, own), round: surface(tower, { lit: .75, power: 1 }, { ...own, side: 'double', alpha: 'mask' }) }, wanted);
  const hangs = (city: 0 | 1) => { const of = (part: keyof typeof PART) => surface(hung, { ...sunny, ...(city ? afar : own_), noise, city, part: PART[part] }, double); return { still: of('still'), swings: of('swings'), turns: of('turns'), blows: of('blows') }; }, moves = only ? {} : { pots: steams(world, noise, dressed.lamps, near), fires: flames(world, noise, near), ...moving(world, [hangs(0), hangs(1)], /* (the great screens' shader, shaders/screen.ts, would make a ninth group of shaders: the most is 8) */ null, near, zone) };
  if (!only && !reach) whole(source.code, Object.keys(room.districts).map((k) => k.split('/').at(-2)!), new Set(dressed.pieces.map((p) => p.district)), stood);
  if (process.env.NINE_QUARTER) quarter(world, (x, _y, z) => x >= 0 && z >= 0);
  if (process.env.NINE_STAY) for (const o of [...world.children]) if (!/^(land|water|once|city (?!small))/.test(o.name)) world.remove(o);
  deep(world, drawn);
  // (NINE_RAILS=all: with the plain city's bicycles, pipes and other slight things too)
  const rails = [...besides(city, process.env.NINE_RAILS === 'all'), ...sideRails()], under = [...new Set([...city.under, ...dressed.solids, ...opened(city, boxes), ...FILLED, ...HALL_SOLIDS])].filter((b) => !inPass(b.x, b.y, b.z)), middles = Object.values(ways as unknown as Record<string, [number, number, number][]>).map((w) => w.map(([x, y, z]) => [x, y + MIDDLE, z] as const));
  // The balconies and coolers of the plain city's fronts that somebody walks into are solid too (src/bodies.ts), and drawn walls and things beside the main ways (src/standing.ts), in the whole city. In a trial of a part only with NINE_BODIES=1 and NINE_BESIDE=1; =0 leaves them out of the whole one.
  const all = !only && !reach && !process.env.NINE_QUARTER && !process.env.NINE_STAY, firm = (said: string | undefined): boolean => said ? said !== '0' : all;
  const jutting = firm(process.env.NINE_BODIES) ? bodies(city, [...city.solids, ...under, ...rails], middles) : undefined;
  const held = solids([...city.solids, ...outside(city)], under, dressed.pieces, world, [...rails, ...(jutting?.boxes ?? [])]);
  const way = { ...cleared(world), ramp: ramped(world) }; if (!way.ramp && !process.env.NINE_NEAR && !process.env.NINE_ONLY && !process.env.NINE_SOLID) throw new Error('No paving found at the western road, so there is no ramp through the station: src/gates.ts');
  if (firm(process.env.NINE_BESIDE)) besideWays(world, middles, held);
  // (after all that puts something up or takes it away) Houses that the plain city has nothing whole for get a plain far shape, the largest hole for each KB first: whoever needs room cuts assets/calm.json from below, whoever has some takes the next from assets/calm-later.json
  const plains = calmly(world, /* (a bundle whose large pieces stay needs none) */ calmed.flatMap((h) => h.things).filter((n) => !LARGE_OF.has(n)), all, new Set(calmed.flatMap((h) => ('hangs' in h ? h.things : []))), !!process.env.NINE_BOTH);
  // (the round tower at the back has lit windows past 1,100 m too)
  const farWindows = !all ? undefined : panes(city, world, glows);
  // (only what is solid, for walks: crates/physics/examples/routes.rs)
  if (process.env.NINE_SOLID) for (const o of [...world.children]) if (!/^(solid |land|water|city|mid|once rock)/.test(o.name)) world.remove(o);
  // (not to the south: an awning's post stands 40 cm off there)
  zone.spawn([-9.68, .2, 124.1], .56);
  // Whoever comes by the menu or the map stands on the Night Market, where the card's picture was taken: at eye height, right of the red pillar, before the
  // sign and the stalls. (Not at the start's gate, where there is only paving, and not where V2's title picture was taken, 11 m up behind a roof.)
  zone.view([-3.4, -22.35, 117.5], -3.0045, .0307);
  // The one switch for its card in the menu. When the city is finished this line goes; { card: false } takes the card away. Then `wshard traits` and `tables`, no cook.
  // Phones may choose it too. Is it too much for some, `phones: 'most'` or `'none'` says there that it needs a computer: docs/low.md.
  zone.menu({ early: true });
  // The rock below, the Night Market's paving and, in the phones' file alone, the other streets' slabs. On computers those wear what the walls wear.
  zone.underfoot('land', 'paved', 'street');
  // The houses' windows are in their far looks, and phones leave those out unless asked. Off for now: this shader took 10 of an iPhone 13's
  // 40 pictures a second at the slowest two places.
  // zone.keepsAfar();
  if (process.env.NINE_TELL) { console.table(told); console.log(cut ?? '', 'left out at the western gate', way, 'things', out, 'signs', named, held, jutting?.told ?? '', houses, boxed, pictures, 'moves', moves, behind, more, stands, counted, hid, 'plain far shapes', plains, 'far windows', farWindows, 'stored', Object.values(told).reduce((s, r) => s + r.stored, 0), 'placed', Object.values(told).reduce((s, r) => s + r.placed, 0)); }
});
