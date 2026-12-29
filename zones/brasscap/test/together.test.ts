import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Vector3 } from 'three';
import { together } from '../src/convert.ts';

const at = (x: number) => new BoxGeometry(2, 2, 2).translate(x, 0, 0);

test('blocks close by become one shape, which is gone sooner by as much as its middle moved', () => {
  const [one, ...none] = together([at(0), at(12)], 180);
  assert.equal(none.length, 0); assert.equal(one.until, 174); assert.equal(one.shape.index!.count, 72);
  // from wherever the one shape is still seen, each block was seen before
  for (let x = -200; x <= 200; x += 5) if (new Vector3(x, 0, 0).distanceTo(new Vector3(6, 0, 0)) < one.until) for (const b of [0, 12]) assert.ok(Math.abs(x - b) < 180);
});
test('blocks far apart, and one alone, stay as they are', () => {
  assert.deepEqual(together([at(0), at(100)], 100).map((r) => r.until), [100, 100]);
  assert.deepEqual(together([at(0)], 100).map((r) => r.until), [100]);
  assert.deepEqual(together([], 100), []);
});
