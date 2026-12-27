import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Zone } from '../src/author.ts';

/** The rows of a zone's water, by their number from north to south. */
const rows = (zone: Zone): Map<number, string[]> => {
  const out = new Map<number, string[]>();
  for (const line of zone.water.text()!.trimEnd().split('\n').slice(2)) { const z = Number(line.split(' ')[2]); out.set(z, [...(out.get(z) ?? []), line]); }
  return out;
};

test('water becomes rows of heights, one cell onto the shore, and a zone without any says nothing', () => {
  const zone = new Zone('wet', 1, 'travel');
  assert.equal(zone.water.text(), undefined);
  // A pool of 3 by 3 cells, 4 m deep, in ground at 0.
  zone.water.add({ high: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? -0.5 : undefined), bed: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? -4.5 : 0) });
  assert.deepEqual(zone.water.text()!.split('\n').slice(0, 2), ['water 1', 'cell 2']);
  const all = rows(zone);
  assert.deepEqual([...all.keys()], [-2, -1, 0, 1, 2]);
  assert.deepEqual(all.get(-2), ['row -2 -2 -6.5 -0.5*5']);
  assert.deepEqual(all.get(0), ['row -2 0 -6.5 -0.5*5']);
});

test('shallow water is left out, and below a dam it stays dry', () => {
  const zone = new Zone('dam', 1, 'full');
  zone.water.add({ high: (x) => (x < 0 ? 5 : x > 20 ? 0.5 : -Infinity), bed: () => 0, low: () => -1 });
  assert.deepEqual(rows(zone).get(0), ['row -125 0 -1 5*125']);
});

test('a height that is no number is refused', () => {
  const zone = new Zone('odd', 1, 'full'); zone.water.add({ high: () => 1, bed: () => Number.NaN });
  assert.throws(() => zone.water.text(), /isn't a number/);
});

test('a zone may say once where its water ends in the open', () => {
  const zone = new Zone('throat', 1, 'full'); zone.water.add({ high: (x) => (x < 0 ? 5 : undefined), bed: () => 0 });
  const before = zone.water.text()!; zone.water.open({ x: 140, z: -145, r: 32 });
  assert.equal(zone.water.text(), before.replace('cell 2\n', 'cell 2\nopen 140 -145 32\n'));
  assert.throws(() => zone.water.open({ x: 0, z: 0, r: 5 }), /one already/);
  assert.throws(() => new Zone('odd', 1, 'full').water.open({ x: 0, z: 0, r: Number.NaN }), /no number/);
});
