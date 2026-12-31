import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import ways from '../assets/ways.json' with { type: 'json' };
import { MIDDLE } from '../shaders/common.ts';
import { clearOf, type Line } from '../src/bodies.ts';
import { railBody, sideRails } from '../src/side-rails.ts';
import { boxed } from '../src/solids.ts';

const holds = (b: ReturnType<typeof railBody>, p: number[]): boolean => { // a ray along +x, how often it meets the body's skin from there
  const g = boxed([b]), at = g.getAttribute('position').array, ix = g.index!.array; let n = 0;
  for (let i = 0; i < ix.length; i += 3) { const [a, c, d] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => at[ix[i + k]! * 3 + q]!)) as [number[], number[], number[]], side = (u: number[], v: number[]): number => (v[1]! - u[1]!) * (p[2]! - u[2]!) - (v[2]! - u[2]!) * (p[1]! - u[1]!), s = [side(a, c), side(c, d), side(d, a)]; if (!s.every((v) => v > 0) && !s.every((v) => v < 0)) continue; const w = s[0]! + s[1]! + s[2]!, x = (a[0]! * s[1]! + c[0]! * s[2]! + d[0]! * s[0]!) / w; if (x > p[0]!) n++; }
  return n % 2 === 1;
};
test('a railing holds from its foot to its top, level or down a slope', () => {
  for (const [p, q] of [[[0, 0, 0], [3, 0, 1]], [[1, 5, 2], [-2, 3.5, 4]]] as const) { const b = railBody(p, q); for (const t of [.1, .5, .9]) { const at = (h: number): number[] => [0, 1, 2].map((i) => p[i]! + (q[i]! - p[i]!) * t + (i === 1 ? h : i === 2 ? .003 : 0)); assert.ok(holds(b, at(.1)) && holds(b, at(1.05))); assert.ok(!holds(b, at(1.6)) && !holds(b, at(-.2))); } }
});
test('the rail at the foot of the stair to Sparrow Town is there, and none stands on a main way', () => {
  const all = sideRails(), main = Object.values(ways as unknown as Record<string, [number, number, number][]>).map((w) => w.map(([x, y, z]) => [x, y + MIDDLE, z] as const)) as Line[], clear = clearOf(main, .3); assert.equal(all.length, 157);
  assert.ok(all.some((b) => Math.hypot(b.x - 191.565, b.y - 104.55, b.z - 183.91) < .1)); assert.deepEqual(all.filter((b) => !clear(b)).map((b) => [b.x, b.y - MIDDLE, b.z].map((v) => v.toFixed(1)).join()), []);
});
