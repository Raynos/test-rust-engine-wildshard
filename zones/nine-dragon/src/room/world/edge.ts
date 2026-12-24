import { CORNICE, onRoad, ROAD_AIR, travel } from '../../travel.ts';
import { SLAB_T, WORLD_HALF as H } from '../core/constants.ts';
import type { LevelCtx } from './ctx.ts';
import { HIDE, hue, mul } from './geo.ts';

/** Metres: one bay of the beam under the lip, one of the parapet, how high that is, and how far it stands in from the edge. */
const BAY = 12.5, PANEL = 6.25, HIGH = 1.15, IN = 0.35;
/** Side of the columns that stand at a level's corners, and of the posts beside its avenues. */
const CORNER = 2.6, POST = 1.1, AVENUE = 8.7;

/**
 * The finished edge of a level in the travel version, where a stranger comes past it (the original's streets just stopped):
 * a beam under the lip with brackets, a parapet with lamps wherever no house stands on the edge, a column at every corner and a
 * pair of posts at each avenue. Beam and parapet are copies of one bay. Street level has no parapet: there the road goes by.
 */
export function edge(c: LevelCtx): void {
  if (!travel.on) return;
  const stone = mul(c.theme.stone, 0.62), dark = mul(c.theme.stone, 0.4), glow = c.theme.neon[0][0], y = c.y0, look = `${hue(stone, glow)}`;
  for (const [ox, oz, rot] of [[-1, 1, 0], [1, 1, Math.PI / 2], [1, -1, Math.PI], [-1, -1, -Math.PI / 2]]) {
    // Along the side, and out of the city.
    const ax = Math.cos(rot), az = -Math.sin(rot), nx = Math.sin(rot), nz = Math.cos(rot), at = (s: number, d: number): [number, number] => [ox * H + ax * s - nx * d, oz * H + az * s - nz * d];
    for (let s = 0; s < 2 * H - 0.01; s += BAY) {
      const [x, z] = at(s, 0);
      c.g.place(`rail|lip|${look}`, { x, y, z, rot }, (q) => {
        q.box('solid', BAY / 2, -0.95, 0.09, BAY, 0.34, 0.18, stone, { skip: HIDE.back | HIDE.left | HIDE.right });
        q.box('solid', BAY / 2, -SLAB_T + 0.3, 0.09, BAY, 0.5, 0.18, dark, { skip: HIDE.back | HIDE.left | HIDE.right });
        for (const k of [0.25, 0.75]) q.box('solid', BAY * k, -SLAB_T / 2 - 0.5, 0.11, 0.55, SLAB_T - 1.3, 0.22, stone, { skip: HIDE.back | HIDE.top | HIDE.bottom });
      });
    }
    if (c.level !== 5) for (let s = 0; s < 2 * H - 0.01; s += PANEL) {
      // No parapet inside a house.
      if ([0.1, 0.5, 0.9].every((k) => { const [x, z] = at(s + PANEL * k, 1); return c.occAt(x, z) === 1; })) continue;
      const [x, z] = at(s, IN), [mx, mz] = at(s + PANEL / 2, IN);
      c.g.place(`rail|parapet|${look}`, { x, y, z, rot }, (q) => {
        q.box('solid', PANEL / 2, HIGH / 2, 0, PANEL, HIGH, 0.26, stone, { grad: 0.3, skip: HIDE.bottom | HIDE.left | HIDE.right });
        q.box('solid', PANEL / 2, HIGH + 0.06, 0, PANEL, 0.12, 0.42, mul(stone, 1.3), { skip: HIDE.left | HIDE.right });
        q.box('solid', 0, 0.8, 0, 0.5, 1.6, 0.5, mul(stone, 1.15), { grad: 0.25, skip: HIDE.bottom });
        q.box('neon', 0, 1.78, 0, 0.3, 0.32, 0.3, glow, { params: [1.8, 0, 0, 0], skip: HIDE.bottom });
        q.box('solid', 0, 1.99, 0, 0.52, 0.1, 0.52, dark);
      });
      c.col(mx, y + HIGH / 2, mz, PANEL, HIGH, 0.4, rot);
    }
    // The corner's column, and the posts at both sides of the avenue in the middle of this side.
    const top = (c.level < 9 ? c.y1 : y + CORNICE) - y, [kx, kz] = at(CORNER / 2 + 0.05, CORNER / 2 + 0.05);
    c.g.box('solid', kx, y + top / 2, kz, CORNER, top, CORNER, stone, { grad: 0.3, near: false, skip: HIDE.bottom });
    c.g.box('solid', kx, y + 1, kz, CORNER + 0.6, 2, CORNER + 0.6, dark, { near: false, skip: HIDE.bottom });
    c.col(kx, y + top / 2, kz, CORNER, top, CORNER);
    for (const side of [-1, 1]) {
      const [px, pz] = at(H + side * AVENUE, 0.9), tall = ROAD_AIR + 1.4;
      if (onRoad(c.level, px, pz)) continue;
      c.g.place(`rail|post|${look}`, { x: px, y, z: pz, rot }, (q) => {
        q.box('solid', 0, tall / 2, 0, POST, tall, POST, mul(stone, 1.1), { grad: 0.3, skip: HIDE.bottom });
        q.box('solid', 0, tall + 0.15, 0, POST + 0.5, 0.3, POST + 0.5, dark);
        q.box('neon', 0, tall + 0.65, 0, 0.7, 0.7, 0.7, glow, { params: [2.2, 0, 0, 0], skip: HIDE.bottom });
        q.box('solid', 0, tall + 1.08, 0, 1.0, 0.16, 1.0, dark);
      });
      c.col(px, y + tall / 2, pz, POST, tall, POST, rot);
    }
  }
}
