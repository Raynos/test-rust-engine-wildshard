import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { before, deal, near, shares, wrong, type Deal } from '../src/deal.ts';
import { written } from '../src/layout.ts';

const plan = JSON.parse(readFileSync(join(import.meta.dirname, '../plan.json'), 'utf8')) as Deal;

test("the plan's world keeps every rule: the middle, the shares, nobody beside a copy, no block twice, the heavy zone apart", () => {
  const g = deal(plan), n = g.names.map((_, k) => g.cells.filter((c) => c === k).length);
  assert.deepEqual(wrong(plan, g), []);
  assert.equal(n[0], 1); assert.equal(g.cells[(plan.size * plan.size - 1) / 2], 0);
  assert.equal(n.reduce((s, v) => s + v, 0), plan.size * plan.size);
  // Three times as often as the small ones, to the cell.
  const often = Object.values(plan.zones); assert.ok(n.slice(1).every((v, k) => Math.abs(v - 149 * often[k]!) <= 1), String(n));
});
test('the same plan gives the same file, another seed another one', () => {
  assert.equal(written(plan.seed, deal(plan)), written(plan.seed, deal(plan))); assert.notDeepEqual(deal(plan).cells, deal({ ...plan, seed: plan.seed + 1 }).cells);
});
test('a broken world is named: a second middle, two alike, a wrong share, the heavy zone too near', () => {
  const g = deal(plan), mid = (plan.size * plan.size - 1) / 2, heavy = g.names.indexOf(Object.keys(plan.apart!)[0]!);
  const said = (change: (c: number[]) => void): string => { const cells = [...g.cells]; change(cells); return wrong(plan, { names: g.names, cells }).join('; '); };
  assert.match(said((c) => { c[0] = 0; }), /once, in the middle/); assert.match(said((c) => { c[1] = c[0]!; }), /neighbours are the same/);
  assert.match(said((c) => { c[0] = c[0] === 5 ? 6 : 5; }), /its share is/); assert.match(said((c) => { c[mid + 2] = heavy; }), /nearer than 3/);
});
test('Play waits only for the middle and the zones round it, whatever the seed, and a heavier start is named', () => {
  const start = [plan.middle, ...Object.keys(plan.around!)].sort(), most = plan.first!.megabytes;
  for (const seed of [plan.seed, 1, 2]) assert.deepEqual(near(plan, deal({ ...plan, seed }), plan.first!.cells), start);
  const g = deal(plan), each = (most * 1e6) / start.length; assert.deepEqual(before(plan, g, () => each - 1).faults, []); assert.match(before(plan, g, () => each * 1.01).faults[0]!, /Play waits for .* MB/);
  const cells = [...g.cells], other = g.names.findIndex((n) => !start.includes(n)), mid = (plan.size * plan.size - 1) / 2; cells[mid + 2] = other; assert.match(wrong(plan, { names: g.names, cells }).join('; '), /Play would wait for it/);
});
test('shares add up, and rules about a zone that is not there are refused', () => {
  assert.deepEqual(shares(10, [3, 1]), [8, 2]); assert.equal(shares(6560, Object.values(plan.zones)).reduce((s, v) => s + v, 0), 6560);
  assert.throws(() => deal({ size: 9, seed: 1, middle: 'a', zones: { b: 1, c: 1, d: 1, e: 1, f: 1 }, apart: { x: 3 } }), /isn't one of the zones/);
  assert.throws(() => deal({ size: 9, seed: 1, middle: 'a', zones: { a: 1, b: 1 } }), /no share/);
});
