// Rides along in the page as anybody gets it: real time and its own steering of detail, but without
// a window. So it can't tell how frames reach the screen, and Chrome draws 60 a second, not 120.
// Notes at every frame how fine it draws, and can make a movie of it.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { LoadMeter, type LoadSample } from "./mac.ts";
import { CELL, type Scenario } from "./scenario.ts";
import { withLongLog } from "./control.ts";
import { poseAt } from "./popfly.ts";
import type { Steps } from "./steps.ts";
import { type Fill, type Held, heldBy, NAMES, POOLS } from "./limits.ts";

export interface Leg { name: string; from: number; to: number; /** The camera stands still. */ rest?: boolean; /** A film of it is searched for pops. */ look?: boolean }
/** Numbers of results(true).stream that are noted; null where the build has no such count. */
const NOTED = ["detail", "copy_detail", "triangles_most", "late", "late_after", "late_px", "left_out", "lists_full", "crowded", "crowded_from", "loosened_frames", "clusters_seen", "copies_seen", "waiting", "picture",
  "full.pages", "full.nodes", "full.entries", "full.finer", "full.textures", "clusters_looked_at", "brain.view_tris_most", "brain.pages_needed", "brain.pages_spare", "brain.margin", "full.view", "brain.view_tris", "brain.queued", "brain.easing", "brain.want_left"] as const;
type Row = { t: number } & Record<(typeof NOTED)[number], number | null>;
export interface Moves { lowest: number; mean: number; highest: number; /** Frames a second in which it changed. */ changes: number; /** How often a second it turned from finer to coarser or back. */ turns: number; /** Halvings and doublings it went through in a second. */ doublings: number }
export interface LegReport { name: string; seconds: number; detail: Moves; copies: Moves; /** The picture's size as a part of the screen's; null if the page doesn't say. */ picture: Moves | null; /** What held detail down. */ held: Held; gpu: { p50: number; p95: number } | null; /** Pictures drawn in a second. */ fps: number; /** Pictures skipped, because the card was behind. */ skipped: number; late: number | null; after: number | null; px: number | null; leftOut: number }
export interface RideReport { url: string; build: string; scenario: string; size: string; legs: LegReport[]; all: LegReport; verdict: Mark[]; page: PageSays; load: LoadSample[]; rows: Row[]; frames: Frame[] }
/** One turn of the drawing worker. `skipped`: it drew nothing, because the card was too far behind. */
export interface Frame { t: number; gpu: number; triangles: number | null; skipped?: boolean }
/** The bit in the page's `flags` of a picture that was skipped. */
export const SKIPPED = 16;
/** What was drawn and what was skipped between two moments. */
export function drawnIn(frames: Frame[], from: number, to: number): { drawn: number; skipped: number } {
  const inside = frames.filter((f) => f.t >= from && f.t < to), skipped = inside.filter((f) => f.skipped).length;
  return { drawn: inside.length - skipped, skipped };
}

/** What the page says about itself at the end, so that a ride that stops drawing can be explained. */
export interface PageSays { state: string; error: string; device_lost: string; device_losses: number; gpu_errors: number; times_hidden: number; visible: string; crashed: string | null; /** What became of Chrome's graphics process during the ride; empty if it is still the same one. */ graphics?: string; /** The last answers of a page that went away, twice a second. */ before?: string; console: string[] }
const SAYS = `(() => { const r = engine2.results(true); return { state: engine2.state?.() ?? "", error: r.error ?? "", device_lost: r.device_lost ?? "", device_losses: r.device_losses ?? 0, gpu_errors: r.gpu_errors ?? 0, times_hidden: r.times_hidden ?? 0, visible: document.visibilityState }; })()`;

/** The page's clock in seconds, its own frames until then, and the engine's. */
export type Beat = [number, number, number];
/** Which of the two stood still at the end of a ride that broke off: the page's own frames or only the engine's. */
export function lastBeats(seen: Beat[], seconds = 8): string {
  const end = seen.at(-1);
  if (!end) return "the page never answered during the ride";
  const late = seen.filter((b) => b[0] >= end[0] - seconds);
  return `the last ${(end[0] - late[0][0]).toFixed(1)} s it answered, frames of the page / of the engine: ${late.slice(1).map((b, i) => `${b[1] - late[i][1]}/${b[2] - late[i][2]}`).join(", ")}`;
}

/** Whether pictures kept coming: by the engine's own frames, and by the page's. */
/** The page can only guess whether the graphics process ended. Its number tells. */
export const became = (had: number, has: number) => (!had || !has ? "Chrome doesn't name its graphics process" : had === has ? "" : `Chrome's graphics process ended: it was ${had} and is ${has} now`);
export function judgeDrawing(engine: number[], page: number[], end: number, says: PageSays): Mark[] {
  const gap = (t: number[]) => { let most = { s: 0, at: 0 }, last = 0; for (const x of [...t, end]) { if (x - last > most.s) most = { s: x - last, at: last }; last = x; } return most; };
  const e = gap(engine), p = gap(page), bad = [says.crashed, says.graphics, says.error, says.device_lost, says.device_losses && `${says.device_losses} device losses`, says.gpu_errors && `${says.gpu_errors} WebGPU errors`, says.times_hidden && `hidden ${says.times_hidden} times`].filter(Boolean);
  return [
    { name: "Pictures kept coming", ok: e.s < 1 && p.s < 1, detail: `longest wait ${e.s.toFixed(2)} s for the engine (at ${e.at.toFixed(1)} s), ${p.s.toFixed(2)} s for the page (at ${p.at.toFixed(1)} s)` },
    { name: "The page is well", ok: !bad.length, detail: bad.join("; ") || "no lost card, no errors, never hidden" },
  ];
}

/** What detail has to do for nobody to see it move. */
export const MARKS = { lowest: 0.5, /** The error at full detail (`Config::limit_px`), how much of it may go in a second when detail comes back, and the size of one step of detail. */ px: 1.7, pxPerSecond: 0.8, grain: 0.05, /** Detail that came back mustn't fall by so much again within so many seconds, unless the camera got so many metres away. */ swing: 0.03, within: 10, elsewhere: 200, /** Seconds in which it may still find its measure. */ start: 3, settle: 2, atRest: 0.005, /** Metres: nearer than this every zone has its models. */ near: 1000 };
export interface Mark { name: string; ok: boolean; detail: string; /** Told and not judged. */ info?: true }

/** Times at which it fell below `lowest`, having been back above 0.9 of its best since the last. */
export function collapses(rows: { t: number; v: number }[], lowest = MARKS.lowest): number[] {
  const at: number[] = [];
  let low = false;
  for (const { t, v } of rows) { if (!low && v < lowest) { low = true; at.push(t); } else if (low && v > 0.9) low = false; }
  return at;
}
/** The largest fall from the best before it, as a share of that. Standing still, detail may come back but not go. */
export function fallen(v: number[]): number {
  let best = 0, most = 0;
  for (const x of v) { best = Math.max(best, x); if (best > 0) most = Math.max(most, 1 - x / best); }
  return most;
}
/** The largest change within one second, as a share of what it was, and when it began. */
export function fastest(rows: { t: number; v: number }[]): { change: number; at: number } {
  let worst = { change: 0, at: 0 }, to = 0;
  for (let i = 0; i < rows.length; i++) {
    let lo = rows[i].v, hi = lo;
    for (to = i; to < rows.length && rows[to].t <= rows[i].t + 1; to++) { lo = Math.min(lo, rows[to].v); hi = Math.max(hi, rows[to].v); }
    const change = 1 - lo / hi;
    if (change > worst.change) worst = { change, at: rows[i].t };
  }
  return worst;
}

type Curve = { t: number; v: number }[];
/** Pixels of error that go within one second, at most, and when. Detail 1 is an error of 1.7 px, detail 0.5 of 3.4. */
export function sharpens(rows: Curve): { px: number; at: number } {
  let worst = { px: 0, at: 0 };
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length && rows[j].t <= rows[i].t + 1; j++) {
    const px = MARKS.px / rows[i].v - MARKS.px / rows[j].v;
    if (px > worst.px) worst = { px, at: rows[i].t };
  }
  return worst;
}
/** Times at which detail fell again soon after it had come back, near the same place. */
export function swings(rows: Curve, place: (t: number) => readonly number[] = () => [0, 0, 0]): { at: number; fell: number }[] {
  const out: { at: number; fell: number }[] = [];
  let low = Infinity, top: Curve[number] | null = null;
  for (const r of rows) {
    if (top && r.v > top.v) top = r;   // when it got there, not when it left
    else if (top && r.v === top.v) continue;
    else if (top && top.v - r.v > MARKS.swing) {
      const [a, b] = [place(top.t), place(r.t)];
      if (r.t - top.t <= MARKS.within && Math.hypot(...a.map((x, i) => x - b[i])) < MARKS.elsewhere) out.push({ at: r.t, fell: top.v - r.v });
      top = null; low = r.v;
    }
    low = Math.min(low, r.v);
    if (!top && r.v - low > MARKS.swing) top = r;
  }
  return out;
}

/** `place`: where the camera is, in metres. */
export function judgeRide(rows: Row[], legs: Leg[], place?: (t: number) => readonly number[]): Mark[] {
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => { marks.push({ name, ok, detail }); };
  for (const [what, name] of [["copies of models", "copy_detail"], ["land", "detail"]] as const) {
    if (rows.some((r) => r[name] === null)) { add(`Detail of ${what}`, false, "the page doesn't say"); continue; }
    const v = rows.map((r) => ({ t: r.t, v: r[name]! })), falls = collapses(v), later = v.filter((r) => r.t >= MARKS.start), most = fastest(later), back = sharpens(later), again = swings(later, place);
    add(`Collapses of ${what}`, !falls.length, falls.length ? `${falls.length} times below ${MARKS.lowest}, at ${falls.map((t) => t.toFixed(1)).join(", ")} s` : `never below ${MARKS.lowest}`);
    add(`Coming back of ${what}`, back.px <= MARKS.pxPerSecond + MARKS.grain, `the error goes down by at most ${back.px.toFixed(2)} px in a second${back.px ? `, from ${back.at.toFixed(1)} s` : ""} (allowed: ${MARKS.pxPerSecond})`);
    add(`Swinging of ${what}`, !again.length, again.length ? `${again.length} times it came back and fell again: ${again.map((s) => `by ${(100 * s.fell).toFixed(0)} points at ${s.at.toFixed(1)} s`).join(", ")}` : `never fell by over ${100 * MARKS.swing} points within ${MARKS.within} s of coming back`);
    marks.push({ name: `Speed of ${what}`, ok: true, info: true, detail: `at most ${(most.change * 100).toFixed(1)}% in a second, up or down${most.change ? `, from ${most.at.toFixed(1)} s` : ""}` });
    for (const l of legs.filter((l) => l.rest)) {
      const still = v.filter((r) => r.t >= l.from + MARKS.settle && r.t < l.to).map((r) => r.v), fall = fallen(still);
      add(`At rest, ${l.name}: ${what}`, still.length > 0 && fall <= MARKS.atRest, still.length ? `from ${still[0].toFixed(2)} to ${still.at(-1)!.toFixed(2)} while the camera stood still, and fell by ${(fall * 100).toFixed(1)}%` : "no frames");
    }
  }
  // lists_full only goes up, left_out is of one frame; crowded is what a newer build leaves out on purpose, and from how far.
  const lost = rows.filter((r, i) => (r.left_out ?? 0) > 0 || (i > 0 && r.lists_full! > rows[i - 1].lists_full!)), most = Math.max(0, ...rows.map((r) => r.left_out ?? 0));
  add("Everything was drawn", !lost.length && rows[0].lists_full !== null, rows[0].lists_full === null ? "the page doesn't say" : lost.length ? `up to ${most} things left out of one picture, first at ${lost[0].t.toFixed(1)} s, last at ${lost.at(-1)!.t.toFixed(1)} s` : "nothing left out");
  const short = rows.filter((r) => (r.crowded_from ?? 0) > 0), nearest = Math.min(...short.map((r) => r.crowded_from!));
  if (rows[0].crowded_from !== null) add("Zones without all their models", !short.length || nearest >= MARKS.near, short.length ? `in ${(short.length / rows.length * 100).toFixed(1)}% of frames, from ${nearest.toFixed(0)} m at the nearest (allowed from ${MARKS.near} m)` : "none");
  return marks;
}

export function moves(v: number[], seconds: number): Moves {
  let changes = 0, turns = 0, doublings = 0, way = 0;
  for (let i = 1; i < v.length; i++) {
    if (v[i] === v[i - 1]) continue;
    changes++; doublings += Math.abs(Math.log2(v[i] / v[i - 1]));
    const now = Math.sign(v[i] - v[i - 1]);
    if (way && now !== way) turns++;
    way = now;
  }
  const s = Math.max(seconds, 1e-9);
  return { lowest: Math.min(...v), highest: Math.max(...v), mean: v.reduce((a, b) => a + b, 0) / v.length, changes: changes / s, turns: turns / s, doublings: doublings / s };
}

const HOW = `(() => { const names = ${JSON.stringify(NOTED)}, rows = window.__ride = []; let on = true; window.__rideStop = () => { on = false; };
  const look = () => { if (!on) return; const s = engine2.results(true).stream; rows.push([performance.now(), ...names.map((n) => n.split(".").reduce((o, k) => o?.[k], s) ?? null)]); requestAnimationFrame(look); }; look(); })()`;

export async function ride(o: { url: string; scenario: Scenario; legs: Leg[]; movie: boolean; folder: string; steps: Steps; width: number; height: number }): Promise<RideReport> {
  const { steps } = o, chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: ["--force-color-profile=srgb", SHARP] }));
  mkdirSync(o.folder, { recursive: true });
  try {
    await steps.within(`opening ${o.url}`, 240, async () => {
      await chrome.exactSize(o.width, o.height);
      await chrome.goto(withLongLog(o.url));
      if (!await chrome.waitFor("!!window.engine2", 20_000)) throw new Error("the page has no window.engine2");
      await chrome.evaluate("engine2.ready", 200_000);
    });
    const build = await chrome.evaluate<string>(`(async () => { const file = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.endsWith(".wasm")) ?? "client_bg.wasm";
      return new Uint8Array(await crypto.subtle.digest("SHA-256", await (await fetch(file)).arrayBuffer())).toHex().slice(0, 12); })()`);
    await steps.within("going to the start", 130, () => chrome.evaluate(`engine2.pose(${JSON.stringify([0, ...o.scenario.poses[0].slice(1)])})`, 120_000));
    await sleep(2000);
    await chrome.evaluate("engine2.reset()");   // or the leap to the start counts as the ride's
    await sleep(4000);                          // it settles before it writes frames down again
    const meter = new LoadMeter(), load = [await meter.sample(0)];
    const pictures: { at: number; file: string }[] = [], temp = join(o.folder, "frames");
    if (o.movie) {
      mkdirSync(temp, { recursive: true });
      chrome.cdp.on("Page.screencastFrame", (p: any) => {
        void chrome.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
        const file = join(temp, `${String(pictures.length).padStart(5, "0")}.jpg`);
        writeFileSync(file, Buffer.from(p.data, "base64")); pictures.push({ at: p.metadata.timestamp, file });
      });
      await chrome.send("Page.startScreencast", { format: "jpeg", quality: 75, maxWidth: 960, maxHeight: 640, everyNthFrame: 2 });
    }
    steps.say(`riding ${o.scenario.name}, ${o.scenario.lapSeconds.toFixed(0)} s`);
    const wall = Date.now() / 1000;
    await chrome.evaluate(HOW);
    const start = await chrome.evaluate<number>(`(() => { window.__rideDone = null; const t = performance.now(); engine2.play(${JSON.stringify(o.scenario)}).then(() => { window.__rideDone = "done"; }, (e) => { window.__rideDone = String(e); }); return t; })()`);
    const graphics = async () => (await chrome.processes().catch(() => [])).find((p) => p.type === "GPU")?.id ?? 0, had = await graphics();
    // A page that loads itself again has forgotten the ride, so its last answers are kept here.
    const seen: Beat[] = [], watch = setInterval(() => void chrome.evaluate<Beat | null>(`window.__ride ? (() => { const f = engine2.results(true).frames; return [performance.now() / 1000, __ride.length, f.first + f.count - f.skipped]; })() : null`, 5000).then((b) => { if (b) seen.push(b); }, () => {}), 500);
    const done = await steps.within("riding", o.scenario.lapSeconds + 60, () => chrome.waitFor<string>(`window.__rideDone === undefined ? "the page loaded itself again" : window.__rideDone`, (o.scenario.lapSeconds + 40) * 1000, 500)).finally(() => clearInterval(watch));
    const says: PageSays = { state: "?", error: "the page doesn't answer", device_lost: "", device_losses: 0, gpu_errors: 0, times_hidden: 0, visible: "?", ...await chrome.evaluate<Partial<PageSays>>(SAYS, 15_000).catch(() => ({})), crashed: chrome.crashed, graphics: became(had, await graphics()), ...(done === "done" ? {} : { before: lastBeats(seen) }), console: chrome.console.map((l) => `${l.level}: ${l.text}`) };
    writeFileSync(join(o.folder, "page.json"), JSON.stringify(says, null, 1));
    if (done !== "done") throw new Error(`the ride broke off: ${done}; the page said ${JSON.stringify(says).slice(0, 600)}`);
    if (o.movie) await chrome.send("Page.stopScreencast");
    load.push(await meter.sample((Date.now() / 1000 - wall)));
    const got = await chrome.evaluate<{ rows: (number | null)[][]; raf: number[]; gpu: number[]; triangles: number[]; flags: number[]; width: number; height: number }>(`(() => { __rideStop(); const r = engine2.results(); return { rows: __ride, raf: r.series?.raf_ms ?? [], gpu: r.series?.gpu_ms ?? [], triangles: r.series?.triangles ?? [], flags: r.series?.flags ?? [], width: r.width, height: r.height }; })()`, 60_000);
    const rows = got.rows.map(([t, ...v]) => ({ t: (t! - start) / 1000, ...Object.fromEntries(NOTED.map((n, i) => [n, v[i]])) }) as Row).filter((r) => r.t >= 0 && r.t <= o.scenario.lapSeconds);
    const frames = got.raf.map((t, i) => ({ t: (t - start) / 1000, gpu: got.gpu[i], triangles: got.triangles[i] ?? null, skipped: !!((got.flags[i] ?? 0) & SKIPPED) })).filter((f) => f.t >= 0 && f.t <= o.scenario.lapSeconds);
    const fill = fills(rows, frames);
    let last: Held["by"] = null;
    const parts = [...o.legs.filter((l) => rows.some((r) => r.t >= l.from && r.t < l.to)), { name: "whole ride", from: 0, to: o.scenario.lapSeconds }].map((l, i, all) => {
      const held = heldBy(fill.filter((f) => f.t >= l.from && f.t < l.to), i === all.length - 1 ? null : last);
      last = held.last;
      return leg(l, rows, frames, held);
    });
    const report: RideReport = { url: o.url, build, scenario: o.scenario.name, size: `${got.width}x${got.height}`, load, page: says, verdict: [...judgeDrawing(frames.filter((f) => !f.skipped).map((f) => f.t), rows.map((r) => r.t), o.scenario.lapSeconds, says), ...judgeRide(rows, o.legs, (t) => { const p = poseAt(o.scenario, t); return [p[1] * CELL + p[3], p[4], p[2] * CELL + p[5]]; })], rows, frames, legs: parts.slice(0, -1), all: parts.at(-1)! };
    writeFileSync(join(o.folder, "ride.json"), JSON.stringify(report));
    writeFileSync(join(o.folder, "ride.md"), told(report));
    writeFileSync(join(o.folder, "detail.svg"), graph(report, o.legs));
    if (got.width !== o.width || got.height !== o.height) steps.say("NOT the size asked for: " + report.size);
    if (o.movie && pictures.length > 1) {
      const list = pictures.map((p, i) => `file '${p.file}'\nduration ${Math.max(0.001, (pictures[i + 1]?.at ?? p.at + 0.03) - p.at).toFixed(4)}`).join("\n");
      writeFileSync(join(temp, "list.txt"), list);
      const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(temp, "list.txt"), "-vf", "fps=30,scale=960:-2", "-threads", "2", "-c:v", "libx264", "-crf", "23", "-pix_fmt", "yuv420p", join(o.folder, "ride.mp4")], { encoding: "utf8" });
      if (r.status) steps.say(`no movie: ${r.stderr.slice(0, 300)}`); else rmSync(temp, { recursive: true, force: true });
    }
    return report;
  } finally { await steps.within("closing Chrome", 15, () => chrome.close(), true); }
}

/** How full everything was in each noted frame. */
export function fills(rows: Row[], frames: Pick<Frame, "t" | "triangles">[]): Fill[] {
  let i = 0;
  return rows.map((r) => {
    while (i + 1 < frames.length && frames[i + 1].t <= r.t) i++;
    const most = r["brain.view_tris_most"], room = r.triangles_most, drawn = frames[i]?.triangles;
    return { t: r.t, detail: r.detail ?? 1, copies: r.copy_detail ?? 1, full: {
      pages: r["full.pages"], nodes: r["full.nodes"], entries: r["full.entries"], finer: r["full.finer"], textures: r["full.textures"],
      // The streamer wants a tenth of both lists free. A cluster counts as 96 triangles.
      clusters: most && r.clusters_looked_at !== null ? r.clusters_looked_at * 96 / most : null, triangles: room && drawn ? drawn / (0.9 * room) : null, view: r["full.view"] ?? null } };
  });
}

function leg(l: Leg, rows: Row[], frames: Frame[], held: Held): LegReport {
  const inside = rows.filter((r) => r.t >= l.from && r.t < l.to), seconds = l.to - l.from, gpu = frames.filter((f) => f.t >= l.from && f.t < l.to && f.gpu > 0).map((f) => f.gpu).sort((a, b) => a - b);
  if (!inside.length) throw new Error(`no frames in ${l.name}`);
  const up = (n: "late" | "late_after" | "lists_full") => (inside[0][n] === null ? null : inside.at(-1)![n]! - inside[0][n]!);
  const drew = drawnIn(frames, l.from, l.to), px = inside.map((r) => r.late_px).filter((x) => x !== null);
  return {
    name: l.name, seconds, held, detail: moves(inside.map((r) => r.detail ?? 1), seconds), copies: moves(inside.map((r) => r.copy_detail ?? 1), seconds), picture: inside[0].picture === null || inside[0].picture === undefined ? null : moves(inside.map((r) => r.picture ?? 1), seconds),
    gpu: gpu.length ? { p50: gpu[gpu.length >> 1], p95: gpu[Math.floor(gpu.length * 0.95)] } : null, fps: drew.drawn / seconds, skipped: drew.skipped,
    late: up("late"), after: up("late_after"), px: px.length ? Math.max(...px) : null, leftOut: Math.max(up("lists_full") ?? 0, ...inside.map((r) => r.left_out ?? 0)),
  };
}

export function told(r: RideReport): string {
  const f = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "-" : x.toFixed(d)), all = [...r.legs, r.all];
  const row = (l: LegReport, m: Moves) => `| ${l.name.padEnd(16)} | ${f(m.lowest)} | ${f(m.mean)} | ${f(m.changes, 1).padStart(5)} | ${f(m.turns, 1).padStart(4)} | ${f(m.doublings, 1).padStart(4)} |`;
  const table = (what: string, m: (l: LegReport) => Moves) => [`**${what}**`, "", "| Leg              | Low  | Mean | Moves | Turn | Dbl  |", "|------------------|------|------|-------|------|------|", ...all.map((l) => row(l, m(l))), ""];
  return [`# ${r.scenario} on ${r.url}`, "",
    `Build ${r.build}, ${r.size} pixels, load ${r.load.map((l) => l.load1.toFixed(0)).join(" to ")}. Headless: this says nothing about how frames reach a screen, and Chrome asks for 60 a second here, not 120.`, "",
    ...(r.page.console.length ? [`The console said: ${r.page.console.slice(0, 5).join("; ")}`, ""] : []),
    ...r.verdict.map((m) => `- ${m.info ? "told" : m.ok ? "right" : "**WRONG**"}: ${m.name}: ${m.detail}`), "",
    "Moves: frames a second in which it changed. Turn: changes of direction a second. Dbl: halvings and doublings it went through in a second.", "",
    ...table("Detail of the copies of models (copy_detail)", (l) => l.copies), ...table("Detail of the land (detail)", (l) => l.detail), ...(r.all.picture ? table("Size of the picture, as a part of the screen's (picture)", (l) => l.picture!) : []),
    "**What holds detail down.** At work: the share of the frames in which a limit was over 84% full. After: detail was low, but nothing was full any more, so it was on its way back (\"was\" names the limit before). The columns are the highest of each, in percent. Time makes the picture smaller, never the shapes coarser.", "",
    "| Leg            | Limit          | Work | After | Page | Node | Card | List |", "|----------------|----------------|-----:|------:|-----:|-----:|-----:|-----:|",
    ...all.map(({ name, held: h }) => { const p = (x?: number) => (x === undefined ? "-" : (100 * x).toFixed(0)); return `| ${name.padEnd(14)} | ${(h.by ? `${h.share ? "" : "was "}${NAMES[h.by]}` : "none").padEnd(14)} | ${p(h.share).padStart(4)} | ${p(h.after).padStart(5)} | ${p(h.most.pages).padStart(4)} | ${p(Math.max(...(Object.keys(POOLS) as (keyof typeof POOLS)[]).filter((k) => k !== "pages").map((k) => h.most[k] ?? 0))).padStart(4)} | ${p(h.most.clusters === undefined && h.most.triangles === undefined ? undefined : Math.max(h.most.clusters ?? 0, h.most.triangles ?? 0)).padStart(4)} | ${p(h.most.view).padStart(4)} |`; }), "",
    "Card: the fuller of clusters and triangles, as the card counted them. List: the same as the streamer reckons it, and that is what it steers by.",
    `Node stands for the fullest of ${Object.entries(POOLS).filter(([k]) => k !== "pages").map(([, n]) => n).join(", ")}.`, "",
    "FPS: pictures drawn in a second. Skip: those the page skipped, because the card was too far behind.", "",
    "| Leg              | Card p50 | p95   | FPS   | Skip  | Late  | After | Px    | Out |", "|------------------|----------|-------|-------|-------|-------|-------|-------|-----|",
    ...all.map((l) => `| ${l.name.padEnd(16)} | ${f(l.gpu?.p50, 1).padStart(8)} | ${f(l.gpu?.p95, 1).padStart(5)} | ${f(l.fps, 0).padStart(5)} | ${f(l.skipped, 0).padStart(5)} | ${f(l.late, 0).padStart(5)} | ${f(l.after, 0).padStart(5)} | ${f(l.px, 1).padStart(5)} | ${f(l.leftOut, 0).padStart(3)} |`), ""].join("\n");
}

/** Both details over time, on a scale of halvings, with the legs marked. */
function graph(r: RideReport, legs: Leg[]): string {
  const W = 1200, H = 420, end = r.all.seconds, x = (t: number) => (50 + (t / end) * (W - 70)).toFixed(1), y = (d: number) => (30 + Math.min(6, -Math.log2(Math.max(d, 1 / 64))) / 6 * (H - 80)).toFixed(1);
  const line = (n: "detail" | "copy_detail", colour: string) => `<polyline fill="none" stroke="${colour}" stroke-width="1.5" points="${r.rows.map((q) => `${x(q.t)},${y(q[n] ?? 1)}`).join(" ")}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif" font-size="12"><rect width="100%" height="100%" fill="#fff"/>`
    + [1, 0.5, 0.25, 0.125, 0.0625].map((d) => `<path d="M50 ${y(d)}H${W - 20}" stroke="#ddd"/><text x="8" y="${+y(d) + 4}">${d}</text>`).join("")
    + legs.map((l) => `<path d="M${x(l.from)} 30V${H - 50}" stroke="#bbb"/><text x="${+x(l.from) + 3}" y="${H - 34}" font-size="10">${l.name}</text>`).join("")
    + line("detail", "#1f77b4") + line("copy_detail", "#d62728")
    + `<text x="50" y="${H - 10}" fill="#d62728">copies of models</text><text x="170" y="${H - 10}" fill="#1f77b4">land</text><text x="230" y="${H - 10}">${r.url.replaceAll("&", "&amp;")}, ${end.toFixed(0)} s, build ${r.build}</text></svg>`;
}
