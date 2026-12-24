import assert from "node:assert/strict";
import { test } from "node:test";
import { code, judge, type Rules, takeTurns, timeless, told, turn, unlike, type Visit } from "../src/pair.ts";

const rules: Rules = { each: 4, share: 0.2, idle: 6 };
let port = 1000;
const visit = (side: "old" | "new", s: number, more: Partial<Visit> = {}): Visit => ({ side, address: `https://localhost:${port++}/`, browser: "Chrome 1", size: "1728x1117", mbit: 50, delay: 40, load: [40, 42], wrong: [], numbers: { "button, s": s }, ...more });
/** Old and new in turns, with these times. */
const flown = (old: number[], neu: number[], more: (side: string, i: number) => Partial<Visit> = () => ({})) => {
  const o = [...old], n = [...neu];
  return Array.from({ length: old.length + neu.length }, (_, i) => { const side = turn(i); return visit(side, (side === "old" ? o : n).shift()!, more(side, i)); });
};

test("they take turns, so whatever gets slower all the time falls on both alike", () => {
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => turn(i)), ["old", "new", "new", "old", "old", "new", "new", "old"]);
  const drift = judge(Array.from({ length: 8 }, (_, i) => visit(turn(i), 5 + i)), rules);
  assert.equal(drift.rows[0]!.differs, false);
  assert.equal(drift.rows[0]!.change, 0);
});
test("the same page twice is no difference, and it says how small one could have been missed", () => {
  const v = flown([8.0, 8.4, 8.1, 8.3], [8.2, 8.1, 8.5, 8.0]), said = told(v, judge(v, rules));
  assert.equal(code(judge(v, rules)), 0);
  assert.match(said, /button, s .* no difference \|/);
  assert.match(said, /Too small to be found here: button, s below about 0\.50/);
});
test("a page that is a second slower is found, with the spread beside it", () => {
  const v = flown([8.0, 8.4, 8.1, 8.3], [9.2, 9.1, 9.5, 9.0]), said = told(v, judge(v, rules));
  assert.match(said, /8\.20 \(8\.00-8\.40\) \| +9\.15 \(9\.00-9\.50\) \| +\+0\.95 \|/);
  assert.ok(said.split("\n").every((l) => !l.startsWith("|") || l.length <= 80));
});
test("one visit that sticks out makes no difference, and hides none that is large", () => {
  assert.equal(judge(flown([8, 8, 8, 8], [8, 8, 8, 14]), rules).rows[0]!.differs, false);
  assert.equal(judge(flown([8, 8, 8, 9], [18, 18, 18, 19]), rules).rows[0]!.differs, true);
});
test("without the other side there is no number, and no time in what is printed", () => {
  for (const side of ["old", "new"] as const) {
    const v = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => visit(side, 7.77 + i)), j = judge(v, rules), said = told(v, j);
    assert.equal(code(j), 3);
    assert.match(said, new RegExp(`NO NUMBER: the ${side === "old" ? "new" : "old"} side is missing`));
    assert.doesNotMatch(said, /button|\.77/);
  }
  assert.equal(code(judge([], rules)), 3);
});
test("last night's loads give no number", () => {
  const v = flown([13.7, 13.5, 13.6, 13.4], [8.2, 7.2, 8.0, 7.5], (side) => ({ load: side === "old" ? [83, 85] : [35, 44] })), j = judge(v, rules);
  assert.equal(code(j), 3);
  assert.match(told(v, j), /load 39\.5 and 84\.0 differ by 53 %, allowed are 20 %/);
  assert.doesNotMatch(told(v, j), /13\.|8\.2/);
});
test("a quiet Mac's loads may differ, a missing load never passes", () => {
  assert.equal(unlike(visit("old", 1, { load: [2, 2] }), visit("new", 1, { load: [5, 5] }), rules), null);
  assert.match(unlike(visit("old", 1, { load: [NaN, 2] }), visit("new", 1), rules)!, /a load is missing/);
});
test("only visits made alike are set side by side", () => {
  const old = visit("old", 1);
  for (const [more, why] of [[{ browser: "Safari" }, /browser/], [{ size: "402x714" }, /window/], [{ mbit: null }, /line/], [{ delay: 100 }, /line/], [{ address: old.address }, /both visits went to/], [{ wrong: ["it stood still"] }, /went wrong: it stood still/]] as const) assert.match(unlike(old, visit("new", 1, more as Partial<Visit>), rules)!, why);
  const later = flown([8, 8, 8, 8, 8], [9, 9, 9, 9, 9]);
  later[9]!.address = later[0]!.address;
  assert.match(judge(later, rules).left[0]!, /was visited before/);
  // Each pair is alike in itself, but not one like the other.
  assert.match(judge(flown([8, 8, 8, 8], [9, 9, 9, 9], (_, i) => ({ size: i < 4 ? "1x1" : "2x2" })), rules).why[0]!, /more than one window/);
});
test("never fewer than three of each, whatever is asked for", () => {
  assert.equal(code(judge(flown([8, 8], [9, 9]), { ...rules, each: 1 })), 3);
  assert.equal(code(judge(flown([8, 8, 8], [9, 9, 9]), { ...rules, each: 1 })), 0);
});
test("a pair that doesn't fit is flown again, and not for ever", async () => {
  let n = 0;
  const fly = async () => ({ address: `a${n++}`, browser: "c", size: "s", mbit: null, delay: 0, wrong: [], numbers: { x: 1 } });
  // Two loads are read for each visit. Only the first pair gets a busy Mac in its middle.
  const loads = [10, 10, 60, 60], some = await takeTurns(fly, rules, { load: () => loads.shift() ?? 10 });
  assert.equal(some.visits.length, 10);
  assert.equal(code(some.verdict), 0);
  assert.equal(some.verdict.left.length, 1);
  let k = 0;
  const never = await takeTurns(fly, rules, { load: () => (Math.floor(k++ / 2) % 2 ? 60 : 10) });
  assert.equal(never.visits.length, 16);
  assert.equal(code(never.verdict), 3);
});
test("a side that goes wrong three times ends it, and a fault is told even where there is no number", async () => {
  let n = 0;
  const { visits, verdict } = await takeTurns(async (side) => { if (side === "new") throw new Error("no page"); return { address: `b${n++}`, browser: "c", size: "s", mbit: null, delay: 0, wrong: [], numbers: { x: 1 } }; }, rules);
  assert.ok(visits.length <= 8);
  assert.equal(code(verdict), 1);
  assert.match(told(visits, verdict), /WRONG visit 2, new: it broke off: no page/);
});
test("what isn't measured in every visit gets no row", () => {
  const v = flown([8, 8, 8, 8], [9, 9, 9, 9]);
  v[3]!.numbers["sharp, s"] = 20;
  const j = judge(v, rules);
  assert.deepEqual(j.rows.map((r) => r.name), ["button, s"]);
  assert.match(j.left[0]!, /"sharp, s" isn't there in every visit/);
});
test("one visit's lines lose their times and keep their sizes", () => {
  assert.equal(timeless("came after 8.2 s with 44.7 MB, longest 51 ms, 90%"), "came after in turns with 44.7 MB, longest in turns, 90%");
});
