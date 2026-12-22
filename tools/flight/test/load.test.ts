import assert from "node:assert/strict";
import { test } from "node:test";
import { type Heard, judgeLoads, longest, type OneLoad } from "../src/load.ts";

const one = (from: number, more: Partial<OneLoad> = {}): OneLoad => ({ from, to: from + 10_000, up: true, seconds: 5, state: "running", why: "", pids: [7, 7], console: [], gpuBusy: 0.1, ...more });
const heard = (more: Partial<Heard> = {}): Heard => ({ thread: [[1000, 20]], card: [[1000, 30]], lost: [], late: { ms: 60, at: 0 }, answers: 100, now: 0, ...more });
const quiet = { ms: 20, at: 0, load: 1 };
const wrong = (o: { loads?: OneLoad[]; heard?: Heard; thread?: number; card?: number; watchdog?: boolean }) =>
  judgeLoads({ watchdog: o.watchdog ?? true, loads: (o.loads ?? [one(0), one(20_000)]).map((l) => ({ ...l, thread: quiet, card: quiet })), thread: { ...quiet, ms: o.thread ?? 20 }, card: { ...quiet, ms: o.card ?? 20 }, heard: o.heard ?? heard() }, 2).filter((m) => !m.ok).map((m) => m.name);

test("five good loads pass, and each fault fails by its name", () => {
  assert.deepEqual(wrong({}), []);
  assert.deepEqual(wrong({ loads: [one(0), one(20_000, { up: false, why: "error" })] }), ["The page came up"]);
  assert.deepEqual(wrong({ loads: [one(0)] }), ["The page came up"], "a load that is missing is not a good one");
  assert.deepEqual(wrong({ loads: [one(0), one(20_000, { pids: [7, 8] })] }), ["The graphics process lived"]);
  assert.deepEqual(wrong({ loads: [one(0, { pids: [7, 0] }), one(20_000)] }), ["The graphics process lived"]);
  assert.deepEqual(wrong({ heard: heard({ lost: [{ at: 5, why: "unknown" }] }) }), ["The graphics process lived"]);
  assert.deepEqual(wrong({ thread: 5001 }), ["Its main thread answered"]);
  assert.deepEqual(wrong({ card: 5001 }), ["The card answered"]);
  assert.deepEqual(wrong({ heard: heard({ late: { ms: 1500, at: 0 } }) }), ["The probe kept asking"]);
  assert.deepEqual(wrong({ heard: heard({ answers: 0 }) }), ["The probe kept asking"]);
  assert.deepEqual(wrong({ watchdog: false }), ["Chrome's watchdog was on"]);
});
test("the longest wait is found in its load, also when it began before", () => {
  const loads = [one(0), one(20_000)];
  assert.deepEqual(longest([[100, 50], [21_000, 3000], [15_000, 4000]], loads), { ms: 3000, at: 1, load: 2 });
  assert.deepEqual(longest([[19_000, 2000]], loads), { ms: 2000, at: -1, load: 2 });
  assert.equal(longest([], loads).ms, 0);
});
