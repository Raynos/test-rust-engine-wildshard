// The ruler closest to the glass: macOS's own record of what the window showed at each
// refresh. The page paints a frame number in the picture's corner; native/glass.swift
// reads it back from the screen compositor.
import { spawn, type ChildProcess } from "node:child_process";
import type { Chrome } from "./chrome.ts";
import type { FrameWindow, Miss } from "./frames.ts";
import { quantile } from "./frames.ts";
import { helper } from "./native.ts";

/** [ms on the trace's clock, frame number]: one for each picture that differs from the last. */
export type Seen = [number, number][];
/** Samples without a new picture: "idle" says nothing in the window had changed. */
export type Other = [at: number, status: string][];
export interface Recorded { seen: Seen; other: Other }

export class Glass {
  #child: ChildProcess;
  #text = "";
  #err = "";
  /** Why the first try failed, when it took two. */
  retried: string | null = null;
  #ended: Promise<number | null>;
  private constructor(child: ChildProcess) {
    this.#child = child;
    child.stdout!.on("data", (d) => { this.#text += d; });
    child.stderr!.on("data", (d) => { this.#err += d; });
    this.#ended = new Promise((r) => child.once("exit", r));
  }
  /** Watches the frame counter, or with a folder: looks for magenta in the whole canvas. */
  static async start(chrome: Chrome, holesFolder?: string): Promise<Glass> {
    // A page told to draw at a fixed size (w and h in its address) is stretched to the window, and
    // so are the counter's blocks: 16 points each at one canvas pixel to one screen pixel.
    const [x, y, w, h, scale, sideX, sideY] = await chrome.evaluate<number[]>(`(() => {
      const q = new URLSearchParams(location.search), side = (name, points) => (+q.get(name) > 0 ? 16 * points * devicePixelRatio / +q.get(name) : 16);
      return [screenX + (outerWidth - innerWidth) / 2, screenY + outerHeight - innerHeight, innerWidth, innerHeight, devicePixelRatio, side("w", innerWidth), side("h", innerHeight)];
    })()`);
    const args = [holesFolder ? "holes" : "counter", String(chrome.pid), String(x), String(y), ...(holesFolder ? [String(w), String(h), String(scale), holesFolder] : [String(sideX), String(sideY)])];
    let why = "";
    // The first pictures can come before "ready", so it isn't always the first line.
    const ready = (g: Glass) => /^ready$/m.test(g.#text);
    for (let attempt = 1; ; attempt++) {
      const glass = new Glass(spawn(helper("glass"), args, { stdio: ["pipe", "pipe", "pipe"] }));
      const until = Date.now() + 20_000;
      let code: number | null | undefined;
      while (!ready(glass) && code === undefined && Date.now() < until) {
        code = await Promise.race([glass.#ended, new Promise<undefined>((r) => setTimeout(r, 50))]);
      }
      if (attempt === 2) glass.retried = why;
      if (ready(glass)) return glass;
      glass.kill();
      why = glass.#err.trim() || "macOS's screen recorder did not answer";
      if (attempt === 2) throw new Error(`${why}, twice`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  async stop(): Promise<Recorded> {
    this.#child.stdin!.end();
    const code = await Promise.race([this.#ended, new Promise<string>((r) => setTimeout(() => r("time out"), 10_000))]);
    this.kill();
    if (code !== 0) throw new Error(`the screen watcher ended badly (${code}): ${this.#err.trim()}`);
    return { seen: readSeen(this.#text), other: readOther(this.#text) };
  }
  kill() { this.#child.kill("SIGKILL"); }
}

export function readSeen(text: string): Seen {
  return text.split("\n").filter((l) => /^\d+ \d+$/.test(l)).map((l) => { const [t, n] = l.split(" ").map(Number); return [t / 1000, n]; });
}

export function readOther(text: string): Other {
  return text.split("\n").map((l) => /^(\d+) ([a-z]+)( untimed)?$/.exec(l)).filter((m) => m !== null).map((m) => [+m[1] / 1000, m[2] + (m[3] ?? "")]);
}

/** From a holes flight: pictures between two times, and those with magenta in them. */
export function countHoles(seen: Seen, from: number, to: number): { framesSeen: number; framesWithHoles: number; worstPixels: number; firstAt: number | null } {
  const mine = seen.filter(([t]) => t >= from && t <= to), bad = mine.filter(([, n]) => n > 0);
  return { framesSeen: mine.length, framesWithHoles: bad.length, worstPixels: bad.reduce((m, [, n]) => Math.max(m, n), 0), firstAt: bad.length ? (bad[0][0] - from) / 1000 : null };
}

/** Numbers are painted in 16 bits, so they start again after 65,535. */
const ahead = (a: number, b: number) => (b - a + 65536) % 65536;

/** What the record says about each refresh. A refresh with the same number again is a miss, for
 *  certain. One without a sample is not known: it is counted apart, and the answer has a least
 *  and a most. Between two numbers it can still be narrowed: if the number went up by one in
 *  two refreshes, one of them showed nothing new, sampled or not. */
export function analyseGlass(all: Seen, refreshMs: number, cut: { from: number; to: number }, other: Other = []): FrameWindow {
  const problems: string[] = [];
  const nothing = (why: string): FrameWindow => ({
    from: 0, to: 0, refreshMs, refreshes: 0, onTime: 0, unsure: 0, misses: [], latency: { p50: NaN, p99: NaN, max: NaN },
    submitted: 0, problems: [...problems, why], shown: [],
  });
  const seen = all.filter(([t], i) => t >= cut.from && t <= cut.to && (i === 0 || t > all[i - 1][0]));
  const fresh = seen.filter(([, n], i) => i === 0 || n !== seen[i - 1][1]);
  if (fresh.length < 10) return nothing("macOS saw fewer than ten new pictures in the window");
  const steps = fresh.slice(1).map(([, n], i) => ahead(fresh[i][1], n));
  // A real counter goes up by one nearly every time. Anything else is not our number.
  if (steps.filter((s) => s === 1).length < steps.length * 0.5 || steps.some((s) => s > 32768)) return nothing("no frame counter was found in the picture's top left corner");
  // Is the display's refresh what the trace said? The two clocks have to agree.
  const gaps = seen.slice(1).map(([t], i) => t - seen[i][0]).sort((a, b) => a - b);
  if (Math.abs(quantile(gaps, 0.5) - refreshMs) > refreshMs * 0.03) problems.push(`macOS showed pictures ${quantile(gaps, 0.5).toFixed(2)} ms apart, but the display's refresh is ${refreshMs.toFixed(2)} ms`);

  // Nothing had changed: as good as seeing the same number again.
  const idle = other.filter(([t, s]) => s === "idle" && t >= cut.from && t <= cut.to).map(([t]) => t);
  const misses: Miss[] = [], samples = { repeated: 0, skippedNumbers: 0, missing: 0, statuses: {} as Record<string, number> };
  for (const [t, s] of other) if (t >= cut.from && t <= cut.to) samples.statuses[s] = (samples.statuses[s] ?? 0) + 1;
  let least = 0, most = 0, si = 0, ii = 0;
  for (let i = 1; i < fresh.length; i++) {
    const [t0] = fresh[i - 1], [t1] = fresh[i], slots = Math.round((t1 - t0) / refreshMs), advance = steps[i - 1];
    samples.skippedNumbers += advance - 1;
    const same = new Set<number>(), slot = (t: number) => { const n = Math.round((t - t0) / refreshMs); if (n > 0 && n < slots) same.add(n); };
    while (si < seen.length && seen[si][0] <= t0) si++;
    for (; si < seen.length && seen[si][0] < t1; si++) slot(seen[si][0]);
    while (ii < idle.length && idle[ii] <= t0) ii++;
    for (; ii < idle.length && idle[ii] < t1; ii++) slot(idle[ii]);
    if (slots < 2) continue;
    const unknown = slots - 1 - same.size, shows = Math.min(unknown + 1, advance), sure = slots - shows;
    let row = 0, run = 0;
    for (let n = 1; n < slots; n++) { run = same.has(n) ? run + 1 : 0; row = Math.max(row, run); }
    samples.repeated += same.size; samples.missing += unknown; least += sure; most += slots - 1;
    misses.push({ at: t0 + refreshMs, missed: sure, most: slots - 1, row: Math.max(row, Math.ceil(sure / (shows + 1))) });
  }
  let sent = 0;                  // counts on where the painted number starts again
  const first = fresh[0][0], last = fresh.at(-1)![0];
  if (first - cut.from > refreshMs * 6) problems.push(`no new picture for ${(first - cut.from).toFixed(0)} ms at the start`);
  if (cut.to - last > refreshMs * 6) problems.push(`no new picture for ${(cut.to - last).toFixed(0)} ms at the end`);
  const refreshes = fresh.length - 1 + most, byClock = (last - first) / refreshMs;
  if (Math.abs(refreshes - byClock) > 2 + byClock * 0.002) problems.push(`counted ${refreshes} refreshes, but the clock says ${byClock.toFixed(0)}`);
  return {
    from: first, to: last, refreshMs, refreshes, onTime: fresh.length - 1, unsure: most - least, samples, misses,
    latency: { p50: NaN, p99: NaN, max: NaN }, submitted: steps.reduce((a, b) => a + b, 0) + 1, problems,
    firstNumber: fresh[0][1],
    shown: fresh.map(([at], i) => ({ frame: (sent += i ? steps[i - 1] : 0), at })),
  };
}
