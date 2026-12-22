// Procedural, tileable textures generated at boot. No image assets anywhere.

import * as THREE from 'three';
import { clamp01, hash2 } from '../core/math.ts';

/** Tileable value noise on a lattice of `period` cells. */
function pnoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = (n: number): number => ((n % period) + period) % period;
  const a = hash2(w(xi), w(yi), seed);
  const b = hash2(w(xi + 1), w(yi), seed);
  const c = hash2(w(xi), w(yi + 1), seed);
  const d = hash2(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function pfbm(x: number, y: number, period: number, oct: number, seed: number, gain = 0.5): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let p = period;
  for (let i = 0; i < oct; i++) {
    sum += amp * pnoise(x * p, y * p, p, seed + i * 13);
    norm += amp;
    amp *= gain;
    p *= 2;
  }
  return sum / norm;
}

function pworley(x: number, y: number, period: number, seed: number): number {
  const px = x * period;
  const py = y * period;
  const xi = Math.floor(px);
  const yi = Math.floor(py);
  let best = 9;
  const w = (n: number): number => ((n % period) + period) % period;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i + hash2(w(xi + i), w(yi + j), seed);
      const cy = yi + j + hash2(w(xi + i), w(yi + j), seed + 51);
      const d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
      if (d < best) best = d;
    }
  return Math.min(1, Math.sqrt(best));
}

function dataTex(data: Uint8Array, size: number, mip = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mip;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Paint noise: r soft blotches, g mid-frequency mottling, b directional brush
 * streaks, a per-pixel white noise.
 */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const o = (j * size + i) * 4;
      d[o] = clamp01(pfbm(u, v, 4, 4, 1) * 1.25 - 0.12) * 255;
      d[o + 1] = clamp01(pfbm(u, v, 12, 4, 2) * 1.3 - 0.15) * 255;
      // streaks: noise stretched along one axis, like dry-brush drag marks
      const s = pnoise(u * 6, v * 48, 48, 3) * 0.6 + pnoise(u * 16, v * 128, 128, 4) * 0.4;
      d[o + 2] = clamp01(s * 1.3 - 0.15) * 255;
      d[o + 3] = hash2(i, j, 5) * 255;
    }
  return dataTex(d, size);
}

/**
 * Cloud noise: r billowy base shape, g finer billows, b wispy erosion,
 * a slow large-scale variation (also drives wind gusts).
 */
export function makeCloudTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const o = (j * size + i) * 4;
      const f = pfbm(u, v, 3, 5, 11, 0.52);
      const w = 1 - pworley(u, v, 5, 12);
      const w2 = 1 - pworley(u, v, 11, 13);
      d[o] = clamp01(f * 0.62 + w * 0.5 - 0.12) * 255;
      d[o + 1] = clamp01(w2 * 0.6 + pfbm(u, v, 8, 3, 14) * 0.5 - 0.05) * 255;
      d[o + 2] = clamp01(pfbm(u, v, 16, 4, 15) * 1.2 - 0.1) * 255;
      d[o + 3] = clamp01(pfbm(u, v, 2, 3, 16) * 1.3 - 0.15) * 255;
    }
  return dataTex(d, size);
}

/** Soft round particle sprite (rgb premultiplied white, alpha falloff). */
export function makeSoftDot(size = 64): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.5;
      const y = (j + 0.5) / size - 0.5;
      const r = Math.hypot(x, y) * 2;
      const a = clamp01(1 - r);
      const o = (j * size + i) * 4;
      d[o] = d[o + 1] = d[o + 2] = 255;
      d[o + 3] = a * a * (3 - 2 * a) * 255;
    }
  const t = dataTex(d, size);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
