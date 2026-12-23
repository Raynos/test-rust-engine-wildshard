import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { compare, decodePng, encodePng, findHoles, findSlits, flatness, isBack, type Picture } from "../src/picture.ts";

const picture = (w: number, h: number, at: (x: number, y: number) => [number, number, number]): Picture => {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set([...at(x, y), 255], (y * w + x) * 4);
  return { width: w, height: h, rgba };
};
const wavy = picture(64, 40, (x, y) => [x * 4, y * 6, (x * y) % 256]);

test("PNG out and in is the same picture", () => assert.deepEqual(decodePng(encodePng(wavy)).rgba, wavy.rgba));
test("all five PNG row filters are undone", () => {
  const png = encodePng(wavy), stride = wavy.width * 4, raw = Buffer.alloc((stride + 1) * wavy.height), px = wavy.rgba;
  for (let y = 0; y < wavy.height; y++) {
    const f = y % 5;
    raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? px[y * stride + i - 4] : 0, b = y ? px[(y - 1) * stride + i] : 0, c = y && i >= 4 ? px[(y - 1) * stride + i - 4] : 0;
      const p = a + b - c, near = [a, b, c].reduce((m, v) => (Math.abs(p - v) < Math.abs(p - m) ? v : m), a);
      raw[y * (stride + 1) + 1 + i] = px[y * stride + i] - [0, a, b, (a + b) >> 1, near][f];
    }
  }
  const data = deflateSync(raw), chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0); chunk.write("IDAT", 4); data.copy(chunk, 8);
  assert.deepEqual(decodePng(Buffer.concat([png.subarray(0, 33), chunk, png.subarray(-12)])).rgba, px);
});
test("a damaged PNG is refused", () => assert.throws(() => decodePng(Buffer.from("not a picture"))));
test("comparing finds the one pixel that changed", () => {
  const b = { ...wavy, rgba: wavy.rgba.slice() };
  b.rgba[(7 * 64 + 9) * 4 + 1] += 30;
  const d = compare(wavy, b);
  assert.deepEqual([d.max, d.at, d.changed], [30, [9, 7], 1 / (64 * 40)]);
  assert.ok(Math.abs(d.mean - 30 / (64 * 40 * 3)) < 1e-9);
  assert.equal(compare(wavy, wavy).max, 0);
  assert.throws(() => compare(wavy, picture(10, 10, () => [0, 0, 0])), /size/);
});
test("one magenta pixel is a hole; pink and purple are not", () => {
  const p = picture(50, 50, (x, y) => (x === 20 && y === 30 ? [255, 0, 255] : x === 5 ? [255, 60, 255] : [200, 0, 255]));
  assert.deepEqual(findHoles(p), { pixels: 1, box: [20, 30, 20, 30] });
  assert.equal(findHoles(wavy).pixels, 0);
  p.rgba.set([0, 255, 255, 255], (31 * p.width + 21) * 4);
  assert.deepEqual([findHoles(p).pixels, findHoles(p, isBack)], [1, { pixels: 1, box: [21, 31, 21, 31] }], "what has no colours is counted apart");
  p.rgba.set([255, 0, 0, 255], (31 * p.width + 21) * 4);
});
test("a slit thinner than a pixel is seen by its tint; broad pink things aren't slits", () => {
  const tinted = [151, 33, 164] as const, ground = (x: number) => [60 + x, 70, 50] as const;
  const p = picture(50, 50, (x, y) => (x === 20 && y >= 10 && y < 30 ? [...tinted] : [...ground(x)]));
  assert.deepEqual([findHoles(p).pixels, findSlits(p)], [0, { pixels: 20, box: [20, 10, 20, 29] }]);
  assert.equal(findSlits(picture(50, 50, (x, y) => (x > 10 && x < 30 && y > 10 && y < 30 ? [...tinted] : [...ground(x)]))).pixels, 0, "a pink field");
  assert.equal(findSlits(picture(50, 50, (x) => (x === 20 ? [200, 130, 190] : [...ground(x)]))).pixels, 0, "a pale pink stalk");
});
test("flat pictures are known, whatever the frame counter does", () => {
  const p = picture(100, 100, (x, y) => (y < 16 ? [x * 2, 0, 0] : [9, 9, 9]));
  assert.equal(flatness(p, 16), 1);
  assert.ok(flatness(wavy) < 0.1);
});
