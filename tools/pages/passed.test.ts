// What `publish.sh` has passed before it doesn't run again, and one changed byte is enough to run it again: `passed.sh`.
//   node --test tools/pages/passed.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, beforeEach, test } from 'node:test';

/** What the browsers' check is made of, as passed.sh says it. */
const SCREENS = /^SCREENS="([^"]+)"$/m.exec(readFileSync(join(import.meta.dirname, 'passed.sh'), 'utf8'))![1]!.split(' ');
const work = mkdtempSync(join(tmpdir(), 'passed-'));
after(() => rmSync(work, { recursive: true, force: true }));
let at = '';
const put = (name: string, text: string) => { const file = join(at, name); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
let n = 0;
beforeEach(() => {
  at = join(work, String(n++));
  for (const name of ['chrome', 'steps', 'card', 'cdp']) put(`commit/tools/flight/src/${name}.ts`, name);
  for (const name of ['early.ts', 'line.ts', 'waterfall.ts', 'line.test.ts']) put(`commit/tools/pages/${name}`, name);
  for (const name of SCREENS) if (!existsSync(join(at, 'commit/tools', name))) put(`commit/tools/${name}`, name);
  put('page/index.html', 'build a'); put('page/client_bg.wasm', 'engine'); put('page/menu/map.webp', 'map'); put('index', 'build');
  put('data/village.wshard', 'a village'); put('data/a name with spaces.wshero', 'horse'); put('browsers.sums', 'Chrome 1');
});
/** Runs a check that passes or fails, as publish.sh does, and says whether it was really run. */
const check = (world = 'world', does = 'true', name = 'early', before = 'true') => {
  const ran = join(at, 'ran'); rmSync(ran, { force: true });
  const r = spawnSync('/bin/bash', ['-c', `set -euo pipefail; . "${import.meta.dirname}/passed.sh"; cd "${at}"; passed=$PWD/out/passed.txt
    things commit page index data "$1" . || { echo "no sums"; exit 9; }
    it() { echo ran > ran; ${does}; }; ${before}
    once ${name} page.sums data.sums tools.sums browsers.sums -- it`, 'check', world], { encoding: 'utf8' });
  return { ran: existsSync(ran), code: r.status, said: r.stdout + r.stderr };
};

test('a pass counts again for exactly the same, and says since when', () => {
  assert.deepEqual([check().ran, check().ran], [true, false]);
  const again = check();
  assert.equal(again.code, 0); assert.match(again.said, /NOT RUN AGAIN.* on \d{4}-\d\d-\d\d \d\d:\d\d\./);
});

const more = (name: string) => () => appendFileSync(join(at, name), '!');
const changes: [string, () => void][] = [
  ['one byte of the engine', more('page/client_bg.wasm')], ['a picture in a folder of the page', more('page/menu/map.webp')], ['index.html beyond the names of its builds', more('index')],
  ['one byte of a zone', () => put('data/village.wshard', 'a Village')], ['a file whose name has spaces', more('data/a name with spaces.wshero')],
  ['another name for the same bytes', () => renameSync(join(at, 'data/village.wshard'), join(at, 'data/village-44.wshard'))],
  ['one file more', () => put('data/new.wshero', '')], ['one file less', () => rmSync(join(at, 'data/village.wshard'))],
  ['a tool of the checks', more('commit/tools/pages/line.ts')], ['how Chrome is driven', more('commit/tools/flight/src/cdp.ts')], ['how the card is shared', more('commit/tools/flight/src/card.ts')], ['another browser', more('browsers.sums')],
];
for (const [what, change] of changes) test(`it runs again after a change: ${what}`, () => {
  assert.equal(check().ran, true); assert.equal(check().ran, false);
  change();
  assert.equal(check().ran, true); assert.equal(check().ran, false);
});
test('another world is another check, and one check never passes for another', () => {
  check();
  assert.equal(check('all').ran, true);
  assert.equal(check('world', 'true', 'alone').ran, true);
  assert.equal(check('world', 'true', 'earl').ran, true);
});

test('the name of the build and the start\'s own check change nothing', () => {
  check();
  put('page/index.html', 'build b'); more('commit/tools/pages/waterfall.ts')(); more('commit/tools/pages/line.test.ts')();
  assert.equal(check().ran, false);
});

// The browsers' check has stand-ins for the engine and the world, so it hangs on the page's own files alone.
const screens = (): boolean => { const ran = join(at, 'ran'); rmSync(ran, { force: true });
  assert.equal(spawnSync('/bin/bash', ['-c', `set -euo pipefail; . "${import.meta.dirname}/passed.sh"; cd "${at}"; passed=$PWD/out/passed.txt; things commit page index data world .; it() { echo ran > ran; }; once browsers screens.sums browsers.sums -- it`]).status, 0);
  return existsSync(ran); };
test('the browsers look again at another page, and not for another engine or another world', () => {
  put('page/client.js', 'glue'); put('page/worker.js', 'worker'); put('page/menu.js', 'menu');
  assert.deepEqual([screens(), screens()], [true, false]);
  for (const f of ['page/client_bg.wasm', 'page/client.js', 'page/worker.js', 'data/village.wshard', 'commit/tools/pages/line.ts']) { more(f)(); assert.equal(screens(), false, f); }
  for (const f of ['page/menu.js', 'index', 'browsers.sums', 'commit/tools/pages/browsers.ts']) { more(f)(); assert.equal(screens(), true, f); }
});
test('every file that the browsers\' check imports or starts is among those that count', () => {
  const seen = new Set<string>(), todo = ['pages/loads.ts', 'pages/twice.ts'];
  for (let f = todo.pop(); f; f = todo.pop()) {
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(join(import.meta.dirname, '..', f), 'utf8');
    for (const [, to] of text.matchAll(/(?:from|import) ['"](\.[^'"]+)['"]/g)) todo.push(join(dirname(f), to!));
    for (const [, to] of text.matchAll(/(?:dirname|here|root), '([\w/]+\.ts)'/g)) todo.push(to!.startsWith('tools/') ? to!.slice(6) : join(dirname(f), to!));
  }
  assert.deepEqual([...seen].sort(), [...SCREENS].sort());
});

test('what failed runs again, and its end is passed on', () => {
  for (const does of ['return 3', 'exit 3', 'false']) { const r = check('world', does); assert.ok(r.ran && r.code !== 0, does); }
  assert.equal(existsSync(join(at, 'out/passed.txt')), false);
  assert.equal(check().ran, true);
});

// `once` had a `was` of its own, and the checks saw that one, empty, in place of the folder of the page online now.
test('a check sees the variables of publish.sh and none of those of `once`', () => {
  for (const name of ['was', 'name', 'mark', 'file', 'files']) {
    const r = check('world', `[ "\${${name}:-}" = outside ]`, 'early', `${name}=outside; rm -rf out`);
    assert.deepEqual([r.ran, r.code], [true, 0], `${name}: ${r.said}`);
  }
});

test('a sum over nothing never counts', () => {
  check(); put('browsers.sums', '');
  for (const _ of [1, 2]) { const r = check(); assert.equal(r.ran, true); assert.match(r.said, /browsers\.sums is empty/); }
  assert.equal(readFileSync(join(at, 'out/passed.txt'), 'utf8').trim().split('\n').length, 1);
  for (const gone of ['data', 'page', 'commit/tools/flight/src/cdp.ts']) {
    rmSync(join(at, gone), { recursive: true }); const r = check();
    assert.deepEqual([r.ran, r.code], [false, 9], gone);
    if (gone !== 'commit/tools/flight/src/cdp.ts') put(`${gone}/one`, 'one');
  }
});

test('the browsers are known by the numbers of their builds, and without PLAYWRIGHT not at all', { skip: !existsSync('/Applications/Google Chrome.app') }, () => {
  const names = (env: object) => spawnSync('/bin/bash', ['-c', `set -euo pipefail; . "${import.meta.dirname}/passed.sh"; browsers`], { encoding: 'utf8', env: { ...process.env, PLAYWRIGHT: '', ...env } });
  const build = (n: number) => { put('pw/package.json', '{"version":"1.65.0"}'); put('pw/index.js', `const b = (n) => ({ executablePath: () => '/there/' + n }); module.exports = { webkit: b('webkit-${n}'), firefox: b('firefox-1'), chromium: b('chromium-1') };`); return names({ PLAYWRIGHT: join(at, 'pw') }); };
  assert.deepEqual([names({}).stdout, names({}).status], ['', 0]);
  const [a, b] = [build(1), build(2)];
  assert.match(a.stdout, /webkit-1\n[^]*1\.65\.0[^]*Google Chrome \d/); assert.notEqual(a.stdout, b.stdout); assert.equal(a.status, 0);
  assert.notEqual(names({ PLAYWRIGHT: join(at, 'nothing here') }).status, 0);
});

test('with `lately` a pass counts for so many minutes and no longer', () => {
  const at = mkdtempSync(join(work, 'lately-')), sums = join(at, 'page.sums'), passed = join(at, 'passed.txt'); writeFileSync(sums, 'one\n');
  const run = () => spawnSync('/bin/bash', ['-c', `set -euo pipefail; . "${import.meta.dirname}/passed.sh"; passed="${passed}"; lately=60 once start "${sums}" -- echo ran`], { encoding: 'utf8' }).stdout;
  assert.equal(run(), 'ran\n'); assert.match(run(), /NOT RUN AGAIN/);
  const old = (minutes: number) => { const t = new Date(Date.now() - minutes * 60_000), two = (n: number) => String(n).padStart(2, '0'); writeFileSync(passed, readFileSync(passed, 'utf8').replace(/\S+ \S+\n$/, `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}:${two(t.getMinutes())}\n`)); };
  old(50); assert.match(run(), /NOT RUN AGAIN/);
  old(70); assert.equal(run(), 'ran\n'); assert.match(run(), /NOT RUN AGAIN/);
});
