// Old against new, in turns. The only way to a time that may be quoted; what decides is in `src/pair.ts`.
//
//   node pair.ts bench <old page> <its data> <new page> <its data> [options]     web/benchmark.js, without a window
//   node pair.ts script --old "<command>" --new "<command>" [options]            any script that calls `hand()`
//   node ../pages/waterfall.ts <old page> <its data> <new page> <its data> ...   the start; it goes through here itself
//   node pair.ts prove                                                           does it find what is there? 1 minute, no card
//
//   --each 4        so many pairs have to fit together, at least 3
//   --share 20      by so many percent the loads of a pair may differ
//   --no-card       the command needs no graphics card, so this doesn't stand in the line for it.
//                   Without it, a visit in which another program drew is wrong (src/others.ts)
//   --limit 300     seconds for one visit
//
// Ends with 0: numbers. 1: a visit went wrong. 3: NO NUMBER, and why.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { serve } from "../pages/line.ts";
import { Chrome, sleep } from "./src/chrome.ts";
import { code, judge, RULES, type Rules, type Said, type Side, takeTurns, told, type Visit } from "./src/pair.ts";
import { watch } from "./src/others.ts";
import { heldByParent, takeTurn } from "./src/steps.ts";

const root = join(import.meta.dirname, "../.."), { values: o, positionals: [what, ...rest] } = parseArgs({ allowPositionals: true, options: {
  old: { type: "string" }, new: { type: "string" }, each: { type: "string", default: String(RULES.each) }, share: { type: "string", default: "20" }, "no-card": { type: "boolean", default: false }, limit: { type: "string", default: "300" },
} });
const rules: Rules = { ...RULES, each: Number(o.each), share: Number(o.share) / 100 }, limit = Number(o.limit) * 1000;
if (!(rules.each >= 3) || !(rules.share > 0 && rules.share < 1) || !(limit > 0)) throw new Error("--each is 3 or more, --share between 1 and 99, --limit more than 0");

async function atTheCard() {
  // A program that runs us several times holds the turn itself, so that nobody comes in between.
  if (heldByParent(join(process.env.REPO ?? root, "out/flight/running"))) return;
  for (let said = ""; ;) {
    const before = takeTurn(join(process.env.REPO ?? root, "out/flight/running"));
    if (!before) return;
    if (before.other !== said) console.log(`waiting for ${(said = before.other).slice(0, 150)}`);
    await sleep(2000);
  }
}

/** Runs a script for one visit. It may use our turn at the card, and hands its numbers over in a file. */
function script(command: string, work: string): Promise<Said> {
  const file = join(work, "visit.json");
  rmSync(file, { force: true });
  return new Promise((done, no) => {
    // `exec`: the script has to be our own child, or it may not use our turn.
    const child = spawn("/bin/bash", ["-c", `exec ${command}`], { stdio: ["ignore", "pipe", "pipe"], detached: true, env: { ...process.env, PAIR_FILE: file, FLIGHT_TURN: String(process.pid) } });
    let last = "";
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { last = (last + d).slice(-600); });
    const end = () => { try { process.kill(-child.pid!, "SIGKILL"); } catch { /* gone */ } }, late = setTimeout(end, limit);
    process.once("exit", end);
    child.once("exit", (c) => {
      clearTimeout(late); process.off("exit", end); end();
      try { const v = JSON.parse(readFileSync(file, "utf8")) as Said; if (c !== 0 && !v.wrong.length) v.wrong.push(`the script ended with ${c}`); done(v); }
      catch { no(new Error(`the script handed nothing over (ended with ${c ?? "a signal, perhaps over its time"}): ${last.trim().split("\n").slice(-2).join(" ").slice(0, 300)}`)); }
    });
  });
}

/** The benchmark of the page itself, in a new Chrome without a window, at a new address. */
async function bench(page: string, data: string): Promise<Said> {
  const size = "1728x1117", [width, height] = size.split("x").map(Number) as [number, number], site = await serve(page, data, join(root, "out/start"));
  const chrome = await Chrome.start({ headed: false, width, height, flags: [site.trust] });
  try {
    await chrome.goto(`${site.url}?menu=0&world=world`);
    // The page loads itself once more for shared memory, so an answer may get lost on the way.
    const until = Date.now() + 120_000;
    while (!(await chrome.evaluate("!!(window.benchmark && window.engine2?.state?.() === 'running')").catch(() => false))) { if (Date.now() > until) throw new Error("the page wasn't ready after 120 s"); await sleep(300); }
    const { good, verdict, data: d } = await chrome.evaluate<any>("window.benchmark.start().then((r) => ({ good: r.good, verdict: r.verdict, data: JSON.parse(r.text.slice(r.text.lastIndexOf('\\ndata ') + 6)) }))", 200_000);
    const numbers: Record<string, number> = { "pictures missed, %": 100 * (1 - d.onTime) };
    for (const l of d.legs ?? []) { numbers[`${l.name}: 99% gap, ms`] = l.gap.p99; if (l.card.n) numbers[`${l.name}: card, ms`] = l.card.p50; }
    return { address: site.url, browser: chrome.version, size, mbit: null, delay: 0, wrong: good === null || !d.legs?.length || d.error ? [verdict] : [], numbers };
  } finally { await chrome.close(); site.close(); }
}

async function run(visit: (side: Side) => Promise<Said>): Promise<number> {
  const { visits, verdict } = await takeTurns(visit, rules, { said: console.log, ...(o["no-card"] ? {} : { watch }) }), text = told(visits, verdict), folder = join(root, "out/pair", new Date().toISOString().slice(0, 19).replaceAll(":", "-"));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "pair.md"), `${text}\n`); writeFileSync(join(folder, "pair.json"), JSON.stringify({ rules, visits, verdict }, null, 1));
  console.log(`\n${text}\n\n${folder}/pair.md`);
  return code(verdict);
}

/** Real visits of a real Chrome to a small page of our own: the same twice, one a second slower, one side missing, a busy Mac. */
async function prove(): Promise<number> {
  const rows: [string, boolean][] = [];
  const page = (late: number) => async (): Promise<Said> => {
    const server = createServer((ask, answer) => { if (ask.url === "/data") setTimeout(() => answer.end("x".repeat(100_000)), 300 + late); else answer.end("<script>fetch('/data').then((r) => r.text()).then(() => { window.at = performance.now(); })</script>"); });
    await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, chrome = await Chrome.start({ headed: false });
    try { await chrome.goto(address); const at = await chrome.waitFor<number>("window.at", 20_000, 20); return { address, browser: chrome.version, size: "1280x800", mbit: null, delay: 300, wrong: at ? [] : ["it never came"], numbers: { "data is there, s": at! / 1000 } }; }
    finally { await chrome.close(); server.close(); }
  };
  const same = page(0), slow = page(1000);
  const a = await takeTurns(same, rules); console.log(`\n== old against old\n${told(a.visits, a.verdict)}`);
  rows.push(["old against old: no difference", a.verdict.rows.length === 1 && !a.verdict.rows[0]!.differs]);
  const b = await takeTurns((side) => (side === "old" ? same : slow)(), rules), change = b.verdict.rows[0]?.change ?? NaN; console.log(`\n== the new one 1 s slower on purpose\n${told(b.visits, b.verdict)}`);
  rows.push(["1 s slower on purpose: found, and as 1 s", !!b.verdict.rows[0]?.differs && Math.abs(change - 1) < 0.15]);
  const silent = (visits: Visit[], why: RegExp) => { const v = judge(visits, rules), text = told(visits, v); return code(v) === 3 && why.test(text) && !text.includes("data is there"); };
  rows.push(["one side missing: NO NUMBER, and no time in what it prints", silent(b.visits.filter((v) => v.side === "new"), /NO NUMBER: the old side is missing/)]);
  rows.push(["loads of 83 and 35, as last night: NO NUMBER, and no time", silent(b.visits.map((v) => ({ ...v, load: v.side === "old" ? [83, 85] : [35, 44] })), /NO NUMBER/)]);
  console.log(`\n${rows.map(([name, ok]) => `${ok ? "right" : "WRONG"}: ${name}`).join("\n")}`);
  return rows.every(([, ok]) => ok) ? 0 : 1;
}

if (what === "prove") process.exit(await prove());
if (what === "bench") {
  if (rest.length !== 4) { console.log("NO NUMBER: bench needs four folders, the old page and its data, then the new page and its data."); process.exit(3); }
  await atTheCard();
  process.exit(await run((side) => (side === "old" ? bench(rest[0]!, rest[1]!) : bench(rest[2]!, rest[3]!))));
}
if (what === "script") {
  if (!o.old || !o.new) { console.log(`NO NUMBER: the ${o.old ? "new" : "old"} side is missing.`); process.exit(3); }
  if (!o["no-card"]) await atTheCard();
  const work = mkdtempSync(join(tmpdir(), "pair-"));
  let ends = 1;
  try { ends = await run((side) => script(side === "old" ? o.old! : o.new!, work)); } finally { rmSync(work, { recursive: true, force: true }); }
  process.exit(ends);
}
throw new Error("Usage: pair.ts bench | script | prove, see the top of the file");
