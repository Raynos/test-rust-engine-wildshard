// Closes the Dry Deep's sides at the zone's edge: ribs of rock, seen from inside. The sea over it ends in the cliff that the engine lays round the zone.
import { CEIL } from '../shaders/common.ts';
import { HALF } from './sea-mesh.ts';

/** The rock ends this far inside the cut: the cook holds everything that lies on the zone's border in place, however far away. */
const TUCK = .02;
const FLOOR = -249, STEP = 6.25, TALL = 7;
/** Rows of a ground shape: place, normal, colour, and the stone's colour and share (convert.ts GROUND). */
export type Row = (r: number[]) => void;
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);
type P3 = [number, number, number];

export function sides(to: Row): void {
  for (const [axis, sign] of [[0, -1], [0, 1], [2, -1], [2, 1]] as const) {
    const flip = (sign > 0) === (axis === 0), put = (s: number, y: number, out: number): P3 => { const d = sign * (HALF - TUCK + out); return axis === 0 ? [d, y, s] : [s, y, d]; };
    const tone = (y: number): number[] => { const bed = .9 + .14 * Math.sin(y * .4); return [.07, .072, .16].map((v) => v * bed); };
    const tri = (list: P3[]): void => {
      const [a, b, c] = flip ? list : [list[0], list[2], list[1]], u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...n) < 1e-9) return;
      // (the whole wall has one normal, so its corners are stored once: the shader finds each face's own plane, shaders/land.ts `stand`)
      const m = [0, 0, 0]; m[axis] = Math.sign(n[axis]) || 1; for (const p of [a, b, c]) { const t = tone(p[1]); to([...p, ...m, ...t, ...t, 1]); }
    };
    // ribs that lean in a few metres
    const lean = (s: number, y: number): number => -(.6 + 3.4 * wave(s * .7, y * .8 + 40)), rows = Math.ceil((CEIL - FLOOR) / TALL), high = (CEIL - FLOOR) / rows;
    for (let s = -HALF; s < HALF - 1e-6; s += STEP) for (let k = 0; k < rows; k++) {
      const y = FLOOR + k * high, w = y + high, [a, b, c, d] = [put(s, y, lean(s, y)), put(s + STEP, y, lean(s + STEP, y)), put(s + STEP, w, lean(s + STEP, w)), put(s, w, lean(s, w))]; tri([a, b, c]); tri([a, c, d]);
    }
  }
}
