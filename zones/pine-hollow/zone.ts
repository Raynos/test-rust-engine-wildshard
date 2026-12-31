// Pine Hollow: a misty morning forest in a ring of cliffs, round one enormous pine.
import './src/cuts/browser.ts';
import { Color, type Mesh } from 'three';
import { defineZone, surface } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { groundMaterial } from './shaders/ground.ts';
import { grade, HAZE, sky } from './shaders/sky.ts';
import { SUN_COLOR, SUN_DIR, texPair, pending } from './src/cuts/gfx.ts';
import { bed } from './src/bed.ts';
import { bareGround } from './src/bare.ts';
import { cover } from './src/cover.ts';
import { crown } from './src/crown.ts';
import { forest } from './src/forest.ts';
import { dress } from './src/ground.ts';
import { heart } from './src/heart.ts';
import { hollow } from './src/hollow.ts';
import { lids } from './src/lids.ts';
import { mines } from './src/mines.ts';
import { sites } from './src/sites.ts';
import { town } from './src/town.ts';
import { rides } from './src/rides.ts';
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
  // Its weather stands still at the little cloud its day begins with, as in the sky: that takes a tenth of the sun and opens the eye by a hundredth.
  const cloud = 0.18 * 0.81;
  zone.sun({ towards: SUN_DIR.toArray(), colour: SUN_COLOR, intensity: 5.6 * (1 - 0.62 * cloud) });
  zone.ambient(light(0.57, 0.66, 0.72), light(0.24, 0.2, 0.1), 1.6);
  zone.ambient(light(0.62, 0.7, 0.84), light(0, 0, 0), 0.85);
  zone.sky({ zenith: light(0.3, 0.5, 1.0), horizon: light(0.72, 0.8, 0.8), ground: light(...HAZE), shader: surface(sky) });
  // The room's haze thins with height by e every 50 m and never quite ends; this is its density split the same way.
  // Towards the sun it turns warm. The room adds two lobes there, s^8 * 0.5 + s^32 * 0.8; this one lies within a tenth of their sum.
  zone.fog({ colour: light(...HAZE), density: 0.0024, low: { density: 0.00426, height: 50 }, sun: { colour: light(1.89, 1.44, 1), power: 15 }, beyond: 1 });
  zone.halo(light(0.6, 0.62, 0.55));
  zone.exposure(1.36 * (1 + 0.08 * cloud));
  zone.glow(0.085);
  zone.grade(grade(0.96));
  // Its own shaders give what stands in the shade this part of the sky's light back: the cook dims it more than the room does. In what it paints
  // the cook has that too, but for plants: it can't know what they will stand under.
  zone.view([-14, 225.5, -10], -2.313, -0.077); zone.music(112.9411875);
  // The room's crags are plain blocks with the granite laid on by place, from three sides, and moss where they face up.
  zone.cliffs({ rock: 'granite 1' });
  zone.underfoot('pine_ground', 'pine_heartwood');
  // Up to 250 m towards the sun things throw a live shadow: the bare wood of a giant tree 296 m away would lay the path at the cabin in the dark.
  // The room's own picture ends at 271 there. With 280 the giant's shade came in behind one who walks 20 m on towards it; with 250 not within 40.
  zone.hero('hunter'); zone.look({ back: 0.75, lampFade: 1.6, sunShadows: true, shadowsFrom: 250, shafts: 1.3 });
  // The world's air (`air: { far: 1, light: 1, mist: 1 }`) stays out: the wood's haze and light are to stay as they are online.
  zone.mustHave('shade', 'hides');
  // The room's plain light that nothing dims, and the dark corners of its last step, fitted to its own formula. Not decided yet: only with ?looks=1.
  zone.tryLook({ shade: 'undimmed', frame: { dark: 0.288, from: 0.15 } });

  const maps = { need: texPair('ground_needles'), moss: texPair('ground_moss'), dirt: texPair('ground_dirt'), rock: texPair('rock_mossy') };
  await Promise.all(pending);
  zone.ground((x, z) => Terrain.heightAt(x, z), {
    step: 2, surface: 'grass', name: 'forest floor',
    material: groundMaterial({ needA: maps.need.map, needN: maps.need.nra, mossA: maps.moss.map, mossN: maps.moss.nra, dirtA: maps.dirt.map, dirtN: maps.dirt.nra, rockA: maps.rock.map, rockN: maps.rock.nra, ...bed() }),
  });
  dress(zone);
  // The two ways down into the mines are holes in the land.
  zone.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.geometry.getAttribute('splat')) cutHoles(m.geometry, LAND_HOLES); });
  await water(zone);
  zone.mount('elk', { where: ['land'] });
  // The river and its pond. The mines go under them.
  zone.water.add({ high: waterLevel, bed: groundHeight });
  const giant = await heart(zone) + await crown(zone);
  const built = await sites(zone);
  const elves = await town(zone), dwarves = await mines(zone), wood = await hollow(zone);
  const told = await forest(zone); cutRoots(zone.scene);
  const bare = bareGround(zone.scene, (name) => /^(sites|town|hollow) (?!granite|rock_mossy)/.test(name), (x, z) => zone.heightAt(x, z), (x, z) => inHole(x, z, zone.heightAt(x, z))), floor = await cover(zone, bare);
  await rides(zone);
  const covered = lids(zone);
  console.log(`forest: ${told.left} of ${told.trees} trees; ${(told.before / 1e6).toFixed(1)} million triangles in the room, ${(told.after / 1e6).toFixed(1)} million here; the giant tree ${giant.toLocaleString('en')}`);
  console.log(`places: ${built.triangles.toLocaleString('en')} triangles in ${built.pieces} pieces, ${built.lamps} lamps`);
  console.log(`town: ${elves.triangles.toLocaleString('en')} triangles in ${elves.pieces} pieces, ${elves.lamps} lamps, ${elves.solids} solid shapes`);
  console.log(`mines: ${dwarves.rock.toLocaleString('en')} triangles of rock and ${dwarves.props.toLocaleString('en')} of what stands in them, in ${dwarves.pieces} pieces`);
  console.log(`lids: ${covered} flat pieces of stone that nobody sees, in clefts between the cliffs`);
  console.log(`hollow: ${wood.triangles.toLocaleString('en')} triangles in ${wood.pieces} pieces`);
  console.log(`cover: ${floor.rocks} rocks, ${floor.wood} stumps, logs, branches and roots, ${floor.cliffs} cliff pieces, ${floor.ferns} ferns, ${floor.grass} tufts; ${floor.past} pieces left out for reaching past the edge; nothing grows on ${Math.round(bare.spots / 4)} m2 that are built on or open`);

  for (const text of [
    'haze: in the room its colour also grows up to a third brighter with height',
    'light shafts, vignette, grain and lens fringes: they depend on the place on screen',
    'bloom: here only light brighter than white glows; in the room it starts below that',
    'the soft second sun from behind became part of the light from above',
    'the motes: bright specks that float round whoever walks here, out of doors and in the hollow',
    'the lamps on the crown floor light the wood round them, but not what walks or flies past',
    'trees past the edge: the room plants on to 330 m so that the forest never ends; the zone stops at 250 m',
  ]) zone.loss(text);
});
