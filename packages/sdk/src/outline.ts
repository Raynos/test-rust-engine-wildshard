// Outlines of what a picture shows: as few corners as fit, and never inside what can be seen.
export type P2 = [number, number];

const cross = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const areaOf = (p: readonly P2[]): number => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const inside = (a: P2, b: P2, c: P2, p: P2): boolean => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
const crosses = (a: P2, b: P2, c: P2, d: P2): boolean => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

/** Grows a mask by `r` cells, or shrinks it: a square brush, in two passes. */
export function grow(mask: Uint8Array, w: number, h: number, r: number, on: 0 | 1 = 1): Uint8Array {
  if (r < 1) return mask;
  const brush = (from: Uint8Array, along: number, across: number, step: number, row: number): Uint8Array => {
    const out = new Uint8Array(from.length).fill(1 - on);
    for (let j = 0; j < across; j++) for (let i = 0, left = 0; i < along + r; i++) { // two sweeps in one: `left` counts how long ago the last hit was
      if (i < along && from[j * row + i * step] === on) left = 2 * r + 1;
      if (left > 0) { left--; const at = i - r; if (at >= 0) out[j * row + at * step] = on; }
    }
    return out;
  };
  return brush(brush(mask, w, h, 1, w), h, w, w, 1);
}

const GO = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** From a corner to the cell ahead on the left, for each direction, as what to take off. */
const LEFT = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** The outer edges of a mask's parts, counter-clockwise along the cells' borders. Holes are filled. */
export function trace(cells: Uint8Array, w: number, h: number): P2[][] {
  const mask = cells.slice();
  // Cells that meet only at a corner are joined, or the border would touch itself there.
  for (let more = true; more;) {
    more = false;
    for (let y = 0; y + 1 < h; y++) for (let x = 0; x + 1 < w; x++) {
      const i = y * w + x, a = mask[i], b = mask[i + 1], c = mask[i + w], d = mask[i + w + 1];
      if (a === d && b === c && a !== b) { mask[a ? i + 1 : i] = 1; more = true; }
    }
  }
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : mask[y * w + x]), seen = new Uint8Array(w * h), out: P2[][] = [], stack: number[] = [];
  for (let y0 = 0; y0 < h; y0++) for (let x0 = 0; x0 < w; x0++) {
    if (!at(x0, y0) || seen[y0 * w + x0]) continue;
    seen[y0 * w + x0] = 1; stack.push(y0 * w + x0);
    while (stack.length) {
      const c = stack.pop()!, x = c % w, y = (c - x) / w;
      for (const [i, j] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (at(i, j) && !seen[j * w + i]) { seen[j * w + i] = 1; stack.push(j * w + i); }
    }
    // (x0, y0) is the part's lowest, leftmost cell. Walk its border with the part on the left.
    const loop: P2[] = [];
    let x = x0, y = y0, d = 0; // 0 right, 1 up, 2 left, 3 down
    do {
      const left = at(x - LEFT[d][0], y - LEFT[d][1]), right = at(x - LEFT[(d + 3) % 4][0], y - LEFT[(d + 3) % 4][1]);
      if (!left || right || loop.length === 0) loop.push([x, y]);
      if (!left) d = (d + 1) % 4; else if (right) d = (d + 3) % 4;
      x += GO[d][0]; y += GO[d][1];
    } while (x !== x0 || y !== y0);
    out.push(loop);
  }
  return out;
}

/** The cheapest corner or side to give up, outwards: what it adds, and the outline without it. */
function drop(p: readonly P2[], most: number, allowed: (q: P2) => boolean, clash: (q: P2[], at: number) => boolean): { cost: number; at: number; next: P2[] } | null {
  const n = p.length, list: { cost: number; at: number; put: P2 | null }[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], turn = cross(a, b, c);
    if (turn <= 0) { list.push({ cost: -turn / 2, at: i, put: null }); continue; }
    const d = p[(i + 2) % n]; // the side from b to c goes, and its neighbours run on until they meet
    if (cross(b, c, d) <= 0) continue;
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - d[0], vy = c[1] - d[1], det = ux * vy - uy * vx;
    if (det >= 0) continue;
    const t = ((c[0] - b[0]) * vy - (c[1] - b[1]) * vx) / det, x: P2 = [b[0] + ux * t, b[1] + uy * t];
    const cost = Math.abs(cross(b, x, c)) / 2; // nearly parallel sides meet far away, or nowhere
    if (t > 0 && cost < most && allowed(x)) list.push({ cost, at: i, put: x });
  }
  for (const { cost, at, put } of list.sort((q, r) => q.cost - r.cost || q.at - r.at)) {
    const next = p.slice();
    if (put === null) next.splice(at, 1); else { next[at] = put; next.splice((at + 1) % n, 1); }
    const now = put === null ? at % next.length : at === n - 1 ? next.length - 1 : at;
    if (!clash(next, now) && !(put === null && clash(next, (now + next.length - 1) % next.length))) return { cost, at: now, next };
  }
  return null;
}
/** Whether a side at corner `i` crosses another side. */
function tangled(p: P2[], i: number): boolean {
  const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
  for (let k = 0; k < n; k++) {
    const q = p[k], r = p[(k + 1) % n];
    if (q !== a && q !== b && r !== a && r !== b && crosses(a, b, q, r)) return true;
    if (q !== b && q !== c && r !== b && r !== c && crosses(b, c, q, r)) return true;
    if (q !== a && q !== b && q !== c && (on(a, b, q) || on(b, c, q))) return true;
  }
  return areaOf(p) <= 0;
}
const on = (a: P2, b: P2, q: P2): boolean => Math.abs(cross(a, b, q)) < 1e-9 && (q[0] - a[0]) * (q[0] - b[0]) + (q[1] - a[1]) * (q[1] - b[1]) <= 0;

/**
 * Fits an outline round a part of a mask with few corners: each slides inwards as far as the mask allows, and the
 * cheapest goes while its loss adds at most `worth` cells, or while there are more than `corners`. With `within`, no
 * corner leaves the mask's own rectangle.
 */
export function fit(loop: readonly P2[], mask: Uint8Array, w: number, h: number, worth: number, corners: number, within = false): P2[] {
  const allowed = (q: P2): boolean => !within || (q[0] >= 0 && q[1] >= 0 && q[0] <= w && q[1] <= h);
  const held = (a: P2, b: P2, c: P2, but: [P2, P2, P2] | null): boolean => { // a cell of the mask in the triangle, and not in the other
    if (cross(a, b, c) <= 1e-9) return false;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (mask[y * w + x]) { const p: P2 = [x + 0.5, y + 0.5]; if (inside(a, b, c, p) && !(but && inside(...but, p))) return true; }
    return false;
  };
  let p = loop.slice();
  const slide = (i: number): boolean => {
    const n = p.length, a = p[(i + n - 1) % n], c = p[(i + 1) % n];
    let moved = false;
    for (let step = Math.max(w, h) / 4; step >= 0.5; step /= 2) for (let k = 0; k < 10; k++) {
      const v = p[i], to = k === 8 ? a : c, far = k < 8 ? 1 : Math.sqrt((to[0] - v[0]) ** 2 + (to[1] - v[1]) ** 2);
      if (k > 7 && far <= step) continue;
      const q: P2 = k < 8 ? [v[0] + step * WAYS[k][0], v[1] + step * WAYS[k][1]] : [v[0] + ((to[0] - v[0]) / far) * step, v[1] + ((to[1] - v[1]) / far) * step];
      if (!allowed(q)) continue;
      const one = cross(a, v, q), two = cross(v, c, q);
      if (one + two <= 0.1 * step) continue; // it must take real area away
      if ((one > 0 && held(a, v, q, two < 0 ? [v, q, c] : null)) || (two > 0 && held(v, c, q, one < 0 ? [a, q, v] : null))) continue;
      p[i] = q;
      if (tangled(p, i)) { p[i] = v; continue; }
      moved = true; k = -1;
    }
    return moved;
  };
  while (p.length > 60) { const d = drop(p, (w * h) / 4, allowed, tangled); if (!d) break; p = d.next; } // the staircase goes first
  for (let sweep = 0; sweep < 6; sweep++) { let any = false; for (let i = 0; i < p.length; i++) if (slide(i)) any = true; if (!any) break; }
  while (p.length > 3) {
    const before = p, area = areaOf(p), d = drop(p, (w * h) / 4, allowed, tangled);
    if (!d) break;
    p = d.next;
    for (let sweep = 0; sweep < 2; sweep++) for (let k = -2; k <= 2; k++) slide((((d.at + k) % p.length) + p.length) % p.length);
    if (areaOf(p) - area > worth && before.length <= corners) { p = before; break; }
  }
  return p;
}
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The part of a polygon inside a convex counter-clockwise one. */
export function clip(polygon: readonly P2[], by: readonly P2[]): P2[] {
  let out = polygon.slice();
  for (let i = 0; i < by.length && out.length; i++) {
    const a = by[i], b = by[(i + 1) % by.length], length = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), from = out;
    out = [];
    for (let k = 0; k < from.length; k++) {
      const p = from[k], q = from[(k + 1) % from.length];
      let s = cross(a, b, p) / length, t = cross(a, b, q) / length;
      if (Math.abs(s) < 1e-7) s = 0; if (Math.abs(t) < 1e-7) t = 0;
      if (s >= 0) out.push(p);
      if ((s > 0 && t < 0) || (s < 0 && t > 0)) { const f = s / (s - t); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
    }
  }
  return out.filter((v, i) => { const q = out[(i + 1) % out.length]; return Math.abs(v[0] - q[0]) + Math.abs(v[1] - q[1]) > 1e-7; });
}

/** Cuts a polygon into triangles, the fattest ear first, so none is a sliver without need. */
export function ears(polygon: readonly P2[]): [number, number, number][] {
  const left = polygon.map((_, i) => i), out: [number, number, number][] = [];
  while (left.length > 3) {
    let best = -1, fat = -1;
    for (let i = 0; i < left.length; i++) {
      const ia = left[(i + left.length - 1) % left.length], ib = left[i], ic = left[(i + 1) % left.length], a = polygon[ia], b = polygon[ib], c = polygon[ic], turn = cross(a, b, c);
      if (turn <= 1e-12) { if (turn > -1e-12 && fat < 0) { best = i; fat = 0; } continue; }
      if (left.some((q) => q !== ia && q !== ib && q !== ic && inside(a, b, c, polygon[q]) && polygon[q] !== a && polygon[q] !== c)) continue;
      const long = Math.max((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2, (c[0] - b[0]) ** 2 + (c[1] - b[1]) ** 2, (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2);
      if (turn / long > fat) { fat = turn / long; best = i; }
    }
    if (best < 0) return []; // it crosses itself: the caller keeps the card
    if (fat > 0) out.push([left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]]);
    left.splice(best, 1);
  }
  if (left.length === 3 && cross(polygon[left[0]], polygon[left[1]], polygon[left[2]]) > 1e-12) out.push([left[0], left[1], left[2]]);
  return out;
}

/** Turns the shared side of two triangles where that makes both fatter (Delaunay). */
export function fatten(points: readonly P2[], tris: [number, number, number][]): [number, number, number][] {
  const out = tris.map((t) => t.slice() as [number, number, number]);
  for (let sweep = 0, more = true; more && sweep < 200; sweep++) {
    more = false;
    const side = new Map<string, [number, number]>();
    for (let t = 0; t < out.length && !more; t++) for (let k = 0; k < 3; k++) {
      const a = out[t][k], b = out[t][(k + 1) % 3], c = out[t][(k + 2) % 3], twin = side.get(`${b},${a}`);
      side.set(`${a},${b}`, [t, c]);
      if (!twin) continue;
      const [o, d] = twin, [A, B, C, D] = [a, b, c, d].map((i) => points[i]);
      if (cross(D, B, C) <= 1e-12 || cross(A, D, C) <= 1e-12) continue;
      const ax = A[0] - D[0], ay = A[1] - D[1], bx = B[0] - D[0], by = B[1] - D[1], cx = C[0] - D[0], cy = C[1] - D[1];
      const round = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
      if (round <= 1e-12) continue;
      out[t] = [a, d, c]; out[o] = [d, b, c]; more = true; break;
    }
  }
  return out;
}

/** Adds a point inside one of the triangles, or on a side between two. False when it lies in none. */
export function insert(points: P2[], tris: [number, number, number][], p: P2): boolean {
  const eps = 1e-9, hit = tris.filter(([a, b, c]) => cross(points[a], points[b], p) >= -eps && cross(points[b], points[c], p) >= -eps && cross(points[c], points[a], p) >= -eps);
  if (!hit.length) return false;
  const n = points.push(p) - 1;
  for (const t of hit) {
    tris.splice(tris.indexOf(t), 1);
    for (let k = 0; k < 3; k++) if (cross(points[t[k]], points[t[(k + 1) % 3]], p) > eps) tris.push([t[k], t[(k + 1) % 3], n]);
  }
  return true;
}
