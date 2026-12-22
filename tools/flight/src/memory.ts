// Memory over time. macOS charges graphics memory to Chrome's GPU process in the
// kernel's ledger ("phys_footprint"), mapped or not; resident size misses most of it.
// The ledger is read every two seconds without touching the process. The full breakdown
// from `footprint` walks the whole process, so it's only taken before and after.
import { execFile } from "node:child_process";
import type { Chrome } from "./chrome.ts";
import { helper } from "./native.ts";
import { pagePid } from "./tracer.ts";

export interface MemorySample {
  at: number;                    // seconds since the start of the run
  lap: number;
  gpu: number | null; renderer: number | null; jsHeap: number | null; wasm: number | null;   // bytes
}
export const SERIES = ["gpu", "renderer", "wasm", "jsHeap"] as const;
export type Series = (typeof SERIES)[number];
export const SERIES_NAME: Record<Series, string> = { gpu: "GPU process", renderer: "Page process", wasm: "WASM memory", jsHeap: "JS heap" };

const exec = (cmd: string, args: string[]) => new Promise<string>((r) => execFile(cmd, args, { encoding: "utf8", timeout: 30_000, killSignal: "SIGKILL", maxBuffer: 1e8 }, (_, out) => r(out ?? "")));

export class MemoryMeter {
  #chrome: Chrome;
  gpuPid = 0; rendererPid = 0;
  constructor(chrome: Chrome) { this.#chrome = chrome; }

  async attach() {
    const list = await this.#chrome.processes();
    this.gpuPid = list.find((p) => p.type === "GPU")?.id ?? 0;
    this.rendererPid = await pagePid(this.#chrome);
    if (!this.gpuPid) throw new Error("Chrome's GPU process was not found");
  }
  async sample(at: number, lap: number, wasm: number | null): Promise<MemorySample> {
    const [ledger, heap] = await Promise.all([exec(helper("ru"), [String(this.gpuPid), String(this.rendererPid)]), this.#chrome.jsHeap()]);
    const bytes = new Map(ledger.trim().split("\n").map((l) => l.split(" ").map(Number)).map(([pid, now]) => [pid, now]));
    return { at, lap, gpu: bytes.get(this.gpuPid) ?? null, renderer: bytes.get(this.rendererPid) ?? null, jsHeap: heap, wasm };
  }
  /** The biggest kinds of memory in each process, in bytes. */
  async breakdown(): Promise<Record<"gpu" | "renderer", Record<string, number>>> {
    return { gpu: await kindsOf(this.gpuPid), renderer: await kindsOf(this.rendererPid) };
  }
}
/** The biggest kinds of memory of one process, in bytes. Walks the whole process, so it is slow. */
export async function kindsOf(pid: number): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const l of (await exec("footprint", ["-f", "bytes", "-p", String(pid)])).split("\n")) {
    const m = l.match(/^\s*(\d+) B\s+\d+ B\s+\d+ B\s+\d+\s+(.+?)\s*$/);
    if (m && +m[1] > 4e6) out[m[2]] = +m[1];
  }
  return out;
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

export interface MemoryTrend {
  series: Series;
  laps: { lap: number; median: number }[];
  change: number;                // last lap against lap 2, 0.05 = 5% more
  climbing: boolean;
  verdict: "pass" | "fail" | "missing";
  why: string;
}
/** Below this many bytes a change is noise, however large its share. The page's process gets
 *  more: a page that leaks nothing grew 25 MB in four minutes (measured), as Chrome puts off
 *  tidying up. Real leaks there also show in the WASM memory or the JS heap. */
const NOISE: Record<Series, number> = { gpu: 5e6, wasm: 5e6, jsHeap: 5e6, renderer: 30e6 };

/** The plan's mark: the last lap within 5% of lap 2, and not climbing. Lap 1 fills the
 *  pools, so it doesn't count. Compares each lap's middle value: every lap flies the same path. */
export function memoryTrend(samples: MemorySample[], series: Series, lapsDone: number): MemoryTrend {
  const laps: { lap: number; median: number }[] = [];
  for (let lap = 1; lap <= lapsDone; lap++) {
    const v = samples.filter((s) => s.lap === lap).map((s) => s[series]).filter((x) => x !== null);
    if (v.length >= 3) laps.push({ lap, median: median(v) });
  }
  const base = { series, laps, change: NaN, climbing: false };
  const later = laps.filter((l) => l.lap >= 2);
  if (later.length < 3 || later[0].lap !== 2 || later.at(-1)!.lap !== lapsDone) {
    return { ...base, verdict: "missing", why: `needs at least 4 whole laps with samples; has ${laps.length}` };
  }
  const first = later[0].median, last = later.at(-1)!.median, change = last / first - 1;
  // Climbing: nearly every later lap is above every earlier one, and by more than noise.
  let up = 0, down = 0;
  for (let i = 0; i < later.length; i++) for (let j = i + 1; j < later.length; j++) {
    if (later[j].median > later[i].median) up++; else if (later[j].median < later[i].median) down++;
  }
  const rise = last - first, climbing = (up - down) / (up + down || 1) >= 0.6 && rise > Math.max(NOISE[series], first * 0.01);
  const over = rise > first * 0.05 && rise > NOISE[series];
  const pct = `${change >= 0 ? "+" : ""}${(change * 100).toFixed(1)}% from lap 2 to lap ${lapsDone}`;
  return { ...base, change, climbing, verdict: over || climbing ? "fail" : "pass", why: climbing ? `${pct}, climbing lap after lap` : change > 0.05 ? `${pct}, but only ${(rise / 1e6).toFixed(1)} MB` : pct };
}
