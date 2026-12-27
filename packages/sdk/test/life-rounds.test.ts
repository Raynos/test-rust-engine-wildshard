import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jumpOf, jumpsOf, person, type Leg, type Move, type Step } from '../src/life.ts';

const moment = (x: number): Float32Array => Float32Array.of(1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0);
const move = (name: string, at: number[], loops = true): Move => ({ name, seconds: 1, loops, speed: 0, moments: at.map(moment) });
const moves = [move('stand', [0, 0.1, 0.2, 0.1]), move('walk', [0, 0.1, 0.2, 0.1])];
const place = (x: number) => ({ x, y: 0, z: 0, yaw: 0 }), step = (x: number, seconds = 1): Step => ({ ...place(x), seconds });
const jumps = (...plan: Leg[]): string[] => jumpsOf(person({ id: 'a', name: 'Ann', form: 0, look: 0, talks: 0, plan }), moves);

test('there and back is a round', () => {
  assert.deepEqual(jumps({ at: place(0), seconds: 5, does: 0 }, { way: [step(0), step(1), step(2, 0)], does: 1 }, { way: [step(0), step(1), step(2, 0)], does: 1, back: true }), []);
});
test('a round that ends elsewhere is refused, with both names', () => {
  const [said, ...more] = jumps({ at: place(0), seconds: 5, does: 0 }, { way: [step(0), step(1), step(2, 0)], does: 1 });
  assert.equal(more.length, 0); assert.match(said!, /Ann: "walk" ends 2.00 m from where "stand" begins/);
});
test('so is one that hurries home in its last step', () => {
  assert.match(jumps({ way: [step(0), step(1), step(2), step(3, 0.1), step(0, 0)], does: 1 })[0]!, /Ann: "walk" goes 30.0 m\/s from step 4 to 5 of 5/);
});
test('behind a door nobody sees a jump', () => {
  assert.deepEqual(jumps({ at: place(9), seconds: 5, does: 0, hidden: true }, { way: [step(0), step(1, 0)], does: 1 }), []);
});
test('a movement whose end is far from its beginning is refused', () => {
  assert.equal(jumpOf(moves[1]!), undefined);
  assert.match(jumpOf(move('bow', [0, 0.1, 0.2, 0.3, 0.4, 0.5]))!, /"bow"/);
  assert.equal(jumpOf(move('fall', [0, 0.1, 0.2, 0.3, 0.4, 0.5], false)), undefined);
});
