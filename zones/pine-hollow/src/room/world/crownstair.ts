import { MANA } from './layout.ts';

type V3 = [number, number, number];

/** The flying stair from the plaza to the Crown Gate: [azimuth, walking height, radius from the trunk axis]. */
const CLIMB: V3[] = [
  [1.05, 130.5, 16.5], [1.3, 132.0, 15.2], [1.95, 136.5, 14.6], [2.64, 140.0, 14.6], [2.95, 141.3, 16], [3.33, 145.0, 19],
  [3.9, 150.5, 21], [4.45, 156.5, 21], [4.77, 158.0, 20], [5.2, 160.0, 19], [5.87, 162.6, 18], [6.1, 164.4, 16], [6.33, 166.0, 14.6],
];

export function climbPath(): V3[] {
  const out: V3[] = [];
  const n = CLIMB.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = CLIMB[Math.max(0, i - 1)], p1 = CLIMB[i], p2 = CLIMB[i + 1], p3 = CLIMB[Math.min(n - 1, i + 2)];
    const arc = Math.hypot((p2[0] - p1[0]) * (p1[2] + p2[2]) / 2, p2[2] - p1[2]);
    const k = Math.max(2, Math.ceil(arc / 0.7));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const cr = (c: number): number => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
      const a = cr(0), y = cr(1), r = cr(2);
      out.push([MANA.x + Math.sin(a) * r, y, MANA.z + Math.cos(a) * r]);
    }
  }
  const e = CLIMB[n - 1]; out.push([MANA.x + Math.sin(e[0]) * e[2], e[1], MANA.z + Math.cos(e[0]) * e[2]]);
  return out;
}
