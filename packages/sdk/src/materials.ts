// three.js materials and the zone's own shaders, as the pack's material rows.
import {
  AdditiveBlending, BackSide, DoubleSide, NoBlending, NormalBlending, type Color, type Material as ThreeMaterial, type Texture,
} from 'three';
import { brightness } from './colour.ts';
import { ZoneError } from './errors.ts';
import type { Need } from './geometry.ts';
import type { Material, PackData, ShaderModule, Texture as PackTexture, Vec3 } from './pack.ts';
import type { SurfaceMaterial } from './shader.ts';
import { readTexture } from './texture.ts';

/** Notes something the pack can't hold. Equal reasons are joined into one line. */
export type Lose = (object: string, reason: string) => void;
export interface Lowered { index: number; opacity: number; need: Pick<Need, 'flat' | 'back' | 'uv' | 'extra'> }

interface AnyMaterial extends ThreeMaterial {
  color?: Color; emissive?: Color; emissiveIntensity?: number; roughness?: number; metalness?: number; flatShading?: boolean;
  map?: Texture | null; normalMap?: Texture | null; normalScale?: { x: number; y: number }; wireframe?: boolean; fog?: boolean;
  isMeshStandardMaterial?: boolean; isMeshBasicMaterial?: boolean; isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean; isMeshToonMaterial?: boolean;
  isShaderMaterial?: boolean; isNodeMaterial?: boolean; isSurfaceMaterial?: boolean;
  [key: string]: unknown;
}
const LOST_MAPS = ['roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'lightMap', 'alphaMap', 'bumpMap', 'displacementMap', 'envMap', 'specularMap', 'gradientMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'iridescenceMap', 'anisotropyMap', 'specularColorMap', 'specularIntensityMap'];
const LOST_NUMBERS = ['clearcoat', 'transmission', 'sheen', 'iridescence', 'anisotropy', 'dispersion'];

/**
 * A twin of a material that the pack keeps as its own row. Where two materials meet, the cook holds the border
 * between them in place at every distance. Where only a colour changes inside one material, it does not.
 */
export function apart<M extends ThreeMaterial>(material: M, name: string): M {
  const twin = Object.assign(Object.create(Object.getPrototypeOf(material) as object) as M, material);
  twin.name = name; twin.userData = { ...material.userData, apart: name };
  return twin;
}

/** Leaves the cards of a cut-out material whole, instead of cutting them along what their picture shows. */
export function wholeCards<M extends ThreeMaterial>(material: M): M { material.userData = { ...material.userData, wholeCards: true }; return material; }
/** Cuts the cards of a cut-out material along what their picture shows, also in a build that leaves the others whole. */
export function cutCards<M extends ThreeMaterial>(material: M): M { material.userData = { ...material.userData, cutCards: true }; return material; }

export class MaterialTable {
  readonly materials: Material[] = [];
  readonly textures: PackTexture[] = [];
  readonly shaders: ShaderModule[] = [];
  /** Rows whose cards stay as the author made them. */
  readonly whole = new Set<Material>();
  /** Rows whose cards are to be cut in any build. */
  readonly cut = new Set<Material>();
  #done = [new Map<ThreeMaterial, Lowered>(), new Map<ThreeMaterial, Lowered>()];
  #same = new Map<string, number>();
  #textures = new Map<Texture, number>();
  #data: PackData; #lose: Lose; #rough: boolean;
  constructor(data: PackData, lose: Lose, rough: boolean) { this.#data = data; this.#lose = lose; this.#rough = rough; }

  /** `takes`: whether shade falls on what wears it. What gets the whole sun has a row of its own, so the engine can tell it by its material. */
  add(material: ThreeMaterial, who: string, takes = true): Lowered {
    const done = this.#done[takes ? 0 : 1]; let row = done.get(material);
    if (!row) { row = this.#lower(material as AnyMaterial, who, takes); done.set(material, row); }
    return row;
  }

  shader(module: ShaderModule): number {
    const at = this.shaders.findIndex((s) => s.name === module.name);
    if (at < 0) return this.shaders.push(module) - 1;
    if (this.shaders[at].wgsl !== module.wgsl) throw new ZoneError(`shader '${module.name}'`, 'two different shaders have this name', 'rename one of them');
    return at;
  }

  #texture(texture: Texture, owner: string): number {
    let at = this.#textures.get(texture);
    if (at === undefined) {
      const { rgba, placed, ...rest } = readTexture(texture, owner, (text) => this.#lose('', text));
      const by = placed && { reach: placed.reach, squares: this.#data.add(placed.squares, 10), ...(placed.missing ? { missing: [...placed.missing] as [number, number, number, number] } : {}) };
      const row = { name: texture.name || `texture-${this.textures.length}`, ...rest, rgba: this.#data.add(rgba, 4), ...(by ? { placed: by } : {}) };
      at = this.textures.findIndex((t) => t.rgba.at === row.rgba.at && t.w === row.w && t.h === row.h && t.layers === row.layers && t.srgb === row.srgb && t.wrap === row.wrap && t.exact === row.exact && t.whole === row.whole && JSON.stringify(t.placed) === JSON.stringify(row.placed));
      if (at < 0) at = this.textures.push(row) - 1;
      this.#textures.set(texture, at);
    }
    return at;
  }

  #lower(m: AnyMaterial, who: string, takes: boolean): Lowered {
    const label = `${who}: material '${m.name || m.type}'`;
    if (m.isSurfaceMaterial) return this.#surface(m as unknown as SurfaceMaterial, label, takes);
    const patched = m.onBeforeCompile !== undefined && Object.hasOwn(m, 'onBeforeCompile');
    const standard = m.isMeshStandardMaterial === true, basic = m.isMeshBasicMaterial === true;
    const known = standard || basic || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial;
    if (m.isShaderMaterial || m.isNodeMaterial || patched || !known) {
      const reason = patched ? 'it changes its shader with onBeforeCompile' : m.isShaderMaterial || m.isNodeMaterial ? `it is a ${m.type}, whose code can't be read` : `the pack has no ${m.type}`;
      if (!this.#rough) throw new ZoneError(label, reason, 'port its shader and use surface(shader, settings); zone.swapMaterials() can do that in one place. `wshard build --rough` draws it grey until then');
      this.#lose(who, `material '${m.name || m.type}' is drawn grey, because ${reason}`);
    }
    for (const name of LOST_MAPS) if (m[name]) this.#lose(who, `material '${m.name || m.type}' loses its ${name}`);
    for (const name of LOST_NUMBERS) if (typeof m[name] === 'number' && m[name] > 0) this.#lose(who, `material '${m.name || m.type}' loses its ${name}`);
    if (m.wireframe) this.#lose(who, `material '${m.name || m.type}' is drawn solid, not as wires`);
    if (m.isMeshToonMaterial || m.isMeshPhongMaterial) this.#lose(who, `material '${m.name || m.type}' loses its ${m.isMeshToonMaterial ? 'cartoon steps' : 'shine'} and becomes matte`);
    if (m.normalMap && m.normalScale && (m.normalScale.x !== 1 || m.normalScale.y !== 1)) this.#lose(who, `material '${m.name || m.type}' has its normalMap at full strength`);

    const color: Vec3 = known && m.color ? [m.color.r, m.color.g, m.color.b] : [0.18, 0.18, 0.18];
    const strength = m.emissiveIntensity ?? 1, emissive: Vec3 = m.emissive ? [m.emissive.r * strength, m.emissive.g * strength, m.emissive.b * strength] : [0, 0, 0];
    if (basic && (m.map || m.vertexColors)) this.#lose(who, `material '${m.name || m.type}' ignores light in three.js, and is lit here because it has a ${m.map ? 'map' : 'colour on each point'}`);
    const unlit = basic && !m.map && !m.vertexColors, map = known ? m.map : null, normal = known ? m.normalMap : null;
    const uvOf = (t: Texture): Need['uv'] => { if (t.matrixAutoUpdate) t.updateMatrix(); return { channel: t.channel, matrix: [...t.matrix.elements] }; };
    const uv = map ? uvOf(map) : normal ? uvOf(normal) : null;
    if (map && normal && JSON.stringify(uvOf(normal)) !== JSON.stringify(uv)) this.#lose(who, `material '${m.name || m.type}' uses its map's repeat and offset for its normalMap too`);

    const opacity = m.transparent ? m.opacity : 1;
    const index = this.#push({
      name: m.name || `${m.type}-${this.materials.length}`, side: m.side === DoubleSide ? 'double' : 'front', ...this.#alpha(m, who), ...(m.fog === false ? { fog: false as const } : {}), ...(takes ? {} : { takesShade: false as const }),
      standard: {
        color: unlit ? [0, 0, 0] : color, rough: standard ? m.roughness! : 1, metal: standard ? m.metalness! : 0, emissive: unlit ? color : emissive,
        ...(map ? { map: this.#texture(map, label) } : {}), ...(normal ? { normal: this.#texture(normal, label) } : {}), vertexColor: known === true && m.vertexColors,
      },
    }, m);
    return { index, opacity, need: { flat: m.flatShading === true, back: m.side === BackSide, uv: uv ?? { channel: 0, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, extra: [] } };
  }

  #alpha(m: AnyMaterial, who: string): Pick<Material, 'alpha' | 'cutoff'> {
    if (m.transparent) {
      if (m.blending === AdditiveBlending) return { alpha: 'add' };
      if (m.blending !== NormalBlending && m.blending !== NoBlending) this.#lose(who, `material '${m.name || m.type}' blends in the ordinary way`);
      if (m.blending !== NoBlending) return { alpha: 'blend' };
    }
    return m.alphaTest > 0 ? { alpha: 'mask', cutoff: m.alphaTest } : { alpha: 'opaque' };
  }

  #surface(m: SurfaceMaterial, label: string, takes: boolean): Lowered {
    const { module } = m.shader, look = m.look, alpha = look.alpha ?? 'opaque';
    const index = this.#push({
      name: m.name, side: look.side === 'double' ? 'double' : 'front', alpha, ...(alpha === 'mask' ? { cutoff: look.cutoff ?? 0.5 } : {}),
      ...(look.screen ? { screen: look.screen } : {}), ...(look.fog === false ? { fog: false as const } : {}), ...(look.painted === false ? { painted: false as const } : {}), ...(takes ? {} : { takesShade: false as const }), ...(look.ownLight ? { ownLight: true as const } : {}),
      surface: { shader: this.shader(module), params: m.values, textures: m.pictures.map((t) => this.#texture(t, label)) },
      ...(look.far ? { far: { look: look.far.look, turns: m.shader.textures.map((name) => look.far!.turns[name] ?? 0) } } : {}),
    }, m);
    return { index, opacity: 1, need: { flat: false, back: look.side === 'back', uv: { channel: 0, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, extra: module.usesExtra } };
  }

  /** Equal rows are stored once, whatever they are called, unless one was set apart. */
  #push(row: Material, from: ThreeMaterial): number {
    const { wholeCards: whole = false, cutCards: cut = false } = from.userData as { wholeCards?: boolean; cutCards?: boolean }, key = JSON.stringify({ ...row, name: (from.userData as { apart?: string }).apart ?? '', whole, cut });
    if (whole && cut) throw new ZoneError(`material '${row.name}'`, 'it is marked with cutCards and with wholeCards', 'take one of the two away');
    let at = this.#same.get(key);
    if (at === undefined) { at = this.materials.push(row) - 1; this.#same.set(key, at); if (whole) this.whole.add(row); if (cut) this.cut.add(row); }
    return at;
  }
}

/** The brightest of several lights, for choosing a space's one sun. */
export const brightest = <T extends { color: Vec3 }>(list: readonly T[]): T | undefined => list.reduce<T | undefined>((best, l) => (!best || brightness(l.color) > brightness(best.color) ? l : best), undefined);
