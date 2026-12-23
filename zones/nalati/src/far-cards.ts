// The room's far tree, with loose cards enough for the cook to close it.
import { BufferAttribute, BufferGeometry } from 'three';

/**
 * Each upright card in two halves, one on either side of the trunk. The cook closes a far crown to a few triangles only if it has four loose pieces
 * or more, and a broad tree has two cards. Pieces that touch count as one, so `gap` parts the halves: 0.001 of the tree's height, 2 cm.
 */
export function halved(g: BufferGeometry, gap = .001): BufferGeometry {
  const names = ['position', ...Object.keys(g.attributes).filter((n) => n !== 'position')], all = names.map((n) => g.getAttribute(n) as BufferAttribute), P = all[0], idx = g.index!.array;
  const into = Array.from({ length: P.count }, (_, i) => i), root = (i: number): number => { while (into[i] !== i) i = into[i]; return i; };
  for (let i = 0; i < idx.length; i += 3) { into[root(idx[i + 1])] = root(idx[i]); into[root(idx[i + 2])] = root(idx[i]); }
  // The way across each card: towards its point furthest from the trunk, which stands at 0, 0.
  const way = new Map<number, number[]>();
  for (let i = 0; i < P.count; i++) { const at = root(i), d = [P.getX(i), P.getZ(i)], best = way.get(at); if (!best || Math.hypot(d[0], d[1]) > Math.hypot(best[0], best[1])) way.set(at, d); }
  const out: number[][] = [], index: number[] = [], ids = new Map<string, number>(), point = (i: number): number[] => all.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)));
  for (let i = 0; i < idx.length; i += 3) {
    const at = root(idx[i]), [x, z] = way.get(at)!, l = Math.hypot(x, z), from = [0, 1, 2].map((k) => point(idx[i + k]));
    for (const side of [1, -1]) {
      const off = from.map((v) => side * (v[0] * x + v[2] * z) / l - gap), kept: number[][] = [];
      from.forEach((v, k) => {
        const n = (k + 1) % 3, t = off[k] / (off[k] - off[n]);
        if (off[k] >= 0) kept.push(v);
        if (off[k] * off[n] < 0) kept.push(v.map((q, j) => q + (from[n][j] - q) * t));
      });
      const to = kept.map((v) => {
        const key = `${at} ${side} ${v.map((q) => q.toFixed(6)).join()}`; let id = ids.get(key);
        if (id === undefined) { ids.set(key, (id = out.length)); out.push(v); }
        return id;
      });
      for (let k = 1; k + 1 < to.length; k++) index.push(to[0], to[k], to[k + 1]);
    }
  }
  const h = new BufferGeometry(); let first = 0;
  names.forEach((n, a) => { const size = all[a].itemSize, s = first; h.setAttribute(n, new BufferAttribute(Float32Array.from(out.flatMap((v) => v.slice(s, s + size))), size)); first += size; });
  h.setIndex(index); return h;
}
