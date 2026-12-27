// Closes the travel version's cut edges. The beach round the zone rises to the road at every point of them, so there is always land there: from it
// down to the Dry Deep's floor stands a wall of rock, seen from outside, and inside the Deep another that faces in.
import { CEIL } from '../shaders/common.ts';
import type { Terrain } from './room/world/terrain.ts';
import { HALF } from './sea-mesh.ts';

/** The rock ends this far inside the cut, tucked under the beach: the cook holds everything that lies on the zone's border in place, however far away. */
const TUCK = .02;
const FLOOR = -249, STEP = 6.25, TALL = 7;
/** Rows of a ground shape: place, normal, colour, and the stone's colour and share (convert.ts GROUND). */
export type Row = (r: number[]) => void;
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);
type P3 = [number, number, number];

/** Each gets the rows of triangles: the rim that shows over the road round the zone, the wall below it on each side, and the wall in the Deep that faces in. */
export function edges(land: Terrain, rim: Row, below: (side: number) => Row, inner: Row): void {
  const top = (x: number, z: number): number => land.upperAt(x, z);
  for (const [side, [axis, sign]] of ([[0, -1], [0, 1], [2, -1], [2, 1]] as const).entries()) {
    const outer = below(side);
    const flip = (sign > 0) === (axis === 0), put = (s: number, y: number, out: number): P3 => { const d = sign * (HALF - TUCK + out); return axis === 0 ? [d, y, s] : [s, y, d]; };
    const tri = (to: Row, list: P3[], turn: boolean, tone: (y: number) => number[]): void => {
      const [a, b, c] = turn ? [list[0], list[2], list[1]] : list, u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); if (l < 1e-9) return;
      // (the whole wall has one normal, so its corners are stored once: the shader finds each face's own plane, shaders/land.ts `stand`)
      const m = [0, 0, 0]; m[axis] = Math.sign(n[axis]) || 1; for (const p of [a, b, c]) { const t = tone(p[1]); to([...p, ...m, ...t, ...t, 1]); }
    };
    const quad = (to: Row, a: P3, b: P3, c: P3, d: P3, turn: boolean, tone: (y: number) => number[]): void => { tri(to, [a, b, c], turn, tone); tri(to, [a, c, d], turn, tone); };
    // beds of warm stone, wet and darker below the sea, then the slate of the Deep
    const warm = (y: number): number[] => { const k = Math.min(1, Math.max(0, -y / 90)), bed = .9 + .14 * Math.sin(y * .55); return [.34, .25, .185].map((v, i) => (v * (1 - k) + [.075, .08, .16][i] * k) * bed); }, slate = (y: number): number[] => { const bed = .9 + .14 * Math.sin(y * .4); return [.07, .072, .16].map((v) => v * bed); };
    // (at a corner the wall is flush, so its two sides meet)
    // the first two metres follow the ground, square by square
    for (let s = -HALF; s < HALF; s += 2) { const h = (q: number): number => { const [x, , z] = put(q, 0, 0); return top(x, z); }; quad(rim, put(s, -2.6, 0), put(s + 2, -2.6, 0), put(s + 2, h(s + 2), 0), put(s, h(s), 0), flip, warm); }
    const swell = (s: number, y: number): number => Math.min(1, (-2.5 - y) / 4) * (Math.abs(s) > HALF - .01 ? 0 : 1) * (.2 + 1.1 * wave(s, y)), rows = Math.ceil((-2.5 - FLOOR) / TALL), high = (-2.5 - FLOOR) / rows;
    for (let s = -HALF; s < HALF - 1e-6; s += STEP) for (let k = 0; k < rows; k++) { const y = FLOOR + k * high, w = y + high; quad(outer, put(s, y, swell(s, y)), put(s + STEP, y, swell(s + STEP, y)), put(s + STEP, w, swell(s + STEP, w)), put(s, w, swell(s, w)), flip, warm); }
    // in the Deep: ribs of rock that lean in a few metres
    const lean = (s: number, y: number): number => -(.6 + 3.4 * wave(s * .7, y * .8 + 40)), r2 = Math.ceil((CEIL - FLOOR) / TALL), h2 = (CEIL - FLOOR) / r2;
    for (let s = -HALF; s < HALF - 1e-6; s += STEP) for (let k = 0; k < r2; k++) { const y = FLOOR + k * h2, w = y + h2; quad(inner, put(s, y, lean(s, y)), put(s + STEP, y, lean(s + STEP, y)), put(s + STEP, w, lean(s + STEP, w)), put(s, w, lean(s, w)), !flip, slate); }
  }
}
