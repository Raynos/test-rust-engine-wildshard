// Signal Dunes: a desert crossroads on a golden afternoon, with an old town at its well, red mesas, a salt lake and a mountain that sleeps.
import './src/cuts/browser.ts';
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, type InstancedMesh, type Texture } from 'three';
import { defineZone, far, keepShade, kind, lightOn, shareRepeats, solid, splitFlat, surface, type PointLight, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { AMB_GROUND, AMB_SKY, FOG, HORIZON, MOOD, SUN, SUN_DIR, ZENITH } from './shaders/common.ts';
import { fireMaterial, flames } from './shaders/fire.ts';
import { groundMaterial } from './shaders/ground.ts';
import { grade, sky } from './shaders/sky.ts';
import { buildRoom } from './src/build-room.ts';
import { convert, cutAt } from './src/convert.ts';
import { clip, SIDES, walls, type Cut, type Side } from './src/edge.ts';
import { rockMaterial } from './shaders/rock.ts';
import { kites } from './src/kites.ts';
import { land, survey } from './src/land.ts';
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
import { camels, travel } from './src/travel.ts';
import { holed, undercroft } from './src/undercroft.ts';
import { widen } from './src/wide.ts';

/** Linear light, not a screen colour. */
const light = (c: readonly number[], k = 1): Color => new Color(c[0] * k, c[1] * k, c[2] * k);

export default defineZone({ slug: 'signal-dunes', name: 'Signal Dunes', seed: 7, source: `signal-dunes-clean-room@${source.commit}`, ground: 0 }, async (zone) => {
  // The room's own shaders multiply a colour by its light as it is; the engine divides by pi first.
  zone.sun({ towards: SUN_DIR, colour: light(SUN), intensity: Math.PI });
  zone.ambient(light(AMB_SKY), light(AMB_GROUND), Math.PI);
  const clouds = makeNoiseTexture(512, true);
  zone.sky({ zenith: light(ZENITH), horizon: light(HORIZON), ground: light(FOG), shader: surface(sky, { cloud: clouds }) });
  zone.fog({ colour: light(HORIZON.map((v, i) => v * 0.5 + FOG[i] * 0.5)), density: MOOD.fogDensity * 0.3, low: { density: MOOD.fogDensity * 0.9, height: 46 }, most: 0.86 });
  zone.exposure(MOOD.exposure); zone.glow(0.09); zone.grade(grade);

  if (zone.travel) widen();
  const room = await buildRoom(), t = room.ground.textures, noise = makeNoiseTexture(256), plain = (x: Texture): Texture => { x.flipY = false; return x; };
  const maps = { noise: plain(noise), beds: plain(sandstone()), weaving: weaving(), spray: dateAtlas() };
  const grid = survey(room.terrain.heights, GRID_N, 500), thin = (light: PointLight | false): BufferGeometry => land(grid, room.terrain.heights, GRID_N, 500, 0.05, light);
  const sand = new Mesh(grid, groundMaterial({ shape: plain(t.normal), kinds: plain(t.splatA), stones: plain(t.splatB), noise, comb: plain(sandCombs()), minerals: plain(sandMinerals()), halite: plain(saltPlates()) }));
  sand.name = 'sand'; zone.add(solid(sand, { surface: 'sand' }));
  const cuts: Record<Side, Cut[]> = { west: [], east: [], north: [], south: [] }; cutAt(thin(false), new Matrix4(), cuts, true);
  const told = convert(room, maps, (m) => zone.add(m), cuts);
  told['cut edges'] = edges(zone, cuts, maps);
  // The room pours its loose rocks into one shape, but they are the same 29 stones again and again.
  const loose = shareRepeats(zone.scene, { only: (m) => m.name.endsWith(':rocks') }); zone.scene.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh && o.name.includes(':rocks')) kind(o, 'rock'); });
  console.log(`loose rocks: ${loose.things} stones in ${loose.copies} places, ${loose.before.toLocaleString('en')} triangles became ${loose.after.toLocaleString('en')}`);
  // Large triangles where the land is even, unless a shadow's edge lies there: its light is stored at its points.
  const evened = thin(lightOn(zone, sand, GRID_N)); sand.geometry = zone.travel ? holed(evened) : evened;     // (a hole for the Undercroft's well)
  splitFlat(zone.scene);
  solids(zone);
  const height = (x: number, z: number): number => room.terrain.heightAt(x, z);
  if (zone.travel) { travel(zone, noise, height); zone.spawn([-3, height(-3, 238) + 0.1, 238], 0); } else { camels(zone, noise, height, [['start', PLAYER_START.x + 3.5, PLAYER_START.z - 4, PLAYER_START.yaw, 1]]); zone.spawn([PLAYER_START.x, height(PLAYER_START.x, PLAYER_START.z) + 0.1, PLAYER_START.z], PLAYER_START.yaw); }
  const fires: [number, number, number][] = []; room.scene.traverse((o) => { for (const p of o.userData.hearths ?? []) if (!fires.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < 0.65)) fires.push([p.x, p.y, p.z]); });
  for (const [x, y, z] of fires) zone.light({ at: [x, y + 0.6, z], colour: '#ff8a3c', intensity: 26, range: 11 });
  const flame = flames(), hot = fireMaterial(noise);
  if (zone.travel) {
    const under = zone.space('undercroft'), dark = new Color(0.014, 0.019, 0.024); under.ambient(dark, dark, 1); under.sky({ zenith: dark, horizon: dark, ground: dark }); under.exposure(MOOD.exposure); under.glow(0.09); under.grade(grade);
    const deep = undercroft(zone, under, noise, rockMaterial('well', { ...palette('tan'), facet: 0.22 }, maps, false), height); told['the Undercroft'] = { meshes: 6, triangles: deep.triangles };
    deep.fires.forEach(([x, y, z], i) => { const m = new Mesh(flame, hot); m.name = `brazier ${i + 1}`; m.position.set(x, y, z); m.scale.setScalar(0.75); under.add(far(m, 'none', { gone: 85, thin: 60 })); });
  } fires.forEach(([x, y, z], i) => { const m = new Mesh(flame, hot); m.name = `flames ${i + 1}`; m.position.set(x, y, z); zone.add(zone.travel ? far(m, 'none', { gone: 85, thin: 60 }) : m); });
  kites(zone, height);
  console.log(`${fires.length} fires`);
  // A copy has one light for all of it: those with the edge of a shadow across them stand by themselves.
  for (const [name, r] of Object.entries(keepShade(zone).of)) if (r.welded) console.log(`shade: ${r.welded} of ${r.copies} ${name} stand by themselves`);
  for (const lost of [
    'far mountains and dunes beyond the square as solid land: two faint ranks are painted in the sky',
    zone.travel ? 'the Undercroft\'s single grains of dust, its chests, its counterweight\'s and doors\' movement, and the lantern one carries there' : 'the caves under the Sink and the Undercroft', 'sandstorms, night and the room\'s day: it is always the golden afternoon',
    'people, animals and raiders; the camels stand still', 'light shafts, contact shadows, the dark frame, grain and sharpening',
    'footprints and the wind\'s streaming sand', 'shadows and rug patterns the room paints on the ground under its market', 'the well pool mirrors the screen, not things out of sight',
    'the smoke over the camp fires; the kites are stiff but for their tails',
  ]) zone.loss(lost);
  if (zone.travel) zone.loss('the raiders\' two stages in the canyon; the canyon walls stand 5 to 7 m further apart and the raiders\' gate spans the wide road');
  console.log(`sand ${(sand.geometry.index!.count / 3).toLocaleString('en')} triangles`);
  for (const [what, r] of Object.entries(told).sort((a, b) => b[1].triangles - a[1].triangles)) console.log(`${what}: ${r.meshes} meshes, ${r.triangles.toLocaleString('en')} triangles`);
  console.log(`in all ${Object.values(told).reduce((s, r) => s + r.triangles, sand.geometry.index!.count / 3).toLocaleString('en')}`);
});

/** Sandstone where the square cuts dunes and mesas open: red by the canyon, pale elsewhere. */
function edges(zone: Zone, cuts: Record<Side, Cut[]>, maps: { noise: Texture; beds: Texture }): { meshes: number; triangles: number } {
  const look = (p: { dark: Color; light: Color; dust: Color; strata: number; dustAmount: number }, name: string) => rockMaterial(name, { ...p, facet: 0.22 }, maps, false), red = look(palette('red'), 'cut red'), tan = look(palette('tan'), 'cut tan'); let meshes = 0, triangles = 0;
  for (const side of SIDES) for (const w of walls(side, cuts[side])) {
    const g = new BufferGeometry(), n = w.points.length / 3; g.setAttribute('position', new BufferAttribute(Float32Array.from(w.points), 3)); g.setIndex(w.index); g.computeVertexNormals(); g.setAttribute('aDust', new BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aHollow', new BufferAttribute(new Float32Array(n * 2), 2));
    const m = new Mesh(g, side === 'east' && w.points[2] < 115 ? red : tan); m.name = `${side} edge`; zone.add(solid(m, { surface: 'stone' })); meshes++; triangles += w.index.length / 3;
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
