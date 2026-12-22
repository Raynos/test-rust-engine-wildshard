// The memory of a whole page: every process of one Chrome, twice a second, from the kernel's ledger, which
// has the graphics memory too (see memory.ts). What that Chrome took before the page was opened comes off.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import type { Chrome } from "./chrome.ts";
import { helper } from "./native.ts";

export const PARTS = ["gpu", "page", "rest"] as const;
/** Bytes: the graphics process; every page process but the probe's; Chrome's own process and its helpers. */
export type Bytes = Record<(typeof PARTS)[number], number>;
export interface WholeSample extends Bytes { /** Milliseconds since 1970. */ at: number }
export const total = (b: Bytes) => b.gpu + b.page + b.rest;

const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
/** The middle of each part over some time; null without a sample in it. */
export function usual(samples: WholeSample[], from: number, to: number): Bytes | null {
  const s = samples.filter((x) => x.at >= from && x.at <= to);
  return s.length ? { gpu: middle(s.map((x) => x.gpu)), page: middle(s.map((x) => x.page)), rest: middle(s.map((x) => x.rest)) } : null;
}
/** The moment with the most in all. */
export function most(samples: WholeSample[], from: number, to: number): WholeSample | null {
  return samples.filter((x) => x.at >= from && x.at <= to).reduce<WholeSample | null>((a, b) => (a && total(a) >= total(b) ? a : b), null);
}
export const less = <T extends Bytes>(a: T, b: Bytes): T => ({ ...a, gpu: a.gpu - b.gpu, page: a.page - b.page, rest: a.rest - b.rest });

export class WholeMeter {
  #chrome: Chrome;
  #running = false;
  #done: Promise<void> = Promise.resolve();
  readonly samples: WholeSample[] = [];
  /** Page processes that aren't the page's. */
  readonly not = new Set<number>();
  /** The processes at the last look. */
  pids: { gpu: number[]; page: number[] } = { gpu: [], page: [] };
  /** Told of the processes at each look. */
  onLook: (pids: { gpu: number[]; page: number[] }) => void = () => {};
  constructor(chrome: Chrome) { this.#chrome = chrome; }

  async look(): Promise<void> {
    const all = await this.#chrome.processes();
    const kind = new Map(all.map((p) => [p.id, p.type === "GPU" ? "gpu" : p.type === "renderer" && !this.not.has(p.id) ? "page" : "rest"] as const));
    const of = (k: string) => [...kind].filter(([, x]) => x === k).map(([id]) => id);
    this.onLook(this.pids = { gpu: of("gpu"), page: of("page") });
    const at = Date.now(), text = await new Promise<string>((r) => execFile(helper("ru"), [...kind.keys()].map(String), { encoding: "utf8", timeout: 5000 }, (_, out) => r(out ?? "")));
    const s: WholeSample = { at, gpu: 0, page: 0, rest: 0 };
    for (const l of text.trim().split("\n")) { const [pid, now] = l.split(" ").map(Number), k = kind.get(pid); if (k && now) s[k] += now; }
    if (s.gpu) this.samples.push(s);
  }
  start(every = 500) {
    this.#running = true;
    this.#done = (async () => { while (this.#running) { await this.look().catch(() => {}); await new Promise((r) => setTimeout(r, every)); } })();
  }
  async stop() { this.#running = false; await this.#done; }
}

/** Whether the last readings lie this near together, all processes added up. */
export const calm = (samples: WholeSample[], readings = 3, within = 10e6) => {
  const last = samples.slice(-readings).map(total);
  return last.length === readings && Math.max(...last) - Math.min(...last) <= within;
};
/** An empty Chrome swings by hundreds of MB after its start, so what comes off is read once it stands still. */
export async function emptyChrome(meter: WholeMeter, limit = 90, every = 1500): Promise<{ before: Bytes; settled: boolean; seconds: number }> {
  const from = Date.now(), seconds = () => (Date.now() - from) / 1000;
  for (;;) {
    await meter.look().catch(() => {});
    const settled = calm(meter.samples);
    if (settled || seconds() > limit) {
      const last = meter.samples.slice(-3);
      if (!last.length) throw new Error("the memory of the empty Chrome couldn't be read");
      return { before: usual(last, 0, Infinity)!, settled, seconds: seconds() };
    }
    await new Promise((r) => setTimeout(r, every));
  }
}

/** The process that a session's page lives in: the one whose work grows when that page works. */
export async function processOf(chrome: Chrome, session: string): Promise<number> {
  const before = new Map((await chrome.processes()).map((p) => [p.id, p.cpuTime]));
  await chrome.cdp.send("Runtime.evaluate", { expression: "for (const t = performance.now() + 400; performance.now() < t;);" }, session, 30_000);
  const grown = (await chrome.processes()).filter((p) => p.type === "renderer").map((p) => ({ id: p.id, by: p.cpuTime - (before.get(p.id) ?? 0) })).sort((a, b) => b.by - a.by);
  if (!grown.length || grown[0].by < 0.1) throw new Error("the process of a page was not found");
  return grown[0].id;
}

/** From a text of macOS's `sample`: where the main thread was most of the time, outermost first. */
export function heaviest(text: string): string[] {
  const lines = text.slice(text.indexOf("Call graph:")).split("\n"), at = lines.findIndex((l) => /^\s+\d+ Thread_/.test(l) && /main-thread|CrGpuMain/.test(l));
  if (at < 0) return [];
  const out: string[] = [];
  let depth = lines[at].search(/\d/);
  // The first line below another one is its heaviest.
  for (const l of lines.slice(at + 1)) {
    const m = l.match(/^([\s+!:|]*)(\d+) (.+?)\s+\(in (.+?)\)/);
    if (!m || m[1].length <= depth) break;
    depth = m[1].length;
    out.push(m[3] === "???" ? `(${m[4]})` : `${m[3]} (${m[4]})`);
  }
  return out.filter((l, i) => l !== out[i - 1]);
}
export const heaviestOf = (file: string) => { try { return heaviest(readFileSync(file, "utf8")); } catch { return []; } };
