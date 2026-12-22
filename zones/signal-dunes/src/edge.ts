// The zone ends at its square. What crosses the line is cut there; what lies beyond is left out.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

export const EDGE = 250;
/** Cuts a shape at the square, in the zone's own metres, and gives it back; null if nothing is left. `at` places it. */
export function clip(g: BufferGeometry, at: Matrix4): BufferGeometry | null {
  const P = g.getAttribute('position'), n = P.count, X = new Float32Array(n), Z = new Float32Array(n), v = new Vector3(); let out = false;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(at); X[i] = v.x; Z[i] = v.z; out ||= Math.abs(v.x) > EDGE || Math.abs(v.z) > EDGE; }
  if (!out) return g;
  const names = Object.keys(g.attributes), sizes = names.map((k) => g.getAttribute(k).itemSize), rows: number[][] = [], old = new Map<number, number>(), place: [number, number][] = [];
  const point = (i: number): number => { let k = old.get(i); if (k === undefined) { old.set(i, (k = rows.length)); rows.push(names.flatMap((name, a) => Array.from({ length: sizes[a] }, (_, c) => g.getAttribute(name).getComponent(i, c)))); place.push([X[i], Z[i]]); } return k; };
  let index: number[] = []; for (const i of g.index!.array) index.push(point(i));
  for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const next: number[] = [], cut = new Map<string, number>(), over = (k: number): number => side * place[k][axis] - EDGE;
    for (let t = 0; t < index.length; t += 3) {
      const tri = [index[t], index[t + 1], index[t + 2]], d = tri.map(over); if (d.every((e) => e <= 0)) { next.push(...tri); continue; } if (d.every((e) => e >= 0)) continue;
      const poly: number[] = [];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3], da = d[e], db = d[(e + 1) % 3]; if (da <= 0) poly.push(a);
        if (da * db < 0) {
          const key = a < b ? `${a} ${b}` : `${b} ${a}`; let k = cut.get(key);
          if (k === undefined) { const [p, q, s] = a < b ? [a, b, da / (da - db)] : [b, a, db / (db - da)]; k = rows.length; rows.push(rows[p].map((x, c) => x + (rows[q][c] - x) * s)); place.push([0, 1].map((c) => (c === axis ? side * EDGE : place[p][c] + (place[q][c] - place[p][c]) * s)) as [number, number]); cut.set(key, k); }
          poly.push(k);
        }
      }
      for (let k = 2; k < poly.length; k++) next.push(poly[0], poly[k - 1], poly[k]);
    }
    index = next;
  }
  if (!index.length) return null;
  const used = new Map<number, number>(), order: number[] = []; for (const i of index) if (!used.has(i)) { used.set(i, order.length); order.push(i); }
  const made = new BufferGeometry(); let from = 0;
  names.forEach((name, a) => { const d = new Float32Array(order.length * sizes[a]); order.forEach((i, k) => { for (let c = 0; c < sizes[a]; c++) d[k * sizes[a] + c] = rows[i][from + c]; }); made.setAttribute(name, new BufferAttribute(d, sizes[a])); from += sizes[a]; });
  made.setIndex(new BufferAttribute(Uint32Array.from(index, (i) => used.get(i)!), 1)); return made;
}
