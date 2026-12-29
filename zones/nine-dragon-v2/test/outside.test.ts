// The houses on the border's wall: on the city's own strip, over the verge, clear of the road and of both gates.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE, OUT, outside, wallAt } from '../src/outside.ts';
import { plainCity } from '../src/room.ts';

test('the city has houses outside, and none in the way of the road', async () => {
  const city = await plainCity(), all = outside(city); assert.ok(all.length > 400, `${all.length}`);
  for (const b of all) {
    const wide = Math.abs(b.x) > 250, near = wide ? Math.abs(b.x) - b.hx : Math.abs(b.z) - b.hz, far = wide ? Math.abs(b.x) + b.hx : Math.abs(b.z) + b.hz, low = b.y - b.hy - 250, along = wide ? b.z : b.x, half = wide ? b.hz : b.hx;
    assert.ok(near > 250.005 && far <= 250.02 + OUT.most + .91, `${near} ${far}`); assert.ok(low >= 14.99, `${low}`); assert.ok(Math.abs(along) + half <= 249.01);
    if (wide && Math.abs(along) - half < GATE.wide) assert.ok(low >= GATE.over - 2.61, `gate ${along} ${low}`);
    assert.ok(wallAt(wide ? (b.x > 0 ? 'east' : 'west') : b.z > 0 ? 'south' : 'north', along) > 30);
  }
});
