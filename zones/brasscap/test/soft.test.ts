import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSoft, past, soft } from '../src/cuts/soft.ts';

type P = [number, number, number];
const add = (m: { pos: number[] }, ...t: P[]) => () => { m.pos.push(...t.flat()); };
const seen = (t: P[]): P[] => t.map((p) => p.map(Math.fround) as P); // (as a shape gives its corners back)

test('a brace lets people through, and what stands between its ends still holds them', () => {
  const m = { pos: [] as number[] }, brace: P[] = [[10.1, 1.3, 20.7], [13.3, 4.1, 23.9], [13.3, 4.2, 23.9]], post: P[] = [[11, 2, 21], [11.2, 2, 21], [11.2, 3, 21.2]];
  add(m, ...post)(); past(m, add(m, ...brace));
  assert.equal(isSoft(seen(brace)), true); assert.equal(isSoft(seen([brace[1], brace[2], brace[0]])), true);
  assert.equal(isSoft(seen(post)), false); assert.equal(isSoft(seen([brace[0], brace[1], post[0]])), false);
});
test('cloth still lets people through by the box round it', () => {
  const m = { pos: [] as number[] }; soft(m, add(m, [50, 1, 50], [52, 1, 50], [52, 3, 50.1]));
  assert.equal(isSoft([[50.5, 1.5, 50], [51, 1.5, 50], [51, 2, 50.1]]), true); assert.equal(isSoft([[50.5, 1.5, 50], [51, 1.5, 50], [51, 2, 51]]), false);
});
