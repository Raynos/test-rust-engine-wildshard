import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE } from '../../../zones/roads/bend.ts';
import { faceOf, wallsOn, type Piece, type Sheet } from '../src/clad.ts';
import { SIDES, type Side } from '../src/solid.ts';

/** A flat face `tall` metres high on one side, `long` metres along it from the middle. */
function face(side: Side, long: number, tall: number): Sheet {
  const wide = side === 'west' || side === 'east', out = (side === 'east' || side === 'south' ? 1 : -1) * SIDE, at = (s: number, y: number): number[] => (wide ? [out, y, s] : [s, y, out]);
  return { pos: [at(-long, 0), at(long, 0), at(long, tall), at(-long, tall)].flat(), tris: [0, 1, 2, 0, 2, 3] };
}
const piece: Piece = { near: 0, far: null, low: [-4, -.5, -2.4], high: [4, 10, .4], ledges: [[0, 6, -.5]] };
/** Where a point of a piece comes to stand. */
const put = (m: readonly number[], p: readonly number[]): number[] => [0, 4, 8].map((r) => m[r]! * p[0]! + m[r + 1]! * p[1]! + m[r + 2]! * p[2]! + m[r + 3]!);
const outward = (side: Side, p: readonly number[]): number => (side === 'east' ? p[0]! : side === 'west' ? -p[0]! : side === 'south' ? p[2]! : -p[2]!);

test('walls stand upright on every side, their faces to the road and their backs in the sheet', () => {
  for (const side of SIDES) {
    const { walls, tufts } = wallsOn(side, face(side, 100, 40), [piece], 1); assert.ok(walls.length > 100, `${side}: ${walls.length}`); assert.equal(tufts.length, walls.length * 24);
    for (const { xf } of walls) {
      const foot = put(xf, [0, 0, 0]), top = put(xf, [0, 8, 0]), front = put(xf, [0, 4, .4]), back = put(xf, [0, 4, -2.4]);
      assert.ok(top[1]! - foot[1]! > 7.9, 'upright'); assert.ok(outward(side, front) > SIDE + .5, 'its front is out of the sheet'); assert.ok(outward(side, back) < SIDE, 'and its back in it');
      const [a, b, c] = [0, 1, 2].map((k) => [xf[k]!, xf[k + 4]!, xf[k + 8]!]); assert.ok(a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!) > 0, 'never a mirror image');
    }
  }
});

test('they cover the face, and none stands over the brink or past its ends', () => {
  const { walls } = wallsOn('north', face('north', 100, 40), [piece], 1);
  for (const { xf } of walls) { assert.ok(put(xf, [0, 10, 0])[1]! <= 40 + 1.2, `${put(xf, [0, 10, 0])}`); for (const x of [-4, 4]) assert.ok(Math.abs(put(xf, [x, 4, 0])[0]!) < 101); }
  // every place of the face lies behind a wall, but for a few gaps between them
  let bare = 0, all = 0; for (let s = -90; s <= 90; s += 2) for (let y = 3; y <= 37; y += 2) { all++; if (!walls.some(({ xf }) => { const [x, h] = put(xf, [0, 0, 0]) as [number, number]; const k = Math.hypot(xf[0]!, xf[4]!, xf[8]!); return Math.abs(s - x) < 4 * k && y > h - .5 && y < h + 10 * k; })) bare++; }
  assert.ok(bare / all < .02, `${bare} of ${all}`);
});

test('a low bank stays bare, and the same place gets the same walls again', () => {
  assert.equal(wallsOn('west', face('west', 100, 4), [piece], 1).walls.length, 0);
  assert.deepEqual(wallsOn('west', face('west', 60, 20), [piece], 7), wallsOn('west', face('west', 60, 20), [piece], 7));
});

test('the face is found where it stands, and nowhere else', () => {
  const at = faceOf('east', face('east', 10, 5)); assert.equal(at(0, 2), SIDE); assert.equal(at(11, 2), null); assert.equal(at(0, 6), null);
});
