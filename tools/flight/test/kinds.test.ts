import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { along, type Drew, type Flown, judgeKinds } from "../src/kinds.ts";
import { mayKeep, openLine } from "../src/line.ts";
import { loadScenario } from "../src/scenario.ts";
import { full, type Look, storedIn } from "../src/stored.ts";
import { cellsOf, fileOf, SOURCES, sourceAt } from "../../zonegen/kinds.ts";

const MB = 1e6, bytes = (mb: number) => ({ gpu: mb * 6e5, page: mb * 3e5, rest: mb * 1e5 });
const drew = (o: Partial<Drew> = {}): Drew => ({ detail: 1, copies: 0.9, triangles: 4e6, leftOut: 0, waiting: 0, ...o });
/** A store that fills up at `most` MB while the flight goes on downloading 2 MB a second; `speed` is what it keeps. */
const kept = (most: number, speed = 10): Look[] => Array.from({ length: 50 }, (_, i) => ({ at: i * 2, disk: Math.min(most, i * speed) * MB, told: Math.min(most, i * speed) * MB * 0.9, came: i * 4 * MB }));
/** What a good page does: 9 kinds fit on the disk, from 32 on it is full at 240 MB, and the way decides the download. */
const flown = (kinds: number, mb: number, o: Partial<Flown> = {}): Flown => {
  const zones = Math.min(kinds, 30);
  return { kinds, again: false, failed: "", seconds: 5, empty: bytes(250), rest: bytes(mb), flying: bytes(mb), peak: bytes(mb + 300), card: 2000 * MB, until: 50 * MB, came: (kinds > 9 ? 200 : 100) * MB,
    start: { zones: 9, bytes: 150 * MB }, route: { zones, bytes: zones * 16 * MB }, kept: kinds > 9 ? kept(240) : kept(100).map((l) => ({ ...l, came: Math.min(l.came, 100 * MB) })), drew: [drew(), drew(), drew()], errors: 0, load: 3, build: "a", ...o };
};
const WORLDS = [9, 32, 100, 1000];
/** All worlds as a good page flies them, but for what is said here. */
const all = (change: Record<number, Partial<Flown>> = {}, twin: Partial<Flown> = {}) => judgeKinds([...WORLDS.map((k) => flown(k, 1000, change[k])), flown(9, 1010, { again: true, ...twin })], WORLDS);
const failed = (marks: { name: string; ok: boolean }[]) => { assert.ok(marks.length > 0); return marks.filter((m) => !m.ok).map((m) => m.name); };

test("a page that takes the same for any number of kinds passes, with a line for each rule and world", () => {
  const marks = all();
  assert.deepEqual(failed(marks), []);
  assert.equal(marks.length, 1 + 3 + 3 * 6);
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
test("disk: never over 250 MB, and no more for more kinds once it is full", () => {
  assert.deepEqual(failed(all({ 1000: { kept: kept(251, 20) } })), ["1000 kinds: disk"]);
  assert.deepEqual(failed(all({ 9: { kept: kept(251, 20) } })), ["9 kinds: disk"]);
  // Full at 200 MB with 32 kinds, and at 240 with 1,000: under the limit, but it grows with the world.
  assert.deepEqual(failed(all({ 32: { kept: kept(200) }, 100: { kept: kept(200) } })), ["1000 kinds: disk"]);
  // Only the browser tells of it, or only the folders show it: either counts.
  assert.deepEqual(failed(all({ 100: { kept: kept(300, 20).map((l) => ({ ...l, disk: 0 })) } })), ["100 kinds: disk"]);
  assert.deepEqual(failed(all({ 100: { kept: kept(300, 20).map((l) => ({ ...l, told: null })) } })), ["100 kinds: disk"]);
  // A page that keeps nothing keeps a fixed amount.
  assert.deepEqual(failed(all(Object.fromEntries(WORLDS.map((k) => [k, { kept: kept(0) }])))), []);
});
test("disk: one that was still growing, or was never read, doesn't pass", () => {
  assert.deepEqual(failed(all({ 1000: { kept: kept(240, 2) } })), ["1000 kinds: disk"]);
  assert.deepEqual(failed(all({ 1000: { kept: [] } })), ["1000 kinds: disk"]);
  // It stands still, but only because nothing came in any more.
  assert.equal(full(kept(100).map((l) => ({ ...l, came: 100 * MB }))), false);
  assert.equal(full(kept(100)), true);
  assert.equal(full(kept(100).slice(0, 10)), false);
});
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
  const marks = all({ 1000: { failed: "never got ready: 42 shaders queued", rest: null, flying: null, drew: [], came: 16_000 * MB, kept: kept(300, 20) } }), bad = marks.filter((m) => !m.ok);
  assert.equal(bad.length, 6);
  assert.ok(bad.every((m) => m.name.startsWith("1000 kinds") && m.detail.includes("never got ready: 42 shaders queued")));
  assert.match(bad.find((m) => m.name.endsWith("in all"))!.detail, /16000 MB had come by then/);
  assert.match(bad.find((m) => m.name.endsWith("disk"))!.detail, /300 MB kept until then/);
  assert.equal(failed(judgeKinds([9, 32, 100].map((k) => flown(k, 1000)).concat(flown(9, 1000, { again: true })), WORLDS)).length, 6);
  assert.equal(failed(judgeKinds([], WORLDS)).length, 1 + 3 + 3 * 6);
  assert.ok(failed(all({ 1000: { drew: [] } })).length === 6);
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
    assert.ok(mayKeep(body, 600).equals(body));
  } finally { line.close(); site.close(); }
});
test("the zones of the way: from 100 kinds on it meets equally many, so 1,000 can be compared with 100", () => {
  const way = along(33, loadScenario("kinds").poses), met = (k: number) => { const cells = cellsOf(k, 33); return new Set(way.map((i) => cells[i])).size; };
  assert.equal(met(9), 9);
  assert.equal(met(100), met(1000));
  assert.equal(met(1000), way.length);
  assert.ok(met(32) <= 32 && met(1000) > 35, `${met(32)} ${met(1000)}`);
  assert.equal(along(33, [], true).length, 9);
});
test("the worlds hold every kind, and each cell comes from the same source in all of them", () => {
  const size = 33, worlds = [9, 32, 100, 1000].map((k) => ({ k, cells: cellsOf(k, size) }));
  for (const { k, cells } of worlds) {
    assert.equal(cells.length, size * size);
    assert.equal(new Set(cells).size, k);
    assert.equal(new Set(cells.map(fileOf)).size, k);
    cells.forEach((kind, i) => assert.equal(kind % SOURCES.length, sourceAt((i % size) - 16, Math.floor(i / size) - 16)));
  }
  // The flight passes between two columns: many kinds have to lie there.
  const near = (cells: number[]) => new Set(cells.filter((_, i) => [0, 1].includes((i % size) - 16) && Math.abs(Math.floor(i / size) - 16) <= 4)).size;
  assert.ok(near(worlds[3].cells) === 18 && near(worlds[0].cells) <= 9);
  assert.throws(() => cellsOf(1000, 9));
});
