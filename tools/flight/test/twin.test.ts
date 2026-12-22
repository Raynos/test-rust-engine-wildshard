import assert from "node:assert/strict";
import { test } from "node:test";
import { smooth } from "../src/light.ts";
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
