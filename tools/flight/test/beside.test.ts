import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { apart, beside, offs, TILE, tilesOf, toldBeside } from "../src/beside.ts";

const W = TILE * 3, H = TILE * 2;
/** A grey picture whose tile at the right and below is `more` brighter in blue. */
const picture = (more: number) => { const p = new Uint8Array(W * H * 3).fill(100); for (let y = TILE; y < H; y++) for (let x = 2 * TILE; x < W; x++) p[(y * W + x) * 3 + 2] = 100 + more; return p; };
const film = (folder: string, more: (k: number) => number, change: object = {}, z = 0) => {
  const n = 30;
  writeFileSync(join(folder, "a.rgb"), Buffer.concat(Array.from({ length: n }, (_, k) => picture(more(k)))));
  writeFileSync(join(folder, "film.json"), JSON.stringify({ build: folder.slice(-3), scenario: "s", size: "1x1", perSecond: 10, shots: Array.from({ length: n }, (_, k) => ({ t: k / 10, pose: [k / 10, 0, 0, 0, 2, z, 0, 0] })), parts: [{ name: "eye", first: 0, pictures: n, file: "a.rgb", width: W, height: H }], ...change }));
  return folder;
};
const two = (work: (a: string, b: string) => void) => { const d = [0, 1].map(() => mkdtempSync(join(tmpdir(), "beside-"))); try { work(d[0]!, d[1]!); } finally { d.forEach((x) => rmSync(x, { recursive: true })); } };

test("a colour that comes on slowly is found, with its place and time", () => two((a, b) => {
  const r = beside(film(a, (k) => k), film(b, () => 0)), [o, ...more] = r.parts[0]!.offs;
  assert.equal(more.length, 0);
  assert.deepEqual(o!.box, [2 * TILE, TILE, 3 * TILE, 2 * TILE]);
  assert.deepEqual([o!.is, o!.was, o!.pictures], [[100, 100, 129], [100, 100, 100], 22]);
  assert.deepEqual([o!.from, o!.to, o!.at, o!.most, o!.tiles], [0.8, 2.9, 2.9, 29, 1]);
  assert.match(toldBeside(r), /OFF, eye: 1 places, 30 pictures compared/);
}));
test("less than 8 of 255 isn't, nor what only one picture shows; two in a row are enough", () => two((a, b) => {
  assert.equal(beside(film(a, () => 7), film(b, () => 0)).parts[0]!.offs.length, 0);
  assert.equal(beside(film(a, (k) => (k === 11 ? 90 : 0)), film(b, () => 0)).parts[0]!.offs.length, 0);
  assert.equal(beside(film(a, (k) => (k === 11 || k === 12 ? 90 : 0)), film(b, () => 0)).parts[0]!.offs.length, 1);
}));
test("finer detail of the same colour is no other colour", () => {
  const fine = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) fine.fill(i % 2 ? 150 : 50, i * 3, i * 3 + 3);
  assert.ok(Math.max(...apart(tilesOf(fine, W, H), tilesOf(picture(0), W, H))) < 1);
});
test("tiles that touch are one place, those apart are two", () => {
  const row = (...at: number[]) => Float32Array.from({ length: 12 }, (_, t) => (at.includes(t) ? 20 : 0)), times = [0, 1, 2];
  assert.equal(offs(times.map(() => row(0, 1, 5)), times, 4).length, 1);
  assert.equal(offs(times.map(() => row(0, 3)), times, 4).length, 2);
});
test("other flights, sizes and places of the camera can't be compared, and a part of only one film is told", () => two((a, b) => {
  film(b, () => 0);
  assert.throws(() => beside(film(a, () => 0, { scenario: "x" }), b), /differ in scenario/);
  assert.throws(() => beside(film(a, () => 0, { size: "2x2" }), b), /differ in size/);
  assert.throws(() => beside(film(a, () => 0, {}, 1), b), /camera isn't in the same place/);
  assert.throws(() => beside(film(a, () => 0, { parts: [] }), b), /no part in common/);
  const p = { name: "eye", first: 0, pictures: 30, file: "a.rgb", width: W, height: H }, r = beside(film(a, () => 0, { parts: [p, { ...p, name: "60 m" }] }), b);
  assert.deepEqual(r.alone, ["60 m"]);
  assert.match(toldBeside(r), /NOT COMPARED.*60 m/);
}));
