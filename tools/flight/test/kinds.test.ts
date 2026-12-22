import assert from "node:assert/strict";
import { test } from "node:test";
import { type Drew, type Flown, judgeKinds } from "../src/kinds.ts";
import { cellsOf, fileOf, SOURCES, sourceAt } from "../../zonegen/kinds.ts";

const bytes = (mb: number) => ({ gpu: mb * 6e5, page: mb * 3e5, rest: mb * 1e5 });
const drew = (o: Partial<Drew> = {}): Drew => ({ detail: 1, copies: 0.9, triangles: 4e6, leftOut: 0, waiting: 0, ...o });
const flown = (kinds: number, mb: number, o: Partial<Flown> = {}): Flown => ({ kinds, again: false, failed: "", seconds: 5, empty: bytes(250), rest: bytes(mb), flying: bytes(mb), peak: bytes(mb + 300), drew: [drew(), drew(), drew()], errors: 0, load: 3, build: "a", ...o });
const all = (...f: Flown[]) => judgeKinds([flown(9, 1000), ...f, flown(9, 1010, { again: true })], [9, 32, 1000]);
const ok = (marks: { ok: boolean }[]) => marks.length > 0 && marks.every((m) => m.ok);

test("more kinds pass only when none takes over 5% more, at rest or in flight", () => {
  assert.ok(ok(all(flown(32, 1000), flown(1000, 1049))));
  assert.ok(!ok(all(flown(32, 1000), flown(1000, 1051))));
  assert.ok(!ok(all(flown(32, 1000, { rest: bytes(1200) }), flown(1000, 1000))));
  assert.ok(!ok(all(flown(32, 1000, { flying: bytes(1200) }), flown(1000, 1000))));
});
test("a world that never got ready, wasn't made or wasn't flown fails with its reason", () => {
  const marks = all(flown(32, 1000), flown(1000, 0, { failed: "never got ready: 42 shaders queued", rest: null, flying: null, drew: [] }));
  assert.deepEqual(marks.filter((m) => !m.ok).map((m) => [m.name, m.detail]), [["1000 kinds", "never got ready: 42 shaders queued"]]);
  assert.ok(!ok(all(flown(32, 1000))));
  assert.ok(!ok(judgeKinds([], [9, 32])));
  assert.ok(!ok(all(flown(32, 1000), flown(1000, 1000, { drew: [] }))));
});
test("without a first world that agrees with itself nothing passes", () => {
  const marks = judgeKinds([flown(9, 1000), flown(32, 1000), flown(9, 1100, { again: true })], [9, 32]);
  assert.match(marks[0].detail, /can't be judged/);
  assert.ok(!marks[0].ok && !marks[1].ok);
  assert.ok(!ok(judgeKinds([flown(9, 1000), flown(32, 1000)], [9, 32])));
  assert.ok(!ok(judgeKinds([flown(9, 0, { failed: "x" }), flown(32, 1000), flown(9, 1000, { again: true })], [9, 32])));
});
test("memory saved with a poorer picture fails", () => {
  for (const o of [{ detail: 0.9 }, { copies: 0.5 }, { triangles: 3e6 }, { detail: NaN }]) assert.ok(!ok(all(flown(32, 900, { drew: [drew(o), drew(o), drew(o)] }), flown(1000, 1000))), JSON.stringify(o));
  assert.ok(!ok(all(flown(32, 900, { drew: [drew(), drew({ leftOut: 3 }), drew()] }), flown(1000, 1000))));
  assert.ok(!ok(all(flown(32, 1000, { errors: 1 }), flown(1000, 1000))));
});
test("the worlds hold every kind, and each cell comes from the same source in all of them", () => {
  const size = 33, worlds = [9, 32, 100, 1000].map((k) => ({ k, cells: cellsOf(k, size) }));
  for (const { k, cells } of worlds) {
    assert.equal(cells.length, size * size);
    assert.equal(new Set(cells).size, k);
    assert.equal(new Set(cells.map(fileOf)).size, k);
    cells.forEach((kind, i) => assert.equal(kind % SOURCES.length, sourceAt((i % size) - 16, Math.floor(i / size) - 16)));
  }
  // The flight passes between two columns: many kinds have to lie there.
  const near = (cells: number[]) => new Set(cells.filter((_, i) => [0, 1].includes((i % size) - 16) && Math.abs(Math.floor(i / size) - 16) <= 4)).size;
  assert.ok(near(worlds[3].cells) === 18 && near(worlds[0].cells) <= 9);
  assert.throws(() => cellsOf(1000, 9));
});
