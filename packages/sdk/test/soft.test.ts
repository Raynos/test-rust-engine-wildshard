import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { OpenPack } from '../src/read.ts';
import { SOFT_WORDS, softByName, softNotes } from '../src/soft.ts';

/** Only what is asked of a pack here: walls of 1 m, each with its own material. */
const zone = (walls: { material: string; alpha?: string; kind?: string; solid?: false; marked?: true }[]): OpenPack => ({
  pack: {
    materials: walls.map((w) => ({ name: w.material, alpha: w.alpha ?? 'opaque' })), meshes: walls.map((_, i) => ({ name: `wall ${i}` })),
    instances: walls.map((w, i) => ({ mesh: i, material: i, kind: w.kind ?? 'static', xf: { at: 0, n: 1 }, ...(w.solid === false ? { solid: false } : {}) })),
    colliders: walls.flatMap((w, i) => (w.marked ? [{ mesh: i, instances: i, surface: 'rock' }] : [])),
  },
}) as unknown as OpenPack;

test('the hand-in asks about what is soft only since its material sounds like it', () => {
  const open = zone([{ material: 'waterfall rock' }, { material: 'Waterfall Rock', marked: true }, { material: 'pond water', solid: false }, { material: 'glass', alpha: 'blend' },
    { material: 'leaf', kind: 'plant' }, { material: 'leaves', kind: 'tree', marked: true }, { material: 'oak planks' }, { material: 'watering can' }]);
  assert.deepEqual(softByName(open).map((s) => [s.material, s.word, s.said]), [['waterfall rock', 'waterfall', false], ['Waterfall Rock', 'waterfall', true]]);
  const [note, ...more] = softNotes(open);
  assert.equal(more.length, 0);
  assert.match(note!, /people go through wall 0, .*'waterfall rock'.*solid\(object\) holds them, solid\(object, false\) lets them through/);
});

test('the kit and the cook know the same words', () => {
  const rust = readFileSync(join(import.meta.dirname, '../../../crates/cook/src/solid.rs'), 'utf8');
  const list = /const NO_WORDS: \[&str; \d+\] = \[([^\]]+)\]/.exec(rust)![1]!;
  assert.deepEqual([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort(), [...SOFT_WORDS].sort());
});
