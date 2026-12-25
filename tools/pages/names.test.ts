// The names that carry the release, and the old ones that stay for one release more: `names.ts`.
//   node --test tools/pages/names.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { BEFORE, MADE, givenOut, lay, lying, madeOf, named, note, stay, wrongNames } from './names.ts';
import { online } from './online.ts';

const work = mkdtempSync(join(tmpdir(), 'names-'));
after(() => rmSync(work, { recursive: true, force: true }));
let n = 0;
const folder = (files: Record<string, string>) => {
  const at = join(work, String(n++));
  mkdirSync(at);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text);
  return at;
};
/** Release 42 as it was online, and what 43 lays out: the Village is another one, Glowfen stays. */
const OLD = { 'world.wsworld': 'w42', 'world.kinds': 'k42', 'world.ways': 'p42', 'village.tables': 'tv42', 'glowfen.tables': 'tg42', 'village.wshard': 'v42', 'glowfen.wshard': 'g' };
const NEW = { 'world-43.wsworld': 'w43', 'world-43.kinds': 'k43', 'village-43.walk': 'av43', 'village-43.wsways': 'pv43', 'glowfen-43.walk': '', 'glowfen-43.wsways': 'pg43', 'village-43.tables': 'tv43', 'glowfen-43.tables': 'tg43', 'village.wshard': 'v43', 'glowfen.wshard': 'g', 'rook.wshero': 'r' };
const before = note(folder(OLD), 42, 'abc', '');
const laid = () => { const old = folder(OLD), data = folder(NEW); lay(old, data, before); return data; };
const wrong = (data: string, release?: number) => wrongNames(data, release, before, '-43');

test('only the names of the world and of what goes with a zone get the release, and only once', () => {
  for (const [is, will] of [['world.wsworld', 'world-43.wsworld'], ['world.kinds', 'world-43.kinds'], ['pine-hollow.tables', 'pine-hollow-43.tables'], ['pine-hollow.walk', 'pine-hollow-43.walk'], ['village.wsways', 'village-43.wsways'], ['world-43.ways', 'world-43.ways']] as const) assert.equal(named(is, '-43'), will);
  for (const name of ['village.wshard', 'rook.wshero', 'music-roads.m4a', 'begin.1f.bin', 'worlds.json']) assert.equal(named(name, '-43'), name);
  assert.equal(named('world.kinds', ''), 'world.kinds');
});

test('the old files stay, but the tables of a zone that is another one now', () => {
  const data = laid();
  assert.deepEqual(readdirSync(data).filter((f) => f in OLD && !f.endsWith('.wshard')).sort(), ['glowfen.tables', 'world.kinds', 'world.ways', 'world.wsworld']);
  assert.deepEqual(wrong(data, 43), []);
  assert.equal(readFileSync(join(data, 'world.wsworld'), 'utf8'), 'w42');
});

test('red: an old file that is missing, changed, of no use, or stays too long', () => {
  for (const name of stay(laid(), before)) {
    const gone = laid(), other = laid();
    rmSync(join(gone, name));
    writeFileSync(join(other, name), 'made anew');
    assert.deepEqual(wrong(gone), [`${name} is missing, which release 42's page asks for`]);
    assert.deepEqual(wrong(other), [`${name} isn't the one that was online with release 42`]);
  }
  const more = laid();
  writeFileSync(join(more, 'village.tables'), 'tv42');
  assert.deepEqual(wrong(more), ['village.tables has an old name and helps nobody']);
  assert.match(wrong(laid(), 44).join(), /lists release 42, and this is 44/);
});

test('a name stays only for the very same bytes', () => {
  const online = note(folder(NEW), 43, 'def', '-43');
  assert.deepEqual(stay(folder(NEW), online, '-43'), []);
  assert.deepEqual(lay(undefined, folder(NEW), online, '-43'), []);
  assert.deepEqual(wrongNames(folder(NEW), 44, online, '-43'), []);
  for (const name of Object.keys(online.files)) assert.deepEqual(wrongNames(folder({ ...NEW, [name]: 'one byte' }), 44, online, '-43'), [`${name} has other bytes under a name that is online already: raise MADE in tools/pages/names.ts`]);
  assert.match(wrongNames(laid(), 44, online, '-43').join(), /world\.kinds has an old name/);
});

test('red: one of today\'s own names is missing, and no old one takes its place', () => {
  for (const [of, end] of [['world', 'kinds'], ['village', 'walk'], ['glowfen', 'wsways']] as const) {
    const data = laid();
    rmSync(join(data, `${of}-43.${end}`));
    assert.deepEqual(wrong(data), [`${of}-43.${end} is missing, which this release's page asks for`]);
    const today = folder({ [named('world.wsworld')]: 'w', [`${of}.${end}`]: 'the old one' });
    assert.equal(lying(today, `${of}.${end}`), join(today, named(`${of}.${end}`)));
  }
});

/** From one release with a zone's own files to the next: those of a zone that is the same stay for one release, and the
 *  others go with their zone. */
test('what goes with a zone stays as long as the zone is the same one', () => {
  const was = note(folder(NEW), 43, 'def', '-43'), next = Object.fromEntries(Object.entries({ ...NEW, 'village.wshard': 'v44' }).map(([n, text]) => [n.replace('-43.', '-44.'), text]));
  const data = folder(next);
  const stays = lay(folder(NEW), data, was, '-44');
  assert.deepEqual(stays.sort(), ['glowfen-43.tables', 'glowfen-43.walk', 'glowfen-43.wsways', 'world-43.kinds', 'world-43.wsworld']);
  assert.deepEqual(wrongNames(data, 44, was, '-44'), []);
});

/** A page before `prepare.ts` with the data after it: what `like.ts` and `line.ts` may be given. */
test('a server gives out no old file under a new name', () => {
  const made = Object.fromEntries(Object.entries({ ...OLD, 'music.m4a': 'm' }).map(([f, text]) => [named(f), text]));
  const mixed = givenOut(folder({ ...OLD, ...made })), working = givenOut(folder(OLD));
  for (const f of [...Object.keys(OLD), ...Object.keys(made)]) assert.equal(mixed(f), f);
  for (const f of Object.keys(OLD)) assert.equal(working(f), named(f));
});

test('nothing is laid out from a folder that isn\'t what was online', () => {
  assert.throws(() => lay(undefined, folder(NEW), before), /say in which folder/);
  assert.throws(() => lay(folder({ ...OLD, 'world.kinds': 'other' }), folder(NEW), before), /world\.kinds in .* isn't the one that was online/);
  assert.throws(() => note(folder(NEW), 42, 'abc', ''), /has no wsworld/);
});

test('the repo\'s own list fits its names', () => {
  assert.ok(Object.values(BEFORE.files).every((s) => /^[0-9a-f]{64}$/.test(s)));
  const run = (...args: string[]) => spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'names.ts'), ...args], { encoding: 'utf8' });
  assert.deepEqual(run('list').stdout.split('\n').filter(Boolean), BEFORE.made === MADE ? [] : Object.keys(BEFORE.files));
  assert.equal(run('check', folder(NEW)).status, 1);
  assert.equal(run('nonsense').status, 1);
});

/** The page asks for its own world file and list, from a working folder and from one that goes online. */
test('a page says which names it goes with, and they are in its list', () => {
  const page = join(work, 'page');
  mkdirSync(page);
  writeFileSync(join(page, 'index.html'), '<meta charset="utf-8"><script type="module"></script>');
  writeFileSync(join(page, 'menu.js'), '');
  const file = Buffer.alloc(256 + 32);
  file.write('WSWORLD1');
  file.writeUInt32LE(192, 12);
  file.write('SHRD', 128);
  [80, 192, 1].forEach((v, i) => file.writeUInt32LE(v, 132 + i * 4));
  file.write('CELL', 160);
  [8, 272, 1].forEach((v, i) => file.writeUInt32LE(v, 164 + i * 4));
  file.write('dunes', 192 + 40);
  for (const names of [['world.wsworld', 'world.kinds'], [named('world.wsworld'), named('world.kinds')]]) {
    const data = folder({});
    writeFileSync(join(data, names[0]!), file);
    writeFileSync(join(data, names[1]!), 'k');
    const made = online(page, data), html = made['page.html']!, list = JSON.parse(/id="files">([^<]*)</.exec(html)![1]!);
    assert.ok(html.includes(`<meta name="made" content="${MADE}">`));
    for (const f of ['world.wsworld', 'world.kinds']) assert.ok(list[`data/${named(f)}`], f);
    assert.ok(made['isolate.js']!.includes(`"data/${named('world.wsworld')}"`));
    assert.ok(lying(data, 'world.kinds').endsWith(names[1]!));
    const site = join(work, `site${n++}`);
    mkdirSync(site);
    writeFileSync(join(site, 'page.html'), html);
    assert.equal(madeOf(site), MADE);
    writeFileSync(join(site, 'page.html'), 'a page from before the names');
    assert.equal(madeOf(site), '');
  }
});

test('the service worker keeps the world under every name', () => {
  const line = /DATA = (\/.*?\/), OWN/.exec(readFileSync(join(import.meta.dirname, 'isolate.js'), 'utf8'))![1]!;
  const kept = new RegExp(line.slice(1, -1));
  for (const f of ['world.wsworld', 'world.kinds']) { assert.match(`data/${f}`, kept); assert.match(`data/${named(f)}`, kept); }
  assert.doesNotMatch('data/worlds.kinds', kept);
});
