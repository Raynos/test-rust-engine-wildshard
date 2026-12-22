// Writes a graph as WGSL. Each step is placed in the innermost branch or loop that needs it, so
// work behind an "if" is only done when the "if" is true.
import { baseOf, costOf, FREE, isConst, reach, ShaderError, sizeOf, typeOf, wgslType, whereOf, type Fn, type N } from './ir.ts';

export interface Names {
  /** 'p' in a surface, 'v' in a movement. */
  self: string;
  param(n: N): string; live(n: N): string; attr(n: N): string; tex(n: N): number; fn(fn: Fn): string; table(n: N): string;
}
interface Region { up?: Region; kind: 'top' | 'yes' | 'no' | 'loop'; owner?: Unit; depth: number; units: Unit[] }
/** A step, or several selects asking the same question, written as one "if". */
interface Unit { nodes: N[]; at?: Region; yes?: Region; no?: Region; body?: Region; left: number; order: number }

/** Work worth a real branch, in the units of COST. */
const BRANCH_AT = 16;

/** The shortest text that reads back as the same f32. */
export function num(x: number): string {
  let s = '';
  for (let p = 1; p <= 9; p++) { s = x.toPrecision(p); if (Math.fround(Number(s)) === Math.fround(x)) break; }
  s = String(Number(s));
  if (!/[.e]/.test(s)) s += '.0';
  return x < 0 ? `(${s})` : s;
}
const lit = (t: N['type'], v: number): string => { const b = baseOf(t); return b === 'f' ? num(v) : b === 'b' ? String(!!v) : b === 'u' ? `${v >>> 0}u` : v === -2147483648 ? 'i32(-2147483648)' : v < 0 ? `(${v}i)` : `${v}i`; };
const LANES = 'xyzw';
const BIN: Record<string, string> = { add: '+', sub: '-', mul: '*', div: '/', rem: '%', lt: '<', le: '<=', eq: '==', ne: '!=', and: '&&', or: '||', band: '&', bor: '|', bxor: '^', shl: '<<', shr: '>>' };
const CALL: Record<string, string> = { isqrt: 'inverseSqrt', atan2: 'atan2' };
/** Steps whose text names an argument twice. */
const TWICE: Record<string, number[]> = { sdiv: [1], mod: [0, 1], normalize: [0] };

export interface Written { lines: string[]; results: string[]; cost: number }

/** Writes the steps behind `outs` and returns the text naming each result. */
export function write(outs: readonly N[], names: Names, indent = '  ', fnCost: (fn: Fn) => number = () => 0): Written {
  const nodes = reach(outs), order = new Map(nodes.map((n, i) => [n, i]));
  const costs = (n: N): number => (n.op === 'call' ? 2 + fnCost(n.k) : costOf(n.op));
  const deps = loopDeps(nodes);
  // levels let selects on one condition join without ever forming a circle
  const level = new Map<N, number>();
  for (const n of nodes) level.set(n, Math.max(0, ...n.args.map((a) => level.get(a)!)) + (n.op === 'select' ? 1 : 0));
  const scalarIf = (n: N) => n.op === 'select' && sizeOf(n.args[0].type) === 1 && !isConst(n.args[0]);

  const place = (branchy: Set<N>, groups: Map<N, string>): { top: Region; of: Map<N, Unit> } => {
    const of = new Map<N, Unit>(), byKey = new Map<string, Unit>(), units: Unit[] = [];
    for (const n of nodes) {
      const key = branchy.has(n) ? groups.get(n) : undefined, old = key ? byKey.get(key) : undefined;
      if (old) { old.nodes.push(n); old.order = order.get(n)!; of.set(n, old); continue; }
      const u: Unit = { nodes: [n], left: 0, order: order.get(n)! };
      units.push(u); of.set(n, u); if (key) byKey.set(key, u);
    }
    for (const n of nodes) for (const a of n.args) of.get(a)!.left++;
    const top: Region = { kind: 'top', depth: 0, units: [] }, ready: Unit[] = [];
    const push = (u: Unit) => { let i = ready.length; while (i > 0 && ready[i - 1].order > u.order) i--; ready.splice(i, 0, u); };
    const meet = (a: Region | undefined, b: Region): Region => { if (!a) return b; while (a !== b) { if (a!.depth >= b.depth) a = a!.up; else b = b.up!; } return a!; };
    const lift = (n: N, r: Region): Region => { // out of every loop the step doesn't depend on
      const d = deps.get(n)!;
      let best = r;
      for (let q: Region | undefined = r; q; q = q.up) if (q.kind === 'loop') { if (d.has(q.owner!.nodes[0].k.l)) break; best = q.up!; }
      return best;
    };
    for (const o of outs) of.get(o)!.at = top;
    for (const u of new Set(outs.map((o) => of.get(o)!))) if (!u.left) push(u);
    while (ready.length) {
      const u = ready.pop()!;
      let r = u.at!;
      for (const n of u.nodes) r = lift(n, r);
      u.at = r; r.units.push(u);
      const n0 = u.nodes[0], child = (kind: Region['kind']): Region => ({ up: r, kind, owner: u, depth: r.depth + 1, units: [] });
      const use = (a: N, where: Region) => { const q = of.get(a)!; q.at = meet(q.at, where); if (--q.left === 0) push(q); };
      if (branchy.has(n0)) {
        u.yes = child('yes'); u.no = child('no');
        for (const n of u.nodes) { use(n.args[0], r); use(n.args[1], u.yes); use(n.args[2], u.no); }
      } else if (n0.op === 'loop') {
        u.body = child('loop');
        n0.args.forEach((a, i) => use(a, i < n0.k.s ? r : u.body!));
      } else for (const n of u.nodes) for (const a of n.args) use(a, r);
    }
    return { top, of };
  };

  // place once with every select alone, join the ones asking the same thing in the same place, then keep the branches that pay
  const selects = nodes.filter(scalarIf);
  let plan = place(new Set(selects), new Map());
  const groups = new Map(selects.map((n) => { const r = plan.of.get(n)!.at!; return [n, `${order.get(n.args[0])}/${level.get(n)}/${regionId(r)}`]; }));
  const inside = (r: Region): number => r.units.reduce((s, u) => s + u.nodes.reduce((q, n) => q + costs(n), 0) + (u.yes ? inside(u.yes) + inside(u.no!) : 0) + (u.body ? inside(u.body) * u.nodes[0].k.n : 0), 0);
  if (selects.length) {
    plan = place(new Set(selects), groups);
    const keep = new Set(selects.filter((n) => { const u = plan.of.get(n)!; return Math.max(inside(u.yes!), inside(u.no!)) > BRANCH_AT; }));
    if (keep.size < selects.length) plan = place(keep, groups);
  }
  const { top, of } = plan;

  // how often each step is named, and by whom
  const uses = new Map<N, number>(), user = new Map<N, Region>(), bind = new Set<N>();
  const use = (a: N, r: Region) => { uses.set(a, (uses.get(a) ?? 0) + 1); user.set(a, r); };
  for (const u of new Set(of.values())) for (const n of u.nodes) {
    if (u.yes) { use(n.args[0], u.at!); use(n.args[1], u.yes); use(n.args[2], u.no!); } else if (u.body) n.args.forEach((a, i) => use(a, i < n.k.s ? u.at! : u.body!));
    else for (const a of n.args) use(a, u.at!);
    for (const i of TWICE[n.op] ?? []) if (!isConst(n.args[i])) bind.add(n.op === 'sdiv' && n.args[i].op === 'splat' ? n.args[i].args[0] : n.args[i]);
  }
  for (const u of new Set(of.values())) if (u.yes && u.nodes.length > 1) bind.add(u.nodes[0].args[0]);
  for (const o of outs) use(o, top);

  // a swizzle is written out wherever it is read, so what it cuts from needs a name of its own
  for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if ((n.op === 'swz' || n.op === 'splat') && (uses.get(n) !== 1 || bind.has(n) || user.get(n) !== of.get(n)!.at)) bind.add(n.args[0]); }

  const text = new Map<N, string>(), lines: string[] = [];
  let serial = 0;
  const T = (n: N): string => { const s = text.get(n); if (s === undefined) throw new ShaderError('this value belongs to a loop and is read outside it', whereOf(n.loc)); return s; };
  const parts = (n: N): string => { // the text of a step from the text of its arguments
    const a = n.args, t = wgslType(n.type);
    const even = (x: N): number | undefined => (isConst(x) && x.k.length > 1 && (x.k as number[]).every((v) => v === x.k[0]) ? x.k[0] : undefined);
    const plain = (x: N) => (x.op === 'splat' ? T(x.args[0]) : even(x) !== undefined ? lit('float', even(x)!) : T(x)); // WGSL spreads a number over a vector itself
    const lone = (x: N) => x.op === 'splat' || even(x) !== undefined;
    switch (n.op) {
      case 'const': {
        const v = n.k as number[], b = typeOf(baseOf(n.type), 1);
        if (v.length === 1) return lit(b, v[0]);
        return v.every((x) => x === v[0]) ? `${t}(${lit(b, v[0])})` : `${t}(${v.map((x) => lit(b, x)).join(', ')})`;
      }
      case 'input': return `${names.self}.${n.k}`;
      case 'zone': return `z.${n.k}`;
      case 'param': return names.param(n);
      case 'live': return names.live(n);
      case 'attr': return names.attr(n);
      case 'arg': return `a${n.k.i}`;
      case 'acc': return `s${n.k.l}_${n.k.i}`;
      case 'idx': return `i${n.k.l}`;
      case 'out': { const l = a[0]; return `s${l.k.l}_${n.k.i}`; }
      case 'call': return `${names.fn(n.k)}(${a.map(T).join(', ')})`;
      case 'tex': return `ws_tex(m, ${a[3] ? `${names.tex(n)}u + u32(clamp(${T(a[3])}, 0.0, 15.0))` : names.tex(n)}, ${T(a[0])}, ${T(a[1])}, ${T(a[2])})`;
      case 'screen': return `ws_screen(p, ${T(a[0])})`;
      case 'lut': return `${names.table(n)}[clamp(${T(a[0])}, 0i, ${n.k.length - 1}i)]`;
      case 'swz': return `${T(a[0])}.${(n.k as number[]).map((i) => LANES[i]).join('')}`;
      case 'splat': case 'join': return `${t}(${a.map(T).join(', ')})`;
      case 'neg': return `(-${T(a[0])})`;
      case 'not': return `(!${T(a[0])})`;
      case 'bnot': return `(~${T(a[0])})`;
      case 'cast': return `${t}(${T(a[0])})`;
      case 'bits': return `bitcast<${t}>(${T(a[0])})`;
      case 'select': return `select(${T(a[2])}, ${T(a[1])}, ${T(a[0])})`;
      case 'sdiv': {
        if (a[1].op === 'splat') { const d = T(a[1].args[0]); return `(${a[0].op === 'splat' ? `${t}(${T(a[0].args[0])})` : T(a[0])} / select(${d}, 1e-6, abs(${d}) < 1e-6))`; }
        const d = T(a[1]); return `(${T(a[0])} / select(${d}, ${wgslType(a[1].type)}(1e-6), abs(${d}) < ${wgslType(a[1].type)}(1e-6)))`; }
      case 'mod': { const x = T(a[0]), q = T(a[1]), y = isConst(a[1]) && (a[1].k as number[]).every((v) => Math.abs(v) >= 1e-6) ? q : `select(${q}, ${t}(1e-6), abs(${q}) < ${t}(1e-6))`; return `(${x} - ${y} * floor(${x} / ${y}))`; }
      case 'normalize': { const v = T(a[0]); return `(${v} * inverseSqrt(max(dot(${v}, ${v}), 1e-12)))`; }
      case 'mix': return `mix(${T(a[0])}, ${T(a[1])}, ${plain(a[2])})`;
    }
    const op = BIN[n.op];
    if (op) {
      const vec = sizeOf(n.type) > 1 && 'add sub mul div'.includes(n.op) && baseOf(n.type) === 'f';
      const both = vec && lone(a[0]) && lone(a[1]);
      return `(${vec && !both ? plain(a[0]) : T(a[0])} ${op} ${vec ? plain(a[1]) : T(a[1])})`;
    }
    return `${CALL[n.op] ?? n.op}(${a.map(T).join(', ')})`;
  };
  const emit = (r: Region, pad: string): void => {
    for (let q = r.units.length - 1; q >= 0; q--) {
      const u = r.units[q], n = u.nodes[0];
      if (u.yes) {
        const vars = u.nodes.map(() => `v${serial++}`);
        u.nodes.forEach((m, i) => { text.set(m, vars[i]); lines.push(`${pad}var ${vars[i]}: ${wgslType(m.type)};`); });
        lines.push(`${pad}if ${T(n.args[0]).startsWith('(') ? T(n.args[0]) : `(${T(n.args[0])})`} {`);
        emit(u.yes, pad + '  '); u.nodes.forEach((m, i) => lines.push(`${pad}  ${vars[i]} = ${T(m.args[1])};`));
        lines.push(`${pad}} else {`);
        emit(u.no!, pad + '  '); u.nodes.forEach((m, i) => lines.push(`${pad}  ${vars[i]} = ${T(m.args[2])};`));
        lines.push(`${pad}}`);
        continue;
      }
      if (u.body) {
        const { l, n: count, s } = n.k as { l: number; n: number; s: number };
        for (let i = 0; i < s; i++) lines.push(`${pad}var s${l}_${i}: ${wgslType(n.args[i].type)} = ${T(n.args[i])};`);
        lines.push(`${pad}for (var i${l}: i32 = 0i; i${l} < ${count}i; i${l}++) {`);
        emit(u.body, pad + '  ');
        const next = Array.from({ length: s }, (_, i) => T(n.args[s + i]));
        if (s === 1) lines.push(`${pad}  s${l}_0 = ${next[0]};`);
        else { next.forEach((x, i) => lines.push(`${pad}  let n${l}_${i} = ${x};`)); next.forEach((_, i) => lines.push(`${pad}  s${l}_${i} = n${l}_${i};`)); }
        lines.push(`${pad}}`); text.set(n, '');
        continue;
      }
      const s = parts(n), once = uses.get(n) === 1 && user.get(n) === r && !bind.has(n);
      const atom = FREE.has(n.op) && n.op !== 'join' && n.op !== 'splat' && n.op !== 'bits' && s.length < 40;
      const small = n.op === 'splat' && s.length < 24;
      if (atom || small || (once && s.length < 180) || (n.op === 'const')) { text.set(n, s); continue; }
      const name = `v${serial++}`;
      lines.push(`${pad}let ${name} = ${s};`); text.set(n, name);
    }
  };
  emit(top, indent);
  return { lines, results: outs.map(T), cost: inside(top) };
}

const ids = new WeakMap<Region, number>(); let nextId = 1;
const regionId = (r: Region): number => { let i = ids.get(r); if (!i) ids.set(r, (i = nextId++)); return i; };

/** The loops whose changing state each step reads. */
export function loopDeps(nodes: readonly N[]): Map<N, ReadonlySet<number>> {
  const none: ReadonlySet<number> = new Set(), out = new Map<N, ReadonlySet<number>>();
  for (const n of nodes) {
    if (n.op === 'acc' || n.op === 'idx') { out.set(n, new Set([n.k.l])); continue; }
    let s: ReadonlySet<number> = none;
    for (const a of n.args) { const d = out.get(a)!; if (!d.size || d === s) continue; if (!s.size) s = d; else if ([...d].some((x) => !s.has(x))) s = new Set([...s, ...d]); }
    if (n.op === 'loop' && s.has(n.k.l)) { const t = new Set(s); t.delete(n.k.l); s = t; }
    out.set(n, s);
  }
  return out;
}
