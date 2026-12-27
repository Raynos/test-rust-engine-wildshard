// The names that carry the release, and the old ones that stay for one release more: `names.ts`.
//   node --test tools/pages/names.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { BEFORE, MADE, givenOut, lay, lying, madeOf, named, note, stay, wrongNames, otherFiles } from './names.ts';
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
const NEW = { 'world-43.wsworld': 'w43', 'world-43.kinds': 'k43', 'world-43.traits': 't43', 'world-43.map': 'm43', 'world-43.ways': 'p43', 'village-43.tables': 'tv43', 'glowfen-43.tables': 'tg43', 'village.wshard': 'v43', 'glowfen.wshard': 'g', 'rook.wshero': 'r' };
const before = note(folder(OLD), 42, 'abc', '');
const laid = () => { const old = folder(OLD), data = folder(NEW); lay(old, data, before); return data; };
const wrong = (data: string, release?: number) => wrongNames(data, release, before, '-43');

test('only the names of the world and the tables get the release, and only once', () => {
  for (const [is, will] of [['world.wsworld', 'world-43.wsworld'], ['village.floor', 'village-43.floor'], ['world.kinds', 'world-43.kinds'], ['pine-hollow.tables', 'pine-hollow-43.tables'], ['world-43.ways', 'world-43.ways']] as const) assert.equal(named(is, '-43'), will);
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

test('the page online is compared with all of its own files: those that are missing or others now are named', () => {
  const online = note(folder(NEW), 43, 'def', '-43'), zone = Object.keys(online.zones)[0]!;
  assert.deepEqual(otherFiles(folder(NEW), online), []);
  assert.deepEqual(otherFiles(folder({ ...NEW, [zone]: 'one byte' }), online), [zone]);
  const { 'glowfen-43.tables': gone, ...rest } = NEW as Record<string, string>;
  assert.ok(gone);
  assert.deepEqual(otherFiles(folder({ ...rest, [zone]: 'one byte' }), online).sort(), [zone, 'glowfen-43.tables'].sort());
});

test('a name stays only for the very same bytes', () => {
  const online = note(folder(NEW), 43, 'def', '-43');
  assert.deepEqual(stay(folder(NEW), online, '-43'), []);
  assert.deepEqual(lay(undefined, folder(NEW), online, '-43'), []);
  assert.deepEqual(wrongNames(folder(NEW), 44, online, '-43'), []);
  for (const name of Object.keys(online.files)) assert.deepEqual(wrongNames(folder({ ...NEW, [name]: 'one byte' }), 44, online, '-43'), [`${name} has other bytes under a name that is online already: raise MADE in tools/pages/names.ts`]);
  assert.match(wrongNames(laid(), 44, online, '-43').join(), /world\.kinds has an old name/);
});

test('a small release between two others: 44.1 ends in -441, comes after 44, and 45 comes after it', () => {
  const as = (made: string) => Object.fromEntries(Object.entries(NEW).map(([name, text]) => [name.replace('-43.', `${made}.`), text]));
  const now = { ...as('-441'), 'world-441.wsworld': 'w441', 'village-441.tables': 'tv441', 'village.wshard': 'v441' };
  const online = note(folder(as('-44')), 44, 'def', '-44'), data = folder(now);
  assert.deepEqual(lay(folder(as('-44')), data, online, '-441').sort(), ['glowfen-44.tables', 'world-44.kinds', 'world-44.map', 'world-44.traits', 'world-44.ways', 'world-44.wsworld']);
  assert.deepEqual(wrongNames(data, 44.1, online, '-441'), []);
  assert.match(wrongNames(data, 44.2, online, '-441').join(), /lists release 44, and this is 44\.2/);
  assert.match(wrongNames(data, 44, online, '-441').join(), /release 44 with the names of release 441/);
  const small = note(data, 44.1, 'ghi', '-441');
  assert.deepEqual(wrongNames(folder(now), 45, small, '-441'), []);
  assert.match(wrongNames(folder(now), 46, small, '-441').join(), /lists release 44\.1, and this is 46/);
});

test('red: one of today\'s own names is missing, and no old one takes its place', () => {
  for (const name of ['kinds', 'ways', 'traits', 'map']) {
    const data = laid();
    rmSync(join(data, `world-43.${name}`));
    assert.deepEqual(wrong(data), [`world-43.${name} is missing, which this release's page asks for`]);
    const today = folder({ [named('world.wsworld')]: 'w', [`world.${name}`]: 'the old one' });
    assert.equal(lying(today, `world.${name}`), join(today, named(`world.${name}`)));
  }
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
  for (const f of ['world.wsworld', 'world.kinds', 'world.traits', 'world.map']) { assert.match(`data/${f}`, kept); assert.match(`data/${named(f)}`, kept); }
  assert.doesNotMatch('data/worlds.kinds', kept);
});
