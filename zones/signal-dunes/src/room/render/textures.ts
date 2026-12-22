// Small procedural utility textures shared by many shaders.

import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';

const quintic = (t: number) => t*t*t*(t*(t*6 - 15) + 10);

/** Tileable 4-channel smooth noise (each channel an independent multi-octave value noise). */
export function makeNoiseTexture(size = 256, sky = false): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(size * size);
    let amp = 1;
    let norm = 0;
    for (let oct = 0; oct < (sky ? 6 : 5); oct++) {
      const cells = 4 << oct; // lattice resolution, tileable
      const rng = mulberry32(1000 + ch * 97 + oct * 13);
      const lat = new Float32Array(cells * cells);
      for (let i = 0; i < lat.length; i++) lat[i] = rng();
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * cells;
        const y0 = Math.floor(fy);
        const ty = fy - y0;
        const sy = sky ? quintic(ty) : ty * ty * (3 - 2 * ty);
        const ya = (y0 % cells) * cells;
        const yb = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells;
          const x0 = Math.floor(fx);
          const tx = fx - x0;
          const sx = sky ? quintic(tx) : tx * tx * (3 - 2 * tx);
          const xa = x0 % cells;
          const xb = (x0 + 1) % cells;
          const a = lat[ya + xa], b = lat[ya + xb], c = lat[yb + xa], d = lat[yb + xb];
          acc[y * size + x] += (a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy) * amp;
        }
      }
      norm += amp;
      amp *= sky ? 0.62 : 0.5;
    }
    for (let i = 0; i < acc.length; i++) data[i * 4 + ch] = Math.max(0, Math.min(255, (acc[i] / norm) * 255));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = sky ? 8 : 4;
  tex.needsUpdate = true;
  return tex;
}

/** Soft round sprite (alpha falloff) for particles. */
export function makeSoftSprite(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.sqrt(dx * dx + dy * dy) * 2;
      const a = Math.max(0, 1 - d);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = a * a * (3 - 2 * a) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
