// Small goods come and go thing by thing: what touches is one thing, a cup goes with its table, and no triangle is lost.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bunches } from '../src/little.ts';

const box = (w: number, h: number, x: number, y: number, z = 0) => new BoxGeometry(w, h, w).translate(x, y, z);

test('a table with its cup, two stools, and two sweets far from all', () => {
  const g = mergeGeometries([box(.8, .7, 0, .35), box(.1, .1, .1, .8), box(.4, .6, 1.5, .3), box(.4, .6, -1.5, .3), box(.05, .05, 8.2, .5), box(.05, .05, 8.6, .5)]);
  const all = bunches(g, .6, .6), n = all.map((b) => b.index!.count / 3).sort((a, b) => a - b);
  assert.deepEqual(n, [12, 12, 24, 24]);
});
test('legs that touch the top are one table', () => {
  const g = mergeGeometries([box(1, .1, 0, .65), ...[[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]].map(([x, z]) => box(.05, .6, x!, .3, z!))]);
  assert.equal(bunches(g, .6, .6).length, 1);
});
