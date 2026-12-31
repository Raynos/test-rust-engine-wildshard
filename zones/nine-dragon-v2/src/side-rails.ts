// The bodies of the railings that close a gap beside a way. The import (tools/the-city.ts) brings what one sees of them; the room keeps their bodies in a list of its own, and without it people ran through 132 pieces of drawn railing, most of them over a drop.
import lines from '../assets/side-rails.json' with { type: 'json' };
import type { Box } from './solids.ts';

type V3 = readonly [number, number, number];
/** m, as the room has it (its src/zone/city/side-rails.ts): how high, and how high where it climbs; half as thick; so far its ends reach into what stands there */
const HIGH = 1.1, STEEP = 1.4, THIN = .05, INTO = .04;
/** One straight piece, from floor to floor: a box where it is level, a leaning one with upright ends where it climbs */
export function railBody(p: V3, q: V3): Box {
  const flat = Math.hypot(q[0] - p[0], q[2] - p[2]), ux = (q[0] - p[0]) / flat, uz = (q[2] - p[2]) / flat, up = Math.abs(q[1] - p[1]), high = up < .1 ? HIGH : STEEP;
  const a = [p[0] - ux * INTO, p[1], p[2] - uz * INTO], b = [q[0] + ux * INTO, q[1], q[2] + uz * INTO], x = (p[0] + q[0]) / 2, y = (p[1] + q[1] + high) / 2, z = (p[2] + q[2]) / 2, box: Box = { x, y, z, hx: flat / 2 + INTO, hy: (high + up) / 2, hz: THIN, yaw: Math.atan2(-uz, ux), tone: 'wall' };
  if (up < .1) return box;
  return { ...box, yaw: 0, hx: Math.abs(b[0]! - a[0]!) / 2 + THIN * Math.abs(uz), hz: Math.abs(b[2]! - a[2]!) / 2 + THIN * Math.abs(ux), hull: [a, b].flatMap((v) => [0, high].flatMap((h) => [1, -1].flatMap((s) => [v[0]! - uz * THIN * s - x, v[1]! + h - y, v[2]! + ux * THIN * s - z]))) };
}
/** `theirs`: the room's own list. `more`: pieces from post to post that are drawn, and have no body in the room's lists either (counted in the finished city, 29 December 2026). In the room's metres */
export const sideRails = (): Box[] => ([...lines.theirs, ...lines.more] as unknown as V3[][]).flatMap((l) => l.slice(1).map((q, i) => railBody(l[i]!, q)));
