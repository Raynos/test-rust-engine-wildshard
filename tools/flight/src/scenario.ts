// Scenarios: timed camera poses in cells plus metres. The page flies them.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** seconds, cell x, cell z, metres x, y, z inside the cell, yaw, pitch */
export type Pose = [number, number, number, number, number, number, number, number];
export interface Scenario {
  name: string; about: string; laps: number; lapSeconds: number; loop: boolean; poses: Pose[];
  /** Goes below 1 m on purpose: some ground lies lower than the roads. */ low?: boolean;
}

export const CELL = 562.5;
const FOLDER = join(import.meta.dirname, "..", "scenarios");

export const worldX = (p: Pose) => p[1] * CELL + p[3];
export const worldZ = (p: Pose) => p[2] * CELL + p[5];

/** Every reason a scenario can't be flown; empty when it's fine. */
export function problems(s: Scenario): string[] {
  const bad: string[] = [];
  if (!s.name || !s.poses?.length || s.poses.length < 2) return ["needs a name and at least two poses"];
  if (s.poses.some((p) => p.length !== 8 || p.some((n) => !Number.isFinite(n)))) return ["every pose is 8 finite numbers"];
  if (s.poses[0][0] !== 0) bad.push("the first pose must be at 0 s");
  if (Math.abs(s.poses.at(-1)![0] - s.lapSeconds) > 1e-6) bad.push("lapSeconds must be the time of the last pose");
  if (!s.loop && s.laps !== 1) bad.push("a scenario that doesn't loop has one lap");
  for (let i = 0; i < s.poses.length; i++) {
    const p = s.poses[i], at = `pose ${i} (${p[0]} s)`;
    if (i && p[0] <= s.poses[i - 1][0]) bad.push(`${at}: time must rise`);
    if (!Number.isInteger(p[1]) || !Number.isInteger(p[2]) || Math.abs(p[1]) > 40 || Math.abs(p[2]) > 40) bad.push(`${at}: cell must be whole and within 40`);
    if (Math.abs(p[3]) > CELL / 2 + 0.01 || Math.abs(p[5]) > CELL / 2 + 0.01) bad.push(`${at}: metres must stay inside the cell`);
    if (p[4] < 1 && !s.low) bad.push(`${at}: below 1 m`);
    if (Math.abs(p[7]) > Math.PI / 2) bad.push(`${at}: pitch past straight up or down`);
  }
  if (s.loop) {
    const a = s.poses[0], b = s.poses.at(-1)!;
    const gap = Math.hypot(worldX(a) - worldX(b), a[4] - b[4], worldZ(a) - worldZ(b));
    const turn = Math.abs(Math.sin((a[6] - b[6]) / 2)) + Math.abs(a[7] - b[7]);
    if (gap > 0.05 || turn > 1e-3) bad.push("a lap must end where it began");
  }
  return bad.slice(0, 10);
}

export function scenarioNames(): string[] {
  return readdirSync(FOLDER).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
}

/** By name, or by path when it ends in .json. */
export function loadScenario(name: string): Scenario {
  const file = name.endsWith(".json") ? name : join(FOLDER, `${name}.json`);
  let text: string;
  try { text = readFileSync(file, "utf8"); }
  catch { throw new Error(`no scenario "${name}"; there are: ${scenarioNames().join(", ")}`); }
  const s = JSON.parse(text) as Scenario;
  const bad = problems(s);
  if (bad.length) throw new Error(`scenario ${name}: ${bad.join("; ")}`);
  return s;
}

/** The named parts of a flight: of ours from `scenarios/legs`, of a file given by its path from `<file>.legs.json` beside it. */
export function loadLegs<T>(name: string, scenario: Scenario): T[] {
  const file = name.endsWith(".json") ? name.replace(/\.json$/, ".legs.json") : join(FOLDER, "legs", `${scenario.name}.json`);
  try { return JSON.parse(readFileSync(file, "utf8")) as T[]; }
  catch (e) { throw new Error(`scenario ${name} has no readable list of parts at ${file}: ${(e as Error).message}`); }
}
