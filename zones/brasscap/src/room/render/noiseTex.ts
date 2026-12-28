// A small tiling noise texture: R = low fbm, G = mid fbm, B = fine fbm, A = white.
import * as THREE from 'three';
import { noisePixels } from '../base/detail-pixels.ts';
import { surface } from '../base/surfaces.ts';

let cached: THREE.DataTexture | null = null;
export function noiseTexture(): THREE.DataTexture {
  if (cached) return cached;
  const S = 256;
  const data = surface.noise ?? noisePixels();
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  cached = t;
  return t;
}
