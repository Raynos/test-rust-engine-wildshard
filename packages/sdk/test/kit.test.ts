// The SDK as somebody outside has it: which Node, which programs, how a zone begins in a repository of its own.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { findChrome } from '../../shader/src/check/index.ts';
import { program } from '../src/kit.ts';
import { tooOld } from '../src/node-version.ts';
import { createZone, packedSdk, typeFaults } from '../src/own-repo.ts';

/** A folder with these files, for as long as `look` runs. What it prints is given back. */
function within(files: Record<string, string>, look: (at: string) => void): string {
  const at = realpathSync(mkdtempSync(join(tmpdir(), 'kit-'))), was = process.cwd(), log = console.log, said: string[] = [];
  try {
    for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(at, name)), { recursive: true }); writeFileSync(join(at, name), text); }
    console.log = (...all: unknown[]) => { said.push(all.join(' ')); }; look(at);
  } finally { console.log = log; process.chdir(was); rmSync(at, { recursive: true, force: true }); }
  return said.join('\n');
}
/** With one name of the environment set, or taken away. */
function having(name: string, value: string | undefined, look: () => void): void {
  const was = process.env[name]; if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { look(); } finally { if (was === undefined) delete process.env[name]; else process.env[name] = was; }
}

test('a Node that makes other bytes is refused in one sentence that says why', () => {
  for (const old of ['18.20.0', '20.19.0', '22.21.1', '24.12.0', '24.17.9']) assert.match(tooOld(old)!, /^wshard needs Node 24\.18 or later, and this is [\d.]+: older versions build other bytes from the same zone\.\n  Fix: /, old);
  for (const good of ['24.18.0', '24.18.1', '25.0.0', '26.13.1']) assert.equal(tooOld(good), undefined, good);
});

test('a program is taken from the environment, then from cargo, then from the kit', () => having('WSHARD_COOK', undefined, () => {
  within({ 'kit/ready/linux-x64/cook': 'one', 'repo/target/release/cook': 'built', 'empty/x': '', 'said': 'mine' }, (at) => {
    const from = (root: string, system = 'linux-x64') => program('cook', join(at, root), join(at, 'kit'), system);
    assert.equal(from('repo').path, join(at, 'repo/target/release/cook'));
    chmodSync(join(at, 'kit/ready/linux-x64/cook'), 0o644);
    assert.equal(from('empty').path, join(at, 'kit/ready/linux-x64/cook'));
    if (process.platform !== 'win32') assert.ok(statSync(join(at, 'kit/ready/linux-x64/cook')).mode & 0o100, 'it can be run again');
    having('WSHARD_COOK', join(at, 'said'), () => assert.equal(from('repo').path, join(at, 'said')));
    having('WSHARD_COOK', join(at, 'gone'), () => assert.throws(() => from('repo'), /WSHARD_COOK says .*gone, and nothing is there/));
  });
}));

test('without a program for this system the kit says for which it has one', () => having('WSHARD_COOK', undefined, () => {
  within({ 'kit/ready/linux-x64/cook': '', 'kit/ready/win32-x64/cook.exe': '', 'bare/x': '' }, (at) => {
    assert.equal(program('cook', at, join(at, 'kit'), 'sunos-x64').why, 'this kit has none for sunos-x64, only for linux-x64, win32-x64');
    assert.equal(program('cook', at, join(at, 'kit'), 'win32-x64').path, join(at, 'kit/ready/win32-x64/cook.exe'));
    assert.match(program('above', at, join(at, 'bare'), 'linux-x64').why!, /-p format --example above/);
  });
}));

const list = (sdk: string): string => JSON.stringify({ dependencies: { '@engine2/sdk': sdk } });
test('a zone begins in a repository of its own, and asks for the SDK by its file', () => {
  const said = within({ '.git/x': '', 'package.json': list('file:sdk.tgz'), 'sdk.tgz': '' }, (at) => {
    process.chdir(at); assert.equal(createZone('mill'), 0);
    const own = JSON.parse(readFileSync(join(at, 'mill/package.json'), 'utf8'));
    assert.deepEqual(own.dependencies, { '@engine2/sdk': 'file:../sdk.tgz' }); assert.equal(own.devDependencies, undefined);
    assert.match(readFileSync(join(at, 'mill/zone.ts'), 'utf8'), /slug: 'mill'/); assert.match(readFileSync(join(at, 'mill/credits.txt'), 'utf8'), /^TO WRITE:/);
    assert.equal(readFileSync(join(at, '.gitignore'), 'utf8'), 'node_modules/\nout/\n');
    assert.throws(() => createZone('mill'), /is already there/); assert.throws(() => createZone('My Mill'), /can't name a zone/);
  });
  assert.match(said, /Next: npx wshard build mill/); assert.doesNotMatch(said, /pnpm/);
});

test('an SDK with a name and a version, or a file that is gone or lies elsewhere, is refused', () => {
  const refused = (sdk: string, why: RegExp): void => { within({ '.git/x': '', 'package.json': list(sdk) }, (at) => { process.chdir(at); assert.throws(() => createZone('mill'), why); assert.ok(!existsSync(join(at, 'mill'))); }); };
  refused('^0.1.0', /No package\.json here says where the SDK comes from/);
  refused('file:sdk.tgz', /gone from there/);
  within({ 'sdk.tgz': '', 'mine/.git/x': '', 'mine/package.json': list('file:../sdk.tgz') }, (at) => assert.throws(() => packedSdk(join(at, 'mine')), /outside of your repository/));
});

test('an option that does not exist is found by the types', () => {
  const tsconfig = JSON.stringify({ compilerOptions: { target: 'ES2024', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, types: [], noEmit: true }, include: ['.'] });
  const zone = (option: string): string => `const water = (o: { alpha?: 'blend' }): unknown => o;\nexport const pool = water({ ${option} });\n`;
  within({ 'tsconfig.json': tsconfig, 'package.json': '{ "type": "module" }', 'zone.ts': zone('transparent: true') }, (at) => { const [fault, ...more] = typeFaults(at); assert.deepEqual(more, []); assert.match(fault!, /^zone\.ts\(2,\d+\): error TS2353: .*'transparent'/); });
  assert.match(within({ 'tsconfig.json': tsconfig, 'package.json': '{ "type": "module" }', 'zone.ts': zone("alpha: 'blend'") }, (at) => assert.deepEqual(typeFaults(at), [])), /Types: fine/);
  assert.match(within({ 'zone.ts': '' }, (at) => assert.deepEqual(typeFaults(at), [])), /Not checked: the types/);
});

test('a Chrome that is not where one says it is gives one clear sentence', () => {
  having('CHROME', '/nowhere/chrome', () => assert.throws(() => findChrome(), /^Error: CHROME says \/nowhere\/chrome, and nothing is there$/));
  having('CHROME', process.execPath, () => assert.equal(findChrome(), process.execPath));
});
