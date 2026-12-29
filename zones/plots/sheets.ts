// Plots lay lanes, lawns and ice a few centimetres over one floor that goes through everywhere underneath. From afar shapes are coarser than those centimetres, and the
// lower floor came through in shards. So the floor is taken away under each such sheet, all but a rim that nobody sees.
import type { Corners } from './read.ts';

/** Sheets: these parts, facing up. A sheet lies at most `OVER` metres over what it hides, and is a rectangle of at least `LEAST` square metres. */
const PARTS = ['Kit', 'Paving', 'Water'], OVER = 0.1, LEAST = 4;
/** So far the lower one goes on under the upper one's edge, for eyes near the ground. */
const RIM = 0.15;
type P = [x: number, z: number];
interface Rect { y: number; x0: number; x1: number; z0: number; z1: number }
interface Flat { c: Corners; at: number; y: number; tri: P[]; polys: P[][] }

const mm = (v: number): number => Math.round(v * 1000), key = (p: P): string => `${mm(p[0])},${mm(p[1])}`;
const area = (p: P[]): number => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

function flats(c: Corners): Flat[] {
  const out: Flat[] = [];
  for (let i = 0; i < c.pos.length / 3; i += 3) {
    const y = c.pos[i * 3 + 1]; if (![0, 1, 2].every((k) => c.nrm[(i + k) * 3 + 1] > 0.99 && Math.abs(c.pos[(i + k) * 3 + 1] - y) < 0.001)) continue;
    const tri = [0, 1, 2].map((k): P => [c.pos[(i + k) * 3], c.pos[(i + k) * 3 + 2]]); if (Math.abs(area(tri)) > 1e-4) out.push({ c, at: i, y, tri, polys: [tri] });
  }
  return out;
}

/** Rectangles made of two triangles, joined where they lie side by side. */
function rects(all: Flat[]): Rect[] {
  const halves = new Map<string, { r: Rect; sum: number }>();
  for (const f of all) {
    const xs = f.tri.map((p) => p[0]), zs = f.tri.map((p) => p[1]), r = { y: f.y, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }, whole = (r.x1 - r.x0) * (r.z1 - r.z0), a = Math.abs(area(f.tri));
    if (Math.abs(whole / 2 - a) > 0.002 * whole) continue;
    const k = [r.y, r.x0, r.x1, r.z0, r.z1].map(mm).join(), h = halves.get(k); if (h) h.sum += a; else halves.set(k, { r, sum: a });
  }
  const list = [...halves.values()].filter((h) => h.sum > 0.995 * (h.r.x1 - h.r.x0) * (h.r.z1 - h.r.z0)).map((h) => h.r), near = (a: number, b: number): boolean => Math.abs(a - b) < 0.002;
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < list.length; i++) for (let j = list.length - 1; j > i; j--) {
      const a = list[i], b = list[j]; if (!near(a.y, b.y)) continue;
      const beside = near(a.z0, b.z0) && near(a.z1, b.z1) && (near(a.x1, b.x0) || near(b.x1, a.x0)), behind = near(a.x0, b.x0) && near(a.x1, b.x1) && (near(a.z1, b.z0) || near(b.z1, a.z0));
      if (beside || behind) { list[i] = { y: a.y, x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) }; list.splice(j, 1); again = true; }
    }
  }
  return list.filter((r) => (r.x1 - r.x0) * (r.z1 - r.z0) >= LEAST).map((r) => ({ y: r.y, x0: r.x0 + RIM, x1: r.x1 - RIM, z0: r.z0 + RIM, z1: r.z1 - RIM })).filter((r) => r.x1 > r.x0 && r.z1 > r.z0);
}

/** What of a convex shape lies on one side of a line along an axis. */
function side(poly: P[], axis: 0 | 1, at: number, below: boolean): P[] {
  const out: P[] = [], inside = (p: P): boolean => (below ? p[axis] <= at : p[axis] >= at);
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]; if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) { const t = (at - a[axis]) / (b[axis] - a[axis]), o = a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t; out.push(axis === 0 ? [at, o] : [o, at]); }
  });
  const clean = out.filter((p, i) => key(p) !== key(out[(i + 1) % out.length])); return clean.length > 2 && Math.abs(area(clean)) > 1e-5 ? clean : [];
}
function without(poly: P[], r: Rect): P[][] {
  if (!side(side(side(side(poly, 0, r.x0, false), 0, r.x1, true), 1, r.z0, false), 1, r.z1, true).length) return [poly];
  const mid = side(side(poly, 0, r.x0, false), 0, r.x1, true); return [side(poly, 0, r.x0, true), side(poly, 0, r.x1, false), side(mid, 1, r.z0, true), side(mid, 1, r.z1, false)].filter((p) => p.length);
}

/** A convex shape as triangles; its points may lie on one line. */
function triangles(poly: P[]): P[][] {
  if (poly.length === 3) return [poly];
  const n = poly.length, whole = Math.sign(area(poly)), fan = (from: number): P[][] => Array.from({ length: n - 2 }, (_, i) => [poly[from], poly[(from + i + 1) % n], poly[(from + i + 2) % n]]);
  for (let i = 0; i < n; i++) { const f = fan(i); if (f.every((t) => area(t) * whole > 1e-4)) return f; }
  const mid: P = [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n]; return poly.map((p, i) => [mid, p, poly[(i + 1) % n]]);
}

/** Takes the lower sheet away under the upper one. Where one triangle is cut its neighbour gets the same points, so no gap opens between them. */
export function openUnder(parts: Map<string, Corners>): void {
  const all = PARTS.flatMap((n) => (parts.has(n) ? flats(parts.get(n)!) : [])), heights = [...new Set(all.map((f) => mm(f.y)))], hiding = new Set(heights.filter((y) => heights.some((l) => y - l > 5 && y - l <= OVER * 1000)));
  const over = rects(all.filter((f) => hiding.has(mm(f.y)))), gone = new Map<Corners, Set<number>>();
  const levels = new Map<string, Flat[]>(); for (const f of all) { const k = `${PARTS.findIndex((n) => parts.get(n) === f.c)} ${mm(f.y)}`; levels.set(k, [...(levels.get(k) ?? []), f]); }
  for (const level of levels.values()) {
    const hides = over.filter((r) => r.y - level[0].y > 0.005 && r.y - level[0].y <= OVER); if (!hides.length) continue;
    const fresh = new Map<string, P[]>(), cell = (x: number, z: number): string => `${Math.floor(x / 4)},${Math.floor(z / 4)}`, cut = new Set<Flat>();
    for (const f of level) {
      const xs = f.tri.map((p) => p[0]), zs = f.tri.map((p) => p[1]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      for (const r of hides) if (r.x0 < x1 && r.x1 > x0 && r.z0 < z1 && r.z1 > z0) { const next = f.polys.flatMap((p) => without(p, r)); if (next.length !== 1 || next[0] !== f.polys[0]) { f.polys = next; cut.add(f); } }
      if (cut.has(f)) { const own = new Set(f.tri.map(key)); for (const p of f.polys.flat()) if (!own.has(key(p))) { const k = cell(...p); fresh.set(k, [...(fresh.get(k) ?? []), p]); } }
    }
    for (const f of level) {
      f.polys = f.polys.map((poly) => {
        const out: P[] = [];
        poly.forEach((a, i) => {
          const b = poly[(i + 1) % poly.length], d: P = [b[0] - a[0], b[1] - a[1]], l = d[0] * d[0] + d[1] * d[1], on = new Map<string, [number, P]>(); out.push(a);
          for (let cx = Math.floor((Math.min(a[0], b[0]) - 0.01) / 4); cx <= Math.floor((Math.max(a[0], b[0]) + 0.01) / 4); cx++) for (let cz = Math.floor((Math.min(a[1], b[1]) - 0.01) / 4); cz <= Math.floor((Math.max(a[1], b[1]) + 0.01) / 4); cz++)
            for (const p of fresh.get(`${cx},${cz}`) ?? []) { const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l; if (t <= 0 || t >= 1 || Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]) > 0.001 || key(p) === key(a) || key(p) === key(b)) continue; on.set(key(p), [t, p]); }
          out.push(...[...on.values()].sort((p, q) => p[0] - q[0]).map(([, p]) => p));
        });
        return out;
      });
      if (!cut.has(f) && f.polys[0].length === 3) continue;
      let g = gone.get(f.c); if (!g) gone.set(f.c, (g = new Set())); g.add(f.at);
      const { c, at, tri: [a, b, d] } = f, det = area(f.tri) * 2;
      for (const t of f.polys.flatMap(triangles)) for (const p of t) {
        const w = [area([p, b, d]) * 2 / det, area([a, p, d]) * 2 / det, area([a, b, p]) * 2 / det], mix = (list: number[], size: number, k: number): number => w.reduce((s, v, i) => s + v * list[(at + i) * size + k], 0);
        c.pos.push(p[0], f.y, p[1]); c.nrm.push(c.nrm[at * 3], c.nrm[at * 3 + 1], c.nrm[at * 3 + 2]); for (let k = 0; k < 3; k++) c.col.push(mix(c.col, 3, k)); for (let k = 0; k < 2; k++) c.uv.push(mix(c.uv, 2, k));
      }
    }
  }
  for (const [c, g] of gone) for (const [list, n] of [[c.pos, 9], [c.nrm, 9], [c.col, 9], [c.uv, 6]] as const) { let to = 0; for (let t = 0; t < list.length / n; t++) if (!g.has(t * 3)) { if (to !== t) for (let k = 0; k < n; k++) list[to * n + k] = list[t * n + k]; to++; } list.length = to * n; }
}
