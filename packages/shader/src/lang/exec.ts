// Turns parsed shader code into graph steps by running it on symbols. Branches become selects,
// early returns become conditions, small loops unroll and bigger ones stay loops. Both the
// author's WGSL functions and ported GLSL come through here, so both can be priced, checked,
// folded and run on the CPU like any other graph.
import { baseOf, Build, isConst, reach, ShaderError, sizeOf, typeOf, type Base, type Fn, type N, type Type } from '../ir.ts';
import type { Expr, FnDecl, Global, Stmt, TypeRef, Unit } from './parse.ts';

export type Val = N | Abs | { mat: N[] } | { arr: Val[] } | { st: Map<string, Val> } | { tag: string; v?: any };
/** A WGSL number with no type yet. */
interface Abs { abs: number; fl: boolean }
export const isN = (v: Val | undefined): v is N => !!v && 'op' in v;
const isAbs = (v: Val): v is Abs => 'abs' in v;

export interface Host {
  glsl: boolean;
  B: Build;
  unit: Unit;
  where: string;
  /** A name that isn't a local: a uniform, a varying, a built-in. */
  global(name: string, line: number): Val | undefined;
  /** A call the host answers itself: textures, functions someone replaced. */
  call?(name: string, args: Val[], line: number): Val | undefined;
  /** Something only a person can finish. Without it, the same thing is an error. */
  todo?(line: number, what: string): void;
  /** Finished functions this code may call by name. */
  lent?: ReadonlyMap<string, Fn>;
  /** Functions already turned into graph functions. */
  fns?: Map<FnDecl, Fn>;
}
interface State { env: Map<number, Val>; done: N; rv?: Val; brk: N; cont: N; disc: N }
type Scope = Map<string, number>;
class NeedsUnroll extends Error {}

const SCALARS: Record<string, Base> = { float: 'f', int: 'i', uint: 'u', bool: 'b' };
const VEC = /^([iub]?)vec([234])$/;
export const MAX_LOOP = 16;

export class Exec {
  h: Host;
  B: Build;
  disc: N;
  #slots = 0;
  #depth = 0;
  constructor(h: Host) { this.h = h; this.B = h.B; this.disc = h.B.bool(false); }

  err(line: number, msg: string): never { throw new ShaderError(msg, `${this.h.where}${this.h.where ? ', ' : ''}line ${line}`); }
  soft(line: number, msg: string): void { if (this.h.todo) this.h.todo(line, msg); else this.err(line, msg); }

  // ------------------------------------------------------------ values
  n(v: Val, line: number): N {
    if (isN(v)) return v;
    if (isAbs(v)) return v.fl ? this.B.f(v.abs) : this.B.i(v.abs);
    return this.err(line, 'arg' in v ? 'bad value' : 'a matrix, array or texture cannot be used here');
  }
  /** A number given the wanted base. */
  as(v: Val, base: Base, line: number): N {
    if (isAbs(v)) return this.B.const(typeOf(base, 1), [v.abs]);
    const n = this.n(v, line);
    if (baseOf(n.type) !== base) this.err(line, `expected ${typeOf(base, sizeOf(n.type))} but got ${n.type}`);
    return n;
  }
  zero(ty: TypeRef, line: number): Val {
    if (ty.len !== undefined) { if (ty.len === 'open') this.err(line, 'an array needs a length'); const len = this.count(ty.len as Expr); return { arr: Array.from({ length: len }, () => this.zero({ name: ty.name }, line)) }; }
    const m = /^mat([234])(?:x([234]))?$/.exec(ty.name);
    if (m) return { mat: Array.from({ length: +m[1] }, () => this.B.fill(typeOf('f', +(m[2] ?? m[1])), 0)) };
    const s = this.h.unit.structs.get(ty.name);
    if (s) return { st: new Map(s.map((f) => [f.name, this.zero(f.ty, line)])) };
    if (/ampler/.test(ty.name) || ty.name === 'void') return { tag: ty.name };
    return this.B.fill(ty.name as Type, 0);
  }
  #consts = new Map<string, Val>();
  count(e: Expr): number { const v = this.expr(e, this.fresh(), [new Map()]); const n = isAbs(v) ? v.abs : isN(v) && isConst(v) ? v.k[0] : NaN; if (!Number.isInteger(n)) this.err(e.at, 'this needs a constant whole number'); return n; }
  fresh(): State { const no = this.B.bool(false); return { env: new Map(), done: no, brk: no, cont: no, disc: no }; }
  sel(c: N, a: Val, b: Val, line: number): Val {
    if (a === b) return a;
    if ('mat' in a && 'mat' in b) return { mat: a.mat.map((x, i) => this.sel(c, x, b.mat[i], line) as N) };
    if ('arr' in a && 'arr' in b) return { arr: a.arr.map((x, i) => this.sel(c, x, b.arr[i], line)) };
    if ('st' in a && 'st' in b) return { st: new Map([...a.st].map(([k, x]) => [k, this.sel(c, x, b.st.get(k)!, line)])) };
    if ('tag' in a || 'tag' in b) { if ('tag' in a && 'tag' in b && a.tag === b.tag) return a; this.err(line, 'a texture cannot be chosen by a condition'); }
    if (isAbs(a) && isAbs(b) && a.abs === b.abs) return a;
    const [x, y] = this.pair(a, b, line);
    return this.B.mk('select', x.type, [c, x, y]);
  }
  /** Two values brought to one type; a scalar spreads over a vector. */
  pair(a: Val, b: Val, line: number, what = 'these'): [N, N] {
    let x: N, y: N;
    if (isAbs(a) && isAbs(b)) { const base: Base = a.fl || b.fl ? 'f' : 'i'; x = this.as(a, base, line); y = this.as(b, base, line); }
    else if (isAbs(a)) { y = this.n(b, line); x = this.as(a, baseOf(y.type), line); } else if (isAbs(b)) { x = this.n(a, line); y = this.as(b, baseOf(x.type), line); }
    else { x = this.n(a, line); y = this.n(b, line); }
    if (baseOf(x.type) !== baseOf(y.type)) this.err(line, `${what} types don't match: ${x.type} and ${y.type}`);
    if (sizeOf(x.type) === 1) x = this.B.splat(x, y.type); else if (sizeOf(y.type) === 1) y = this.B.splat(y, x.type);
    if (x.type !== y.type) this.err(line, `${what} types don't match: ${x.type} and ${y.type}`);
    return [x, y];
  }

  // ------------------------------------------------------------ expressions
  look(name: string, s: State, sc: Scope[], line: number): Val {
    for (let i = sc.length - 1; i >= 0; i--) { const id = sc[i].get(name); if (id !== undefined) return s.env.get(id)!; }
    const c = this.#consts.get(name);
    if (c) return c;
    const g = this.h.unit.globals.find((x) => x.name === name && (x.kind === 'const' || (x.kind === 'var' && x.v)));
    const over = this.h.global(name, line);
    if (over) return over;
    if (g?.v) { const v = this.coerce(this.expr(g.v, this.fresh(), [new Map()]), g.ty, line); this.#consts.set(name, v); return v; }
    return this.err(line, `"${name}" is not defined here`);
  }
  coerce(v: Val, ty: TypeRef, line: number): Val {
    if (!ty.name || ty.name === 'array') return v;
    if (ty.len !== undefined) { if (!('arr' in v)) this.err(line, 'expected an array'); return { arr: (v as { arr: Val[] }).arr.map((x) => this.coerce(x, { name: ty.name }, line)) }; }
    const m = VEC.exec(ty.name), base = SCALARS[ty.name] ?? (m ? ({ '': 'f', i: 'i', u: 'u', b: 'b' } as const)[m[1] as ''] : undefined);
    if (!base) return v;
    const x = isAbs(v) ? (v.fl && base !== 'f' ? this.err(line, `expected ${ty.name}`) : this.as(v, base, line)) : this.n(v, line);
    if (x.type !== ty.name) this.err(line, `expected ${ty.name} but got ${x.type}`);
    return x;
  }
  bool(e: Expr, s: State, sc: Scope[]): N { const v = this.n(this.expr(e, s, sc), e.at); if (v.type !== 'bool') this.err(e.at, `a condition must be a bool, not ${v.type}`); return v; }

  expr(e: Expr, s: State, sc: Scope[]): Val {
    const B = this.B, line = e.at;
    B.loc = { at: `${this.h.where}${this.h.where ? ', ' : ''}line ${line}` };
    switch (e.k) {
      case 'num': return e.b === 'ai' || e.b === 'af' ? { abs: e.v, fl: e.b === 'af' } : B.const(typeOf(e.b, 1), [e.v]);
      case 'bool': return B.bool(e.v);
      case 'id': return this.look(e.n, s, sc, line);
      case 'un': {
        const v = this.expr(e.a, s, sc);
        if (isAbs(v)) return e.op === '-' ? { abs: -v.abs, fl: v.fl } : B.i(~v.abs);
        if ('mat' in v && e.op === '-') return { mat: v.mat.map((c) => B.mk('neg', c.type, [c])) };
        const x = this.n(v, line);
        if (e.op === '!') { if (baseOf(x.type) !== 'b') this.err(line, `"!" needs a bool, not ${x.type}`); return B.mk('not', x.type, [x]); }
        if (baseOf(x.type) === 'b') this.err(line, `"${e.op}" cannot take a ${x.type}`);
        return B.mk(e.op === '~' ? 'bnot' : 'neg', x.type, [x]);
      }
      case 'bin': {
        if (e.op === '&&' || e.op === '||') {
          const a = this.bool(e.a, s, sc);
          if (isConst(a) && !!a.k[0] === (e.op === '||')) return a;
          return B.mk(e.op === '&&' ? 'and' : 'or', 'bool', [a, this.bool(e.b, s, sc)]);
        }
        return this.binary(e.op, this.expr(e.a, s, sc), this.expr(e.b, s, sc), line);
      }
      case 'if': {
        const c = this.bool(e.c, s, sc);
        if (isConst(c)) return this.expr(c.k[0] ? e.a : e.b, s, sc);
        return this.sel(c, this.expr(e.a, s, sc), this.expr(e.b, s, sc), line);
      }
      case 'at': return this.index(this.expr(e.a, s, sc), this.expr(e.i, s, sc), line);
      case 'dot': return this.member(this.expr(e.a, s, sc), e.m, line);
      case 'set': {
        const r = this.expr(e.r, s, sc), v = e.op ? this.binary(e.op, this.expr(e.l, s, sc), r, line) : r;
        this.assign(e.l, v, s, sc); return v;
      }
      case 'inc': { const old = this.expr(e.l, s, sc), v = this.binary('+', old, { abs: e.by, fl: false }, line); this.assign(e.l, v, s, sc); return e.post ? old : v; }
      case 'call': return this.call(e, s, sc);
    }
  }
  member(v: Val, m: string, line: number): Val {
    if ('st' in v) return v.st.get(m) ?? this.err(line, `there is no field "${m}"`);
    if ('tag' in v) return this.h.call?.(`.${m}`, [v], line) ?? this.err(line, `"${m}" cannot be read from ${v.tag}`);
    const x = this.n(v, line), at = swizzle(m, sizeOf(x.type));
    if (!at || sizeOf(x.type) === 1) return this.err(line, `"${m}" is not part of a ${x.type}`);
    return this.B.pick(x, at);
  }
  index(v: Val, i: Val, line: number): Val {
    if ('tag' in v) return this.h.call?.('[]', [v, isAbs(i) ? this.B.i(i.abs) : i], line) ?? this.err(line, `a ${v.tag} cannot be indexed`);
    const c = isAbs(i) ? i.abs : isN(i) && isConst(i) ? i.k[0] : undefined;
    const items: Val[] | undefined = 'arr' in v ? v.arr : 'mat' in v ? v.mat : isN(v) ? Array.from({ length: sizeOf(v.type) }, (_, j) => this.B.pick(v, [j])) : undefined;
    if (!items) return this.err(line, 'this cannot be indexed');
    if (c !== undefined) return items[Math.max(0, Math.min(items.length - 1, c))];
    const at = this.n(i, line);
    if (baseOf(at.type) === 'f' || sizeOf(at.type) !== 1) this.err(line, 'an index must be a whole number');
    const ix = baseOf(at.type) === 'i' ? at : this.B.mk('cast', 'int', [at]);
    if (items.every((x) => isN(x) && isConst(x)) && isN(items[0])) return this.B.mk('lut', items[0].type, [ix], items.map((x) => (x as N).k));
    if (at.op === 'idx') throw new NeedsUnroll();
    return items.slice(0, -1).reduceRight((r: Val, x, j) => this.sel(this.B.mk('lt', 'bool', [ix, this.B.i(j + 1)]), x, r, line), items[items.length - 1]);
  }
  binary(op: string, a: Val, b: Val, line: number): Val {
    const B = this.B;
    if (isAbs(a) && isAbs(b)) {
      const fl = a.fl || b.fl, x = a.abs, y = b.abs;
      const r = ({ '+': x + y, '-': x - y, '*': x * y, '/': fl ? x / y : Math.trunc(x / y), '%': x % y, '<<': x << y, '>>': x >> y, '&': x & y, '|': x | y, '^': x ^ y } as Record<string, number>)[op];
      if (r !== undefined) return { abs: r, fl };
    }
    if ('tag' in a || 'tag' in b) return this.h.call?.(`op${op}`, [a, b], line) ?? this.err(line, `"${op}" cannot be used here`);
    if ('mat' in a || 'mat' in b) return this.matrix(op, a, b, line);
    if (op === '<<' || op === '>>') {
      const x = this.n(a, line), y = isAbs(b) ? this.as(b, 'u', line) : this.n(b, line);
      if (baseOf(x.type) === 'f' || baseOf(x.type) === 'b') this.err(line, `"${op}" needs whole numbers`);
      return B.mk(op === '<<' ? 'shl' : 'shr', x.type, [x, B.splat(baseOf(y.type) === 'u' ? y : B.mk('cast', typeOf('u', sizeOf(y.type)), [y]), typeOf('u', sizeOf(x.type)))]);
    }
    if (op === '==' || op === '!=') {
      const [x, y] = this.pair(a, b, line, `"${op}"`), t = typeOf('b', sizeOf(x.type));
      const r = B.mk(op === '==' ? 'eq' : 'ne', t, [x, y]);
      return this.h.glsl && sizeOf(t) > 1 ? B.mk(op === '==' ? 'all' : 'any', 'bool', [r]) : r;
    }
    const [x, y] = this.pair(a, b, line, `"${op}"`), base = baseOf(x.type), t = x.type, bt = typeOf('b', sizeOf(t));
    if (op === '^^') return B.mk('ne', 'bool', [x, y]);
    if (base === 'b' && !['&', '|'].includes(op)) this.err(line, `"${op}" cannot take a ${t}`);
    switch (op) {
      case '+': return B.mk('add', t, [x, y]);
      case '-': return B.mk('sub', t, [x, y]);
      case '*': return B.mk('mul', t, [x, y]);
      case '/': return B.mk(base === 'f' && this.h.glsl ? 'sdiv' : 'div', t, [x, y]);
      case '%': return B.mk('rem', t, [x, y]);
      case '<': return B.mk('lt', bt, [x, y]);
      case '>': return B.mk('lt', bt, [y, x]);
      case '<=': return B.mk('le', bt, [x, y]);
      case '>=': return B.mk('le', bt, [y, x]);
      case '&': case '|': case '^': if (base === 'f') this.err(line, `"${op}" needs whole numbers`); return B.mk(base === 'b' ? (op === '&' ? 'and' : 'or') : op === '&' ? 'band' : op === '|' ? 'bor' : 'bxor', t, [x, y]);
    }
    return this.err(line, `"${op}" is not supported`);
  }
  matrix(op: string, a: Val, b: Val, line: number): Val {
    const B = this.B;
    const mv = (m: N[], v: N): N => m.map((c, i) => B.mk('mul', c.type, [c, B.splat(B.pick(v, [i]), c.type)])).reduce((x, y) => B.mk('add', x.type, [x, y]));
    if ('mat' in a && 'mat' in b && a.mat.length !== b.mat.length) this.err(line, `a mat${a.mat.length} and a mat${b.mat.length} cannot be used together`);
    if (op === '*' && 'mat' in a && 'mat' in b) return { mat: b.mat.map((c) => mv(a.mat, c)) };
    if (op === '*' && 'mat' in a && isN(b) && sizeOf(b.type) === a.mat.length) return mv(a.mat, b);
    if (op === '*' && 'mat' in b && isN(a) && sizeOf(a.type) === b.mat.length) return B.mk('join', a.type, b.mat.map((c) => B.mk('dot', 'float', [a, c])));
    if ('mat' in a && 'mat' in b) return { mat: a.mat.map((c, i) => this.binary(op, c, b.mat[i], line) as N) };
    if ('mat' in a) return { mat: a.mat.map((c) => this.binary(op, c, b, line) as N) };
    if ('mat' in b) return { mat: b.mat.map((c) => this.binary(op, a, c, line) as N) };
    return this.err(line, 'bad matrix arithmetic');
  }
  assign(l: Expr, v: Val, s: State, sc: Scope[]): void {
    const line = l.at;
    if (l.k === 'id') {
      for (let i = sc.length - 1; i >= 0; i--) {
        const id = sc[i].get(l.n); if (id === undefined) continue;
        if (this.#fixed.has(id)) this.err(line, `"${l.n}" cannot be changed: declare it with "var"`);
        const old = s.env.get(id)!;
        s.env.set(id, isN(old) ? this.coerce(v, { name: old.type }, line) : v); return;
      }
      if (this.h.global(`=${l.n}`, line)) return;
      this.err(line, `"${l.n}" is not a local variable, so it cannot be changed`);
    }
    if (l.k === 'dot') {
      const old = this.expr(l.a, s, sc);
      if ('st' in old) { const st = new Map(old.st); st.set(l.m, v); return this.assign(l.a, { st }, s, sc); }
      if ('tag' in old) { this.soft(line, `"${l.m}" of ${old.tag} is changed here`); return; }
      const o = this.n(old, line), at = swizzle(l.m, sizeOf(o.type)); if (!at) return this.err(line, `"${l.m}" is not part of a ${o.type}`);
      const x = isAbs(v) ? this.as(v, baseOf(o.type), line) : this.n(v, line);
      if (sizeOf(x.type) !== at.length) this.err(line, `.${l.m} needs ${at.length} numbers but gets ${sizeOf(x.type)}`);
      const parts = Array.from({ length: sizeOf(o.type) }, (_, j) => { const q = at.indexOf(j); return q < 0 ? this.B.pick(o, [j]) : at.length === 1 ? x : this.B.pick(x, [q]); });
      return this.assign(l.a, this.B.mk('join', o.type, parts), s, sc);
    }
    if (l.k === 'at') {
      const old = this.expr(l.a, s, sc), i = this.expr(l.i, s, sc), c = isAbs(i) ? i.abs : isN(i) && isConst(i) ? i.k[0] : undefined;
      if (c === undefined) { if (isN(i) && reach([i]).some((n) => n.op === 'idx')) throw new NeedsUnroll(); return this.err(line, 'writing to a place chosen at run time is not supported'); }
      if ('arr' in old) return this.assign(l.a, { arr: old.arr.map((x, j) => (j === c ? v : x)) }, s, sc);
      if ('mat' in old) return this.assign(l.a, { mat: old.mat.map((x, j) => (j === c ? this.n(v, line) : x)) }, s, sc);
      return this.assign({ k: 'dot', a: l.a, m: 'xyzw'[c], at: line }, v, s, sc);
    }
    this.err(line, 'this cannot be assigned to');
  }

  // ------------------------------------------------------------ calls
  call(e: Expr & { k: 'call' }, s: State, sc: Scope[]): Val {
    const line = e.at, args = e.args.map((a) => this.expr(a, s, sc));
    const own = this.h.call?.(e.n, args, line);
    if (own) return own;
    if (e.ty && e.n !== 'bitcast') return this.construct(e.ty, args, line);
    const decls = this.h.unit.fns.filter((f) => f.name === e.n && f.params.length === args.length);
    if (decls.length) {
      const fits = (f: FnDecl) => f.params.every((q, i) => { const a = args[i]; return !isN(a) || q.ty.len !== undefined || q.ty.name === a.type || q.dir === 'out'; });
      const d = decls.find(fits) ?? decls[0];
      return this.invoke(d, e.args, args, s, sc, line);
    }
    const lent = this.h.lent?.get(e.n);
    if (lent) {
      if (args.length !== lent.params.length) this.err(line, `"${e.n}" takes ${lent.params.length} arguments, not ${args.length}`);
      return this.B.node('call', lent.ret, args.map((a, i) => this.coerce(a, { name: lent.params[i].type }, line) as N), lent);
    }
    return this.builtin(e.n, args, line, e.ty);
  }
  construct(ty: TypeRef, args: Val[], line: number): Val {
    const B = this.B;
    if (ty.len !== undefined) {
      if (ty.len !== 'open') { const len = this.count(ty.len); if (!args.length) return this.zero({ name: ty.name, len: ty.len }, line); if (len !== args.length) this.err(line, `this array needs ${len} values but gets ${args.length}`); }
      if (ty.name === 'array' && args.some(isAbs)) { const fl = args.some((a) => isAbs(a) ? a.fl : isN(a) && baseOf(a.type) === 'f'); return { arr: args.map((a) => (isAbs(a) ? this.as(a, fl ? 'f' : 'i', line) : a)) }; }
      return { arr: args.map((a) => this.coerce(a, { name: ty.name }, line)) };
    }
    const m = /^mat([234])$/.exec(ty.name);
    if (m) {
      const n = +m[1], ct = typeOf('f', n);
      if (args.length === 1 && 'mat' in args[0]) { const q = args[0].mat; return { mat: Array.from({ length: n }, (_, c) => B.mk('join', ct, Array.from({ length: n }, (_, r) => (q[c] && r < q.length ? B.pick(q[c], [r]) : B.f(+(c === r)))))) }; }
      if (args.length === 1) { const d = this.as(args[0], 'f', line); return { mat: Array.from({ length: n }, (_, c) => B.mk('join', ct, Array.from({ length: n }, (_, r) => (c === r ? d : B.f(0))))) }; }
      const lanes = args.flatMap((a) => { const x = this.as(a, 'f', line); return Array.from({ length: sizeOf(x.type) }, (_, j) => B.pick(x, [j])); });
      if (lanes.length !== n * n) this.err(line, `mat${n} needs ${n * n} numbers but gets ${lanes.length}`);
      return { mat: Array.from({ length: n }, (_, c) => B.mk('join', ct, lanes.slice(c * n, c * n + n))) };
    }
    const long = /^mat([234])x([234])$/.exec(ty.name);
    if (long) {
      const rows = +long[2], lanes = args.flatMap((a) => { const x = this.as(a, 'f', line); return Array.from({ length: sizeOf(x.type) }, (_, j) => B.pick(x, [j])); });
      if (lanes.length !== +long[1] * rows) this.err(line, `${ty.name} needs ${+long[1] * rows} numbers but gets ${lanes.length}`);
      return { mat: Array.from({ length: +long[1] }, (_, c) => B.mk('join', typeOf('f', rows), lanes.slice(c * rows, c * rows + rows))) };
    }
    const st = this.h.unit.structs.get(ty.name);
    if (st) return { st: new Map(st.map((f, i) => [f.name, this.coerce(args[i], f.ty, line)])) };
    const t = ty.name as Type, base = baseOf(t), size = sizeOf(t);
    if (!args.length) return B.fill(t, 0);
    const conv = (v: Val): N => { if (isAbs(v)) return this.as(v, base, line); const x = 'mat' in v ? this.err(line, 'a matrix does not fit here') : this.n(v, line); return baseOf(x.type) === base ? x : B.mk('cast', typeOf(base, sizeOf(x.type)), [x]); };
    if (!this.h.glsl && size > 1 && args.length > 1) for (const a of args) if (isN(a) && baseOf(a.type) !== base) this.err(line, `${t} cannot be built from a ${a.type}`);
    const parts = args.map(conv), total = parts.reduce((q, p) => q + sizeOf(p.type), 0);
    if (parts.length === 1) { const p = parts[0]; if (sizeOf(p.type) === 1) return B.splat(p, t); if (sizeOf(p.type) === size) return p; if (this.h.glsl && sizeOf(p.type) > size) return B.pick(p, [0, 1, 2, 3].slice(0, size)); }
    if (total !== size && !(this.h.glsl && total > size)) this.err(line, `${t} needs ${size} numbers but gets ${total}`);
    const joined = B.mk('join', typeOf(base, Math.min(4, total)), total > 4 ? this.trim(parts, 4) : parts);
    return total > size ? B.pick(joined, [0, 1, 2, 3].slice(0, size)) : joined;
  }
  trim(parts: N[], size: number): N[] { const out: N[] = []; let left = size; for (const p of parts) { if (!left) break; const k = Math.min(left, sizeOf(p.type)); out.push(k === sizeOf(p.type) ? p : this.B.pick(p, [0, 1, 2, 3].slice(0, k))); left -= k; } return out; }

  #fixed = new Set<number>();
  /** Whether a function reads nothing but its arguments and can stay a function. */
  pure(d: FnDecl, seen = new Set<FnDecl>()): boolean {
    if (seen.has(d)) return true;
    seen.add(d);
    const plain = (t: TypeRef) => t.len === undefined && (SCALARS[t.name] !== undefined || VEC.test(t.name));
    if (!plain(d.ret) || !d.params.every((q) => q.dir === 'in' && plain(q.ty))) return false;
    const names = new Set(d.params.map((q) => q.name));
    let ok = true;
    const e = (x: Expr | undefined): void => {
      if (!x || !ok) return;
      switch (x.k) {
        case 'id': if (!names.has(x.n) && !this.h.unit.globals.some((g) => g.name === x.n && g.kind === 'const')) ok = false; break;
        case 'bin': e(x.a); e(x.b); break;
        case 'un': e(x.a); break;
        case 'if': e(x.c); e(x.a); e(x.b); break;
        case 'at': e(x.a); e(x.i); break;
        case 'dot': e(x.a); break;
        case 'set': e(x.l); e(x.r); break;
        case 'inc': e(x.l); break;
        case 'call': {
          x.args.forEach(e);
          if (/^(tex|dFd|fwidth|dpd|shadow2D)/.test(x.n)) ok = false;
          const ds = this.h.unit.fns.filter((f) => f.name === x.n && f.params.length === x.args.length);
          if (ds.some((f) => !this.pure(f, seen))) ok = false;
        }
      }
    };
    const st = (b: Stmt[]): void => { for (const x of b) switch (x.k) {
      case 'let': e(x.v); names.add(x.n); break;
      case 'do': e(x.e); break;
      case 'if': e(x.c); st(x.a); st(x.b); break;
      case 'for': st(x.init); e(x.c); x.step.forEach(e); st(x.body); break;
      case 'while': e(x.c); st(x.body); break;
      case 'return': e(x.v); break;
      case 'discard': ok = false; break;
      case 'block': st(x.body); break;
    } };
    st(d.body);
    return ok;
  }
  /** The graph function for a pure declaration. */
  fnOf(d: FnDecl): Fn {
    const map = (this.h.fns ??= new Map());
    const old = map.get(d);
    if (old) return old;
    if (this.#open.has(d)) this.err(d.at, `"${d.name}" calls itself: recursion is not allowed`);
    this.#open.add(d);
    const B = new Build(), sub = new Exec({ ...this.h, B, global: () => undefined, fns: map });
    sub.#open = this.#open;
    const params = d.params.map((q) => ({ name: q.name, type: q.ty.name as Type }));
    const v = sub.run(d, params.map((q, i) => B.node('arg', q.type, [], { i, n: q.name })));
    const body = sub.coerce(v, d.ret, d.at) as N;
    this.#open.delete(d);
    const fn: Fn = { name: d.name, key: `${d.name}(${params.map((q) => q.type)})#${graphKey(body)}`, params, ret: d.ret.name as Type, body };
    map.set(d, fn);
    return fn;
  }
  #open = new Set<FnDecl>();
  invoke(d: FnDecl, exprs: Expr[], args: Val[], s: State, sc: Scope[], line: number): Val {
    if (this.pure(d)) {
      const fn = this.fnOf(d), vals = args.map((a, i) => this.coerce(a, d.params[i].ty, line) as N);
      return this.B.node('call', fn.ret, vals, fn);
    }
    if (this.#open.has(d)) this.err(line, `"${d.name}" calls itself: recursion is not allowed`);
    if (++this.#depth > 24) this.err(line, 'functions call each other too deeply');
    this.#open.add(d);
    const outs: Val[] = [];
    const v = this.run(d, args.map((a, i) => (d.params[i].dir === 'out' ? this.zero(d.params[i].ty, line) : a)), outs, s);
    d.params.forEach((q, i) => { if (q.dir !== 'in') this.assign(exprs[i], outs[i], s, sc); });
    this.#depth--; this.#open.delete(d);
    return v ?? { tag: 'void' };
  }
  /** Runs one function body. */
  run(d: FnDecl, args: Val[], outs: Val[] = [], from?: State): Val {
    const s = this.fresh(), sc: Scope[] = [new Map()];
    if (from) { s.disc = from.disc; for (const [k, v] of from.env) if (this.shared.has(k)) s.env.set(k, v); sc[0] = new Map(this.globalScope); }
    d.params.forEach((q, i) => { const id = this.#slots++; sc[0].set(q.name, id); if (!this.h.glsl && q.dir === 'in') this.#fixed.add(id); s.env.set(id, this.coerce(args[i], q.ty, d.at)); });
    this.list(d.body, s, [...sc, new Map()]);
    d.params.forEach((q, i) => { outs[i] = s.env.get(sc[0].get(q.name)!)!; });
    if (from) { from.disc = s.disc; for (const k of this.shared) if (s.env.has(k)) from.env.set(k, s.env.get(k)!); }
    this.disc = s.disc;
    if (d.ret.name !== 'void' && !s.rv) this.err(d.at, `"${d.name}" does not return a value on every path`);
    return s.rv ?? { tag: 'void' };
  }
  /** Module variables a GLSL program writes (varyings, outputs): they outlive one function. */
  shared = new Set<number>();
  globalScope: Scope = new Map();
  main(d: FnDecl, vars: Map<string, Val>): Map<string, Val> {
    const s = this.fresh();
    for (const [n, v] of vars) { const id = this.#slots++; this.shared.add(id); this.globalScope.set(n, id); s.env.set(id, v); }
    this.run(d, [], [], s);
    this.disc = s.disc;
    return new Map([...this.globalScope].map(([n, id]) => [n, s.env.get(id)!]));
  }

  // ------------------------------------------------------------ statements
  halt(s: State): N { const B = this.B; return B.mk('or', 'bool', [B.mk('or', 'bool', [s.done, s.brk]), s.cont]); }
  list(b: Stmt[], s: State, sc: Scope[]): void {
    for (let i = 0; i < b.length; i++) {
      const h = this.halt(s);
      if (isConst(h)) { if (h.k[0]) return; this.stmt(b[i], s, sc); continue; }
      const rest = b.slice(i);
      this.fork(this.B.mk('not', 'bool', [h]), s, (t) => this.list1(rest, t, sc), () => {}, b[i].at);
      return;
    }
  }
  /** Runs the rest of a list knowing nothing has stopped it yet. */
  list1(b: Stmt[], s: State, sc: Scope[]): void { const no = this.B.bool(false); s.done = no; s.brk = no; s.cont = no; this.list(b, s, sc); }
  fork(c: N, s: State, yes: (s: State) => void, no: (s: State) => void, line: number): void {
    if (isConst(c)) { (c.k[0] ? yes : no)(s); return; }
    const a: State = { ...s, env: new Map(s.env) }, b: State = { ...s, env: new Map(s.env) };
    yes(a); no(b);
    const flag = (x: N, y: N) => this.B.mk('or', 'bool', [this.B.mk('and', 'bool', [c, x]), this.B.mk('and', 'bool', [this.B.mk('not', 'bool', [c]), y])]);
    for (const k of s.env.keys()) s.env.set(k, this.sel(c, a.env.get(k)!, b.env.get(k)!, line));
    s.rv = a.rv && b.rv ? this.sel(c, a.rv, b.rv, line) : a.rv ?? b.rv;
    s.done = flag(a.done, b.done); s.brk = flag(a.brk, b.brk); s.cont = flag(a.cont, b.cont); s.disc = flag(a.disc, b.disc);
  }
  stmt(x: Stmt, s: State, sc: Scope[]): void {
    const line = x.at;
    switch (x.k) {
      case 'let': {
        let v = x.v ? this.expr(x.v, s, sc) : this.zero(x.ty!, line);
        if (x.ty) v = this.coerce(v, x.ty.len === 'open' ? { ...x.ty } : x.ty, line); else if (isAbs(v)) v = this.n(v, line);
        const id = this.#slots++; if (x.fixed) this.#fixed.add(id);
        sc[sc.length - 1].set(x.n, id); s.env.set(id, v); return;
      }
      case 'do': this.expr(x.e, s, sc); return;
      case 'block': this.list(x.body, s, [...sc, new Map()]); return;
      case 'if': this.fork(this.bool(x.c, s, sc), s, (t) => this.list(x.a, t, [...sc, new Map()]), (t) => this.list(x.b, t, [...sc, new Map()]), line); return;
      case 'return': {
        const v = x.v ? this.expr(x.v, s, sc) : undefined;
        s.rv = v && isAbs(v) ? this.n(v, line) : v; s.done = this.B.bool(true); return;
      }
      case 'break': s.brk = this.B.bool(true); return;
      case 'continue': s.cont = this.B.bool(true); return;
      case 'discard': s.disc = this.B.bool(true); s.done = this.B.bool(true); return;
      case 'for': this.loop(x, s, [...sc, new Map()]); return;
      case 'while': this.soft(line, 'this loop has no fixed count: it runs 16 steps at most here'); this.unroll({ k: 'for', init: [], c: x.c, step: [], body: x.body, at: line }, s, sc, true); return;
    }
  }
  loop(x: Stmt & { k: 'for' }, s: State, sc: Scope[]): void {
    this.list(x.init, s, sc);
    const plan = this.trips(x, s, sc);
    if (plan && plan.count > MAX_LOOP) this.soft(x.at, `this loop runs ${plan.count} times: the most allowed is ${MAX_LOOP}`);
    if (!plan && !this.h.glsl) this.err(x.at, 'a loop needs a constant count of 16 or fewer');
    if (plan && plan.count > 2 && plan.count <= MAX_LOOP) {
      const before = { ...s, env: new Map(s.env) };
      try { if (this.rolled(x, s, sc, plan)) return; } catch (e) { if (!(e instanceof NeedsUnroll)) throw e; }
      Object.assign(s, before);
    }
    this.unroll(x, s, sc, false);
  }
  /** The count of a plain "for (i = a; i < b; i += c)" whose body leaves i alone. */
  trips(x: Stmt & { k: 'for' }, s: State, sc: Scope[]): { id: number; name: string; from: number; by: number; count: number } | undefined {
    const st = x.step[0]; if (!x.c || x.step.length !== 1 || x.c.k !== 'bin') return;
    const l = st.k === 'inc' || st.k === 'set' ? st.l : undefined; if (l?.k !== 'id') return;
    if (assigned(x.body, this.h.unit).has(l.n)) return;
    let id: number | undefined; for (let i = sc.length - 1; i >= 0 && id === undefined; i--) id = sc[i].get(l.n);
    if (id === undefined) return;
    const val = s.env.get(id)!; if (!isN(val) || !isConst(val)) return;
    const t: State = { ...s, env: new Map(s.env) }, from = val.k[0] as number;
    let count = 0, by = 0;
    for (; count <= 256; count++) {
      const c = this.expr(x.c, t, sc); if (!isN(c) || !isConst(c)) return;
      if (!c.k[0]) break;
      this.expr(st, t, sc);
      const q = t.env.get(id)!; if (!isN(q) || !isConst(q)) return;
      if (count === 0) by = q.k[0] - from; else if (Math.abs(q.k[0] - (from + by * (count + 1))) > 1e-6) return;
    }
    return { id, name: l.n, from, by, count };
  }
  unroll(x: Stmt & { k: 'for' }, s: State, sc: Scope[], quiet: boolean): void {
    const no = this.B.bool(false), outer = { brk: s.brk, cont: s.cont };
    s.brk = no; s.cont = no;
    let i = 0;
    for (; ; i++) {
      const go = (t: State): void => { // one step, then the next inside it
        if (x.c) { const c = this.bool(x.c, t, sc); if (isConst(c)) { if (!c.k[0]) { t.brk = this.B.bool(true); return; } } else t.brk = this.B.mk('or', 'bool', [t.brk, this.B.mk('not', 'bool', [c])]); }
        this.list([{ k: 'block', body: x.body, at: x.at }], t, sc);
        t.cont = no;
        if (x.step.length) this.fork(this.B.mk('not', 'bool', [this.B.mk('or', 'bool', [t.brk, t.done])]), t, (u) => { for (const e of x.step) this.expr(e, u, sc); }, () => {}, x.at);
      };
      const stop = this.B.mk('or', 'bool', [s.brk, s.done]);
      if (isConst(stop) && stop.k[0]) break;
      if (i === MAX_LOOP) { if (!isConst(stop) && !quiet && !this.h.glsl) this.err(x.at, 'a loop needs a constant count of 16 or fewer'); if (isConst(stop) || !this.h.glsl) this.soft(x.at, 'this loop may need more than 16 steps'); break; }
      this.fork(this.B.mk('not', 'bool', [stop]), s, go, () => {}, x.at);
    }
    s.brk = outer.brk; s.cont = outer.cont;
  }
  rolled(x: Stmt & { k: 'for' }, s: State, sc: Scope[], plan: { id: number; from: number; by: number; count: number }): boolean {
    const B = this.B, names = assigned(x.body, this.h.unit), slots: number[] = [];
    for (const n of names) for (let i = sc.length - 1; i >= 0; i--) { const id = sc[i].get(n); if (id !== undefined) { if (!slots.includes(id)) slots.push(id); break; } }
    const stops = has(x.body, 'break') || has(x.body, 'return') || has(x.body, 'discard');
    if (has(x.body, 'return') || has(x.body, 'discard')) return false;
    const l = ++B.loops, inits: N[] = [];
    const acc = (v: Val): Val => {
      if (isN(v)) { inits.push(v); return B.node('acc', v.type, [], { l, i: inits.length - 1 }); }
      if (isAbs(v)) return acc(this.n(v, x.at));
      if ('mat' in v) return { mat: v.mat.map((q) => acc(q) as N) };
      if ('arr' in v) return { arr: v.arr.map(acc) };
      throw new NeedsUnroll();
    };
    const t: State = { ...s, env: new Map(s.env), brk: B.bool(false), cont: B.bool(false) };
    const old = slots.map((id) => { const v = acc(s.env.get(id)!); t.env.set(id, v); return v; });
    const broke = stops ? acc(B.bool(false)) as N : undefined;
    const lv = s.env.get(plan.id) as N, idx = B.node('idx', 'int', [], { l });
    const step = B.mk('cast', lv.type, [idx]);
    t.env.set(plan.id, B.mk('add', lv.type, [B.mk('mul', lv.type, [step, B.const(lv.type, [plan.by])]), B.const(lv.type, [plan.from])]));
    this.list([{ k: 'block', body: x.body, at: x.at }], t, sc);
    const nexts: N[] = [];
    const flat = (v: Val): void => { if (isN(v)) nexts.push(v); else if ('mat' in v) v.mat.forEach(flat); else if ('arr' in v) v.arr.forEach(flat); else nexts.push(this.n(v, x.at)); };
    slots.forEach((id, i) => flat(broke ? this.sel(broke, old[i], t.env.get(id)!, x.at) : t.env.get(id)!));
    if (broke) nexts.push(B.mk('or', 'bool', [broke, t.brk]));
    // a small body is cheaper to read and to fold when written out
    const size = reach(nexts).filter((n) => n.op !== 'const' && n.op !== 'input').length;
    if (size * plan.count < 40) return false;
    const loop = B.node('loop', 'tuple', [...inits, ...nexts], { l, n: plan.count, s: inits.length });
    let o = 0;
    const out = (v: Val): Val => { if ('mat' in v) return { mat: v.mat.map((q) => out(q) as N) }; if ('arr' in v) return { arr: v.arr.map(out) }; const n = this.n(v, x.at); return B.node('out', n.type, [loop], { i: o++ }); };
    slots.forEach((id, i) => s.env.set(id, out(old[i])));
    s.env.set(plan.id, B.const(lv.type, [plan.from + plan.by * plan.count]));
    return true;
  }

  // ------------------------------------------------------------ built-in functions
  builtin(name: string, args: Val[], line: number, ty?: TypeRef): Val {
    const B = this.B, G = this.h.glsl;
    if (name === 'array.length' && 'arr' in args[0]) return B.i(args[0].arr.length);
    if (name === 'transpose' && 'mat' in args[0]) { const m = args[0].mat; return { mat: m.map((c, i) => B.mk('join', c.type, m.map((q) => B.pick(q, [i])))) }; }
    if (name === 'bitcast') { const x = this.n(args[0], line); return B.mk('bits', ty!.name as Type, [x]); }
    if (name === 'floatBitsToUint' || name === 'floatBitsToInt') { const x = this.as(args[0], 'f', line); return B.mk('bits', typeOf(name.endsWith('Uint') ? 'u' : 'i', sizeOf(x.type)), [x]); }
    if (name === 'uintBitsToFloat' || name === 'intBitsToFloat') { const x = this.n(args[0], line); return B.mk('bits', typeOf('f', sizeOf(x.type)), [x]); }
    const like = args.find((a) => isN(a)) as N | undefined, base: Base = like ? baseOf(like.type) : args.some((a) => isAbs(a) && a.fl) || !/^(abs|min|max|clamp|sign)$/.test(name) ? 'f' : 'i';
    const wide = Math.max(1, ...args.map((a) => (isN(a) ? sizeOf(a.type) : 1)));
    const v = (i: number, b: Base = base): N => { if (args[i] === undefined) this.err(line, `"${name}" is missing an argument`); return this.as(args[i], b, line); };
    const vv = (i: number, b: Base = base): N => { const x = v(i, b); if (sizeOf(x.type) !== 1 && sizeOf(x.type) !== wide) this.err(line, `"${name}" mixes ${x.type} with ${typeOf(b, wide)}`); return B.splat(x, typeOf(b, wide)); };
    const strict = (n: number) => { if (args.length !== n) this.err(line, `"${name}" takes ${n} argument${n === 1 ? '' : 's'}, not ${args.length}`); };
    const u = (op: string) => { strict(1); const x = v(0); if (base === 'b' || (base !== 'f' && !['abs', 'sign'].includes(op))) this.err(line, `"${name}" cannot take a ${x.type}`); return B.mk(op, x.type, [x]); };
    const same = (op: string, n: number) => { strict(n); return B.mk(op, typeOf(base, wide), Array.from({ length: n }, (_, i) => vv(i))); };
    const F = typeOf('f', wide);
    switch (name) {
      case 'abs': case 'floor': case 'ceil': case 'fract': case 'trunc': case 'sign': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos': case 'exp': case 'log': case 'saturate': case 'normalize': return u(name);
      case 'round': case 'roundEven': return u('round');
      case 'sqrt': { const x = v(0); return B.mk('sqrt', x.type, [G ? B.mk('max', x.type, [x, B.fill(x.type, 0)]) : x]); }
      case 'inversesqrt': case 'inverseSqrt': { const x = v(0); return B.mk('isqrt', x.type, [G ? B.mk('max', x.type, [x, B.fill(x.type, 1e-20)]) : x]); }
      case 'exp2': { const x = v(0); return B.mk('exp', x.type, [B.mk('mul', x.type, [x, B.fill(x.type, Math.LN2)])]); }
      case 'log2': { const x = v(0); return B.mk('mul', x.type, [B.mk('log', x.type, [x]), B.fill(x.type, Math.LOG2E)]); }
      case 'radians': case 'degrees': { const x = v(0); return B.mk('mul', x.type, [x, B.fill(x.type, name === 'radians' ? Math.PI / 180 : 180 / Math.PI)]); }
      case 'atan': if (args.length === 2) return same('atan2', 2); return u('atan');
      case 'atan2': return same('atan2', 2);
      case 'min': case 'max': return same(name, 2);
      case 'pow': return B.mk(G ? 'spow' : 'pow', F, [vv(0), vv(1)]);
      case 'mod': return same('mod', 2);
      case 'step': return same('step', 2);
      case 'clamp': case 'smoothstep': return same(name, 3);
      case 'mix': { const t = isN(args[2]) && baseOf(args[2].type) === 'b'; if (t) { const [x, y] = this.pair(args[0], args[1], line); return B.mk('select', x.type, [args[2] as N, y, x]); } return same('mix', 3); }
      case 'fma': return B.mk('add', F, [B.mk('mul', F, [vv(0), vv(1)]), vv(2)]);
      case 'dot': { strict(2); const x = v(0), y = v(1); if (x.type !== y.type) this.err(line, `"dot" mixes ${x.type} with ${y.type}`); return sizeOf(x.type) === 1 ? B.mk('mul', x.type, [x, y]) : B.mk('dot', typeOf(base, 1), [x, y]); }
      case 'cross': { const x = v(0), y = v(1); if (x.type !== 'vec3' || y.type !== 'vec3') this.err(line, '"cross" needs two vec3'); return B.mk('cross', 'vec3', [x, y]); }
      case 'length': { const x = v(0); return sizeOf(x.type) === 1 ? B.mk('abs', 'float', [x]) : B.mk('length', 'float', [x]); }
      case 'distance': return this.builtin('length', [this.binary('-', args[0], args[1], line)], line);
      case 'reflect': { const i = v(0), n = v(1); return B.mk('sub', i.type, [i, B.mk('mul', i.type, [n, B.splat(B.mk('mul', 'float', [B.f(2), B.mk('dot', 'float', [n, i])]), i.type)])]); }
      case 'refract': {
        const i = v(0), n = v(1), eta = v(2), t = i.type, d = B.mk('dot', 'float', [n, i]);
        const k = B.mk('sub', 'float', [B.f(1), B.mk('mul', 'float', [B.mk('mul', 'float', [eta, eta]), B.mk('sub', 'float', [B.f(1), B.mk('mul', 'float', [d, d])])])]);
        const m = B.mk('add', 'float', [B.mk('mul', 'float', [eta, d]), B.mk('sqrt', 'float', [B.mk('max', 'float', [k, B.f(0)])])]);
        const r = B.mk('sub', t, [B.mk('mul', t, [B.splat(eta, t), i]), B.mk('mul', t, [B.splat(m, t), n])]);
        return B.mk('select', t, [B.mk('lt', 'bool', [k, B.f(0)]), B.fill(t, 0), r]);
      }
      case 'faceforward': case 'faceForward': { const [n, i, g] = [v(0), v(1), v(2)]; return B.mk('select', n.type, [B.mk('lt', 'bool', [B.mk('dot', 'float', [g, i]), B.f(0)]), n, B.mk('neg', n.type, [n])]); }
      case 'any': case 'all': return B.mk(name, 'bool', [v(0, 'b')]);
      case 'not': return u0(B, 'not', v(0, 'b'));
      case 'lessThan': return this.binary('<', args[0], args[1], line);
      case 'lessThanEqual': return this.binary('<=', args[0], args[1], line);
      case 'greaterThan': return this.binary('>', args[0], args[1], line);
      case 'greaterThanEqual': return this.binary('>=', args[0], args[1], line);
      case 'equal': case 'notEqual': { const [x, y] = this.pair(args[0], args[1], line); return B.mk(name === 'equal' ? 'eq' : 'ne', typeOf('b', sizeOf(x.type)), [x, y]); }
      case 'select': { if (G) break; const c = this.n(args[2], line), [y, x] = this.pair(args[0], args[1], line); if (baseOf(c.type) !== 'b') this.err(line, 'the last argument of "select" must be a bool'); return B.mk('select', x.type, [c, x, y]); }
      case 'dFdx': case 'dFdy': if (G) { const x = v(0); return B.node(name === 'dFdx' ? 'ddx' : 'ddy', x.type, [x]); } break;
      case 'fwidth': if (G) { const x = v(0), a = (o: string) => B.mk('abs', x.type, [B.node(o, x.type, [x])]); return B.mk('add', x.type, [a('ddx'), a('ddy')]); } break;
    }
    if (/^(dpd|fwidth)/.test(name)) return this.err(line, `"${name}" is not allowed: use ddx() or ddy() in the graph, or pass the size of a pixel in`);
    if (/^texture/.test(name)) return this.err(line, `"${name}" is not allowed in a shader function: read the texture in the graph and pass the value in`);
    if (/^(atomic|storage|workgroup)/.test(name)) return this.err(line, `"${name}" is not allowed: a shader function changes nothing outside itself`);
    return this.err(line, `there is no function "${name}"`);
  }
}
const u0 = (B: Build, op: string, x: N): N => B.mk(op, x.type, [x]);

function swizzle(m: string, size: number): number[] | undefined {
  const set = [...m].every((c) => 'xyzw'.includes(c)) ? 'xyzw' : [...m].every((c) => 'rgba'.includes(c)) ? 'rgba' : [...m].every((c) => 'stpq'.includes(c)) ? 'stpq' : '';
  if (!set || m.length > 4) return;
  const at = [...m].map((c) => set.indexOf(c));
  return at.every((i) => i < size) ? at : undefined;
}
function has(b: Stmt[], k: string): boolean {
  return b.some((x) => x.k === k || (x.k === 'if' && (has(x.a, k) || has(x.b, k))) || (x.k === 'block' && has(x.body, k)) || ((x.k === 'for' || x.k === 'while') && k !== 'break' && k !== 'continue' && has(x.body, k)));
}
/** Names a list of statements may change. */
function assigned(b: Stmt[], unit: Unit): Set<string> {
  const out = new Set<string>();
  const root = (e: Expr): void => { if (e.k === 'id') out.add(e.n); else if (e.k === 'dot' || e.k === 'at') root(e.a); };
  const e = (x: Expr | undefined): void => {
    if (!x) return;
    if (x.k === 'set') { root(x.l); e(x.r); } else if (x.k === 'inc') root(x.l);
    else if (x.k === 'bin') { e(x.a); e(x.b); } else if (x.k === 'un' || x.k === 'dot') e(x.a);
    else if (x.k === 'if') { e(x.c); e(x.a); e(x.b); } else if (x.k === 'at') { e(x.a); e(x.i); }
    else if (x.k === 'call') { x.args.forEach(e); for (const f of unit.fns) if (f.name === x.n) f.params.forEach((q, i) => { if (q.dir !== 'in' && x.args[i]) root(x.args[i]); }); }
  };
  const st = (l: Stmt[]): void => { for (const x of l) switch (x.k) {
    case 'let': e(x.v); break; case 'do': e(x.e); break; case 'if': e(x.c); st(x.a); st(x.b); break;
    case 'for': st(x.init); e(x.c); x.step.forEach(e); st(x.body); break; case 'while': e(x.c); st(x.body); break; case 'block': st(x.body); break; case 'return': e(x.v); break;
  } };
  st(b);
  return out;
}
/** A short text that is the same for the same graph. */
export function graphKey(out: N): string {
  const id = new Map<N, number>();
  let h1 = 0x811c9dc5, h2 = 0x1234567;
  for (const n of reach([out])) {
    id.set(n, id.size);
    const s = `${n.op}|${n.type}|${n.args.map((a) => id.get(a))}|${n.op === 'call' ? (n.k as Fn).key : JSON.stringify(n.k) ?? ''};`;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 + c, 0x9e3779b1) ^ (h2 >>> 13); }
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
export type { Global };
