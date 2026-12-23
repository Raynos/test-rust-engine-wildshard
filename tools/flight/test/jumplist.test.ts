import assert from "node:assert/strict";
import { test } from "node:test";
import { against, type JumpList, toldHeld } from "../src/jumplist.ts";

const jump = (t: number, x: number) => ({ t, kind: "step" as const, size: 40, strength: 20, box: [x, 100, x + 32, 164] as [number, number, number, number], page: null });
const list = (build: string, jumps: ReturnType<typeof jump>[], more: Partial<JumpList> = {}): JumpList => ({ build, url: "/", scenario: "ten-zones", size: "2992x1504", parts: [{ name: "eye", seconds: 5, unjudged: [], jumps }], ...more });

test("a jump at the same place and moment is an old one, elsewhere or later it is new", () => {
  const [h] = against(list("b", [jump(3, 200), jump(4, 200), jump(5, 600)]), list("a", [jump(3.07, 210), jump(5, 200)]));
  assert.deepEqual([h.now, h.before], [3, 2]);
  assert.deepEqual(h.came.map((j) => [j.t, j.box[0]]), [[4, 200], [5, 600]]);
  assert.deepEqual(h.went.map((j) => [j.t, j.box[0]]), [[5, 200]]);
});
test("as many jumps as before, but others, are still new ones", () => {
  const [h] = against(list("b", [jump(3, 700)]), list("a", [jump(3, 200)]));
  assert.deepEqual([h.now, h.before, h.came.length, h.went.length], [1, 1, 1, 1]);
});
test("lists of different flights, sizes or parts can't be compared", () => {
  assert.throws(() => against(list("b", []), list("a", [], { size: "3024x1964" })), /differ in size/);
  assert.throws(() => against(list("b", []), list("a", [], { scenario: "return" })), /differ in scenario/);
  assert.throws(() => against(list("b", []), list("a", [], { parts: [] })), /no part "eye"/);
});
test("the table says how many are new, stays within 80 columns, and names pictures that nobody judged", () => {
  const now = list("b", [jump(3, 700)], { parts: [{ name: "village + nalati, eye 10 m/s", seconds: 5, unjudged: [1.8], jumps: [jump(3, 700)] }] }), before = list("a", [], { parts: [{ name: "village + nalati, eye 10 m/s", seconds: 5, unjudged: [], jumps: [] }] });
  const text = toldHeld(against(now, before), now, before);
  assert.match(text, /NEW, village \+ nalati, eye 10 m\/s: 3\.00 s, 40 pixels/);
  assert.match(text, /nobody judged.*: 1\./);
  assert.ok(text.split("\n").filter((l) => l.startsWith("|")).every((l) => l.length <= 80));
});
