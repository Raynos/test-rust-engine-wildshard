#!/usr/bin/env node
// Takes a turn at the graphics card, runs any command in it, and gives the turn back.
//
//   node tools/flight/turn.ts picture|timing [options] -- <command> <words ...>
//
//   --limit 300        seconds for the command. Then it is ended with everything it started: exit 124
//   --long <why>       a picture may ask for more than 300 s only with this, and only with the chief's word: a timing waits until
//                      every running picture has ended. The reason stands in the line, for all to read
//   --wait 0           minutes to stand in the line, 0: for ever. Then: exit 75
//   --in <folder>      where the command runs
//   --file <file>      the place; otherwise RUNNING, or out/flight/running of the repo in REPO or of this one
//   --since <number>   stands in the line as if it had asked then: for the same job begun anew. Small numbers only with the chief's word
//
// "picture": the result is the same whatever runs beside it; up to three run side by side. "timing": milliseconds, clocks,
// memory or late frames; it has the card alone. When in doubt: timing.
//
// The command may be a tool that asks for the card itself: as a direct child it flies in this turn (FLIGHT_TURN). For copies of
// those tools from before the two kinds, a picture also names its own place in RUNNING and TURN: there they find this program's number.
// If a script stands between, call the tool with `exec`, or it isn't a direct child and waits for its own parent.
import { execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { kindOf, lives, lockOfOurs, stand } from "./src/card.ts";
import { takeTurn } from "./src/steps.ts";

const words = process.argv.slice(2), cut = words.indexOf("--"), command = cut < 0 ? [] : words.slice(cut + 1);
const { values: o, positionals: [said] } = parseArgs({ args: cut < 0 ? words : words.slice(0, cut), allowPositionals: true, options: { limit: { type: "string", default: "300" }, wait: { type: "string", default: "0" }, in: { type: "string" }, file: { type: "string" }, since: { type: "string" }, long: { type: "string" } } });
const limit = Number(o.limit), wait = Number(o.wait), since = o.since === undefined ? undefined : Number(o.since);
if ((said !== "picture" && said !== "timing") || !command.length || !(limit > 0) || !(wait >= 0) || (since !== undefined && !(since > 0))) {
  console.error("Usage: turn.ts picture|timing [--limit 300] [--long <why>] [--wait 0] [--in <folder>] [--file <place>] [--since <number>] -- <command> <words ...>");
  process.exit(2);
}
const kind = kindOf(said), file = resolve(o.file ?? process.env.RUNNING ?? join(process.env.REPO ?? join(import.meta.dirname, "../.."), "out/flight/running"));
/** Seconds that a picture may take, as a timing waits for all of them. */
const MOST_SECONDS = 300;
if (kind === "picture" && limit > MOST_SECONDS && !o.long?.trim()) {
  console.error(`turn.ts: a picture gets ${MOST_SECONDS} s at most, not ${limit}, because every timing waits for it. Cut it into several turns. With the chief's word: --long "why".`);
  process.exit(2);
}
const say = (text: string) => console.log(`${new Date().toTimeString().slice(0, 8)} ${text}`), asked = Date.now();

if (since !== undefined) stand(file, kind, since);
for (let told = -Infinity; ;) {
  const busy = takeTurn(file, undefined, kind);
  if (!busy) break;
  if (wait && Date.now() - asked > wait * 60_000) { say(`no turn in ${wait} minutes`); process.exit(75); }
  if (Date.now() - told > 60_000) { told = Date.now(); say(`waits for the card: ${busy.other.slice(0, 110)}`); }
  await new Promise((r) => setTimeout(r, 1000));
}
const from = Date.now(), place = lockOfOurs();
say(`my turn, as a ${kind}, after ${Math.round((from - asked) / 1000)} s in the line`);

// The child gets the lock of a picture's place too: should this program be killed, the place stays taken until the command has ended.
const child = spawn(command[0]!, command.slice(1), { cwd: o.in, detached: true, stdio: ["inherit", "inherit", "inherit", ...(place ? [place.fd] : [])],
  env: { ...process.env, CARD_KIND: kind, FLIGHT_TURN: String(process.pid), ...(place ? { RUNNING: place.path, TURN: place.path } : {}) } });
/** All that the command has started and that still lives: its group, and what left the group but not the family. */
const family = () => {
  const rows = execFileSync("/bin/ps", ["-axo", "pid=,ppid=,pgid="], { encoding: "utf8", maxBuffer: 1 << 26 }).trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number) as [number, number, number]);
  const all = new Set(rows.filter(([pid, , group]) => pid === child.pid || group === child.pid).map(([pid]) => pid));
  for (let n = -1; n !== all.size;) { n = all.size; for (const [pid, parent] of rows) if (all.has(parent)) all.add(pid); }
  return [...all];
};
const send = (all: number[], signal: NodeJS.Signals) => { for (const pid of all) try { process.kill(pid, signal); } catch { /* gone already */ } };
let over = false;
/** Ends what is left of the command, and only then gives the card back. */
async function end(result: number, why?: string) {
  if (over) return;
  over = true;
  if (why) say(why);
  const left = child.pid ? family() : [];
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    send(left, signal);
    for (let i = 0; i < 60 && left.some(lives); i++) await new Promise((r) => setTimeout(r, 50));
  }
  say(`TOOK ${((Date.now() - from) / 1000).toFixed(1)} s, exit ${result}`);
  process.exit(result);
}
child.on("error", (e) => void end(127, String(e)));
child.on("exit", (status, signal) => void end(status ?? 1, signal ? `ended by ${signal}` : undefined));
setTimeout(() => void end(124, `RED: the turn is over after ${limit} s, everything of it is ended`), limit * 1000).unref();
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(s, () => void end(143, `ended by ${s}`));
