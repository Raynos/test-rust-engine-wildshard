// Half a picture holds the mean of each four texels, in their places.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pixels } from '@engine2/sdk';
import { halved } from '../src/halved.ts';

test('each texel is the mean of four', () => {
  const d = new Uint8Array(4 * 2 * 4); for (let i = 0; i < 8; i++) d.set([i * 10, 200, i < 4 ? 0 : 255, 255], i * 4);
  const { data, width, height } = halved(pixels(d, 4, 2, { srgb: false, name: 'p' })).image as { data: Uint8Array; width: number; height: number };
  assert.deepEqual([width, height, ...data], [2, 1, 25, 200, 128, 255, 45, 200, 128, 255]);
  assert.throws(() => halved(pixels(new Uint8Array(12), 3, 1, { srgb: false, name: 'odd' })), /even/);
});
