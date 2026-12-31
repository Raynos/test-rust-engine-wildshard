import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { clearAway, isRun, KEPT, nameOf, runFolder } from "../src/keep.ts";
import { temporary } from "../src/temp.ts";

const day = (n: number) => nameOf(new Date(Date.UTC(2026, 10, 1 + n, 9, 30, 57)));
/** All that lies in such a folder on a Mac that has flown for a week. */
const NAMED = ["bin", "lean", "keep", "quiet", "running.line", "running.pictures", "2026-11-01", "2026-11-01T09-30-57-swing", "x2026-11-01T09-30-57", "2026-11-31T09-30-57", "2026-11-01T25-30-57", "2026-11-01T09:30:57"];
function yard(runs: number) {
  const out = join(temporary("flight-keep-"), "flight");
  for (const name of [...NAMED, ...Array.from({ length: runs }, (_, i) => day(i))]) { mkdirSync(join(out, name, "pictures"), { recursive: true }); writeFileSync(join(out, name, "pictures/1.png"), "x"); }
  // A file and a link with a run's name are no runs.
  writeFileSync(join(out, day(-1)), "x"); mkdirSync(join(out, "../elsewhere")); writeFileSync(join(out, "../elsewhere/kept"), "x"); symlinkSync("../elsewhere", join(out, day(-2)));
  return { out, line: join(out, "running"), runs: () => readdirSync(out, { withFileTypes: true }).filter((f) => f.isDirectory() && isRun(f.name)).map((f) => f.name).sort(), others: () => readdirSync(out).filter((f) => !isRun(f)).sort() };
}
const days = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => day(from + i));

test("only the newest ten runs stay, and nothing that a person has named goes", () => {
  const y = yard(25), before = y.others();
  const folder = runFolder(y.out, y.line, day(25));
  assert.equal(folder, join(y.out, day(25)));
  assert.equal(KEPT, 10);
  assert.deepEqual(y.runs(), days(16, 26));
  assert.deepEqual(y.others().filter((f) => f !== "running.lock"), before);
  assert.ok(existsSync(join(y.out, "bin/pictures/1.png")));
  assert.ok(existsSync(join(y.out, day(-1))) && existsSync(join(y.out, day(-2), "kept")), "a file or a link went");
  // Nothing to do, and a folder that isn't there.
  assert.deepEqual(clearAway(y.out, day(25), y.line), []);
  assert.deepEqual(clearAway(join(y.out, "nowhere"), day(1), y.line), []);
});

test("the run that begins stays though its name is the oldest, and so does one that the command names", () => {
  const y = yard(25);
  assert.deepEqual(clearAway(y.out, day(0), y.line, ["film-look", join(y.out, day(3)), `--keep=${join(y.out, day(4), "pictures")}`]).sort(), days(1, 16).filter((d) => d !== day(3) && d !== day(4)));
  assert.deepEqual(y.runs(), [day(0), day(3), day(4), ...days(16, 25)]);
});

test("nothing goes while another run has the card, alone or as a picture, and it goes once that has ended", async () => {
  for (const kind of ["timing", "picture"]) {
    const y = yard(12), stop = join(y.out, "../stop"), up = join(y.out, "../up");
    const other = spawn(process.execPath, ["--no-warnings", join(import.meta.dirname, "../turn.ts"), kind, "--file", y.line, "--", "/bin/sh", "-c", `touch '${up}'; while [ ! -e '${stop}' ]; do sleep 0.05; done`], { stdio: "ignore" });
    const gone = new Promise((r) => other.once("exit", r));
    for (const end = Date.now() + 15_000; !existsSync(up); await new Promise((r) => setTimeout(r, 20))) assert.ok(Date.now() < end, "the other run never began");
    assert.deepEqual(clearAway(y.out, day(12), y.line), [], kind);
    assert.equal(y.runs().length, 12);
    writeFileSync(stop, "x");
    await gone;
    for (const end = Date.now() + 10_000; y.runs().length > 9 && Date.now() < end; await new Promise((r) => setTimeout(r, 50))) clearAway(y.out, day(12), y.line);
    assert.deepEqual(y.runs(), days(3, 12), kind);
  }
});

test("a run that was killed holds nothing back", () => {
  const y = yard(12);
  writeFileSync(y.line, "999999 run test");
  assert.equal(clearAway(y.out, day(12), y.line).length, 3);
});
