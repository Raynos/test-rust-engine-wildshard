// The verdict. One rule above all: a check that could not be made is never a pass.
import { compareRulers } from "./rulers.ts";
import { REASON, type Explained, type Reason } from "./explain.ts";
import type { FrameWindow, Miss } from "./frames.ts";
import type { Desk, LoadSample } from "./mac.ts";
import type { MemoryTrend } from "./memory.ts";
import { SERIES_NAME } from "./memory.ts";

export const MARKS = {
  hz: 120, onTime: 0.999, missesInARow: 1,
  /** The smallest picture that counts, in pixels drawn. */
  width: 3456, height: 1964,
  /** A minute is the least that can have a worst minute, and 0.1% of it is 7 frames. */
  leastSeconds: 60,
  /** Share of the run that must have been watched. */
  watched: 0.99,
  coveredMost: 0.02,
  /** Above any of these the Mac is too busy to trust the frame rate, either way. */
  cpuBusy: 0.6, loadPerCore: 1, gpuBusyBefore: 0.25,
  flatness: 0.98,
} as const;

/** What the page reports after a flight; the README holds the full description. */
export interface PageResults {
  scenario: string; finished: boolean; seconds: number; frames: number;
  picture: { width: number; height: number; fovDegrees: number | null };
  adapter: string;
  /** null: the page can't say. */
  late: { shaders: number | null; pages: number | null; textures: number | null };
  detailLoosened: number | null;
  pools: { name: string; peak: number; failAbove: number }[];
  streamed: { pages: number; bytes: number };
  errors: string[];
}

export interface HoleFacts { framesSeen: number; framesShown: number; framesWithHoles: number; worstPixels: number; firstAt: number | null }

export interface Facts {
  headed: boolean;
  seconds: number;
  desks: Desk[];
  mainsPower: boolean[];
  visible: boolean[];
  before: LoadSample;            // before our browser started
  loads: LoadSample[];
  cores: number;
  /** The frames the verdict rests on. More than one part when the trace had to be cut. */
  ruler: "screen" | "trace";
  frames: FrameWindow[];
  /** Chrome's trace, when it ran beside macOS's record. */
  trace: FrameWindow[] | null;
  /** How far the page's clock moved against the Mac's during the run, in ms. */
  clockMoved?: number | null;
  /** The misses explained by the page's own diary. */
  explained?: Explained | null;
  memory: MemoryTrend[] | null;
  page: PageResults | null;
  picture: { flatness: number; follows: number | null } | null;
  holes: HoleFacts | null;
  /** Things the engine left out during the flight because a list was full; null when the page doesn't say. */
  leftOut: number | null;
  /** Why holes could not be looked for, when it was tried. */
  noHoles?: string | null;
  /** Our almost empty page, flown before and after in the same window. Null: it was not flown. */
  control: { before: ControlFacts | null; after: ControlFacts | null };
  /** The longest the page took to answer a question during the flight, in ms. */
  slowestAnswer?: number;
  /** Why macOS's recorder needed a second try. */
  retried?: string | null;
  crashed: string | null;
  consoleErrors: string[];
}

/** pass, fail, or: "missing" = could not be checked; "unfit" = the run itself is no good. */
export type Status = "pass" | "fail" | "missing" | "unfit" | "note";
export type Group = "conditions" | "frames" | "memory" | "world" | "holes";
export interface Check { group: Group; name: string; status: Status; detail: string }
export type Verdict = "PASS" | "FAIL" | "UNFIT" | "UNRELIABLE" | "INCOMPLETE";

export interface FrameSummary {
  seconds: number; refreshHz: number; refreshes: number; onTime: number;
  /** Missed, and the longest row: at least and at most. They are apart where refreshes went unseen. */
  least: number; most: number; longestLeast: number; longestMost: number;
  /** On time, counting every unseen refresh as missed. */
  share: number;
  fps: number; misses: Miss[];
  worstMinute: { from: number; missed: number; most: number; share: number } | null;
}

/** Adds the parts together. Times in the result are seconds after `zero` (trace clock, ms). */
export function summarise(parts: FrameWindow[], zero: number): FrameSummary {
  const good = parts.filter((p) => p.refreshes > 0);
  const refreshes = good.reduce((n, p) => n + p.refreshes, 0), onTime = good.reduce((n, p) => n + p.onTime, 0), unsure = good.reduce((n, p) => n + p.unsure, 0);
  const ms = good.reduce((n, p) => n + p.to - p.from, 0);
  const refreshMs = good.length ? Math.max(...good.map((p) => p.refreshMs)) : NaN;
  const misses = good.flatMap((p) => p.misses).sort((a, b) => a.at - b.at);
  // The worst minute starts at a miss, so only those starts need trying.
  let worst: FrameSummary["worstMinute"] = null;
  if (ms >= 60_000) {
    const perMinute = 60_000 / refreshMs, end = good.at(-1)!.to;
    worst = { from: (good[0].from - zero) / 1000, missed: 0, most: 0, share: 1 };
    for (let i = 0; i < misses.length; i++) {
      let missed = 0, most = 0;
      for (let j = i; j < misses.length && misses[j].at < misses[i].at + 60_000; j++) { missed += misses[j].missed; most += misses[j].most; }
      if (most > worst.most) worst = { from: (Math.min(misses[i].at, end - 60_000) - zero) / 1000, missed, most, share: 1 - most / perMinute };
    }
  }
  return {
    seconds: ms / 1000, refreshHz: 1000 / refreshMs, refreshes, onTime, share: refreshes ? onTime / refreshes : 0,
    least: refreshes - onTime - unsure, most: refreshes - onTime,
    longestLeast: misses.reduce((n, m) => Math.max(n, m.row), 0), longestMost: misses.reduce((n, m) => Math.max(n, m.most), 0),
    fps: ms ? onTime / (ms / 1000) : 0,
    misses: misses.map((m) => ({ ...m, at: (m.at - zero) / 1000 })), worstMinute: worst,
  };
}

export interface ControlFacts { ruler: "screen" | "trace"; /** Why the recorder needed a second try. */ retried?: string | null; frames: FrameWindow; trace: FrameWindow | null }

const range = (least: number, most: number) => (least === most ? `${least}` : `${least} to ${most}`);

/** Holds the frames against the marks. Only macOS's record can pass or fail them; Chrome's
 *  trace is for looking into causes. Where refreshes went unseen, a mark is passed only if it
 *  would be with all of them missed, and failed only if it would be with none of them missed. */
export function frameMarks(s: FrameSummary, ruler: "screen" | "trace", leastSeconds: number): { onTime: Status; inARow: Status } {
  if (!s.refreshes) return { onTime: "fail", inARow: "fail" };
  if (ruler === "trace") return { onTime: "missing", inARow: "missing" };
  const allowed = s.refreshes * (1 - MARKS.onTime) + 1e-6, long = s.seconds >= leastSeconds;
  const mark = (least: number, most: number, limit: number): Status => (least > limit ? "fail" : most <= limit && long ? "pass" : "missing");
  return { onTime: mark(s.least, s.most, allowed), inARow: mark(s.longestLeast, s.longestMost, MARKS.missesInARow) };
}

/** Did the almost empty page hold 120 FPS? */
export function judgeControl(c: ControlFacts | null): { status: Status; detail: string } {
  if (!c) return { status: "missing", detail: "not flown" };
  const s = summarise([c.frames], c.frames.from);
  if (!s.refreshes || c.frames.problems.length) return { status: "unfit", detail: `could not be measured: ${c.frames.problems.join("; ") || "nothing was shown"}` };
  const m = frameMarks(s, c.ruler, 0), told = `${range(s.least, s.most)} missed of ${s.refreshes}, ${range(s.longestLeast, s.longestMost)} in a row at worst`;
  if (m.onTime === "fail" || m.inARow === "fail") return { status: "unfit", detail: `even an almost empty page can't hold 120 FPS: ${told}` };
  return m.onTime === "pass" && m.inARow === "pass" ? { status: "pass", detail: told } : { status: "missing", detail: `${c.ruler === "trace" ? "Chrome's trace can't tell" : "too many refreshes went unseen to tell"}: ${told}` };
}

/** Frames the picture's own counter went up by between two times. */
function sentBetween(screen: FrameWindow[], from: number, to: number): number {
  return screen.reduce((n, w) => {
    const inside = w.shown.filter((s) => s.at >= from - 1 && s.at <= to + 1);
    return inside.length ? n + inside.at(-1)!.frame - inside[0].frame + 1 : n;
  }, 0);
}

export function heavyLoad(f: Pick<Facts, "loads" | "before" | "cores">): string[] {
  const why: string[] = [], pct = (x: number) => `${Math.round(x * 100)}%`;
  if (!f.loads.length) return ["the Mac's load was not measured"];
  const cpu = Math.max(...f.loads.map((l) => l.cpuBusy)), load = Math.max(...f.loads.map((l) => l.load1));
  if (cpu > MARKS.cpuBusy) why.push(`processor up to ${pct(cpu)} busy`);
  if (load > f.cores * MARKS.loadPerCore) why.push(`load average up to ${load.toFixed(0)} on ${f.cores} cores`);
  if (f.before.gpuBusy === null) why.push("graphics load was not measured");
  else if (f.before.gpuBusy > MARKS.gpuBusyBefore) why.push(`graphics chip already ${pct(f.before.gpuBusy)} busy before the run`);
  return why;
}

export function judge(f: Facts, zero: number, wanted: Group[] = ["frames", "memory", "world", "holes"]): { verdict: Verdict; checks: Check[]; frames: FrameSummary; load: string[] } {
  const checks: Check[] = [];
  const add = (group: Group, name: string, status: Status, detail: string) => { checks.push({ group, name, status, detail }); };
  const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
  const s = summarise(f.frames, zero), load = heavyLoad(f);

  // Is the run fit to judge at all?
  const fit = (name: string, ok: boolean, good: string, bad: string) => add("conditions", name, ok ? "pass" : "unfit", ok ? good : bad);
  fit("Real window", f.headed, "yes", "no window: frames never went to a display (use --headed)");
  if (wanted.includes("frames")) {
    const p = f.page?.picture;
    if (!p?.width || !p.height) add("conditions", "Drawing size", "missing", "the page did not say how big a picture it draws");
    else fit("Drawing size", p.width >= MARKS.width && p.height >= MARKS.height, `${p.width} x ${p.height}`, `smaller than planned: ${p.width} x ${p.height}, not at least ${MARKS.width} x ${MARKS.height}`);
    const tries = [["before", f.control.before?.retried], ["flight", f.retried], ["after", f.control.after?.retried]].filter(([, why]) => why).map(([when, why]) => `${when}: ${why}`);
    if (tries.length) add("conditions", "Screen record", "note", `started only at the second try; ${tries.join("; ")}`);
  }
  const screens = f.desks.map((d) => d.screen), hz = screens.length ? Math.min(...screens.map((x) => x?.refreshHz ?? 0)) : 0;
  fit("Display setting", Math.abs(hz - MARKS.hz) < 1, "120 Hz", hz ? `the display is set to ${hz.toFixed(0)} Hz, not 120` : "the window was not on a display");
  const measured = f.frames.filter((p) => p.refreshes > 0).map((p) => 1000 / p.refreshMs);
  fit("Display, measured", measured.length > 0 && measured.every((h) => Math.abs(h - MARKS.hz) < 1.5), `${s.refreshHz.toFixed(1)} Hz`,
    measured.length ? `the display ran at ${Math.min(...measured).toFixed(1)} Hz, not 120` : "no refreshes were measured");
  fit("Power", f.mainsPower.length > 0 && f.mainsPower.every(Boolean), "plugged in", "on battery");
  fit("Low Power Mode", f.desks.length > 0 && f.desks.every((d) => !d.lowPower), "off", f.desks.length ? "on" : "not known");
  fit("Heat", f.desks.length > 0 && f.desks.every((d) => d.thermal < 2), "normal", f.desks.length ? "the Mac was slowing itself down" : "not known");
  const covered = f.desks.length ? Math.max(...f.desks.map((d) => d.covered ?? 1)) : 1;
  fit("Window in view", f.visible.length > 0 && f.visible.every(Boolean) && covered <= MARKS.coveredMost, "all the time",
    !f.visible.length || !f.visible.every(Boolean) ? "Chrome said the page was hidden" : covered === 1 && f.desks.some((d) => d.covered === null) ? `the window was not on the screen; ${[...new Set(f.desks.filter((d) => d.covered === null).map((d) => d.front))].join(", ")} was in front` : `${pct(covered, 0)} was covered by ${[...new Set(f.desks.flatMap((d) => d.coveredBy))].join(", ") || "something"}`);
  const problems = [...new Set([...f.frames, ...(f.trace ?? [])].flatMap((p) => p.problems))];
  fit("Frame record", f.frames.length > 0 && !problems.length, f.ruler === "screen" ? `macOS's screen compositor${f.trace ? ", beside Chrome's trace" : "; no tracing"}` : "Chrome's trace only; its times are often wrong, so it can't judge frames",
    problems.join("; ") || "nothing was recorded");
  const watched = f.seconds ? s.seconds / f.seconds : 0;
  fit("Watched", watched >= MARKS.watched, pct(Math.min(1, watched)), `only ${pct(watched)} of the ${f.seconds.toFixed(0)} s run`);
  // Times come from two clocks. If they drifted apart, the edges and reasons are wrong.
  if (f.ruler === "screen" && !f.trace) {
    fit("Clocks", typeof f.clockMoved === "number" && Math.abs(f.clockMoved) < 2, "the page's and the Mac's agree", typeof f.clockMoved === "number" ? `they moved ${f.clockMoved.toFixed(1)} ms apart` : "could not be compared again after the flight");
    // Something besides the picture has to say how many frames there were.
    if (!(f.page && f.page.frames > 0)) fit("The page's own count", false, "", "the page gave none, so nothing backs up the record");
  }
  if (f.explained) {
    const { matched, shown, reasons } = f.explained, by = new Map<Reason, number>();
    fit("Same frames as the page's diary", matched >= shown * 0.99, `${matched} of ${shown}`, `only ${matched} of the ${shown} frames on the screen are in the page's diary`);
    reasons.forEach((r, i) => by.set(r, (by.get(r) ?? 0) + f.frames[0].misses[i].most));
    for (const [r, n] of [...by].sort((a, b) => b[1] - a[1])) add("frames", `Missed: ${r}`, "note", `${n}; ${REASON[r]}`);
  }
  if (f.ruler === "screen" && f.trace) {
    // Both sources count the canvas frames sent. If they disagree, one is not looking at our canvas.
    // Only where the trace was watching: it has gaps, and the screen record has none.
    const parts = f.trace?.filter((p) => p.refreshes > 0) ?? [];
    const b = parts.reduce((n, p) => n + p.submitted, 0), a = parts.reduce((n, p) => n + sentBetween(f.frames, p.from, p.to), 0);
    fit("Two records agree", b > 0 && Math.abs(a - b) <= 5 + b * 0.01, `${a} and ${b} frames sent`, `the picture's counter says ${a} frames were sent, Chrome's trace says ${b}`);
  }
  if (f.page && f.page.frames > 0) {
    const sent = f.frames.reduce((n, p) => n + p.submitted, 0);
    fit("The page's own count", Math.abs(sent - f.page.frames) <= 12 + f.page.frames * 0.02, `${f.page.frames} frames`, `the page says it sent ${f.page.frames} frames; ${sent} were recorded`);
  }

  if (f.ruler === "screen" && f.trace && f.frames.length) {
    const r = compareRulers(f.frames[0], f.trace);
    if (r) add("conditions", "Trace against record", "note", `the trace lost ${r.invented} frames that macOS showed, and showed ${r.overlooked} that macOS lost`);
  }
  if (wanted.includes("frames")) for (const [name, c] of [["Control before", f.control.before], ["Control after", f.control.after]] as const) {
    const { status, detail } = judgeControl(c);
    add("conditions", name, status, detail);
  }
  if (f.slowestAnswer) add("conditions", "Page answered", "note", `within ${(f.slowestAnswer / 1000).toFixed(2)} s at worst`);

  // A picture with things missing is no frame rate worth having, so every flight is held to this.
  add(wanted.includes("frames") ? "frames" : "world", "Everything was drawn", f.leftOut === null ? "missing" : f.leftOut ? "fail" : "pass",
    f.leftOut === null ? "the page doesn't say what its lists leave out" : f.leftOut ? `${f.leftOut} things were left out because a list was full` : "no list was full");

  // Frame rate.
  if (!s.refreshes) add("frames", "120 FPS", "fail", "no new frame ever reached the screen");
  else {
    const long = s.seconds >= MARKS.leastSeconds, m = frameMarks(s, f.ruler, MARKS.leastSeconds);
    const doubt = f.ruler === "trace" ? "; by Chrome's trace, which can't judge" : m.onTime === "missing" && long ? "; the refreshes nobody saw decide it" : "";
    add("frames", "Frames on time", m.onTime,
      `${s.least === s.most ? "" : "at least "}${pct(s.share, 3)} (${range(s.least, s.most)} missed of ${s.refreshes})${doubt}${long ? "" : `; ${s.seconds.toFixed(0)} s is too short to pass, ${MARKS.leastSeconds} s is the least`}`);
    add("frames", "Missed in a row", m.inARow,
      s.longestMost > 1 ? `${range(s.longestLeast, s.longestMost)} at worst; ${range(s.misses.filter((m) => m.row > 1).length, s.misses.filter((m) => m.most > 1).length)} times more than one` : s.longestMost ? "never two" : "none missed");
    const seen = f.ruler === "screen" ? f.frames.flatMap((w) => w.samples ?? []) : [], sum = (k: "repeated" | "skippedNumbers" | "missing") => seen.reduce((n, x) => n + x[k], 0);
    if (seen.length) add("frames", "What macOS sampled", "note", `${sum("repeated")} refreshes with the old picture again, ${sum("missing")} not sampled; ${sum("skippedNumbers")} frames drawn but never sampled`);
    add("frames", "Worst minute", "note", s.worstMinute ? `${pct(s.worstMinute.share, 2)}, ${range(s.worstMinute.missed, s.worstMinute.most)} missed, from ${s.worstMinute.from.toFixed(0)} s` : "the run was shorter than a minute");
  }

  // Memory.
  if (!f.memory) add("memory", "Memory", "missing", "the page has no laps to compare");
  else for (const t of f.memory) add("memory", SERIES_NAME[t.series], t.verdict, t.why);

  // The world, as the page tells it, and as the picture shows it.
  if (f.crashed) add("world", "Crash", "fail", f.crashed);
  if (!f.picture) add("world", "Picture", "missing", "no picture was taken");
  else {
    add("world", "Something is drawn", f.picture.flatness > MARKS.flatness ? "fail" : "pass", `${pct(f.picture.flatness, 0)} of the picture is one colour`);
    add("world", "Picture follows the camera", f.picture.follows === null ? "missing" : f.picture.follows < 0.02 ? "fail" : "pass",
      f.picture.follows === null ? "the page can't go to a pose" : `${pct(f.picture.follows, 0)} of it changed between two places`);
  }
  if (!f.page) add("world", "The page's report", "missing", "window.engine2 gave no results");
  else {
    const p = f.page;
    add("world", "Scenario finished", p.finished ? "pass" : "missing", p.finished ? `${p.scenario}, ${p.seconds.toFixed(0)} s` : "stopped early, so later parts were not flown");
    const count = (name: string, n: number | null | undefined, good: string, wrong: string) =>
      add("world", name, typeof n !== "number" ? "missing" : n ? "fail" : "pass", typeof n !== "number" ? "the page doesn't say" : n ? wrong : good);
    count("Late shaders", p.late.shaders, "none", `${p.late.shaders}`);
    count("Late pages", p.late.pages, "none", `${p.late.pages}`);
    count("Late textures", p.late.textures, "none", `${p.late.textures}`);
    count("Detail rule held", p.detailLoosened, "never loosened", `loosened in ${p.detailLoosened} frames`);
    if (!p.pools.length) add("world", "Pools", "missing", "the page listed none");
    for (const q of p.pools) add("world", `Pool: ${q.name}`, q.peak > q.failAbove ? "fail" : "pass", `${q.peak} at most, limit ${q.failAbove}`);
    // A flight that loads nothing proves nothing about streaming.
    add("world", "Streaming happened", p.streamed.pages > 0 ? "pass" : "missing", `${p.streamed.pages} pages, ${(p.streamed.bytes / 1e6).toFixed(0)} MB`);
    add("world", "Page errors", p.errors.length ? "fail" : "pass", p.errors.slice(0, 3).join("; ") || "none");
    if (/swiftshader|llvmpipe|software|basic render/i.test(p.adapter)) add("world", "Graphics chip", "fail", `drawn in software: ${p.adapter}`);
  }
  if (f.consoleErrors.length) add("world", "Browser console", "fail", `${f.consoleErrors.length}: ${f.consoleErrors[0].slice(0, 160)}`);

  if (!f.holes) add("holes", "Holes", "missing", f.noHoles ? `could not be looked for: ${f.noHoles}` : "not looked for (use --holes)");
  else {
    const h = f.holes, seen = h.framesShown ? h.framesSeen / h.framesShown : 0;
    add("holes", "Holes", h.framesWithHoles ? "fail" : seen >= 0.95 && h.framesSeen > 100 ? "pass" : "missing",
      h.framesWithHoles ? `in ${h.framesWithHoles} of ${h.framesSeen} frames; ${h.worstPixels} pixels at worst; first at ${h.firstAt?.toFixed(1)} s` : `none in ${h.framesSeen} of ${h.framesShown} frames`);
  }

  const kept = checks.filter((c) => c.group === "conditions" || wanted.includes(c.group));
  const any = (st: Status, groups?: Group[]) => kept.some((c) => c.status === st && (!groups || groups.includes(c.group)));
  // A busy Mac can spoil frames and pages arriving, but it can't make holes or leaks.
  const solid = any("fail", ["memory", "holes"]) || kept.some((c) => c.status === "fail" && c.group === "world" && !/^Late/.test(c.name));
  const verdict: Verdict = solid ? "FAIL" : any("unfit") ? "UNFIT" : load.length ? "UNRELIABLE" : any("fail") ? "FAIL" : any("missing") ? "INCOMPLETE" : "PASS";
  return { verdict, checks: kept, frames: s, load };
}

export type Judgement = ReturnType<typeof judge>;
export const EXIT: Record<Verdict, number> = { PASS: 0, FAIL: 1, UNFIT: 2, INCOMPLETE: 3, UNRELIABLE: 4 };
export const MEANING: Record<Verdict, string> = {
  PASS: "every check was made and passed",
  FAIL: "at least one of the plan's marks was missed",
  UNFIT: "the run can't be judged; see Conditions",
  INCOMPLETE: "nothing failed, but some checks were not made",
  UNRELIABLE: "the Mac was too busy to trust the frame rate, good or bad",
};
