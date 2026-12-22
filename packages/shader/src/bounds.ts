// Works out how large a value can get, so vertex movement can be proved small enough for the
// engine's culling boxes. Each lane has a lowest and highest value; vectors also have a longest length.
import { baseOf, isConst, reach, sizeOf, type Fn, type N } from './ir.ts';

export interface Range { lo: number[]; hi: number[]; len: number }
const INF = Infinity;
const lane = (lo: number[], hi: number[], len = INF): Range => {
  const far = Math.hypot(...lo.map((l, i) => Math.max(Math.abs(l), Math.abs(hi[i]))));
  const n = Math.min(len, Number.isNaN(far) ? INF : far);
  return { lo: lo.map((x) => (Number.isNaN(x) ? -INF : Math.max(x, -n))), hi: hi.map((x) => (Number.isNaN(x) ? INF : Math.min(x, n))), len: n };
};
const any = (size: number): Range => lane(Array(size).fill(-INF), Array(size).fill(INF));
const within = (size: number, lo: number, hi: number): Range => lane(Array(size).fill(lo), Array(size).fill(hi));
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);

/** `ranges` gives the declared range of a param or attribute. */
export function bound(out: N, ranges: (n: N) => [number, number] | undefined, args?: Range[], turn: ReadonlyMap<string, Range> = new Map()): Range {
  const memo = new Map<N, Range>(), ends = new Map<N, Range[]>();
  for (const n of reach([out])) memo.set(n, one(n, n.args.map((a) => memo.get(a)!)));
  return memo.get(out)!;

  function one(n: N, a: Range[]): Range {
    const size = Math.max(1, sizeOf(n.type)), f = (g: (i: number) => [number, number], len = INF): Range => {
      const r = Array.from({ length: size }, (_, i) => g(i)); return lane(r.map((x) => x[0]), r.map((x) => x[1]), len);
    };
    const corners = (i: number, g: (x: number, y: number) => number): [number, number] => {
      const [p, q] = a, c = [g(p.lo[i], q.lo[i]), g(p.lo[i], q.hi[i]), g(p.hi[i], q.lo[i]), g(p.hi[i], q.hi[i])];
      return [Math.min(...c), Math.max(...c)];
    };
    const mono = (g: (x: number) => number) => f((i) => [g(a[0].lo[i]), g(a[0].hi[i])]);
    if (n.op === 'loop') { // run the loop on ranges, one turn at a time
      const { l, n: count, s } = n.k as { l: number; n: number; s: number };
      let state = a.slice(0, s);
      for (let i = 0; i < count; i++) {
        const now = new Map(turn); state.forEach((r, j) => now.set(`${l}.${j}`, r)); now.set(`${l}`, within(1, i, i));
        state = n.args.slice(s).map((x) => bound(x, ranges, args, now));
      }
      ends.set(n, state);
    }
    if (n.op === 'out') return ends.get(n.args[0])![n.k.i];
    if (n.op === 'acc') return turn.get(`${n.k.l}.${n.k.i}`) ?? any(size);
    if (n.type === 'tuple') return any(1);
    if (baseOf(n.type) === 'b') return within(size, 0, 1);
    switch (n.op) {
      case 'const': return lane(n.k, n.k);
      case 'arg': return args?.[n.k.i] ?? any(size);
      case 'input': switch (n.k) {
        case 'nrm': return lane([-1, -1, -1], [1, 1, 1], 1.001);
        case 'seed': case 'sun': case 'sky': return within(1, 0, 1);
        case 'col': return within(size, 0, INF);
        case 'time': return within(1, 0, INF);
      } return any(size);
      case 'zone': return n.k === 'sun_dir' ? lane([-1, -1, -1, -INF], [1, 1, 1, INF]) : any(size);
      case 'param': case 'attr': case 'live': { const r = ranges(n); return r ? within(size, r[0], r[1]) : any(size); }
      case 'tex': return within(4, 0, 1);
      case 'call': { const fn = n.k as Fn; if (fn.engine) return within(1, 0, 1); return bound(fn.body, ranges, a); }
      case 'idx': return turn.get(`${n.k.l}`) ?? within(1, 0, 15);
      case 'add': return f((i) => [a[0].lo[i] + a[1].lo[i], a[0].hi[i] + a[1].hi[i]], a[0].len + a[1].len);
      case 'sub': return f((i) => [a[0].lo[i] - a[1].hi[i], a[0].hi[i] - a[1].lo[i]], a[0].len + a[1].len);
      case 'neg': return f((i) => [-a[0].hi[i], -a[0].lo[i]], a[0].len);
      case 'mul': { // a vector scaled by one number keeps its direction, so its length only scales
        const s = n.args.findIndex((q) => q.op === 'splat'), same = n.args[0] === n.args[1];
        const big = (r: Range) => Math.max(...r.hi.map(Math.abs), ...r.lo.map(Math.abs));
        const len = s >= 0 ? times(a[1 - s].len, big(a[s])) : Math.min(times(a[0].len, big(a[1])), times(a[1].len, big(a[0])));
        return f((i) => { const [lo, hi] = corners(i, times); return [same ? Math.max(0, lo) : lo, hi]; }, len);
      }
      case 'div': case 'sdiv': // safe when the divisor stays on one side of zero
        return a[1].lo.every((lo, i) => lo >= 1e-6 || a[1].hi[i] <= -1e-6) ? f((i) => corners(i, (x, y) => (x === 0 ? 0 : x / y))) : any(size);
      case 'min': return f((i) => [Math.min(a[0].lo[i], a[1].lo[i]), Math.min(a[0].hi[i], a[1].hi[i])]);
      case 'max': return f((i) => [Math.max(a[0].lo[i], a[1].lo[i]), Math.max(a[0].hi[i], a[1].hi[i])]);
      case 'clamp': return f((i) => [Math.min(Math.max(a[0].lo[i], a[1].lo[i]), a[2].hi[i]), Math.min(Math.max(a[0].hi[i], a[1].hi[i]), a[2].hi[i])]);
      case 'saturate': return mono((x) => Math.min(1, Math.max(0, x)));
      case 'smoothstep': case 'step': case 'fract': return within(size, 0, 1);
      case 'sin': case 'cos': case 'sign': return within(size, -1, 1);
      case 'atan2': case 'acos': case 'atan': case 'asin': return within(size, -Math.PI, Math.PI);
      case 'abs': return f((i) => { const lo = a[0].lo[i], hi = a[0].hi[i], far = Math.max(Math.abs(lo), Math.abs(hi)); return [lo > 0 ? lo : hi < 0 ? -hi : 0, far]; }, a[0].len);
      case 'floor': return mono(Math.floor);
      case 'ceil': case 'round': return f((i) => [Math.floor(a[0].lo[i]), Math.ceil(a[0].hi[i])]);
      case 'trunc': case 'cast': return a[0].lo.length === size ? mono((x) => x) : any(size);
      case 'sqrt': return mono((x) => Math.sqrt(Math.max(0, x)));
      case 'exp': return mono(Math.exp);
      case 'pow': if (isConst(n.args[1]) && n.args[1].k[0] > 0) return f((i) => [Math.max(0, a[0].lo[i]) ** n.args[1].k[i], Math.max(0, a[0].hi[i]) ** n.args[1].k[i]]); return within(size, 0, INF);
      case 'mix': { // between the two ends when the amount is 0 to 1
        const inside = a[2].lo.every((x) => x >= 0) && a[2].hi.every((x) => x <= 1);
        return inside ? f((i) => [Math.min(a[0].lo[i], a[1].lo[i]), Math.max(a[0].hi[i], a[1].hi[i])], Math.max(a[0].len, a[1].len)) : any(size);
      }
      case 'select': return f((i) => [Math.min(a[1].lo[i], a[2].lo[i]), Math.max(a[1].hi[i], a[2].hi[i])], Math.max(a[1].len, a[2].len));
      case 'mod': return isConst(n.args[1]) && n.args[1].k.every((x: number) => x > 0) ? f((i) => [0, n.args[1].k[i]]) : any(size);
      case 'dot': { const m = times(a[0].len, a[1].len); return within(1, n.args[0] === n.args[1] ? 0 : -m, m); }
      case 'length': return within(1, 0, a[0].len);
      case 'normalize': return lane(Array(size).fill(-1), Array(size).fill(1), 1.0001);
      case 'cross': return lane([-INF, -INF, -INF], [INF, INF, INF], times(a[0].len, a[1].len));
      case 'splat': return f(() => [a[0].lo[0], a[0].hi[0]]);
      case 'swz': return f((i) => [a[0].lo[n.k[i]], a[0].hi[n.k[i]]], new Set(n.k).size === n.k.length ? a[0].len : INF);
      case 'join': return lane(a.flatMap((r) => r.lo), a.flatMap((r) => r.hi));
      case 'lut': return f((i) => { const c = (n.k as number[][]).map((r) => r[i]); return [Math.min(...c), Math.max(...c)]; });
    }
    return any(size);
  }
}
