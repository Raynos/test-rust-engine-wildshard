import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { Zone } from '../src/author.ts';

test('winds and lost ground become lines of text, and a zone without them says nothing', () => {
  const zone = new Zone('airy', 1, 'travel');
  assert.equal(zone.winds.text(), undefined);
  zone.winds.stream('up the hill', { along: [[0, 1, 0], new Vector3(4.004, 2, 0), [4.004, 2, 0], [8, 3, 0]], radius: 5, speed: 20, lets: 8 });
  zone.winds.stream('ring', { along: [[0, 0, 0], [4, 0, 0], [4, 0, 4], [0, 0, 0]], radius: 5, speed: 20, rank: 1, fades: 3 });
  zone.winds.lift('shaft', { at: [1, -20, 2], top: 5, radius: 3, speed: 12, lands: [9, 5, 2] });
  zone.winds.blast('vent', { from: [0, 0, 0], to: [10, 2, 0], high: 4, seconds: 2 });
  zone.winds.lost('rock', { at: [50, -90, 0], radius: 8, high: 12 }); zone.winds.hard('far', { at: [9, 1, 0], radius: 8, high: 12 }); zone.winds.deep(-200); zone.winds.dark('rock', { at: [1, -9, 2], top: -3, radius: 4 });
  assert.deepEqual(zone.winds.text()?.trimEnd().split('\n'), [
    'winds 1', 'stream up-the-hill 5 20 8 0 0 0 0 1 0 4 2 0 8 3 0', 'stream ring 5 20 20 3 1 1 0 0 0 4 0 0 4 0 4 0 0 0', 'lift shaft 1 -20 2 5 3 12 9 5 2',
    'blast vent 0 0 0 10 2 0 4 2', 'lost rock 50 -90 0 8 12', 'hard far 9 1 0 8 12', 'deep here -200', 'dark rock 1 -9 2 -3 4',
  ]);
});

test('a zone names its own mounts and where they come', () => {
  const zone = new Zone('shore', 1, 'full');
  zone.mount('boat', { where: ['water', 'land'] }); zone.mount('manta', { where: ['under'] });
  assert.deepEqual(zone.winds.text()?.trimEnd().split('\n'), ['winds 1', 'mount boat 1 1 0 0', 'mount manta 0 0 1 0']);
  assert.throws(() => zone.mount('manta', { where: ['air'] }), /already one with this name/);
  assert.throws(() => zone.mount('elk', { where: [] }), /comes nowhere/);
});

test('ladders and walls go into the same file', () => {
  const { winds } = new Zone('high', 1, 'full');
  winds.ladder('to the loft', { foot: [1, 0, 2], head: [1, 4, 2], out: [0, 2] });
  winds.wall('quarry', { foot: [5, 0, 0], head: [6, 9, 0], out: [-1, 0], width: 6 });
  assert.deepEqual(winds.text()?.trimEnd().split('\n'), ['winds 1', 'ladder to-the-loft 1 0 2 1 4 2 0 1 0.45', 'wall quarry 5 0 0 6 9 0 -1 0 3']);
  assert.throws(() => winds.ladder('flat', { foot: [0, 0, 0], head: [0, 0, 0], out: [1, 0] }), /height is/);
  assert.throws(() => winds.ladder('no way', { foot: [0, 0, 0], head: [0, 3, 0], out: [0, 0] }), /way out is 0/);
});

test('doors say where they are, where they lead, and whether that is in or out', () => {
  const { winds } = new Zone('halls', 1, 'full');
  winds.door('the hall', { at: [1, 0, 2], reach: 3, to: [1, -60, 9], facing: Math.PI }); winds.door('the hall back', { at: [1, -60, 8], reach: 2.5, to: [1, 0, 5], facing: 0, out: true });
  assert.deepEqual(winds.text()?.trimEnd().split('\n'), ['winds 1', 'door the-hall 1 0 2 3 1 -60 9 3.14 0', 'door the-hall-back 1 -60 8 2.5 1 0 5 0 1']);
  assert.throws(() => winds.door('far', { at: [0, 0, 0], reach: 0, to: [0, 0, 0], facing: 0 }), /reach is 0/);
});

test('a wind that cannot blow is refused with a way out', () => {
  const { winds } = new Zone('airy', 1, 'full'), good = { along: [[0, 0, 0], [9, 0, 0]] as const, radius: 5, speed: 20 };
  winds.stream('a', good);
  assert.throws(() => winds.stream('a', good), /already one with this name/);
  assert.throws(() => winds.stream('b', { ...good, along: [[0, 0, 0], [0, 0, 0]] }), /no length/);
  assert.throws(() => winds.stream('c', { ...good, speed: 0 }), /speed is 0/);
  assert.throws(() => winds.lift('d', { at: [0, 5, 0], top: 5, radius: 3, speed: 9 }), /height is 0/);
  assert.throws(() => winds.blast('e', { from: [0, 0, Number.NaN], to: [1, 1, 1], high: 2, seconds: 1 }), /numbers is missing/);
});

test('shapes that a zone calls loose become a list of their copies', async () => {
  const { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion } = await import('three'), { lower } = await import('../src/lower.ts');
  const make = (like: RegExp, stretched = 1): string | undefined => {
    const zone = new Zone('crates', 1, 'travel'), crate = new InstancedMesh(new BoxGeometry(1, 2, 1).translate(0, 1, 0), new MeshStandardMaterial(), 2);
    crate.name = 'old crate';
    crate.setMatrixAt(0, new Matrix4().makeTranslation(3, 0, 1)); crate.setMatrixAt(1, new Matrix4().compose(new Vector3(-3, 1, 0), new Quaternion(0, 1, 0, 0), new Vector3(2, 2 * stretched, 2)));
    zone.add(crate); zone.loose(like, { shape: 'box', kg: 40 });
    return lower({ slug: 'crates', seed: 1, source: 'test' } as Parameters<typeof lower>[0], zone, 'test').loose;
  };
  assert.deepEqual(make(/crate/)?.trimEnd().split('\n'), ['loose 1', 'box old-crate 0.5 1 0.5 0 1 0 40', 'at 3 0 1 0 0 0 1 1', 'at -3 1 0 0 1 0 0 2']);
  assert.throws(() => make(/barrel/), /no shape has such a name/);
  assert.throws(() => make(/crate/, 1.5), /stretched/);
});
