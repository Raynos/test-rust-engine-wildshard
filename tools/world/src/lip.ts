// Closes the slit between a zone's own land and the road's verge.
//
// The verge takes its height from the land a metre and a half in, smoothed, so at the border itself the two miss each
// other by up to half a metre, and even where they touch, two meshes that only touch let the sky through. The lip is a
// wall at the border from the verge to the land, whichever is higher, and a floor from its foot 1 m in under the land.
import { SIDE } from '../../../zones/roads/bend.ts';
import type { Side } from './solid.ts';

/** How far the floor reaches in under the land, and how far below it stays: at the border, and at its inner line. */
export const REACH = 1, UNDER = 0.1, DEEP = 0.3;
/** A wall stops here. What is further off is a rock overhead, or a pit that the zone has walls for. */
const UP = 1.5, DOWN = 12;
/** Points stand this far apart along the border, and closer where the land's edge isn't straight between them. */
const STEP = 2.5, HALVES = 2, STRAIGHT = 0.02;
/** The road's own end. Nothing may stand up here. */
const GATE = 5;

export interface Lip { pos: number[]; uv: number[]; tris: number[] }

/** `ring` is the height of the road piece's own edge, `ground` the top of the land at a place in the zone. */
export function lipFor(side: Side, ring: (along: number) => number, ground: (x: number, z: number) => number | null): Lip {
  const wide = side === 'west' || side === 'east', sign = side === 'west' || side === 'north' ? -1 : 1, held = (v: number): number => Math.max(0.02 - SIDE, Math.min(SIDE - 0.02, v));
  const place = (along: number, inwards: number): [number, number] => (wide ? [sign * (SIDE - inwards), along] : [along, sign * (SIDE - inwards)]);
  const land = (along: number, inwards: number): number | null => { const [x, z] = place(held(along), Math.max(0.02, inwards)); return ground(x, z); };

  const stops: number[] = [-SIDE], span = (a: number, b: number, more: number): void => {
    const ya = land(a, 0), yb = land(b, 0);
    const bent = [0.25, 0.5, 0.75].some((t) => { const y = land(a + (b - a) * t, 0); return y !== null && ya !== null && yb !== null && Math.abs(y - (ya + (yb - ya) * t)) > STRAIGHT; });
    if (more && bent) { span(a, (a + b) / 2, more - 1); span((a + b) / 2, b, more - 1); } else stops.push(b);
  };
  for (let s = -SIDE; s < SIDE; s += STEP) span(s, s + STEP, HALVES);

  /** The lowest land between the neighbours of a stop, from the border to the inner line. */
  const lowest = (i: number): number | null => {
    const from = stops[Math.max(0, i - 1)], to = stops[Math.min(stops.length - 1, i + 1)]; let low: number | null = null;
    for (let s = from; s <= to + 1e-6; s += 0.3125) for (let d = 0; d <= REACH; d += 0.25) { const y = land(s, d); if (y !== null && (low === null || y < low)) low = y; }
    return low;
  };
  const out: Lip = { pos: [], uv: [], tris: [] };
  // The verge's texture runs across the road and along it, from the middle of the road.
  const point = (along: number, inwards: number, y: number): number => { const [x, z] = place(along, inwards); out.uv.push(-sign * (31.25 + inwards), wide ? along : -along); return out.pos.push(x, y, z) / 3 - 1; };
  // Which way round a face goes depends on the side; `in` is towards the zone's middle.
  const face = (a: number, b: number, c: number, towards: 'up' | 'in' | 'out'): void => {
    const p = out.pos, u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-6) return;
    const facing = towards === 'up' ? n[1] : n[wide ? 0 : 2] * sign * (towards === 'in' ? -1 : 1);
    out.tris.push(a, ...(facing > 0 ? [b, c] : [c, b]));
  };
  const rows = stops.map((s, i) => {
    const y = ring(s), low = lowest(i), edge = land(s, 0);
    if (low === null || edge === null) return null;
    const foot = Math.max(Math.min(y, low) - UNDER, y - DOWN), top = Math.abs(s) <= GATE || edge <= y || edge > y + UP ? y : edge + STRAIGHT;
    return { top: point(s, 0, top), ring: point(s, 0, y), foot: point(s, 0, foot), deep: point(s, REACH, foot + UNDER - DEEP) };
  });
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (!a || !b) continue;
    face(a.ring, b.ring, a.foot, 'in'); face(b.ring, b.foot, a.foot, 'in');
    face(a.ring, b.ring, a.top, 'out'); face(b.ring, b.top, a.top, 'out');
    face(a.foot, b.foot, a.deep, 'up'); face(b.foot, b.deep, a.deep, 'up');
  }
  return out;
}
