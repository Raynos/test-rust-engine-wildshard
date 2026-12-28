import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build, canTurn, facing, type Kind } from '../src/layout.ts';
import { readFileSync } from 'node:fs';
import { CORNER, crowded, make, repeats, touching, TRAILER } from '../src/shuffle.ts';
import { SIDES, type Side } from '../src/solid.ts';

/** The first demo's nine kinds. The village stands once, in the middle. */
const NINE = ['pine-hollow', 'cratefall', 'signal-dunes', 'brasscap', 'sky-reach', 'driftwood', 'nalati', 'mossgate', 'nine-dragon'] as const;
const kind = (name: string, height: number | null = 0): Kind => ({ name, gates: Object.fromEntries(SIDES.map((s) => [s, { height, open: height === 0 }])) as Record<Side, { height: number | null; open: boolean }> });
const wish = (size: number, kinds: readonly string[] = NINE, seed = 81) => ({ size, seed, middle: 'village', kinds, trailer: true });

test('nine kinds: no zone touches its own kind, no 3 x 3 block comes twice, and all are used alike', () => {
  for (const size of [3, 5, 9, 81]) {
    const g = make(wish(size));
    assert.equal(touching(g.cells, size), 0); assert.equal(repeats(g.cells, size), 0); assert.deepEqual(g.notes, []);
    const count = g.names.map((_, k) => g.cells.filter((c) => c === k).length);
    assert.equal(count[0], 1, 'one village');
    if (size === 81) assert.ok(Math.max(...count.slice(1)) - Math.min(...count.slice(1)) <= 4, count.join());
    const mid = (size - 1) / 2;
    TRAILER.forEach((row, z) => row.forEach((name, x) => assert.equal(g.names[g.cells[(mid + z - 1) * size + mid + x - 1]], name)));
  }
});
test('the checks see a zone beside its own kind, at a corner too, and a block that comes twice', () => {
  assert.equal(touching([0, 1, 2, 0], 2), 1); assert.equal(touching([0, 1, 1, 2], 2), 1); assert.equal(touching([0, 0, 1, 2], 2), 1); assert.equal(touching([0, 1, 0, 2], 2), 1); assert.equal(touching([0, 1, 2, 3], 2), 0);
  const g = make(wish(9)), bad = [...g.cells];
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) bad[(z + 6) * 9 + x + 6] = bad[z * 9 + x];
  assert.equal(repeats(bad, 9), 1);
});
test('fewer kinds: the rule holds from four up, and what cannot hold is said', () => {
  for (const n of [4, 5, 6, 7, 8]) for (const size of [3, 5, 9, 21]) { const g = make(wish(size, NINE.slice(0, n))); assert.equal(g.touching, 0, `${n} kinds, ${size} wide`); assert.equal(g.names[g.cells[(g.cells.length - 1) / 2]], 'village'); assert.equal(g.repeats > 0, g.notes.some((t) => t.includes('come before'))); }
  assert.equal(make(wish(5, ['village', 'glowfen', 'sky-reach', 'nine-dragon'])).touching, 0);
  const two = make(wish(5, ['village', 'glowfen']));
  assert.ok(two.touching > 0); assert.ok(two.notes.some((t) => t.includes('At least four kinds are needed')));
  assert.ok(make(wish(5, NINE.slice(0, 5))).notes.some((t) => t.includes("trailer's map is not complete")));
  assert.throws(() => make(wish(4))); assert.throws(() => make(wish(5, ['a', 'a'])));
});
test('four kinds with many shaders of their own never meet at a corner', () => {
  const kinds = ['a', 'b', 'c', 'd', 'mill', 'shore', 'wood', 'moor', 'lake'], own = Object.fromEntries(kinds.map((k, i) => [k, i < 4 ? 24 : 2])), plain = { ...wish(41, kinds), trailer: false, middle: 'mill' };
  const w = make({ ...plain, own }), heavy = w.names.map((n) => own[n]!);
  assert.deepEqual([w.crowded, w.touching, w.repeats, crowded(w.cells, 41, heavy)], [0, 0, 0, 0]);
  // Shuffled as if nobody knew, they do meet: so the test shows something.
  const was = make(plain); assert.ok(crowded(was.cells, 41, was.names.map((n) => own[n]!)) > 0);
  // And who says nothing of it gets the world that they had.
  assert.deepEqual(make({ ...plain, own: {} }).cells, was.cells);
  // Where it can't be, it is said, with who has too many.
  const full = make({ ...plain, size: 5, kinds: ['a', 'b', 'c', 'd'], middle: 'a', own }); assert.ok(full.crowded > 0); assert.ok(full.notes.some((t) => /a 24, b 24, c 24, d 24/.test(t)), full.notes.join());
});
test('the room at a corner is the engine\'s', () => {
  const rust = readFileSync(new URL('../../../crates/format/src/limits.rs', import.meta.url), 'utf8'), most = Number(/SHADERS: Limit = four\("[^"]+", (\d+)\)/.exec(rust)![1]), free = Number(/const FREE: u32 = (\d+)/.exec(rust)![1]);
  assert.equal(CORNER, most - Math.floor(most / free));
});
test('the same wish gives the same file, and another seed another one', () => {
  const kinds = ['village', ...NINE].map((n) => kind(n)), plan = { ...wish(81), turn: true, shard: (n: string) => `${n}.wshard` }, a = build(plan, kinds);
  assert.equal(build(plan, kinds).text, a.text); assert.notEqual(build({ ...plan, seed: 82 }, kinds).text, a.text);
  const j = JSON.parse(a.text) as { half: number; shards: string[]; cells: { shard: number; turn?: number }[] };
  assert.equal(j.half, 40); assert.equal(j.cells.length, 6561); assert.equal(j.shards[0], 'village.wshard'); assert.ok(j.cells.every((c) => j.shards[c.shard]));
});
test('only zones with a gate on every side are turned, and never the trailer\'s nine', () => {
  const kinds = ['village', ...NINE].map((n) => kind(n, n === 'nalati' ? 2 : 0)), w = build({ ...wish(9), turn: true, shard: (n) => n }, kinds);
  assert.ok(w.turns.some((t) => t > 0)); assert.ok(!canTurn(kind('x', null)));
  w.cells.forEach((c, i) => { const x = i % 9, z = Math.floor(i / 9); if (w.names[c] === 'nalati' || (Math.abs(x - 4) <= 1 && Math.abs(z - 4) <= 1)) assert.equal(w.turns[i], 0); });
  assert.equal(facing('north', 0), 'north'); assert.equal(facing('north', 1), 'east');      // anti-clockwise takes the east side to the north
  assert.ok(w.notes.some((t) => t.includes('nalati') && t.includes('2.00 m')));
  assert.ok(build({ ...wish(9), turn: false, shard: (n) => n }, kinds).turns.every((t) => t === 0));
});
