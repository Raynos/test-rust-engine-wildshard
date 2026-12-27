// The packed SDK builds a zone where there is nothing of this repository. It installs from the network, so only on request:
//
//   SDK_PACK=1 node --test tools/sdk/pack.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('a stranger makes and builds a zone in a folder of their own', { skip: !process.env.SDK_PACK && 'SDK_PACK=1 runs it' }, () => {
  const at = mkdtempSync(join(tmpdir(), 'stranger-')), run = (tool: string, ...args: string[]): string => execFileSync(tool, args, { cwd: at, encoding: 'utf8', env: { ...process.env, WSHARD_SHADERS: 'off' } });
  try {
    run('git', 'init', '-q', '.'); // packs go into the repository's out/
    const file = run(process.execPath, join(import.meta.dirname, 'pack.ts'), at).trim();
    writeFileSync(join(at, 'package.json'), '{ "private": true, "type": "module" }');
    run('npm', 'install', '--silent', '--no-audit', '--no-fund', file, 'three@0.187.0');
    run('npx', 'wshard', 'new', 'mill');
    const zone = join(at, 'mill/zone.ts');
    writeFileSync(zone, readFileSync(zone, 'utf8').replace('(zone) => {', "(zone) => {\n  zone.hero('miller'); zone.look({ shade: 'sky' });"));
    run('npx', 'wshard', 'build', 'mill', '--no-cook');
    assert.equal(readFileSync(join(at, 'out/mill.traits'), 'utf8'), 'traits 1\ncalled mill\nhero miller Miller\nshade 2\n');
  } finally { rmSync(at, { recursive: true, force: true }); }
});
