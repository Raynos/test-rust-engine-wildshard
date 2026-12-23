// Fewer corners on what is built. The room tints every triangle a little lighter or darker by chance, so points that look the same are stored
// up to six times over. Where a place's corners face one way and their colours are close, they get one colour between them.
import { Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { simplest } from './slim.ts';

/** How far a colour may be from its neighbours', of its own brightness, and how far their normals may turn (a cosine). */
const NEAR = .035, TURN = .998;

/** The colours of one place are joined where they are alike; a painted edge or a crease stays as it is. */
export function joinCorners(g: BufferGeometry): BufferGeometry {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color as BufferAttribute, rest = Object.entries(g.attributes).filter(([k]) => !/^(position|normal|color)$/.test(k)).map(([, a]) => a as BufferAttribute);
  const by = new Map<string, number[][]>(), share = new Float32Array(P.count), I = g.index!.array;
  for (const i of I) share[i]++;
  for (let i = 0; i < P.count; i++) {
    if (!share[i]) continue;
    const key = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 1000)).join(' ') + rest.map((a) => Array.from({ length: a.itemSize }, (_, k) => Math.round(a.getComponent(i, k) * 4096)).join(' ')).join('/');
    let groups = by.get(key); if (!groups) by.set(key, (groups = []));
    const at = groups.find(([j]) => {
      if (N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) < TURN) return false;
      const most = Math.max(C.getX(j), C.getY(j), C.getZ(j), .02);
      return Math.max(Math.abs(C.getX(i) - C.getX(j)), Math.abs(C.getY(i) - C.getY(j)), Math.abs(C.getZ(i) - C.getZ(j))) < NEAR * most;
    });
    if (at) at.push(i); else groups.push([i]);
  }
  for (const groups of by.values()) for (const l of groups) if (l.length > 1) {
    let w = 0; const c = [0, 0, 0]; for (const i of l) { w += share[i]; for (let k = 0; k < 3; k++) c[k] += C.getComponent(i, k) * share[i]; }
    for (const i of l) { C.setXYZ(i, c[0] / w, c[1] / w, c[2] / w); N.setXYZ(i, N.getX(l[0]), N.getY(l[0]), N.getZ(l[0])); P.setXYZ(i, P.getX(l[0]), P.getY(l[0]), P.getZ(l[0])); }
  }
  return mergeVertices(g, 1e-4);
}

/** How far a point of a loose piece may move where points go, in metres, by how long the piece is: a ring on a lantern keeps its shape, a plank only its bevels' finest step. */
const FINE = [[.15, .002], [.4, .004], [1, .007], [Infinity, .01]] as const;
/** A piece keeps this much of its surface, or no point of it goes. */
const KEPT = .96;

/** Joined corners, and fewer triangles where nobody can tell. */
export const lighter = (g: BufferGeometry, deep = false): BufferGeometry => fewer(joinCorners(g), deep);
/** Fewer triangles where nobody can tell. `deep`: under water and below it, where everything is seen through haze, it may be twice as rough. `hold`: points that stay (shade-edges.ts). */
export function fewer(out: BufferGeometry, deep = false, hold?: Uint8Array): BufferGeometry {
  const P = out.attributes.position, I = out.index!.array, up = Int32Array.from({ length: P.count }, (_, i) => i), same = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else up[root(i)] = root(j); }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const box = new Map<number, number[]>();
  for (const i of I) { const r = root(i); let b = box.get(r); if (!b) box.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])); const p = [P.getX(i), P.getY(i), P.getZ(i)]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[k + 3] = Math.max(b[k + 3], p[k]); } }
  const lists: number[][] = FINE.map(() => []), kept: number[] = [];
  for (let t = 0; t < I.length; t += 3) { const b = box.get(root(I[t]))!, long = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]); lists[FINE.findIndex(([size]) => long <= size)].push(I[t], I[t + 1], I[t + 2]); }
  /** Each piece's box and area, as these triangles have it. */
  const measure = (l: ArrayLike<number>): Map<number, number[]> => {
    const all = new Map<number, number[]>(), p = [new Vector3(), new Vector3(), new Vector3()];
    for (let t = 0; t < l.length; t += 3) {
      const r = root(l[t]); let m = all.get(r); if (!m) all.set(r, (m = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]));
      p.forEach((v, k) => { v.fromBufferAttribute(P as BufferAttribute, l[t + k]); m[0] = Math.min(m[0], v.x); m[1] = Math.min(m[1], v.y); m[2] = Math.min(m[2], v.z); m[3] = Math.max(m[3], v.x); m[4] = Math.max(m[4], v.y); m[5] = Math.max(m[5], v.z); });
      m[6] += p[1].sub(p[0]).cross(p[2].sub(p[0])).length() / 2;
    }
    return all;
  };
  lists.forEach((l, i) => {
    if (!l.length) return; const error = FINE[i][1] * (deep ? 2 : 1), less = simplest(out, l, error, { normal: .03, color: .1, uv: 3, aTile: 10, aNose: 10, aHas: 10 }, hold), now = measure(less), whole = new Set<number>();
    // (a sheet with a front and a back has no rim for the simplifier, which folds it up to nothing: a piece that shrinks stays as it was)
    for (const [r, was] of measure(l)) { const m = now.get(r); if (!m || m[6] < was[6] * KEPT || [0, 1, 2].some((k) => m[k] - was[k] > error * 2 || was[k + 3] - m[k + 3] > error * 2)) whole.add(r); }
    for (let t = 0; t < less.length; t += 3) if (!whole.has(root(less[t]))) kept.push(less[t], less[t + 1], less[t + 2]);
    for (let t = 0; t < l.length; t += 3) if (whole.has(root(l[t]))) kept.push(l[t], l[t + 1], l[t + 2]);
  });
  out.setIndex(kept); return out;
}
