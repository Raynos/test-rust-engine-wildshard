import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chrome } from '../src/check/chrome.ts';
import { checkGroups, compareWithGpu } from '../src/check/index.ts';
import { samples } from './samples.ts';

test('Chrome compiles and draws every group, and agrees with the CPU', { timeout: 60000 }, async () => {
  const all = Object.values(samples).map((make) => make()), chrome = await Chrome.start();
  try {
    assert.ok(all.length >= 12);
    const c = await checkGroups(all, chrome); assert.ok(c.ok, JSON.stringify(c.groups.map((g) => g.naga ?? g.chrome)));
    for (const a of await compareWithGpu(all, chrome, 256)) { assert.equal(a.error, undefined, a.name); assert.ok(a.close >= 0.99, `${a.name}: ${a.close} ${JSON.stringify(a.worst)}`); }
  } finally { await chrome.stop(); }
});
