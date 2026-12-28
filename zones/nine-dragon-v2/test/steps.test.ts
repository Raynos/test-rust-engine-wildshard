// A shader over the kit's 1,200 steps stops the pack only after five minutes: here it says so at once.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

test('no shader of the city takes more than 1,200 steps', async () => {
  const at = new URL('../shaders/', import.meta.url), over: string[] = []; let seen = 0;
  for (const file of readdirSync(at)) for (const it of Object.values(await import(new URL(file, at).href) as Record<string, unknown>)) {
    const module = (it as { module?: { name: string; nodes: number } } | null)?.module; if (typeof module?.nodes !== 'number') continue;
    seen++; if (module.nodes > 1200) over.push(`${module.name} ${module.nodes}`);
  }
  assert.ok(seen > 20, `${seen} shaders found`); assert.deepEqual(over, []);
});
