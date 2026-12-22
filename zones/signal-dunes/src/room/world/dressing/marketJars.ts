import { JARS, wheelRadius } from './lastwaterCeramics.ts';
import type { MarketPaving } from './marketPaving.ts';

// The wet bowls are on the stall side of each group. A fallen ewer
// is measured from its foot towards the mouth, in the direction of yaw.
type Stock = [x: number, z: number, kind: number, size: number, yaw: number, onSide?: boolean];
const stock: Stock[] = [
  [-14.96, 32.04, 1, .91, 1.72, true],
  [-14.61, 30.58, 3, .85, 3.73],
  [-14.04, 31.61, 2, .74, 5.29],
  [-14.05, 31.23, 0, .87, 3.14, true],
  [-15.36, 31.91, 2, 1.05, 5.19],
  [-14.65, 31.32, 2, .89, 4.21],
  [-15.41, 30.47, 3, .94, .14, true],
  [-9.995, 31.26, 0, 1.13, 2.22],
  [-9.76, 30.61, 2, .84, 4.30],
  [-9.38, 31.80, 2, .88, .88],
  [-9.59, 31.23, 1, 1.06, 1.82, true],
];

function setDown(floor: Pick<MarketPaving, 'h'>, [x, z, kind, scale, yaw, onSide]: Stock) {
  const profile = JARS[kind], sy = Math.sin(yaw), cy = Math.cos(yaw);
  const braid = onSide || kind === 2 ? 0 : profile[1][0] * scale;
  let tilt = 0;
  if (onSide) {
    // The two rings either side of the belly carry the weight. Pitch the
    // jar to their common tangent, then follow the slight fall of the paving.
    const [a, b] = kind === 3 ? [5, 6] : [4, 5];
    const [r0, h0] = profile[a], [r1, h1] = profile[b];
    const ground = (u: number) => floor.h(x + u * sy, z + u * cy);
    const reach = .34 * scale;
    tilt = Math.atan2(h1 - h0, r1 - r0) - Math.atan2(ground(h1 * scale + reach) - ground(h0 * scale - reach),
      (h1 - h0) * scale + 2 * reach);
  }
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const depth = profile.reduce((d, [r, h]) => Math.min(d, h * ct - r * st), 0);
  let seat = -Infinity;
  for (const [r, h] of profile) {
    if ((h * ct - r * st - depth) * scale > .10) continue;
    for (let i = 0; i < 18; i++) {
      const a = i * Math.PI / 9, radius = r * scale * (onSide ? wheelRadius(a, h, yaw) : 1);
      const dx = radius * Math.sin(a), dz = radius * Math.cos(a);
      const up = h * scale * ct - dz * st, forward = h * scale * st + dz * ct;
      if (up > depth * scale + .1) continue;
      const y = floor.h(x + dx * cy + forward * sy, z - dx * sy + forward * cy);
      seat = Math.max(seat, y - up);
    }
  }
  seat += braid ? .034 * scale : -.006;
  return { x, z, kind, yaw, scale, tilt, seat, braid };
}

export function waterJars(floor: Pick<MarketPaving, 'h'>) {
  return stock.map(piece => setDown(floor, piece));
}

export type WaterJar = ReturnType<typeof setDown>;
