import assert from 'node:assert/strict';
import { test } from 'node:test';
import { airDistance, attribute, eyeDistance, eyePosition, evaluator, pixelPosition, float, groupShaders, INPUT_LANES, INPUTS, loop, param, positionWorld, shader, texture, time, uv, vec3, wgslFn, type Shader } from '../src/index.ts';
import { groupWgsl } from '../src/check/engine.ts';
import { naga } from '../src/check/naga.ts';
import { HELPERS_WGSL } from '../src/prelude.ts';
import { samples } from './samples.ts';

const all = Object.values(samples).map((make) => make());
const run = (s: Shader, set: Record<string, number[]> = {}): number[] => {
  const input = new Float32Array(INPUT_LANES), params = new Float32Array(32), out = new Float32Array(13);
  for (const [k, v] of Object.entries(set)) input.set(v, INPUTS[k as keyof typeof INPUTS][0]);
  for (const p of s.params) params.set(p.value, p.at);
  evaluator(s.info.surface)({ input, params, zone: new Float32Array(32), live: new Float32Array(4), tex: () => [0, 0, 0, 1] } as any, out); return [...out];
};

test('a mistake names the author\'s own line', () => {
  assert.throws(() => (vec3(1, 2, 3) as any).add(uv()), /graph\.test\.ts:\d+:\d+/);
  assert.throws(() => (float(1) as any).mix('nonsense', 2), /graph\.test\.ts:\d+/);
  assert.throws(() => shader('bad', { color: uv() as any }), /graph\.test\.ts:\d+/);
});
test('the same graph gives the same bytes, and the name is not part of the hash', () => {
  const make = (n: string) => shader(n, { color: vec3(positionWorld.x.sin(), positionWorld.x.sin(), 0.5) });
  assert.equal(make('a').module.wgsl, make('a').module.wgsl);
  assert.equal(make('a').module.hash, make('b').module.hash);
  assert.notEqual(make('a').module.hash, shader('a', { color: vec3(positionWorld.x.cos()) }).module.hash);
});
test('equal steps are shared, constants are worked out, unused steps vanish', () => {
  const twice = shader('a', { color: vec3(positionWorld.x.sin().add(positionWorld.x.sin())) });
  assert.equal(twice.module.wgsl.match(/sin\(/g)?.length, 1);
  const folded = shader('a', { color: vec3(float(2).mul(3).sin()) });
  assert.equal(folded.module.nodes, 0);
  time.sin(); assert.doesNotMatch(folded.module.wgsl, /time/);
});
test('raw WGSL may not reach outside itself', () => {
  for (const [code, why] of [
    ['fn a(x: f32) -> f32 { return textureSample(t, s, vec2f(x)).x; }', /textureSample|not defined/],
    ['fn a(x: f32) -> f32 { discard; return x; }', /./], ['fn a(x: f32) -> f32 { return dpdx(x); }', /dpdx/],
    ['@group(0) @binding(0) var<storage> b: array<f32>;\nfn a(x: f32) -> f32 { return b[0]; }', /./],
    ['fn a(x: f32) -> f32 { return a(x); }', /./], ['fn a(x: f32) -> f32 { var s = 0.0; for (var i = 0; i < 40; i++) { s += x; } return s; }', /40|16/],
    ['fn a(p: ptr<function, f32>) -> f32 { return 1.0; }', /./], ['fn a(x: f32) -> f32 { return x + vec2f(1.0); }', /./],
  ] as const) assert.throws(() => wgslFn(code), why, code);
  assert.equal(naga(groupWgsl([shader('ok', { color: vec3(wgslFn('fn a(x: f32) -> f32 { return x * 2.0; }')(time) as any) })])), undefined);
});
test('limits are kept, and say what is over', () => {
  assert.throws(() => shader('a', { color: vec3(attribute('p', 'vec4').x.add(attribute('q', 'float'))) }), /5 extra numbers/);
  const many = Array.from({ length: 9 }, (_, i) => texture(`t${i}`).xyz).reduce((a, b) => a.add(b) as any);
  assert.throws(() => shader('a', { color: many as any }), /9 textures.*8 allowed/);
  assert.equal(shader('a', { color: many as any, ground: true }).info.over.length, 0);
  assert.throws(() => loop(17, float(0), (s) => s.add(1)), /16/);
});
test('movement is proved small or held', () => {
  const sure = shader('a', { color: '#fff', move: vec3(0, time.sin().mul(0.25), 0) }); assert.equal(sure.info.offset, 'proved'); assert.ok(Math.abs(sure.module.maxOffset - 0.25) < 0.002);
  const held = shader('a', { color: '#fff', move: vec3(0, param('h', 1), 0) }); assert.equal(held.info.offset, 'clamped'); assert.equal(held.module.maxOffset, 2);
  assert.equal(shader('a', { color: '#fff', move: vec3(0, param('h', 1, { min: 0, max: 1 }), 0) }).info.offset, 'proved');
});
test('groups keep one fixed state and stay inside the limits', () => {
  const g = groupShaders(all);
  assert.deepEqual(g.groups.flatMap((q) => q.members).sort((a, b) => a - b), all.map((_, i) => i));
  for (const q of g.groups) {
    const list = q.members.map((i) => all[i]);
    assert.ok(list.length <= 8 && q.nodes <= 1200 && q.bytes <= 65536);
    assert.equal(new Set(list.map((s) => `${s.look.alpha} ${s.look.side} ${s.look.screen}`)).size, 1);
    assert.equal(naga(groupWgsl(list)), undefined, q.key);
  }
});
test('the CPU version works', () => {
  const s = shader('a', { color: vec3(positionWorld.x.mul(2), positionWorld.y.max(1), loop(4, float(0), (v, i) => v.add(i.toFloat()))) });
  assert.deepEqual(run(s, { pos: [3, 0, 0] }).slice(0, 3), [6, 1, 6]);
});
test('the engine\'s helper names stay put', () => {
  for (const n of ['ws_noise2', 'ws_noise3', 'ws_hash2', 'ws_hash3', 'ws_fbm2', 'ws_sky']) assert.match(HELPERS_WGSL, new RegExp(`fn ${n}\\(`));
});
test('a shader\'s own mist can go by the air of its own zone', () => {
  const s = shader('a', { fog: false, light: vec3(airDistance.mul(-0.01).exp().oneMinus(), airDistance.max(0), eyePosition.x) });
  assert.match(s.module.wgsl, /p\.air/); assert.match(s.module.wgsl, /p\.dist/, 'the eye itself still stands at the whole distance');
  assert.deepEqual(run(s, { dist: [100], air: [40], view: [1, 0, 0] }).slice(1, 3), [40, 100]);
  assert.equal(run(shader('b', { light: vec3(airDistance.sub(eyeDistance), 0, 0) }), { dist: [100], air: [40] })[0], -60);
  assert.throws(() => shader('a', { color: '#fff', move: vec3(airDistance, 0, 0) }), /movement/);
});
test('the pixel on screen can dither, but not move points; fog can be left to the shader', () => {
  const s = shader('a', { alpha: 'mask', fog: false, color: '#fff', opacity: pixelPosition.x.add(pixelPosition.y).mul(0.5).fract().step(0.5) });
  assert.deepEqual(s.look, { side: 'front', alpha: 'mask', cutoff: 0.5, fog: false }); assert.match(s.module.wgsl, /p\.px/);
  assert.throws(() => shader('a', { color: '#fff', move: vec3(pixelPosition.x, 0, 0) }), /px.*movement|movement/);
  assert.equal(shader('a', { color: vec3(pixelPosition.x.ddx(), pixelPosition.x.ddy(), 0) }).module.nodes, 0);
});
