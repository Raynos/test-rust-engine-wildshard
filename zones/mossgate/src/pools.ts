import { CELL, GRID_N } from './room/world/heights.ts';
import { HALF, STREAM, WEIR_FOOT, streamDist } from './room/world/layout.ts';
import { BROOK } from '../shaders/common.ts';

/**
 * Where a pool lies: its level's wet ground that hangs together with its middle, by the land's own squares. Ground outside the
 * bank may lie under the pool's level too, as below the millpond's dam, and no water is there.
 */
export function poolOf(h: (x: number, z: number) => number, [mx, mz]: readonly number[], r: number, y: number): (x: number, z: number) => boolean {
  const cell = (v: number): number => Math.floor((v + HALF) / CELL), at = (i: number): number => i * CELL - HALF, key = (i: number, j: number): number => j * GRID_N + i;
  const wet = (i: number, j: number): boolean => h(at(i), at(j)) < y, inside = (i: number, j: number): boolean => Math.hypot(at(i) + CELL / 2 - mx, at(j) + CELL / 2 - mz) < r;
  const seen = new Set<number>(), todo: [number, number][] = [[cell(mx), cell(mz)]];
  while (todo.length) {
    const [i, j] = todo.pop()!; if (seen.has(key(i, j)) || !inside(i, j)) continue; seen.add(key(i, j));
    // On to every square that shares a wet corner.
    for (const [ci, cj] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) if (wet(ci, cj)) todo.push([ci - 1, cj - 1], [ci, cj - 1], [ci - 1, cj], [ci, cj]);
  }
  return (x, z) => seen.has(key(cell(x), cell(z)));
}

/** Bends of the mill stream sharper than a right angle, by how far along it they lie. */
const BENDS = STREAM.flatMap(([x, z], i) => { const a = STREAM[i - 1], b = STREAM[i + 1]; return a && b && (x - a[0]) * (b[0] - x) + (z - a[1]) * (b[1] - z) < 0 ? [i / (STREAM.length - 1)] : []; });

/** How much of the way from the stream's middle out to an edge is this reach's own: inside a sharp bend it ends half way to the next reach, or the ribbon would lie on itself.
 *  Where only a little is missing to there it is more than all of the way, so that no gap is left. */
export function ownShare(t: number, x: number, z: number, [ex, ez]: readonly number[]): number {
  const bend = BENDS.find((b) => Math.abs(b - t) < .1), side = bend === undefined ? 0 : Math.sign(t - bend); if (!side) return 1;
  const mine = (f: number): boolean => (streamDist(x + (ex - x) * f, z + (ez - z) * f)[1] - bend!) * side > -1e-6, N = 40;
  for (let k = 1; k <= N * 1.25; k++) if (!mine(k / N)) { let a = (k - 1) / N, b = k / N; for (let n = 0; n < 12; n++) { const m = (a + b) / 2; if (mine(m)) a = m; else b = m; } return b; }
  return 1;
}

/** How deep the mill stream may be, `t` of the way along it: at the falls no more than `BROOK`, or it would stand over the ground beside them; in the calm water of the ford between them as deep as its bed is. */
export const depthAt = (t: number): number => (t > WEIR_FOOT + .05 && t < .64 ? Infinity : BROOK);
