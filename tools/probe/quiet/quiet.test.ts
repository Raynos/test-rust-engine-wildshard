import assert from "node:assert/strict";
import { test } from "node:test";
import { type Stretch, clock, judge, say } from "./quiet.ts";

const good: Stretch[] = [
  { name: "empty", ms: 0.649, awake: 1, mhz: 1432 }, { name: "200 people", ms: 1.035, awake: 1, mhz: 1446 },
  { name: "200 people", ms: 1.041, awake: 0.99, mhz: 1452 }, { name: "empty", ms: 0.636, awake: 1, mhz: 1438 },
];
const but = (n: number, change: Partial<Stretch>) => good.map((s, i) => (i === n ? { ...s, ...change } : s));

test("a quiet visit counts, and its times are printed as they were measured", () => {
  assert.deepEqual(judge(good), []);
  assert.equal(say(good[0]!), "empty: 0.649 ms, at 1432 MHz, awake 100.0 %");
});

test("each of the four alone makes a visit wrong", () => {
  const cases: [Stretch[], string[], RegExp][] = [
    [but(1, { awake: 0.98 }), [], /200 people: the card was awake for 98\.0 %/],
    [but(2, { mhz: 1360 }), [], /the clock moved/],
    [but(3, { ms: 0.75 }), [], /the empty scene moved: 0\.649, 0\.750 ms/],
    [good, ["somebody else drew: x (1) 500 ms"], /somebody else drew/],
  ];
  for (const [all, others, says] of cases) { const wrong = judge(all, others); assert.equal(wrong.length, 1, wrong.join("; ")); assert.match(wrong[0]!, says); }
});

test("the clock is held against the same place only", () => {
  const at = (place: string, was: string, mhz: number): Stretch => ({ name: `${place}, ${was}`, place, ms: 6, awake: 1, mhz });
  const empty: Stretch = { name: "empty", ms: 1.6, awake: 1, mhz: 600 };
  // A light scene and two heavy ones, each with a clock of its own that stands still.
  assert.deepEqual(judge([empty, at("camp", "old", 1250), at("camp", "new", 1250), at("town", "new", 1475), at("town", "old", 1475), empty]), []);
  // 8 % apart at one place, whichever of the two is higher.
  for (const [a, b] of [[1250, 1350], [1350, 1250]] as const) {
    const wrong = judge([empty, at("camp", "old", a), at("camp", "new", b), at("town", "old", 1475), at("town", "new", 1475), empty]);
    assert.deepEqual(wrong, [`camp: the clock moved: ${a}, ${b} MHz`]);
  }
  // Old and new under two names of the place: nothing would be compared.
  assert.match(judge([empty, at("camp", "old", 1250), at("kamp", "new", 1350), empty]).join(), /camp: measured once only.*kamp: measured once only/);
  // Without a place nothing is taken for granted.
  assert.match(judge([empty, { ...at("camp", "old", 1250), place: undefined }, { ...at("town", "old", 1475), place: undefined }, empty]).join(), /all but the empty scene: the clock moved/);
});

test("what wasn't measured doesn't pass", () => {
  assert.match(judge(good.slice(0, 3)).join(), /wasn't measured twice/);
  assert.match(judge([]).join(), /wasn't measured twice/);
  assert.match(judge(but(1, { ms: NaN })).join(), /200 people: no time/);
  assert.match(judge(but(0, { ms: NaN })).join(), /the empty scene moved/);
  assert.match(judge(but(1, { mhz: 0 })).join(), /the clock moved/);
  assert.match(judge(but(1, { awake: NaN })).join(), /awake for NaN/);
});

test("the clock of this Mac can be read", { skip: process.platform !== "darwin" || process.arch !== "arm64" }, async () => {
  const card = clock();
  for (let i = 0; i < 2; i++) {
    await new Promise((r) => setTimeout(r, 300));
    const { awake, mhz } = await card.lap();
    assert.ok(awake >= 0 && awake <= 1, `${awake}`);
    assert.ok(mhz >= 0 && mhz < 5000 && (awake === 0 || mhz > 100), `${mhz}`);
  }
  card.end();
});
