import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { Zone } from '../src/author.ts';

test('winds and lost ground become lines of text, and a zone without them says nothing', () => {
  const zone = new Zone('airy', 1, 'travel');
  assert.equal(zone.winds.text(), undefined);
  zone.winds.stream('up the hill', { along: [[0, 1, 0], new Vector3(4.004, 2, 0), [4.004, 2, 0], [8, 3, 0]], radius: 5, speed: 20, lets: 8 });
  zone.winds.stream('ring', { along: [[0, 0, 0], [4, 0, 0], [4, 0, 4], [0, 0, 0]], radius: 5, speed: 20, rank: 1, fades: 3 });
  zone.winds.lift('shaft', { at: [1, -20, 2], top: 5, radius: 3, speed: 12, lands: [9, 5, 2] });
  zone.winds.blast('vent', { from: [0, 0, 0], to: [10, 2, 0], high: 4, seconds: 2 });
  zone.winds.lost('rock', { at: [50, -90, 0], radius: 8, high: 12 }); zone.winds.hard('far', { at: [9, 1, 0], radius: 8, high: 12 }); zone.winds.deep(-200); zone.winds.dark('rock', { at: [1, -9, 2], top: -3, radius: 4 });
  assert.deepEqual(zone.winds.text()?.trimEnd().split('\n'), [
    'winds 1', 'stream up-the-hill 5 20 8 0 0 0 0 1 0 4 2 0 8 3 0', 'stream ring 5 20 20 3 1 1 0 0 0 4 0 0 4 0 4 0 0 0', 'lift shaft 1 -20 2 5 3 12 9 5 2',
    'blast vent 0 0 0 10 2 0 4 2', 'lost rock 50 -90 0 8 12', 'hard far 9 1 0 8 12', 'deep here -200', 'dark rock 1 -9 2 -3 4',
  ]);
});

test('ladders and walls go into the same file', () => {
  const { winds } = new Zone('high', 1, 'full');
  winds.ladder('to the loft', { foot: [1, 0, 2], head: [1, 4, 2], out: [0, 2] });
  winds.wall('quarry', { foot: [5, 0, 0], head: [6, 9, 0], out: [-1, 0], width: 6 });
  assert.deepEqual(winds.text()?.trimEnd().split('\n'), ['winds 1', 'ladder to-the-loft 1 0 2 1 4 2 0 1 0.45', 'wall quarry 5 0 0 6 9 0 -1 0 3']);
  assert.throws(() => winds.ladder('flat', { foot: [0, 0, 0], head: [0, 0, 0], out: [1, 0] }), /height is/);
  assert.throws(() => winds.ladder('no way', { foot: [0, 0, 0], head: [0, 3, 0], out: [0, 0] }), /way out is 0/);
});

test('a wind that cannot blow is refused with a way out', () => {
  const { winds } = new Zone('airy', 1, 'full'), good = { along: [[0, 0, 0], [9, 0, 0]] as const, radius: 5, speed: 20 };
  winds.stream('a', good);
  assert.throws(() => winds.stream('a', good), /already one with this name/);
  assert.throws(() => winds.stream('b', { ...good, along: [[0, 0, 0], [0, 0, 0]] }), /no length/);
  assert.throws(() => winds.stream('c', { ...good, speed: 0 }), /speed is 0/);
  assert.throws(() => winds.lift('d', { at: [0, 5, 0], top: 5, radius: 3, speed: 9 }), /height is 0/);
  assert.throws(() => winds.blast('e', { from: [0, 0, Number.NaN], to: [1, 1, 1], high: 2, seconds: 1 }), /numbers is missing/);
});
