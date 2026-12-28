// A piece of the country's own cliff, built where a place needs one the bake has not got: under a stair, below a terrace.
// (The stair up to the Mission Gate stood on ten metres of laid courses, and from Boot Hill the foot of the butte was a
// brick wall.) Jointed columns with bent fronts, storeys that stand back, and the beds' colours at the heights the rock's
// own shader has them (base/mat.ts, `LOOK.bands`), as calm near the ground as there.
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { BEDS, bedAt } from '../beds.ts';

const rnd = (n: number): number => hash1(Math.round(n * 1000));
/** Where the courses part, the same for every column: about 1.3 m apart. */
const course = (k: number): number => k * 1.3 + 0.5 * rnd(k * 3.7 + 0.31);
/** Every third course or so is soft: darker, and worn back under the one above. (Columns alone were a fence of planks.) */
const soft = (k: number): boolean => rnd(k * 5.3 + 0.77) < 0.36;

/** The rock's colour at a height, `over` metres above the ground before it. */
export function bandAt(y: number, over: number): Col {
  const f = (((y / 47) % 1) + 1) % 1;
  const loud = 0.25 + 0.75 * Math.min(1, Math.max(0, (over - 5) / 4));
  const c = mixCol(BEDS[bedAt(y)]!.c, 0x7a3428, 0.4); // (redder than the table: what the evening makes of the rock beside it)
  if (f < 0.3 || f > 0.5) return c;
  return mixCol(c, f > 0.36 && f < 0.43 ? 0xbe763e : 0x845256, 0.62 * loud);
}

/**
 * Cliff along local x from x0 to x1, on the side of z = 0 that `out` names; `foot` and `top` give its height at each x,
 * `y0` the height of the builder's own zero. It stands 0.2 to 1 m out from z = 0.
 */
export function crag(m: MeshBuilder, x0: number, x1: number, foot: (x: number) => number, top: (x: number) => number, out: 1 | -1, y0: number, seed: number): void {
  type P = [number, number, number];
  // (a quad as two bent facets, seen from outside)
  const quad = (a: P, b: P, c: P, d: P, col: Col): void => {
    const one = (p: P, q: P, r: P, k: number): void => {
      m.poly(out > 0 ? [p, q, r] : [p, r, q], shade(col, k));
    };
    one(a, b, c, 1);
    one(a, c, d, 0.9);
  };
  let x = x0;
  for (let i = 0; x < x1 - 0.05; i++) {
    const s = seed * 17.3 + i * 5.9;
    let w = rnd(s + 0.4) < 0.3 ? 0.8 + 0.5 * rnd(s) : 1.9 + 2.1 * rnd(s);
    if (x1 - x - w < 0.9) w = x1 - x;
    const xs = [x, x + w * (0.3 + 0.4 * rnd(s + 1)), x + w];
    x += w;
    const tops = xs.map(top);
    const low = Math.min(...xs.map(foot));
    const high = Math.max(...tops);
    if (high - low < 0.3) continue;
    const stand = 0.16 + 0.34 * rnd(s + 2);
    const bend = [0, 0.12 + 0.26 * rnd(s + 3), 0.14 * rnd(s + 4)];
    const tone = 1 + 0.3 * rnd(s + 5);
    // (its courses lie up to 40 cm off its neighbour's, and no side is plumb: level and plumb it was laid stone again)
    const off = 0.8 * (rnd(s + 11) - 0.5);
    const lean = (j: number, k: number): number => (j === 1 ? 0.5 : 0.36) * (rnd(seed * 7.7 + (j === 2 ? i + 1 : i) * 3.1 + (j === 1 ? 50 : 0) + k * 1.7) - 0.5);
    // the levels: its own foot, the courses, its own top
    const ys = [low + y0];
    const ks = [Math.floor((low + y0) / 1.3)];
    for (let k = Math.floor((low + y0) / 1.3) - 1; ; k++) {
      const y = course(k) + off;
      if (y > high + y0 - 0.2) break;
      if (y > ys.at(-1)! + 0.3) ys.push(y), ks.push(k);
    }
    ys.push(high + y0);
    // each storey stands back from the one under it
    let back = 0;
    const stands: number[] = [];
    for (let k = ys.length - 2; k >= 0; k--) {
      stands[k] = stand + back + 0.03 * (high + y0 - ys[k]!) - (soft(ks[k]!) ? 0.15 : 0);
      if (rnd(s + 7.1 + k * 2.3) < 0.34) back = Math.min(0.32, back + 0.08 + 0.12 * rnd(s + 9 + k));
    }
    // (the ends of the whole wall stay where they are)
    const px = (j: number, k: number): number => ((i === 0 && j === 0) || (x >= x1 - 0.05 && j === 2) ? xs[j]! : xs[j]! + lean(j, k));
    const at = (j: number, y: number, k: number, kx = k): P => [px(j, kx), Math.min(y - y0, tops[j]!), out * (0.2 + stands[k]! + bend[j]!)];
    // the dark of the clefts behind it
    quad([xs[0]!, low, out * 0.14], [xs[2]!, low, out * 0.14], [xs[2]!, tops[2]!, out * 0.14], [xs[0]!, tops[0]!, out * 0.14], shade(BEDS[bedAt(high + y0)]!.c, 0.3));
    for (let k = 0; k + 1 < ys.length; k++) {
      const [ya, yb] = [ys[k]!, ys[k + 1]!];
      const col = shade(bandAt((ya + yb) / 2, (ya + yb) / 2 - y0 - low), tone * (soft(ks[k]!) ? 0.68 : 0.88 + 0.34 * rnd(ks[k]! * 2.9 + 0.13)));
      for (let j = 0; j < 2; j++) quad(at(j, ya, k), at(j + 1, ya, k), at(j + 1, yb, k, k + 1), at(j, yb, k, k + 1), shade(col, j ? 0.8 : 1.1));
      // its two sides, back to the wall
      const [l0, l1, r0, r1] = [at(0, ya, k), at(0, yb, k, k + 1), at(2, ya, k), at(2, yb, k, k + 1)];
      quad([l0[0], l0[1], 0], l0, l1, [l1[0], l1[1], 0], shade(col, 0.55));
      quad(r0, [r0[0], r0[1], 0], [r1[0], r1[1], 0], r1, shade(col, 0.55));
      // the ledge on it
      if (k + 2 < ys.length && Math.abs(stands[k]! - stands[k + 1]!) > 0.03)
        for (let j = 0; j < 2; j++) {
          const [p, q, r, t] = [at(j, yb, k, k + 1), at(j + 1, yb, k, k + 1), at(j + 1, yb, k + 1), at(j, yb, k + 1)];
          if (stands[k]! > stands[k + 1]!) quad(p, q, r, t, shade(col, 1.02));
          else quad(t, r, q, p, shade(col, 0.5)); // (the hollow's roof)
        }
    }
    const k = ys.length - 2;
    for (let j = 0; j < 2; j++) {
      const [a, b] = [at(j, Infinity, k, k + 1), at(j + 1, Infinity, k, k + 1)];
      quad(a, b, [b[0], b[1], 0], [a[0], a[1], 0], shade(bandAt(ys.at(-1)!, 9), tone));
    }
  }
}
