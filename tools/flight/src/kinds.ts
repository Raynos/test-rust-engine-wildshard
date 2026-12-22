// Does a world of more different zones cost more memory, more disk or more download? The same flight over the same land, made of 9, 32, 100
// and 1,000 kinds of zones, each in a fresh Chrome. The first world is flown twice: if it doesn't agree with
// itself, nothing can be said about the others, and that isn't a pass. The worlds come from tools/zonegen/kinds.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { openLine } from "./line.ts";
import type { Mark } from "./ride.ts";
import type { Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import { full, type Look, mostKept, storedIn } from "./stored.ts";
import { type Bytes, emptyChrome, most, total, usual, WholeMeter } from "./whole.ts";
import { cellsOf, fileOf } from "../../zonegen/kinds.ts";

export const KINDS = [9, 32, 100, 1000];
/** Jake's rule: "a fixed amount of memory / ram / disk whether its 9 32 100 or 1000". How much more more kinds may
 *  take, how much poorer their picture may be, seconds until ready, and bytes kept on the player's disk. */
export const LIMITS = { more: 0.05, poorer: 0.05, ready: 120, disk: 250e6 };
/** Seconds of standing still before the flight, and the part of its end that is judged. */
const STAND = 10, END = 30;

/** What the engine drew, twice a second. */
export interface Drew { detail: number; copies: number; triangles: number; leftOut: number; waiting: number }
/** Different zones within one cell of a place or a way, and the size of their whole files. */
export interface Met { zones: number; bytes: number }
export interface Flown {
  kinds: number; again: boolean; /** Why it never got ready, or didn't fly to its end. */ failed: string; seconds: number;
  /** Bytes of the whole browser. */ empty: Bytes; rest: Bytes | null; flying: Bytes | null; peak: Bytes | null;
  /** The graphics process at its highest, loading included. */ card: number | null;
  /** Bytes that came from the site until one could fly, and in all. */ until: number | null; came: number | null;
  /** What lies round the start, and along the start and the whole flight. */ start: Met | null; route: Met | null;
  /** The disk, every two seconds. */ kept: Look[];
  drew: Drew[]; errors: number; load: number; build: string;
}
const nothing = (kinds: number, again: boolean): Flown => ({ kinds, again, failed: "", seconds: 0, empty: { gpu: 0, page: 0, rest: 0 }, rest: null, flying: null, peak: null, card: null, until: null, came: null, start: null, route: null, kept: [], drew: [], errors: 0, load: loadavg()[0], build: "" });
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const size = (b: number | null) => (b === null ? "-" : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
const mb = (b: Bytes | null) => size(b && total(b));
const percent = (x: number) => `${x > 0 ? "+" : ""}${(100 * x).toFixed(1)}%`;
const MORE = `at most +${100 * LIMITS.more}%`;

/** `asked`: the worlds that have to be there, the one to compare with first. Each rule is a line of its own. */
export function judgeKinds(flown: Flown[], asked: number[]): Mark[] {
  type Good = Flown & { rest: Bytes; flying: Bytes; card: number };
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => marks.push({ name, ok, detail });
  const good = (f?: Flown): f is Good => !!f && !f.failed && !!f.rest && !!f.flying && !!f.card && f.drew.length > 0;
  const why = (f?: Flown) => f?.failed || "it wasn't measured";
  const base = flown.find((f) => f.kinds === asked[0] && !f.again), twin = flown.find((f) => f.kinds === asked[0] && f.again), worlds = asked.map((kinds) => flown.find((f) => f.kinds === kinds && !f.again));
  const apart = (a: Good, b: Good) => ({ rest: total(a.rest) / total(b.rest) - 1, flying: total(a.flying) / total(b.flying) - 1, card: a.card / b.card - 1 });

  // Does the first world agree with itself? Each measure has to, before it can say anything about the others.
  let sure = { memory: false, card: false };
  if (!good(base) || !good(twin)) add(`${asked[0]} kinds, flown twice`, false, `nothing to compare with: ${why(good(base) ? twin : base)}`);
  else {
    const d = apart(twin, base);
    sure = { memory: Math.max(Math.abs(d.rest), Math.abs(d.flying)) <= LIMITS.more, card: Math.abs(d.card) <= LIMITS.more };
    add(`${asked[0]} kinds, flown twice`, sure.memory && sure.card, `browser ${percent(d.rest)} at rest, ${percent(d.flying)} in flight; graphics process at its highest ${percent(d.card)}${sure.memory && sure.card ? "" : ": it doesn't agree with itself, so that can't be judged"}`);
  }

  // The disk is compared among the worlds that fill it: a small one may have less to keep than there is room for.
  const isFull = (f: Flown) => full(f.kept) || mostKept(f.kept) >= 0.9 * LIMITS.disk, disk = worlds.find((f) => good(f) && f.kept.length && isFull(f));
  // The download may depend on the way that is flown. From some number of kinds on the way meets equally many
  // different zones; from there on nothing may grow.
  const meets = Math.max(0, ...worlds.map((f) => f?.route?.zones ?? 0)), wide = worlds.find((f) => f?.route && f.route.zones === meets);

  for (const [i, kinds] of asked.entries()) {
    const f = worlds[i], name = (what: string) => `${kinds} kinds: ${what}`, untrusted = (ok: boolean) => (ok ? "" : ", but not to be trusted");
    if (i) {
      if (!good(f)) for (const what of ["memory", "graphics memory", "the picture"]) add(name(what), false, why(f));
      else if (!good(base)) for (const what of ["memory", "graphics memory", "the picture"]) add(name(what), false, `nothing to compare with; ${mb(f.rest)} at rest, ${mb(f.flying)} in flight, graphics process ${size(f.card)} at most`);
      else {
        const d = apart(f, base);
        add(name("memory"), sure.memory && Math.max(d.rest, d.flying) <= LIMITS.more, `the browser ${percent(d.rest)} at rest, ${percent(d.flying)} in flight (${MORE})${untrusted(sure.memory)}`);
        add(name("graphics memory"), sure.card && d.card <= LIMITS.more, `${size(f.card)} at its highest, ${percent(d.card)} (${MORE})${untrusted(sure.card)}`);
        // Memory saved by drawing less isn't saved.
        const of = (g: Flown, k: keyof Drew) => middle(g.drew.map((x) => x[k])), sorts = ["detail", "copies", "triangles"] as const, poorer = sorts.some((k) => !(of(f, k) >= of(base, k) * (1 - LIMITS.poorer)));
        const out = Math.max(...f.drew.map((x) => x.leftOut));
        add(name("the picture"), !poorer && !out && !f.errors, `${sorts.map((k) => `${k} ${+of(f, k).toFixed(2)} against ${+of(base, k).toFixed(2)}`).join(", ")}; at most ${out} left out, ${f.errors} errors of the card`);
      }
    }

    const kept = f ? mostKept(f.kept) : 0;
    if (!good(f) || !f.kept.length) add(name("disk"), false, `${good(f) ? "the disk wasn't read" : why(f)}${f?.kept.length ? `; ${size(kept)} kept until then` : ""}`);
    else if (kept > LIMITS.disk) add(name("disk"), false, `${size(kept)} kept (at most ${size(LIMITS.disk)})`);
    else if (kept < 1e6) add(name("disk"), true, `keeps nothing to speak of (${size(kept)})`);
    else if (!isFull(f)) {
      // Not full is right only where all the zones there are would fit.
      const fits = !!f.route && f.route.zones >= kinds && f.route.bytes <= LIMITS.disk;
      add(name("disk"), fits, `${size(kept)} kept (at most ${size(LIMITS.disk)})${fits ? "; all its zones fit" : ", but it never got full, so nobody knows how far it grows"}`);
    } else {
      const d = kept / mostKept(disk!.kept) - 1;
      add(name("disk"), d <= LIMITS.more, `${size(kept)} kept when full (at most ${size(LIMITS.disk)})${f === disk ? "" : `, ${percent(d)} against ${disk!.kinds} kinds (${MORE})`}`);
    }

    for (const [what, bytes, near, of] of [["download until you fly", f?.until ?? null, f?.start ?? null, (g?: Flown) => g?.until ?? null], ["download in all", f?.came ?? null, f?.route ?? null, (g?: Flown) => g?.came ?? null]] as const) {
      if (!good(f) || bytes === null || !near || !f.route) { add(name(what), false, `${good(f) ? "it wasn't counted" : why(f)}${f?.came ? `; ${size(f.came)} had come by then` : ""}`); continue; }
      const room = near.bytes * (1 + LIMITS.more), than = of(wide), compared = f !== wide && f.route.zones === meets, same = !compared || (good(wide) && than !== null && bytes <= than * (1 + LIMITS.more));
      add(name(what), bytes <= room && same, `${size(bytes)}; the ${near.zones} different zones ${what === "download in all" ? "along the way" : "round the start"} are ${size(near.bytes)} as whole files${!compared ? "" : good(wide) && than !== null ? `; ${percent(bytes / than - 1)} against ${wide.kinds} kinds on the same way (${MORE})` : `; nothing to compare with, as ${wide?.kinds} kinds failed`}`);
    }
  }
  return marks;
}

/** The cells within one of the start and of the way, as places in the list of cells. */
export function along(size: number, poses: readonly (readonly number[])[], start = false): number[] {
  const half = (size - 1) / 2, out = new Set<number>();
  // The page opens in the middle of the world, wherever the flight begins.
  for (const [x, z] of [[0, 0], ...(start ? [] : poses.map((p) => [p[1], p[2]]))]) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const a = x + dx + half, b = z + dz + half;
    if (a >= 0 && b >= 0 && a < size && b < size) out.add(b * size + a);
  }
  return [...out];
}

/** What a page that isn't ready is waiting for, in words. */
const WHY = `(() => { const r = engine2.results(true), c = r.compile, s = r.stream, b = s?.brain ?? {}; return [r.error, r.device_lost, "shaders " + c.ready + " ready, " + c.queued + " queued, " + c.compiling + " compiling", "waiting for " + (s?.waiting ?? "?") + " pages, " + (b.queued ?? "?") + " queued", ...(r.warnings ?? [])].filter(Boolean).join("; "); })()`;
const NOTE = `(() => { const rows = window.__drew = []; window.__drewing = setInterval(() => { const r = engine2.results(true), s = r.stream; rows.push({ detail: s.detail, copies: s.copy_detail, triangles: r.frames.triangles.p50 ?? 0, leftOut: s.left_out, waiting: s.waiting }); }, 500); })()`;

export interface KindsOptions { /** The address without a world. */ url: string; folder: string; steps: Steps; width: number; height: number; scenario: Scenario; kinds: number[]; /** The name of a world of so many kinds, and its cells each way. */ world: (kinds: number) => string; cells: number }

async function flyOne(o: KindsOptions, kinds: number, again: boolean): Promise<Flown> {
  const { steps, scenario: s } = o, f = nothing(kinds, again), site = new URL(o.url);
  site.searchParams.set("world", o.world(kinds));
  const weigh = async (file: string) => { const r = await fetch(new URL(`data/${file}`, site), { method: "HEAD" }).catch(() => null); return r?.ok ? Number(r.headers.get("content-length")) : null; };
  if (await weigh(`${o.world(kinds)}.wsworld`) === null) { f.failed = `the world ${o.world(kinds)} isn't there`; return f; }
  const cells = cellsOf(kinds, o.cells), met = async (start: boolean): Promise<Met | null> => {
    const zones = [...new Set(along(o.cells, s.poses, start).map((i) => cells[i]))], bytes = await Promise.all(zones.map((k) => weigh(fileOf(k))));
    return bytes.some((b) => !b) ? null : { zones: zones.length, bytes: bytes.reduce<number>((a, b) => a + b!, 0) };
  };
  f.start = await met(true);
  f.route = await met(false);
  // Our server forbids the browser to keep files. A website doesn't, and then they are on the player's disk too.
  const line = await openLine(site.href, { mbit: null, latency: 0, keep: 600 });
  if (!line) throw new Error("the page has to come from this Mac, or its bytes can't be counted");
  const url = new URL(line.url);
  const chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP] }));
  const meter = new WholeMeter(chrome);
  let reading: NodeJS.Timeout | undefined;
  try {
    await chrome.exactSize(o.width, o.height);
    f.empty = (await steps.within("waiting until the empty Chrome's memory stands still", 120, () => emptyChrome(meter))).before;
    const had = storedIn(chrome.profile).all;
    meter.start();
    const from = Date.now(), look = <T>(what: string) => chrome.evaluate<T>(what, 10_000).catch(() => null);
    steps.say(`${kinds} kinds: ${url}`);
    const read = async () => {
      const told = await look<number | null>("navigator.storage?.estimate().then((e) => e.usage ?? null) ?? null");
      f.kept.push({ at: (Date.now() - from) / 1000, disk: Math.max(0, storedIn(chrome.profile).all - had), told, came: line.bytes() });
    };
    // Whatever way this ends, what came and what was kept until then is told.
    const finish = async () => { clearInterval(reading); await read(); f.came = line.bytes(); f.card = Math.max(...meter.samples.filter((x) => x.at >= from).map((x) => x.gpu)); };
    reading = setInterval(() => void read().catch(() => {}), 2000);
    await chrome.send("Page.navigate", { url: url.href }, LIMITS.ready * 1000).catch(() => {});
    for (let state = "";;) {
      state = await look<string>(`window.engine2?.state?.() ?? "no window.engine2"`) ?? "no answer";
      f.seconds = (Date.now() - from) / 1000;
      if (state === "running" || state === "done") break;
      if (chrome.crashed || state === "error" || f.seconds > LIMITS.ready) {
        f.failed = `never got ready: ${chrome.crashed || `"${state}" after ${f.seconds.toFixed(0)} s`}; ${await look<string>(WHY) ?? chrome.console.slice(0, 3).map((l) => l.text).join("; ")}`;
        f.peak = most(meter.samples, from, Infinity);
        await finish();
        return f;
      }
      await sleep(200);
    }
    f.until = line.bytes();
    await chrome.evaluate(`engine2.pose(${JSON.stringify([0, ...s.poses[0].slice(1)])})`, 120_000).catch((e: Error) => { f.failed = `didn't get to the start: ${e.message}`; });
    await sleep(STAND * 1000);
    f.rest = usual(meter.samples, Date.now() - STAND * 500, Infinity);
    await look(NOTE);
    await look(`(() => { window.__flown = ""; engine2.play(${JSON.stringify(s)}).then(() => { window.__flown = "done"; }, (e) => { window.__flown = String(e); }); })()`);
    let said: string | null = "";
    const began = Date.now();
    while (!said && !chrome.crashed && Date.now() - began < (s.lapSeconds * s.laps + 60) * 1000) { await sleep(250); said = await look<string>("window.__flown"); }
    const end = Date.now();
    await finish();
    const last = await look<{ rows: Drew[]; errors: number; lost: number; error: string }>(`(() => { clearInterval(window.__drewing); const r = engine2.results(true); return { rows: window.__drew, errors: r.gpu_errors, lost: r.device_losses, error: r.error }; })()`);
    f.flying = usual(meter.samples, end - END * 1000, end);
    f.peak = most(meter.samples, from, end);
    f.drew = last?.rows ?? [];
    f.errors = last?.errors ?? 0;
    f.build = await look<string>(`(async () => { const n = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.endsWith(".wasm")) ?? "client_bg.wasm"; return new Uint8Array(await crypto.subtle.digest("SHA-256", await (await fetch(n)).arrayBuffer())).toHex().slice(0, 12); })()`) ?? "";
    if (said !== "done" || !last || last.lost || last.error) f.failed ||= `the flight didn't end well: ${chrome.crashed || last?.error || (last?.lost ? "it lost the card" : said || "it never ended")}`;
    return f;
  } finally {
    clearInterval(reading);
    await meter.stop();
    writeFileSync(join(o.folder, `memory-${kinds}${again ? "-again" : ""}.json`), JSON.stringify(meter.samples));
    await steps.within("closing Chrome", 15, () => chrome.close(), true);
    line.close();
  }
}

export interface KindsReport { url: string; scenario: string; size: string; flown: Flown[]; verdict: Mark[] }
export async function flyKinds(o: KindsOptions): Promise<KindsReport> {
  mkdirSync(o.folder, { recursive: true });
  const flown: Flown[] = [];
  // The second time comes last, so that a Mac that grows busier on the way shows in it.
  for (const [i, kinds] of [...o.kinds, o.kinds[0]].entries()) {
    const f = await flyOne(o, kinds, i === o.kinds.length).catch((e: Error): Flown => ({ ...nothing(kinds, i === o.kinds.length), failed: `the measuring broke off: ${e.message}` }));
    flown.push(f);
    o.steps.say(`${kinds} kinds: ${f.failed || `${mb(f.rest)} at rest, ${mb(f.flying)} in flight, ${mb(f.peak)} at most`}`);
  }
  const report = { url: o.url, scenario: o.scenario.name, size: `${o.width}x${o.height}`, flown, verdict: judgeKinds(flown, o.kinds) };
  writeFileSync(join(o.folder, "kinds.json"), JSON.stringify(report));
  writeFileSync(join(o.folder, "kinds.md"), toldKinds(report));
  return report;
}

export function toldKinds(r: KindsReport): string {
  const row = (...c: string[]) => `| ${c.map((x, i) => (i ? x.padStart(7) : x.padEnd(10))).join(" | ")} |`;
  const short = (b: number | null) => (b === null ? "-" : (b / 1e6).toFixed(0));
  return [`# Memory, disk and download by the number of different zones: ${r.verdict.length && r.verdict.every((m) => m.ok) ? "PASS" : "FAIL"}`, "", `${r.url}, ${r.scenario}, ${r.size}, headless, builds ${[...new Set(r.flown.map((f) => f.build).filter(Boolean))].join(", ") || "not known"}. The whole browser by the kernel's ledger. In flight: the median of the last ${END} s. The site lets the browser keep files, as GitHub Pages does.`, "",
    ...r.verdict.map((m) => `- ${m.ok ? "ok  " : "FAIL"} ${m.name}: ${m.detail}`), "",
    row("Kinds", "Ready", "Flying", "Card", "Disk", "Until", "In all"), `|${"-".repeat(12)}|${Array(6).fill("-".repeat(9)).join("|")}|`,
    ...r.flown.map((f) => row(`${f.kinds}${f.again ? " again" : ""}`, f.failed.startsWith("never") || !f.seconds ? "never" : `${f.seconds.toFixed(0)} s`, short(f.flying && total(f.flying)), short(f.card), short(f.kept.length ? mostKept(f.kept) : null), short(f.until), short(f.came))), "",
    "Megabytes: the whole browser in flight; the graphics process at its highest; kept on disk; downloaded until one can fly; downloaded in all."].join("\n") + "\n";
}
