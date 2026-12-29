import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { far, marksOf } from '../../../packages/sdk/src/author.ts';
import { APART, neighbourhoods, neighbours } from '../src/ends.ts';

test('no neighbourhood is wider than allowed, holds more than eight, or loses a thing', () => {
  let s = 7; const next = (): number => (s = (s * 16807) % 2147483647) / 2147483647, balls = Array.from({ length: 300 }, () => ({ x: next() * 400, y: next() * 60, z: next() * 400, r: 1 + next() * 50 })), all = neighbourhoods(balls, 60);
  assert.deepEqual(all.flat().sort((a, b) => a - b), balls.map((_, i) => i));
  for (const one of all) {
    assert.ok(one.length <= 8); const limit = Math.max(60, 1.3 * Math.max(...one.map((i) => balls[i].r)));
    for (const i of one) for (const k of one) assert.ok(Math.hypot(balls[i].x - balls[k].x, balls[i].y - balls[k].y, balls[i].z - balls[k].z) + balls[i].r + balls[k].r <= 2 * limit + 1e-6);
  }
});

test('things far apart get ends that differ by centimetres, neighbours the same, and what already loads further keeps it', () => {
  const g = new Group(), m = new MeshStandardMaterial(), put = (x: number, name: string, loads?: number): Mesh => { const o = new Mesh(new BoxGeometry(4, 4, 4), m); o.name = name; o.position.x = x; g.add(far(o, 'none', { gone: 170, thin: 120, loads })); return o; };
  const a = put(0, 'town a'), b = put(10, 'town b'), c = put(300, 'town c'), other = put(300, 'forest d'), more = put(300, 'town e', 500);
  neighbours(g, /^town /); const end = (o: Mesh): number => marksOf(o).leaving!.gone!;
  assert.equal(end(a), end(b)); assert.ok(Math.abs(Math.abs(end(c) - end(a)) - APART) < 1e-9); assert.equal(end(other), 170); assert.equal(end(more), 170); assert.equal(marksOf(more).leaving!.loads, 500);
  for (const o of [a, b, c]) assert.notEqual(Math.fround(end(c)), Math.fround(end(a)), o.name);
});

test('two rooms never share an end, however near their things', () => {
  const g = new Group(), m = new MeshStandardMaterial(), all = [0, 1, 2, 3].map((i) => { const o = new Mesh(new BoxGeometry(2, 2, 2), m); o.name = `mines ${i}`; o.position.x = i * 3; g.add(far(o, 'none', { gone: 170 })); return o; });
  neighbours(g, /^mines/, 60, (x) => (x < 4 ? 'a' : 'b')); const ends = all.map((o) => marksOf(o).leaving!.gone);
  assert.equal(ends[0], ends[1]); assert.equal(ends[2], ends[3]); assert.notEqual(ends[0], ends[2]);
});
