// One shader in, one checked and priced WGSL module out.
import { createHash } from 'node:crypto';
import { bound } from './bounds.ts';
import { num, write, type Names } from './emit.ts';
import { baseOf, Build, costOf, FREE, isAll, reach, ShaderError, sizeOf, whereOf, wgslType, type Fn, type N, type Type } from './ir.ts';
import { Lower } from './lower.ts';
import { tape, type Tape } from './tape.ts';

export type Alpha = 'opaque' | 'mask' | 'blend' | 'add';
export interface State { side: 'front' | 'double'; alpha: Alpha; cutoff?: number; screen?: 'refract' | 'mirror'; /** The shader does its own fog. */ fog?: false }
export interface SurfaceNodes { color: N; alpha?: N; nrm?: N; rough?: N; glow?: N; metal?: N; lit?: N }
export interface Source {
  name: string; state: State; surface: SurfaceNodes; move?: N;
  /** Metres. The largest movement allowed; 2 at most. */
  maxOffset?: number;
  /** The one shader of a zone that may be twice as large, normally its ground. */
  ground?: boolean;
  /** Swap old sine hashes for the engine's. Ported shaders do. */
  steady?: boolean;
  where?: string;
}

/** Where one setting sits in the 32 numbers a material hands its shader. The SDK's own shape. */
export interface ParamSlot { name: string; at: number; size: 1 | 2 | 3 | 4; colour?: boolean; value: number[] }
/** The contract's ShaderModule (architecture.md, section 4). */
export interface ShaderModule { name: string; wgsl: string; hash: string; nodes: number; textures: number; maxOffset: number; usesExtra: string[]; animated: boolean }

export interface Info {
  state: State; ground: boolean;
  /** Params that hold the place of a live value. */
  live: string[];
  /** Point data beyond the usual, and where each sits in `extra`. */
  extra: { name: string; type: Type; at: number }[];
  /** Texture reads, counting each place in the code once. */
  samples: number;
  /** Rough operations for one pixel and one point, loops counted in full and both sides of every "if" added up. */
  cost: { surface: number; move: number };
  offset: 'none' | 'proved' | 'clamped';
  notes: string[];
  /** Everything over a limit, with the lines that weigh most. */
  over: string[];
  /** The same shader for the CPU. */
  surface: Tape; move?: Tape;
}
/** A ready shader. The SDK's `surface()` takes it as it is; `info` is for the build and the checks. */
export interface Compiled { module: ShaderModule; params: ParamSlot[]; textures: string[]; info: Info }

export const LIMITS = { nodes: 600, groundNodes: 1200, textures: 8, groundTextures: 16, params: 32, extra: 4, offset: 2, bytes: 65536, groupNodes: 1200, groupSize: 8, groups: 8, groupsAim: 4 } as const;
const PIXEL_INPUTS = new Set(['pos', 'nrm', 'uv', 'col', 'extra', 'view', 'dist', 'sun', 'sky', 'time', 'seed', 'ddx_uv', 'ddy_uv', 'ddx_pos', 'ddy_pos', 'origin', 'front', 'px', 'air']);
const POINT_INPUTS = new Set(['pos', 'nrm', 'uv', 'col', 'extra', 'origin', 'seed', 'time', 'eye']);
const OUT: [keyof SurfaceNodes, Type][] = [['color', 'vec3'], ['alpha', 'float'], ['nrm', 'vec3'], ['rough', 'float'], ['glow', 'vec3'], ['metal', 'float'], ['lit', 'float']];

export function compile(src: Source): Compiled {
  const { name } = src, notes = new Set<string>(), over: string[] = [];
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(name) || /__|_$/.test(name)) throw new ShaderError(`"${name}" is not a shader name: use small letters, digits and single underscores, starting with a letter`, src.where);
  const small = new Map<Fn, number>();
  const stepsOf = (fn: Fn): number => { let s = small.get(fn); if (s === undefined) small.set(fn, (s = reach([fn.body]).filter((n) => !FREE.has(n.op)).length)); return s; };

  const wanted = OUT.map(([k]) => src.surface[k]), given = wanted.filter((n): n is N => !!n);
  // movement reads some inputs in its own way, so the two are brought in apart and share one builder
  const both = (B: Build, inline: (fn: Fn) => boolean, s: readonly N[], m?: N): [N[], N?] => [new Lower(B, { inline, notes, steady: src.steady }).run(s), m && new Lower(B, { inline, notes, steady: src.steady, stage: 'move' }).run([m])[0]];
  const [pre, preMove] = both(new Build(), (fn) => stepsOf(fn) <= 6, given, src.move);
  // a function called from one place is written there instead
  const sites = new Map<string, number>(), seen = new Set<string>();
  const count = (outs: readonly N[]): void => {
    for (const n of reach(outs)) {
      if (n.op !== 'call') continue;
      const fn = n.k as Fn; sites.set(fn.key, (sites.get(fn.key) ?? 0) + 1);
      if (!seen.has(fn.key)) { seen.add(fn.key); count([fn.body]); }
    }
  };
  count(preMove ? [...pre, preMove] : pre);
  const B = new Build(), [done, moved] = both(B, (fn) => !fn.engine && (sites.get(fn.key) ?? 0) <= 1, pre, preMove);
  let g = 0;
  const outs: N[] = OUT.map(([k, type], i) => {
    if (wanted[i]) return done[g++];
    if (k === 'nrm') return B.node('input', 'vec3', [], 'nrm');
    return B.fill(type, k === 'alpha' ? 1 : k === 'rough' ? 0.9 : 0);
  });
  let move = moved;
  check(outs, PIXEL_INPUTS, 'a surface', name);

  // movement: proved small enough, or held to its limit
  let offset: Info['offset'] = 'none', maxOffset = 0;
  const most = src.maxOffset ?? LIMITS.offset;
  if (!(most > 0 && most <= LIMITS.offset)) throw new ShaderError(`maxOffset is ${most}: a shader may move a point ${LIMITS.offset} m at most; anything larger is a mover`, src.where);
  if (move && !isAll(move, 0)) {
    check([move], POINT_INPUTS, 'movement', name);
    const read = reach([move]).find((n) => n.op === 'tex' || n.op === 'screen');
    if (read) throw new ShaderError('movement cannot read a picture: store the value in the points as an extra', whereOf(read.loc));
    const r = bound(move, (n) => (n.k.min !== undefined && n.k.max !== undefined ? [n.k.min, n.k.max] : undefined));
    if (r.len <= most) { offset = 'proved'; maxOffset = Math.min(most, Math.max(0.001, Math.ceil(r.len * 1000 - 1e-6) / 1000)); } else {
      offset = 'clamped'; maxOffset = most;
      const at = whereOf(src.move!.loc);
      notes.add(`Movement could reach ${Number.isFinite(r.len) ? `${r.len.toFixed(2)} m` : 'any distance'}, so it is held to ${most} m${at ? ` (${at})` : ''}. Give its params and extras a min and max to prove a limit.`);
      const len = B.mk('length', 'float', [move]), k = B.mk('min', 'float', [B.f(1), B.mk('div', 'float', [B.f(most), B.mk('max', 'float', [len, B.f(1e-6)])])]);
      move = B.mk('mul', 'vec3', [move, B.splat(k, 'vec3')]);
    }
  } else move = undefined;

  // where each outside value lives
  const all = reach([...outs, ...(move ? [move] : [])]);
  const params = layoutParams(all, src.where), textures: string[] = [], slots = new Map<string, number>(), extra: Info['extra'] = [], live: string[] = [];
  for (const n of all) {
    if (n.op === 'tex' && !slots.has(n.k.name)) { // a picture with layers takes one slot for each, so the shader can pick one while it runs
      slots.set(n.k.name, textures.length);
      if (n.k.layers) for (let i = 0; i < n.k.layers; i++) textures.push(`${n.k.name}.${i}`); else textures.push(n.k.name);
    }
    if (n.op === 'screen' && !src.state.screen) throw new ShaderError('this reads the picture behind the surface, so the shader must declare screen: "refract" or "mirror"', whereOf(n.loc));
    if (n.op === 'live' && !live.includes(n.k.name)) live.push(n.k.name);
    if (n.op === 'attr') {
      const old = extra.find((e) => e.name === n.k.name);
      if (!old) extra.push({ name: n.k.name, type: n.type, at: 0 }); else if (old.type !== n.type) throw new ShaderError(`the extra "${n.k.name}" is read as ${old.type} and as ${n.type}`, whereOf(n.loc));
    }
  }
  let lane = 0;
  for (const e of extra) { e.at = lane; lane += sizeOf(e.type); }
  if (lane > LIMITS.extra) throw new ShaderError(`this shader needs ${lane} extra numbers for each point (${extra.map((e) => `${e.name}: ${e.type}`).join(', ')}), and there is room for ${LIMITS.extra}`, src.where);

  // WGSL
  const fns = new Map<string, { fn: Fn; id: string; cost: number }>(), tables = new Map<string, string>(), head: string[] = [];
  const lanes = (at: number, size: number) => (size === 4 ? '' : `.${'xyzw'.slice(at % 4, (at % 4) + size)}`);
  const paramText = (n: string): string => { const p = params.find((q) => q.name === n)!; return `m.p[${p.at >> 2}]${lanes(p.at, p.size)}`; };
  const names = (self: string): Names => ({
    self,
    param: (n) => paramText(n.k.name),
    live: (n) => `ws_live(u32(${paramText(n.k.name)}))`,
    attr: (n) => { const e = extra.find((q) => q.name === n.k.name)!; return `${self}.extra${lanes(e.at, sizeOf(e.type))}`; },
    tex: (n) => slots.get(n.k.name)!,
    fn: (fn) => (fn.engine ? fn.name : writeFn(fn).id),
    table: (n) => {
      const t = wgslType(n.type), row = (v: number[]) => (v.length > 1 ? `${t}(${v.map((x) => lit(n.type, x)).join(', ')})` : lit(n.type, v[0]));
      const text = `array<${t}, ${n.k.length}>(${n.k.map(row).join(', ')})`;
      let id = tables.get(text);
      if (!id) { id = `${name}_t${tables.size}`; tables.set(text, id); head.push(`const ${id} = ${text};`); }
      return id;
    },
  });
  const fnCost = (fn: Fn): number => (fn.engine ? engineCost(fn) : writeFn(fn).cost);
  const writeFn = (fn: Fn) => {
    let f = fns.get(fn.key);
    if (!f) {
      const w = write([fn.body], names('p'), '  ', fnCost);
      f = { fn, cost: w.cost, id: `${name}_f${fns.size}_${fn.name.replace(/[^A-Za-z0-9]+/g, '')}` };
      fns.set(fn.key, f);
      head.push(`fn ${f.id}(${fn.params.map((p, i) => `a${i}: ${wgslType(p.type)}`).join(', ')}) -> ${wgslType(fn.ret)} {\n${[...w.lines, `  return ${w.results[0]};`].join('\n')}\n}`);
    }
    return f;
  };
  const surf = write(outs, names('p'), '  ', fnCost), mv = move ? write([move], names('v'), '  ', fnCost) : undefined;
  const body = [
    ...head,
    ...(mv ? [`fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {\n${[...mv.lines, `  return ${mv.results[0]};`].join('\n')}\n}`] : []),
    `fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {\n${[...surf.lines, `  return Surface(${surf.results.join(', ')});`].join('\n')}\n}`,
  ].join('\n') + '\n';

  // the bill
  const used = (list: readonly N[]) => list.filter((n) => !FREE.has(n.op));
  const nodes = used(all).length + [...fns.values()].reduce((s, f) => s + used(reach([f.fn.body])).length, 0), samples = all.filter((n) => n.op === 'tex').length;
  const heavy = (): string => {
    const by = new Map<string, number>();
    for (const n of used(all)) { const w = whereOf(n.loc); if (w) by.set(w, (by.get(w) ?? 0) + 1); }
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return top.length ? ` Heaviest lines: ${top.map(([w, c]) => `${w} (${c})`).join(', ')}.` : '';
  };
  const ground = !!src.ground, maxN = ground ? LIMITS.groundNodes : LIMITS.nodes, maxT = ground ? LIMITS.groundTextures : LIMITS.textures;
  const hint = ' Mark it ground: true if it is the zone\'s one large shader.';
  if (nodes > maxN) over.push(`${nodes} steps, ${maxN} allowed.${!ground && nodes <= LIMITS.groundNodes ? hint : ''}${heavy()}`);
  if (textures.length > maxT) over.push(`${textures.length} textures (${textures.join(', ')}), ${maxT} allowed.${!ground && textures.length <= LIMITS.groundTextures ? hint : ''}`);
  if (body.length > LIMITS.bytes) over.push(`${body.length} bytes of WGSL, ${LIMITS.bytes} allowed.`);

  const paramAt = (n: string) => params.find((p) => p.name === n)!.at;
  const at = { param: paramAt, live: paramAt, attr: (n: string) => extra.find((e) => e.name === n)!.at, tex: (n: string) => slots.get(n)! };
  // the name is left out of the hash, so the same shader under two names is known to be the same
  const plain = body.replaceAll(new RegExp(`\\b(surface|move)_${name}\\b`, 'g'), '$1_$$').replaceAll(new RegExp(`\\b${name}_(?=[ft]\\d)`, 'g'), '$$_');
  const hash = createHash('sha256').update(plain).update(JSON.stringify([maxOffset, extra.map((e) => [e.name, e.type])])).digest('hex');
  // the CPU has no picture behind the surface: it sees the sky there, as the engine does where it has none
  const onCpu = all.some((n) => n.op === 'screen') ? new Lower(new Build(), { inline: () => false, sky: src.state.screen }).run(outs) : outs;
  return {
    module: { name, wgsl: body, hash, nodes, textures: textures.length, maxOffset, usesExtra: extra.map((e) => e.name), animated: all.some((n) => n.op === 'live' || (n.op === 'input' && n.k === 'time')) },
    params: params.map((p) => ({ name: p.name, at: p.at, size: p.size, ...(p.colour ? { colour: true } : {}), value: p.value })),
    textures,
    info: {
      state: src.state, ground, live, extra, samples, cost: { surface: surf.cost, move: mv?.cost ?? 0 }, offset, notes: [...notes], over,
      surface: tape(onCpu, at), move: move ? tape([move], at) : undefined,
    },
  };
}
const lit = (t: Type, v: number): string => (baseOf(t) === 'f' ? num(v) : baseOf(t) === 'u' ? `${v >>> 0}u` : baseOf(t) === 'b' ? String(!!v) : `${v}i`);

const engineCosts = new Map<string, number>();
function engineCost(fn: Fn): number {
  let c = engineCosts.get(fn.key);
  if (c === undefined) {
    const list = reach([fn.body]), turns = list.find((n) => n.op === 'loop')?.k.n ?? 1;
    c = list.reduce((s, n) => s + (n.op === 'call' ? engineCost(n.k) : costOf(n.op)) * turns, 0);
    engineCosts.set(fn.key, c);
  }
  return c;
}
function check(outs: readonly N[], ok: ReadonlySet<string>, stage: string, name: string): void {
  const list = reach(outs);
  for (const n of list) {
    if (n.op !== 'input' || ok.has(n.k)) continue;
    const at = whereOf(n.loc) || list.filter((q) => q.args.includes(n)).map((q) => whereOf(q.loc)).find((w) => w);
    throw new ShaderError(`"${n.k}" cannot be read in ${stage} of "${name}"${stage === 'movement' ? ' (movement knows only the point itself: its place, normal, uv, colour, extras, origin and seed, with the eye and the time)' : ''}`, at);
  }
}
/** Packs params into eight vec4s, largest first, none across a boundary. */
function layoutParams(nodes: readonly N[], where?: string): ParamSlot[] {
  const list: ParamSlot[] = [];
  for (const n of nodes) {
    if (n.op !== 'param' && n.op !== 'live') continue;
    const { name, value, colour } = n.k as { name: string; value: number[]; colour?: boolean }, old = list.find((p) => p.name === name), size = sizeOf(n.type) as ParamSlot['size'];
    if (!old) list.push({ name, at: 0, size, value, colour });
    else if (old.size !== size || JSON.stringify(old.value) !== JSON.stringify(value)) throw new ShaderError(`the param "${name}" is declared twice, differently`, whereOf(n.loc));
  }
  const free: number[] = Array(LIMITS.params / 4).fill(4), total = list.reduce((s, p) => s + p.size, 0);
  for (const p of [...list].sort((a, b) => b.size - a.size)) {
    const row = free.findIndex((f) => f >= p.size);
    if (row < 0) throw new ShaderError(`the params take ${total} numbers (${list.map((q) => `${q.name}: ${q.size}`).join(', ')}), and a material has room for ${LIMITS.params}: turn the ones that never change into constants`, where);
    p.at = row * 4 + 4 - free[row]; free[row] -= p.size;
  }
  return list.sort((a, b) => a.at - b.at);
}
