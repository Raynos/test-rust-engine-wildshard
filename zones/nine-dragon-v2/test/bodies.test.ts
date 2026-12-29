import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Around, clearOf, inTheWay } from '../src/bodies.ts';
import type { Box } from '../src/solids.ts';

const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): Box => ({ x, y, z, hx, hy, hz, yaw });
// A street, and a house beside it whose wall stands at z = 0.
const street = box(0, -.5, 5, 20, .5, 5), house = box(0, 10, -5, 20, 10, 5), around = new Around([street, house]);

test('a parapet that hangs low over the street is in the way, one over their heads is not', () => {
  assert.equal(inTheWay(box(0, .9, .9, 1.4, .45, .05), around), true);
  assert.equal(inTheWay(box(0, 3.4, .9, 1.4, .45, .05), around), false);
});
test('what lies against the wall, or no higher than a step, is not', () => {
  assert.equal(inTheWay(box(0, .9, .1, 1.4, .45, .05), around), false);
  assert.equal(inTheWay(box(0, .1, .9, 1.4, .1, .4), around), false);
});
test('over the deep there is no floor, and nobody to walk into it', () => {
  assert.equal(inTheWay(box(0, .9, .9, 1.4, .45, .05), new Around([house])), false);
});
test('a box turned askew counts where it stands', () => {
  const askew = new Around([box(0, -.5, 0, 20, .5, 5, .7)]);
  assert.equal(inTheWay(box(12, .9, -10, .7, .45, .05, .7), askew), true);
  assert.equal(inTheWay(box(12, .9, 10, .7, .45, .05, .7), askew), false);
});
test('what comes nearer than 75 cm to the middle of a main way stays open, on a stair too', () => {
  const clear = clearOf([[[-10, 0, 2], [0, 0, 2], [10, -5, 2]]]);
  assert.equal(clear(box(-5, .9, 1.35, 1.4, .45, .05)), false);
  assert.equal(clear(box(-5, .9, 1.1, 1.4, .45, .05)), true);
  assert.equal(clear(box(-5, 2.9, 2, 1.4, .1, .5)), true);
  assert.equal(clear(box(6, -2.2, 1.4, .3, .45, .05)), false);
});
