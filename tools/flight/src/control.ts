// The control: our own almost empty page, flown in the same window with the same rulers.
// If even that can't hold 120 FPS, the Mac or the ruler is at fault, and the engine's page
// can't be judged.
import { join } from "node:path";
import { sleep, type Chrome } from "./chrome.ts";
import { analyseFrames, markTime } from "./frames.ts";
import { analyseGlass, Glass } from "./glass.ts";
import type { ControlFacts } from "./judge.ts";
import { loadScenario } from "./scenario.ts";
import { serve } from "./serve.ts";
import type { Steps } from "./steps.ts";
import { Tracer } from "./tracer.ts";

export const CONTROL_SECONDS = 20;

export async function flyControl(chrome: Chrome, steps: Steps, name: string, record: boolean): Promise<ControlFacts> {
  const site = await serve(join(import.meta.dirname, "..", "testpage"));
  const tracer = new Tracer(chrome);
  let glass = null as Glass | null;
  try {
    return await steps.within(`flying an almost empty page as a control, ${name}`, 200, async () => {
      await chrome.goto(site.url);
      await chrome.evaluate("engine2.ready");
      await chrome.evaluate("engine2.testMode({ counter: true })");
      let ruler: "screen" | "trace" = "trace";
      if (record) try { glass = await Glass.start(chrome); ruler = "screen"; } catch (e) { steps.say(`no screen record for the control: ${(e as Error).message}`); }
      await sleep(1000);
      await tracer.start();
      await sleep(400);
      await chrome.evaluate(`performance.mark("flight:start"); void engine2.play(${JSON.stringify(loadScenario("diagonal"))})`);
      await sleep(CONTROL_SECONDS * 1000 + 100);
      const { events } = await tracer.stop();
      const seen = glass ? await glass.stop() : null;
      const from = markTime(events);
      if (from === null) throw new Error("the control could not be timed");
      const cut = { from, to: from + CONTROL_SECONDS * 1000 }, trace = analyseFrames(events, cut);
      return { ruler, frames: seen ? analyseGlass(seen, trace.refreshMs, cut) : trace, trace: seen ? trace : null };
    });
  } finally { glass?.kill(); tracer.dispose(); site.close(); }
}
