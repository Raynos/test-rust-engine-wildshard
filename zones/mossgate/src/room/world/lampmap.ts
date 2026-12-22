// Lamp pools on the surface, baked into a map (the graphics bible, 2.8): every fixed lamp and every lit fire
// lays a pool of its own colour on the ground, for one texture read and no draws. Redrawn when a fire changes.
import * as THREE from 'three';
import { G } from '../render/globals.ts';
import { LOOK } from '../render/look.ts';
import { smoothstep } from '../core/math.ts';
import type { Heights } from './heights.ts';
import { HALF } from './layout.ts';

export const LAMP_N = 512;

export interface LampSource {
  x: number; y: number; z: number;
  /** linear colour times power */
  r: number; g: number; b: number;
  /** metres to nothing */
  reach: number;
  /** Outward normal of a window. Lanterns and hearths light every direction. */
  facing?: readonly [number, number];
}

/** What one source gives a point on the ground `d` metres off along the ground, hanging `hang` metres over it. */
export function lampFall(d: number, hang: number, reach: number): number {
  const dist = Math.sqrt(d * d + hang * hang);
  if (dist >= reach) return 0;
  const win = 1 - (dist / reach) ** 4;
  // decay 1.6, not 2: a square law burns the lamp's own post and reaches nowhere
  return ((win * win) / Math.pow(Math.max(dist, 1), 1.6)) * (hang / dist);
}

export class LampMap {
  readonly data = new Uint8Array(LAMP_N * LAMP_N * 4);
  readonly tex: THREE.DataTexture;
  /** lamps that never change */
  readonly fixed: LampSource[] = [];
  private acc = new Float32Array(LAMP_N * LAMP_N * 3);
  private base: Float32Array | null = null;
  private sig = '';
  private wetSources?: THREE.DataTexture;

  private H: Heights;
  constructor(H: Heights, wetReflections = LOOK === 'cel') { this.H = H;
    this.tex = new THREE.DataTexture(this.data, LAMP_N, LAMP_N, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    G.uLampTex.value = this.tex;
    if (wetReflections) {
      const data = new Uint16Array(LAMP_N * LAMP_N * 4);
      this.wetSources = new THREE.DataTexture(data, LAMP_N, LAMP_N, THREE.RGBAFormat, THREE.HalfFloatType);
      // World positions belong to individual windows. Interpolating across
      // two windows would put a phantom light halfway between the buildings.
      this.wetSources.minFilter = this.wetSources.magFilter = THREE.NearestFilter;
    }
    G.uWetLampTex.value = this.wetSources ?? null;
  }

  private lay(out: Float32Array, L: LampSource, wet?: Uint16Array): void {
    const n = LAMP_N, H = this.H;
    const half = THREE.DataUtils.toHalfFloat;
    const px = wet ? half(L.x) : 0, py = wet ? half(L.y) : 0, pz = wet ? half(L.z) : 0;
    const i0 = Math.max(0, Math.floor(((L.x - L.reach + HALF) / 500) * n)), i1 = Math.min(n - 1, Math.ceil(((L.x + L.reach + HALF) / 500) * n));
    const j0 = Math.max(0, Math.floor(((L.z - L.reach + HALF) / 500) * n)), j1 = Math.min(n - 1, Math.ceil(((L.z + L.reach + HALF) / 500) * n));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -HALF + ((i + 0.5) / n) * 500, z = -HALF + ((j + 0.5) / n) * 500;
      const hang = Math.max(1, L.y - H.h(x, z));
      const dx = x - L.x, dz = z - L.z;
      let e = lampFall(Math.hypot(dx, dz), hang, L.reach);
      if (L.facing) {
        const forward = dx * L.facing[0] + dz * L.facing[1];
        const across = Math.abs(dx * L.facing[1] - dz * L.facing[0]);
        const width = 0.56 + Math.max(0, forward) * 0.45;
        e *= smoothstep(-0.35, 0.42, forward) * (1 - smoothstep(width * 0.68, width + 0.58, across));
      }
      if (e <= 0) continue;
      const k = (j * n + i) * 3;
      out[k] += L.r * e; out[k + 1] += L.g * e; out[k + 2] += L.b * e;
      if (wet) {
        const w = (j * n + i) * 4;
        const strength = half((L.r * 0.299 + L.g * 0.587 + L.b * 0.114) * e);
        if (strength > wet[w + 3]) {
          wet[w] = px; wet[w + 1] = py; wet[w + 2] = pz; wet[w + 3] = strength;
        }
      }
    }
  }

  /** Redraw if the set of burning fires has changed. `fires` are the lit ones. */
  update(fires: readonly LampSource[], sig: string): void {
    if (sig === this.sig && this.base) return;
    this.sig = sig;
    if (!this.base) {
      this.base = new Float32Array(LAMP_N * LAMP_N * 3);
      const wet = this.wetSources?.image.data as Uint16Array | undefined;
      for (const L of this.fixed) this.lay(this.base, L, wet);
      if (this.wetSources) this.wetSources.needsUpdate = true;
    }
    const a = this.acc, d = this.data;
    a.set(this.base);
    for (const L of fires) this.lay(a, L);
    // stored at half strength with a soft shoulder, so a pool never clips to a flat disc
    for (let k = 0, n = LAMP_N * LAMP_N; k < n; k++) {
      for (let c = 0; c < 3; c++) { const v = a[k * 3 + c]; d[k * 4 + c] = Math.min(255, Math.round((v / (1 + v * 0.25)) * 127.5)); }
      d[k * 4 + 3] = 255;
    }
    this.tex.needsUpdate = true;
  }
}
