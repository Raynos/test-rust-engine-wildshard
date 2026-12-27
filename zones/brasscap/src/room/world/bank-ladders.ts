// Ways out of the Sorrow. All along it the banks have a band four metres high
// too steep to walk, and whoever went in at Rosa's had to wade to Perdition to
// get out. So people have leaned ladders on the banks: here is where. Pure
// data, not read by the bake; places/banks.ts builds them, game/ladders.ts
// climbs them, and bank-ladders.world.test.ts walks from the water to the top.
import { LADDERS } from './houses.ts';
import type { Ladder } from './houses.ts';
import type { P3 } from './spline.ts';

/** A ladder that leans: `over` is how far its head lies from its foot, m along x and z. */
export interface Leaning extends Ladder {
  over: readonly [number, number];
}

/** The feet of a wader (game/wade-logic.ts): the ladders stand in the water, since nobody can stand on the bank. */
const WADING = 7.05;

/** A point on the bank, the way up from it, and where along that way the foot and the head stand, m; the head's height. */
const SPOTS: readonly (readonly [id: string, at: [number, number], up: [number, number], foot: number, head: number, y1: number])[] = [
  // under Rosa's camp, both ways off the point
  ['rosa', [325.8, 288.0], [2.4, 1.8], -4.8, 3.0, 16.13],
  ['rosa_up', [331.8, 282.0], [3.0, 0.6], -5.45, 3.8, 16.1],
  // the south bank, down-river from her
  ['south_1', [301.8, 306.0], [2.4, 1.8], -7.65, 3.6, 16.2],
  ['south_2', [275.4, 318.0], [3.0, 1.2], -5.05, 4.2, 16.25],
  // (under the riders of Widow's Bend)
  ['south_4', [237.6, 338.4], [2.4, 5.4], -0.6, 6.2, 17.25],
  ['south_3', [159.6, 336.0], [-3.6, 1.8], -8.9, 4.4, 16.6],
  // the north bank, from the Halt's side
  ['north_1', [298.2, 274.8], [-1.2, -1.8], -5.75, 3.0, 16.1],
  ['north_2', [270.0, 289.2], [-0.6, -2.4], -6.2, 3.8, 16.1],
  ['north_3', [222.0, 300.6], [-1.8, -1.2], -7.1, 2.4, 16.7],
  ['north_4', [178.8, 310.2], [-1.8, -2.4], -8.05, 2.5, 16.7],
  // (beside Ma Hobb's wharf: whoever was thrown off it had 95 m of steep bank and no way back up to her)
  ['hobb', [100.8, 326.2], [-1.8, -2.4], -5.0, 2.5, 16.88],
  // up-river
  ['up_1', [349.8, 252.6], [1.2, 2.4], -7.15, 3.7, 16.2],
  ['up_3', [333.0, 198.6], [-1.8, -1.8], -6.1, 3.7, 16.1],
  ['up_4', [366.0, 140.4], [-1.8, -0.6], -5.9, 2.4, 16.6],
  ['up_5', [397.8, 150.0], [2.4, 1.8], -6.2, 3.1, 16.6],
  ['up_6', [471.7, 147.0], [0.957, 2.31], -4.0, 4.5, 16.82],
  // (the far ends, by the edges of the map)
  ['west', [47.2, 400.2], [1.77, 1.77], -4.24, 4.76, 16.76],
];

export const BANK_LADDERS: readonly Leaning[] = SPOTS.map(([id, [x, z], up, s0, s1, y1]) => {
  const L = Math.hypot(...up);
  const [ux, uz] = [up[0] / L, up[1] / L];
  const on = (s: number, y: number): P3 => [x + ux * s, y, z + uz * s];
  // (he goes up a hand off the rungs, and steps off half a metre past the head)
  const [cx, , cz] = on(s0 - 0.34, 0);
  return {
    id: `bank_${id}`,
    x: cx,
    z: cz,
    y0: WADING,
    y1,
    yaw: Math.atan2(ux, uz),
    bottom: on(s0, WADING),
    top: on(s1 + 0.5, y1),
    over: [ux * (s1 - s0), uz * (s1 - s0)],
  };
});

/** Every ladder there is to climb. */
export const CLIMBABLE: readonly (Ladder & { over?: readonly [number, number] })[] = [...LADDERS, ...BANK_LADDERS];

/** Where on it the climber is with his boots at `y`. */
export function along(l: Ladder & { over?: readonly [number, number] }, y: number): [x: number, z: number] {
  if (!l.over) return [l.x, l.z];
  const u = Math.min(1, Math.max(0, (y - l.y0) / (l.y1 - l.y0)));
  return [l.x + l.over[0] * u, l.z + l.over[1] * u];
}
