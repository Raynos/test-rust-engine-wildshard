// Ports three.js GLSL: whole programs, onBeforeCompile patches and single functions. The code is run on
// symbols, so what comes out is an ordinary shader graph. Whatever can't be carried over is listed with its line.
import { eyePosition, frontFacing, Node, normalWorld, origin, param, pixelPosition, pointColor, positionWorld, shader, sunVisibility, texture, uv, type Shader, type ShaderOptions, type WgslFn } from '../graph.ts';
import { write } from '../emit.ts';
import { baseOf, Build, isConst, reach, ShaderError, sizeOf, typeOf, wgslType, type Fn, type N, type Type } from '../ir.ts';
import { Exec, isN, type Host, type Val } from '../lang/exec.ts';
import { parse, preprocess, type FnDecl, type Global, type Unit } from '../lang/parse.ts';
import { chunk } from './chunks.ts';

type Known = Node<any> | number | boolean | readonly number[];
export interface GlslOptions extends Pick<ShaderOptions, 'fog' | 'side' | 'alpha' | 'cutoff' | 'maxOffset' | 'ground'> {
  defines?: Record<string, string | number | boolean>;
  /** What a uniform is here: a node such as `time`, or a constant (matrices: 16 or 9 numbers, column first). The rest become params. */
  uniforms?: Record<string, Known>;
  /** Point data with a new home, such as `aRoot: origin`. The rest become extras. */
  attributes?: Record<string, Known>;
  /** Functions with a better answer here, such as `getShadow: () => sunVisibility`. They get the same arguments. */
  replace?: Record<string, (...args: Node<any>[]) => Node<any> | number>;
  /** Drawn on a sky dome: the direction you look stands in for the position. */
  sky?: boolean;
  /** 'finished' (the default for whole programs) or 'base', a colour the engine lights. */
  result?: 'finished' | 'base';
}
export interface Todo { stage: 'vertex' | 'fragment' | 'shader'; line: number; what: string }
export interface Ported {
  shader?: Shader;
  /** What a person must finish. With any of these, `shader` is missing or incomplete. */
  todo: Todo[];
  /** What works a little differently now. */
  changes: string[];
  /** Params that start at 0 because GLSL doesn't say what the game puts in them. */
  fill: string[];
}

/** Which of three's matrices a value is: how many times it adds the copy's place and takes away the eye's. */
interface Mat { o: number; e: number; proj: boolean; rot: boolean }
const MATS: Record<string, Mat> = {
  modelMatrix: { o: 1, e: 0, proj: false, rot: false }, instanceMatrix: { o: 0, e: 0, proj: false, rot: false }, viewMatrix: { o: 0, e: 1, proj: false, rot: false },
  modelViewMatrix: { o: 1, e: 1, proj: false, rot: false }, projectionMatrix: { o: 0, e: 0, proj: true, rot: false }, normalMatrix: { o: 0, e: 0, proj: false, rot: true },
};
const TURNED = 'It works in the model\'s own axes. Here those are the zone\'s axes from the copy\'s origin, so copies may be moved but not turned or scaled.';
const DEPTH = 'Depth along the camera\'s view is now the distance from the eye.';
const CARDS = 'Its cards face the eye\'s place, not the picture plane.';
const FOG = 'Its own fog is gone: the engine fogs every surface.';

class Port {
  B = new Build();
  todo: Todo[] = [];
  changes = new Set<string>();
  fill: string[] = [];
  o: GlslOptions;
  P: N; NRM: N; EYE: N; O: N; COL: N; LOCAL: N;
  #params = new Map<string, Val>();
  homes = new Map<string, N>();
  /** Only the copy's own matrix is used, not the model's. */
  lone = false;
  constructor(o: GlslOptions) {
    this.o = o;
    [this.P, this.NRM, this.EYE, this.O, this.COL] = [positionWorld, normalWorld, eyePosition, origin, pointColor].map((n) => this.bring(n));
    this.LOCAL = o.sky ? this.NRM : this.B.mk('sub', 'vec3', [this.P, this.O]);
  }
  add(stage: Todo['stage'], line: number, what: string): void { if (!this.todo.some((t) => t.stage === stage && t.line === line && t.what === what)) this.todo.push({ stage, line, what }); }
  /** An author's node, moved into this builder. */
  bring(v: Known): N {
    const B = this.B;
    if (typeof v === 'number') return B.f(v);
    if (typeof v === 'boolean') return B.bool(v);
    if (!(v instanceof Node)) return B.const(typeOf('f', v.length), v);
    const done = new Map<N, N>(), LOOPS = 1e6;
    const at = (n: N): N => (n.key !== undefined ? n : done.get(n)!);
    for (const n of reach([v.n])) if (n.key === undefined) done.set(n, B.mk(n.op, n.type, n.args.map(at), ['acc', 'idx', 'loop', 'out'].includes(n.op) ? { ...n.k, l: n.k.l + LOOPS } : n.k));
    return at(v.n);
  }
  /** A value only a person can supply. It is reported only if the picture depends on it. */
  hole(type: Type, stage: Todo['stage'], line: number, what: string): N { return this.B.node('hole', type, [], { stage, line, what }); }
  /** Cut to size, or filled up as GL fills short point data: 0, 0, 0, 1. */
  fit(n: N, type: Type): N { const B = this.B, have = sizeOf(n.type), size = sizeOf(type); return have === size ? n : have > size ? B.pick(n, [0, 1, 2, 3].slice(0, size)) : B.mk('join', type, [n, ...[0, 0, 0, 1].slice(have, size).map((v) => B.f(v))]); }

  // ---------------------------------------------------------- names
  uniform(g: Global, stage: Todo['stage'], line: number): Val {
    const old = this.#params.get(g.name); if (old) return old;
    const v = this.#uniform(g, stage, line); this.#params.set(g.name, v); return v;
  }
  #uniform(g: Global, stage: Todo['stage'], line: number): Val {
    const B = this.B, { name, ty } = g, given = this.o.uniforms?.[name], mat = /^mat([34])$/.exec(ty.name);
    if (MATS[name] && given === undefined) return { tag: 'matrix', v: MATS[name] };
    if (/ampler/.test(ty.name)) return { tag: ty.name, v: name };
    if (name === 'cameraPosition' && given === undefined) return this.EYE;
    if (name === 'isOrthographic') return B.bool(false);
    if (mat && Array.isArray(given)) { const n = +mat[1]; return { mat: Array.from({ length: n }, (_, c) => B.const(typeOf('f', n), given.slice(c * n, c * n + n))) }; }
    if (given !== undefined) { const v = this.bring(given as Known); return ty.name === 'int' && v.type === 'float' ? B.mk('cast', 'int', [v]) : ty.name === 'bool' && v.type === 'float' ? B.mk('ne', 'bool', [v, B.f(0)]) : sizeOf(v.type) === 1 && !['float', 'int', 'bool'].includes(ty.name) ? B.splat(v, ty.name as Type) : v; }
    const one = (id: string, type: string): Val => {
      this.fill.push(id);
      if (type === 'int') return B.mk('cast', 'int', [this.bring(param(id, 0))]);
      if (type === 'bool') return B.mk('ne', 'bool', [this.bring(param(id, 0)), B.f(0)]);
      const m = /^mat([34])$/.exec(type);
      if (m) { // three rows hold any matrix that only turns, scales and moves
        const n = +m[1], rows = [0, 1, 2].map((r) => this.bring(param(`${id}_${r}`, Array.from({ length: n }, (_, c) => +(c === r)) as [number, number, number])));
        return { mat: Array.from({ length: n }, (_, c) => B.mk('join', typeOf('f', n), [...rows.map((q) => B.pick(q, [c])), ...(n === 4 ? [B.f(+(c === 3))] : [])])) };
      }
      const size = { float: 1, vec2: 2, vec3: 3, vec4: 4 }[type];
      if (!size) return this.hole('float', stage, line, `the uniform "${name}" is a ${type}, which a param can't hold`);
      return this.bring(size === 1 ? param(id, 0) : param(id, Array(size).fill(0) as unknown as [number, number, number]));
    };
    if (ty.len !== undefined) return { arr: Array.from({ length: new Exec({ glsl: true, B, unit: { fns: [], globals: [], structs: new Map() }, where: stage, global: () => undefined }).count(ty.len as any) }, (_, i) => one(`${name}_${i}`, ty.name)) };
    return one(name, ty.name);
  }
  attribute(g: Global, stage: Todo['stage'], line: number): Val {
    const B = this.B, { name } = g, type = g.ty.name as Type, given = this.o.attributes?.[name];
    if (given !== undefined) return this.fit(this.bring(given), type);
    const home = this.homes.get(name); if (home) return home;
    switch (name) {
      case 'position': return this.fit(this.LOCAL, type);
      case 'normal': return this.fit(this.NRM, type);
      case 'uv': return this.fit(this.bring(uv()), type);
      case 'color': return this.fit(this.COL, type);
      case 'instanceMatrix': this.changes.add(TURNED); return { tag: 'matrix', v: { ...MATS.instanceMatrix, o: this.lone ? 1 : 0 } };
      case 'instanceColor': this.changes.add('The copy\'s tint is already inside the point colour here.'); return B.fill(type, 1);
    }
    if (baseOf(type) !== 'f' || /^mat/.test(type)) return this.hole(/^mat/.test(type) ? 'vec4' : type, stage, line, `"${name}" is a ${type}, which point data can't hold`);
    return B.node('attr', type, [], { name });
  }

  /** Point data past the four extra numbers goes where the program leaves room: the position, the colour, the uv. */
  settleIn(unit: Unit, used: ReadonlySet<string>): void {
    this.lone = used.has('instanceMatrix') && !used.has('modelMatrix') && !used.has('modelViewMatrix');
    // a program that never asks for the model's matrix has its points in zone metres already
    const placed = Object.values(this.o.attributes ?? {}).some((v) => v instanceof Node && reach([v.n]).some((n) => n.op === 'input' && n.k === 'origin'));
    if (!placed && !['modelMatrix', 'modelViewMatrix', 'instanceMatrix'].some((k) => used.has(k)) && !this.o.sky) this.LOCAL = this.P;
    const B = this.B, size = (g: Global) => ({ float: 1, vec2: 2, vec3: 3, vec4: 4 }[g.ty.name] ?? 9), built = new Set(['position', 'normal', 'uv', 'color', 'instanceMatrix', 'instanceColor']);
    const own = unit.globals.filter((g) => g.kind === 'attribute' && used.has(g.name) && !built.has(g.name) && this.o.attributes?.[g.name] === undefined).sort((a, b) => size(b) - size(a));
    const place = used.has('position') || this.o.sky ? undefined : own.find((g) => g.ty.name === 'vec3' && /cent|pos|root|place|base|offset/i.test(g.name)) ?? own.find((g) => g.ty.name === 'vec3');
    if (place) { this.homes.set(place.name, this.LOCAL); this.changes.add(`The mesh must store "${place.name}" as its position.`); }
    const taken = new Map<string, number>(); for (const v of Object.values(this.o.attributes ?? {})) if (v instanceof Node) for (const n of reach([v.n])) if (n.op === 'attr') taken.set(n.k.name, sizeOf(n.type));
    const spare = Math.max(0, 4 - [...taken.values()].reduce((s, x) => s + x, 0)), rest = own.filter((g) => g !== place); if (rest.reduce((s, g) => s + size(g), 0) <= spare) return;
    const rooms = [...(used.has('color') ? [] : [{ n: this.COL, free: 4, at: 'point colour' }]), ...(used.has('uv') ? [] : [{ n: this.bring(uv()), free: 2, at: 'uv' }]), { n: undefined, free: spare, at: 'extra' }], homes: [string, N, string][] = [];
    const whole = (): boolean => rest.every((g) => {
      const k = size(g), r = rooms.find((q) => q.free === k && q.n) ?? rooms.find((q) => q.free >= k && (q.at !== 'uv' || k <= 2)); if (!r) return false;
      if (r.n) { const from = sizeOf(r.n.type) - r.free; homes.push([g.name, B.pick(r.n, Array.from({ length: k }, (_, i) => from + i)), r.at]); } r.free -= k; return true;
    });
    if (!whole()) { // cut some in pieces
      homes.length = 0; for (const r of rooms) r.free = r.n ? sizeOf(r.n.type) : spare;
      for (const g of rest) {
        const k = size(g), parts: N[] = [], where: string[] = []; let left = k;
        for (const r of rooms) { const q = Math.min(left, r.free); if (!q) continue; const from = (r.n ? sizeOf(r.n.type) : spare) - r.free; parts.push(r.n ? B.pick(r.n, Array.from({ length: q }, (_, i) => from + i)) : B.node('attr', typeOf('f', q), [], { name: q === k ? g.name : `${g.name}_${'xyzw'.slice(k - left, k - left + q)}` })); where.push(`${r.at}${left < k || q < k ? ` (.${'xyzw'.slice(k - left, k - left + q)})` : ''}`); r.free -= q; left -= q; }
        if (left) return; // the compiler will say how much is too much
        if (where.join() !== 'extra') homes.push([g.name, parts.length > 1 ? B.mk('join', typeOf('f', k), parts) : parts[0], where.join(' and ')]);
      }
    }
    for (const [name, n, at] of homes) { this.homes.set(name, n); this.changes.add(`The mesh must store "${name}" in its ${at}.`); }
  }

  // ---------------------------------------------------------- the code around it
  host(stage: 'vertex' | 'fragment', unit: Unit, varying: (name: string) => Val | undefined): Host {
    const B = this.B, swaps = this.o.replace ?? {}, input = (n: Node<any>) => this.bring(n);
    return {
      glsl: true, B, unit, where: stage, todo: (line, what) => this.add(stage, line, what),
      global: (name, line) => {
        if (name[0] === '=') return;
        const g = unit.globals.find((q) => q.name === name);
        if (g?.kind === 'uniform') return this.uniform(g, stage, line);
        if (g?.kind === 'attribute') return this.attribute(g, stage, line);
        if (g?.kind === 'varying') { const v = varying(name); if (v) return v; if (this.todo.some((t) => t.stage === 'vertex')) return new Exec({ glsl: true, B, unit, where: stage, global: () => undefined }).zero(g.ty, line); } // the vertex half is on the list already
        switch (name) {
          case 'gl_FrontFacing': return input(frontFacing);
          case 'gl_FragCoord': {
            this.changes.add('It reads the pixel\'s place on screen, which counts down from the top here and is 0 in the far bake.');
            return B.mk('join', 'vec4', [input(pixelPosition), this.hole('float', stage, line, 'the depth of the pixel (gl_FragCoord.z)'), this.hole('float', stage, line, 'gl_FragCoord.w')]);
          }
          case 'gl_PointCoord': return this.hole('vec2', stage, line, 'point sprites (gl_PointCoord): build cards instead and use their uv');
          case 'gl_InstanceID': case 'gl_VertexID': return this.hole('int', stage, line, `${name}: use seed, or store the number in the points`);
        }
        return undefined;
      },
      call: (name, args, line) => {
        const swap = swaps[name];
        if (swap) return this.bring(swap(...args.map((a) => new Node<any>(isN(a) ? a : 'abs' in a ? B.f(a.abs) : B.f(0)))));
        if (/^(linearToOutputTexel|toneMapping|sRGBTransferOETF)$/.test(name)) return args[0];
        if (/^(texture|texture2D|texture2DLodEXT|textureLod|texture2DLod|textureGrad|texture2DGradEXT|textureLodOffset|texelFetch|textureSize|shadow2D|textureCube|texture3D|textureOffset|textureProj)$/.test(name)) return this.read(name, args, stage, line);
        return this.matrix(name, args, line);
      },
    };
  }
  read(name: string, args: Val[], stage: Todo['stage'], line: number): Val | undefined {
    const B = this.B, s = args[0]; if (!('tag' in s)) return;
    const pic = String(s.v), type = s.tag;
    if (/Shadow/.test(type)) { this.changes.add('Shadow maps are gone: baked sun visibility (p.sun) stands in.'); return this.bring(sunVisibility); }
    if (name === 'textureSize') return this.hole('ivec2', stage, line, `the size of the picture "${pic}": write it as a constant`);
    if (name === 'texelFetch') return this.hole('vec4', stage, line, `"${pic}" is read as a list of numbers (texelFetch): bake them into the points, or into a constant table`);
    if (type !== 'sampler2D') return this.hole('vec4', stage, line, `"${pic}" is a ${type}: only flat pictures can be read`);
    const at = args[1] as N; if (at.type !== 'vec2') return this.hole('vec4', stage, line, `"${pic}" is read with a projection`);
    const nodes = args.slice(1).map((a) => new Node<any>(isN(a) ? a : B.f((a as { abs: number }).abs)));
    if (/Lod/.test(name)) { this.changes.add('A chosen blur level is turned into a pixel size for a 1,024-pixel picture.'); return this.bring(texture(pic, nodes[0], { level: nodes[1] })); }
    if (/Grad/.test(name)) return this.bring(texture(pic, nodes[0], { ddx: nodes[1], ddy: nodes[2] }));
    if (args.length > 2) this.changes.add(`The blur offset on "${pic}" is dropped.`);
    return this.bring(texture(pic, nodes[0]));
  }

  // ---------------------------------------------------------- three's matrices
  /** The camera's right, up and back as seen from the thing itself. */
  axes(): [N, N, N] {
    const B = this.B, m = (op: string, ...a: N[]) => B.mk(op, 'vec3', a); this.changes.add(CARDS);
    const back = m('normalize', m('sub', this.EYE, this.O)), right = m('normalize', m('cross', B.const('vec3', [0, 1, 0]), back));
    return [right, m('cross', back, right), back];
  }
  matrix(name: string, args: Val[], line: number): Val | undefined {
    const B = this.B, M = (v: Val | undefined): Mat | undefined => (v && 'tag' in v && v.tag === 'matrix' ? v.v : undefined), [a, b] = args, x = M(a), y = M(b);
    const tag = (v: Mat): Val => ({ tag: 'matrix', v });
    if (!x && !y) return;
    if (name === '[]') {
      if (x!.e) { const [r, u, k] = this.axes(), i = isN(b) && isConst(b) ? b.k[0] : 3; if (i < 3) return B.mk('join', 'vec4', [B.pick(r, [i]), B.pick(u, [i]), B.pick(k, [i]), B.f(0)]); }
      const i = isN(b) && isConst(b) ? b.k[0] : 0; if (i < 3 || x!.rot) return B.const(x!.rot ? 'vec3' : 'vec4', x!.rot ? [0, 1, 2].map((q) => +(q === i)) : [0, 1, 2, 3].map((q) => +(q === i)));
      return this.times(x!, B.const('vec4', [0, 0, 0, 1]));
    }
    if (name === 'mat3' || name === 'transpose') return tag({ o: 0, e: 0, proj: false, rot: true });
    if (name === 'inverse') return tag({ ...x!, o: -x!.o, e: -x!.e });
    if (name === 'mat4') return a;
    if (name === 'op*' && x && y) return tag({ o: x.o + y.o, e: x.e + y.e, proj: x.proj || y.proj, rot: x.rot || y.rot });
    if (name === 'op*' && x && isN(b)) return this.times(x, b);
    if (name === 'op*' && y && isN(a)) return a; // the inverse turn, and nothing is turned here
    if (name === 'op*' && (x ?? y)!.rot) return x ? b : a;
    if (name === 'op*' && !x?.proj && !y?.proj) { // one of the author's own matrices with one of three's
      const real = (m: Mat): Val => ({ mat: [0, 1, 2, 3].map((i) => (i < 3 ? B.const('vec4', [0, 1, 2, 3].map((q) => +(q === i))) : this.times(m, B.const('vec4', [0, 0, 0, 1])) as N)) });
      return new Exec({ glsl: true, B, unit: { fns: [], globals: [], structs: new Map() }, where: '', global: () => undefined }).binary('*', x ? real(x) : a, y ? real(y) : b, line);
    }
    return;
  }
  times(m: Mat, v: N): Val {
    const B = this.B, V = (op: string, ...a: N[]) => B.mk(op, 'vec3', a);
    if (sizeOf(v.type) === 3) return v;
    let p = B.pick(v, [0, 1, 2]); const w = B.pick(v, [3]), by = (q: N, k: number) => V('mul', q, B.splat(B.mk('mul', 'float', [w, B.f(k)]), 'vec3'));
    if (this.o.sky) return m.proj ? B.node('clip', 'vec4', [p]) : v;
    const shift = m.proj && m.e ? m.e - 1 : m.e;
    if (m.o) p = V('add', p, by(this.O, m.o));
    if (shift) p = m.proj || shift < 0 ? V('sub', p, by(this.EYE, shift)) : B.node('toview', 'vec3', [V('sub', p, by(this.EYE, shift))]);
    if (m.proj && !m.e) p = this.fromView(p);
    return m.proj ? B.node('clip', 'vec4', [p]) : B.mk('join', 'vec4', [p, w]);
  }
  /** Zone metres of a place given in the camera's axes. */
  fromView(p: N): N {
    const B = this.B, V = (op: string, ...a: N[]) => B.mk(op, 'vec3', a), t = reach([p]).find((n) => n.op === 'toview');
    if (!t) { this.changes.add('It places points straight in the camera\'s axes.'); return V('add', p, this.EYE); }
    const home = V('add', t.args[0], this.EYE); if (p === t) return home;
    const d = [0, 1, 2].map((i) => this.less(B.pick(p, [i]), B.pick(t, [i])));
    if (d.every((q) => isConst(q) && q.k[0] === 0)) return home;
    const [r, u, k] = this.axes(); return [r, u, k].reduce((s, axis, i) => V('add', s, V('mul', axis, B.splat(d[i], 'vec3'))), home);
  }
  /** a - b, seeing through sums. */
  less(a: N, b: N): N {
    const B = this.B; if (a === b) return B.f(0);
    if (a.op === 'add' && a.args.includes(b)) return a.args[0] === b ? a.args[1] : a.args[0];
    if (a.op === 'add' || a.op === 'sub') { const d = this.less(a.args[0], b); if (!(d.op === 'sub' && d.args[1] === b)) return B.mk(a.op, 'float', [d, a.args[1]]); if (a.op === 'add') { const e = this.less(a.args[1], b); if (!(e.op === 'sub' && e.args[1] === b)) return B.mk('add', 'float', [a.args[0], e]); } }
    if (a.op === 'select') return B.mk('select', 'float', [a.args[0], this.less(a.args[1], b), this.less(a.args[2], b)]);
    if (a.op === 'swz') { const v = a.args[0], i = a.k[0]; if (['add', 'sub', 'select'].includes(v.op)) return this.less(B.mk(v.op, 'float', v.args.map((q) => (sizeOf(q.type) === 1 ? q : B.pick(q, [i])))), b); }
    return B.mk('sub', 'float', [a, b]);
  }
  /** Rebuilds a graph with some nodes swapped for others. */
  swap(outs: N[], put: (n: N, args: N[]) => N | undefined): N[] {
    const done = new Map<N, N>();
    for (const n of reach(outs)) { const a = n.args.map((q) => done.get(q)!); done.set(n, put(n, a) ?? (a.every((q, i) => q === n.args[i]) ? n : this.B.mk(n.op, n.type, a, n.k))); }
    return outs.map((n) => done.get(n)!);
  }
  /** What is left of view and screen space once positions are settled. */
  settle(outs: N[], stage: Todo['stage']): N[] {
    const B = this.B, far = (rel: N) => B.mk('length', 'float', [rel]);
    return this.swap(outs, (n, a) => {
      if (n.op === 'swz' && n.args[0].op === 'toview' && n.k.length === 1 && n.k[0] === 2) { this.changes.add(DEPTH); return B.mk('neg', 'float', [far(n.args[0].args[0])]); }
      if (n.op === 'swz' && n.args[0].op === 'clip' && n.k.every((i: number) => i >= 2)) { this.changes.add(DEPTH); return B.splat(far(B.mk('sub', 'vec3', [n.args[0].args[0], this.EYE])), n.type); }
      if (n.op === 'toview') return a[0];
      if (n.op === 'clip') return this.hole('vec4', stage, 0, 'the picture\'s own coordinates (gl_Position) are used for more than placing the point');
      return undefined;
    });
  }
  /** The zone place behind a final gl_Position. */
  place(n: N, line: number): N {
    const B = this.B;
    if (n.op === 'clip') return n.args[0];
    if (n.op === 'select') return B.mk('select', 'vec3', [n.args[0], this.place(n.args[1], line), this.place(n.args[2], line)]);
    if (n.op === 'swz' && n.args[0].op === 'clip' && n.k[0] === 0 && n.k[1] === 1) return this.place(n.args[0], line);
    if (n.op === 'join') { // only the depth was touched
      const xy = [0, 1].map((i) => B.pick(n, [i])), c = xy[0].op === 'swz' ? xy[0].args[0] : undefined;
      if (c?.op === 'clip' && xy.every((q, i) => q.op === 'swz' && q.args[0] === c && q.k[0] === i)) { this.changes.add('It changed its own depth to win against what is behind it: place it a little nearer instead.'); return c.args[0]; }
    }
    this.add('vertex', line, 'gl_Position is set straight in screen space: a full-screen pass, or something for the page to draw'); return this.P;
  }

  // ---------------------------------------------------------- a whole program
  program(name: string, vertex: string, fragment: string): Ported {
    const done = (s?: Shader): Ported => ({ shader: s, todo: this.todo, changes: [...this.changes], fill: this.fill });
    const B = this.B, zero = (e: Exec, g: Global): Val => (g.v ? e.coerce(e.expr(g.v, e.fresh(), [new Map()]), g.ty, g.at) : e.zero(g.ty, g.at));
    const soft = <T>(stage: Todo['stage'], f: () => T): T | undefined => {
      try { return f(); } catch (e) { if (!(e instanceof ShaderError)) throw e; const m = /line (\d+)/.exec(e.message); this.add(stage, m ? +m[1] : 0, e.message.replace(/^(\/\S+:\d+:\d+|(vertex|fragment)?,? ?line \d+): /, '')); return; }
    };
    const read = (stage: 'vertex' | 'fragment', src: string): Unit | undefined => soft(stage, () => {
      const text = src.replace(/^[ \t]*#include\s*<(\w+)>.*$/gm, (all, c) => chunk(c)?.replace(/\n\s*/g, ' ') ?? all);
      const { toks, missing } = preprocess(text, this.o.defines);
      for (const m of missing) this.add(stage, m.line, `${m.name} is one of three's own pieces and isn't known here`);
      const u = parse(toks, 'glsl', stage, stage === 'vertex');
      if (stage === 'vertex') { const seen = new Map<string, number>(); for (const t of toks) if (t.t === 'id') seen.set(t.s, (seen.get(t.s) ?? 0) + 1); this.settleIn(u, new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k))); }
      return u;
    });
    const main = (u: Unit): FnDecl | undefined => u.fns.find((f) => f.name === 'main' && !f.params.length);
    const vu = read('vertex', vertex), fu = read('fragment', fragment); if (!vu || !fu) return done();
    const vm = main(vu), fm = main(fu); if (!vm || !fm) { this.add(vm ? 'fragment' : 'vertex', 0, 'there is no main()'); return done(); }

    let W = this.P, vary = new Map<string, Val>();
    soft('vertex', () => {
      const e = new Exec(this.host('vertex', vu, () => undefined)), vars = new Map<string, Val>([['gl_Position', B.node('clip', 'vec4', [this.P])], ['gl_PointSize', B.f(0)]]);
      for (const g of vu.globals) if (g.kind === 'varying' || g.kind === 'out' || g.kind === 'var') vars.set(g.name, zero(e, g));
      const out = e.main(vm, vars), size = out.get('gl_PointSize')!;
      if (isN(size) && !isConst(size)) this.add('vertex', 0, 'point sprites with a size in pixels (gl_PointSize): build cards instead');
      if (!this.o.sky) W = this.place(out.get('gl_Position') as N, vm.at);
      vary = out;
    });
    // the pixel already knows where the moved point is, so nothing is moved twice
    const lanes = [0, 1, 2].map((i) => B.pick(W, [i])), per = new Set<string>();
    const pixel = (key: string, v: Val): Val => {
      if ('arr' in v) return { arr: v.arr.map((q) => pixel(key, q)) };
      if ('mat' in v) return { mat: v.mat.map((q) => pixel(key, q) as N) };
      if (!isN(v)) return v;
      const [s] = this.swap([v], (n) => (n === W ? this.P : lanes.includes(n) && !['input', 'const'].includes(n.op) ? B.pick(this.P, [lanes.indexOf(n)]) : undefined)), [r] = this.settle([s], 'vertex');
      if (reach([r]).some((n) => ['sin', 'cos', 'floor', 'fract', 'length', 'normalize', 'smoothstep', 'pow', 'exp', 'select', 'call', 'tex'].includes(n.op) && !(n.op === 'normalize' && n.args[0] === this.NRM))) per.add(key);
      return r;
    };
    const cache = new Map<string, Val>(), varying = (n: string): Val | undefined => { if (!cache.has(n) && vary.has(n)) cache.set(n, pixel(n, vary.get(n)!)); return cache.get(n) ?? undefined; };
    if (vu.globals.some((g) => g.name === 'instanceMatrix') && reach([W]).some((n) => n.op === 'input' && n.k === 'origin')) this.changes.add(TURNED);

    let col: N | undefined, disc = B.bool(false), extra = new Map<string, N>();
    soft('fragment', () => {
      const e = new Exec(this.host('fragment', fu, varying)), vars = new Map<string, Val>([['gl_FragColor', B.fill('vec4', 0)]]);
      for (const g of fu.globals) if (g.kind === 'out' || g.kind === 'var') vars.set(g.name, zero(e, g));
      const out = e.main(fm, vars), target = fu.globals.find((g) => g.kind === 'out' && g.ty.name === 'vec4')?.name;
      col = out.get('gl_FragColor') as N; if (target && isConst(col)) col = out.get(target) as N; disc = e.disc;
      for (const k of ['ws_glow', 'ws_nrm', 'ws_rough', 'ws_metal']) { const v = out.get(k); if (v && isN(v)) extra.set(k, v); }
    });
    if (!col) return done();
    if (per.size) this.changes.add(`Worked out for each pixel now, not each point: ${[...per].sort().join(', ')}.`);

    // the final shader
    const o = this.o, faded = !isConst(disc), alpha = o.alpha ?? (faded ? 'mask' : 'opaque'), base = o.result === 'base';
    let a = B.pick(col, [3]); if (alpha === 'mask' && !base) a = B.f(1);
    if (faded) a = B.mk('select', 'float', [disc, B.f(0), a]);
    const move = this.settle([B.mk('join', 'vec3', lanes.map((l, i) => this.less(l, B.pick(this.P, [i]))))], 'vertex')[0], still = isConst(move) || W === this.P || !!o.sky;
    const outs = this.settle([B.pick(col, [0, 1, 2]), a, ...extra.values()], 'fragment'), n = (x: N) => new Node<any>(x);
    for (const h of reach([...outs, ...(still ? [] : [move])])) if (h.op === 'hole') this.add(h.k.stage, h.k.line, h.k.what);
    if (this.todo.length) return done();
    const keys = [...extra.keys()], part = (k: string) => { const i = keys.indexOf(k); return i < 0 ? undefined : n(outs[2 + i]); };
    const parts: ShaderOptions = { side: o.side, fog: o.fog, alpha, cutoff: o.cutoff, ground: o.ground, maxOffset: o.maxOffset, steadyHash: true, [base ? 'color' : 'light']: n(outs[0]), opacity: alpha === 'opaque' ? undefined : n(outs[1]), emissive: part('ws_glow'), normal: part('ws_nrm'), roughness: part('ws_rough'), metalness: part('ws_metal'), move: still ? undefined : n(move) };
    for (const k of Object.keys(parts) as (keyof ShaderOptions)[]) if (parts[k] === undefined) delete parts[k];
    const s = soft('shader', () => shader(name, parts, { allowOver: true }));
    if (s) {
      this.fill = this.fill.filter((f) => s.params.some((p) => p.name === f || p.name.startsWith(`${f}_`)));
      if (s.info.offset === 'clamped') this.changes.add(`Its movement could not be proved small, so it is held to ${s.module.maxOffset} m.`);
      for (const c of s.info.notes) if (c.startsWith('Random')) this.changes.add(c);
    }
    return done(s);
  }
}

/** Ports a whole three.js program (ShaderMaterial, or one captured from a running game). */
export function fromGlsl(name: string, vertex: string, fragment: string, o: GlslOptions = {}): Ported { return new Port(o).program(name, vertex, fragment); }

/** Fog functions to hand to `replace`: the colour comes back as it was. */
export const noFog = (...names: string[]): NonNullable<GlslOptions['replace']> => Object.fromEntries(names.map((n) => [n, (c: Node<any>) => c]));
export const FOG_CHANGE = FOG;

/** GLSL functions as graph functions, the last one first in line: `glslFn('float ring(vec2 p) {...}')(uv())`. They must read only their arguments. */
export function glslFn(code: string, defines?: GlslOptions['defines']): WgslFn<any> {
  const list = [...glslFns(code, defines).values()], fn = list[list.length - 1];
  return Object.assign((...args: unknown[]) => {
    if (args.length !== fn.params.length) throw new ShaderError(`${fn.name} takes ${fn.params.length} values, not ${args.length}`);
    return new Node<any>({ op: 'call', type: fn.ret, args: args.map((a) => (a instanceof Node ? a.n : { op: 'const', type: Array.isArray(a) ? typeOf('f', a.length) : 'float', args: [], k: Array.isArray(a) ? a : [a] })), k: fn });
  }, { fn });
}
function glslFns(code: string, defines?: GlslOptions['defines']): Map<string, Fn> {
  const unit = parse(preprocess(code, defines).toks, 'glsl', 'glsl'), out = new Map<string, Fn>(), ex = new Exec({ glsl: true, B: new Build(), unit, where: 'glsl', global: () => undefined });
  if (!unit.fns.length) throw new ShaderError('there is no function here', 'glsl');
  for (const f of unit.fns) { if (!ex.pure(f)) throw new ShaderError(`"${f.name}" reads a uniform, a varying or a picture, or changes its arguments: pass those in as values`, `glsl, line ${f.at}`); out.set(`${f.name}(${f.params.map((p) => p.ty.name)})`, ex.fnOf(f)); }
  return out;
}
/** The same as WGSL text, for pasting into a hand-written module. Every name gets the prefix. */
export function glslToWgsl(code: string, o: { defines?: GlslOptions['defines']; prefix?: string } = {}): string {
  const text: string[] = [], ids = new Map<string, string>(), tables = new Map<string, string>(), taken = new Set<string>();
  const put = (fn: Fn): string => {
    const old = ids.get(fn.key); if (old) return old;
    let id = `${o.prefix ?? ''}${fn.name}`; for (let i = 2; taken.has(id); i++) id = `${o.prefix ?? ''}${fn.name}${i}`; taken.add(id); ids.set(fn.key, id);
    const no = (): never => { throw new ShaderError(`"${fn.name}" reads something outside itself`); };
    const w = write([fn.body], { self: 'p', param: no, live: no, attr: no, tex: no, fn: put, table: (n) => {
      const t = wgslType(n.type), v = `array<${t}, ${n.k.length}>(${n.k.map((r: number[]) => `${t}(${r.join(', ')})`).join(', ')})`; let q = tables.get(v);
      if (!q) { q = `${o.prefix ?? ''}list${tables.size}`; tables.set(v, q); text.push(`const ${q} = ${v};`); } return q;
    } });
    text.push(`fn ${id}(${fn.params.map((p, i) => `a${i}: ${wgslType(p.type)}`).join(', ')}) -> ${wgslType(fn.ret)} {\n${[...w.lines, `  return ${w.results[0]};`].join('\n')}\n}`); return id;
  };
  for (const f of glslFns(code, o.defines).values()) put(f);
  return text.join('\n') + '\n';
}
