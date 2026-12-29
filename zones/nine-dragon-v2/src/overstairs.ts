// Balconies of the plain city's fronts that hang across a main way's stairs, in the way of whoever walks there. The room draws them without a body, so people walked through their floor and rail.
// Such a balcony becomes a window of the size its neighbours have; the wall, its colours and the room behind it stay.
import { Matrix4 } from 'three';
import ways from '../assets/ways.json' with { type: 'json' };
import { MIDDLE } from '../shaders/common.ts';
import { broad, clearOf, type Line } from './bodies.ts';
import { plainer } from './dressed.ts';
import { room } from './room.ts';

/** m: the middle of the way, to each side: a body's own breadth */
const BODY = .3;
/** so much up or down for each metre makes a stair. m: a balcony further off than this can't reach it */
const STEEP = .15, REACH = 3.2;
/** the window that comes instead: m */
const WIDE = 1.13, HIGH = 1.2, SILL = 1.3;

/** the main ways' stairs, in the room's metres */
export const stairs = (of: Iterable<Line>): Line[] => [...of].flatMap((w) => w.slice(1).flatMap((b, i) => { const a = w[i]!; return Math.abs(b[1] - a[1]) > STEEP * Math.hypot(b[0] - a[0], b[2] - a[2]) ? [[a, b]] : []; }));
const main = stairs(Object.values(ways as unknown as Record<string, [number, number, number][]>).map((w) => w.map(([x, y, z]) => [x, y + MIDDLE, z] as const)));
const clear = clearOf(main, BODY), known = new Map<string, any>();

/** m from a point to the nearest of these lines */
function off(p: readonly number[], lines: readonly Line[]): number {
  let best = Infinity; for (const [a, b] of lines as [Line[number], Line[number]][]) { const u = [0, 1, 2].map((i) => b[i]! - a[i]!), t = Math.min(1, Math.max(0, [0, 1, 2].reduce((s, i) => s + (p[i]! - a[i]!) * u[i]!, 0) / (u.reduce((s, v) => s + v * v, 0) || 1))); best = Math.min(best, Math.hypot(...[0, 1, 2].map((i) => p[i]! - a[i]! - u[i]! * t))); } return best;
}
/** This bay of front `f` as the city has it: a balcony across a stair as a window, all others as they are */
export function bayOf(f: any, b: any): any {
  if (b.fill?.is !== 'balcony') return b;
  const [x, y] = room.jointOf(b), m = new Matrix4().makeRotationY(f.turn * Math.PI / 180).setPosition(f.at[0], f.at[1], f.at[2]).multiply(new Matrix4().makeTranslation(x, y, 0)), at = m.elements.slice(12, 15); if (off(at, main) > REACH) return b;
  const key = at.map((v) => Math.round(v * 20)).join(' '); let is = known.get(key); if (is === undefined) {
    plainer(); const block = new room.Block(); room.fillerOf('balcony')(block, b.fill, b, { level: 0, deep: .3, out: f.reach, up: b.y, street: !!b.walk, phone: false, wall: { scan: 'plain', tint: [0, 0, 0] } }); known.set(key, (is = !broad(block, 'balcony', m).every(clear)));
  }
  if (!is) return b; const wide = Math.min(WIDE, b.wide * .5);
  return { ...b, fill: { is: 'window', kind: 'barred', behind: b.fill.behind }, hung: b.hung.filter((o: any) => o.is === 'pipe'), hole: { x: (b.wide - wide) / 2, y: SILL, wide, high: Math.min(HIGH, b.high - SILL - .3) } };
}
/** how many became windows so far */
export const turned = (): string[] => [...known].flatMap(([k, is]) => (is ? [k.split(' ').map((v, i) => +v / 20 - (i === 1 ? MIDDLE : 0)).map((v) => v.toFixed(1)).join()] : []));
