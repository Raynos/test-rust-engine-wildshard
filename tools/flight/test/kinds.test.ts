import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { along, COUNT, type Drew, type Flown, judgeBreak, judgeFull, judgeKinds, madeFor, openingEnd, type Part, passed, sorted, storeLimit } from "../src/kinds.ts";
import { mayKeep, openLine } from "../src/line.ts";
import { loadScenario } from "../src/scenario.ts";
import { type Look, storedIn } from "../src/stored.ts";
import { cellsOf, fileOf, SOURCES, sourceAt, worldOf } from "../../zonegen/kinds.ts";

const MB = 1e6, bytes = (mb: number) => ({ gpu: mb * 6e5, page: mb * 3e5, rest: mb * 1e5 });
const drew = (o: Partial<Drew> = {}): Drew => ({ detail: 1, copies: 0.9, triangles: 4e6, leftOut: 0, waiting: 0, spare: 5000, late: 3, latePx: 1.9, rows: 1870, seats: { seats_file: 9, seats_tables: 9, seats_plants: 4, seats_models: 9, seats_shaders: 9 }, ...o });
/** A store that fills up at `most` MB while the flight goes on downloading 2 MB a second; `speed` is what it keeps. */
const kept = (most: number, speed = 10): Look[] => Array.from({ length: 50 }, (_, i) => ({ at: i * 2, disk: Math.min(most, i * speed) * MB, told: Math.min(most, i * speed) * MB * 0.9, came: i * 4 * MB }));
const NONE: Part = { zones: 0, bytes: 0, most: 0 };
/** What a good page does: 9 kinds fit on the disk, from 32 on it keeps 240 MB, and the way decides the download. */
const flown = (kinds: number, mb: number, o: Partial<Flown> = {}): Flown => {
  const zones = Math.min(kinds, 30);
  return { kinds, zones: kinds, again: false, failed: "", seconds: 5, started: true, tables: true, cpu: 1.5, draws: 120, empty: bytes(250), rest: bytes(mb), flying: bytes(mb), peak: bytes(mb + 300), card: 2000 * MB, inPage: 120 * MB, until: 50 * MB, came: (kinds > 9 ? 200 : 100) * MB,
    start: { zones: 9, bytes: 150 * MB }, route: { zones, bytes: zones * 16 * MB }, first: { twice: NONE, openings: NONE, detail: NONE }, whole: { twice: NONE, openings: NONE, detail: NONE }, outside: null, kept: kinds > 9 ? kept(240) : kept(100).map((l) => ({ ...l, came: Math.min(l.came, 100 * MB) })), drew: [drew(), drew(), drew()], errors: 0, refused: 0, load: 3, build: "a", ...o };
};
const WORLDS = [9, 32, 100, 1000];
/** All worlds as a good page flies them, but for what is said here. */
const all = (change: Record<number, Partial<Flown>> = {}, twin: Partial<Flown> = {}) => judgeKinds([...WORLDS.map((k) => flown(k, 1000, change[k])), flown(9, 1010, { again: true, ...twin })], WORLDS);
/** One for the twin, six for the first world, sixteen for each of the others. */
const LINES = 1 + 6 + 3 * 16;
const failed = (marks: { name: string; ok: boolean }[]) => { assert.ok(marks.length > 0); return marks.filter((m) => !m.ok).map((m) => m.name); };

test("a page that takes the same for any number of kinds passes, with a line for each rule and world", () => {
  const marks = all();
  assert.deepEqual(failed(marks), []);
  assert.equal(marks.length, LINES);
});
test("memory: no more kinds may take over 5% more, at rest or in flight", () => {
  assert.deepEqual(failed(all({ 1000: { rest: bytes(1049), flying: bytes(1049) } })), []);
  assert.deepEqual(failed(all({ 1000: { rest: bytes(1051) } })), ["1000 kinds: memory"]);
  assert.deepEqual(failed(all({ 32: { flying: bytes(1200) } })), ["32 kinds: memory"]);
});
test("graphics memory: the highest value counts, on a line of its own", () => {
  assert.deepEqual(failed(all({ 100: { card: 2099 * MB } })), []);
  assert.deepEqual(failed(all({ 100: { card: 2101 * MB } })), ["100 kinds: graphics memory"]);
  // The first world swings there: then nothing is said about that, but memory is still judged.
  assert.deepEqual(failed(all({}, { card: 2300 * MB })), ["9 kinds, flown twice", "32 kinds: graphics memory", "100 kinds: graphics memory", "1000 kinds: graphics memory"]);
});
test("a frame's work: the drawing worker's time and its draws may not grow with the kinds", () => {
  assert.deepEqual(failed(all({ 1000: { cpu: 2.01 } })), ["1000 kinds: processor time a frame"]);
  // At most half a millisecond more: 32 kinds against 9, and from there on against 32.
  assert.deepEqual(failed(all({ 32: { cpu: 1.95 }, 100: { cpu: 2.4 }, 1000: { cpu: 2.44 } })), []);
  assert.deepEqual(failed(all({ 32: { cpu: 1.2 }, 100: { cpu: 1.75 } })), ["100 kinds: processor time a frame"]);
  assert.deepEqual(failed(all({ 32: { cpu: 2.1 } })), ["32 kinds: processor time a frame"]);
  assert.deepEqual(failed(all({}, { cpu: 1.8 })).slice(0, 2), ["9 kinds, flown twice", "32 kinds: processor time a frame"]);
  assert.deepEqual(failed(all({ 100: { draws: 127 } })), ["100 kinds: draws a frame"]);
  assert.deepEqual(failed(all({ 100: { draws: 125, cpu: 1.57 } })), []);
  assert.deepEqual(failed(all({ 32: { draws: null }, 100: { cpu: null } })), ["32 kinds: draws a frame", "100 kinds: processor time a frame"]);
  // A busy Mac: the same world twice takes 1.5 and 2 ms, so nobody's time is judged, but the draws are.
  assert.deepEqual(failed(all({}, { cpu: 2 })), ["9 kinds, flown twice", "32 kinds: processor time a frame", "100 kinds: processor time a frame", "1000 kinds: processor time a frame"]);
});
test("worlds of another size are judged alike, and the flight meets the same zones in both", () => {
  const world = (size: number, o: Partial<Flown> = {}) => flown(32, 1000, { kinds: size, ...o }), judge = (o: Partial<Flown>) => failed(judgeKinds([world(33), world(81, o), world(33, { again: true })], [33, 81], "cells each way"));
  assert.deepEqual(judge({}), []);
  assert.deepEqual(judge({ cpu: 2.1, flying: bytes(1100) }), ["81 cells each way: memory", "81 cells each way: processor time a frame"]);
  const met = (size: number) => { const cells = cellsOf(32, size); return along(size, loadScenario("kinds").poses).map((i) => cells[i]); };
  assert.deepEqual(met(81), met(33));
  assert.deepEqual([worldOf(32), worldOf(32, "light", 81), worldOf(9, "heavy")], ["kinds-32", "kinds-32-in-81", "heavy-9"]);
});
test("room for pages: the fewest free slots of the flight, and fewer is worse", () => {
  assert.deepEqual(failed(all({ 1000: { drew: [drew(), drew({ spare: 4700 }), drew()] } })), ["1000 kinds: free page slots"]);
  assert.deepEqual(failed(all({ 1000: { drew: [drew({ spare: 9000 })] } })), []);
  assert.deepEqual(failed(all({ 1000: { drew: [drew(), drew({ rows: 3420 }), drew()] } })), ["1000 kinds: rows visited a frame"]);
  // A page that doesn't say how many it walked through hasn't shown that they don't grow.
  assert.deepEqual(failed(all({ 1000: { drew: [drew({ rows: null })] } })), ["1000 kinds: rows visited a frame"]);
  // Open files and plants add a row for each kind, up to their seats. That isn't growth of what shows.
  const many = { seats_file: 640, seats_tables: 24, seats_plants: 16, seats_models: 96, seats_shaders: 24 };
  assert.deepEqual(failed(all({ 1000: { drew: [drew({ rows: 1857 + 656, seats: many })] } })), []);
  assert.deepEqual(failed(all({ 1000: { drew: [drew({ rows: 1857 + 657, seats: { ...many, seats_file: 641 } })] } })), ["1000 kinds: seats"]);
  assert.ok(failed(all({ 9: { drew: [drew({ seats: {} })] } })).includes("9 kinds: seats"));
});
test("a world that is refused fails a line of its own, with the page's words; so do tables of another build", () => {
  const said = "never got ready: \"error\" after 9 s; 12913010 words of field maps, and there is room for 12582912";
  const marks = all({ 32: { failed: said, started: false, rest: null, flying: null, drew: [] } });
  assert.deepEqual(marks.find((m) => m.name === "32 kinds: starts"), { name: "32 kinds: starts", ok: false, detail: said });
  assert.deepEqual(failed(all({ 9: { tables: false }, 100: { tables: null } })), ["9 kinds: starts", "100 kinds: starts"]);
  // It started, and broke off later: that is another line's matter.
  assert.ok(!failed(all({ 100: { failed: "it lost the card" } })).includes("100 kinds: starts"));
  assert.deepEqual(failed(all({ 1000: { seconds: 7.3 } })), ["1000 kinds: time until you fly"]);
});
test("tables belong to a build if it holds the number they begin with", () => {
  const tables = (print: bigint) => { const b = Buffer.alloc(40, 7); b.write("WSTABLE1", 0, "latin1"); b.writeBigUInt64LE(print, 8); return b; };
  // 14300764533500441676 as the compiler writes it, taken from a real build: i64.const, SLEB128.
  const page = (print: bigint) => { const out: number[] = [1, 2, 0x42]; let v = BigInt.asIntN(64, print); for (;;) { const b = Number(v & 127n); v >>= 7n; if ((v === 0n && b < 64) || (v === -1n && b >= 64)) { out.push(b); break; } out.push(b + 128); } return Uint8Array.from([...out, 0x0b]); };
  for (const print of [14300764533500441676n, 1129433540387982483n, 5n]) { assert.ok(madeFor(tables(print), page(print))); assert.ok(!madeFor(tables(print + 1n), page(print))); }
  assert.ok(!madeFor(null, page(5n)));
  assert.ok(!madeFor(Buffer.from("<!doctype html>, not found"), page(5n)));
});
test("draws are counted by frame, in the worker that draws", () => {
  let now = 0;
  class Pass { draw() {} drawIndexed() {} drawIndirect() {} drawIndexedIndirect() { return 5; } }
  class Canvas { getCurrentTexture() { return "picture"; } }
  const worker: Record<string, any> = { GPURenderPassEncoder: Pass, GPUCanvasContext: Canvas, performance: { now: () => now } };
  worker.globalThis = worker;
  runInNewContext(COUNT, worker);
  runInNewContext(COUNT, worker);              // twice does no harm
  const pass = new Pass(), canvas = new Canvas();
  for (let frame = 0; frame < 100; frame++) {
    now = frame * 10;
    assert.equal(canvas.getCurrentTexture(), "picture");
    for (let i = 0; i < (frame < 50 ? 900 : 7); i++) assert.equal(pass.drawIndexedIndirect(), 5);
  }
  assert.equal(worker.__drawn(300), 7);
  const other: Record<string, any> = {};
  runInNewContext(COUNT, other);
  assert.equal(other.__drawn, undefined);
});
test("disk: never over 1 GB, whatever the number of kinds; below that it may differ from world to world", () => {
  assert.deepEqual(failed(all({ 1000: { kept: kept(1001, 50) } })), ["1000 kinds: disk"]);
  assert.deepEqual(failed(all({ 9: { kept: kept(1001, 50) } })), ["9 kinds: disk"]);
  assert.deepEqual(failed(all({ 9: { kept: kept(999, 50) }, 32: { kept: kept(200) }, 1000: { kept: kept(700, 2) } })), []);
  // Just over it only through the browser's cache: that fails too, but both parts are told.
  const both = all({ 100: { kept: kept(1020, 50).map((l) => ({ ...l, cache: 30 * MB })) } });
  assert.deepEqual(failed(both), ["100 kinds: disk"]);
  assert.match(both.find((m) => m.name === "100 kinds: disk")!.detail, /1020 MB kept \(at most 1000 MB\): 990 MB by the page, 30 MB in the browser's cache/);
  // Only the browser tells of it, or only the folders show it: either counts.
  assert.deepEqual(failed(all({ 100: { kept: kept(1200, 50).map((l) => ({ ...l, disk: 0 })) } })), ["100 kinds: disk"]);
  assert.deepEqual(failed(all({ 100: { kept: kept(1200, 50).map((l) => ({ ...l, told: null })) } })), ["100 kinds: disk"]);
  // A page that keeps nothing keeps a fixed amount.
  assert.deepEqual(failed(all(Object.fromEntries(WORLDS.map((k) => [k, { kept: kept(0) }])))), []);
});
test("disk: the limit is the page's own, and it's said when a flight didn't reach it", () => {
  assert.equal(storeLimit(), 1e9);
  assert.equal(storeLimit("// x\npub const MOST: u64 = 250_000_000;\n"), 250 * MB);
  assert.throws(() => storeLimit("const LESS: u64 = 1;"), /doesn't say/);
  const told = (most: number) => all({ 100: { kept: kept(most, 50) } }).find((m) => m.name === "100 kinds: disk")!;
  assert.match(told(500).detail, /the limit wasn't reached/);
  assert.doesNotMatch(told(950).detail, /wasn't reached/);
});
test("little room on disk: the store has to get full, stay within it, and nothing may be missing", () => {
  const full = (most: number, o: Partial<Flown> = {}) => judgeFull(flown(100, 1000, { quota: 300 * MB, came: 600 * MB, kept: kept(most).map((l) => ({ ...l, cache: 0 })), ...o }));
  assert.equal(full(245).ok, true);
  assert.equal(full(301).ok, false);
  assert.match(full(150).detail, /shows nothing/);
  assert.equal(full(245, { came: 200 * MB }).ok, false);
  assert.equal(full(245, { drew: [drew({ leftOut: 1 })] }).ok, false);
  assert.equal(full(245, { failed: "it broke off" }).ok, false);
});
test("disk: one that was never read doesn't pass", () => { assert.deepEqual(failed(all({ 1000: { kept: [] } })), ["1000 kinds: disk"]); });
test("download: it may depend on the way, never on the number of kinds in the world", () => {
  // Whole files of all the kinds there are, as today's page does it.
  const whole = Object.fromEntries(WORLDS.map((k) => [k, { until: k * 16 * MB, came: k * 16 * MB }]));
  assert.deepEqual(failed(all(whole)), ["32 kinds: download until you fly", "32 kinds: download in all", "100 kinds: download until you fly", "100 kinds: download in all", "1000 kinds: download until you fly", "1000 kinds: download in all"].filter((n) => n !== "32 kinds: download in all" || 32 * 16 > 30 * 16 * 1.05));
  // The way meets 30 zones in 32, 100 and 1,000 kinds alike, so 1,000 may not take more than 32, though it is under the whole files.
  assert.deepEqual(failed(all({ 1000: { came: 230 * MB } })), ["1000 kinds: download in all"]);
  assert.deepEqual(failed(all({ 1000: { until: 60 * MB } })), ["1000 kinds: download until you fly"]);
  assert.deepEqual(failed(all({ 1000: { came: 209 * MB } })), []);
  // More than with 9 kinds is right: the way meets more different zones.
  assert.ok(flown(32, 1).came! > flown(9, 1).came! * 1.5);
  assert.deepEqual(failed(all({ 1000: { came: null } })), ["1000 kinds: download in all"]);
  assert.deepEqual(failed(all({ 1000: { route: null } })).includes("1000 kinds: download in all"), true);
});
test("a world that never got ready, wasn't made or wasn't flown fails every line, with its reason and what had come", () => {
  const marks = all({ 1000: { failed: "never got ready: 42 shaders queued", started: false, rest: null, flying: null, drew: [], came: 16_000 * MB, kept: kept(300, 20) } }), bad = marks.filter((m) => !m.ok);
  assert.equal(bad.length, 16);
  assert.ok(bad.every((m) => m.name.startsWith("1000 kinds") && m.detail.includes("never got ready: 42 shaders queued")));
  assert.match(bad.find((m) => m.name.endsWith("in all"))!.detail, /16000 MB had come by then/);
  assert.match(bad.find((m) => m.name.endsWith("disk"))!.detail, /300 MB kept until then/);
  assert.equal(failed(judgeKinds([9, 32, 100].map((k) => flown(k, 1000)).concat(flown(9, 1000, { again: true })), WORLDS)).length, 16);
  assert.equal(failed(judgeKinds([], WORLDS)).length, LINES);
  assert.ok(failed(all({ 1000: { drew: [] } })).length === 15);
  // The world to compare the download with failed: the larger ones can't pass there.
  assert.ok(failed(all({ 32: { failed: "x" } })).includes("1000 kinds: download in all"));
});
test("without a first world that agrees with itself no memory passes", () => {
  const marks = all({}, { rest: bytes(1100), flying: bytes(1100) });
  assert.match(marks[0].detail, /can't be judged/);
  assert.deepEqual(failed(marks), ["9 kinds, flown twice", "32 kinds: memory", "100 kinds: memory", "1000 kinds: memory"]);
  assert.equal(failed(judgeKinds(WORLDS.map((k) => flown(k, 1000)), WORLDS))[0], "9 kinds, flown twice");
  assert.ok(failed(all({ 9: { failed: "x" } })).includes("32 kinds: memory"));
});
test("memory saved with a poorer picture fails", () => {
  for (const o of [{ detail: 0.9 }, { copies: 0.5 }, { triangles: 3e6 }, { detail: NaN }]) assert.deepEqual(failed(all({ 32: { drew: [drew(o), drew(o), drew(o)] } })), ["32 kinds: the picture"], JSON.stringify(o));
  assert.deepEqual(failed(all({ 32: { drew: [drew(), drew({ leftOut: 3 }), drew()] } })), ["32 kinds: the picture"]);
  assert.deepEqual(failed(all({ 32: { errors: 1 } })), ["32 kinds: the picture"]);
});
test("what is kept is read from the profile's folders, and a missing profile is no empty one", () => {
  const profile = mkdtempSync(join(tmpdir(), "flight-stored-")), put = (folder: string, n: number) => { mkdirSync(join(profile, "Default", folder), { recursive: true }); writeFileSync(join(profile, "Default", folder, "f"), Buffer.alloc(n, 1)); };
  try {
    assert.throws(() => storedIn(profile));
    put("File System/000/t", 1 << 20); put("IndexedDB/a", 1 << 18); put("Cache/Cache_Data", 1 << 19); put("GPUCache", 1 << 20);
    const s = storedIn(profile);
    assert.ok(s.all >= (1 << 20) + (1 << 18) + (1 << 19) && s.all < (1 << 21), `${s.all}`);
    assert.ok(s.parts["the browser's cache"] >= 1 << 19);
  } finally { rmSync(profile, { recursive: true }); }
});
test("a site that lets the browser keep files: only the head of an answer changes, and the file comes whole", async () => {
  const body = Buffer.concat([Buffer.from("cache-control: no-store\r\n\r\n"), randomBytes(400_000)]), site = createServer((_, r) => { r.setHeader("Cache-Control", "no-store"); r.setHeader("Content-Length", body.length); r.end(body); });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  const line = (await openLine(`http://127.0.0.1:${(site.address() as AddressInfo).port}/x`, { mbit: null, latency: 0, keep: 600 }))!;
  try {
    for (let i = 0; i < 3; i++) { const r = await fetch(line.url); assert.equal(r.headers.get("cache-control"), "max-age=600"); assert.ok(Buffer.from(await r.arrayBuffer()).equals(body)); }
    assert.ok(line.bytes() > 3 * body.length);
    assert.deepEqual([...line.files()], [["/x", line.bytes()]]);
    await (await fetch(line.url, { headers: { Range: "bytes=7000-" } })).arrayBuffer();
    assert.deepEqual([...line.begins()], [["/x", 7000]]);
    assert.ok(mayKeep(body, 600).equals(body));
  } finally { line.close(); site.close(); }
});
test("the zones of the way: from 100 kinds on it meets equally many, so 1,000 can be compared with 100", () => {
  const way = along(33, loadScenario("kinds").poses), met = (k: number) => { const cells = cellsOf(k, 33); return new Set(way.map((i) => cells[i])).size; };
  assert.equal(met(9), 9);
  assert.equal(met(100), met(1000));
  assert.equal(met(1000), way.length);
  assert.ok(met(32) <= 32 && met(1000) > 35, `${met(32)} ${met(1000)}`);
  assert.equal(along(33, [], true).length, 25);
  assert.equal(way.length, 80);
});
test("a flight that is faster than its poses skips no cell", () => {
  const cells = (poses: number[][]) => [...new Set(passed(poses).map(([x, z]) => `${x},${z}`))];
  // The usual flight has a pose every 7 m. Here two poses lie three cells apart.
  assert.deepEqual(cells([[0, 0, 0, 0, 60, 0, 0, 0], [1, 0, -3, 0, 60, 0, 0, 0]]), ["0,0", "0,-1", "0,-2", "0,-3"]);
  assert.deepEqual(cells([[0, 0, 0, 0, 60, 100, 0, 0], [1, 2, 1, 0, 60, 100, 0, 0]]), ["0,0", "1,0", "1,1", "2,1"]);
  assert.deepEqual(cells([[0, 0, 0, 200, 60, 0, 0, 0], [1, 1, 0, -200, 60, 0, 0, 0]]), ["0,0", "1,0"]);
});
test("what came is sorted by zone: needed, only the opening, or detail that nobody needs, and no needed one twice", () => {
  const files = new Map([["/data/a.wshard", 10 * MB], ["/data/a.tables", 1 * MB], ["/data/b.wshard", 21 * MB], ["/data/c.wshard", 4.3 * MB], ["/data/c.tables", 1 * MB], ["/data/d.wshard", 3 * MB], ["/data/e.wshard", 9 * MB], ["/data/w.kinds", 1 * MB], ["/client_bg.wasm", 9 * MB]]);
  const others = new Map(["c", "d", "e"].map((z) => [z, { end: 4 * MB, tables: 1 * MB }] as const));
  // c overshoots a little, d asks once behind its opening, e never broke off its first request.
  const told = sorted(files, new Map([["/data/a.wshard", 9 * MB], ["/data/d.wshard", 4 * MB]]), new Map([["a", 11 * MB], ["b", 11 * MB]]), others);
  assert.deepEqual(told, { twice: { zones: 1, bytes: 21 * MB, most: 21 * MB }, openings: { zones: 1, bytes: 5.3 * MB, most: 5 * MB }, detail: { zones: 2, bytes: 12 * MB, most: 9 * MB } });
});
test("the limit of the openings doesn't grow with the number of kinds: two worlds that have more than may come", () => {
  const what = "openings of other zones, however many there are", world = (kinds: number, o: Partial<Flown> = {}) => flown(kinds, 1000, { outside: { zones: Math.max(0, kinds - 80), bytes: Math.max(0, kinds - 80) * MB }, ...o }), judge = (small: number, large: number, change: Partial<Flown> = {}) => {
    const taken = (mb: number) => ({ twice: NONE, detail: NONE, openings: { zones: 300, bytes: mb * MB, most: MB } }), kinds = [9, 100, 600, 1000];
    return judgeKinds([world(9), world(100, { whole: taken(20), came: 220 * MB }), world(600, { whole: taken(small), came: (200 + small) * MB }), world(1000, { whole: taken(large), came: (200 + large) * MB, ...change }), world(9, { again: true })], kinds);
  };
  assert.deepEqual(failed(judge(315, 330)), []);
  assert.match(judge(315, 330).find((m) => m.name === what)!.detail, /330 MB of 920 MB with 1000 kinds, 315 MB of 520 MB with 600/);
  // Both under 400 MB, but the larger world took more.
  assert.deepEqual(failed(judge(315, 380)), [what]);
  assert.ok(failed(judge(315, 315, { failed: "x" })).includes(what));
  // A page that takes none passes; one large world alone says nothing; worlds without other zones have no such line.
  assert.deepEqual(failed(judge(0, 0)), []);
  assert.deepEqual(failed(judgeKinds([world(9), world(1000), world(9, { again: true })], [9, 1000])), [what]);
  assert.ok(!judgeKinds([world(9), world(32), world(9, { again: true })], [9, 32]).some((m) => m.name === what));
});
test("the opening ends with the last segment of tier 8", async () => {
  const file = Buffer.alloc(4000), chunk = (i: number, tag: string, at: number, bytes: number) => { const o = 256 + 48 * i; file.write(tag, o, "latin1"); file.writeBigUInt64LE(BigInt(at), o + 8); file.writeUInt32LE(bytes, o + 16); };
  file.writeUInt32LE(400, 12); file.writeUInt32LE(3, 24);
  chunk(0, "GRUP", 400, 100); chunk(1, "SEGS", 500, 96); chunk(2, "SEGS", 600, 48);
  for (const [at, from, bytes, tier] of [[500, 1000, 300, 11], [548, 1300, 200, 8], [600, 1500, 900, 7]]) { file.writeBigUInt64LE(BigInt(from), at); file.writeUInt32LE(bytes, at + 8); file[at + 23] = tier; }
  assert.equal(await openingEnd(async (from, bytes) => new Uint8Array(file.subarray(from, from + bytes))), 1500);
});
test("openings of other zones have a line of their own, with a limit for each and for all; their detail fails", () => {
  const part = (zones: number, each: number): Part => ({ zones, bytes: zones * each * MB, most: each * MB }), of = (o: object) => ({ twice: NONE, openings: NONE, detail: NONE, ...o });
  const opened = all({ 1000: { came: (200 + 336) * MB, whole: of({ openings: part(80, 4.2) }), until: 71 * MB, first: of({ openings: part(5, 4.2) }) } });
  assert.deepEqual(failed(opened), []);
  assert.match(opened.find((m) => m.name === "1000 kinds: openings of other zones")!.detail, /336 MB from 80 zones \(at most 400 MB\), up to 4.2 MB each \(at most 6.5 MB\); 21 MB of it before one could fly/);
  assert.deepEqual(failed(all({ 1000: { came: 240 * MB, whole: of({ openings: part(5, 8) }) } })), ["1000 kinds: openings of other zones"]);
  assert.deepEqual(failed(all({ 1000: { came: 620 * MB, whole: of({ openings: part(100, 4.2) }) } })), ["1000 kinds: openings of other zones"]);
  // What comes for the zones themselves still can't hide behind them.
  assert.deepEqual(failed(all({ 1000: { came: 260 * MB, whole: of({ openings: part(5, 4) }) } })), ["1000 kinds: download in all"]);
  assert.deepEqual(failed(all({ 1000: { first: of({ detail: part(1, 1) }) } })), ["1000 kinds: download until you fly"]);
  assert.deepEqual(failed(all({ 1000: { whole: of({ detail: part(1, 1) }) } })), ["1000 kinds: download in all"]);
  assert.deepEqual(failed(all({ 1000: { whole: of({ twice: part(1, 33) }) } })), ["1000 kinds: download in all"]);
  assert.deepEqual(failed(all({ 1000: { whole: null } })), ["1000 kinds: download in all", "1000 kinds: openings of other zones"]);
});
test("the worlds hold every kind, and each cell comes from the same source in all of them", () => {
  const size = 33, worlds = [9, 32, 100, 1000].map((k) => ({ k, cells: cellsOf(k, size) }));
  for (const { k, cells } of worlds) {
    assert.equal(cells.length, size * size);
    assert.equal(new Set(cells).size, k);
    assert.equal(new Set(cells.map((k) => fileOf(k))).size, k);
    cells.forEach((kind, i) => assert.equal(kind % SOURCES.length, sourceAt((i % size) - 16, Math.floor(i / size) - 16)));
  }
  // The flight passes between two columns: many kinds have to lie there.
  const near = (cells: number[]) => new Set(cells.filter((_, i) => [0, 1].includes((i % size) - 16) && Math.abs(Math.floor(i / size) - 16) <= 4)).size;
  assert.ok(near(worlds[3].cells) === 18 && near(worlds[0].cells) <= 9);
  assert.throws(() => cellsOf(1000, 9));
});

test("free slots are only compared where the way meets as many zones: ten kinds stand there several times over", () => {
  // Nine kinds need 9 zones at once, 32 need 30. The same slots, and more of them in use.
  assert.deepEqual(failed(all({ 9: { drew: [drew({ spare: 13_000 })] } }, { drew: [drew({ spare: 13_000 })] })), []);
  assert.match(all({ 9: { drew: [drew({ spare: 13_000 })] } }, { drew: [drew({ spare: 13_000 })] }).find((m) => m.name === "32 kinds: free page slots")!.detail, /told only/);
});
test("late pieces and the workers' memory have rules of their own", () => {
  const late = (to: number) => ({ drew: [drew(), drew({ late: 3 + to })] });
  assert.deepEqual(failed(all({ 100: late(20) })), []);
  assert.deepEqual(failed(all({ 100: late(21) })), ["100 kinds: late pieces"]);
  assert.deepEqual(failed(all({ 100: { inPage: 125 * MB } })), []);
  assert.deepEqual(failed(all({ 100: { inPage: 127 * MB } })), ["100 kinds: memory of the page's own workers"]);
});
test("a page that never lets go has to be found out, and has to fly for that", () => {
  const good = [flown(10, 1000), flown(10, 1010, { again: true })];
  assert.ok(judgeBreak(good, flown(100, 1000, { drew: [drew({ detail: 0.06 })] }), 10).ok);
  assert.ok(judgeBreak(good, flown(100, 1200), 10).ok);
  // Nothing is wrong with it: then the rules prove nothing. The same if it didn't fly.
  assert.ok(!judgeBreak(good, flown(100, 1000), 10).ok);
  assert.ok(!judgeBreak(good, flown(100, 1000, { failed: "never got ready" }), 10).ok);
  // Something else about it is red: that doesn't show the break.
  assert.ok(!judgeBreak(good, flown(100, 1000, { draws: 300 }), 10).ok);
  // The first world doesn't agree with itself: nothing can be said.
  assert.ok(!judgeBreak([good[0], flown(10, 1300, { again: true, card: 2600 * MB })], flown(100, 1200), 10).ok);
});
