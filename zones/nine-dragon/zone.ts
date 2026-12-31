// Nine Dragon V1: nine cities stacked in one 500 m cube, joined by great wells, at blue hour.
import { Color, Group } from 'three';
import { defineZone, image, type Space, type Zone } from '@engine2/sdk';
import source from './source.json' with { type: 'json' };
import { buildCity } from './src/city.ts';
import { looks, openSky } from './src/looks.ts';
import { cableCar, hoverboards, monorail, throatLifts, veinLift } from './src/rides.ts';
import { ceilY, floorY, LEVEL_COUNT, LEVELS, SLAB_T, WELLS, wellPierces, WORLD_HALF as H } from './src/room/core/constants.ts';
import { THEMES } from './src/room/world/theme.ts';
import { travel } from './src/travel.ts';
import { FOG_FIT, gradeOf, LIFT, mistShare } from './shaders/common.ts';

const rgb = (hex: number): [number, number, number] => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const colour = (v: readonly number[]): Color => new Color(v[0], v[1], v[2]);
const nameOf = (level: number): string => `level-${level}`;

/** One level's light and air. The shaders do their own lighting from these, in the original's numbers. */
function air(space: Space, level: number): void {
  const t = THEMES[level], fog = rgb(t.fog), neon = rgb(t.skyGlow), seen = colour(gradeOf(fog.map((v, i) => v + neon[i] * 0.02)));
  space.sun({ towards: [0.35, 0.8, 0.45], colour: colour(rgb(t.key)) });
  space.ambient(colour(rgb(t.sky)), colour(rgb(t.groundLight)));
  space.sky({ zenith: t.skyTop, horizon: t.skyHorizon, ground: t.fog, shader: openSky() });
  space.fog({ colour: seen, density: t.fogDensity * FOG_FIT });
  space.halo(seen);
  space.glow(0.85);
  space.mist(240, mistShare(t.fogDensity));
}

export default defineZone({ slug: 'nine-dragon', name: 'Nine Dragon', seed: 9, source: source.commit, ground: 0 }, async (zone) => {
  // (the kit has no travel version any more, so `travel.on` stays off)
  // NINE_DRAGON_LEVELS=5,6 builds only those, for quick looks.
  const only = process.env.NINE_DRAGON_LEVELS?.split(',').map(Number);
  const letters = image('textures/signs.png', { srgb: false, wrap: 'clamp' }), city = await buildCity(letters, only);
  zone.swapMaterials(looks(city.neon, letters));
  air(zone, 5);
  for (const { level, groups, solids } of city.levels) {
    const y0 = floorY(level) - SLAB_T - LIFT, y1 = (level < LEVEL_COUNT ? ceilY(level) : floorY(level) + 100) - LIFT;
    zone.space(nameOf(level), { box: [-H, y0, -H, H, y1, H] }, (space) => {
      air(space, level);
      const world = new Group();
      world.name = LEVELS[level - 1].name;
      world.position.y = -LIFT;          // street level 5 is the zone's road height
      world.add(...groups, solids);
      space.add(world);
      if (level === 7) monorail(space, world);
      if (level === 5) { cableCar(space, world); if (travel.on) throatLifts(space, world); }
      if (level === 9) veinLift(space, world);
    });
  }
  openings(zone, city.levels.map((l) => l.level));
  zone.spawn([0, 0.2, 104], 0);
  if (travel.on) {
    hoverboards(zone);
    zone.route('dragon road north', { from: 'north', to: 'south', width: 12, points: [[0, 0, -H], [0, 0, 0], [0, 0, H]] });
    zone.route('dragon road west', { from: 'west', to: 'east', width: 12, points: [[-H, 0, 0], [0, 0, 0], [H, 0, 0]] });
  }
  zone.loss('people, quests, enemies, shops, rain and steam were left behind');
  zone.loss('sharp reflections on wet stone (the original traced them on screen), film grain and the dark frame round the picture');
});

/** The wells join level to level, and all four sides of every level are open to the air. */
function openings(zone: Zone, levels: number[]): void {
  for (const level of levels) {
    const low = floorY(level) - LIFT, high = (level < LEVEL_COUNT ? ceilY(level) : floorY(level) + 60) - LIFT;
    if (levels.includes(level - 1)) for (const w of WELLS) {
      if (!wellPierces(w, level)) continue;
      zone.opening({ from: nameOf(level - 1), to: nameOf(level), quad: [[w.x - w.r, low, w.z - w.r], [w.x + w.r, low, w.z - w.r], [w.x + w.r, low, w.z + w.r], [w.x - w.r, low, w.z + w.r]] });
    }
    for (const [ax, az, bx, bz] of [[-H, H, H, H], [H, H, H, -H], [H, -H, -H, -H], [-H, -H, -H, H]]) zone.opening({ from: 'outside', to: nameOf(level), quad: [[ax, low, az], [bx, low, bz], [bx, high, bz], [ax, high, az]] });
    if (level === LEVEL_COUNT) zone.opening({ from: 'outside', to: nameOf(level), quad: [[-H, high, -H], [H, high, -H], [H, high, H], [-H, high, H]] });
  }
}
