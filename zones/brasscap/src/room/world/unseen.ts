// What the rock hides. The mesa top cannot see the camps on the canyon floor,
// nor one camp the next round a bend, yet both were in the view's cone and
// were drawn behind the rock: a third of Main Street's triangles. The land is
// one height to a place, near enough, and never changes, so whether a far
// block of it can be seen is a question of a few straight lines over the
// height map. Pure functions, no three.js: blocks.ts asks, a few blocks a frame.

export type HeightAt = (x: number, z: number) => number;

/** Rock this far over a line of sight blocks it. (Less is a lip or a bump the map has rounded.) */
const OVER = 2;
/** How much of a line's far end may lie under rock: what is asked about may stand beneath an overhang. */
const EAVES = 26;
/** Nearer than this to either end nothing counts: the ground a thing stands on is not in its way. */
const SKIP = 5;

/**
 * Is there a clear line from the eye to a point, over the land? `true` when in
 * doubt. (An arch or a tunnel has rock over it and reads as solid; nothing in
 * the zone is seen only through one from more than 75 m, where this is asked.)
 */
export const clear = (h: HeightAt, ex: number, ey: number, ez: number, x: number, y: number, z: number): boolean => blockedAt(h, ex, ey, ez, x, y, z, 0) === 0;

/**
 * How far along from the point the rock is that hides it from the eye, or 0 when the line is clear. `guess`: where it was
 * the last time. A step on it is nearly always still there, and one look at the map does for the whole line.
 */
export function blockedAt(h: HeightAt, ex: number, ey: number, ez: number, x: number, y: number, z: number, guess: number): number {
  const dx = ex - x;
  const dy = ey - y;
  const dz = ez - z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < SKIP * 3) return 0;
  if (guess > EAVES && guess < d - SKIP) {
    const k = guess / d;
    if (h(x + dx * k, z + dz * k) - (y + dy * k) >= OVER) return guess;
  }
  let eaves = true;
  for (let t = SKIP; t < d - SKIP; t += t < 40 || d - t < 40 ? 3 : 6) {
    const k = t / d;
    const over = h(x + dx * k, z + dz * k) - (y + dy * k);
    if (over < OVER) eaves = false;
    else if (!eaves || t > EAVES) return t;
  }
  return 0;
}

/** Is the eye itself under rock (a mine, a tunnel)? Then the map can say nothing of what it sees. */
export const underRock = (h: HeightAt, x: number, y: number, z: number): boolean => h(x, z) > y + 2;

/**
 * A few points that stand for a thing: of all its vertices, ones as far from
 * one another as can be, its highest first. `at(i)` writes vertex i to `out`.
 */
export function standFor(count: number, at: (i: number, out: Float64Array) => void, want: number): Float32Array {
  const N = Math.min(count, 360);
  const v = new Float64Array(3);
  const P = new Float32Array(N * 3);
  let top = 0;
  for (let i = 0; i < N; i++) {
    at(Math.floor(((i + 0.5) / N) * count), v);
    P.set(v, i * 3);
    if (v[1]! > P[top * 3 + 1]!) top = i;
  }
  const n = Math.min(want, N);
  const out = new Float32Array(n * 3);
  const far = new Float32Array(N).fill(Infinity);
  let next = top;
  for (let k = 0; k < n; k++) {
    const [x, y, z] = [P[next * 3]!, P[next * 3 + 1]!, P[next * 3 + 2]!];
    out.set([x, y, z], k * 3);
    let best = -1;
    for (let i = 0; i < N; i++) {
      const d = (P[i * 3]! - x) ** 2 + (P[i * 3 + 1]! - y) ** 2 + (P[i * 3 + 2]! - z) ** 2;
      if (d < far[i]!) far[i] = d;
      if (far[i]! > best) (best = far[i]!), (next = i);
    }
  }
  return out;
}

/**
 * The outermost vertices of a thing, one for each of `turns` ways on the map. `standFor` spreads its points evenly: of a
 * slice of country that runs from 250 m to 20 km it never takes the near corners, and a slice that has only those in
 * view was not drawn.
 */
export function cornersOf(count: number, at: (i: number, out: Float64Array) => void, turns = 16): Float32Array {
  const v = new Float64Array(3);
  const most = new Float64Array(turns).fill(-Infinity);
  const way = Array.from({ length: turns }, (_, k) => [Math.cos((k / turns) * Math.PI * 2), Math.sin((k / turns) * Math.PI * 2)] as const);
  const out = new Float32Array(turns * 3);
  for (let i = 0; i < count; i++) {
    at(i, v);
    for (let k = 0; k < turns; k++) {
      const d = v[0]! * way[k]![0] + v[2]! * way[k]![1];
      if (d > most[k]!) {
        most[k] = d;
        out.set(v, k * 3);
      }
    }
  }
  return out;
}
