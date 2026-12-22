// Cut: the room's GLB loader, with pictures decoded here instead of by a browser. The parts come out the same.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { decode, PUBLIC } from './browser.ts';
import { patchMaterial, pending } from './gfx.ts';

export interface Part { name: string; geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; size: THREE.Vector3 }
const cache = new Map<string, Promise<Part[]>>();
export function loadModel(name: string, opts: { canopy?: boolean; tint?: number; roughness?: number } = {}): Promise<Part[]> {
  let p = cache.get(name);
  if (!p) { cache.set(name, (p = load(name, opts))); pending.push(p); }
  return p;
}
interface Json { textures?: { source?: number; extensions?: Record<string, { source: number }> }[]; images: { bufferView: number }[]; bufferViews: { byteOffset?: number; byteLength: number }[] }
async function load(name: string, opts: { canopy?: boolean; tint?: number; roughness?: number }): Promise<Part[]> {
  const file = readFileSync(`${PUBLIC}assets/models/${name}.glb`), length = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + length).toString()) as Json, body = file.subarray(28 + length);
  const loader = new GLTFLoader();
  loader.register(() => ({
    name: 'EXT_texture_webp',      // takes the place of the loader's own, which needs a browser
    loadTexture: async (index: number) => {
      const t = json.textures![index], source = t.source ?? Object.values(t.extensions!)[0].source, view = json.bufferViews[json.images[source].bufferView], at = view.byteOffset ?? 0;
      const out = new THREE.Texture(await decode(body.subarray(at, at + view.byteLength)) as unknown as HTMLImageElement);
      out.name = `${name} ${source}`; out.flipY = false; out.wrapS = out.wrapT = THREE.RepeatWrapping; out.needsUpdate = true;
      return out;
    },
  }) as never);
  const gltf = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, '');
  const parts: Part[] = [], mats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    g.computeBoundingBox(); g.computeBoundingSphere();
    let mat = mats.get(m.material as THREE.Material);
    if (!mat) {
      mat = m.material as THREE.MeshStandardMaterial;
      mat.metalness = 0;
      if (opts.roughness !== undefined) mat.roughness = opts.roughness;
      if (opts.tint !== undefined) mat.color.setHex(opts.tint);
      patchMaterial(mat, { canopy: opts.canopy ?? true, key: 'model:' + name });
      mats.set(m.material as THREE.Material, mat);
    }
    parts.push({ name: m.name, geometry: g, material: mat, size: g.boundingBox!.getSize(new THREE.Vector3()) });
  });
  return parts.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
