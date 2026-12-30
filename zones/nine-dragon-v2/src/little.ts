// Parts a mesh into what is large in it and what is little, so that a bucket needn't stand as long as the house beside it.
import { BufferAttribute, BufferGeometry } from 'three';

/** One piece, all that hangs together, by its box: how long it is, how wide (the second of its three measures: a slanted rod counts as wider than it is, never as thinner), and its middle */
export interface Hangs { long: number; wide: number; at: readonly [number, number, number]; /** its corners */ low: readonly number[]; high: readonly number[] }
/** By the pieces that hang together: those shorter than `size` metres are the little ones. */
export const bySize = (g: BufferGeometry, size: number): [large: BufferGeometry | null, little: BufferGeometry | null] => { const by = sorted(g, (p) => (p.long < size ? 1 : 0)); return [by.get(0) ?? null, by.get(1) ?? null]; };
/** `g` in two: the pieces for whose second longest side `is` says yes, and the rest. */
export const bySide = (g: BufferGeometry, is: (wide: number) => boolean): { large: BufferGeometry | null; rest: BufferGeometry | null } => { const by = sorted(g, (p) => is(p.wide)); return { large: by.get(true) ?? null, rest: by.get(false) ?? null }; };
/** A mesh for each answer that `of` gives for its pieces. */
export function sorted<K>(g: BufferGeometry, of: (p: Hangs) => K): Map<K, BufferGeometry> {
  const p = g.getAttribute('position').array, ix = g.index!.array, n = p.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), first = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < n; i++) { const k = `${p[i * 3]} ${p[i * 3 + 1]} ${p[i * 3 + 2]}`, f = first.get(k); if (f === undefined) first.set(k, i); else up[root(i)] = root(f); }
  for (let i = 0; i < ix.length; i += 3) { const a = root(ix[i]!); up[root(ix[i + 1]!)] = a; up[root(ix[i + 2]!)] = a; }
  const low = new Float64Array(n * 3).fill(Infinity), high = new Float64Array(n * 3).fill(-Infinity);
  for (let i = 0; i < n; i++) { const r = root(i) * 3; for (let a = 0; a < 3; a++) { low[r + a] = Math.min(low[r + a]!, p[i * 3 + a]!); high[r + a] = Math.max(high[r + a]!, p[i * 3 + a]!); } }
  const lists = new Map<K, number[]>(), told = new Map<number, number[]>();
  for (let i = 0; i < ix.length; i += 3) {
    const r = root(ix[i]!) * 3; let l = told.get(r);
    if (!l) { const size = [0, 1, 2].map((a) => high[r + a]! - low[r + a]!).sort((a, b) => a - b), k = of({ long: size[2]!, wide: size[1]!, at: [0, 1, 2].map((a) => (low[r + a]! + high[r + a]!) / 2) as [number, number, number], low: [...low.subarray(r, r + 3)], high: [...high.subarray(r, r + 3)] }); l = lists.get(k); if (!l) lists.set(k, (l = [])); told.set(r, l); }
    l.push(ix[i]!, ix[i + 1]!, ix[i + 2]!);
  }
  return new Map([...lists].map(([k, l]) => [k, part(g, l)!]));
}
/** A mesh for each thing: pieces whose boxes meet are one thing, and what is shorter than `small` goes with the nearest larger thing up to `near` metres away: a cup with its table. Else it goes with its like in the same metre. */
export function bunches(g: BufferGeometry, small: number, near: number): BufferGeometry[] {
  const all: Hangs[] = []; sorted(g, (p) => (all.push(p), 0));
  const up = all.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }, MEET = .01;
  const apart = (a: Hangs, b: Hangs): number => Math.hypot(...[0, 1, 2].map((k) => Math.max(0, a.low[k]! - b.high[k]!, b.low[k]! - a.high[k]!)));
  // By their left sides, so that each is held against few others.
  const order = all.map((_, i) => i).sort((a, b) => all[a]!.low[0]! - all[b]!.low[0]!);
  order.forEach((i, n) => { for (let m = n + 1; m < order.length && all[order[m]!]!.low[0]! <= all[i]!.high[0]! + MEET; m++) if (apart(all[i]!, all[order[m]!]!) <= MEET) up[root(order[m]!)] = root(i); });
  const things = new Map<number, Hangs>();
  all.forEach((p, i) => {
    const r = root(i), t = things.get(r) ?? p, low = p.low.map((v, k) => Math.min(v, t.low[k]!)), high = p.high.map((v, k) => Math.max(v, t.high[k]!)), size = low.map((v, k) => high[k]! - v).sort((a, b) => a - b);
    things.set(r, { long: size[2]!, wide: size[1]!, at: low.map((v, k) => (v + high[k]!) / 2) as unknown as Hangs['at'], low, high });
  });
  const large = [...things].filter(([, t]) => t.long >= small), key = new Map<number, string>(large.map(([r]) => [r, `${r}`]));
  for (const [r, t] of things) {
    if (key.has(r)) continue; let best = near, with_ = `in ${t.at.map(Math.floor).join(' ')}`;
    for (const [q, l] of large) { const d = apart(t, l); if (d < best) { best = d; with_ = `${q}`; } }
    key.set(r, with_);
  }
  let n = 0; return [...sorted(g, () => key.get(root(n++))!).values()];
}
function part(g: BufferGeometry, index: readonly number[]): BufferGeometry {
  const to = new Map<number, number>(), out = new BufferGeometry(), mine = index.map((i) => { let k = to.get(i); if (k === undefined) to.set(i, (k = to.size)); return k; });
  for (const name of Object.keys(g.attributes)) { const a = g.getAttribute(name), w = a.itemSize, d = new Float32Array(to.size * w); for (const [i, k] of to) for (let c = 0; c < w; c++) d[k * w + c] = a.array[i * w + c]!; out.setAttribute(name, new BufferAttribute(d, w)); }
  out.setIndex(mine); return out;
}
