import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clouds } from '../src/clouds.ts';

const some = (more: object = {}) => clouds({ sun: { azimuth: 128, elevation: 42 }, lit: [1.7, 1.6, 1.4], shade: [0.4, 0.5, 0.7], air: () => [0.5, 0.7, 0.95], wide: 256, high: 48, ...more });
const data = (c: ReturnType<typeof some>) => (c.paint().image as { data: Uint8Array }).data;

test('the same words give the same clouds, other words others, and no cover none', () => {
  const a = data(some());
  assert.deepEqual(data(some()), a);
  assert.notDeepEqual(data(some({ seed: 'others' })), a);
  const heaps = (d: Uint8Array): number => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! > 230) n++; return n; };
  assert.ok(heaps(a) > 256 * 48 * 0.05, 'clouds stand there');
  assert.equal(heaps(data(some({ cover: 0 }))), 0, 'thin ice cloud alone is never as thick as a heap');
});

test('tops are brighter than bellies, and nothing hangs under the horizon', () => {
  assert.equal(some().paint().flipY, false, 'v = 0 is the horizon, in the shader too');
  const c = some(), d = data(c), sum = [0, 0], n = [0, 0];
  for (let i = 0; i < 256; i++) {
    const column = Array.from({ length: 48 }, (_, j) => (j * 256 + i) * 4).filter((q) => d[q + 3]! > 250); if (column.length < 6) continue;
    for (const [k, q] of [[0, column[0]!], [1, column.at(-1)!]] as const) { sum[k]! += d[q]!; n[k]!++; }
  }
  assert.ok(n[0]! > 10 && sum[1]! / n[1]! > sum[0]! / n[0]! + 10, `belly ${sum[0]! / n[0]!}, top ${sum[1]! / n[1]!}`);
  assert.deepEqual(c.over([1, -0.2, 0], [0.1, 0.2, 0.3]), [0.1, 0.2, 0.3]);
});

test('a sky shader gets helpers of its own name', () => {
  const code = some().code('dusk');
  assert.match(code, /fn dusk_clouds\(p: PixelIn, m: MaterialRow, under: vec3f\) -> vec3f/);
  assert.ok(!/NaN|undefined|Infinity/.test(code));
});
