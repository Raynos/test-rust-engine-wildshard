// Somebody outside follows docs/build-a-zone.md word for word, with the packed SDK and nothing of this repository. Nothing is
// asked of the network: npm's list is one of our own (`shelf.ts`), with the packages that are installed here. It takes a minute, so only on request:
//
//   SDK_PACK=1 node --test tools/sdk/pack.test.ts
//
// SDK_READY=<folder of programs> and SDK_PAGE=<built page>, as `pack.ts` takes them, also run what needs the cook and the page: looking,
// the pictures, the map and the file to hand in. That takes the graphics card. SDK_KEEP=<empty folder> leaves everything there.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { openHandIn } from '../../packages/sdk/src/hand-in.ts';
import { deadLinks, privateThings } from './clean.ts';
import { foreign } from './page.ts';
import { shelf } from './shelf.ts';

const { SDK_READY: ready, SDK_PAGE: page, SDK_KEEP: keep } = process.env, whole = !!ready && !!page, skip = !process.env.SDK_PACK && 'SDK_PACK=1 runs it';
/** The commands of the page, in their order. */
const commands = [...readFileSync(join(import.meta.dirname, '../../docs/build-a-zone.md'), 'utf8').matchAll(/^```sh\n([\s\S]*?)^```/gm)].flatMap(([, block]) => block!.trim().split('\n'));

test('the page has the commands that the test below runs', () => {
  assert.deepEqual(commands.map((c) => (c.startsWith('npx') ? c.split(' ').slice(2).filter((w) => /^[a-z-]+$/.test(w) && w !== 'mill').join(' ') : c)), ['git init', 'npm init -y', 'npm install ./engine2-sdk-0.1.0.tgz', 'new', 'build', 'hero', 'life', 'look', 'inspect --png --from --to', 'check', 'map', 'look --pictures', 'hand-in']);
});

/** The page's command, but where the kit isn't found it ends: the public list's `wshard` isn't ours. */
const words = (line: string): string[] => line.replace(/^npx /, 'npx --no-install ').split(' ');

/** `wshard look` goes on until it is ended. What it prints has the address. */
async function lookAt(cwd: string, line: string, env: NodeJS.ProcessEnv): Promise<void> {
  const [tool, ...args] = words(line), child = spawn(tool!, args, { cwd, env, stdio: ['ignore', 'pipe', 'inherit'], detached: true });
  try {
    const address = await new Promise<string>((ok, no) => { let said = ''; child.stdout.on('data', (d) => { said += d; const a = /http:\/\/127\.0\.0\.1:\d+\/\S*/.exec(said); if (a) ok(a[0]); }); child.once('exit', (c) => no(new Error(`it ended with ${c}: ${said}`))); });
    assert.equal(new URL(address).search, '?zone=mill&hero=0');
    for (const path of ['', 'client_bg.wasm', 'data/mill.wshard', 'data/mill.traits', 'data/mill.folk', 'data/mill.wslife']) assert.equal((await fetch(new URL(path, address))).status, 200, path);
    for (const path of ['data/mill.wspack', 'zone.ts', 'package.json']) assert.equal((await fetch(new URL(path, address))).status, 404, path);
  } finally { process.kill(-child.pid!, 'SIGINT'); }
}

test('a stranger goes by the page, with the network closed', { skip }, async () => {
  const top = realpathSync(keep ?? mkdtempSync(join(tmpdir(), 'stranger-'))), cache = join(top, 'cache'), first = join(top, 'first'), at = join(top, 'second');
  const sdk = join(import.meta.dirname, '../../packages/sdk'), own = JSON.parse(readFileSync(join(sdk, 'package.json'), 'utf8')), list = await shelf(Object.keys({ ...own.dependencies, ...own.devDependencies }), sdk);
  // Nothing of ours is told to the programs, and npm keeps to its own cache and to our list.
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, CHROME: process.env.CHROME, NETLOG: process.env.NETLOG, npm_config_cache: cache, npm_config_registry: list.address, npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' }, closed = { ...env, npm_config_offline: 'true' };
  const run = (cwd: string, line: string, more: NodeJS.ProcessEnv = closed): string => { const [tool, ...args] = words(line), said = execFileSync(tool!, args, { cwd, encoding: 'utf8', env: more }); if (keep) console.log(`$ ${line}\n${said}`); return said; };
  try {
    mkdirSync(first); mkdirSync(at);
    for (const to of [first, at]) execFileSync(process.execPath, [join(import.meta.dirname, 'pack.ts'), to, ...(ready ? ['--ready', ready] : []), ...(page ? ['--page', page] : [])]);
    // Fills the cache. Not with `run`: that would hold up the list, which answers from this same process.
    run(first, 'npm init -y'); await promisify(execFile)('npm', ['install', './engine2-sdk-0.1.0.tgz'], { cwd: first, env }); list.close();

    for (const line of commands) {
      if (!whole && /wshard (life|map|look|hand-in)/.test(line)) continue;
      if (/wshard look mill$/.test(line)) { await lookAt(at, line, closed); continue; }
      // The one thing that the page has its reader do by hand.
      if (/wshard hand-in/.test(line)) { assert.throws(() => run(at, line, { ...closed, NODE_NO_WARNINGS: '1' }), 'credits.txt is not written yet'); writeFileSync(join(at, 'mill/credits.txt'), 'Everything in this zone is my own.\n'); }
      const said = run(at, line);
      if (/wshard check/.test(line)) { assert.match(said, /Types: fine/); assert.match(said, /Same bytes twice/); }
    }
    // What was unpacked: every file of it, programs too.
    const kit = join(at, 'node_modules/@engine2/sdk'); assert.deepEqual([...privateThings(kit), ...deadLinks(kit)], []);
    // The SDK came from its file. Had npm asked for its name, the closed network would have stopped it.
    const lock = JSON.parse(readFileSync(join(at, 'package-lock.json'), 'utf8')).packages;
    assert.equal(lock['node_modules/@engine2/sdk'].resolved, 'file:engine2-sdk-0.1.0.tgz');
    assert.deepEqual(Object.keys(lock).filter((k) => /(^|\/)node_modules\/three$/.test(k)), ['node_modules/three'], 'one three.js');
    assert.ok(existsSync(join(at, 'mill.png')) && existsSync(join(at, 'out/mill.wspack')));
    if (whole) {
      assert.deepEqual(foreign(join(kit, 'page')), []);
      assert.deepEqual(readdirSync(join(at, 'mill/menu')).sort(), ['above.webp', 'card.webp', 'wide.webp']);
      const { list, files } = openHandIn(readFileSync(join(at, 'out/mill-hand-in.tgz')));
      assert.deepEqual([...files.keys()].sort(), ['credits.txt', 'menu/above.webp', 'menu/card.webp', 'menu/wide.webp', 'mill.map', 'mill.traits', 'mill.winds', 'mill.wshard', 'mill.wslife', 'mill.wslite', 'mill.wspack']);
      assert.equal(list.slug, 'mill');
    }
    // The zone's own list of what it needs installs as well.
    run(join(at, 'mill'), 'npm install');
    // Then there are two SDKs. From outside the zone that is refused, since marks would go lost; in its folder all is of one piece.
    assert.throws(() => execFileSync('npx', ['--no-install', 'wshard', 'build', 'mill'], { cwd: at, encoding: 'utf8', stdio: 'pipe', env }), (e: { stderr: string }) => /gets another copy of the SDK than this program/.test(e.stderr));
    assert.match(run(join(at, 'mill'), 'npx wshard build .'), /mill/);
  } finally { list.close(); if (!keep) rmSync(top, { recursive: true, force: true }); }
});
