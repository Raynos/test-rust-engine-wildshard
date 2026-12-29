// Firefox and the Mac app refuse a shader that names something by a word WGSL keeps for later. The cook says so after the whole pack is made: here it says so at once.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

const KEPT = new Set(('active as asm async attribute auto await become cast catch class coherent common compile concept constexpr crate debugger delete demote do enum explicit export extends extern external filter final finally friend from get goto highp impl implements import inline interface layout lowp macro match mediump meta mod module move mut mutable namespace new nil noexcept null of operator package packoffset pass patch precise precision priv protected pub public readonly ref register require resource restrict self set shared sizeof smooth static std super target template this throw trait try type typedef typename union unless unorm unsafe unsized use using varying virtual volatile where with yield').split(' '));

test('no shader of the city names a thing by a reserved word', async () => {
  const at = new URL('../shaders/', import.meta.url), bad: string[] = []; let seen = 0;
  for (const file of readdirSync(at)) for (const it of Object.values(await import(new URL(file, at).href) as Record<string, unknown>)) {
    const module = (it as { module?: { name: string; wgsl: string } } | null)?.module; if (typeof module?.wgsl !== 'string') continue;
    seen++; for (const [, name] of module.wgsl.matchAll(/\b(?:let|var|const|fn)\s+([A-Za-z_]\w*)/g)) if (KEPT.has(name!)) bad.push(`${module.name}: ${name}`);
  }
  assert.ok(seen > 20, `${seen} shaders found`); assert.deepEqual(bad, []);
});
