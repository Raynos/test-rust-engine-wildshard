import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, chance, judge, read, type Run } from './pairs.ts';

type Said = { holes?: number[]; fell?: [number, number][]; stuck?: number[]; through?: number; nobody?: number };
const said = ({ holes = [], fell = [], stuck = [], through = 0, nobody = 0 }: Said): string => [
  ...holes.map((t) => `    freed ${t} at 5.0 s from [1.0, 2.0, 3.0] to [1.0, 4.0, 3.0]`),
  ...fell.map(([t, n]) => `    try ${t}: fell ${n} times, start 1.00 2.00 3.00, first from 1.00 2.00 3.00`),
  ...stuck.map((t) => `    try ${t}: STUCK in the open at [1.00, 2.00, 3.00] after 5.1 s, start [1.00, 2.00, 3.00]`),
  `  STUCK ${stuck.length} of 600 (ends of walks and places inside something), the slowest got away after 6.1 s; F frees nobody at ${nobody}`,
  `  600 walks of 15 s, 63.3 km, 2348 m climbed: fell out of the world ${fell.reduce((n, f) => n + f[1], 0)}, ended inside 0, traps 0, of them for good 0, put back out of a hole ${holes.length}, over 1 cm in something in 0 pictures, 0.000 m at most, through something ${through} times, waited for ground 0 steps`,
].join('\n');
const three = (s: Said): Run[] => [read(said(s)), read(said({})), read(said({}))];
const upTo = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);

test('chance: tosses of a coin', () => {
  assert.equal(chance(0, 0), 1);
  assert.equal(chance(1, 1), 0.5);
  assert.ok(Math.abs(chance(8, 10) - 56 / 1024) < 1e-12);
  assert.ok(Math.abs(chance(150, 300) - 0.523) < 0.001);
});
test('the same tries go wrong in both: nothing to say, however many', () => {
  const v = judge(three({ holes: upTo(60) }), three({ holes: upTo(60) }));
  assert.deepEqual([v.red, v.look, v.counts.hole], [[], [], [60, 60]]);
});
test('other tries, as many: chance. The Village of 44 with 61 against 55 too', () => {
  assert.deepEqual(judge(three({ holes: upTo(20) }), three({ holes: upTo(24, 100) })).red, []);
  const v = judge(three({ holes: upTo(55) }), three({ holes: upTo(61, 100) }));
  assert.deepEqual([v.red, v.look], [[], []]);
});
test('twice as many holes are red, a third more is something to look at', () => {
  assert.equal(judge(three({ holes: upTo(20) }), three({ holes: upTo(40, 100) })).red.length, 1);
  const v = judge(three({ holes: upTo(40) }), three({ holes: upTo(58, 100) }));
  assert.deepEqual([v.red.length, v.look.length], [0, 1]);
});
test('better is never red', () => {
  const v = judge(three({ holes: upTo(40), stuck: [1, 2, 3], through: 4, nobody: 1 }), three({}));
  assert.deepEqual([v.red, v.look], [[], []]);
});
test('one more who is stuck: look, with the place', () => {
  const v = judge(three({ stuck: [7] }), three({ stuck: [7, 9] }));
  assert.equal(v.red.length, 0);
  assert.match(v.look[1], /^dice 1, try 9: in the open at \[1\.00/);
});
test('one more through something, or whom F frees nowhere: red', () => {
  assert.equal(judge(three({}), three({ through: 1 })).red.length, 1);
  assert.equal(judge(three({ nobody: 1 }), three({ nobody: 2 })).red.length, 1);
});
test('somebody who falls three times is one try', () => {
  const v = judge(three({}), three({ fell: [[5, 3]] }));
  assert.deepEqual([v.red, v.look, v.counts.fell], [[], [], [0, 3]]);
});
test('a walker whose words have changed is not read', () => {
  assert.throws(() => read(said({ holes: [1] }).replace('freed 1', 'let go 1')), /0 in the lines, 1 in the sum/);
  assert.throws(() => read(said({}).replace('600 walks', '60 walks')), /not 600 walks/);
  assert.throws(() => read(said({}).replace('F frees nobody', 'F helps nobody')), /F frees nobody/);
});
test('the cell with the most kinds beside it is walked', () => {
  const cells = Array.from({ length: 49 }, () => ({ shard: 0 }));
  cells[3 * 7 + 4].shard = 1; cells[5 * 7 + 4].shard = 2; // the middle sees only the first, the cell below it both
  assert.deepEqual(new Set(around({ half: 3, shards: ['a.wshard', 'b.wshard', 'c.wshard'], cells }, 'a')), new Set(['a', 'b', 'c']));
  assert.throws(() => around({ half: 3, shards: ['a.wshard'], cells: cells.map(() => ({ shard: 0 })) }, 'z'), /isn't in the world/);
});
