// The jumps of one release held against those of another, on the same flight. The flight is the same to the frame,
// so whatever the search counts wrongly, as a lamp post that passes, stands in both lists and says nothing.
import type { Jump, Looked } from "./filmed.ts";

export interface JumpList { build: string; url: string; scenario: string; size: string; parts: { name: string; seconds: number; unjudged: number[]; jumps: Pick<Jump, "t" | "kind" | "size" | "strength" | "box" | "layer" | "page">[] }[] }

export function listOf(r: Looked): JumpList {
  return { build: r.film.build, url: r.film.url.replace(/^https?:\/\/[^/]+/, ""), scenario: r.film.scenario, size: r.film.size,
    parts: r.legs.map((l) => ({ name: l.name, seconds: l.seconds, unjudged: l.unjudged, jumps: l.jumps.map(({ places: _, ...j }) => ({ ...j, strength: Math.round(j.strength) })) })) };
}

/** Seconds and pixels of the half picture by which a jump may lie elsewhere and still be the same one. */
const SOON = 0.1, NEAR = 16;
type One = JumpList["parts"][number]["jumps"][number];
const same = (a: One, b: One) => Math.abs(a.t - b.t) <= SOON + 1e-6 && a.box[0] - NEAR < b.box[2] && b.box[0] - NEAR < a.box[2] && a.box[1] - NEAR < b.box[3] && b.box[1] - NEAR < a.box[3];

export interface Held { name: string; seconds: number; now: number; before: number; came: One[]; went: One[]; unjudged: number }
/** Part by part. Throws when the two didn't fly the same flight at the same size: then nothing can be said. */
export function against(now: JumpList, before: JumpList): Held[] {
  for (const k of ["scenario", "size"] as const) if (now[k] !== before[k]) throw new Error(`the lists differ in ${k}: ${now[k]} and ${before[k]}`);
  return now.parts.map((p) => {
    const old = before.parts.find((q) => q.name === p.name);
    if (!old) throw new Error(`the list to compare with has no part "${p.name}"`);
    return { name: p.name, seconds: p.seconds, now: p.jumps.length, before: old.jumps.length, unjudged: p.unjudged.length,
      came: p.jumps.filter((j) => !old.jumps.some((o) => same(j, o))), went: old.jumps.filter((o) => !p.jumps.some((j) => same(j, o))) };
  });
}

export function toldHeld(held: Held[], now: JumpList, before: JumpList): string {
  const row = (...c: (string | number)[]) => `| ${c.map((x, i) => (i ? String(x).padStart(8) : String(x).padEnd(30))).join(" | ")} |`, sum = (f: (h: Held) => number) => held.reduce((n, h) => n + f(h), 0);
  return [`# Jumps of ${now.build} against ${before.build}`, "", `Flight ${now.scenario}, ${now.size}. New: in no place and moment of the older list. Gone: only in that one.`, "",
    row("Part", "Now", "Before", "New", "Gone"), `|${"-".repeat(32)}|${Array(4).fill("-".repeat(10)).join("|")}|`,
    ...held.map((h) => row(h.name, h.now, h.before, h.came.length, h.went.length)), row("All", sum((h) => h.now), sum((h) => h.before), sum((h) => h.came.length), sum((h) => h.went.length)), "",
    ...(sum((h) => h.unjudged) ? [`Pictures that nobody judged, as over a tenth of them changed: ${sum((h) => h.unjudged)}.`, ""] : []),
    ...held.flatMap((h) => h.came.map((j) => `- NEW, ${h.name}: ${j.t.toFixed(2)} s, ${j.size} pixels, strength ${j.strength}, at ${j.box.join(",")}${j.layer ? `, in ${j.layer}` : ""}`))].join("\n") + "\n";
}
