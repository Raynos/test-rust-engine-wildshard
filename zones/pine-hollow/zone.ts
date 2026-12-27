// Pine Hollow: a misty morning forest in a ring of cliffs, round one enormous pine.
import './src/cuts/browser.ts';
import { Color, type Mesh } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { groundMaterial } from './shaders/ground.ts';
import { grade, HAZE, sky } from './shaders/sky.ts';
import { SUN_COLOR, SUN_DIR, texPair, pending } from './src/cuts/gfx.ts';
import { bareGround } from './src/bare.ts';
import { cover } from './src/cover.ts';
import { crown } from './src/crown.ts';
import { forest } from './src/forest.ts';
import { dress } from './src/ground.ts';
import { heart } from './src/heart.ts';
import { hollow } from './src/hollow.ts';
import { mines } from './src/mines.ts';
import { sites } from './src/sites.ts';
import { town } from './src/town.ts';
import { furnish, roads } from './src/travel.ts';
import { water } from './src/water.ts';
import { cutHoles, cutRoots, inHole, LAND_HOLES } from './src/ways.ts';
// The treetop town clears its own gaps in the crowns when it loads.
import './src/room/world/canopy.ts';
import { groundHeight, waterLevel } from './src/room/world/layout.ts';
import { Terrain } from './src/room/world/terrain.ts';

/** Linear light, not a screen colour. */
const light = (r: number, g: number, b: number): Color => new Color(r, g, b);

export default defineZone({ slug: 'pine-hollow', name: 'Pine Hollow', seed: 2026, source: `pine-hollow-clean-room@${source.commit}`, ground: 0 }, async (zone) => {
  // The room's forest mood: a low sun, blue sky light, and a second soft light from behind the sun, added to the sky's here.
  zone.sun({ towards: SUN_DIR.toArray(), colour: SUN_COLOR, intensity: 5.6 });
  zone.ambient(light(0.57, 0.66, 0.72), light(0.24, 0.2, 0.1), 1.6);
  zone.ambient(light(0.62, 0.7, 0.84), light(0, 0, 0), 0.85);
  zone.sky({ zenith: light(0.3, 0.5, 1.0), horizon: light(0.72, 0.8, 0.8), ground: light(...HAZE), shader: surface(sky) });
  // The room's haze thins with height by e every 50 m and never quite ends; this is its density split the same way.
  // To cross it you have to see where you go, so the travel version has half of it.
  const haze = zone.travel ? 0.5 : 1;
  zone.fog({ colour: light(...HAZE), density: 0.0026 * haze, low: { density: 0.0046 * haze, height: 50 } });
  zone.halo(light(0.6, 0.62, 0.55));
  zone.exposure(1.36);
  zone.glow(0.085);
  zone.grade(grade(0.96));
  // Its own shaders give what stands in the shade this part of the sky's light back: the cook dims it more than the room does. In what it paints
  // the cook has that too, but for plants: it can't know what they will stand under.
  zone.view([-14, 225.5, -10], -2.313, -0.077); zone.music(112.9411875);
  zone.underfoot('pine_ground', 'pine_heartwood');
  zone.hero('hunter'); zone.look({ back: 0.75 });
  zone.mustHave('shade', 'hides');
  // The room's plain light that nothing dims, and the dark corners of its last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.tryLook({ shade: 'undimmed', frame: { dark: 0.288, from: 0.15 } });

  const maps = { need: texPair('ground_needles'), moss: texPair('ground_moss'), dirt: texPair('ground_dirt'), rock: texPair('rock_mossy') };
  await Promise.all(pending);
  const clear = zone.travel ? roads(zone) : () => false;
  zone.ground((x, z) => Terrain.heightAt(x, z), {
    step: 2, surface: 'grass', name: 'forest floor',
    material: groundMaterial({ needA: maps.need.map, needN: maps.need.nra, mossA: maps.moss.map, mossN: maps.moss.nra, dirtA: maps.dirt.map, dirtN: maps.dirt.nra, rockA: maps.rock.map, rockN: maps.rock.nra }),
  });
  dress(zone);
  // The two ways down into the mines are holes in the land.
  zone.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.geometry.getAttribute('splat')) cutHoles(m.geometry, LAND_HOLES); });
  // How far the roads have moved the land, for everything the room puts on it.
  const lift = (x: number, z: number): number => (zone.travel ? zone.heightAt(x, z) - Terrain.heightAt(x, z) : 0);
  // A trunk in the side of a cutting goes down to the lowest ground round its foot.
  const foot = (x: number, z: number, r: number): number => { const up = lift(x, z); return Math.abs(up) < 0.3 ? up : Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => zone.heightAt(x + a, z + b))) - Terrain.heightAt(x, z); };
  water(zone);
  zone.mount('elk', { where: ['land'] });
  // The river and its pond. The mines go under them.
  zone.water.add({ high: waterLevel, bed: groundHeight });
  const giant = await heart(zone) + await crown(zone);
  await sites(zone);
  const elves = await town(zone), dwarves = await mines(zone), wood = await hollow(zone);
  const told = await forest(zone, clear, foot); cutRoots(zone.scene);
  const bare = bareGround(zone.scene, (name) => /^(sites|town|hollow) (?!granite|rock_mossy)/.test(name), (x, z) => zone.heightAt(x, z), (x, z) => inHole(x, z, zone.heightAt(x, z))), floor = await cover(zone, clear, lift, bare);
  if (zone.travel) await furnish(zone);
  console.log(`forest: ${told.left} of ${told.trees} trees; ${(told.before / 1e6).toFixed(1)} million triangles in the room, ${(told.after / 1e6).toFixed(1)} million here; the giant tree ${giant.toLocaleString('en')}`);
  console.log(`town: ${elves.triangles.toLocaleString('en')} triangles in ${elves.pieces} pieces, ${elves.lamps} lamps, ${elves.solids} solid shapes`);
  console.log(`mines: ${dwarves.rock.toLocaleString('en')} triangles of rock and ${dwarves.props.toLocaleString('en')} of what stands in them, in ${dwarves.pieces} pieces`);
  console.log(`hollow: ${wood.triangles.toLocaleString('en')} triangles in ${wood.pieces} pieces`);
  console.log(`cover: ${floor.rocks} rocks, ${floor.wood} stumps, logs, branches and roots, ${floor.cliffs} cliff pieces, ${floor.ferns} ferns, ${floor.grass} tufts; ${floor.past} pieces left out for reaching past the edge; nothing grows on ${Math.round(bare.spots / 4)} m2 that are built on or open`);

  for (const text of [
    'haze: one colour in all directions; in the room it warms towards the sun',
    'light shafts, vignette, grain and lens fringes: they depend on the place on screen',
    'bloom: here only light brighter than white glows; in the room it starts below that',
    'the soft second sun from behind became part of the light from above',
    'the motes: bright specks that float round whoever walks here, out of doors and in the hollow',
    'the lamps on the crown floor light the wood round them, but not what walks or flies past',
    'trees past the edge: the room plants on to 330 m so that the forest never ends; the zone stops at 250 m',
    ...(zone.travel ? ['travel only: half the haze, so that the next lantern and the giant tree always show', 'travel only: the elk stand still', 'travel only: trees, plants and rocks on the wide roads are left out, among them one of the giants, at the west gate'] : []),
  ]) zone.loss(text);
});
