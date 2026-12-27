// A zone's own shaders. `packages/shader` turns graphs into the same `Shader` shape; `wgsl()` takes hand-written code.
import { createHash } from 'node:crypto';
import { Color, DoubleSide, FrontSide, Material, Texture, type ColorRepresentation } from 'three';
import { linear } from './colour.ts';
import { ZoneError } from './errors.ts';
import type { ShaderModule } from './pack.ts';

/** Where one setting sits in the 32 numbers a material hands its shader. */
export interface ParamSlot { name: string; at: number; size: 1 | 2 | 3 | 4; colour?: boolean; value: number[] }
/** A ready shader: the contract's module, and the names of its settings and textures. */
export interface Shader { module: ShaderModule; params: ParamSlot[]; textures: string[] }

export type ParamValue = number | string | Color | readonly number[] | LiveValue;
/** A number the running game can change. As a shader setting it becomes its index, for `ws_live(u32($name))`. */
export class LiveValue {
  readonly name: string; readonly value: number; readonly index: number;
  constructor(name: string, value: number, index: number) { this.name = name; this.value = value; this.index = index; }
}

export interface WgslOptions {
  /** Small letters, digits and _. The code must define `surface_<name>`, and `move_<name>` if it moves points. */
  name: string;
  /** WGSL for docs/architecture.md section 5. `$speed` becomes the place of the setting or texture called speed. */
  code: string;
  /** Settings and their usual values: a number, a list of 2 to 4 numbers, or a colour such as '#2a5f66'. */
  params?: Record<string, ParamValue>;
  textures?: readonly string[];
  /** Extra point data the shader reads as `extra`, in order; at most four numbers together. */
  extra?: readonly string[];
  /** The farthest `move_` ever moves a point, in metres. */
  maxOffset?: number;
  /** Rough count of steps; counted from the code if left out. */
  nodes?: number;
}

const strip = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const BANNED: [RegExp, string][] = [
  [/@(group|binding|vertex|fragment|compute)\b/, 'bindings and entry points belong to the engine'],
  [/\bdiscard\b/, 'discard is not allowed; return alpha 0 with alpha: \'mask\''],
  [/\b(dpdx|dpdy|fwidth)\w*\s*\(/, 'derivatives are not allowed; use p.ddx_uv, p.ddy_uv or p.dist'],
  [/\btexture(Sample|Load|Store)\w*\s*\(/, 'read textures with ws_tex(m, $name, uv, p.ddx_uv, p.ddy_uv)'],
  [/\bvar\s*<\s*(storage|uniform|workgroup)/, 'buffers belong to the engine'],
];

/** The most steps a shader may take. */
export const MOST_STEPS = 1200;
/** Those that may take more, each by its zone and name, and why. (the cook holds the same list: crates/cook/src/shader.rs) */
export const LONGER: readonly { zone: string; shader: string; most: number; why: string }[] = [
  { zone: 'driftwood', shader: 'land', most: 1600, why: 'its cliffs are painted stone by stone from the room\'s five drawings, on the same sheet as sand, turf and quay' },
];

/** Checks a module the way the cook will need it, whoever made it. Whose zone it is shows when the pack is written: `checkSteps`. */
export function checkModule(module: ShaderModule): void {
  const who = `shader '${module.name}'`, code = strip(module.wgsl);
  const fail = (reason: string, fix: string): never => { throw new ZoneError(who, reason, fix); };
  if (!/^[a-z][a-z0-9_]*$/.test(module.name)) fail('its name is not usable in WGSL', 'use small letters, digits and _, starting with a letter');
  if (!new RegExp(`\\bfn\\s+surface_${module.name}\\s*\\(`).test(code)) fail(`it has no fn surface_${module.name}`, `write fn surface_${module.name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface`);
  const moves = new RegExp(`\\bfn\\s+move_${module.name}\\s*\\(`).test(code);
  if (moves !== module.maxOffset > 0) {
    fail(moves ? 'it moves points but maxOffset is 0' : 'maxOffset is set but it moves no points', moves ? 'set maxOffset to the farthest move in metres' : `add fn move_${module.name}, or leave maxOffset out`);
  }
  // (the cook holds the same two numbers: crates/cook/src/shader.rs)
  const most = LONGER.find((l) => l.shader === module.name)?.most ?? MOST_STEPS;
  if (module.nodes > most) fail(`it takes ${module.nodes} steps, and the most is ${most}`, 'share repeated sums in a helper, write tables as arrays of plain numbers, or paint what never changes into a texture');
  if (module.textures > 16) fail(`it reads ${module.textures} textures, and the most is 16`, 'put several pictures into one');
  if (module.maxOffset > 2) fail(`it moves points ${module.maxOffset} m, and the most is 2 m`, 'make the thing a mover');
  for (const [pattern, fix] of BANNED) { const hit = pattern.exec(code); if (hit) fail(`it uses ${hit[0].trim()}`, fix); }
  for (const [, fn] of code.matchAll(/\bfn\s+(\w+)/g)) {
    if (fn !== `surface_${module.name}` && fn !== `move_${module.name}` && fn !== `far_${module.name}` && !fn.startsWith(`${module.name}_`)) fail(`its helper ${fn} could clash with another shader's`, `call it ${module.name}_${fn}`);
  }
}

/** A shader may only be longer than all others in the zone that `LONGER` names. */
export function checkSteps(zone: string, name: string, nodes: number): void {
  const most = LONGER.find((l) => l.zone === zone && l.shader === name)?.most ?? MOST_STEPS;
  if (nodes > most) throw new ZoneError(`shader '${name}'`, `it takes ${nodes} steps, and the most is ${most}`, 'share repeated sums in a helper, write tables as arrays of plain numbers, or paint what never changes into a texture');
}

function slotsFor(who: string, params: Record<string, ParamValue>): ParamSlot[] {
  const slots: ParamSlot[] = [];
  let at = 0;
  for (const [name, given] of Object.entries(params)) {
    const { value, colour } = numbers(who, name, given), size = value.length as ParamSlot['size'];
    if ((at % 4) + size > 4) at = Math.ceil(at / 4) * 4;     // a vector never crosses into the next vec4f
    slots.push({ name, at, size, value, ...(colour ? { colour } : {}) });
    at += size;
  }
  if (at > 32) throw new ZoneError(who, `its settings need ${at} numbers, and the most is 32`, 'join some settings, or make fixed ones constants in the code');
  return slots;
}

function numbers(who: string, name: string, given: ParamValue): { value: number[]; colour: boolean } {
  const colour = typeof given === 'string' || given instanceof Color;
  const value = colour ? linear(given as ColorRepresentation) : typeof given === 'number' ? [given] : given instanceof LiveValue ? [given.index] : [...given];
  if (value.length < 1 || value.length > 4 || !value.every(Number.isFinite)) throw new ZoneError(who, `setting '${name}' is not 1 to 4 ordinary numbers`, 'give a number, a list of 2 to 4 numbers, or a colour');
  return { value, colour };
}

/**
 * What a shader's own pipeline runs. `far_<name>` runs in one of its own, so it doesn't count here, nor does a helper
 * that only it calls. Code without it stays as it is.
 */
function near(name: string, code: string): string {
  if (!new RegExp(`\\bfn\\s+far_${name}\\s*\\(`).test(code)) return code;
  const parts = new Map<string, string>();
  let rest = '', at = 0;
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    if (m.index < at) continue;
    let end = code.indexOf('{', m.index), deep = 1;
    if (end < 0) return code;
    while (deep > 0 && ++end < code.length) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    rest += code.slice(at, m.index); at = end + 1; parts.set(m[1], code.slice(m.index, at));
  }
  const used = new Set<string>(), left = [`surface_${name}`, `move_${name}`];
  for (let fn = left.pop(); fn !== undefined; fn = left.pop()) {
    const text = parts.get(fn);
    if (text === undefined || used.has(fn)) continue;
    used.add(fn); left.push(...(text.match(/\w+(?=\s*\()/g) ?? []));
  }
  return rest + code.slice(at) + [...parts].filter(([fn]) => used.has(fn)).map(([, text]) => text).join('\n');
}

/** Makes a shader from hand-written WGSL. */
export function wgsl(options: WgslOptions): Shader {
  const who = `shader '${options.name}'`, params = slotsFor(who, options.params ?? {}), textures = [...(options.textures ?? [])];
  const code = options.code.replace(/\$([A-Za-z_]\w*)/g, (_all, name: string) => {
    const slot = params.find((p) => p.name === name);
    if (slot) return `m.p[${slot.at >> 2}].${'xyzw'.slice(slot.at & 3, (slot.at & 3) + slot.size)}`;
    const index = textures.indexOf(name);
    if (index >= 0) return `${index}u`;
    throw new ZoneError(who, `$${name} is neither one of its settings nor one of its textures`, `add ${name} to params or textures`);
  }).trim();
  const plain = strip(code);
  const module: ShaderModule = {
    name: options.name, wgsl: code, hash: createHash('sha256').update(code).digest('hex'),
    nodes: options.nodes ?? (near(options.name, plain).match(/[-+*/%](?![=>])|\b[a-z]\w*\s*\(|[<>]=?|&&|\|\|/g) ?? []).length,
    textures: textures.length, maxOffset: options.maxOffset ?? 0, usesExtra: [...(options.extra ?? [])], animated: /\.time\b|\bws_live\b/.test(plain),
  };
  checkModule(module);
  return { module, params, textures };
}

export interface SurfaceOptions {
  name?: string;
  side?: 'front' | 'double' | 'back';
  alpha?: 'opaque' | 'mask' | 'blend' | 'add';
  /** With alpha 'mask': points whose alpha is below this are not drawn. */
  cutoff?: number;
  /** Declares water and glass: 'refract' reads the picture behind it, 'mirror' is a flat mirror. */
  screen?: 'refract' | 'mirror';
  /** The shader does its own fog, so the engine adds none. */
  fog?: false;
  /**
   * Keeps its picture far away, where all else wears the painted look: cracks and beds of a mesa, say. The shader then
   * also has `far_<name>(p, m, z) -> Far`. A zone may have two such looks: materials with the same `look` share the first
   * one's numbers. `turns`: for each texture that `far_` reads, one of the shader's first six, the fewest times it lays
   * it on a metre.
   */
  far?: { look: string; turns: Record<string, number> };
}

/** A three.js material that carries one of the zone's own shaders. */
export class SurfaceMaterial extends Material {
  readonly isSurfaceMaterial = true;
  readonly shader: Shader;
  readonly values: number[];
  readonly pictures: Texture[];
  readonly look: SurfaceOptions;
  constructor(shader: Shader, values: number[], pictures: Texture[], look: SurfaceOptions) {
    super();
    if (/\bws_screen\b/.test(strip(shader.module.wgsl)) && !look.screen) {
      throw new ZoneError(`shader '${shader.module.name}'`, 'it calls ws_screen, and its material does not say which picture it reads', "add screen: 'refract' or 'mirror' to surface()'s last argument");
    }
    if (look.far) {
      const who = `shader '${shader.module.name}'`, bad = Object.entries(look.far.turns).find(([name, t]) => !(t > 0 && t <= 1000) || !shader.textures.slice(0, 6).includes(name));
      if (!new RegExp(`\\bfn\\s+far_${shader.module.name}\\s*\\(`).test(strip(shader.module.wgsl))) throw new ZoneError(who, `its material keeps its picture far away, and it has no fn far_${shader.module.name}`, `write fn far_${shader.module.name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far`);
      if (bad) throw new ZoneError(who, `far.turns says ${bad[1]} for '${bad[0]}'`, 'give each of its first six textures that far_ reads a number above 0 and up to 1000');
      if ((look.alpha ?? 'opaque') !== 'opaque') throw new ZoneError(who, 'its material keeps its picture far away and is not opaque', 'leave far out');
    }
    this.type = 'SurfaceMaterial';
    this.shader = shader; this.values = values; this.pictures = pictures; this.look = look;
    this.name = look.name ?? shader.module.name;
    this.side = look.side === 'double' ? DoubleSide : FrontSide;
  }
}

/**
 * A material from a shader and its settings. Settings go by name; ones you leave out keep the shader's usual value.
 * A bare ShaderModule also works, with its numbers and textures given as plain lists.
 */
export function surface(shader: Shader, settings?: Record<string, ParamValue | Texture>, look?: SurfaceOptions): SurfaceMaterial;
export function surface(module: ShaderModule, settings?: { params?: readonly number[]; textures?: readonly Texture[] }, look?: SurfaceOptions): SurfaceMaterial;
export function surface(given: Shader | ShaderModule, settings: object = {}, look: SurfaceOptions = {}): SurfaceMaterial {
  if (!('module' in given)) {
    const { params = [], textures = [] } = settings as { params?: readonly number[]; textures?: readonly Texture[] };
    const who = `shader '${given.name}'`;
    checkModule(given);
    if (params.length > 32 || !params.every(Number.isFinite)) throw new ZoneError(who, 'its params are not at most 32 ordinary numbers', 'check the list');
    if (textures.length !== given.textures) throw new ZoneError(who, `it reads ${given.textures} textures and got ${textures.length}`, 'give one texture for each');
    const slots = [{ name: 'params', at: 0, size: 1 as const, value: [] }];
    return new SurfaceMaterial({ module: given, params: slots, textures: textures.map((_, i) => String(i)) }, [...params], [...textures], look);
  }
  const who = `shader '${given.module.name}'`, left = new Map(Object.entries(settings));
  checkModule(given.module);
  const values: number[] = [];
  for (const slot of given.params) {
    const set = left.get(slot.name);
    left.delete(slot.name);
    const { value } = set === undefined ? slot : numbers(who, slot.name, set as ParamValue);
    if (value.length !== slot.size) throw new ZoneError(who, `setting '${slot.name}' takes ${slot.size} numbers and got ${value.length}`, 'match the shape of its usual value');
    while (values.length < slot.at) values.push(0);
    for (let i = 0; i < slot.size; i++) values[slot.at + i] = value[i];
  }
  const pictures = given.textures.map((name) => {
    const texture = left.get(name);
    left.delete(name);
    if (!(texture as Texture | undefined)?.isTexture) throw new ZoneError(who, `texture '${name}' is missing`, `pass { ${name}: image('...') }`);
    return texture as Texture;
  });
  if (left.size > 0) {
    const known = [...given.params.map((p) => p.name), ...given.textures];
    throw new ZoneError(who, `it has no setting called '${[...left.keys()].join("', '")}'`, known.length ? `it knows: ${known.join(', ')}` : 'it has no settings at all');
  }
  return new SurfaceMaterial(given, values, pictures, look);
}
