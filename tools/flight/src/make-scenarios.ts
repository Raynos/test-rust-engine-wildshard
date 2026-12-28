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

function save(name: string, about: string, f: Flight, laps: number, low?: boolean) {
  const s: Scenario = { name, about, laps, lapSeconds: f.poses.at(-1)![0], loop: laps > 1, ...(low ? { low } : {}), poses: f.poses };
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

// Two more of the flights that crates/stream simulates (crates/stream/src/sim/flight.rs).
{
  const f = new Flight(20, 16000, 20, 0, -1.45);
  f.to(20, 25, 20, [0, -1.45]).to(900, 25, 20);
  save("dive-16km", "From 16 km straight down to the middle zone, then along it.", f, 1);
}
{
  const f = new Flight(-4000, 750, -4000, -2.35619, -0.3), c = road(0);
  f.to(c, 750, c, [-2.35619, -0.3]).to(c, 20, c, [-2.35619, -1.2]).to(1500, 20, c);
  save("skim-dive", "Over the zones at 750 m, then down at once onto a crossroads.", f, 1);
}

// Short paths for the pop finder, slower than the camera's top speed: that is how people look.
/** Straight lines between a few points: seconds, metres x, y, z in the world, yaw, pitch. */
type Point = [number, number, number, number, number, number];
function lines(name: string, about: string, ...points: Point[]) {
  const f = new Flight(0, 1, 0, 0, 0), r = (n: number) => +n.toFixed(5);
  f.poses = points.map(([t, x, y, z, yaw, pitch]) => {
    const cx = Math.round(x / CELL), cz = Math.round(z / CELL);
    return [t, cx, cz, r(x - cx * CELL), r(y), r(z - cz * CELL), r(yaw), r(pitch)];
  });
  save(name, about, f, 1, points.some((p) => p[2] < 1));
}
const EAST = -Math.PI / 2, edge = road(0), each = (n: number, f: (t: number) => [number, number, number, number, number, number]) => Array.from({ length: n * 2 + 1 }, (_, i) => f(i / 2));
lines("approach", "Slowly towards the middle village, from 2 km to 50 m.", [0, -2050, 120, 0, EAST, -0.05], [40, -50, 25, 0, EAST, -0.05]);
lines("road", "Along a road at 40 m/s, 8 m up, past four zones on each side.", [0, edge, 8, 1125, 0, -0.02], [56.25, edge, 8, -1125, 0, -0.02]);
lines("fly-by", "Over the zones at 100 m/s, 60 m up.", [0, -1500, 60, 120, EAST, -0.12], [20, 500, 60, 120, EAST, -0.12]);
lines("high-dive", "From 8 km straight down onto a crossroads, ever slower.", ...each(21, (t) => [t, edge, Math.max(40, 8000 * Math.exp(-0.25 * t)), edge, 0.3, -1.45]));
lines("climb", "Straight up from a crossroads to 1.8 km, looking ahead and down.", ...each(15, (t) => [t, -edge, 20 * Math.exp(0.3 * t), edge, 0.3, -0.5]));
lines("turn", "A quarter turn at the eye height of somebody on the road.", [0, edge, 1.7, 100, 0.6, 0], [1.5, edge, 1.7, 100, 0.6 - Math.PI / 2, 0]);

// For the skipping of hidden things: flown with it and without, and compared picture by picture.
/** Stands at each place for four pictures of 1/60 s, and is at the next one in a single picture. */
const jumps = (places: [number, number, number, number, number][]): Point[] => places.flatMap((p, i): Point[] => [[i ? i / 15 - 0.002 : 0, ...p], [(i + 1) / 15 - 0.003, ...p]]);
const about = ([x, y, z, yaw]: number[]): [number, number, number, number, number][] => [[x, y, z, yaw, 0], [x, y, z, yaw + Math.PI, 0]];
lines("jumps", "Eye height in and round a village and a Glowfen: half turns and jumps, each in a single picture.",
  ...jumps([[0, 1.6, 0, 0.8], [-8, 1.7, -8, 0.9], [-26, 1.7, -15, -1.2], [-37, 1.7, 20, 2.8], [10, 1.7, 8, -2.2], [-60, 1.7, 0, -1.57], [150, 8.3, -200, 1.9], [edge, 1.7, 100, 0.6], [edge, 1.7, edge, 2.3], [CELL + 20, 3, 30, 0.4], [CELL - 60, 3, -80, -0.9]].flatMap(about)));
lines("house-corner", "A walk past the corner of a house, looking to where the things behind it come out.", [0, -8, 1.65, -28, 2.4, 0], [10, -8, 1.65, -8, 2.4, 0]);
lines("woods", "A walk through the thickest wood of the village.", ...[4.9, 5.3, 5.5, 5.9, 6.1, 6.6, 6.9, 7.4, 7.6].map((y, i): Point => [i * 1.5, 130 + 4 * i, y + 1.7, -200, EAST + 0.3, 0.02]));
// The Nalati next to the middle of 81-four: cell -1, 1. The water lies at -7.6, the deck near -3.
lines("bridge", "Along the river, under the long bridge of a Nalati (only in 81-four).", [0, -CELL - 30, -5.4, CELL + 184, EAST, 0.05], [12, -CELL + 30, -5.4, CELL + 184, EAST, 0.05]);

// For the sky: over the border of a village and a Glowfen, looking up, so that nothing else changes.
const over = (from: number, to: number, speed: number, t = 0): Point[] => [[t, edge + from, 40, 60, EAST, 0.62], [t + (to - from) / speed, edge + to, 40, 60, EAST, 0.62]];
lines("sky-10", "Over a border at 10 m/s, looking up.", ...over(-45, 45, 10));
lines("sky-50", "Over a border at 50 m/s, looking up.", ...over(-75, 75, 50));
lines("sky-200", "Over a border at 200 m/s, looking up.", ...over(-150, 150, 200));
lines("sky-stop", "To the middle of a border at 50 m/s, a stop of 3 s, and on.", ...over(-75, 5, 50), ...over(5, 75, 50, 4.6));
lines("sky-jump", "From one side of a border to the other in a single picture.", ...jumps([[edge - 60, 40, 60, EAST, 0.62]]), [0.066, edge + 60, 40, 60, EAST, 0.62], [1.5, edge + 60, 40, 60, EAST, 0.62]);

// For the glow: lamps and the moon leave the picture, slowly, at the side and at the top. The moon stands at yaw 0.38, 0.31 up.
lines("lamps-out", "A slow turn on a road with lamps, at eye height.", [0, edge, 1.7, 100, 0.6, 0.05], [8, edge, 1.7, 100, -1.8, 0.05]);
lines("moon-out", "The moon over a Glowfen leaves at the side, comes back, and leaves at the top.", [0, CELL, 30, 0, 0.8, 0.1], [2.5, CELL, 30, 0, 1.3, 0.1], [5, CELL, 30, 0, 0.4, 0.05], [9, CELL, 30, 0, 0.4, -0.45]);
lines("climb-16km", "From 2 km to 16 km over the middle zones, looking down and ahead: the ground becomes a picture, then a block.", ...each(20, (t) => [t, edge, 2000 * Math.exp(Math.log(8) * t / 20), edge, 0.3, -1]));
lines("road-200", "Along a road at 200 m/s, 8 m up: late files show here first.", [0, edge, 8, 2000, 0, -0.02], [20, edge, 8, -2000, 0, -0.02]);

// As somebody flies by hand: three heights, each at three speeds, looking about a little.
{
  const legs: { name: string; from: number; to: number; rest?: boolean }[] = [], points: Point[] = [], speeds = [10, 50, 200], names = ["eye", "60 m", "400 m"], S = 8, GO = 2, REST = 5;
  let t = 0, x = edge, z = 1000;
  // Along the road to the north, then east over the zones, then back to the south-west.
  const ways = [[0, -1, 0], [1, 0, EAST], [-Math.SQRT1_2, Math.SQRT1_2, 2.35619]], heights = [1.7, 60, 400], pitches = [0, -0.12, -0.3];
  const at = (yaw: number, k: number) => points.push([+t.toFixed(4), x, heights[k], z, yaw + 0.3 * Math.sin(0.9 * t), pitches[k]]);
  for (const [k, [dx, dz, yaw]] of ways.entries()) {
    if (k) t += GO;
    for (const v of [...speeds, 0]) {
      const seconds = v ? S : REST;
      legs.push({ name: v ? `${names[k]}, ${v} m/s` : `${names[k]}, still`, from: +t.toFixed(4), to: +(t + seconds).toFixed(4), ...(v ? {} : { rest: true }) });
      const look = v ? 0 : points.at(-1)![4] - yaw;
      for (let i = v === 10 ? 0 : 1; i <= (v ? S * 5 : 1); i++) {
        if (i) { t += v ? 0.2 : seconds; x += dx * v * 0.2; z += dz * v * 0.2; }
        if (v) at(yaw, k); else points.push([+t.toFixed(4), x, heights[k], z, yaw + look, pitches[k]]);
      }
    }
  }
  lines("by-hand", "At eye height, 60 m and 400 m, each at 10, 50 and 200 m/s and then at rest, looking about, as a person flies.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "by-hand.json"), JSON.stringify(legs));
}

// The film with files that come slowly: the same first stop, and a slow flight at 60 m.
// How detail comes back: low and fast through the thickest part, where the page slots run full, and then slow enough
// to look: standing, at 10 m/s and at 60 m/s. Nobody must see it get sharper.
{
  let legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], points: Point[] = [[0, edge, 1.7, 1100, 0, 0]], t = 0;
  const go = (name: string, seconds: number, speed: number, y: number, pitch: number) => {
    const [, , y0, z0, , p0] = points.at(-1)!, from = t;
    for (let i = 1; i <= seconds * 10; i++) {
      const k = i / (seconds * 10), s = k * k * (3 - 2 * k);
      points.push([+(from + i / 10).toFixed(4), edge, y0 + (y - y0) * s, z0 - speed * i / 10, 0, p0 + (pitch - p0) * s]);
    }
    t = +(from + seconds).toFixed(4);
    legs.push({ name, from, to: t, ...(speed ? {} : { rest: true }), ...(/still|m\/s/.test(name) ? { look: true } : {}) });
  };
  go("low 1", 8, 50, 1.7, 0); go("eye, still", 10, 0, 1.7, 0);
  go("low 2", 8, 50, 1.7, 0); go("eye, 10 m/s", 10, 10, 1.7, 0);
  go("low 3", 8, 50, 1.7, 0); go("up to 60 m", 4, 60, 60, -0.12); go("60 m, 60 m/s", 10, 60, 60, -0.12);
  go("down", 3, 50, 1.7, 0); go("low 4", 6, 50, 1.7, 0); go("up to 400 m", 8, 50, 400, -0.3); go("400 m, still", 8, 0, 400, -0.3);
  lines("return", "Low at 50 m/s until detail has to give way, then still, at 10 and at 60 m/s, to see how it comes back.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "return.json"), JSON.stringify(legs));
  legs = []; points = [[0, edge, 1.7, 1100, 0, 0]]; t = 0;
  go("low 1", 8, 50, 1.7, 0); go("eye, still", 10, 0, 1.7, 0);
  go("low 2", 8, 50, 1.7, 0); go("up to 60 m", 4, 10, 60, -0.12); go("60 m, 10 m/s", 10, 10, 60, -0.12);
  lines("return-line", "The stop at eye height of `return`, and 10 m/s at 60 m: short, for files that come slowly.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "return-line.json"), JSON.stringify(legs));
  // Backwards past the pines that `return` flies towards at 26 to 36 s, with the same view: here forms leave, not come.
  legs = []; points = [[0, edge, 1.7, 180, 0, 0]]; t = 0;
  go("wait", 6, 0, 1.7, 0); go("away, 10 m/s", 14, -10, 1.7, 0);
  go("farther, 10 m/s", 20, -10, 1.7, 0);         // twigs stay longer than they took to come: at 14 s hardly a pine has lost them
  go("on", 0.5, -10, 1.7, 0);                     // or the last pictures can't be judged
  lines("away", "Backwards at 10 m/s from the pines of `return`, at eye height: things must not leave all at once either.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "away.json"), JSON.stringify(legs));
}

// Forest from above: most of what people see change there is trees. In Pine Hollow (cell 0, -1 of the ten-zone world,
// seed 81), from 120 m south of its middle, at 60 m, looking down a little; the fast part ends beyond its north edge.
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], points: Point[] = [[0, 0, 60, -CELL + 120, 0, -0.35]];
  for (const [name, speed, seconds] of [["wait", 0, 1], ["forest, 10 m/s", 10, 8], ["forest, 50 m/s", 50, 8], ["on", 50, 0.5]] as const) {
    const [from, , , south] = points.at(-1)!;
    for (let i = 1; i <= seconds * 10; i++) points.push([+(from + i / 10).toFixed(4), 0, 60, south - speed * i / 10, 0, -0.35]);
    legs.push({ name, from, to: +(from + seconds).toFixed(4), ...(name.startsWith("forest") ? { look: true } : speed ? {} : { rest: true }) });
  }
  lines("forest", "60 m above Pine Hollow, forwards at 10 and then at 50 m/s, looking down on the trees.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "forest.json"), JSON.stringify(legs));
}

// From where people begin, in the middle village, towards Nalati in the next cell to the east: still, on at 10 m/s, and
// then over the border at 40 m/s, rising. What changes in the far mountains and at the border shows here.
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], [x0, z0] = [-74, 88], d = Math.hypot(CELL - x0, z0), yaw = Math.atan2(x0 - CELL, z0);
  const points: Point[] = [[0, x0, 2.4, z0, yaw, 0]];
  let gone = 0, y = 2.4, pitch = 0;
  for (const [name, seconds, speed, up, down] of [["wait", 4, 0, 2.4, 0], ["start, still", 2, 0, 2.4, 0], ["village, 10 m/s", 8, 10, 12, 0], ["to Nalati, 40 m/s", 10, 40, 120, -0.2], ["on", 0.5, 40, 120, -0.2]] as const) {
    const from = points.at(-1)![0];
    for (let i = 1; i <= seconds * 10; i++) {
      const k = i / (seconds * 10), s = k * k * (3 - 2 * k), m = gone + speed * i / 10;
      points.push([+(from + i / 10).toFixed(4), x0 + (CELL - x0) * m / d, y + (up - y) * s, z0 - z0 * m / d, yaw, pitch + (down - pitch) * s]);
    }
    gone += speed * seconds; y = up; pitch = down;
    legs.push({ name, from, to: +(from + seconds).toFixed(4), ...(name === "wait" ? { rest: true } : name === "on" ? {} : { look: true }) });
  }
  lines("nalati", "From the start in the village towards Nalati: still, at 10 m/s, and over the border at 40 m/s.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "nalati.json"), JSON.stringify(legs));
}

// From where people begin to Mossgate (cell 1, -1), and then at a walk through the halls under it: from the barrow's
// crossroads into the King's Hall, and from the Root Halls' shaft past the arch to the pool. Eyes 1.7 m above the floor.
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], [x0, z0] = [-74, 88], d = Math.hypot(CELL - x0, CELL + z0), yaw = Math.atan2(x0 - CELL, z0 + CELL);
  const points: Point[] = [[0, x0, 2.4, z0, yaw, 0]];
  let gone = 0, y = 2.4, pitch = 0;
  for (const [name, seconds, speed, up, down] of [["wait", 4, 0, 2.4, 0], ["start, still", 2, 0, 2.4, 0], ["village, 10 m/s", 8, 10, 12, 0], ["to Mossgate, 40 m/s", 16, 40, 110, -0.25], ["on", 0.5, 40, 110, -0.25]] as const) {
    const from = points.at(-1)![0];
    for (let i = 1; i <= seconds * 10; i++) {
      const k = i / (seconds * 10), s = k * k * (3 - 2 * k), m = gone + speed * i / 10;
      points.push([+(from + i / 10).toFixed(4), x0 + (CELL - x0) * m / d, y + (up - y) * s, z0 - (CELL + z0) * m / d, yaw, pitch + (down - pitch) * s]);
    }
    gone += speed * seconds; y = up; pitch = down;
    legs.push({ name, from, to: +(from + seconds).toFixed(4), ...(name === "wait" ? { rest: true } : name === "on" ? {} : { look: true }) });
  }
  const walk = 4, halls: [string, [x: number, floor: number, z: number][]][] = [
    ["King's Hall", [[-198, 12, 108], [-188, 12, 110], [-162, 9, 118], [-128, 8, 121]]],
    // Round the toadstools and rocks, 0.8 m clear of everything at the height of the eyes.
    ["Root Halls", [[-163.1, -98.9, -32.4], [-161.9, -98.8, -27.9], [-163.4, -99.1, -24.9], [-162.4, -99.1, -21.9], [-159.6, -99, -17.9], [-160.6, -99, -13.9], [-168.9, -98.8, -7.6], [-174.4, -99, -6.6],
      [-179.9, -100.2, -0.3], [-191.9, -101.2, 13.5], [-193.6, -100.7, 15.4], [-196.1, -100.5, 15.6], [-197.6, -101.8, 21.1], [-196.1, -102, 23.9], [-197.1, -101.9, 29.6], [-186.1, -102, 33.1], [-181.4, -101.9, 33.6],
      [-181.6, -101.9, 35.9], [-184.1, -102, 38.4], [-181.6, -102, 41.6], [-176.9, -102, 40.6], [-166.1, -102.6, 41.9], [-150.4, -103.8, 48.1]]],
  ];
  for (const [name, way] of halls) {
    const far = [0]; for (let i = 1; i < way.length; i++) far.push(far[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][2] - way[i - 1][2]));
    const at = (m: number) => { let i = 1; while (i < way.length - 1 && far[i] < m) i++; const k = Math.min(1, Math.max(0, (m - far[i - 1]) / (far[i] - far[i - 1]))); return way[i].map((v, j) => way[i - 1][j] + (v - way[i - 1][j]) * k); };
    // Corners are walked round: the place is the middle of 4 m of the way, and the eyes look 6 m on.
    const soft = (m: number) => { const n = 9, sum = [0, 0, 0]; for (let j = 0; j < n; j++) at(m + (j / (n - 1) - 0.5) * 4).forEach((v, q) => { sum[q] += v / n; }); return sum; };
    const last = far.at(-1)! - 6, start = +(points.at(-1)![0] + 0.1).toFixed(4), rest = 4, seconds = Math.floor((last - 2) / walk * 10) / 10;
    let turned = NaN;
    const stand = (t: number, m: number) => {
      const [x, floor, z] = soft(m), on = soft(m + 6); let to = Math.atan2(x - on[0], z - on[2]);
      if (!Number.isNaN(turned)) to = turned + Math.atan2(Math.sin(to - turned), Math.cos(to - turned));
      turned = to; points.push([+t.toFixed(4), CELL + x, floor + 1.7, -CELL + z, to, 0]);
    };
    stand(start, 2); stand(start + rest, 2);
    for (let i = 1; i <= (seconds + 0.5) * 10; i++) stand(start + rest + i / 10, 2 + walk * i / 10);
    legs.push({ name: `${name}, wait`, from: start, to: +(start + rest).toFixed(4), rest: true }, { name: `${name}, ${walk} m/s`, from: +(start + rest).toFixed(4), to: +(start + rest + seconds).toFixed(4), look: true }, { name: `${name}, on`, from: +(start + rest + seconds).toFixed(4), to: +(start + rest + seconds + 0.5).toFixed(4) });
  }
  legs.push({ name: "past the corner, 22 to 28 s", from: 22, to: 28, look: true });   // a short film of where world 27 had holes
  lines("mossgate", "From the start in the village to Mossgate, then at a walk through the King's Hall and the Root Halls under it.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "mossgate.json"), JSON.stringify(legs));
}

// Trees that leave with distance, seen while flying backwards away from them: Pine Hollow's (cell 0, -1; the cook lets
// them go at 1,100 to 1,200 m) and Driftwood's palms (cell 1, 1; at 4,000 m). For a small screen, `--size 1476x830`.
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], points: Point[] = [];
  let t = 0;
  for (const [name, x, z, from, to, speed, y, pitch] of [["pines", 0, -CELL, 250, 1250, 50, 120, -0.1], ["palms", CELL, CELL, 900, 3000, 100, 250, -0.12]] as const) {
    points.push([t, x, y, z + from, 0, pitch]);
    const rest = 6, seconds = (to - from) / speed;
    points.push([+(t + rest).toFixed(4), x, y, z + from, 0, pitch]);
    legs.push({ name: `${name}, wait`, from: t, to: +(t + rest).toFixed(4), rest: true }); t += rest;
    for (let i = 1; i <= (seconds + 0.5) * 10; i++) points.push([+(t + i / 10).toFixed(4), x, y, z + from + speed * i / 10, 0, pitch]);
    legs.push({ name: `${name}, ${speed} m/s`, from: t, to: +(t + seconds).toFixed(4), look: true }, { name: `${name}, on`, from: +(t + seconds).toFixed(4), to: +(t + seconds + 0.5).toFixed(4) });
    t = +(t + seconds + 0.6).toFixed(4);                          // and the next trees, somewhere else, at once
  }
  lines("trees-leave", "Backwards away from Pine Hollow's trees and from Driftwood's palms, to see at what distance they leave.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "trees-leave.json"), JSON.stringify(legs));
}

// Looking round on the spot where four heavy zones meet and the room for pages is full: a slow circle and back, then to
// and fro as a hand does with a mouse. For what comes and goes outside the view. Only in the ten-zone world (seed 81).
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], points: Point[] = [], start = Math.PI / 4, degree = Math.PI / 180;
  let t = 0;
  for (const [name, x, z, mouse] of [["first corner", 20, -25, 6], ["second corner", -11, -8, 0]] as const) {
    const go = (what: string, seconds: number, yaw: (at: number) => number, kind: { rest?: boolean; look?: boolean } = {}) => {
      for (let i = points.length && points.at(-1)![0] === t ? 1 : 0; i <= seconds * 20; i++) points.push([+(t + i / 20).toFixed(4), cell(x) + 281, 2, cell(z) + 281, start + yaw(i / 20) * degree, 0]);
      legs.push({ name: `${name}, ${what}`, from: t, to: +(t + seconds).toFixed(4), ...kind }); t = +(t + seconds).toFixed(4);
    };
    go("wait", 10, () => 0, { rest: true }); go("circle", 12, (s) => 30 * s, { look: true }); go("back", 12, (s) => 360 - 30 * s, { look: true });
    if (mouse) { go("rest", 2, () => 0); go("to and fro", mouse, (s) => 10 * (1 - Math.cos(2 * Math.PI * s)), { look: true }); }
    go("on", 0.5, () => 0);
    t = +(t + 0.1).toFixed(4);
  }
  lines("look-around", "On the spot at two corners of heavy zones: a circle at 30 degrees a second and back, then 20 degrees to and fro within a second.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "look-around.json"), JSON.stringify(legs));
}

// Half a turn within a quarter of a second, at three such corners, and then nothing moves: what still looks coarse, and
// for how long. The way it turns to is the one with the heavy zones; the last picture shows how it should be.
// Signposts stand in the middle of a crossroads: 8 m to the side of them both directions look out over a zone.
{
  const legs: { name: string; from: number; to: number; rest?: boolean; look?: boolean }[] = [], points: Point[] = [], to = Math.PI / 4;
  let t = 0;
  for (const [name, x, z] of [["34,35", 34, 35], ["20,-25", 20, -25], ["-11,-8", -11, -8]] as const) {
    const go = (what: string, seconds: number, yaw: (at: number) => number, kind: { rest?: boolean; look?: boolean } = {}) => {
      for (let i = points.length && points.at(-1)![0] === t ? 1 : 0; i <= seconds * 20; i++) points.push([+(t + i / 20).toFixed(4), road(x) - 8, 2, road(z) + 8, yaw(i / 20), 0]);
      legs.push({ name: `${name}, ${what}`, from: t, to: +(t + seconds).toFixed(4), ...kind }); t = +(t + seconds).toFixed(4);
    };
    go("wait", 20, () => to + Math.PI, { rest: true }); go("half turn", 3.75, (s) => to + Math.PI * Math.max(0, 1 - s / 0.25), { look: true }); go("on", 0.5, () => to);
    t = +(t + 0.1).toFixed(4);
  }
  lines("half-turn", "Half a turn in a quarter of a second at three corners of heavy zones, and then three and a half seconds of standing still.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "half-turn.json"), JSON.stringify(legs));
}

// The standing list of jumps: past every zone of the ten-zone world (seed 81), two at a time, one on each side of the
// road. Each stretch begins low and fast, so that detail has just given way and comes back while it is filmed.
{
  const legs: { name: string; from: number; to: number; look?: boolean }[] = [], points: Point[] = [];
  let t = 0;
  for (const [zones, x, z] of [["sky-reach + driftwood", 0, 1], ["village + nalati", 0, 0], ["pine-hollow + mossgate", 0, -1], ["brasscap + cratefall", 2, -1], ["cratefall + signal-dunes", 1, -3]] as const) {
    const at = road(x), last = zones.startsWith("cratefall");
    let south = z * CELL + 450, y = 1.7, pitch = 0;
    const go = (name: string, seconds: number, speed: number, up: number, down: number, look = false) => {
      for (let i = points.length && points.at(-1)![0] === t ? 1 : 0; i <= seconds * 10; i++) {
        const k = i / (seconds * 10), s = k * k * (3 - 2 * k);
        points.push([+(t + i / 10).toFixed(4), at, y + (up - y) * s, south - speed * i / 10, 0, pitch + (down - pitch) * s]);
      }
      legs.push({ name: `${zones}, ${name}`, from: t, to: +(t + seconds).toFixed(4), ...(look ? { look } : {}) });
      t = +(t + seconds).toFixed(4); south -= speed * seconds; y = up; pitch = down;
    };
    go("low", 8, 50, 1.7, 0); go("eye", 5, 10, 1.7, 0, true); go("up", 3, 30, 60, -0.12); go("60 m", 5, 60, 60, -0.12, true); go("on", 0.5, 60, 60, -0.12);
    if (last) { go("up again", 5, 50, 400, -0.3); go("400 m", 5, 100, 400, -0.3, true); go("on again", 0.5, 100, 400, -0.3); }
    t = +(t + 0.1).toFixed(4);                                  // and the next stretch, somewhere else, at once
  }
  lines("ten-zones", "Past every zone of the ten-zone world, low and fast, then 10 m/s at eye height and 60 m/s at 60 m: for the list of jumps.", ...points);
  writeFileSync(join(import.meta.dirname, "..", "scenarios", "legs", "ten-zones.json"), JSON.stringify(legs));
}

// The flight over worlds of many different zones: north along a road between cells, at 60 m, at 2 m, where the
// most pages are needed, and at 400 m. It ends low again, for the last half minute is what gets judged.
{
  const legs: [seconds: number, height: number][] = [[12, 60], [16, 2], [15, 400], [40, 2]], points: Point[] = [];
  let z = 2900, n = 0, height = 60;
  for (const [seconds, to] of legs) {
    const from = height;
    for (let i = 0; i < seconds * 10; i++, n++) {
      const t = n / 10, k = Math.min(1, i / Math.max(30, Math.abs(to - from) / 4));
      height = from + (to - from) * k * k * (3 - 2 * k);
      points.push([t, edge, height, z, 0.4 * Math.sin(0.5 * t), -0.05 - 0.25 * Math.min(1, height / 400)]);
      z -= 7;
    }
    height = to;
  }
  lines("kinds", "Over a world of many different zones: north at 70 m/s, at 60, 2, 400 and 2 m.", ...points);
}

// The benchmark's minute, for any world: north along one line at three heights, 18 s each, looking about, with
// 3 s of climbing between them. web/benchmark.js flies the same.
{
  const heights = [8, 60, 400], speeds = [30, 70, 110], pitches = [-0.02, -0.12, -0.3], points: Point[] = [];
  let z = 2385;
  for (let i = 0; i <= 600; i++) {
    const t = i / 10, leg = Math.min(2, Math.floor(t / 21)), k = Math.min(1, Math.max(0, (t - leg * 21 - 18) / 3)), next = Math.min(2, leg + 1), s = k * k * (3 - 2 * k);
    const mix = (a: number[]) => a[leg] + (a[next] - a[leg]) * s;
    if (i) z -= mix(speeds) / 10;
    points.push([t, edge, mix(heights), z, 0.5 * Math.sin(0.7 * t), mix(pitches)]);
  }
  lines("bench", "The benchmark's minute: north over the world at 8, 60 and 400 m, 18 s each, looking about.", ...points);
}
