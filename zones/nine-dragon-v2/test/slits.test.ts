import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { backs, pieces, slits } from '../src/slits.ts';

/** the twelve faces of a box, looking out */
const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number): number[] => { const c = (i: number): number[] => [x + (i & 1 ? hx : -hx), y + (i & 2 ? hy : -hy), z + (i & 4 ? hz : -hz)]; return [0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6].flatMap(c); };
const floor = box(0, -.5, 0, 20, .5, 20);
test('a stall that leaves 50 cm to the wall across from it stays open, one that leaves 80 is solid', () => {
  // a dead end between two walls 1.6 m apart, open to one side
  const lane = [floor, box(-3, 1.5, 0, .2, 1.5, 8), box(0, 1.5, -4, 3, 1.5, .2), box(-1, 1.5, 0, .2, 1.5, 4)];
  assert.deepEqual([...slits(lane, [{ tris: box(-2.45, .6, 1, .35, .6, .5) }])], []);
  assert.deepEqual([...slits(lane, [{ tris: box(-2.3, .6, 1, .5, .6, .5) }])], [0]);
});
test('of two that shut somebody in between them one is enough', () => {
  const room = [floor, box(0, 1.5, -2, 3, 1.5, .2), box(-1.5, 1.5, 0, .2, 1.5, 2), box(1.5, 1.5, 0, .2, 1.5, 2)];
  assert.equal(slits(room, [{ tris: box(-.75, .6, 1.8, .6, .6, .1) }, { tris: box(.75, .6, 1.8, .6, .6, .1) }]).size, 1);
});
test('where it was narrow before, it may stay as narrow', () => {
  const lane = [floor, box(-1, 1.5, 0, .7, 1.5, 6), box(1, 1.5, 0, .7, 1.5, 6)];
  assert.deepEqual([...slits(lane, [{ tris: box(0, .6, 7, 3, .6, .1) }])], []);
});

test('from behind the same triangles look the other way', () => { const t = [0, 0, 0, 1, 0, 0, 0, 1, 0]; assert.deepEqual([...backs(t)], [0, 0, 0, 0, 1, 0, 1, 0, 0]); assert.deepEqual([...backs(backs(t))], t); });
test('pieces keep every triangle, a metre of them together', () => { const t = [0, 0, 0, .3, 0, 0, 0, .3, 0], far = t.map((v, i) => v + (i % 3 ? 0 : 5)); assert.deepEqual(pieces([...t, ...t, ...far]).map((u) => u.tris.length / 9), [2, 1]); });
