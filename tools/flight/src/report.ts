// report.json for programs, report.md for people.
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { judge, MEANING, type Check, type Group } from "./judge.ts";
import { SERIES, SERIES_NAME } from "./memory.ts";
import type { Outcome } from "./run.ts";

const WORD = { pass: "ok", fail: "FAIL", missing: "not checked", unfit: "UNFIT", note: "" } as const;
const TITLE: Record<Group, string> = { conditions: "Conditions", frames: "Frame rate", memory: "Memory", world: "The world", holes: "Holes" };
const mb = (b: number | null | undefined) => (b === null || b === undefined ? "-" : `${(b / 1e6).toFixed(0)}`);

/** A markdown table no wider than 80 columns: the last column goes on its own line below
 *  the table when it doesn't fit. */
function checkTable(checks: Check[]): string {
  const rows = checks.map((c) => [c.name, WORD[c.status], c.detail]);
  const a = Math.max(5, ...rows.map((r) => r[0].length)), b = Math.max(6, ...rows.map((r) => r[1].length)), room = 80 - a - b - 10;
  const notes: string[] = [];
  const cells = rows.map(([n, s, d]) => {
    if (d.length <= room) return [n, s, d];
    notes.push(`- **${n}:** ${d}`);
    return [n, s, "see below"];
  });
  const c = Math.max(6, ...cells.map((r) => r[2].length)), line = (r: string[]) => `| ${r[0].padEnd(a)} | ${r[1].padEnd(b)} | ${r[2].padEnd(c)} |`;
  return [line(["Check", "Result", "Detail"]), `| ${"-".repeat(a)} | ${"-".repeat(b)} | ${"-".repeat(c)} |`, ...cells.map(line), ...(notes.length ? ["", ...notes] : [])].join("\n");
}

export interface Meta { url: string; scenario: string; when: string; command: string }

/** A run that broke off still leaves a report: why, how far it got, how busy the Mac was. */
export function writeBroken(folder: string, meta: Meta, error: Error, said: string[]) {
  mkdirSync(folder, { recursive: true });
  const verdict = error.constructor.name === "Unfit" ? "UNFIT" : "BROKE OFF", load = os.loadavg(), cores = os.cpus().length;
  writeFileSync(join(folder, "report.json"), JSON.stringify({ version: 1, ...meta, verdict, error: error.message, load, cores, steps: said }, null, 1));
  writeFileSync(join(folder, "report.md"), [`# Flight: ${verdict}`, "", `Nothing was judged: ${error.message}`, "",
    `- Page: ${meta.url}`, `- Command: \`flight ${meta.command}\``, `- When: ${meta.when}`,
    `- Load average when it ended: ${load.map((x) => x.toFixed(0)).join(", ")} (1, 5 and 15 minutes) on ${cores} cores`,
    "", "## How far it got", "", "```", ...said, "```", ""].join("\n"));
  return verdict;
}

export function writeReport(folder: string, o: Outcome, meta: Meta, wanted?: Group[]) {
  mkdirSync(folder, { recursive: true });
  const j = judge(o.facts, o.zero, wanted), f = j.frames, { page } = o.facts;
  const limited = wanted ? ` (only ${wanted.join(", ")} were judged)` : "";
  writeFileSync(join(folder, "evidence.json.gz"), gzipSync(JSON.stringify(o.evidence)));
  if (o.picture) writeFileSync(join(folder, "end.png"), o.picture);

  const { frames, trace, control, ...rest } = o.facts;
  const lean = (w: typeof frames) => w.map(({ shown, ...x }) => x);
  const leanControl = (c: typeof control.before) => c && { ruler: c.ruler, frames: lean([c.frames]), trace: c.trace && lean([c.trace]) };
  writeFileSync(join(folder, "report.json"), JSON.stringify({
    version: 1, ...meta, chrome: o.chrome, verdict: j.verdict, judged: wanted ?? "everything", checks: j.checks, frames: j.frames,
    busy: j.load, canvas: o.canvas, laps: o.laps, noScreenRecord: o.noScreen, hook: o.hook, pageOwnReport: o.own,
    memorySamples: o.memory, memoryBreakdown: o.breakdown, facts: { ...rest, frames: lean(frames), trace: trace && lean(trace), control: { before: leanControl(control.before), after: leanControl(control.after) } },
  }, null, 1));

  const out: string[] = [`# Flight: ${j.verdict}${limited}`, "", `${MEANING[j.verdict][0].toUpperCase()}${MEANING[j.verdict].slice(1)}.`, ""];
  if (j.load.length) out.push(`**The Mac was busy:** ${j.load.join("; ")}. Frame results from this run prove nothing.`, "");
  out.push(`- Scenario: ${o.hook === "full" ? meta.scenario : "none, the page flew itself"}, ${o.facts.seconds.toFixed(0)} s, ${o.laps} whole lap(s)`,
    `- Page: ${meta.url}`, `- Picture: ${o.canvas.width} x ${o.canvas.height} pixels${page ? `, ${page.picture.fovDegrees ? `${page.picture.fovDegrees} degree view, ` : ""}${page.adapter}` : ""}`,
    `- Browser: ${o.chrome}`, `- When: ${meta.when}`, `- Frames shown: ${f.refreshes ? `${f.fps.toFixed(2)} a second` : "none"}`);
  if (o.noScreen) out.push(`- macOS's screen record was not used: ${o.noScreen}`);
  if (o.facts.headed && o.canvas.height && o.canvas.height < 1900) out.push("- The plan's picture is a full screen, 1,964 pixels high. This one was smaller, so the graphics chip had less to do." + (/--fullscreen/.test(meta.command) ? " Chrome keeps its bars in full screen." : " Use `--fullscreen`."));
  for (const g of ["conditions", "frames", "memory", "world", "holes"] as Group[]) {
    const mine = j.checks.filter((c) => c.group === g);
    if (mine.length) out.push("", `## ${TITLE[g]}`, "", checkTable(mine));
  }
  out.push("", "## Every miss", "");
  if (!f.misses.length) out.push(f.refreshes ? "None." : "Nothing was shown at all.");
  else {
    out.push("Time is seconds from the start of the flight.", "", "|     Time | Missed | Why              | Lap |", "| -------: | -----: | ---------------- | --: |");
    const lapOf = (t: number) => o.memory.findLast((s) => s.at <= t)?.lap ?? 1;
    f.misses.slice(0, 300).forEach((m, i) => out.push(`| ${m.at.toFixed(3).padStart(8)} | ${(m.missed === m.most ? `${m.missed}` : `${m.missed}-${m.most}`).padStart(6)} | ${(o.facts.explained?.reasons[i] ?? "").padEnd(16)} | ${String(lapOf(m.at)).padStart(3)} |`));
    if (f.misses.length > 300) out.push("", `${f.misses.length - 300} more are in report.json.`);
  }
  if (o.memory.length) {
    out.push("", "## Memory, in MB", "", `| ${["Seconds", "Lap", ...SERIES.map((s) => SERIES_NAME[s])].join(" | ")} |`, `| ${["------:", "--:", ...SERIES.map((s) => `${"-".repeat(SERIES_NAME[s].length - 1)}:`)].join(" | ")} |`);
    const every = Math.max(1, Math.ceil(o.memory.length / 20));
    o.memory.filter((_, i) => i % every === 0 || i === o.memory.length - 1).forEach((s) =>
      out.push(`| ${s.at.toFixed(0).padStart(7)} | ${String(s.lap).padStart(3)} | ${SERIES.map((k) => mb(s[k]).padStart(SERIES_NAME[k].length)).join(" | ")} |`));
  }
  const busiest = o.facts.loads.reduce<(typeof o.facts.loads)[number] | null>((a, b) => (a && a.cpuBusy > b.cpuBusy ? a : b), null);
  if (busiest) out.push("", "## What else the Mac was doing", "", `Load average ${busiest.load1.toFixed(1)} on ${o.facts.cores} cores; processor ${(busiest.cpuBusy * 100).toFixed(0)}% busy at worst. The graphics chip was ${o.facts.before.gpuBusy === null ? "not measured" : `${(o.facts.before.gpuBusy * 100).toFixed(0)}% busy`} before the run.`, "", ...busiest.top.map((p) => `- ${p.cpu.toFixed(0)}% ${p.name}`));
  writeFileSync(join(folder, "report.md"), out.join("\n") + "\n");
  return j;
}
