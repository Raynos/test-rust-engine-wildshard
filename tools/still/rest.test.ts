//   node --test tools/still/rest.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atRest } from './rest.ts';

/** A place whose detail climbs, stops for a while as the wood's did, and climbs on. `at`: milliseconds. */
const place = (says: (at: number) => [detail: number, moving: number]) => { const began = Date.now(); return async () => { const [detail, n] = says(Date.now() - began); return { detail, brain: { queued: n, in_flight: 0, easing: 0 } }; }; };

test('a stop on the way up isn\'t rest', async () => {
  const r = await atRest(place((at) => [at < 100 ? 0.71 : 1, 0]), 200, 2000, 10);
  assert.deepEqual([r.rests, r.detail], [true, 1]);
});
// The last look at something on its way may be some milliseconds before the 300, and the 100 count from there.
test('it isn\'t at rest while something is on its way', async () => assert.ok((await atRest(place((at) => [1, at < 300 ? 50 : 0]), 100, 2000, 10)).seconds >= 0.3));
test('what never stands still is said to', async () => assert.equal((await atRest(place((at) => [at, 0]), 100, 400, 10)).rests, false));
