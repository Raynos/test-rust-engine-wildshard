// The names that say what is in a file, and the old ones that stay for one release more: `names.ts`.
//   node --test tools/pages/names.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ASKED, BEFORE, TODAY, asked, called, digits, givenOut, lay, list as names, lying, madeOf, note, otherFiles, plain, stay, today, wrongNames } from './names.ts';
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
const sum = (text: string) => createHash('sha256').update(text).digest('hex'), as = (name: string, text: string) => name.replace('.', `-${digits(sum(text))}.`);
/** Release 42 as it was online, with a number in its names, and what 43 has: other air and another Village, and all else as it was. */
const PLAIN42 = { 'world.wsworld': 'w42', 'world.kinds': 'k42', 'world.traits': 't', 'world.map': 'm', 'world.ways': 'p', 'village.tables': 'tv42', 'glowfen.tables': 'tg', 'glowfen.floor': 'fg' };
const PLAIN43 = { ...PLAIN42, 'world.wsworld': 'w43', 'world.kinds': 'k43', 'village.tables': 'tv43' };
const ZONES42 = { 'village.wshard': 'v42', 'glowfen.wshard': 'g' }, ZONES43 = { 'village.wshard': 'v43', 'glowfen.wshard': 'g' };
const OLD = { ...Object.fromEntries(Object.entries(PLAIN42).map(([n, text]) => [n.replace('.', '-42.'), text])), ...ZONES42 };
const before = note(folder(OLD), 42, 'abc');
/** As `prepare.ts` lays a release out. */
const online43 = (files: Record<string, string>, was = before): Record<string, string> => {
  const own = Object.entries(files).map(([n, text]) => [called(n, sum(text), was), text] as const);
  return { ...Object.fromEntries(own), [TODAY]: own.map(([n]) => `${n}\n`).join('') };
};
const NEW: Record<string, string> = { ...online43(PLAIN43), ...ZONES43 };
const laid = () => { const old = folder(OLD), data = folder(NEW); lay(old, data, before); return data; };
const wrong = (data: string, release?: number) => wrongNames(data, release, before);

test('a file whose bytes are online keeps its name, and any other is called after what is in it', () => {
  assert.equal(called('world.ways', sum('p'), before), 'world-42.ways');
  assert.equal(called('world.kinds', sum('k43'), before), as('world.kinds', 'k43'));
  assert.equal(called('glowfen.floor', sum('p'), before), as('glowfen.floor', 'p'), 'the same bytes under another name are no reason');
  for (const n of ['village.wshard', 'rook.wshero', 'music-roads.m4a', 'begin.1f.bin', 'worlds.json']) assert.equal(called(n, sum(''), before), n);
  for (const n of ['world.wsworld', 'pine-hollow.tables', 'village.floor', 'world.traits']) for (const end of ['-42', '-441', '-520917355', '-123456789']) assert.equal(plain(n.replace('.', `${end}.`)), n);
  for (const n of ['pine-hollow.tables', '81-four.wsworld', 'village.wshard', 'music-sky-reach.m4a']) assert.equal(plain(n), n);
});

test('whoever comes back loads only what has other bytes', () => {
  const data = laid(), own = new Set(today(data, before).values());
  assert.deepEqual([...own].filter((n) => !(n in before.files)).sort(), [as('village.tables', 'tv43'), as('world.kinds', 'k43'), as('world.wsworld', 'w43')].sort());
  assert.deepEqual(wrong(data, 43), []);
});

test('the old files stay, but the tables of a zone that is another one now', () => {
  const data = laid();
  assert.deepEqual(readdirSync(data).filter((f) => /-42\./.test(f)).sort(), ['glowfen-42.floor', 'glowfen-42.tables', 'world-42.kinds', 'world-42.map', 'world-42.traits', 'world-42.ways', 'world-42.wsworld']);
  assert.equal(readFileSync(join(data, 'world-42.wsworld'), 'utf8'), 'w42');
  assert.equal(readFileSync(lying(data, 'world.wsworld'), 'utf8'), 'w43');
});

test('old voices stay with a zone that is another one now, and what else was made for it goes', () => {
  const own = { ...PLAIN42, 'village.wslife': 'l', 'village.wsvoice': 'said' }, old = folder({ ...Object.fromEntries(Object.entries(own).map(([n, text]) => [n.replace('.', '-42.'), text])), ...ZONES42 }), was = note(old, 42, 'abc');
  const data = folder({ ...online43({ ...PLAIN43, 'village.wslife': 'l2', 'village.wsvoice': 'said anew' }, was), ...ZONES43 });
  assert.deepEqual(lay(old, data, was).sort(), ['village-42.wsvoice', 'world-42.kinds', 'world-42.wsworld']);
  assert.deepEqual(wrongNames(data, 43, was), []);
  rmSync(join(data, 'village-42.wsvoice')); assert.deepEqual(wrongNames(data, 43, was), ["village-42.wsvoice is missing, which release 42's page asks for"]);
});

test('red: an old file that is missing, changed, of no use, or stays too long', () => {
  const names = stay(laid(), before);
  assert.deepEqual(names.sort(), ['world-42.kinds', 'world-42.wsworld']);
  for (const name of names) {
    const gone = laid(), other = laid();
    rmSync(join(gone, name));
    writeFileSync(join(other, name), 'made anew');
    assert.deepEqual(wrong(gone), [`${name} is missing, which release 42's page asks for`]);
    assert.deepEqual(wrong(other), [`${name} isn't the one that was online with release 42`]);
  }
  const more = laid();
  writeFileSync(join(more, 'village-42.tables'), 'tv42');
  assert.deepEqual(wrong(more), ['village-42.tables has an old name and helps nobody']);
  assert.match(wrong(laid(), 44).join(), /lists release 42, and this is 44/);
});

test('red: other bytes under a name that is online, a name that says something else, and one that makes everybody load again', () => {
  const other = laid(), says = laid(), again = laid();
  writeFileSync(join(other, 'world-42.ways'), 'one byte');
  assert.deepEqual(wrong(other), [`world-42.ways has other bytes under a name that is online already: it is ${as('world.ways', 'one byte')}`]);
  writeFileSync(join(says, as('world.kinds', 'k43')), 'one byte');
  assert.match(wrong(says).join(), new RegExp(`${as('world.kinds', 'k43')} has to be ${as('world.kinds', 'one byte')}: a name says what is in the file`));
  writeFileSync(join(again, as('world.ways', 'p')), 'p');
  writeFileSync(join(again, TODAY), readFileSync(join(again, TODAY), 'utf8').replace('world-42.ways', as('world.ways', 'p')));
  assert.match(wrong(again).join(), new RegExp(`${as('world.ways', 'p')} has to be world-42\\.ways: these bytes are online under that name`));
});

test('the page online is compared with all of its own files: those that are missing or others now are named', () => {
  const online = note(laid(), 43, 'def'), zone = Object.keys(online.zones)[0]!;
  assert.deepEqual(otherFiles(folder(NEW), online), []);
  assert.deepEqual(otherFiles(folder({ ...NEW, [zone]: 'one byte' }), online), [zone]);
  const { 'glowfen-42.tables': gone, ...rest } = NEW;
  assert.ok(gone);
  assert.deepEqual(otherFiles(folder({ ...rest, [zone]: 'one byte' }), online).sort(), [zone, 'glowfen-42.tables'].sort());
});

test('over releases: a name lives as long as its bytes, and nothing stays that nobody asks for', () => {
  const online = note(laid(), 43, 'def'), same = folder({ ...online43(PLAIN43, online), ...ZONES43 });
  assert.deepEqual(Object.keys(online.files).filter((n) => plain(n) === 'world.kinds'), [as('world.kinds', 'k43')], '42\'s own files are not among those of 43');
  assert.deepEqual(stay(same, online), []);
  assert.deepEqual(lay(undefined, same, online), []);
  assert.deepEqual(wrongNames(same, 44, online), []);
  assert.ok(existsSync(join(same, 'world-42.ways')), 'two releases later, and still the same file');
  // 44 takes 42's kinds again: nobody has them online any more, so they are new, and called after what is in them.
  const back = folder({ ...online43({ ...PLAIN43, 'world.kinds': 'k42' }, online), ...ZONES43 });
  assert.deepEqual(lay(laid(), back, online), [as('world.kinds', 'k43')]);
  assert.deepEqual(wrongNames(back, 44, online), []);
  assert.equal(today(back).get('world.kinds'), as('world.kinds', 'k42'));
});

test('a small release between two others: 44.1 comes after 44, and 45 comes after it', () => {
  const online = note(laid(), 44, 'def'), data = folder({ ...online43(PLAIN43, online), ...ZONES43 });
  assert.deepEqual(wrongNames(data, 44.1, online), []);
  assert.match(wrongNames(data, 44.2, online).join(), /lists release 44, and this is 44\.2/);
  const small = note(data, 44.1, 'ghi');
  assert.deepEqual(wrongNames(data, 45, small), []);
  assert.match(wrongNames(data, 46, small).join(), /lists release 44\.1, and this is 46/);
});

test('of a folder that a release up to 50 laid out, the highest number is its own', () => {
  const both = folder({ 'world-44.wsworld': 'a', 'world-441.wsworld': 'b', 'world-44.kinds': 'c', 'world-441.kinds': 'd', 'x-44.tables': 'e', 'x-441.tables': 'f', 'x.wshard': 'x' });
  assert.deepEqual(Object.keys(note(both, 44.1, 'abc').files), ['world-441.kinds', 'world-441.wsworld', 'x-441.tables']);
});

test('red: one of today\'s own names is missing, and no old one takes its place', () => {
  for (const name of ['world.kinds', 'world.wsworld']) {
    const data = laid(), own = as(name, PLAIN43[name as 'world.kinds']);
    rmSync(join(data, own));
    assert.deepEqual(wrong(data), [`${own} is missing, which this release's page asks for`]);
    assert.equal(lying(data, name), join(data, own));
  }
  const less = laid();
  writeFileSync(join(less, TODAY), readFileSync(join(less, TODAY), 'utf8').replace(/^world-.*traits\n/m, ''));
  assert.match(wrong(less).join(), /world\.traits has no name of today/);
  assert.ok(!existsSync(lying(less, 'world.traits')));
  const none = laid();
  rmSync(join(none, TODAY));
  assert.match(wrong(none).join(), /names\.txt is missing/);
});

/** What a page says and what its scripts and tools make of it, in today's form and in that of a release up to 50. */
test('a page of today and one of a release before find their own files', () => {
  const inPage = (made: string) => (name: string) => new Function('document', `return ${ASKED}(${JSON.stringify(name)});`)({ querySelector: () => ({ content: made }) }) as string;
  const says = 'sky-520917355.floor sky-reach-50.floor world-50.ways';
  for (const find of [(n: string) => asked(says, n), inPage(says)]) for (const [name, is] of [['sky.floor', 'sky-520917355.floor'], ['sky-reach.floor', 'sky-reach-50.floor'], ['world.ways', 'world-50.ways'], ['reach.floor', 'reach.floor'], ['world.kinds', 'world.kinds']] as const) assert.equal(find(name), is);
  for (const find of [(n: string) => asked('-49', n), inPage('-49')]) assert.equal(find('sky-reach.floor'), 'sky-reach-49.floor');
  const menu = readFileSync(join(import.meta.dirname, '../../web/menu.js'), 'utf8'), named = /const fileOf = (\(name, ending\) =>[\s\S]*?\+ ending);/.exec(menu)![1]!;
  const inMenu = new Function('document', `return ${named};`)({ querySelector: () => ({ content: says }) }) as (n: string, e: string) => string;
  assert.deepEqual([inMenu('sky', 'floor'), inMenu('sky-reach', 'floor'), inMenu('world', 'traits')], ['sky-520917355.floor', 'sky-reach-50.floor', 'world.traits']);
});

/** A page before `prepare.ts` with the data after it: what `like.ts` and `line.ts` may be given. */
test('a server gives out no old file under a new name', () => {
  const mixed = givenOut(laid()), working = givenOut(folder({ ...PLAIN42, 'music.m4a': 'm' }));
  for (const f of readdirSync(laid())) assert.equal(mixed(f), f);
  for (const f of Object.keys(PLAIN42)) assert.equal(working(f), called(f, sum(PLAIN42[f as 'world.ways'])));
  assert.equal(working('music.m4a'), 'music.m4a');
});

test('nothing is laid out from a folder that isn\'t what was online', () => {
  assert.throws(() => lay(undefined, folder(NEW), before), /say in which folder/);
  assert.throws(() => lay(folder({ ...OLD, 'world-42.kinds': 'other' }), folder(NEW), before), /world-42\.kinds in .* isn't the one that was online/);
  assert.throws(() => note(folder(PLAIN42), 42, 'abc'), /has no wsworld/);
});

test('the repo\'s own list fits its names', () => {
  assert.ok(Object.values(BEFORE.files).every((s) => /^[0-9a-f]{64}$/.test(s)));
  const run = (...args: string[]) => spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'names.ts'), ...args], { encoding: 'utf8' });
  assert.deepEqual(run('list').stdout.split('\n').filter(Boolean), Object.keys(BEFORE.files));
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
  const says = digits(createHash('sha256').update(file).digest('hex')), there = [`world-${says}.wsworld`, as('world.kinds', 'k')];
  for (const own of [['world.wsworld', 'world.kinds'], there]) {
    const data = folder(own === there ? { [TODAY]: there.join('\n') } : {});
    writeFileSync(join(data, own[0]!), file);
    writeFileSync(join(data, own[1]!), 'k');
    const made = online(page, data), html = made['page.html']!, list = JSON.parse(/id="files">([^<]*)</.exec(html)![1]!);
    assert.deepEqual(/<meta name="made" content="([^"]*)">/.exec(html)![1]!.split(' ').sort(), [...there].sort());
    for (const f of there) assert.ok(list[`data/${f}`], f);
    assert.ok(made['isolate.js']!.includes(`"data/${there[0]}"`));
    assert.ok(lying(data, 'world.kinds').endsWith(own[1]!));
    const site = join(work, `site${n++}`);
    mkdirSync(site);
    writeFileSync(join(site, 'page.html'), html);
    assert.equal(madeOf(site), names(data));
    writeFileSync(join(site, 'page.html'), 'a page from before the names');
    assert.equal(madeOf(site), '');
  }
});

test('the service worker keeps the world under every name', () => {
  const line = /DATA = (\/.*?\/), OWN/.exec(readFileSync(join(import.meta.dirname, 'isolate.js'), 'utf8'))![1]!;
  const kept = new RegExp(line.slice(1, -1));
  for (const f of ['world.wsworld', 'world.kinds', 'world.traits', 'world.map']) for (const n of [f, f.replace('.', '-50.'), as(f, 'any')]) assert.match(`data/${n}`, kept);
  assert.doesNotMatch('data/worlds.kinds', kept);
});

test('the page worker of release 50 keeps the world file and the kinds under their new names', () => {
  const DATA = /^data\/(world(-\d+)?\.(wsworld|kinds)|[\w-]+\.wshero|music-[\w-]+\.m4a)$/;   // as it stands in 50's isolate.js
  for (let i = 0; i < 300; i++) for (const name of ['world.wsworld', 'world.kinds']) assert.match(`data/${called(name, sum(`${name} ${i}`))}`, DATA);
  assert.equal(digits('0'.repeat(64)), '000000000');
});
