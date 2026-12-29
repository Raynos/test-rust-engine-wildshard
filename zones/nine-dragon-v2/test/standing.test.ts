import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standing, type Drawn, type Line } from '../src/standing.ts';

const SIDES = [0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6];
/** a box from corner to corner; its corners go through x first, then y, then z */
const box = (lo: number[], hi: number[]): Drawn => ({ pos: Array.from({ length: 24 }, (_, i) => (Math.floor(i / 3) >> (i % 3) & 1 ? hi : lo)[i % 3]!), idx: [...SIDES], at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] });
const FLOOR = box([-9, -1, -9], [9, 0, 9]), WAY: Line[] = [[[-8, 0, -3], [8, 0, -3]]], tris = (drawn: Drawn[], more: Drawn[] = []): number => standing(drawn, [FLOOR, ...more], WAY).length / 9;

test('a crate beside a main way stops people from its four sides, and its top carries them', () => assert.equal(tris([box([0, 0, 0], [1, 1, 1])]), 10));
test('a pane of glass stops them from the side that is drawn', () => { const pane = { pos: [0, 0, 0, 2, 0, 0, 2, 2.5, 0, 0, 2.5, 0], idx: [0, 2, 1, 0, 3, 2] }; assert.equal(tris([pane]), 2); const two = standing([pane], [FLOOR], WAY); assert.ok([...two].every((v, i) => i % 3 !== 2 || v === 0)); });
test('what lies on the floor, hangs overhead or is thin as a wire stays open', () => { assert.equal(tris([box([0, 0, 0], [1, .2, 1])]), 0); assert.equal(tris([box([0, 1.8, 0], [1, 2.6, 1])]), 0); assert.equal(tris([box([0, 0, 0], [.05, 2, .05])]), 0); });
test('nothing gets solid on a main way itself, nor far from all of them', () => { assert.equal(tris([box([0, 0, -3.4], [1, 1, -2.6])]), 0); assert.equal(standing([box([40, 0, 40], [41, 1, 41])], [box([30, -1, 30], [50, 0, 50])], WAY).length, 0); });
test('of a large table across a main way only the two sides stop people that nobody on the way meets', () => assert.equal(tris([box([-4, 0, -6], [4, 1, 0])]), 4));
test('a way that is noted higher than its floor stays open down on the floor', () => assert.equal(standing([box([0, 0, -3.4], [1, 1, -2.6])], [FLOOR], [[[-8, 2, -3], [8, 2, -3]]]).length, 0));
test('a low lip across a main way stays open, also where the way is noted a little above the floor', () => assert.equal(standing([box([-3, 0, -3.2], [3, .55, -2.8])], [FLOOR], [[[0, .26, -8], [0, .26, 3]]]).length, 0));
test('what is solid already gets no second skin', () => { const c = box([0, 0, 0], [1, 1, 1]); assert.equal(tris([c], [c]), 0); });
