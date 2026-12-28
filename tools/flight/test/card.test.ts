// The card's line with real processes and made-up jobs, in a folder of its own. `fixture/old-steps.ts` is the code of before
// 27 December 2026 (commit 5d9efac5), which many copies of the repo still run: it knows nothing of pictures and timings.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { decide, type Kind, kindOf, lives, MOST, RIPE, type State, type Waits } from "../src/card.ts";
import { oneLine } from "../src/steps.ts";
import { temporary } from "../src/temp.ts";

const NEW = join(import.meta.dirname, "../src/steps.ts"), OLD = join(import.meta.dirname, "fixture/old-steps.ts"), JOB = join(import.meta.dirname, "fixture/job.mjs"), TURN = join(import.meta.dirname, "../turn.ts");
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const until = async (what: string, is: () => unknown, ms = 15_000) => { for (const from = Date.now(); !is();) { if (Date.now() - from > ms) assert.fail(`${what} didn't come in ${ms} ms`); await wait(5); } };
/** What a job says to `takeTurn`. `film` is an old one that shares, `old` one that says nothing. */
type Sort = "picture" | "timing" | "film" | "old";
interface Run { pid: number; sort: Sort; asks: number; begins: number; ends: number; killed: boolean }
const children = new Set<ChildProcess>();
after(() => { for (const c of children) c.kill("SIGKILL"); });

/** A place of its own, with jobs at it. */
function yard(ripe = 180_000) {
  const folder = temporary("flight-card-"), file = join(folder, "running"), log = join(folder, "log"), sorts = new Map<number, Sort>(), killed = new Map<number, number>();
  writeFileSync(log, "");
  const job = (sort: Sort, takes: number, every = 20, since = "") => {
    const child = spawn(process.execPath, ["--no-warnings", JOB, sort === "old" || sort === "film" ? OLD : NEW, file, sort === "old" ? "silent" : sort === "film" ? "true" : sort, log, String(takes), String(every), since], { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, CARD_KIND: "", CARD_TEST_RIPE_MS: String(ripe) } });
    children.add(child); sorts.set(child.pid!, sort);
    const gone = new Promise<void>((r) => child.on("exit", () => { children.delete(child); r(); }));
    return { pid: child.pid!, gone, kill: () => { killed.set(child.pid!, Date.now()); child.kill("SIGKILL"); return gone; } };
  };
  const runs = (): Run[] => {
    const all = new Map<number, Run>();
    for (const l of readFileSync(log, "utf8").split("\n").slice(0, -1)) {
      const [at, pid, what] = l.split(" ") as [string, string, "asks" | "begins" | "ends"], p = Number(pid);
      if (!all.has(p)) all.set(p, { pid: p, sort: sorts.get(p)!, asks: 0, begins: 0, ends: 0, killed: killed.has(p) });
      all.get(p)![what] = Number(at);
    }
    for (const r of all.values()) if (r.begins && !r.ends) r.ends = killed.get(r.pid) ?? Infinity;
    return [...all.values()];
  };
  const run = (pid: number) => runs().find((r) => r.pid === pid), begun = (...jobs: { pid: number }[]) => until("its turn", () => jobs.every((j) => run(j.pid)?.begins));
  return { folder, file, job, runs, run, begun, ended: () => runs().filter((r) => r.ends && r.ends !== Infinity) };
}
/** Everything that is wrong with a day at the card: who ran beside whom that mustn't, and who was never served. */
function wrong(runs: Run[]): string[] {
  const bad: string[] = [], ran = runs.filter((r) => r.begins).sort((a, b) => a.begins - b.begins);
  for (const r of runs) if (!r.killed && !(r.begins && r.ends !== Infinity)) bad.push(`${r.sort} ${r.pid} had no turn`);
  for (const a of ran) {
    const beside = ran.filter((b) => b !== a && b.begins < a.ends && a.begins < b.ends), at = beside.filter((b) => b.begins <= a.begins);
    for (const b of at) if (a.sort !== b.sort || a.sort === "timing" || a.sort === "old") bad.push(`${a.sort} ${a.pid} began beside ${b.sort} ${b.pid}`);
    const most = a.sort === "film" ? 2 : MOST, same = at.filter((b) => b.ends > a.begins).length + 1;
    if (same > most) bad.push(`${same} side by side when ${a.pid} began`);
  }
  return bad;
}
/** Does an old copy find the place free? It looks into `running.2` first, then into `running`. */
const looksFree = (file: string) => { const pid = (f: string) => { try { return parseInt(readFileSync(f, "utf8")); } catch { return 0; } }, second = pid(`${file}.2`), first = pid(file); return !(second > 0 && lives(second)) && !(first > 0 && lives(first)); };

test("the checker sees what it is there for", () => {
  const run = (pid: number, sort: Sort, begins: number, ends: number): Run => ({ pid, sort, asks: 1, begins, ends, killed: false });
  assert.deepEqual(wrong([run(1, "picture", 10, 20), run(2, "picture", 12, 30), run(3, "timing", 30, 40), run(4, "old", 40, 50), run(5, "film", 50, 60), run(6, "film", 55, 60)]), []);
  assert.equal(wrong([run(1, "picture", 10, 20), run(2, "timing", 19, 30)]).length, 1);
  assert.equal(wrong([run(1, "old", 10, 20), run(2, "picture", 12, 13)]).length, 1);
  assert.equal(wrong([1, 2, 3, 4].map((n) => run(n, "picture", n, 9))).length, 1);
  assert.equal(wrong([run(1, "timing", 0, 0)]).length, 1);
});
test("the kind is said by the caller or by CARD_KIND, and timing wins", () => {
  const all: [Kind | boolean | undefined, string | undefined, Kind][] = [[undefined, undefined, "timing"], [undefined, "picture", "picture"], ["picture", undefined, "picture"], ["picture", "timing", "timing"], ["timing", "picture", "timing"], [true, undefined, "picture"], [false, "picture", "timing"]];
  for (const [said, word, is] of all) assert.equal(kindOf(said, word), is, `${said} and ${word}`);
  assert.throws(() => kindOf(undefined, "film"), /CARD_KIND/);
});
test("who goes first, in made-up lines", () => {
  const T = 1.8e12, w = (pid: number, asked: number, kind: Kind, old = false): Waits => ({ pid, asked, kind, old, text: String(pid) });
  const state = (more: Partial<State> = {}): State => ({ timing: 0, begun: MOST, first: {}, ...more }), who = (r: ReturnType<typeof decide>) => (r && typeof r === "object" ? r.pid : r);
  const picture = w(1, T, "picture"), timing = w(1, T, "timing"), waiting = w(2, T - 9, "timing", true);
  assert.equal(who(decide(picture, [], 0, state(), T)), null);
  assert.equal(who(decide(picture, [], 2, state(), T)), null, "a third");
  assert.equal(who(decide(picture, [], 3, state(), T)), "full");
  assert.equal(who(decide(timing, [], 1, state(), T)), "full");
  assert.equal(who(decide(picture, [w(3, T - 1, "picture")], 1, state(), T)), 3, "order holds among pictures");
  assert.equal(who(decide(timing, [w(3, T - 1, "timing"), w(4, T - 2, "picture")], 0, state(), T)), 4);
  // past a waiting timing
  assert.equal(who(decide(picture, [waiting], 0, state(), T)), 2, "the card is free, and the timing asked first");
  assert.equal(who(decide(picture, [waiting], 1, state({ first: { 2: T - RIPE + 1 } }), T)), null);
  assert.equal(who(decide(picture, [waiting], 1, state({ first: { 2: T - RIPE } }), T)), 2, "it has been first for three minutes");
  // after a timing
  const just = (begun: number) => state({ timing: T - 100, begun, first: { 2: T - RIPE } });
  assert.equal(who(decide(w(2, T - 9, "timing"), [picture], 0, just(0), T)), 1, "pictures come next");
  assert.equal(who(decide(w(2, T - 9, "timing"), [picture], 0, just(1), T)), null, "one has been");
  assert.equal(who(decide(w(2, T - 9, "timing"), [picture], 0, state({ timing: T - 20_001, begun: 0 }), T)), null, "a picture that never comes isn't waited for");
  assert.deepEqual([0, 1, 2, 3].map((n) => who(decide(picture, [waiting], n, just(n), T))), [null, null, null, "full"]);
  assert.equal(who(decide(picture, [waiting], 2, just(3), T)), 2, "three have been");
  // the chief's word
  assert.equal(who(decide(w(2, 4, "timing"), [picture], 0, just(0), T)), null);
  assert.equal(who(decide(picture, [w(2, 4, "timing")], 1, state(), T)), 2, "nobody joins past it");
  assert.equal(who(decide(w(1, 3, "picture"), [w(2, 4, "timing")], 1, state(), T)), null);
  assert.equal(who(decide(w(5, 7, "timing"), [w(2, 6, "picture")], 0, state(), T)), 2);
});
test("three pictures side by side, a fourth waits, and a timing has the card alone", async () => {
  const y = yard(), three = [y.job("picture", 900), y.job("picture", 900), y.job("picture", 900)];
  await y.begun(...three);
  assert.match(readFileSync(y.file, "utf8"), /^1 keeps the place for pictures side by side: .*\|.*\|/);
  const more = [y.job("picture", 50), y.job("timing", 200), y.job("old", 200)];
  await wait(300);
  assert.equal(y.runs().filter((r) => r.begins).length, 3);
  await Promise.all([...three, ...more].map((j) => j.gone));
  assert.deepEqual(wrong(y.runs()), []);
  await until("a free place", () => !existsSync(y.file));
  assert.deepEqual(readdirSync(`${y.file}.pictures`), []);
});
test("two old copies in a waiting line of new ones never find the place free, whoever of three is killed", async () => {
  for (const kills of [[0], [0, 1], [2, 0]]) {
    const y = yard(), three = [y.job("picture", 60_000, 5), y.job("picture", 60_000, 5), y.job("picture", 60_000, 5)];
    await y.begun(...three);
    const old = [y.job("old", 30, 1), y.job("old", 30, 1)];
    await until("the old ones in the line", () => old.every((j) => existsSync(`${y.file}.line/${j.pid}`)));
    let free = 0, seen = 0;
    const look = async (ms: number) => { for (const to = Date.now() + ms; Date.now() < to; seen++) { if (looksFree(y.file)) free++; if (seen % 50 === 0) await wait(0); } };
    await look(100);
    for (const k of kills) void three[k]!.kill();
    await look(700);
    assert.equal(free, 0, `free ${free} times in ${seen} looks after killing ${kills}`);
    assert.equal(old.some((j) => y.run(j.pid)?.begins), false);
    // Nobody new asks: the last one's keeper has to give the place back.
    await Promise.all(three.filter((_, i) => !kills.includes(i)).map((j) => j.kill()));
    await Promise.all(old.map((j) => j.gone));
    assert.deepEqual(wrong(y.runs()), []);
  }
});
test("also when a keeper is killed, and when the last picture goes with it the next that asks clears up", async () => {
  const y = yard(), a = y.job("picture", 60_000), b = y.job("picture", 60_000);
  await y.begun(a, b);
  const keepers = () => execFileSync("/bin/ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(" keep ") && l.includes(y.folder)).map((l) => l.trim().split(/\s+/).map(Number).slice(0, 2) as [number, number]);
  await until("two keepers", () => keepers().length === 2);
  assert.deepEqual(keepers().map(([, parent]) => parent), [1, 1], "in nobody's family");
  for (const [pid] of keepers()) process.kill(pid, "SIGKILL");
  await a.kill();
  assert.equal(looksFree(y.file), false);
  await b.kill();
  const next = y.job("timing", 20);
  await next.gone;
  assert.deepEqual(wrong(y.runs()), []);
});
test("a killed timing doesn't block the next, of either code", async () => {
  for (const [first, next] of [["timing", "old"], ["old", "timing"], ["old", "picture"], ["timing", "picture"], ["film", "picture"]] as [Sort, Sort][]) {
    const y = yard(), a = y.job(first, 60_000);
    await y.begun(a);
    const b = y.job(next, 20), c = y.job("old", 20);
    await wait(250);
    assert.equal(y.run(b.pid)?.begins, 0, `${next} beside ${first}`);
    await a.kill(); await Promise.all([b.gone, c.gone]);
    assert.deepEqual(wrong(y.runs()), []);
  }
});
test("pictures without end don't keep a timing waiting, new or old, nor do timings without end keep pictures waiting", async () => {
  for (const sort of ["timing", "old"] as Sort[]) {
    const y = yard(1500), jobs: ReturnType<typeof y.job>[] = [y.job("picture", 300)];
    let on = true;
    const stream = (async () => { while (on) { jobs.push(y.job("picture", 300)); await wait(90); } })();
    await y.begun(jobs[0]!);
    const t = y.job(sort, 100);
    await y.begun(t); on = false; await stream;
    const r = y.run(t.pid)!, passed = y.runs().filter((o) => o.begins > r.asks && o.asks > r.asks && o.begins < r.begins).length;
    assert.ok(r.begins - r.asks < 4500, `${sort} waited ${r.begins - r.asks} ms`);
    assert.ok(passed > 0, "and until then pictures passed it");
    await Promise.all([t, ...jobs].map((j) => j.gone));
    assert.deepEqual(wrong(y.runs()), []);
  }
  const y = yard(100), timings = Array.from({ length: 6 }, () => y.job("timing", 150));
  await until("the first timing", () => y.runs().some((r) => r.begins));
  await until("all the timings in the line", () => y.runs().length === 6);
  const pictures = Array.from({ length: 5 }, () => y.job("picture", 150));
  await Promise.all([...timings, ...pictures].map((j) => j.gone));
  assert.deepEqual(wrong(y.runs()), []);
  const order = y.runs().sort((a, b) => a.begins - b.begins).map((r) => r.sort[0]).join("");
  assert.match(order, /t+p{1,3}t+p{1,3}t/, `up to three pictures between two timings: ${order}`);
});
test("the chief's numbers come first, of either kind", async () => {
  const y = yard(), a = y.job("timing", 1200);
  await y.begun(a);
  const later = [y.job("picture", 50), y.job("timing", 50), y.job("old", 50)];
  await wait(400);
  const first = [y.job("timing", 50, 20, "4"), y.job("picture", 50, 20, "6"), y.job("old", 50, 20, "7")];
  await Promise.all([a, ...later, ...first].map((j) => j.gone));
  assert.deepEqual(wrong(y.runs()), []);
  const order = y.runs().sort((p, q) => p.begins - q.begins).map((r) => r.pid);
  assert.deepEqual(order.slice(1, 4), first.map((j) => j.pid));
});
test("a child flies in its parent's turn, in each of the three places, with new code and with old", async () => {
  const y = yard(), child = join(y.folder, "child.mjs");
  writeFileSync(child, `import { heldByParent } from ${JSON.stringify(NEW)}; import { heldByParent as old } from ${JSON.stringify(OLD)}; import { writeFileSync } from "node:fs"; const F = ${JSON.stringify(y.file)};
    writeFileSync(process.argv[2], JSON.stringify([heldByParent(F), old(process.env.RUNNING ?? F), heldByParent(process.env.RUNNING ?? F), heldByParent(F, process.ppid, 77), process.env.CARD_KIND])); setTimeout(() => {}, 1500);`);
  const turn = (kind: Kind, out: string) => new Promise<number>((r) => { const p = spawn(process.execPath, ["--no-warnings", TURN, kind, "--file", y.file, "--", process.execPath, "--no-warnings", child, out], { stdio: "ignore" }); children.add(p); p.on("exit", (c) => { children.delete(p); r(c!); }); });
  const outs = [0, 1, 2].map((n) => join(y.folder, `out${n}`));
  assert.deepEqual(await Promise.all(outs.map((o) => turn("picture", o))), [0, 0, 0]);
  for (const o of outs) assert.deepEqual(JSON.parse(readFileSync(o, "utf8")), [true, true, true, false, "picture"]);
  assert.equal(await turn("timing", outs[0]!), 0);
  assert.deepEqual(JSON.parse(readFileSync(outs[0]!, "utf8")), [true, true, true, false, "timing"]);
});
test("the wrapper: hands on the result, ends what takes too long with all it started, and gives the place back", async () => {
  const y = yard(), turn = (...w: string[]) => spawnSync(process.execPath, ["--no-warnings", TURN, ...w], { encoding: "utf8" });
  assert.equal(turn("picture").status, 2);
  assert.equal(turn("film", "--", "true").status, 2);
  assert.equal(turn("timing", "--file", y.file, "--", "/bin/sh", "-c", "exit 7").status, 7);
  assert.equal(existsSync(y.file), false);
  assert.equal(turn("picture", "--file", y.file, "--", "/no/such/program").status, 127);
  const pids = join(y.folder, "pids"), long = turn("picture", "--file", y.file, "--limit", "1", "--in", y.folder, "--", "/bin/sh", "-c", "sleep 50 & echo $! >pids; trap '' TERM; sleep 50 & echo $! >>pids; wait; wait; sleep 50");
  assert.equal(long.status, 124, long.stdout);
  assert.deepEqual(readFileSync(pids, "utf8").trim().split("\n").map((p) => lives(Number(p))), [false, false]);
  await until("a free place", () => !existsSync(y.file));
  mkdirSync(`${y.file}.line`, { recursive: true });
  writeFileSync(y.file, `${process.pid} this test`);
  assert.equal(turn("timing", "--file", y.file, "--wait", "0.01", "--", "true").status, 75);
});
test("a picture gets five minutes at most, unless it says why, and a timing as much as it asks for", () => {
  const y = yard(), turn = (env: object, ...w: string[]) => spawnSync(process.execPath, ["--no-warnings", TURN, ...w, "--file", y.file, "--", "true"], { encoding: "utf8", env: { ...process.env, ...env } });
  const no = turn({}, "picture", "--limit", "301");
  assert.equal(no.status, 2);
  assert.match(no.stderr, /300 s at most, not 301/);
  assert.equal(existsSync(`${y.file}.line`), false, "it never stood in the line");
  assert.equal(turn({}, "picture", "--limit", "1200", "--long", " ").status, 2);
  assert.equal(turn({}, "picture", "--limit", "300").status, 0);
  assert.equal(turn({}, "picture", "--limit", "301", "--long", "the test").status, 0);
  assert.equal(turn({}, "timing", "--limit", "1200").status, 0);
  assert.equal(turn({ CARD_KIND: "timing" }, "picture", "--limit", "1200").status, 0); // what runs is a timing
});
test("a program that just asks flies in its parent's turn and leaves the turn to it, and a timing refuses a picture's", async () => {
  const y = yard(), log = join(y.folder, "log"), turn = (kind: Kind, said: string) => spawnSync(process.execPath, ["--no-warnings", TURN, kind, "--limit", "20", "--file", y.file, "--", "/bin/sh", "-c",
    `exec "$0" --no-warnings "$1" "$2" "$3" ${said} "$4" 30 20`, process.execPath, JOB, NEW, y.file, log], { encoding: "utf8" });
  for (const [kind, said] of [["picture", "picture"], ["timing", "timing"], ["timing", "picture"], ["timing", "silent"], ["picture", "silent"]] as const) assert.equal(turn(kind, said).status, 0, `${said} in a ${kind}'s turn`);
  assert.equal(y.runs().filter((r) => r.ends).length, 5);
  const no = turn("picture", "timing");
  assert.notEqual(no.status, 0);
  assert.match(no.stderr, /started in a picture's turn/);
  await until("a free place", () => !existsSync(y.file));
});
test("a command that waits for its own turn is ended soon: an old copy, and a tool behind a script", async () => {
  const y = yard(), log = join(y.folder, "log"), turn = (kind: Kind, steps: string, script: string) => new Promise<[number | null, string]>((r) => {
    const p = spawn(process.execPath, ["--no-warnings", TURN, kind, "--limit", "20", "--file", y.file, "--", "/bin/sh", "-c", script, process.execPath, JOB, steps, y.file, log], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, CARD_TEST_LOOKS_MS: "150" } });
    let said = ""; p.stdout!.on("data", (d) => { said += d; }); p.on("exit", (c) => r([c, said]));
  });
  const tool = '"$0" --no-warnings "$1" "$2" "$3" silent "$4" 30 20';
  for (const [kind, steps, script] of [["timing", OLD, `exec ${tool}`], ["picture", OLD, `exec ${tool}`], ["timing", NEW, `${tool}; true`]] as const) {
    const [status, said] = await turn(kind, steps, script);
    assert.equal(status, 70, `${kind}: ${said}`);
    assert.match(said, /waits for this one/);
  }
  // A picture's tool behind a script takes a second place among the pictures, and waits for nobody.
  assert.equal((await turn("picture", NEW, `${tool}; true`))[0], 0);
  // Somebody else in the line is none of its business.
  const mine = turn("timing", NEW, "sleep 1.5"); await until("its turn", () => existsSync(y.file));
  const other = y.job("old", 20);
  assert.equal((await mine)[0], 0);
  await other.gone;
  assert.equal(y.runs().filter((r) => r.ends).length, 2);
});
test("every copy of the repo stands in the one line of the repo it came from", { timeout: 60_000 }, async () => {
  const top = temporary("flight-one-"), at = (...p: string[]) => join(top, ...p), OUT = "out/flight/running";
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const git = (cwd: string, ...words: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...words], { env, stdio: "ignore" });
  mkdirSync(at("main")); git(at("main"), "init", "-q"); git(at("main"), "commit", "-q", "--allow-empty", "-m", "x");
  git(at("main"), "remote", "add", "origin", "https://example.com/elsewhere.git");
  git(top, "clone", "-q", at("main"), at("clone"));
  git(top, "clone", "-q", `file://${at("clone")}/.`, at("second"));
  git(at("second"), "worktree", "add", "-q", at("tree"));
  mkdirSync(at("second/inside"), { recursive: true }); mkdirSync(at("plain"));
  git(top, "clone", "-q", at("clone"), at("orphan")); git(at("orphan"), "remote", "set-url", "origin", at("gone"));
  const MAIN = at("main", OUT);
  for (const copy of ["main", "clone", "second", "tree"]) assert.equal(oneLine(at(copy, OUT)), MAIN, copy);
  // Whoever has no way to another folder keeps the place that was named: no repo, a folder inside one, an origin that is gone, another name.
  for (const own of [at("plain", OUT), at("second/inside", OUT), at("orphan", OUT), at("clone/turn-own/running"), at("nowhere", OUT)]) assert.equal(oneLine(own), own);
  // A git hook's variables name another repo.
  const asked = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", `import { oneLine } from ${JSON.stringify(NEW)}; console.log(oneLine(${JSON.stringify(at("second", OUT))}));`], { env: { ...env, GIT_DIR: at("orphan/.git") }, encoding: "utf8" });
  assert.equal(asked.stdout.trim(), MAIN);
  // For real: a timing from the second copy waits for one from the main folder, whichever way the place is said.
  const log = at("log"), run = (file: string, name: string, more = {}, words = ["--file", file]) => new Promise<number>((r) => spawn(process.execPath, ["--no-warnings", TURN, "timing", ...words, "--", "/bin/sh", "-c", `echo ${name} begins >>'${log}'; sleep 1; echo ${name} ends >>'${log}'`], { env: { ...env, ...more }, stdio: "ignore" }).on("exit", (c) => r(c ?? -1)));
  const first = run(MAIN, "main"); await until("the first turn", () => existsSync(log));
  const others = [run(at("second", OUT), "second"), run("", "tree", { REPO: at("tree") }, []), run("", "clone", { RUNNING: at("clone", OUT) }, [])];
  assert.deepEqual(await Promise.all([first, ...others]), [0, 0, 0, 0]);
  const said = readFileSync(log, "utf8").trim().split("\n");
  assert.equal(said.length, 8);
  for (let i = 0; i < 8; i += 2) assert.equal(said[i]!.replace("begins", "ends"), said[i + 1], said.join(", "));
  assert.ok(!existsSync(at("second/out")) && !existsSync(at("clone/out")) && !existsSync(at("tree/out")), "no copy got a line of its own");
});
test("a wrapper that is killed keeps its picture's place until the command has ended", async () => {
  const y = yard(), p = spawn(process.execPath, ["--no-warnings", TURN, "picture", "--file", y.file, "--", "/bin/sh", "-c", `sleep 1.2; echo x >'${y.folder}/done'`], { stdio: "ignore" });
  await until("its turn", () => existsSync(y.file)); await wait(200);
  p.kill("SIGKILL");
  const next = y.job("old", 20);
  await y.begun(next);
  assert.ok(existsSync(join(y.folder, "done")), "the next began after the command's end");
});
test("some hundred short jobs of all sorts, old and new, some killed: no timing overlaps anything, and each gets its turn", { timeout: 180_000 }, async () => {
  let seed = Number(process.env.SEED ?? Date.now() % 1e6);
  const first = seed, random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, y = yard(700), sorts: Sort[] = ["picture", "picture", "picture", "picture", "timing", "old", "old", "film"];
  const jobs = new Map<number, ReturnType<typeof y.job>>(), all: Promise<void>[] = [], TOTAL = 180;
  let done = 0, free = false;
  const kill = new Set<number>();
  while (done < TOTAL) {
    while (all.length < TOTAL && all.length - done < 24) {
      const sort = sorts[Math.floor(random() * sorts.length)]!, j = y.job(sort, (sort === "picture" ? 100 : 20) + random() * 120, 5 + random() * 40);
      jobs.set(j.pid, j); all.push(j.gone.then(() => { done++; }));
      if (random() < 0.12) kill.add(j.pid);
      if (random() < 0.04) setTimeout(() => void j.kill(), random() * 600); // also in the line, or just as it takes the place
    }
    for (const r of y.runs()) if (kill.has(r.pid) && r.begins && r.ends === Infinity) { kill.delete(r.pid); void jobs.get(r.pid)!.kill(); }
    await wait(10);
  }
  await until("a free place", () => (free = looksFree(y.file)) || free);
  const runs = y.runs(), bad = wrong(runs), beside = runs.filter((a) => a.sort === "picture" && runs.filter((b) => b.sort === "picture" && b.begins <= a.begins && b.ends > a.begins).length === MOST).length;
  assert.deepEqual(bad, [], `seed ${first}`);
  assert.ok(runs.length >= TOTAL * 0.9 && runs.some((r) => r.killed) && beside > 0, `${runs.length} ran, ${beside} times three side by side`);
  console.log(`seed ${first}: ${runs.length} jobs, ${runs.filter((r) => r.killed).length} killed, ${beside} times three side by side`);
});
