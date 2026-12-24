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
