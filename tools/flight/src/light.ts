// How bright the picture is from one frame to the next, for changes that should be smooth: the sky
// at a border, the glow of a lamp.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodePng, type Picture } from "./picture.ts";
import type { Page } from "./popfly.ts";
import type { Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";

/** Mean of red, green and blue over a picture, 0 to 255. */
export function brightness({ rgba }: Picture): number {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += rgba[i] + rgba[i + 1] + rgba[i + 2];
  return sum / (rgba.length / 4 * 3);
}

export interface Smooth {
  /** Greatest change in one frame, and when. */ step: number; at: number;
  /** All that it changed between its darkest and brightest. */ range: number;
  /** Seconds between 5% and 95% of the way from the first value to the last; 0 for a jump. */ takes: number;
  /** Changes one way and back again, beyond the way from the first to the last. */ pumped: number;
}
export function smooth(v: number[], perSecond: number): Smooth {
  let step = 0, at = 0, way = 0;
  for (let i = 1; i < v.length; i++) { const d = Math.abs(v[i] - v[i - 1]); way += d; if (d > step) { step = d; at = i / perSecond; } }
  const [a, b] = [v[0], v.at(-1)!], part = v.map((x) => (x - a) / (b - a || 1)), first = part.findIndex((x) => x > 0.05), last = part.findIndex((x) => x >= 0.95);
  return { step, at, range: v.reduce((m, x) => Math.max(m, x), -1e9) - v.reduce((m, x) => Math.min(m, x), 1e9), takes: Math.max(0, last - first) / perSecond, pumped: way - Math.abs(b - a) };
}

export async function flyLight(page: Page, o: { scenario: Scenario; perSecond: number; folder: string; steps: Steps; moving: boolean }) {
  const frames = Math.round(o.scenario.lapSeconds * o.perSecond) + 1, light: number[] = [];
  page.scenario = o.scenario; page.moving = o.moving;
  mkdirSync(o.folder, { recursive: true });
  await o.steps.within("loading the first view", 125, async () => { await page.steps.release(); await page.mode("{}"); await page.settle(0); });
  o.steps.say(`flying ${o.scenario.name}: ${frames} pictures`);
  await page.fly(Array.from({ length: frames }, (_, i) => i / o.perSecond), ({ picture }, i) => {
    light.push(brightness(picture));
    if (i % Math.ceil(frames / 5) === 0 || i === frames - 1) writeFileSync(join(o.folder, `at-${i}.png`), encodePng(picture));
  });
  const r = { url: page.url, build: page.build, scenario: o.scenario.name, perSecond: o.perSecond, moving: o.moving, ...smooth(light, o.perSecond), light };
  writeFileSync(join(o.folder, "light.json"), JSON.stringify(r));
  return r;
}
