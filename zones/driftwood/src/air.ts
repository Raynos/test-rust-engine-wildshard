// What carries somebody here: the risers from the Dry Deep's floor up through its water ceiling, Emberpeak's vents, the root lifts between the Deep and
// the islands, both ways, the lines between the islands, and the rivers in the sea. The room asks for a key at a lift and a line; here one jumps in, as into any stream.
import type { Winds } from '@engine2/sdk';
import { CEIL } from '../shaders/common.ts';
import { CURRENTS } from './currents.ts';
import { KEEP_RISER, type Travels } from './ways.ts';

/** Metres a second on a root lift, how wide it is, and what it lets go with. (The room does 28 to 34, on rails. Air loses somebody in the bends at that.) */
const LIFT = { speed: 20, wide: 2, lets: 3 } as const;
/** Hands hang this far under a cable, and it takes hold this near to its line. Where one is lifted up a mast first, that keeps people a metre off, so it reaches further. */
const HANGS = 1.9, REACH = 1.6, REACH_UP = 2.4;

type P = readonly [number, number, number];
const p3 = (v: { x: number; y: number; z: number }): P => [v.x, v.y, v.z];

/** The same way with its corners rounded, from so many metres before each: in a sharp bend air loses whoever it carries. */
function rounded(line: readonly P[], from = 6): P[] {
  const at = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], far = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), out: P[] = [line[0]!];
  for (let i = 1; i < line.length - 1; i++) {
    const [a, b, c] = [line[i - 1]!, line[i]!, line[i + 1]!], s = at(b, a, Math.min(.45, from / far(a, b))), e = at(b, c, Math.min(.45, from / far(b, c)));
    for (let k = 0; k <= 5; k++) out.push(at(at(s, b, k / 5), at(b, e, k / 5), k / 5));
  }
  return [...out, line.at(-1)!];
}

export function air(winds: Winds, travel: Travels): void {
  for (const c of CURRENTS) winds.stream(`${c.id} river`, { along: c.round ? [...c.points, c.points[0]!] : c.points, radius: c.radius, speed: c.speed });
  // (one that would run up into an island's root ends under it, and leads nowhere)
  for (const r of travel.risers) if (r.water || r.topY > CEIL) winds.lift(r.id, { at: [r.x, r.floorY, r.z], top: r.topY, radius: r.r, speed: r.speed });
  // The Keep's own lets nobody go over the hole they came up through: the room flings them out over its wall, 18 m a second, into the bowl's water.
  { const { x, z, r, y0, speed } = KEEP_RISER; winds.stream('riser_keep_eye', { along: rounded([[x, y0 - 1, z], [x, 3, z], [x - 36, 1, z]], 12), radius: r, speed, lets: 14 }); }
  for (const v of travel.vents) winds.lift(v.id, { at: [v.x, v.y0, v.z], top: v.y1, radius: v.r, speed: v.speed });
  for (const l of travel.lifts) {
    const up = rounded(l.path.map(p3));
    winds.stream(`${l.id} root lift up`, { along: up, radius: LIFT.wide, speed: LIFT.speed, lets: LIFT.lets });
    winds.stream(`${l.id} root lift down`, { along: up.slice().reverse(), radius: LIFT.wide, speed: LIFT.speed, lets: LIFT.lets });
  }
  for (const z of travel.zips) {
    const cable = z.cable.map((c): P => [c.x, c.y - HANGS, c.z]), climb = z.climb?.map(p3) ?? [];
    winds.stream(z.id, { along: rounded([...climb, ...cable], 2), radius: climb.length ? REACH_UP : REACH, speed: (z.speed + z.maxSpeed) / 2, lets: z.speed });
  }
}
