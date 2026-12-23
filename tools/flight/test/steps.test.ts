import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readSeen } from "../src/glass.ts";
import { writeBroken } from "../src/report.ts";
import { Unfit } from "../src/run.ts";
import { heldByParent, Steps, takeTurn } from "../src/steps.ts";

const temp = () => mkdtempSync(join(tmpdir(), "flight-test-"));

test("a wait that never ends is given up, named, and spoken of meanwhile", async () => {
  const said: string[] = [], steps = new Steps((l) => said.push(l), 20);
  await assert.rejects(steps.within("the moon", 0.1, () => new Promise(() => {})), /gave up after 0.1 s \[while: the moon\]/);
  assert.match(said[0], /the moon$/);
  assert.ok(said.some((l) => l.includes("still waiting: the moon")));
  const n = said.length;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(said.length, n, "and it is quiet afterwards");
});
test("a wait hands on the result, or the error with its kind", async () => {
  const steps = new Steps(() => {});
  assert.equal(await steps.within("x", 5, async () => 7), 7);
  await assert.rejects(steps.within("outer", 5, () => steps.within("inner", 5, async () => { throw new Unfit("covered"); })),
    (e: Error) => e instanceof Unfit && e.message === "covered [while: inner]");
});
test("only one flight at a time, but a dead one doesn't block the next", () => {
  const file = join(temp(), "running");
  writeFileSync(file, "4242 run elsewhere");
  assert.deepEqual(takeTurn(file, () => true), { other: "4242 run elsewhere" });
  assert.equal(takeTurn(file, () => false), null);
  assert.ok(readFileSync(file, "utf8").startsWith(`${process.pid} `));
});
test("a flight may use the turn of the program that started it, and of nobody else", () => {
  const file = join(temp(), "running");
  assert.equal(heldByParent(file, 4242, 4242), false, "nobody has the turn");
  writeFileSync(file, "4242 tonight");
  assert.equal(heldByParent(file, 4242, 4242), true);
  assert.equal(heldByParent(file, 4242, 77), false, "not its child");
  assert.equal(heldByParent(file, 424, 424), false, "another program has it");
  assert.equal(heldByParent(file, NaN, 4242), false, "not told of any");
});
test("who asked first comes first, unless they are gone or have stopped asking", () => {
  const file = join(temp(), "running"), line = `${file}.line`, first = join(line, "4242");
  mkdirSync(line);
  writeFileSync(first, `${Date.now() - 60_000} swaps x`);
  assert.deepEqual(takeTurn(file, () => true), { other: "4242 swaps x, first in the line" });
  assert.equal(existsSync(file), false, "and the place stays free for them");
  writeFileSync(first, `${Date.now() + 1000} swaps x`);
  assert.equal(takeTurn(file, () => true), null, "who asked later has to wait");
  assert.deepEqual(readdirSync(line), ["4242"], "and who has the place no longer stands in the line");
  rmSync(file);
  writeFileSync(first, `${Date.now() - 60_000} swaps x`);
  utimesSync(first, new Date(Date.now() - 30_000), new Date(Date.now() - 30_000));
  assert.equal(takeTurn(file, () => true), null, "has stopped asking");
  rmSync(file);
  writeFileSync(first, `${Date.now() - 60_000} swaps x`);
  assert.equal(takeTurn(file, () => false), null, "is gone");
});
test("the place is free again when the run ends", () => {
  const file = join(temp(), "running"), steps = join(import.meta.dirname, "../src/steps.ts");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { takeTurn } from ${JSON.stringify(steps)}; import { existsSync } from "node:fs"; console.log(takeTurn(${JSON.stringify(file)}), existsSync(${JSON.stringify(file)}))`], { encoding: "utf8" });
  assert.equal(r.stdout.trim(), "null true");
  assert.equal(existsSync(file), false);
});
test("a run that breaks off leaves a report", () => {
  const folder = join(temp(), "a"), meta = { url: "u", scenario: "s", when: "now", command: "run u" };
  assert.equal(writeBroken(folder, meta, new Error("no answer"), ["[  1 s] loading"]), "BROKE OFF");
  assert.match(readFileSync(join(folder, "report.md"), "utf8"), /no answer[\s\S]*Load average[\s\S]*loading/);
  assert.equal(JSON.parse(readFileSync(join(folder, "report.json"), "utf8")).verdict, "BROKE OFF");
  assert.equal(writeBroken(folder, meta, new Unfit("covered"), []), "UNFIT");
});
test("pictures that come before the word ready are kept", () => {
  assert.deepEqual(readSeen("2000 5\n3000 6\nready\n4000 7\n"), [[2, 5], [3, 6], [4, 7]]);
});
