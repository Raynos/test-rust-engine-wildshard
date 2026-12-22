// The far isles on the horizon: the rest of the room's world, eleven groups of peaks (the room: render/sky.ts).
import { DAY } from '../shaders/common.ts';
import { Builder, T } from './room/render/geo.ts';
import { rng } from './room/world/noise.ts';

/** Hands over their faces: each corner a place, and a colour lit as the room's sun lights it. */
export function farIsles(take: (corners: number[][]) => void): void {
  const b = new Builder(5), r = rng(55);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + r() * .4, far = 900 + r() * 1500, x = Math.cos(a) * far, z = Math.sin(a) * far, w = 60 + r() * 140, h = 30 + r() * 150, peaks = 1 + Math.floor(r() * 3);
    for (let k = 0; k < peaks; k++) {
      const ox = (r() - .5) * w * 1.3, oz = (r() - .5) * w * 1.3, hh = h * (.5 + r() * .6);
      b.cone(w * (.5 + r() * .4), hh, 7, (p: any) => (p.y > hh * .55 ? 0x9a8f86 : p.y > 8 ? 0x4fae5c : 0xf2dfa0), T(x + ox, -3, z + oz, 0, r() * 6, 0), { jitter: .08, wobble: w * .12 });
    }
  }
  const g = b.build().toNonIndexed(), P = g.attributes.position, C = g.attributes.color, out: number[][] = [];
  for (let t = 0; t < P.count; t += 3) {
    const p = [0, 1, 2].map((k) => [P.getX(t + k), P.getY(t + k), P.getZ(t + k)]), u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((q, k) => q - p[0][k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) n[k] /= l;
    if (n[0] * p[0][0] + n[2] * p[0][2] > 0 || p.every((q) => q[1] < -3)) continue; // (its far side)
    const d = n[0] * DAY.towards[0] + n[1] * DAY.towards[1] + n[2] * DAY.towards[2], lit = d > .03 ? .8 + .2 * Math.min(1, d / .85) : 0;
    for (let k = 0; k < 3; k++) out.push([...p[k], ...[0, 1, 2].map((c) => [C.getX(t + k), C.getY(t + k), C.getZ(t + k)][c] * (DAY.ambSky[c] * (.84 + .16 * n[1]) + DAY.ambGround[c] * (.5 - .5 * n[1]) + DAY.sun[c] * lit))]);
  }
  take(out);
}
