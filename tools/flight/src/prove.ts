// Checks the rulers: a page stalls on purpose at known times, and each ruler must show
// those stalls and no others.
import { cpus, loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, sleep } from "./chrome.ts";
import { joinClocks } from "./clock.ts";
import { analyseFrames, type FrameWindow, type Miss, type TraceEvent } from "./frames.ts";
import { analyseGlass, Glass, type Recorded } from "./glass.ts";
import { loadScenario } from "./scenario.ts";
import { serve } from "./serve.ts";
import { Tracer } from "./tracer.ts";

export interface Stall { at: number; kind: "worker" | "skip" | "main" | "gpu"; ms?: number; n?: number }

/** Refreshes a stall must cost, at least and at most. Frames can be waiting one deep,
 *  and then the first late one is not seen, so a stall can cost one refresh less. */
export function expectedMisses(s: Stall, refreshMs: number): [number, number] {
  if (s.kind === "skip") return [s.n! - 1, s.n!];
  if (s.kind === "main") return [0, 0];
  if (s.kind === "gpu") return [1, 40];
  return [Math.max(0, Math.floor(s.ms! / refreshMs) - 1), Math.ceil(s.ms! / refreshMs) + 1];
}

export interface Matched { stall: Stall; at: number; expected: [number, number]; found: number; most: number; ok: boolean }

/** Pairs planned stalls (trace clock, ms) with what a ruler shows. */
export function matchStalls(stalls: { stall: Stall; at: number }[], w: FrameWindow): { matched: Matched[]; extra: Miss[] } {
  const used = new Set<Miss>();
  const matched = stalls.map(({ stall, at }) => {
    const near = w.misses.filter((m) => m.at > at - w.refreshMs && m.at < at + 45 + (stall.kind === "gpu" ? 150 : 0));
    const expected = expectedMisses(stall, w.refreshMs);
    if (stall.kind !== "main") near.forEach((m) => used.add(m));
    const found = near.reduce((n, m) => n + m.missed, 0);
    const most = near.reduce((n, m) => n + m.most, 0);
    return { stall, at, expected, found, most, ok: most >= expected[0] && found <= expected[1] };
  });
  return { matched, extra: w.misses.filter((m) => !used.has(m)) };
}

export const PLAN: Stall[] = [
  { at: 1, kind: "worker", ms: 50 }, { at: 2, kind: "skip", n: 1 }, { at: 3, kind: "skip", n: 4 },
  { at: 4, kind: "main", ms: 80 }, { at: 5, kind: "worker", ms: 25 }, { at: 6, kind: "skip", n: 2 },
  { at: 7, kind: "gpu", ms: 2000 }, { at: 8, kind: "worker", ms: 100 }, { at: 9, kind: "gpu", ms: 4000 },
  { at: 10, kind: "skip", n: 3 },
];

export interface ProveOptions { headed: boolean; overlay?: boolean; api?: string; plan?: Stall[]; seconds?: number; glass?: boolean; trace?: boolean; keep?: (events: TraceEvent[], seen: Recorded | null) => void }

export async function prove(options: ProveOptions) {
  const site = await serve(join(import.meta.dirname, "..", "testpage"));
  const chrome = await Chrome.start({ headed: options.headed });
  let glass: Glass | null = null;
  try {
    const plan = (options.plan ?? PLAN).filter((s) => options.api !== "webgl" || s.kind !== "gpu");
    const q = new URLSearchParams({ plan: JSON.stringify(plan), api: options.api ?? "webgpu", ...(options.overlay ? { overlay: "1" } : {}) });
    await chrome.goto(`${site.url}?${q}`);
    if (!await chrome.waitFor("window.engine2", 20_000)) throw new Error("the test page did not open");
    await chrome.evaluate("engine2.ready");
    await sleep(1000);
    const tracer = new Tracer(chrome);
    if (options.glass) {
      await chrome.evaluate("engine2.testMode({ counter: true })");
      glass = await Glass.start(chrome);
    }
    const clock = await joinClocks(chrome), traced = options.trace || !glass;
    if (traced) await tracer.start();
    await sleep(1000);
    await chrome.evaluate(`performance.mark("flight:start"); void engine2.play(${JSON.stringify(loadScenario("diagonal"))})`);
    await sleep((options.seconds ?? (plan.at(-1)?.at ?? 5) + 1) * 1000);
    const probe = await chrome.evaluate<any>(`({ ...probe, origin: performance.timeOrigin, mark: performance.getEntriesByName("flight:start")[0].startTime })`);
    const { events, lost } = traced ? await tracer.stop() : { events: [], lost: false };
    const seen = glass ? await glass.stop() : null;
    options.keep?.(events, seen);
    const zero = clock.offset + probe.mark, end = zero + ((options.seconds ?? (plan.at(-1)?.at ?? 5) + 1) * 1000);
    const onMac = (epoch: number) => epoch - probe.origin + clock.offset;
    const trace = traced ? analyseFrames(events) : null;
    if (lost) trace!.problems.push("Chrome lost part of the trace");
    const stalls: { stall: Stall; at: number }[] = probe.done.map((d: any) => ({ stall: d as Stall, at: onMac(d.began) }));
    const screen = seen ? analyseGlass(seen.seen, clock.refreshMs, { from: zero, to: end }, seen.other) : null;
    return {
      chrome: chrome.version, startedAt: zero,
      planned: plan.length, done: stalls.length,
      trace: trace ? { window: trace, ...matchStalls(stalls, trace) } : null,
      screen: screen ? { window: screen, ...matchStalls(stalls, screen) } : null,
      /** Late timer ticks in the worker itself: hitches nobody planned, from a busy Mac. */
      diary: probe.late.map((d: any) => ({ at: onMac(d.at), gap: d.gap as number })) as { at: number; gap: number }[],
      pageEvents: { dropped: events.filter((e) => e.name === "DroppedFrame").length, displayed: events.filter((e) => e.name === "Display::FrameDisplayed").length },
    };
  } finally { glass?.kill(); await chrome.close(); site.close(); }
}

export function showProof(r: Awaited<ReturnType<typeof prove>>): { text: string; ok: boolean } {
  const out = [`${r.chrome}; ${r.done} of ${r.planned} planned stalls happened`];
  const sec = (at: number) => ((at - r.startedAt) / 1000).toFixed(2);
  for (const [name, x] of [["macOS's screen record", r.screen], ["Chrome's trace", r.trace]] as const) {
    if (!x) continue;
    out.push("", `${name}: ${x.window.refreshes} refreshes at ${(1000 / x.window.refreshMs).toFixed(1)} Hz, ${x.window.refreshes - x.window.onTime - x.window.unsure} missed, ${x.window.unsure} not known`);
    if (x.window.problems.length) out.push(`  PROBLEM ${x.window.problems.join("; ")}`);
    for (const m of x.matched) out.push(`  ${m.ok ? "found " : "WRONG "} ${sec(m.at).padStart(5)} s  ${`${m.stall.kind} ${m.stall.ms ?? m.stall.n}`.padEnd(11)} missed ${String(m.found).padStart(2)}, expected ${m.expected[0]} to ${m.expected[1]}`);
    out.push(`  not planned: ${x.extra.length ? `${x.extra.length} times: ${x.extra.slice(0, 10).map((m) => `${sec(m.at)} s (${m.missed === m.most ? m.missed : `${m.missed} to ${m.most}`})`).join(", ")}${x.extra.length > 10 ? ", ..." : ""}` : "none"}`);
  }
  if (r.trace) out.push("", `Chrome's own DroppedFrame events for all of this: ${r.pageEvents.dropped}`);
  const best = (r.screen ?? r.trace)!;
  // Every stall found, with the right length, and next to nothing that wasn't planned.
  const found = r.done === r.planned && !best.window.problems.length && best.matched.every((m) => m.ok);
  const ok = found && best.extra.reduce((n, m) => n + m.most, 0) <= best.window.refreshes * 0.005;
  out.push(`Load average ${loadavg()[0].toFixed(0)} on ${cpus().length} cores`);
  out.push(ok ? "PROVED: every planned stall was found, and at most 0.5% was not planned" : found ? "NOT PROVED: every planned stall was found, but so were others. Try again when the Mac is quiet" : "NOT PROVED");
  if (!r.screen) out.push("Without a window there is no real display: this only checks the trace reader.");
  return { text: out.join("\n"), ok };
}
