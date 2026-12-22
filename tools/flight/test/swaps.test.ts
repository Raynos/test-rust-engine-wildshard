import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, distance, leafy } from "../src/swaps.ts";

const W = 160, H = 96;
const picture = (f: (x: number, y: number) => number) => {
  const rgba = new Uint8Array(W * H * 4).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = f(x, y), i = (y * W + x) * 4; rgba[i] = c >> 16; rgba[i + 1] = c >> 8 & 255; rgba[i + 2] = c & 255; }
  return { width: W, height: H, rgba };
};

test("a thing that changes is one swap at its place, and noise is none", () => {
  const a = picture(() => 0x404040), b = picture((x, y) => (x >= 32 && x < 60 && y >= 16 && y < 48 ? 0x606060 : 0x414141));
  const [one, ...more] = changes(a, b);
  assert.equal(more.length, 0);
  assert.deepEqual(one.box, [32, 16, 64, 48]);
  assert.equal(one.patches, 4);
  assert.equal(Math.round(one.strength), 32);
  assert.deepEqual(changes(a, picture(() => 0x424242)), []);
});
test("leaves are told from walls", () => {
  const box: [number, number, number, number] = [0, 0, 32, 32];
  assert.ok(leafy(picture(() => 0x408030), picture(() => 0x60a040), box));
  assert.ok(!leafy(picture(() => 0x806040), picture(() => 0xa08060), box));
  assert.ok(!leafy(picture(() => 0x408030), picture(() => 0x408030), box));
});
test("the distance comes from how far a named thing moves between two cameras", () => {
  // 83.14 pixels are 45 degrees here: 1 m apart, 4 pixels of shift, so 20.8 m.
  const a = picture((x) => (x >= 60 && x < 90 ? 0x123456 : 0x222222)), b = picture((x) => (x >= 56 && x < 86 ? 0x123456 : 0x222222));
  assert.ok(Math.abs(distance(a, b, [64, 16, 80, 48], 1)! - 20.8) < 0.1);
  assert.equal(distance(a, a, [64, 16, 80, 48], 1), null);
});
