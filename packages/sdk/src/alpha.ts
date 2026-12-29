// Where a cut-out material shows and where it is clear, asked of the material itself: its picture, or its own shader's
// WGSL, run here in Node. The shader may read its picture only in places, so the picture alone would not do.
// packages/shader is reached by path, not as a dependency: the evaluator isn't in its exports.
import { ENGINE, SKY } from '../../shader/src/fn.ts';
import { Build, type N } from '../../shader/src/ir.ts';
import { Exec, type Val } from '../../shader/src/lang/exec.ts';
import { parse } from '../../shader/src/lang/parse.ts';
import { CODE, evaluator, INPUT_LANES, INPUTS, tape, ZONE_ROWS } from '../../shader/src/tape.ts';
import type { Material, Pack, Ref, ShaderModule } from './pack.ts';

export interface Reader { f32(ref: Ref, per: number): Float32Array; u32(ref: Ref): Uint32Array; u8(ref: Ref, per: number): Uint8Array }

const PIXEL: Record<string, N['type']> = {
  pos: 'vec3', nrm: 'vec3', uv: 'vec2', col: 'vec4', extra: 'vec4', view: 'vec3', dist: 'float', sun: 'float', sky: 'float', time: 'float', seed: 'float',
  ddx_uv: 'vec2', ddy_uv: 'vec2', ddx_pos: 'vec3', ddy_pos: 'vec3', origin: 'vec3', front: 'bool', px: 'vec2', air: 'float',
};
const SURFACE: [string, string][] = [['color', 'vec3'], ['alpha', 'float'], ['nrm', 'vec3'], ['rough', 'float'], ['glow', 'vec3'], ['metal', 'float'], ['lit', 'float']];
/** The reader knows no structs. A 4 x 4 matrix is a type it lets through unchecked, and no surface has one of its own. */
const STAND_IN = 'mat4x4f';

/** A picture and its smaller copies, sampled as the engine does. */
export class Mips {
  #levels: { w: number; h: number; rgba: Float32Array }[] = [];
  #repeat: boolean;
  constructor(rgba: Uint8Array, w: number, h: number, srgb: boolean, repeat: boolean) {
    this.#repeat = repeat;
    const line = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return !srgb ? c : c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    let top = { w, h, rgba: new Float32Array(w * h * 4) };
    for (let i = 0; i < top.rgba.length; i++) top.rgba[i] = i % 4 === 3 ? rgba[i] / 255 : line[rgba[i]];
    this.#levels.push(top);
    while (top.w > 1 || top.h > 1) {
      const from = top, next = { w: Math.max(1, from.w >> 1), h: Math.max(1, from.h >> 1), rgba: new Float32Array(Math.max(1, from.w >> 1) * Math.max(1, from.h >> 1) * 4) };
      for (let y = 0; y < next.h; y++) for (let x = 0; x < next.w; x++) for (let k = 0; k < 4; k++) {
        const x1 = Math.min(from.w - 1, x * 2 + 1), y1 = Math.min(from.h - 1, y * 2 + 1), at = (i: number, j: number): number => from.rgba[(j * from.w + i) * 4 + k];
        next.rgba[(y * next.w + x) * 4 + k] = (at(x * 2, y * 2) + at(x1, y * 2) + at(x * 2, y1) + at(x1, y1)) / 4;
      }
      this.#levels.push(top = next);
    }
  }
  get size(): [number, number] { return [this.#levels[0].w, this.#levels[0].h]; }
  #level(l: number, u: number, v: number, share: number, out: Float64Array): void {
    const { w, h, rgba } = this.#levels[Math.min(l, this.#levels.length - 1)], x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const side = (p: number, n: number): number => (this.#repeat ? ((p % n) + n) % n : Math.min(n - 1, Math.max(0, p)));
    for (let c = 0; c < 4; c++) {
      const share4 = share * (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy), at = (side(j + (c >> 1), h) * w + side(i + (c & 1), w)) * 4;
      if (share4) for (let k = 0; k < 4; k++) out[k] += rgba[at + k] * share4;
    }
  }
  read(u: number, v: number, dxu: number, dxv: number, dyu: number, dyv: number, out: Float64Array): void {
    const { w, h } = this.#levels[0], wide = Math.max((dxu * w) ** 2 + (dxv * h) ** 2, (dyu * w) ** 2 + (dyv * h) ** 2, 1e-12);
    const lod = Math.min(14.9, Math.max(0, 0.5 * Math.log2(wide))), low = Math.floor(lod);
    out.fill(0);
    this.#level(low, u, v, 1 - (lod - low), out);
    if (lod > low) this.#level(low + 1, u, v, lod - low, out);
  }
}

/** What a place on a card brings to its shader: the lanes of `INPUTS`. */
export type Lanes = Float64Array;
export const lanes = (): Lanes => { const l = new Float64Array(INPUT_LANES); l[INPUTS.front[0]] = 1; l[INPUTS.nrm[0] + 1] = 1; l[INPUTS.view[0] + 1] = 1; l.fill(1, INPUTS.col[0], INPUTS.col[0] + 4); l[INPUTS.sun[0]] = l[INPUTS.sky[0]] = 1; l[INPUTS.seed[0]] = 0.5; return l; };
export interface Cutout {
  /** The alpha at a place. */
  alpha(at: Lanes): number;
  /** The pixels of its largest picture, or null without one. */
  size: [number, number] | null;
  /** Which inputs its alpha depends on. */
  reads: ReadonlySet<string>;
  /** The very numbers among them, as places in `INPUTS`. */
  lanes: ReadonlySet<number>;
}

/** The reader knows no pointers. A `ptr<function, T>` that a helper is lent is the same as a value that goes in and comes back out, which it does know. */
function pointers(wgsl: string): { text: string; lent: Set<string> } {
  const lent = new Set<string>(); if (!wgsl.includes('ptr<')) return { text: wgsl, lent };
  const text = wgsl.split(/(?=\bfn\s)/).map((part) => {
    const fn = /^fn\s+(\w+)/.exec(part)?.[1], names: string[] = [];
    let out = part.replace(/(\w+)\s*:\s*ptr<\s*function\s*,\s*([\w<>]+?)\s*>(?=\s*[,)])/g, (_all, name: string, type: string) => { names.push(name); lent.add(`${fn} ${name}`); return `${name}: ${type}`; });
    for (const name of names) out = out.replace(new RegExp(`\\*\\s*${name}\\b`, 'g'), name);
    return out.replace(/([(,]\s*)&(?=\w)/g, '$1');
  }).join('');
  return { text, lent };
}

/** What a zone's own surface shader works out, as graph nodes: the fields of its Surface that are asked for. Throws if it can't be run here.
 *  `whole`: also shaders with structs, pointers and 3 x 2 matrices. Cards are cut without it, as they always were. */
function surfaceOf(module: ShaderModule, wanted: readonly string[], whole = false): N[] {
  const name = `surface_${module.name}`;
  if (/\bmat4x4\b|\bmat4x4f\b/.test(module.wgsl)) throw new Error('it uses a 4 x 4 matrix');
  const B = new Build(), { text, lent } = whole ? pointers(module.wgsl) : { text: module.wgsl, lent: new Set<string>() }, sky = SKY();
  // (`Far`, what a far look answers with, is the engine's own type)
  const unit = parse((whole && text.includes('Far') ? 'struct Far { bend: vec3f, tone: vec3f, sun: f32 }\n' : '') + text.replace(/\b(PixelIn|VertexIn|MaterialRow|ZoneRow|Surface)\b(?!\s*\()/g, STAND_IN), 'wgsl', module.name, false, whole);
  for (const f of unit.fns) for (const q of f.params) if (lent.has(`${f.name} ${q.name}`)) q.dir = 'inout';
  unit.structs.set('Surface', SURFACE.map(([key, type]) => ({ name: key, ty: { name: type } })));
  const restore = (x: unknown): void => { // a `var s: Surface;` starts as a Surface of zeros
    if (Array.isArray(x)) x.forEach(restore);
    else if (x && typeof x === 'object') for (const [key, v] of Object.entries(x)) if (key === 'ty' && (v as { name?: string } | undefined)?.name === 'mat4') (v as { name: string }).name = 'Surface'; else restore(v);
  };
  unit.fns.forEach((f) => restore(f.body));
  const exec: Exec = new Exec({
    glsl: false, B, unit, where: module.name, global: () => undefined, lent: new Map([...ENGINE(), ['ws_sky', sky]]),
    call: (fn, args, line): Val | undefined => {
      if (fn === 'ws_screen') return B.fill('vec3', 0);
      if (fn === 'ws_live') return B.f(0);
      if (fn === 'ws_own_look') return B.f(160);
      if (fn === 'Surface') return exec.construct({ name: 'Surface' }, args, line);
      if (fn !== 'ws_tex') return undefined;
      const slot = exec.n(args[1], line);
      if (slot.op !== 'const') throw new Error('it chooses its picture while it runs');
      return B.node('tex', 'vec4', args.slice(2).map((a) => exec.n(a, line)), { name: String(slot.k[0]) });
    },
  });
  const p: Val = { st: new Map(Object.entries(PIXEL).map(([key, type]) => [key, B.node('input', type, [], key)])) };
  const m: Val = { st: new Map<string, Val>([['p', { arr: Array.from({ length: 8 }, (_, i) => B.node('param', 'vec4', [], { name: String(i) })) }]]) };
  const z: Val = { st: new Map(ZONE_ROWS.map((k) => [k, B.node('zone', 'vec4', [], k)])) };
  const decl = unit.fns.find((f) => f.name === name);
  if (!decl) throw new Error(`there is no ${name}`);
  const out = exec.run(decl, [p, m, z]);
  if (!('st' in out)) throw new Error('it returns no Surface');
  return wanted.map((key) => exec.as(out.st.get(key)!, 'f', decl.at));
}

/** Works out a material's alpha, or says in words why it can't be known. */
export function cutout(pack: Pack, material: Material, picture: (index: number) => Mips): Cutout | string {
  const row = material.surface;
  if (!row) {
    const map = material.standard?.map;
    if (map === undefined) return 'it has no picture';
    const tex = picture(map), out = new Float64Array(4), [u, x, y, c] = [INPUTS.uv[0], INPUTS.ddx_uv[0], INPUTS.ddy_uv[0], INPUTS.col[0] + 3], tinted = material.standard!.vertexColor;
    return { size: tex.size, reads: new Set(['uv', ...(tinted ? ['col'] : [])]), lanes: new Set(tinted ? [c] : []), alpha: (l) => { tex.read(l[u], l[u + 1], l[x], l[x + 1], l[y], l[y + 1], out); return out[3] * (tinted ? l[c] : 1); } };
  }
  const module = pack.shaders[row.shader], used = new Set<number>();
  try {
    const alpha = surfaceOf(module, ['alpha']);
    const t = tape(alpha, { param: (n) => Number(n) * 4, live: () => 0, attr: () => 0, tex: (n) => { used.add(Number(n)); return Number(n); } });
    const reads = new Set<string>(), read = new Set<number>();
    for (let i = 0; i < t.steps; i++) {
      const [code, a] = [t.words[i * 4], t.words[i * 4 + 1]];
      if (code === CODE.input || code === CODE.front) for (const [key, [at, size]] of Object.entries(INPUTS)) if (a >= at && a < at + size) { reads.add(key); read.add(a); }
      if (code === CODE.zone) reads.add('zone');
    }
    const params = new Float64Array(32), zone = new Float64Array(32), value = [0];
    params.set(row.params);
    const run = evaluator(t), here = [...used].filter((s) => row.textures[s] >= 0).map((s) => picture(row.textures[s]));
    const context = { input: new Float64Array(0) as Lanes, params, zone, live: pack.live.map((l) => l.value), tex: (slot: number, u: number, v: number, a: number, b: number, c: number, d: number, to: Float64Array): void => { const id = row.textures[slot]; if (id >= 0) picture(id).read(u, v, a, b, c, d, to); else to.fill(1); } };
    const size = here.reduce<[number, number] | null>((big, t) => (!big || t.size[0] * t.size[1] > big[0] * big[1] ? t.size : big), null);
    return { size, reads, lanes: read, alpha: (l) => { context.input = l; run(context, value); return value[0]; } };
  } catch (error) { return `its shader can't be run here: ${(error as Error).message}`; }
}

/** What a surface shader hands over, in this order: colour, alpha, normal, roughness, glow, metal, and whether it is lit already. */
export const SEEN = 13;
/**
 * A zone's own surface shader, run here in Node. `zone` holds the numbers of `ZONE_ROWS`, four for each row. Throws if it can't be run.
 * What it reads through ws_screen is black, and its live values are 0.
 */
export function looker(module: ShaderModule, params: readonly number[], pictures: readonly Mips[], zone: ArrayLike<number>): (at: Lanes, out: number[]) => void {
  const run = evaluator(tape(surfaceOf(module, SURFACE.map(([key]) => key), true), { param: (n) => Number(n) * 4, live: () => 0, attr: () => 0, tex: Number })), own = new Float64Array(32); own.set(params);
  const context = { input: new Float64Array(0) as Lanes, params: own, zone, live: [0], tex: (slot: number, u: number, v: number, a: number, b: number, c: number, d: number, to: Float64Array): void => { const t = pictures[slot]; if (t) t.read(u, v, a, b, c, d, to); else to.fill(1); } };
  return (at, out) => { context.input = at; run(context, out); };
}
