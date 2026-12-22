import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodePack } from '@engine2/sdk/pack';
import { faultsOf, runZone } from '@engine2/sdk/run';
import { Compare, samplesOf, savedTogether, type Zone } from '../check.ts';
import { generate } from '../src/build.ts';
import { carve, Noise, Rng, type Geo } from '../src/core.ts';
import { FEATURES, LANDS, missingPairs, planOf } from '../src/plan.ts';
import { shapeOf } from '../src/shaders.ts';

const block = (from: number) => Array.from({ length: 81 }, (_, i) => planOf(from + i));
async function made(seed: number, force = {}): Promise<Zone & { shape: { bounds: number[] }; hashes: string[]; faults: string[] }> {
  const built = await runZone(generate(seed, { tier: 'light', ...force }).zone), content = Buffer.concat(encodePack(built.pack, built.data)), { pack } = built;
  return { name: `zone ${seed}`, content, samples: samplesOf(content), shaders: pack.shaders.map((s) => ({ name: s.name, shape: shapeOf(s.name, s.wgsl) })), pictures: pack.textures.map((t) => ({ name: t.name, hash: `${seed} ${t.rgba.at}` })), shape: { bounds: [...pack.zone.bounds] }, hashes: pack.shaders.map((s) => s.wgsl), faults: faultsOf(built) };
}
const faults = (...zones: Zone[]): string[] => { const c = new Compare(); zones.forEach((z) => c.add(z)); return c.faults; };

test('any 81 seeds in a row have every pair of features, and the sizes of the plan', () => {
  for (const from of [1, 82, 6481]) {
    const plans = block(from), count = (t: string) => plans.filter((p) => p.tier === t).length;
    assert.deepEqual(missingPairs(plans), []); assert.deepEqual([count('light'), count('middling'), count('heavy')], [57, 20, 4]);
    for (const l of LANDS) assert.equal(plans.filter((p) => p.land === l).length, 9);
  }
  assert.equal(new Set(block(1).slice(0, 9).map((p) => p.land)).size, 9, 'the first nine are nine different lands');
  assert.ok(missingPairs(block(1).slice(0, 40)).length > 0, 'and the check notices when half are gone'); assert.equal(Object.keys(FEATURES).length, 9);
});

test('a seed always gives the same zone; two seeds share nothing, even with the same plan', async () => {
  const same = { land: 'plain', water: 1, movers: 1, spaces: 1, overhang: 1, edges: 1, grass: 1, pictures: 1, shaders: 1, light: 0 } as const;
  const a = await made(1, same), again = await made(1, same), b = await made(2, same);
  assert.deepEqual(a.faults, []); assert.deepEqual(b.faults, []);
  assert.ok(Buffer.from(a.content).equals(again.content), 'the same seed'); assert.deepEqual(faults(a, b), []); assert.ok(savedTogether(a.content, b.content) < 0.01);
  // The same zone under another name must be caught in every way.
  const copy = { ...again, name: 'a copy' }, all = faults(a, copy).join('\n'); assert.match(all, /shader/); assert.match(all, /picture/); assert.match(all, /% of a copy's content/); assert.ok(savedTogether(a.content, copy.content) > 0.4);
  // One shared picture, one shared shader, and a few shared pages out of thousands.
  assert.equal(faults(a, { ...b, pictures: [...b.pictures, a.pictures[0]] }).length, 1); assert.equal(faults(a, { ...b, shaders: [...b.shaders, a.shaders[0]] }).length, 1);
  const pages = Buffer.concat([b.content, a.content.subarray(2_000_000, 2_000_000 + 16384 * 20)]); assert.match(faults(a, { ...b, samples: samplesOf(pages) }).join(), /content/);
  for (const z of [a, b]) for (const i of [0, 2]) { assert.ok(z.shape.bounds[i] > -281 && z.shape.bounds[i + 3] < 281, 'nothing reaches the neighbour\'s half of the road'); }
  assert.ok([a, b].every((z) => Math.max(...z.shape.bounds.map(Math.abs)) > 262), 'but something stands past the edge');
});

test('a shader with other colours and numbers is still the same shader', () => {
  const one = 'fn surface_a(c: ptr) { let a_t1 = noise(p * 3.5); c.color = vec3f(0.1, 0.2, a_t1); }', two = 'fn surface_bb(c: ptr) { let bb_t7 = noise(p * 0.25); c.color = vec3f(0.9, 1, bb_t7); }', three = 'fn surface_a(c: ptr) { let a_t1 = noise(p + 3.5); c.color = vec3f(0.1, 0.2, a_t1); }';
  assert.equal(shapeOf('a', one), shapeOf('bb', two)); assert.notEqual(shapeOf('a', one), shapeOf('a', three));
});

test('carved rock is closed: every edge has two faces', () => {
  const n = new Noise(new Rng(5, 'rock')), g: Geo = carve(new Rng(5, 'carve'), (x, y, z) => 14 - Math.sqrt(x * x + y * y * 1.4 + z * z) + 5 * n.at3(x * 0.13, y * 0.13, z * 0.13), [-24, -24, -24, 24, 24, 24], 1.3, () => [1, 1, 1]);
  const index = g.geometry().getIndex()!.array, edges = new Map<string, number>(); for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const a = index[t + k], b = index[t + ((k + 1) % 3)], key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
  assert.ok(g.tris > 1000); assert.deepEqual([...edges.values()].filter((v) => v % 2), []);
});
