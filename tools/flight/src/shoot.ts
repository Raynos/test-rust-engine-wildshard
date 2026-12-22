// Pictures at given moments of a scenario, once everything there has loaded.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Chrome } from "./chrome.ts";
import { decodePng, findHoles } from "./picture.ts";
import type { Pose, Scenario } from "./scenario.ts";

export interface Shot { at: number; file: string; holes: number; box: number[] | null }

export function poseAt(s: Scenario, t: number): Pose {
  return s.poses.reduce((best, p) => (Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best));
}

/** Runs without a window: a picture needs no display, and the colours are plain sRGB. */
export async function shoot(o: { url: string; scenario: Scenario; times: number[]; holes: boolean; folder: string; size: string }): Promise<Shot[]> {
  const [width, height] = o.size.split("x").map(Number);
  const chrome = await Chrome.start({ headed: false, width, height, flags: ["--force-color-profile=srgb"] });
  try {
    await chrome.goto(o.url);
    if (!await chrome.waitFor("!!window.engine2", 10_000)) throw new Error("the page has no window.engine2");
    await chrome.evaluate("engine2.ready", 90_000);
    if (o.holes) await chrome.evaluate("engine2.testMode({ holes: true })", 15_000);
    mkdirSync(o.folder, { recursive: true });
    const shots: Shot[] = [];
    for (const t of o.times) {
      await chrome.evaluate(`engine2.pose(${JSON.stringify(poseAt(o.scenario, t))})`, 60_000);
      const png = await chrome.screenshot(), file = join(o.folder, `${o.scenario.name}-${t}s${o.holes ? "-holes" : ""}.png`);
      writeFileSync(file, png);
      const h = o.holes ? findHoles(decodePng(png)) : { pixels: 0, box: null };
      shots.push({ at: t, file, holes: h.pixels, box: h.box });
    }
    return shots;
  } finally { await chrome.close(); }
}
