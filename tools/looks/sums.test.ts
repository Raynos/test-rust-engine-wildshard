import assert from "node:assert/strict";
import { test } from "node:test";
import { SKY, Sums, apart, change_over, ray, report, type Place } from "./sums.ts";

const place: Place = { name: "a", cell: [0, 0], x: 0, y: 50, z: 0, turn: 0, tilt: 0 };
const picture = (width: number, height: number, at: (x: number) => number[]) => {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([...at(i % width), 255], i * 4);
  return { width, height, rgba };
};
const near = (a: number[], b: number[]) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 1e-9, `${a} is not ${b}`));

test("a ray goes where the engine's camera looks", () => {
  near(ray(place, 0, 0, 1.5), [0, 0, -1]);
  near(ray({ ...place, turn: Math.PI / 2 }, 0, 0, 1.5), [-1, 0, 0]);
  near(ray({ ...place, tilt: -Math.PI / 6 }, 0, 0, 1.5), [0, -0.5, -Math.sqrt(0.75)]);
  // The upper edge is 30 degrees up.
  near(ray(place, 0, 1, 1.5), [0, 0.5, -Math.sqrt(0.75)]);
});

test("each surface is summed by itself, near and far left out", () => {
  const sums = new Sums(null, "zone", 100, 160), name = (n: number, dist: number) => [n & 255, n >> 8, dist];
  // Four stripes: a surface 20 too bright, one that fits, one too near, and the engine's own look.
  const names = [name(SKY - 1, 120), name(SKY - 2, 120), name(SKY - 1, 50), name(65535, 120)];
  const own = [[120, 100, 100], [50, 50, 50], [255, 0, 0], [255, 0, 0]], painted = [[100, 100, 100], [52, 50, 50], [0, 0, 0], [0, 0, 0]];
  const stripes = (of: number[][]) => picture(200, 40, (x) => of[Math.floor(x / 50)]);
  sums.add(place, stripes(own), stripes(painted), stripes(names), stripes([120, 121, 50, 120].map((d) => name(65535, d))), 1);
  const of = sums.all.get("zone")!;
  assert.deepEqual([...of.keys()].sort(), [SKY - 2, SKY - 1]);
  assert.equal(apart(of.get(SKY - 1)!), 20);
  const { text, over } = report([{ title: "a size", sums }], 8, () => null);
  assert.equal(over, 1, text);
  assert.match(text, /1 of 2 surfaces over 8, on 50% of the pixels/);
});

test("the looks change over where the engine does it", () => {
  // The same number as in crates/stream/tests/basics.rs, `more_detail_takes_zones_own_look_no_further_out`.
  const [from, to] = change_over(1504, 1);
  assert.ok(Math.abs(to - 128.7) < 0.1 && Math.abs(from - to * 2 / 3) < 1e-9, `${from} ${to}`);
  assert.deepEqual(change_over(1504, 0.7), change_over(1504, 1));
  assert.ok(change_over(1504, 0.5)[1] < to);
  assert.equal(change_over(360, 0.7)[1], 40);
  assert.equal(change_over(4000, 1)[1], 240);
});

test("a surface counts at the size of picture where it is worst", () => {
  const flat = (c: number[]) => picture(100, 40, () => c), bands = [[60, 90], [100, 160]].map(([from, to]) => ({ title: `${to}`, sums: new Sums(null, "zone", from, to) }));
  for (const [dist, off] of [[70, 20], [120, 2]]) for (const { sums } of bands) sums.add(place, flat([off, 0, 0]), flat([0, 0, 0]), flat([1, 8, dist]), flat([255, 255, dist]), 1);
  const { text, over } = report(bands, 8, () => null);
  assert.equal(over, 1, text);
  assert.match(text, /at 90, most 20/);
});

test("with less detail the own look ends nearer, so less counts", () => {
  const sums = new Sums(null, "zone", 100, 160), flat = (c: number[]) => picture(100, 40, () => c);
  sums.add(place, flat([9, 9, 9]), flat([0, 0, 0]), flat([1, 8, 120]), flat([255, 255, 120]), 0.7);
  assert.equal(sums.all.size, 0);
});

test("a painted bough in front of a surface isn't that surface's colour", () => {
  const sums = new Sums(null, "zone", 100, 160), flat = (c: number[]) => picture(100, 40, () => c);
  sums.add(place, flat([90, 90, 90]), flat([0, 0, 0]), flat([1, 8, 120]), flat([255, 255, 40]), 1);
  sums.add(place, flat([90, 90, 90]), flat([0, 0, 0]), flat([1, 8, 120]), flat([12, 40, 120]), 1);
  assert.equal(sums.all.size, 0);
  // The first bough was too near to count, this one isn't.
  sums.add(place, flat([90, 90, 90]), flat([0, 0, 0]), flat([1, 8, 150]), flat([255, 255, 120]), 1);
  assert.equal(sums.all.size, 0);
  assert.deepEqual(sums.slabs.get("zone"), { n: 4000, covers: 4000, most: 4000, where: "a" });
});
