// Do all tools in this folder fit together? `node --check` reads the spelling only, and Node runs a file with a name
// that doesn't exist until it gets there: once that was in the last minute of a visit.
//   node --test tools/pages/types.test.ts
// It takes the compiler that `packages/sdk` has installed (`pnpm install`). In a clone without it, SDK says where one is.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const here = import.meta.dirname, from = join(process.env.SDK ?? join(here, '../../packages/sdk'), 'node_modules'), tsc = join(from, 'typescript/bin/tsc');
const HOW = ['--noEmit', '--strict', '--skipLibCheck', '--allowImportingTsExtensions', '--erasableSyntaxOnly', '--target', 'esnext', '--module', 'nodenext', '--lib', 'esnext,dom,dom.iterable', '--types', 'node', '--typeRoots', join(from, '@types')];
const wrongIn = (files: string[]) => new Promise<string>((done) => {
  execFile(process.execPath, [tsc, ...HOW, ...files], { cwd: here, maxBuffer: 1 << 26 }, (e, out, err) => done(out + err || (e ? String(e) : '')));
});

test('every name and every type in the page\'s tools is right', async () => {
  assert.ok(existsSync(tsc), `no compiler at ${tsc}: run pnpm install, or set SDK to a packages/sdk that has one`);
  assert.equal(await wrongIn(readdirSync(here).filter((f) => f.endsWith('.ts')).map((f) => join(here, f))), '');
});
test('and a name that doesn\'t exist is found', async () => {
  const work = mkdtempSync(join(tmpdir(), 'types-')), file = join(work, 'wrong.ts');
  writeFileSync(file, 'export const limits = (all: number[]): boolean => all.length > most;\n');
  try { assert.match(await wrongIn([file]), /TS2304: Cannot find name 'most'/); } finally { rmSync(work, { recursive: true, force: true }); }
});
