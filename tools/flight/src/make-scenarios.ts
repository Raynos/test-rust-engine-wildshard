// Writes scenarios/*.json. Run: node src/make-scenarios.ts
// The camera obeys the contract's speed: 0.3 x height a second, from 100 to 2,000 m/s.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { CELL, problems, type Pose, type Scenario } from "./scenario.ts";

const STEP = 0.1;
const speedAt = (height: number) => Math.min(2000, Math.max(100, 0.3 * height));

/** Flies towards one point after another and notes a pose every STEP seconds. */
class Flight {
  poses: Pose[] = [];
  time = 0;
  x: number; y: number; z: number; yaw: number; pitch: number;
  constructor(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = pitch;
    this.#note();
  }
  #note() {
    const cx = Math.round(this.x / CELL), cz = Math.round(this.z / CELL), r = (n: number, d = 3) => +n.toFixed(d);
    this.poses.push([r(this.time), cx, cz, r(this.x - cx * CELL), r(this.y), r(this.z - cz * CELL), r(this.yaw, 5), r(this.pitch, 5)]);
  }
  #turn(yaw: number, pitch: number, rate: number) {
    // Always the short way round, so yaw stays unwrapped but never spins.
    const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    const most = rate * STEP;
    this.yaw += Math.max(-most, Math.min(most, d));
    this.pitch += Math.max(-most, Math.min(most, pitch - this.pitch));
  }
  /** Straight to a point, looking along the way, or at `look` = [yaw, pitch]. */
  to(x: number, y: number, z: number, look?: [number, number], rate = 1.2): this {
    for (;;) {
      const dx = x - this.x, dy = y - this.y, dz = z - this.z, left = Math.hypot(dx, dy, dz);
      if (left < 1e-6) return this;
      const go = Math.min(left, speedAt(this.y) * STEP);
      this.x += (dx / left) * go; this.y += (dy / left) * go; this.z += (dz / left) * go;
      const yaw = Math.hypot(dx, dz) > 1 ? Math.atan2(-dx, -dz) : this.yaw;
      this.#turn(...(look ?? [yaw, Math.max(-1.45, Math.min(0.6, Math.atan2(dy, Math.hypot(dx, dz))))] as [number, number]), rate);
      this.time += STEP;
      this.#note();
    }
  }
  hold(seconds: number, look?: [number, number], rate = 1.2): this {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      if (look) this.#turn(...look, rate);
      this.time += STEP;
      this.#note();
    }
    return this;
  }
}

function save(name: string, about: string, f: Flight, laps: number) {
  const s: Scenario = { name, about, laps, lapSeconds: f.poses.at(-1)![0], loop: laps > 1, poses: f.poses };
  const bad = problems(s);
  if (bad.length) throw new Error(`${name}: ${bad.join("; ")}`);
  const { poses, ...head } = s;
  writeFileSync(join(import.meta.dirname, "..", "scenarios", `${name}.json`),
    `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "poses": [\n${poses.map((p) => "    " + JSON.stringify(p)).join(",\n")}\n  ]\n}\n`);
  console.log(`${name}: ${poses.length} poses, ${s.lapSeconds.toFixed(1)} s a lap, ${laps} lap(s)`);
}

const cell = (n: number) => n * CELL;
const road = (n: number) => (n + 0.5) * CELL;   // a crossroads is at the corner of four cells

// Out to four far corners of the grid. Each leg: climb until tens of kilometres are in
// view, cross high and fast, dive to a crossroads, run low over several zones.
{
  const f = new Flight(road(0), 3, road(0), 0, 0);
  const stops: [number, number][] = [[24, -22], [27, 25], [-26, 23], [-23, -27]];
  let x = road(0), z = road(0);
  for (const [cx, cz] of stops) {
    const tx = road(cx), tz = road(cz), part = (k: number) => [x + (tx - x) * k, z + (tz - z) * k] as const;
    const up = part(0.2), over = part(0.8);
    f.to(up[0], 24000, up[1], undefined, 0.8).to(over[0], 24000, over[1], undefined, 0.8).to(tx, 4, tz);
    const run = cx > 0 ? -1 : 1;                             // back towards the middle, 4 zones at 100 m/s
    x = tx + run * 4 * CELL; z = tz;
    f.to(x, 6, z).to(x, 900, z + Math.sign(-cz) * 2000).to(x, 6, z + Math.sign(-cz) * 4000);
    z += Math.sign(-cz) * 4000;
  }
  f.to(x / 2, 12000, z / 2, undefined, 0.8).to(road(0), 3, road(0)).hold(4, [0, 0]);
  save("long-flight", "Laps over the whole grid: climb to 24 km, cross fast, dive, run low.", f, 4);
}
// Straight down onto the point where four zones meet: all four, and their shaders, at once.
{
  const f = new Flight(road(3), 6000, road(-3), 0, -1.45);
  for (const turn of [0, 1.6]) {
    f.to(road(3), 3, road(-3), [turn, -1.45]).hold(2, [turn, 0]).hold(2, [turn + 1.6, 0]).to(road(3), 6000, road(-3), [turn + 1.6, -1.45]);
  }
  f.hold(5, [0, -1.45]);
  save("corner-dive", "Dives from 6 km onto a crossroads, looks round, climbs, again.", f, 6);
}
// Along the diagonal, where every border crossing is a corner.
{
  const f = new Flight(cell(-6), 60, cell(-6), -2.35619, -0.15);
  f.to(cell(6), 60, cell(6), [-2.35619, -0.15]).to(cell(6), 60, cell(6)).hold(3, [0.7854, -0.15]).to(cell(-6), 60, cell(-6), [0.7854, -0.15]).hold(3, [-2.35619, -0.15]);
  save("diagonal", "Low along the diagonal, over a corner of four zones each time, and back.", f, 4);
}
// Turns round without warning, so whatever was asked for is suddenly wrong.
{
  const f = new Flight(cell(0), 400, cell(0), 0, -0.3);
  const legs: [number, number, number][] = [[0, 400, -8], [0, 400, -2], [7, 1500, -2], [1, 100, -2], [1, 3000, 4], [-5, 60, 4], [-5, 2500, 4], [0, 400, 0]];
  for (const [cx, y, cz] of legs) f.to(cell(cx), y, cell(cz), undefined, 12);
  f.hold(2, [0, -0.3], 12);
  save("reversals", "Sudden about-turns, dives cut short and climbs, looking the new way at once.", f, 5);
}
