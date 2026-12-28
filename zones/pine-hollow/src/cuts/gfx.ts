// Cut: the renderer. The world only wants materials and the light's direction, so a patched material here remembers what
// it asked for (its GLSL, its settings) and src/convert.ts gives it one of our own shaders.
import * as THREE from 'three';
import { pixelsOf, waiting } from './browser.ts';

export const SUN_DIR = new THREE.Vector3(0.46, 0.56, -0.79).normalize();
export const SUN_COLOR = new THREE.Color(1.0, 0.78, 0.52);
export const shared = {
  uTime: { value: 0 }, uCanopy: { value: null as THREE.Texture | null }, uCanopyScale: { value: new THREE.Vector4(1 / 660, 0.5, 0, 0) },
  uWind: { value: new THREE.Vector4(1, 0, 0.35, 0) }, uWet: { value: 0 }, uSoil: { value: 0.55 }, uCloud: { value: 0.18 }, uIndoors: { value: 0 }, uSight: { value: new THREE.Vector4(0, -1e4, 0, 0) },
  uOcc: { value: [] as THREE.Vector4[] }, uOccS: { value: new THREE.Vector4(0, -1e4, 0, 0) }, uOccS2: { value: new THREE.Vector4(0, -1e4, 0, 0) },
};
export interface PatchOpts {
  nra?: boolean; canopy?: boolean; vertexPars?: string; vertexMain?: string; fragmentPars?: string; fragmentColor?: string; fragmentNormal?: string; fragmentEnd?: string;
  softAlpha?: boolean; nearFade?: boolean | number; occ?: boolean; uniforms?: Record<string, THREE.IUniform>; key?: string; rigging?: boolean;
}
const ASKED = new WeakMap<THREE.Material, PatchOpts>();
/** What the room asked for when it made this material, or a material this one was copied from. */
export const askedOf = (m: THREE.Material): PatchOpts | undefined => ASKED.get(m);
export function patchMaterial<T extends THREE.Material>(mat: T, o: PatchOpts = {}): T {
  ASKED.set(mat, o);
  const clone = mat.clone.bind(mat);
  mat.clone = () => { const c = clone(); patchMaterial(c, o); return c; };
  return mat;
}
export const thinFadeMaterials = new WeakSet<THREE.Material>();
/** 1 everywhere until the forest has painted its shade, as in the room. */
let shade: { data: Uint8ClampedArray; n: number } | null = null;
export function canopyAt(x: number, z: number): number {
  const t = shared.uCanopy.value; if (!t) return 1;
  if (!shade) { const c = t.image as HTMLCanvasElement; shade = { n: c.width, data: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data }; }
  const s = shared.uCanopyScale.value, u = x * s.x + s.y, v = z * s.x + s.y, { n, data } = shade;
  if (u < 0 || u > 1 || v < 0 || v > 1) return 1;
  return data[(Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))) * 4] / 255;
}

const cache = new Map<string, THREE.Texture>();
export const pending: Promise<unknown>[] = waiting;
export function setMaxAnisotropy(): void {}
export function tex(path: string, srgb: boolean, repeat = true): THREE.Texture {
  const k = path + (srgb ? ':s' : ':l');
  let t = cache.get(k);
  if (t) return t;
  t = new THREE.Texture(); t.name = path.replace(/^tex\//, '').replace(/\.\w+$/, '');
  const mine = t;
  pending.push(pixelsOf(`assets/${path}`).then((p) => { mine.image = p; mine.needsUpdate = true; }));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(k, t);
  return t;
}
export function texPair(name: string, alpha = false): { map: THREE.Texture; nra: THREE.Texture } {
  return { map: tex(`tex/${name}_a.${alpha ? 'webp' : 'jpg'}`, true), nra: tex(`tex/${name}_n.webp`, false) };
}
export function pbr(name: string, o: { repeat?: number; color?: number; roughness?: number; metalness?: number; canopy?: boolean; normalScale?: number; side?: THREE.Side } = {}): THREE.MeshStandardMaterial {
  const p = texPair(name);
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.nra, roughness: o.roughness ?? 1, metalness: o.metalness ?? 0, color: o.color ?? 0xffffff, side: o.side ?? THREE.FrontSide });
  if (o.normalScale) m.normalScale.setScalar(o.normalScale);
  return patchMaterial(m, { nra: true, canopy: o.canopy ?? true, occ: true, key: name });
}
export const LEAF_LIGHT = '/* leaf light: see shaders/tree.ts */';
export function envMap(): THREE.Texture | null { return null; }
