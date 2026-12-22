// Records Chrome's trace. Chrome only hands a trace over after it stops, so a long run
// is cut into windows. The blind spot between two windows lasts seconds on a busy Mac (8 s
// was seen after a 2 minute window), so windows are long, and the gap counts as not watched.
import type { Chrome } from "./chrome.ts";
import { isUsed, TRACE_CATEGORIES, type TraceEvent } from "./frames.ts";

export class Tracer {
  #chrome: Chrome;
  #events: TraceEvent[] = [];
  #off: () => void;
  constructor(chrome: Chrome) {
    this.#chrome = chrome;
    this.#off = chrome.cdp.on("Tracing.dataCollected", (p) => { for (const e of p.value) if (isUsed(e)) this.#events.push(e); });
  }
  async start() {
    this.#events = [];
    await this.#chrome.cdp.send("Tracing.start", {
      transferMode: "ReportEvents",
      traceConfig: { recordMode: "recordUntilFull", traceBufferSizeInKb: 1_000_000, includedCategories: TRACE_CATEGORIES, excludedCategories: ["*"] },
    });
  }
  async stop(): Promise<{ events: TraceEvent[]; lost: boolean }> {
    const done = this.#chrome.cdp.once("Tracing.tracingComplete", 300_000);
    done.catch(() => {});
    await this.#chrome.cdp.send("Tracing.end");
    const { dataLossOccurred } = await done;
    const events = this.#events;
    this.#events = [];
    return { events, lost: !!dataLossOccurred };
  }
  dispose() { this.#off(); }
}

/** The system's number for the page's process. Chrome runs several renderers and doesn't
 *  say which is which, but a mark in the trace carries it. */
export async function pagePid(chrome: Chrome): Promise<number> {
  const tracer = new Tracer(chrome);
  try {
    await tracer.start();
    await chrome.evaluate("performance.mark('flight:pid'); performance.clearMarks('flight:pid')");
    const { events } = await tracer.stop();
    const pid = events.find((e) => e.name === "flight:pid")?.pid;
    if (!pid) throw new Error("the page's process was not found");
    return pid;
  } finally { tracer.dispose(); }
}
