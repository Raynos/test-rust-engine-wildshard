// Runs a room's own node shaders (three.js TSL) and writes them down as WGSL for the engine. The room's functions are called as they
// are; what they build here is not three's graph but this small one, which knows the range of every number. So a shader can be written
// for one place only (`up` between .8 and 1, no mine rock), and whatever can't happen there is never written.
//
// It knows as much of TSL as rooms use to colour and light a surface. Vertex stages, loops and compute are not in it.

export type Range = readonly [number, number];
const INF = Infinity, ANY: Range = [-INF, INF], UNIT: Range = [0, 1];

/** A node: a number, a vector (2 to 4) or a yes or no (size 0). */
export class N {
  readonly size: number; readonly op: string; readonly args: readonly N[];
  c?: readonly number[];
  /** Function name, swizzle, input text, picture. */
  what: any;
  /** How it changes from pixel to pixel, for inputs. */
  slope?: [N, N] | null;
  ranges?: readonly Range[];
  mut: boolean;
  /** A setting (uniform) reads its value when it is written down, not when it is made. */
  holder?: { value: any };
  bound?: N;
  constructor(size: number, op: string, args: readonly N[] = [], what?: any) { this.size = size; this.op = op; this.args = args; this.what = what; this.mut = args.some((a) => a.mut); }
  get value(): any { return this.holder ? this.holder.value : this.what?.value; }
  set value(v: any) { if (this.holder) this.holder.value = v; else if (this.op === 'pic') this.what = v; else throw new Error('tsl: only a setting has a value'); }
}
export interface N { [k: string]: any }

const same = new Map<string, N>(); let ids = 0; const idOf = new WeakMap<N, number>();
const id = (n: N): number => { let i = idOf.get(n); if (i === undefined) idOf.set(n, (i = ids++)); return i; };
/** The same sum twice is one node, unless it reads something that changes on the way. */
function node(size: number, op: string, args: readonly N[] = [], what?: any): N {
  if (args.some((a) => a.mut) || typeof what === 'object') return new N(size, op, args, what);
  const key = `${size} ${op} ${args.map(id).join()} ${what ?? ''}`; let n = same.get(key); if (!n) same.set(key, (n = new N(size, op, args, what))); return n;
}
export const constant = (...c: number[]): N => { const key = `c ${c.join()}`; let n = same.get(key); if (!n) { n = new N(c.length, 'const'); n.c = c; same.set(key, n); } return n; };
/** Something the engine hands to the shader: how it is written there, what it can be, and how it changes from pixel to pixel. */
export function input(text: string, size: number, o: { range?: Range | readonly Range[]; slope?: [N, N] } = {}): N {
  const n = new N(size, 'in', [], text); n.ranges = !o.range ? undefined : typeof o.range[0] === 'number' ? Array.from({ length: size }, () => o.range as Range) : o.range as readonly Range[]; n.slope = o.slope ?? null; return n;
}
/** A name that means something else in each shader: the point, the normal, the eye. */
export const slot = (name: string, size: number): N => { const n = new N(size, 'slot', [], name); n.mut = true; return n; };
export const bind = (s: N, to: N): void => { s.bound = to; };

const isN = (v: any): v is N => v instanceof N;
export const as = (v: any): N => {
  if (isN(v)) return v; if (typeof v === 'number') return constant(v); if (typeof v === 'boolean') return truth(v);
  if (v?.isColor) return constant(v.r, v.g, v.b); if (v?.isVector4) return constant(v.x, v.y, v.z, v.w); if (v?.isVector3) return constant(v.x, v.y, v.z); if (v?.isVector2) return constant(v.x, v.y);
  throw new Error(`tsl: ${String(v)} is no node`);
};
const truth = (v: boolean): N => { const n = node(0, 'truth', [], v); n.c = [v ? 1 : 0]; return n; };

// ---------------------------------------------------------------- what can be asked of a node
const wide = (args: readonly N[]): number => Math.max(...args.map((a) => a.size));
const bin = (op: string, a: any, b: any): N => { const x = as(a), y = as(b); return node(wide([x, y]), op, [x, y]); };
const fun = (name: string, ...v: any[]): N => { const a = v.map(as); return node(wide(a), 'fn', a, name); };
const one = (name: string, ...v: any[]): N => node(1, 'fn', v.map(as), name);
const chain = (op: string) => (a: any, ...rest: any[]): N => rest.reduce((x, y) => bin(op, x, y), a);
export const add = chain('+'), sub = chain('-'), mul = chain('*'), div = chain('/');
export const min = (a: any, ...r: any[]): N => r.reduce((x, y) => fun('min', x, y), a), max = (a: any, ...r: any[]): N => r.reduce((x, y) => fun('max', x, y), a);
export const mix = (a: any, b: any, t: any): N => fun('mix', a, b, t), clamp = (v: any, a: any = 0, b: any = 1): N => fun('clamp', v, a, b);
export const smoothstep = (a: any, b: any, v: any): N => fun('smoothstep', a, b, v), step = (a: any, v: any): N => fun('step', a, v);
export const pow = (a: any, b: any): N => fun('pow', a, b), abs = (a: any): N => fun('abs', a), floor = (a: any): N => fun('floor', a), fract = (a: any): N => fun('fract', a), sqrt = (a: any): N => fun('sqrt', a);
export const sin = (a: any): N => fun('sin', a), cos = (a: any): N => fun('cos', a), exp = (a: any): N => fun('exp', a), log = (a: any): N => fun('log', a), sign = (a: any): N => fun('sign', a), tanh = (a: any): N => fun('tanh', a);
export const atan = (a: any, b?: any): N => (b === undefined ? fun('atan', a) : fun('atan2', a, b));
export const negate = (a: any): N => mul(a, -1), oneMinus = (a: any): N => sub(1, a), reflect = (a: any, b: any): N => fun('reflect', a, b), normalize = (a: any): N => fun('normalize', a), cross = (a: any, b: any): N => fun('cross', a, b);
export const dot = (a: any, b: any): N => one('dot', a, b), length = (a: any): N => one('length', a);
export const select = (c: any, a: any, b: any): N => { const x = as(a), y = as(b); return node(wide([x, y]), 'select', [yes(c), x, y]); };
/** A condition: a truth value that was kept in a variable is a number there, 1 or 0. */
const yes = (v: any): N => { const n = as(v); return n.size === 0 ? n : node(0, 'cmp', [n, as(.5)], '>'); };
const cmp = (op: string) => (a: any, b: any): N => node(0, 'cmp', [as(a), as(b)], op);
const both = (a: any, b: any): N => node(0, 'and', [yes(a), yes(b)]), either = (a: any, b: any): N => node(0, 'or', [yes(a), yes(b)]);
const vec = (n: number) => (...v: any[]): N => {
  if (v.length === 1 && isN(v[0]) && v[0].size === n) return v[0]; const a = (v.length ? v : [0]).map(as);
  if (a.length === 1 && a[0].size === 1) return node(n, 'make', Array.from({ length: n }, () => a[0]));
  if (a.length === 1 && a[0].size > n) return swizzle(a[0], [0, 1, 2, 3].slice(0, n));
  const flat = a.flatMap((x) => (x.size === 1 ? [x] : Array.from({ length: x.size }, (_, i) => swizzle(x, [i])))); if (flat.length < n) throw new Error(`tsl: ${flat.length} numbers for a vec${n}`);
  return node(n, 'make', flat.slice(0, n));
};
export const vec2 = vec(2), vec3 = vec(3), vec4 = vec(4);
export const float = (v: any = 0): N => { const n = as(v); return n.size === 0 ? select(n, 1, 0) : n.size > 1 ? swizzle(n, [0]) : n; };
function swizzle(n: N, at: readonly number[]): N {
  if (n.op === 'swz') return swizzle(n.args[0], at.map((i) => n.what[i]));
  if (n.op === 'make') return at.length === 1 ? n.args[at[0]] : node(at.length, 'make', at.map((i) => n.args[i]));
  if (n.c) return constant(...at.map((i) => n.c![i])); if (n.size === 1) return at.length === 1 ? n : node(at.length, 'make', at.map(() => n));
  const s = node(at.length, 'swz', [n], at.join('')); if (typeof s.what === 'string') s.what = [...at]; return s;
}
const P = N.prototype as any;
for (const letters of ['xyzw', 'rgba']) for (let len = 1; len <= 4; len++) for (let k = 0; k < 4 ** len; k++) { const at = Array.from({ length: len }, (_, i) => Math.floor(k / 4 ** i) % 4); Object.defineProperty(P, at.map((i) => letters[i]).join(''), { get(this: N) { return swizzle(this, at); } }); }
const own: Record<string, (...a: any[]) => any> = {
  add, sub, mul, div, min, max, clamp, pow, abs, floor, fract, sqrt, sin, cos, exp, log, sign, negate, oneMinus, normalize, dot, length, cross, reflect, tanh,
  mix: (t, a, b) => mix(a, b, t), step: (v, a) => step(a, v), smoothstep: (v, a, b) => smoothstep(a, b, v),
  lessThan: cmp('<'), greaterThan: cmp('>'), lessThanEqual: cmp('<='), greaterThanEqual: cmp('>='), equal: cmp('=='), and: both, or: either, not: (a) => node(0, 'not', [yes(a)]),
  toFloat: float, toConst: (a) => a, setInterpolation: (a) => a, setGroup: (a) => a, onRenderUpdate: (a) => a, onObjectUpdate: (a) => a,
  toVar: (a, _name) => (run ? run.keep(as(a)) : a), assign: (a, b) => run!.assign(a, as(b)),
  addAssign: (a, b) => run!.assign(a, add(a, b)), subAssign: (a, b) => run!.assign(a, sub(a, b)), mulAssign: (a, b) => run!.assign(a, mul(a, b)), divAssign: (a, b) => run!.assign(a, div(a, b)),
  sample: (a, uv) => look(a, uv, {}), bias: (a, b) => look(a, a.args[0], { bias: b }), level: (a, b) => look(a, a.args[0], { level: b }), grad: (a) => a,
};
for (const [name, f] of Object.entries(own)) P[name] = function (this: N, ...a: any[]) { return f(this, ...a); };

/** Which picture this is, by the engine's name for it, and what its four numbers can be. */
export interface Picture { name: string; size: number; ranges?: readonly Range[]; /** A picture of the room that is kept as several here, one for each of its numbers. */ apart?: readonly string[] }
export const pictures = new Map<any, Picture>();
const named = (t: any): Picture | undefined => pictures.get(t) ?? pictures.get(t?.name);
function look(from: N, uv: any, how: { bias?: number; level?: number }): N {
  const t = from.what?.pic ?? from.what, n = new N(4, 'tex', [as(uv)], { pic: t, how }); n.mut = as(uv).mut; return n;
}
export const texture = (t: any, uv?: any): N => (uv === undefined ? new N(4, 'pic', [], t) : look(new N(4, 'pic', [], t), uv, {}));
export const uniform = (v: any): N => { const n = new N(typeof v === 'number' || typeof v === 'boolean' ? 1 : v.isColor || v.isVector3 ? 3 : v.isVector4 ? 4 : v.isVector2 ? 2 : 1, 'uni'); n.holder = { value: isN(v) ? v.value : v }; n.mut = true; return n; };
export const varying = (a: any): N => as(a);
/** The points' own numbers, by name. */
export const attributes = new Map<string, N>();
export const attribute = (name: string, type = 'float'): N => { let n = attributes.get(name); if (!n) attributes.set(name, (n = slot(name, Number(/\d/.exec(type)?.[0] ?? 1)))); return n; };
export const property = (type: string, name: string): N => { const n = new N(Number(/\d/.exec(type)?.[0] ?? 1), 'var', [], { name, home: null }); n.what.ranges = Array.from({ length: n.size }, () => [0, 0]); n.mut = true; return n; };
/** (called while a module loads, it waits till somebody reads it) */
export const Fn = (f: (a: any) => any) => (...a: any[]): any => (run ? called(f, a) : late(() => called(f, a)));
const late = (f: () => N): N => { const n = new N(4, 'late', [], { make: f }); n.mut = true; return n; };
const called = (f: (a: any) => any, a: any[]): any => f(a.length === 1 && !isN(a[0]) && typeof a[0] === 'object' && !Array.isArray(a[0]) ? a[0] : a);
export function If(c: any, then: () => void): any { return run!.branch(yes(c), then); }

// ---------------------------------------------------------------- what a number can be
const hull = (v: number[]): Range => { const w = v.map((x) => (Number.isNaN(x) ? 0 : x)); return [Math.min(...w), Math.max(...w)]; };
const times = (a: Range, b: Range): Range => { const v: number[] = []; for (const x of a) for (const y of b) v.push(x === 0 || y === 0 ? 0 : x * y); return hull(v); };
const plus = (a: Range, b: Range): Range => [a[0] + b[0], a[1] + b[1]], minus = (a: Range, b: Range): Range => [a[0] - b[1], a[1] - b[0]];
const square = (a: Range): Range => (a[0] <= 0 && a[1] >= 0 ? [0, Math.max(a[0] * a[0], a[1] * a[1])] : hull([a[0] * a[0], a[1] * a[1]]));
const over = (a: Range): Range => (a[0] > 0 || a[1] < 0 ? hull([1 / a[0], 1 / a[1]]) : ANY);
const ss = (a: number, b: number, v: number): number => { if (a === b) return v < a ? 0 : 1; const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const flatOf = (r: readonly Range[]): boolean => r.every((x) => x[0] === x[1] && Number.isFinite(x[0]));
let epoch = 0; const seen = new WeakMap<N, { at: number; r: readonly Range[] }>();
const at = (r: readonly Range[], i: number): Range => r[r.length === 1 ? 0 : i];
export function range(n: N): readonly Range[] {
  if (n.c) return n.c.map((v) => [v, v] as const); if (n.op === 'uni') return range(as(typeof n.value === 'boolean' ? Number(n.value) : n.value));
  if (n.op === 'slot') { if (!n.bound) throw new Error(`tsl: nothing stands for '${n.what}'`); return range(n.bound); }
  if (n.op === 'var') return n.what.ranges ?? Array.from({ length: n.size }, () => ANY);
  const k = seen.get(n); if (k && (!n.mut || k.at === epoch)) return k.r; const r = work(n); seen.set(n, { at: epoch, r }); return r;
}
function work(n: N): readonly Range[] {
  const size = Math.max(n.size, 1), all = (f: (i: number) => Range): Range[] => Array.from({ length: size }, (_, i) => f(i)), a = n.args.map(range);
  switch (n.op) {
    case 'in': return n.ranges ?? all(() => (n.size ? ANY : UNIT));
    case '+': return all((i) => plus(at(a[0], i), at(a[1], i)));
    case '-': return all((i) => minus(at(a[0], i), at(a[1], i)));
    case '*': return all((i) => (n.args[0] === n.args[1] ? square(at(a[0], i)) : times(at(a[0], i), at(a[1], i))));
    case '/': return all((i) => times(at(a[0], i), over(at(a[1], i))));
    case 'swz': return n.what.map((i: number) => a[0][i]);
    case 'make': return a.map((r) => r[0]);
    case 'tex': { const p = named(n.what.pic); return p?.ranges ?? all(() => UNIT); }
    case 'select': { const c = a[0][0]; return all((i) => (c[0] === 1 ? at(a[1], i) : c[1] === 0 ? at(a[2], i) : hull([...at(a[1], i), ...at(a[2], i)]))); }
    case 'not': return [[1 - a[0][0][1], 1 - a[0][0][0]]];
    case 'and': return [[Math.min(a[0][0][0], a[1][0][0]), Math.min(a[0][0][1], a[1][0][1])]];
    case 'or': return [[Math.max(a[0][0][0], a[1][0][0]), Math.max(a[0][0][1], a[1][0][1])]];
    case 'cmp': {
      const [x, y] = [a[0][0], a[1][0]], yes = (v: boolean): Range[] => [v ? [1, 1] : [0, 0]];
      if (n.what === '<') return x[1] < y[0] ? yes(true) : x[0] >= y[1] ? yes(false) : [UNIT]; if (n.what === '>') return x[0] > y[1] ? yes(true) : x[1] <= y[0] ? yes(false) : [UNIT];
      if (n.what === '<=') return x[1] <= y[0] ? yes(true) : x[0] > y[1] ? yes(false) : [UNIT]; if (n.what === '>=') return x[0] >= y[1] ? yes(true) : x[1] < y[0] ? yes(false) : [UNIT];
      return x[1] < y[0] || x[0] > y[1] ? yes(false) : [UNIT];
    }
    case 'fn': return calls(n.what, a, all, n);
  }
  return all(() => ANY);
}
function calls(f: string, a: (readonly Range[])[], all: (f: (i: number) => Range) => Range[], n: N): Range[] {
  const each = (g: (...r: Range[]) => Range): Range[] => all((i) => g(...a.map((r) => at(r, i)))), rising = (g: (v: number) => number) => each((r) => [g(r[0]), g(r[1])]);
  switch (f) {
    case 'min': return each((x, y) => [Math.min(x[0], y[0]), Math.min(x[1], y[1])]);
    case 'max': return each((x, y) => [Math.max(x[0], y[0]), Math.max(x[1], y[1])]);
    case 'clamp': return each((v, lo, hi) => [Math.min(Math.max(v[0], lo[0]), hi[0]), Math.min(Math.max(v[1], lo[1]), hi[1])]);
    case 'mix': return each((x, y, t) => { const u: Range = [Math.max(0, t[0]), Math.min(1, t[1])]; if (t[0] < 0 || t[1] > 1) return plus(times(x, minus([1, 1], t)), times(y, t)); const lo = (k: number): Range => plus(times(x, [1 - k, 1 - k]), times(y, [k, k])); return hull([...lo(u[0]), ...lo(u[1])]); });
    case 'smoothstep': return each((lo, hi, v) => { if (lo[0] !== lo[1] || hi[0] !== hi[1]) return v[1] <= lo[0] && lo[1] <= hi[0] ? [0, 0] : v[0] >= hi[1] && lo[1] <= hi[0] ? [1, 1] : UNIT; return hull([ss(lo[0], hi[0], v[0]), ss(lo[0], hi[0], v[1])]); });
    case 'step': return each((e, v) => (v[0] >= e[1] ? [1, 1] : v[1] < e[0] ? [0, 0] : UNIT));
    case 'abs': return each((r) => (r[0] <= 0 && r[1] >= 0 ? [0, Math.max(-r[0], r[1])] : hull([Math.abs(r[0]), Math.abs(r[1])])));
    case 'floor': return rising(Math.floor); case 'sqrt': return rising((v) => Math.sqrt(Math.max(v, 0))); case 'exp': return rising(Math.exp); case 'sign': return rising(Math.sign); case 'tanh': return rising(Math.tanh);
    case 'fract': return each((r) => (Math.floor(r[0]) === Math.floor(r[1]) && Number.isFinite(r[0]) ? [r[0] - Math.floor(r[0]), r[1] - Math.floor(r[1])] : UNIT));
    case 'pow': return each((x, y) => (y[0] === y[1] && x[0] >= 0 ? hull([x[0] ** y[0], x[1] ** y[0]]) : [0, INF]));
    case 'sin': return each((r) => (r[0] === r[1] && Number.isFinite(r[0]) ? [Math.sin(r[0]), Math.sin(r[0])] : [-1, 1])); case 'cos': return each((r) => (r[0] === r[1] && Number.isFinite(r[0]) ? [Math.cos(r[0]), Math.cos(r[0])] : [-1, 1]));
    case 'atan2': return each(() => [-Math.PI, Math.PI]);
    case 'normalize': if (flatOf(a[0])) { const l = Math.hypot(...a[0].map((r) => r[0])) || 1; return a[0].map((r) => [r[0] / l, r[0] / l]); } return all((i) => [a[0][i][0] >= 0 ? 0 : -1, a[0][i][1] <= 0 ? 0 : 1]);
    case 'dot': { const w = Math.max(a[0].length, a[1].length); let s: Range = [0, 0]; for (let i = 0; i < w; i++) s = plus(s, n.args[0] === n.args[1] ? square(at(a[0], i)) : times(at(a[0], i), at(a[1], i))); return [s]; }
    case 'length': { let s: Range = [0, 0]; for (const r of a[0]) s = plus(s, square(r)); return [[Math.sqrt(s[0]), Math.sqrt(s[1])]]; }
  }
  return all(() => ANY);
}

// ---------------------------------------------------------------- how a place on a picture changes from pixel to pixel
const nil = (g: [N, N] | null, size: number): [N, N] => g ?? [constant(...Array(size).fill(0)), constant(...Array(size).fill(0))];
/** Null: not at all, or not in a way that counts. */
function slopeOf(n: N): [N, N] | null {
  const each = (f: (k: 0 | 1) => N): [N, N] => [f(0), f(1)];
  switch (n.op) {
    case 'in': return n.slope ?? null; case 'slot': return slopeOf(n.bound!); case 'var': return n.what.slope ?? null;
    case 'swz': { const g = slopeOf(n.args[0]); return g && each((k) => swizzle(g[k], n.what)); }
    case 'make': { const g = n.args.map(slopeOf); return g.some(Boolean) ? each((k) => node(n.size, 'make', g.map((x) => (x ? x[k] : constant(0))))) : null; }
    case '+': case '-': { const [a, b] = n.args.map(slopeOf); if (!a && !b) return null; if (!b) return spread(a!, n.size); if (!a) return n.op === '+' ? spread(b, n.size) : each((k) => negate(spread(b, n.size)[k])); return each((k) => bin(n.op, a[k], b[k])); }
    case '*': { const [a, b] = n.args.map(slopeOf); if (a && b) return each((k) => add(mul(a[k], n.args[1]), mul(b[k], n.args[0]))); if (a) return each((k) => mul(a[k], n.args[1])); return b && each((k) => mul(b[k], n.args[0])); }
    case '/': { const a = slopeOf(n.args[0]); return a && each((k) => div(a[k], n.args[1])); }
    case 'select': { const a = slopeOf(n.args[1]), b = slopeOf(n.args[2]); return a || b ? each((k) => select(n.args[0], nil(a, n.args[1].size)[k], nil(b, n.args[2].size)[k])) : null; }
    case 'fn': {
      if (n.what === 'fract') return slopeOf(n.args[0]);
      if (n.what === 'mix') { const a = slopeOf(n.args[0]), b = slopeOf(n.args[1]); return a || b ? each((k) => mix(nil(a, n.args[0].size)[k], nil(b, n.args[1].size)[k], n.args[2])) : null; }
      if (n.what === 'atan2') { const [y, x] = n.args, a = slopeOf(y), b = slopeOf(x); return a && b && each((k) => div(sub(mul(x, a[k]), mul(y, b[k])), add(mul(x, x), mul(y, y)))); }
    }
  }
  return null;
}
const spread = (g: [N, N], size: number): [N, N] => (g[0].size === size ? g : [vec(size)(g[0]), vec(size)(g[1])]);

// ---------------------------------------------------------------- writing it down
interface Line { kind: 'let' | 'var' | 'set' | 'if'; name: string; text: string; size: number; then?: Block; other?: Block }
interface Block { lines: Line[]; up: Block | null }
const TYPE = ['bool', 'f32', 'vec2f', 'vec3f', 'vec4f'], num = (v: number): string => { const s = String(Object.is(v, -0) ? 0 : +v.toPrecision(7)); return /[.e]/.test(s) ? s : `${s}.0`; };
const REF = /\bv\d+\b/g, inside = (b: Block | null, home: Block): boolean => { for (let x = b; x; x = x.up) if (x === home) return true; return false; };

export class Writer {
  readonly root: Block = { lines: [], up: null }; private here: Block = this.root; private count = 0; private done = new Map<N, { name: string; home: Block; at: number }>();
  readonly used = new Set<string>(); private turns = new Map<string, number>(); private told = new Map<string, { name: string; home: Block }>();
  private name(): string { return `v${this.count++}`; }
  private put(line: Line): string { this.here.lines.push(line); return line.name; }
  keep(n: N): N { const v = new N(Math.max(n.size, 1), 'var', [], { name: this.name(), home: this.here, ranges: range(n), slope: slopeOf(n) }); v.mut = true; const text = this.now(n.size === 0 ? select(n, 1, 0) : n); this.put({ kind: 'var', name: v.what.name, text, size: v.size }); this.made.push(v); return v; }
  assign(to: N, from: N): void {
    let part = ''; if (to.op === 'swz') { if (to.what.length > 1) throw new Error('tsl: only one part at a time can be set'); part = `.${'xyzw'[to.what[0]]}`; to = to.args[0]; }
    if (to.op !== 'var') throw new Error(`tsl: '${to.op}' can't be set`); const w = to.what;
    if (!w.home) { w.home = this.root; w.name = this.name(); w.ranges = Array.from({ length: to.size }, () => [0, 0]); this.root.lines.unshift({ kind: 'var', name: w.name, text: to.size === 1 ? '0.0' : `${TYPE[to.size]}(0.0)`, size: to.size }); }
    const v = part ? from : from.size === to.size ? from : vec(to.size)(from), r = range(v), old: readonly Range[] = w.ranges;
    const text = this.now(v); if (!part && w.slope === undefined) w.slope = slopeOf(v);
    if (part || text !== w.name) this.put({ kind: 'set', name: w.name, text: `${part}|${text}`, size: to.size }); this.turns.set(w.name, (this.turns.get(w.name) ?? 0) + 1);
    w.ranges = part ? old.map((o, i) => (part === `.${'xyzw'[i]}` ? hull([...o, ...r[0]]) : o)) : this.here === w.home ? r : old.map((o, i) => hull([...o, ...r[i]])); epoch++;
  }
  branch(c: N, then: () => void): any {
    const r = range(c)[0], rest = { ElseIf: () => rest, Else: () => rest };
    if (r[0] === 1) { then(); return rest; } if (r[1] === 0) return { ElseIf: (d: any, f: () => void) => this.branch(yes(d), f), Else: (f: () => void) => { f(); } };
    const line: Line = { kind: 'if', name: '', text: this.text(c), size: 0, then: { lines: [], up: this.here } }; this.here.lines.push(line); const home = this.here; this.within(line.then!, then);
    const last = (f: () => any): any => { line.other = { lines: [], up: home }; let out: any; this.within(line.other, () => { out = f(); }); return out; };
    return { ElseIf: (d: any, f: () => void) => { let next: any; const other = last(() => (next = this.branch(yes(d), f))); void other; return { ElseIf: (e: any, g: () => void) => { this.within(line.other!, () => (next = next.ElseIf(e, g))); return next; }, Else: (g: () => void) => this.within(line.other!, () => next.Else(g)) }; }, Else: (f: () => void) => { last(f); } };
  }
  private within(b: Block, f: () => void): void {
    const was = this.here, made = this.made; this.here = b; this.made = []; try { f(); } finally { for (const v of this.made) v.what.ranges = v.what.ranges.map((r: Range) => hull([...r, 0])); epoch++; this.here = was; this.made = made; }
  }
  private made: N[] = [];
  /** A variable made in a branch and read outside it: as in three.js it then belongs to the whole function, and is 0 where the branch wasn't taken. */
  private lift(n: N): void {
    const w = n.what, line = (w.home as Block).lines.find((l) => l.kind === 'var' && l.name === w.name)!; line.kind = 'set'; line.text = `|${line.text}`; w.home = this.root;
    this.root.lines.unshift({ kind: 'var', name: w.name, text: this.fixed(Array.from({ length: n.size }, () => 0)), size: n.size });
  }

  /** As `text`, for something that gets a name of its own on this very line. */
  private now(n: N): string { const had = this.here.lines.length, text = this.text(n), last = this.here.lines.at(-1); if (this.here.lines.length === had || last!.name !== text) return text; this.here.lines.pop(); for (const m of [this.done, this.told] as Map<any, { name: string }>[]) for (const [k, v] of m) if (v.name === text) m.delete(k); return last!.text; }
  /** The text that stands for a node where we are now. */
  text(n: N): string {
    if (n.op === 'slot') return this.text(n.bound!); if (n.op === 'uni') return this.text(as(typeof n.value === 'boolean' ? Number(n.value) : n.value));
    if (n.op === 'late') return this.text(n.what.make());
    if (n.op === 'in' && !n.ranges?.every((x) => x[0] === x[1])) return n.what; const r = range(n);
    if (n.size === 0) { if (r[0][0] === r[0][1]) return String(r[0][0] === 1); } else if (flatOf(r)) return this.fixed(r.map((x) => x[0]));
    if (n.op === 'var') { if (n.what.home && !inside(this.here, n.what.home)) this.lift(n); return n.what.name; }
    const easy = this.easier(n); if (easy) return this.text(easy);
    const k = this.done.get(n); if (k && inside(this.here, k.home) && (!n.mut || this.still(n, k.at))) return k.name;
    const text = this.write(n); if (n.op === 'swz') return text;
    // (the same text over the same numbers is the same sum)
    const key = `${text}|${(text.match(REF) ?? []).map((r) => this.turns.get(r) ?? 0).join()}`, twin = this.told.get(key);
    if (twin && inside(this.here, twin.home)) { this.done.set(n, { ...twin, at: epoch }); return twin.name; }
    const name = this.put({ kind: 'let', name: this.name(), text, size: n.size }); this.done.set(n, { name, home: this.here, at: epoch }); this.told.set(key, { name, home: this.here }); return name;
  }
  /** (as in three.js: what was once worked out stays, even when something it was made of has changed since) */
  private still(_n: N, _at: number): boolean { return true; }
  private fixed(c: readonly number[]): string { return c.length === 1 ? num(c[0]) : c.every((v) => v === c[0]) ? `${TYPE[c.length]}(${num(c[0])})` : `${TYPE[c.length]}(${c.map(num).join(', ')})`; }
  private easier(n: N): N | null {
    const [a, b, c] = n.args, is = (x: N, v: number): boolean => range(x).every((r) => r[0] === v && r[1] === v), fit = (x: N): N => (x.size === n.size ? x : vec(n.size)(x));
    if (n.op === '*') return is(a, 1) ? fit(b) : is(b, 1) ? fit(a) : null; if (n.op === '+') return is(a, 0) ? fit(b) : is(b, 0) ? fit(a) : null; if (n.op === '-') return is(b, 0) ? fit(a) : null; if (n.op === '/') return is(b, 1) ? fit(a) : b.c && b.c.every((v) => v) ? mul(a, constant(...b.c.map((v) => 1 / v))) : null;
    if (n.op === 'select') { const r = range(a)[0]; return r[0] === 1 ? fit(b) : r[1] === 0 ? fit(c) : null; }
    if (n.op === 'and') return range(a)[0][0] === 1 ? b : range(b)[0][0] === 1 ? a : null; if (n.op === 'or') return range(a)[0][1] === 0 ? b : range(b)[0][1] === 0 ? a : null;
    if (n.op === 'fn') {
      const [x, y] = [range(a), b ? range(b) : []], every = (f: (p: Range, q: Range) => boolean): boolean => Array.from({ length: n.size }, (_, i) => f(at(x, i), at(y, i))).every(Boolean);
      if (n.what === 'mix') return is(c, 0) ? fit(a) : is(c, 1) ? fit(b) : null;
      if (n.what === 'max') return every((p, q) => p[0] >= q[1]) ? fit(a) : every((p, q) => q[0] >= p[1]) ? fit(b) : null; if (n.what === 'min') return every((p, q) => p[1] <= q[0]) ? fit(a) : every((p, q) => q[1] <= p[0]) ? fit(b) : null;
      if (n.what === 'clamp') { const z = range(c); return every((p, q) => p[0] >= q[1]) && Array.from({ length: n.size }, (_, i) => at(x, i)[1] <= at(z, i)[0]).every(Boolean) ? fit(a) : null; }
      if (n.what === 'abs') return x.every((p) => p[0] >= 0) ? a : null;
    }
    return null;
  }
  /** Functions the body calls, by name. `@` stands for the shader's own prefix. */
  readonly helpers = new Map<string, string>(); private outs = new Map<string, number[]>();
  private help(name: string, code: string): string { this.helpers.set(name, code); return `@${name}`; }
  /** A function of the room's that is called more than once is written once. It takes numbers and vectors and gives back as many. */
  outline(name: string, args: readonly N[], f: (...a: N[]) => N[]): N[] {
    const sizes = args.map((a) => Math.max(a.size, 1));
    if (!this.helpers.has(name)) {
      const inner = new Writer(), was = run; run = inner; let text = ''; const outs: number[] = [];
      try {
        const out = f(...args.map((_a, i) => { const p = input(`a${i}`, sizes[i]); p.mut = true; return p; })); outs.push(...out.map((o) => Math.max(o.size, 1)));
        const back = inner.finish(`@${name}_out(${out.map((o) => inner.text(o)).join(', ')})`);
        text = `struct @${name}_out { ${outs.map((s, i) => `${'abcdefgh'[i]}: ${TYPE[s]}`).join(', ')} }\nfn @${name}(m: MaterialRow, ${sizes.map((s, i) => `a${i}: ${TYPE[s]}`).join(', ')}) -> @${name}_out {\n${back}}`;
      } finally { run = was; }
      for (const [k, v] of inner.helpers) this.helpers.set(k, v); for (const u of inner.used) this.used.add(u); this.helpers.set(name, text); this.outs.set(name, outs);
    }
    const v = this.put({ kind: 'let', name: this.name(), text: `@${name}(m, ${args.map((a) => this.text(a)).join(', ')})`, size: 9 });
    return this.outs.get(name)!.map((s, i) => { const n = input(`${v}.${'abcdefgh'[i]}`, s); n.mut = true; return n; });
  }
  private write(n: N): string {
    const t = (x: N): string => this.text(x), full = (x: N, size = n.size): string => (x.size === size || size === 1 ? t(x) : `${TYPE[size]}(${t(x)})`), [a, b, c] = n.args;
    switch (n.op) {
      case '-': if (a.c && a.c[0] === 1 && a.size === 1 && b.op === 'fn' && b.what === 'smoothstep' && b.size === 1 && !this.done.has(b)) return `${this.help('fall', 'fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }')}(${b.args.map(t).join(', ')})`;
      // falls through
      case '+': case '*': case '/': return `(${t(a)} ${n.op} ${t(b)})`;
      case 'cmp': return `(${t(a)} ${n.what} ${t(b)})`; case 'and': return `(${t(a)} && ${t(b)})`; case 'or': return `(${t(a)} || ${t(b)})`; case 'not': return `!${t(a)}`;
      case 'swz': return `${t(a)}.${n.what.map((i: number) => 'xyzw'[i]).join('')}`;
      case 'make': { const p = n.args; if (p.every((x) => x === p[0])) return `${TYPE[n.size]}(${t(p[0])})`; const s = p[0]; if (p.every((x) => x.op === 'swz' && x.args[0] === s.args[0] && x.what.length === 1)) return this.write(swizzle(s.args[0], p.map((x) => x.what[0]))); return `${TYPE[n.size]}(${p.map(t).join(', ')})`; }
      case 'select': return `select(${full(c)}, ${full(b)}, ${t(a)})`;
      case 'tex': return this.picture(n);
      case 'fn': {
        if (n.what === 'fract' && n.size === 1 && a.op === '*' && a.args[0].op === 'fn' && a.args[0].what === 'sin' && a.args[1].c && Math.abs(a.args[1].c[0] - 43758.5453) < 1e-3) return `${this.help('die', 'fn @die(x: f32) -> f32 { return fract(sin(x) * 43758.5453); }')}(${t(a.args[0].args[0])})`;
        if (n.what === 'dot' || n.what === 'length') { const w = Math.max(...n.args.map((x) => x.size)); return `${n.what}(${n.args.map((x) => full(x, w)).join(', ')})`; }
        if (n.what === 'smoothstep' && range(a)[0][0] > range(b)[0][1]) throw new Error('tsl: smoothstep needs its lower edge first');
        if (n.what === 'mix' && n.size === 3 && c.size === 1 && range(a).every((r) => r[0] === 1 && r[1] === 1)) return `${this.help('tint', 'fn @tint(c: vec3f, k: f32) -> vec3f { return (c - 1.0) * k + 1.0; }')}(${full(b)}, ${t(c)})`;
        if (n.what === 'mix') return `mix(${full(a)}, ${full(b)}, ${c.size === 1 ? t(c) : full(c)})`;
        return `${n.what}(${n.args.map((x) => full(x)).join(', ')})`;
      }
    }
    throw new Error(`tsl: '${n.op}' can't be written`);
  }
  private picture(n: N): string {
    const p = named(n.what.pic); if (!p) throw new Error('tsl: a picture nobody has named'); const uv = n.args[0], { bias, level } = n.what.how; let g = nil(slopeOf(uv), 2);
    if (level !== undefined) { const s = 2 ** level / p.size; g = [constant(s, 0), constant(0, s)]; } else if (bias) g = [mul(g[0], 2 ** bias), mul(g[1], 2 ** bias)];
    // a picture laid on something at one scale, and shifted
    if (!p.apart && level === undefined && !bias) {
      const plain = (v: N): boolean => !!v.c && v.c.every((k) => k === v.c![0]); let base = uv, off = 0, by = 1; if (base.op === '+' && plain(base.args[1])) { off = base.args[1].c![0]; base = base.args[0]; }
      while ((base.op === '/' || base.op === '*') && plain(base.args[1])) { by *= base.op === '/' ? 1 / base.args[1].c![0] : base.args[1].c![0]; base = base.args[0]; }
      if (by !== 1) { const s = nil(slopeOf(base), 2); this.used.add(p.name); return `${this.help(p.name, `fn @${p.name}(m: MaterialRow, q: vec2f, s: f32, o: f32, x: vec2f, y: vec2f) -> vec4f { return ws_tex(m, $${p.name}, q * s + o, x * s, y * s); }`)}(m, ${this.text(base)}, ${num(by)}, ${num(off)}, ${this.text(s[0])}, ${this.text(s[1])})`; }
    }
    const [q, x, y] = [uv, g[0], g[1]].map((v) => this.text(v)), read = (name: string): string => { this.used.add(name); return `ws_tex(m, $${name}, ${q}, ${x}, ${y})`; };
    return p.apart ? `vec4f(${p.apart.map((name) => `${read(name)}.r`).join(', ')}, 1.0)` : read(p.name);
  }
  /** The lines, without what nobody reads, each sum as deep in the branches as it can stand. `out`: the text that is handed back. */
  finish(out: string): string {
    const all: Line[] = [], walk = (b: Block): void => { for (const l of b.lines) { all.push(l); if (l.then) walk(l.then); if (l.other) walk(l.other); } }; walk(this.root);
    const set = new Set(all.filter((l) => l.kind === 'set').map((l) => l.name)); for (const l of all) if (l.kind === 'var' && !set.has(l.name)) l.kind = 'let';
    const lit = new Set(out.match(REF) ?? []); for (let n = -1; n !== lit.size;) { n = lit.size; const go = (b: Block): boolean => { let any = false; for (let i = b.lines.length - 1; i >= 0; i--) { const l = b.lines[i]; if (l.kind === 'if') { const [x, y] = [go(l.then!), l.other ? go(l.other) : false]; if (x || y) { any = true; for (const r of l.text.match(REF) ?? []) lit.add(r); } } else if (lit.has(l.name)) { any = true; for (const r of l.text.match(REF) ?? []) lit.add(r); } } return any; }; go(this.root); }
    const prune = (b: Block): void => { for (const l of b.lines) { if (l.then) prune(l.then); if (l.other) prune(l.other); } b.lines = b.lines.filter((l) => (l.kind === 'if' ? l.then!.lines.length || l.other?.lines.length : lit.has(l.name))); }; prune(this.root);
    const reads = (l: Line, name: string): boolean => (l.text.match(REF)?.includes(name) ?? false), within = (b: Block | undefined, name: string): boolean => !!b && b.lines.some((l) => reads(l, name) || (l.kind === 'set' && l.name === name) || within(l.then, name) || within(l.other, name));
    const loose = (l: Line): boolean => l.kind === 'let' && !(l.text.match(REF) ?? []).some((r) => set.has(r));
    const sink = (b: Block): void => {
      for (let i = b.lines.length - 1; i >= 0; i--) {
        const l = b.lines[i]; if (!loose(l)) continue; const users = b.lines.slice(i + 1).filter((u) => reads(u, l.name) || within(u.then, l.name) || within(u.other, l.name));
        if (b === this.root && out.match(REF)?.includes(l.name)) continue; if (users.length !== 1 || users[0].kind !== 'if' || reads(users[0], l.name)) continue; const [x, y] = [within(users[0].then, l.name), within(users[0].other, l.name)]; if (x === y) continue;
        b.lines.splice(i, 1); (x ? users[0].then! : users[0].other!).lines.unshift(l);
      }
      for (const l of b.lines) { if (l.then) sink(l.then); if (l.other) sink(l.other); }
    }; sink(this.root);
    // what is read once goes where it is read
    const uses = new Map<string, number>(), count = (s: string): void => { for (const r of s.match(REF) ?? []) uses.set(r, (uses.get(r) ?? 0) + 1); }, tally = (b: Block): void => { for (const l of b.lines) { count(l.text); if (l.then) tally(l.then); if (l.other) tally(l.other); } }; tally(this.root); count(out);
    const into = new Map<string, string>(), fill = (s: string): string => s.replace(REF, (r) => into.get(r) ?? r), fold = (b: Block): void => { b.lines = b.lines.filter((l) => { l.text = fill(l.text); if (loose(l) && uses.get(l.name) === 1 && l.size > 0 && l.text.length < 400) { into.set(l.name, l.text); return false; } if (l.then) fold(l.then); if (l.other) fold(l.other); return true; }); }; fold(this.root);
    const show = (b: Block, pad: string): string => b.lines.map((l) => (l.kind === 'if' ? `${pad}if ${l.text.startsWith('(') ? l.text : `(${l.text})`} {\n${show(l.then!, `${pad}  `)}${pad}}${l.other?.lines.length ? ` else {\n${show(l.other, `${pad}  `)}${pad}}` : ''}\n` : l.kind === 'set' ? `${pad}${l.name}${l.text.slice(0, l.text.indexOf('|'))} = ${bare(l.text.slice(l.text.indexOf('|') + 1))};\n` : `${pad}${l.kind} ${l.name} = ${bare(l.text)};\n`)).join('');
    return `${show(this.root, '  ')}  return ${bare(fill(out))};\n`;
  }
}
/** Without the brackets round the whole. */
function bare(s: string): string { if (!s.startsWith('(') || !s.endsWith(')')) return s; let d = 0; for (let i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0 && i < s.length - 1) return s; } return s.slice(1, -1); }
let run: Writer | null = null;
/** Runs `f` and gives back the body of a WGSL function that returns what it returns. */
const used = (name: string, body: string, all: Map<string, string>): boolean => { const call = `@${name}(`; return body.includes(call) || [...all].some(([k, v]) => k !== name && v.includes(call)); };
export const outline = (name: string, args: any[], f: (...a: N[]) => N[]): N[] => run!.outline(name, args.map(as), f);
export function write(f: (w: Writer) => N): { body: string; helpers: string; pictures: string[] } {
  const w = (run = new Writer()); try { const out = f(w); const body = w.finish(w.text(out)); return { body, helpers: [...w.helpers].filter(([k]) => used(k, body, w.helpers)).map(([, v]) => v).join('\n'), pictures: [...w.used] }; } finally { run = null; }
}
export const steps = (code: string): number => (code.match(/[-+*/%](?![=>])|\b[a-z]\w*\s*\(|[<>]=?|&&|\|\|/g) ?? []).length;

// what rooms take from 'three/tsl' by name
export const positionWorld = slot('positionWorld', 3), normalWorld = slot('normalWorld', 3), normalWorldGeometry = slot('normalWorldGeometry', 3), cameraPosition = slot('cameraPosition', 3), positionGeometry = slot('positionGeometry', 3), positionLocal = slot('positionLocal', 3);
export const normalView = slot('normalView', 3), positionViewDirection = slot('positionViewDirection', 3);
export const vertexColor = (): N => attribute('color', 'vec4'), uv = (): N => attribute('uv', 'vec2');
export const texture3D = (t: any): any => { const s = slot('texture3D', 4); return { get value() { return t; }, set value(v) { t = v; }, sample: () => s, slot: s }; };
export const dFdx = (v: any): N => nil(slopeOf(as(v)), as(v).size)[0], dFdy = (v: any): N => nil(slopeOf(as(v)), as(v).size)[1];
// (named in rooms' files, and only of use to parts of them that never run here)
export const screenCoordinate = slot('screenCoordinate', 4), screenUV = slot('screenUV', 2), normalFlat = slot('normalFlat', 3), output = slot('output', 4), modelWorldMatrix = slot('modelWorldMatrix', 4), cameraViewMatrix = slot('cameraViewMatrix', 4), modelViewProjection = slot('modelViewProjection', 4), shadowPositionWorld = slot('shadowPositionWorld', 3), instanceIndex = slot('instanceIndex', 1);
