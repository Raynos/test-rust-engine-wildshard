// What an iPhone's Safari holds for a page like ours before any of the world is in it: an empty page, then a worker with a
// graphics card, the engine's code, buffers and so on, one after another, each weighed for some seconds.
//
//   cp tools/iphone/weigh.{html,js} dist/ && PHONE_QUEUE=<phone-queue.mjs> node tools/iphone/weigh.ts [seconds for each]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { connect, openSafari, phone } from "./inspector.ts";
import { watchMemory } from "./phone-memory.ts";
import { served } from "./serve.ts";

const site = served(), secs = Number(process.argv[2] ?? "6");
if (!site) throw new Error("nothing is served: node tools/iphone/serve.ts");
if (!process.env.WS_PHONE_JOB) {
  const queue = process.env.PHONE_QUEUE;
  if (!queue) throw new Error("PHONE_QUEUE has to name the program that keeps the phone's queue: nobody takes the phone past it");
  const r = spawnSync(process.execPath, [queue, "submit", "--base", `${site.origin}/`, "--max-hold", "5", "--", import.meta.filename, String(secs)],
    { stdio: "inherit", env: { WS_LANE_NAME: "engine2-iphone", WS_PHONE_PRIORITY: "other", ...process.env } });
  process.exit(r.status ?? 1);
}
const out = resolve(import.meta.dirname, "../../out/iphone", `${new Date().toISOString().slice(5, 19).replace(/[-:]/g, "").replace("T", "-")}-weigh`);
mkdirSync(out, { recursive: true });
const udid = phone();
openSafari(udid, `${site.origin}/robots.txt`);
const inspector = await connect(udid), page = await inspector.page(site.origin);
await page.open(`${site.origin}/weigh.html`);
const memory = watchMemory(udid, out, 280, (why) => page.died(why));
for (const until = Date.now() + 15_000; Date.now() < until && !(memory.now().page.length && memory.now().card.length);) await sleep(250);
const steps: { name: string; from: number; to: number; said: string }[] = [];
for (const name of await page.ask<string[]>("window.names")) {
  const from = Date.now();
  await page.ask(`step(${JSON.stringify(name)}), 1`);
  let said: string | null = null;
  for (const end = Date.now() + 40_000; Date.now() < end && !said; await sleep(200)) said = await page.ask<string | null>("window.stepped");
  await sleep(secs * 1000);
  steps.push({ name, from, to: Date.now(), said: said ?? "no answer" });
}
const all = await memory.stop();
page.close();
inspector.stop();
// The last three looks in a step: by then what was only on its way is gone again. An empty page is lighter than what `ours` takes for a page.
const middle = (list: { at: number; mb: number }[], s: { from: number; to: number }) => {
  const few = list.filter((x) => x.at >= s.from && x.at <= s.to).map((x) => x.mb).slice(-3).sort((a, b) => a - b);
  return few.length ? few[few.length >> 1]! : NaN;
};
const most = (list: { at: number; mb: number }[], s: { from: number; to: number }) => list.filter((x) => x.at >= s.from && x.at <= s.to).reduce((m, x) => Math.max(m, x.mb), 0);
const n = (v: number, wide: number) => (Number.isFinite(v) ? v.toFixed(0) : "").padStart(wide);
const lines = [`${"MB".padEnd(40)}  page  more  most  card`];
let before = 0;
for (const s of steps) {
  const now = middle(all.page, s);
  lines.push(`${s.name.padEnd(40)}${n(now, 6)}${n(now - before, 6)}${n(most(all.page, s), 6)}${n(middle(all.card, s), 6)}  ${s.said === "done" ? "" : s.said}`);
  if (Number.isFinite(now)) before = now;
}
writeFileSync(join(out, "weigh.json"), JSON.stringify({ steps, memory: all }, null, 1));
writeFileSync(join(out, "weigh.txt"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
process.exit(0);
