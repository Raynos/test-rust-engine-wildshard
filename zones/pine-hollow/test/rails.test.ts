// The unseen wall over a rail holds from its front only: it has to look at the floor beside it, and at a stair's mouth to both sides.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Physics } from '../src/cuts/solids.ts';
import { rails } from '../src/rails.ts';

const floor = (p: Physics, x0: number, x1: number, y: number): void => { p.addTrimesh(new Float32Array([x0, y, 0, x1, y, 0, x0, y, 10, x1, y, 10]), new Uint32Array([0, 2, 1, 1, 2, 3])); };
const wall = (p: Physics, x: number, y: number): void => { p.addTrimesh(new Float32Array([x, y - 0.3, 1, x, y + 1.3, 1, x, y - 0.3, 9, x, y + 1.3, 9]), new Uint32Array([0, 2, 1, 1, 2, 3])); };
/** Which ways its triangles look along x. */
function looks(p: Physics): number[] {
  const g = rails(p, 'a trial').mesh.geometry, at = g.getAttribute('position'), i = g.index!, out = new Set<number>();
  for (let t = 0; t < i.count; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => i.getX(t + k)), uy = at.getY(b) - at.getY(a), uz = at.getZ(b) - at.getZ(a), wy = at.getY(c) - at.getY(a), wz = at.getZ(c) - at.getZ(a); out.add(Math.sign(uy * wz - uz * wy)); }
  return [...out].sort();
}
test('at a drop it looks at the floor, whichever side that is on, though the wood goes on a little behind it', () => {
  const left = new Physics(); floor(left, -5, 0.4, 20); wall(left, 0, 20); assert.deepEqual(looks(left), [-1]);
  const right = new Physics(); floor(right, -0.4, 5, 20); wall(right, 0, 20); floor(right, -9, -0.5, 8); assert.deepEqual(looks(right), [1]);
});
test('with floor on both sides it holds from both', () => {
  const p = new Physics(); floor(p, -5, 0, 20); floor(p, 0, 5, 19); wall(p, 0, 20); assert.deepEqual(looks(p), [-1, 1]);
});
test('a builder without walls is not passed over in silence', () => { const p = new Physics(); floor(p, -5, 5, 20); assert.throws(() => rails(p, 'a trial'), /no walls/); });
