// What stands in for a district from afar comes in before the district leaves, and is whole where the picture for afar begins. Run with: pnpm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEAVES } from '../src/convert.ts';
import { block } from '../shaders/city.ts';

/** m: from here on, at the latest, a shape may wear the picture for afar, which has no holes (`whole` in packages/sdk/src/shader.ts) */
const PICTURE = 160;
const words = readFileSync(new URL('../shaders/common.ts', import.meta.url), 'utf8'), comes = /fn @comes[\s\S]*?smoothstep\((\d+\.\d+), (\d+\.\d+), p\.dist\)/.exec(words);

test('stand-ins are whole before the picture for afar begins, for that has no holes', () => {
  assert.ok(comes, 'shaders/common.ts has no `comes` with its two distances any more'); const [from, by] = [Number(comes[1]), Number(comes[2])];
  assert.ok(from < by && by <= PICTURE - 10, `they come from ${from} to ${by} m, and the picture begins at ${PICTURE} m`);
});

test('no district begins to leave before its stand-ins are whole', () => {
  const by = Number(comes![2]); for (const [what, [thin, gone]] of Object.entries(LEAVES)) assert.ok(thin >= by && gone > thin, `${what}: leaves from ${thin} to ${gone} m, the stand-ins are whole at ${by} m`);
});

// `surface` says so too, but only when the whole city is packed.
test("the walls' far picture finds the painted sky among the first six pictures of its shader", () => {
  for (const name of ['line', 'down', 'clouds']) assert.ok(block.textures.slice(0, 6).includes(name), `${name}: ${block.textures.join(', ')}`);
});
