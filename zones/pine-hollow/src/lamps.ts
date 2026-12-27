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
export function lampsOf(zone: Pick<Zone, 'light'>, lamps: readonly Lamp[], { join = 0, least = 0, reach = () => Infinity }: { join?: number; least?: number; reach?: (l: One) => number } = {}): number {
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
  for (const l of list) zone.light({ at: [l.x, l.y, l.z], colour: l.c, intensity: l.intensity, range: Math.min(l.dist, reach(l)) });
  placed += list.length; return list.length;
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
