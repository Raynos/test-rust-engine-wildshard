// Does the page give back what it took? One Chrome opens a small world first, then a world of many kinds, and
// visits zone after zone, all kinds of them, twice. The second tour may leave no more memory behind than the first,
// the disk stays within its limit with both worlds on it, and the view one started from, sky and all, is the same.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { LIMITS } from "./kinds.ts";
import { openLine } from "./line.ts";
import { compare, decodePng, encodePng, type Picture } from "./picture.ts";
import type { Mark } from "./ride.ts";
import type { Steps } from "./steps.ts";
import { storedIn } from "./stored.ts";
import { type Bytes, emptyChrome, total, usual, WholeMeter } from "./whole.ts";
import { cellsOf, type Kind, worldOf } from "../../zonegen/kinds.ts";

/** Half ground, half sky. */
const HOME = [0, 0, 0, 0, 60, 200, 0, 0.05], STAND = 10;
/** A patch of 1/24 of the picture each way may change by so much more, of 255, than in two pictures of one visit. */
const PATCH = 4, PATCHES = 24;

/** One cell for each kind, the nearest it has, row by row so that the way stays short; `most` of them, spread evenly. */
export function stops(cells: number[], size: number, most: number): [number, number][] {
  const half = (size - 1) / 2, near = new Map<number, [number, number]>(), far = ([x, z]: [number, number]) => Math.hypot(x, z);
  cells.forEach((kind, i) => { const at: [number, number] = [(i % size) - half, Math.floor(i / size) - half], old = near.get(kind); if (!old || far(at) < far(old)) near.set(kind, at); });
  const all = [...near.keys()].sort((a, b) => a - b).map((k) => near.get(k)!), n = Math.min(most, all.length);
  return Array.from({ length: n }, (_, i) => all[Math.floor(i * all.length / n)]).sort((a, b) => a[1] - b[1] || (a[1] & 1 ? b[0] - a[0] : a[0] - b[0]));
}

/** How much the patch that changed most changed: the mean over it, 0 to 255. */
export function worstPatch(a: Picture, b: Picture): number {
  if (a.width !== b.width || a.height !== b.height) throw new Error("two sizes of picture");
  const sum = new Float64Array(PATCHES ** 2), n = new Float64Array(PATCHES ** 2);
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const i = 4 * (y * a.width + x), p = Math.floor(y * PATCHES / a.height) * PATCHES + Math.floor(x * PATCHES / a.width);
    sum[p] += (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2])) / 3;
    n[p]++;
  }
  return Math.max(...sum.map((s, i) => (n[i] ? s / n[i] : 0)));
}

export interface Toured {
  kinds: number; stops: number; /** Why it broke off. */ failed: string; build: string;
  /** The whole browser at home: before any tour and after each. */ home: (Bytes | null)[];
  /** The most on disk, both worlds together. */ disk: number | null;
  /** The worst patch: two pictures of the first visit home, and the first against the one after each tour. */ noise: number | null; changed: number[];
}
export function judgeTours(t: Toured): Mark[] {
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => marks.push({ name, ok, detail }), mb = (b: number) => `${(b / 1e6).toFixed(0)} MB`;
  const [, one, two] = t.home, late = t.failed ? `; it broke off: ${t.failed}` : "";
  add("both tours flown", !t.failed && t.stops > 1, t.failed || `${t.stops} zones, each of another kind, twice`);
  add("memory after the second tour", !t.failed && !!one && !!two && total(two) <= total(one) * (1 + LIMITS.more), one && two ? `${mb(total(one))} after the first, ${mb(total(two))} after the second (at most +${100 * LIMITS.more}%)${late}` : `it wasn't measured${late}`);
  add("disk, with another world opened before", !t.failed && t.disk !== null && t.disk <= LIMITS.disk, t.disk === null ? `it wasn't read${late}` : `${mb(t.disk)} at most (limit ${mb(LIMITS.disk)})${late}`);
  add("the view and the sky at home", !t.failed && t.noise !== null && t.noise <= PATCH && t.changed.length === 2 && t.changed.every((c) => c <= t.noise! + PATCH), t.noise === null || !t.changed.length ? `no pictures to compare${late}` : `the worst patch changed by ${t.changed.map((c) => c.toFixed(1)).join(" and ")} of 255, by ${t.noise.toFixed(1)} in one visit (at most ${PATCH} more)${late}`);
  return marks;
}

export async function flyTours(o: { url: string; folder: string; steps: Steps; width: number; height: number; kinds: number; set: Kind; cells: number; most: number }): Promise<{ toured: Toured; verdict: Mark[] }> {
  const { steps } = o, way = stops(cellsOf(o.kinds, o.cells), o.cells, o.most), t: Toured = { kinds: o.kinds, stops: way.length, failed: "", build: "", home: [], disk: null, noise: null, changed: [] };
  mkdirSync(o.folder, { recursive: true });
  const line = await openLine(o.url, { mbit: null, latency: 0, keep: 600 });
  if (!line) throw new Error("the page has to come from this Mac");
  const chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP] })), meter = new WholeMeter(chrome);
  let had = 0;
  t.build = createHash("sha256").update(new Uint8Array(await (await fetch(new URL("client_bg.wasm", o.url))).arrayBuffer())).digest("hex").slice(0, 12);
  const kept = async () => { t.disk = Math.max(t.disk ?? 0, storedIn(chrome.profile).all - had, await chrome.evaluate<number>("navigator.storage?.estimate().then((e) => e.usage ?? 0) ?? 0", 10_000).catch(() => 0)); };
  const open = async (kinds: number) => {
    const url = new URL(line.url);
    url.searchParams.set("world", worldOf(kinds, o.set));
    steps.say(`opening ${url}`);
    await chrome.goto(url.href);
    for (const from = Date.now(); ;await sleep(200)) {
      const state = await chrome.evaluate<string>("window.engine2?.state?.() ?? ''", 10_000).catch(() => "");
      if (state === "running" || state === "done") return kept();
      if (chrome.crashed || state === "error" || Date.now() - from > LIMITS.ready * 1000) throw new Error(`${kinds} kinds never got ready: ${chrome.crashed || await chrome.evaluate<string>("engine2.results(true).error", 10_000).catch(() => "") || state}`);
    }
  };
  const pose = (p: readonly number[]) => chrome.evaluate(`engine2.pose(${JSON.stringify(p)})`, 120_000);
  const look = async (name: string): Promise<Picture> => {
    await chrome.evaluate("engine2.testMode({ still: true })", 60_000);
    await sleep(1000);
    const p = decodePng(await chrome.screenshot());
    writeFileSync(join(o.folder, `${name}.png`), encodePng(p));
    await chrome.evaluate("engine2.testMode({})", 60_000);
    return p;
  };
  const atHome = async () => { await pose(HOME); await sleep(STAND * 1000); t.home.push(usual(meter.samples, Date.now() - STAND * 500, Infinity)); await kept(); };
  try {
    await chrome.exactSize(o.width, o.height);
    await emptyChrome(meter);
    had = storedIn(chrome.profile).all;
    meter.start();
    await open(9);
    await open(o.kinds);
    await atHome();
    const first = await look("home-0"), again = await look("home-0-again");
    t.noise = worstPatch(first, again);
    for (const tour of [1, 2]) {
      for (const [i, [x, z]] of way.entries()) {
        await pose([0, x, z, 0, 60, 200, 0, -0.2]);
        if (i % 10 === 9) { await kept(); steps.say(`tour ${tour}: ${i + 1} of ${way.length}`); }
      }
      await atHome();
      const now = await look(`home-${tour}`);
      t.changed.push(worstPatch(first, now));
      writeFileSync(join(o.folder, `home-${tour}-difference.png`), encodePng(compare(first, now).image));
    }
    const r = await chrome.evaluate<{ lost: number; error: string }>("(() => { const r = engine2.results(true); return { lost: r.device_losses, error: r.error }; })()", 10_000);
    if (r.lost || r.error) t.failed = r.error || "it lost the card";
  } catch (e) { t.failed = chrome.crashed || (e as Error).message; } finally {
    await meter.stop();
    writeFileSync(join(o.folder, "memory.json"), JSON.stringify(meter.samples));
    await steps.within("closing Chrome", 15, () => chrome.close(), true);
    line.close();
  }
  const verdict = judgeTours(t);
  writeFileSync(join(o.folder, "tours.json"), JSON.stringify({ ...o, steps: undefined, toured: t, verdict }, null, 1));
  return { toured: t, verdict };
}
