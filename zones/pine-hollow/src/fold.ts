// Many of the room's materials are one picture in several tints, or no picture at all. A model has one material, so each tint would be a heap
// of its own in every place. Here the tint, the shine and the lamp light go onto the points, and one material is left for all of them.
import { Color, DoubleSide, type BufferGeometry, type Material, type MeshBasicMaterial, type MeshStandardMaterial, type Texture } from 'three';
import type { SurfaceMaterial } from '@engine2/sdk';
import { kitMaterial, plainMaterial } from '../shaders/kit.ts';

/** What a heap's points get in place of a material's own settings. */
export interface Folded { material: Material; /** By a source's points: numbers for each attribute of the heap. */ point(g: BufferGeometry, i: number, name: string): number[]; /** The heap's attributes, given the source's. */ names(own: readonly string[]): string[] }
const SIZE: Record<string, number> = { position: 3, normal: 3, uv: 2, color: 4, aLampLit: 3, aGlow: 4 };
export const sizeOf = (g: BufferGeometry, name: string): number => g.getAttribute(name)?.itemSize ?? SIZE[name] ?? 1;
const at = (g: BufferGeometry, i: number, name: string, other: readonly number[]): number[] => { const a = g.getAttribute(name); return a ? Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)) : [...other]; };

const kits = new Map<string, SurfaceMaterial>(), plains = new Map<boolean, SurfaceMaterial>(), known = new Map<Material, Folded | null>();
/** The material that stands for this one and its like; null: it stays what it is. */
export function fold(m: Material): Folded | null { let f = known.get(m); if (f === undefined) known.set(m, (f = make(m))); return f; }

function make(m: Material): Folded | null {
  const ours = m as unknown as SurfaceMaterial;
  if (ours.isSurfaceMaterial) {
    const set = (name: string): number[] => { const s = ours.shader.params.find((q) => q.name === name)!; return ours.values.slice(s.at, s.at + s.size); }, what = ours.shader.module.name;
    if (what === 'pine_kit') {
      const [map, nra] = ours.pictures as [Texture, Texture], [rough] = set('rough'), [metal] = set('metal'), [keep] = set('keep'), tint = set('tint'), word = m.name.split(' ')[0]!, key = [word, map.uuid, nra.uuid, rough, metal, keep].join();
      let one = kits.get(key); if (!one) kits.set(key, (one = kitMaterial(`${word} in all tints`, { map, nra, tint: new Color(1, 1, 1), rough: rough!, metal: metal!, keep: keep! })));
      return tinted(one as unknown as Material, tint);
    }
    if (what === 'pine_lamplit' && set('pictured')[0] === 0) return bare(m, set('tint'), set('shine'), set('rough')[0]!, set('metal')[0]!, true);
    return null;
  }
  const s = m as MeshStandardMaterial & MeshBasicMaterial; if (s.map || s.transparent || s.alphaTest > 0 || s.normalMap || s.emissiveMap || m.userData.kind) return null;
  if (s.isMeshBasicMaterial) return bare(m, [0, 0, 0], s.color.toArray(), 1, 0, false);
  if (s.isMeshStandardMaterial) return bare(m, s.color.toArray(), s.emissive.clone().multiplyScalar(s.emissiveIntensity).toArray(), s.roughness, s.metalness, false);
  return null;
}
const tinted = (material: Material, tint: number[]): Folded => ({
  material, names: (own) => [...new Set([...own, 'color'])],
  point: (g, i, name) => { if (name !== 'color') return at(g, i, name, new Array(SIZE[name] ?? 1).fill(0)); const [r, gr, b, a = 1] = at(g, i, name, [1, 1, 1, 1]); return [r! * tint[0]!, gr! * tint[1]!, b! * tint[2]!, a]; },
});
/** No picture: its colour is on the points, and in `aGlow` what shines by itself or in the light of the lamps, and how rough it is. */
function bare(m: Material, tint: number[], shine: number[], rough: number, metal: number, lit: boolean): Folded {
  const double = m.side === DoubleSide || (m as unknown as SurfaceMaterial).look?.side === 'double'; let one = plains.get(double); if (!one) plains.set(double, (one = plainMaterial(double)));
  const colours = lit || (m as MeshStandardMaterial).vertexColors;
  return {
    material: one as unknown as Material, names: () => ['position', 'normal', 'uv', 'color', 'aGlow'],
    point: (g, i, name) => {
      if (name === 'uv') return [metal, 0]; if (name === 'position' || name === 'normal') return at(g, i, name, [0, 1, 0]);
      const c = !lit && colours && (m as MeshBasicMaterial).isMeshBasicMaterial ? [1, 1, 1] : colours && !lit ? at(g, i, 'color', [1, 1, 1]) : [1, 1, 1], a = tint.map((v, k) => v * c[k]!); if (name === 'color') return [...a, 1];
      const l = lit ? at(g, i, 'aLampLit', [0, 0, 0]) : [0, 0, 0], all = (l[0]! + l[1]! + l[2]!) * 0.3333;
      return [...a.map((v, k) => v * (all * [1.12, 0.9, 0.66][k]! * 0.7 + l[k]! * 0.3) / (1 + all * 0.5) * 0.6 + shine[k]!), rough];
    },
  };
}
