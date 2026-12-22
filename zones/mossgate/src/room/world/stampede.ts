// The stampede's run over the Barrow Downs: where the herd gathers, the line
// it takes, and the drystone wall the whole herd clears at once.
import { PropSet, stoneWall } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';
import type { Heights } from './heights.ts';

/** The run, west to east and gently downhill: [x, z]. */
export const STAMPEDE_RUN: [number, number][] = [[-142, 201], [-118, 201], [-96, 202], [-70, 204], [-46, 207], [-22, 209]];
/** The wall crosses the run here, square to it. */
export const STAMPEDE_WALL = { x: -96, z: 202, half: 15 };
/** Where the trees and tall flowers keep off the run: [x, z, r]. */
export const STAMPEDE_CLEARINGS: [number, number, number][] = STAMPEDE_RUN.flatMap(([x, z], i, a) => {
  const out: [number, number, number][] = [[x, z, 11]];
  if (i < a.length - 1) out.push([(x + a[i + 1][0]) / 2, (z + a[i + 1][1]) / 2, 11]);
  return out;
});

export function buildStampedeWall(H: Heights): PropSet {
  const ps = new PropSet(), r = mulberry32(977), g = (x: number, z: number) => H.h(x, z);
  const w = STAMPEDE_WALL;
  // an old field wall with a tumbled gap at each end, low enough for a boar in full stride
  stoneWall(ps, w.x - 0.4, w.z - w.half, w.x + 0.2, w.z - 4, g, r, 0.95);
  stoneWall(ps, w.x + 0.2, w.z - 4, w.x - 0.2, w.z + 5, g, r, 1.0);
  stoneWall(ps, w.x - 0.2, w.z + 5, w.x + 0.5, w.z + w.half, g, r, 0.9);
  return ps;
}
