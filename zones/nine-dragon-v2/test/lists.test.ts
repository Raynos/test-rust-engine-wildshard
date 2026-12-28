// An old or a cut list can't pass for the city's: the packed ones are held against what the importer found last.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PACKS, stale, type Found, type Packed } from '../src/lists.ts';
import { stands, unlike, type Stood } from '../src/whole.ts';

const f: Found = { by: 'now', lists: { things: 'a', own: 'b', signs: 'c', doors: 'd', posts: 'e', skyline: 'f' }, things: {} };
const all = (): Packed => Object.fromEntries(Object.entries(PACKS).map(([t, l]) => [t, Object.fromEntries(l.map((k) => [k, f.lists[k]]))]));
test('what was packed from the newest lists passes', () => assert.deepEqual(stale(f, all(), 'now'), []));
test('an old list, one that nobody noted, and an importer that has changed are named', () => {
  const p = all(); p['pack-things'] = { things: 'old' }; delete p.boards;
  const said = stale(f, p, 'later'); assert.equal(said.length, 3); assert.match(said[0]!, /import-things/); assert.match(said[1]!, /pack-things.*things/); assert.match(said[2]!, /boards.*signs/);
});
test('a thing that is missing, and one of another name, are named', () => {
  const is: Stood = {}, said: Stood = {}; for (const x of [1, 2]) stands(said, 'hum-street', 'workshop/vise', 0, [x, 0, 0]); stands(is, 'hum-street', 'workshop/vise', 0, [1, 0, 0]); stands(is, 'hum-street', 'workshop/bench', 0, [2, 0, 0]);
  assert.equal(unlike(said, is).length, 2);
});
