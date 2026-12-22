import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import type { CrownFootprint } from './flora.ts';
import type { Heights } from './heights.ts';
import { HALF } from './layout.ts';
import { MAP_N } from './maps.ts';
import type { Maps } from './maps.ts';

/** Broad shade beyond the live shadow camera. Project the actual crown
 * positions downhill onto the terrain. The fourth channel of the height map
 * already reaches both terrain and grass, so no extra draw or sampler is used. */
export class GroveShadows {
  private direction = new THREE.Vector3();
  private coverage = new Uint8Array(MAP_N * MAP_N);
  private transmission = Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(1 - i / 255 * 0.74));

  private maps: Maps;
  private heights: Heights;
  private crowns: readonly CrownFootprint[];
  constructor(maps: Maps, heights: Heights, crowns: readonly CrownFootprint[]) { this.maps = maps; this.heights = heights; this.crowns = crowns;}

  update(sun: THREE.Vector3): void {
    if (this.direction.dot(sun) > 0.99995) return;
    this.direction.copy(sun);
    this.coverage.fill(0);
    const spacing = 2 * HALF / MAP_N;
    const horizontal = Math.max(0.01, Math.hypot(sun.x, sun.z));
    const dx = -sun.x / horizontal, dz = -sun.z / horizontal;
    const pitch = horizontal / Math.max(0.19, sun.y);
    for (const crown of this.crowns) {
      const origin = this.heights.h(crown.x, crown.z);
      const ahead = this.heights.h(crown.x + dx * 4, crown.z + dz * 4);
      const slope = (ahead - origin) / 4;
      const travel = Math.max(0, Math.min(29, (crown.y - origin) * pitch / Math.max(0.42, 1 + slope * pitch)));
      const cx = crown.x + dx * travel, cz = crown.z + dz * travel;
      const width = crown.radius * 1.04;
      const length = width * (1 + Math.min(1.3, pitch * 0.30));
      const left = Math.max(0, Math.floor((cx - length + HALF) / spacing));
      const right = Math.min(MAP_N - 1, Math.floor((cx + length + HALF) / spacing));
      const top = Math.max(0, Math.floor((cz - length + HALF) / spacing));
      const bottom = Math.min(MAP_N - 1, Math.floor((cz + length + HALF) / spacing));
      for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
        const x = (i + 0.5) * spacing - HALF - cx, z = (j + 0.5) * spacing - HALF - cz;
        const along = (x * dx + z * dz) / length, side = (z * dx - x * dz) / width;
        const edge = along * along + side * side;
        const shade = Math.round(255 * (1 - smoothstep(0.46, 1, edge)));
        const k = j * MAP_N + i;
        if (shade > this.coverage[k]) this.coverage[k] = shade;
      }
    }
    // buildMaps constructs this texture from its populated RGBA half-float buffer.
    const atlas = this.maps.heightTex.image.data!;
    for (let k = 0; k < this.coverage.length; k++) atlas[4 * k + 3] = this.transmission[this.coverage[k]];
    this.maps.heightTex.needsUpdate = true;
  }
}
