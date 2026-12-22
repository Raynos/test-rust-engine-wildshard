import assert from "node:assert/strict";
import { test } from "node:test";
import type { FrameWindow } from "../src/frames.ts";
import { compareRulers } from "../src/rulers.ts";

const R = 1000 / 120;
const record = (shown: [frame: number, refresh: number][]): FrameWindow => ({
  from: shown[0][1] * R, to: shown.at(-1)![1] * R, refreshMs: R, refreshes: 1, onTime: 1, unsure: 0, misses: [], submitted: 1, problems: [],
  latency: { p50: 0, p99: 0, max: 0 }, shown: shown.map(([frame, at]) => ({ frame, at: at * R })),
});
const every = (n: number) => Array.from({ length: n }, (_, i): [number, number] => [i, i]);
/** The trace numbers frames from another start, and is late for the frames asked for. */
const trace = (shown: [number, number][], late: (frame: number) => boolean) => record(shown.map(([f, at]) => [f + 1260, at + (late(f) ? 1 : 0)]));

test("a trace that is late now and then loses frames that were shown", () => {
  // Frame 50 is guessed late, so it lands on frame 51's refresh, and only 51 is counted.
  const seen = every(200), t = trace(seen.filter(([f]) => f !== 50 && f !== 90), (f) => f > 120);
  const r = compareRulers(record(seen), [t])!;
  assert.deepEqual([r.invented, r.overlooked, r.odd], [2, 0, 0]);
  assert.ok(r.same > 100 && r.late > 60);
});
test("a frame that only the trace shows is a miss it overlooked", () => {
  const seen = every(200).filter(([f]) => f !== 77);
  const r = compareRulers(record(seen), [trace(every(200), (f) => f % 7 === 0)])!;
  assert.deepEqual([r.invented, r.overlooked], [0, 1]);
});
test("two parts of a trace are joined each by itself", () => {
  const a = every(400).slice(0, 150), b = every(400).slice(250).map(([f, at]): [number, number] => [f - 7, at]);
  const r = compareRulers(record(every(400)), [trace(a, () => false), trace(b, (f) => f % 5 === 0)])!;
  assert.deepEqual([r.invented, r.overlooked, r.odd], [0, 0, 0]);
});
test("too little to compare gives no answer", () => {
  assert.equal(compareRulers(record(every(200)), []), null);
  assert.equal(compareRulers(record(every(200)), [trace(every(8), () => false)]), null);
});
