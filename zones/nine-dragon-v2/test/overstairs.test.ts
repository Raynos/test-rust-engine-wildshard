import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { MIDDLE } from '../shaders/common.ts';
import { bayOf, stairs, turned } from '../src/overstairs.ts';
import { hasFronts, plainCity, room } from '../src/room.ts';

test('only the steep parts of a way are stairs', () => {
  const w = [[0, 0, 0], [10, 0, 0], [20, -5, 0], [30, -5.5, 0]] as const;
  assert.deepEqual(stairs([w]), [[w[1], w[2]]]);
});
test('no balcony hangs across the stairs from the Bird Market to Sparrow Town, and each that did is a window with the same room behind it', { timeout: 120_000 }, async () => {
  const city = await plainCity(), built = new Set(city.solids.flatMap((b) => (b.paint && hasFronts(city, b) ? [room.nameOf(b)] : [])));
  const list = new room.CityFronts(room.packFronts(city.solids, undefined, new Set(), room.feetOf(city.solids, (b: any): boolean => city.kind(b) === 'wall'))); let changed = 0, balconies = 0;
  for (const cell of list.cells) for (const f of list.in(cell)) if (built.has(room.keyOf(f))) for (const b of f.bays) {
    if (b.fill.is !== 'balcony') { assert.equal(bayOf(f, b), b); continue; } balconies++;
    const now = bayOf(f, b); if (now === b) continue; changed++; assert.equal(now.fill.is, 'window'); assert.equal(now.fill.behind, b.fill.behind); assert.ok(now.hole.x > 0 && now.hole.y + now.hole.high < b.high);
  }
  if (process.env.NINE_TELL) console.log(changed, 'of', balconies, turned());
  assert.ok(turned().some((p) => { const [x, y, z] = p.split(',').map(Number); return Math.hypot(x! - 197.6, y! + 144.3, z! - 182.5) < .3; })); assert.ok(changed > 0 && changed < 20); assert.equal(MIDDLE, 250);
});
