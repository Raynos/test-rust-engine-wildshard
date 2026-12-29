import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry } from 'three';
import { rounded } from '../src/ribbon.ts';

/** A ribbon 1 m wide through these points of the ground. */
function ribbon(points: number[][]): BufferGeometry {
  const g = new BufferGeometry(), pos: number[] = [], uv: number[] = [];
  points.forEach(([x, z], i) => { pos.push(x!, 0, z!, x!, 1, z!); uv.push(i, 0, i, 1); });
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}
const left = (g: BufferGeometry): number[][] => Array.from({ length: g.attributes.position!.count / 2 }, (_, i) => [g.attributes.position!.getX(i * 2), g.attributes.position!.getZ(i * 2)]);
const bends = (p: number[][]): number[] => p.slice(1, -1).map((b, i) => {
  const a = p[i]!, c = p[i + 2]!, turn = Math.atan2(c[1]! - b[1]!, c[0]! - b[0]!) - Math.atan2(b[1]! - a[1]!, b[0]! - a[0]!);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180 / Math.PI;
});

test('a straight ribbon keeps its points', () => {
  const g = rounded(ribbon([[0, 0], [4, 0], [8, 0]]), [[0, 2, 4]]);
  assert.deepEqual(left(g).map((p) => p.map(Math.round)), [[0, 0], [4, 0], [8, 0]]); assert.equal(g.index!.count, 12);
});

test('a corner of 45 degrees becomes a round one that still goes through every point of the room', () => {
  const room = [[0, 0], [4, 0], [8, 0], [10.8, 2.8], [13.6, 5.6]], p = left(rounded(ribbon(room), [[0, 2, 4, 6, 8]]));
  for (const [x, z] of room) assert.ok(p.some((q) => Math.hypot(q[0]! - x!, q[1]! - z!) < 1e-4));
  assert.ok(Math.max(...bends(p)) < 20, `${bends(p)}`);
});

test('ribbons stay apart, and the run along them only grows', () => {
  const g = rounded(ribbon([[0, 0], [4, 0], [4, 4], [100, 0], [104, 0]]), [[0, 2, 4], [6, 8]]), i = g.index!.array, p = left(g);
  for (let t = 0; t < i.length; t += 6) assert.ok(Math.hypot(p[i[t]! / 2]![0]! - p[i[t + 2]! / 2]![0]!, p[i[t]! / 2]![1]! - p[i[t + 2]! / 2]![1]!) < 6);
  const run = Array.from({ length: p.length - 2 }, (_, k) => g.attributes.uv!.getX(k * 2)); assert.deepEqual(run, [...run].sort((a, b) => a - b));
});
