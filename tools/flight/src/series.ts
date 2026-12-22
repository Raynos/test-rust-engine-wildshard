// Several pages in one go, in one window: control, page, control, page, control. Each control
// serves the page before it and the page after it, so a quiet Mac is used only once.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { sleep, type Chrome } from "./chrome.ts";
import { flyControl } from "./control.ts";
import { EXIT, judgeControl, type ControlFacts, type Group, type Judgement } from "./judge.ts";
import { desk, onMainsPower } from "./mac.ts";
import { writeBroken, writeReport, type Meta } from "./report.ts";
import { fly, openChrome, refuse, Unfit, type RunOptions } from "./run.ts";

export interface Flown { url: string; folder: string; judgement: Judgement | null; error: string | null }
export interface Series { flights: Flown[]; controls: string[] }

export async function flySeries(o: Omit<RunOptions, "url" | "held">, urls: string[], meta: Omit<Meta, "url">): Promise<Series> {
  const { steps } = o, out: Series = { flights: [], controls: [] };
  if (o.headed && !onMainsPower() && !o.anyway) throw new Unfit("the Mac is on battery: plug it in");
  const chrome: Chrome = await openChrome(o);
  try {
    if (o.headed && !o.anyway) { await chrome.send("Page.bringToFront"); await sleep(500); refuse(await desk(chrome.pid)); }
    const note = (c: ControlFacts) => { const { status, detail } = judgeControl(c); out.controls.push(`${status}: ${detail}`); return status; };
    const broke = (url: string, error: string) => out.flights.push({ url, folder: o.folder, judgement: null, error });
    let control: ControlFacts | null = await flyControl(chrome, steps, "before", { record: o.headed && !o.traceOnly, trace: !!o.trace });
    // Only the first control can stop the series: later ones cost the pages their verdict, but
    // what was measured may still help to find causes.
    const first = note(control);
    if ((first === "unfit" || (o.headed && first !== "pass")) && !o.anyway) throw new Unfit(`the first control did not pass, so no page was flown (--anyway flies them): ${out.controls[0]}`);
    steps.say(`control: ${out.controls[0]}`);
    for (const [i, url] of urls.entries()) {
      const folder = join(o.folder, String(i + 1)), mine = { ...meta, url }, from = steps.lines.length;
      if (chrome.crashed) { broke(url, "not flown: Chrome crashed"); continue; }
      if (!control) {
        // The page before broke off, or its control did. What was flown stands; try once more.
        try { control = await flyControl(chrome, steps, "again", { record: o.headed && !o.traceOnly, trace: !!o.trace }); note(control); }
        catch (e) { broke(url, `not flown, no control before it: ${(e as Error).message}`); continue; }
      }
      mkdirSync(folder, { recursive: true });
      steps.say(`page ${i + 1} of ${urls.length}: ${url}`);
      try {
        const outcome = await fly({ ...o, url, folder, held: { chrome, before: control } });
        out.flights.push({ url, folder, judgement: writeReport(folder, outcome, mine, o.checks as Group[] | undefined), error: null });
        control = outcome.facts.control.after;
        if (control) note(control);
      } catch (e) {
        const error = (e as Error).message;
        writeBroken(folder, mine, e as Error, steps.lines.slice(from));
        out.flights.push({ url, folder, judgement: null, error });
        steps.say(`page ${i + 1} broke off: ${error}`);
        control = null;
      }
    }
  } finally { await steps.within("closing Chrome", 15, () => chrome.close(), true); }
  return out;
}

/** The worst of them; only when every page passed does the series pass. */
export const seriesExit = (s: Series) => Math.max(...s.flights.map((f) => (f.judgement ? EXIT[f.judgement.verdict] : 5)));
