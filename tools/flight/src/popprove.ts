// Proof of the pop finder on the real page: nothing where nothing pops, and every pop made on
// purpose at its own frame.
import { join } from "node:path";
import { flyPops, Page, type Fault } from "./popfly.ts";
import type { Pose, Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";

// On the border of a village and a Glowfen, over the road.
const HERE: Pose = [0, 0, 0, -281.25, 30, 281.25, 0.3, -0.1];
// Higher, away from the edges of the roads, where two surfaces fight for the same place.
const HIGH: Pose = [0, 0, 0, -281.25, 120, 281.25, 0.3, -0.3];
// Low over a village.
const LOW: Pose = [0, 0, 0, -200, 12, 200, -0.8, -0.35];
const path = (name: string, to: Partial<Record<number, number>>, seconds: number, from = HERE): Scenario => {
  const end = from.map((v, i) => to[i] ?? v) as Pose;
  end[0] = seconds;
  return { name, about: "", laps: 1, lapSeconds: seconds, loop: false, poses: [from, end] };
};
/** Between two pictures, so there is no doubt which one is the first to show it. */
const at = (frame: number) => (frame - 0.5) / 60;

const CASES: { what: string; scenario: Scenario; faults?: Fault[]; expect: number[] }[] = [
  { what: "a still view", scenario: path("still", {}, 0.5), expect: [] },
  { what: "a quarter turn in 1.5 s", scenario: path("turn", { 6: 0.3 + Math.PI / 2 }, 1.5), expect: [] },
  { what: "zones beyond the next one shown late, standing still", scenario: path("late-zones", {}, 0.5), faults: [{ at: 0, mode: "{within:1}" }, { at: at(15), mode: "{}" }], expect: [15] },
  { what: "the copies of models gone at once, in flight at 60 m/s", scenario: path("copies", { 5: 231.25 }, 50 / 60, HIGH), faults: [{ at: at(25), mode: "{hide:2}" }], expect: [25] },
  { what: "all plants gone at once, turning low over a village", scenario: path("plants", { 6: -0.4 }, 50 / 60, LOW), faults: [{ at: at(25), mode: "{bare:true}" }], expect: [25] },
  { what: "copies missing from one single frame", scenario: path("flicker", {}, 0.5), faults: [{ at: at(15), mode: "{hide:2}" }, { at: at(16), mode: "{}" }], expect: [15] },
];

/** `url` must have no glow (bloom=0): the glow of a lamp goes out at once when the lamp leaves the picture. */
export async function provePops(url: string, folder: string, steps: Steps, size: string): Promise<number> {
  const lines: string[] = [], page = await Page.open(url, size, steps);
  let bad = 0;
  try {
    for (const c of CASES) {
      const r = await flyPops(page, { scenario: c.scenario, perSecond: 60, folder: join(folder, c.scenario.name), steps, worst: 3, faults: c.faults ?? [{ at: 1e9, mode: "{}" }] });
      const at = [...new Set(r.all.filter((p) => p.kind !== "unsteady").map((p) => p.frame))].sort((x, y) => x - y);
      // What the page does by itself on the way may come too, but the pop made on purpose must lead by far.
      const total = (f: (n: number) => boolean) => r.all.filter((p) => p.kind !== "unsteady" && f(p.frame)).reduce((s, p) => s + p.most * p.patches, 0);
      const ok = (c.expect.length ? c.expect.every((f) => at.includes(f)) && total((f) => c.expect.includes(f)) > 5 * total((f) => !c.expect.includes(f)) : !at.length) && (c.scenario.name !== "flicker" || r.all.some((p) => p.kind === "flash"));
      if (!ok) bad++;
      lines.push(`${ok ? "right" : "WRONG"}  ${c.what}: ${r.pops} pops and ${r.flashes} flickers${at.length ? ` in picture ${at.join(", ")}` : ""}, expected ${c.expect.length ? `the strongest in picture ${c.expect.join(", ")}` : "none"}; strongest ${Math.max(0, ...r.all.map((p) => p.most))}, left over ${r.noise.toFixed(2)}, ${r.unsteady} changes at unsteady things`);
      steps.say(lines.at(-1)!);
    }
  } finally { await page.close(); }
  console.log(`\n${lines.join("\n")}\n${folder}`);
  return bad ? 1 : 0;
}
