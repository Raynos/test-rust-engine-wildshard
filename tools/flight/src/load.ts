// Loads a page again and again, and listens how long Chrome's graphics process leaves everybody waiting.
// Chrome kills that process when its main thread doesn't get past one task for 25 s, and every tab with it.
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { type Line, openLine } from "./line.ts";
import { LoadMeter, type LoadSample } from "./mac.ts";
import { kindsOf } from "./memory.ts";
import { helper } from "./native.ts";
import type { Mark } from "./ride.ts";
import { loadScenario } from "./scenario.ts";
import { serve } from "./serve.ts";
import type { Steps } from "./steps.ts";
import { type Bytes, emptyChrome, heaviestOf, less, most, processOf, total, usual, WholeMeter } from "./whole.ts";

/** What Chrome's watchdog allows on macOS. */
export const WATCHDOG = 25;
/** Milliseconds. Far below what Chrome allows, since other tabs and a slower Mac need their share, and a good
 *  build has stayed under 250; and how far apart the probe's questions may be before a silence could have
 *  hidden between two of them. */
export const LIMITS = { silent: 1000, between: 500, /** Megabytes of the whole page, at any time: what it took on 2026-12-22. No later build may take more. */ memory: 6500 };
/** Seconds until the page is ready, above which there is a warning. It doesn't fail yet. */
export const SLOW = { first: 20, reload: 10 };
/** What the page says of its own loading, in `engine2.results(true).phases`: milliseconds since it was opened. */
export interface Phase { name: string; from_ms: number; to_ms: number }

/** What a page may take, from the plan of 2026-12-22 (performance): megabytes and seconds. Told, not judged yet. */
export const GOALS = { until: 60, all: 300, local: 5, line: 12, memory: 1500, small: 1000 };
/** Memory of the whole page, without what Chrome took before it. Bytes. */
export interface WholePage { /** Chrome and the probe before the page was opened. */ before: Bytes; /** Whether that stood still. */ settled: boolean; loading: Bytes; rest: Bytes | null; flying: Bytes | null; after: Bytes | null; /** What each process has at rest, by macOS's names. */ kinds: { of: string; kinds: Record<string, number> }[] }
/** How the Mac was made to look smaller. Megabits a second; milliseconds until the first byte; every n-th file
 *  answered with 503 at first, 0 for none; times slower. */
export interface Small { mbit: number | null; latency: number; busy: number; slower: number }

type Asked = [at: number, ms: number];
export interface Heard { thread: Asked[]; card: Asked[]; lost: { at: number; why: string }[]; late: { ms: number; at: number }; answers: number; now: number }
export interface OneLoad { from: number; to: number; up: boolean; seconds: number; state: string; why: string; pids: [number, number]; console: string[]; gpuBusy: number | null; phases: Phase[]; /** Bytes from the server until ready, and in all; null when nobody counted. */ until: number | null; all: number | null }
export interface LoadReport {
  url: string; chrome: string; watchdog: boolean; loads: (OneLoad & { thread: Silence; card: Silence })[]; thread: Silence; card: Silence;
  verdict: Mark[]; warnings: string[]; whole: WholePage | null; small: Small; flight: string; hangs: { at: number; file: string; where: string[] }[]; heard: Heard; load: LoadSample[];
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

export function judgeLoads(r: Omit<LoadReport, "verdict" | "warnings" | "whole" | "small" | "flight" | "hangs" | "url" | "chrome" | "load">, wanted: number): Mark[] {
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

export interface LoadOptions { url: string; times: number; folder: string; steps: Steps; width: number; height: number; /** Seconds for one load, and to stay after it. */ limit?: number; stay?: number; /** Of the watchdog, in seconds. */ kill?: number; flags?: string[]; small?: Partial<Small>; /** Flown after the last load, by name. */ flight?: string }

export async function loads(o: LoadOptions): Promise<LoadReport & { stalled: (number | null)[] }> {
  mkdirSync(o.folder, { recursive: true });
  const { steps } = o, limit = o.limit ?? 180, site = await serve(join(import.meta.dirname, "../testpage"));
  const small: Small = { mbit: null, latency: 0, busy: 0, slower: 1, ...o.small }, line: Line | null = await openLine(o.url, small), address = line?.url ?? o.url;
  if (!line && (small.mbit || small.busy)) throw new Error("only a page of this Mac can be given a slow line");
  const slowed = new Map<number, ChildProcess>(), hangs: LoadReport["hangs"] = [];
  let meter2: WholeMeter | null = null, listening: NodeJS.Timeout | undefined;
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
    const whole = meter2 = new WholeMeter(chrome);
    whole.not.add(await processOf(chrome, probe));
    const { before, settled } = await steps.within("waiting until the empty Chrome's memory stands still", 120, () => emptyChrome(whole));
    // Both processes that work for the page: its own, and the one that talks to the card.
    whole.onLook = ({ gpu, page }) => {
      if (small.slower > 1) for (const pid of [...gpu, ...page]) if (!slowed.has(pid)) slowed.set(pid, spawn(helper("slow"), [String(pid), String(small.slower)], { stdio: ["pipe", "ignore", "ignore"] }));
    };
    const watchdog = watched(await gpu()), meter = new LoadMeter(), load = [await meter.sample(0)], all: OneLoad[] = [], stalled: (number | null)[] = [];
    // A page that hangs, or that is just being replaced, gives no answer. That is no reason to stop.
    const look = <T>(what: string) => chrome.evaluate<T>(what, 10_000).catch(() => null);
    whole.start(small.slower > 1 ? 250 : 500);
    // When the graphics process has been silent for half a second, macOS says what it is busy with.
    let looking = false;
    listening = setInterval(async () => {
      if (looking || hangs.length >= 5) return;
      looking = true;
      const silent = await chrome.cdp.send("Runtime.evaluate", { expression: "silent()", awaitPromise: true, returnByValue: true }, probe, 5000).then((r) => r.result.value as number, () => 0);
      if (silent > 500) {
        const file = join(o.folder, `hang-${hangs.length + 1}.txt`), hang = { at: Date.now() - silent, file, where: [] as string[] }, pid = await gpu();
        hangs.push(hang);
        await new Promise((r) => execFile("sample", [String(pid), "1", "10", "-mayDie", "-file", file], { timeout: 60_000 }, r));
        hang.where = heaviestOf(file);
      }
      looking = false;
    }, 200);
    let flown: { from: number; to: number } | null = null;
    for (let i = 1; i <= o.times; i++) {
      const was = await gpu(), told = chrome.console.length, came0 = line?.bytes() ?? 0;
      await look("window.__before = true");
      const from = Date.now();
      steps.say(`load ${i} of ${o.times}`);
      if (i === 1) await chrome.send("Page.navigate", { url: address }, limit * 1000).catch(() => {});
      else await chrome.send("Page.reload", {}, limit * 1000).catch(() => {});
      let state = "", why = `not ready after ${limit} s`, up = false, came = 0, until: number | null = null;
      while (Date.now() - from < limit * 1000) {
        state = await look<string>(`window.__before ? "still the old page" : window.engine2?.state?.() ?? "no window.engine2"`) ?? "no answer";
        if (state === "running" || state === "done") { up = true; came = Date.now(); until = line ? line.bytes() - came0 : null; break; }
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
      all.push({ from, to: Date.now(), up, seconds: ((came || Date.now()) - from) / 1000, state, why: up ? "" : why, pids: [was, await gpu()], until, all: line ? line.bytes() - came0 : null, console: chrome.console.slice(told).map((l) => `${l.level}: ${l.text}`), gpuBusy: s.gpuBusy, phases });
    }
    const kinds: WholePage["kinds"] = [];
    if (all.at(-1)?.up) for (const [of, pids] of [["graphics process", whole.pids.gpu], ["page", whole.pids.page]] as const) for (const pid of pids) {
      const k = await kindsOf(pid);
      if (Object.values(k).reduce((a, b) => a + b, 0) > 50e6) kinds.push({ of, kinds: k });
    }
    if (o.flight && all.at(-1)?.up) {
      const s = loadScenario(o.flight), from = Date.now(), came0 = line?.bytes() ?? 0;
      steps.say(`flying ${s.name}, ${s.lapSeconds} s`);
      await look(`(() => { window.__flown = ""; engine2.play(${JSON.stringify(s)}).then(() => { window.__flown = "done"; }, (e) => { window.__flown = String(e); }); })()`);
      let said: string | null = "";
      while (!said && Date.now() - from < (s.lapSeconds * s.laps + 60) * 1000) { await sleep(500); said = await look<string>("window.__flown"); }
      if (said !== "done") { const l = all.at(-1)!; l.up = false; l.why = `came up, but the flight didn't end well: ${said || "it never ended"}`; }
      flown = { from, to: Date.now() };
      await sleep(5000);
      if (line) all.at(-1)!.all! += line.bytes() - came0;
    }
    clearInterval(listening);
    await whole.stop();
    const mem = (b: Bytes | null) => b && less(b, before), up = all.filter((l) => l.up), last = all.at(-1)!;
    const wholePage: WholePage = { before, settled, loading: mem(most(whole.samples, all[0].from, last.to))!, rest: up.length ? mem(usual(whole.samples, last.to - 2500, last.to)) : null,
      flying: flown && mem(most(whole.samples, flown.from, flown.to)), after: flown && mem(usual(whole.samples, flown.to + 2500, Infinity)), kinds };
    writeFileSync(join(o.folder, "memory.json"), JSON.stringify(whole.samples));
    const heard = await hear(), thread = longest(heard.thread, all), card = longest(heard.card, all);
    const mark = (): Mark => ({ name: "Memory", ok: total(wholePage.loading) <= LIMITS.memory * 1e6 && total(wholePage.flying ?? wholePage.loading) <= LIMITS.memory * 1e6,
      detail: `at most ${(Math.max(total(wholePage.loading), wholePage.flying ? total(wholePage.flying) : 0) / 1e6).toFixed(0)} MB for the whole page (at most ${LIMITS.memory})` });
    const own = { watchdog, loads: all.map((l, i) => { const of = (a: Asked[]) => ({ ...longest(a, [l]), load: i + 1 }); return { ...l, thread: of(heard.thread), card: of(heard.card) }; }), thread, card, heard };
    const report = { url: o.url, chrome: chrome.version, ...own, load, verdict: [...judgeLoads(own, o.times), mark()], warnings: slow(all), whole: wholePage, small, flight: o.flight ?? "", hangs, stalled };
    writeFileSync(join(o.folder, "load.json"), JSON.stringify(report));
    writeFileSync(join(o.folder, "load.md"), told(report));
    return report;
  } finally {
    clearInterval(listening);
    for (const p of slowed.values()) p.stdin?.end();
    await meter2?.stop();
    await steps.within("closing Chrome", 15, () => chrome.close(), true);
    site.close(); line?.close();
  }
}

/** The numbers of the performance plan, with its goals beside them. */
export function goals(r: Pick<LoadReport, "loads" | "whole" | "small" | "flight">): string[] {
  const worst = (f: (l: OneLoad) => number | null) => { const v = r.loads.filter((l) => l.up).map(f).filter((x) => x !== null); return v.length ? Math.max(...v) : null; };
  const small = r.small.slower > 1, row = (what: string, unit: string, now: number | null, goal: number | null, digits = 0) =>
    `| ${what.padEnd(30)} | ${(now === null ? "-" : `${now.toFixed(digits)} ${unit}`).padStart(9)} | ${(goal === null ? "" : `${goal} ${unit}`).padStart(8)} | ${(goal === null || now === null ? "" : now <= goal ? "yes" : "NO").padEnd(4)} |`;
  const mb = (x: number | null) => (x === null ? null : x / 1e6), w = r.whole, m = (b: Bytes | null | undefined) => mb(b ? total(b) : null), goal = small ? GOALS.small : GOALS.memory;
  const parts = (b: Bytes | null) => (b ? `${(b.gpu / 1e6).toFixed(0)} graphics process, ${(b.page / 1e6).toFixed(0)} page with its workers, ${(b.rest / 1e6).toFixed(0)} the rest of Chrome` : "not measured");
  return [`The plan's goals, not judged yet. ${r.small.mbit ? `Line: ${r.small.mbit} Mbit/s, ${r.small.latency} ms until the first byte.` : "Files local."}${r.small.busy ? ` Every ${r.small.busy}th file was answered with 503 the first time.` : ""}${small ? ` Like a small Mac: page and graphics process ${r.small.slower}x slower. The card itself is not slowed.` : ""}`, "",
    "| What                           |       Now |     Goal | Met  |", "|--------------------------------|-----------|----------|------|",
    row("Downloaded until you fly", "MB", mb(worst((l) => l.until)), GOALS.until),
    row(`Downloaded in all${r.flight ? ", with flight" : ""}`, "MB", mb(worst((l) => l.all)), GOALS.all),
    row("Until you fly", "s", worst((l) => l.seconds), r.small.mbit === 50 ? GOALS.line : r.small.mbit ? null : GOALS.local, 1),
    row("Memory, most while loading", "MB", m(w?.loading), goal), row("Memory at rest", "MB", m(w?.rest), goal),
    row("Memory, most in flight", "MB", m(w?.flying), goal), row("Memory at rest after it", "MB", m(w?.after), goal), "",
    ...(w ? ["Memory in MB, every process of that Chrome, less what it took before the page was opened:", "",
      ...w.kinds.map(({ of, kinds }) => `- at rest, ${of}, by macOS's names: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => `${k} ${(v / 1e6).toFixed(0)}`).join(", ")}`),
      `- while loading: ${parts(w.loading)}`, `- at rest: ${parts(w.rest)}`, `- in flight: ${parts(w.flying)}`, `- after it: ${parts(w.after)}`, `- before the page: ${parts(w.before)}${w.settled ? "" : " (it did not stand still, so the numbers without it are uncertain)"}`,
      `- whole, with the empty Chrome in it: ${mb(total(w.loading) + total(w.before))!.toFixed(0)} at most while loading${w.rest ? `, ${mb(total(w.rest) + total(w.before))!.toFixed(0)} at rest` : ""}`] : [])];
}

export function told(r: LoadReport): string {
  const s = (ms: number) => (ms / 1000).toFixed(2).padStart(7), t = (x: number) => x.toFixed(1).padStart(6);
  const lines = [...new Set(r.loads.flatMap((l) => l.console))];
  return [`# ${r.loads.length} loads of ${r.url}`, "",
    `${r.chrome}, headless, load average ${r.load.map((l) => l.load1.toFixed(0)).join(", ")} (now ${loadavg()[0].toFixed(0)}). The first load is into a new Chrome, the others are reloads; whether files are kept is up to the server.`, "",
    ...r.verdict.map((m) => `- ${m.ok ? "right" : "**WRONG**"}: ${m.name}: ${m.detail}`),
    `- until ready: ${r.loads[0]?.seconds.toFixed(1) ?? "-"} s the first time, ${r.loads.slice(1).map((l) => l.seconds.toFixed(1)).join(", ") || "-"} s for the reloads`,
    ...r.hangs.map((h) => `- silent for more than 0.5 s, from ${((h.at - (r.loads.findLast((l) => l.from <= h.at) ?? r.loads[0]).from) / 1000).toFixed(1)} s after a load began; mostly in: ${h.where.slice(-8).join(" > ") || "not known"} (${h.file})`),
    ...r.warnings.map((w) => `- WARNING, not a failure yet: ${w}`), "",
    ...goals(r), "",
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
