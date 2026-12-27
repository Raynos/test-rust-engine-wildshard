// Whether an iPhone draws more pictures a second from the page's own thread than from a worker, with the same made-up work.
// Safari copies each picture of a worker's canvas into the page's, and waits until the graphics chip has finished it.
//
//   cp tools/iphone/thread.{html,js} dist/ && PHONE_QUEUE=<phone-queue.mjs> node tools/iphone/thread.ts [ms of our own work]
//   ... thread.ts price       what single calls cost: draws, changes of pipeline, passes, small writes, compute steps
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { connect, openSafari, phone } from "./inspector.ts";
import { served } from "./serve.ts";

const site = served(), prices = process.argv[2] === "price", cpu = prices ? 0 : Number(process.argv[2] ?? 6);
if (!site) throw new Error("nothing is served: node tools/iphone/serve.ts");
if (!process.env.WS_PHONE_JOB) {
  const queue = process.env.PHONE_QUEUE;
  if (!queue) throw new Error("PHONE_QUEUE has to name the program that keeps the phone's queue: nobody takes the phone past it");
  const r = spawnSync(process.execPath, [queue, "submit", "--base", `${site.origin}/`, "--max-hold", "5", "--", import.meta.filename, prices ? "price" : String(cpu)],
    { stdio: "inherit", env: { WS_LANE_NAME: "engine2-iphone", WS_PHONE_PRIORITY: "other", ...process.env } });
  process.exit(r.status ?? 1);
}
const udid = phone();
openSafari(udid, `${site.origin}/robots.txt`);
const inspector = await connect(udid), page = await inspector.page(site.origin);
await page.open(`${site.origin}/thread.html`);
for (let i = 0; i < 40 && !await page.ask("!!window.trial"); i++) await sleep(250);
interface Answer { fps: number; gap: number; cpu: number; card: number; skipped: number; error?: string }
const trial = async (where: string, work: number, secs: number, ahead: number): Promise<Answer> => {
  await page.ask(`window.answer = null, trial("${where}", ${JSON.stringify({ cpu, work, secs, ahead })}).then((a) => { window.answer = a; }, (e) => { window.answer = { error: String(e) }; }), 1`);
  for (const end = Date.now() + secs * 1000 + 15_000; Date.now() < end; await sleep(250)) {
    const answer = await page.ask<Answer | null>("window.answer");
    if (answer) return answer;
  }
  return { fps: 0, gap: 0, cpu: 0, card: 0, skipped: 0, error: "no answer" };
};
const lines: string[] = [], all: object[] = [];
if (prices) {
  const nothing = {}, whats = [nothing, { draws: 100, how: "direct" }, { draws: 100, how: "written" }, { draws: 100 }, { draws: 100, how: "direct", plain: true }, { draws: 100, how: "written", plain: true },
    { draws: 100, how: "written", bundle: true }, { draws: 100, how: "written", corners: true }, { draws: 100, pipelines: 100, how: "written" }, { draws: 300, pipelines: 300, how: "written" }, { pipelines: 100 },
    { passes: 4 }, { passes: 10 }, { passes: 10, size: [98, 175] }, { writes: 100 }, { steps: 16 }, { steps: 64 }, nothing];
  lines.push(`${"a picture of".padEnd(56)}     ms   of it ours`);
  for (const what of whats) {
    await page.ask(`window.answer = null, trial("price", ${JSON.stringify(what)}).then((a) => { window.answer = a; }), 1`);
    let a: { ms: number; ours: number; error?: string } | null = null;
    for (const end = Date.now() + 15_000; Date.now() < end && !a; await sleep(200)) a = await page.ask("window.answer");
    all.push({ what, ...a });
    lines.push(`${JSON.stringify(what).padEnd(56)}${(a?.ms ?? NaN).toFixed(2).padStart(7)}${(a?.ours ?? NaN).toFixed(2).padStart(13)}  ${a?.error ?? ""}`);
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
