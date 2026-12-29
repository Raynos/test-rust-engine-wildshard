import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import { strays } from '../src/strays.ts';

const inside = (x: number, z: number): boolean => x >= 0 && z >= 0 && x <= 500 && z <= 500;
const box = (x: number, z: number, wide: number) => { const g = new BoxGeometry(wide, 1, 1).translate(x, 250, z); return strays(g, inside)(0); };

test('a small thing goes as a whole when its middle is outside, and nothing else does', () => {
  assert.equal(box(500.42, 100, 1.1), true);    // the stone at Brasscap's south-east corner
  assert.equal(box(499.6, 100, 1.1), false);    // the same with its middle inside
  assert.equal(box(501, 100, 4), false);        // longer than 3 m: cut at the edge
  assert.equal(box(250, 100, 1.1), false);
  assert.equal(box(100, -.1, 1.1), true);
});
