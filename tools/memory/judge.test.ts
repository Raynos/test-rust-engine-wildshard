import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge, line } from './judge.ts';

/** A run of two hours with a reading every ten minutes. `rate` is MB a minute, `pictures` a second. */
const run = (o: { rate?: number; leak?: number; pictures?: number; slow?: number } = {}) => Array.from({ length: 12 }, (_, i) => (i + 1) * 10).flatMap((min, i) => {
  const page = (name: string, rate: number, a_second: number) => { const frames = min * 60 * a_second, at = 580 + rate * min + Math.min(frames, 131_072) * 200 / 1e6 + (i % 2 ? .4 : -.4); return { min, page: name, clean: [at - 1, at, at + 1], frames, places: 8, same: true }; };
  return [page('village plain', o.rate ?? 0, o.pictures ?? 120), page('sky-reach plain', 0, 120), page('sky-reach leak', o.leak ?? .3, o.slow ?? 120)];
});

test('a line knows its slope', () => assert.equal(line([[0, 1], [1, 3], [2, 5]]).slope, 2));
test('level pages beside a leak that is seen are green', () => assert.equal(judge(run()).green, true));
test('a page that rises isn\'t', () => assert.match(judge(run({ rate: .15 })).text.join(), /village plain: 0\.\d+ is over 0\.1/));
test('a leak that nobody sees isn\'t', () => assert.match(judge(run({ leak: .05 })).text.join(), /wasn't seen/));
test('a table of pictures that is still filling is no leak', () => assert.match(judge(run({ leak: 0, slow: 30 })).text.join(), /wasn't seen/));
test('the table has to be full by minute 40', () => assert.match(judge(run({ pictures: 40 })).text.join(), /wasn't full/));
test('a page that began anew isn\'t green', () => { const r = run(); (r[30] as { anew?: boolean }).anew = true; assert.equal(judge(r).green, false); });
test('nothing measured isn\'t green', () => assert.equal(judge([]).green, false));
