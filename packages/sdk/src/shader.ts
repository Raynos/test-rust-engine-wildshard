// A zone's own shaders. `packages/shader` turns graphs into the same `Shader` shape; `wgsl()` takes hand-written code.
import { createHash } from 'node:crypto';
import { Color, DoubleSide, FrontSide, Material, Texture, type ColorRepresentation } from 'three';
import { linear } from './colour.ts';
import { ZoneError } from './errors.ts';
import { forGraphics } from './graphics.ts';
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
  /**
   * Those of `extra` that name a kind, such as the number of the picture to read, where a number between two of them means
   * something else. The cook then lays no triangle from one kind to another, in any step. It costs triangles where many meet.
   */
  kinds?: readonly string[];
  /** The farthest `move_` ever moves a point, in metres. */
  maxOffset?: number;
  /**
   * `'own look'`: its `move_` brings the thing out of sight, say a window front into its wall, before the zone's own look
   * gives way to the painted one, and past that the engine draws nothing of it. Without this word it comes back there, for
   * the painted look stands still. `ws_own_look()` says where that is, in metres from the eye: about 160 on a large
   * screen, 45 in a small window. Be done at nine tenths of it. What stays behind must show the same picture from there on.
   */
  ends?: 'own look';
  /**
   * The engine gives it no highlight, so sun, lamps and sky light it as they light a MeshLambertMaterial. Without this even
   * `rough: 1.0` has a dull sheen towards a low sun. Its `rough` and `metal` then do nothing. It holds for all its materials.
   *
   * `true` for what has no shine at all, near or far. A shader that has a shine of its own, in `glow`, loses it where the
   * painted look takes over, since a stored colour is the same from every side. `{ far: 1.2 }` gives that look a dull one of
   * so much roughness instead, 0.06 to 1.88 in 16ths: compare it with the original towards the sun and beside it. Not for loose leaves,
   * nor with alpha 'mask'.
   */
  matt?: true | { far: number };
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

/** What says in a shader's own text that it is matt, and how its painted look is finished: crates/format/src/far.rs. */
const mattText = (name: string, finish: number): string => `const ws_matt_${name} = ${finish}u;`;
/** And that its thing ends where its own look does. */
const endsText = (name: string): string => `const ws_ends_${name} = 1u;`;

/** Checks a module the way the cook will need it, whoever made it. */
export function checkModule(module: ShaderModule): void {
  checkText(module, false);
  const [dear, cheap] = [false, true].map((low) => forGraphics(module.wgsl, low));
  if (/\/\*ws_(high|low)/.test(dear + cheap)) throw new ZoneError(`shader '${module.name}'`, 'it has a mark of high() without its other half', 'write it with high(code, low)');
  if (dear === cheap) return;
  checkText(module, true);
  const moves = (code: string): string => { const f = functions(strip(code)); return f ? reached(f.parts, [`move_${module.name}`]).join('\n') : ''; };
  if (moves(dear) !== moves(cheap)) throw new ZoneError(`shader '${module.name}'`, 'its points move otherwise in low graphics', 'leave high() out of move_ and what it calls: how far things move is proved once');
}
function checkText(module: ShaderModule, low: boolean): void {
  const who = `shader '${module.name}'${low ? ' in low graphics' : ''}`, code = strip(forGraphics(module.wgsl, low));
  const fail = (reason: string, fix: string): never => { throw new ZoneError(who, reason, fix); };
  if (!/^[a-z][a-z0-9_]*$/.test(module.name)) fail('its name is not usable in WGSL', 'use small letters, digits and _, starting with a letter');
  if (!new RegExp(`\\bfn\\s+surface_${module.name}\\s*\\(`).test(code)) fail(`it has no fn surface_${module.name}`, `write fn surface_${module.name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface`);
  const moves = new RegExp(`\\bfn\\s+move_${module.name}\\s*\\(`).test(code);
  if (moves !== module.maxOffset > 0) {
    fail(moves ? 'it moves points but maxOffset is 0' : 'maxOffset is set but it moves no points', moves ? 'set maxOffset to the farthest move in metres' : `add fn move_${module.name}, or leave maxOffset out`);
  }
  // (the cook holds the same two numbers: crates/cook/src/shader.rs. Above 1,200 the zone has to ask: `budget` in defineZone())
  if (module.nodes > 1600) fail(`it takes ${module.nodes} steps, and the most is 1600`, 'share repeated sums in a helper, write tables as arrays of plain numbers, or paint what never changes into a texture');
  if (module.textures > 16) fail(`it reads ${module.textures} textures, and the most is 16`, 'put several pictures into one');
  if (module.maxOffset > 2) fail(`it moves points ${module.maxOffset} m, and the most is 2 m`, 'make the thing a mover');
  for (const [pattern, fix] of BANNED) { const hit = pattern.exec(code); if (hit) fail(`it uses ${hit[0].trim()}`, fix); }
  const taken = /\b(?:const|let|var|struct|alias)\s+(ws_\w+)/.exec(code.replace(new RegExp(`\\bconst ws_(matt|ends)_${module.name} = \\d+u;`, 'g'), ''));
  if (taken) fail(`it calls something ${taken[1]}, and names with ws_ belong to the engine`, `call it ${module.name}_${taken[1].slice(3)}`);
  for (const [, fn] of code.matchAll(/\bfn\s+(\w+)/g)) {
    if (fn !== `surface_${module.name}` && fn !== `move_${module.name}` && fn !== `far_${module.name}` && fn !== `haze_${module.name}` && !fn.startsWith(`${module.name}_`)) fail(`its helper ${fn} could clash with another shader's`, `call it ${module.name}_${fn}`);
  }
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

/** Every function of a text without comments, by its name, and what stands between them. */
function functions(code: string): { parts: Map<string, string>; rest: string } | undefined {
  const parts = new Map<string, string>();
  let rest = '', at = 0;
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    if (m.index < at) continue;
    let end = code.indexOf('{', m.index), deep = 1;
    if (end < 0) return undefined;
    while (deep > 0 && ++end < code.length) deep += code[end] === '{' ? 1 : code[end] === '}' ? -1 : 0;
    rest += code.slice(at, m.index); at = end + 1; parts.set(m[1], code.slice(m.index, at));
  }
  return { parts, rest: rest + code.slice(at) };
}
/** Those of them that these call, and they themselves. */
function reached(parts: ReadonlyMap<string, string>, left: string[]): string[] {
  const used = new Set<string>();
  for (let fn = left.pop(); fn !== undefined; fn = left.pop()) {
    const text = parts.get(fn);
    if (text === undefined || used.has(fn)) continue;
    used.add(fn); left.push(...(text.match(/\w+(?=\s*\()/g) ?? []));
  }
  return [...parts].filter(([fn]) => used.has(fn)).map(([, text]) => text);
}

/**
 * What a shader's own pipeline runs close by. `far_<name>` runs in one of its own, and in this one only over the last
 * third of the own shader's reach, so it doesn't count here, nor does a helper that only it calls. Code without it
 * stays as it is.
 */
function near(name: string, code: string, roots = [`surface_${name}`, `move_${name}`]): string {
  if (!new RegExp(`\\bfn\\s+(far|haze)_${name}\\s*\\(`).test(code)) return code;
  const f = functions(code);
  return f ? f.rest + reached(f.parts, roots).join('\n') : code;
}

const steps = (code: string): number => (code.match(/[-+*/%](?![=>])|\b[a-z]\w*\s*\(|[<>]=?|&&|\|\|/g) ?? []).length;
/** 31 for no highlight, or how rough in 16ths. */
function finishOf(who: string, matt: true | { far: number }): number {
  if (matt === true) return 31;
  if (!(matt.far >= 0.06 && matt.far <= 1.88)) throw new ZoneError(who, `matt.far is ${matt.far}`, 'give a roughness from 0.06 to 1.88, or matt: true for no highlight at all');
  return Math.max(1, Math.round(matt.far * 16));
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
  }).trim() + (options.matt ? `\n// It gets no highlight, and its painted look is finished so: crates/format/src/far.rs.\n${mattText(options.name, finishOf(who, options.matt))}` : '')
    + (options.ends ? `\n// Nothing of it is drawn past its own look: crates/format/src/far.rs.\n${endsText(options.name)}` : '');
  const plain = strip(code);
  const module: ShaderModule = {
    name: options.name, wgsl: code, hash: createHash('sha256').update(code).digest('hex'),
    nodes: options.nodes ?? steps(near(options.name, plain)),
    textures: textures.length, maxOffset: options.maxOffset ?? 0, usesExtra: [...(options.extra ?? [])], ...(options.kinds?.length ? { kinds: [...options.kinds] } : {}), animated: /\.time\b|\bws_live\b/.test(plain),
  };
  if (options.ends && !new RegExp(`\\bfn\\s+move_${options.name}\\s*\\(`).test(plain)) throw new ZoneError(who, "it says ends: 'own look' and moves nothing", `write move_${options.name}, which brings the thing out of sight before ws_own_look() metres`);
  const lost = options.kinds?.find((k) => !options.extra?.includes(k));
  if (lost !== undefined) throw new ZoneError(who, `'${lost}' in kinds is no extra point data of its`, 'name only what extra names');
  checkModule(module);
  // (as in crates/cook/src/shader.rs)
  const haze = new RegExp(`\\bfn\\s+haze_${options.name}\\s*\\(`).test(plain) ? steps(near(options.name, plain, [`haze_${options.name}`])) : 0;
  if (haze > 150) throw new ZoneError(who, `its haze takes ${haze} steps, and the most is 150`, 'every shader of the zone carries it: paint what never changes into a texture');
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
   * Wears its shader in Low graphics too, where solid things are painted instead: for what is nothing without it, such as
   * the sea's underside. On a phone each such shader costs time in every frame, so only say it where one looks. What is
   * cut out or seen through needs no word.
   */
  painted?: false;
  /**
   * `alpha: 'mask'` only: what stands there until the shader is ready, in the first seconds of a visit. Without a word the holes are where its first
   * picture is clear, and if that picture repeats, nothing stands there. `whole`: as if nothing were cut out, right for a fence or a
   * lattice. `nothing`: right for what would be a slab without its holes, such as strewn leaves.
   */
  meanwhile?: 'nothing' | 'whole';
  /**
   * The shader works out its own light, sun and sky and lamps, from pictures of its own, and returns it finished. The cook then
   * stores none for it: `p.sun` and `p.sky` are 1, but where the page's own picture of the sun is nearer. Large faces are
   * then no longer cut where a shadow falls on them, which can be most of a city's triangles.
   * The painted look has the zone's shade all the same: for it the cook tells the shader in `p.sun` how much sun gets to each corner.
   */
  ownLight?: true;
  /**
   * Keeps its picture far away, where all else wears the painted look: cracks and beds of a mesa, say. The shader then
   * also has `far_<name>(p, m, z) -> Far`. A zone may have two such looks: materials with the same `look` share the first
   * one's numbers. `turns`: for each texture that `far_` reads, one of the shader's first six, the fewest times it lays
   * it on a metre. The far picture has no holes. A material with `alpha: 'mask'` may keep one only with `whole`: its author
   * says that nothing is cut out of it any more where that picture begins, 160 m from the eye. Only the zone's own test can
   * check that: a stand-in that dissolves near by, say, must have done so before.
   */
  far?: { look: string; turns: Record<string, number>; whole?: true };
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
    if (look.meanwhile && look.alpha !== 'mask') throw new ZoneError(`shader '${shader.module.name}'`, `its material says '${look.meanwhile}' for meanwhile, and nothing is cut out of it`, "leave meanwhile out, or say alpha: 'mask'");
    if (look.meanwhile && pictures.length > 15) throw new ZoneError(`shader '${shader.module.name}'`, 'its material says meanwhile and has sixteen textures', 'only fifteen leave room for that word');
    if (look.far) {
      const who = `shader '${shader.module.name}'`, bad = Object.entries(look.far.turns).find(([name, t]) => !(t > 0 && t <= 1000) || !shader.textures.slice(0, 6).includes(name));
      if (!new RegExp(`\\bfn\\s+far_${shader.module.name}\\s*\\(`).test(strip(shader.module.wgsl))) throw new ZoneError(who, `its material keeps its picture far away, and it has no fn far_${shader.module.name}`, `write fn far_${shader.module.name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far`);
      if (bad) throw new ZoneError(who, `far.turns says ${bad[1]} for '${bad[0]}'`, 'give each of its first six textures that far_ reads a number above 0 and up to 1000');
      if (look.alpha === 'mask' && !look.far.whole) throw new ZoneError(who, 'its material keeps its picture far away and is not opaque', 'leave far out, or say whole: true in it if nothing is cut out of it from 160 m on');
      if ((look.alpha ?? 'opaque') !== 'opaque' && look.alpha !== 'mask') throw new ZoneError(who, 'its material keeps its picture far away and is not opaque', 'leave far out');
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
