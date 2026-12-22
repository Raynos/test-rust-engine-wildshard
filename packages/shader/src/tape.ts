// A graph flattened to one straight list of scalar steps: no branches, no loops, no calls. The
// same list runs here (as generated JavaScript) and can run in the Rust cook with a small loop
// over `words`, eight pixels at a time. docs: README, "The tape".
import { loopDeps } from './emit.ts';
import { reach, scalarize, ShaderError, whereOf, type Fn, type Lanes, type N } from './ir.ts';
import { bitsOf, JS_PRELUDE, run, SCALAR } from './scalar.ts';

/** Where each input sits in the evaluator's input array. */
export const INPUTS: Record<string, [at: number, size: number]> = {
  pos: [0, 3], nrm: [3, 3], uv: [6, 2], col: [8, 4], extra: [12, 4], view: [16, 3], dist: [19, 1], sun: [20, 1], sky: [21, 1],
  time: [22, 1], seed: [23, 1], ddx_uv: [24, 2], ddy_uv: [26, 2], front: [28, 1], origin: [29, 3], ddx_pos: [32, 3], ddy_pos: [35, 3], eye: [38, 3], px: [41, 2], air: [43, 1],
};
export const INPUT_LANES = 44;
export const ZONE_ROWS = ['sun_dir', 'sun_col', 'sky_zenith', 'sky_horizon', 'sky_ground', 'amb_up', 'amb_down', 'fog'];

/** Codes of the steps that aren't arithmetic. 0 to 15 are kept for these. */
export const CODE = { const: 0, input: 1, param: 2, zone: 3, live: 4, front: 5, texUv: 6, texDx: 7, texDy: 8, texLane: 9 } as const;

export interface Tape {
  /** Four u32 a step: code, a, b, c. A step's register is its place in the list. */
  words: Uint32Array;
  /** The registers holding the results, in the order asked for. */
  out: number[];
  steps: number;
}
export interface TapeNames { param(name: string): number; live(name: string): number; attr(name: string): number; tex(name: string): number }

export function tape(outs: readonly N[], names: TapeNames): Tape {
  const code: number[] = [], seen = new Map<string, number>(), kinds: ('f' | 'i')[] = [], value = new Map<number, number>();
  const put = (c: number, a = 0, b = 0, d = 0, kind: 'f' | 'i' = 'f'): number => {
    const key = `${c},${a},${b},${d}`, old = seen.get(key + kind); if (old !== undefined) return old;
    const r = kinds.length; code.push(c, a >>> 0, b >>> 0, d >>> 0); kinds.push(kind); seen.set(key + kind, r); return r;
  };
  const byCode = new Map(Object.entries(SCALAR).map(([k, v]) => [k, v]));
  const lanes: Lanes<number> = {
    c: (v, kind) => { const r = put(CODE.const, kind === 'f' ? bitsOf(v) : v, kind === 'f' ? 0 : 1, 0, kind); value.set(r, kind === 'f' ? Math.fround(v) : v | 0); return r; },
    op: (name, a, b, c) => {
      const op = byCode.get(name)!, va = value.get(a), vb = b === undefined ? 0 : value.get(b), vc = c === undefined ? 0 : value.get(c);
      if (va !== undefined && vb !== undefined && vc !== undefined) return lanes.c(run(name, va, vb, vc), op.out);
      if (name.endsWith('sel') && va !== undefined) return va ? b! : c!;
      if (name.endsWith('sel') && b === c) return b!;
      if (name === 'fmul' && (va === 1 || vb === 1)) return va === 1 ? b! : a;
      if (name === 'fadd' && (va === 0 || vb === 0)) return va === 0 ? b! : a;
      return put(op.code, a, b ?? 0, c ?? 0, op.out);
    },
  };
  const list = (c: number, at: number, n: number, kind: 'f' | 'i' = 'f') => Array.from({ length: n }, (_, i) => put(c, at + i, 0, 0, kind));

  const evaluate = (roots: readonly N[], args?: number[][]): number[][] => {
    const nodes = reach(roots), deps = loopDeps(nodes), val = new Map<N, number[]>();
    const loops = new Map(nodes.filter((n) => n.op === 'loop').map((n) => [n.k.l as number, n]));
    const body = (l: number): N[] => nodes.filter((n) => { const d = deps.get(n)!; return d.has(l) && [...d].every((q) => q === l || !deps.get(loops.get(q)!)!.has(l)); });
    const acc = new Map<string, number[]>();
    const step = (n: N): void => {
      const a = n.args.map((x) => val.get(x)!);
      switch (n.op) {
        case 'input': { const [at, size] = INPUTS[n.k]; val.set(n, n.k === 'front' ? [put(CODE.front, at, 0, 0, 'i')] : list(CODE.input, at, size)); return; }
        case 'attr': val.set(n, list(CODE.input, INPUTS.extra[0] + names.attr(n.k.name), n.type === 'float' ? 1 : +n.type.slice(-1))); return;
        case 'zone': val.set(n, list(CODE.zone, ZONE_ROWS.indexOf(n.k) * 4, 4)); return;
        case 'param': val.set(n, list(CODE.param, names.param(n.k.name), n.type === 'float' ? 1 : +n.type.slice(-1))); return;
        case 'live': val.set(n, [put(CODE.live, names.live(n.k.name))]); return;
        case 'arg': val.set(n, args![n.k.i]); return;
        case 'tex': {
          const [uv, dx, dy, layer] = a, u = put(CODE.texUv, uv[0], uv[1], names.tex(n.k.name)), NONE = 0xffffffff;
          const x = kinds.length; code.push(CODE.texDx, dx[0], dx[1], layer ? layer[0] : NONE); kinds.push('f'); code.push(CODE.texDy, dy[0], dy[1], u); kinds.push('f');
          val.set(n, [0, 1, 2, 3].map((k) => put(CODE.texLane, u, k, x))); return;
        }
        case 'call': val.set(n, evaluate([(n.k as Fn).body], a)[0]); return;
        case 'loop': {
          const { l, n: count, s } = n.k as { l: number; n: number; s: number }, inside = body(l);
          let state = a.slice(0, s);
          for (let i = 0; i < count; i++) {
            state.forEach((v, j) => acc.set(`${l}.${j}`, v)); acc.set(`${l}`, [lanes.c(i, 'i')]);
            for (const m of inside) step(m);
            state = n.args.slice(s).map((x) => val.get(x)!);
          }
          state.forEach((v, j) => acc.set(`out${l}.${j}`, v)); val.set(n, []); return;
        }
        case 'acc': val.set(n, acc.get(`${n.k.l}.${n.k.i}`)!); return;
        case 'idx': val.set(n, acc.get(`${n.k.l}`)!); return;
        case 'out': val.set(n, acc.get(`out${n.args[0].k.l}.${n.k.i}`)!); return;
      }
      val.set(n, scalarize(n, a, lanes));
    };
    for (const n of nodes) if (!deps.get(n)!.size) step(n);
    return roots.map((n) => { const v = val.get(n); if (!v) throw new ShaderError('this value belongs to a loop and is read outside it', whereOf(n.loc)); return v; });
  };
  const outRegs = evaluate(outs).flat();
  return trim(code, outRegs);
}

const isTex = (c: number) => c === CODE.texUv || c === CODE.texDx || c === CODE.texDy;
/** Drops steps nothing reads and renumbers the rest. */
function trim(code: number[], out: number[]): Tape {
  const n = code.length / 4, keep = new Uint8Array(n), refs = (i: number): number[] => {
    const c = code[4 * i], a = code[4 * i + 1], b = code[4 * i + 2], d = code[4 * i + 3];
    if (c === CODE.texLane) return [a, d, d + 1];
    if (c === CODE.texUv) return [a, b];
    if (c === CODE.texDx) return d === 0xffffffff ? [a, b] : [a, b, d];
    if (c === CODE.texDy) return [a, b];
    if (c < 16) return [];
    const k = ARITY[c]; return [a, b, d].slice(0, k);
  };
  for (const o of out) keep[o] = 1;
  for (let i = n - 1; i >= 0; i--) if (keep[i]) for (const r of refs(i)) keep[r] = 1;
  const to = new Int32Array(n), words: number[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    to[i] = k++;
    const w = code.slice(4 * i, 4 * i + 4), c = w[0];
    if (c === CODE.texLane) { w[1] = to[w[1]]; w[3] = to[w[3]]; } else if (c === CODE.texUv) { w[1] = to[w[1]]; w[2] = to[w[2]]; }
    else if (isTex(c)) { w[1] = to[w[1]]; w[2] = to[w[2]]; if (w[3] !== 0xffffffff) w[3] = to[w[3]]; }
    else if (c >= 16) for (let j = 1; j <= ARITY[c]; j++) w[j] = to[w[j]];
    words.push(...w);
  }
  return { words: Uint32Array.from(words), out: out.map((o) => to[o]), steps: k };
}
const ARITY: Record<number, number> = Object.fromEntries(Object.values(SCALAR).map((o) => [o.code, o.arity]));
const JS_OF = new Map(Object.values(SCALAR).map((o) => [o.code, o]));

export interface EvalContext {
  /** The input lanes of `INPUTS`. */
  input: ArrayLike<number>;
  params: ArrayLike<number>;
  zone: ArrayLike<number>;
  /** The zone's live values. A param holds the place of the one it follows. */
  live: ArrayLike<number>;
  /** Reads a texture: fills `out` with rgba. */
  tex(slot: number, u: number, v: number, dxu: number, dxv: number, dyu: number, dyv: number, out: Float64Array): void;
}
export type Evaluator = (c: EvalContext, out: Float32Array | number[]) => void;

/** Compiles a tape to a JavaScript function that works in 32-bit floats, as the GPU does. */
export function evaluator(t: Tape): Evaluator {
  const w = t.words, src: string[] = [];
  const r = (i: number) => `r${i}`;
  for (let i = 0; i < t.steps; i++) {
    const [c, a, b, d] = [w[4 * i], w[4 * i + 1], w[4 * i + 2], w[4 * i + 3]];
    let e: string;
    if (c === CODE.const) { const v = b ? a | 0 : floatText(a); e = String(v); }
    else if (c === CODE.input) e = `F(I[${a}])`; else if (c === CODE.front) e = `(I[${a}]?1:0)`;
    else if (c === CODE.param) e = `F(P[${a}])`; else if (c === CODE.zone) e = `F(Z[${a}])`; else if (c === CODE.live) e = `F(L[Math.max(0,Math.trunc(P[${a}]))])`;
    else if (c === CODE.texUv || c === CODE.texDx) e = '0';
    else if (c === CODE.texDy) { // the last of the three: everything is known, so read now
      const x = i - 1, dx = [w[4 * x + 1], w[4 * x + 2], w[4 * x + 3]], uv = d;
      const slot = dx[2] === 0xffffffff ? `${w[4 * uv + 3]}` : `${w[4 * uv + 3]}+Math.trunc(Math.max(0,Math.min(15,r${dx[2]})))`;
      src.push(`const x${i}=new Float64Array(4);C.tex(${slot},r${w[4 * uv + 1]},r${w[4 * uv + 2]},r${dx[0]},r${dx[1]},r${a},r${b},x${i});`); e = '0';
    } else if (c === CODE.texLane) e = `F(x${d + 1}[${b}])`;
    else e = JS_OF.get(c)!.js(r(a), r(b), r(d));
    src.push(`const r${i}=${e};`);
  }
  src.push(...t.out.map((o, i) => `O[${i}]=r${o};`));
  return new Function(`${JS_PRELUDE}return (C,O)=>{const I=C.input,P=C.params,Z=C.zone,L=C.live;${src.join('\n')}}`)() as Evaluator;
}
const cv = new DataView(new ArrayBuffer(4));
const floatText = (bits: number): string => { cv.setUint32(0, bits); const f = cv.getFloat32(0); return f < 0 || Object.is(f, -0) ? `(${f})` : String(f); };
