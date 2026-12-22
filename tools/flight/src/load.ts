// Loads a page again and again, and listens how long Chrome's graphics process leaves everybody waiting.
// Chrome kills that process when its main thread doesn't get past one task for 25 s, and every tab with it.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { LoadMeter, type LoadSample } from "./mac.ts";
import type { Mark } from "./ride.ts";
import { serve } from "./serve.ts";
import type { Steps } from "./steps.ts";

/** What Chrome's watchdog allows on macOS. */
export const WATCHDOG = 25;
/** Milliseconds. Far below what Chrome allows, since other tabs and a slower Mac need their share, and a good
 *  build has stayed under 250; and how far apart the probe's questions may be before a silence could have
 *  hidden between two of them. */
export const LIMITS = { silent: 1000, between: 500 };
/** Seconds until the page is ready, above which there is a warning. It doesn't fail yet. */
export const SLOW = { first: 20, reload: 10 };
/** What the page says of its own loading, in `engine2.results(true).phases`: milliseconds since it was opened. */
export interface Phase { name: string; from_ms: number; to_ms: number }

type Asked = [at: number, ms: number];
export interface Heard { thread: Asked[]; card: Asked[]; lost: { at: number; why: string }[]; late: { ms: number; at: number }; answers: number; now: number }
export interface OneLoad { from: number; to: number; up: boolean; seconds: number; state: string; why: string; pids: [number, number]; console: string[]; gpuBusy: number | null; phases: Phase[] }
export interface LoadReport {
  url: string; chrome: string; watchdog: boolean; loads: (OneLoad & { thread: Silence; card: Silence })[]; thread: Silence; card: Silence;
  verdict: Mark[]; warnings: string[]; heard: Heard; load: LoadSample[];
}
/** The longest wait, and how many seconds after the load began it was asked. */
export interface Silence { ms: number; at: number; load: number }

/** The longest wait of a question that was open at some time during these loads. */
export function longest(asked: Asked[], loads: Pick<OneLoad, "from" | "to">[]): Silence {
  const most: Silence = { ms: 0, at: 0, load: 0 };
  for (const [i, l] of loads.entries()) for (const [at, ms] of asked) {
    if (at + ms >= l.from && at <= l.to && ms > most.ms) Object.assign(most, { ms, at: (at - l.from) / 1000, load: i + 1 });
  }
  return most;
}

export function judgeLoads(r: Omit<LoadReport, "verdict" | "warnings" | "url" | "chrome" | "load">, wanted: number): Mark[] {
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => { marks.push({ name, ok, detail }); };
  const up = r.loads.filter((l) => l.up).length, died = r.loads.filter((l) => l.pids[0] !== l.pids[1] || !l.pids[1]).length;
  add("The page came up", up === wanted, `${up} times of ${wanted}${r.loads.filter((l) => !l.up).map((l) => `; load ${r.loads.indexOf(l) + 1}: ${l.why}`).join("")}`);
  add("The graphics process lived", !died && !r.heard.lost.length, died || r.heard.lost.length ? `another one after ${died} loads; the probe lost its card ${r.heard.lost.length} times (${r.heard.lost[0]?.why ?? "-"})` : "the same one all the time");
  for (const [name, s] of [["Its main thread answered", r.thread], ["The card answered", r.card]] as const) {
    add(name, s.ms <= LIMITS.silent, `longest wait ${(s.ms / 1000).toFixed(2)} s, in load ${s.load} at ${s.at.toFixed(1)} s (at most ${LIMITS.silent / 1000} s)`);
  }
  add("The probe kept asking", r.heard.late.ms <= LIMITS.between && r.heard.answers > 0, `${r.heard.answers} answers, at most ${(r.heard.late.ms / 1000).toFixed(2)} s between two questions`);
  add("Chrome's watchdog was on", r.watchdog, r.watchdog ? `it kills after ${WATCHDOG} s` : "so nothing would have been killed here that is killed for a visitor");
  return marks;
}

/** The phases of a load, the longest first. */
export const phasesOf = (l: Pick<OneLoad, "phases">) => [...l.phases].sort((a, b) => b.to_ms - b.from_ms - a.to_ms + a.from_ms)
  .map((p) => `${p.name} ${((p.to_ms - p.from_ms) / 1000).toFixed(1)} s (from ${(p.from_ms / 1000).toFixed(1)})`).join(", ") || "the page reports no phases";

/** Loads that kept a visitor waiting too long. One that never came up has failed already. */
export function slow(loads: Pick<OneLoad, "up" | "seconds" | "phases">[]): string[] {
  return loads.flatMap((l, i) => {
    const most = i ? SLOW.reload : SLOW.first;
    return l.up && l.seconds > most ? [`load ${i + 1} (${i ? "a reload" : "empty cache"}) took ${l.seconds.toFixed(1)} s until ready, more than ${most} s: ${phasesOf(l)}`] : [];
  });
}

/** Whether the watchdog's own thread is there. It can only be seen from outside. */
function watched(pid: number): boolean {
  try { return /GpuWatchdog/.test(execFileSync("sample", [String(pid), "1", "-mayDie"], { encoding: "utf8", timeout: 40_000, stdio: ["ignore", "pipe", "ignore"] })); }
  catch { return false; }
}

export interface LoadOptions { url: string; times: number; folder: string; steps: Steps; width: number; height: number; /** Seconds for one load, and to stay after it. */ limit?: number; stay?: number; /** Of the watchdog, in seconds. */ kill?: number; flags?: string[] }

export async function loads(o: LoadOptions): Promise<LoadReport & { stalled: (number | null)[] }> {
  mkdirSync(o.folder, { recursive: true });
  const { steps } = o, limit = o.limit ?? 180, site = await serve(join(import.meta.dirname, "../testpage"));
  const chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP,
    `--gpu-launcher=${join(import.meta.dirname, "gpu-launcher.sh")}`, ...(o.kill ? [`--gpu-watchdog-timeout-seconds=${o.kill}`] : []),
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", ...(o.flags ?? [])] }));
  try {
    const gpu = async () => (await chrome.processes()).find((p) => p.type === "GPU")?.id ?? 0;
    await chrome.exactSize(o.width, o.height);
    // The probe has a window of its own, so that nothing the page does to its own tab reaches it.
    const { targetId } = await chrome.cdp.send("Target.createTarget", { url: `${site.url}probe.html`, newWindow: true, background: true });
    const probe = (await chrome.cdp.send("Target.attachToTarget", { targetId, flatten: true })).sessionId as string;
    const hear = async (): Promise<Heard> => (await chrome.cdp.send("Runtime.evaluate", { expression: "ask()", awaitPromise: true, returnByValue: true }, probe, 60_000)).result.value;
    await steps.within("waiting for the probe's first answer", 60, async () => { while (!((await hear().catch(() => null))?.answers)) await sleep(100); });
    const watchdog = watched(await gpu()), meter = new LoadMeter(), load = [await meter.sample(0)], all: OneLoad[] = [], stalled: (number | null)[] = [];
    // A page that hangs, or that is just being replaced, gives no answer. That is no reason to stop.
    const look = <T>(what: string) => chrome.evaluate<T>(what, 10_000).catch(() => null);
    for (let i = 1; i <= o.times; i++) {
      const before = await gpu(), told = chrome.console.length;
      await look("window.__before = true");
      const from = Date.now();
      steps.say(`load ${i} of ${o.times}`);
      if (i === 1) await chrome.send("Page.navigate", { url: o.url }, limit * 1000).catch(() => {});
      else await chrome.send("Page.reload", {}, limit * 1000).catch(() => {});
      let state = "", why = `not ready after ${limit} s`, up = false, came = 0;
      while (Date.now() - from < limit * 1000) {
        state = await look<string>(`window.__before ? "still the old page" : window.engine2?.state?.() ?? "no window.engine2"`) ?? "no answer";
        if (state === "running" || state === "done") { up = true; came = Date.now(); break; }
        if (state === "error") { why = `error: ${await look<string>("engine2.results(true).error")}`; break; }
        await sleep(100);
      }
      if (up) {
        await sleep((o.stay ?? 5) * 1000);      // much is still coming in then
        const end = await look<{ state: string; losses: number; error: string }>(`(() => { const r = engine2.results(true); return { state: engine2.state(), losses: r.device_losses ?? 0, error: r.error || r.device_lost || "" }; })()`);
        if (!end || (end.state !== "running" && end.state !== "done") || end.losses || end.error) { up = false; why = end ? `came up, but then: ${end.state}, ${end.losses} lost cards, ${end.error || "no error"}` : "came up, but then gave no answer"; }
      }
      stalled.push(await look<number>("window.stalled?.ms ?? null"));
      const phases = await look<Phase[]>("engine2.results(true).phases ?? []") ?? [];
      const s = await meter.sample((Date.now() - from) / 1000);
      load.push(s);
      all.push({ from, to: Date.now(), up, seconds: ((came || Date.now()) - from) / 1000, state, why: up ? "" : why, pids: [before, await gpu()], console: chrome.console.slice(told).map((l) => `${l.level}: ${l.text}`), gpuBusy: s.gpuBusy, phases });
    }
    const heard = await hear(), thread = longest(heard.thread, all), card = longest(heard.card, all);
    const own = { watchdog, loads: all.map((l, i) => { const of = (a: Asked[]) => ({ ...longest(a, [l]), load: i + 1 }); return { ...l, thread: of(heard.thread), card: of(heard.card) }; }), thread, card, heard };
    const report = { url: o.url, chrome: chrome.version, ...own, load, verdict: judgeLoads(own, o.times), warnings: slow(all), stalled };
    writeFileSync(join(o.folder, "load.json"), JSON.stringify(report));
    writeFileSync(join(o.folder, "load.md"), told(report));
    return report;
  } finally { await steps.within("closing Chrome", 15, () => chrome.close(), true); site.close(); }
}

export function told(r: LoadReport): string {
  const s = (ms: number) => (ms / 1000).toFixed(2).padStart(7), t = (x: number) => x.toFixed(1).padStart(6);
  const lines = [...new Set(r.loads.flatMap((l) => l.console))];
  return [`# ${r.loads.length} loads of ${r.url}`, "",
    `${r.chrome}, headless, load average ${r.load.map((l) => l.load1.toFixed(0)).join(", ")} (now ${loadavg()[0].toFixed(0)}). The first load finds an empty cache, the others are reloads.`, "",
    ...r.verdict.map((m) => `- ${m.ok ? "right" : "**WRONG**"}: ${m.name}: ${m.detail}`),
    `- until ready: ${r.loads[0]?.seconds.toFixed(1) ?? "-"} s the first time, ${r.loads.slice(1).map((l) => l.seconds.toFixed(1)).join(", ") || "-"} s for the reloads`,
    ...r.warnings.map((w) => `- WARNING, not a failure yet: ${w}`), "",
    "Waits are seconds without an answer, and when they began. Thread: the graphics process's main thread,",
    "which Chrome's watchdog watches. Card: a tiny piece of work, start to end.", "",
    "| Load | Up  | Ready s | Thread  | at s   | Card    | at s   | Card busy |", "|------|-----|---------|---------|--------|---------|--------|-----------|",
    ...r.loads.map((l, i) => `| ${String(i + 1).padStart(4)} | ${l.up ? "yes" : "NO "} | ${l.seconds.toFixed(1).padStart(7)} | ${s(l.thread.ms)} | ${t(l.thread.at)} | ${s(l.card.ms)} | ${t(l.card.at)} | ${(l.gpuBusy === null ? "-" : `${(l.gpuBusy * 100).toFixed(0)}%`).padStart(9)} |`), "",
    ...(lines.length ? ["The console said:", "", ...lines.slice(0, 10).map((l) => `- ${l.slice(0, 300)}`), ""] : [])].join("\n");
}

/** Four pages of our own whose faults are known. */
export async function proveLoads(folder: string, steps: Steps): Promise<number> {
  const site = await serve(join(import.meta.dirname, "../testpage")), rows: [string, boolean, string][] = [];
  const run = async (name: string, query: string, more: Partial<LoadOptions> = {}) => {
    steps.say(`== ${name}`);
    return loads({ url: `${site.url}stall.html${query}`, times: 2, folder: join(folder, name.replaceAll(" ", "-")), steps, width: 1152, height: 744, stay: 1, limit: 60, ...more });
  };
  const wrong = (r: LoadReport) => r.verdict.filter((m) => !m.ok).map((m) => m.name).join(", ") || "none";
  try {
    const quiet = await run("a quiet page", "");
    rows.push(["a quiet page passes", wrong(quiet) === "none" && quiet.thread.ms < 1000, `wrong: ${wrong(quiet)}; longest ${quiet.thread.ms.toFixed(0)} ms`]);
    const stall = await run("a known stall", "?parts=300"), off = stall.loads.map((l, i) => l.thread.ms - (stall.stalled[i] ?? NaN));
    rows.push(["a known stall is measured", off.every((x) => Math.abs(x) < 200), stall.loads.map((l, i) => `${stall.stalled[i]?.toFixed(0)} ms made, ${l.thread.ms.toFixed(0)} heard`).join("; ")]);
    const killed = await run("a stall past the watchdog", "?parts=1000", { times: 1, kill: 2 });
    rows.push(["the watchdog kills, and that fails", wrong(killed).includes("The graphics process lived"), `wrong: ${wrong(killed)}`]);
    const never = await run("a page that never comes up", "?never=1", { times: 1, limit: 5 }), error = await run("a page that fails", "?error=1", { times: 1 });
    rows.push(["a page that never comes up fails", wrong(never) === "The page came up", `wrong: ${wrong(never)}`], ["a page with an error fails", wrong(error) === "The page came up", `wrong: ${wrong(error)}`]);
  } finally { site.close(); }
  const text = ["# Does `flight load` find what is there?", "", ...rows.map(([n, ok, d]) => `- ${ok ? "right" : "**WRONG**"}: ${n}: ${d}`), ""].join("\n");
  writeFileSync(join(folder, "load-prove.md"), text);
  console.log(`\n${text}\n${folder}`);
  return rows.every(([, ok]) => ok) ? 0 : 1;
}
