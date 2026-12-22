import assert from "node:assert/strict";
import { test } from "node:test";
import { explain, type Diary } from "../src/explain.ts";
import { analyseGlass, type Seen } from "../src/glass.ts";

const R = 1000 / 120, OFFSET = 5000, FIRST = 65_500;
/** A page drawing a frame each refresh, shown two refreshes later. `hold` keeps the old picture up. */
function flight(hold: { frame: number; for: number } | null, change: (d: Required<Diary>) => void = () => {}) {
  const n = 300, d: Required<Diary> = { number: [], raf_ms: [], start_ms: [], submit_ms: [], done_ms: [], in_flight: [], cpu_ms: [], gpu_ms: [], flags: [] };
  for (let i = 0; i < n; i++) { d.number.push(FIRST + i); d.raf_ms.push(i * R); d.start_ms.push(i * R + 0.3); d.submit_ms.push(i * R + 0.8); d.done_ms.push(i * R + 2); d.cpu_ms.push(0.5); d.gpu_ms.push(1); d.flags.push(0); }
  change(d);
  const seen: Seen = [];
  // After the hold the page is level again: the frames in between were never shown.
  for (let i = 0; i < n; i++) seen.push([OFFSET + (i + 2) * R, (FIRST + (hold && i > hold.frame && i <= hold.frame + hold.for ? hold.frame : i)) % 65_536]);
  return { w: analyseGlass(seen, R, { from: OFFSET, to: OFFSET + 1e6 }), d };
}
const why = (hold: { frame: number; for: number }, change?: (d: Required<Diary>) => void, leave: (keyof Diary)[] = []) => {
  const { w, d } = flight(hold, change), less: Partial<Diary> = { ...d };
  for (const k of leave) delete less[k];
  assert.equal(w.misses.length, 1);
  return explain(w, less as Diary, OFFSET)!.reasons[0];
};
const later = (list: number[], from: number, to: number, ms: number) => { for (let i = from; i < to; i++) list[i] += ms; };

test("frames are joined by painted number, across its turn at 65,536", () => {
  const { w, d } = flight(null), e = explain(w, d, OFFSET)!;
  assert.deepEqual([e.matched, e.shown, e.reasons.length], [300, 300, 0]);
  assert.equal(explain(w, { ...d, number: d.number.map((n) => n + 1000) }, OFFSET)!.matched, 0, "another page's numbers don't fit");
  assert.equal(explain(w, null, OFFSET), null);
});
test("each cause of a miss is told from the others", () => {
  const hold = { frame: 100, for: 2 };
  assert.equal(why(hold), "done, not shown");
  assert.equal(why(hold, (d) => { d.done_ms[101] += 20; }), "card not done");
  assert.equal(why(hold, undefined, ["done_ms"]), "sent on time");
  assert.equal(why(hold, (d) => { d.gpu_ms[101] = 12; }, ["done_ms"]), "card not done");
  assert.equal(why(hold, (d) => { d.start_ms[101] += 9; d.submit_ms[101] += 9; }), "worker woke late");
  assert.equal(why(hold, (d) => { for (const k of ["raf_ms", "start_ms", "submit_ms"] as const) later(d[k], 101, 102, 9); }), "called late");
  assert.equal(why(hold, (d) => { d.cpu_ms[100] = 14; d.start_ms[101] += 9; }), "page's own work");
});
test("a frame the page skipped is told apart, and its row can't stand in for a drawn one", () => {
  const { w, d } = flight({ frame: 100, for: 1 }, (d) => {
    // A skipped call has its own row, with the number of the frame before it.
    for (const k of ["raf_ms", "start_ms", "submit_ms", "done_ms"] as const) { later(d[k], 101, 300, R); d[k].splice(101, 0, 101 * R); }
    d.number.splice(101, 0, FIRST + 100); d.cpu_ms.splice(101, 0, 0.1); d.gpu_ms.splice(101, 0, -1); d.flags.splice(101, 0, 16);
  });
  assert.equal(explain(w, d, OFFSET)!.reasons[0], "page skipped it");
});
