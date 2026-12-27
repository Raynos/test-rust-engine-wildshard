// `fresh=N` stands for somebody's very first visit, so with it every shader has to come out as one that no card has seen. On
// 2026-12-27 four didn't, and an iPhone 13 had them from the visit before: the measured time was too short.
//   node --test tools/pages/unseen.test.ts
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const gpu = join(import.meta.dirname, '../../crates/gpu/src'), script = readFileSync(join(gpu, 'fresh.js'), 'utf8');
/** What `fresh=7` makes of a text: the part of fresh.js that changes it, by itself. */
const from = script.indexOf('const half ='), to = script.indexOf('device.createShaderModule = function');
const ask = new Function('number', 'device', `${script.slice(from, to)}; return ask;`)(7, {}) as (code: string) => string;

/** These draw the land and what stands on it. They say 0.5 themselves, and a question would cost them their early depth. */
const STAY = /front_facing/;
/** What stands before a file in the engine's text, where its entries take something from there: `bodies::code`. */
const BEFORE: Record<string, string> = { 'bodies_shade.wgsl': 'hero_crowd.wgsl' };

test('every entry asks for something new, or says 0.5', () => {
  const without: string[] = [];
  let entries = 0;
  for (const file of readdirSync(join(gpu, 'wgsl')).filter((f) => f.endsWith('.wgsl'))) {
    const code = [BEFORE[file], file].map((f) => (f ? readFileSync(join(gpu, 'wgsl', f), 'utf8') : '')).join(''), now = ask(code);
    for (const m of now.matchAll(/@(compute|fragment)\b[^{]*?\bfn\s+(\w+)\s*\(([^{]*)\{(.{0,60})/gs)) {
      entries++;
      if (!/^if \([\w.]+\.x == (4294900007u|-7\.0)\) \{ (return|discard); \}/.test(m[4]!) && !STAY.test(m[3]!)) without.push(`${file} ${m[2]}`);
    }
  }
  assert.ok(entries > 30, `${entries} entries`);
  assert.deepEqual(without, ['hero.wgsl fs_nothing'], 'these come out as before');
});

test('those that the phone knew', () => {
  const of = (file: string) => ask(readFileSync(join(gpu, 'wgsl', `${file}.wgsl`), 'utf8'));
  for (const file of ['crowd', 'share', 'sums']) assert.match(of(file), /, @builtin\(workgroup_id\) ws_fresh: vec3u\) \{if \(ws_fresh\.x == 4294900007u\) \{ return; \}/, file);
  assert.match(of('sky'), /fn fs\(v: SkyVarying\) -> @location\(0\) vec4f \{if \(v\.clip\.x == -7\.0\) \{ discard; \}/);
  assert.ok(!/discard/.test(of('entry').slice(of('entry').indexOf('@fragment'))), 'the land keeps its early depth');
  assert.match(of('heave'), /fn heave\(@builtin\(workgroup_id\) ws_fresh: vec3u\)/);
});
