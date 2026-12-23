// Tells a pop from one thing hiding another.
//
// When a lamp post sweeps past, one patch holds the post and the land behind it, which move
// differently, and land appears that the picture before didn't show. So a patch may be put
// together from up to three distances, each looked for in the last few pictures: that explains the
// post and what comes out from behind it. A pop shows something that none of them had. And what a
// pop took away is in none of the pictures after it, so the same is asked the other way round.
//
// Posts in a row look alike, and one could pass for its neighbour at a wrong distance. But only in
// one picture: at a right distance a thing is where it should be in most of them. So for each
// pixel the better half of the pictures that could show it must agree, not only the best one.
import { between, PATCH, type Ready } from "./pops.ts";

/** So many pictures before a change, and as many from it on, are looked at. */
export const BEFORE = 4;
const LAYERS = 3, EVERY = 2;
/** Patches in each direction whose distances are tried first. */
const CLOSE = 5;
/** A pixel further off than this is simply wrong; how wrong doesn't matter to the search. */
const WRONG = 60;
/** Under this a pixel counts as found. */
const FOUND = 10;

/** How much of each patch of `b` is in none of `sources`: mean difference, 0 to 255, or -1 where most
 *  of it was outside them. `sources` start with the one next to b. `same` are the pictures on b's own side
 *  of the change: they show how far off a thing is, and so whether it only left the picture, or came into it.
 *  `at` is how far off the search for movement found each patch (`Row.at`). A post and what is behind it are mostly
 *  among the distances found close by, so those are tried first, and all the others only for a patch that they leave
 *  more than `enough` of. */
export function unexplained(b: Ready, sources: Ready[], patches: ArrayLike<number>, same: Ready[] = [], at?: Float32Array, enough = 5): Float32Array {
  const { width: W, height: H } = b, nx = Math.floor(W / PATCH), look = (a: Ready) => ({ a, ...between(a, b) });
  type View = ReturnType<typeof look>;
  const views = sources.map(look), beside = same.map(look), { ux, uy, u0, slopes } = between(b, b);
  const side = PATCH / EVERY, n = side * side, left = new Float32Array(n), now = new Float32Array(n), gone = new Uint8Array(n), some = [0, 0, 0, 0];

  /** Difference of a pixel of b from where a thing at 1/q metres was in `a`; -1 outside that picture. */
  const off = ({ a, f, t, M }: View, x: number, y: number, q: number): number => {
    const back = M[6] * x + M[7] * y + M[8] + q * t[2];
    if (back >= -1e-6) return -1;
    const sx = (W - 1) / 2 - f * (M[0] * x + M[1] * y + M[2] + q * t[0]) / back, sy = (H - 1) / 2 + f * (M[3] * x + M[4] * y + M[5] + q * t[1]) / back;
    if (!(sx >= 0 && sy >= 0 && sx <= W - 1 && sy <= H - 1)) return -1;
    const ix = Math.min(W - 2, sx | 0), iy = Math.min(H - 2, sy | 0), fx = sx - ix, fy = sy - iy, at = (iy * W + ix) * 3, to = (y * W + x) * 3, down = W * 3;
    let most = 0;
    for (let c = 0; c < 3; c++) {
      const s = (a.rgb[at + c] * (1 - fx) + a.rgb[at + 3 + c] * fx) * (1 - fy) + (a.rgb[at + down + c] * (1 - fx) + a.rgb[at + down + 3 + c] * fx) * fy;
      const d = Math.abs(s - b.rgb[to + c]);
      if (d > most) most = d;
    }
    return most;
  };
  /** Puts each pixel's difference at this distance into `now`, -1 where no picture could show it. Returns
   *  what would be left in all with this layer added. */
  const layer = (from: View[], px: number, py: number, w: number, level: number): number => {
    const um = ux * (px + (PATCH - 1) / 2) + uy * (py + (PATCH - 1) / 2) + u0;
    let sum = 0, i = 0;
    for (let y = py + (EVERY >> 1); y < py + PATCH; y += EVERY) for (let x = px + (EVERY >> 1); x < px + PATCH; x += EVERY, i++) {
      if (!left[i]) { now[i] = -1; continue; }
      const q = level ? Math.max(0, w * (ux * x + uy * y + u0) / um) : w;
      let count = 0;
      for (const v of from) {
        const d = off(v, x, y, q);
        if (d < 0) continue;
        let k = count++;
        for (; k > 0 && some[k - 1] > d; k--) some[k] = some[k - 1];
        some[k] = d;
      }
      now[i] = count ? some[(count - 1) >> 1] : -1;
      sum += count ? Math.min(WRONG, left[i], now[i]) : Math.min(WRONG, left[i]);
    }
    return sum;
  };

  /** The different distances found close by: 1/metres, as walls and as floors. */
  const close = (patch: number): [number[], number[]] => {
    const x = patch % nx, y = Math.floor(patch / nx), found: [number[], number[]] = [[0], []], seen = new Set<number>();
    for (let v = Math.max(0, y - CLOSE); v <= y + CLOSE; v++) for (let u = Math.max(0, x - CLOSE); u <= Math.min(nx - 1, x + CLOSE); u++) {
      const q = at![v * nx + u];
      if (!q) continue;                                     // very far, or below the picture
      const key = Math.sign(q) * Math.round(1000 - Math.log(Math.abs(q)) * 40);
      if (!seen.has(key)) { seen.add(key); found[q < 0 ? 1 : 0].push(Math.abs(q)); }
    }
    return found;
  };

  const rest = (patch: number, known: [number[], number[]] | null): number => {
    const px = (patch % nx) * PATCH, py = Math.floor(patch / nx) * PATCH, mx = px + (PATCH - 1) / 2, my = py + (PATCH - 1) / 2;
    left.fill(255); gone.fill(0);
    /** The best layer for what is left. Its differences are in `now` then. */
    const add = (from: View[]): { w: number; level: number } | null => {
      const far = from.at(-1)!, all = known ? null : far.still ? [0] : [0, ...far.tries(mx, my, 500, 2)], levels = known || !far.still && slopes(mx, my) ? 2 : 1;
      let best = Infinity, w = -1, level = 0, step = 0;
      for (let l = 0; l < levels; l++) for (let j = 0, tries = all ?? known![l]; j < tries.length; j++) {
        const sum = layer(from, px, py, tries[j], l);
        if (sum < best) { best = sum; w = tries[j]; level = l; step = all ? tries[j] - (tries[j - 1] ?? 0) : tries[j] * 0.03; }
      }
      if (w < 0) return null;
      for (let i = 0; i < 4 && step > 0; i++) {
        step /= 2;
        for (const u of [w - step, w + step]) if (u > 0) {
          const sum = layer(from, px, py, u, level);
          if (sum < best) { best = sum; w = u; }
        }
      }
      layer(from, px, py, w, level);
      return { w, level };
    };
    for (let round = 0; round < LAYERS && add(views); round++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        if (now[i] < 0) gone[i] = 1; else if (now[i] < left[i]) left[i] = now[i];
        sum += left[i];
      }
      if (sum < n) break;
    }
    // What is still wrong: how far off is it, and was it in the picture at all on the other side?
    if (beside.length && left.some((v) => v >= FOUND)) {
      const kept = left.slice();
      left.set(kept.map((v) => (v < FOUND ? 0 : 255)));
      for (let round = 0; round < 2; round++) {
        const at = add(beside);
        if (!at) break;
        const mine = now.map((v, i) => (left[i] > 0 && v >= 0 && v < FOUND ? 1 : 0));
        layer(views.slice(0, 1), px, py, at.w, at.level);
        for (let i = 0; i < n; i++) if (mine[i]) { left[i] = 0; if (now[i] < 0) gone[i] = 1; }
      }
      left.set(kept);
    }
    // A pixel that the camera's movement brings in from outside, or takes out, can't be judged.
    let sum = 0, seen = 0;
    for (let i = 0; i < n; i++) if (!gone[i] || left[i] < FOUND) { sum += left[i]; seen++; }
    return seen * 2 > n ? sum / seen : -1;
  };
  return Float32Array.from(patches, (patch) => {
    if (at) { const v = rest(patch, close(patch)); if (v >= 0 && v < enough) return v; }
    return rest(patch, null);
  });
}

/** What is new in frame `j`, or gone since the one before, patch by patch. `at`: `Row.at` of the frame before, and of `j`. */
export function jumpAt(frames: Ready[], j: number, patches: number[], at: (Float32Array | undefined)[] = []): Float32Array {
  if (!patches.length) return new Float32Array(0);
  const before = frames.slice(Math.max(0, j - BEFORE), j).reverse(), after = frames.slice(j, j + BEFORE);
  const come = unexplained(frames[j], before, patches, after.slice(1), at[1]), went = unexplained(frames[j - 1], after, patches, before.slice(1), at[0]);
  return come.map((v, i) => Math.max(v, went[i]));
}
