// The language zone authors write shaders in. It follows three.js's TSL: nodes chain, and
// `t.mix(a, b)`, `x.smoothstep(lo, hi)`, `a.lessThan(b).select(yes, no)` read as they do there.
// Every node checks its types when it is made, so a mistake names the author's own line.
import { compile, type Compiled, type State } from './compile.ts';
import { readWgsl } from './fn.ts';
import { baseOf, here, ShaderError, sizeOf, typeOf, whereOf, type Fn, type N, type Type } from './ir.ts';

export type Vec = 'vec2' | 'vec3' | 'vec4';
export type Num = 'float' | Vec;
/** What a place that wants a T also takes: a number spreads over a vector, an array is a constant. */
export type Like<T extends Type> = Node<T>
  | (T extends 'bool' ? boolean : number)
  | (T extends 'vec2' ? readonly [number, number] : T extends 'vec3' ? readonly [number, number, number] | string : T extends 'vec4' ? readonly [number, number, number, number] : never);
export type Any = Node<any> | number;
type Wide<T extends Type, U extends Type> = T extends 'float' ? U : T;
type Bools<T extends Type> = T extends 'vec2' ? 'bvec2' : T extends 'vec3' ? 'bvec3' : T extends 'vec4' ? 'bvec4' : 'bool';

const make = (op: string, type: Type, args: N[], k?: unknown): N => ({ op, type, args, k, loc: here() });
const fail = (msg: string): never => { throw new ShaderError(msg, whereOf(here())); };
const wrap = <T extends Type>(n: N): Node<T> => new Node<T>(n);
/** The plain node of anything an author may pass, given the type wanted if it is known. */
export function raw(v: unknown, want?: Type): N {
  if (v instanceof Node) return v.n;
  const type = want ?? (typeof v === 'boolean' ? 'bool' : 'float');
  if (typeof v === 'boolean') { if (baseOf(type) !== 'b') fail(`expected ${type}, got ${v}`); return make('const', type, [], Array(sizeOf(type)).fill(+v)); }
  if (typeof v === 'number') { if (!Number.isFinite(v)) fail(`${v} is not a usable number`); return make('const', type, [], Array(sizeOf(type)).fill(v)); }
  if (typeof v === 'string') { if (type !== 'vec3' && type !== 'float') fail(`expected ${type}, got the text "${v}"`); return make('const', 'vec3', [], colour(v)); }
  if (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every((x) => typeof x === 'number' && Number.isFinite(x))) return make('const', typeOf('f', v.length), [], [...v]);
  return fail(v === undefined ? 'a value is missing here (undefined)' : `${typeof v === 'object' ? 'this object' : String(v)} is not a shader value`);
}
/** '#rrggbb' or '#rgb' as linear light. */
function colour(text: string): number[] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (!m) return fail(`"${text}" is not a colour: write it as '#rrggbb'`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}
const spread = (n: N, type: Type): N => (n.type === type ? n : n.op === 'const' && n.k.length === 1 ? make('const', type, [], Array(sizeOf(type)).fill(n.k[0])) : make('splat', type, [n]));
/** Brings values to one common type. */
function same(name: string, list: unknown[]): { type: Type; args: N[] } {
  const first = list.find((v) => v instanceof Node) as Node<any> | undefined, ints = !!first && baseOf(first.n.type) !== 'f';
  const args = list.map((v) => raw(v, ints && typeof v === 'number' ? typeOf(baseOf(first!.n.type), 1) : undefined));
  const type = args.reduce((t, a) => (sizeOf(a.type) > sizeOf(t) ? a.type : t), args[0].type);
  for (const a of args) if (baseOf(a.type) !== baseOf(type) || (a.type !== type && sizeOf(a.type) !== 1)) fail(`${name} cannot join ${args.map((q) => q.type).join(' and ')}`);
  if (ints) for (const v of list) if (typeof v === 'number' && !Number.isInteger(v)) fail(`${name}: ${v} is not a whole number, and the other side is ${type}`);
  return { type, args: args.map((a) => spread(a, type)) };
}
const alike = (op: string, name: string, list: unknown[]): Node<any> => { const { type, args } = same(name, list); return wrap(make(op, type, args)); };
const floats = (name: string, n: N): N => (baseOf(n.type) === 'f' ? n : fail(`${name} needs a float or a float vector, not ${n.type}`));

export class Node<T extends Type = Type> {
  readonly n: N;
  /** Only for the type checker. */
  declare readonly _type: T;
  constructor(n: N) { this.n = n; }
  get type(): T { return this.n.type as T; }

  // ---- arithmetic: more than one argument chains, as in TSL
  #chain(op: string, list: unknown[]): Node<any> { return list.reduce((a: Node<any>, b) => alike(op, op === 'sdiv' ? 'div' : op, [a, b]), this); }
  add(...b: (Like<T> | Node<'float'>)[]): Node<T>; add<U extends Vec>(b: Node<U>): Node<Wide<T, U>>;
  add(...b: any[]): Node<any> { return this.#chain('add', b); }
  sub(...b: (Like<T> | Node<'float'>)[]): Node<T>; sub<U extends Vec>(b: Node<U>): Node<Wide<T, U>>;
  sub(...b: any[]): Node<any> { return this.#chain('sub', b); }
  mul(...b: (Like<T> | Node<'float'>)[]): Node<T>; mul<U extends Vec>(b: Node<U>): Node<Wide<T, U>>;
  mul(...b: any[]): Node<any> { return this.#chain('mul', b); }
  /** Dividing by zero gives a large number, never infinity. */
  div(...b: (Like<T> | Node<'float'>)[]): Node<T>; div<U extends Vec>(b: Node<U>): Node<Wide<T, U>>;
  div(...b: any[]): Node<any> { return this.#chain(baseOf(this.n.type) === 'f' ? 'sdiv' : 'div', b); }
  /** Always 0 or more for a positive divisor, unlike % in JavaScript. */
  mod(b: Like<T> | Node<'float'>): Node<T> { return alike(baseOf(this.n.type) === 'f' ? 'mod' : 'rem', 'mod', [this, b]); }
  /** A number below 0 counts as 0, except for whole powers up to 4. */
  pow(b: Like<T> | Node<'float'>): Node<T> { floats('pow', this.n); return alike('spow', 'pow', [this, b]); }
  min(b: Like<T> | Node<'float'>): Node<T> { return alike('min', 'min', [this, b]); }
  max(b: Like<T> | Node<'float'>): Node<T> { return alike('max', 'max', [this, b]); }
  negate(): Node<T> { return wrap(make('neg', this.n.type, [this.n])); }
  oneMinus(): Node<T> { return alike('sub', 'oneMinus', [1, this]); }
  reciprocal(): Node<T> { return alike('sdiv', 'reciprocal', [1, this]); }
  /** 1 where this is at or above the edge. */
  step(edge: Like<T> | Node<'float'>): Node<T> { return alike('step', 'step', [edge, this]); }
  smoothstep(lo: Like<T> | Node<'float'>, hi: Like<T> | Node<'float'>): Node<T> { floats('smoothstep', this.n); return alike('smoothstep', 'smoothstep', [lo, hi, this]); }
  /** This value from [a, b] to [c, d], held inside. */
  remapClamp(a: Like<'float'>, b: Like<'float'>, c: Like<'float'> = 0, d: Like<'float'> = 1): Node<T> { return (this as Node<any>).remap(a, b).saturate().mix(c, d); }
  remap(a: Like<'float'>, b: Like<'float'>, c: Like<'float'> = 0, d: Like<'float'> = 1): Node<T> {
    const t = (this as Node<any>).sub(a).div(float(b).sub(a as any));
    return (c === 0 && d === 1 ? t : t.mul(float(d).sub(c as any)).add(c)) as Node<T>;
  }
  clamp(lo: Like<T> | Node<'float'> = 0 as any, hi: Like<T> | Node<'float'> = 1 as any): Node<T> { return lo === 0 && hi === 1 && baseOf(this.n.type) === 'f' ? this.saturate() : alike('clamp', 'clamp', [this, lo, hi]); }
  /** This value mixes: 0 gives a, 1 gives b. */
  mix<A extends Num>(a: Node<A>, b: Like<A>): Node<A>; mix<B extends Num>(a: number | readonly number[] | string, b: Node<B>): Node<B>; mix(a: number, b: number): Node<'float'>; mix(a: string | readonly [number, number, number], b: string | readonly [number, number, number]): Node<'vec3'>; mix(a: any, b: any): Node<any>;
  mix(a: any, b: any): Node<any> {
    const { type, args } = same('mix', [a, b]), t = floats('mix', this.n);
    if (t.type !== type && sizeOf(t.type) !== 1) { if (sizeOf(type) === 1) return wrap(make('mix', t.type, [spread(args[0], t.type), spread(args[1], t.type), t])); fail(`mix of ${type} needs a float or ${type}, not ${t.type}`); }
    return wrap(make('mix', type, [...args, spread(t, type)]));
  }
  // ---- vectors
  dot(b: Like<T>): Node<'float'> { const { args } = same('dot', [this, b]); return wrap(make('dot', 'float', args)); }
  cross(b: Like<'vec3'>): Node<'vec3'> { const a = as('vec3', this, 'cross'), c = as('vec3', b, 'cross'); return wrap(make('cross', 'vec3', [a, c])); }
  length(): Node<'float'> { return wrap(make('length', 'float', [floats('length', this.n)])); }
  distance(b: Like<T>): Node<'float'> { return alike('sub', 'distance', [this, b]).length(); }
  /** A vector of no length stays zero. */
  normalize(): Node<T> { return wrap(make('normalize', this.n.type, [floats('normalize', this.n)])); }
  /** This direction bounced off a surface facing `n`. */
  reflect(n: Node<T>): Node<T> { return (this as Node<any>).sub((n as Node<any>).mul((this as Node<any>).dot(n).mul(2))); }

  // ---- questions
  #ask(op: string, name: string, a: unknown, b: unknown): Node<any> { const { type, args } = same(name, [a, b]); return wrap(make(op, typeOf('b', sizeOf(type)), args)); }
  lessThan(b: Like<T> | Node<'float'>): Node<Bools<T>> { return this.#ask('lt', 'lessThan', this, b); }
  lessThanEqual(b: Like<T> | Node<'float'>): Node<Bools<T>> { return this.#ask('le', 'lessThanEqual', this, b); }
  greaterThan(b: Like<T> | Node<'float'>): Node<Bools<T>> { return this.#ask('lt', 'greaterThan', b, this); }
  greaterThanEqual(b: Like<T> | Node<'float'>): Node<Bools<T>> { return this.#ask('le', 'greaterThanEqual', b, this); }
  equal(b: Like<T>): Node<Bools<T>> { return this.#ask('eq', 'equal', this, b); }
  notEqual(b: Like<T>): Node<Bools<T>> { return this.#ask('ne', 'notEqual', this, b); }
  and(...b: Like<'bool'>[]): Node<'bool'> { return b.reduce((a: Node<any>, q) => wrap(make('and', 'bool', [as('bool', a, 'and'), as('bool', q, 'and')])), this) as Node<'bool'>; }
  or(...b: Like<'bool'>[]): Node<'bool'> { return b.reduce((a: Node<any>, q) => wrap(make('or', 'bool', [as('bool', a, 'or'), as('bool', q, 'or')])), this) as Node<'bool'>; }
  not(): Node<'bool'> { return wrap(make('not', 'bool', [as('bool', this, 'not')])); }
  /** On a bool: the first value where it is true, else the second. */
  select<A extends Type>(yes: Node<A>, no: Like<A>): Node<A>; select<B extends Type>(yes: Like<B>, no: Node<B>): Node<B>; select(yes: number, no: number): Node<'float'>; select(yes: any, no: any): Node<any>;
  select(yes: any, no: any): Node<any> { const { type, args } = same('select', [yes, no]); return wrap(make('select', type, [as('bool', this, 'select'), ...args])); }

  // ---- other forms
  toFloat(): Node<'float'> { return float(this as any); }
  toInt(): Node<'int'> { return int(this as any); }
  toVec2(): Node<'vec2'> { return vec2(this as any); }
  toVec3(): Node<'vec3'> { return vec3(this as any); }
  toVec4(): Node<'vec4'> { return vec4(this as any); }
  /** How much the value changes to the next pixel right, or down. */
  ddx(): Node<T> { return wrap(make('ddx', this.n.type, [floats('ddx', this.n)])); }
  ddy(): Node<T> { return wrap(make('ddy', this.n.type, [floats('ddy', this.n)])); }
  fwidth(): Node<T> { return alike('add', 'fwidth', [this.ddx().abs(), this.ddy().abs()]); }
}

const UNARY = ['abs', 'floor', 'ceil', 'round', 'trunc', 'fract', 'sign', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'log', 'saturate'] as const;
type Unary = (typeof UNARY)[number];
type Swiz2 = 'xy' | 'xz' | 'yx' | 'yz' | 'zx' | 'zy' | 'xx' | 'yy' | 'zz' | 'zw' | 'wz' | 'xw' | 'yw' | 'rg' | 'gb' | 'rb';
type Swiz3 = 'xyz' | 'xzy' | 'yxz' | 'yzx' | 'zxy' | 'zyx' | 'xxx' | 'yyy' | 'zzz' | 'www' | 'rgb' | 'bgr' | 'yzw' | 'rrr' | 'ggg' | 'bbb' | 'aaa';
export interface Node<T extends Type> extends Record<Unary, () => Node<T>>, Record<'x' | 'y' | 'z' | 'w' | 'r' | 'g' | 'b' | 'a', Node<'float'>>, Record<Swiz2, Node<'vec2'>>, Record<Swiz3, Node<'vec3'>>, Record<'xyzw' | 'rgba', Node<'vec4'>> {}
for (const op of UNARY) Object.defineProperty(Node.prototype, op, { value(this: Node) { return wrap(make(op, this.n.type, [op === 'abs' || op === 'sign' ? this.n : floats(op, this.n)])); } });
for (const set of ['xyzw', 'rgba']) {
  const names = (left: number): string[] => (left ? names(left - 1).flatMap((p) => [...set].map((c) => p + c)) : ['']);
  for (let k = 1; k <= 4; k++) for (const name of names(k)) {
    const at = [...name].map((c) => set.indexOf(c));
    Object.defineProperty(Node.prototype, name, { get(this: Node) {
      const size = sizeOf(this.n.type);
      if (at.some((i) => i >= size)) fail(`.${name} reads past the end of ${this.n.type}`);
      return size === 1 ? (k === 1 ? this : wrap(make('splat', typeOf(baseOf(this.n.type), k), [this.n]))) : wrap(make('swz', typeOf(baseOf(this.n.type), k), [this.n], at));
    } });
  }
}

/** The angle of (x, y), from -PI to PI. */
export const atan2 = (y: Node<'float'>, x: Like<'float'>): Node<'float'> => alike('atan2', 'atan2', [y, x]);

/** A value as exactly this type, spreading single numbers. */
export function as(type: Type, v: unknown, who: string): N {
  const n = raw(v, type);
  if (n.type === type) return n;
  if (sizeOf(n.type) === 1 && baseOf(n.type) === baseOf(type) && type !== 'bool') return spread(n, type);
  return fail(`${who} needs ${type}, not ${n.type}`);
}

// ------------------------------------------------------------ making values
const cast = (n: N, type: Type): N => (n.type === type ? n : make('cast', type, [n]));
export const float = (v: Any | Node<'bool'>): Node<'float'> => { const n = raw(v); if (sizeOf(n.type) !== 1) fail(`float() takes one number, not ${n.type}`); return wrap(cast(n, 'float')); };
/** Drops the fraction. */
export const int = (v: Any | Node<'bool'>): Node<'int'> => { const n = raw(v, typeof v === 'number' ? 'float' : undefined); if (sizeOf(n.type) !== 1) fail(`int() takes one number, not ${n.type}`); return wrap(n.op === 'const' ? make('const', 'int', [], [Math.trunc(n.k[0])]) : cast(n, 'int')); };
export const bool = (v: boolean | Node<any>): Node<'bool'> => { const n = raw(v); if (sizeOf(n.type) !== 1) fail(`bool() takes one value, not ${n.type}`); return wrap(cast(n, 'bool')); };
function vector(size: 2 | 3 | 4, list: unknown[]): Node<any> {
  const type = typeOf('f', size), parts = list.map((v) => { const n = raw(v, typeof v === 'string' ? 'vec3' : undefined); return baseOf(n.type) === 'f' ? n : cast(n, typeOf('f', sizeOf(n.type))); });
  if (!parts.length) return wrap(make('const', type, [], Array(size).fill(0)));
  if (parts.length === 1) {
    const [n] = parts, have = sizeOf(n.type);
    if (have === size) return wrap(n);
    if (have === 1) return wrap(spread(n, type));
    if (have > size) return wrap(make('swz', type, [n], [0, 1, 2, 3].slice(0, size)));
  }
  const have = parts.reduce((s, p) => s + sizeOf(p.type), 0);
  if (have !== size) fail(`${type}() needs ${size} numbers and got ${have} (${parts.map((p) => p.type).join(', ')})`);
  return wrap(make('join', type, parts));
}
type Part = Any | Node<any> | string | readonly number[];
export const vec2 = (...v: Part[]): Node<'vec2'> => vector(2, v);
export const vec3 = (...v: Part[]): Node<'vec3'> => vector(3, v);
export const vec4 = (...v: Part[]): Node<'vec4'> => vector(4, v);
/** A colour as linear light: color('#2a5f66'). */
export const color = (v: string | Part, ...more: Part[]): Node<'vec3'> => vector(3, [v, ...more]);

// ------------------------------------------------------------ what a shader can read
const input = <T extends Type>(k: string, type: T): Node<T> => wrap(make('input', type, [], k));
/** Zone metres. In a surface it is the place after any movement. */
export const positionWorld = input('pos', 'vec3');
/** Faces the eye on double-sided surfaces. */
export const normalWorld = input('nrm', 'vec3');
const uvInput = input('uv', 'vec2');
export const uv = (): Node<'vec2'> => uvInput;
/** The point's own colour times the copy's tint; w is the tint's opacity. */
export const pointColor = input('col', 'vec4');
/** From the surface to the eye, length 1. */
export const viewDirection = input('view', 'vec3');
/** Metres from the eye. */
export const eyeDistance = input('dist', 'float');
/** The part of `eyeDistance` inside the box round the whole zone: all of it for an eye that is in there too. Fog and mist go by
 *  this one, or the zone looks like a slab from next door. In the far bake the two are equal. */
export const airDistance = input('air', 'float');
export const eyePosition = input('eye', 'vec3');
/** Baked sun and sky light reaching this place, 0 to 1. */
export const sunVisibility = input('sun', 'float');
export const skyVisibility = input('sky', 'float');
/** Seconds. */
export const time = input('time', 'float');
/** 0 to 1, different for every placed copy. */
export const seed = input('seed', 'float');
export const frontFacing = input('front', 'bool');
/** The pixel's place on screen, for dither patterns. The far bake has none and gives 0. */
export const pixelPosition = input('px', 'vec2');
/** Where the copy stands. */
export const origin = input('origin', 'vec3');

const row = <T extends 'vec3' | 'float'>(k: string, type: T): Node<T> => wrap(make('swz', type, [make('zone', 'vec4', [], k)], type === 'vec3' ? [0, 1, 2] : [3]));
/** The space's sun, sky, ambient light and fog, in three.js's units. */
export const zone = {
  sunDirection: row('sun_dir', 'vec3'), sunColor: row('sun_col', 'vec3'), exposure: row('sun_col', 'float'),
  skyZenith: row('sky_zenith', 'vec3'), skyHorizon: row('sky_horizon', 'vec3'), skyGround: row('sky_ground', 'vec3'),
  ambientUp: row('amb_up', 'vec3'), ambientDown: row('amb_down', 'vec3'),
  fogColor: row('fog', 'vec3'), fogDensity: row('fog', 'float'), fogStart: row('sun_dir', 'float'),
};

export interface Range { /** The smallest and largest value anyone will set. Both together let movement be proved. */ min?: number; max?: number }
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const named = (what: string, name: string): string => (NAME.test(name) ? name : fail(`"${name}" is not a usable ${what} name: letters, digits and _, starting with a letter`));
type ParamType<V> = V extends number ? 'float' : V extends string ? 'vec3' : V extends readonly [number, number] ? 'vec2' : V extends readonly [number, number, number] ? 'vec3' : V extends readonly [number, number, number, number] ? 'vec4' : Num;
/** A setting each material gives its own value: a number, 2 to 4 numbers, or a colour. */
export function param<const V extends number | string | readonly number[]>(name: string, value: V, range: Range = {}): Node<ParamType<V>> {
  const n = raw(value), over = (n.k as number[]).some((x) => x < (range.min ?? -Infinity) || x > (range.max ?? Infinity));
  if (over) fail(`the param "${name}" starts outside its own min and max`);
  return wrap(make('param', n.type, [], { name: named('param', name), value: n.k, ...(typeof value === 'string' ? { colour: true } : {}), min: range.min, max: range.max }));
}
/** A number the running game changes, such as a tide. The material's setting of this name says which. */
export const live = (name: string, range: Range = {}): Node<'float'> => wrap(make('live', 'float', [], { name: named('live value', name), value: [0], ...range }));
/** Data stored in each point beyond the usual: at most four numbers together. Only read near the eye. */
export function attribute<T extends Num>(name: string, type: T, opts: Range & { /** This holds a place in metres, so it changes over the surface as the position does. */ like?: 'position' } = {}): Node<T> {
  if (!['float', 'vec2', 'vec3', 'vec4'].includes(type)) fail(`an extra cannot be ${type}`);
  return wrap(make('attr', type, [], { name: named('extra', name), ...opts }));
}

export interface TextureOptions {
  /** Which of `layers` pictures to read, chosen while the shader runs. Each layer takes a texture slot. */
  layer?: Like<'float'>; layers?: number;
  /** A fixed blur level instead of the one that fits the pixel. Give the picture's width and height too. */
  level?: Like<'float'>; width?: number; height?: number;
  /** The change of the uv to the next pixel, when you know it better. */
  ddx?: Node<'vec2'>; ddy?: Node<'vec2'>;
}
/** Reads a picture. How blurred it should be is worked out from how its uv changes. */
export function texture(name: string, at: Node<'vec2'> = uvInput, o: TextureOptions = {}): Node<'vec4'> {
  const u = as('vec2', at, 'texture'), k = { name: named('texture', name), w: o.width, h: o.height, layers: o.layers, layer: o.layer !== undefined };
  if ((o.layer !== undefined) !== (o.layers !== undefined)) fail('give layer and layers together');
  if (o.layers !== undefined && !(Number.isInteger(o.layers) && o.layers >= 1 && o.layers <= 16)) fail(`layers is ${o.layers}: 1 to 16 can be chosen from`);
  const layer = o.layer === undefined ? [] : [as('float', o.layer, 'layer')];
  if (o.ddx || o.ddy) { if (!o.ddx || !o.ddy) fail('give ddx and ddy together'); return wrap(make('tex', 'vec4', [u, as('vec2', o.ddx, 'ddx'), as('vec2', o.ddy, 'ddy'), ...layer], { ...k, how: 'grad' })); }
  if (o.level !== undefined) return wrap(make('tex', 'vec4', [u, as('float', o.level, 'level'), ...layer], { ...k, how: 'level' }));
  return wrap(make('tex', 'vec4', [u, ...layer], { ...k, how: 'auto' }));
}
/** The picture behind the surface, or the mirrored one. The shader must declare `screen`. `bend` is in parts of the screen's height. */
export const screen = (bend: Like<'vec2'> = 0): Node<'vec3'> => wrap(make('screen', 'vec3', [as('vec2', bend, 'screen')]));

/** A constant list read by a running index, held inside the list. */
export function table<const V extends readonly (number | readonly number[] | string)[]>(values: V, index: Node<'int'> | Node<'float'>): Node<ParamType<V[number]>> {
  const rows = values.map((v) => raw(v)), type = rows[0]?.type;
  if (!rows.length || rows.length > 256) fail(`a table holds 1 to 256 values, not ${rows.length}`);
  if (rows.some((r) => r.type !== type)) fail('every value of a table must have the same type');
  return wrap(make('lut', type, [int(index as any).n], rows.map((r) => r.k)));
}

// ------------------------------------------------------------ loops and raw WGSL
let loops = 0;
type StateOf = Node<any> | Record<string, Node<any>>;
/** Repeats up to 16 times. `body` gets the state so far and the step number and returns the next state. */
export function loop<S extends StateOf>(count: number, start: S, body: (state: S, i: Node<'int'>) => S): S {
  if (!(Number.isInteger(count) && count >= 1 && count <= 16)) fail(`a loop runs a fixed 1 to 16 times, not ${count}`);
  const one = start instanceof Node, l = ++loops, keys = one ? [''] : Object.keys(start), from = (s: StateOf, k: string): N => raw(one ? s : (s as Record<string, unknown>)[k]);
  const first = keys.map((k) => from(start, k));
  const pack = (list: N[]): S => (one ? wrap(list[0]) : Object.fromEntries(keys.map((k, i) => [k, wrap(list[i])]))) as S;
  const next = body(pack(first.map((n, i) => make('acc', n.type, [], { l, i }))), wrap(make('idx', 'int', [], { l })));
  const last = keys.map((k, i) => { const n = as(first[i].type, one ? next : (next as Record<string, unknown>)?.[k], k ? `the loop's "${k}"` : 'the loop'); return n; });
  const node = make('loop', 'tuple', [...first, ...last], { l, n: count, s: keys.length });
  return pack(first.map((n, i) => make('out', n.type, [node], { l, i })));
}

/**
 * One WGSL function as a node: numbers and vectors in, a number or vector out. It may use the engine's
 * ws_ noise, helpers written above it in the same text, and functions passed in `use`. The last function is the node.
 */
export function wgslFn<R extends Type = any>(code: string, use: readonly WgslFn<any>[] = []): WgslFn<R> {
  const where = whereOf(here()), fns = [...readWgsl(code, where, use.map((f) => f.fn)).values()], fn = fns[fns.length - 1];
  const call = (...args: unknown[]): Node<R> => {
    const given = args.length === 1 && args[0] && !(args[0] instanceof Node) && !Array.isArray(args[0]) && typeof args[0] === 'object' ? fn.params.map((p) => (args[0] as Record<string, unknown>)[p.name]) : args;
    if (given.length !== fn.params.length) fail(`${fn.name} takes ${fn.params.length} values (${fn.params.map((p) => `${p.name}: ${p.type}`).join(', ')}), not ${given.length}`);
    return wrap(make('call', fn.ret, given.map((a, i) => as(fn.params[i].type, a, `${fn.name}'s ${fn.params[i].name}`)), fn));
  };
  return Object.assign(call, { fn });
}
export type WgslFn<R extends Type> = ((...args: unknown[]) => Node<R>) & { fn: Fn };

// ------------------------------------------------------------ a whole shader
export interface ShaderParts {
  /** The colour the engine lights. Give this or `light`. */
  color?: Like<'vec3'>;
  /** Finished light from your own lighting. The engine only adds fog and exposure. */
  light?: Like<'vec3'>;
  normal?: Like<'vec3'>; roughness?: Like<'float'>; metalness?: Like<'float'>;
  /** Light the surface gives off. */
  emissive?: Like<'vec3'>;
  /** With alpha 'mask', points under the cutoff are not drawn. */
  opacity?: Like<'float'>;
  /** How far to move each point, in metres, 2 at most. */
  move?: Like<'vec3'>;
}
export interface ShaderOptions extends ShaderParts, Partial<State> {
  /** The largest movement allowed, when it can't be proved from the graph. */
  maxOffset?: number;
  /** The zone's one large shader: twice the room. */
  ground?: boolean;
  /** Swap fract(sin(x) * 43758.5) for the engine's hash, so every machine and the bake agree. */
  steadyHash?: boolean;
}
export interface Shader extends Compiled { /** Hand this to the SDK's surface() as its third argument. */ look: State }
const KEYS = new Set(['color', 'light', 'normal', 'roughness', 'metalness', 'emissive', 'opacity', 'move', 'side', 'alpha', 'cutoff', 'screen', 'fog', 'maxOffset', 'ground', 'steadyHash']);

/** Checks, prices and writes a shader. Throws with the author's line if anything is wrong or too large. */
export function shader(name: string, parts: ShaderOptions | (() => ShaderOptions), o: { /** Only report what is over a limit, in `info.over`. */ allowOver?: boolean } = {}): Shader {
  const where = whereOf(here()), p = typeof parts === 'function' ? parts() : parts;
  const odd = Object.keys(p).find((k) => !KEYS.has(k)); if (odd) throw new ShaderError(`shader "${name}" has no part called "${odd}": it knows ${[...KEYS].join(', ')}`, where);
  if ((p.color === undefined) === (p.light === undefined)) throw new ShaderError(`shader "${name}" needs either color, which the engine lights, or light, which is finished`, where);
  const get = (type: Type, v: unknown, k: string): N | undefined => (v === undefined ? undefined : as(type, v, k));
  const state: State = { side: p.side ?? 'front', alpha: p.alpha ?? 'opaque', ...(p.cutoff !== undefined ? { cutoff: p.cutoff } : p.alpha === 'mask' ? { cutoff: 0.5 } : {}), ...(p.screen ? { screen: p.screen } : {}), ...(p.fog === false ? { fog: false as const } : {}) };
  if (p.opacity !== undefined && state.alpha === 'opaque') throw new ShaderError(`shader "${name}" sets opacity but is opaque: add alpha: 'mask', 'blend' or 'add'`, where);
  const surface = {
    color: get('vec3', p.color ?? p.light, p.color === undefined ? 'light' : 'color')!, alpha: get('float', p.opacity, 'opacity'), nrm: get('vec3', p.normal, 'normal'), rough: get('float', p.roughness, 'roughness'),
    glow: get('vec3', p.emissive, 'emissive'), metal: get('float', p.metalness, 'metalness'), lit: p.light === undefined ? undefined : raw(1),
  };
  const out = compile({ name, state, surface, move: get('vec3', p.move, 'move'), maxOffset: p.maxOffset, ground: p.ground, steady: p.steadyHash, where });
  if (out.info.over.length && !o.allowOver) throw new ShaderError(`shader "${name}" is too large: ${out.info.over.join(' ')}`, where);
  return Object.assign(out, { look: state });
}
