// Small things leave early, and never earlier than in the room. Run with: pnpm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BoxGeometry } from 'three';
import { isPlain, LEAVES } from '../src/convert.ts';
import { blockGoes, GOODS, goneFor, NARROW, SHOWS, STOOD_IN, thinGoes } from '../src/leaves.ts';
import { bySize, sorted } from '../src/little.ts';
import { goesInDistrict } from '../src/simple.ts';

const box = (x: number, y: number, z: number, at: number) => new BoxGeometry(x, y, z).translate(at, 0, 0);

test('the nearest thing of a block is still there as far off as the room shows it', () => {
  for (const { wide } of NARROW) for (const reach of [1, 12, 43]) { const { thin, gone } = goneFor(wide)(reach); assert.ok(gone - reach >= wide * SHOWS - 1e-9 && thin < gone, `${wide} m, ${reach} m: ${thin} to ${gone}`); }
  assert.ok(GOODS.gone >= 20 && GOODS.thin >= 20 * .62);
});

test('copies and bars go by the same rule, and what is wider stays', () => {
  for (const wide of [.004, .015, .03, .049, .06, .079]) assert.ok(thinGoes(wide)! >= wide * SHOWS); assert.equal(thinGoes(.08), undefined);
  for (const wide of [.004, .015, .03, .049]) assert.ok(goesInDistrict([wide, wide, 1]) >= wide * SHOWS, `a bar of ${wide} m goes at ${goesInDistrict([wide, wide, 1])} m`);
});

test('no block begins to go before the plain city stands in for the nearest of it', () => {
  const words = readFileSync(new URL('../shaders/common.ts', import.meta.url), 'utf8'), whole = /fn @comes[\s\S]*?smoothstep\(\d+\.\d+, (\d+\.\d+), p\.dist\)/.exec(words); assert.equal(STOOD_IN, Number(whole![1]));
  for (const reach of [2, 11, 20, 30, 38]) { const { thin, gone } = blockGoes(reach, LEAVES.block); assert.ok(thin - reach >= STOOD_IN && thin <= gone * .8 + 1e-9 && gone <= LEAVES.block[1], `${reach} m: ${thin} to ${gone}`); }
  assert.deepEqual(blockGoes(43, LEAVES.block), { thin: 176, gone: 220 });
});

test('a shape that fits one page keeps its finest step longer, unless its copies are many triangles', () => {
  assert.ok(isPlain(60, 5000) && isPlain(800, 12) && !isPlain(800, 13) && !isPlain(801, 1));
});

test('a mesh falls into its pieces, and none is lost', () => {
  const g = mergeGeometries([box(1, .04, .04, 0), box(1, .3, .3, 5), box(3, .3, .3, 10), box(.06, .06, .06, 20)]), all = g.index!.count, by = sorted(g, (p) => NARROW.findIndex((n) => p.wide < n.wide));
  assert.deepEqual([...by].map(([k, q]) => [k, q.index!.count / 3]).sort(), [[-1, 24], [0, 12], [1, 12]]); assert.equal([...by.values()].reduce((s, q) => s + q.index!.count, 0), all);
  const [large, little] = bySize(g, 2.4); assert.equal(large!.index!.count / 3, 12); assert.equal(little!.index!.count / 3, 36); assert.equal(bySize(g, .01)[1], null);
});
