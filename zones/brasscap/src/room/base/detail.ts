import * as THREE from 'three/webgpu';
import { detailPixels, cloudPixels, SIZE, CSIZE } from './detail-pixels.ts';
import { surface } from './surfaces.ts';

let tex: THREE.DataTexture | null = null;
export function detailTexture(): THREE.DataTexture {
  if (tex) return tex;
  const d = surface.detail ?? detailPixels();
  tex = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

let cloud: THREE.DataTexture | null = null;
export function cloudTexture(): THREE.DataTexture {
  if (cloud) return cloud;
  const d = surface.cloud ?? cloudPixels();
  cloud = new THREE.DataTexture(d, CSIZE, CSIZE, THREE.RGBAFormat);
  cloud.wrapS = cloud.wrapT = THREE.RepeatWrapping;
  cloud.magFilter = THREE.LinearFilter;
  cloud.minFilter = THREE.LinearMipmapLinearFilter;
  cloud.generateMipmaps = true;
  cloud.anisotropy = 8;
  cloud.needsUpdate = true;
  return cloud;
}
