// Builds the whole city three times, so allow up to a minute. Run with: pnpm test
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { groupShaders } from '@engine2/shader';
import { encodePack } from '@engine2/sdk/pack';
import { checkPack, checkTravel, countPack } from '@engine2/sdk/read';
import { buildZone, reopen } from '@engine2/sdk/run';
import * as solids from '../shaders/city.ts';
import { screen } from '../shaders/sky.ts';
import { LEVEL_COUNT } from '../src/room/core/constants.ts';
import { inTheWay } from '../tools/roads.ts';
import { CELL_EDGE, LIFT_LOOP, LIFTS, liftY } from '../src/travel.ts';

const file = fileURLToPath(new URL('../zone.ts', import.meta.url));
const full = await buildZone(file), travel = await buildZone(file, { variant: 'travel' });
const hash = (z: typeof full): string => { const h = createHash('sha256'); for (const part of encodePack(z.pack, z.data)) h.update(part); return h.digest('hex'); };

test('the same bytes come out twice, even with the travel version built in between', async () => assert.equal(hash(await buildZone(file)), hash(full)));

test('both versions keep the contract', () => { for (const z of [full, travel]) assert.deepEqual(checkPack(reopen(z)), []); });

test('nine levels, each with its own light and air', () => {
  for (const { pack } of [full, travel]) {
    const levels = pack.spaces.filter((s) => s.name.startsWith('level-'));
    assert.equal(levels.length, LEVEL_COUNT);
    assert.equal(new Set(levels.map((s) => s.fog.color.join())).size, LEVEL_COUNT);
    // every level is joined to the next by at least one well
    for (let l = 1; l < LEVEL_COUNT; l++) { const at = (n: number) => pack.spaces.findIndex((s) => s.name === `level-${n}`); assert.ok(pack.openings.some((o) => o.from === at(l) && o.to === at(l + 1)), `no well between ${l} and ${l + 1}`); }
  }
});

test('repeats stay copies: few triangles of its own, many placed', () => {
  // Copies that hold 1,000 triangles or fewer all together are joined, about 0.5 million more, so that the zone has fewer models.
  for (const { pack } of [full, travel]) { const c = countPack(pack); assert.ok(c.triangles < 3_200_000, `${c.triangles} of its own`); assert.ok(c.placed > 16_000_000, `${c.placed} placed`); }
});

test('the shaders fit in four groups and none moves points far', () => {
  const all = [...Object.values(solids), screen], { groups, over } = groupShaders(all);
  assert.deepEqual(over, []); assert.ok(groups.length <= 4, `${groups.length} groups`);
  for (const s of all) assert.ok(s.module.maxOffset <= 0.3, `${s.module.name} moves ${s.module.maxOffset} m`);
});

test('the travel version stays in its cell and can be crossed', () => {
  const [x0, , z0, x1, , z1] = travel.pack.zone.bounds;
  assert.ok(Math.max(-x0, -z0, x1, z1) <= CELL_EDGE + 0.001, `it reaches ${travel.pack.zone.bounds}`);
  assert.deepEqual(checkTravel(reopen(travel)), []);
  assert.deepEqual(inTheWay(reopen(travel)), []);
});

test('the lifts stop at every level, and one waits on each at the same time', () => {
  for (const l of LIFTS) {
    const stops = Array.from({ length: LEVEL_COUNT }, (_, i) => liftY(i, 0, l.up)).sort((a, b) => a - b);
    assert.deepEqual(stops, Array.from({ length: LEVEL_COUNT }, (_, i) => liftY(0, i / LEVEL_COUNT, true)));
    assert.equal(Math.sign(liftY(1, 4 / LIFT_LOOP * 2, l.up) - liftY(1, 0, l.up)), l.up ? 1 : -1);
  }
});
