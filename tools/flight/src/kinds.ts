// Does a world of more different zones cost more memory? The same flight over the same land, made of 9, 32, 100
// and 1,000 kinds of zones, each in a fresh Chrome. The first world is flown twice: if it doesn't agree with
// itself, nothing can be said about the others, and that isn't a pass. The worlds come from tools/zonegen/kinds.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import type { Mark } from "./ride.ts";
import type { Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import { type Bytes, emptyChrome, most, total, usual, WholeMeter } from "./whole.ts";

export const KINDS = [9, 32, 100, 1000];
/** How much more memory more kinds may take; how much poorer their picture may be; seconds until ready. */
export const LIMITS = { more: 0.05, poorer: 0.05, ready: 120 };
/** Seconds of standing still before the flight, and the part of its end that is judged. */
const STAND = 10, END = 30;

/** What the engine drew, twice a second. */
export interface Drew { detail: number; copies: number; triangles: number; leftOut: number; waiting: number }
export interface Flown {
  kinds: number; again: boolean; /** Why it never got ready, or didn't fly to its end. */ failed: string; seconds: number;
  /** Bytes of the whole browser. */ empty: Bytes; rest: Bytes | null; flying: Bytes | null; peak: Bytes | null;
  drew: Drew[]; errors: number; load: number; build: string;
}
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const mb = (b: Bytes | null) => (b ? `${(total(b) / 1e6).toFixed(0)} MB` : "-");
const percent = (x: number) => `${x > 0 ? "+" : ""}${(100 * x).toFixed(1)}%`;

/** `asked`: the worlds that have to be there, the one to compare with first. */
export function judgeKinds(flown: Flown[], asked: number[]): Mark[] {
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => marks.push({ name, ok, detail });
  const good = (f?: Flown): f is Flown & { rest: Bytes; flying: Bytes } => !!f && !f.failed && !!f.rest && !!f.flying && f.drew.length > 0;
  const base = flown.find((f) => f.kinds === asked[0] && !f.again), twin = flown.find((f) => f.kinds === asked[0] && f.again);
  const apart = (a: Flown & { rest: Bytes; flying: Bytes }, b: Flown & { rest: Bytes; flying: Bytes }) => ({ rest: total(a.rest) / total(b.rest) - 1, flying: total(a.flying) / total(b.flying) - 1 });
  let sure = false;
  if (!good(base) || !good(twin)) add(`${asked[0]} kinds, flown twice`, false, `nothing to compare with: ${(!good(base) ? base : twin)?.failed || "it wasn't measured"}`);
  else {
    const d = apart(twin, base);
    sure = Math.max(Math.abs(d.rest), Math.abs(d.flying)) <= LIMITS.more;
    add(`${asked[0]} kinds, flown twice`, sure, `${percent(d.rest)} at rest, ${percent(d.flying)} in flight${sure ? "" : ": it doesn't agree with itself, so this can't be judged"}`);
  }
  for (const kinds of asked.slice(1)) {
    const f = flown.find((f) => f.kinds === kinds);
    if (!good(f)) { add(`${kinds} kinds`, false, f?.failed || "it wasn't measured"); continue; }
    if (!good(base)) { add(`${kinds} kinds`, false, `flew, with nothing to compare with: ${mb(f.rest)} at rest, ${mb(f.flying)} in flight`); continue; }
    const d = apart(f, base);
    add(`${kinds} kinds: memory`, sure && Math.max(d.rest, d.flying) <= LIMITS.more, `${percent(d.rest)} at rest, ${percent(d.flying)} in flight (at most +${100 * LIMITS.more}%)${sure ? "" : ", but not to be trusted"}`);
    // Memory saved by drawing less isn't saved.
    const of = (g: Flown, k: keyof Drew) => middle(g.drew.map((x) => x[k])), poorer = (["detail", "copies", "triangles"] as const).filter((k) => !(of(f, k) >= of(base, k) * (1 - LIMITS.poorer)));
    const out = Math.max(...f.drew.map((x) => x.leftOut));
    add(`${kinds} kinds: the picture`, !poorer.length && !out && !f.errors, `${(["detail", "copies", "triangles"] as const).map((k) => `${k} ${+of(f, k).toFixed(2)} against ${+of(base, k).toFixed(2)}`).join(", ")}; at most ${out} left out, ${f.errors} errors of the card`);
  }
  return marks;
}

/** What a page that isn't ready is waiting for, in words. */
const WHY = `(() => { const r = engine2.results(true), c = r.compile, s = r.stream, b = s?.brain ?? {}; return [r.error, r.device_lost, "shaders " + c.ready + " ready, " + c.queued + " queued, " + c.compiling + " compiling", "waiting for " + (s?.waiting ?? "?") + " pages, " + (b.queued ?? "?") + " queued", ...(r.warnings ?? [])].filter(Boolean).join("; "); })()`;
const NOTE = `(() => { const rows = window.__drew = []; window.__drewing = setInterval(() => { const r = engine2.results(true), s = r.stream; rows.push({ detail: s.detail, copies: s.copy_detail, triangles: r.frames.triangles.p50 ?? 0, leftOut: s.left_out, waiting: s.waiting }); }, 500); })()`;

export interface KindsOptions { /** The address without a world. */ url: string; folder: string; steps: Steps; width: number; height: number; scenario: Scenario; kinds: number[]; /** The name of a world of so many kinds. */ world: (kinds: number) => string }

async function flyOne(o: KindsOptions, kinds: number, again: boolean): Promise<Flown> {
  const { steps, scenario: s } = o, f: Flown = { kinds, again, failed: "", seconds: 0, empty: { gpu: 0, page: 0, rest: 0 }, rest: null, flying: null, peak: null, drew: [], errors: 0, load: loadavg()[0], build: "" };
  const url = new URL(o.url);
  url.searchParams.set("world", o.world(kinds));
  const world = await fetch(new URL(`data/${o.world(kinds)}.wsworld`, url), { method: "HEAD" }).catch(() => null);
  if (!world?.ok) { f.failed = `the world ${o.world(kinds)} isn't there (${world?.status ?? "no answer"})`; return f; }
  const chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP] }));
  const meter = new WholeMeter(chrome);
  try {
    await chrome.exactSize(o.width, o.height);
    f.empty = (await steps.within("waiting until the empty Chrome's memory stands still", 120, () => emptyChrome(meter))).before;
    meter.start();
    const from = Date.now(), look = <T>(what: string) => chrome.evaluate<T>(what, 10_000).catch(() => null);
    steps.say(`${kinds} kinds: ${url}`);
    await chrome.send("Page.navigate", { url: url.href }, LIMITS.ready * 1000).catch(() => {});
    for (let state = "";;) {
      state = await look<string>(`window.engine2?.state?.() ?? "no window.engine2"`) ?? "no answer";
      f.seconds = (Date.now() - from) / 1000;
      if (state === "running" || state === "done") break;
      if (chrome.crashed || state === "error" || f.seconds > LIMITS.ready) {
        f.failed = `never got ready: ${chrome.crashed || `"${state}" after ${f.seconds.toFixed(0)} s`}; ${await look<string>(WHY) ?? chrome.console.slice(0, 3).map((l) => l.text).join("; ")}`;
        f.peak = most(meter.samples, from, Infinity);
        return f;
      }
      await sleep(200);
    }
    f.build = await look<string>(`(async () => { const n = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.endsWith(".wasm")) ?? "client_bg.wasm"; return new Uint8Array(await crypto.subtle.digest("SHA-256", await (await fetch(n)).arrayBuffer())).toHex().slice(0, 12); })()`) ?? "";
    await chrome.evaluate(`engine2.pose(${JSON.stringify([0, ...s.poses[0].slice(1)])})`, 120_000).catch((e: Error) => { f.failed = `didn't get to the start: ${e.message}`; });
    await sleep(STAND * 1000);
    f.rest = usual(meter.samples, Date.now() - STAND * 500, Infinity);
    await look(NOTE);
    await look(`(() => { window.__flown = ""; engine2.play(${JSON.stringify(s)}).then(() => { window.__flown = "done"; }, (e) => { window.__flown = String(e); }); })()`);
    let said: string | null = "";
    const began = Date.now();
    while (!said && !chrome.crashed && Date.now() - began < (s.lapSeconds * s.laps + 60) * 1000) { await sleep(250); said = await look<string>("window.__flown"); }
    const end = Date.now(), last = await look<{ rows: Drew[]; errors: number; lost: number; error: string }>(`(() => { clearInterval(window.__drewing); const r = engine2.results(true); return { rows: window.__drew, errors: r.gpu_errors, lost: r.device_losses, error: r.error }; })()`);
    f.flying = usual(meter.samples, end - END * 1000, end);
    f.peak = most(meter.samples, from, end);
    f.drew = last?.rows ?? [];
    f.errors = last?.errors ?? 0;
    if (said !== "done" || !last || last.lost || last.error) f.failed ||= `the flight didn't end well: ${chrome.crashed || last?.error || (last?.lost ? "it lost the card" : said || "it never ended")}`;
    return f;
  } finally {
    await meter.stop();
    writeFileSync(join(o.folder, `memory-${kinds}${again ? "-again" : ""}.json`), JSON.stringify(meter.samples));
    await steps.within("closing Chrome", 15, () => chrome.close(), true);
  }
}

export interface KindsReport { url: string; scenario: string; size: string; flown: Flown[]; verdict: Mark[] }
export async function flyKinds(o: KindsOptions): Promise<KindsReport> {
  mkdirSync(o.folder, { recursive: true });
  const flown: Flown[] = [];
  // The second time comes last, so that a Mac that grows busier on the way shows in it.
  for (const [i, kinds] of [...o.kinds, o.kinds[0]].entries()) {
    const f = await flyOne(o, kinds, i === o.kinds.length).catch((e: Error): Flown => ({ kinds, again: i === o.kinds.length, failed: `the measuring broke off: ${e.message}`, seconds: 0, empty: { gpu: 0, page: 0, rest: 0 }, rest: null, flying: null, peak: null, drew: [], errors: 0, load: loadavg()[0], build: "" }));
    flown.push(f);
    o.steps.say(`${kinds} kinds: ${f.failed || `${mb(f.rest)} at rest, ${mb(f.flying)} in flight, ${mb(f.peak)} at most`}`);
  }
  const report = { url: o.url, scenario: o.scenario.name, size: `${o.width}x${o.height}`, flown, verdict: judgeKinds(flown, o.kinds) };
  writeFileSync(join(o.folder, "kinds.json"), JSON.stringify(report));
  writeFileSync(join(o.folder, "kinds.md"), toldKinds(report));
  return report;
}

export function toldKinds(r: KindsReport): string {
  const row = (...c: string[]) => `| ${c.map((x, i) => (i ? x.padStart(8) : x.padEnd(11))).join(" | ")} |`;
  return [`# Memory by the number of different zones: ${r.verdict.length && r.verdict.every((m) => m.ok) ? "PASS" : "FAIL"}`, "", `${r.url}, ${r.scenario}, ${r.size}, headless, builds ${[...new Set(r.flown.map((f) => f.build).filter(Boolean))].join(", ") || "not known"}. The whole browser by the kernel's ledger. In flight: the median of the last ${END} s.`, "",
    ...r.verdict.map((m) => `- ${m.ok ? "ok  " : "FAIL"} ${m.name}: ${m.detail}`), "",
    row("Kinds", "Ready", "At rest", "Flying", "Most", "Load"), `|${"-".repeat(13)}|${Array(5).fill("-".repeat(10)).join("|")}|`,
    ...r.flown.map((f) => row(`${f.kinds}${f.again ? " again" : ""}`, f.failed.startsWith("never") || !f.seconds ? "never" : `${f.seconds.toFixed(0)} s`, mb(f.rest), mb(f.flying), mb(f.peak), f.load.toFixed(0)))].join("\n") + "\n";
}
