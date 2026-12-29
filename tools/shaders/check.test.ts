// node --test tools/shaders/check.test.ts      needs neither Chrome nor naga, and takes less than a second
//
// The check puts zones' shaders together as the engine does, from the engine's own text. If the engine's text gets a new marker and
// packages/shader/src/check/engine.ts isn't told, the check of every zone stops: that must be seen with the change, not at a cook.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { groupWgsl } from '../../packages/shader/src/check/engine.ts';

const read = (name: string): string => readFileSync(new URL(`../../crates/gpu/src/${name}`, import.meta.url), 'utf8'), LOOKS = ['opaque', 'mask', 'blend', 'add'] as const;
const entry = read('wgsl/entry.wgsl'), suns = read('wgsl/sun_holes.wgsl'), rust = read('wgsl.rs'), group = rust.slice(rust.indexOf('pub fn group('), rust.indexOf('fn hole('));
const own = [{ module: { name: 'own', maxOffset: 1, wgsl: 'fn move_own() {}\nfn surface_own() { ws_screen(); }' }, info: { state: { alpha: 'opaque' } } }] as unknown as Parameters<typeof groupWgsl>[0];

test('the check fills every marker in entry.wgsl, with and without a shader of the zone, for every way to be seen through', () => {
  assert.ok((entry.match(/\/\/@\w+/g) ?? []).length >= 5, 'entry.wgsl has hardly any markers: was it read?');
  for (const alpha of LOOKS) for (const list of [[], own]) assert.doesNotMatch(groupWgsl(list, alpha), /\/\/@\w/, alpha);
});
test('it knows the same markers as `group` in wgsl.rs', () => {
  const sorted = (found: Iterable<string>): string[] => [...new Set(found)].sort();
  assert.deepEqual(sorted((entry + suns).match(/\/\/@\w+/g) ?? []), sorted([...group.matchAll(/\.replace\(\s*"(\/\/@\w+)/g)].map((m) => m[1]!)));
});
test('what the engine puts before a shader only when it is asked for, the check puts there too', () => {
  const asked = [...rust.slice(rust.indexOf('fn join(')).matchAll(/\("(ws_\w+)", ([A-Z_]+)\)/g)].map((m) => m[1]!);
  assert.ok(asked.length >= 3, 'the list in `join` was not found');
  for (const name of asked) {
    const asks = [{ module: { name: 'own', maxOffset: 0, wgsl: `fn surface_own() { ${name}(); }` }, info: { state: { alpha: 'opaque' } } }] as unknown as typeof own;
    assert.match(groupWgsl(asks), new RegExp(`fn ${name}\\(`), name); assert.doesNotMatch(groupWgsl(own), new RegExp(`fn ${name}\\(`), name);
  }
});
test('leaves are cut out of the shadow picture by the same words as in the engine', () => {
  const code = groupWgsl(own, 'mask'), from = code.indexOf('fn fs_sun('), sun = code.slice(from), hole = rust.slice(rust.indexOf('fn hole('), rust.indexOf('pub fn sky('));
  assert.ok(from > 0 && !groupWgsl(own, 'opaque').includes('fn fs_sun('), 'only what has holes');
  assert.match(sun, /case 0u: \{ there = surface_own\(p, m, z\)\.alpha; \}/);
  for (const line of ['  var there = 1.0;', '    switch (v.ids.z & 7u) {', '  if (there < f32((v.ids.z >> 16u) & 255u) / 255.0) { discard; return']) assert.ok(sun.includes(line) && hole.includes(line.replaceAll('{ discard', '{ discard')), line);
});
test('the mist is the engine\'s, line by line', () => {
  for (const [line, alpha] of [
    ['let sky = ws_sky_behind(v.clip.xy);', 'opaque'], ['light = mix(sky.rgb, mix(ws_fog_color(p.view, z) * z.sun_col.w, light, clear), clear);', 'mask'],
    ['if (ws_grain(v.clip.xy) >= clear) { alpha = sky.a; }', 'opaque'], ['alpha *= clear;', 'blend'],
    ['alpha = ws_look_here(v.clip.xy, z);', 'opaque'], ['alpha = ws_look_here(v.clip.xy, z);', 'mask'], ['ws_adds = true;', 'add'],
  ] as const) {
    assert.ok(group.includes(line), `wgsl.rs no longer says '${line}': change packages/shader/src/check/engine.ts with it`);
    assert.ok(groupWgsl([], alpha).includes(line), `engine.ts doesn't say '${line}'`);
  }
});
test('a shader that keeps its picture far away wears it as it goes, by the words of the engine, and no other does', () => {
  const far = [{ module: { name: 'own', maxOffset: 0, wgsl: 'fn far_own() {}\nfn surface_own() {}' }, info: { state: { alpha: 'opaque' } } }] as unknown as typeof own, words = rust.slice(rust.indexOf('fn assemble('));
  const code = groupWgsl(far), worn = code.slice(code.indexOf('  if (keep < 1.0) {'), code.indexOf('    let baked = '));
  assert.match(worn, /case 0u: \{ ws_wear\(far_own\(p, ws_materials\[v\.ids\.y\], z\), 1\.0, p, z\); \}/); assert.ok(!groupWgsl(own).includes('ws_wear(far_'));
  for (const line of worn.split('\n').slice(1).map((l) => l.trim()).filter((l) => l.length > 1 && !l.startsWith('case'))) assert.ok(words.replaceAll('{{', '{').replaceAll('}}', '}').includes(line), `wgsl.rs doesn't say '${line}'`);
});
