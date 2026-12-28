import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beside } from '../world/src/old.ts';
import { LIST } from '../world/src/rooms.ts';
import { inside, lines, plain, read, wrongRoads, type P2 } from './roads.ts';

const text = (b: unknown): string | undefined => (b === undefined ? undefined : String(b));
test('every zone has its roads on the map, or says that it has none', () => {
  const wrong = Object.keys(JSON.parse(readFileSync(LIST, 'utf8')) as object).flatMap((z) => { const map = text(beside(z, 'map.txt')); return map === undefined ? [] : wrongRoads(z, map, text(beside(z, 'roads.txt'))); });
  assert.deepEqual(wrong, []);
});

test('a map without a road, or with others than the list, is found', () => {
  const list = 'road mill lane | 4 | 0,0 10,0\nroad path | 1.8 | 0,0 0,20 5,30\n', map = `map 1\n${lines(read(list).roads)}low 0\n`, empty = 'map 1\nwide 0\nroads \nlow 0\n';
  assert.equal(map, 'map 1\nwide 2.3\nroads M0 0L10 0M0 0L0 20L5 30\nroad 4 M0 0L10 0\nroad 2 M0 0L0 20L5 30\nlow 0\n');
  assert.deepEqual(wrongRoads('mill', map, list), []);
  assert.match(wrongRoads('mill', empty)[0]!, /no road on the map/);
  assert.match(wrongRoads('mill', empty, list)[0]!, /other roads/);
  assert.match(wrongRoads('mill', map, 'none | all water\n')[0]!, /other roads/);
  assert.deepEqual(wrongRoads('mill', empty, 'none | all water\n'), []);
  assert.deepEqual(wrongRoads('mill', 'map 1\nwide 14\nroads M0 0L9 9\nlow 0\n'), [], 'a route of the cooked file');
});

test('a list that says nothing, or nonsense, is refused', () => {
  for (const [list, why] of [['', /no road/], ['# only a remark\n', /no road/], ['none\n', /say why/], ['none | water\nroad a | 2 | 0,0 1,1\n', /says that there are none/], ['road a | 0 | 0,0 1,1\n', /line 1: the width/],
    ['road a | 2 | 0,0\n', /two points/], ['road a | 2 | 0,0 1,x\n', /two points/], ['road a | 2 | 0,0 300,0\n', /more than 250 m/], ['way a | 2 | 0,0 1,1\n', /a line is/]] as const) assert.throws(() => read(list), why, list);
});

test('a road is cut at the border, and a loop keeps its shape', () => {
  assert.deepEqual(inside([[0, 0], [0, 300]]), [[[0, 0], [0, 250]]]);
  assert.deepEqual(inside([[-300, 0], [300, 0]]), [[[-250, 0], [250, 0]]]);
  assert.deepEqual(inside([[240, 0], [260, 0], [260, 10], [240, 10]]), [[[240, 0], [250, 0]], [[250, 10], [240, 10]]]);
  assert.deepEqual(inside([[260, 0], [300, 9]]), []);
  const ring = Array.from({ length: 41 }, (_, i): P2 => [Math.sin(i / 20 * Math.PI) * 80, Math.cos(i / 20 * Math.PI) * 80]);
  assert.ok(plain(ring, .6).length > 12);
});
