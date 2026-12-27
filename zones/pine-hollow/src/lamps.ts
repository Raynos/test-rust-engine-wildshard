// The zone's lamps. The room lights the five nearest to the eye; here all of them shine, but the page looks at a zone's first 255 only, and gives a
// cluster the first eight that reach it. So neighbours of one colour count as one lamp, and the strongest come first.
import { Color } from 'three';
import type { Zone } from '@engine2/sdk';
import type { Lamp } from './room/world/kit.ts';
import { groundHeight } from './room/world/layout.ts';

/** How many lamps the page looks at in a zone, in all its spaces together (`cull.wgsl`). */
const MOST = 255;
let placed = 0;
type One = Pick<Lamp, 'x' | 'y' | 'z' | 'intensity' | 'dist'> & { c: Color };

/** `join`: metres within which two lamps of one colour become one. `least`: weaker ones stay out, where the light is baked as well. `reach`: the furthest a lamp may shine. */
export function lampsOf(zone: Pick<Zone, 'light'>, lamps: readonly Lamp[], { join = 0, least = 0, reach = () => Infinity, ball }: { join?: number; least?: number; reach?: (l: One) => number; ball?: number } = {}): number {
  const list: One[] = [];
  for (const l of [...lamps].sort((a, b) => b.intensity * b.dist - a.intensity * a.dist)) {
    if (l.only || l.intensity < least) continue;
    // Firelight is pulled towards gold, as in the room's src/world/lamps.ts.
    const c = new Color(l.color), most = Math.max(c.r, c.g, c.b); c.setRGB(c.r + (most - c.r) * 0.3, c.g + (most * 0.86 - c.g) * 0.42, c.b + (most * 0.62 - c.b) * 0.42);
    const near = list.find((o) => Math.hypot(o.x - l.x, o.y - l.y, o.z - l.z) < join && Math.abs(o.c.r - c.r) + Math.abs(o.c.g - c.g) + Math.abs(o.c.b - c.b) < 0.25);
    if (!near) { list.push({ x: l.x, y: l.y, z: l.z, intensity: l.intensity, dist: l.dist, c }); continue; }
    const all = near.intensity + l.intensity, k = l.intensity / all;
    near.dist = Math.max(near.dist, l.dist) + Math.hypot(near.x - l.x, near.y - l.y, near.z - l.z) * 0.5;
    near.x += (l.x - near.x) * k; near.y += (l.y - near.y) * k; near.z += (l.z - near.z) * k; near.intensity = all;
  }
  const full = list.map((l) => ({ ...l, dist: Math.min(l.dist, reach(l)) })), short = uncrowded(full, ball);
  full.forEach((l, i) => zone.light({ at: [l.x, l.y, l.z], colour: l.c, intensity: l.intensity, range: short[i]! }));
  placed += list.length; return list.length;
}
/** A cluster gets the first eight lamps that reach it, whichever they are: a ninth leaves a hard edge where one cluster ends and the next begins. */
const TOGETHER = 8;
/** Metres that a cluster near the eye reaches out from its middle: no more than so many, and the mines' plain rock comes in larger ones. */
const BALL = 5;
/** So much of its reach a lamp keeps at least. */
const LEAST = 0.4;
/**
 * How far each lamp shines so that no more than `TOGETHER` reach a place: where more do, the one that gives the least light there ends before it. Its light
 * runs out as softly as before, only sooner, and none goes. Where that isn't enough the build stops.
 * Once the page chooses a cluster's lamps by how near they are, this can go: `dist` still is the full reach.
 */
export function uncrowded(lamps: readonly Omit<One, 'c'>[], ball = BALL): number[] {
  const range = lamps.map((l) => l.dist), off = (i: number, q: readonly number[]): number => Math.hypot(lamps[i]!.x - q[0]!, lamps[i]!.y - q[1]!, lamps[i]!.z - q[2]!), all = lamps.map((_, i) => i);
  // They crowd where a lamp hangs or halfway between two.
  const spots = all.flatMap((i) => all.slice(i).filter((k) => off(k, [lamps[i]!.x, lamps[i]!.y, lamps[i]!.z]) < lamps[i]!.dist + lamps[k]!.dist)
    .map((k) => { const [a, b] = [lamps[i]!, lamps[k]!]; return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2] as const; }));
  const light = (i: number, d: number): number => lamps[i]!.intensity * Math.max(0, 1 - (d / range[i]!) ** 4) ** 2 / Math.max(d * d, 1);
  for (;;) {
    let most: number[] = [], at: readonly number[] = [];
    for (const q of spots) { const here = all.filter((i) => off(i, q) < range[i]! + ball); if (here.length > Math.max(most.length, TOGETHER)) { most = here; at = q; } }
    if (!most.length) return range;
    const can = most.filter((i) => off(i, at) - ball > lamps[i]!.dist * LEAST).sort((a, b) => light(a, off(a, at)) - light(b, off(b, at)))[0];
    if (can === undefined) throw new Error(`${most.length} lamps shine on one place at ${at.map((v) => v.toFixed(1)).join(', ')}, and the page shows ${TOGETHER}. Join some of them.`);
    range[can] = off(can, at) - ball - 0.01;
  }
}
/** The furthest a lamp in the mines may shine: up to the land over it. The page doesn't ask in which space a lamp is, so it would light the forest floor from below. */
export function underLand(l: One): number {
  let r = l.dist;
  for (let x = -l.dist; x <= l.dist; x += 3) for (let z = -l.dist; z <= l.dist; z += 3) r = Math.min(r, Math.hypot(x, z, groundHeight(l.x + x, l.z + z) - l.y));
  return r;
}
/** Says how many there are, and stops the build if some would stay dark. */
export function countLamps(others: number): string {
  if (placed + others > MOST) throw new Error(`${placed + others} lamps, and the page looks at ${MOST} only: the last ones would never shine. Join more of them in src/lamps.ts.`);
  return `${placed + others} lamps of at most ${MOST}`;
}
