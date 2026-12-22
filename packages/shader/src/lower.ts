// Brings an author's nodes into one builder: folds, shares, works out how fast each value
// changes from pixel to pixel (shader functions can't ask the hardware), and decides which
// functions stay functions.
import { ENGINE, SKY } from './fn.ts';
import { baseOf, Build, isAll, reach, ShaderError, sizeOf, typeOf, whereOf, type Fn, type N, type Type } from './ir.ts';

export type Axis = 'ddx' | 'ddy';

export interface LowerOptions {
  inline: (fn: Fn) => boolean;
  notes?: Set<string>;
  /** Swaps fract(sin(x) * 43758.5) for the engine's hash, which is the same everywhere. */
  steady?: boolean;
  /** Movement knows the eye's place outright; a surface finds it from view and dist. */
  stage?: 'move';
  /** Replaces reads of the picture behind the surface with the sky in that direction. */
  sky?: 'refract' | 'mirror';
}

export class Lower {
  B: Build;
  o: LowerOptions;
  #memo = new Map<N, N>();
  #loops = new Map<number, number>();
  #args: N[] | undefined;
  #slope: Record<Axis, Slope> | undefined;
  constructor(B: Build, o: LowerOptions, args?: N[]) { this.B = B; this.o = o; this.#args = args; }

  run(outs: readonly N[]): N[] {
    for (const n of reach(outs)) if (!this.#memo.has(n)) { this.B.loc = n.loc; this.#memo.set(n, this.#one(n, n.args.map((a) => this.#memo.get(a)!))); }
    return outs.map((n) => this.#memo.get(n)!);
  }
  slope(axis: Axis): Slope { this.#slope ??= { ddx: new Slope(this.B, 'ddx'), ddy: new Slope(this.B, 'ddy') }; return this.#slope[axis]; }
  /** Slopes are shared with everything inlined into the same function. */
  set slopes(s: Record<Axis, Slope>) { this.#slope = s; }
  get slopes(): Record<Axis, Slope> { this.slope('ddx'); return this.#slope!; }
  #loop(l: number): number { let id = this.#loops.get(l); if (!id) this.#loops.set(l, (id = ++this.B.loops)); return id; }

  #one(n: N, a: N[]): N {
    const B = this.B;
    switch (n.op) {
      case 'arg': return this.#args ? this.#args[n.k.i] : B.node('arg', n.type, [], n.k);
      case 'input': return n.k === 'eye' && this.o.stage !== 'move' ? eye(B) : B.node('input', n.type, [], n.k);
      case 'acc': return B.node('acc', n.type, [], { l: this.#loop(n.k.l), i: n.k.i });
      case 'idx': return B.node('idx', n.type, [], { l: this.#loop(n.k.l) });
      case 'loop': return B.node('loop', n.type, a, { ...n.k, l: this.#loop(n.k.l) });
      case 'ddx': case 'ddy': return this.slope(n.op).of(a[0]);
      case 'tex': {
        const { how, ...k } = n.k as { name: string; how?: string; w?: number; h?: number; layer?: boolean };
        if (!how) return B.node('tex', n.type, a, k);
        if (how === 'grad') return B.node('tex', n.type, a, k);
        const layer = k.layer ? [a[a.length - 1]] : [];
        if (how === 'level') { // a chosen level is a chosen pixel size
          const s = B.mk('exp', 'float', [B.mk('mul', 'float', [a[1], B.f(Math.LN2)])]), z = B.f(0);
          return B.node('tex', n.type, [a[0], B.mk('join', 'vec2', [B.mk('mul', 'float', [s, B.f(1 / (k.w ?? 1024))]), z]), B.mk('join', 'vec2', [z, B.mk('mul', 'float', [s, B.f(1 / (k.h ?? 1024))])]), ...layer], k);
        }
        return B.node('tex', n.type, [a[0], this.slope('ddx').of(a[0]), this.slope('ddy').of(a[0]), ...layer], k);
      }
      case 'screen': {
        if (!this.o.sky) return B.node('screen', n.type, a);
        const V = (op: string, ...q: N[]) => v3(B, op, ...q), times = (v: N, k: N) => V('mul', v, B.splat(k, 'vec3'));
        const look = V('neg', B.node('input', 'vec3', [], 'view')), n0 = B.node('input', 'vec3', [], 'nrm'), z = (k: string) => B.pick(B.node('zone', 'vec4', [], k), [0, 1, 2]);
        const ahead = this.o.sky === 'refract' ? look : V('sub', look, times(n0, f1(B, 'mul', B.f(2), B.mk('dot', 'float', [n0, look]))));
        // there is no camera here, so an upright one with a 60 degree view stands in
        const right = V('normalize', V('cross', look, B.const('vec3', [0, 1, 0]))), up = V('cross', right, look), h = B.f(2 * Math.tan(Math.PI / 6));
        const dir = V('normalize', V('add', ahead, times(V('add', times(right, B.pick(a[0], [0])), times(up, B.pick(a[0], [1]))), h)));
        return this.#into(SKY(), [z('sky_zenith'), z('sky_horizon'), z('sky_ground'), dir]);
      }
      case 'call': {
        const fn = n.k as Fn;
        if (!fn.engine && (this.o.inline(fn) || a.every((x) => x.op === 'const'))) return this.#into(fn, a);
        if (fn.engine && a.every((x) => x.op === 'const')) return this.#into(fn, a);
        return B.node('call', n.type, a, fn);
      }
    }
    if (n.op === 'fract' && this.o.notes) { const h = this.#sineHash(a[0]); if (h) return h; }
    return B.mk(n.op, n.type, a, n.k);
  }
  /** Sine's last digits differ from one graphics chip to the next, so random numbers made from them do too. */
  #sineHash(n: N): N | undefined {
    const B = this.B, size = sizeOf(n.type), lane = (x: N, i: number): N => (sizeOf(x.type) === 1 ? x : B.pick(x, [i])), found: [N, number][] = [];
    for (let i = 0; i < size; i++) {
      const m = lane(n, i), src = m.op === 'swz' ? lane2(B, m) : m; if (src.op !== 'mul') return;
      const k = src.args.find((x) => x.op === 'const'), s = src.args.find((x) => x.op === 'sin'); if (!k || !s || Math.abs(k.k[0]) < 500) return;
      found.push([s.args[0], k.k[0]]);
    }
    if (!this.o.steady) { this.o.notes!.add(`fract(sin(x) * ${found[0][1].toFixed(1)}) gives other numbers on other graphics chips, and in the bake. Use hash() instead.`); return; }
    this.o.notes!.add('Random numbers made from a sine now come from the engine\'s hash: the scatter is as random as before but not the same one.');
    const list = found.map(([x, k]) => { // hash the place itself where it can be seen, since the engine keeps whole numbers exact
      const e = ENGINE(), call = (f: string, q: N) => B.node('call', 'float', [q], e.get(f));
      if (x.op === 'dot') { const c = x.args.find((q) => q.op === 'const'), q = x.args.find((y) => y !== c); if (c && q) { const salt = B.f(((c.k[0] * 7.31 + k * 0.01) % 61) | 0); return sizeOf(q.type) === 2 ? call('ws_hash3', B.mk('join', 'vec3', [q, salt])) : sizeOf(q.type) === 3 ? call('ws_hash3', B.mk('add', 'vec3', [q, B.splat(salt, 'vec3')])) : call('ws_hash2', B.mk('join', 'vec2', [x, salt])); } }
      return call('ws_hash2', B.mk('join', 'vec2', [x, B.f((k * 0.01 % 61) | 0)]));
    });
    return size === 1 ? list[0] : B.mk('join', n.type, list);
  }
  #into(fn: Fn, args: N[]): N { const sub = new Lower(this.B, this.o, args); sub.slopes = this.slopes; return sub.run([fn.body])[0]; }
}

/** One lane of a vector sum or product, taken inside it. */
const lane2 = (B: Build, m: N): N => { const v = m.args[0], i = (m.k as number[])[0]; return ['mul', 'sin'].includes(v.op) ? B.mk(v.op, 'float', v.args.map((x) => { const y = sizeOf(x.type) === 1 ? x : B.pick(x, [i]); return y.op === 'swz' && y.args[0].op === 'sin' ? lane2(B, y) : y; })) : m; };
const v3 = (B: Build, op: string, ...a: N[]): N => B.mk(op, 'vec3', a);
const f1 = (B: Build, op: string, ...a: N[]): N => B.mk(op, 'float', a);
export function eye(B: Build): N {
  const input = (k: string, t: Type) => B.node('input', t, [], k);
  return v3(B, 'add', input('pos', 'vec3'), v3(B, 'mul', input('view', 'vec3'), B.splat(input('dist', 'float'), 'vec3')));
}
/** The change of a value from one pixel to the next. */
export class Slope {
  B: Build;
  axis: Axis;
  #d = new Map<N, N>();
  #next = new Map<N, N>();
  #loops = new Map<number, number>();
  #moving = new Set<N>();
  #still = new Set<N>();
  #movingLoops = new Set<number>();
  #pos: N | undefined;
  constructor(B: Build, axis: Axis) { this.B = B; this.axis = axis; }
  get pos(): N { return (this.#pos ??= this.B.node('input', 'vec3', [], `${this.axis}_pos`)); }
  #input(n: N): N | undefined {
    const B = this.B;
    if (n.op === 'attr' && n.k.like === 'position') return n.type === 'vec3' ? this.pos : B.pick(this.pos, [0, 1, 2].slice(0, sizeOf(n.type)));
    if (n.op !== 'input') return;
    switch (n.k) {
      case 'pos': return this.pos;
      case 'uv': return B.node('input', 'vec2', [], `${this.axis}_uv`);
      case 'px': return B.const('vec2', this.axis === 'ddx' ? [1, 0] : [0, 1]);
      case 'dist': case 'air': return f1(B, 'neg', B.mk('dot', 'float', [B.node('input', 'vec3', [], 'view'), this.pos]));
      case 'view': { // the eye stays put while the point moves
        const V = n, d = B.node('input', 'float', [], 'dist');
        return v3(B, 'sdiv', v3(B, 'sub', v3(B, 'mul', V, B.splat(B.mk('dot', 'float', [V, this.pos]), 'vec3')), this.pos), B.splat(d, 'vec3'));
      }
    }
  }
  /** Whether a value changes across the picture at all. */
  #varies(n: N): boolean {
    if (this.#moving.has(n)) return true;
    if (this.#still.has(n)) return false;
    const list = reach([n]), loops = this.#movingLoops;
    for (const m of list) if (m.op === 'loop' && reach([m]).some((q) => this.#input(q))) loops.add(m.k.l);
    for (const m of list) {
      if (this.#moving.has(m) || this.#still.has(m)) continue;
      const yes = !!this.#input(m) || ((m.op === 'acc' || m.op === 'idx' || m.op === 'loop') && loops.has(m.k.l)) || m.args.some((q) => this.#moving.has(q));
      (yes ? this.#moving : this.#still).add(m);
    }
    return this.#moving.has(n);
  }
  of(n: N): N {
    if (n.type !== 'float' && baseOf(n.type) !== 'f') return this.B.fill(n.type, 0);
    for (const m of reach([n])) if (!this.#d.has(m)) this.#d.set(m, this.#one(m));
    return this.#d.get(n)!;
  }
  /** The same value one pixel over: what the hardware would have compared with. */
  #shift(n: N): N {
    for (const m of reach([n])) {
      if (this.#next.has(m)) continue;
      const B = this.B, step = this.#input(m);
      let r = m;
      if (step) r = B.mk('add', m.type, [m, step]);
      else if (this.#varies(m)) {
        const a = m.args.map((q) => this.#next.get(q)!);
        const id = (l: number) => { let x = this.#loops.get(l); if (!x) this.#loops.set(l, (x = ++B.loops)); return x; };
        if (m.op === 'tex') r = B.node('tex', m.type, [a[0], m.args[1], m.args[2], ...a.slice(3)], m.k);
        else if (m.op === 'acc' || m.op === 'idx' || m.op === 'loop') r = B.node(m.op, m.type, a, { ...m.k, l: id(m.k.l) });
        else r = B.mk(m.op, m.type, a, m.k);
      }
      this.#next.set(m, r);
    }
    return this.#next.get(n)!;
  }
  #one(n: N): N {
    const B = this.B, t = n.type, zero = baseOf(t) === 'f' && t !== 'tuple' ? B.fill(t, 0) : n;
    if (t === 'tuple' || baseOf(t) !== 'f') return n;
    const own = this.#input(n);
    if (own) return own;
    if (!this.#varies(n)) return zero;
    const a = n.args, d = a.map((q) => (baseOf(q.type) === 'f' && q.type !== 'tuple' ? this.#d.get(q) ?? zero : zero));
    const m = (op: string, ...x: N[]) => B.mk(op, t, x), no = (q: N) => isAll(q, 0), when = (op: string, x: N, y: N) => B.mk(op, typeOf('b', sizeOf(x.type)), [x, y]);
    const far = () => m('sub', this.#shift(n), n);
    switch (n.op) {
      case 'add': case 'sub': return m(n.op, d[0], d[1]);
      case 'neg': return m('neg', d[0]);
      case 'mul': return m('add', m('mul', d[0], a[1]), m('mul', a[0], d[1]));
      case 'div': case 'sdiv': if (no(d[1])) return m(n.op, d[0], a[1]); return m('sdiv', m('sub', d[0], m('mul', n, d[1])), a[1]);
      case 'mix': return m('add', m('mix', d[0], d[1], a[2]), m('mul', m('sub', a[1], a[0]), d[2]));
      case 'swz': return B.mk('swz', t, [d[0]], n.k);
      case 'splat': return B.splat(d[0], t);
      case 'join': return B.mk('join', t, d);
      case 'select': return m('select', a[0], d[1], d[2]);
      case 'sin': return m('mul', m('cos', a[0]), d[0]);
      case 'cos': return m('neg', m('mul', m('sin', a[0]), d[0]));
      case 'exp': return m('mul', n, d[0]);
      case 'fract': return d[0];
      case 'mod': return no(d[1]) ? d[0] : far();
      case 'floor': case 'ceil': case 'round': case 'trunc': case 'step': case 'sign': case 'lut': return zero;
      case 'abs': return m('mul', m('sign', a[0]), d[0]);
      case 'min': return m('select', when('lt', a[0], a[1]), d[0], d[1]);
      case 'max': return m('select', when('lt', a[0], a[1]), d[1], d[0]);
      case 'saturate': return m('select', when('eq', a[0], n), d[0], zero);
      case 'clamp': return m('select', when('eq', a[0], n), d[0], zero);
      case 'sqrt': return m('sdiv', d[0], m('mul', n, B.fill(t, 2)));
      case 'dot': { const p = (x: N, y: N) => B.mk('dot', 'float', [x, y]); return m('add', p(d[0], a[1]), p(a[0], d[1])); }
      case 'cross': return m('add', m('cross', d[0], a[1]), m('cross', a[0], d[1]));
      case 'length': return m('sdiv', B.mk('dot', 'float', [a[0], d[0]]), n);
      case 'atan2': return m('sdiv', m('sub', m('mul', d[0], a[1]), m('mul', a[0], d[1])), m('add', m('mul', a[0], a[0]), m('mul', a[1], a[1]))); // no jump at the seam
    }
    return far();
  }
}
