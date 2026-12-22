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

export class Glass {
  #child: ChildProcess;
  #text = "";
  #err = "";
  #ended: Promise<number | null>;
  private constructor(child: ChildProcess) {
    this.#child = child;
    child.stdout!.on("data", (d) => { this.#text += d; });
    child.stderr!.on("data", (d) => { this.#err += d; });
    this.#ended = new Promise((r) => child.once("exit", r));
  }
  /** Watches the frame counter, or with a folder: looks for magenta in the whole canvas. */
  static async start(chrome: Chrome, holesFolder?: string): Promise<Glass> {
    const [x, y, w, h, scale] = await chrome.evaluate<number[]>("[screenX + (outerWidth - innerWidth) / 2, screenY + outerHeight - innerHeight, innerWidth, innerHeight, devicePixelRatio]");
    const args = [holesFolder ? "holes" : "counter", String(chrome.pid), String(x), String(y), ...(holesFolder ? [String(w), String(h), String(scale), holesFolder] : [])];
    // The first pictures can come before "ready", so it isn't always the first line.
    const ready = (g: Glass) => /^ready$/m.test(g.#text);
    for (let attempt = 1; ; attempt++) {
      const glass = new Glass(spawn(helper("glass"), args, { stdio: ["pipe", "pipe", "pipe"] }));
      const until = Date.now() + 20_000;
      let code: number | null | undefined;
      while (!ready(glass) && code === undefined && Date.now() < until) {
        code = await Promise.race([glass.#ended, new Promise<undefined>((r) => setTimeout(r, 50))]);
      }
      if (ready(glass)) return glass;
      glass.kill();
      if (code !== undefined || attempt === 2) throw new Error(glass.#err.trim() || "macOS's screen recorder did not answer");
    }
  }
  async stop(): Promise<Seen> {
    this.#child.stdin!.end();
    const code = await Promise.race([this.#ended, new Promise<string>((r) => setTimeout(() => r("time out"), 10_000))]);
    this.kill();
    if (code !== 0) throw new Error(`the screen watcher ended badly (${code}): ${this.#err.trim()}`);
    return readSeen(this.#text);
  }
  kill() { this.#child.kill("SIGKILL"); }
}

export function readSeen(text: string): Seen {
  return text.split("\n").filter((l) => /^\d+ \d+$/.test(l)).map((l) => { const [t, n] = l.split(" ").map(Number); return [t / 1000, n]; });
}

/** From a holes flight: pictures between two times, and those with magenta in them. */
export function countHoles(seen: Seen, from: number, to: number): { framesSeen: number; framesWithHoles: number; worstPixels: number; firstAt: number | null } {
  const mine = seen.filter(([t]) => t >= from && t <= to), bad = mine.filter(([, n]) => n > 0);
  return { framesSeen: mine.length, framesWithHoles: bad.length, worstPixels: bad.reduce((m, [, n]) => Math.max(m, n), 0), firstAt: bad.length ? (bad[0][0] - from) / 1000 : null };
}

/** Numbers are painted in 16 bits, so they start again after 65,535. */
const ahead = (a: number, b: number) => (b - a + 65536) % 65536;

export function analyseGlass(all: Seen, refreshMs: number, cut: { from: number; to: number }): FrameWindow {
  const problems: string[] = [];
  const nothing = (why: string): FrameWindow => ({
    from: 0, to: 0, refreshMs, refreshes: 0, onTime: 0, misses: [], latency: { p50: NaN, p99: NaN, max: NaN },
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

  const misses: Miss[] = [];
  let missed = 0;
  for (let i = 1; i < fresh.length; i++) {
    const n = Math.round((fresh[i][0] - fresh[i - 1][0]) / refreshMs) - 1;
    if (n < 1) continue;
    missed += n;
    misses.push({ at: fresh[i - 1][0] + refreshMs, missed: n, cause: steps[i - 1] > 1 ? "drawn, not shown" : "nothing drawn" });
  }
  let sent = 0;                  // counts on where the painted number starts again
  const first = fresh[0][0], last = fresh.at(-1)![0];
  if (first - cut.from > refreshMs * 6) problems.push(`no new picture for ${(first - cut.from).toFixed(0)} ms at the start`);
  if (cut.to - last > refreshMs * 6) problems.push(`no new picture for ${(cut.to - last).toFixed(0)} ms at the end`);
  const refreshes = fresh.length - 1 + missed, byClock = (last - first) / refreshMs;
  if (Math.abs(refreshes - byClock) > 2 + byClock * 0.002) problems.push(`counted ${refreshes} refreshes, but the clock says ${byClock.toFixed(0)}`);
  return {
    from: first, to: last, refreshMs, refreshes, onTime: fresh.length - 1, misses,
    latency: { p50: NaN, p99: NaN, max: NaN }, submitted: steps.reduce((a, b) => a + b, 0) + 1, problems,
    shown: fresh.map(([at], i) => ({ frame: (sent += i ? steps[i - 1] : 0), at })),
  };
}
