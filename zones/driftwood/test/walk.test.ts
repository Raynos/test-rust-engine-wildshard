// Feet on a made-up floor: 20 by 20 metres, with a wall, a gap and a step on it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OpenPack } from '@engine2/sdk/life';
import { groundOf } from '@engine2/sdk/life';
import { steps, Walker, wallsOf, type P3 } from '../people/walk.ts';

type Box = readonly [name: string, low: P3, high: P3];
/** A pack with nothing in it but solid boxes. */
function packOf(boxes: readonly Box[]): OpenPack {
  const arrays: (Float32Array | Uint32Array)[] = [], put = (a: Float32Array | Uint32Array): { at: number; n: number } => ({ at: arrays.push(a) - 1, n: a.length });
  const meshes = boxes.map(([name, a, b]) => {
    const pos = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]));
    return { name, pos: put(pos), idx: put(Uint32Array.from([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3])) };
  });
  return { pack: { meshes, instances: [], colliders: meshes.map((_, mesh) => ({ mesh })) }, f32: (r: { at: number }) => arrays[r.at], u32: (r: { at: number }) => arrays[r.at] } as unknown as OpenPack;
}
const FLOOR: Box = ['floor', [-10, -1, -10], [10, 0, 10]], walker = (...boxes: Box[]): Walker => { const p = packOf([FLOOR, ...boxes]); return new Walker(groundOf(p), wallsOf(p)); };
const long = (a: P3, way: readonly P3[]): number => way.reduce((n, p, i) => { const q = way[i - 1] ?? a; return n + Math.hypot(p[0] - q[0], p[2] - q[2]); }, 0);
const from: P3 = [0, 0, -3], to = [0, 3] as const;

test('over open ground they go straight', () => {
  const way = walker().way(from, to)!;
  assert.ok(Math.abs(long(from, way) - 6) < 1e-6);
  assert.equal(steps(from, way, 1.5).length, 2);
  assert.equal(steps(from, way, 1.5)[0]!.seconds, 4);
});

test('round a wall there is a way, and nobody touches the wall on it', () => {
  const w = walker(['wall', [-3, 0, -0.2], [3, 2.5, 0.2]]), way = w.way(from, to)!;
  assert.ok(way, 'a way'); assert.ok(long(from, way) > 7 && long(from, way) < 11, `${long(from, way)} m`);
  for (const p of way) assert.equal(w.touch(p[0], p[2], p[1]), undefined);
  assert.deepEqual(way.at(-1), [0, 0, 3]);
});

test('a gap of 30 cm is too narrow, and one of 80 is not', () => {
  const wall = (half: number): Box[] => [['left', [-10, 0, -0.2], [-half, 2.5, 0.2]], ['right', [half, 0, -0.2], [10, 2.5, 0.2]]];
  assert.equal(walker(...wall(0.15)).way(from, to), undefined);
  assert.ok(walker(...wall(0.4)).way(from, to));
});

test('a step of 60 cm is too high, one of 30 is climbed', () => {
  const up = (h: number): Walker => walker(['step', [-10, -1, 0], [10, h, 10]]);
  assert.equal(up(0.6).way(from, to), undefined);
  const way = up(0.3).way(from, to)!; assert.ok(Math.abs(way.at(-1)![1] - 0.3) < 1e-6);
});

test('who stands too near a wall steps aside, and who cannot is told so', () => {
  const p = walker(['wall', [-3, 0, 0], [3, 2.5, 0.4]]).beside([0, 0, -0.1])!;
  assert.ok(p[2] <= -0.2 && p[2] > -0.35, `${p[2]}`);
  assert.equal(walker(['block', [-3, 0, -3], [3, 2.5, 3]], ['roof', [-3, 0.3, -3], [3, 1, 3]]).beside([2.9, 0, 0], 0.05), undefined);
});
