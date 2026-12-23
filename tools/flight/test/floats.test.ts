import assert from "node:assert/strict";
import { test } from "node:test";
import { Floats, fresh, floorOf, islands, skyShare } from "../src/floats.ts";
import type { Picture } from "../src/picture.ts";

const W = 200, H = 160;
type Box = [x: number, y: number, w: number, h: number, colour?: [number, number, number]];
/** Sky with a slope from top to bottom, and boxes in it. */
function scene(...boxes: Box[]): Picture {
  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.set([110 + y / 4, 145 + y / 4, 195, 255], (y * W + x) * 4);
  for (const [x, y, w, h, c = [30, 50, 20]] of boxes) for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) rgba.set(c, (v * W + u) * 4);
  return { width: W, height: H, rgba };
}
const TREE: Box = [80, 40, 30, 120];

test("a speck beside a tree floats, one that touches the tree doesn't", () => {
  assert.deepEqual(islands(scene(TREE)), []);
  const [one, ...more] = islands(scene(TREE, [70, 60, 4, 3]));
  assert.deepEqual([one.box, one.area, more.length], [[70, 60, 74, 63], 12, 0]);
  assert.deepEqual(islands(scene(TREE, [74, 60, 6, 2])), []);
  // Joined by a branch one pixel thin, or from corner to corner.
  assert.deepEqual(islands(scene(TREE, [70, 60, 4, 3], [74, 61, 6, 1])), []);
  assert.deepEqual(islands(scene(TREE, [77, 37, 3, 3])), []);
});
test("specks close together all float", () => assert.equal(islands(scene(TREE, [60, 60, 3, 3], [65, 61, 3, 3], [62, 66, 4, 2])).length, 3));
test("no island: a gap in a cloud, what lies before land, what is large, what is cut off by the edge or below the horizon", () => {
  assert.deepEqual(islands(scene([20, 20, 60, 40, [225, 228, 230]], [40, 35, 5, 5, [170, 185, 205]])), []);
  assert.deepEqual(islands(scene([0, 80, W, 80, [120, 160, 70]], [40, 100, 4, 4])), []);
  assert.deepEqual(islands(scene([40, 40, 18, 18])), []);
  assert.deepEqual(islands(scene([0, 40, 4, 4])), []);
  assert.deepEqual(islands(scene([40, 120, 4, 4]), 80), []);
});
test("only a piece that stays longer than a tenth of a second counts, and it is followed as it moves", () => {
  const fly = (pictures: number, step: number) => { const f = new Floats(); for (let i = 0; i < 20; i++) f.add(i / 30, i < pictures ? islands(scene([20 + i * step, 40, 4, 4])) : []); return f.end(); };
  assert.equal(fly(4, 0).length, 0);
  assert.equal(fly(5, 0).length, 1);
  const [long, ...more] = fly(20, 5);
  assert.deepEqual([long.pictures, more.length], [20, 0]);
});
test("the horizon is in the middle when the camera looks level, and lower when it looks up", () => {
  assert.equal(floorOf([0, 0, 0, 0, 0, 0, 0, 0], 100), 50);
  assert.ok(floorOf([0, 0, 0, 0, 0, 0, 0, 0.3], 100) > 70 && floorOf([0, 0, 0, 0, 0, 0, 0, -0.3], 100) < 30);
  assert.ok(skyShare(scene()) > 0.99 && skyShare(scene([0, 0, W, H])) === 0);
});
test("a piece is new only if the older film doesn't show it on the same path", () => {
  const film = (...from: [number, number][]) => { const f = new Floats(); for (let i = 0; i < 15; i++) f.add(i / 30, islands(scene(...from.map(([x, y]): Box => [x + 4 * i, y, 4, 4])))); return f.end(); };
  const old = film([20, 40]);
  assert.equal(fresh(film([20, 40]), old).length, 0);
  assert.equal(fresh(film([22, 42]), old).length, 0);
  const more = fresh(film([20, 40], [20, 90]), old);
  assert.deepEqual([more.length, more[0].path[0][2] > 80], [1, true]);
  assert.equal(fresh(old, []).length, 1);
});
