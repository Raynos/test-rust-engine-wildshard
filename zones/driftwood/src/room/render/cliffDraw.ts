// The five drawings of stone the cliffs are painted with (cliffPaint.ts says what they are), as bytes: most of a second
// of noise, so the page has them drawn on another thread (cliffWorker.ts) while its files come. No three.js in here, so
// that thread's script stays small.

/** kinds of stone, a layer each; after them the green that grows on a cliff: turf on a level top, and the fringe that hangs from one */
export const STONE = { sand: 0, chalk: 1, basalt: 2, karst: 3, slate: 4, turf: 5, fringe: 6 } as const;
export type StoneKind = 0 | 1 | 2 | 3 | 4;
/** how many metres of cliff one drawing covers, and the distance its crack field runs to (m) */
export const SPAN = 12;
export const RUN = 0.5;

const hash = (a: number, b: number, c = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** value noise that repeats every nx by ny cells, its corners read from a table made once a field */
const tables = new Map<number, Float32Array>();
const noise = (x: number, y: number, nx: number, ny: number, seed: number): number => {
  const key = seed * 65536 + nx * 256 + ny;
  let t = tables.get(key);
  if (!t) { t = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) t[j * nx + i] = hash(i, j, seed); tables.set(key, t); }
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const i0 = mod(ix, nx), i1 = i0 + 1 === nx ? 0 : i0 + 1, j0 = mod(iy, ny) * nx, j1 = j0 / nx + 1 === ny ? 0 : j0 + nx;
  return (t[j0 + i0] * (1 - sx) + t[j0 + i1] * sx) * (1 - sy) + (t[j1 + i0] * (1 - sx) + t[j1 + i1] * sx) * sy;
};

/** broken planes: nx by ny cells a drawing; returns metres to the nearest crack that is drawn (`keep` of them are), and the cell's own chance */
function planes(nx: number, ny: number, keep: number, seed: number, jit = 0.8): (x: number, y: number) => [number, number] {
  const cx = SPAN / nx, cy = SPAN / ny, px: number[] = [], py: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { px.push(0.5 + (hash(i, j, seed) - 0.5) * jit); py.push(0.5 + (hash(i, j, seed + 1) - 0.5) * jit); }
  const at = (i: number, j: number): number => mod(j, ny) * nx + mod(i, nx), n = nx * ny, own = px.map((_, i) => hash(i, seed, 3));
  const drawn = new Uint8Array(n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) drawn[a * n + b] = hash(Math.min(a, b), Math.max(a, b), seed + 7) <= keep ? 1 : 0;
  return (x, y) => {
    // (cells are measured as squares, whatever their shape: a tall cell makes tall planes)
    const u = x / cx, v = y / cy, ix = Math.floor(u), iy = Math.floor(v);
    let best = 1e9, bi = 0, bj = 0, bx = 0, by = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = at(ix + i, iy + j), dx = ix + i + px[c] - u, dy = iy + j + py[c] - v, d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = ix + i; bj = iy + j; bx = dx; by = dy; }
    }
    const me = at(bi, bj);
    let wall = 1e9;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      if (!i && !j) continue;
      const c = at(bi + i, bj + j), dx = bi + i + px[c] - u, dy = bj + j + py[c] - v, ex = dx - bx, ey = dy - by;
      if (!drawn[me * n + c]) continue;
      // (back to metres along the edge's own normal)
      const l = Math.hypot(ex, ey), d = (0.5 * (bx + dx) * ex + 0.5 * (by + dy) * ey) / l, m = Math.hypot(ex / l / cx, ey / l / cy);
      wall = Math.min(wall, d / m);
    }
    return [wall, own[me]];
  };
}

/** [metres to a long crack, tone of the plane, metres to a hairline, the stone's own mark], each 0 to 1 */
function layer(kind: StoneKind): (x: number, y: number) => [number, number, number, number] {
  const n = (x: number, y: number, per: number, s: number): number => noise((x / SPAN) * per, (y / SPAN) * per, per, per, s);
  // a crack is drawn in lengths: where a slow noise is high it is lifted off the wall
  const lift = (d: number, x: number, y: number, s: number, much = 1.4): number => d + much * Math.max(0, n(x, y, 7, s) - 0.52);
  if (kind === STONE.sand) {
    const big = planes(5, 3, 0.55, 11), fine = planes(8, 6, 0.24, 23);
    return (x, y) => {
      const wx = x + 0.22 * (n(x, y, 12, 5) - 0.5), wy = y + 0.3 * (n(x, y, 9, 6) - 0.5), [d, t] = big(wx, wy), [f] = fine(wx + 1.3, wy);
      // (its mark: a few paler beds, level, coming and going)
      const bed = Math.max(0, 1 - Math.abs(mod(y + 0.5 * n(x, y, 5, 8), 4) - 2) / 0.32) * (n(x, y, 6, 9) > 0.4 ? 1 : 0);
      return [lift(d, x, y, 31) / RUN, t, lift(f, x, y, 32, 2) / RUN, bed];
    };
  }
  if (kind === STONE.chalk) {
    const big = planes(6, 2, 0.4, 41), fine = planes(9, 7, 0.22, 43);
    return (x, y) => {
      const wx = x + 0.35 * (n(x, y, 8, 5) - 0.5), wy = y + 0.3 * (n(x, y, 9, 6) - 0.5), [d, t] = big(wx, wy), [f] = fine(wx, wy);
      // flints: strings of dark knots in level lines, every two metres or so
      const row = Math.round((y - 1) / 2.4 - 0.001), yc = mod(row, 5) * 2.4 + 1 + (hash(mod(row, 5), 3, 5) - 0.5) * 0.9 + 0.3 * (n(x, 3, 6, 12) - 0.5), dy = mod(y - yc + 6, SPAN) - 6;
      const knot = n(x, row * 1.7, 36, 14), flint = Math.max(0, 1 - Math.abs(dy) / (0.05 + 0.16 * knot)) * (hash(mod(row, 5), 9, 5) < 0.62 && n(x, mod(row, 5) * 2.4, 9, 15) > 0.54 ? 1 : 0);
      return [lift(d, x, y, 33) / RUN, t, lift(f, x, y, 34, 2) / RUN, flint];
    };
  }
  if (kind === STONE.basalt) {
    const fine = planes(18, 3, 0.4, 53);
    return (x, y) => {
      // columns two metres apart in the drawing (each of the skin's columns reads one): joints across them, each at its own height and tilt
      const c = Math.floor(x / 2), cx = x - c * 2 - 1, m = 5 + Math.floor(hash(c, 1, 51) * 3), v = (y / SPAN) * m;
      let d = 9, k = 0;
      for (let j = -1; j <= 1; j++) {
        const i = Math.floor(v) + j, q = mod(i, m), yj = ((i + 0.25 + 0.5 * hash(c, q, 52)) / m) * SPAN + cx * (hash(c, q, 54) - 0.5) * 0.35, e = Math.abs(y - yj);
        if (e < d) d = e;
        if (y > yj) k = q;
      }
      const [f] = fine(x, y);
      return [d / RUN, hash(c, k, 55), lift(f, x, y, 35, 2) / RUN, Math.max(0, Math.min(1, (n(x, y, 5, 17) - 0.5) * 4))];
    };
  }
  if (kind === STONE.karst) {
    const big = planes(5, 4, 0.5, 61), fine = planes(10, 8, 0.36, 63);
    return (x, y) => {
      const wx = x + 0.9 * (n(x, y, 6, 5) - 0.5), wy = y + 0.9 * (n(x, y, 6, 6) - 0.5), [d, t] = big(wx, wy), [f] = fine(wx, wy);
      // rain's stains: long upright streaks, dark, ragged at their feet
      const st = Math.max(0, Math.min(1, (noise((x / SPAN) * 26, (y / SPAN) * 2, 26, 2, 18) * 0.65 + n(x, y, 9, 19) * 0.35 - 0.52) * 6));
      return [lift(d, x, y, 36) / RUN, t, lift(f, x, y, 37, 2) / RUN, st];
    };
  }
  const cross = planes(5, 5, 0.3, 71);
  return (x, y) => {
    // slate: leaves of stone standing on edge, all leaning one way, no two the same thickness
    const s = ((2 * x + y) / SPAN) * 7, w = s + 0.35 * Math.sin((s / 7) * Math.PI * 2 * 3) + 0.25 * (n(x, y, 6, 5) - 0.5), i = Math.floor(w), e = Math.min(w - i, i + 1 - w) * (SPAN / 7) / Math.sqrt(5);
    const [c, t] = cross(x, y);
    return [lift(Math.min(hash(mod(i, 7), 5, 72) < 0.55 ? e : 9, c), x, y, 38, 0.9) / RUN, hash(mod(i, 7), Math.floor(t * 3), 73), Math.abs(mod(w * 3, 1) - 0.5) * 0.8 / RUN + Math.max(0, n(x, y, 8, 39) - 0.4) * 3, Math.max(0, Math.min(1, (n(x, y, 7, 20) - 0.55) * 5))];
  };
}

/** the drawings' bytes, a layer a kind. Pure: no DOM (tests read it). */
export function cliffDrawing(N = 256): Uint8Array {
  const out = new Uint8Array(N * N * 4 * 5);
  for (let k = 0; k < 5; k++) {
    const f = layer(k as StoneKind);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = f(((i + 0.5) / N) * SPAN, ((j + 0.5) / N) * SPAN), o = (k * N * N + j * N + i) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = Math.max(0, Math.min(1, v[c])) * 255;
    }
  }
  // a plane's tone is read through a hard step: softened by a texel here, its edge is a clean line and not a stair
  const G = new Uint8Array(N * N), at = (i: number, j: number): number => ((j + N) % N) * N + ((i + N) % N);
  for (let k = 0; k < 5; k++) for (let pass = 0; pass < 2; pass++) {
    const o = k * N * N * 4;
    for (let i = 0; i < N * N; i++) G[i] = out[o + i * 4 + 1];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      // (columns of basalt are each their own: only along them)
      const side = k === STONE.basalt ? 0 : 1;
      let t = 0, q = 0;
      for (let b = -1; b <= 1; b++) for (let a = -side; a <= side; a++) { const m = (2 - Math.abs(a)) * (2 - Math.abs(b)); t += G[at(i + a, j + b)] * m; q += m; }
      out[o + at(i, j) * 4 + 1] = t / q;
    }
  }
  return out;
}
