// The size of a cell of the world, `GROUND_CELL` in crates/format. All Rust takes it from there. Scripts can't, so this looks at each that has it.
//   node --test tools/pages/cell.test.ts
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const TOP = join(import.meta.dirname, '../..'), read = (path: string): string => readFileSync(join(TOP, path), 'utf8');

test('a cell is as wide everywhere', () => {
  const metres = /GROUND_CELL: f32 = ([\d.]+)/.exec(read('crates/format/src/types.rs'))![1];
  const scripts = ['packages/sdk/src/from-above.ts', ...readdirSync(join(TOP, 'web')).filter((n) => n.endsWith('.js')).map((n) => `web/${n}`)];
  const said = scripts.flatMap((path) => [...read(path).matchAll(/\b(CELL|PITCH) = ([\d.]+)/g)].map((m) => [path, m[2]]));
  assert.ok(said.length >= 4, 'the page and the kit have it');
  for (const [path, is] of said) assert.equal(is, metres, path);
  // In Rust it stands once more, in a crate that knows nothing of the others: crates/client compares the two as it is built.
  assert.match(read('crates/client/src/lib.rs'), /assert!\(net::PITCH == format::GROUND_CELL\)/);
});
