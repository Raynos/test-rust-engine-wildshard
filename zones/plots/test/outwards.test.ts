import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outwards, type Turned } from '../outwards.ts';
import type { Corners } from '../read.ts';

type V = [number, number, number];
/** Triangles from faces of any number of corners, each with the normal of its winding, a colour and a `u` that tell its corners apart. */
function corners(faces: V[][]): Corners {
  const c: Corners = { pos: [], nrm: [], col: [], uv: [] };
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
    const [a, b, d] = [f[0], f[i], f[i + 1]], u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]), n = [0, 1, 2].map((k) => u[(k + 1) % 3] * w[(k + 2) % 3] - u[(k + 2) % 3] * w[(k + 1) % 3]), l = Math.hypot(...n);
    [a, b, d].forEach((p, k) => { c.pos.push(...p); c.nrm.push(...n.map((v) => v / l)); c.col.push(k / 2, p[0] - Math.floor(p[0]), 0.5); c.uv.push(k, p[1]); });
  }
  return c;
}
/** An upright drum of eight sides with both ends, faces outwards. */
function drum(r = 0.6, half = 1.4): V[][] {
  const ring = (y: number): V[] => Array.from({ length: 8 }, (_, i) => [r * Math.cos((i * Math.PI) / 4 + Math.PI / 8), y, -r * Math.sin((i * Math.PI) / 4 + Math.PI / 8)]), low = ring(-half), high = ring(half);
  return [high, [...low].reverse(), ...low.map((_, i) => [low[i], low[(i + 1) % 8], high[(i + 1) % 8], high[i]])];
}
const box = ([x0, y0, z0]: V, [x1, y1, z1]: V): V[][] => [
  [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
  [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]];
const inside = (faces: V[][]): V[][] => faces.map((f) => [...f].reverse());
/** How many triangles look away from a point within, by their winding and by their normals. */
function away(c: Corners, from: V, first = 0, last = c.pos.length / 9): [number, number] {
  let wound = 0, lit = 0;
  for (let t = first; t < last; t++) {
    const p = [0, 1, 2].map((k) => c.pos.slice(t * 9 + k * 3, t * 9 + k * 3 + 3)), u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), to = p[0].map((v, k) => v - from[k]);
    const n = [0, 1, 2].map((k) => u[(k + 1) % 3] * w[(k + 2) % 3] - u[(k + 2) % 3] * w[(k + 1) % 3]), dot = (a: number[]): number => a.reduce((s, v, k) => s + v * to[k], 0);
    wound += +(dot(n) > 0); lit += +(dot(c.nrm.slice(t * 9, t * 9 + 3)) > 0);
  }
  return [wound, lit];
}
const told = (c: Corners): [Corners, Turned[]] => { const list: Turned[] = []; return [outwards(c, (t) => list.push(t)), list]; };

test('a drum laid down by swapping two axes gets its faces outwards again', () => {
  const upright = drum(), lying = upright.map((f) => f.map(([x, y, z]): V => [y + 1.5, x + 0.6, z - 3])), wrong = corners(lying), all = wrong.pos.length / 9, mid: V = [1.5, 0.6, -3];
  assert.equal(all, 28); assert.deepEqual(away(corners(upright), [0, 0, 0]), [28, 28]); assert.deepEqual(away(wrong, mid), [0, 0]);
  const [right, list] = told(wrong);
  assert.deepEqual(away(right, mid), [28, 28]); assert.equal(list.length, 1); assert.equal(list[0].triangles, 28);
  // The same corners, each with its own colour and place in the picture.
  const set = (c: Corners): string[] => Array.from({ length: c.pos.length / 3 }, (_, i) => [...c.pos.slice(i * 3, i * 3 + 3), ...c.col.slice(i * 3, i * 3 + 3), ...c.uv.slice(i * 2, i * 2 + 2)].map((v) => v.toFixed(5)).join()).sort();
  assert.deepEqual(set(right), set(wrong));
  // Once is enough.
  const [again, none] = told(right); assert.equal(again, right); assert.equal(none.length, 0);
});

test('normals that were right already stay', () => {
  const c = corners(inside(drum())); c.nrm = c.nrm.map((v) => -v);
  assert.deepEqual(away(c, [0, 0, 0]), [0, 28]); assert.deepEqual(away(outwards(c), [0, 0, 0]), [28, 28]);
});

test('what is meant to be seen from inside stays', () => {
  const walls = inside(box([-3, 0, -3], [3, 3, 3])), ring = drum(1, 2);
  const kept: Record<string, V[][]> = {
    'a room that is open where its door is': walls.slice(1),
    'a tent: a sheet, seen from inside': [[[-1, 0, 2], [0, 2, 2], [0, 2, -2], [-1, 0, -2]], [[0, 2, 2], [1, 0, 2], [1, 0, -2], [0, 2, -2]]],
    'a sheet that is drawn from both sides': [...box([0, 0, 0], [1, 1, 1]).slice(0, 1), ...inside(box([0, 0, 0], [1, 1, 1]).slice(0, 1))],
    'a sheet folded back onto itself': inside(box([0, 0, 0], [3, 1, 0.004])),
    'a well: open above': inside(ring).slice(1),
    'a closed room in a block': [...box([-4, -1, -4], [4, 4, 4]), ...walls],
    'a body that is right': drum(),
  };
  for (const [name, faces] of Object.entries(kept)) { const c = corners(faces), [out, list] = told(c); assert.equal(out, c, name); assert.equal(list.length, 0, name); }
});

test('only the one that is wrong is turned, beside others and touching one', () => {
  const lying = drum().map((f) => f.map(([x, y, z]): V => [y, x, z])), stand = box([-1.4, -2, -1], [1.4, -0.6 * Math.cos(Math.PI / 8), 1]), c = corners([...stand, ...lying]), [out, list] = told(c);
  assert.equal(list.length, 1); assert.equal(list[0].triangles, 28);
  assert.deepEqual(out.pos.slice(0, 12 * 9), c.pos.slice(0, 12 * 9)); assert.deepEqual(away(out, [0, 0, 0], 12), [28, 28]);
});
