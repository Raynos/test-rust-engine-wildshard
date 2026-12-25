// `node --test tools/people/names.test.ts`: the count of a name's pixels finds a name, and nothing where only the leaves behind it move.
import assert from 'node:assert/strict';
import test from 'node:test';
import { reads } from './names.ts';

const W = 300, H = 48, bare = (seed: number): Uint8Array => Uint8Array.from({ length: W * H }, (_, i) => 90 + (i * 31 + seed * 17) % 25);
/** Upright strokes, each three pixels wide and 12 high: a name of its own for each `step`. */
const with_ = (p: Uint8Array, step: number): Uint8Array => { for (let x = 100; x < 200; x += step) for (let y = 20; y < 32; y++) p.fill(250, y * W + x, y * W + x + 3); return p; };

test('two names over one head differ, and are as high as their letters', () => {
  const got = reads([with_(bare(1), 7), with_(bare(2), 7)], [with_(bare(3), 11), with_(bare(4), 11)]);
  assert.ok(got.pixels > 60, String(got.pixels)); assert.equal(got.high, 12);
});
test('one name kept, or none, is nothing', () => {
  assert.equal(reads([with_(bare(1), 7), with_(bare(2), 7)], [with_(bare(3), 7), with_(bare(4), 7)]).pixels, 0);
  assert.equal(reads([bare(1), bare(2)], [bare(3), bare(4)]).pixels, 0);
});
test('a bird in one of the four pictures is noise and no name', () => {
  const bird = bare(1); bird.fill(250, 5000, 5400); const got = reads([bird, bare(2)], [bare(3), bare(4)]);
  assert.equal(got.pixels, 0); assert.ok(got.noise > 200);
});
