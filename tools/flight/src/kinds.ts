// Does a world of more different zones cost more memory, more disk or more download? The same flight over the same land, made of 9, 32, 100
// and 1,000 kinds of zones, each in a fresh Chrome. The first world is flown twice: if it doesn't agree with
// itself, nothing can be said about the others, and that isn't a pass. The worlds come from tools/zonegen/kinds.ts.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { openLine } from "./line.ts";
import type { Mark } from "./ride.ts";
import { CELL, type Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import { apart as inParts, type Look, mostKept, storedIn } from "./stored.ts";
import { type Bytes, emptyChrome, most, total, usual, WholeMeter } from "./whole.ts";
import { cellsOf, fileOf, type Kind, worldOf } from "../../zonegen/kinds.ts";

/** The most that the page ever keeps on disk, by its own source: one limit for any number of kinds. */
export function storeLimit(source = readFileSync(new URL("../../../crates/client/src/kept.rs", import.meta.url), "utf8")): number {
  const said = /^pub const MOST: u64 = ([\d_]+);/m.exec(source);
  if (!said) throw new Error("crates/client/src/kept.rs doesn't say any more how much the page keeps at most");
  return Number(said[1].replaceAll("_", ""));
}

/** 600 and 1,000 both have more openings than may come: only two such worlds show that the limit doesn't grow. */
export const KINDS = [9, 32, 100, 600, 1000];
/** Jake's rule: "a fixed amount of memory / ram / disk whether its 9 32 100 or 1000". How much more more kinds may
 *  take, how much poorer their picture may be, seconds until ready, seconds of chance in that, bytes kept on the
 *  player's disk, and milliseconds more of the drawing worker's time in a frame than in the world before.
 *  The disk takes 108% of the files of all zones of the world, and never more than the page's own limit, whatever the
 *  number of zones or kinds. Below it, it may differ from world to world, so only the limit is judged.
 *  Of a zone that isn't needed only the opening may come, with its .tables: so many bytes of one, and of all of them.
 *  `late`: so many groups more than in the first world may come late in a flight: a handful is chance.
 *  `atOnce`: the share of the page slots that stays free for what is on its way.
 *  `past` is what may be on its way when the page breaks off its first request at the opening's end. */
export const LIMITS = { more: 0.05, poorer: 0.05, ready: 120, slower: 2, disk: storeLimit(), cpu: 0.5, opening: 6.5e6, openings: 4e8, past: 2e6, top: 0.1, late: 20, atOnce: 0.15 };
/** Cells that the player needs on every side of the one they are in, corners included. */
const NEAR = 2;
/** Seconds of standing still before the flight, and the part of its end that is judged. */
const STAND = 10, END = 30;

/** What the engine drew, twice a second. */
export interface Drew { detail: number; copies: number; triangles: number; leftOut: number; waiting: number; /** Free page slots. */ spare: number; /** Groups that came later than they were wanted, since the page was opened, and how many pixels off the worst of them was. */ late?: number; latePx?: number; /** Rows of the cells' tables that the frame walked through; null from a page that doesn't say. */ rows: number | null; /** Kinds with a seat, for each sort of seat; empty from a page that doesn't say. */ seats: Record<string, number> }
/** Different zones that a place or a way needs, and the size of their whole files with their .tables. */
export interface Met { zones: number; bytes: number }
/** Zones, what came of them, and the most that came of one. */
export interface Part { zones: number; bytes: number; most: number }
/** What came of the zones, sorted by whether the way needs them. */
export interface Taken { /** Needed ones of which more came than the whole file, once. */ twice: Part; /** Not needed: only their openings came. */ openings: Part; /** Not needed, and yet detail of them came. */ detail: Part }
/** How far the opening of a zone goes in its file (front and coarse look), and the size of its .tables. */
export interface Opening { end: number; tables: number }
export interface Flown {
  /** What tells the worlds apart: the kinds in it, or its cells each way. */ kinds: number; /** Different zones in it. */ zones: number; again: boolean; /** Why it never got ready, or didn't fly to its end. */ failed: string; seconds: number;
  /** One could fly; the .tables beside the zones are of this build. */ started: boolean; tables: boolean | null;
  /** Bytes of the whole browser. */ empty: Bytes; rest: Bytes | null; flying: Bytes | null; peak: Bytes | null;
  /** The graphics process at its highest, loading included. */ card: number | null;
  /** Milliseconds of the drawing worker, and draws, in the middle frame of the end. */ cpu: number | null; draws: number | null;
  /** Bytes that came from the site until one could fly, and in all. */ until: number | null; came: number | null;
  /** What lies round the start, and along the start and the whole flight. */ start: Met | null; route: Met | null;
  /** What came of which zones until one could fly, and in all. */ first: Taken | null; whole: Taken | null;
  /** Bytes of the page's workers and its picture's targets, as the page says. */ inPage?: number | null;
  /** The openings of all zones of the world that the way doesn't need. */ outside: Met | null;
  /** The disk, every two seconds. */ kept: Look[]; /** So many bytes were all that the browser let the page keep. */ quota?: number;
  drew: Drew[]; errors: number; /** Shaders the page gave up on: what wears them is drawn with the shared look. */ refused: number; load: number; build: string;
}
let flights = 0;
const nothing = (kinds: number, again: boolean): Flown => ({ kinds, zones: kinds, again, failed: "", seconds: 0, started: false, tables: null, cpu: null, draws: null, empty: { gpu: 0, page: 0, rest: 0 }, rest: null, flying: null, peak: null, card: null, until: null, came: null, start: null, route: null, first: null, whole: null, outside: null, kept: [], drew: [], errors: 0, refused: 0, load: loadavg()[0], build: "" });
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const size = (b: number | null) => (b === null ? "-" : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
const mb = (b: Bytes | null) => size(b && total(b));
const percent = (x: number) => `${x > 0 ? "+" : ""}${(100 * x).toFixed(1)}%`;
const MORE = `at most +${100 * LIMITS.more}%`;

/** What is compared with the first world, each a line of its own. Each has to agree with itself in the world that
 *  is flown twice, before it can say anything about the others. */
type Measure = { name: string; of: (f: Flown) => (number | null)[]; told: (f: Flown, d: number[]) => string; /** Less is worse. */ less?: true;
  /** It depends on how many different zones the way meets, so only worlds in which that is the same are held against each other. */ way?: true };
const least = (a: number[]) => (a.length ? Math.min(...a) : null);
const highest = (a: (number | null)[]) => (a.length && a.every((x) => x !== null) ? Math.max(...a as number[]) : null);
const MEASURES: Measure[] = [
  { name: "memory", of: (f) => [f.rest && total(f.rest), f.flying && total(f.flying)], told: (_, d) => `the browser ${percent(d[0])} at rest, ${percent(d[1])} in flight` },
  { name: "graphics memory", of: (f) => [f.card], told: (f, d) => `${size(f.card)} at its highest, ${percent(d[0])}` },
  { name: "memory of the page's own workers", of: (f) => [f.inPage ?? null], told: (f, d) => `${size(f.inPage ?? null)}, ${percent(d[0])}` },
  { name: "draws a frame", of: (f) => [f.draws], told: (f, d) => `${f.draws}, ${percent(d[0])}` },
  { name: "free page slots", of: (f) => [least(f.drew.map((x) => x.spare))], told: (f, d) => `${least(f.drew.map((x) => x.spare))} at the fewest, ${percent(d[0])}`, less: true, way: true },
  { name: "rows visited a frame", of: (f) => [highest(f.drew.map(zoneRows))], told: (f, d) => `${highest(f.drew.map(zoneRows))} at the most for the zones that show something, ${percent(d[0])}; ${highest(f.drew.map((x) => x.rows))} with the rows of open files and plants, which grow with the kinds up to their seats` },
];

/** Groups that came late while it flew. */
const lateOf = (f: Flown) => { const a = f.drew.map((x) => x.late).filter((x) => x !== undefined); return a.length ? a.at(-1)! - a[0]! : null; };

/** Kinds that may have a seat at once. However many there are in the world, no more than these. */
export const SEATS: Record<string, number> = { seats_file: 640, seats_tables: 24, seats_plants: 16, seats_models: 96, seats_shaders: 24 };
/** The rows for zones that show something. The others are one for each kind with an open file or with plants. */
export const zoneRows = (d: Drew) => (d.rows === null || d.seats.seats_file === undefined || d.seats.seats_plants === undefined ? null : d.rows - d.seats.seats_file - d.seats.seats_plants);

/** `asked`: the worlds that have to be there, the one to compare with first. Each rule is a line of its own.
 *  `unit`: what they differ in. */
export function judgeKinds(flown: Flown[], asked: number[], unit = "kinds"): Mark[] {
  const marks: Mark[] = [], add = (name: string, ok: boolean, detail: string) => marks.push({ name, ok, detail });
  const good = (f?: Flown): f is Flown => !!f && !f.failed && !!f.rest && !!f.flying && !!f.card && f.drew.length > 0;
  const why = (f?: Flown) => f?.failed || "it wasn't measured";
  const base = flown.find((f) => f.kinds === asked[0] && !f.again), twin = flown.find((f) => f.kinds === asked[0] && f.again), worlds = asked.map((kinds) => flown.find((f) => f.kinds === kinds && !f.again));
  /** How much more than in the first world; null if one of them has no number. */
  const apart = (m: Measure, a: Flown, b: Flown) => { const [x, y] = [m.of(a), m.of(b)], d = x.map((v, i) => (v === null || !y[i] ? NaN : v / y[i]! - 1)); return d.every(Number.isFinite) ? d : null; };

  // A row for each kind with a seat costs a little time, so this has a fixed room and not a share: the second world
  // against the first, and all larger ones against the second. Two flights over one world have to agree within half of it.
  const CPU = "processor time a frame", ms = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(2)} ms`;
  const cpuSure = good(base) && good(twin) && base.cpu !== null && twin.cpu !== null && Math.abs(twin.cpu - base.cpu) <= LIMITS.cpu / 2;
  const sure = new Set<Measure>();
  if (!good(base) || !good(twin)) add(`${asked[0]} ${unit}, flown twice`, false, `nothing to compare with: ${why(good(base) ? twin : base)}`);
  else {
    const told = MEASURES.map((m) => {
      const d = apart(m, twin, base);
      if (d?.every((x) => Math.abs(x) <= LIMITS.more)) sure.add(m);
      return `${m.name} ${d ? d.map(percent).join(" and ") : "not measured"}${sure.has(m) ? "" : " (can't be judged)"}`;
    });
    add(`${asked[0]} ${unit}, flown twice`, sure.size === MEASURES.length && cpuSure, [...told, `${CPU} ${twin.cpu === null || base.cpu === null ? "not measured" : `${ms(twin.cpu - base.cpu)}`}${cpuSure ? "" : " (can't be judged)"}`].join(", "));
  }

  // The download may depend on the way that is flown. From some number of kinds on the way meets equally many
  // different zones; from there on nothing may grow.
  const meets = Math.max(0, ...worlds.map((f) => f?.route?.zones ?? 0)), wide = worlds.find((f) => f?.route && f.route.zones === meets);

  for (const [i, kinds] of asked.entries()) {
    const f = worlds[i], name = (what: string) => `${kinds} ${unit}: ${what}`;
    // A page that refuses a world, or that works out for itself what visitors get ready-made, isn't the page they see.
    add(name("starts"), !!f?.started && f.tables === true, !f?.started ? why(f) : f.tables ? `ready after ${f.seconds.toFixed(0)} s` : "it got ready, but with .tables that are missing or made for another build: make them again");
    const seats = Object.entries(SEATS).map(([k, room]) => ({ k: k.slice(6), room, most: good(f) ? highest(f.drew.map((x) => x.seats[k] ?? null)) : null }));
    add(name("seats"), seats.every((s) => s.most !== null && s.most <= s.room), !good(f) ? why(f) : seats.map((s) => `${s.k} ${s.most ?? "not measured"} of ${s.room}`).join(", "));
    if (i) {
      const compare = good(f) && good(base);
      add(name("time until you fly"), compare && f.seconds <= base.seconds * (1 + LIMITS.more) + LIMITS.slower, !good(f) ? why(f) : `${f.seconds.toFixed(1)} s${good(base) ? ` against ${base.seconds.toFixed(1)} s (at most +${100 * LIMITS.more}% and ${LIMITS.slower} s)` : ", with nothing to compare with"}`);
      for (const m of MEASURES) {
        const d = compare ? apart(m, f, base) : null;
        if (!good(f)) add(name(m.name), false, why(f));
        else if (!good(base)) add(name(m.name), false, `nothing to compare with; it has ${m.of(f).map((v) => (v === null ? "-" : v > 1e6 ? size(v) : +v.toFixed(2))).join(" and ")}`);
        else if (!d) add(name(m.name), false, "it wasn't measured");
        else if (m.way && (f === wide || f.route?.zones !== meets)) add(name(m.name), true, `${m.told(f, d)}; told only, since the way meets ${f.route?.zones ?? "-"} different zones here and ${base.route?.zones ?? "-"} there`);
        else if (m.way && good(wide)) {
          const e = apart(m, f, wide), ok = !!e && e.every((x) => (m.less ? -x : x) <= LIMITS.more);
          add(name(m.name), sure.has(m) && ok, `${e ? m.told(f, e) : "it wasn't measured"} against ${wide.kinds} ${unit}${sure.has(m) ? "" : ", but not to be trusted"}`);
        }
        else add(name(m.name), sure.has(m) && d.every((x) => (m.less ? -x : x) <= LIMITS.more), `${m.told(f, d)} (${m.less ? `at most -${100 * LIMITS.more}%` : MORE})${sure.has(m) ? "" : ", but not to be trusted"}`);
      }
      const than = i === 1 ? base : worlds[1], more = good(f) && good(than) && f.cpu !== null && than.cpu !== null ? f.cpu - than.cpu : null;
      add(name(CPU), cpuSure && more !== null && more <= LIMITS.cpu, !good(f) ? why(f) : f.cpu === null ? "it wasn't measured" : more === null ? `${f.cpu.toFixed(2)} ms in the drawing worker, with nothing to compare with` : `${f.cpu.toFixed(2)} ms in the drawing worker, ${ms(more)} against ${than!.kinds} ${unit} (at most +${LIMITS.cpu} ms)${cpuSure ? "" : ", but not to be trusted"}`);
      const late = compare ? [lateOf(f), lateOf(base)] : [null, null];
      if (late[0] === null || late[1] === null) { if (!compare || f.drew.some((x) => x.late !== undefined)) add(name("late pieces"), false, good(f) ? "nothing to compare with" : why(f)); }
      else add(name("late pieces"), late[0] <= late[1] * (1 + LIMITS.more) + LIMITS.late, `${late[0]} groups came late in flight, against ${late[1]} (at most +${100 * LIMITS.more}% and ${LIMITS.late}); the worst was ${(highest(f.drew.map((x) => x.latePx ?? null)) ?? 0).toFixed(1)} pixels off`);
      if (!compare) add(name("the picture"), false, good(f) ? "nothing to compare with" : why(f));
      else {
        // Memory saved by drawing less isn't saved.
        const of = (g: Flown, k: "detail" | "copies" | "triangles") => middle(g.drew.map((x) => x[k])), sorts = ["detail", "copies", "triangles"] as const, poorer = sorts.some((k) => !(of(f, k) >= of(base, k) * (1 - LIMITS.poorer)));
        const out = Math.max(...f.drew.map((x) => x.leftOut));
        add(name("the picture"), !poorer && !out && !f.errors, `${sorts.map((k) => `${k} ${+of(f, k).toFixed(2)} against ${+of(base, k).toFixed(2)}`).join(", ")}; at most ${out} left out, ${f.errors} errors of the card${f.refused ? `; ${f.refused} shaders refused, so some of it wears the shared look (not judged)` : ""}`);
      }
    }

    const kept = f ? mostKept(f.kept) : 0;
    if (!good(f) || !f.kept.length) add(name("disk"), false, `${good(f) ? "the disk wasn't read" : why(f)}${f?.kept.length ? `; ${size(kept)} kept until then` : ""}`);
    else if (kept < 1e6) add(name("disk"), true, `keeps nothing to speak of (${size(kept)})`);
    else {
      const parts = inParts(f.kept);
      add(name("disk"), kept <= LIMITS.disk, `${size(kept)} kept (at most ${size(LIMITS.disk)})${parts ? `: ${size(parts.own)} by the page, ${size(parts.cache)} in the browser's cache` : ""}${(parts?.own ?? kept) < FULL * LIMITS.disk ? "; so the limit wasn't reached" : ""}`);
    }

    // The openings of other zones have a line of their own, so that they don't hide in the room for the rest.
    const without = (all: number | null | undefined, t: Taken | null | undefined) => (all === null || all === undefined || !t ? null : all - t.openings.bytes);
    for (const [what, near, taken, of] of [["download until you fly", f?.start, f?.first, (g?: Flown) => without(g?.until, g?.first)], ["download in all", f?.route, f?.whole, (g?: Flown) => without(g?.came, g?.whole)]] as const) {
      const bytes = of(f);
      if (!good(f) || bytes === null || !near || !taken || !f.route) { add(name(what), false, `${good(f) ? "it wasn't counted" : why(f)}${f?.came ? `; ${size(f.came)} had come by then` : ""}`); continue; }
      const { detail, twice } = taken, room = near.bytes * (1 + LIMITS.more), than = of(wide), compared = f !== wide && f.route.zones === meets, same = !compared || (good(wide) && than !== null && bytes <= than * (1 + LIMITS.more));
      add(name(what), bytes <= room && same && !detail.zones && !twice.zones, `${size(bytes)}; the ${near.zones} different zones ${what === "download in all" ? "along the way" : "round the start"} are ${size(near.bytes)} as whole files with their .tables${detail.zones ? `; ${size(detail.bytes)} of it from ${detail.zones} zones that aren't needed, detail too` : ""}${twice.zones ? `; of ${twice.zones} zones more came than there is, up to ${size(twice.most)}` : ""}${!compared ? "" : good(wide) && than !== null ? `; ${percent(bytes / than - 1)} against ${wide.kinds} ${unit} on the same way (${MORE})` : `; nothing to compare with, as ${wide?.kinds} ${unit} failed`}`);
    }
    const other = f?.whole?.openings;
    add(name("openings of other zones"), good(f) && !!other && other.most <= LIMITS.opening && other.bytes <= LIMITS.openings, !good(f) ? why(f) : !other ? "they weren't counted" : other.zones ? `${size(other.bytes)} from ${other.zones} zones (at most ${size(LIMITS.openings)}), up to ${size(other.most)} each (at most ${size(LIMITS.opening)})${f.first?.openings.zones ? `; ${size(f.first.openings.bytes)} of it before one could fly` : ""}` : "none");
  }
  // With 100 kinds nearly all are on the way, and the openings of the rest are far below any limit. So the smallest
  // and the largest world that have more of them than may come are held against each other.
  if (worlds.some((f) => f?.outside?.zones)) {
    const full = worlds.filter((f): f is Flown => !!f?.outside && f.outside.bytes > LIMITS.openings), [a, b] = [full[0], full.at(-1)], what = "openings of other zones, however many there are";
    if (!a || !b || a === b) add(what, false, `nothing to compare: it takes two worlds with over ${size(LIMITS.openings)} of them, as 600 and 1,000 kinds have`);
    else if (!good(a) || !good(b) || !a.whole || !b.whole) add(what, false, !good(a) ? why(a) : !good(b) ? why(b) : "they weren't counted");
    else {
      const [x, y] = [a.whole.openings.bytes, b.whole.openings.bytes];
      add(what, y <= x * (1 + LIMITS.top), `${size(y)} of ${size(b.outside!.bytes)} with ${b.kinds} ${unit}, ${size(x)} of ${size(a.outside!.bytes)} with ${a.kinds} (at most +${100 * LIMITS.top}%)`);
    }
  }
  return marks;
}

/** Every cell that a flight passes through. Two poses may lie cells apart. */
export function passed(poses: readonly (readonly number[])[]): [x: number, z: number][] {
  const out: [number, number][] = [], at = (p: readonly number[]) => [p[1] * CELL + p[3], p[2] * CELL + p[5]];
  for (const [i, p] of poses.entries()) {
    const q = poses[i + 1] ?? p, [ax, az] = at(p), [bx, bz] = at(q);
    out.push([p[1], p[2]]);
    // Between neighbours that share a side a straight line meets no other cell.
    if (Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 2) continue;
    const cuts = [0, 1];
    for (const [a, b] of [[ax, bx], [az, bz]]) for (let k = Math.ceil(Math.min(a, b) / CELL - 0.5); k <= Math.max(a, b) / CELL - 0.5; k++) if (a !== b) cuts.push(((k + 0.5) * CELL - a) / (b - a));
    cuts.sort((a, b) => a - b).forEach((t, k) => { const m = (t + (cuts[k + 1] ?? t)) / 2; if (k + 1 < cuts.length && cuts[k + 1] - t > 1e-9) out.push([Math.floor((ax + (bx - ax) * m) / CELL + 0.5), Math.floor((az + (bz - az) * m) / CELL + 0.5)]); });
  }
  return out;
}
/** The 5 x 5 cells round each of these, as places in the list of cells. */
function round(size: number, cells: readonly (readonly [number, number])[]): Set<number> {
  const half = (size - 1) / 2, out = new Set<number>();
  for (const [x, z] of cells) for (let dz = -NEAR; dz <= NEAR; dz++) for (let dx = -NEAR; dx <= NEAR; dx++) {
    const a = x + dx + half, b = z + dz + half;
    if (a >= 0 && b >= 0 && a < size && b < size) out.add(b * size + a);
  }
  return out;
}
/** The cells that are needed: at most two from the start, or from a cell the flight passes through, in x and in z.
 *  The page opens in the middle of the world, wherever the flight begins. */
export const along = (size: number, poses: readonly (readonly number[])[], start = false): number[] => [...round(size, [[0, 0], ...(start ? [] : passed(poses))])];
/** Where the coarse look of a zone ends in its file: the last segment of tier 8 and above (crates/format, FIRST_LOOK
 *  of the page). `read` gives a stretch of the file. */
export async function openingEnd(read: (from: number, bytes: number) => Promise<Uint8Array>): Promise<number> {
  const see = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength), start = see(await read(0, 256)), chunks = start.getUint32(24, true), list = see(await read(256, chunks * 48));
  let end = start.getUint32(12, true);
  for (let i = 0; i < chunks; i++) {
    const at = i * 48, whole = Number(list.getBigUint64(at + 8, true)), bytes = list.getUint32(at + 16, true);
    if (String.fromCharCode(...[0, 1, 2, 3].map((k) => list.getUint8(at + k))) !== "SEGS") continue;
    const segments = see(await read(whole, bytes));
    for (let s = 0; s + 48 <= bytes; s += 48) if (segments.getUint8(s + 23) >= 8) end = Math.max(end, Number(segments.getBigUint64(s, true)) + segments.getUint32(s + 8, true));
  }
  return end;
}
/** The names of the zones among these addresses, without folder and ending. */
export const zoneOf = (file: string) => file.match(/([^/]+)\.(wshard|tables)$/)?.[1];
/** What came of each zone, sorted. `files` says how much came from each address and `begins` the farthest place at
 *  which a request for it began, `needed` how large each needed zone is, `others` the openings of the rest. A request
 *  that begins behind the opening asks for detail, and so does one that isn't broken off there. */
export function sorted(files: ReadonlyMap<string, number>, begins: ReadonlyMap<string, number>, needed: ReadonlyMap<string, number>, others: ReadonlyMap<string, Opening>): Taken {
  const zones = new Map<string, { bytes: number; detail: boolean }>(), none = (): Part => ({ zones: 0, bytes: 0, most: 0 }), out: Taken = { twice: none(), openings: none(), detail: none() };
  for (const [file, n] of files) {
    const zone = zoneOf(file); if (!zone) continue;
    const z = zones.get(zone) ?? { bytes: 0, detail: false }, end = others.get(zone)?.end ?? 0;
    z.bytes += n; if (file.endsWith(".wshard")) z.detail ||= (begins.get(file) ?? 0) >= end || n > end + LIMITS.past;
    zones.set(zone, z);
  }
  for (const [zone, z] of zones) {
    const whole = needed.get(zone), part = whole === undefined ? (z.detail ? out.detail : out.openings) : z.bytes > whole * (1 + LIMITS.more) ? out.twice : null, o = others.get(zone);
    // What was only on its way when a request was broken off counts with all the bytes, but doesn't make the opening larger.
    if (part) { part.zones++; part.bytes += z.bytes; part.most = Math.max(part.most, part === out.openings && o ? Math.min(z.bytes, o.end + o.tables) : z.bytes); }
  }
  return out;
}

/** Whether a zone's .tables were made by the code of this build. They begin with `WSTABLE1` and the code's
 *  fingerprint, and the page holds the same number as a constant, written as WebAssembly writes numbers. */
export function madeFor(tables: Uint8Array | null, wasm: Uint8Array): boolean {
  if (!tables || tables.length < 16 || Buffer.from(tables.subarray(0, 8)).toString("latin1") !== "WSTABLE1") return false;
  const code: number[] = [];
  for (let v = new DataView(tables.buffer, tables.byteOffset).getBigInt64(8, true);;) {
    const b = Number(v & 127n); v >>= 7n;
    if ((v === 0n && !(b & 64)) || (v === -1n && b & 64)) { code.push(b); break; }
    code.push(b | 128);
  }
  return Buffer.from(wasm.buffer, wasm.byteOffset, wasm.length).includes(Buffer.from(code));
}

/** Runs in a worker: counts every draw it gives the card, by frame, from outside the engine. A frame begins when
 *  the worker asks for the canvas's next picture. */
export const COUNT = `(() => {
  if (typeof GPURenderPassEncoder === "undefined" || globalThis.__drawn) return;
  const frames = []; let now = 0;
  for (const k of ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"]) { const old = GPURenderPassEncoder.prototype[k]; GPURenderPassEncoder.prototype[k] = function (...a) { now++; return old.apply(this, a); }; }
  const next = GPUCanvasContext.prototype.getCurrentTexture;
  GPUCanvasContext.prototype.getCurrentTexture = function () { frames.push([performance.now(), now]); now = 0; return next.call(this); };
  globalThis.__drawn = (last) => { const end = frames.at(-1)?.[0], a = frames.filter((f) => f[0] > end - last).map((f) => f[1]).sort((x, y) => x - y); return a[a.length >> 1] ?? 0; };
})()`;

/** What a page that isn't ready is waiting for, in words. */
const WHY = `(() => { const r = engine2.results(true), c = r.compile, s = r.stream, b = s?.brain ?? {}; return [r.error, r.device_lost, "shaders " + c.ready + " ready, " + c.queued + " queued, " + c.compiling + " compiling", "waiting for " + (s?.waiting ?? "?") + " pages, " + (b.queued ?? "?") + " queued", ...(r.warnings ?? [])].filter(Boolean).join("; "); })()`;
const NOTE = `(() => { const rows = window.__drew = []; window.__drewing = setInterval(() => { const r = engine2.results(true), s = r.stream; rows.push({ detail: s.detail, copies: s.copy_detail, triangles: r.frames.triangles.p50 ?? 0, leftOut: s.left_out, waiting: s.waiting, spare: s.brain.pages_spare, late: s.late, latePx: s.late_px, rows: s.rows_visited ?? null, seats: Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("seats_"))) }); }, 500); })()`;

export interface KindsOptions { /** The address without a world. */ url: string; folder: string; steps: Steps; width: number; height: number; scenario: Scenario; kinds: number[]; /** Which zones. */ set: Kind;
  /** The cells of each world each way. More than one: then `kinds` has one number, and the worlds differ in size. */ cells: number[];
  /** The address of the page that never lets go. It flies first. */ red?: string; /** The largest world flies once more, and the browser lets the page keep only so many bytes. */ quota?: number;
  /** Between two flights: others at the card may come first. */ between?: () => Promise<void> }

async function flyOne(o: KindsOptions, kinds: number, size: number, again: boolean, quota?: number): Promise<Flown> {
  if (flights++) await o.between?.();
  const { steps, scenario: s } = o, f = nothing(o.cells.length > 1 ? size : kinds, again), world = worldOf(kinds, o.set, size), site = new URL(o.url);
  f.zones = kinds;
  f.quota = quota;
  site.searchParams.set("world", world);
  const weigh = async (file: string) => { const r = await fetch(new URL(`data/${file}`, site), { method: "HEAD" }).catch(() => null); return r?.ok ? Number(r.headers.get("content-length")) : null; };
  if (await weigh(`${world}.wsworld`) === null) { f.failed = `the world ${world} isn't there`; return f; }
  const cells = cellsOf(kinds, size), names = (of: number[]) => [...new Set(of.map((i) => fileOf(cells[i], o.set)))], bare = (file: string) => file.replace(".wshard", "");
  const met = async (start: boolean) => {
    const files = names(along(size, s.poses, start)), bytes = await Promise.all(files.map(async (k) => { const [zone, tables] = await Promise.all([weigh(k), weigh(k.replace(".wshard", ".tables"))]); return zone && zone + (tables ?? 0); }));
    return bytes.some((b) => !b) ? null : { of: new Map(files.map((k, i) => [bare(k), bytes[i]!])), all: { zones: files.length, bytes: bytes.reduce<number>((a, b) => a + b!, 0) } };
  };
  const start = await met(true), route = await met(false);
  const stretch = (file: string) => async (from: number, bytes: number) => { const a = await fetch(new URL(`data/${file}`, site), { headers: { range: `bytes=${from}-${from + bytes - 1}` } }), b = new Uint8Array(await a.arrayBuffer()); if (a.status !== 206 || b.length !== bytes) throw new Error(`the server doesn't give parts of ${file}`); return b; };
  // The openings of those that came though the way doesn't need them.
  const sort = async (came: { files: Map<string, number>; begins: Map<string, number> } | null, needed: Map<string, number>) => {
    if (!came) return null;
    const others = new Map<string, Opening>();
    for (const zone of new Set([...came.files.keys()].map(zoneOf))) if (zone && !needed.has(zone)) others.set(zone, await opening(zone));
    return sorted(came.files, came.begins, needed, others);
  };
  const opening = async (zone: string): Promise<Opening> => ({ end: await openingEnd(stretch(`${zone}.wshard`)), tables: await weigh(`${zone}.tables`) ?? 0 });
  if (route) {
    const rest = names([...cells.keys()]).map(bare).filter((k) => !route.of.has(k));
    f.outside = { zones: rest.length, bytes: 0 };
    for (let i = 0; i < rest.length; i += 16) for (const o of await Promise.all(rest.slice(i, i + 16).map(opening))) f.outside.bytes += o.end + o.tables;
  }
  let early: { files: Map<string, number>; begins: Map<string, number> } | null = null;
  f.start = start && start.all;
  f.route = route && route.all;
  // Our server forbids the browser to keep files. A website doesn't, and then they are on the player's disk too.
  const line = await openLine(site.href, { mbit: null, latency: 0, keep: 600 });
  if (!line) throw new Error("the page has to come from this Mac, or its bytes can't be counted");
  const url = new URL(line.url);
  const chrome = await steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP] }));
  const meter = new WholeMeter(chrome);
  let reading: NodeJS.Timeout | undefined;
  try {
    await chrome.exactSize(o.width, o.height);
    f.empty = (await steps.within("waiting until the empty Chrome's memory stands still", 120, () => emptyChrome(meter))).before;
    const had = storedIn(chrome.profile);
    meter.start();
    if (quota) await chrome.send("Storage.overrideQuotaForOrigin", { origin: url.origin, quotaSize: quota });
    const from = Date.now(), look = <T>(what: string) => chrome.evaluate<T>(what, 10_000).catch(() => null);
    steps.say(`${world}: ${url}`);
    const read = async () => {
      const told = await look<number | null>("navigator.storage?.estimate().then((e) => e.usage ?? null) ?? null");
      const now = storedIn(chrome.profile), cache = "the browser's cache";
      f.kept.push({ at: (Date.now() - from) / 1000, disk: Math.max(0, now.all - had.all), cache: Math.max(0, now.parts[cache] - had.parts[cache]), told, came: line.bytes() });
    };
    const wasm = new Uint8Array(await (await fetch(new URL("client_bg.wasm", site))).arrayBuffer());
    f.build = createHash("sha256").update(wasm).digest("hex").slice(0, 12);
    f.tables = madeFor(await fetch(new URL(`data/${fileOf(0, o.set).replace(".wshard", ".tables")}`, site)).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null), () => null), wasm);
    // Whatever way this ends, what came and what was kept until then is told.
    const finish = async () => { clearInterval(reading); await read(); f.came = line.bytes(); f.whole = route && await sort({ files: line.files(), begins: line.begins() }, route.of); f.first = start && await sort(early, start.of); f.card = Math.max(...meter.samples.filter((x) => x.at >= from).map((x) => x.gpu)); };
    reading = setInterval(() => void read().catch(() => {}), 2000);
    await chrome.send("Page.navigate", { url: url.href }, LIMITS.ready * 1000).catch(() => {});
    for (let state = "";;) {
      state = await look<string>(`window.engine2?.state?.() ?? "no window.engine2"`) ?? "no answer";
      f.seconds = (Date.now() - from) / 1000;
      if (state === "running" || state === "done") break;
      if (chrome.crashed || state === "error" || f.seconds > LIMITS.ready) {
        f.failed = `never got ready: ${chrome.crashed || `"${state}" after ${f.seconds.toFixed(0)} s`}; ${await look<string>(WHY) ?? chrome.console.slice(0, 3).map((l) => l.text).join("; ")}`;
        f.peak = most(meter.samples, from, Infinity);
        await finish();
        return f;
      }
      await sleep(200);
    }
    f.until = line.bytes();
    early = { files: line.files(), begins: line.begins() };
    f.started = true;
    await chrome.evaluate(`engine2.pose(${JSON.stringify([0, ...s.poses[0].slice(1)])})`, 120_000).catch((e: Error) => { f.failed = `didn't get to the start: ${e.message}`; });
    await sleep(STAND * 1000);
    f.rest = usual(meter.samples, Date.now() - STAND * 500, Infinity);
    await look(NOTE);
    const inside = <T>(what: string) => Promise.all(chrome.workers.map((id) => chrome.cdp.send("Runtime.evaluate", { expression: what, returnByValue: true }, id, 10_000).then((r) => (r.result?.value ?? null) as T | null, () => null)));
    await inside(COUNT);
    await look(`(() => { window.__flown = ""; engine2.play(${JSON.stringify(s)}).then(() => { window.__flown = "done"; }, (e) => { window.__flown = String(e); }); })()`);
    let said: string | null = "";
    const began = Date.now();
    while (!said && !chrome.crashed && Date.now() - began < (s.lapSeconds * s.laps + 60) * 1000) { await sleep(250); said = await look<string>("window.__flown"); }
    const end = Date.now();
    await finish();
    const last = await look<{ rows: Drew[]; wasm: number | null; errors: number; refused: number; lost: number; error: string }>(`(() => { clearInterval(window.__drewing); const r = engine2.results(true); return { rows: window.__drew, wasm: r.memory?.wasm_bytes ?? null, errors: r.gpu_errors, refused: r.compile.refused_ever, lost: r.device_losses, error: r.error }; })()`);
    f.flying = usual(meter.samples, end - END * 1000, end);
    f.peak = most(meter.samples, from, end);
    f.drew = last?.rows ?? [];
    f.inPage = last?.wasm ?? null;
    f.errors = last?.errors ?? 0;
    f.refused = last?.refused ?? 0;
    f.cpu = await look<number>(`(() => { const s = engine2.results().series, end = s.start_ms.at(-1), a = s.cpu_ms.filter((_, i) => !(s.flags?.[i] & 16) && s.start_ms[i] > end - ${END * 1000}).sort((x, y) => x - y); return a.length > 100 ? a[a.length >> 1] : null; })()`);
    // Only the drawing worker has drawn anything.
    f.draws = Math.max(0, ...(await inside<number>(`globalThis.__drawn?.(${END * 1000}) ?? 0`)).map((n) => n ?? 0)) || null;
    if (said !== "done" || !last || last.lost || last.error) f.failed ||= `the flight didn't end well: ${chrome.crashed || last?.error || (last?.lost ? "it lost the card" : said || "it never ended")}`;
    return f;
  } finally {
    clearInterval(reading);
    await meter.stop();
    writeFileSync(join(o.folder, `memory-${world}${again ? "-again" : ""}.json`), JSON.stringify(meter.samples));
    await steps.within("closing Chrome", 15, () => chrome.close(), true);
    line.close();
  }
}

/** A store counts as full from this share of its room on: some of it always stays empty. */
const FULL = 0.8;
/** What `kept.rs` leaves free of what the browser allows. */
const LEFT_FREE = 50 * 1024 * 1024;
/** One flight in which the browser lets the page keep only a little, so that its store gets full and it has to throw
 *  things out. A flight in which that didn't happen shows nothing, and fails. */
export function judgeFull(f: Flown): Mark {
  const quota = f.quota ?? 0, name = `${f.kinds} kinds, with room for only ${size(quota)}: the disk`, own = inParts(f.kept)?.own ?? null;
  if (f.failed || own === null) return { name, ok: false, detail: f.failed || "the disk wasn't read" };
  const out = Math.max(...f.drew.map((x) => x.leftOut)), full = own >= FULL * (quota - LEFT_FREE), passed = (f.came ?? 0) > own;
  return { name, ok: full && passed && own <= quota && !out && !f.errors, detail: `${size(own)} kept of ${size(f.came)} that came${full && passed ? "" : ", so it never had to throw anything out, and this shows nothing"}; at most ${out} left out, ${f.errors} errors of the card` };
}

/** The proof that the rules can fail: the largest world, flown by a page that never lets go of anything (`Sabotage::KeepAll`
 *  of crates/stream). One of these lines has to be red, and that it got ready and flew to its end has to be green. */
const BREAKS = ["memory", "graphics memory", "memory of the page's own workers", "late pieces", "the picture", "disk"];
export function judgeBreak(flown: Flown[], broken: Flown, first: number): Mark {
  const kinds = broken.kinds, name = `${kinds} kinds, never letting go: it is found out`;
  if (broken.failed) return { name, ok: false, detail: `it has to fly, or it proves nothing: ${broken.failed}` };
  const with_ = flown.filter((f) => f.kinds === first), marks = judgeKinds([...with_, broken], [first, kinds]).filter((m) => BREAKS.some((b) => m.name === `${kinds} kinds: ${b}`) && !m.ok && !/not to be trusted|nothing to compare|wasn't measured/.test(m.detail));
  return { name, ok: marks.length > 0, detail: marks.length ? marks.map((m) => `${m.name.replace(`${kinds} kinds: `, "")}: ${m.detail}`).join("; ") : "no rule noticed it, so the rules prove nothing" };
}

export interface KindsReport { url: string; scenario: string; size: string; flown: Flown[]; broken?: Flown | null; /** The one with little room on disk. */ full?: Flown | null; verdict: Mark[] }
export async function flyKinds(o: KindsOptions): Promise<KindsReport> {
  mkdirSync(o.folder, { recursive: true });
  const flown: Flown[] = [];
  let broken: Flown | null = null;
  if (o.red) {
    const kinds = Math.max(...o.kinds), folder = join(o.folder, "never-lets-go");
    mkdirSync(folder, { recursive: true });
    broken = await flyOne({ ...o, url: o.red, folder }, kinds, o.cells[0], false).catch((e: Error): Flown => ({ ...nothing(kinds, false), failed: `the measuring broke off: ${e.message}` }));
    o.steps.say(`${kinds} kinds, never letting go: ${broken.failed || `${mb(broken.rest)} at rest, ${mb(broken.flying)} in flight, ${mb(broken.peak)} at most`}`);
  }
  // The second time comes last, so that a Mac that grows busier on the way shows in it.
  const worlds = o.cells.length > 1 ? o.cells.map((size) => ({ kinds: o.kinds[0], size, id: size })) : o.kinds.map((kinds) => ({ kinds, size: o.cells[0], id: kinds })), unit = o.cells.length > 1 ? "cells each way" : "kinds";
  for (const [i, w] of [...worlds, worlds[0]].entries()) {
    const again = i === worlds.length, f = await flyOne(o, w.kinds, w.size, again).catch((e: Error): Flown => ({ ...nothing(w.id, again), failed: `the measuring broke off: ${e.message}` }));
    flown.push(f);
    o.steps.say(`${w.id} ${unit}: ${f.failed || `${mb(f.rest)} at rest, ${mb(f.flying)} in flight, ${mb(f.peak)} at most`}`);
  }
  let full: Flown | null = null;
  if (o.quota) {
    const kinds = Math.max(...o.kinds), folder = join(o.folder, "little-room");
    mkdirSync(folder, { recursive: true });
    full = await flyOne({ ...o, folder }, kinds, o.cells[0], false, o.quota).catch((e: Error): Flown => ({ ...nothing(kinds, false), quota: o.quota, failed: `the measuring broke off: ${e.message}` }));
    o.steps.say(`${kinds} kinds with room for ${size(o.quota)}: ${full.failed || `${size(mostKept(full.kept))} kept`}`);
  }
  const red = broken && judgeBreak(flown, broken, o.kinds[0]);
  const report = { url: o.url, scenario: o.scenario.name, size: `${o.width}x${o.height}`, flown, broken, full, verdict: [...(red ? [red] : []), ...(full ? [judgeFull(full)] : []), ...judgeKinds(flown, worlds.map((w) => w.id), unit)] };
  writeFileSync(join(o.folder, "kinds.json"), JSON.stringify(report));
  writeFileSync(join(o.folder, "kinds.md"), toldKinds(report));
  return report;
}

export function toldKinds(r: KindsReport): string {
  const row = (...c: string[]) => `| ${c.map((x, i) => (i ? x.padStart(7) : x.padEnd(10))).join(" | ")} |`;
  const short = (b: number | null) => (b === null ? "-" : (b / 1e6).toFixed(0));
  return [`# Memory, disk and download by the number of different zones: ${r.verdict.length && r.verdict.every((m) => m.ok) ? "PASS" : "FAIL"}`, "", `${r.url}, ${r.scenario}, ${r.size}, headless, builds ${[...new Set(r.flown.map((f) => f.build).filter(Boolean))].join(", ") || "not known"}. The whole browser by the kernel's ledger. In flight: the median of the last ${END} s. The site lets the browser keep files, as GitHub Pages does.`, "",
    ...r.verdict.map((m) => `- ${m.ok ? "ok  " : "FAIL"} ${m.name}: ${m.detail}`), "",
    row("World", "Ready", "Flying", "Card", "Disk", "Until", "In all"), `|${"-".repeat(12)}|${Array(6).fill("-".repeat(9)).join("|")}|`,
    ...r.flown.map((f) => row(`${f.kinds}${f.again ? " again" : ""}`, f.failed.startsWith("never") || !f.seconds ? "never" : `${f.seconds.toFixed(0)} s`, short(f.flying && total(f.flying)), short(f.card), short(f.kept.length ? mostKept(f.kept) : null), short(f.until), short(f.came))), "",
    "Megabytes: the whole browser in flight; the graphics process at its highest; kept on disk; downloaded until one can fly; downloaded in all."].join("\n") + "\n";
}
