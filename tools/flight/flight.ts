#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { allowWindows, needWindows } from "./src/chrome.ts";
import { EXIT, type Group } from "./src/judge.ts";
import { OUT } from "./src/native.ts";
import { compare, decodePng, encodePng, findHoles } from "./src/picture.ts";
import { loadLegs, loadScenario, scenarioNames } from "./src/scenario.ts";
import { openedIn } from "./src/own.ts";
import type { Leg } from "./src/ride.ts";
import { Steps, heldByParent, leaveTurn, takeTurn } from "./src/steps.ts";

const HELP = `flight: does Engine 2 really hold 120 FPS?

  flight run <url> [options]        fly a scenario in Chrome and judge it
      --headed                      a real window; nothing else can pass. Refused without
      --jake-agreed                 which says that the owner of this Mac agreed to a window
                                    for this very run. Everything else runs headless
      --fullscreen                  fills the screen, and asks the page (w, h in its address)
                                    to draw 3456 x 2234 (needs --headed; not with --holes)
      --scenario <name>             ${scenarioNames().join(", ")}, or a .json file
      --seconds <n>                 stop after this long
      --laps <n>                    instead of the scenario's own number
      --holes                       fly again, looking for magenta in every frame
      --checks <a,b>                judge only these: frames, memory, world, holes
      --size <w>x<h>                window size (1280x800)
      --trace                       record Chrome's trace too, to look for causes; it
                                    never judges
      --trace-only                  don't use macOS's screen record
      --no-control                  don't fly the almost empty page before and after;
                                    then frames can't pass
      --anyway                      go on when the Mac isn't fit; can't pass
  flight series <url> <url> ... [options of run]
                                    several pages in one window, with the control before,
                                    between and after them; judges frames unless --checks.
                                    "<url>#road" flies the scenario road on that page
  flight prove [--headed] [--overlay] [--trace]
                                    stall on purpose, check the stalls are found
  flight shoot <url> --scenario <name> --at <s,s,...>
                                    pictures at those times of the scenario
      --holes                       in holes mode, and count the magenta
  flight film <url> --scenario return [--size 3024x1964] [--per-second 30] [--delivery 2000]
                                    film it in fixed steps, and keep the parts where people look
      --delivery <MB/s>             let files in so fast (2000), by the engine's clock; 0: as fast as
                                    the Mac gives them
      --unmarked                    don't paint surfaces cyan that lack their near colours: the film
                                    shows what anybody sees, and doesn't count them
      --share                       may film beside one other film that also says --share
  flight film-look <folder> ...     search those parts for things that pop in; needs no browser
      --keep                        keep the raw pictures, some GB
  flight film-floats <new> <old>    pieces that float in one searched film and not in the other
  flight film-beside <new> <old>    places that show other colours than an older film of the same flight;
                                    before film-look, which deletes the pictures
  flight film-list <folder>         hold the jumps found against those of the last release
      --against <file>              against another list
      --save                        make them the list for later releases
  flight pops <url> --scenario <name>
                                    fly it in fixed steps and list what pops in
      --per-second <n>              pictures for each second of the flight (60)
      --size <w>x<h>                of a picture (1152x745)
      --from <s> --seconds <n>      only a part
      --worst <n>                   show so many, and look for their causes (10)
      --delivery <MB/s>             let files in only so fast, by the engine's clock
      --unpack <MB/s>               and unpack them so fast after that (300)
      --edges                       look at the edge of the picture only (the glow of lamps)
      --moving                      let wind, water and light move, not only detail
      --fault <s>:<mode>            change testMode in flight, as "3:{hide:2}"
  flight pops-prove <url>           a still scene, a turn, and pops made on purpose
  flight twin <url> --scenario <name>
                                    fly it with the skipping of hidden things and without,
                                    and compare every picture (--per-second, --size, --fault);
                                    --mode "within: 1" sets testMode for all of them
  flight light <url> --scenario <a,b>
                                    how evenly the brightness changes (--per-second, --moving)
  flight ride <url> <url> ... [--movie]
                                    fly each page in real time as anybody gets it, and tell
                                    how its detail moves, with a verdict (--scenario by-hand,
                                    --size 2992x1504 in pixels of the picture)
  flight swaps <url>                the camera stands still and only detail moves: what
                                    changes, and how far off (--only <a,b> by name, --bare
                                    without plants, --leaves also what is mostly green,
                                    --mode "hide: 2" without models, --worst <n> of each)
  flight load <url>                 load it five times by reload (--times), without a window,
                                    and tell the longest time Chrome's graphics process gave
                                    no answer, and whether the page came up each time
                                    (--size 3456x2234; --seconds 180 for each load). Also
                                    bytes, time and memory beside the plan's goals
      --flight <name>               fly this after the last load, and measure memory again
      --line <Mbit/s>               as over the internet
      --first <s>                   seconds until the first byte of each answer (0.03)
      --busy <n>                    every n-th file is answered with 503 the first time
      --slower <n>                  page and graphics process n times slower
      --small                       50 Mbit/s and 4 times slower; add pools=small yourself
      --poor                        4 Mbit/s, 2 s until the first byte, every 5th file 503
  flight weigh <url>                what the page's memory consists of (--size 3456x2234)
  flight kinds <url>                fails if 32, 100 or 1,000 different zones take more memory, disk or download
                                    (worlds from tools/zonegen/kinds.ts, --only 9,32 for a trial, --set heavy for heavy zones,
                                    --cells 33,81 --only 32 for the same zones in a larger world,
                                    --room 300 for one more flight in which the browser gives 300 MB of disk,
                                    --turns to let others at the card between two flights)
  flight tours <url> --only 32      visits a zone of every kind twice, after another world: memory, disk and the view
                                    at home may not change (--most 100 zones)
  flight load-prove                 stalls of known length, and pages that don't come up
  flight compare <a.png> <b.png>    greatest and mean difference, and a picture of it
  flight holes <a.png>              magenta pixels in a picture
  flight phone <url>                Simulator, WebKit, and Chrome slowed down
      --only <a,b>                  sim, webkit, slow
      --seconds <n>                 time to watch each one (20)

Instead of an address, give a build's folder. flight then serves it itself, and proves that it
is that build: flight load out/dist?world=world --data <folder with the worlds>
      --server <program>            if it isn't target/release/server
An address of "test" is the tool's own pretend engine; "test?hole=1&leak=gpu:20" makes it
misbehave (testpage/engine.js lists how).
Reports go to out/flight/<time>/. Exit: 0 pass, 1 fail, 2 unfit, 3 incomplete, 4 unreliable,
5 broke off or did not start. Only one flight runs at a time; --wait waits for its turn.`;

const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    headed: { type: "boolean" }, "jake-agreed": { type: "boolean" }, fullscreen: { type: "boolean" }, holes: { type: "boolean" }, overlay: { type: "boolean" },
    "trace-only": { type: "boolean" }, trace: { type: "boolean" }, "no-control": { type: "boolean" }, anyway: { type: "boolean" }, help: { type: "boolean" },
    seconds: { type: "string" }, scenario: { type: "string" }, laps: { type: "string" }, checks: { type: "string" },
    size: { type: "string" }, at: { type: "string" }, from: { type: "string" }, worst: { type: "string" }, "per-second": { type: "string" }, fault: { type: "string", multiple: true }, moving: { type: "boolean" }, edges: { type: "boolean" }, movie: { type: "boolean" }, whole: { type: "boolean" }, parts: { type: "string" }, against: { type: "string" }, save: { type: "boolean" }, keep: { type: "boolean" }, "jumps-ok": { type: "boolean" }, frames: { type: "string" }, bare: { type: "boolean" }, leaves: { type: "boolean" }, mode: { type: "string" }, times: { type: "string" }, small: { type: "boolean" }, poor: { type: "boolean" }, first: { type: "string" }, busy: { type: "string" }, line: { type: "string" }, slower: { type: "string" }, flight: { type: "string" }, wait: { type: "boolean" }, turns: { type: "boolean" }, share: { type: "boolean" }, unmarked: { type: "boolean" }, data: { type: "string" }, server: { type: "string" }, delivery: { type: "string" }, unpack: { type: "string" }, only: { type: "string" }, set: { type: "string" }, most: { type: "string" }, cells: { type: "string" }, room: { type: "string" },
  },
});
const [command, ...rest] = positionals;
const number = (name: string, text: string | undefined) => {
  if (text === undefined) return null;
  if (!(+text > 0)) throw new Error(`--${name} needs a number above zero`);
  return +text;
};
const need = (what: string, x: string | undefined) => { if (!x) throw new Error(`${what} is missing; try: flight help`); return x; };
/** The files that an address opens. */
function filesOf(url: string): string[] {
  const files = openedIn(url);
  if (!files) throw new Error("the world, as in <folder>?world=world, or ?zone=village, is missing; try: flight help");
  return files;
}
/** Throws unless a build's folder comes with a folder of worlds, and names one that is in it. */
function checkBuild(url: string, named: boolean, data: string | undefined) {
  const folder = need("--data <folder with the worlds>", data);
  if (!named) return;
  for (const f of filesOf(url)) if (!existsSync(join(folder, f))) throw new Error(`${join(folder, f)} isn't there`);
}
/** The address given, a build's folder on a server of our own, or our own pretend engine. `worlds`: those that will
 *  be opened, if not the one in the address. */
/** With several builds, `--data one,two` gives each its own: tables fit only the build they were made for. */
function dataFor(i: number): string { const all = need("--data <folder with the worlds>", v.data).split(","); return all[i] ?? all[0]; }
async function address(i = 0, worlds?: string[]): Promise<string> {
  const url = need("the address", rest[i]);
  const [build, query = ""] = url.split("?");
  if (existsSync(join(build, "client_bg.wasm"))) {
    const { ownServer } = await import("./src/own.ts");
    worlds ??= filesOf(url);
    const own = await ownServer({ build, data: dataFor(i), worlds, server: v.server });
    return `${own.url}?${query}`;
  }
  if (!/^test(\?|$)/.test(url)) return url;
  const { serve } = await import("./src/serve.ts");
  return (await serve(join(import.meta.dirname, "testpage"))).url + url.slice(4);
}
const folder = join(OUT, new Date().toISOString().slice(0, 19).replaceAll(":", "-"));

function scenario() {
  const s = loadScenario(v.scenario ?? "corner-dive"), laps = number("laps", v.laps);
  if (laps && !s.loop) throw new Error(`${s.name} doesn't loop, so it has no laps`);
  return laps ? { ...s, laps: Math.floor(laps) } : s;
}

/** What the commands below load only when they need it. test/early.test.ts keeps the list whole. */
const LATER = ["beside", "filmed", "floats", "jumplist", "kinds", "light", "load", "own", "phone", "popfly", "popprove", "prove", "report", "ride", "run", "series", "serve", "shoot", "swaps", "tours", "twin", "weigh"];

/** Files at 2,000 MB/s and unpacked at 300, unless told otherwise. 0: as fast as the Mac gives them, so that a film
 *  depends on what else the Mac is doing. All films before 24 December 2026 without --delivery were made that way. */
const filmDelivery = () => (v.delivery === "0" ? null : { wire: (number("delivery", v.delivery) ?? 2000) * 1e6, unpack: (number("unpack", v.unpack) ?? 300) * 1e6 });

/** With --turns: gives the card back, and stands in line for it anew behind all others. */
async function nextTurn() {
  const place = join(OUT, "running"), wait = () => new Promise((r) => setTimeout(r, 2000));
  if (heldByParent(place)) return;
  leaveTurn(place);
  do await wait(); while (takeTurn(place));
}

async function main(): Promise<number> {
  if (!command || command === "help" || v.help) { console.log(HELP); return 0; }
  if (v["jake-agreed"]) allowWindows();
  if (v.headed) needWindows();
  if (["run", "series", "prove", "shoot", "phone", "pops", "pops-prove", "film", "twin", "light", "ride", "swaps", "load", "load-prove", "weigh", "kinds", "tours"].includes(command)) {
    // What is missing is told now, and not after an hour in the line.
    for (const r of rest) if (existsSync(join(r.split("?")[0], "client_bg.wasm"))) checkBuild(r, !["kinds", "tours"].includes(command), dataFor(rest.indexOf(r)));
    if (v.scenario) for (const name of v.scenario.split(",")) loadScenario(name);
    // All parts are loaded before the wait: one that is changed meanwhile wouldn't fit those that were loaded at the start.
    await Promise.all(LATER.map((part) => import(`./src/${part}.ts`)));
    // Only a film whose files are held back by the engine's own clock doesn't care what else the Mac is doing.
    const shares = !!v.share;
    if (shares && !(command === "film" && filmDelivery())) throw new Error("--share is only for film, and not with --delivery 0");
    const running = join(OUT, "running");
    let busy = heldByParent(running) ? null : takeTurn(running, undefined, shares);
    if (busy && v.wait) console.log(`waiting for another flight to end (process ${busy.other})`);
    while (busy && v.wait) { await new Promise((r) => setTimeout(r, 2000)); busy = takeTurn(running, undefined, shares); }
    if (busy) throw new Error(`another flight is open, and two would spoil each other (process ${busy.other})`);
  }
  if (command === "run" || command === "series") {
    const { fly } = await import("./src/run.ts");
    const { writeBroken, writeReport } = await import("./src/report.ts");
    const url = await address();
    const groups = (v.checks ?? (command === "series" ? "frames" : undefined))?.split(",") as Group[] | undefined;
    for (const g of groups ?? []) if (!["frames", "memory", "world", "holes"].includes(g)) throw new Error(`--checks: no such check as ${g}`);
    if (v.fullscreen && !v.headed) throw new Error("--fullscreen needs --headed");
    const [width, height] = (v.size ?? "1280x800").split("x").map(Number);
    if (!(width > 200 && height > 200)) throw new Error("--size looks like 1280x800");
    mkdirSync(folder, { recursive: true });
    const s = scenario(), steps = new Steps();
    const meta = { url, scenario: s.name, when: new Date().toISOString(), command: process.argv.slice(2).join(" ") };
    const options = {
      scenario: s, seconds: number("seconds", v.seconds), headed: !!v.headed, fullscreen: v.fullscreen, width, height,
      holes: v.holes, traceOnly: v["trace-only"], trace: v.trace || v["trace-only"], anyway: v.anyway, noControl: v["no-control"], folder, steps, checks: groups,
    };
    if (command === "series") {
      if (v["no-control"]) throw new Error("a series always flies its controls");
      const { flySeries, ownPath, seriesExit } = await import("./src/series.ts");
      const pages = await Promise.all(rest.map(async (_, i) => {
        const { url, path } = ownPath(await address(i));
        return { url, scenario: path ? loadScenario(path) : s };
      }));
      const r = await flySeries(options, pages, meta);
      console.log("");
      r.controls.forEach((c, i) => console.log(`control ${i + 1}  ${c}`));
      for (const f of r.flights) {
        console.log(`\n${f.judgement?.verdict ?? "BROKE OFF"}  ${f.scenario}  ${f.url}`);
        if (f.error) console.log(`  ${f.error}`);
        for (const c of f.judgement?.checks ?? []) if (c.status !== "pass") console.log(`  ${c.status.padEnd(8)} ${c.name}: ${c.detail}`);
        if (f.judgement?.load.length) console.log(`  busy     ${f.judgement.load.join("; ")}`);
        console.log(join(f.folder, "report.md"));
      }
      return seriesExit(r);
    }
    const outcome = await fly({ ...options, url }).catch((e: Error) => {
      console.log(`\n${writeBroken(folder, meta, e, steps.lines)}\n${join(folder, "report.md")}`);
      throw e;
    });
    const j = writeReport(folder, outcome, meta, groups);
    console.log(`\n${j.verdict}${groups ? ` (${groups.join(", ")} only)` : ""}`);
    for (const c of j.checks) if (c.status !== "pass") console.log(`  ${c.status.padEnd(8)} ${c.name}: ${c.detail}`);
    if (j.load.length) console.log(`  busy     ${j.load.join("; ")}`);
    console.log(join(folder, "report.md"));
    return EXIT[j.verdict];
  }
  if (command === "prove") {
    const { prove, showProof } = await import("./src/prove.ts");
    mkdirSync(folder, { recursive: true });
    const r = await new Steps().within("stalling on purpose", 180, () => prove({ headed: !!v.headed, glass: !!v.headed, overlay: v.overlay, trace: v.trace || !v.headed }));
    writeFileSync(join(folder, "prove.json"), JSON.stringify(r));
    const { text, ok } = showProof(r);
    console.log(text);
    return ok ? 0 : 1;
  }
  if (command === "shoot") {
    const { shoot } = await import("./src/shoot.ts");
    const s = scenario(), times = need("--at", v.at).split(",").map(Number);
    if (times.some((t) => !(t >= 0 && t <= s.lapSeconds))) throw new Error(`--at takes seconds from 0 to ${s.lapSeconds}`);
    const target = await address();
    const shots = await new Steps().within("taking pictures", 120 + 65 * times.length, () => shoot({ url: target, scenario: s, times, holes: !!v.holes, folder, size: v.size ?? "1280x800" }));
    for (const x of shots) console.log(`${x.file}${v.holes ? `  ${x.holes} magenta pixels${x.box ? ` in ${x.box.join(",")}` : ""}` : ""}`);
    return v.holes && shots.some((x) => x.holes) ? 1 : 0;
  }
  if (command === "pops") {
    const { flyPops, Page, toldJumped } = await import("./src/popfly.ts"), steps = new Steps();
    const speed = number("delivery", v.delivery), delivery = speed ? { wire: speed * 1e6, unpack: (number("unpack", v.unpack) ?? 300) * 1e6 } : null;
    const faults = v.fault?.map((f) => ({ at: +f.slice(0, f.indexOf(":")), mode: f.slice(f.indexOf(":") + 1) }));
    const page = await Page.open(await address(), v.size ?? "1152x745", steps);
    const r = await flyPops(page, {
      scenario: scenario(), perSecond: number("per-second", v["per-second"]) ?? 60, folder, steps,
      seconds: number("seconds", v.seconds), from: number("from", v.from), worst: number("worst", v.worst) ?? 10, faults, moving: v.moving, edges: v.edges, delivery,
    }).finally(() => page.close());
    console.log(`\n${r.pops} pops that stay, ${r.flashes} flickers, ${r.unsteady} changes at unsteady things (${r.edges} of all these at the edge) in ${r.frames} pictures`);
    for (const p of r.found) if (!p.cause || p.cause.real || p.kind === "unsteady") console.log(`  ${p.t.toFixed(3)} s ${p.kind.padEnd(8)}  strength ${p.most.toFixed(0).padStart(3)}, ${String(p.patches.length).padStart(4)} patches at ${p.box.join(",")}  ${p.cause?.words ?? ""}`);
    console.log(join(folder, "pops.md"));
    const c = r.counted;
    console.log(`${c.full ? `FAILED: lists were full in ${c.full} pictures, up to ${c.leftOut} things left out` : "nothing left out for want of room"}; ${c.late} late groups${c.after === null ? "" : ` and ${c.after} after others`}, worst ${c.px === null ? "unknown" : `${c.px.toFixed(1)} pixels`}`);
    console.log(`the page says that at once came or went: ${toldJumped(c.jumped)}`);
    return r.pops || c.full || !v["jumps-ok"] && c.jumped && Object.values(c.jumped).some((n) => n > 0) ? 1 : 0;
  }
  if (command === "film") {
    const { Page } = await import("./src/popfly.ts"), { flyFilm, toldHoles } = await import("./src/filmed.ts"), steps = new Steps(), s = scenario();
    const legs = loadLegs<Leg>(v.scenario ?? s.name, s), delivery = filmDelivery();
    for (const i of rest.keys()) {
      const page = await Page.open(await address(i), v.size ?? "3024x1964", steps);
      const r = await flyFilm(page, { scenario: s, legs, perSecond: number("per-second", v["per-second"]) ?? 30, seconds: number("seconds", v.seconds), folder: join(folder, String(i + 1)), steps, delivery, frames: number("frames", v.frames) ?? undefined, from: number("from", v.from) ?? undefined, whole: v.whole, unmarked: v.unmarked, only: v.parts?.split(";").map((p) => p.trim()) }).finally(() => page.close());
      console.log(`${r.url}, build ${r.build}: ${r.said}\n${toldHoles(r).text}`);
    }
    return 0;
  }
  if (command === "film-look") {
    const { lookAt, toldLook } = await import("./src/filmed.ts");
    let bad = 0;
    for (const f of rest) { const r = await lookAt(f, (what) => console.log(what), undefined, v.keep); console.log(`\n${toldLook(r)}`); if (r.legs.some((l) => l.pops) || !v["jumps-ok"] && r.page && Object.values(r.page).some((n) => n > 0)) bad = 1; }
    return bad;
  }
  if (command === "film-floats") {
    // Floating pieces that an older film of the same flight doesn't show; both must have been searched.
    const { fresh } = await import("./src/floats.ts"), [now, old] = [0, 1].map((i) => JSON.parse(readFileSync(join(need("the folders of a new and an old film, both searched", rest[i]), "look.json"), "utf8")));
    if (now.film.scenario !== old.film.scenario || now.film.size !== old.film.size) throw new Error("these are films of different flights or sizes");
    let bad = 0;
    for (const l of now.legs) {
      const o = old.legs.find((x: { name: string }) => x.name === l.name), sure = [l, o].every((x) => x?.floats?.every((f: { path?: unknown }) => f.path) && x.sky >= 0.05);
      const more = sure ? fresh(l.floats, o.floats) : [];
      if (!sure || more.length) bad = 1;
      console.log(`${l.name}: ${sure ? `${l.floats.length} floating pieces, ${o.floats.length} in the old film, ${more.length} new` : "NOT CHECKED"}${more.map((f) => `\n  ${f.from.toFixed(2)}-${f.to.toFixed(2)} s, ${f.area} pixels at ${f.at.toFixed(2)} s, ${f.box.join(",")}`).join("")}`);
    }
    return bad;
  }
  if (command === "film-beside") {
    const { beside, toldBeside } = await import("./src/beside.ts"), [now, old] = [0, 1].map((i) => need("the folders of a new and an old film", rest[i])), r = beside(now!, old!);
    console.log(toldBeside(r));
    return r.alone.length || r.parts.some((p) => p.offs.length) ? 1 : 0;
  }
  if (command === "film-list") {
    // Holds the jumps of a searched film against a list, or keeps them as the list for later releases.
    const { listOf, against, toldHeld } = await import("./src/jumplist.ts"), now = listOf(JSON.parse(readFileSync(join(need("the folder of a searched film", rest[0]), "look.json"), "utf8")));
    const file = v.against ?? join(import.meta.dirname, "lists", `${now.scenario}.json`);
    if (v.save) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(now)}\n`); console.log(`kept ${file}`); return 0; }
    const before = JSON.parse(readFileSync(file, "utf8")), held = against(now, before);
    console.log(toldHeld(held, now, before));
    return held.some((h) => h.came.length || h.unjudged) ? 1 : 0;
  }
  if (command === "twin") {
    const { Page } = await import("./src/popfly.ts"), { flyTwins, told } = await import("./src/twin.ts"), steps = new Steps();
    const faults = v.fault?.map((f) => ({ at: +f.slice(0, f.indexOf(":")), mode: f.slice(f.indexOf(":") + 1) }));
    const page = await Page.open(await address(), v.size ?? "1152x745", steps);
    let bad = 0;
    try {
      for (const name of need("--scenario", v.scenario).split(",")) {
        const r = await flyTwins(page, { scenario: loadScenario(name), perSecond: number("per-second", v["per-second"]) ?? 60, folder: join(folder, name), steps, faults, base: v.mode });
        if (r.differs.length || r.room.on.full) bad = 1;
        console.log(`\n${name}, build ${r.build}: ${told(r)}\n${join(folder, name, "twin.md")}`);
      }
    } finally { await page.close(); }
    return bad;
  }
  if (command === "light") {
    const { Page } = await import("./src/popfly.ts"), { flyLight } = await import("./src/light.ts"), steps = new Steps();
    const page = await Page.open(await address(), v.size ?? "576x372", steps);
    try {
      for (const name of need("--scenario", v.scenario).split(",")) {
        const r = await flyLight(page, { scenario: loadScenario(name), perSecond: number("per-second", v["per-second"]) ?? 120, folder: join(folder, name), steps, moving: !!v.moving });
        console.log(`${name}, build ${r.build}: brightness ${r.light[0].toFixed(1)} to ${r.light.at(-1)!.toFixed(1)}, in ${r.takes.toFixed(2)} s; at most ${r.step.toFixed(2)} in one picture (at ${r.at.toFixed(3)} s); one way and back: ${r.pumped.toFixed(2)}`);
      }
      console.log(folder);
    } finally { await page.close(); }
    return 0;
  }
  if (command === "ride") {
    const { ride, told } = await import("./src/ride.ts"), steps = new Steps(), s = loadScenario(v.scenario ?? "by-hand");
    const legs = loadLegs<Leg>(v.scenario ?? s.name, s);
    const [width, height] = (v.size ?? "2992x1504").split("x").map(Number);
    let bad = 0;
    for (const i of rest.keys()) {
      const to = join(folder, String(i + 1)), r = await ride({ url: await address(i), scenario: s, legs, movie: !!v.movie, folder: to, steps, width, height });
      if (r.verdict.some((m) => !m.ok)) bad = 1;
      console.log(`\n${told(r)}\n${to}`);
    }
    return bad;
  }
  if (command === "swaps") {
    const { Page } = await import("./src/popfly.ts"), { flySwaps, spots } = await import("./src/swaps.ts"), steps = new Steps(), only = v.only?.split(",");
    const page = await Page.open(await address(), v.size ?? "1496x752", steps);
    const r = await flySwaps(page, spots().filter((s) => !only || only.some((o) => s.name.includes(o))), { folder, steps, worst: number("worst", v.worst) ?? 6, mode: [v.bare && "bare: true", v.mode].filter(Boolean).join(", "), leaves: !!v.leaves }).finally(() => page.close());
    for (const s of r.spots) console.log(`${s.name}: ${s.swaps} changes; land ${s.detail}, copies ${s.copies}${s.full ? `; FAILED: lists full in ${s.full} pictures, up to ${s.leftOut} left out` : ""}`);
    console.log(join(folder, "swaps.md"));
    for (const s of r.spots) if (s.late.length) console.log(`${s.name}: ${s.late.length} things came late, though the page had said it was settled`);
    return r.swaps.length || r.spots.some((s) => s.full || s.late.length) ? 1 : 0;
  }
  if (command === "load") {
    const { loads, told } = await import("./src/load.ts"), [width, height] = (v.size ?? "3456x2234").split("x").map(Number);
    const r = await loads({ url: await address(), times: number("times", v.times) ?? 5, folder, steps: new Steps(), width, height, limit: number("seconds", v.seconds) ?? undefined, flight: v.flight,
      small: { mbit: number("line", v.line) ?? (v.poor ? 4 : v.small ? 50 : null), latency: 1000 * (number("first", v.first) ?? (v.poor ? 2 : v.line || v.small ? 0.03 : 0)),
        busy: number("busy", v.busy) ?? (v.poor ? 5 : 0), slower: number("slower", v.slower) ?? (v.small ? 4 : 1) } });
    console.log(`\n${told(r)}\n${folder}`);
    return r.verdict.some((m) => !m.ok) ? 1 : 0;
  }
  if (command === "weigh") {
    const { weigh, weightOf } = await import("./src/weigh.ts"), [width, height] = (v.size ?? "3456x2234").split("x").map(Number);
    console.log(`\n${weightOf(await weigh({ url: await address(), folder, steps: new Steps(), width, height, limit: number("seconds", v.seconds) ?? 180 }))}\n${folder}`);
    return 0;
  }
  if (command === "kinds") {
    const set = v.set === "heavy" ? "heavy" : "light", { flyKinds, KINDS, toldKinds } = await import("./src/kinds.ts"), [width, height] = (v.size ?? "3456x2234").split("x").map(Number);
    const { worldOf } = await import("../zonegen/kinds.ts"), kinds = v.only?.split(",").map(Number) ?? (v.cells ? [32] : set === "heavy" ? [9, 32] : KINDS), cells = v.cells?.split(",").map(Number) ?? [33];
    const url = await address(0, cells.flatMap((c) => kinds.map((k) => worldOf(k, set, c))));
    const r = await flyKinds({ url, folder, steps: new Steps(), width, height, scenario: loadScenario(v.scenario ?? "kinds"), kinds, set, cells, red: rest[1] ? await address(1, kinds.map((k) => worldOf(k, set, cells[0]))) : undefined, quota: v.room === undefined ? undefined : number("room", v.room)! * 1e6, between: v.turns ? nextTurn : undefined });
    console.log(`\n${toldKinds(r)}\n${folder}`);
    return r.verdict.some((m) => !m.ok) ? 1 : 0;
  }
  if (command === "tours") {
    const { flyTours } = await import("./src/tours.ts"), [width, height] = (v.size ?? "3456x2234").split("x").map(Number);
    const { worldOf } = await import("../zonegen/kinds.ts"), set = v.set === "heavy" ? "heavy" : "light", kinds = number("only", v.only) ?? 32;
    const r = await flyTours({ url: await address(0, [9, kinds].map((k) => worldOf(k, set))), folder, steps: new Steps(), width, height, kinds, set, cells: 33, most: number("most", v.most) ?? 100 });
    console.log(`\n${r.verdict.map((m) => `${m.ok ? "ok  " : "FAIL"} ${m.name}: ${m.detail}`).join("\n")}\nbuild ${r.toured.build}\n${folder}`);
    return r.verdict.some((m) => !m.ok) ? 1 : 0;
  }
  if (command === "load-prove") {
    const { proveLoads } = await import("./src/load.ts");
    mkdirSync(folder, { recursive: true });
    return proveLoads(folder, new Steps());
  }
  if (command === "pops-prove") {
    const { provePops } = await import("./src/popprove.ts");
    return provePops(await address(), folder, new Steps(), v.size ?? "1152x745");
  }
  if (command === "compare") {
    const [a, b] = [0, 1].map((i) => decodePng(readFileSync(resolve(need("a picture", rest[i])))));
    const d = compare(a, b), file = join(folder, "difference.png");
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, encodePng(d.image));
    console.log(`greatest ${d.max} at ${d.at.join(",")}, mean ${d.mean.toFixed(4)}, ${(d.changed * 100).toFixed(3)}% of pixels off by more than 2\n${file}`);
    return 0;
  }
  if (command === "holes") {
    const h = findHoles(decodePng(readFileSync(resolve(need("a picture", rest[0])))));
    console.log(h.box ? `${h.pixels} magenta pixels, in ${h.box.join(",")}` : "no magenta");
    return h.pixels ? 1 : 0;
  }
  if (command === "phone") {
    const { phone } = await import("./src/phone.ts");
    mkdirSync(folder, { recursive: true });
    const only = v.only?.split(",");
    const target = await address(), seconds = number("seconds", v.seconds) ?? 20;
    return new Steps().within("trying the page on other browsers", 600 + 4 * seconds, () => phone({ url: target, scenario: scenario(), seconds, only, folder, log: (l) => console.log(l) }));
  }
  throw new Error(`no such command: ${command}; try: flight help`);
}

main().then((code) => process.exit(code), (e) => { console.error(`flight: ${e.message}`); process.exit(e.constructor.name === "Unfit" ? EXIT.UNFIT : 5); });
