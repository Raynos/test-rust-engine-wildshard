// A small tiling noise texture: R = low fbm, G = mid fbm, B = fine fbm, A = white.
import * as THREE from 'three';
import { hash2 } from '../core/noise.ts';

function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash2(((a % period) + period) % period + seed * 131, ((b % period) + period) % period - seed * 57);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function tileFbm(x: number, y: number, period: number, oct: number, seed: number): number {
  let s = 0;
  let a = 0.5;
  let n = 0;
  let p = period;
  for (let i = 0; i < oct; i++) {
    s += a * tileNoise((x * p) / period, (y * p) / period, p, seed + i);
    n += a;
    a *= 0.5;
    p *= 2;
  }
  return s / n;
}

let cached: THREE.DataTexture | null = null;
export function noiseTexture(): THREE.DataTexture {
  if (cached) return cached;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      const u = x / S;
      const v = y / S;
      data[o] = Math.round(tileFbm(u * 4, v * 4, 4, 5, 1) * 255);
      data[o + 1] = Math.round(tileFbm(u * 16, v * 16, 16, 4, 2) * 255);
      data[o + 2] = Math.round(tileFbm(u * 64, v * 64, 64, 2, 3) * 255);
      data[o + 3] = Math.round(hash2(x + 911, y - 373) * 255);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  cached = t;
  return t;
}
