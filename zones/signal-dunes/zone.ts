// Signal Dunes: a desert crossroads on a golden afternoon, with an old town at its well, red mesas, a salt lake and a mountain that sleeps.
import './src/cuts/browser.ts';
import { Color, Mesh, type Texture } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { AMB_GROUND, AMB_SKY, FOG, HORIZON, MOOD, SUN, SUN_DIR, ZENITH } from './shaders/common.ts';
import { groundMaterial } from './shaders/ground.ts';
import { grade, sky } from './shaders/sky.ts';
import { buildRoom } from './src/build-room.ts';
import { convert } from './src/convert.ts';
import { land } from './src/land.ts';
import { saltPlates } from './src/room/render/halite.ts';
import { sandCombs, sandMinerals } from './src/room/render/sandBed.ts';
import { sandstone } from './src/room/render/sandstone.ts';
import { makeNoiseTexture } from './src/room/render/textures.ts';
import { weaving } from './src/room/render/weaving.ts';
import { dateAtlas } from './src/room/world/dressing/pinnae.ts';
import { GRID_N } from './src/room/world/height.ts';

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

  const room = await buildRoom(), t = room.ground.textures, noise = makeNoiseTexture(256), plain = (x: Texture): Texture => { x.flipY = false; return x; };
  const maps = { noise: plain(noise), beds: plain(sandstone()), weaving: weaving(), spray: dateAtlas() };
  const sand = new Mesh(land(room.terrain.heights, GRID_N, 500, 0.05), groundMaterial({ shape: plain(t.normal), kinds: plain(t.splatA), stones: plain(t.splatB), noise, comb: plain(sandCombs()), minerals: plain(sandMinerals()), halite: plain(saltPlates()) }));
  sand.name = 'sand'; zone.add(sand);
  const told = convert(room, maps, (m) => zone.add(m));
  console.log(`sand ${(sand.geometry.index!.count / 3).toLocaleString('en')} triangles`);
  for (const [what, r] of Object.entries(told).sort((a, b) => b[1].triangles - a[1].triangles)) console.log(`${what}: ${r.meshes} meshes, ${r.triangles.toLocaleString('en')} triangles`);
  console.log(`in all ${Object.values(told).reduce((s, r) => s + r.triangles, sand.geometry.index!.count / 3).toLocaleString('en')}`);
});
