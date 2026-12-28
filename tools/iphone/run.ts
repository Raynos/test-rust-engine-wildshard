// One run on the real iPhone: opens the page that serve.ts hands out, stands, flies and walks in some zones, and says
// how much memory it took, how many pictures a second came, how long the start was, and where it ended if it did.
//
//   PHONE_QUEUE=<phone-queue.mjs> node tools/iphone/run.ts                      the Village alone, about a minute
//   ... run.ts --zones village,pine-hollow,sky-reach,brasscap                    the whole tour
//   ... run.ts --query 'pools=tiny&hiding=0' --name tiny                         the page's own options, and a name
//   ... run.ts --does fly --trials 'as it is;held={hold:1};more={writes:119}'    one flight after another, each with a trial of `testMode`
//   ... run.ts --empty                                                           a first visit: nothing of the world is on the phone yet
//   ... run.ts --zones brasscap --eye 'brasscap=-1,1,-18.1,1.6,-154.9,2.487,-0.12'  another place: cell x and z, x, y, z, yaw, pitch
//   ... run.ts --empty --query 'low=1&fresh=17'                                  and no shader either: another number each time
//
// The phone is shared. A run started by hand only puts itself into the phone's queue, whose keeper cools the phone, holds
// its lock, starts this file again and parks Safari afterwards. The page is silent: its volume is 0 before its first line
// runs, and it takes this for a test tool, which gets no music at all.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { connect, Gone, openSafari, type Page, phone } from "./inspector.ts";
import { ended, type Memory, type Sample, watchMemory } from "./phone-memory.ts";
import { served } from "./serve.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const { values: o } = parseArgs({ options: {
  zones: { type: "string", default: "village" }, query: { type: "string", default: "" }, name: { type: "string", default: "run" },
  out: { type: "string" }, seconds: { type: "string", default: "8" }, radius: { type: "string", default: "90" }, start: { type: "string", default: "180" }, does: { type: "string", default: "stand,fly,walk" }, trials: { type: "string" },
  eye: { type: "string", default: "" }, wait: { type: "string", default: "10" }, empty: { type: "boolean", default: false },
} });
const zones = o.zones.split(","), secs = Number(o.seconds), does = o.does.split(",");
const out = resolve(ROOT, o.out ?? join("out/iphone", `${new Date().toISOString().slice(5, 19).replace(/[-:]/g, "").replace("T", "-")}-${o.name}`));

/** Where the camera stands in each zone: what it says itself, `zone.view([x, y, z], yaw, pitch)` in its zone.ts. */
const SPOTS: Record<string, number[]> = Object.fromEntries(readdirSync(join(ROOT, "zones")).flatMap((z) => {
  const file = join(ROOT, "zones", z, "zone.ts"), said = existsSync(file) && /\bzone\.view\(([^)]+)\)/.exec(readFileSync(file, "utf8"));
  return said ? [[z, said[1]!.replace(/[[\]\s]/g, "").split(",").map(Number)]] : [];
}));

/** For each kind of zone the cell nearest to the middle, from the start of the world's file. */
function cells(file: string): Record<string, [number, number]> {
  const b = readFileSync(file), text = (at: number, n: number) => b.toString("utf8", at, at + n).replace(/\0.*$/s, "");
  const table = (name: string) => {
    for (let at = 128; at < b.readUInt32LE(12); at += 32) if (text(at, 4) === name) return { stride: b.readUInt32LE(at + 4), from: b.readUInt32LE(at + 8), rows: b.readUInt32LE(at + 12) };
    throw new Error(`${file} has no ${name}`);
  };
  const kinds = table("SHRD"), places = table("CELL"), side = Math.round(Math.sqrt(places.rows)), half = side >> 1;
  const best: Record<string, [number, number]> = {}, far = (c: [number, number]) => c[0] ** 2 + c[1] ** 2;
  for (let i = 0; i < places.rows; i++) {
    const kind = b.readUInt32LE(places.from + i * places.stride);
    if (kind >= kinds.rows) continue;
    const name = text(kinds.from + kind * kinds.stride + 40, 40).split(".")[0]!, at: [number, number] = [i % side - half, Math.floor(i / side) - half];
    if (!best[name] || far(at) < far(best[name])) best[name] = at;
  }
  return best;
}

/** What stands before the page's first line. */
const BEFORE = `
  try { localStorage.setItem("engine2-settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("engine2-settings") ?? "{}"), music: 0, voices: 0, numbers: false })); } catch {}
  Object.defineProperty(navigator, "webdriver", { get: () => true });
  // With "fresh=" in the address: every pipeline that was made, and when pictures were sent. See crates/gpu/src/fresh.js.
  window.made = []; new BroadcastChannel("engine2-made").onmessage = (e) => { made.push(e.data); };
  // The page tells our collector what went wrong. A test's troubles aren't a visitor's, so they stay here.
  { const real = window.fetch; window.fetch = (to, ...more) => String(to?.url ?? to).includes("-reports.") ? Promise.reject(new Error("a test")) : real.call(window, to, ...more); }`;

/** A round of ${secs} s and more at 40 m/s, 25 m over the spot, always looking ahead. In one of 90 m the same places come back after
 *  14 s, so a page that is kept is never loaded twice; with `--radius 400` nearly all that one comes to is new, as in a real flight. */
function round([cx, cz]: [number, number], [x, y, z]: number[]) {
  const r = Number(o.radius), lap = (2 * Math.PI * r) / 40, steps = 48;
  const poses = Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI;
    return [(i / steps) * lap, cx, cz, x! + r * (Math.cos(a) - 1), y! + 25, z! - r * Math.sin(a), a, -0.15];
  });
  return { name: "round", poses, laps: 50, lapSeconds: lap };
}

/** Straight through the middle of the world from one corner towards the other, at 40 m/s and 40 m up: three minutes are 7.2 km. */
function straight(seconds: number) {
  const CELL = 562.5, side = (40 * seconds) / Math.SQRT2;
  const poses = Array.from({ length: seconds + 1 }, (_, t) => {
    const at = (t / seconds - 0.5) * side, cell = Math.round(at / CELL);
    return [t, cell, cell, at - cell * CELL, 40, at - cell * CELL, -0.75 * Math.PI, -0.15];
  });
  return { name: "straight", poses, laps: 1, lapSeconds: seconds };
}

/** `results()` of web/README.md, as far as `say` reads it. */
interface Numbers { frames: Record<string, any>; stream: Record<string, any>; memory: Record<string, number>; pools: string; width: number; height: number; device_losses: number; gpu_errors: number }
/** `kbEach` and `writesEach`: what went to the card for each picture, and in how many calls. */
interface Step { what: string; from: number; to: number; fps?: number; numbers?: Numbers; kbEach?: number; writesEach?: number; series?: Record<string, number[]>; yard?: { page: number[][]; worker: number[][] } | null }
/** What the loading screen counts: pictures sent, shaders made, bytes sent to the card and more. */
interface Counts { frames: number; shaders: number; warming: number; compiling: number; waiting: number; pages: number; sentBytes: number;
  /** On foot: held for want of ground. And where, in metres of the world. */
  waits?: number; x?: number; z?: number }
const steps: Step[] = [], notes: string[] = [], line: (Counts & { at: number })[] = [];
let opened = 0;

/** The page's numbers since the last reset. Of the frames that came late only the worst five. */
const READ = "(() => { const r = engine2.results(true); r.gaps = r.gaps.sort((a, b) => b.gap_ms - a.gap_ms).slice(0, 5); return r; })()";
/** The times of the last pictures, each by itself: when its frame began, when it was sent, when the card was done. */
const SERIES = "(() => { const s = engine2.results().series, out = {}; for (const k of ['raf_ms', 'start_ms', 'cpu_ms', 'submit_ms', 'done_ms', 'in_flight']) out[k] = s[k].slice(-200); return out; })()";
/** The same bit of work once a second, on the page's thread and in a worker of its own: a slow phone looks different from a
 *  slow engine. Each takes about a millisecond on an iPhone 13 that has rested. */
const YARD = `(() => {
  const work = () => { const t = performance.now(); let x = 1; for (let i = 0; i < 400000; i++) x = Math.imul(x ^ i, 16777619); return [performance.now() - t, x]; };
  const yard = window.yard = { page: [], worker: [] };
  setInterval(() => yard.page.push([performance.timeOrigin + performance.now(), work()[0]]), 1000);
  const w = new Worker(URL.createObjectURL(new Blob(["const work = " + work + "; setInterval(() => postMessage(work()[0]), 1000);"], { type: "text/javascript" })));
  w.onmessage = (e) => yard.worker.push([performance.timeOrigin + performance.now(), e.data]);
})(), 1`;

async function tour(page: Page, origin: string, at: Record<string, [number, number]>) {
  await page.before(BEFORE);
  // A phone has the low graphics by itself. Here the page has what it's told and nothing more.
  const low = /(^|&)low\b/.test(o.query) ? "" : "&low=0", url = `${origin}/?menu=0${low}${o.query ? `&${o.query}` : ""}`;
  opened = Date.now();
  const step = async <T>(what: string, run: () => Promise<T>) => {
    const s: Step = { what, from: Date.now(), to: 0 };
    steps.push(s);
    try { return await run(); } finally { s.to = Date.now(); console.log(`${((s.from - opened) / 1000).toFixed(1).padStart(6)} s  ${what}  ${((s.to - s.from) / 1000).toFixed(1)} s`); }
  };
  /** Looks now and then whether it's still the same page: Safari and the engine both load a page again by themselves.
   *  Not by `performance.timeOrigin`: Safari works it out anew for each question, some milliseconds apart. */
  const still = async () => {
    const n = await page.ask<Counts | null>(`window.sameVisit !== true ? null : (() => {
      const n = window.loadingScreen?.counts?.() ?? {}, p = window.engine2?.progress?.();
      return p ? { ...n, waits: p.solidWaits, x: p.cell[0] * 562.5 + p.at[0], z: p.cell[1] * 562.5 + p.at[2] } : n;
    })()`);
    if (!n) throw new Gone("the page was loaded again");
    if (n.frames !== undefined) line.push({ ...n, at: Date.now() });
  };
  const until = async (test: string, ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
      await still();
      if (await page.ask<boolean>(`!!(${test})`)) return true;
    }
    return false;
  };
  const wait = async (ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await still()) await sleep(Math.min(1000, end - Date.now())); };
  const measure = async (what: string, ms: number) => {
    // The page's own `fps` begins only when all of the world is there, so the pictures are counted here.
    const count = "(({ frames, sentBytes, writes }) => [frames, performance.now(), sentBytes ?? 0, writes ?? 0])(engine2.progress())";
    await page.ask("engine2.reset(), 1");
    const a = await page.ask<number[]>(count);
    await step(what, () => wait(ms));
    const b = await page.ask<number[]>(count), n = await page.ask<Numbers>(READ, 30_000);
    const drawn = Math.max(1, b[0]! - a[0]!);
    const series = await page.ask<Record<string, number[]>>(SERIES, 30_000).catch(() => undefined);
    const yard = await page.ask<{ page: number[][]; worker: number[][] }>("window.yard ? { page: yard.page.slice(-40), worker: yard.worker.slice(-40) } : null").catch(() => null);
    Object.assign(steps.at(-1)!, { series, yard, fps: drawn / (b[1]! - a[1]!) * 1000, numbers: n, kbEach: (b[2]! - a[2]!) / drawn / 1024, writesEach: (b[3]! - a[3]!) / drawn });
  };
  /** Taken by the phone itself, so the page does nothing for it. Apple's own tool loses its line now and then; the one
   *  that reads the memory doesn't, but it takes longer. */
  const shoot = async (name: string) => {
    const file = join(out, `${name}.png`), failed_: string[] = [];
    const tools = [["xcrun", "devicectl", "device", "capture", "screenshot", "--device", udid, "--destination", file],
      ["uvx", "--python", ">=3.11", "--from", "pymobiledevice3", "pymobiledevice3", "developer", "dvt", "screenshot", file, "--udid", udid]];
    for (const [tool, ...args] of [...tools, ...tools]) {
      const why = await new Promise<string>((ok) => {
        execFile(tool!, args, { timeout: 20_000 }, (e, _, err) => ok(e ? /error.*/i.exec(err.replaceAll(udid, ""))?.[0].slice(0, 160) || "no answer in 20 s" : existsSync(file) ? "" : "it left no file"));
      });
      if (!why) return;
      failed_.push(`${tool}: ${why}`);
      await still();
    }
    notes.push(`no picture ${name}: ${failed_.join("; ")}`);
  };
  const key = (code: string) => page.ask(`for (const t of ["keydown", "keyup"]) document.body.dispatchEvent(new KeyboardEvent(t, { code: "${code}", bubbles: true, cancelable: true })); 1`);

  if (o.empty) {
    // What the page keeps of the world, and only that: its settings stay. The tab shows an empty text of ours by now, so
    // no engine holds the files.
    await page.ask(`window.sameVisit = true, (async () => {
      const top = await navigator.storage.getDirectory();
      for (const name of await Array.fromAsync(top.keys())) await top.removeEntry(name, { recursive: true });
      for (const name of await caches.keys()) await caches.delete(name);
      return "yes";
    })().then((r) => { window.emptied = r; }, (e) => { window.emptied = String(e); }), 1`);
    await until("window.emptied", 30_000);
    const emptied = await page.ask<string>("window.emptied ?? 'no answer in 30 s'");
    if (emptied !== "yes") throw new Error(`the store couldn't be emptied: ${emptied}`);
  }
  await step("open", () => page.open(url));
  await page.ask("window.sameVisit = true");
  const flies = await step("start", () => until("window.engine2?.canFly?.()", Number(o.start) * 1000));
  await page.ask(YARD);
  if (o.empty && flies) {
    await page.ask("engine2.ready.then(() => { window.isSharp = true; }, () => {}), 1");
    if (!await step("sharp", () => until("window.isSharp", 120_000))) notes.push("not all was there after another 120 s");
  }
  if (!flies) {
    notes.push(`it could not be flown within ${o.start} s: ${await page.ask<string>("(document.getElementById('loading')?.innerText ?? document.body.innerText).slice(0, 6000)")}`);
    await shoot("start");
    return;
  }
  for (const zone of zones) {
    const eye = o.eye.split(";").find((e) => e.startsWith(`${zone}=`))?.slice(zone.length + 1).split(",").map(Number);
    if (eye && (eye.length !== 7 || eye.some(Number.isNaN))) throw new Error(`--eye wants 7 numbers for ${zone}: cell x and z, x, y, z, yaw, pitch`);
    const cell = eye ? eye.slice(0, 2) as [number, number] : at[zone], spot = eye?.slice(2) ?? SPOTS[zone];
    if (!cell || !spot) throw new Error(`no zone ${zone}`);
    const go = `engine2.pose(${JSON.stringify([0, ...cell, ...spot])}).catch(() => {}), 1`;
    await page.ask(go);
    await sleep(500);
    if (!await step(`${zone}: go`, () => until("engine2.canFly()", 60_000))) notes.push(`${zone}: not ready to fly after 60 s`);
    // Until nothing new has come onto the card for 3 s. `waiting` says nothing: small pools always want more than they hold.
    await page.ask("window.lastCopy = [-1, 0], 1");
    const isQuiet = "(() => { const n = engine2.results(true).stream.copied, l = window.lastCopy; if (n !== l[0]) window.lastCopy = [n, performance.now()]; return n === l[0] && performance.now() - l[1] > 3000; })()";
    if (!await step(`${zone}: settle`, () => until(isQuiet, Number(o.wait) * 1000))) notes.push(`${zone}: still loading after ${o.wait} s, so what follows was measured while it did`);
    if (does.includes("stand")) await measure(`${zone}: stand`, secs * 1000);
    await shoot(zone);
    if (does.includes("fly")) {
      await page.ask(`engine2.play(${JSON.stringify(round(cell, spot))}).catch(() => {}), 1`);
      await measure(`${zone}: fly`, secs * 1000);
      await shoot(`${zone}-fly`);
      await page.ask("engine2.stop(), 1");
    }
    if (does.includes("line")) {
      // Half a minute more than is measured, so that it never ends too early.
      const line = straight(secs + 30);
      await page.ask(`engine2.pose(${JSON.stringify(line.poses[0])}).catch(() => {}), 1`);
      await sleep(8000);
      await page.ask(`engine2.play(${JSON.stringify(line)}).catch(() => {}), 1`);
      await sleep(1000);
      await measure(`${zone}: line fly`, secs * 1000);
      await shoot(`${zone}-line`);
      await page.ask("engine2.stop(), 1");
    }
    // The same flight again and again in the same page, each time with something else: `engine2.testMode`. One whose name begins
    // with `stand` stays where it is.
    for (const trial of o.trials ? o.trials.split(";") : []) {
      const [name, what] = [trial.replace(/=.*/, ""), trial.replace(/^[^=]*=?/, "") || "{}"];
      const flight = name!.startsWith("stand") ? go : `engine2.play(${JSON.stringify(round(cell, spot))}).catch(() => {}), 1`;
      await page.ask(`engine2.testMode(${what}), ${flight}`);
      await sleep(500);
      await measure(`${zone}: ${name}`, secs * 1000);
      await page.ask("engine2.stop(), engine2.testMode({}), 1");
    }
    if (does.includes("walk")) {
      await page.ask(go);
      await sleep(1000);
      await key("KeyF");
      if (!await step(`${zone}: feet`, () => until("engine2.progress().way === 2 && engine2.progress().solidHere", 15_000))) notes.push(`${zone}: walking didn't begin`);
      await page.ask("engine2.push(0, 1), 1");
      await measure(`${zone}: walk`, secs * 1000);
      await page.ask("engine2.push(0, 0), 1");
      await shoot(`${zone}-walk`);
      await key("KeyF");
    }
  }
}

const most = (rows: Sample[], from: number, to: number) => Math.round(rows.filter((r) => r.at >= from && r.at <= to).reduce((m, r) => Math.max(m, r.mb), 0));

function mean(all: (number | undefined)[]): number | undefined {
  const some = all.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  return some.length ? some.reduce((a, b) => a + b, 0) / some.length : undefined;
}

function say(memory: Memory, end: string): string {
  const heads = ["at s", "takes", "fps", "gap95", "cpu50", "M tri", "page", "card", "page%", "card%", "chip%", "yard"];
  const lines = [`${o.name}: ${end || "to its end"}`, `${"".padEnd(20)}${heads.map((h) => h.padStart(7)).join("")}   (ms; most MB in the step; percent of a core, of the graphics chip; the yardstick's ms in its worker)`];
  const f = (v: number | undefined, d = 1) => (typeof v === "number" ? v.toFixed(d) : "").padStart(7);
  for (const s of steps) {
    const n = s.numbers?.frames;
    const during = <T extends { at: number }>(rows: T[], of: (r: T) => number | undefined) => mean(rows.filter((r) => r.at > s.from + 1000 && r.at <= s.to).map(of));
    lines.push(`${s.what.padEnd(20)}${f((s.from - opened) / 1000)}${f((s.to - s.from) / 1000)}${f(s.fps)}${f(n?.gap_ms.p95)}${f(n?.cpu_ms.p50)}${f(n && n.triangles.p50 / 1e6, 2)}${f(most(memory.page, s.from, s.to + 500), 0)}${f(most(memory.card, s.from, s.to + 500), 0)}${f(during(memory.page, (r) => r.cpu), 0)}${f(during(memory.card, (r) => r.cpu), 0)}${f(during(memory.busy, (r) => r.chip), 0)}${f(mean((s.yard?.worker ?? []).filter((y) => y[0]! > s.from).map((y) => y[1])), 2)}`);
  }
  const measured = steps.filter((s) => s.numbers), last = measured.at(-1)?.numbers;
  if (last) {
    const mb = (bytes: number | undefined) => `${Math.round((bytes ?? 0) / 1e6)} MB`;
    lines.push(`${last.pools}; canvas ${last.width} x ${last.height}, picture ${last.stream.picture}, detail ${last.stream.detail}; losses ${last.device_losses}, errors ${last.gpu_errors}`);
    lines.push(`the page asked for: pools ${mb(last.memory.pool_bytes)}, targets ${mb(last.memory.target_bytes)}, wasm ${mb(last.memory.wasm_bytes)}`);
    // Where a frame's time on our own thread goes, in the slowest step.
    const slow = measured.sort((a, b) => b.numbers!.frames.cpu_ms.p50 - a.numbers!.frames.cpu_ms.p50)[0]!;
    lines.push(`${slow.what}, ms of a frame: ${Object.entries<any>(slow.numbers!.frames.cpu_parts_ms).map(([part, v]) => `${part} ${v.p50?.toFixed(1)}`).join(", ")}`);
  }
  if (memory.power.length) {
    lines.push(`the whole phone, at s: W, W into its battery, s of charging less for heat: ${memory.power.map((p) => `${((p.at - opened) / 1000).toFixed(0)}: ${p.load.toFixed(1)}, ${p.battery.toFixed(1)}, ${p.hot}`).join("; ")}; charge ${memory.power.at(-1)!.charge} %`);
  }
  for (const s of steps.filter((s) => s.what.endsWith(": walk"))) {
    const seen = line.filter((n) => n.at >= s.from && n.at <= s.to && n.x !== undefined), held = seen.filter((n) => n.waits).length;
    const metres = seen.slice(1).reduce((m, n, i) => m + Math.hypot(n.x! - seen[i]!.x!, n.z! - seen[i]!.z!), 0);
    lines.push(`${s.what}: ${metres.toFixed(0)} m, held for want of ground in ${held} of ${seen.length} looks, one a second`);
  }
  // How it goes on, at most twenty lines of it.
  const every = Math.max(1, Math.ceil(line.length / 20)), some = line.filter((_, i) => i % every === 0 || i === line.length - 1);
  lines.push("", `${["at s", "fps", "shaders", "warming", "making", "pages", "sent MB", "page MB", "card MB"].map((h) => h.padStart(8)).join("")}`);
  some.forEach((n, i) => {
    const was = some[i - 1] ?? n, near = (rows: Sample[]) => rows.reduce<Sample | undefined>((m, r) => (r.at <= n.at + 250 ? r : m), undefined)?.mb ?? 0;
    lines.push([(n.at - opened) / 1000, (n.frames - was.frames) / Math.max(0.001, (n.at - was.at) / 1000), n.shaders, n.warming, n.compiling + n.waiting, n.pages, n.sentBytes / 1e6, near(memory.page), near(memory.card)]
      .map((v, k) => v.toFixed(k < 2 ? 1 : 0).padStart(8)).join(""));
  });
  return [...lines, ...notes].join("\n");
}

const site = served();
if (!site) throw new Error("nothing is served: node tools/iphone/serve.ts");
if (!process.env.WS_PHONE_JOB) {
  const queue = process.env.PHONE_QUEUE;
  if (!queue) throw new Error("PHONE_QUEUE has to name the program that keeps the phone's queue: nobody takes the phone past it");
  const r = spawnSync(process.execPath, [queue, "submit", "--base", `${site.origin}/`, "--max-hold", "12", "--", import.meta.filename, ...process.argv.slice(2).filter((a, i, all) => a !== "--out" && all[i - 1] !== "--out"), "--out", out],
    { stdio: "inherit", env: { WS_LANE_NAME: "engine2-iphone", WS_PHONE_PRIORITY: "other", ...process.env } });
  process.exit(r.status ?? 1);
}

mkdirSync(out, { recursive: true });
const udid = phone(), began = Date.now();
// The first page of a new Safari is ours already, though an empty one: the page that is measured stays in its process.
// It asks for the card, so that the graphics process is there before anybody looks for it.
openSafari(udid, `${site.origin}/robots.txt`);
const inspector = await connect(udid);
let page = await inspector.page(site.origin);
await page.ask("navigator.gpu?.requestAdapter(), 1").catch(() => {});
const memory = watchMemory(udid, out, 700, (why) => page.died(why));
for (const until = Date.now() + 15_000; Date.now() < until && !(memory.now().page.length && memory.now().card.length); ) await sleep(250);
let end = "", failed = false;
try {
  await tour(page, site.origin, cells(resolve(ROOT, "out/world/world.wsworld")));
} catch (e) {
  if (e instanceof Gone) end = `ENDED in "${steps.at(-1)?.what}", ${((Date.now() - opened) / 1000).toFixed(0)} s after opening: ${e.message}`;
  else { end = `the tool stopped: ${(e as Error).message}`; failed = true; }
}
const console_ = page.console, made = await page.ask<unknown[]>("window.made").catch(() => []);
page.close();
inspector.stop();
const all = await memory.stop();
if (end) notes.push(...all.said.filter((l) => /exceeded mem limit|killing_highwater/.test(l)), ...ended(udid, began));
const text = say(all, end);
writeFileSync(join(out, "run.json"), JSON.stringify({ name: o.name, query: o.query, end, opened, steps, notes, console: console_, line, made, memory: all }, null, 1));
writeFileSync(join(out, "run.txt"), `${text}\n`);
console.log(`\n${text}\n${out}`);
process.exit(failed ? 1 : 0);
