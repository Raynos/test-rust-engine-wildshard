// Whether an iPhone draws more pictures a second from the page's own thread than from a worker, with the same made-up work.
// Safari copies each picture of a worker's canvas into the page's, and waits until the graphics chip has finished it.
//
//   cp tools/iphone/thread.{html,js} dist/ && PHONE_QUEUE=<phone-queue.mjs> node tools/iphone/thread.ts [ms of our own work]
//   ... thread.ts price       what single calls cost: draws, changes of pipeline, passes, small writes, compute steps
//   ... thread.ts rest        the same work for the chip with more and more rest between two pictures: does its clock go down?
//   ... thread.ts turns       from a worker, in turns: our own work before the picture is sent, or while the chip draws it, or less of it
//   ... thread.ts world       the same way: a world drawn for every second picture, sent with it, by itself, or in halves
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { connect, openSafari, phone } from "./inspector.ts";
import { served } from "./serve.ts";

const site = served(), what = process.argv[2] ?? "6", isWorld = what === "world", isOverlap = isWorld || what === "turns", prices = what === "price" || what === "rest", cpu = prices ? 0 : Number(what);
if (!site) throw new Error("nothing is served: node tools/iphone/serve.ts");
if (!process.env.WS_PHONE_JOB) {
  const queue = process.env.PHONE_QUEUE;
  if (!queue) throw new Error("PHONE_QUEUE has to name the program that keeps the phone's queue: nobody takes the phone past it");
  const r = spawnSync(process.execPath, [queue, "submit", "--base", `${site.origin}/`, "--max-hold", "5", "--", import.meta.filename, what],
    { stdio: "inherit", env: { WS_LANE_NAME: "engine2-iphone", WS_PHONE_PRIORITY: "other", ...process.env } });
  process.exit(r.status ?? 1);
}
const udid = phone();
openSafari(udid, `${site.origin}/robots.txt`);
const inspector = await connect(udid), page = await inspector.page(site.origin);
await page.open(`${site.origin}/thread.html`);
for (let i = 0; i < 40 && !await page.ask("!!window.trial"); i++) await sleep(250);
interface Answer { fps: number; gap: number; cpu: number; card: number; skipped: number; error?: string }
const trial = async (where: string, work: number, secs: number, ahead: number, more: object = {}): Promise<Answer> => {
  await page.ask(`window.answer = null, trial("${where}", ${JSON.stringify({ cpu, work, secs, ahead, ...more })}).then((a) => { window.answer = a; }, (e) => { window.answer = { error: String(e) }; }), 1`);
  for (const end = Date.now() + secs * 1000 + 15_000; Date.now() < end; await sleep(250)) {
    const answer = await page.ask<Answer | null>("window.answer");
    if (answer) return answer;
  }
  return { fps: 0, gap: 0, cpu: 0, card: 0, skipped: 0, error: "no answer" };
};
const lines: string[] = [], all: object[] = [];
if (prices) {
  const nothing = {}, rests = [500, 2000, 4000].flatMap((load) => [0, 3, 6, 12, 24, 0].map((rest) => ({ load, rest })));
  const whats = what === "rest" ? [...rests, { passes: 10 }, { passes: 10, rest: 6 }, { passes: 10, rest: 12 }, { draws: 300, pipelines: 300, rest: 12 }] : [nothing, { draws: 100, how: "direct" }, { draws: 100, how: "written" }, { draws: 100 }, { draws: 100, how: "direct", plain: true }, { draws: 100, how: "written", plain: true },
    { draws: 100, how: "written", bundle: true }, { draws: 100, how: "written", corners: true }, { draws: 100, pipelines: 100, how: "written" }, { draws: 300, pipelines: 300, how: "written" }, { pipelines: 100 },
    { passes: 4 }, { passes: 10 }, { passes: 10, size: [98, 175] }, { writes: 100 }, { steps: 16 }, { steps: 64 }, nothing];
  lines.push(`${"a picture of".padEnd(56)}     ms   of it ours   sent to done`);
  for (const one of whats) {
    await page.ask(`window.answer = null, trial("price", ${JSON.stringify(one)}).then((a) => { window.answer = a; }), 1`);
    let a: { ms: number; ours: number; card: number; error?: string } | null = null;
    for (const end = Date.now() + 15_000; Date.now() < end && !a; await sleep(200)) a = await page.ask("window.answer");
    all.push({ what: one, ...a });
    lines.push(`${JSON.stringify(one).padEnd(56)}${(a?.ms ?? NaN).toFixed(2).padStart(7)}${(a?.ours ?? NaN).toFixed(2).padStart(13)}${(a?.card ?? NaN).toFixed(2).padStart(15)}  ${a?.error ?? ""}`);
  }
} else if (isOverlap) {
  const turns = isWorld ? [{ cpu: 2 }, ...["same", "before", "after", "halves", "halves after"].map((how) => ({ cpu: 2, world: 0, how }))] : [{ cpu: 6 }, { cpu: 1, later: 5 }, { cpu: 3 }, { cpu: 6, fill: 300 }, { cpu: 1, later: 5, fill: 300 }];
  lines.push("chip's work   a turn                                 pictures/s: middle of all rounds, then each round");
  for (const work of isWorld ? [600, 1000] : [700, 1200]) {
    // The picture itself is then little: the last one moved.
    if (isWorld) for (const t of turns) if ("how" in t) Object.assign(t, { world: work });
    await page.ask(`window.answer = null, trial("worker", ${JSON.stringify({ work: isWorld ? 100 : work, turns })}).then((a) => { window.answer = a; }, (e) => { window.answer = { error: String(e) }; }), 1`);
    let a: { gaps?: number[][]; slow?: number[][]; error?: string } | null = null;
    for (const end = Date.now() + 70_000; Date.now() < end && !a; await sleep(500)) a = await page.ask("window.answer");
    all.push({ work, turns, ...a });
    if (!a?.gaps) lines.push(`${work}: ${a?.error ?? "no answer"}`);
    for (const [i, gaps] of (a?.gaps ?? []).entries()) {
      const middle = gaps.toSorted((x, y) => x - y)[gaps.length >> 1]!, rate = (ms: number) => (1000 / ms).toFixed(1).padStart(6);
      lines.push(`${String(work).padStart(11)}   ${JSON.stringify(turns[i]).padEnd(38)}${rate(middle)}   ${gaps.map(rate).join("")}   one gap in twenty over ${a!.slow![i]!.map((ms) => ms.toFixed(0)).join(" ")} ms`);
    }
  }
} else {
lines.push(`our own work ${cpu} ms a picture`, "where   chip's work   ahead   pictures/s   gap ms   ours ms   sent to done ms   held back");
for (const work of [500, 2000, 4000]) {
  for (const [where, ahead] of [["worker", 2], ["page", 2], ["page", 1]] as const) {
    const a = await trial(where, work, 5, ahead), n = (v: number | undefined, wide: number) => (v ?? 0).toFixed(1).padStart(wide);
    all.push({ where, work, ahead, ...a });
    lines.push(`${where.padEnd(8)}${String(work).padStart(11)}${String(ahead).padStart(8)}${n(a.fps, 13)}${n(a.gap, 9)}${n(a.cpu, 10)}${n(a.card, 18)}${String(a.skipped).padStart(12)}  ${a.error ?? ""}`);
  }
}
}
page.close();
inspector.stop();
const out = resolve(import.meta.dirname, "../../out/iphone", `${new Date().toISOString().slice(5, 19).replace(/[-:]/g, "").replace("T", "-")}-thread`);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "thread.json"), JSON.stringify(all, null, 1));
writeFileSync(join(out, "thread.txt"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
process.exit(0);
