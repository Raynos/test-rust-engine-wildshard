import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadLegs, loadScenario, problems, scenarioNames, worldX, worldZ, type Scenario } from "../src/scenario.ts";

// These leap or go faster on purpose.
const WILD = ["jumps", "sky-jump", "sky-200", "road-200", "by-hand", "bench", "ten-zones", "trees-leave", "mossgate", "look-around", "half-turn"];
for (const name of scenarioNames().filter((n) => !WILD.includes(n))) test(`${name} can be flown`, () => {
  const s = loadScenario(name);                 // throws on any problem
  for (let i = 1; i < s.poses.length; i++) {
    const a = s.poses[i - 1], b = s.poses[i], dt = b[0] - a[0];
    const v = Math.hypot(worldX(b) - worldX(a), b[4] - a[4], worldZ(b) - worldZ(a)) / dt;
    assert.ok(v <= Math.max(100, Math.min(2000, 0.3 * Math.max(a[4], b[4]))) * 1.03 + 0.1, `${b[0]} s: ${v.toFixed(0)} m/s at ${b[4]} m`);
    assert.ok(Math.abs(b[6] - a[6]) / dt < 12.1, `${b[0]} s: turns too fast`);
  }
});
test("the ones asked for are there", () => {
  const all = scenarioNames();
  for (const name of ["approach", "climb", "corner-dive", "diagonal", "dive-16km", "fly-by", "high-dive", "long-flight", "reversals", "road", "skim-dive", "turn"]) assert.ok(all.includes(name), name);
  for (const name of WILD) loadScenario(name);
});
test("the long flight reaches far corners, 24 km up and the ground", () => {
  const p = loadScenario("long-flight").poses;
  assert.ok(Math.max(...p.map((x) => x[4])) > 20_000 && Math.min(...p.map((x) => x[4])) < 5);
  assert.ok(p.some((x) => x[1] > 20 && x[2] < -20) && p.some((x) => x[1] < -20 && x[2] > 20));
});
test("broken scenarios are refused", () => {
  const ok: Scenario = { name: "a", about: "", laps: 2, lapSeconds: 2, loop: true, poses: [[0, 0, 0, 0, 9, 0, 0, 0], [1, 1, 0, 0, 9, 0, 0, 0], [2, 0, 0, 0, 9, 0, 0, 0]] };
  assert.deepEqual(problems(ok), []);
  const poses = (f: (p: number[][]) => void) => { const c = structuredClone(ok); f(c.poses); return problems(c).join(); };
  assert.match(poses((p) => { p[2][3] = 50; }), /end where it began/);
  assert.match(poses((p) => { p[1][0] = 0; }), /time must rise/);
  assert.match(poses((p) => { p[1][1] = 0.5; }), /cell must be whole/);
  assert.match(poses((p) => { p[1][3] = 300; }), /inside the cell/);
  assert.match(poses((p) => { p[1][4] = NaN; }), /finite/);
  assert.match(poses((p) => { p.length = 1; }), /two poses/);
});

test("the parts of a flight given by its path lie beside it, and a missing list says where it should be", () => {
  const folder = mkdtempSync(join(tmpdir(), "legs-")), file = join(folder, "mine.json"), s = loadScenario("half-turn");
  try {
    assert.throws(() => loadLegs(file, s), /mine\.legs\.json/);
    writeFileSync(join(folder, "mine.legs.json"), JSON.stringify([{ name: "a", from: 0, to: 1, look: true }]));
    assert.deepEqual(loadLegs(file, s), [{ name: "a", from: 0, to: 1, look: true }]);
    assert.equal(loadLegs<{ name: string }>("half-turn", s)[1]!.name, "34,35, half turn");
  } finally { rmSync(folder, { recursive: true }); }
});
