import assert from "node:assert/strict";
import { test } from "node:test";
import { smooth } from "../src/light.ts";
import { counted } from "../src/popfly.ts";
import { off } from "../src/twin.ts";

const grey = (change: [number, number, number][] = []) => {
  const p = { width: 20, height: 10, rgba: new Uint8Array(800).fill(100) };
  for (const [x, y, v] of change) p.rgba[(y * 20 + x) * 4 + 1] = v;
  return p;
};

test("one missing pixel is found where it is, and rounding isn't", () => {
  assert.equal(off(grey(), grey([[3, 4, 103]])), null);
  assert.deepEqual(off(grey(), grey([[3, 4, 160], [7, 9, 80]])), { pixels: 2, most: 60, box: [3, 4, 8, 10] });
  // What the two flights with hiding don't agree on says nothing about hiding.
  assert.deepEqual(off(grey(), grey([[3, 4, 160], [7, 9, 80]]), grey([[3, 4, 160]])), { pixels: 1, most: 20, box: [7, 9, 8, 10] });
});

test("an even blend, a jump, and a blend that pumps", () => {
  const even = smooth(Array.from({ length: 101 }, (_, i) => 20 + i), 100);
  assert.ok(even.step === 1 && even.range === 100 && even.pumped === 0 && Math.abs(even.takes - 0.89) < 0.011);
  const jump = smooth(Array.from({ length: 101 }, (_, i) => (i < 50 ? 20 : 120)), 100);
  assert.ok(jump.step === 100 && jump.at === 0.5 && jump.takes === 0);
  assert.equal(smooth([20, 60, 40, 120], 100).pumped, 40);
});

test("a flight counts from its own start, and one picture with a full list is enough to fail it", () => {
  const s = (lists_full: number, left_out: number, late: number, late_px?: number) => ({ lists_full, left_out, late, ...(late_px === undefined ? {} : { late_px }) });
  assert.deepEqual(counted([s(5, 0, 100), s(5, 0, 103)]), { jumped: null, full: 0, leftOut: 0, late: 3, after: null, px: null });
  assert.equal(counted([s(5, 0, 0), s(9, 4, 0), s(9, 0, 0)]).full, 1);
  assert.equal(counted([s(0, 7, 0), s(0, 0, 0)]).full, 1);
  assert.equal(counted([s(0, 0, 0, 0.5), s(0, 0, 2, 2), s(0, 0, 2, 0)]).px, 2);
  assert.throws(() => counted([{}, {}]), /doesn't count/);
});
