// Old against new, and nothing else: the only way from a measured time to a number that may be quoted.
//
// Five numbers had to be taken back in one night, each time because old and new had run while the Mac was
// differently busy. So both take turns in one run (old, new, new, old, ...), and each new visit has its old one
// right beside it. If a pair doesn't fit together it is flown again, and if too few fit there is NO NUMBER.
// This file decides; `../pair.ts` runs it.
import { writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";

export type Side = "old" | "new";
/** One visit, as whoever made it tells it. */
export interface Visit {
  side: Side;
  /** The address without its path. No two visits may share one, or the second finds what the first left on disk. */
  address: string;
  browser: string;
  /** Of the window, in points: 1728x1117. */
  size: string;
  /** Line in Mbit/s and ms until an answer begins; null: as fast as this Mac. */
  mbit: number | null;
  delay: number;
  /** Load average before and after. */
  load: [before: number, after: number];
  /** What was wrong with it. A visit with a fault has no times. */
  wrong: string[];
  /** Name with its unit ("button, s") and what was measured. */
  numbers: Record<string, number>;
}
export interface Rules {
  /** So many of each side have to count. */
  each: number;
  /** By this share of the larger one the loads of a pair may differ. */
  share: number;
  /** Below this load, half the cores, nobody waits for one, so differences there don't matter. */
  idle: number;
}
export const RULES: Rules = { each: 4, share: 0.2, idle: cpus().length / 2 };
/** Less than three of each says nothing about the spread. */
export const LEAST = 3;

/** Who is next: old, new, new, old, old, new, new, old ... Whatever gets slower or faster all the time falls on both alike. */
export const turn = (n: number): Side => (n % 4 === 0 || n % 4 === 3 ? "old" : "new");

const mean = (l: readonly number[]) => l.reduce((a, b) => a + b, 0) / l.length;
export const median = (list: readonly number[]) => { const l = [...list].sort((a, b) => a - b), h = l.length >> 1; return l.length % 2 ? l[h]! : (l[h - 1]! + l[h]!) / 2; };
const width = (l: readonly number[]) => Math.max(...l) - Math.min(...l);
const line = (v: Visit) => (v.mbit === null ? "no limit" : `${v.mbit} Mbit/s`) + `, ${v.delay} ms`;

/** Why these two may not be set side by side, or null. */
export function unlike(a: Visit, b: Visit, rules: Rules = RULES): string | null {
  if (a.side === b.side) return `both are ${a.side}`;
  for (const v of [a, b]) if (v.wrong.length) return `the ${v.side} one went wrong: ${v.wrong.join("; ")}`;
  if (a.address === b.address) return `both visits went to ${a.address}`;
  for (const [what, x, y] of [["browser", a.browser, b.browser], ["window", a.size, b.size], ["line", line(a), line(b)]] as const) if (x !== y) return `another ${what}: ${x} and ${y}`;
  const [low, high] = [mean(a.load), mean(b.load)].sort((x, y) => x - y) as [number, number];
  if (!Number.isFinite(low + high)) return "a load is missing";
  if (high > rules.idle && (high - low) / high > rules.share) return `load ${low.toFixed(1)} and ${high.toFixed(1)} differ by ${Math.round((high - low) / high * 100)} %, allowed are ${Math.round(rules.share * 100)} %`;
  return null;
}

export interface Row { name: string; old: number[]; new: number[]; /** New less old, of the medians. */ change: number; differs: boolean }
export interface Verdict { rows: Row[]; /** Why there is no number. */ why: string[]; /** Pairs that count, and why others don't. */ fit: [Visit, Visit][]; left: string[]; faults: string[] }

/** Real is a difference only if every new visit lies on the same side of every old one, and the medians are further apart than
 *  either side is wide. With four of each, chance alone gets there in 1 of 100 numbers; just "further apart" would be 3 of 100. */
const differs = (o: number[], n: number[]) => (Math.max(...o) < Math.min(...n) || Math.max(...n) < Math.min(...o)) && Math.abs(median(n) - median(o)) > Math.max(width(o), width(n));

/** The visits in the order in which they were made; each two that follow each other are a pair. */
export function judge(visits: readonly Visit[], rules: Rules = RULES): Verdict {
  const each = Math.max(LEAST, rules.each), v: Verdict = { rows: [], why: [], fit: [], left: [], faults: visits.flatMap((x, i) => x.wrong.map((w) => `visit ${i + 1}, ${x.side}: ${w}`)) };
  for (const side of ["old", "new"] as const) if (!visits.some((x) => x.side === side)) v.why.push(`the ${side} side is missing`);
  const used = new Set<string>();
  for (let i = 0; i < visits.length; i += 2) {
    const a = visits[i]!, b = visits[i + 1];
    const no = !b ? "it has no partner" : unlike(a, b, rules) ?? [a, b].flatMap((x) => (used.has(x.address) ? [`${x.address} was visited before`] : []))[0];
    for (const x of [a, b]) if (x) used.add(x.address);
    if (no) v.left.push(`pair ${i / 2 + 1}: ${no}`); else v.fit.push([a, b!]);
  }
  // All of them have to be made alike, not only the two of each pair.
  for (const [what, of] of [["browser", (x: Visit) => x.browser], ["window", (x: Visit) => x.size], ["line", line]] as const) { const all = [...new Set(v.fit.flat().map(of))]; if (all.length > 1) v.why.push(`more than one ${what}: ${all.join(" and ")}`); }
  if (!v.why.length && v.fit.length < each) v.why.push(`only ${v.fit.length} of the ${each} pairs that are needed fit together`);
  if (v.why.length) return v;
  const of = (side: Side) => v.fit.map((p) => p.find((x) => x.side === side)!), names = [...new Set(v.fit.flat().flatMap((x) => Object.keys(x.numbers)))];
  for (const name of names) {
    const o = of("old").map((x) => x.numbers[name]), n = of("new").map((x) => x.numbers[name]);
    if (![...o, ...n].every((x) => typeof x === "number" && Number.isFinite(x))) { v.left.push(`"${name}" isn't there in every visit`); continue; }
    v.rows.push({ name, old: o as number[], new: n as number[], change: median(n as number[]) - median(o as number[]), differs: differs(o as number[], n as number[]) });
  }
  if (!v.rows.length) v.why.push("no visit says a number that all of them say");
  return v;
}

const short = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
/** "8.20 (7.90-8.61)" */
const spread = (l: number[]) => `${short(median(l))} (${short(Math.min(...l))}-${short(Math.max(...l))})`;
/** What may be printed: numbers only side by side, or why there are none. Tables stay within 80 columns. */
export function told(visits: readonly Visit[], v: Verdict): string {
  const out: string[] = ["| Visit | Side | Load        | Right |", "|------:|------|-------------|-------|"];
  visits.forEach((x, i) => out.push(`| ${String(i + 1).padStart(5)} | ${x.side.padEnd(4)} | ${x.load.map((l) => l.toFixed(1)).join(" - ").padEnd(11)} | ${(x.wrong.length ? "WRONG" : "yes").padEnd(5)} |`));
  const first = visits[0];
  if (first) out.push("", `${first.browser}, window ${first.size}, line ${line(first)}.`);
  if (v.faults.length) out.push("", ...v.faults.map((f) => `WRONG ${f}`));
  if (v.left.length) out.push("", ...v.left.map((l) => `Not counted: ${l}`));
  out.push("");
  if (v.why.length) return [...out, ...v.why.map((w) => `NO NUMBER: ${w}.`)].join("\n");
  out.push(`${v.fit.length} pairs count. Median, and in brackets the lowest and the highest.`, "",
    "| What                   |              Old |              New |   New to old  |", "|------------------------|-----------------:|-----------------:|--------------:|");
  for (const r of v.rows) out.push(`| ${r.name.slice(0, 22).padEnd(22)} | ${spread(r.old).padStart(16)} | ${spread(r.new).padStart(16)} | ${(r.differs ? `${r.change > 0 ? "+" : ""}${short(r.change)}` : "no difference").padStart(13)} |`);
  const blind = v.rows.filter((r) => !r.differs);
  if (blind.length) out.push("", `"No difference" means none was found. Too small to be found here: ${blind.map((r) => `${r.name} below about ${short(Math.max(width(r.old), width(r.new)))}`).join("; ")}.`);
  return out.join("\n");
}

/** Makes the visits, and flies further pairs for those that don't fit, up to twice as many as are needed.
 *  Whoever measures says what they saw; load and turn are written down here, so nobody can leave them out. */
export async function takeTurns(visit: (side: Side, nth: number) => Promise<Omit<Visit, "side" | "load">>, rules: Rules = RULES, more: { load?: () => number; said?: (line: string) => void; rest?: () => Promise<void>; /** Begins to watch who else draws; what it gives ends that and says what was wrong. */ watch?: () => Promise<() => Promise<string[]>> } = {}): Promise<{ visits: Visit[]; verdict: Verdict }> {
  const load = more.load ?? (() => loadavg()[0]!), each = Math.max(LEAST, rules.each), visits: Visit[] = [];
  let verdict = judge(visits, rules);
  for (let pair = 0; pair < 2 * each && verdict.fit.length < each; pair++) {
    for (const n of [2 * pair, 2 * pair + 1]) {
      await more.rest?.();
      const side = turn(n), before = load(), seen = await more.watch?.();
      let got: Omit<Visit, "side" | "load">;
      try { got = await visit(side, n); } catch (e) { got = { address: `none ${n}`, browser: "", size: "", mbit: null, delay: 0, wrong: [`it broke off: ${(e as Error).message}`], numbers: {} }; }
      if (seen) got = { ...got, wrong: [...got.wrong, ...(await seen())] };
      visits.push({ ...got, side, load: [before, load()] });
      more.said?.(`visit ${n + 1}, ${side}: ${got.wrong.length ? `WRONG ${got.wrong.join("; ")}` : "right"}, load ${visits.at(-1)!.load.map((l) => l.toFixed(1)).join(" - ")}`);
    }
    verdict = judge(visits, rules);
    // The same side wrong each time won't get right by going on.
    for (const side of ["old", "new"] as const) { const last = visits.filter((x) => x.side === side).slice(-LEAST); if (last.length === LEAST && last.every((x) => x.wrong.length)) return { visits, verdict }; }
  }
  return { visits, verdict };
}

/** 0: numbers. 1: a visit went wrong. 3: no number. */
export const code = (v: Verdict) => (v.faults.length ? 1 : v.why.length ? 3 : 0);

// ---- for a script that makes one visit -----------------------------------------------------------

/** What a visit hands on: all but the side and the load, which whoever starts it writes down. */
export type Said = Omit<Visit, "side" | "load">;
/** A script that measures calls this at the end of its visit. If `../pair.ts` hasn't started it, nobody hears it. */
export function hand(visit: Said): void { if (process.env.PAIR_FILE) writeFileSync(process.env.PAIR_FILE, JSON.stringify(visit)); }
/** Stands in place of every time that one visit alone has measured. */
export const ALONE = "in turns";
export const WHY = `"${ALONE}": one visit says right or wrong, never how long. Old against new: tools/flight/pair.ts`;
/** Takes the times out of a line for people. Sizes stay: they don't depend on how busy the Mac is. */
export const timeless = (text: string) => text.replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|seconds|fps)\b/g, ALONE);
