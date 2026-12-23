// The islands' cliffs are hundreds of separate stones laid on the land. From 500 m on they are gone, and the land has to look like them: so its points
// that lie hidden inside a stone move out to just under the stone's face and wear its colour. One sheet gets simpler far better than loose stones do.
import type { BufferGeometry, Mesh } from 'three';

/** Metres across a cell of the search; how far out a face may lie; and how deep under it the land stays, so that nothing of it shows from close by. */
const CELL = 4, REACH = 14, UNDER = .4;
/** A share of stone past 1 tells the shader to keep a steep face round (shaders/land.ts `stand`): the moved land is one smooth sheet. */
const ROUND = 1.5;

/** The land's points that lie inside a stone, moved. Gives how many. `ground` is indexed, with its colour in `color` and its stone in `aRock`. */
export function underRocks(ground: BufferGeometry, rocks: readonly Mesh[]): number {
  const tri: number[] = [], col: number[] = [], cells = new Map<string, number[]>(), key = (x: number, y: number, z: number): string => `${x} ${y} ${z}`;
  for (const o of rocks) {
    const g = o.geometry, P = g.attributes.position, C = g.attributes.color, n = g.index ? g.index.count : P.count;
    for (let k = 0; k < n; k += 3) {
      const at = [0, 1, 2].map((c) => (g.index ? g.index.getX(k + c) : k + c)), t = tri.length / 9, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], sum = [0, 0, 0];
      for (const i of at) { const p = [P.getX(i), P.getY(i), P.getZ(i)]; tri.push(...p); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); } if (C) { sum[0] += C.getX(i) / 3; sum[1] += C.getY(i) / 3; sum[2] += C.getZ(i) / 3; } }
      col.push(...sum); const a = lo.map((v) => Math.floor(v / CELL)), b = hi.map((v) => Math.floor(v / CELL));
      for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const c = key(x, y, z), l = cells.get(c); if (l) l.push(t); else cells.set(c, [t]); }
    }
  }
  /** The first face from `p` along `d`: how far, whether it is met from inside its stone, and which. */
  const first = (p: number[], d: number[], from: number): { t: number; out: boolean; tri: number } | null => {
    let best: { t: number; out: boolean; tri: number } | null = null; const seen = new Set<number>(); let last = '';
    for (let s = from; s <= REACH; s += CELL / 4) {
      const c = key(...(p.map((v, k) => Math.floor((v + d[k] * s) / CELL)) as [number, number, number])); if (c === last) continue; last = c; if (best && best.t < s - CELL) break;
      for (const t of cells.get(c) ?? []) {
        if (seen.has(t)) continue; seen.add(t); const o = t * 9, e1 = [0, 1, 2].map((k) => tri[o + 3 + k] - tri[o + k]), e2 = [0, 1, 2].map((k) => tri[o + 6 + k] - tri[o + k]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], det = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]); if (Math.abs(det) < 1e-9) continue;
        const r = p.map((v, k) => v - tri[o + k]), q = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]], u = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det, v = -(e1[0] * q[0] + e1[1] * q[1] + e1[2] * q[2]) / det, far = (r[0] * n[0] + r[1] * n[1] + r[2] * n[2]) / det;
        if (u >= 0 && v >= 0 && u + v <= 1 && far > from && far <= REACH && (!best || far < best.t)) best = { t: far, out: det < 0, tri: t };
      }
    }
    return best;
  };

  const P = ground.attributes.position.array as Float32Array, N = ground.attributes.normal.array as Float32Array, C = ground.attributes.color.array as Float32Array, R = ground.attributes.aRock.array as Float32Array, I = ground.index!.array;
  // points that share a place move together, along the mean of the normals the room gives the faces there: round ones, and on steep faces the face's own.
  // (the shelves, told by their share of exactly 1, stay where they are)
  const ways = new Map<number, Map<string, number[]>>();
  for (let t = 0; t < I.length; t += 3) {
    const at = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => P[at[1] + k] - P[at[0] + k]), v = [0, 1, 2].map((k) => P[at[2] + k] - P[at[0] + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    const s = Math.min(1, Math.max(0, (Math.abs(n[1] / l) - .6) / .12)), steep = 1 - s * s * (3 - 2 * s);
    for (const i of at) { const d = [0, 1, 2].map((k) => N[i + k] + (n[k] / l - N[i + k]) * steep), m = 127 / (Math.hypot(...d) || 1), w = d.map((q) => Math.round(q * m)); let all = ways.get(i / 3); if (!all) ways.set(i / 3, (all = new Map())); all.set(w.join(' '), w); }
  }
  const places = new Map<string, number[]>(); for (let i = 0; i < P.length / 3; i++) { if (R[i * 4 + 3] > .99 && R[i * 4 + 3] < 1.02) continue; const k = `${Math.round(P[i * 3] * 500)} ${Math.round(P[i * 3 + 1] * 500)} ${Math.round(P[i * 3 + 2] * 500)}`, l = places.get(k); if (l) l.push(i); else places.set(k, [i]); }
  const moved = new Map<number, number[]>(), out = new Map<number[], { p: number[]; d: number[]; at: number; face: number }>(), of: number[][] = []; let count = 0;
  for (const list of places.values()) {
    for (const i of list) of[i] = list;
    const own = new Map(list.flatMap((i) => [...ways.get(i) ?? []])), d = [0, 1, 2].map((k) => [...own.values()].reduce((a, w) => a + w[k], 0)), l = Math.hypot(...d) || 1, p = [0, 1, 2].map((k) => P[list[0] * 3 + k]); for (let k = 0; k < 3; k++) d[k] /= l;
    // out of one stone it may still be inside the next
    let at = 0, face = -1; for (let turn = 0; turn < 6; turn++) { const hit = first(p, d, at + 1e-3); if (!hit?.out) break; at = hit.t; face = hit.tri; }
    if (face >= 0 && at > UNDER) out.set(list, { p, d, at, face });
  }
  // (one with a neighbour in the open stays, or the sheet between them would come out of the stone's side)
  const open = new Set<number[]>(); for (let t = 0; t < I.length; t += 3) { const l = [of[I[t]], of[I[t + 1]], of[I[t + 2]]]; if (l[0] && l[1] && l[2] && l.some((x) => !out.has(x))) for (const x of l) open.add(x); }
  for (const [list, { p, d, at, face }] of out) {
    if (open.has(list)) continue; count++;
    for (const i of list) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[k] + d[k] * (at - UNDER); C[i * 3 + k] = R[i * 4 + k] = col[face * 3 + k]; } R[i * 4 + 3] = ROUND; moved.set(i, list); }
  }
  // the moved points face the way the new sheet does
  const sum = new Map<number[], number[]>();
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [I[t], I[t + 1], I[t + 2]]) { const l = moved.get(i); if (!l) continue; let s = sum.get(l); if (!s) sum.set(l, (s = [0, 0, 0])); for (let k = 0; k < 3; k++) s[k] += n[k]; }
  }
  for (const [list, s] of sum) { const l = Math.hypot(...s); if (l > 1e-9) for (const i of list) for (let k = 0; k < 3; k++) N[i * 3 + k] = s[k] / l; }
  return count;
}
