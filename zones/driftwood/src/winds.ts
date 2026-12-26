// The ways up out of the Dry Deep, as the room has them: its risers, and the root lift to Castaway Camp. The room: game/traversal.ts.
// A riser there holds whoever is in it to its middle, so here each is a stream and not a lift, which lets go of who keeps on walking.
import type { Winds } from '@engine2/sdk';
import { CEIL, SEA } from '../shaders/common.ts';
import type { GameWorld } from './room/world/world.ts';
import { lifts, risers } from './rises.ts';
import { PITS } from './pits.ts';

type P3 = [number, number, number];
/** On the ground a stream takes only who goes its way, so one begins on each side of a riser's foot, as many metres out as the floor is level enough. */
const SIDES = 8, OUT = [8, 6, 4];
/** Metres that the floor there may be higher than the foot, and lower: from below a ledge the air lifts people up to it. */
const HIGHER = 4, LOWER = 20;
/** Metres over the ground at which a way ends, and in the water, and how far round that nothing stands higher: who steers to the side is so far off. */
const OVER = 1.8, FLOATS = 5, ROUND = 5;
/** Metres a second at which it lets go; and in the root lift, where the room takes 8 seconds and holds its rider fast. */
const LETS = 5, LIFT = 22, PAST = 12;
/** So much rock over a riser, in metres, and it blows harder, to its end: nobody should be in the dark for long. */
const LONG = 40, HARD = 34, AWAY = 14;
/** The road over the sea lies up to 8 m over the land, and none of these ways ends under it. */
const ROAD = 14;

export function winds(to: Winds, world: GameWorld): void {
  const land = world.terrain, top = (x: number, z: number): number => Math.max(land.upperRawAt(x, z), CEIL);
  const inRock = ([x, y, z]: P3): boolean => y < top(x, z) - 3 && y > land.rootAt(x, z) - 1 && top(x, z) > CEIL + 1;
  /** Where one comes out over land or in the water over it. */
  const over = (x: number, z: number): P3 => { let y = top(x, z); for (let k = 0; k < 8; k++) y = Math.max(y, top(x + Math.cos(k / 4 * Math.PI) * ROUND, z + Math.sin(k / 4 * Math.PI) * ROUND)); return [x, y < SEA - FLOATS - 2 ? Math.max(y + FLOATS, CEIL + 10) : Math.max(y, SEA - 1) + OVER, z]; };
  /** The nearest such place from the ceiling over a riser. Straight up, if that is no further than any other. */
  const out = (x: number, z: number): P3 => {
    let best = over(x, z), least = best[1] - CEIL;
    for (let r = 2; r < least; r += 2) for (let k = 0; k < 48; k++) {
      const p = over(x + Math.cos(k / 24 * Math.PI) * r, z + Math.sin(k / 24 * Math.PI) * r), far = Math.hypot(r, p[1] - CEIL);
      if (far < least - 2 && Math.max(Math.abs(p[0]), Math.abs(p[2])) < 235 && Math.min(Math.abs(p[0]), Math.abs(p[2])) > ROAD) { best = p; least = far; }
    }
    return best;
  };
  const rise = (name: string, foot: P3, up: P3[], radius: number, speed: number, lets = LETS): void => {
    let mouths = 0;
    for (let k = 0; k < SIDES; k++) {
      const a = k / SIDES * Math.PI * 2, mouth = OUT.map((r): P3 => { const x = foot[0] + Math.cos(a) * r, z = foot[2] + Math.sin(a) * r; return [x, land.lowerAt(x, z), z]; }).find(([, y]) => y < foot[1] + HIGHER && y > foot[1] - LOWER);
      if (!mouth) continue;
      const [x, y, z] = mouth;
      to.stream(`${name} ${k + 1}`, { along: [[x, y + 1, z], [foot[0] + Math.cos(a) * 2, y + 1.6, foot[2] + Math.sin(a) * 2], [foot[0], Math.max(y, foot[1]) + 5, foot[2]], ...up], radius, speed, lets }); mouths++;
    }
    if (!mouths) throw new Error(`nobody can walk into ${name}: its foot stands on a ledge on all sides`);
    let last: P3 = [foot[0], foot[1] + 4, foot[2]], n = 0;
    for (const p of up) {
      const long = Math.hypot(...p.map((v, i) => v - last[i]!));
      for (let m = 0; m < long; m += 4) { const q = last.map((v, i) => v + (p[i]! - v) * m / long) as P3; if (inRock(q)) to.dark(`${name} ${++n}`, { at: [q[0], q[1] - 4, q[2]], top: Math.min(q[1] + 4, top(q[0], q[2]) - 2.5), radius: 4 }); }
      last = p;
    }
  };
  for (const r of risers(land)) {
    const foot: P3 = [r.x, r.floorY, r.z];
    if (r.water || r.topY > CEIL) { rise(r.id, foot, [[r.x, r.topY, r.z]], r.r, r.speed); continue; }
    const end = out(r.x, r.z), hard = Math.hypot(end[0] - r.x, end[1] - CEIL, end[2] - r.z) > LONG;
    rise(r.id, foot, [[r.x, CEIL - 5, r.z], end], r.r, hard ? HARD : r.speed, hard ? AWAY : LETS);
  }
  for (const l of lifts(land)) {
    // It ends soon after it is out of the rock. In its last 15 m a stream takes nobody new, and it shouldn't take who jumps at the camp.
    const p = l.path.map((q): P3 => [q.x, q.y, q.z]), up: P3[] = []; let past = 0;
    for (let i = 1; i < p.length && past < PAST; i++) {
      const a = p[i - 1]!, b = p[i]!, long = Math.hypot(...b.map((v, k) => v - a[k]!)); let m = 0;
      for (; m < long && past < PAST; m += .5) { const q = a.map((v, k) => v + (b[k]! - v) * m / long) as P3; past = q[1] > SEA - 4 && !inRock(q) ? past + .5 : 0; }
      up.push(past < PAST ? b : over(a[0] + (b[0] - a[0]) * m / long, a[2] + (b[2] - a[2]) * m / long));
    }
    rise(`lift ${l.id}`, p[0]!, up, 4, LIFT);
  }
  // Nothing leads out of the pits. In the room a spring of air comes to whoever is stuck there for 5 s (game/wayOut.ts); here they are back where they fell in after 4.
  PITS.forEach(([x, y, z, radius, high], k) => to.lost(`pit ${k + 1}`, { at: [x, y, z], radius, high }));
}
