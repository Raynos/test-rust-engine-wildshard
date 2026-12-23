// Flies a path in fixed steps and lists the pops in it, then flies the worst ones again to find
// out what caused them.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome } from "./chrome.ts";
import { encodePng, type Picture } from "./picture.ts";
import { Comparers, Finder, PATCH, ready, type Ready, type Look, type Pop } from "./pops.ts";
import { BEFORE } from "./hidden.ts";
import { CELL, type Pose, type Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import { Stepper, type Delivery, type Piece } from "./stepper.ts";

/** Something done on purpose at a moment of the flight, to prove that the finder sees it. */
export interface Fault { at: number; mode: string }
export interface PopOptions {
  scenario: Scenario; perSecond: number; folder: string; steps: Steps;
  /** Let wind, water and light move. Otherwise they stand still, and only detail can change. */ moving?: boolean;
  /** Let files in only as fast as this. Without it they are there at once. */
  delivery?: Delivery | null;
  seconds?: number | null; from?: number | null; worst: number; faults?: Fault[];
  /** Look at what changes along the edge of the picture, and at nothing else. */ edges?: boolean;
}
type Stream = Record<string, unknown>;
/** `came` lists what a delivery brought for this frame; `coming` is what was still on its way, in bytes. */
interface Frame { t: number; noise: number; stream: Stream; came: Piece[]; coming: number }
export interface Cause {
  /** It came back only when the files came slowly again: from 3 s before, by the same delivery. */
  late: boolean;
  /** Share of the change left when flown again from 0.4 s before, with everything loaded first. */
  again: number;
  /** Share of it left in the worst quarter step: near 1 is a jump, near 0.25 a quick slide. */
  sharp: number;
  /** ... and with one layer of the picture left out each time. */
  without: Record<string, number>;
  /** Whether it is a pop at 120 and more pictures a second too: a jump, or something that came late. */
  real: boolean;
  words: string;
}
export interface Found extends Pop { /** Pieces that came in during the half second before. */ came: Piece[]; t: number; pose: Pose; picture: string; before: Stream; after: Stream; cause?: Cause }
export interface PopReport {
  delivery: Delivery | null; url: string; build: string; scenario: string; perSecond: number; size: string; seconds: number; frames: number;
  /** Mean over all frames of what movement didn't explain, 0 to 255. */
  noise: number;
  /** By kind; `pops` counts changes that stay. */
  pops: number; flashes: number; unsteady: number; found: Found[];
  /** Pops in a strip along the edge of the picture. They are counted, but not among the worst: most are the
   *  glow of a lamp that comes in or goes out. */
  edges: number;
  /** Changes left out: one thing hid or showed another. */
  hidden: number;
  /** So many of the strongest were flown again. */
  lookedAt: number; all: (Pick<Pop, "frame" | "box" | "most" | "kind" | "edge"> & { patches: number })[];
  counted: Counted; unseen: number; load: [number, number]; engine: string[];
  series: Frame[];
}

/** What the engine's own counts say over a flight. Those that only go up count from its first picture. */
/** What the page itself says came or went at once, without a slide: its counts whose names start with "jump_".
 *  Null if this build has none of them: then nothing is known, which isn't the same as nothing jumped. */
export type Jumped = Record<string, number> | null;
export function jumped(a: Stream, b: Stream): Jumped {
  const names = Object.keys(b).filter((n) => n.startsWith("jump_") && typeof b[n] === "number" && typeof a[n] === "number");
  return names.length ? Object.fromEntries(names.map((n) => [n, (b[n] as number) - (a[n] as number)])) : null;
}
/** One of them as the page names it; `cell` is null for what all zones of a kind share. */
export interface Leapt { frame: number; name: string; cell: [number, number] | null; zone: string; group?: string | number }
/** Those that the page has listed since; it keeps the last 16, so there can be more. */
export function leapt(a: Stream, b: Stream): Leapt[] {
  const last = (a.jumps as Leapt[] | undefined)?.at(-1)?.frame ?? -1;
  return ((b.jumps as Leapt[] | undefined) ?? []).filter((j) => j.frame > last);
}
export const toldJumped = (j: Jumped) => (j ? Object.entries(j).filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(", ") || "none" : "not counted by this build");

export interface Counted {
  /** What the page says jumped. */ jumped: Jumped;
  /** Pictures in which something didn't fit in the engine's lists and wasn't drawn. Must be 0. */ full: number;
  /** Most things left out of one picture for that. */ leftOut: number;
  /** Groups of triangles that came on late, for want of their pages and because of another late one. */ late: number; after: number | null;
  /** The worst of them was so many pixels off; null if this build doesn't tell. */ px: number | null;
}
export function counted(streams: Stream[]): Counted {
  const of = (s: Stream, name: string) => (typeof s[name] === "number" ? s[name] as number : null), first = streams[0], last = streams.at(-1)!;
  const up = (name: string) => { const a = of(first, name), b = of(last, name); return a === null || b === null ? null : b - a; };
  // A build without these counts can't be said to have drawn everything.
  if (of(first, "lists_full") === null || of(first, "left_out") === null) throw new Error("the page doesn't count what its lists leave out");
  const px = streams.map((s) => of(s, "late_px")).filter((x) => x !== null);
  return {
    jumped: jumped(first, last),
    full: streams.filter((s, i) => of(s, "left_out")! > 0 || i > 0 && of(s, "lists_full")! > of(streams[i - 1], "lists_full")!).length,
    leftOut: Math.max(...streams.map((s) => of(s, "left_out")!)), late: up("late") ?? 0, after: up("late_after"), px: px.length ? Math.max(...px) : null,
  };
}

/** The pose at a time, as the page's own `play` works it out: straight lines, by the clock. */
export function poseAt(s: Scenario, time: number): Pose {
  const t = s.loop ? time % s.lapSeconds : Math.min(time, s.lapSeconds), i = s.poses.findIndex((p) => p[0] > t);
  if (i < 0) return s.poses.at(-1)!;
  const [a, b] = [s.poses[i - 1], s.poses[i]], part = (t - a[0]) / (b[0] - a[0]);
  const mix = (n: number, cells = 0) => a[n] + (b[n] - a[n] + cells * CELL) * part;
  return [t, a[1], a[2], mix(3, b[1] - a[1]), mix(4), mix(5, b[2] - a[2]), mix(6), mix(7)];
}

/** One open page, on which any number of paths can be flown. */
export class Page {
  chrome: Chrome;
  steps: Stepper;
  url: string;
  size: string;
  scenario!: Scenario;
  moving = false;
  /** The start of the sha256 of the page's WebAssembly, so that two builds are never taken for one. */
  build = "";
  private constructor(chrome: Chrome, steps: Stepper, url: string, size: string) { this.chrome = chrome; this.steps = steps; this.url = url; this.size = size; }

  static async open(address: string, size: string, steps: Steps): Promise<Page> {
    const [width, height] = size.split("x").map(Number), url = `${address}${address.includes("?") ? "&" : "?"}overlay=0&w=${width}&h=${height}`;
    const chrome = await steps.within("starting Chrome without a window", 90, () => Chrome.start({ headed: false, width, height, flags: ["--force-color-profile=srgb", "--num-raster-threads=1"] }));
    try {
      return await steps.within(`opening ${url}`, 240, async () => {
        await chrome.goto(url);
        if (!await chrome.waitFor("!!window.engine2", 20_000)) throw new Error("the page has no window.engine2");
        await chrome.evaluate("engine2.ready", 200_000);
        const page = new Page(chrome, await Stepper.attach(chrome), url, size);
        page.build = await chrome.evaluate(`(async () => {
          const file = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.endsWith(".wasm")) ?? "client_bg.wasm";
          return new Uint8Array(await crypto.subtle.digest("SHA-256", await (await fetch(file)).arrayBuffer())).toHex().slice(0, 12);
        })()`);
        return page;
      });
    } catch (e) { await chrome.close(); throw e; }
  }

  close() { return this.chrome.close(); }

  /** `mode` as testMode takes it: it sets everything anew, so standing still is said each time. */
  call(mode: string) { return `engine2.testMode({ still: ${!this.moving}, ...${mode} })`; }
  async mode(mode: string) { await this.chrome.evaluate(this.call(mode), 60_000); }

  /** Goes to a moment of the flight, waits until all of it has loaded, and stops the clock. */
  async settle(t: number) {
    await this.steps.release();
    await this.chrome.evaluate(`engine2.pose(${JSON.stringify(poseAt(this.scenario, t))})`, 120_000);
    // pose() can answer before the streamer has asked for the new view's pages. So: nothing on its way for a second.
    const calm = await this.chrome.evaluate<boolean>(`(async () => {
      for (let i = 0, quiet = 0; i < 1200; i++) {
        const s = engine2.results(true).stream, b = s.brain;
        quiet = s.waiting + b.queued + b.in_flight + b.easing + b.cut_left + b.want_left ? 0 : quiet + 1;
        if (quiet === 20) return true;
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    })()`, 120_000);
    if (!calm) throw new Error("the view was still loading after a minute");
    await this.steps.hold();
  }

  /** Takes a picture at each of these times. The clock moves on by the gap before each. */
  async fly(times: number[], each: (look: Look, i: number) => Promise<void> | void, before?: (i: number) => Promise<void>) {
    for (const [i, t] of times.entries()) {
      await before?.(i);
      const pose = poseAt(this.scenario, t);
      await this.steps.pose(pose);
      await each({ pose, picture: await this.steps.step(1000 * (i ? t - times[i - 1] : times[1] - t), true) }, i);
    }
  }

  stream() { return this.chrome.evaluate<Stream>("engine2.results(true).stream"); }
}

const LAYERS: [string, string][] = [["plants", "{ bare: true }"], ["zones' own shapes", "{ hide: 1 }"], ["copies of models", "{ hide: 2 }"], ["skipping of what is hidden", "{ showHidden: true }"]];
/** From how long before a pop it is flown again. */
const RUN_UP = 0.4;

export async function flyPops(page: Page, o: PopOptions): Promise<PopReport> {
  const { steps, scenario: s } = o, { chrome } = page, load0 = loadavg()[0], ms = 1000 / o.perSecond, threads = new Comparers();
  page.scenario = s; page.moving = !!o.moving;
  const delivery = o.delivery ?? null;
  try {
    await page.steps.release();
    await page.mode("{}");
    const from = o.from ?? 0, length = Math.min(o.seconds ?? Infinity, s.lapSeconds * s.laps - from), frames = Math.round(length * o.perSecond) + 1;
    await steps.within("loading the first view", 125, () => page.settle(from));
    await page.steps.delivery(delivery);
    await page.steps.pieces();

    const finder = new Finder(threads), series: Frame[] = [], drawn0 = await sent(chrome);
    let found: (Pop & { a: Look; b: Look })[] = [], all: PopReport["all"] = [], said = Date.now();
    const keep = (p: Pop, a: Look, b: Look) => {
      // The way back from a flicker is the same flicker.
      if (all.some((q) => q.kind === "flash" && q.frame === p.frame - 1 && overlap(q, p))) return;
      all.push({ frame: p.frame, box: p.box, most: Math.round(p.most), patches: p.patches.length, kind: p.kind, edge: p.edge });
      if (!p.edge === !o.edges) found.push({ ...p, a, b });
      if (found.length > 8 * o.worst) found = worst(found, 4 * o.worst);
    };
    const faults = [...(o.faults ?? [])].sort((a, b) => a.at - b.at);
    steps.say(`flying ${s.name}: ${frames} pictures, ${o.perSecond} for each second of ${length.toFixed(1)} s`);
    await page.fly(Array.from({ length: frames }, (_, i) => from + i / o.perSecond), async (look, i) => {
      const { came, coming } = await page.steps.pieces();
      series[i] = { t: from + i / o.perSecond, noise: 0, stream: await page.stream(), came, coming };
      await finder.add(look, keep);
      if (Date.now() - said > 30_000) { said = Date.now(); steps.say(`picture ${i + 1} of ${frames}, ${all.filter((p) => p.kind === "step").length} pops so far, load ${loadavg()[0].toFixed(0)}`); }
    }, async (i) => {
      while (faults.length && faults[0].at <= from + i / o.perSecond) await loose(page, faults.shift()!.mode);
    });
    await finder.end(keep);
    const drawn = await sent(chrome) - drawn0;
    if (drawn !== frames) throw new Error(`the engine drew ${drawn} pictures in ${frames} steps`);
    for (const [i, f] of series.entries()) f.noise = finder.noise[i] ?? 0;

    mkdirSync(o.folder, { recursive: true });
    const out: Found[] = [], proof = !!o.faults?.length;
    for (const [i, { a, b, ...p }] of worst(found, proof ? o.worst : 3 * o.worst).entries()) {
      const picture = join(o.folder, `pop-${String(i + 1).padStart(2, "0")}.png`), whole = picture.replace(".png", "-whole.png");
      writeFileSync(picture, encodePng(closeUp(a.picture, b.picture, p.box)));
      writeFileSync(whole, encodePng(b.picture));
      out.push({ ...p, came: series.slice(Math.max(0, p.frame - Math.ceil(o.perSecond / 2)), p.frame + 1).flatMap((f) => f.came), t: series[p.frame].t, pose: b.pose, picture, before: series[p.frame - 1].stream, after: series[p.frame].stream });
    }
    const count = (kind: Pop["kind"]) => all.filter((p) => p.kind === kind).length;
    const report: PopReport = {
      delivery, url: page.url, build: page.build, scenario: s.name, perSecond: o.perSecond, size: page.size, seconds: length, frames, pops: count("step"), flashes: count("flash"), unsteady: count("unsteady"), edges: all.filter((p) => p.edge).length, all, found: out, lookedAt: 0, hidden: finder.hidden, unseen: finder.unseen,
      counted: counted(series.map((f) => f.stream)),
      noise: finder.noise.reduce((x, y) => x + (y ?? 0), 0) / frames, load: [load0, loadavg()[0]], engine: chrome.console.map((l) => l.text), series,
    };
    writePops(o.folder, report);
    // The strongest are flown again until enough of them have turned out to be real.
    let real = 0;
    if (!proof) for (const [i, p] of out.entries()) {
      if (p.kind === "step" && real >= o.worst) continue;
      report.lookedAt++;
      p.cause = await steps.within(`flying change ${i + 1} of ${out.length} again`, 400, () => cause(page, threads, p, ms, delivery));
      steps.say(`${p.t.toFixed(3)} s, strength ${p.most.toFixed(0)}, ${p.patches.length} patches, ${p.kind}: ${p.cause.words}`);
      if (p.cause.real && p.kind === "step") real++;
      writePops(o.folder, report);
    }
    // Only the real ones and the unsteady ones are shown; the rest keep a line each.
    if (!proof) {
      report.found = out.filter((p) => p.cause);
      for (const p of out) if (!p.cause || !shown(p)) for (const f of [p.picture, p.picture.replace(".png", "-whole.png")]) rmSync(f, { force: true });
      writePops(o.folder, report);
    }
    return report;
  } finally { threads.close(); }
}

const shown = (p: Found) => !p.cause || p.cause.real || p.kind === "unsteady";
const sent = (c: Chrome) => c.evaluate<number>("engine2.progress().frames");
/** testMode answers at the next picture, and the clock stands still: so don't wait for it. */
const loose = (p: Page, mode: string) => p.steps.deliver(() => p.chrome.evaluate(`void ${p.call(mode)}`));
const overlap = (a: Pick<Pop, "box">, b: Pick<Pop, "box">) => a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3];

/** The strongest first: changes that stay, then flickers, then a few unsteady ones. */
function worst<T extends Pop>(all: T[], n: number): T[] {
  const sorted = [...all].sort((a, b) => b.score - a.score), of = (kind: Pop["kind"], most: number) => sorted.filter((p) => p.kind === kind).slice(0, most);
  return [...of("step", n), ...of("flash", Math.ceil(n / 3)), ...of("unsteady", 3)];
}

async function cause(page: Page, threads: Comparers, p: Found, ms: number, delivery: Delivery | null): Promise<Cause> {
  /** The greatest change over the pop's patches while flying from the picture before it to the one that has it. */
  const again = async (mode: string, parts: number, runUp = RUN_UP, slowly = false) => {
    const n = Math.min(Math.round(runUp * 1000 / ms), Math.round(p.t * 1000 / ms));
    await page.steps.release();
    await page.steps.delivery(null);
    await page.mode(mode);
    await page.settle(p.t - n * ms / 1000);
    if (slowly) await page.steps.delivery(delivery);
    // One step more, in case the change comes later this time, and the pictures needed to judge that one.
    // Whole steps up to there, then the finer ones.
    const at = (k: number) => p.t + (k - n) * ms / 1000, start = Math.max(0, n - 2), whole = Math.max(0, start - BEFORE), frames: Ready[] = [], times: number[] = [];
    for (let k = 0; k < whole; k++) times.push(at(k));
    for (let k = whole * parts; k <= (n + 1) * parts + BEFORE - 1; k++) times.push(at(k / parts));
    await page.fly(times, (look, i) => { if (i >= whole) frames.push(ready(look)); });
    let most = 0;
    for (let i = Math.max(1, (start - whole) * parts + 1); i <= (n + 1 - whole) * parts; i++) most = Math.max(most, (await threads.jump(frames, i, p.patches)).reduce((s, v) => s + Math.max(0, v), 0));
    return most / Math.max(1, p.score);
  };
  const share = (x: number) => Math.round(x * 100) / 100;
  const without: Record<string, number> = {};
  let full = await again("{}", 1), late = false, sharp = 0;
  if (full > 0.3) sharp = await again("{}", 4);
  else if (delivery) {
    const slow = await again("{}", 1, 3, true);
    if (slow > 0.3) { late = true; full = slow; sharp = await again("{}", 4, 3, true); }
  }
  const real = full <= 0.3 || sharp / full > 0.6;
  if (full > 0.3 && real && !late) for (const [name, mode] of LAYERS) without[name] = share(await again(mode, 1));
  await page.steps.release();
  await page.steps.delivery(null);
  await page.mode("{}");
  const c = { late, again: share(full), sharp: share(full ? sharp / full : 0), without, real };
  return { ...c, words: words(c) };
}

export function words(c: Omit<Cause, "words">): string {
  if (c.again <= 0.3) return "It doesn't come back once everything there has loaded: something arrived late, or detail was still catching up.";
  const how = c.sharp > 0.6 ? "It is a jump" : c.sharp > 0.4 ? "It takes several frames at 120 a second" : "It is a slide: no jump at 120 frames a second";
  if (c.late) return `It comes only while files are still arriving. ${how}.`;
  if (!c.real) return `${how}.`;
  const gone = Object.entries(c.without).filter(([, v]) => v < 0.4 * c.again).map(([k]) => k);
  return `${how}. ${gone.length ? `It goes away without the ${gone.join(", or without the ")}.` : "It stays whichever layer is left out: light, sky, or several layers at once."}`;
}

/** Before, after and the difference side by side, three times as large. */
export function closeUp(a: Picture, b: Picture, [x0, y0, x1, y1]: Pop["box"]): Picture {
  const side = (from: number, to: number, all: number) => {
    const size = Math.min(all, Math.max(to - from + 4 * PATCH, 200)), first = Math.round(Math.min(Math.max(0, (from + to - size) / 2), all - size));
    return [first, size];
  };
  const [left, w] = side(x0, x1, a.width), [top, h] = side(y0, y1, a.height), zoom = w > 400 ? 1 : w > 250 ? 2 : 3, gap = 6;
  const width = 3 * w * zoom + 2 * gap, height = h * zoom, rgba = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (let k = 0; k < 3; k++) for (let x = 0; x < w * zoom; x++) {
    const u = left + Math.floor(x / zoom), v = top + Math.floor(y / zoom), from = (v * a.width + u) * 4, to = (y * width + k * (w * zoom + gap) + x) * 4;
    for (let c = 0; c < 3; c++) rgba[to + c] = k === 0 ? a.rgba[from + c] : k === 1 ? b.rgba[from + c] : Math.min(255, Math.abs(a.rgba[from + c] - b.rgba[from + c]) * 4);
  }
  return { width, height, rgba };
}

const NUMBERS = ["detail", "copy_detail", "clusters_seen", "copies_seen", "plant_blocks", "model_rooms", "waiting", "late", "triangles_most"];
const place = (p: Pop, size: string) => {
  const [w, h] = size.split("x").map(Number), x = (p.box[0] + p.box[2]) / 2 / w, y = (p.box[1] + p.box[3]) / 2 / h;
  return `${Math.round(x * 100)}% across, ${Math.round(y * 100)}% down, ${p.box[2] - p.box[0]} x ${p.box[3] - p.box[1]} pixels`;
};

export function writePops(folder: string, r: PopReport) {
  const lines = [
    `# Pops in ${r.scenario}`, "", `\`${r.url}\`, build ${r.build}`, "",
    r.counted.full ? `- **FAILED: in ${r.counted.full} pictures things were left out because a list was full, up to ${r.counted.leftOut} in one.**` : "- Nothing was left out for want of room in a list.",
    `- What the page itself says came or went at once: ${toldJumped(r.counted.jumped)}.`,
    `- Late groups of triangles: ${r.counted.late} for want of their pages${r.counted.after === null ? "" : `, ${r.counted.after} because of another`}; the worst was off by ${r.counted.px === null ? "an unknown number of pixels (this build doesn't tell)" : `${r.counted.px.toFixed(1)} pixels`}.`,
    r.delivery ? `- Files came at ${r.delivery.wire / 1e6} MB/s and were unpacked at ${r.delivery.unpack / 1e6} MB/s, by the engine's clock. In all ${(r.series.reduce((n, f) => n + f.came.reduce((m, p) => m + p.bytes, 0), 0) / 1e6).toFixed(1)} MB unpacked; at most ${(Math.max(...r.series.map((f) => f.coming)) / 1e6).toFixed(1)} MB were on their way at once; the slowest piece took ${Math.max(0, ...r.series.flatMap((f) => f.came.map((p) => p.came - p.asked))).toFixed(0)} ms.` : "- Files were there at once: no pop of late loading can show.",
    `- Flown: ${r.seconds.toFixed(1)} s in ${r.frames} pictures of ${r.size}, ${r.perSecond} for each second. The engine's clock moved one step a picture, so the Mac's load (${r.load.map((l) => l.toFixed(0)).join(" to ")}) can't make or hide a pop, except through \`ms\`.`,
    `- **${r.pops} pops** that stay, ${r.flashes} flickers of one frame, and ${r.unsteady} changes at things that change again and again. ${r.edges} of all these lie along the edge of the picture, where the glow of a lamp comes and goes with the lamp; those aren't shown below. Something near that moves fast can look like a pop at ${r.perSecond} pictures a second, so the strongest ${r.lookedAt} were flown again in quarter steps, and only what is a jump then too is shown. Another ${r.hidden} were only things that hide each other as they move. Left over on average that movement doesn't explain: ${r.noise.toFixed(2)} of 255.`,
    ...(r.engine.length ? [`- The page said: ${r.engine.slice(0, 5).join("; ")}`] : []), "",
    "Strength is the change of the worst patch, 0 to 255. Size counts patches of 16 x 16 pixels.", "",
  ];
  for (const [i, p] of r.found.filter(shown).entries()) {
    const change = NUMBERS.filter((n) => p.before[n] !== p.after[n]).map((n) => `${n} ${p.before[n]} -> ${p.after[n]}`);
    lines.push(`## ${i + 1}. At ${p.t.toFixed(3)} s`, "",
      `- ${place(p, r.size)}; strength ${p.most.toFixed(0)}, ${p.patches.length} patches${p.kind === "flash" ? "; a flicker of one frame" : p.kind === "unsteady" ? "; unsteady: it changes again and again" : ""}`,
      `- Pose: \`${JSON.stringify(p.pose.map((v) => +v.toFixed(4)))}\``,
      `- Numbers that changed: ${change.join(", ") || "none"}`,
      ...(p.cause ? [`- ${p.cause.words} (${JSON.stringify({ again: p.cause.again, sharp: p.cause.sharp, ...p.cause.without })})`] : []),
      ...(p.came.length ? [`- Came in the half second before: ${p.came.slice(-8).map((c) => `kind ${c.kind} ${c.tiles ? `tiles ${c.what} to ${c.what + c.tiles - 1}` : c.near ? `near pages of group ${c.what}` : `group ${c.what}`} (${(c.bytes / 1024).toFixed(0)} KB, ${(c.came - c.asked).toFixed(0)} ms)`).join(", ")}${p.came.length > 8 ? `, and ${p.came.length - 8} before those` : ""}`] : []),
      `- Before, after, and the difference four times as strong:`, "", `![](${p.picture.split("/").at(-1)})`, "");
  }
  const not = r.found.filter((p) => !shown(p));
  if (not.length) lines.push("## Looked at again, and no jumps", "", ...not.map((p) => `- ${p.t.toFixed(3)} s, ${place(p, r.size)}, strength ${p.most.toFixed(0)}: ${p.cause!.words}`), "");
  writeFileSync(join(folder, "pops.md"), lines.join("\n"));
  writeFileSync(join(folder, "pops.json"), JSON.stringify(r));
}
