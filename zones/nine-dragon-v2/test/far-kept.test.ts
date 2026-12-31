import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { without } from '../tools/far.ts';

const mesh = (name: string) => ({ name });
const pack = () => ({
  meshes: ['world/house', 'world/calm house', 'world/plainer house', 'world/calm other', 'world/skyline'].map(mesh),
  instances: [{ mesh: 0 }, { mesh: 1, starts: 176 }, { mesh: 2, starts: 176 }, { mesh: 3, starts: 176 }, { mesh: 4, starts: 90 }],
  colliders: [{ mesh: 4 }, { mesh: 0 }],
});
const houses = new Set(['house', 'other']);

test('Only the far shapes that are named stay, and everything else keeps its shape', () => {
  const { head, out, missing } = without(pack(), new Set(['world/plainer house']), houses);
  assert.deepEqual(out, ['world/calm house', 'world/calm other']);
  assert.deepEqual(missing, []);
  assert.deepEqual(head.instances.map((i) => head.meshes[i.mesh]!.name), ['world/house', 'world/plainer house', 'world/skyline']);
  assert.deepEqual(head.colliders.map((i) => head.meshes[i.mesh]!.name), ['world/skyline', 'world/house']);
});

test('A named far shape that the pack lacks is told', () => {
  assert.deepEqual(without(pack(), new Set(['world/calm gone']), houses).missing, ['world/calm gone']);
});

test('Each name on the list is one of a house or stands far away by itself, and none is there twice', () => {
  const read = (n: string) => JSON.parse(readFileSync(new URL(`../assets/${n}`, import.meta.url), 'utf8'));
  const kept: string[] = read('far-kept.json'), things = new Set(read('calm.json').flatMap((h: { things: string[] }) => h.things));
  assert.equal(kept.length, 79);
  assert.equal(new Set(kept).size, kept.length);
  assert.deepEqual(kept.filter((k) => !things.has(k.replace(/^world\/(plainer |calm )?/, ''))), ['world/round tower windows']);
});
