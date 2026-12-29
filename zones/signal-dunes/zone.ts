// Signal Dunes: a desert crossroads at the hour of src/hour.ts, with an old town at its well, red mesas, a salt lake and a mountain that sleeps.
import './src/cuts/browser.ts';
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, type Material, type Texture } from 'three';
import { castsShadow, defineZone, far, solid, unseenWalls, type Space, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { AMB_GROUND, AMB_SKY, FOG, HORIZON, MOOD, SUN, SUN_DIR, ZENITH } from './shaders/common.ts';
import { fireMaterial, flames } from './shaders/fire.ts';
import { groundMaterial } from './shaders/ground.ts';
import { grade } from './shaders/grade.ts';
import { buildRoom } from './src/build-room.ts';
import { convert, cutAt } from './src/convert.ts';
import { clip, SIDES, walls, type Cut, type Side } from './src/edge.ts';
import { rockMaterial } from './shaders/rock.ts';
import { kites } from './src/kites.ts';
import { land, split } from './src/land.ts';
import { saltPlates } from './src/room/render/halite.ts';
import { sandCombs, sandMinerals } from './src/room/render/sandBed.ts';
import { sandstone } from './src/room/render/sandstone.ts';
import { makeNoiseTexture } from './src/room/render/textures.ts';
import { weaving } from './src/room/render/weaving.ts';
import { dateAtlas } from './src/room/world/dressing/pinnae.ts';
import { GRID_N } from './src/room/world/height.ts';
import { ROCK_PALETTES } from './src/room/world/rocks.ts';
import { PLAYER_START } from './src/room/world/zone.ts';
import { solidShapes } from './src/room/core/physics.ts';
import { camels } from './src/camels.ts';
import { haze, MOST } from './src/haze.ts';
import { HOUR, MOOD_NAME } from './src/hour.ts';
import { drift } from './src/drift.ts';
import { doors, undercroft } from './src/undercroft.ts';

/** The bloom, by the room's own share for the hour. */
const GLOW = +(0.1 * MOOD.bloom).toFixed(4);
/** Where people got past the room's walls at a deep drop, 18 to 48 m, seen on release 56: a place on the floor, and how far round it. */
const DROPS = [[176.5, 26.7, -12.3, 3.2], [157.2, 30.4, 84.7, 2.7], [110.2, 7.4, -61.5, 2.2], [175.1, 35.6, -19.3, 1.8], [203.6, 28.5, -13.6, 1.8], [176.4, 43.2, 33.8, 1.6], [180.4, 43.2, 28.6, 0.9], [180.8, 25.1, 23, 0.9]] as const;
/** Linear light, not a screen colour. */
const light = (c: readonly number[], k = 1): Color => new Color(c[0] * k, c[1] * k, c[2] * k);

export default defineZone({ slug: 'signal-dunes', name: 'Signal Dunes', seed: 7, source: `signal-dunes-clean-room@${source.commit}`, ground: 0,
  budget: { groups: 10, why: "29 shaders of its own and 3 of the roads' take 9,347 steps, and 8 groups hold 9,600: no room for stronger far cliffs, nor for keeping solid, two-sided and see-through ones apart, which takes 11 pipelines instead of 17" } }, async (zone) => {
  // The room's own shaders multiply a colour by its light as it is; the engine divides by pi first.
  zone.sun({ towards: SUN_DIR, colour: light(SUN), intensity: Math.PI });
  zone.ambient(light(AMB_SKY), light(AMB_GROUND), Math.PI);
  zone.sky({ zenith: light(ZENITH), horizon: light(HORIZON), ground: light(FOG) });
  const air = haze(); console.log(`hour ${HOUR}, ${MOOD_NAME}; haze ${JSON.stringify(air)}`);
  zone.fog({ colour: light(air.colour), density: air.density, low: air.low, most: MOST, sun: { colour: light(air.sun.colour), power: air.sun.power }, beyond: 1 });
  zone.exposure(MOOD.exposure); zone.glow(GLOW); zone.grade(grade);
  // The room lights with a plain light of sky and ground that nothing dims. The corners are those of its last step, fitted to its own formula.
  zone.view([-32, -4, 50], -0.484, -0.116); zone.music(118.153875);
  zone.underfoot('dunes_ground', 'dunes_salt');
  zone.hero('courier'); zone.look({ shade: 'undimmed', sunShadows: true, evenGlow: true, frame: { dark: 0.246, from: 0 } });

  const room = await buildRoom(), t = room.ground.textures, noise = makeNoiseTexture(256), plain = (x: Texture): Texture => { x.flipY = false; return x; };
  const maps = { noise: plain(noise), beds: plain(sandstone()), weaving: weaving(), spray: dateAtlas() };
  const fires: [number, number, number][] = []; room.scene.traverse((o) => { for (const p of o.userData.hearths ?? []) if (!fires.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < 0.65)) fires.push([p.x, p.y, p.z]); });
  // A drift of sand under the foot of Kestrel mesa, where our road's edge climbs to the rock at the east border: without it that edge lies on the sand there, and
  // the two flicker. The rock hangs over it by less than knee height. Its shade comes from the room's picture of the land, so it doesn't show as a hump.
  const heights = Float32Array.from(room.terrain.heights), grain = 500 / (GRID_N - 1);
  for (let j = 0; j < GRID_N; j++) for (let i = GRID_N - 8; i < GRID_N; i++) { const q = ((250 - i * grain + 250) / 3) ** 2 + ((j * grain - 250 - 27.35) / 1.95) ** 2; if (q < 1) heights[j * GRID_N + i] += 0.6 * (1 - q) ** 1.6; }
  const survey = land(heights, GRID_N, 500, 0.05), paints = { shape: plain(t.normal), kinds: plain(t.splatA), stones: plain(t.splatB), noise, comb: plain(sandCombs()), minerals: plain(sandMinerals()), halite: plain(saltPlates()) };
  // The salt flats wear their part of the sand's shader under a name of their own, so Low has their plates there and ripples on the sand.
  const kinds = t.splatA.image as { width: number; data: Uint8Array }, last = kinds.width - 1;
  split(survey, (x, z) => { const [i, j] = [x, z].map((v) => Math.min(last, Math.max(0, Math.round((v / 500 + 0.5) * last)))) as [number, number]; return kinds.data[(j * kinds.width + i) * 4 + 1]! / 255; });
  const loose = groundMaterial(paints, fires), sand = new Mesh(survey, [loose, groundMaterial(paints, fires, true)]);
  sand.name = 'sand'; zone.add(solid(sand, { surface: 'sand' }));
  const cuts: Record<Side, Cut[]> = { west: [], east: [], north: [], south: [] }; cutAt(sand.geometry, new Matrix4(), cuts, true);
  const later: ((space: Space) => void)[] = [], told = convert(room, maps, (m) => zone.add(m), cuts, later);
  told['cut edges'] = edges(zone, cuts, maps, loose);
  solids(zone);
  // Where the salt meets the bank of the road: from the foot of Kestrel mesa to the corner, and from there to the dunes in the south.
  for (const [side, from] of [['east', 76], ['south', 72]] as const) { const m = new Mesh(drift(side, from, (x, z) => room.terrain.heightAt(x, z)), groundMaterial(paints, fires, false, true)); m.name = `blown sand, ${side}`; zone.add(solid(m, { surface: 'sand' })); }
  const height = (x: number, z: number): number => room.terrain.heightAt(x, z);
  // The cook makes solid what is drawn, and at these drops the room holds people with walls that nobody sees: there they stand again.
  const rims = unseenWalls(solidShapes.map((s) => ({ points: s.pos, index: s.idx })), {
    name: 'walls at deep drops', tall: 2.6, surface: 'stone', ground: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) > 249 ? [] : height(x, z)), only: DROPS.map(([x, y, z, radius]) => ({ at: [x, y, z], radius })),
  });
  zone.add(rims.mesh!); console.log(`signal-dunes: ${rims.metres.toFixed(0)} m of the room's unseen walls at ${rims.places.length} places`);
  zone.spawn([PLAYER_START.x, height(PLAYER_START.x, PLAYER_START.z) + 0.1, PLAYER_START.z], PLAYER_START.yaw);
  // One by the start, one beside the room's road near each other border, and one north of the town. [name, x, z, facing, seed]
  camels(zone, noise, height, [['south', PLAYER_START.x + 3.5, PLAYER_START.z - 4, PLAYER_START.yaw, 1], ['north', 0.5, -230, Math.PI, 3], ['east', 229, 2.5, Math.PI / 2, 2], ['west', -230, -2, -Math.PI / 2, 5], ['crossing', -8, -46, -2.2, 7]]);
  // The room's own fall (render/firelight.ts) is 2.61 x 0.92 / (r2 + 0.46) from 54 cm up, softened to nothing between 2.1 and 6.8 m, on faces turned half away too.
  // A lamp here falls as 1 / r2 and has no such softness, so it hangs higher. Fitted on logs, stones, sand and boards from 0.1 to 7 m: off by 0.1 of the room's at most on the sand.
  for (const [x, y, z] of fires) zone.light({ at: [x, y + 0.86, z], colour: new Color(1, 0.32, 0.08), intensity: 6.2, range: 10.75 });
  const flame = flames(), hot = fireMaterial(noise);
  {
    const under = zone.space('undercroft'), dark = new Color(0.014, 0.019, 0.024); under.ambient(dark, dark, 1); under.sky({ zenith: dark, horizon: dark, ground: dark }); under.exposure(MOOD.exposure); under.glow(GLOW); under.grade(grade);
    const deep = undercroft(under, noise); doors(zone.winds, height); told['the Undercroft'] = { meshes: 6, triangles: deep.triangles };
    deep.fires.forEach(([x, y, z], i) => { const m = new Mesh(flame, hot); m.name = `brazier ${i + 1}`; m.position.set(x, y, z); m.scale.setScalar(0.75); under.add(far(castsShadow(m, false), 'none', { gone: 85, thin: 60 })); });
  } fires.forEach(([x, y, z], i) => { const m = new Mesh(flame, hot); m.name = `flames ${i + 1}`; m.position.set(x, y, z); castsShadow(m, false); zone.add(far(m, 'none', { gone: 85, thin: 60 })); });
  kites(zone, height);
  zone.mount('camel', { where: ['land'] });
  // Last, for they show what stands: the pools with their banks.
  for (const make of later) make(zone);
  console.log(`${fires.length} fires`);
  for (const lost of [
    'the mountains, islands and dunes beyond the square: other zones stand there, and the one sky shows no land',
    'the Undercroft\'s single grains of dust, its chests, its counterweight\'s and doors\' movement, and the lantern one carries there', `sandstorms and the room\'s day: it is always ${HOUR} o\'clock, ${MOOD_NAME}`,
    'people, animals and raiders; the camels stand still', 'light shafts, contact shadows, the dark frame, grain and sharpening',
    'footprints and the wind\'s streaming sand', 'shadows the room paints on the ground under its market', 'the pools mirror their bank as it stands still, and nobody who comes by',
    'the smoke over the camp fires; the kites are stiff but for their tails',
  ]) zone.loss(lost);
  console.log(`sand ${(sand.geometry.index!.count / 3).toLocaleString('en')} triangles`);
  for (const [what, r] of Object.entries(told).sort((a, b) => b[1].triangles - a[1].triangles)) console.log(`${what}: ${r.meshes} meshes, ${r.triangles.toLocaleString('en')} triangles`);
  console.log(`in all ${Object.values(told).reduce((s, r) => s + r.triangles, sand.geometry.index!.count / 3).toLocaleString('en')}`);
});

/** Sandstone where the square cuts dunes and mesas open: red by the canyon, pale elsewhere. */
function edges(zone: Zone, cuts: Record<Side, Cut[]>, maps: { noise: Texture; beds: Texture }, sand: Material): { meshes: number; triangles: number } {
  const look = (p: { dark: Color; light: Color; dust: Color; strata: number; dustAmount: number }, name: string) => rockMaterial(name, { ...p, facet: 0.22 }, maps, false), red = look(palette('red'), 'cut red'), tan = look(palette('tan'), 'cut tan'); let meshes = 0, triangles = 0;
  for (const side of SIDES) for (const w of walls(side, cuts[side])) {
    const g = new BufferGeometry(), n = w.points.length / 3; g.setAttribute('position', new BufferAttribute(Float32Array.from(w.points), 3)); g.setIndex(w.index); g.computeVertexNormals();
    // All of it below the salt's shore: the foot of the road's bank there, which is sand, and so this is too.
    const foot = w.points.every((v, i) => i % 3 !== 1 || v < -10); g.setAttribute('aDust', new BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aHollow', new BufferAttribute(new Float32Array(n * 2), 2));
    const m = new Mesh(g, foot ? sand : side === 'east' && w.points[2] < 115 ? red : tan); m.name = `${side} edge`; zone.add(solid(m, { surface: 'stone' })); meshes++; triangles += w.index.length / 3;
  }
  return { meshes, triangles };
}
function palette(name: 'red' | 'tan') { const p = ROCK_PALETTES[name] as unknown as Record<string, any>; return { dark: new Color(p.dark), light: new Color(p.light), dust: new Color(p.dust), strata: p.strata as number, dustAmount: p.dustAmount as number }; }

/** What the room's physics stood on besides the sand, unseen and in one piece. */
function solids(zone: Zone): void {
  const pos: number[] = [], idx: number[] = [];
  for (const s of solidShapes) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(s.pos, 3)); g.setIndex(new BufferAttribute(s.idx, 1)); const kept = clip(g, new Matrix4()); if (!kept) continue; const base = pos.length / 3; for (const v of kept.getAttribute('position').array) pos.push(v); for (const i of kept.index!.array) idx.push(base + i); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = solid(new Mesh(g), { surface: 'stone' }); m.name = 'solid stone and wood'; m.visible = false; zone.add(m); console.log(`${solidShapes.length} solid shapes, ${(idx.length / 3).toLocaleString('en')} triangles`);
}
