// Joins the page's clock to the Mac's. macOS's record and Chrome's trace share one clock;
// performance.now() has its own start. A trace of half a second, before the flight, holds one
// mark on both. After that no trace needs to run.
import { sleep, type Chrome } from "./chrome.ts";
import { displayRefresh, markTime } from "./frames.ts";
import { Tracer } from "./tracer.ts";

export interface Clock {
  /** Add this to performance.now() to get the Mac's clock, in ms. */
  offset: number;
  /** The display's real refresh, as macOS tells Chrome. NaN when nothing was being drawn. */
  refreshMs: number;
}

export async function joinClocks(chrome: Chrome): Promise<Clock> {
  const tracer = new Tracer(chrome);
  try {
    await tracer.start();
    await sleep(100);
    const page = await chrome.evaluate<number>("performance.mark('flight:clock').startTime");
    await sleep(500);
    const { events } = await tracer.stop(), mac = markTime(events, "flight:clock");
    if (mac === null) throw new Error("Chrome's trace has no mark to join the clocks with");
    return { offset: mac - page, refreshMs: displayRefresh(events) };
  } finally { tracer.dispose(); }
}
