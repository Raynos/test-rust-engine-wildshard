import * as THREE from 'three';
import type { Heights } from './heights.ts';
import { HALF } from './layout.ts';

export const CAVE_LIGHT_STEP = 2;
export const CAVE_LIGHT_LEVELS = 12;

export interface CaveLight {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Metres from the source. Existing diffuse room fill has no emitter height. */
  verticalReach: number;
  r: number;
  g: number;
  b: number;
}

/** Baked indirect light sampled in metres above the local cave floor. */
export class CaveLightMap {
  readonly data: Uint8Array;
  readonly texture: THREE.Data3DTexture;
  private readonly floor: Float32Array;
  private readonly ambient: Float32Array;
  private readonly mixed: Float32Array;
  private ambientBaked = false;

  private readonly size: number;
  constructor(H: Heights, size: number) { this.size = size;
    const area = size * size;
    this.data = new Uint8Array(area * CAVE_LIGHT_LEVELS * 4);
    this.ambient = new Float32Array(area * CAVE_LIGHT_LEVELS * 3);
    this.mixed = new Float32Array(this.ambient.length);
    this.floor = new Float32Array(area);
    const cell = 2 * HALF / size;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      this.floor[j * size + i] = H.floorAt((i + 0.5) * cell - HALF, (j + 0.5) * cell - HALF);
    }
    this.texture = new THREE.Data3DTexture(this.data, size, size, CAVE_LIGHT_LEVELS);
    this.texture.format = THREE.RGBAFormat;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  update(ambient: readonly CaveLight[], fires: readonly CaveLight[]): void {
    if (!this.ambientBaked) {
      for (const source of ambient) this.paint(source, this.ambient, false);
      this.ambientBaked = true;
    }
    this.mixed.set(this.ambient);
    for (const source of fires) this.paint(source, this.mixed, true);
    for (let k = 0, j = 0; k < this.mixed.length; k += 3, j += 4) {
      this.data[j] = Math.min(255, this.mixed[k] * 127.5);
      this.data[j + 1] = Math.min(255, this.mixed[k + 1] * 127.5);
      this.data[j + 2] = Math.min(255, this.mixed[k + 2] * 127.5);
    }
    this.texture.needsUpdate = true;
  }

  private paint(source: CaveLight, energy: Float32Array, additive: boolean): void {
    const n = this.size, cell = 2 * HALF / n;
    const { x, y, z, radius, verticalReach, r, g, b } = source;
    const left = Math.max(0, Math.floor((x - radius + HALF) / cell));
    const right = Math.min(n - 1, Math.ceil((x + radius + HALF) / cell));
    const bottom = Math.max(0, Math.floor((z - radius + HALF) / cell));
    const top = Math.min(n - 1, Math.ceil((z + radius + HALF) / cell));
    // The horizontal footprint is the authored room glow; vertically it stays near the source.
    const core = Math.min(1.5, verticalReach * 0.4);
    for (let j = bottom; j <= top; j++) for (let i = left; i <= right; i++) {
      const dx = (i + 0.5) * cell - HALF - x, dz = (j + 0.5) * cell - HALF - z;
      const t = 1 - Math.hypot(dx, dz) / radius;
      if (t <= 0) continue;
      const horizontal = additive ? t * t * (3 - 2 * t) : Math.min(1, t * 2.2);
      const index = j * n + i;
      const height = y - this.floor[index];
      const low = Math.max(0, Math.ceil((height - verticalReach) / CAVE_LIGHT_STEP));
      const high = Math.min(CAVE_LIGHT_LEVELS - 1, Math.floor((height + verticalReach) / CAVE_LIGHT_STEP));
      for (let level = low; level <= high; level++) {
        const dy = Math.abs(level * CAVE_LIGHT_STEP - height);
        const v = 1 - Math.max(0, dy - core) / (verticalReach - core);
        const strength = horizontal * v * v * (3 - 2 * v);
        const offset = (index + level * n * n) * 3;
        if (additive) {
          energy[offset] += r * strength;
          energy[offset + 1] += g * strength;
          energy[offset + 2] += b * strength;
        } else {
          energy[offset] = Math.max(energy[offset], r * strength);
          energy[offset + 1] = Math.max(energy[offset + 1], g * strength);
          energy[offset + 2] = Math.max(energy[offset + 2], b * strength);
        }
      }
    }
  }
}
