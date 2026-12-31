import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataUtils } from 'three';
import { GROUND } from '../shaders/common.ts';
import { groundPictures } from '../src/light.ts';
import { lighting } from '../src/room/render/lit.ts';

test('the two pictures of the ground add up to its height, between their points too', () => {
  const n = 361, data = new Uint16Array(n * n * 2), high = (i: number, k: number): number => ((i * 7 + k * 13) % 97 === 0 ? -1000 : 250 + 240 * Math.sin(i * .031) * Math.cos(k * .023));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) data[(k * n + i) * 2 + 1] = DataUtils.toHalfFloat(high(i, k));
  lighting.uSunLine.value = { image: { data, width: n, height: n } } as never;
  const { groundHigh, groundLow } = groundPictures(), W = GROUND.wide, of = (t: typeof groundHigh, i: number, k: number): number => ((t.image as { data: Uint8Array }).data)[(k * W + i) * 4] / 255;
  const mix = (f: (i: number, k: number) => number, x: number, z: number): number => { const i = Math.floor(x), k = Math.floor(z), a = x - i, b = z - k; return (f(i, k) * (1 - a) + f(i + 1, k) * a) * (1 - b) + (f(i, k + 1) * (1 - a) + f(i + 1, k + 1) * a) * b; };
  const kept = (i: number, k: number): number => Math.max(DataUtils.fromHalfFloat(data[(k * n + i) * 2 + 1]), GROUND.lowest);
  for (let q = 0; q < 4000; q++) {
    const x = (q * 37.13) % (W - 2), z = (q * 91.77) % (W - 2), ours = mix((i, k) => of(groundHigh, i, k), x, z) * 255 * GROUND.coarse + mix((i, k) => of(groundLow, i, k), x, z) * 255 * GROUND.fine + GROUND.lowest;
    assert.ok(Math.abs(ours - mix(kept, x, z)) < .01, `at ${x} ${z}: ${ours}`);
  }
});
