// Land with small triangles where it bends and large ones where it doesn't. A square grid spends as much on a meadow as on a river bank.
// Points of the grid are taken one by one, always the worst one next, until the land between them is right everywhere: in height, in the
// way it faces, since that is what the light shows, in its colours, and in the shadows on it. The points that stay keep all they had.
// The old land's edges are looked at as well as its points: on a cliff, a triangle can be right at every point and metres off between them.
import { BufferAttribute, BufferGeometry } from 'three';
import { ZoneError } from './errors.ts';
import type { PointLight } from './shade.ts';

export interface ThinLand {
  /** Metres the land may lie above or below where it was. */
  height?: number;
  /** How far its normal may be off: 0.05 is 3 degrees. */
  facing?: number;
  /** How far any other number of a point may be off, such as its colour (as seen, not linear) or a share of sand. */
  rest?: number;
  /**
   * The light at each point, from `lightOn(zone, mesh)`: the cook stores light at the points, so a shadow's edge on flat land needs them too.
   * `false` says that nothing throws a shadow here.
   */
  light: PointLight | false;
  /** How far the light may be off, as a share of full sunlight. */
  dark?: number;
  /** Points in a row, if the grid isn't square. */
  across?: number;
  /** Places where every point stays. The rim, and all round a hole, they always do. */
  keep?: (x: number, z: number) => boolean;
}

/**
 * `land` is a grid of points in rows, as zone.ground() makes it, each square cut in two. Triangles may be missing: a hole, or the part of
 * another material. The edges of what is there stay corner for corner. Gives the same land with fewer triangles; give the result to the
 * ground's mesh, and what is solid follows, since it is made from the same mesh.
 */
export function thinLand(land: BufferGeometry, { light, dark = .1, height = .02, facing = .05, rest = .03, across, keep }: ThinLand = {} as ThinLand): BufferGeometry {
  const who = `thinLand '${land.name}'`, P = land.getAttribute('position'), N = land.getAttribute('normal'), was = land.index?.array, n = P.count, W = across ?? Math.round(Math.sqrt(n)), L = n / W;
  if (!was || !N) throw new ZoneError(who, 'it has no index or no normals', 'give it the geometry of zone.ground()');
  if (!Number.isInteger(L) || W < 2 || L < 2) throw new ZoneError(who, `${n} points are no grid with ${W} in a row`, 'say how many points a row has with `across`');
  if (light === undefined) throw new ZoneError(who, 'it is not told how the land is lit', 'give it `light: lightOn(zone, mesh)` once everything stands, or false if nothing throws a shadow on it');
  if (light && (light.sun.length !== n || light.sky.length !== n)) throw new ZoneError(who, `it has ${n} points, and light for ${light.sun.length}`, 'ask lightOn for the light of the same mesh');
  if (!(height > 0 && facing > 0 && rest > 0 && dark > 0)) throw new ZoneError(who, 'a limit is not above zero', 'give metres, and shares of one');
  const Y = new Float64Array(n), A = new Float64Array(n), B = new Float64Array(n), must = new Uint8Array(n), H = 1 / height, F = 1 / facing, R = 1 / rest;
  // Whatever else a point carries that isn't the same everywhere. Colours are compared as the eye does.
  const more: Float64Array[] = [];
  for (const [name, a] of Object.entries(land.attributes)) if (name !== 'position' && name !== 'normal') for (let c = 0; c < a.itemSize; c++) {
    const d = new Float64Array(n); let even = true;
    for (let i = 0; i < n; i++) { const v = a.getComponent(i, c); d[i] = name === 'color' && c < 3 ? Math.sqrt(Math.max(0, v)) : v; even &&= d[i] === d[0]; }
    if (!even) more.push(d);
  }
  // Sun and sky count together, as the eye sees them. In its own limit, so that `rest` fits both.
  if (light) { const d = new Float64Array(n); for (let i = 0; i < n; i++) d[i] = (light.sun[i] + light.sky[i]) * rest / dark; more.push(d); }
  // Squares that lack a triangle keep their corners, and get back just the triangles they had.
  const cell = new Uint8Array((W - 1) * (L - 1));
  // Which way each square is cut: 1 from its first corner to the last, 0 between the other two.
  const cut = new Uint8Array((W - 1) * (L - 1));
  const cellOf = (a: number, b: number, c: number): number => {
    const ax = a % W, bx = b % W, cx = c % W, ay = Math.floor(a / W), by = Math.floor(b / W), cy = Math.floor(c / W), x = Math.min(ax, bx, cx), y = Math.min(ay, by, cy);
    return Math.max(ax, bx, cx) - x === 1 && Math.max(ay, by, cy) - y === 1 ? y * (W - 1) + x : -1;
  };
  for (let t = 0; t < was.length; t += 3) {
    const k = cellOf(was[t], was[t + 1], was[t + 2]); if (k < 0) throw new ZoneError(who, `triangle ${t / 3} isn't half a square of its grid`, 'thin the land before anything else changes it');
    cell[k]++; const first = Math.floor(k / (W - 1)) * W + k % (W - 1), has = (i: number): boolean => was[t] === i || was[t + 1] === i || was[t + 2] === i; if (has(first) && has(first + W + 1)) cut[k] = 1;
  }
  for (let i = 0; i < n; i++) {
    const x = i % W, y = (i - x) / W;
    Y[i] = P.getY(i); A[i] = N.getX(i); B[i] = N.getZ(i);
    must[i] = x === 0 || y === 0 || x === W - 1 || y === L - 1 || keep?.(P.getX(i), P.getZ(i)) ? 1 : 0;
  }
  cell.forEach((many, k) => { if (many === 2) return; const i = Math.floor(k / (W - 1)) * W + k % (W - 1); must[i] = must[i + 1] = must[i + W] = must[i + W + 1] = 1; });

  // A Delaunay mesh of the points taken so far. tri: three points of each triangle; twin: for each side, the same side of the triangle beyond it.
  const at: number[] = [], tri: number[] = [], twin: number[] = [], worst: number[] = [], where: number[] = [], heap: number[] = [], place: number[] = [];
  const taken = new Uint8Array(n);
  let changed: number[] = [];
  const X = (p: number): number => at[p] % W, Z = (p: number): number => Math.floor(at[p] / W);
  const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number => (bx - cx) * (ay - cy) - (by - cy) * (ax - cx);
  const add = (a: number, b: number, c: number, ab: number, bc: number, ca: number, e = tri.length): number => {
    tri[e] = a; tri[e + 1] = b; tri[e + 2] = c; twin[e] = ab; twin[e + 1] = bc; twin[e + 2] = ca;
    if (ab >= 0) twin[ab] = e;
    if (bc >= 0) twin[bc] = e + 1;
    if (ca >= 0) twin[ca] = e + 2;
    const t = e / 3; worst[t] ??= 0; where[t] ??= -1; place[t] ??= -1; changed.push(t); return e;
  };
  // The triangle that is furthest off comes first.
  const less = (i: number, j: number): boolean => worst[heap[i]] > worst[heap[j]];
  const swap = (i: number, j: number): void => { const a = heap[i], b = heap[j]; heap[i] = b; heap[j] = a; place[a] = j; place[b] = i; };
  const rise = (j: number): void => { while (j > 0) { const i = (j - 1) >> 1; if (!less(j, i)) break; swap(i, j); j = i; } };
  const sink = (i: number): void => { for (;;) { let j = 2 * i + 1; if (j >= heap.length) break; if (j + 1 < heap.length && less(j + 1, j)) j++; if (!less(j, i)) break; swap(i, j); i = j; } };
  /** Every place where a line between two grid points crosses an old edge: the edge's ends, how far along it, and how far along the line. */
  const cross = (x: number, y: number, dx: number, dy: number, tell: (i: number, j: number, s: number, m: number) => void): void => {
    const stops = [0, 1];
    for (let k = 1, end = Math.abs(dx); k < end; k++) { const m = k / end, v = y + dy * m, row = Math.floor(v + 1e-9), s = v - row; stops.push(m); if (s > 1e-6) { const i = row * W + x + Math.sign(dx) * k; tell(i, i + W, s, m); } }
    for (let k = 1, end = Math.abs(dy); k < end; k++) { const m = k / end, u = x + dx * m, col = Math.floor(u + 1e-9), s = u - col; stops.push(m); if (s > 1e-6) { const i = (y + Math.sign(dy) * k) * W + col; tell(i, i + 1, s, m); } }
    if (dx === 0 || dy === 0) return;      // it runs along the grid's own lines
    stops.sort((a, b) => a - b);
    for (let k = 1; k < stops.length; k++) {
      const from = stops[k - 1], to = stops[k]; if (to - from < 1e-9) continue;
      const half = (from + to) / 2, col = Math.floor(x + dx * half), row = Math.floor(y + dy * half), i = row * W + col, own = cut[row * (W - 1) + col];
      const side = (m: number): number => { const u = x + dx * m - col, v = y + dy * m - row; return own ? u - v : u + v - 1; }, a = side(from), b = side(to); if (a * b >= -1e-12) continue;
      const m = from + (to - from) * a / (a - b), s = y + dy * m - row; if (own) tell(i, i + W + 1, s, m); else tell(i + 1, i + W, s, m);
    }
  };
  const measure = (t: number): void => {
    const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2], ax = X(a), ay = Z(a), bx = X(b), by = Z(b), cx = X(c), cy = Z(c), area = turn(ax, ay, bx, by, cx, cy), ia = at[a], ib = at[b], ic = at[c];
    let most = 0, best = -1;
    if (area > 0) for (let y = Math.min(ay, by, cy), last = Math.max(ay, by, cy); y <= last; y++) for (let x = Math.min(ax, bx, cx), end = Math.max(ax, bx, cx), been = false; x <= end; x++) {
      const u = turn(bx, by, cx, cy, x, y), v = turn(cx, cy, ax, ay, x, y), w = area - u - v;
      if (u < 0 || v < 0 || w < 0) { if (been) break; continue; }
      been = true;
      const i = y * W + x; if (i === ia || i === ib || i === ic) continue;
      const p = u / area, q = v / area, r = w / area; let e = 1e6;
      if (!must[i]) {
        e = Math.max(Math.abs(Y[ia] * p + Y[ib] * q + Y[ic] * r - Y[i]) * H, Math.hypot(A[ia] * p + A[ib] * q + A[ic] * r - A[i], B[ia] * p + B[ib] * q + B[ic] * r - B[i]) * F);
        for (const d of more) e = Math.max(e, Math.abs(d[ia] * p + d[ib] * q + d[ic] * r - d[i]) * R);
      }
      if (e > most) { most = e; best = i; }
    }
    // Between points the two lands are furthest apart where a side of this triangle crosses an old edge, so those crossings are looked at too, for
    // as long as one end of the old edge can still be taken. With both ends taken, the edge itself is in the mesh.
    if (area > 0) for (let k = 0; k < 3; k++) {
      const p = tri[t * 3 + k], q = tri[t * 3 + (k + 1) % 3], ip = at[p], iq = at[q], px = X(p), py = Z(p), dx = X(q) - px, dy = Z(q) - py;
      cross(px, py, dx, dy, (i, j, s, m) => {
        if (taken[i] && taken[j]) return;
        const of = (d: Float64Array): number => d[ip] * (1 - m) + d[iq] * m - d[i] * (1 - s) - d[j] * s;
        let e = Math.max(Math.abs(of(Y)) * H, Math.hypot(of(A), of(B)) * F); for (const d of more) e = Math.max(e, Math.abs(of(d)) * R);
        if (e > most) { most = e; best = taken[i] || (!taken[j] && s > .5) ? j : i; }
      });
    }
    worst[t] = most; where[t] = best;
    if (place[t] < 0) { place[t] = heap.length; heap.push(t); }
    rise(place[t]); sink(place[t]);
  };
  const flush = (): void => { const list = new Set(changed); changed = []; for (const t of list) measure(t); };
  const legal = (a: number): void => {
    const b = twin[a]; if (b < 0) return;
    const a0 = a - a % 3, b0 = b - b % 3, al = a0 + (a + 1) % 3, ar = a0 + (a + 2) % 3, bl = b0 + (b + 2) % 3, br = b0 + (b + 1) % 3, p0 = tri[ar], pr = tri[a], pl = tri[al], p1 = tri[bl];
    const dx = X(p0) - X(p1), dy = Z(p0) - Z(p1), ex = X(pr) - X(p1), ey = Z(pr) - Z(p1), fx = X(pl) - X(p1), fy = Z(pl) - Z(p1), ap = dx * dx + dy * dy, bp = ex * ex + ey * ey, cp = fx * fx + fy * fy;
    if (dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) >= 0) return;
    const hal = twin[al], har = twin[ar], hbl = twin[bl], hbr = twin[br], t0 = add(p0, p1, pl, -1, hbl, hal, a0), t1 = add(p1, p0, pr, t0, har, hbr, b0);
    legal(t0 + 1); legal(t1 + 2);
  };
  /** The new point lies on a side: both triangles there become two. */
  const onSide = (pn: number, a: number): void => {
    const a0 = a - a % 3, al = a0 + (a + 1) % 3, ar = a0 + (a + 2) % 3, p0 = tri[ar], pr = tri[a], pl = tri[al], hal = twin[al], har = twin[ar], b = twin[a];
    if (b < 0) { const t0 = add(pn, p0, pr, -1, har, -1, a0), t1 = add(p0, pn, pl, t0, -1, hal); legal(t0 + 1); legal(t1 + 2); return; }
    const b0 = b - b % 3, bl = b0 + (b + 2) % 3, br = b0 + (b + 1) % 3, p1 = tri[bl], hbl = twin[bl], hbr = twin[br];
    const t0 = add(p0, pr, pn, har, -1, -1, a0), t1 = add(pr, p1, pn, hbr, -1, t0 + 1, b0), t2 = add(p1, pl, pn, hbl, -1, t1 + 1), t3 = add(pl, p0, pn, hal, t0 + 2, t2 + 1);
    legal(t0); legal(t1); legal(t2); legal(t3);
  };
  // It starts from squares of up to 16 grid squares, so that no triangle is ever large.
  let wide = 16; while ((W - 1) % wide || (L - 1) % wide) wide--;
  const M = (W - 1) / wide + 1, K = (L - 1) / wide + 1, row = (M - 1) * 6;
  for (let y = 0; y < K; y++) for (let x = 0; x < M; x++) { at.push((y * W + x) * wide); taken[(y * W + x) * wide] = 1; }
  for (let y = 0; y < K - 1; y++) for (let x = 0; x < M - 1; x++) {
    // Corners a and b, and c and d in the next row. The first triangle meets the square before it, the second the one in the row before.
    const a = y * M + x, b = a + 1, c = a + M, d = c + 1, e = tri.length;
    add(d, a, c, -1, x ? e - 2 : -1, -1); add(a, d, b, e, -1, y ? e - row + 2 : -1);
  }
  flush();
  while (worst[heap[0]] > 1) {
    const t = heap[0], i = where[t]; if (taken[i]) { measure(t); continue; }      // another triangle has taken it since
    const pn = at.length, x = i % W, y = (i - x) / W; at.push(i); taken[i] = 1; changed.push(t);
    // The end of an edge may lie in a triangle further on: walk there, over whichever side it is behind.
    let e = t * 3; for (let k = 0; k < 3;) { const p = e + k, q = e + (k + 1) % 3; if (turn(X(tri[p]), Z(tri[p]), X(tri[q]), Z(tri[q]), x, y) < 0) { e = twin[p] - twin[p] % 3; k = 0; } else k++; }
    const a = tri[e], b = tri[e + 1], c = tri[e + 2];
    if (turn(X(a), Z(a), X(b), Z(b), x, y) === 0) onSide(pn, e);
    else if (turn(X(b), Z(b), X(c), Z(c), x, y) === 0) onSide(pn, e + 1);
    else if (turn(X(c), Z(c), X(a), Z(a), x, y) === 0) onSide(pn, e + 2);
    else {
      const h0 = twin[e], h1 = twin[e + 1], h2 = twin[e + 2], t0 = add(a, b, pn, h0, -1, -1, e), t1 = add(b, c, pn, h1, -1, t0 + 1), t2 = add(c, a, pn, h2, t0 + 2, t1 + 1);
      legal(t0); legal(t1); legal(t2);
    }
    flush();
  }

  // Back to the grid's own points, facing as they did before.
  const side = (a: number, b: number, c: number): number => (P.getZ(b) - P.getZ(a)) * (P.getX(c) - P.getX(a)) - (P.getX(b) - P.getX(a)) * (P.getZ(c) - P.getZ(a));
  const flip = side(at[tri[0]], at[tri[1]], at[tri[2]]) * side(was[0], was[1], was[2]) < 0, index: number[] = [], halves = new Uint8Array(cell.length);
  // A square that keeps its four corners gets its own two triangles back, however the new mesh cuts it.
  for (let e = 0; e < tri.length; e += 3) { const k = cellOf(at[tri[e]], at[tri[e + 1]], at[tri[e + 2]]); if (k >= 0) halves[k]++; }
  const own = (k: number): boolean => cell[k] !== 2 || halves[k] === 2;
  for (let e = 0; e < tri.length; e += 3) {
    const a = at[tri[e]], b = at[tri[e + (flip ? 2 : 1)]], c = at[tri[e + (flip ? 1 : 2)]], k = cellOf(a, b, c);
    if (k < 0 || !own(k)) index.push(a, b, c);
  }
  for (let t = 0; t < was.length; t += 3) if (own(cellOf(was[t], was[t + 1], was[t + 2]))) index.push(was[t], was[t + 1], was[t + 2]);
  const to = new Map<number, number>(), short = Uint32Array.from(index, (i) => { let k = to.get(i); if (k === undefined) to.set(i, (k = to.size)); return k; });
  const g = new BufferGeometry(); g.name = land.name;
  for (const [name, a] of Object.entries(land.attributes)) {
    const k = a.itemSize, d = new Float32Array(to.size * k);
    for (const [i, p] of to) for (let c = 0; c < k; c++) d[p * k + c] = a.getComponent(i, c);
    g.setAttribute(name, new BufferAttribute(d, k));
  }
  g.setIndex(new BufferAttribute(short, 1)); return g;
}
