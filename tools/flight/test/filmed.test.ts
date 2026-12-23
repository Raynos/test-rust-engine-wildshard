import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { jumped, leapt, toldJumped } from "../src/popfly.ts";
import { type Filmed, half, layerOf, lookAt, toldFloats, toldHoles, toldLook, whole } from "../src/filmed.ts";

const W = 256, H = 192, N = 40;
/** A still view: a pattern, on which something may change. */
const view = (change: (x: number, y: number) => number) => {
  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 100 + ((x >> 3) * 7 + (y >> 3) * 13) % 60 + change(x, y); rgba.set([v, v, v, 255], (y * W + x) * 4); }
  return { width: W, height: H, rgba };
};
const inBox = (x: number, y: number) => x >= 96 && x < 160 && y >= 64 && y < 128;
/** Writes a film of a still camera whose picture is `at(i)`, and searches it. */
async function look(at: (i: number) => { width: number; height: number; rgba: Uint8Array }) {
  const folder = mkdtempSync(join(tmpdir(), "filmed-"));
  try {
    const raw = join(folder, "part-1.rgb");
    for (let i = 0; i < N; i++) appendFileSync(raw, half(at(i)));
    const shots = Array.from({ length: N }, (_, i) => ({ t: i / 30, pose: [i / 30, 0, 0, 0, 2, 0, 0, 0], stream: { detail: 0.5 + i / 100, copy_detail: 0.6, lists_full: 0, left_out: 0, late: 0 } }));
    writeFileSync(join(folder, "film.json"), JSON.stringify({ url: "u", build: "b", scenario: "return", size: `${W}x${H}`, perSecond: 30, delivery: null, seconds: 1, load: [1, 1], said: "", shots, parts: [{ name: "eye, still", first: 0, pictures: N, file: "part-1.rgb", width: W / 2, height: H / 2 }] }));
    const r = await lookAt(folder, () => {});
    assert.equal(existsSync(raw), false);
    assert.ok(r.legs[0].worst.every((w) => existsSync(join(folder, w.picture))));
    return r;
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

test("half a picture has the means of its pixels, and comes back as a picture", () => {
  const p = { width: 2, height: 2, rgba: new Uint8Array([0, 10, 20, 255, 4, 10, 20, 255, 8, 10, 20, 255, 12, 10, 24, 255]) };
  assert.deepEqual([...half(p)], [6, 10, 21]);
  assert.deepEqual([...whole(half(p), 1, 1).rgba], [6, 10, 21, 255]);
});
test("a step in a film is found at its time, and a slide over a second isn't one", async () => {
  const step = await look((i) => view((x, y) => (i >= 20 && inBox(x, y) ? 60 : 0)));
  assert.equal(step.legs[0].pops, 1);
  assert.ok(Math.abs(step.legs[0].worst[0].t - 20 / 30) < 1e-9);
  assert.match(toldLook(step), /eye, still: step at 0\.67 s/);
  const large = step.legs[0].jumps;
  assert.equal(large.length, 1);
  assert.ok(large[0].size >= 60 && large[0].size <= 64, `${large[0].size} pixels`);
  // By just the 25 that don't count yet, and then too small.
  assert.deepEqual((await look((i) => view((x, y) => (i >= 20 && inBox(x, y) ? 25 : 0)))).legs[0].jumps, []);
  assert.deepEqual((await look((i) => view((x, y) => (i >= 20 && x >= 100 && x < 120 && y >= 70 && y < 90 ? 90 : 0)))).legs[0].jumps, []);
  const slide = await look((i) => view((x, y) => (inBox(x, y) ? 40 * Math.min(1, Math.max(0, (i - 5) / 30)) : 0)));
  assert.deepEqual([slide.legs[0].pops, slide.legs[0].flashes, slide.legs[0].unsteady], [0, 0, 0]);
});
test("a box belongs to the layer without which it looks different", () => {
  const grey = view(() => 0), noLand = view((x, y) => (inBox(x, y) ? 60 : 0)), noCopies = view((x, y) => (x < 64 ? 60 : 0));
  assert.match(layerOf([96, 64, 160, 128], grey, noLand, noCopies), /^land \(land 100%, copies 0%/);
  assert.match(layerOf([0, 0, 32, 32], grey, noLand, noCopies), /^copies/);
  assert.equal(layerOf([200, 150, 232, 182], grey, noLand, noCopies), "neither");
});
test("what the page says jumped is told by name, and never as nothing when it doesn't count", () => {
  assert.equal(jumped({ late: 1 }, { late: 2 }), null);
  assert.match(toldJumped(null), /not counted/);
  assert.equal(toldJumped(jumped({ jump_near: 3, jump_sky: 0 }, { jump_near: 3, jump_sky: 0 })), "none");
  assert.equal(toldJumped(jumped({ jump_near: 3, jump_parted: 1 }, { jump_near: 3, jump_parted: 5 })), "jump_parted 4");
  const at = (...frames: number[]) => ({ jumps: frames.map((frame) => ({ frame, name: "jump_parted", cell: [0, 1], zone: "pine-hollow" })) });
  assert.deepEqual(leapt(at(7, 9), at(9, 12, 15)).map((e) => e.frame), [12, 15]);
  assert.deepEqual(leapt({}, {}), []);
});
test("a film without holes is only called so when a hole made on purpose was seen, and every picture was looked at", () => {
  const none = { pixels: 0, box: null }, film = (control: number | undefined, ...holes: unknown[]) => ({ parts: [{ name: "eye", first: 0, pictures: 2, control, bared: 500 }], shots: holes.map((h, i) => ({ t: i, holes: h, backs: none })) }) as unknown as Filmed;
  assert.equal(toldHoles(film(900, none, none)).ok, true);
  // Parts that follow each other directly share the pictures round their border.
  const twice = film(900, none, none); twice.parts.push(twice.parts[0]);
  assert.equal(toldHoles(twice).ok, true);
  assert.match(toldHoles(film(0, none, none)).text, /NOT CHECKED/);
  assert.match(toldHoles(film(undefined, none, none)).text, /NOT CHECKED/);
  assert.match(toldHoles(film(900, none, undefined)).text, /NOT CHECKED/);
  const bad = toldHoles(film(900, none, { pixels: 4, box: [1, 2, 3, 4] }));
  const slit = film(900, none, none); for (const s of slit.shots) s!.slits = { pixels: 0, box: null };
  assert.match(toldHoles(slit).text, /^no hole and no slit/);
  assert.match(toldHoles(film(900, none, none)).text, /slits thinner than a pixel: NOT CHECKED/);
  slit.shots[1]!.slits = { pixels: 20, box: [5, 6, 5, 25] };
  assert.deepEqual([toldHoles(slit).ok, /^SLITS thinner than a pixel in 1 of 2 .* 20 pixels at 5,6,5,25/.test(toldHoles(slit).text)], [false, true]);
  // A surface without its colours is nearly black, and no hole.
  const open = film(900, none, none); open.shots[1]!.backs = { pixels: 700, box: [0, 85, 85, 350] };
  assert.deepEqual([toldHoles(open).ok, /WITHOUT THEIR COLOURS: .* 1 of 2 pictures: 1\.00 s 700 pixels at 0,85,85,350/.test(toldHoles(open).text)], [false, true]);
  const blind = film(900, none, none); blind.parts[0].bared = 0;
  assert.deepEqual([toldHoles(blind).ok, /without their colours: NOT CHECKED/.test(toldHoles(blind).text)], [false, true]);
  const old = film(900, none, none); for (const s of old.shots) delete s!.backs;
  assert.match(toldHoles(old).text, /without their colours: NOT CHECKED/);
  assert.deepEqual([bad.ok, /HOLES in 1 of 2 pictures: 1\.00 s 4 pixels at 1,2,3,4/.test(bad.text)], [false, true]);
});
test("floating pieces are told, and too little sky is never told as none", () => {
  const one = { from: 1, to: 2, at: 1, pictures: 30, area: 9, path: [] as [number, number, number][], box: [1, 2, 3, 4] as [number, number, number, number] };
  assert.match(toldFloats({ floats: [one], floatsMost: 1, sky: 0.4 }), /^1 FLOATING PIECES/);
  assert.match(toldFloats({ floats: [], floatsMost: 0, sky: 0.4 }), /^no floating piece/);
  assert.match(toldFloats({ floats: [], floatsMost: 0, sky: 0.01 }), /NOT CHECKED/);
  assert.match(toldFloats({}), /NOT CHECKED/);
});
