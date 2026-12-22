// Reads a Chrome trace and says, for every refresh of the display, whether a NEW frame
// of the worker's canvas was on it.
//
// How a canvas frame travels, and the events used (Chrome 159, macOS):
//   1. The worker submits. In the GPU process: Graphics.Pipeline with
//      STEP_RECEIVE_COMPOSITOR_FRAME, the canvas's frame sink.
//   2. The display compositor mixes the newest frame of every surface:
//      STEP_SURFACE_AGGREGATION.
//   3. That mix is swapped: "Graphics.Pipeline.DrawAndSwap" begins. It ends at the time
//      the mix is shown, and Display::FrameDisplayed is logged with that same time.
//
// What does NOT work for a worker's canvas: DroppedFrame and DrawFrame (they follow the
// page's own compositor and are never logged for it), and counting FrameDisplayed alone
// (text over the canvas makes one too, and two can carry the same time).

export const TRACE_CATEGORIES = ["benchmark", "input.scrolling", "blink.user_timing"];

export interface TraceEvent { name: string; cat: string; ph: string; ts: number; pid: number; tid: number; id2?: { local?: string }; args: any }

export interface Miss {
  /** Trace clock, ms: when the first missed refresh should have shown a new frame. */
  at: number;
  /** Refreshes in a row that showed an old frame: at least, and at most. They differ where
   *  macOS's record has no sample for a refresh. */
  missed: number; most: number;
  /** Longest unbroken row of them: at least. At most it is `most`. */
  row: number;
}

export interface FrameWindow {
  from: number; to: number;      // trace clock, ms: first and last new canvas frame shown
  refreshMs: number;             // the display's real refresh, measured
  /** Refreshes from `from` to `to`, and how many showed a new canvas frame. */
  refreshes: number; onTime: number;
  /** Refreshes that may or may not have shown one: counted in neither. */
  unsure: number;
  /** From macOS's record: what each refresh was seen to do. */
  samples?: { repeated: number; skippedNumbers: number; missing: number; statuses: Record<string, number> };
  misses: Miss[];
  /** ms from a frame's arrival at the compositor to the glass: middle and worst. */
  latency: { p50: number; p99: number; max: number };
  submitted: number;             // canvas frames received by the compositor
  problems: string[];            // reasons this window can't be trusted
  /** From macOS's record: the number painted in the first frame shown. */
  firstNumber?: number;
  /** Every new canvas frame: its place in order of arrival, and when it was shown (ms). */
  shown: { frame: number; at: number }[];
}

const step = (e: TraceEvent) => e.args?.chrome_graphics_pipeline?.step as string | undefined;
export const quantile = (sorted: number[], q: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : NaN;

const USED = new Set(["Display::FrameDisplayed", "ExternalBeginFrameSource::OnBeginFrame", "Graphics.Pipeline.DrawAndSwap", "DroppedFrame"]);
/** Most of a trace is of no use to us, and a long one would not fit in memory. */
export const isUsed = (e: TraceEvent) => USED.has(e.name) || e.name.startsWith("flight:") || step(e) === "STEP_RECEIVE_COMPOSITOR_FRAME" || step(e) === "STEP_SURFACE_AGGREGATION";

const refreshTimesOf = (events: TraceEvent[]) => events.filter((e) => e.name === "ExternalBeginFrameSource::OnBeginFrame")
  .map((e) => e.args.begin_frame_args.frame_time_us as number).sort((a, b) => a - b).filter((t, i, all) => i === 0 || t > all[i - 1]);
const middleGap = (times: number[]) => quantile(times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b), 0.5);
/** The display's refresh in ms, as macOS tells Chrome. */
export const displayRefresh = (events: TraceEvent[]): number => middleGap(refreshTimesOf(events)) / 1000;

/** `cut` limits the answer to a part of the trace, in trace-clock ms. */
export function analyseFrames(events: TraceEvent[], cut: { from?: number; to?: number } = {}): FrameWindow {
  const problems: string[] = [];
  const nothing = (why: string): FrameWindow => ({
    from: 0, to: 0, refreshMs: NaN, refreshes: 0, onTime: 0, unsure: 0, misses: [],
    latency: { p50: NaN, p99: NaN, max: NaN }, submitted: 0, problems: [...problems, why], shown: [],
  });
  const displayed = events.filter((e) => e.name === "Display::FrameDisplayed");
  if (!displayed.length) return nothing("the trace has no frame shown on a display");
  const gpu = displayed[0].pid;
  if (displayed.some((e) => e.pid !== gpu)) return nothing("frames came from two GPU processes: it crashed or restarted");
  const viz = events.filter((e) => e.pid === gpu).sort((a, b) => a.ts - b.ts);

  // The display's ruler: the time of every refresh, as macOS tells Chrome.
  const refreshTimes = refreshTimesOf(viz), refresh = middleGap(refreshTimes);
  if (!(refresh > 1000)) return nothing("the trace has no display refresh times");

  // Whose frames? Chrome numbers the sinks of pages and windows from 1; a renderer
  // numbers the ones it makes itself, for canvases drawn by a worker, from 2^31.
  const sinks = new Map<string, number[]>();
  for (const e of viz) if (step(e) === "STEP_RECEIVE_COMPOSITOR_FRAME") {
    const { frame_sink_client_id: client, frame_sink_id: sink } = e.args.chrome_graphics_pipeline.frame_sink_id;
    if (sink < 2 ** 31) continue;
    const key = `${client}:${sink}`;
    if (!sinks.has(key)) sinks.set(key, []);
    sinks.get(key)!.push(e.ts);
  }
  if (!sinks.size) return nothing("no canvas drawn by a worker put any frame on the screen");
  if (sinks.size > 1) return nothing(`${sinks.size} canvases were drawn by workers; the trace can't tell which is the engine's`);
  /** When each canvas frame reached the compositor. A frame is known by its place here. */
  const arrived = [...sinks.values()][0];

  // Each mix uses the newest canvas frame there is; both happen on one thread, so their
  // order in the trace is the truth. (Chrome writes frame ids as rounded doubles, so
  // many frames share an id and the ids are useless.) Then join each mix to the time it
  // was shown: swaps have reused ids, so the n-th start of an id is the n-th end.
  const shownTimes = new Set(displayed.map((e) => e.ts));
  const starts = new Map<string, { ts: number; frame: number }[]>(), ends = new Map<string, number[]>();
  let newest = -1, mix = -1;
  for (const e of viz) {
    if (newest + 1 < arrived.length && step(e) === "STEP_RECEIVE_COMPOSITOR_FRAME" && e.args.chrome_graphics_pipeline.frame_sink_id.frame_sink_id >= 2 ** 31) newest++;
    else if (step(e) === "STEP_SURFACE_AGGREGATION") mix = newest;
    else if (e.name === "Graphics.Pipeline.DrawAndSwap") {
      const id = e.id2?.local ?? "";
      if (e.ph === "b") {
        if (!starts.has(id)) starts.set(id, []);
        starts.get(id)!.push({ ts: e.ts, frame: mix });
      } else if (e.ph === "e" && starts.has(id)) {
        if (!ends.has(id)) ends.set(id, []);
        ends.get(id)!.push(e.ts);
      }
    }
  }
  const shows: { ts: number; frame: number }[] = [];
  let unshown = 0;
  for (const [id, list] of starts) list.forEach((s, i) => {
    const end = ends.get(id)?.[i];
    if (end === undefined) return;                       // still under way when the trace ended
    if (!shownTimes.has(end)) { unshown++; return; }     // the swap failed
    if (s.frame >= 0) shows.push({ ts: end, frame: s.frame });
  });
  if (unshown) problems.push(`${unshown} swaps ended without being shown`);
  shows.sort((a, b) => a.ts - b.ts);

  // Two mixes shown at one refresh: only the last one was seen.
  const seen: typeof shows = [];
  for (const s of shows) {
    if (seen.length && s.ts - seen.at(-1)!.ts < refresh * 0.4) seen[seen.length - 1] = { ts: seen.at(-1)!.ts, frame: s.frame };
    else seen.push(s);
  }
  const from = (cut.from ?? -Infinity) * 1000, to = (cut.to ?? Infinity) * 1000;
  const fresh = seen.filter((s, i) => (i === 0 || s.frame !== seen[i - 1].frame) && s.ts >= from && s.ts <= to);
  if (fresh.length < 10) return nothing("fewer than ten canvas frames were shown");

  const first = fresh[0].ts, last = fresh.at(-1)!.ts;
  // The edges count too: a canvas that freezes for good must not end the clock.
  const edge = (gap: number, where: string) => { if (gap > refresh * 6) problems.push(`no new canvas frame for ${(gap / 1000).toFixed(0)} ms at the ${where} of the trace`); };
  if (cut.from !== undefined) edge(first - from, "start");
  edge(Math.min(to, refreshTimes.at(-1)!) - last, "end");
  if (cut.to !== undefined && refreshTimes.at(-1)! < to - refresh * 12) problems.push(`the trace stops ${((to - refreshTimes.at(-1)!) / 1000).toFixed(0)} ms early`);

  const misses: Miss[] = [];
  let missed = 0;
  for (let i = 1; i < fresh.length; i++) {
    const n = Math.round((fresh[i].ts - fresh[i - 1].ts) / refresh) - 1;
    if (n < 1) continue;
    missed += n;
    misses.push({ at: (fresh[i - 1].ts + refresh) / 1000, missed: n, most: n, row: n });
  }
  // Counted a second way, by the clock: both must agree.
  const refreshes = fresh.length - 1 + missed, byClock = (last - first) / refresh;
  if (Math.abs(refreshes - byClock) > 2 + byClock * 0.002) problems.push(`counted ${refreshes} refreshes, but the clock says ${byClock.toFixed(0)}`);

  const late = fresh.map((s) => (s.ts - arrived[s.frame]) / 1000).sort((a, b) => a - b);
  return {
    from: first / 1000, to: last / 1000, refreshMs: refresh / 1000, refreshes, onTime: fresh.length - 1, unsure: 0, misses,
    latency: { p50: quantile(late, 0.5), p99: quantile(late, 0.99), max: late.at(-1)! },
    submitted: arrived.filter((t) => t >= from && t <= to).length, problems,
    shown: fresh.map((s) => ({ frame: s.frame, at: s.ts / 1000 })),
  };
}

/** When a performance.mark was made, on the trace's clock, in ms. */
export function markTime(events: TraceEvent[], mark = "flight:start"): number | null {
  const e = events.findLast((x) => x.name === mark && x.args?.data?.startTime !== undefined);
  return e ? (e.args.data.callTime ?? e.ts) / 1000 : null;
}
