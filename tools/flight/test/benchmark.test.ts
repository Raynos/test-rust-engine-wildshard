import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { CELL, loadScenario, type Pose, problems, type Scenario, worldX, worldZ } from "../src/scenario.ts";

interface Judged { pictures: number; late: number; missed: number; onTime: number; fps: number; card: { n: number; p50?: number } }
interface Look { frames: { first: number }; series: Record<string, number[]> }
interface Benchmark { joined(looks: Look[]): Record<string, number[]>; flight(): Scenario; tour(): Scenario | null; clean(text: string): string; judge(times: number[], card: number[], from: number, to: number, period: number): Judged }
const window: { benchmark?: Benchmark; menuWorld?: { kinds: Map<string, [number, number][]> } } = {};
runInNewContext(readFileSync(join(import.meta.dirname, "../../../web/benchmark.js"), "utf8"), { window });
const b = window.benchmark!;

test("the page's benchmark flies the scenario bench", () => {
  const own = b.flight(), ours = loadScenario("bench");
  assert.equal(own.poses.length, ours.poses.length);
  own.poses.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - ours.poses[i][k]) < 0.002, `pose ${i}, number ${k}`)));
});
test("late pictures are counted, at the end too, and only between the two times", () => {
  const steady = Array.from({ length: 1000 }, (_, i) => i * 10), none = steady.map(() => -1);
  assert.deepEqual([b.judge(steady, none, 0, 9990, 10)].map((j) => [j.late, j.missed, j.onTime, j.card.n]), [[0, 0, 1, 0]]);
  const gap = b.judge(steady.map((t, i) => (i < 500 ? t : t + 20)), none, 0, 10_010, 10);
  assert.deepEqual([gap.late, gap.missed], [1, 2]);
  assert.ok(gap.onTime < 0.999);
  assert.equal(b.judge(steady.map((t, i) => (i < 500 ? t : t + 20)), none, 0, 4980, 10).late, 0);
  assert.equal(b.judge(steady.slice(0, 500), none, 0, 9990, 10).late, 1, "a picture that stands still to the end is late");
  assert.equal(b.judge([], none, 0, 9990, 10).onTime, 0, "nothing drawn is not on time");
  const untimed = steady.map((_, i) => (i % 3 ? null : i % 2 ? -1 : 4)) as number[], timed = b.judge(steady, untimed, 0, 9990, 10).card;
  assert.ok(timed.n > 100 && timed.p50 === 4, "a picture the card wasn't timed for has no time, not 0 ms");
  assert.equal(b.judge(steady, steady.map(() => null) as unknown as number[], 0, 9990, 10).card.n, 0);
});
test("three looks of a minute at most make one flight, and the later look counts", () => {
  const look = (first: number, end: number, card: number): Look => { const n = Array.from({ length: end - first }, (_, i) => first + i); return { frames: { first }, series: { raf_ms: n, gpu_ms: n.map(() => card) } }; };
  const all = b.joined([look(0, 2256, 1), look(0, 4776, 2), look(1864, 9000, 3)]);
  assert.deepEqual([...all.raf_ms], Array.from({ length: 9000 }, (_, i) => i));
  assert.deepEqual([all.gpu_ms.indexOf(2), all.gpu_ms.indexOf(3), all.gpu_ms.length], [0, 1864, 9000]);
});
test("a report has no address, folder or name in it", () => {
  const text = b.clean("https://somebody.example.org/x/all.wshard?key=1 failed at /Users/somebody/engine/a.ts");
  assert.equal(text, "all.wshard failed at a.ts");
});
test("the tour is closed, calm, and passes every kind of zone", () => {
  assert.equal(b.tour(), null, "not before the world is known");
  const at = (x: number, z: number): [number, number] => [x, z];
  for (const cells of [[at(0, 0)], [at(0, 0), at(1, 0), at(0, 1), at(1, 1), at(-1, 0), at(0, -1), at(-1, -1), at(1, -1), at(-1, 1)]]) {
    window.menuWorld = { kinds: new Map(cells.map((c, i) => [`kind ${i}`, [c, at(c[0] + 9, c[1])]])) };
    const t = b.tour()!, p = t.poses.map((x) => [...x] as Pose);
    assert.deepEqual(problems({ ...t, about: "", loop: true, poses: p }), []);
    for (const [x, z] of cells) assert.ok(p.some((q) => Math.hypot(worldX(q) - x * CELL, worldZ(q) - z * CELL) < CELL * 0.6), `passes ${x}, ${z}`);
    for (let i = 1; i < p.length; i++) {
      const s = p[i][0] - p[i - 1][0], way = Math.hypot(worldX(p[i]) - worldX(p[i - 1]), p[i][4] - p[i - 1][4], worldZ(p[i]) - worldZ(p[i - 1]));
      assert.ok(way / s < 40 && Math.abs(p[i][6] - p[i - 1][6]) / s < 0.5, `${p[i][0]} s: ${(way / s).toFixed(0)} m/s`);
    }
  }
});
