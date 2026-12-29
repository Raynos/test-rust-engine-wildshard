// Which brick of light lies where stands twice: in a picture of its own, and in the one of the lamps, where most shaders read it. One wrong number and a street takes the light of another.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

const made = existsSync(new URL('../assets/light-ours.png', import.meta.url));
test('the picture of the lamps names the same brick at every place', { skip: !made && 'the light is not made here' }, async () => {
  const { districts } = await import('../src/air.ts'), { BRICK, SHEET } = await import('../shaders/common.ts');
  const { ours, lamps } = districts(), D = BRICK.n, wrong: string[] = []; let filled = 0;
  const at = (t: { image: unknown }, x: number, y: number): number => { const i = t.image as { data: Uint8Array; width: number }; return i.data[(y * i.width + x) * 4]! + 256 * i.data[(y * i.width + x + 1) * 4]!; };
  for (let j = 0; j < D; j++) for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) {
    const own = at(ours, ((j % BRICK.across) * D + i) * 2, Math.floor(j / BRICK.across) * D + k), here = at(lamps, (SHEET.ours.x + j * SHEET.ours.wide) * 4 + i * 2, SHEET.ours.y + k);
    if (own) filled++; if (own !== here) wrong.push(`${i} ${j} ${k}: ${own}, ${here}`);
  }
  assert.ok(filled > 1000, `${filled} bricks found`); assert.deepEqual(wrong.slice(0, 5), []);
});
test('three grey pictures become the red, green and blue of one, number by number', async () => {
  const { threes } = await import('../src/air.ts'), { pixels } = await import('@engine2/sdk');
  const W = 4, H = 2, from = new Uint8Array(W * H * 3 * 4); for (let o = 0; o < W * H * 3; o++) from.fill(o * 9 + 1, o * 4, o * 4 + 4);
  const { data, width, height } = threes(pixels(from, W, H * 3, { srgb: false, name: 'three' })).image as { data: Uint8Array; width: number; height: number }; assert.deepEqual([width, height], [W, H]);
  for (let o = 0; o < W * H; o++) assert.deepEqual([...data.slice(o * 4, o * 4 + 4)], [0, 1, 2].map((c) => (c * W * H + o) * 9 + 1).concat(255), `texel ${o}`);
  assert.throws(() => threes(pixels(new Uint8Array(4 * 4 * 4), 4, 4, { srgb: false, name: 'four' })), /no three pictures/);
});
