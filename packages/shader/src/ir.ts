// The graph itself: plain nodes, their types, and a builder that shares equal nodes, folds
// constants and drops work that does nothing.
import { run } from './scalar.ts';

export type Base = 'f' | 'i' | 'u' | 'b';
export type Type =
  | 'float' | 'vec2' | 'vec3' | 'vec4' | 'int' | 'ivec2' | 'ivec3' | 'ivec4'
  | 'uint' | 'uvec2' | 'uvec3' | 'uvec4' | 'bool' | 'bvec2' | 'bvec3' | 'bvec4' | 'tuple';

const NAMES: Record<Base, Type[]> = {
  f: ['float', 'vec2', 'vec3', 'vec4'], i: ['int', 'ivec2', 'ivec3', 'ivec4'],
  u: ['uint', 'uvec2', 'uvec3', 'uvec4'], b: ['bool', 'bvec2', 'bvec3', 'bvec4'],
};
const INFO = {} as Record<Type, { b: Base; n: number }>;
for (const b of ['f', 'i', 'u', 'b'] as const) NAMES[b].forEach((t, i) => { INFO[t] = { b, n: i + 1 }; });
INFO.tuple = { b: 'f', n: 0 };
export const baseOf = (t: Type): Base => INFO[t].b;
export const sizeOf = (t: Type): number => INFO[t].n;
export const typeOf = (b: Base, n: number): Type => NAMES[b][n - 1];
export const wgslType = (t: Type): string => {
  const { b, n } = INFO[t], s = { f: 'f32', i: 'i32', u: 'u32', b: 'bool' }[b];
  return n === 1 ? s : b === 'b' ? `vec${n}<bool>` : `vec${n}${b}`;
};

/** One step of a graph. `k` holds what isn't another node: a name, a constant, a swizzle. */
export interface N { readonly op: string; readonly type: Type; readonly args: readonly N[]; readonly k?: any; loc?: Loc; key?: number }
/** Where an author wrote a node. The stack is only read when something goes wrong. */
export interface Loc { stack?: string; at?: string }

/** A function that stays a function in the output when it is called more than once. */
export interface Fn {
  name: string; key: string; params: { name: string; type: Type }[]; ret: Type; body: N;
  /** Supplied by the engine's prelude: called by name, never written into a module. */
  engine?: boolean;
}

export class ShaderError extends Error {
  readonly where: string;
  constructor(message: string, where = '') { super(where ? `${where}: ${message}` : message); this.name = 'ShaderError'; this.where = where; }
}

/** What a step costs, in rough operations; the same scale as the old graphs. */
export const COST: Record<string, number> = {
  div: 2, sdiv: 3, mod: 3, pow: 4, sin: 4, cos: 4, tan: 6, asin: 8, acos: 8, atan: 6, atan2: 8, exp: 4, log: 4, sqrt: 2, isqrt: 2,
  dot: 2, cross: 3, length: 3, normalize: 3, mix: 2, clamp: 2, smoothstep: 5, select: 2, tex: 4, screen: 4, lut: 2, live: 1, rem: 4,
  const: 0, input: 0, param: 0, zone: 0, attr: 0, swz: 0, join: 0, splat: 0, arg: 0, acc: 0, idx: 0, out: 0, bits: 0,
};
export const costOf = (op: string): number => COST[op] ?? 1;
/** Steps that only name or rearrange a value. They don't count against the limits. */
export const FREE: ReadonlySet<string> = new Set(['const', 'input', 'param', 'zone', 'attr', 'swz', 'join', 'splat', 'arg', 'acc', 'idx', 'out', 'bits']);

/** Where scalar work goes: into numbers now (folding) or onto a tape. */
export interface Lanes<R> { c(v: number, kind: 'f' | 'i'): R; op(name: string, a: R, b?: R, c?: R): R }
const now: Lanes<number> = { c: (v) => v, op: (name, a, b, c) => run(name, a, b, c) };

const LT: Record<Base, string> = { f: 'flt', i: 'ilt', u: 'ult', b: 'ilt' };
/** Splits one step into scalar operations. `a` holds the lanes of each argument. */
export function scalarize<R>(n: N, a: R[][], x: Lanes<R>): R[] {
  const size = sizeOf(n.type), t0 = n.args[0]?.type ?? n.type, b0 = baseOf(t0);
  const f = (v: number) => x.c(v, 'f'), i = (v: number) => x.c(v, 'i');
  const each = (g: (p: R, q: R, r: R) => R): R[] => Array.from({ length: size }, (_, j) => {
    const at = (l: R[] | undefined) => (l ? l[l.length === 1 ? 0 : j] : undefined) as R;
    return g(at(a[0]), at(a[1]), at(a[2]));
  });
  const num = (fo: string, io: string, uo = io) => each((p, q) => x.op(b0 === 'f' ? fo : b0 === 'u' ? uo : io, p, q));
  const not = (p: R) => x.op('ixor', p, i(1));
  const dot = (p: R[], q: R[]) => p.map((v, j) => x.op('fmul', v, q[j])).reduce((s, v) => x.op('fadd', s, v));
  const clamp01 = (p: R) => x.op('fmin', x.op('fmax', p, f(0)), f(1));
  const guard = (q: R) => x.op('fsel', x.op('flt', x.op('fabs', q), f(1e-6)), f(1e-6), q);
  switch (n.op) {
    case 'const': return (n.k as number[]).map((v) => x.c(v, baseOf(n.type) === 'f' ? 'f' : 'i'));
    case 'add': return num('fadd', 'iadd');
    case 'sub': return num('fsub', 'isub');
    case 'mul': return num('fmul', 'imul');
    case 'div': return num('fdiv', 'idiv', 'udiv');
    case 'sdiv': return each((p, q) => x.op('fdiv', p, guard(q)));
    case 'rem': return b0 === 'f' ? each((p, q) => x.op('fsub', p, x.op('fmul', q, x.op('ftrunc', x.op('fdiv', p, q))))) : num('', 'irem', 'urem');
    case 'mod': return each((p, q) => { const d = guard(q); return x.op('fsub', p, x.op('fmul', d, x.op('ffloor', x.op('fdiv', p, d)))); });
    case 'neg': return each((p) => (b0 === 'f' ? x.op('fneg', p) : x.op('isub', i(0), p)));
    case 'abs': return each((p) => (b0 === 'f' ? x.op('fabs', p) : x.op('isel', x.op('ilt', p, i(0)), x.op('isub', i(0), p), p)));
    case 'floor': case 'ceil': case 'trunc': case 'round': case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
    case 'atan': case 'exp': case 'log': return each((p) => x.op('f' + n.op, p));
    case 'isqrt': return each((p) => x.op('fdiv', f(1), x.op('fsqrt', p)));
    case 'atan2': return each((p, q) => x.op('fatan2', p, q));
    case 'pow': return each((p, q) => x.op('fpow', p, q));
    case 'fract': return each((p) => x.op('fsub', p, x.op('ffloor', p)));
    case 'sign': return b0 === 'f' ? each((p) => x.op('fsel', x.op('flt', f(0), p), f(1), x.op('fsel', x.op('flt', p, f(0)), f(-1), f(0))))
      : each((p) => x.op('isub', x.op('ilt', i(0), p), x.op('ilt', p, i(0))));
    case 'min': return b0 === 'f' ? num('fmin', '') : each((p, q) => x.op('isel', x.op(LT[b0], p, q), p, q));
    case 'max': return b0 === 'f' ? num('fmax', '') : each((p, q) => x.op('isel', x.op(LT[b0], q, p), p, q));
    case 'saturate': return each(clamp01);
    case 'clamp': return b0 === 'f' ? each((p, lo, hi) => x.op('fmin', x.op('fmax', p, lo), hi))
      : each((p, lo, hi) => { const m = x.op('isel', x.op(LT[b0], p, lo), lo, p); return x.op('isel', x.op(LT[b0], hi, m), hi, m); });
    case 'mix': return each((p, q, t) => x.op('fadd', x.op('fmul', p, x.op('fsub', f(1), t)), x.op('fmul', q, t)));
    case 'step': return each((e, p) => x.op('fsel', x.op('fle', e, p), f(1), f(0)));
    case 'smoothstep': return each((lo, hi, p) => {
      const t = clamp01(x.op('fdiv', x.op('fsub', p, lo), x.op('fsub', hi, lo)));
      return x.op('fmul', x.op('fmul', t, t), x.op('fsub', f(3), x.op('fmul', f(2), t)));
    });
    case 'dot': return b0 === 'f' ? [dot(a[0], a[1])] : [a[0].map((v, j) => x.op('imul', v, a[1][j])).reduce((s, v) => x.op('iadd', s, v))];
    case 'length': return [x.op('fsqrt', dot(a[0], a[0]))];
    case 'normalize': { const l = x.op('fdiv', f(1), x.op('fsqrt', x.op('fmax', dot(a[0], a[0]), f(1e-12)))); return a[0].map((v) => x.op('fmul', v, l)); }
    case 'cross': { const [p, q] = a, c = (j: number, k: number) => x.op('fsub', x.op('fmul', p[j], q[k]), x.op('fmul', q[j], p[k])); return [c(1, 2), c(2, 0), c(0, 1)]; }
    case 'lt': return each((p, q) => x.op(LT[b0], p, q));
    case 'le': return each((p, q) => (b0 === 'f' ? x.op('fle', p, q) : not(x.op(LT[b0], q, p))));
    case 'eq': return num('feq', 'ieq');
    case 'ne': return num('feq', 'ieq').map(not);
    case 'and': case 'band': return each((p, q) => x.op('iand', p, q));
    case 'or': case 'bor': return each((p, q) => x.op('ior', p, q));
    case 'bxor': return each((p, q) => x.op('ixor', p, q));
    case 'bnot': return each((p) => x.op('ixor', p, i(-1)));
    case 'shl': return each((p, q) => x.op('ishl', p, q));
    case 'shr': return each((p, q) => x.op(b0 === 'u' ? 'ushr' : 'ishr', p, q));
    case 'not': return each(not);
    case 'any': return [a[0].reduce((p, q) => x.op('ior', p, q))];
    case 'all': return [a[0].reduce((p, q) => x.op('iand', p, q))];
    case 'select': return each((c, p, q) => x.op(baseOf(n.type) === 'f' ? 'fsel' : 'isel', c, p, q));
    case 'cast': {
      const to = baseOf(n.type);
      return each((p) => {
        if (to === 'f') return b0 === 'f' ? p : x.op(b0 === 'u' ? 'u2f' : 'i2f', p);
        if (to === 'b') return b0 === 'f' ? not(x.op('feq', p, f(0))) : not(x.op('ieq', p, i(0)));
        return b0 === 'f' ? x.op(to === 'u' ? 'f2u' : 'f2i', p) : p;
      });
    }
    case 'bits': { const to = baseOf(n.type); return each((p) => (to === 'f' && b0 !== 'f' ? x.op('bits2f', p) : to !== 'f' && b0 === 'f' ? x.op('f2bits', p) : p)); }
    case 'splat': return Array.from({ length: size }, () => a[0][0]);
    case 'join': return a.flat();
    case 'swz': return (n.k as number[]).map((j) => a[0][j]);
    case 'lut': { // a constant table read by a runtime index, held inside the table
      const table = n.k as number[][], kind = baseOf(n.type) === 'f' ? 'f' : 'i', idx = a[0][0];
      return Array.from({ length: size }, (_, j) => {
        let r = x.c(table[table.length - 1][j], kind);
        for (let q = table.length - 2; q >= 0; q--) r = x.op(kind === 'f' ? 'fsel' : 'isel', x.op('ilt', idx, i(q + 1)), x.c(table[q][j], kind), r);
        return r;
      });
    }
  }
  throw new ShaderError(`no scalar form for "${n.op}"`, whereOf(n.loc));
}

export const f32 = Math.fround;
export const isConst = (n: N): boolean => n.op === 'const';
export const isAll = (n: N, v: number): boolean => isConst(n) && (n.k as number[]).every((x) => x === v);
const NOFOLD = new Set(['input', 'param', 'zone', 'live', 'attr', 'arg', 'acc', 'idx', 'loop', 'out', 'call', 'tex', 'screen', 'ddx', 'ddy']);
const COMMUTES = new Set(['add', 'mul', 'min', 'max', 'eq', 'ne', 'and', 'or', 'band', 'bor', 'bxor', 'dot']);

/** Values that can be seen to be 0 or more without knowing the inputs. */
export function neverNegative(n: N): boolean {
  switch (n.op) {
    case 'const': return (n.k as number[]).every((x) => x >= 0);
    case 'abs': case 'saturate': case 'sqrt': case 'length': case 'exp': case 'step': case 'smoothstep': case 'fract': case 'isqrt': return true;
    case 'max': return n.args.some(neverNegative);
    case 'min': case 'add': return n.args.every(neverNegative);
    case 'mul': return n.args[0] === n.args[1] || n.args.every(neverNegative);
    case 'dot': return n.args[0] === n.args[1];
    case 'splat': case 'swz': case 'cast': return neverNegative(n.args[0]);
    case 'idx': return true;
    case 'join': return n.args.every(neverNegative);
    case 'select': return neverNegative(n.args[1]) && neverNegative(n.args[2]);
    case 'input': return n.k === 'sun' || n.k === 'sky' || n.k === 'dist' || n.k === 'air' || n.k === 'seed';
  }
  return false;
}

/** Values that can be seen to stay at least 1e-6 from zero. */
function clearOfZero(n: N): boolean {
  switch (n.op) {
    case 'const': return (n.k as number[]).every((x) => Math.abs(x) >= 1e-6);
    case 'max': return n.args.some((a) => neverNegative(a) && clearOfZero(a));
    case 'add': return n.args.every(neverNegative) && n.args.some(clearOfZero);
    case 'exp': return false;
    case 'splat': case 'swz': return clearOfZero(n.args[0]);
    case 'join': return n.args.every(clearOfZero);
  }
  return false;
}

const LANEWISE: ReadonlySet<string> = new Set(['add', 'sub', 'mul', 'div', 'sdiv', 'neg', 'min', 'max', 'mix', 'saturate', 'clamp', 'abs', 'floor', 'ceil', 'fract', 'trunc', 'round', 'step', 'select', 'pow', 'sqrt', 'mod']);
/** Makes nodes. Equal nodes are the same object, constants are worked out, no-ops vanish. */
export class Build {
  #seen = new Map<string, N>();
  #ids = 0;
  loops = 0;
  loc: Loc | undefined;

  node(op: string, type: Type, args: readonly N[] = [], k?: any): N {
    const extra = k === undefined ? '' : op === 'call' ? (k as Fn).key : JSON.stringify(k);
    const key = `${op} ${type} ${args.map((a) => a.key).join(',')} ${extra}`;
    const old = this.#seen.get(key);
    if (old) return old;
    const n: N = { op, type, args, k, loc: this.loc, key: this.#ids++ };
    this.#seen.set(key, n);
    return n;
  }
  const(type: Type, v: readonly number[]): N {
    const b = baseOf(type);
    const vals = v.map((x) => (b === 'f' ? f32(x) : b === 'b' ? +!!x : x | 0)).map((x) => (Object.is(x, -0) ? 0 : x));
    if (b === 'f') for (const x of vals) if (!Number.isFinite(x)) throw new ShaderError(`this always works out to ${x}`, whereOf(this.loc));
    return this.node('const', type, [], vals);
  }
  f(v: number): N { return this.const('float', [v]); }
  i(v: number): N { return this.const('int', [v]); }
  bool(v: boolean): N { return this.const('bool', [+v]); }
  fill(type: Type, v: number): N { return this.const(type, Array(sizeOf(type)).fill(v)); }
  splat(a: N, type: Type): N { return a.type === type ? a : this.mk('splat', type, [a]); }
  /** One or more components. */
  pick(a: N, m: number[]): N { return this.mk('swz', typeOf(baseOf(a.type), m.length), [a], m); }

  /** view x dist, whose direction and length are already known. */
  #toEye(n: N): [N, N] | undefined {
    if (n.op === 'neg') { const v = this.#toEye(n.args[0]); return v && [this.mk('neg', 'vec3', [v[0]]), v[1]]; }
    if (n.op !== 'mul') return;
    const V = n.args.find((q) => q.op === 'input' && q.k === 'view'), d = n.args.find((q) => q.op === 'splat' && q.args[0].op === 'input' && q.args[0].k === 'dist');
    return V && d && [V, d.args[0]];
  }
  /** One lane of a value, if working it out from its parts gives a constant. */
  #laneConst(a: N, i: number): N | undefined {
    if (!LANEWISE.has(a.op) || this.#trying > 12) return;
    this.#trying++;
    try {
      const args: N[] = [];
      for (const q of a.args) args.push(sizeOf(q.type) === 1 ? q : this.pick(q, [i]));
      if (a.op === 'select' ? !isConst(args[0]) && !(isConst(args[1]) && args[1] === args[2]) : !args.some(isConst)) return;
      const r = this.mk(a.op, typeOf(baseOf(a.type), 1), args); return isConst(r) ? r : undefined;
    } catch (e) { if (e instanceof ShaderError) return; throw e; } finally { this.#trying--; }
  }
  #trying = 0;
  /** Makes a node, simplified. Argument sizes must already match. */
  mk(op: string, type: Type, args: readonly N[] = [], k?: any): N {
    if (NOFOLD.has(op)) return this.node(op, type, args, k);
    if (op === 'const') return this.const(type, k);
    // forms that are only safe for some values are rewritten here, once the constants are known
    if (op === 'spow') {
      const [a, b] = args, e = isConst(b) ? (b.k as number[])[0] : NaN;
      if ([0, 1, 2, 3, 4].includes(e) && isAll(b, e)) return this.mk('pow', type, args);
      return this.mk('pow', type, [neverNegative(a) ? a : this.mk('max', type, [a, this.fill(type, 0)]), b]);
    }
    if (op === 'smoothstep') {
      const [lo, hi, x] = args, one = this.fill(type, 1);
      const cmp = isConst(lo) && isConst(hi) ? (lo.k as number[]).map((v, i) => Math.sign(hi.k[i] - v)) : [NaN];
      if (cmp.every((c) => c < 0)) return this.mk('sub', type, [one, this.mk('smoothstep', type, [hi, lo, x])]);
      if (cmp.every((c) => c === 0)) return this.mk('step', type, [lo, x]);
      if (!cmp.every((c) => c > 0)) {
        const t = this.mk('saturate', type, [this.mk('sdiv', type, [this.mk('sub', type, [x, lo]), this.mk('sub', type, [hi, lo])])]);
        return this.mk('mul', type, [this.mk('mul', type, [t, t]), this.mk('sub', type, [this.fill(type, 3), this.mk('mul', type, [this.fill(type, 2), t])])]);
      }
    }
    if (args.every(isConst)) return this.const(type, scalarize({ op, type, args, k, loc: this.loc }, args.map((a) => a.k), now));
    const [a, b, c] = args, fl = baseOf(type) === 'f';
    switch (op) {
      case 'add':
        if (isAll(a, 0)) return b;
        if (isAll(b, 0)) return a;
        if (fl && b.op === 'neg') return this.mk('sub', type, [a, b.args[0]]);
        if (fl && a.op === 'sub' && a.args[1] === b) return a.args[0];
        if (fl && b.op === 'sub' && b.args[1] === a) return b.args[0];
        break;
      case 'sub':
        if (isAll(b, 0)) return a;
        if (a === b) return this.fill(type, 0);
        if (isAll(a, 0)) return this.mk('neg', type, [b]);
        if (a.op === 'add' && fl && a.args.includes(b)) return a.args[0] === b ? a.args[1] : a.args[0]; // eye - place is view x dist
        if (b.op === 'add' && fl && b.args.includes(a)) return this.mk('neg', type, [b.args[0] === a ? b.args[1] : b.args[0]]);
        break;
      case 'mul':
        if (isAll(a, 1)) return b;
        if (isAll(b, 1)) return a;
        if (isAll(a, 0) || isAll(b, 0)) return this.fill(type, 0);
        if (isAll(b, -1)) return this.mk('neg', type, [a]);
        if (isAll(a, -1)) return this.mk('neg', type, [b]);
        break;
      case 'div': case 'sdiv':
        if (isAll(b, 1) || isAll(a, 0)) return a;
        if (op === 'sdiv' && clearOfZero(b)) return this.mk('div', type, args);
        break;
      case 'neg': if (a.op === 'neg') return a.args[0]; break;
      case 'pow': {
        if (!isConst(b)) break;
        const e = (b.k as number[])[0], sq = () => this.mk('mul', type, [a, a]);
        if (!isAll(b, e)) break;
        if (e === 0) return this.fill(type, 1);
        if (e === 1) return a;
        if (e === 0.5) return this.mk('sqrt', type, [a]);
        if (e === 2) return sq();
        if (e === 3) return this.mk('mul', type, [sq(), a]);
        if (e === 4) return this.mk('mul', type, [sq(), sq()]);
        break;
      }
      case 'mix': if (isAll(c, 0) || a === b) return a; if (isAll(c, 1)) return b; break;
      case 'min': case 'max': case 'band': case 'bor': if (a === b) return a; break;
      case 'and':
        if (a === b || isAll(b, 1)) return a;
        if (isAll(a, 1)) return b;
        if (isAll(a, 0) || isAll(b, 0)) return this.fill(type, 0);
        break;
      case 'or':
        if (a === b || isAll(b, 0)) return a;
        if (isAll(a, 0)) return b;
        if (isAll(a, 1) || isAll(b, 1)) return this.fill(type, 1);
        break;
      case 'not': if (a.op === 'not') return a.args[0]; break;
      case 'normalize': { const v = this.#toEye(a); if (v) return v[0]; break; }
      case 'length': { const v = this.#toEye(a); if (v) return v[1]; break; }
      case 'saturate': case 'abs': case 'floor': if (a.op === op) return a; break;
      case 'select':
        if (b === c) return b;
        if (isConst(a) && sizeOf(a.type) === 1) return a.k[0] ? b : c;
        if (type === 'bool' && isConst(b) && isConst(c)) return b.k[0] ? a : this.mk('not', 'bool', [a]);
        if (a.op === 'not') return this.mk('select', type, [a.args[0], c, b]);
        // the same question asked again inside an arm has a known answer
        if (b.op === 'select' && b.args[0] === a) return this.mk('select', type, [a, b.args[1], c]);
        if (c.op === 'select' && c.args[0] === a) return this.mk('select', type, [a, b, c.args[2]]);
        break;
      case 'swz': {
        const m = k as number[];
        if (m.length === sizeOf(a.type) && m.every((x, j) => x === j)) return a;
        if (a.op === 'swz') return this.mk('swz', type, [a.args[0]], m.map((j) => a.k[j]));
        if (a.op === 'splat') return this.splat(a.args[0], type);
        if (a.op === 'join') {
          const at = a.args.flatMap((q) => Array.from({ length: sizeOf(q.type) }, (_, j) => [q, j] as [N, number]));
          const picks = m.map((j) => at[j]);
          if (picks.every(([q]) => q === picks[0][0])) return this.mk('swz', type, [picks[0][0]], picks.map(([, j]) => j));
          return this.mk('join', type, picks.map(([q, j]) => (sizeOf(q.type) === 1 ? q : this.pick(q, [j]))));
        }
        if (sizeOf(a.type) === 1) return this.splat(a, type);
        if (m.length === 1) { const r = this.#laneConst(a, m[0]); if (r) return r; }
        break;
      }
      case 'join': {
        if (args.length === 1) return a;
        const out: N[] = [];
        const cut = (z: N): [N, number[]] => (z.op === 'swz' ? [z.args[0], z.k] : [z, Array.from({ length: sizeOf(z.type) }, (_, j) => j)]);
        for (const q of args) { // neighbours cut from the same value go back together
          const p = out[out.length - 1];
          if (p && isConst(p) && isConst(q)) { out[out.length - 1] = this.const(typeOf(baseOf(q.type), p.k.length + q.k.length), [...p.k, ...q.k]); continue; }
          if (p && !isConst(p) && !isConst(q)) {
            const [pa, pm] = cut(p), [qa, qm] = cut(q);
            if (pa === qa && sizeOf(pa.type) > 1) { out[out.length - 1] = this.pick(pa, [...pm, ...qm]); continue; }
          }
          out.push(q);
        }
        if (out.length === 1) return out[0];
        if (sizeOf(out[0].type) === 1 && out.every((q) => q === out[0])) return this.mk('splat', type, [out[0]]);
        return this.node('join', type, out);
      }
      case 'splat': if (type === a.type) return a; break;
      case 'cast': if (a.type === type) return a; break;
    }
    // a + b and b + a are the same step
    if (args.length === 2 && COMMUTES.has(op) && (a.key ?? 0) > (b.key ?? 0)) return this.node(op, type, [b, a], k);
    return this.node(op, type, args, k);
  }
}

/** "file.ts:12:9" of the first stack line outside this package's own source. */
export function whereOf(loc?: Loc): string {
  if (!loc) return '';
  if (loc.at !== undefined) return loc.at;
  for (const line of (loc.stack ?? '').split('\n').slice(1)) {
    const m = /(?:\(|at )(?:async )?(?:file:\/\/)?(\/[^()]*?):(\d+):(\d+)\)?$/.exec(line);
    if (m && !m[1].includes('/packages/shader/src/') && !m[1].includes('/node_modules/')) return (loc.at = `${decodeURI(m[1])}:${m[2]}:${m[3]}`);
  }
  return (loc.at = '');
}
export function here(): Loc {
  const loc: Loc = {}, was = Error.stackTraceLimit;
  Error.stackTraceLimit = 24; Error.captureStackTrace(loc, here); Error.stackTraceLimit = was;
  return loc;
}

/** Every node the outputs need, arguments first. */
export function reach(outs: readonly N[]): N[] {
  const done = new Set<N>(), list: N[] = [];
  const stack: [N, number][] = [];
  for (const o of outs) {
    if (done.has(o)) continue;
    done.add(o); stack.push([o, 0]);
    while (stack.length) {
      const top = stack[stack.length - 1], a = top[0].args[top[1]++];
      if (!a) { list.push(top[0]); stack.pop(); } else if (!done.has(a)) { done.add(a); stack.push([a, 0]); }
    }
  }
  return list;
}
