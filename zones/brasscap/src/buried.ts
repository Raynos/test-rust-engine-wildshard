// What lies wholly inside the rock: the feet of posts, the undersides of crates, a wall's footing. Nobody can see it, and it is left out.
import type { Room } from './build-room.ts';

/** Metres a side of the squares the rock is sorted into, and how deep in the rock a point has to lie. */
const CELL = 2, DEEP = .03;
/** So near the zone's edge nothing is left out, in metres: the ring's own check asks there what stands behind a floor that ends at the line (tools/world/src/below.ts). */
const LINE = 16, WIDE = 500;
/**
 * Says of a triangle, by its corners in the room's metres, whether all of it lies in the rock. The rock is a skin. From a point inside it, the
 * first skin met on the way up, down and to the four sides shows its back; a cave shows its front. One front, or no more than three backs, and the thing stays.
 */
export function buried(room: Room): (corners: readonly (readonly [number, number, number])[]) => boolean {
  const V: number[] = [], low = -10, N = 280, sorted = [0, 1, 2].map(() => new Map<number, number[]>()), cell = (v: number): number => Math.floor((v - low) / CELL);
  for (const { positions: P, indices: I } of room.chunks) for (let t = 0; t < I.length; t += 3) {
    const id = V.length / 9; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) V.push(P[I[t + k] * 3 + c]);
    for (let axis = 0; axis < 3; axis++) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3], end = (c: number, f: (...v: number[]) => number): number => cell(f(V[id * 9 + c], V[id * 9 + 3 + c], V[id * 9 + 6 + c]));
      for (let i = end(a, Math.min); i <= end(a, Math.max); i++) for (let k = end(b, Math.min); k <= end(b, Math.max); k++) { const at = i * N + k, list = sorted[axis].get(at); if (list) list.push(id); else sorted[axis].set(at, [id]); }
    }
  }
  /** Along one axis, both ways: 1 for the back of the skin, -1 for its front or a back that is too near, 0 for nothing. */
  const met = (p: readonly number[], axis: number): [number, number] => {
    const [a, b] = [(axis + 1) % 3, (axis + 2) % 3], far = [Infinity, Infinity], back = [0, 0];
    for (const id of sorted[axis].get(cell(p[a]) * N + cell(p[b])) ?? []) {
      const o = id * 9, ua = V[o + 3 + a] - V[o + a], ub = V[o + 3 + b] - V[o + b], va = V[o + 6 + a] - V[o + a], vb = V[o + 6 + b] - V[o + b], d = ua * vb - ub * va; if (Math.abs(d) < 1e-9) continue;
      const pa = p[a] - V[o + a], pb = p[b] - V[o + b], u = (pa * vb - pb * va) / d, v = (ua * pb - ub * pa) / d; if (u < 0 || v < 0 || u + v > 1) continue;
      const h = V[o + axis] + u * (V[o + 3 + axis] - V[o + axis]) + v * (V[o + 6 + axis] - V[o + axis]) - p[axis], way = h > 0 ? 0 : 1, away = Math.abs(h); if (away >= far[way]) continue;
      // (`d` is the skin's own way along this axis)
      far[way] = away; back[way] = (way ? d < 0 : d > 0) && away > DEEP ? 1 : -1;
    }
    return back as [number, number];
  };
  const inside = (p: readonly number[]): boolean => { let n = 0; for (const axis of [1, 0, 2]) for (const s of met(p, axis)) { if (s < 0) return false; n += s; } return n > 3; };
  const half = (p: readonly number[], q: readonly number[]): number[] => p.map((v, k) => (v + q[k]) / 2);
  const inner = (p: readonly number[]): boolean => [p[0], p[2]].every((v) => v > LINE && v < WIDE - LINE);
  return ([p, q, r]) => [p, q, r].every(inner) && [p, q, r, half(p, q), half(q, r), half(r, p), half(half(p, q), r)].every(inside);
}
