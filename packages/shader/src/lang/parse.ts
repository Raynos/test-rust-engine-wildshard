// Reads WGSL functions and three.js-style GLSL into one small syntax tree.
import { ShaderError } from '../ir.ts';

export type Dialect = 'wgsl' | 'glsl';
export interface Tok { t: 'id' | 'num' | 'op' | 'dir' | 'end'; s: string; line: number; space: boolean }

/** A type name in our own words ('vec3', 'mat3', 'sampler2D', a struct's name), with an array length if it has one. */
export interface TypeRef { name: string; len?: Expr | 'open' }
export type Expr = { at: number } & (
  | { k: 'num'; v: number; b: 'f' | 'i' | 'u' | 'ai' | 'af' } | { k: 'bool'; v: boolean } | { k: 'id'; n: string }
  | { k: 'bin'; op: string; a: Expr; b: Expr } | { k: 'un'; op: string; a: Expr } | { k: 'call'; n: string; ty?: TypeRef; args: Expr[] }
  | { k: 'at'; a: Expr; i: Expr } | { k: 'dot'; a: Expr; m: string } | { k: 'if'; c: Expr; a: Expr; b: Expr } | { k: 'set'; op: string; l: Expr; r: Expr } | { k: 'inc'; l: Expr; by: number; post: boolean });
export type Stmt = { at: number } & (
  | { k: 'let'; n: string; ty?: TypeRef; v?: Expr; fixed: boolean } | { k: 'do'; e: Expr } | { k: 'if'; c: Expr; a: Stmt[]; b: Stmt[] }
  | { k: 'for'; init: Stmt[]; c?: Expr; step: Expr[]; body: Stmt[] } | { k: 'while'; c: Expr; body: Stmt[]; first: boolean } | { k: 'return'; v?: Expr }
  | { k: 'break' } | { k: 'continue' } | { k: 'discard' } | { k: 'block'; body: Stmt[] });
export interface FnDecl { name: string; params: { name: string; ty: TypeRef; dir: 'in' | 'out' | 'inout' }[]; ret: TypeRef; body: Stmt[]; at: number }
export interface Global { name: string; ty: TypeRef; kind: 'uniform' | 'varying' | 'attribute' | 'const' | 'var' | 'out'; v?: Expr; at: number }
export interface Unit { fns: FnDecl[]; globals: Global[]; structs: Map<string, { name: string; ty: TypeRef }[]> }

const OPS = ['<<=', '>>=', '...', '->', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '^^', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '++', '--', '##'];

export function lex(src: string, from = 1, directives = false): Tok[] {
  const out: Tok[] = [];
  let i = 0, line = from, fresh = true, space = false;
  const put = (t: Tok['t'], s: string) => { out.push({ t, s, line, space }); space = false; fresh = false; };
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && /^\\\r?\n/.test(src.slice(i, i + 3))) { i = src.indexOf('\n', i) + 1; line++; continue; }
    if (c === '\n') { line++; i++; fresh = true; space = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f') { i++; space = true; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; space = true; continue; }
    if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2), stop = e < 0 ? src.length : e + 2; for (; i < stop; i++) if (src[i] === '\n') line++; space = true; continue; }
    if (c === '#' && fresh && directives) {
      let e = i, text = '';
      for (; e < src.length && src[e] !== '\n'; e++) { if (src[e] === '\\' && src[e + 1] === '\n') { text += ' '; e++; continue; } text += src[e]; }
      put('dir', text.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, ' ').trim());
      for (let q = i; q < e; q++) if (src[q] === '\n') line++;
      i = e; continue;
    }
    let m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 128));
    if (m) { put('id', m[0]); i += m[0].length; continue; }
    m = /^(0[xX][0-9a-fA-F]+[uUiI]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?(?:[fFhHuUiI]|lf|LF)?)/.exec(src.slice(i, i + 64));
    if (m) { put('num', m[0]); i += m[0].length; continue; }
    const op = OPS.find((o) => src.startsWith(o, i)) ?? c;
    put('op', op); i += op.length;
  }
  return out;
}

// ---------------------------------------------------------------- the GLSL preprocessor
interface Macro { args?: string[]; body: Tok[] }
export function preprocess(src: string, defines: Record<string, string | number | boolean> = {}): { toks: Tok[]; missing: { line: number; name: string }[] } {
  const macros = new Map<string, Macro>(), missing: { line: number; name: string }[] = [];
  for (const [k, v] of Object.entries(defines)) if (v !== false) macros.set(k, { body: lex(v === true ? '' : String(v)) });
  const out: Tok[] = [];
  const stack: { on: boolean; done: boolean; outer: boolean }[] = [];
  const live = () => stack.every((s) => s.on);
  const expand = (toks: Tok[], hide: ReadonlySet<string>): Tok[] => {
    const res: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i], m = t.t === 'id' && !hide.has(t.s) ? macros.get(t.s) : undefined;
      if (!m) { res.push(t); continue; }
      const inner = new Set(hide).add(t.s), at = (q: Tok[]) => q.map((x) => ({ ...x, line: t.line }));
      if (!m.args) { res.push(...expand(at(m.body), inner)); continue; }
      if (toks[i + 1]?.s !== '(') { res.push(t); continue; }
      const args: Tok[][] = [[]];
      let depth = 0, j = i + 1;
      for (; j < toks.length; j++) {
        const s = toks[j].s;
        if (s === '(' && depth++ === 0) continue;
        if (s === ')' && --depth === 0) break;
        if (s === ',' && depth === 1) { args.push([]); continue; }
        args[args.length - 1].push(toks[j]);
      }
      const names = m.args, body = m.body.flatMap((x) => { const q = x.t === 'id' ? names.indexOf(x.s) : -1; return q < 0 ? [x] : expand(args[q] ?? [], hide); });
      for (let q = 1; q < body.length - 1; q++) if (body[q].s === '##') { body.splice(q - 1, 3, { ...body[q - 1], s: body[q - 1].s + body[q + 1].s }); q--; }
      res.push(...expand(at(body), inner));
      i = j;
    }
    return res;
  };
  const test = (text: string, line: number): boolean => {
    const plain = text.replace(/defined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (macros.has(a ?? b) ? '1' : '0'));
    const js = expand(lex(plain, line), new Set()).map((t) => (t.t === 'id' ? '0' : t.t === 'num' ? String(parseFloat(t.s)) : t.s)).join(' ');
    if (!/^[\d\s.()!&|<>=+\-*/%]*$/.test(js)) throw new ShaderError(`cannot work out "#if ${text}"`, `line ${line}`);
    return !!new Function(`return (${js || '0'})`)();
  };
  let run: Tok[] = [];
  const flush = () => { out.push(...expand(run, new Set())); run = []; };
  for (const t of lex(src, 1, true)) {
    if (t.t !== 'dir') { if (live()) run.push(t); continue; }
    const m = /^#\s*(\w+)\s*([\s\S]*)$/.exec(t.s);
    if (!m) continue;
    const [, word, rest] = m, top = stack[stack.length - 1];
    if (word === 'ifdef' || word === 'ifndef' || word === 'if') {
      const outer = live();
      if (outer) flush();
      const on = outer && (word === 'if' ? test(rest, t.line) : macros.has(rest.trim()) === (word === 'ifdef'));
      stack.push({ on, done: on, outer });
    } else if (word === 'elif') { const on = top.outer && !top.done && test(rest, t.line); if (top.on) flush(); top.on = on; top.done ||= on; }
    else if (word === 'else') { if (top.on && live()) flush(); top.on = top.outer && !top.done; top.done = true; }
    else if (word === 'endif') { if (live()) flush(); stack.pop(); }
    else if (!live()) continue;
    else if (word === 'define') {
      flush();
      const d = /^(\w+)(\(([^)]*)\))?\s*([\s\S]*)$/.exec(rest);
      if (d) macros.set(d[1], { args: d[2] ? d[3].split(',').map((x) => x.trim()).filter(Boolean) : undefined, body: lex(d[4], t.line) });
    } else if (word === 'undef') { flush(); macros.delete(rest.trim()); }
    else if (word === 'include') missing.push({ line: t.line, name: rest.trim() });
  }
  flush();
  return { toks: out, missing };
}

// ---------------------------------------------------------------- types
const TYPES: Record<Dialect, Record<string, string>> = { wgsl: {}, glsl: { void: 'void', float: 'float', int: 'int', uint: 'uint', bool: 'bool' } };
for (const n of [2, 3, 4]) {
  for (const [p, q] of [['', 'vec'], ['i', 'ivec'], ['u', 'uvec'], ['b', 'bvec']]) TYPES.glsl[`${p}vec${n}`] = `${q}${n}`;
  TYPES.glsl[`mat${n}`] = TYPES.glsl[`mat${n}x${n}`] = `mat${n}`;
  TYPES.wgsl[`vec${n}f`] = `vec${n}`; TYPES.wgsl[`vec${n}i`] = `ivec${n}`; TYPES.wgsl[`vec${n}u`] = `uvec${n}`; TYPES.wgsl[`mat${n}x${n}f`] = `mat${n}`;
}
Object.assign(TYPES.wgsl, { f32: 'float', i32: 'int', u32: 'uint', bool: 'bool' });
for (const s of ['sampler2D', 'sampler2DShadow', 'sampler2DArray', 'samplerCube', 'sampler3D', 'sampler2DArrayShadow', 'samplerCubeShadow', 'isampler2D', 'usampler2D']) TYPES.glsl[s] = s;
const QUALIFIERS = new Set(['highp', 'mediump', 'lowp', 'centroid', 'flat', 'smooth', 'invariant', 'precise', 'noperspective']);
const PREC: Record<string, number> = { '||': 1, '^^': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, '<<': 9, '>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11 };

/** Parses a source text (or tokens already preprocessed). `where` starts every error. `whole`: WGSL that the engine compiles as it is, which may have structs and 3 x 2 matrices too. */
export function parse(input: string | Tok[], dialect: Dialect, where = '', vertex = false, whole = false): Unit {
  const toks = typeof input === 'string' ? (dialect === 'glsl' ? preprocess(input).toks : lex(input)) : input;
  const unit: Unit = { fns: [], globals: [], structs: new Map() };
  const END: Tok = { t: 'end', s: 'the end', line: toks[toks.length - 1]?.line ?? 1, space: false };
  let p = 0;
  const G = dialect === 'glsl', types = whole ? { ...TYPES[dialect], mat3x2f: 'mat3x2' } : TYPES[dialect];
  const fail = (msg: string, line = peek().line): never => { throw new ShaderError(msg, `${where ? where + ', ' : ''}line ${line}`); };
  const peek = (o = 0): Tok => toks[p + o] ?? END;
  const is = (s: string): boolean => peek().s === s && peek().t !== 'end';
  const eat = (s: string): boolean => (is(s) ? (p++, true) : false);
  const need = (s: string): void => { if (!eat(s)) fail(`expected "${s}" but found "${peek().s}"`); };
  const ident = (): string => { const t = peek(); if (t.t !== 'id') fail(`expected a name but found "${t.s}"`); p++; return t.s; };
  const known = (s: string): string | undefined => types[s] ?? (unit.structs.has(s) ? s : undefined);
  const skipQ = () => { while (QUALIFIERS.has(peek().s)) p++; };

  function wgslTypeRef(): TypeRef {
    const n = ident();
    if (n === 'array') { need('<'); const inner = wgslTypeRef(); let len: Expr | 'open' = 'open'; if (eat(',')) len = expr(10); closeAngle(); return { name: inner.name, len }; }
    if (is('<')) {
      const m = /^vec([234])$/.exec(n), mm = /^mat([234])x\1$/.exec(n);
      if (!m && !mm) fail(`"${n}<…>" is not a type a shader function may use`);
      need('<'); const inner = wgslTypeRef().name; closeAngle();
      return { name: mm ? `mat${mm[1]}` : ({ float: '', int: 'i', uint: 'u', bool: 'b' } as Record<string, string>)[inner] + `vec${m![1]}` };
    }
    const t = known(n);
    if (!t) fail(`unknown type "${n}"`);
    return { name: t! };
  }
  function closeAngle() { const t = peek(); if (t.s === '>>') { toks[p] = { ...t, s: '>' }; return; } need('>'); }
  function glslTypeRef(): TypeRef {
    skipQ();
    const n = ident(), t = known(n);
    if (!t) fail(`unknown type "${n}"`);
    skipQ();
    return { name: t!, ...arrayLen() };
  }
  function arrayLen(): { len?: Expr | 'open' } { if (!eat('[')) return {}; if (eat(']')) return { len: 'open' }; const len = expr(); need(']'); return { len }; }

  // expressions
  function expr(min = 0): Expr {
    if (G && min === 0) {
      const l = expr(0.5), t = peek();
      if (/^(=|[-+*/%&|^]=|<<=|>>=)$/.test(t.s) && t.t === 'op') { p++; return { k: 'set', op: t.s.slice(0, -1), l, r: expr(0), at: t.line }; }
      return l;
    }
    let a = unary();
    for (;;) {
      const t = peek(), q = t.t === 'op' ? PREC[t.s] : undefined;
      if (q !== undefined && q > min) { p++; a = { k: 'bin', op: t.s, a, b: expr(q), at: t.line }; continue; }
      if (G && t.s === '?' && min <= 0.5) { p++; const x = expr(0); need(':'); a = { k: 'if', c: a, a: x, b: expr(0.5), at: t.line }; continue; }
      return a;
    }
  }
  function unary(): Expr {
    const t = peek();
    if (t.t === 'op') {
      if (G && (t.s === '++' || t.s === '--')) { p++; return { k: 'inc', l: unary(), by: t.s === '++' ? 1 : -1, post: false, at: t.line }; }
      if (t.s === '-' || t.s === '!' || t.s === '~') { p++; return { k: 'un', op: t.s, a: unary(), at: t.line }; }
      if (t.s === '--') { p++; const a = unary(); return { k: 'un', op: '-', a: { k: 'un', op: '-', a, at: t.line }, at: t.line }; }
      if (t.s === '+' && G) { p++; return unary(); }
      if (t.s === '&' || t.s === '*') fail('pointers are not allowed in a shader function');
    }
    return postfix(primary());
  }
  function postfix(e: Expr): Expr {
    for (;;) {
      const t = peek();
      if (eat('.')) { const m = ident(); if (G && m === 'length' && is('(')) { p += 2; e = { k: 'call', n: 'array.length', args: [e], at: t.line }; } else e = { k: 'dot', a: e, m, at: t.line }; }
      else if (eat('[')) { const i = expr(); need(']'); e = { k: 'at', a: e, i, at: t.line }; }
      else if (G && (t.s === '++' || t.s === '--')) { p++; e = { k: 'inc', l: e, by: t.s === '++' ? 1 : -1, post: true, at: t.line }; }
      else return e;
    }
  }
  function args(): Expr[] { need('('); const list: Expr[] = []; if (eat(')')) return list; if (G && is('void') && peek(1).s === ')') { p += 2; return list; } do { if (is(')')) break; list.push(expr()); } while (eat(',')); need(')'); return list; }
  function primary(): Expr {
    const t = peek(), at = t.line;
    if (t.t === 'num') {
      p++;
      const s = t.s.toLowerCase(), hex = s.startsWith('0x');
      const u = s.endsWith('u'), float = !hex && (/[.e]/.test(s) || /[fh]$/.test(s)), v = hex ? parseInt(s, 16) : parseFloat(s);
      return { k: 'num', v, b: u ? 'u' : G ? (float ? 'f' : 'i') : /[fh]$/.test(s) && !hex ? 'f' : float ? 'af' : s.endsWith('i') ? 'i' : 'ai', at };
    }
    if (eat('(')) { const e = expr(); need(')'); return e; }
    if (t.t !== 'id') fail(`expected a value but found "${t.s}"`);
    if (t.s === 'true' || t.s === 'false') { p++; return { k: 'bool', v: t.s === 'true', at }; }
    // a constructor
    if (G ? known(t.s) && (peek(1).s === '(' || peek(1).s === '[') : (known(t.s) && peek(1).s === '(') || (/^(vec[234]|mat[234]x[234]|array)$/.test(t.s))) {
      if (!G && peek(1).s === '(') { p++; const a = args(); return { k: 'call', n: known(t.s) ?? t.s, ty: { name: known(t.s) ?? t.s, ...(t.s === 'array' ? { len: 'open' as const } : {}) }, args: a, at }; }
      const ty = G ? glslTypeRef() : wgslTypeRef();
      return { k: 'call', n: ty.name, ty, args: args(), at };
    }
    p++;
    if (!G && t.s === 'bitcast') { need('<'); const ty = wgslTypeRef(); closeAngle(); return { k: 'call', n: 'bitcast', ty, args: args(), at }; }
    if (is('(')) return { k: 'call', n: t.s, args: args(), at };
    return { k: 'id', n: t.s, at };
  }

  // statements
  function block(): Stmt[] { need('{'); const b: Stmt[] = []; while (!eat('}')) { if (peek().t === 'end') fail('a "}" is missing'); b.push(...stmt()); } return b; }
  const arm = (): Stmt[] => (is('{') ? block() : stmt());
  function glslDecl(fixed: boolean): Stmt[] {
    const at = peek().line, base = glslTypeRef(), list: Stmt[] = [];
    do { const n = ident(), own = arrayLen(); list.push({ k: 'let', n, ty: { ...base, ...own }, v: eat('=') ? expr() : undefined, fixed, at }); } while (eat(','));
    return list;
  }
  function wgslAssign(): Stmt {
    const at = peek().line, l = postfix(primary()), t = peek();
    if (eat('++')) return { k: 'do', e: { k: 'inc', l, by: 1, post: true, at }, at };
    if (eat('--')) return { k: 'do', e: { k: 'inc', l, by: -1, post: true, at }, at };
    if (/^(=|[-+*/%&|^]=|<<=|>>=)$/.test(t.s)) { p++; return { k: 'do', e: { k: 'set', op: t.s.slice(0, -1), l, r: expr(), at }, at }; }
    if (l.k === 'call') fail(`calling "${l.n}" and dropping its result does nothing: a shader function has no side effects`, at);
    return fail(`expected "=" but found "${t.s}"`);
  }
  function stmt(): Stmt[] {
    const t = peek(), at = t.line;
    if (is('{')) return [{ k: 'block', body: block(), at }];
    if (eat(';')) return [];
    switch (t.s) {
      case 'return': { p++; const v = is(';') ? undefined : expr(); need(';'); return [{ k: 'return', v, at }]; }
      case 'break': case 'continue': p++; need(';'); return [{ k: t.s, at }];
      case 'discard': if (!G) fail('"discard" is not allowed: return coverage 0 as alpha instead'); p++; need(';'); return [{ k: 'discard', at }];
      case 'if': {
        p++; if (G) need('(');
        const c = expr(); if (G) need(')');
        const a = arm(); return [{ k: 'if', c, a, b: eat('else') ? arm() : [], at }];
      }
      case 'for': {
        p++; need('(');
        const init = is(';') ? (p++, []) : simple(); if (toks[p - 1].s !== ';') need(';');
        const c = is(';') ? undefined : expr(); need(';');
        const step: Expr[] = [];
        while (!is(')')) { if (G) step.push(expr()); else { const s = wgslAssign(); if (s.k === 'do') step.push(s.e); } if (!eat(',')) break; }
        need(')'); return [{ k: 'for', init, c, step, body: arm(), at }];
      }
      case 'while': { if (!G) fail('"while" is not allowed: use a "for" with a constant count of 16 or fewer'); p++; need('('); const c = expr(); need(')'); return [{ k: 'while', c, body: arm(), first: false, at }]; }
      case 'do': if (G) { p++; const body = arm(); need('while'); need('('); const c = expr(); need(')'); need(';'); return [{ k: 'while', c, body, first: true, at }]; } break;
      case 'loop': case 'switch': if (!G) fail(`"${t.s}" is not allowed: use "if" and a "for" with a constant count of 16 or fewer`); fail('"switch" is not supported: write it as "if"');
    }
    const s = simple(); need(';'); return s;
  }
  function simple(): Stmt[] {
    const t = peek(), at = t.line;
    if (!G) {
      if (t.s === 'let' || t.s === 'var' || t.s === 'const') {
        p++;
        if (is('<')) fail(`"var<…>" is not allowed: a shader function keeps no state`);
        const n = ident(), ty = eat(':') ? wgslTypeRef() : undefined, v = eat('=') ? expr() : undefined;
        if (!v && t.s !== 'var') fail(`"${n}" needs a value`);
        return [{ k: 'let', n, ty, v, fixed: t.s !== 'var', at }];
      }
      return [wgslAssign()];
    }
    if (eat('const')) return glslDecl(true);
    if (QUALIFIERS.has(t.s) || (known(t.s) && peek(1).t === 'id')) return glslDecl(false);
    const list: Stmt[] = [];
    do list.push({ k: 'do', e: expr(), at }); while (eat(','));
    return list;
  }

  // the outside
  while (p < toks.length) {
    const t = peek(), at = t.line;
    if (eat(';')) continue;
    if (!G) {
      if (t.s === '@') fail('attributes such as @group and @builtin are not allowed: a shader function is given everything it reads');
      if (t.s === 'fn') {
        p++; const name = ident(), params: FnDecl['params'] = []; need('(');
        while (!eat(')')) { if (is('@')) fail('attributes are not allowed on a parameter'); const n = ident(); need(':'); params.push({ name: n, ty: wgslTypeRef(), dir: 'in' }); if (!eat(',') && !is(')')) need(')'); }
        if (!eat('->')) fail(`"${name}" must return a value`);
        unit.fns.push({ name, params, ret: wgslTypeRef(), body: block(), at }); continue;
      }
      if (whole && t.s === 'struct') {
        p++; const name = ident(), fields: { name: string; ty: TypeRef }[] = []; need('{');
        while (!eat('}')) { const n = ident(); need(':'); fields.push({ name: n, ty: wgslTypeRef() }); if (!eat(',') && !is('}')) need('}'); }
        unit.structs.set(name, fields); continue;
      }
      if (t.s === 'const') { p++; const name = ident(), ty = eat(':') ? wgslTypeRef() : { name: '' }; need('='); unit.globals.push({ name, ty, kind: 'const', v: expr(), at }); need(';'); continue; }
      fail(t.s === 'var' ? 'module variables are not allowed: a shader function reads only what it is given' : `"${t.s}" is not allowed outside a function: only "fn" and "const" are`);
    }
    if (t.s === 'precision') { while (!eat(';')) p++; continue; }
    if (t.s === 'layout') { p++; while (!eat(')')) p++; continue; }
    if (t.s === 'struct') {
      p++; const name = ident(), fields: { name: string; ty: TypeRef }[] = []; need('{');
      while (!eat('}')) { const base = glslTypeRef(); do { const n = ident(); fields.push({ name: n, ty: { ...base, ...arrayLen() } }); } while (eat(',')); need(';'); }
      unit.structs.set(name, fields); need(';'); continue;
    }
    let kind: Global['kind'] = 'var';
    skipQ();
    const q = peek().s;
    if (q === 'uniform' || q === 'varying' || q === 'attribute' || q === 'const') { kind = q; p++; } else if (q === 'in') { kind = vertex ? 'attribute' : 'varying'; p++; } else if (q === 'out') { kind = 'out'; p++; }
    skipQ();
    if (is(';')) continue;
    const base = glslTypeRef(), name = ident();
    if (kind === 'var' && eat('(')) {
      const params: FnDecl['params'] = [];
      if (is('void') && peek(1).s === ')') p++;
      while (!eat(')')) {
        let dir: 'in' | 'out' | 'inout' = 'in';
        for (;;) { const s = peek().s; if (s === 'const' || QUALIFIERS.has(s)) p++; else if (s === 'in' || s === 'out' || s === 'inout') { dir = s; p++; } else break; }
        const ty = glslTypeRef(), n = peek().t === 'id' ? ident() : `_${params.length}`;
        params.push({ name: n, ty: { ...ty, ...arrayLen() }, dir }); if (!eat(',') && !is(')')) need(')');
      }
      if (eat(';')) continue; // a prototype
      unit.fns.push({ name, params, ret: base, body: block(), at }); continue;
    }
    let n = name;
    for (;;) { const own = arrayLen(); unit.globals.push({ name: n, ty: { ...base, ...own }, kind, v: eat('=') ? expr() : undefined, at }); if (!eat(',')) break; n = ident(); }
    need(';');
  }
  return unit;
}
