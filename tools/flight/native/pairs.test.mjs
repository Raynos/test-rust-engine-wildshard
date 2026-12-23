import assert from 'node:assert/strict';
import test from 'node:test';
import { read, compare } from './pairs.mjs';

const log = (cost, n = 2) => [
  'EMPTY 2560 7680 256',
  'COUNT ride 27.0 1000000 2000000 7000 2 3 4 5',
  'COUNT ride 28.0 ' + cost + ' ' + cost + ' 5000 6 7 8 9',
  'COUNT ride 40.0 1000000 2000000 7000 2 3 4 5',
  'COUNTERS_END ride ' + (n + 1) + ' 0',
].join('\n');

test('second pair reverses order and range includes only its lower edge', () => {
  const a = read(log(1000000)), b = read(log(500000));
  const table = compare([a, b, b, a, a, b], 28, 40);
  assert.equal(table.match(/50\.0%/g).length, 8);
  assert.match(table, /Pooled \| 1\.000 \| 0\.500/);
});

test('reject missing ends, dropped frames, bad pictures and work changes', () => {
  const good = log(1000000);
  assert.throws(() => read(good.split('COUNTERS_END')[0]));
  assert.throws(() => read(log(1000000, 3)));
  assert.throws(() => read(good.replace(/ 0$/, ' 1')));
  const runs = Array.from({length: 6}, () => read(good));
  runs[3].rows[0].work = '0 0 0 0';
  assert.throws(() => compare(runs, 28, 40), /frame 0/);
  assert.throws(() => compare(runs.slice(0, 5)), /six logs/);
});
