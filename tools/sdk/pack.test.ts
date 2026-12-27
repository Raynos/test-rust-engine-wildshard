// Somebody outside follows docs/build-a-zone.md word for word, with the packed SDK and nothing of this repository. It fills a
// cache of its own from the network first, so only on request:
//
//   SDK_PACK=1 node --test tools/sdk/pack.test.ts
//
// SDK_READY=<folder of programs>, as `pack.ts --ready` takes it, also runs what needs the cook: the map and the file to hand in.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const skip = !process.env.SDK_PACK && 'SDK_PACK=1 runs it', ready = process.env.SDK_READY;
/** The commands of the page, in their order. */
const commands = [...readFileSync(join(import.meta.dirname, '../../docs/build-a-zone.md'), 'utf8').matchAll(/^```sh\n([\s\S]*?)^```/gm)].flatMap(([, block]) => block!.trim().split('\n'));

test('the page has the commands that the test below runs', () => {
  assert.deepEqual(commands.map((c) => c.split(' ').slice(0, 3).join(' ')), ['git init', 'npm init -y', 'npm install ./engine2-sdk-0.1.0.tgz', 'npx wshard new', 'npx wshard build', 'npx wshard inspect', 'npx wshard check', 'npx wshard map', 'npx wshard hand-in']);
});

test('a stranger goes by the page, with the network closed', { skip }, () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'stranger-'))), cache = join(top, 'cache'), first = join(top, 'first'), at = join(top, 'second');
  // Nothing of ours is told to the programs, and npm keeps to its own cache.
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, CHROME: process.env.CHROME, npm_config_cache: cache, npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' };
  const run = (cwd: string, line: string, more = {}): string => { const [tool, ...args] = line.split(' '); return execFileSync(tool!, args, { cwd, encoding: 'utf8', env: { ...env, ...more } }); };
  try {
    mkdirSync(first); mkdirSync(at);
    for (const to of [first, at]) execFileSync(process.execPath, [join(import.meta.dirname, 'pack.ts'), to, ...(ready ? ['--ready', ready] : [])]);
    run(first, 'npm init -y'); run(first, 'npm install ./engine2-sdk-0.1.0.tgz');

    for (const line of commands) {
      if (!ready && /wshard (map|hand-in)/.test(line)) continue;
      const said = run(at, line, { npm_config_offline: 'true' });
      if (/wshard check/.test(line)) { assert.match(said, /Types: fine/); assert.match(said, /Same bytes twice/); }
    }
    // The SDK came from its file. Had npm asked for its name, the closed network would have stopped it.
    const lock = JSON.parse(readFileSync(join(at, 'package-lock.json'), 'utf8')).packages;
    assert.equal(lock['node_modules/@engine2/sdk'].resolved, 'file:engine2-sdk-0.1.0.tgz');
    assert.deepEqual(Object.keys(lock).filter((k) => /(^|\/)node_modules\/three$/.test(k)), ['node_modules/three'], 'one three.js');
    assert.ok(existsSync(join(at, 'mill.png')) && existsSync(join(at, 'out/mill.wspack')));
    // The zone's own list of what it needs installs as well.
    run(join(at, 'mill'), 'npm install', { npm_config_offline: 'true' });
    // Then there are two SDKs. From outside the zone that is refused, since marks would go lost; in its folder all is of one piece.
    assert.throws(() => execFileSync('npx', ['wshard', 'build', 'mill'], { cwd: at, encoding: 'utf8', stdio: 'pipe', env }), (e: { stderr: string }) => /gets another copy of the SDK than this program/.test(e.stderr));
    assert.match(run(join(at, 'mill'), 'npx wshard build .', { npm_config_offline: 'true' }), /mill/);
    if (ready) assert.deepEqual(readdirSync(join(at, 'mill/menu')), ['above.webp']);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
