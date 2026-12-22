import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { analyseFrames, type TraceEvent } from "../src/frames.ts";
import { analyseGlass, countHoles, readOther, readSeen, type Seen } from "../src/glass.ts";
import { matchStalls, type Stall } from "../src/prove.ts";

const T = 8333;
interface Options { frames?: number; skip?: (i: number) => boolean; sinks?: number[]; page?: boolean; twice?: (i: number) => boolean; late?: (i: number) => boolean }
/** A made-up trace: at refresh i the canvas sends a frame unless skip(i). */
function trace(o: Options = {}): TraceEvent[] {
  const out: TraceEvent[] = [], n = o.frames ?? 600;
  const add = (name: string, ph: string, ts: number, args: any = {}, id?: string) => out.push({ name, ph, ts, pid: 1, tid: 1, cat: "", args, ...(id ? { id2: { local: id } } : {}) });
  const pipe = (step: string, ts: number, sink?: number) => add("Graphics.Pipeline", "X", ts, { chrome_graphics_pipeline: { step, ...(sink ? { frame_sink_id: { frame_sink_client_id: 8, frame_sink_id: sink } } : {}) } });
  for (let i = 0; i < n; i++) {
    const at = 1_000_000 + i * T;
    add("ExternalBeginFrameSource::OnBeginFrame", "X", at, { begin_frame_args: { frame_time_us: at } });
    const drew = !o.skip?.(i);
    if (drew) for (const s of o.sinks ?? [2 ** 31]) pipe("STEP_RECEIVE_COMPOSITOR_FRAME", at + 500, s);
    if (o.twice?.(i)) pipe("STEP_RECEIVE_COMPOSITOR_FRAME", at + 600, 2 ** 31);
    if (o.page) pipe("STEP_RECEIVE_COMPOSITOR_FRAME", at + 700, 6);
    if (drew || o.page) {
      const glass = at + 12_000 + (o.late?.(i) ? T : 0), id = i % 2 ? "a" : "b";
      pipe("STEP_SURFACE_AGGREGATION", at + 800);
      add("Graphics.Pipeline.DrawAndSwap", "b", at + 810, {}, id);
      add("Graphics.Pipeline.DrawAndSwap", "e", glass, {}, id);
      add("Display::FrameDisplayed", "I", glass);
    }
  }
  return out;
}
const missed = (w: { misses: { missed: number }[] }) => w.misses.map((m) => m.missed);

test("a perfect trace has no misses", () => {
  const w = analyseFrames(trace());
  assert.deepEqual([w.refreshes, w.onTime, w.misses.length, w.problems.length], [599, 599, 0, 0]);
  assert.ok(Math.abs(1000 / w.refreshMs - 120) < 0.1);
});
test("one missed frame, then three in a row, at the right times", () => {
  const w = analyseFrames(trace({ skip: (i) => i === 100 || (i >= 300 && i < 303) }));
  assert.deepEqual(missed(w), [1, 3]);
  assert.ok(Math.abs(w.misses[0].at - (1000 + (100 * T + 12_000) / 1000)) < 1);
});
test("text that moves over a frozen canvas does not hide the freeze", () => {
  const w = analyseFrames(trace({ page: true, skip: (i) => i >= 200 && i < 260 }));
  assert.deepEqual(missed(w), [60]);
});
test("a canvas that freezes for good is a problem, not a short clean run", () => {
  const w = analyseFrames(trace({ page: true, skip: (i) => i >= 300 }));
  assert.match(w.problems.join(), /no new canvas frame for 24\d\d ms at the end/);
});
test("a canvas that starts late is a problem", () => {
  const w = analyseFrames(trace({ page: true, skip: (i) => i < 100 }), { from: 1000 });
  assert.match(w.problems.join(), /at the start/);
});
test("two frames sent in one refresh are one picture", () => {
  const w = analyseFrames(trace({ twice: (i) => i === 50, skip: (i) => i === 51 }));
  assert.deepEqual(missed(w), [1]);          // 599 were sent, and one refresh still had nothing new
});
test("a frame shown together with the next one is a miss", () => {
  assert.deepEqual(missed(analyseFrames(trace({ late: (i) => i === 80 }))), [1]);
});
test("no canvas, or two canvases, can't be judged", () => {
  assert.match(analyseFrames(trace({ sinks: [6] })).problems.join(), /no canvas/);
  assert.match(analyseFrames(trace({ sinks: [2 ** 31, 2 ** 31 + 5] })).problems.join(), /2 canvases/);
  assert.equal(analyseFrames(trace({ sinks: [6] })).refreshes, 0);
  assert.match(analyseFrames([]).problems.join(), /no frame shown/);
});
test("a trace that stops before the run did is a problem", () => {
  assert.match(analyseFrames(trace(), { from: 1000, to: 1000 + 700 * T / 1000 }).problems.join(), /stops \d+ ms early/);
});
test("swaps that never reached the display are not counted as shown", () => {
  const events = trace().filter((e, i, all) => !(e.name === "Display::FrameDisplayed" && all.slice(0, i).filter((x) => x.name === e.name).length === 40));
  const w = analyseFrames(events);
  assert.deepEqual(missed(w), [1]);
  assert.match(w.problems.join(), /without being shown/);
});

const seen = (n: number, number: (i: number) => number | null): Seen =>
  Array.from({ length: n }, (_, i) => [100 + i * 8.333, number(i)] as const).filter((x): x is [number, number] => x[1] !== null);
const all = { from: 100, to: 100 + 599 * 8.333 };
test("the screen record: clean, across the counter's turn", () => {
  const w = analyseGlass(seen(600, (i) => (65_300 + i) % 65_536), 8.333, all);
  assert.deepEqual([w.onTime, w.misses.length, w.problems.length], [599, 0, 0]);
  assert.deepEqual([w.shown[0].frame, w.shown.at(-1)!.frame], [0, 599]);
});
test("the screen record: a repeated picture and a skipped number are misses", () => {
  const held = analyseGlass(seen(600, (i) => (i < 200 ? i : i < 202 ? 199 : i - 2)), 8.333, all);
  assert.deepEqual(missed(held), [2]);
  assert.deepEqual([held.unsure, held.misses[0].row, held.samples!.repeated], [0, 2, 2]);
  const lost = analyseGlass(seen(600, (i) => (i === 200 ? null : i)), 8.333, all);
  assert.deepEqual([missed(lost), lost.misses[0].most, lost.unsure, lost.samples!.missing, lost.samples!.skippedNumbers], [[0], 1, 1, 1, 1], "N to N+2 in two refreshes: nobody saw the middle one");
});
test("the screen record: a missing sample is narrowed by the numbers round it, and by idle", () => {
  // 200 is shown at refresh 200, nothing is sampled at 201, and 201 is seen at refresh 202.
  const one = (i: number) => (i <= 200 ? i : i === 201 ? null : i - 1), w = analyseGlass(seen(600, one), 8.333, all);
  assert.deepEqual([missed(w), w.unsure], [[1], 0], "one of the two showed nothing new, sampled or not");
  const gap = (i: number) => (i > 200 && i < 204 ? null : i), wide = analyseGlass(seen(600, gap), 8.333, all);
  assert.deepEqual([wide.misses[0].missed, wide.misses[0].most, wide.misses[0].row], [0, 3, 0]);
  const other: [number, string][] = [201, 202].map((i) => [100 + i * 8.333, "idle"]), told = analyseGlass(seen(600, gap), 8.333, all, other);
  assert.deepEqual([told.misses[0].missed, told.misses[0].most, told.misses[0].row, told.samples!.statuses.idle], [2, 3, 2, 2]);
  const blank = analyseGlass(seen(600, gap), 8.333, all, other.map(([t]) => [t, "blank"]));
  assert.equal(blank.misses[0].missed, 0, "only idle says the picture stayed the same");
});
test("samples without a picture are read apart", () => {
  const text = "ready\n1000 5\n9333 idle\n17000 stopped untimed\n17666 6\n";
  assert.deepEqual([readSeen(text), readOther(text)], [[[1, 5], [17.666, 6]], [[9.333, "idle"], [17, "stopped untimed"]]]);
});
test("the screen record: a corner that is not a counter is refused", () => {
  assert.match(analyseGlass(seen(600, () => 0), 8.333, all).problems.join(), /fewer than ten/);
  assert.match(analyseGlass(seen(600, (i) => (i * 7919) % 65_536), 8.333, all).problems.join(), /no frame counter/);
});
test("the screen record: a display at another speed, and a frozen end, are problems", () => {
  assert.match(analyseGlass(seen(600, (i) => (i % 2 ? null : i / 2)), 8.333, all).problems.join(), /16.67 ms apart/);
  assert.match(analyseGlass(seen(600, (i) => Math.min(i, 400)), 8.333, all).problems.join(), /at the end/);
});
test("magenta is counted over time", () => {
  const h = countHoles(seen(600, (i) => (i >= 120 && i < 125 ? 40 + i : 0)), 100, 1e9);
  assert.deepEqual([h.framesSeen, h.framesWithHoles, h.worstPixels, h.firstAt!.toFixed(2)], [600, 5, 164, "1.00"]);
});

// A real trace and screen record of the test page, stalled on purpose ten times.
const real = JSON.parse(gunzipSync(readFileSync(join(import.meta.dirname, "data", "known-stalls.json.gz"))).toString()) as { events: TraceEvent[]; glass: Seen };
const stalls = real.events.filter((e) => e.name === "flight:probe").map((e) => ({ stall: JSON.parse(e.args.data.detail) as Stall, at: e.args.data.callTime / 1000 }));
test("a real run: every planned stall is in the screen record, and little else", () => {
  const t = analyseFrames(real.events), w = analyseGlass(real.glass, t.refreshMs, { from: t.from + 50, to: t.to - 50 });
  const m = matchStalls(stalls, w);
  assert.equal(stalls.length, 10);
  // Moving text ties the canvas to the page, so blocking the page costs a refresh here.
  assert.deepEqual(m.matched.filter((x) => !x.ok).map((x) => x.stall.kind), ["main"]);
  assert.ok(m.extra.length <= 11 && m.extra.every((x) => x.most === 1), JSON.stringify(m.extra));
});
test("a real run: the trace finds the long stalls too, and never fewer misses than the screen", () => {
  const t = analyseFrames(real.events), w = analyseGlass(real.glass, t.refreshMs, { from: t.from + 50, to: t.to - 50 });
  for (const m of matchStalls(stalls, t).matched) if (m.stall.kind === "worker") assert.ok(m.ok, JSON.stringify(m));
  assert.ok(t.refreshes - t.onTime >= w.refreshes - w.onTime - w.unsure);
});
