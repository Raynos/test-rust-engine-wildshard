import { toldSharp } from "../src/run.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FrameWindow } from "../src/frames.ts";
import { judge, judgeControl, summarise, type ControlFacts, type Facts, type PageResults } from "../src/judge.ts";
import { coverage, type Desk, type LoadSample, type WindowInfo } from "../src/mac.ts";
import { memoryTrend, type MemorySample } from "../src/memory.ts";

const REFRESH = 1000 / 120;
function frames(seconds: number, misses: [at: number, missed: number][] = [], more: Partial<FrameWindow> = {}): FrameWindow {
  const refreshes = Math.round(seconds * 120), lost = misses.reduce((n, m) => n + m[1], 0);
  return {
    from: 0, to: refreshes * REFRESH, refreshMs: REFRESH, refreshes, onTime: refreshes - lost, unsure: 0, submitted: refreshes - lost, problems: [],
    shown: [{ frame: 0, at: 0 }, { frame: refreshes - lost - 1, at: refreshes * REFRESH }],
    latency: { p50: 11, p99: 12, max: 13 }, misses: misses.map(([at, missed]) => ({ at: at * 1000, missed, most: missed, row: missed })), ...more,
  };
}
const screen = { x: 0, y: 0, w: 1496, h: 967, scale: 2, refreshHz: 120, maxHz: 120 };
const desk = (d: Partial<Desk> = {}): Desk => ({ screens: [screen], lowPower: false, thermal: 0, covered: 0, coveredBy: [], front: "Google Chrome", screen, ...d });
const load = (d: Partial<LoadSample> = {}): LoadSample => ({ at: 0, load1: 3, cpuBusy: 0.1, gpuBusy: 0.05, top: [], ...d });
const page = (d: Partial<PageResults> = {}): PageResults => ({
  scenario: "x", finished: true, seconds: 600, frames: 72_000, picture: { width: 3456, height: 2234, fovDegrees: 60 }, adapter: "apple metal-3",
  late: { shaders: 0, pages: 0, textures: 0 }, detailLoosened: 0, pools: [{ name: "pages", peak: 100, failAbove: 200 }], streamed: { pages: 5, bytes: 1 }, errors: [], ...d,
});
const steady = (series: "gpu") => memoryTrend(Array.from({ length: 60 }, (_, i) => sample(1 + Math.floor(i / 10), 500e6)), series, 6);
function sample(lap: number, bytes: number): MemorySample { return { at: 0, lap, gpu: bytes, renderer: bytes, jsHeap: bytes, wasm: bytes }; }
function facts(d: Partial<Facts> = {}): Facts {
  const f = d.frames ?? [frames(600)];
  return {
    headed: true, seconds: 600, desks: [desk()], mainsPower: [true], visible: [true, true], before: load(), loads: [load()], cores: 18,
    ruler: "screen", frames: f, trace: f, memory: [steady("gpu")], page: page({ frames: f.reduce((n, p) => n + p.submitted, 0) }),
    picture: { flatness: 0.1, follows: 0.6 }, holes: { framesSeen: 72_000, framesShown: 72_000, framesWithHoles: 0, worstPixels: 0, firstAt: null }, leftOut: 0,
    control: { before: control(), after: control() }, crashed: null, consoleErrors: [], ...d,
  };
}
const control = (w = frames(20), ruler: "screen" | "trace" = "screen"): ControlFacts => ({ ruler, frames: w, trace: ruler === "screen" ? w : null });
const verdict = (d: Partial<Facts> = {}) => judge(facts(d), 0).verdict;
const bad = (d: Partial<Facts>, name: RegExp, status: string) => {
  const c = judge(facts(d), 0).checks.find((x) => name.test(x.name));
  assert.equal(c?.status, status, `${name}: ${c?.detail}`);
};

test("a picture smaller than planned can't pass, and nor can one of unknown size", () => {
  const drawn = (width: number, height: number) => ({ page: page({ picture: { width, height, fovDegrees: 60 } }) });
  assert.equal(verdict(drawn(3456, 1964)), "PASS");
  assert.equal(verdict(drawn(2992, 1700)), "UNFIT");
  assert.equal(verdict(drawn(3456, 1963)), "UNFIT");
  assert.equal(judge(facts({ page: null, memory: null, holes: null }), 0, ["frames"]).verdict, "INCOMPLETE");
});
test("a clean, complete, quiet run passes", () => assert.equal(verdict(), "PASS"));
test("99.9% is the mark, on either side of it", () => {
  const spread = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [1 + i * 5, 1]);
  assert.equal(verdict({ frames: [frames(600, spread(72))] }), "PASS");          // 72 of 72,000 is exactly 0.1%
  assert.equal(verdict({ frames: [frames(600, spread(73))] }), "FAIL");
});
test("two missed in a row fail, however good the rest", () => {
  assert.equal(verdict({ frames: [frames(600, [[100, 2]])] }), "FAIL");
  bad({ frames: [frames(600, [[100, 2]])] }, /in a row/, "fail");
});
test("a perfect but short run can't pass", () => assert.equal(verdict({ seconds: 30, frames: [frames(30)] }), "INCOMPLETE"));
test("nothing on the screen fails", () => assert.equal(verdict({ frames: [frames(0, [], { problems: ["no canvas"] })] }), "UNFIT"));
test("no evidence at all is never a pass", () => {
  assert.equal(verdict({ desks: [], mainsPower: [], visible: [], frames: [], trace: null, page: null, memory: null, picture: null, holes: null, loads: [] }), "UNFIT");
});
test("every missing piece of evidence stops a pass", () => {
  assert.equal(verdict({ page: null }), "INCOMPLETE");
  assert.equal(verdict({ memory: null }), "INCOMPLETE");
  assert.equal(verdict({ holes: null }), "INCOMPLETE");
  assert.equal(verdict({ picture: null }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ finished: false }) }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ streamed: { pages: 0, bytes: 0 } }) }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ pools: [] }) }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ detailLoosened: null }) }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ late: { shaders: null, pages: 0, textures: 0 } }) }), "INCOMPLETE");
  assert.equal(verdict({ page: page({ late: {} as any }) }), "INCOMPLETE");
  assert.equal(verdict({ trace: null }), "UNFIT");
  assert.equal(verdict({ loads: [] }), "UNRELIABLE");
  assert.equal(verdict({ before: load({ gpuBusy: null }) }), "UNRELIABLE");
});
test("an unfit Mac or window can't pass", () => {
  for (const d of [
    { headed: false }, { mainsPower: [true, false] }, { visible: [true, false] }, { desks: [desk({ lowPower: true })] }, { desks: [desk({ thermal: 2 })] },
    { desks: [desk(), desk({ covered: 0.5, coveredBy: ["Signal"] })] }, { desks: [desk({ covered: null, screen: null })] },
    { desks: [desk({ screen: { ...screen, refreshHz: 60 } })] },
    { frames: [frames(600, [], { refreshMs: 1000 / 60 })] }, { frames: [frames(600, [], { problems: ["Chrome lost part of its trace"] })] },
  ] as Partial<Facts>[]) assert.equal(verdict(d), "UNFIT", JSON.stringify(d).slice(0, 80));
});
test("part of the run not watched is unfit", () => assert.equal(verdict({ frames: [frames(580)] }), "UNFIT"));
test("the two records and the page have to agree on how many frames there were", () => {
  assert.equal(verdict({ trace: [frames(600, [], { submitted: 60_000 })] }), "UNFIT");
  assert.equal(verdict({ page: page({ frames: 36_000 }) }), "UNFIT");
});
test("gaps in the trace don't spoil the comparison, but do count when it is the only record", () => {
  const all = Array.from({ length: 72_001 }, (_, i) => ({ frame: i, at: i * REFRESH }));
  const parts = [frames(290), { ...frames(290), from: 310_000, to: 600_000 }];
  assert.equal(verdict({ frames: [frames(600, [], { shown: all })], trace: parts }), "PASS");
  assert.equal(verdict({ ruler: "trace", frames: parts, trace: null }), "UNFIT");
});
test("a busy Mac makes frame results unreliable, good or bad, but not leaks and holes", () => {
  const busy = { loads: [load({ load1: 40 })] };
  assert.equal(verdict(busy), "UNRELIABLE");
  assert.equal(verdict({ ...busy, frames: [frames(600, [[5, 9]])] }), "UNRELIABLE");
  assert.equal(verdict({ loads: [load({ cpuBusy: 0.9 })] }), "UNRELIABLE");
  assert.equal(verdict({ before: load({ gpuBusy: 0.8 }) }), "UNRELIABLE");
  assert.equal(verdict({ ...busy, holes: { framesSeen: 72_000, framesShown: 72_000, framesWithHoles: 1, worstPixels: 4, firstAt: 3 } }), "FAIL");
});
test("what the page admits to fails", () => {
  for (const p of [{ late: { shaders: 1, pages: 0, textures: 0 } }, { late: { shaders: 0, pages: 0, textures: 2 } }, { late: { shaders: 0, pages: 1, textures: 0 } }, { detailLoosened: 3 }, { pools: [{ name: "pages", peak: 201, failAbove: 200 }] }, { errors: ["device lost"] }, { adapter: "Google SwiftShader" }]) {
    assert.equal(verdict({ page: page(p) }), "FAIL", JSON.stringify(p));
  }
  assert.equal(verdict({ consoleErrors: ["panicked at"] }), "FAIL");
  assert.equal(verdict({ crashed: "the page crashed" }), "FAIL");
});
test("a blank picture, or one that ignores the camera, fails", () => {
  assert.equal(verdict({ picture: { flatness: 0.995, follows: 0.5 } }), "FAIL");
  assert.equal(verdict({ picture: { flatness: 0.1, follows: 0 } }), "FAIL");
});
test("holes looked for in too few frames are not checked", () => {
  assert.equal(verdict({ holes: { framesSeen: 30_000, framesShown: 72_000, framesWithHoles: 0, worstPixels: 0, firstAt: null } }), "INCOMPLETE");
});
test("judging only frames says nothing about the rest", () => {
  assert.equal(judge(facts({ memory: null, holes: null, picture: null }), 0, ["frames"]).verdict, "PASS");
});
test("the worst minute is found wherever it starts", () => {
  const s = summarise([frames(300, [[10, 1], [100, 3], [130, 2], [159, 4], [161, 1], [290, 1]])], 0);
  assert.deepEqual([s.worstMinute!.missed, s.worstMinute!.from, s.longestLeast], [9, 100, 4]);
  assert.equal(summarise([frames(30)], 0).worstMinute, null);
});

const laps = (per: (lap: number, i: number) => number, n = 6) => Array.from({ length: n * 10 }, (_, i) => sample(1 + Math.floor(i / 10), per(1 + Math.floor(i / 10), i % 10)));
const gpu = (s: MemorySample[], n = 6) => memoryTrend(s, "gpu", n);
test("memory: steady passes, and lap 1 may fill the pools", () => {
  assert.equal(gpu(laps((lap) => (lap === 1 ? 100e6 : 500e6))).verdict, "pass");
  assert.equal(gpu(laps((_, i) => 500e6 + (i % 5) * 20e6)).verdict, "pass");
});
test("memory: more than 5% above lap 2 fails", () => assert.equal(gpu(laps((lap) => (lap === 6 ? 530e6 : 500e6))).verdict, "fail"));
test("memory: a slow climb under 5% still fails", () => {
  const t = gpu(laps((lap) => 500e6 + lap * 4e6));
  assert.ok(t.change < 0.05);
  assert.deepEqual([t.climbing, t.verdict], [true, "fail"]);
});
test("memory: up and down is not climbing, and tiny heaps are noise", () => {
  assert.equal(gpu(laps((lap) => 500e6 + (lap % 2) * 15e6)).verdict, "pass");
  assert.equal(gpu(laps((lap) => 2e6 + lap * 0.3e6)).verdict, "pass");
});
test("memory: the page's process may warm up a little, but not a lot", () => {
  const page = (per: number) => memoryTrend(laps((lap) => 40e6 + lap * per), "renderer", 6).verdict;
  assert.deepEqual([page(5e6), page(10e6)], ["pass", "fail"]);
});
test("memory: too few laps, or a dead process, is not checked", () => {
  assert.equal(gpu(laps(() => 1e8, 3), 3).verdict, "missing");
  assert.equal(memoryTrend(laps(() => 1e8).map((s) => ({ ...s, gpu: s.lap > 4 ? null : s.gpu })), "gpu", 6).verdict, "missing");
  assert.equal(memoryTrend([], "gpu", 6).verdict, "missing");
});

const win = (d: Partial<WindowInfo>): WindowInfo => ({ pid: 1, owner: "x", layer: 0, alpha: 1, x: 0, y: 0, w: 1000, h: 800, ...d });
test("covered: half hidden, menu bar ignored, behind doesn't count", () => {
  assert.equal(coverage([win({ pid: 2, w: 500 }), win({})], 1).covered, 0.5);
  assert.equal(coverage([win({ pid: 2, layer: 25 }), win({}), win({ pid: 3 })], 1).covered, 0);
  assert.equal(coverage([win({ pid: 2 })], 1).covered, null);
});

test("if the almost empty page can't hold 120, the run is unfit, whatever the page did", () => {
  const shaky = control(frames(20, [[3, 1], [6, 1], [9, 1]])), pair = control(frames(20, [[3, 2]]));
  for (const c of [shaky, pair]) {
    assert.equal(judgeControl(c).status, "unfit");
    assert.equal(verdict({ control: { before: c, after: control() } }), "UNFIT");
    assert.equal(verdict({ control: { before: control(), after: c } }), "UNFIT");
    assert.equal(verdict({ control: { before: c, after: c }, frames: [frames(600, [[100, 9]])] }), "UNFIT", "a miss proves nothing then");
  }
  assert.equal(judgeControl(control(frames(20, [[3, 1], [9, 1]]))).status, "pass", "2 of 2,400 is within the mark");
});
test("a control that was not flown, or not seen, stops a pass", () => {
  assert.equal(verdict({ control: { before: control(), after: null } }), "INCOMPLETE");
  assert.equal(verdict({ control: { before: null, after: control() } }), "INCOMPLETE");
  assert.equal(judgeControl(control(frames(0))).status, "unfit");
  assert.equal(judgeControl(control(frames(20, [], { problems: ["lost"] }))).status, "unfit");
  assert.equal(judgeControl(control(frames(20), "trace")).status, "missing");
});
test("a failed control doesn't excuse a leak, and a run that isn't about frames needs none", () => {
  const none = { before: null, after: null }, failed = control(frames(20, [[3, 5]]));
  assert.equal(verdict({ control: { before: failed, after: failed }, holes: { framesSeen: 72_000, framesShown: 72_000, framesWithHoles: 1, worstPixels: 9, firstAt: 1 } }), "FAIL");
  assert.equal(judge(facts({ control: none }), 0, ["memory", "holes"]).verdict, "PASS");
});
test("Chrome's trace alone neither passes nor fails a run", () => {
  for (const misses of [[], [[5, 1]], [[5, 60]]] as [number, number][][]) assert.equal(verdict({ ruler: "trace", trace: null, frames: [frames(600, misses)] }), "INCOMPLETE");
});
/** `sure` certain misses and `maybe` refreshes nobody saw, all apart from each other. */
const unseen = (sure: number, maybe: number, more: { most?: number } = {}) => {
  const w = frames(600), list = Array.from({ length: sure + maybe }, (_, i) => ({ at: 1000 + i * 4000, missed: i < sure ? 1 : 0, most: i < sure ? 1 : more.most ?? 1, row: i < sure ? 1 : 0 }));
  const most = list.reduce((n, m) => n + m.most, 0);
  return { ...w, misses: list, onTime: w.refreshes - most, unsure: most - sure };
};
test("refreshes nobody saw decide nothing: pass and fail need them not to matter", () => {
  assert.equal(verdict({ frames: [unseen(40, 32)] }), "PASS", "72 of 72,000 even if all were missed");
  assert.equal(verdict({ frames: [unseen(40, 33)] }), "INCOMPLETE", "73 if all were missed, 40 if none");
  assert.equal(verdict({ frames: [unseen(73, 0)] }), "FAIL");
  assert.equal(verdict({ frames: [unseen(73, 50)] }), "FAIL", "over the mark without them");
  assert.equal(verdict({ frames: [unseen(0, 1, { most: 2 })] }), "INCOMPLETE", "maybe two in a row");
});
test("a control with too much unseen can't clear a run, and its misses are not taken off", () => {
  const w = unseen(0, 3), short = { ...frames(20), misses: w.misses, onTime: 2397, unsure: 3 };
  assert.equal(judgeControl(control(short)).status, "missing");
  assert.equal(verdict({ control: { before: control(short), after: control() } }), "INCOMPLETE");
  assert.equal(judgeControl(control({ ...short, misses: [{ at: 1000, missed: 0, most: 2, row: 0 }], onTime: 2398, unsure: 2 })).status, "missing", "maybe two in a row");
  const two = control(frames(20, [[3, 1], [9, 1]]));
  assert.equal(verdict({ control: { before: two, after: two }, frames: [unseen(73, 0)] }), "FAIL");
});
test("without a trace, the clocks and the page's own count have to back up the record", () => {
  const alone = { trace: null, clockMoved: 0.1 };
  assert.equal(verdict(alone), "PASS");
  assert.equal(verdict({ ...alone, clockMoved: 5 }), "UNFIT");
  assert.equal(verdict({ ...alone, clockMoved: null }), "UNFIT");
  assert.equal(verdict({ ...alone, page: page({ frames: 0 }) }), "UNFIT");
  assert.equal(verdict({ ...alone, explained: { reasons: [], matched: 50, shown: 100 } }), "UNFIT");
});

test("things left out of the picture fail every flight, and a page that doesn't count them can't pass", () => {
  assert.equal(verdict(), "PASS");
  assert.equal(verdict({ leftOut: 1 }), "FAIL");
  assert.equal(verdict({ leftOut: null }), "INCOMPLETE");
  assert.equal(judge(facts({ leftOut: 1 }), 0, ["frames"]).verdict, "FAIL");
});

test("a frame rate is told together with how sharp the picture was", () => {
  assert.match(toldSharp([]), /^unknown/);
  const full = toldSharp([{ t: 0, detail: 1, copies: 1, picture: 1 }, { t: 2, detail: 0.96, copies: 1, picture: 1 }]);
  assert.match(full, /land 98% \(lowest 96%\), copies 100% \(lowest 100%\)/); assert.doesNotMatch(full, /NOT AT FULL/);
  assert.match(toldSharp([{ t: 0, detail: 1, copies: 0.6, picture: 1 }]), /NOT AT FULL DETAIL/);
  assert.match(toldSharp([{ t: 0, detail: 1, copies: null, picture: null }]), /copies unknown/);
});
