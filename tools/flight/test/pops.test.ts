import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { JUMP } from "../src/filmed.ts";
import { decodePng } from "../src/picture.ts";
import type { Picture } from "../src/picture.ts";
import { AROUND, Comparers, Finder, PATCH, popsAt, ready, residual, sizeOf, threadsFor, type Look, type Pop } from "../src/pops.ts";
import type { Pose } from "../src/scenario.ts";

const W = 320, H = 208, F = H / 2 / Math.tan(Math.PI / 6);
interface World { box?: number; light?: number; posts?: boolean; noPost?: boolean }

/** A small ray tracer: a floor with a pattern at height 0, a far wall, and a box in between. */
function draw(p: Pose, world: World = {}): Look {
  const rgba = new Uint8Array(W * H * 4), [cy, sy, cp, sp] = [Math.cos(p[6]), Math.sin(p[6]), Math.cos(p[7]), Math.sin(p[7])];
  const pattern = (u: number, v: number) => 110 + 50 * Math.sin(u * 0.9) * Math.sin(v * 0.7) + 40 * Math.sin(u * 0.31 + v * 0.23);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (x - (W - 1) / 2) / F, b = -(y - (H - 1) / 2) / F;
    const d = [cy * a + sy * sp * b - sy * cp, cp * b + sp, -sy * a + cy * sp * b - cy * cp];
    let c = 200, near = Infinity;
    const hit = (t: number, value: () => number) => { if (t > 0.1 && t < near) { near = t; c = value(); } };
    const at = (t: number) => [p[3] + d[0] * t, p[4] + d[1] * t, p[5] + d[2] * t];
    if (d[1] < 0) hit(-p[4] / d[1], () => { const [u, , v] = at(-p[4] / d[1]); return pattern(u, v); });
    const wall = (-80 - p[5]) / d[2];
    if (at(wall)[1] < 30) hit(wall, () => { const [u, v] = at(wall); return pattern(u / 2, v / 2 + 9) * 0.8; });
    const box = (-30 - p[5]) / d[2], [u, v] = at(box), size = world.box ?? 3;
    if (Math.abs(u - 4) < size && v > 0 && v < 2 * size) hit(box, () => 60 + (world.light ?? 0) + 25 * Math.sin(u * 2) * Math.sin(v * 2));
    // Thin posts beside the way, 4 m apart, as when driving along a road.
    if (world.posts) for (let k = 0; k < 12; k++) {
      const t = (-6 - k * 4 - p[5]) / d[2], [px, py] = at(t);
      if (Math.abs(px + 2) < 0.12 && py < 7.5) hit(t, () => 20);
    }
    // One more, on the other side.
    const one = (-14 - p[5]) / d[2], [ox, oy] = at(one);
    if (world.posts && !world.noPost && Math.abs(ox - 5) < 0.12 && oy < 7.5) hit(one, () => 20);
    rgba.set([c, c * 0.9, c * 0.7, 255], (y * W + x) * 4);
  }
  return { pose: p, picture: { width: W, height: H, rgba } as Picture };
}
const ahead = (k: number): Pose => [k / 60, 0, 0, k * 0.2, 6, -k * 0.5, 0.05, -0.1];
async function find(frames: number, pose: (k: number) => Pose, world: (k: number) => World): Promise<Pop[]> {
  const f = new Finder(), pops: Pop[] = [], keep = (p: Pop) => { pops.push(p); };
  for (let k = 0; k < frames; k++) await f.add(draw(pose(k), world(k)), keep);
  await f.end(keep);
  return pops;
}

test("movement alone leaves nothing over, though the picture itself changes a lot", () => {
  const a = ready(draw(ahead(0))), b = ready(draw(ahead(2)));
  const r = residual(a, b).left.filter((v) => v >= 0), plain = residual(a, { ...b, pose: a.pose }).left;
  const mean = (x: Float32Array) => x.reduce((s, v) => s + Math.max(0, v), 0) / x.length;
  assert.ok(mean(r) < 1.2, `left over ${mean(r)}`);
  assert.ok(mean(plain) > 5 * mean(r), `without the camera's movement ${mean(plain)}`);
});

test("a still scene, a flight and a turn on the spot have no pops", async () => {
  assert.deepEqual(await find(14, () => ahead(0), () => ({})), []);
  assert.deepEqual(await find(14, ahead, () => ({})), []);
  assert.deepEqual(await find(14, (k) => [k / 60, 0, 0, 0, 6, 0, k * 0.04, -0.1], () => ({})), []);
});

test("a box that changes size in flight is found, at its frame and its place", async () => {
  const pops = await find(16, ahead, (k) => ({ box: k < 8 ? 3 : 4.2 }));
  assert.ok(pops.length >= 1);
  assert.ok(pops.every((p) => p.frame === 8 && p.kind === "step"), JSON.stringify(pops.map((p) => [p.frame, p.kind])));
  // The box stands 30 m off, 4 m to the right.
  const [x0, y0, x1, y1] = pops[0].box;
  assert.ok(x0 < 215 && x1 > 150 && y0 < 130 && y1 > 60, pops[0].box.join());
});

test("posts that sweep past are no pops, but one across the way that goes out is", async () => {
  const along = (k: number): Pose => [k / 120, 0, 0, 0, 6, -k * 0.33, 0, -0.05];   // 40 m/s, as when flown again
  assert.deepEqual((await find(16, along, () => ({ posts: true }))).map((p) => [p.frame, p.box, p.most]), []);
  const pops = await find(16, along, (k) => ({ posts: true, noPost: k >= 8 }));
  assert.ok(pops.length && pops.every((p) => p.frame === 8), JSON.stringify(pops.map((p) => [p.frame, p.box])));
});

test("a change of light is found too, though nothing moves in it", async () => {
  const pops = await find(16, ahead, (k) => ({ light: k < 8 ? 0 : 25 }));
  assert.ok(pops.length && pops.every((p) => p.frame === 8));
});

test("the same change spread over many frames is not a pop", async () => {
  assert.deepEqual(await find(24, ahead, (k) => ({ light: Math.min(25, Math.max(0, k - 6) * 2.5) })), []);
});

test("one wrong frame is a flash, not a change that stays", async () => {
  const pops = await find(16, ahead, (k) => ({ light: k === 8 ? 40 : 0 }));
  assert.ok(pops.some((p) => p.frame === 8 && p.kind === "flash"));
});

test("a patch that never matches is no pop, and one that suddenly doesn't is", () => {
  const nx = 4, row = (v: number) => ({ left: new Float32Array(nx * 3).fill(1).fill(v, 5, 6), moved: new Float32Array(nx * 6), at: new Float32Array(0) });
  const noisy = Array.from({ length: 2 * AROUND + 1 }, () => row(12));
  assert.deepEqual(popsAt(noisy, AROUND, nx), []);
  const calm = Array.from({ length: 2 * AROUND + 1 }, (_, k) => row(k === AROUND ? 12 : 1));
  const [p] = popsAt(calm, AROUND, nx);
  assert.deepEqual([p.kind, p.patches, p.most, p.box], ["step", [5], 11, [PATCH, PATCH, 2 * PATCH, 2 * PATCH]]);
});

test("what changes again and again is unsteady, wherever it has moved to", () => {
  const nx = 12, on = [2, 5, 8];
  const rows = Array.from({ length: 2 * AROUND + 1 }, (_, k) => {
    const left = new Float32Array(nx * 3).fill(1), moved = new Float32Array(nx * 6).fill(0);
    for (let i = 0; i < moved.length; i += 2) moved[i] = PATCH;           // everything goes one patch right each frame
    if (on.includes(k)) left[nx + k] = 12;
    return { left, moved, at: new Float32Array(0) };
  });
  assert.deepEqual(popsAt(rows, AROUND, nx).map((p) => [p.kind, p.patches]), [["unsteady", [nx + 5]]]);
  rows[2].left.fill(1);
  assert.equal(popsAt(rows, AROUND, nx)[0].kind, "step");
});

test("only what stays inside a strip along the edge is put down to a lamp outside", () => {
  const nx = 20, rows = (on: number[]) => Array.from({ length: 2 * AROUND + 1 }, (_, k) => {
    const left = new Float32Array(nx * 20).fill(1);
    if (k === AROUND) for (const i of on) left[i] = 30;
    return { left, moved: new Float32Array(nx * 40), at: new Float32Array(0) };
  });
  const edge = (on: number[]) => popsAt(rows(on), AROUND, nx).map((p) => p.edge);
  assert.deepEqual(edge([200, 201, 202]), [true]);
  assert.deepEqual(edge([205]), [false]);
  assert.deepEqual(edge(Array.from({ length: 200 }, (_, i) => i)), [false], "half the picture, as when the sky changes");
});

test("other threads, which remember the last search, find the same", async () => {
  const threads = new Comparers(), a = [0, 1, 2, 3, 4].map((k) => ready(draw(ahead(k), { light: k < 4 ? 0 : 30 })));
  try {
    const rows = await Promise.all([1, 2, 3, 4].map((k) => threads.compare(a[k - 1], a[k])));
    for (const [k, row] of rows.entries()) {
      const here = residual(a[k], a[k + 1]).left;
      const off = [...row.left].map((v, i) => [i, v, here[i]]).filter(([, v, h]) => Math.abs(v - h) >= 1.6 + 0.25 * h);
      assert.deepEqual(off, [], `pair ${k}`);
    }
    assert.ok(Math.max(...rows[3].left) > 20 && Math.max(...rows[2].left) < 8);
  } finally { threads.close(); }
});

test("a tree whose twigs come in as many small bits is as large as the tree, and one bit far off isn't part of it", () => {
  const blank = (): Picture => ({ width: W, height: H, rgba: new Uint8Array(W * H * 4).fill(200) }), dab = (p: Picture, x: number, y: number) => {
    for (let v = 0; v < 6; v++) for (let u = 0; u < 6; u++) p.rgba.set([20, 60, 20, 255], ((y + v) * W + x + u) * 4);
  };
  const a = blank(), b = blank(), nx = W / PATCH, patches = Array.from({ length: nx * (H / PATCH) }, (_, i) => i), pop = { patches, moved: patches.flatMap(() => [0, 0]) } as unknown as Pop;
  for (let k = 0; k < 6; k++) dab(b, 100 + (k % 2) * 7, 40 + k * 9);
  assert.equal(sizeOf(pop, a, a, 40), 0);
  const tree = sizeOf(pop, a, b, 40);
  assert.ok(tree > 40 && tree < 56, `the tree is ${tree} pixels`);
  dab(b, 300, 190);
  assert.equal(sizeOf(pop, a, b, 40), tree);
  // Two bits at the two ends of neighbouring lines lie far apart, though their numbers follow each other.
  const c = blank(); dab(c, 0, 50); dab(c, W - 6, 50);
  assert.ok(sizeOf(pop, a, c, 40) <= 6);
});

test("twigs that a pine loses at once are a jump, as in online's film at 19.80 s", () => {
  const read = (name: string) => decodePng(readFileSync(join(import.meta.dirname, "data", name))), a = read("pine-before.png"), b = read("pine-after.png");
  const patches = Array.from({ length: Math.floor(a.width / PATCH) * Math.floor(a.height / PATCH) }, (_, i) => i), pop = { patches, moved: patches.flatMap(() => [0, 0]) } as unknown as Pop;
  const size = sizeOf(pop, a, b, JUMP.change) * 2;           // the film is kept at half size
  assert.ok(size > JUMP.pixels, `${size} pixels of the screen`);
  assert.equal(sizeOf(pop, a, a, JUMP.change), 0);
});
test("the threads that compare stay under what the line for heavy work allows", () => {
  assert.deepEqual(["2", "4", "1", undefined, "", "64"].map((n) => 2 * threadsFor(n, 16)), [2, 4, 2, 16, 16, 16]);
  assert.equal(threadsFor(undefined, 1), 1);
});
