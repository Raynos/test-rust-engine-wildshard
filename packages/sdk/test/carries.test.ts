import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { solid } from '../src/index.ts';
import { carriesOf, holdsNobody } from '../src/carries.ts';
import { box, build } from './helpers.ts';

const lift = { seconds: 26, wait: 3, back: true, path: [[4, 1, 0], [4, 9, 0]] as [number, number, number][] };

test('what is solid of a mover, what is drawn of it, and boxes all become the same kind of shape', async () => {
  const open = await build((zone) => { zone.mover('the lift', solid(box('b'), { surface: 'wood' }), lift); });
  const [head, mover, points, faces, ...more] = carriesOf(open, { 'the *': { from: 'solid' } })!.trimEnd().split('\n');
  assert.deepEqual([head, mover, more], ['carries 1', 'mover the-lift 26 4 1 0', []]);
  assert.equal(points!.split(' ').length, 1 + 8 * 3); assert.match(faces!, /^faces wood 1( \d){36}$/);
  for (const carry of [{ from: 'drawn' as const, surface: 'wood' }, { from: 'drawn' as const, boxed: true, surface: 'wood' }, { boxes: [{ at: [0, 0, 0] as [number, number, number], size: [1, 1, 1] as [number, number, number] }], surface: 'wood' }]) {
    const text = carriesOf(open, { 'the lift': carry })!.split('\n');
    assert.deepEqual([...new Set(text[2]!.split(' ').slice(1))].sort(), ['-50', '50']); assert.match(text[3]!, /^faces wood 1( \d){36}$/);
  }
});

test('what the camera meets stands beside what is solid', async () => {
  const open = await build((zone) => { zone.mover('lift', box('b'), lift); });
  const roof = { at: [0, 3, 0], size: [2, 1, 2] } as const, lines = (carry: object): string[] => carriesOf(open, { lift: { from: 'drawn', surface: 'wood', ...carry } })!.trimEnd().split('\n');
  const [without, both] = [lines({}), lines({ sight: [roof] })];
  assert.deepEqual(both.slice(0, 4), without);
  assert.deepEqual(both.slice(4).map((l) => l.split(' ')[0]), ['sight-points', 'sight-faces']);
  assert.match(both[4]!, /^sight-points( -?\d+){24}$/); assert.match(both[4]!, / 350 /); assert.match(both[5]!, /^sight-faces wood 1( \d){36}$/);
});

test('planks side by side are one box, and loose bits are left out', async () => {
  const open = await build((zone) => {
    const deck = new Group();
    for (const x of [-1.02, 0, 1.02]) { const plank = box('plank'); plank.position.x = x; deck.add(plank); }
    const bolt = box('bolt'); bolt.scale.setScalar(.1); bolt.position.y = 2; deck.add(bolt);
    zone.mover('raft', deck, lift);
  });
  const faces = (carry: object): number => (carriesOf(open, { raft: { from: 'drawn', ...carry } })!.split('\n')[3]!.split(' ').length - 3) / 3;
  assert.equal(faces({}), 48); assert.equal(faces({ least: .5 }), 36); assert.equal(faces({ least: .5, boxed: true }), 12);
  // The bolt lies wholly in the box of air, the planks don't; and what is put in its place is there.
  const air = [{ at: [0, 2, 0], size: [.5, .5, .5] }];
  assert.equal(faces({ air }), 36); assert.equal(faces({ boxed: true, air }), 12); assert.equal(faces({ boxed: true, air, boxes: air }), 24);
});

test('an unseen shape that always holds people is there beside what is drawn', async () => {
  const faces = async (how: { always?: boolean; onFoot?: boolean }): Promise<number> => {
    const open = await build((zone) => {
      const deck = new Group(), rail = solid(box('rail'), { surface: 'wood', ...how }); rail.visible = false; rail.position.y = 1.5; deck.add(box('deck'), rail);
      zone.mover('lift', deck, lift);
    });
    return (carriesOf(open, { lift: { from: 'drawn', surface: 'wood' } })!.split('\n')[3]!.split(' ').length - 3) / 3;
  };
  assert.equal(await faces({ always: true }), 24); assert.equal(await faces({}), 12); assert.equal(await faces({ onFoot: true }), 12);
});

test('a name that is not there and a mover with nothing solid are refused', async () => {
  const open = await build((zone) => { zone.mover('lift', box('b'), lift); });
  assert.throws(() => carriesOf(open, { ferry: { from: 'drawn' } }), /no mover with this name/);
  assert.throws(() => carriesOf(open, { lift: { from: 'solid' } }), /nothing of it is solid/);
  assert.equal(carriesOf(open, {}), undefined);
});

test('what moves, is marked solid and is in no list is told, for people go through it', async () => {
  const open = await build((zone) => {
    for (const n of [1, 2, 3]) zone.mover(`plank ${n}`, solid(box('b')), lift);
    const rail = solid(box('rail'), { always: true }), boat = new Group(); rail.visible = false; boat.add(box('hull'), rail); zone.mover('boat', boat, lift);
    zone.mover('raft', solid(box('b')), lift); zone.mover('bird', box('b'), lift); zone.mover('ghost', solid(box('b'), false), lift); zone.add(solid(box('wall')));
  });
  const told = holdsNobody(open, { raft: { from: 'solid' } });
  assert.equal(told.length, 2); assert.match(told[0]!, /^'plank 1' and 2 more like it: /); assert.match(told[1]!, /^'boat': /);
  assert.deepEqual(holdsNobody(open, { 'plank *': { from: 'solid' }, boat: { from: 'solid' }, raft: { from: 'solid' } }), []);
});
