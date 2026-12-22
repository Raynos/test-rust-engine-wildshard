import * as THREE from 'three';
import { mulberry32, smoothstep } from '../core/math.ts';

/** A seamless relief and pigment study of the flakes left by splitting bedrock. */
export function rockCleavage(): THREE.DataTexture {
  const size = 256, random = mulberry32(0x9db2f1);
  const data = new Uint8ClampedArray(size * size * 4).fill(128);
  for (let flake = 0; flake < 620; flake++) {
    const x = random() * size, y = random() * size;
    const length = 2 + Math.pow(random(), 2.2) * 23;
    const thickness = length * (0.14 + random() * 0.44);
    const dip = (random() - 0.5) * 1.05;
    const point = (random() - 0.5) * 0.82;
    const tilt = random() - 0.5;
    const pigment = random() - 0.5;
    const truncation = 0.63 + random() * 0.37;
    const reach = Math.ceil(thickness + Math.abs(dip) * length);
    for (let row = Math.floor(y - reach); row <= y + reach; row++) {
      for (let col = Math.floor(x - length); col <= x + length; col++) {
        const u = (col + 0.5 - x) / length;
        const v = (row + 0.5 - y - dip * u * length) / thickness;
        // An asymmetric wedge has a short blunt end and a long fractured tip.
        const ridge = u < point ? (u + 1) / (point + 1) : (1 - u) / (1 - point);
        const top = Math.min(truncation, ridge);
        const depth = Math.min(top - v, v + 0.68 * ridge);
        if (depth <= 0) continue;
        const k = 4 * (((row + size) % size) * size + (col + size) % size);
        const coverage = smoothstep(0, 1.3, depth * thickness);
        const undercut = 1 - smoothstep(0, 1.7, (v + 0.68 * ridge) * thickness);
        const bevel = 1 - smoothstep(0, 2.3, (top - v) * thickness);
        const value = pigment * 63 + tilt * 24 + bevel * 40 - undercut * 96;
        data[k] += coverage * (128 + tilt * 115 - data[k]);
        data[k + 1] += coverage * (128 + bevel * 70 - undercut * 88 - data[k + 1]);
        data[k + 2] += coverage * (128 + value - data[k + 2]);
        data[k + 3] += coverage * (128 + pigment * 200 - data[k + 3]);
      }
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
