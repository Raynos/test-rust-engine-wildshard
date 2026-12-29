import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry } from 'three';
import { unseen } from '../src/unseen.ts';

/** A box of so many metres a side round a point: twelve faces. */
const box = (x: number, y: number, z: number, side: number): number[] => { const g = new BoxGeometry(side, side, side).translate(x, y, z).toNonIndexed(); return Array.from(g.attributes.position.array); };
const count = (...sets: Set<number>[]): number[] => sets.map((s) => s.size);

test('what is wholly inside goes, what looks out stays', () => {
  assert.deepEqual(count(...unseen([{ faces: [...box(100, 50, 100, 4), ...box(100, 50, 100, 1)], stays: false, trim: true }])), [12]);
  assert.deepEqual(count(...unseen([{ faces: [...box(100, 50, 100, 4), ...box(102, 50, 100, 1)], stays: false, trim: true }])), [2]); // half in: only its inner end
});
test('of two boxes side by side the pressed faces go', () => {
  assert.deepEqual(count(...unseen([{ faces: [...box(100, 50, 100, 1), ...box(101.001, 50, 100, 1)], stays: false, trim: true }])), [4]);
});
test('only what never leaves may cover another shape', () => {
  const inner = { faces: box(100, 50, 100, 1), stays: false, trim: true };
  assert.deepEqual(count(...unseen([{ faces: box(100, 50, 100, 4), stays: false, trim: false }, inner])), [0, 0]);
  assert.deepEqual(count(...unseen([{ faces: box(100, 50, 100, 4), stays: true, trim: false }, inner])), [0, 12]);
});
test('in a house one can enter everything stays', () => {
  assert.deepEqual(count(...unseen([{ faces: [...box(100, 50, 100, 4), ...box(100, 50, 100, 1)], stays: true, trim: true }], [[90, 45, 90, 110, 55, 110]])), [0]);
});
test('at the edge everything stays', () => {
  assert.deepEqual(count(...unseen([{ faces: [...box(12, 50, 100, 4), ...box(12, 50, 100, 1)], stays: true, trim: true }])), [0]);
});
