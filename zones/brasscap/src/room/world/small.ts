// Small things leave first. A camp is thousands of boards, bottles, nails and
// rungs, and from a few hundred metres most of their faces are thinner than
// a pixel. Every built cell's faces are sorted here by how big they are, and
// the small ones go last in it, in bands, each drawn only to the distance it
// can still be made out at (blocks-logic.ts `Reach`). Pure, no three.js.

/** How far each band is drawn, metres. */
export const BANDS = [48, 75, 110, 150, 210, 290, 400] as const;
/**
 * A thing a metre across is drawn to this many metres. On the phone it is then three pixels of
 * a 2x picture; a desktop has the triangles to spare and may be a 4K screen, so there it goes at
 * twice the distance (base/gfx.ts sets it before the world is built).
 */
export const smallBase = { per: 480 };

/**
 * Sort a cell's triangles: `base` is what is always drawn, `bands` the rest by
 * the distance they are drawn to. Triangles come from the builder a solid at a
 * time (a board, a barrel), each solid's vertices its own.
 */
export function bySize(pos: ArrayLike<number>, idx: ArrayLike<number>, per = smallBase.per): { base: number[]; bands: Map<number, number[]> } {
  const base: number[] = [];
  const bands = new Map<number, number[]>();
  const T = idx.length / 3;
  const area = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3]! * 3, b = idx[t * 3 + 1]! * 3, c = idx[t * 3 + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    area[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  // the solids: each runs on to the first triangle that shares nothing with what came before it
  interface Solid {
    from: number;
    to: number;
    sum: number;
    box: number[];
    /** The surface of all the like solids it lies among. */
    set: number;
  }
  const solids: Solid[] = [];
  for (let from = 0; from < T; ) {
    let hi = -1;
    let sum = 0;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    let to = from;
    for (; to < T; to++) {
      const [a, b, c] = [idx[to * 3]!, idx[to * 3 + 1]!, idx[to * 3 + 2]!];
      if (to > from && Math.min(a, b, c) > hi) break;
      hi = Math.max(hi, a, b, c);
      sum += area[to]!;
      for (const v of [a, b, c])
        for (let k = 0; k < 3; k++) {
          const q = pos[v * 3 + k]!;
          if (q < box[k]!) box[k] = q;
          if (q > box[k + 3]!) box[k + 3] = q;
        }
    }
    solids.push({ from, to, sum, box, set: sum });
    from = to;
  }
  // Boards laid side by side are a wall, shingles a roof, spokes a wheel: like solids, one touching
  // the next, are as big as they are together. (Each by its own size, a town on the skyline lost its
  // roofs and then its walls, a board at a time.)
  for (let i = 0; i < solids.length; ) {
    let j = i + 1;
    let sum = solids[i]!.sum;
    for (; j < solids.length; j++) {
      const p = solids[j - 1]!;
      const q = solids[j]!;
      if (q.sum > p.sum * 1.6 || q.sum < p.sum * 0.62) break;
      let touch = true;
      for (let k = 0; k < 3; k++) if (q.box[k]! > p.box[k + 3]! + 0.06 || q.box[k + 3]! < p.box[k]! - 0.06) touch = false;
      if (!touch) break;
      sum += q.sum;
    }
    for (let k = i; k < j; k++) solids[k]!.set = sum;
    i = j;
  }
  for (const { from, to, sum, set } of solids) {
    // as wide as a cube of the same surface; but the edges and ends of a board go by their own size
    const whole = Math.sqrt(sum / 6) * 1.4;
    const all = Math.sqrt(set / 6) * 1.4;
    for (let t = from; t < to; t++) {
      const pair = t + 1 < to && ((t - from) & 1) === 0 ? area[t]! + area[t + 1]! : (t - from) & 1 ? area[t]! + area[t - 1]! : area[t]! * 2;
      const own = Math.sqrt(pair);
      const far = (pair < sum * 0.12 && own < whole ? Math.max(own, whole * 0.4) : all) * per;
      let into = base;
      for (const b of BANDS)
        if (far <= b) {
          let l = bands.get(b);
          if (!l) bands.set(b, (l = []));
          into = l;
          break;
        }
      into.push(idx[t * 3]!, idx[t * 3 + 1]!, idx[t * 3 + 2]!);
    }
  }
  return { base, bands };
}
