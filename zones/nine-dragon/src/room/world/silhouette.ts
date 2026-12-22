import type { LevelCtx } from './ctx.ts';
import { WORLD_HALF as H } from '../core/constants.ts';

/** Metres that each block stays inside its house: upper floors stand back by up to 0.9 m. And below its roof. */
const INSIDE = 1, UNDER_ROOF = 0.4;

/**
 * What is left of a level once its houses have left: a plain block in each house, so nobody sees it near by. From
 * outside only the outer 60 m of a level show, and the towers behind; of the level under the open sky all shows. The light
 * of the signs is on the blocks, as on every wall.
 */
export function silhouette(c: LevelCtx): void {
  if (c.g.hidden) return;
  // What stands on the street and is as large as a house.
  const houses = c.colliders.filter((b) => b.y - b.hy < c.y0 + 1 && b.hy >= 3 && Math.min(b.hx, b.hz) >= 3);
  const covers = (a: typeof houses[0], b: typeof houses[0]): boolean => a.rotY === 0 && b.rotY === 0 && a.hy >= b.hy - 0.1 && Math.abs(a.x - b.x) + b.hx <= a.hx + 0.1 && Math.abs(a.z - b.z) + b.hz <= a.hz + 0.1;
  houses.forEach((b, n) => {
    if (houses.some((a, k) => k !== n && covers(a, b) && !(covers(b, a) && k > n))) return;
    const deep = H - Math.max(Math.abs(b.x) + b.hx, Math.abs(b.z) + b.hz), h = Math.min(c.y1, b.y + b.hy) - c.y0 - UNDER_ROOF;
    if (c.level < 9 && deep > 60 && h < 33) return;
    const paint = c.theme.walls[n % c.theme.walls.length];
    c.g.stay(() => c.g.box('facade', b.x, c.y0 + h / 2, b.z, (b.hx - INSIDE) * 2, h, (b.hz - INSIDE) * 2, paint, { rotY: b.rotY, params: [1 + n % 900, c.theme.litFrac, 0, 0], v0: c.y0, skip: 32 }));
  });
}
