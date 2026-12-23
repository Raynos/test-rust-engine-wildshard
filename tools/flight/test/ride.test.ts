import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnIn, became, collapses, fallen, fastest, sharpens, swings, judgeDrawing, judgeRide, lastBeats, moves, type PageSays } from "../src/ride.ts";

test("how detail moves: how far, how often, and how often it turns back", () => {
  const still = moves([1, 1, 1], 1);
  assert.ok(still.changes === 0 && still.turns === 0 && still.lowest === 1);
  const m = moves([1, 0.5, 0.5, 0.25, 0.5, 1], 2);
  assert.ok(m.lowest === 0.25 && m.highest === 1 && m.changes === 2 && m.turns === 0.5 && m.doublings === 2);
});

const rows = (f: (t: number) => Record<string, number | null>) => Array.from({ length: 601 }, (_, i) => ({ t: i / 60, detail: 1, copy_detail: 1, lists_full: 0, left_out: 0, crowded_from: 0, ...f(i / 60) })) as unknown as Parameters<typeof judgeRide>[0];
const legs = [{ name: "eye", from: 0, to: 5 }, { name: "eye, still", from: 5, to: 10, rest: true }];
const wrong = (f: (t: number) => Record<string, number | null>) => judgeRide(rows(f), legs).filter((m) => !m.ok).map((m) => m.name);

test("a calm ride passes, and each way to be restless fails by its name", () => {
  assert.deepEqual(wrong(() => ({})), []);
  assert.deepEqual(wrong((t) => ({ copy_detail: 1 - 0.03 * Math.min(t, 5) })), []);
  assert.deepEqual(wrong((t) => ({ copy_detail: t > 4 && t < 5 ? 0.1 : 1 })), ["Collapses of copies of models", "Coming back of copies of models"]);
  assert.deepEqual(wrong((t) => ({ detail: t > 4 ? 0.8 : 1 })), []);   // going down is told, not judged
  // From half to full in 2.1 s of even pixels is as fast as it may come back; in 1.5 s is too fast.
  const back = (seconds: number) => (t: number) => ({ detail: 1.7 / (3.4 - 1.7 * Math.min(1, Math.max(0, t - 5) / seconds)) });
  assert.deepEqual(wrong(back(2.15)), []);
  assert.deepEqual(wrong(back(1.5)), ["Coming back of land"]);
  // Up from 0.6 to 0.8 and down again within the ride's five seconds of flight.
  assert.deepEqual(wrong((t) => ({ detail: t < 3.2 ? 0.6 : t < 4.2 ? 0.6 + 0.2 * (t - 3.2) : t < 4.8 ? 0.8 : 0.7 })), ["Swinging of land"]);
  assert.deepEqual(wrong((t) => ({ detail: t > 2 ? 0.8 : 1 })), []);   // it may find its measure in the first 3 s
  assert.deepEqual(wrong((t) => ({ detail: t > 8 ? 0.98 : 1 })), ["At rest, eye, still: land"]);
  assert.deepEqual(wrong((t) => ({ left_out: t === 4 ? 9 : 0 })), ["Everything was drawn"]);
  assert.deepEqual(wrong((t) => ({ lists_full: t > 4 ? 9 : 0 })), ["Everything was drawn"]);
  assert.deepEqual(wrong((t) => ({ crowded_from: t > 4 ? 800 : 0 })), ["Zones without all their models"]);
  assert.deepEqual(wrong((t) => ({ crowded_from: t > 4 ? 6300 : 0 })), []);
  assert.ok(wrong(() => ({ copy_detail: null, lists_full: null })).length >= 2);
});
test("collapses are counted once each, and the fastest second is found", () => {
  const v = [1, 0.4, 0.3, 0.6, 0.4, 1, 0.2].map((v, t) => ({ t, v }));
  assert.deepEqual(collapses(v), [1, 6]);
  assert.deepEqual(fastest([{ t: 0, v: 1 }, { t: 0.5, v: 0.9 }, { t: 1, v: 0.8 }, { t: 1.5, v: 0.8 }]), { change: 0.19999999999999996, at: 0 });
});

test("a page that stops drawing, or loses the card, fails", () => {
  const says: PageSays = { state: "running", error: "", device_lost: "", device_losses: 0, gpu_errors: 0, times_hidden: 0, visible: "visible", crashed: null, console: [] };
  const t = Array.from({ length: 600 }, (_, i) => i / 60), ok = (e: number[], p: number[], s = {}) => judgeDrawing(e, p, 10, { ...says, ...s }).map((m) => m.ok);
  assert.deepEqual(ok(t, t), [true, true]);
  assert.deepEqual(ok(t.filter((x) => x < 5), t), [false, true]);
  assert.deepEqual(ok(t, t.filter((x) => x < 5 || x > 7)), [false, true]);
  assert.deepEqual(ok([], t), [false, true]);
  assert.deepEqual(ok(t, t, { device_losses: 1 }), [true, false]);
});
test("a graphics process with another number has ended, whatever the page believes", () => {
  assert.equal(became(12, 12), "");
  assert.match(became(12, 40), /ended: it was 12 and is 40 now/);
  assert.match(became(12, 0), /doesn't name/);
  const says: PageSays = { state: "running", error: "", device_lost: "", device_losses: 0, gpu_errors: 0, times_hidden: 0, visible: "visible", crashed: null, graphics: became(12, 40), console: [] };
  assert.deepEqual(judgeDrawing([0.5, 1], [0.5, 1], 1.2, says).map((m) => m.ok), [true, false]);
});
test("a page that went away leaves behind which frames had stopped", () => {
  assert.match(lastBeats([[0, 0, 0], [10, 600, 600], [10.5, 630, 612], [11, 660, 612]]), /last 1\.0 s .*: 30\/12, 30\/0$/);
  assert.match(lastBeats([]), /never answered/);
});
test("standing still, detail may come back slowly but never go", () => {
  assert.equal(fallen([0.5, 0.6, 0.7]), 0);
  assert.ok(Math.abs(fallen([0.5, 0.8, 0.6, 0.9]) - 0.25) < 1e-9);
  assert.equal(fallen([]), 0);
});
test("a fall after coming back is a swing, unless it comes late or elsewhere", () => {
  const up = (fall: number) => [[0, 0.5], [2, 0.7], [4, 0.8], [fall, 0.76]].map(([t, v]) => ({ t, v }));
  assert.deepEqual(swings(up(9)).map((s) => s.at), [9]);
  assert.deepEqual(swings(up(15)), []);
  assert.deepEqual(swings(up(9), (t) => [50 * t, 0, 0]), []);
  assert.equal(swings(up(9), (t) => [10 * t, 0, 0]).length, 1);
  // Seconds count from when it was back, however long it then stayed there: the fall at 15 s comes 11 s after that.
  const stays = (fall: number) => Array.from({ length: 200 }, (_, i) => i / 10).map((t) => ({ t, v: t < 4 ? 0.5 + t * 0.1 : t < fall ? 0.9 : 0.8 }));
  assert.equal(swings(stays(12)).length, 1);
  assert.deepEqual(swings(stays(15)), []);
  assert.deepEqual(swings([[0, 0.8], [1, 0.6], [2, 0.5]].map(([t, v]) => ({ t, v }))), []);   // it never came back
  assert.ok(Math.abs(sharpens([{ t: 0, v: 0.5 }, { t: 1, v: 1 }, { t: 1.5, v: 1 }]).px - 1.7) < 1e-9);
});

test("a picture that the page skipped is not one that was drawn", () => {
  const frames = Array.from({ length: 60 }, (_, i) => ({ t: i / 60, gpu: i % 20 ? -1 : 5, triangles: null, skipped: i % 20 > 0 }));
  assert.deepEqual(drawnIn(frames, 0, 1), { drawn: 3, skipped: 57 });
  assert.deepEqual(drawnIn(frames, 0, 0.5), { drawn: 2, skipped: 28 });
  const says = { state: "running", error: "", device_lost: "", device_losses: 0, gpu_errors: 0, times_hidden: 0, visible: "visible", crashed: null, console: [] };
  assert.deepEqual(judgeDrawing(frames.filter((f) => !f.skipped).map((f) => f.t * 4), frames.map((f) => f.t * 4), 4, says).map((m) => m.ok), [false, true]);
});
