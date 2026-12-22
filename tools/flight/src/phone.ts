// Phone checks on this Mac: does the page load, draw and stream in iOS Safari (in the
// Simulator) and in WebKit, and does its code keep up when Chrome is slowed down?
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Chrome, needWindows, sleep } from "./chrome.ts";
import { helper } from "./native.ts";
import { compare, decodePng, flatness, type Picture } from "./picture.ts";
import type { Scenario } from "./scenario.ts";
import { pagePid } from "./tracer.ts";
import { Watcher, type Word } from "./watcher.ts";
import { openWebKit } from "./webkit.ts";

export const LIMIT = "The Simulator draws with this Mac's graphics chip and processor. Nothing here can show a real phone's frame rate, heat or memory limit. It only shows whether the page loads, draws and streams.";
const SLOWER = 2;

export type Answer = "yes" | "no" | "not known";
export interface PhoneResult { where: string; loads: Answer; draws: Answer; streams: Answer; notes: string[]; picture: string | null; last: Word | null }

/** Reads the answers from what the page said and from two pictures of it. */
export function read(where: string, last: Word | null, shots: Picture[], notes: string[]): Omit<PhoneResult, "picture"> {
  const started = last?.phase === "flying" || last?.phase === "done";
  const blank = shots.length > 0 && shots.every((s) => flatness(s) > 0.98);
  const [a, b] = shots;
  const moved = a && b && a.width === b.width && a.height === b.height ? compare(a, b).changed : null;
  const still = moved !== null && moved < 0.01;
  const draws: Answer = !started || !last?.progress?.frames ? "no" : moved === null ? "not known" : blank || still ? "no" : "yes";
  const streamed = last?.results?.streamed?.pages;
  const streams: Answer = !started ? "no" : streamed === undefined ? "not known" : streamed > 0 ? "yes" : "no";
  const all = [...notes];
  if (!last) all.push("the page said nothing at all");
  else {
    if (!last.secure) all.push("not a secure page, so there is no WebGPU");
    if (!last.webgpu) all.push("this browser has no WebGPU");
    else all.push(`WebGPU on the page: ${last.adapter.page}; in a worker: ${last.adapter.worker}`);
    if (!last.isolated) all.push("the page is not cross-origin isolated, so no shared memory");
    if (last.phase === "no hook") all.push("window.engine2 never appeared");
    if (last.phase === "starting") all.push("it never got to its first picture");
    if (last.why) all.push(last.why);
    if (started && blank) all.push("the picture is one flat colour");
    else if (started && still) all.push("the picture did not change while flying");
    for (const e of [...last.errors, ...(last.results?.errors ?? [])].slice(0, 5)) all.push(`error: ${e}`);
  }
  return { where, loads: started ? "yes" : "no", draws, streams, notes: all, last };
}

const simctl = (...args: string[]) => new Promise<string>((resolve, reject) => {
  execFile("xcrun", ["simctl", ...args], { encoding: "utf8", timeout: 240_000, maxBuffer: 1e8 }, (e, out, err) => (e ? reject(new Error(err.trim() || e.message)) : resolve(out)));
});

/** Waits until the page is flying (or has given up), then until it lands. */
async function watch(w: Watcher, seconds: number, shoot: () => Promise<Buffer>, patience: number): Promise<Buffer[]> {
  const shots: Buffer[] = [], until = Date.now() + patience * 1000;
  const over = () => ["done", "failed", "no hook"].includes(w.last?.phase ?? "");
  while (Date.now() < until && !over() && w.last?.phase !== "flying") await sleep(250);
  if (w.last?.phase !== "flying") {
    await sleep(2500);           // lets the last words arrive
    return [await shoot()];
  }
  await sleep(seconds * 300);
  shots.push(await shoot());
  await sleep(seconds * 400);
  shots.push(await shoot());
  const end = Date.now() + seconds * 1000 + 10_000;
  while (Date.now() < end && !over()) await sleep(250);
  return shots;
}

/** The Simulator plays sound through the Mac's speakers and has no mute of its own, and it
 *  takes 6 GB. So this Mac has one script that mutes the Mac, boots one of a few known
 *  phones and shuts it down again. Without that script the Simulator is never started. */
const LANE = process.env.SIM_LANE ?? join(homedir(), "projects/games/wildshard/engine/src/scripts/sim-lane.sh");
const PHONE = "wildshard-iphone";     // an iPhone 17 Pro

async function simulator(o: PhoneOptions): Promise<PhoneResult> {
  if (!existsSync(LANE)) throw new Error(`the Simulator may only be started through sim-lane.sh, which is not at ${LANE}`);
  const lane = (...args: string[]) => new Promise<string>((resolve, reject) => {
    execFile(LANE, args, { encoding: "utf8", timeout: 330_000 }, (e, out, err) => (e ? reject(new Error(err.trim().split("\n").at(-1) || e.message)) : resolve(out)));
  });
  // Releasing it afterwards would pull it away from whoever had it first.
  if (/Booted/.test(await simctl("list", "devices", "booted"))) throw new Error("someone else is using the Simulator");
  const w = await Watcher.start(noMenu(o.url), o.scenario, o.seconds);
  try {
    const udid = (await lane("lease", PHONE, "10")).trim().split("\n")[0];
    const { devices } = JSON.parse(await simctl("list", "devices", "booted", "--json")) as { devices: Record<string, { udid: string }[]> };
    const os = Object.entries(devices).find(([, list]) => list.some((d) => d.udid === udid))?.[0].split(".").at(-1)!.replace("iOS-", "iOS ").replace("-", ".") ?? "iOS";
    await simctl("openurl", udid, w.url);
    const file = join(o.folder, "iphone-17-pro.png");
    const shots = await watch(w, o.seconds, async () => { await simctl("io", udid, "screenshot", file); return readFileSync(file); }, 120);
    const notes = w.last?.adapter.page === "no adapter" ? ["the Simulator's graphics driver is too old a kind for WebGPU (Apple family 2, argument buffers tier 1), so no WebGPU page can draw here"] : [];
    return { ...read(`iPhone 17 Pro, ${os}, Simulator`, w.last, shots.map((s) => middle(decodePng(s))), notes), picture: file };
  } finally {
    w.close();
    await lane("release", PHONE).catch(() => {});
  }
}

/** The phone's own bars and Safari's would hide a blank page, so look between them. */
function middle(p: Picture): Picture {
  const x0 = Math.floor(p.width * 0.1), y0 = Math.floor(p.height * 0.25), width = Math.floor(p.width * 0.8), height = Math.floor(p.height * 0.4);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * p.width + x0) * 4;
    rgba.set(p.rgba.subarray(from, from + width * 4), y * width * 4);
  }
  return { width, height, rgba };
}

async function webkit(o: PhoneOptions): Promise<PhoneResult> {
  const w = await Watcher.start(noMenu(o.url), o.scenario, o.seconds);
  let browser: Awaited<ReturnType<typeof openWebKit>> | null = null;
  try {
    browser = await openWebKit(w.url);
    const file = join(o.folder, "webkit.png"), shots = await watch(w, o.seconds, browser.picture, 60);
    writeFileSync(file, shots.at(-1)!);
    return { ...read(`Desktop WebKit ${browser.version}`, w.last, shots.map(decodePng), []), picture: file };
  } finally { browser?.close(); w.close(); }
}

const WORK = `(() => { let best = 1e9; for (let k = 0; k < 5; k++) { const t = performance.now(); let a = 0;
  for (let i = 0; i < 2e6; i++) a = Math.sin(a + i); best = Math.min(best, performance.now() - t); } return best; })()`;

/** Every thread of the page's process at about half speed. */
async function slowChrome(o: PhoneOptions): Promise<PhoneResult> {
  const w = await Watcher.start(o.url, o.scenario, o.seconds + 12);      // measuring the slowdown takes a while
  const chrome = await Chrome.start({ headed: false, width: 440, height: 956 });
  let slow: ReturnType<typeof spawn> | null = null;
  try {
    await chrome.goto(w.url);
    for (let i = 0; i < 240 && !["flying", "failed", "no hook"].includes(w.last?.phase ?? ""); i++) await sleep(250);
    const pid = await pagePid(chrome), before = await chrome.evaluate<number>(WORK);
    slow = spawn(helper("slow"), [String(pid), String(SLOWER)], { stdio: ["pipe", "ignore", "ignore"] });
    await sleep(300);
    const times = await chrome.evaluate<number>(WORK) / before;
    await sleep(1500);
    const from = w.last?.progress ?? null;
    const shots = await watch(w, o.seconds, () => chrome.screenshot(), 30);
    slow.stdin!.end();
    const to = w.words.findLast((x) => x.progress)?.progress, file = join(o.folder, "slow-chrome.png");
    writeFileSync(file, shots.at(-1)!);
    const notes = [`the page's process measured ${times.toFixed(1)} times slower; the graphics chip was not slowed`];
    if (from && to && to.t > from.t) notes.push(`it sent ${((to.frames - from.frames) / (to.t - from.t)).toFixed(0)} frames a second; without a window 60 is the most there can be`);
    return { ...read("Chrome, slowed down", w.last, shots.map(decodePng), notes), picture: file };
  } finally {
    slow?.stdin!.end();
    await sleep(50);
    await chrome.close();
    w.close();
  }
}

/** Only a Chrome under our control tells the page that nobody is there to press "Play". Safari and WebKit don't. */
function noMenu(url: string): string { const u = new URL(url); u.searchParams.set("menu", "0"); return u.href; }
export interface PhoneOptions { url: string; scenario: Scenario; seconds: number; only?: string[]; folder: string; log: (line: string) => void }

export async function phone(o: PhoneOptions): Promise<number> {
  const all: Record<string, () => Promise<PhoneResult>> = {
    sim: async () => { needWindows(); return simulator(o); }, webkit: () => webkit(o), slow: () => slowChrome(o),
  };
  for (const k of o.only ?? []) if (!all[k]) throw new Error(`--only: no such check as ${k}; there are ${Object.keys(all).join(", ")}`);
  mkdirSync(o.folder, { recursive: true });
  const results: PhoneResult[] = [];
  for (const [key, go] of Object.entries(all)) {
    if (o.only && !o.only.includes(key)) continue;
    o.log(`${key}...`);
    try { results.push(await go()); }
    catch (e) { results.push({ where: key, loads: "not known", draws: "not known", streams: "not known", notes: [`could not be checked: ${(e as Error).message}`], picture: null, last: null }); }
  }
  const wide = Math.max(...results.map((r) => r.where.length)), cell = (s: string) => s.padEnd(9);
  const text = [
    "# Phone checks", "", `**${LIMIT}**`, "",
    `| ${"Where".padEnd(wide)} | Loads     | Draws     | Streams   |`, `| ${"-".repeat(wide)} | --------- | --------- | --------- |`,
    ...results.map((r) => `| ${r.where.padEnd(wide)} | ${cell(r.loads)} | ${cell(r.draws)} | ${cell(r.streams)} |`), "",
    ...results.flatMap((r) => r.notes.map((n) => `- ${r.where}: ${n}`)),
  ].join("\n") + "\n";
  writeFileSync(join(o.folder, "phone.md"), text);
  writeFileSync(join(o.folder, "phone.json"), JSON.stringify({ version: 1, url: o.url, limit: LIMIT, results }, null, 1));
  o.log(`\n${text}\n${join(o.folder, "phone.md")}`);
  return results.length && results.every((r) => r.loads === "yes" && r.draws === "yes" && r.streams === "yes") ? 0 : 1;
}
