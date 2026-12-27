// The far isles on the horizon: the rest of the room's world, eleven islands (the room: render/farIsles.ts).
import { DAY } from '../shaders/common.ts';
import { farIslesGeometry } from './room/render/farIsles.ts';

/** Hands over their faces: each corner a place, and a colour lit as the room's sun lights it. */
export function farIsles(take: (corners: number[][]) => void): void {
  const g = farIslesGeometry(), P = g.attributes.position, C = g.attributes.color, out: number[][] = [];
  for (let t = 0; t < P.count; t += 3) {
    const p = [0, 1, 2].map((k) => [P.getX(t + k), P.getY(t + k), P.getZ(t + k)]), u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((q, k) => q - p[0][k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) n[k] /= l;
    if (n[0] * p[0][0] + n[2] * p[0][2] > 0 || p.every((q) => q[1] < -3)) continue; // (its far side)
    const d = n[0] * DAY.towards[0] + n[1] * DAY.towards[1] + n[2] * DAY.towards[2], lit = d > .03 ? .8 + .2 * Math.min(1, d / .85) : 0;
    for (let k = 0; k < 3; k++) out.push([...p[k], ...[0, 1, 2].map((c) => [C.getX(t + k), C.getY(t + k), C.getZ(t + k)][c] * (DAY.ambSky[c] * (.84 + .16 * n[1]) + DAY.ambGround[c] * (.5 - .5 * n[1]) + DAY.sun[c] * lit))]);
  }
  take(out);
}
