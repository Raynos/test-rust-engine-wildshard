// The control: our own almost empty page, flown in the same window with the same rulers.
// It is judged by macOS's record alone, like the flight, and its misses are never taken off
// the flight's. If even that can't hold 120 FPS, the Mac or the ruler is at fault, and the engine's page
// can't be judged.
import { join } from "node:path";
import { sleep, type Chrome } from "./chrome.ts";
import { joinClocks } from "./clock.ts";
import { analyseFrames } from "./frames.ts";
import { analyseGlass, Glass } from "./glass.ts";
import type { ControlFacts } from "./judge.ts";
import { loadScenario } from "./scenario.ts";
import { serve } from "./serve.ts";
import type { Steps } from "./steps.ts";
import { Tracer } from "./tracer.ts";

export const CONTROL_SECONDS = 20;

/** The plan's drawing size and more: the 16-inch screen's own. The page draws this many pixels
 *  however big its window is, so the graphics card always has the full work. */
export const DRAW = { width: 3456, height: 2234 };
/** An address with that size asked for, unless it names one. */
export function atFullSize(url: string): string {
  const u = new URL(url);
  if (!u.searchParams.has("w") && !u.searchParams.has("h")) { u.searchParams.set("w", String(DRAW.width)); u.searchParams.set("h", String(DRAW.height)); }
  return u.href;
}

/** An address whose page keeps the numbers of 131,072 frames and not of 16,384. */
export function withLongLog(url: string): string {
  const u = new URL(url);
  if (!u.searchParams.has("bench")) u.searchParams.set("bench", "1");
  return u.href;
}

export async function flyControl(chrome: Chrome, steps: Steps, name: string, how: { record: boolean; trace: boolean; fill: boolean }): Promise<ControlFacts> {
  const site = await serve(join(import.meta.dirname, "..", "testpage"));
  const tracer = new Tracer(chrome);
  let glass = null as Glass | null;
  try {
    return await steps.within(`flying an almost empty page as a control, ${name}`, 200, async () => {
      await chrome.goto(how.fill ? atFullSize(site.url) : site.url);
      await sleep(2000);         // the page before this one gives back its memory
      await chrome.evaluate("engine2.ready");
      await chrome.evaluate("engine2.testMode({ counter: true })");
      let ruler: "screen" | "trace" = "trace";
      if (how.record) try { glass = await Glass.start(chrome); ruler = "screen"; if (glass.retried) steps.say(`the screen record started at the second try: ${glass.retried}`); } catch (e) { steps.say(`no screen record for the control: ${(e as Error).message}`); }
      await sleep(1000);
      const clock = await joinClocks(chrome), traced = how.trace || !glass;
      if (traced) await tracer.start();
      await sleep(1000);
      const from = clock.offset + await chrome.evaluate<number>(`(() => { const t = performance.now(); void engine2.play(${JSON.stringify(loadScenario("diagonal"))}); return t; })()`);
      await sleep(CONTROL_SECONDS * 1000 + 100);
      const cut = { from, to: from + CONTROL_SECONDS * 1000 };
      const trace = traced ? analyseFrames((await tracer.stop()).events, cut) : null;
      const seen = glass ? await glass.stop() : null;
      return { ruler, retried: glass?.retried ?? null, frames: seen ? analyseGlass(seen.seen, clock.refreshMs, cut, seen.other) : trace!, trace: seen ? trace : null };
    });
  } finally { glass?.kill(); tracer.dispose(); site.close(); }
}
