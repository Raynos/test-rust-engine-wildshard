import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pipelines } from './pipelines.ts';

test('steps, surfaces, shades and corners alone are all found in a text, with their colours and constants', () => {
  const all = pipelines('wood', `// LEAST = 1.5
// MOST = 9
// @compute fn nobody() {}
override LEAST: f32; override MOST: f32;
struct Out { @location(1) far: vec2f, @location(0) light: vec4f }
struct Kept { @location(0) @interpolate(flat) who: vec4u, @builtin(frag_depth) z: f32 }
@compute @workgroup_size(8, 8) fn pyramid(@builtin(global_invocation_id) id: vec3u) {}
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { return near(i); }
@fragment fn fs(v: V, @builtin(front_facing) front: bool) -> Out { return light(v); }
@fragment fn kept(v: V) -> Kept { return keep(v); }
@vertex fn vs_sun(@builtin(vertex_index) i: u32) -> V { return sun(i); }
@fragment fn fs_sun(v: V) { if hole(v) { discard; } }
@fragment fn one(@builtin(position) p: vec4f) -> @location(0) u32 { return 1u; }
@vertex fn vs_plain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(0.0); }`);
  assert.deepEqual(all.map((p) => [p.name, p.kernel ?? p.vertex, p.fragment, p.colours.join(), p.depth]), [
    ['wood pyramid', 'pyramid', undefined, '', false],
    ['wood fs', 'vs', 'fs', 'rgba16float,rg32float', false],
    ['wood kept', 'vs', 'kept', 'rgba32uint', true],
    ['wood fs_sun', 'vs_sun', 'fs_sun', '', true],
    ['wood one', 'vs_sun', 'one', 'r32uint', false],
    ['wood vs_plain', 'vs_plain', undefined, '', true],
  ]);
  assert.deepEqual(all[0]!.given, { LEAST: 1.5, MOST: 9 });
  assert.ok(!all[0]!.code.includes('LEAST = 1.5'));
});
