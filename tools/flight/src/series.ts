// Several pages in one go, in one window: control, page, control, page, control. Each control
// serves the page before it and the page after it, so a quiet Mac is used only once.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { sleep, type Chrome } from "./chrome.ts";
import { flyControl } from "./control.ts";
import { EXIT, judgeControl, type ControlFacts, type Group, type Judgement } from "./judge.ts";
import { desk, onMainsPower } from "./mac.ts";
import { writeBroken, writeReport, type Meta } from "./report.ts";
import type { Scenario } from "./scenario.ts";
import { fly, openChrome, refuse, Unfit, type RunOptions } from "./run.ts";

export interface Flown { url: string; scenario: string; folder: string; judgement: Judgement | null; error: string | null }
export interface Series { flights: Flown[]; controls: string[] }

export async function flySeries(o: Omit<RunOptions, "url" | "held">, pages: { url: string; scenario: Scenario }[], meta: Omit<Meta, "url" | "scenario">): Promise<Series> {
  const { steps } = o, out: Series = { flights: [], controls: [] };
  if (o.headed && !onMainsPower() && !o.anyway) throw new Unfit("the Mac is on battery: plug it in");
  const chrome: Chrome = await openChrome(o);
  try {
    if (o.headed && !o.anyway) { await chrome.send("Page.bringToFront"); await sleep(500); refuse(await desk(chrome.pid)); }
    const note = (c: ControlFacts) => { const { status, detail } = judgeControl(c); out.controls.push(`${status}: ${detail}`); return status; };
    const broke = (url: string, error: string) => out.flights.push({ url, scenario: "", folder: o.folder, judgement: null, error });
    // A control that breaks off is flown once more. If that fails too, the pages are still flown:
    // they can't pass without it, but their numbers may help to find causes.
    const flown = async (name: string): Promise<ControlFacts | null> => {
      for (const again of [false, true]) try { const c = await flyControl(chrome, steps, again ? `${name}, once more` : name, { record: o.headed && !o.traceOnly, trace: !!o.trace, fill: !!o.fullscreen }); note(c); return c; }
        catch (e) { out.controls.push(`broke off: ${(e as Error).message}`); steps.say(`control ${out.controls.at(-1)}`); }
      return null;
    };
    let control = await flown("before");
    if (control) steps.say(`control: ${out.controls.at(-1)}`);
    // Measured, and too slow: the Mac is not quiet, and nothing flown now would count.
    if (control?.ruler === "screen" && control.frames.refreshes && judgeControl(control).status === "unfit" && !o.anyway) throw new Unfit(`the first control did not pass, so no page was flown (--anyway flies them): ${out.controls.at(-1)}`);
    for (const [i, { url, scenario }] of pages.entries()) {
      const folder = join(o.folder, String(i + 1)), mine = { ...meta, url, scenario: scenario.name }, from = steps.lines.length;
      if (chrome.crashed) { broke(url, "not flown: Chrome crashed"); continue; }
      if (!control && i) control = await flown("again");      // the page before broke off, or its control did
      mkdirSync(folder, { recursive: true });
      steps.say(`page ${i + 1} of ${pages.length}: ${url}, flying ${scenario.name}`);
      try {
        const outcome = await fly({ ...o, url, scenario, folder, held: { chrome, before: control } });
        out.flights.push({ url, scenario: scenario.name, folder, judgement: writeReport(folder, outcome, mine, o.checks as Group[] | undefined), error: null });
        control = outcome.facts.control.after;
        if (control) note(control);
      } catch (e) {
        const error = (e as Error).message;
        writeBroken(folder, mine, e as Error, steps.lines.slice(from));
        out.flights.push({ url, scenario: scenario.name, folder, judgement: null, error });
        steps.say(`page ${i + 1} broke off: ${error}`);
        control = null;
      }
    }
  } finally { await steps.within("closing Chrome", 15, () => chrome.close(), true); }
  return out;
}

/** A page of a series may name its own path: http://...?world=81#road. The page never sees that part. */
export function ownPath(address: string): { url: string; path: string | null } {
  const i = address.indexOf("#");
  return i < 0 ? { url: address, path: null } : { url: address.slice(0, i), path: address.slice(i + 1) };
}

/** The worst of them; only when every page passed does the series pass. */
export const seriesExit = (s: Series) => Math.max(...s.flights.map((f) => (f.judgement ? EXIT[f.judgement.verdict] : 5)));
