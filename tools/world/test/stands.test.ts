// Where our tools stand: in the zone's own cell of whatever world is loaded, and nowhere if the zone isn't in it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellOf, poseOf, stands } from '../src/stands.ts';

/** The start of a world file, `wide` cells each way: `at` has the kind of each, and `turned` the cells with a quarter turn. */
function world(names: string[], at: number[], turned: number[] = []): Buffer {
  const head = Buffer.alloc(192), kinds = Buffer.alloc(names.length * 128), cells = Buffer.alloc(at.length * 64);
  head.write('WSWORLD1'); head.writeUInt32LE(192, 12);
  [['SHRD', 128, 192, names.length], ['CELL', 64, 192 + kinds.length, at.length]].forEach(([tag, ...rows], i) => { head.write(tag as string, 128 + i * 32); rows.forEach((n, k) => head.writeUInt32LE(n as number, 132 + i * 32 + k * 4)); });
  names.forEach((name, i) => kinds.write(name, i * 128 + 40)); at.forEach((kind, i) => { cells.writeUInt32LE(kind, i * 64); cells[i * 64 + 4] = turned.includes(i) ? 1 : 0; });
  return Buffer.concat([head, kinds, cells]);
}

test('a zone is found in the cell nearest to the start, and never in one with a turn', () => {
  const w = world(['a', 'b', 'c'], [1, 0, 1, 0, 0, 1, 1, 0, 1]);
  assert.deepEqual(cellOf(w, 'a'), [0, 0]); assert.deepEqual(cellOf(w, 'b'), [1, 0]);
  assert.deepEqual(cellOf(world(['a', 'b'], [1, 0, 0, 0, 0, 1, 0, 0, 0], [5]), 'b'), [-1, -1]);
  assert.throws(() => cellOf(w, 'c'), /stands nowhere/); assert.throws(() => cellOf(w, 'd'), /stands nowhere/);
});

test('a view goes with its zone when the world is shuffled', () => {
  const all = { 'a-b': { views: { far: [1, 2, 3, 4, 5] as [number, number, number, number, number] } }, a: { views: {} } };
  const pose = (at: number[]) => poseOf('a-b-far', world(['x', 'a-b'], at), all);
  assert.deepEqual(pose([0, 0, 0, 0, 1, 0, 0, 0, 0]), [0, 0, 0, 1, 2, 3, 4, 5]); assert.deepEqual(pose([0, 0, 1, 0, 0, 0, 0, 0, 0]), [0, 1, -1, 1, 2, 3, 4, 5]);
  assert.deepEqual(poseOf('start', world(['x', 'a-b'], [0, 0, 0, 0, 1, 0, 0, 0, 0]), all), [0, 0, 0, 1, 2, 3, 4, 5]); assert.throws(() => poseOf('start', world(['a'], [0]), all), /where to stand in a/);
  assert.throws(() => poseOf('a-b-near', world(['a-b'], [0]), all), /There are a-b-far/);
});

test('every zone says places inside itself', () => {
  const all = stands(); assert.ok(Object.keys(all).length > 0);
  const inside = (zone: string, what: string, x: number, z: number) => assert.ok(Math.abs(x) <= 256 && Math.abs(z) <= 256, `${zone}: ${what} is outside`);
  for (const [zone, s] of Object.entries(all)) {
    for (const [name, v] of Object.entries(s.views)) { assert.equal(v.length, 5, `${zone}: ${name}`); inside(zone, name, v[0], v[2]); }
    for (const v of s.tabs?.flat ?? []) inside(zone, 'flat', v[0], v[2]);
    for (const v of [...s.sights?.open ?? [], ...s.sights?.wall ?? []].flat()) inside(zone, 'sights', v[0], v[2]);
  }
});
