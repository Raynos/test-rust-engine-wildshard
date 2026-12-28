// The ways in that V2 lacks: its city floats in a gorge, and at the height of the roads only the south street reaches the edge of the square. Bridges in V2's own form (its bridge at z 142: a floor of 50 cm on a concrete
// girder of 5 m, with steel trusses to both sides) lead from the middle of the west and the east side to its first floors, and a deck joins the north road to the edge. Nothing of V2's moves for them.
import type { Quat, Solid } from './room.ts';

const FLOOR = 250;
/** surface and paint, as V2 has them */
const CAST = { as: 38, tint: 0 }, PAVED = { as: 18, tint: 3 }, STEEL = { as: 16, tint: 36 }, SHEET = { as: 19, tint: 11 };
const about = (axis: 0 | 1 | 2, a: number): Quat => { const s = Math.sin(a / 2); return { x: axis === 0 ? s : 0, y: axis === 1 ? s : 0, z: axis === 2 ? s : 0, w: Math.cos(a / 2) }; };
const by = (a: Quat, b: Quat): Quat => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });

/** From one place on the ground to another, `wide` m, its floor at `high` (from `from` to `to`). `deep`: m of girder under it; `rails`: which sides have one (1: to the right of the way) */
function bridge(from: readonly [number, number], to: readonly [number, number], { wide, high = [FLOOR, FLOOR], deep = 5, truss = true, rails = [-1, 1] }: { wide: number; high?: readonly [number, number]; deep?: number; truss?: boolean; rails?: readonly number[] }): Solid[] {
  const out: Solid[] = [], dx = to[0] - from[0], dz = to[1] - from[1], flat = Math.hypot(dx, dz), long = Math.hypot(flat, high[1] - high[0]), turn = by(about(1, -Math.atan2(dz, dx)), about(2, Math.atan2(high[1] - high[0], flat)));
  const ux = dx / flat, uz = dz / flat, rise = (high[1] - high[0]) / flat;
  /** `along`: m from its beginning, `up` over its floor, `side` to the right */
  const put = (along: number, up: number, side: number, size: readonly [number, number, number], paint: { as: number; tint: number }, lean = 0): void => { out.push({ x: from[0] + ux * along - uz * side, y: high[0] + rise * along + up, z: from[1] + uz * along + ux * side, hx: size[0] / 2, hy: size[1] / 2, hz: size[2] / 2, rot: lean ? by(turn, about(2, lean)) : turn, paint }); };
  const mid = flat / 2, half = wide / 2; put(mid, -.25, 0, [long, .5, wide], PAVED); if (deep) put(mid, -.5 - deep / 2, 0, [long, deep, wide], CAST);
  for (const s of rails) put(mid, .55, s * (half - .08), [long, 1.1, .12], SHEET);
  if (truss) for (const s of [-1, 1]) {
    const at = s * (half + .02); for (const up of [-.5, -4.6]) put(mid, up, at, [long, .72, .72], STEEL);
    const many = Math.max(1, Math.round(long / 5.1)), step = flat / many; for (let i = 0; i <= many; i++) { put(i * step, -2.55, at, [.4, 4.1, .4], STEEL); if (i < many) put((i + .5) * step, -2.55, at, [Math.hypot(step, 4.1), .48, .48], STEEL, Math.atan2(4.1, step) * (i % 2 ? -1 : 1)); }
  }
  return out;
}
/** (a hand's breadth under V2's own floors where they overlap, so that the two never fight for the same place) */
const UNDER = FLOOR - .012;
/** West: over 49 m of gorge to the lane between V2's two houses at x -195. East: over 52 m to its hall at x 198. North: the road there begins 8 m inside, and a gate house stands in its middle, so the deck is as wide as both ways round it. */
const WAYS: readonly Solid[] = [
  ...bridge([-250, -.5], [-201, -.5], { wide: 8, high: [UNDER, UNDER] }),
  ...bridge([250, -.5], [197.8, -.5], { wide: 8, high: [UNDER, UNDER] }),
  ...bridge([-1.4, -250], [-1.4, -241.6], { wide: 40, high: [UNDER, UNDER], deep: 3, truss: false }),
];
export const ways = (): Solid[] => [...WAYS];
