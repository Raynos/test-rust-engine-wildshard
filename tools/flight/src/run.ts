// One flight in the real Chrome: starts it, watches it, and hands the facts to the judge.
import { join } from "node:path";
import { Chrome, sleep } from "./chrome.ts";
import { joinClocks } from "./clock.ts";
import { explain, type Diary } from "./explain.ts";
import { analyseFrames, type FrameWindow } from "./frames.ts";
import { analyseGlass, countHoles, Glass, type Recorded } from "./glass.ts";
import { atFullSize, flyControl, withLongLog } from "./control.ts";
import { judgeControl, type ControlFacts, type Facts, type HoleFacts, type PageResults } from "./judge.ts";
import { desk, LoadMeter, onMainsPower, CORES, type Desk, type LoadSample } from "./mac.ts";
import { MemoryMeter, memoryTrend, SERIES, type MemorySample } from "./memory.ts";
import { compare, decodePng, flatness } from "./picture.ts";
import type { Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import { Tracer } from "./tracer.ts";

export interface RunOptions {
  url: string; scenario: Scenario | null; seconds: number | null; headed: boolean;
  fullscreen?: boolean; width?: number; height?: number;
  /** Fly a second time in holes mode. */
  holes?: boolean;
  /** Record Chrome's trace during the flight too. It helps to find causes; it never judges. */
  trace?: boolean;
  /** Don't use macOS's screen compositor, only Chrome's trace. */
  traceOnly?: boolean;
  /** Don't fly the almost empty page before and after. Then the frames can't pass. */
  noControl?: boolean;
  /** Go on when the Mac isn't fit; the verdict says so. */
  anyway?: boolean;
  /** Pictures at poses and the memory breakdown are left out when nobody asked for them. */
  checks?: string[];
  folder: string;
  steps: Steps;
  /** One of several flights in the same window: Chrome is open already and stays open, and the
   *  control after the last page is the control before this one. */
  held?: { chrome: Chrome; before: ControlFacts | null };
}
export interface Outcome {
  facts: Facts; zero: number; chrome: string; memory: MemorySample[]; laps: number;
  /** How sharp the page drew every 2 s; empty if it doesn't say. */
  sharp: Sharp[];
  breakdown: { before: unknown; after: unknown } | null;
  picture: Buffer | null; canvas: { width: number; height: number };
  /** Why macOS's record wasn't used, when it wasn't. */
  noScreen: string | null; hook: Hook;
  /** The step 1 page's own report, as it came. */
  own: unknown;
  /** What the frames were judged by, as it came: macOS's samples, the page's diary, and what joins them. */
  evidence: { zero: number; end: number; offset: number; refreshMs: number; screen: Recorded | null; diary: Diary | null };
}

/** Shares of full: detail of the land and of copies, and the picture's side as a part of the screen's; null where the page doesn't say. */
export interface Sharp { t: number; detail: number | null; copies: number | null; picture: number | null }
const SHARP = `(() => { const s = window.engine2?.results?.(true)?.stream; return s ? { detail: s.detail ?? null, copies: s.copy_detail ?? null, picture: s.picture ?? null } : null; })()`;
/** In words: a frame rate means little without it, for a coarse picture is quickly drawn. */
export function toldSharp(all: Sharp[]): string {
  const part = (name: string, k: "detail" | "copies" | "picture") => {
    const v = all.map((s) => s[k]).filter((x) => x !== null);
    return v.length ? `${name} ${(v.reduce((a, b) => a + b, 0) / v.length * 100).toFixed(0)}% (lowest ${(Math.min(...v) * 100).toFixed(0)}%)` : `${name} unknown`;
  };
  if (!all.length) return "unknown: the page doesn't say";
  const low = all.some((s) => [s.detail, s.copies, s.picture].some((x) => x !== null && x < 0.9));
  return `${part("land", "detail")}, ${part("copies", "copies")}, ${part("size of the picture", "picture")}${low ? ". NOT AT FULL DETAIL: the frame rate says nothing about the full picture" : ""}`;
}

/** full: the hook in our README. basic: state() and results() only, as the first test
 *  page has: it can be watched while it flies itself. none: no window.engine2. */
export type Hook = "full" | "basic" | "none";

/** The page's own list of every frame, when it keeps one. */
const DIARY = `(() => {
  const s = window.engine2?.results?.()?.series, out = {};
  if (!s?.number || !s.start_ms || !s.raf_ms) return null;
  for (const k of ["number", "raf_ms", "start_ms", "submit_ms", "done_ms", "in_flight", "cpu_ms", "gpu_ms", "flags"]) if (s[k]) out[k] = Array.from(s[k]);
  return out;
})()`;

const TRACE_PART = 600;          // seconds; then the trace is handed over and started again
interface Progress { playing: boolean; t: number; lap: number; frames: number; wasmBytes: number }

export class Unfit extends Error {}

export async function fly(o: RunOptions): Promise<Outcome> {
  const meter = new LoadMeter();
  const { steps } = o, wants = (check: string) => !o.checks || o.checks.includes(check);
  await sleep(1000);
  const before = await steps.within("measuring how busy the Mac is", 40, () => meter.sample(-1));
  if (o.headed && !onMainsPower() && !o.anyway) throw new Unfit("the Mac is on battery: plug it in");
  const chrome = o.held?.chrome ?? await openChrome(o);
  const said = chrome.console.length;
  let glass: Glass | null = null, tracer: Tracer | null = null;
  try {
    // The window has to be fit for the control too.
    if (o.headed && !o.anyway) { await chrome.send("Page.bringToFront"); await sleep(500); refuse(await desk(chrome.pid)); }
    const control: { before: ControlFacts | null; after: ControlFacts | null } = { before: o.held?.before ?? null, after: null };
    const fliesControl = !!o.held || (o.headed && wants("frames") && !o.noControl);
    if (fliesControl && !o.held) {
      control.before = await flyControl(chrome, steps, "before", { record: !o.traceOnly, trace: !!o.trace, fill: !!o.fullscreen });
      const { status, detail } = judgeControl(control.before);
      steps.say(`control: ${detail}`);
      // Nothing but frames to judge, and they can't be: don't waste anyone's time.
      if (status === "unfit" && !o.anyway && o.checks?.every((c) => c === "frames")) throw new Unfit(`the control failed, so the page was not flown (--anyway flies it): ${detail}`);
    }
    await steps.within("loading the page", 90, () => chrome.goto(withLongLog(o.fullscreen && !o.holes ? atFullSize(o.url) : o.url)));
    const hook = await steps.within("looking for window.engine2", 80, () => chrome.waitFor<Hook>("window.engine2 && (engine2.play && engine2.ready ? 'full' : engine2.results && engine2.state ? 'basic' : 'none')", 10_000)) ?? "none";
    if (hook === "basic") {
      steps.say("the page flies itself: watching, not steering");
      const state = await steps.within("waiting for the page to run", 190, () => chrome.waitFor<string>("['running', 'done', 'error'].includes(engine2.state()) && engine2.state()", 120_000, 250));
      if (state !== "running") throw new Error(`the page did not start: ${await chrome.evaluate("engine2.results(true).error") || state || "still loading after 120 s"}`);
      await sleep(3000);         // its first frames are still settling
    } else if (hook === "full") {
      const bad = await steps.within("waiting for the first picture", 110, () => chrome.evaluate<string | null>("Promise.race([engine2.ready.then(() => null, (e) => String(e?.message ?? e)), new Promise((r) => setTimeout(r, 90000, 'no first picture in 90 s'))])", 100_000));
      if (bad) throw new Error(`the page did not start: ${bad}`);
    } else {
      steps.say("the page has no window.engine2: it can only be watched, not flown");
      await sleep(3000);
    }
    if (o.headed) { await chrome.send("Page.bringToFront"); await sleep(500); }
    const desks: Desk[] = [await steps.within("looking at the screen and the window", 30, () => desk(chrome.pid))], mainsPower = [onMainsPower()], visible: boolean[] = [];
    if (o.headed && !o.anyway) refuse(desks[0]);

    const memory = new MemoryMeter(chrome);
    await steps.within("finding Chrome's processes", 120, () => memory.attach());
    const breakBefore = wants("memory") ? await steps.within("reading Chrome's memory", 70, () => memory.breakdown()) : null;
    let noScreen: string | null = null, retried: string | null = null;
    if (!o.headed) noScreen = "no window";
    else if (o.traceOnly) noScreen = "asked not to";
    else if (hook !== "full") noScreen = "the page can't paint a frame counter";
    else {
      try {
        glass = await steps.within("starting macOS's screen record", 100, async () => {
          await chrome.evaluate("engine2.testMode({ counter: true })", 15_000);
          return Glass.start(chrome);
        });
        retried = glass.retried;
        if (retried) steps.say(`the screen record started at the second try: ${retried}`);
      } catch (e) { noScreen = (e as Error).message; glass = null; }
    }
    if (noScreen) steps.say(`judging by Chrome's trace alone: ${noScreen}`);

    // Counts from the page's start, so what the flight itself added is the difference.
    const full = () => chrome.evaluate<number | null>("window.engine2?.results?.(true)?.stream?.lists_full ?? null", 15_000).catch(() => null), fullBefore = await full();

    // Everything is loaded and watching. Fly.
    const recorder = tracer = new Tracer(chrome), traced = o.trace || !glass;
    const clock = await steps.within("joining the page's clock to the Mac's", 60, () => joinClocks(chrome));
    const parts: FrameWindow[] = [], problems: string[] = [];
    const memorySamples: MemorySample[] = [], loads: LoadSample[] = [], sharp: Sharp[] = [];
    if (traced) await steps.within("starting Chrome's trace", 60, () => recorder.start());
    await sleep(1000);           // whatever the short trace cost is over
    await steps.within("sending the scenario", 70, () => chrome.evaluate(`(() => {
      performance.mark("flight:start");
      if (!window.engine2?.play) return;
      window.__flight = { results: null, error: null };
      engine2.play(${JSON.stringify(o.scenario)}).then((r) => { __flight.results = r; }, (e) => { __flight.error = String(e?.message ?? e); });
    })()`));
    await meter.sample(0);       // starts the clock for the load during the run
    const began = Date.now(), whole = o.scenario && hook === "full" ? o.scenario.laps * o.scenario.lapSeconds : Infinity;
    const wanted = Math.min(o.seconds ?? Infinity, whole);
    if (!Number.isFinite(wanted)) throw new Error("say how long with --seconds");
    let hiddenFor = 0, cutShort: string | null = null;
    let lap = 1, partSince = began, nextSample = 0, nextLoad = 8, nextWord = 10, slowest = 0, finished: any = null;
    const ask = <T = any>(expression: string) => steps.within("the page to answer", 70, () => chrome.evaluate<T>(expression), true);
    const pageStart = await ask<number>(`performance.getEntriesByName("flight:start")[0].startTime`), zero = clock.offset + pageStart;
    const endPart = async () => {
      const { events, lost } = await steps.within("Chrome handing over its trace", 300, () => recorder.stop());
      const w = analyseFrames(events, { from: parts.length ? undefined : zero });
      if (lost) w.problems.push("Chrome lost part of its trace");
      parts.push(w);
    };

    for (;;) {
      const t = (Date.now() - began) / 1000;
      if (chrome.crashed || t >= wanted) break;
      if (hook === "full") {
        const asked = performance.now();
        finished = await ask("window.__flight.results ?? (window.__flight.error ? { failed: window.__flight.error } : null)");
        slowest = Math.max(slowest, performance.now() - asked);
        if (finished) break;
      }
      if (t >= nextSample) {
        nextSample = Math.max(nextSample + 2, t + 1);     // no burst of samples after a wait
        const p = hook === "full" ? await ask<Progress>("engine2.progress()")
          : hook === "basic" ? await ask<Progress>("({ t: undefined, lap: 1, wasmBytes: engine2.results(true).memory.wasm_bytes })") : null;
        lap = p?.lap ?? 1;
        const s = await ask<Omit<Sharp, "t"> | null>(SHARP);
        if (s) sharp.push({ t, ...s });
        const seenNow = await ask<string>("document.visibilityState") === "visible";
        visible.push(seenNow);
        hiddenFor = seenNow ? 0 : hiddenFor + 1;
        if (o.headed && !o.anyway && hiddenFor >= 2) {     // no use keeping a window open that proves nothing
          cutShort = `the window went out of sight ${Math.max(0, t - 2).toFixed(0)} s into the run, and stayed so; run it again and leave it in front`;
          break;
        }
        memorySamples.push(await steps.within("reading memory", 60, () => memory.sample(p?.t ?? t, lap, p?.wasmBytes ?? null), true));
      }
      if (t >= nextWord) {
        nextWord = t + 10;
        steps.say(`flying: ${t.toFixed(0)} of ${wanted.toFixed(0)} s, lap ${lap}`);
      }
      if (t >= nextLoad) {
        nextLoad += 15;
        await steps.within("looking at the Mac", 60, async () => { loads.push(await meter.sample(t)); desks.push(await desk(chrome.pid)); }, true);
        mainsPower.push(onMainsPower());
      }
      if (traced && (Date.now() - partSince) / 1000 > TRACE_PART && wanted - t > 20) {
        await endPart();
        await steps.within("starting the trace again", 60, () => recorder.start());
        partSince = Date.now();
      }
      await sleep(Math.min(250, Math.max(20, (wanted - t) * 1000)));
    }
    // The end of the run on the page's clock; frames after it don't count.
    const endPage = chrome.crashed ? null : await ask<number>("performance.now()");
    if (hook === "full" && !finished && !chrome.crashed) {
      await ask("engine2.stop()");
      finished = await chrome.waitFor("window.__flight.results ?? (window.__flight.error ? { failed: window.__flight.error } : null)", 5000);
    }
    const own: any = hook === "basic" && !chrome.crashed ? await chrome.evaluate("engine2.results(true)") : null;
    const fullAfter = chrome.crashed ? null : await full(), leftOut = fullBefore === null || fullAfter === null ? null : Math.max(0, fullAfter - fullBefore);
    if (cutShort) problems.push(cutShort);
    const flownTo = finished?.finished && o.scenario ? whole : wanted;
    loads.push(await meter.sample((Date.now() - began) / 1000));
    await sleep(100);
    const seconds = Math.min(flownTo, endPage === null ? flownTo : (endPage - pageStart) / 1000), end = zero + seconds * 1000;
    if (traced) {
      const { events, lost } = await steps.within("Chrome handing over its trace", 300, () => recorder.stop());
      const last = analyseFrames(events, { from: parts.length ? undefined : zero, to: end });
      if (lost) last.problems.push("Chrome lost part of its trace");
      parts.push(last);
    }
    let seen: Recorded | null = null;
    if (glass) {
      try { seen = await glass.stop(); } catch (e) { problems.push((e as Error).message); }
      glass = null;
    }
    desks.push(await steps.within("looking at the screen again", 30, () => desk(chrome.pid), true));

    let page: PageResults | null = null;
    if (finished?.failed) problems.push(`play failed: ${finished.failed}`);
    else if (finished) page = finished;
    else if (own) page = fromOwn(own, wanted);
    const screen = seen ? analyseGlass(seen.seen, clock.refreshMs, { from: zero, to: end }, seen.other) : null;
    // The page's diary of every frame, and a second look at both clocks.
    let diary: Diary | null = null, clockMoved: number | null = null;
    if (!chrome.crashed) {
      diary = await steps.within("reading the page's diary", 60, () => chrome.evaluate<Diary | null>(DIARY, 50_000)).catch(() => null);
      clockMoved = await steps.within("looking at both clocks again", 60, () => joinClocks(chrome)).then((c) => c.offset - clock.offset, () => null);
    }
    const explained = screen ? explain(screen, diary, clock.offset) : null;
    if (noScreen === null && !screen) noScreen = "the screen record was lost";

    // Pictures, after the flight so that they can't disturb it.
    let shot: Buffer | null = null, picture: Facts["picture"] = null, holes: HoleFacts | null = null, noHoles: string | null = null;
    if (!chrome.crashed) await steps.within("taking pictures", 300 + (o.holes ? wanted : 0), async () => {
      if (hook === "full") await chrome.evaluate("engine2.testMode({})", 15_000);
      shot = await chrome.screenshot();
      const a = decodePng(shot);
      let follows: number | null = null;
      if (hook === "full" && o.scenario && wants("world")) {
        const at = (k: number) => o.scenario!.poses[Math.floor((o.scenario!.poses.length - 1) * k)];
        const see = async (k: number) => { await chrome.evaluate(`engine2.pose(${JSON.stringify(at(k))})`, 60_000); return decodePng(await chrome.screenshot()); };
        const one = await see(0.1);
        follows = Math.max(compare(one, await see(0.35)).changed, compare(one, await see(0.6)).changed);
      }
      picture = { flatness: flatness(a), follows };
      if (o.holes && !cutShort && hook === "full" && o.scenario && o.headed) {
        // Its failure must not cost us the report of the first flight.
        try { holes = await holesFlight(chrome, o, Math.min(wanted, whole)); }
        catch (e) { noHoles = (e as Error).message; steps.say(`could not look for holes: ${noHoles}`); }
      }
    });
    const breakAfter = chrome.crashed || !wants("memory") ? null : await steps.within("reading Chrome's memory", 70, () => memory.breakdown());
    if (fliesControl && !cutShort && !chrome.crashed) {
      try { control.after = await flyControl(chrome, steps, "after", { record: o.headed && !o.traceOnly, trace: !!o.trace, fill: !!o.fullscreen }); steps.say(`control: ${judgeControl(control.after).detail}`); }
      catch (e) { steps.say(`the control after the flight failed: ${(e as Error).message}`); }
    }
    let lapsDone = o.scenario ? Math.floor(seconds / o.scenario.lapSeconds + 1e-3) : 0;
    if (hook !== "full") {
      // No laps to compare: cut a long enough run into six, and compare those.
      lapsDone = seconds >= 120 ? 6 : 0;
      for (const s of memorySamples) s.lap = lapsDone ? Math.min(6, Math.floor((s.at / seconds) * 6) + 1) : 1;
    }
    const canvas = page?.picture ?? await chrome.evaluate<{ width: number; height: number }>("({ width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio })").catch(() => ({ width: 0, height: 0 }));
    const frames = screen ? [screen] : parts;
    if (problems.length && frames.length) frames[0].problems.push(...problems);
    return {
      zero, chrome: chrome.version, memory: memorySamples, sharp, laps: lapsDone, breakdown: { before: breakBefore, after: breakAfter },
      picture: shot, canvas, noScreen, hook, own,
      evidence: { zero, end, offset: clock.offset, refreshMs: clock.refreshMs, screen: seen, diary },
      facts: {
        headed: o.headed, seconds, desks, mainsPower, visible, before, loads, cores: CORES,
        ruler: screen ? "screen" : "trace", frames, trace: screen && traced ? parts : null, clockMoved, explained, retried,
        memory: lapsDone || hook === "full" ? SERIES.map((s) => memoryTrend(memorySamples, s, lapsDone)) : null,
        page, picture, holes, leftOut, noHoles, slowestAnswer: slowest, control, crashed: chrome.crashed,
        consoleErrors: chrome.console.slice(said).filter((c) => c.level !== "warning" && !/favicon\.ico/.test(c.text)).map((c) => c.text),
      },
    };
  } finally {
    glass?.kill(); tracer?.dispose();
    if (!o.held) await steps.within("closing Chrome", 15, () => chrome.close(), true);
  }
}

export async function openChrome(o: Pick<RunOptions, "headed" | "fullscreen" | "width" | "height" | "steps">): Promise<Chrome> {
  const chrome = await o.steps.within("starting Chrome", 90, () => Chrome.start({ headed: o.headed, kiosk: o.fullscreen, width: o.width, height: o.height }));
  if (o.fullscreen) await sleep(1500);         // macOS slides the window into its own space
  return chrome;
}

/** The step 1 page's report, as far as it answers our questions. What it doesn't say
 *  stays null, and so not checked. */
function fromOwn(r: any, seconds: number): PageResults {
  return {
    scenario: "the page's own flight", finished: true, seconds, frames: 0,
    picture: { width: r.width, height: r.height, fovDegrees: null }, adapter: String(r.card ?? ""),
    late: { shaders: r.compile?.late_ever ?? null, pages: null, textures: null }, detailLoosened: null, pools: [], streamed: { pages: 0, bytes: 0 },
    errors: [r.error, r.device_lost, r.device_losses > 0 && `${r.device_losses} device losses`, r.gpu_errors > 0 && `${r.gpu_errors} WebGPU errors`, r.compile?.failed_ever > 0 && `${r.compile.failed_ever} shaders failed`, r.stream?.numbers_lost > 0 && `${r.stream.numbers_lost} tiles of exact pictures without a place`].filter(Boolean).map(String),
  };
}

export function refuse(d: Desk) {
  if (!d.screen) throw new Unfit(`the window is not on the screen; ${d.front} is in front. macOS hid it or it is on another desktop`);
  if (Math.abs(d.screen.refreshHz - 120) > 1) throw new Unfit(`the display is set to ${d.screen.refreshHz.toFixed(0)} Hz, not 120 (System Settings, Displays)`);
  if (d.lowPower) throw new Unfit("Low Power Mode is on, which holds the display at 60 Hz");
  if ((d.covered ?? 1) > 0.02) throw new Unfit(`the window is covered by ${d.coveredBy.join(", ") || "something"}`);
}

/** Flies again with the engine clearing to magenta, and looks at every picture shown. */
async function holesFlight(chrome: Chrome, o: RunOptions, seconds: number): Promise<HoleFacts> {
  o.steps.say("flying again, looking for holes");
  await chrome.evaluate("engine2.testMode({ holes: true })", 15_000);
  const glass = await Glass.start(chrome, o.folder);
  try {
    const clock = await joinClocks(chrome);
    const from = clock.offset + await chrome.evaluate<number>(`(() => { const t = performance.now(); window.__flight = { results: null }; engine2.play(${JSON.stringify(o.scenario)}).then((r) => { __flight.results = r; }); return t; })()`);
    await sleep(seconds * 1000);
    await chrome.evaluate("engine2.stop()");
    const results = await chrome.waitFor<PageResults>("window.__flight.results", 5000);
    const { seen } = await glass.stop();
    await chrome.evaluate("engine2.testMode({})", 15_000);
    return { ...countHoles(seen, from, from + seconds * 1000), framesShown: results?.frames ?? 0 };
  } finally { glass.kill(); }
}

export const defaultFolder = (out: string) => join(out, new Date().toISOString().slice(0, 19).replaceAll(":", "-"));
