// Flies one path several times and compares the same picture of each flight: with the skipping of
// hidden things and without. What one flight lacks and the other has is a mistake of the skipping.
import { closeSync, mkdirSync, openSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { encodePng, type Picture } from "./picture.ts";
import { closeUp, counted, type Counted, type Fault, type Page } from "./popfly.ts";
import type { Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";

/** A pixel counts from here on, in its worst colour: rounding alone never gets there. */
const LEAST = 12;
export interface Off { frame: number; t: number; pixels: number; most: number; box: [number, number, number, number] }

/** What differs between two pictures of the same pose, or null. With a third, only where that one is as the
 *  first and differs from the second too. */
export function off(a: Picture, b: Picture, again?: Picture): Omit<Off, "frame" | "t"> | null {
  const apart = (p: Picture, q: Picture, i: number) => Math.max(Math.abs(p.rgba[i] - q.rgba[i]), Math.abs(p.rgba[i + 1] - q.rgba[i + 1]), Math.abs(p.rgba[i + 2] - q.rgba[i + 2]));
  let pixels = 0, most = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0, p = 0; i < a.rgba.length; i += 4, p++) {
    let d = apart(a, b, i);
    if (d < LEAST) continue;
    if (again) { if (apart(a, again, i) >= LEAST) continue; d = Math.min(d, apart(again, b, i)); if (d < LEAST) continue; }
    const x = p % a.width, y = (p - x) / a.width;
    pixels++; most = Math.max(most, d);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  return pixels ? { pixels, most, box: [x0, y0, x1, y1] } : null;
}

export interface TwinReport {
  url: string; build: string; scenario: string; frames: number; perSecond: number; size: string; load: [number, number];
  /** Pictures in which hiding off differs from both flights that had it on, and those where these two differ. */
  differs: Off[]; control: Off[];
  /** Clusters and copies left out, per picture on average, with hiding on and off. */
  left: { on: number; off: number };
  /** Room in the engine's lists with hiding on and off. With too little when off, the comparison says nothing. */
  room: { on: Counted; off: Counted };
  /** The engine's counts of the last picture of each flight: too much for its lists shows here. */
  counts: Record<string, unknown>[];
}

export async function flyTwins(page: Page, o: { scenario: Scenario; perSecond: number; folder: string; steps: Steps; faults?: Fault[]; /** testMode's switches for every flight, as "within: 1". */ base?: string }): Promise<TwinReport> {
  const { steps, scenario: s } = o, frames = Math.round(s.lapSeconds * o.perSecond) + 1, load0 = loadavg()[0], times = Array.from({ length: frames }, (_, i) => i / o.perSecond);
  mkdirSync(o.folder, { recursive: true });
  const [width, height] = page.size.split("x").map(Number), bytes = width * height * 4, file = (n: number) => join(o.folder, `flight-${n}.raw`);
  page.scenario = s;
  // The first flight only loads, so that the others find the same things in memory.
  const own = `{ ${o.base ?? ""} }`, modes = [own, own, `{ showHidden: true, ${o.base ?? ""} }`, own], left = [0, 0, 0, 0], counts: Record<string, unknown>[] = [], rooms: Counted[] = [];
  try {
    for (const [n, mode] of modes.entries()) {
      await steps.within(`flight ${n + 1} of ${modes.length}: loading the first view`, 125, async () => {
        await page.steps.release();
        await page.steps.delivery(null);
        await page.mode(mode);
        await page.settle(0);
        // Files are there at once, but always in the same picture.
        await page.steps.delivery({ wire: 1e12, unpack: 1e12 });
      });
      steps.say(`flight ${n + 1} of ${modes.length} with testMode ${mode}: ${frames} pictures`);
      const to = n ? openSync(file(n), "w") : null, streams: Record<string, unknown>[] = [], faults = n % 2 ? [...(o.faults ?? [])] : [];
      await page.fly(times, async ({ picture }) => {
        if (picture.rgba.length !== bytes) throw new Error(`the picture is ${picture.width} x ${picture.height}, not ${page.size}`);
        if (to !== null) writeSync(to, picture.rgba);
        streams.push(await page.stream());
        left[n] += await page.chrome.evaluate<number>(`(() => { let n = 0; const look = (o) => { for (const [k, v] of Object.entries(o ?? {})) if (typeof v === "object") look(v); else if (k === "clusters_hidden" || k === "copies_hidden") n += v; }; look(engine2.results(true)); return n; })()`) / frames;
      }, async (i) => { while (faults.length && faults[0].at <= times[i]) await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call(faults.shift()!.mode)}`)); });
      if (n) { counts.push(streams.at(-1)!); rooms.push(counted(streams)); }
      if (to !== null) closeSync(to);
    }
    const open = [1, 2, 3].map((n) => openSync(file(n), "r")), differs: Off[] = [], control: Off[] = [];
    const read = (k: number, i: number): Picture => { const rgba = new Uint8Array(bytes); readSync(open[k], rgba, 0, bytes, i * bytes); return { width, height, rgba }; };
    for (let i = 0; i < frames; i++) {
      const a = read(0, i), again = read(2, i), d = off(a, read(1, i), again), c = off(a, again);
      if (d) differs.push({ frame: i, t: times[i], ...d });
      if (c) control.push({ frame: i, t: times[i], ...c });
    }
    const report: TwinReport = { url: page.url, build: page.build, scenario: s.name, frames, perSecond: o.perSecond, size: page.size, load: [load0, loadavg()[0]], differs, control, left: { on: left[1], off: left[2] }, room: { on: rooms[0], off: rooms[1] }, counts };
    const worst = [...differs].sort((a, b) => b.pixels * b.most - a.pixels * a.most).slice(0, 6), lines = [`# Hiding on and off: ${s.name}`, "", `\`${page.url}\`, build ${page.build}`, "", told(report), ""];
    for (const [k, d] of worst.entries()) {
      const a = read(0, d.frame), b = read(1, d.frame), name = `differs-${k + 1}`;
      writeFileSync(join(o.folder, `${name}.png`), encodePng(closeUp(a, b, d.box)));
      writeFileSync(join(o.folder, `${name}-whole.png`), encodePng(b));
      lines.push(`## Picture ${d.frame}, ${d.t.toFixed(3)} s`, "", `${d.pixels} pixels in ${d.box.join(",")}, at most ${d.most} of 255. With hiding, without, and the difference:`, "", `![](${name}.png)`, "");
    }
    writeFileSync(join(o.folder, "middle.png"), encodePng(read(0, frames >> 1)));
    open.forEach((f) => closeSync(f));
    writeFileSync(join(o.folder, "twin.md"), lines.join("\n"));
    writeFileSync(join(o.folder, "twin.json"), JSON.stringify(report));
    return report;
  } finally { for (const n of [1, 2, 3]) rmSync(file(n), { force: true }); }
}

export function told(r: TwinReport): string {
  const sum = (l: Off[]) => l.length ? `${l.length} of ${r.frames} pictures differ, the worst by ${Math.max(...l.map((d) => d.pixels))} pixels (up to ${Math.max(...l.map((d) => d.most))} of 255; first in picture ${l.slice(0, 8).map((d) => d.frame).join(", ")})` : `all ${r.frames} pictures are the same`;
  return `Without hiding, against two flights with it: ${sum(r.differs)}. Control, those two against each other: ${sum(r.control)}. Left out for each picture on average: ${r.left.on.toFixed(0)} with hiding, ${r.left.off.toFixed(0)} without.${r.room.on.full ? ` FAILED: with hiding, lists were full in ${r.room.on.full} pictures.` : ""}${r.room.off.full ? ` NOT COMPARABLE: without hiding, lists were full in ${r.room.off.full} pictures, up to ${r.room.off.leftOut} things left out.` : ""}`;
}
