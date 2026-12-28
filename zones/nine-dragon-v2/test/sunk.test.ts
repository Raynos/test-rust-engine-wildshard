import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry } from 'three';
import { SUNK, sunk } from '../src/sunk.ts';

test('level land goes down once, a slope beside it keeps its top, and nothing moves at the border', () => {
  const g = new BufferGeometry(), at = [0, 4, 0, 0, 4, 9, 9, 4, 0, 9, 4, 9, 9, 8, 20, 249, 4, 0];
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex([0, 1, 2, 2, 1, 3, 1, 4, 3, 2, 3, 5]);
  const p = sunk(g).getAttribute('position'), y = Array.from({ length: 6 }, (_, i) => +(p.getY(i) - at[i * 3 + 1]!).toFixed(4));
  assert.deepEqual(y, [-SUNK, -SUNK, -SUNK, -SUNK, 0, 0]);
});
