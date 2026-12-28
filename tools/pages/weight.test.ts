import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { handedOn, ledger, lots } from './weight.ts';

test('the graphics process is told apart by the size of its pieces', () => {
  const row = (pages: number, dirty: number, kind: string) => `  1a2b000 -  3c4d000 [SM]   ${pages}  ${dirty}  0  0  ${kind}\n`;
  const text = `phys_footprint: 700000000 B\n${row(32, 32, 'Owned physical footprint (unmapped)')}${row(32, 32, 'Owned physical footprint (unmapped) (graphics)')}${row(512, 512, 'Owned physical footprint (unmapped) (graphics)')}${row(1885, 1885, "IOSurface SID: 0x87  3456x2234 (BGRA)  'Chrome'")}`;
  const { card, corners, pictures } = lots(text), near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} and not ${b}`);
  near(corners, 0.524); near(card, 0.524 + 8.389); near(pictures, 30.884);
  assert.equal(ledger(text), 700);
});
test('the kernel tells a process of this Mac in the shape that is read here', { skip: process.platform !== 'darwin' }, () => {
  const text = execFileSync('footprint', ['-v', '-f', 'bytes', '-p', String(process.pid)], { encoding: 'utf8', maxBuffer: 1 << 28 }), all = lots(text);
  assert.ok(ledger(text) > 10);
  const sum = all.card + all.corners + all.pictures;
  assert.ok(Math.abs(sum - ledger(text)) < ledger(text) * 0.1, `${sum} MB in pieces, ${ledger(text)} in all`);
});
test('the bytes of a corner come from the engine\'s own shader', () => {
  const code = readFileSync(join(import.meta.dirname, '../../crates/gpu/src/wgsl/entry.wgsl'), 'utf8');
  assert.equal(handedOn(code), 112);
  assert.equal(handedOn(code.replace('alias Half4 = vec4f;', 'alias Half4 = vec4<f16>;')), 80);
  assert.equal(handedOn('struct A { @builtin(position) p: vec4f, @location(0) a: vec4<f16>, @location(1) b: u32 }\n@vertex fn vs(@builtin(vertex_index) index: u32) -> A {'), 28);
  assert.equal(handedOn('@vertex fn vs(@builtin(vertex_index) i: u32) -> Sky {'), 0);
});
