// Quiet or not: may the card's times of a visit be believed? They may if the card was awake, had the same clock for old and
// new at each place, the empty scene cost the same each time and nobody else drew. This only says yes or no. Never turn a time into one at
// another clock: tried on 24 December, and the same picture came out at least 30 % dearer at 60 pictures a second.
//
//   import { quiet } from ".../tools/probe/quiet/quiet.ts";
//   const visit = await quiet();                          // before Chrome starts, as a child of this process
//   await visit.stretch("empty", async () => { ...; return ms; });    // the empty scene, twice or more
//   await visit.stretch("camp, old", async () => { ...; return ms; }, "camp");      // the third word is the place:
//   await visit.stretch("camp, new", async () => { ...; return ms; }, "camp");      // what is subtracted has the same one
//   const { wrong, lines } = await visit.end();           // wrong is empty: the numbers count
//
// A light scene may keep the clock lower than a heavy one, so only the stretches of one place are held against each other,
// and only they may be subtracted. Stretches without a place count as one place.
//
// A stretch is only the seconds that are measured, without loading. The page must draw as fast as it can, with Chrome's
// --disable-gpu-vsync --disable-frame-rate-limit: at 60 a second the card sleeps in between, and no visit counts.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { watch } from "../../flight/src/others.ts";

/** The name of the empty scene's stretches. */
export const EMPTY = "empty";
/** `awake`: at least this share of the time. `clock`, `empty`: the highest may be so many times the lowest. */
export const LIMITS = { awake: 0.99, clock: 1.05, empty: 1.1 };

/** `ms`: what the page measured, untouched. `awake`: 0 to 1. */
export interface Stretch { name: string; place?: string; ms: number; awake: number; mhz: number }

const apart = (all: number[], times: number) => !(Math.min(...all) > 0 && Math.max(...all) <= Math.min(...all) * times);

/** What is wrong with a visit, or nothing. `others`: what `watch` of tools/flight says. */
export function judge(all: readonly Stretch[], others: readonly string[] = []): string[] {
  const wrong = [...others], empty = all.filter((s) => s.name === EMPTY).map((s) => s.ms);
  const places = Map.groupBy(all.filter((s) => s.name !== EMPTY), (s) => s.place ?? "");
  for (const s of all) {
    if (!(s.ms > 0)) wrong.push(`${s.name}: no time`);
    if (!(s.awake >= LIMITS.awake)) wrong.push(`${s.name}: the card was awake for ${(s.awake * 100).toFixed(1)} % of the time only`);
  }
  for (const [place, there] of places) {
    const clocks = there.map((s) => s.mhz);
    if (place && there.length < 2) wrong.push(`${place}: measured once only, there is nothing to compare it with`);
    if (apart(clocks, LIMITS.clock)) wrong.push(`${place || "all but the empty scene"}: the clock moved: ${clocks.join(", ")} MHz`);
  }
  if (empty.length < 2) wrong.push("the empty scene wasn't measured twice");
  else if (apart(empty, LIMITS.empty)) wrong.push(`the empty scene moved: ${empty.map((e) => e.toFixed(3)).join(", ")} ms`);
  return wrong;
}

export const say = (s: Stretch) => `${s.name}: ${s.ms.toFixed(3)} ms, at ${s.mhz} MHz, awake ${(s.awake * 100).toFixed(1)} %`;

/** Compiles clock.c once, into out/, which git doesn't keep. */
function program(): string {
  const source = join(import.meta.dirname, "clock.c"), folder = join(import.meta.dirname, "../../../out/probe");
  const file = join(folder, `clock-${createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 12)}`);
  if (existsSync(file)) return file;
  mkdirSync(folder, { recursive: true });
  execFileSync("clang", ["-O1", "-Wall", "-o", `${file}.${process.pid}`, source, "-framework", "CoreFoundation", "-framework", "IOKit", "-lIOReport"], { stdio: "inherit" });
  renameSync(`${file}.${process.pid}`, file);
  return file;
}

/** The card's clock. `lap` says how it was since the last lap. */
export function clock() {
  const reader = spawn(program(), [], { stdio: ["pipe", "pipe", "inherit"] }), lines = createInterface({ input: reader.stdout })[Symbol.asyncIterator]();
  reader.stdin.on("error", () => { /* it has ended, and `lap` says so */ });
  const lap = async (): Promise<{ awake: number; mhz: number }> => {
    reader.stdin.write("\n");
    const line = await lines.next();
    if (line.done) throw new Error("the card's clock can't be read");
    const [awake, mhz] = line.value.split(" ").map(Number) as [number, number];
    return { awake, mhz };
  };
  return { lap, end: () => { reader.stdin.end(); } };
}

/** Watches a visit from now on. Whatever is started by `root` is ours; everybody else must not draw. */
export async function quiet(root = process.pid) {
  const reader = clock(), all: Stretch[] = [];
  await reader.lap();
  const others = await watch(root);
  return {
    /** Runs `measure`, which returns the ms the page measured, and notes how the card was meanwhile. Old and new of one
     *  `place` must have the same clock. */
    async stretch(name: string, measure: () => Promise<number>, place?: string): Promise<Stretch> {
      await reader.lap();
      const ms = await measure(), s = { name, ...(place === undefined ? {} : { place }), ms, ...await reader.lap() };
      all.push(s);
      return s;
    },
    async end() { reader.end(); return { wrong: judge(all, await others()), lines: all.map(say) }; },
  };
}
