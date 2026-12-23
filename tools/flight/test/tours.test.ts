import assert from "node:assert/strict";
import { test } from "node:test";
import type { Picture } from "../src/picture.ts";
import { judgeTours, stops, type Toured, worstPatch } from "../src/tours.ts";
import { cellsOf } from "../../zonegen/kinds.ts";

const MB = 1e6, bytes = (mb: number) => ({ gpu: mb * 6e5, page: mb * 3e5, rest: mb * 1e5 });
const toured = (o: Partial<Toured> = {}): Toured => ({ kinds: 100, stops: 100, failed: "", build: "a", home: [bytes(900), bytes(1000), bytes(1040)], disk: 240 * MB, noise: 0.5, changed: [1, 2], ...o });
const failed = (o: Partial<Toured>) => judgeTours(toured(o)).filter((m) => !m.ok).map((m) => m.name);
const ALL = judgeTours(toured()).map((m) => m.name);

test("a page that gives back what it took passes", () => { assert.equal(ALL.length, 4); assert.deepEqual(failed({}), []); });
test("memory that grows from tour to tour fails, growth in the first one doesn't", () => {
  assert.deepEqual(failed({ home: [bytes(900), bytes(1000), bytes(1051)] }), [ALL[1]]);
  assert.deepEqual(failed({ home: [bytes(500), bytes(1000), bytes(1000)] }), []);
  assert.deepEqual(failed({ home: [bytes(900), bytes(1000)] }), [ALL[1]]);
});
test("two worlds that both stay on the disk fail", () => { assert.deepEqual(failed({ disk: 1001 * MB }), [ALL[2]]); assert.deepEqual(failed({ disk: null }), [ALL[2]]); });
test("another view at home fails, and so do pictures that were never taken or never agree", () => {
  assert.deepEqual(failed({ changed: [1, 9] }), [ALL[3]]);
  assert.deepEqual(failed({ changed: [1] }), [ALL[3]]);
  assert.deepEqual(failed({ noise: null }), [ALL[3]]);
  assert.deepEqual(failed({ noise: 20, changed: [20, 20] }), [ALL[3]]);
});
test("tours that broke off pass nothing", () => assert.deepEqual(failed({ failed: "32 kinds never got ready" }), ALL));

const picture = (at: (x: number, y: number) => number): Picture => { const p = { width: 240, height: 120, rgba: new Uint8Array(240 * 120 * 4) }; for (let y = 0; y < 120; y++) for (let x = 0; x < 240; x++) p.rgba.fill(at(x, y), 4 * (y * 240 + x), 4 * (y * 240 + x) + 3); return p; };
test("a sky of another colour, or a small part of it, shows in the worst patch; single points don't", () => {
  const land = picture((_, y) => (y < 60 ? 180 : 60));
  assert.equal(worstPatch(land, land), 0);
  assert.equal(worstPatch(land, picture((_, y) => (y < 60 ? 150 : 60))), 30);
  assert.ok(worstPatch(land, picture((x, y) => (y < 10 && x < 20 ? 100 : y < 60 ? 180 : 60))) > 50);
  assert.ok(worstPatch(land, picture((x, y) => (x % 40 === 0 && y % 40 === 0 ? 255 : y < 60 ? 180 : 60))) < 4);
});
test("a tour stops once in a zone of every kind, and at a hundred kinds of a thousand", () => {
  for (const kinds of [9, 32, 100, 1000]) {
    const cells = cellsOf(kinds, 33), way = stops(cells, 33, 100), met = new Set(way.map(([x, z]) => cells[(z + 16) * 33 + x + 16]));
    assert.equal(way.length, Math.min(kinds, 100));
    assert.equal(met.size, way.length);
  }
});
