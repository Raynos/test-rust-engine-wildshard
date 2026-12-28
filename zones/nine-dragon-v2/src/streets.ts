// What the streets round a place shine with (tools/streets.ts), as a picture for the haze in shaders/sky.ts: 32 slices of height, 8 in a row, each with a rim of one texel, so that no slice
// reads its neighbour. 272 x 136 texels, some ten tiles, and they are there as long as the sky is.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { pixels } from '@engine2/sdk';
import type { Texture } from 'three';

export const STREETS = { side: 16, n: 32, across: 8, rim: 34 } as const;
export function streets(): Texture {
  const { n, across, rim } = STREETS, all = brotliDecompressSync(readFileSync(new URL('../assets/streets.br', import.meta.url))), wide = across * rim, tall = n / across * rim, data = new Uint8Array(wide * tall * 4), near = (v: number): number => Math.min(n - 1, Math.max(0, v - 1));
  for (let j = 0; j < n; j++) for (let v = 0; v < rim; v++) for (let u = 0; u < rim; u++) for (let c = 0; c < 4; c++) data[((Math.floor(j / across) * rim + v) * wide + j % across * rim + u) * 4 + c] = all[c * n ** 3 + (j * n + near(v)) * n + near(u)]!;
  const t = pixels(data, wide, tall, { srgb: false, wrap: 'clamp', name: 'streets' }); t.flipY = false; return t;
}
