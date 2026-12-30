// A phone never gets the whole file of a zone that is too much for it, and no file goes online empty: `lean.ts`.
//   node --test tools/pages/lean.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import { inCode } from './fits.ts';
import { AS_PHONE, LEAN, ROWS, askedWrongly, onPhone, taken, unphoned, visited, wrongOnPhones, zoneOnPhone } from './lean.ts';
import { plain } from './plain.ts';

const work = mkdtempSync(join(tmpdir(), 'lean-')), crates = join(import.meta.dirname, '../../crates');
after(() => rmSync(work, { recursive: true, force: true }));
const CODE = 178491635313904452n, OTHER = 11829666283434781764n;
const zone = (sum: number) => { const b = Buffer.alloc(300); b.write('WSHARD2\n', 'latin1'); b.fill(sum, 224, 256); return b; };
/** Tables of one zone file, or the kinds of several: which code made them, then the sums. */
const made = (code: bigint, ...of: number[]) => { const b = Buffer.alloc(16 + 32 * of.length); b.writeBigUInt64LE(code, 8); of.forEach((s, i) => b.fill(s, 16 + 32 * i, 48 + 32 * i)); return b; };
const world = (zones: Record<string, number>) => {
  const names = Object.keys(zones), head = Buffer.alloc(160), rows = Buffer.alloc(80 * names.length);
  head.write('WSWORLD1', 'latin1'); head.writeUInt32LE(160, 12); head.write('SHRD', 128, 'latin1');
  [80, 160, names.length].forEach((n, i) => head.writeUInt32LE(n, 132 + 4 * i));
  names.forEach((n, i) => { rows.fill(zones[n]!, i * 80, i * 80 + 32); rows.write(`${n}.wshard`, i * 80 + 40); });
  return Buffer.concat([head, rows]);
};
const FILES: Record<string, Buffer> = {
  'world-000000001.wsworld': zstdCompressSync(world({ town: 1, field: 7 })), 'lean_world-000000002.wsworld': zstdCompressSync(world({ town: 2, field: 7 })),
  'world-000000003.kinds': made(CODE, 1, 7), 'lean_world-000000004.kinds': made(CODE, 2, 7),
  'world-000000005.traits': Buffer.from('traits 1\nhome field\nzone field\ncalled Field\nzone town\ncalled Town\nphones none\n'),
  'town-000000006.tables': zstdCompressSync(made(CODE, 1)), 'lean_town-000000007.tables': zstdCompressSync(made(CODE, 2)), 'field-000000008.tables': zstdCompressSync(made(CODE, 7)),
  'town.wshard': zone(1), 'lean_town.wshard': zone(2), 'field.wshard': zone(7),
};
let n = 0;
/** A folder as `prepare.ts` lays it out, with these files put in place of its own, or left out where they are null. `names`: what the page's list says. */
function laid(other: Record<string, Buffer | null> = {}, names?: (all: string[]) => string[]) {
  const at = join(work, String(n++)), files = Object.entries({ ...FILES, ...other }).filter((f): f is [string, Buffer] => !!f[1]);
  for (const f of ['site', 'data']) mkdirSync(join(at, f), { recursive: true });
  for (const [name, b] of files) writeFileSync(join(at, 'data', name), b);
  const today = files.map(([name]) => name).filter((n) => !n.endsWith('.wshard')), says = names ? names(today) : today;
  writeFileSync(join(at, 'data/names.txt'), today.map((n) => `${n}\n`).join(''));
  writeFileSync(join(at, 'site/client_bg.wasm'), Buffer.concat([Buffer.from('engine'), inCode(CODE), Buffer.from('end')]));
  writeFileSync(join(at, 'site/page.html'), `<meta charset="utf-8">\n<meta name="made" content="${says.join(' ')}">`);
  return () => wrongOnPhones(join(at, 'site'), join(at, 'data')).wrong;
}
const without = (...ends: string[]) => Object.fromEntries(Object.keys(FILES).filter((n) => ends.some((e) => n.startsWith(e))).map((n) => [n, null]));

test('a folder with all plainer files is right, and one where no zone is too much needs none', () => {
  assert.deepEqual(laid()(), []);
  assert.deepEqual(laid({ ...without('lean_'), 'world-000000005.traits': Buffer.from('traits 1\nzone field\nzone town\n') })(), []);
});

test('a plainer name that the page doesn\'t list is found, each of the three', () => {
  for (const [name, says] of [['lean_town', /a phone would get the whole town\.wshard/], ['lean_world-000000002', /a phone would get world-000000001\.wsworld/], ['lean_world-000000004', /a phone would get world-000000003\.kinds/]] as const) {
    const wrong = laid({}, (all) => all.filter((n) => !n.startsWith(name)))();
    assert.ok(wrong.some((w) => says.test(w)), `${name}: ${wrong.join('; ')}`);
  }
  // A page that lists nothing at all, as one from a working folder.
  assert.match(laid({}, () => [])().join('\n'), /has no list of names/);
});

test('a release without the plainer files is found', () => {
  assert.match(laid(without('lean_'))().join('\n'), /a phone would get the whole town\.wshard/);
  const silent = { ...without('lean_'), 'world-000000005.traits': Buffer.from('traits 1\nzone field\nzone town\n') };
  // Laid beside the zone and not in the folder `lean`, so that nothing lists it.
  assert.match(laid({ ...silent, 'lean_town.wshard': zone(2) })().join('\n'), /a phone would get the whole town\.wshard/);
  assert.match(laid({ 'lean_town.wshard': null })().join('\n'), /lean_town\.wshard is missing/);
});

/** A version of the town for some: its world, kinds, tables and file, all of one sum. */
const versionFor = (v: string, sum: number): Record<string, Buffer> => ({
  [`${v}world-00000001${sum}.wsworld`]: zstdCompressSync(world({ town: sum, field: 7 })), [`${v}world-00000002${sum}.kinds`]: made(CODE, sum, 7),
  [`${v}town-00000003${sum}.tables`]: zstdCompressSync(made(CODE, sum)), [`${v}town.wshard`]: zone(sum),
});

test('a phone that packs its shapes may have a file of its own, and it is held to the same', () => {
  const right = versionFor('phone_', 4);
  assert.deepEqual(laid(right)(), []);
  for (const [other, says] of [
    [{ 'phone_town.wshard': zone(5) }, /phone_town\.wshard isn't the one that phone_world-000000014\.wsworld was made with, so a phone that packs its shapes/],
    [{ 'phone_town.wshard': null }, /a phone that packs its shapes would ask for phone_town\.wshard and .*, and one is missing/],
    [{ 'phone_town-000000034.tables': zstdCompressSync(made(CODE, 9)) }, /phone_town-000000034\.tables is of another file than phone_town\.wshard/],
    [{ 'phone_world-000000024.kinds': made(OTHER, 4, 7) }, /phone_world-000000024\.kinds was made by other code/],
    [{ 'phone_world-000000024.kinds': null }, /a phone that packs its shapes would get phone_world-000000014\.wsworld with lean_world-000000004\.kinds, of another version/],
  ] as [Record<string, Buffer | null>, RegExp][]) assert.match(laid({ ...right, ...other })().join('\n'), says);
  const ways = (...of: number[]) => Buffer.concat([Buffer.from('ways'), ...of.map((s) => Buffer.alloc(16, s))]), lived = { ...right, 'world-000000009.ways': ways(1, 7), 'lean_world-000000010.ways': ways(2, 7) };
  assert.deepEqual(laid({ ...lived, 'phone_world-000000011.ways': ways(4, 7) })(), []);
  assert.match(laid(lived)().join('\n'), /lean_world-000000010\.ways has none for town as a phone that packs its shapes gets it/);
  // The ground's pattern has a row for each file. One without is told of only if another file of its zone has one.
  const grain = (...of: number[]) => {
    const head = Buffer.alloc(16); head.writeUInt32LE(1, 4); head.writeUInt32LE(of.length, 8);
    return { 'world-000000012.grain': Buffer.concat([head, ...of.map((s) => Buffer.concat([Buffer.alloc(32, s), Buffer.alloc(8)]))]) };
  };
  for (const fine of [grain(2, 4, 7), grain(7)]) assert.deepEqual(laid({ ...right, ...fine })(), []);
  assert.match(laid({ ...right, ...grain(2, 7) })().join('\n'), /world-000000012\.grain has no row for phone_town\.wshard, so the ground would have no pattern/);
});

test('who takes which version is written alike here and in the engine', () => {
  const params = readFileSync(join(crates, 'client/src/params.rs'), 'utf8'), of = { LEAN: 'lean_', PHONE: 'phone_' };
  for (const [name, v] of Object.entries(of)) assert.ok(params.includes(`const ${name}: &str = "${v}";`), name);
  for (const [name, row] of [['ON_A_PHONE', ROWS['a phone']], ['ON_A_PHONE_PACKED', ROWS['a phone that packs its shapes']], ['ON_A_COMPUTER', ROWS['a computer in low graphics']]] as const) {
    const said = params.match(new RegExp(`const ${name}: .* = \\[(.*)\\];`))?.[1]?.split(', ').map((n) => of[n as keyof typeof of]);
    assert.deepEqual(said, row, name);
  }
  // A version without a world file of its own counts for nobody.
  assert.deepEqual(taken('world-1.wsworld lean_world-2.wsworld phone_town-3.tables', ROWS['a phone that packs its shapes']), ['lean_']);
});

test('an emptied file is found, whichever it is', () => {
  for (const name of Object.keys(FILES)) assert.ok(laid({ [name]: Buffer.alloc(0) })().includes(`${name} is empty`), name);
});

test('plainer files that don\'t belong together are found', () => {
  for (const [other, says] of [
    [{ 'lean_town.wshard': zone(3) }, /lean_town\.wshard isn't the one that lean_world-000000002\.wsworld was made with/],
    [{ 'lean_town-000000007.tables': made(OTHER, 2) }, /lean_town-000000007\.tables was made by other code/],
    [{ 'lean_town-000000007.tables': made(CODE, 1) }, /lean_town-000000007\.tables is of another file/],
    [{ 'lean_world-000000004.kinds': made(OTHER, 2, 7) }, /lean_world-000000004\.kinds was made by other code/],
    [{ 'lean_world-000000004.kinds': made(CODE, 1, 7) }, /lean_world-000000004\.kinds is of another file/],
    [{ 'lean_world-000000002.wsworld': world({ town: 2, field: 8 }) }, /field\.wshard is 07070707, and lean_world-000000002\.wsworld/],
  ] as const) assert.match(laid(other as Record<string, Buffer>)().join('\n'), says);
});

test('phones need ways of their own where somebody lives', () => {
  const ways = (...of: number[]) => Buffer.concat([Buffer.from('ways'), ...of.map((s) => Buffer.alloc(16, s))]), whole = { 'world-000000009.ways': ways(1, 7) };
  assert.deepEqual(laid({ ...whole, 'lean_world-000000010.ways': ways(2, 7) })(), []);
  assert.deepEqual(laid({ ...whole, 'lean_world-000000010.ways': zstdCompressSync(ways(2, 7)) })(), []);
  assert.match(laid(whole)().join('\n'), /a phone would get world-000000009\.ways, made for the whole town, so nobody would live there/);
  assert.match(laid({ ...whole, 'lean_world-000000010.ways': ways(1, 7) })().join('\n'), /lean_world-000000010\.ways has none for town as phones get it/);
  assert.match(laid({ ...whole, 'lean_world-000000010.ways': ways(2) })().join('\n'), /lean_world-000000010\.ways has none for field as phones get it/);
  assert.ok(laid({ ...whole, 'lean_world-000000010.ways': Buffer.alloc(0) })().includes('lean_world-000000010.ways is empty'));
});

test('names are looked up as the engine does it', () => {
  const params = readFileSync(join(crates, 'client/src/params.rs'), 'utf8');
  assert.ok(params.includes(`const LEAN: &str = "${LEAN}";`), 'params.rs puts something else before a plainer file: lean.ts has to look for the same');
  // The list of `low_graphics_take_the_plainer_files` in params.rs.
  const names = 'world-11.wsworld lean_world-22.wsworld world-33.kinds lean_world-44.kinds world-55.traits city-66.tables lean_city-77.tables city-88.floor sky-99.tables';
  assert.deepEqual([onPhone(names, 'world', 'wsworld'), onPhone(names, 'world', 'kinds'), onPhone(names, 'world', 'traits'), onPhone(names, 'city', 'floor')], ['lean_world-22.wsworld', 'lean_world-44.kinds', 'world-55.traits', 'city-88.floor']);
  assert.deepEqual([zoneOnPhone(names, 'city'), zoneOnPhone(names, 'sky')], ['lean_city.wshard', 'sky.wshard']);
  assert.equal(onPhone('sky-reach-12.tables', 'sky', 'tables'), 'sky.tables');
});

test('which zones are too much is read from the traits', () => {
  assert.deepEqual(unphoned('traits 1\nphones none\nzone a\nphones iphone phone\nzone b\nphones none\n'), ['b']);
});

test('a plainer file is opened under its zone\'s name, as on a phone', () => {
  assert.deepEqual(visited(['town.wshard', 'lean_town.wshard', 'field.wshard', 'town-1.tables']), [
    { zone: 'field', name: 'field', phone: false, query: '' }, { zone: 'town', name: 'lean_town', phone: true, query: AS_PHONE }, { zone: 'town', name: 'town', phone: false, query: '' }]);
  assert.deepEqual(visited(['town.wshard', 'lean_town.wshard', 'phone_town.wshard']).map((v) => `${v.zone} ${v.name}`), ['town lean_town', 'town town'], 'a file for phones that pack their shapes is no zone of its own');
  assert.deepEqual(visited(['town.wshard', 'lean_town.wshard', 'field.wshard'], ['town']).map((v) => v.name), ['lean_town', 'town']);
  // The engine has to know both words, or a page would open as on a computer.
  const params = readFileSync(join(crates, 'client/src/params.rs'), 'utf8'), share = readFileSync(join(crates, 'client/src/share.rs'), 'utf8');
  assert.ok(params.includes('"low" | "low=1"') && params.includes('"pools" =>') && share.includes('("iphone", '), `the engine no longer understands ${AS_PHONE}`);
});

test('a phone that asks for the whole zone is found', () => {
  assert.deepEqual(askedWrongly(['lean_world-1.wsworld', 'lean_town-7.tables', 'lean_town.wshard', 'lean_town.wshard', 'field.wshard'], 'town'), []);
  assert.deepEqual(askedWrongly(['town-6.tables', 'town.wshard', 'town.wshard'], 'town'), ['it asked 2 times for the whole town.wshard', 'it never asked for lean_town.wshard', 'it asked for the tables of the whole town']);
  // The other zone's name begins with this one's.
  assert.deepEqual(askedWrongly(['lean_town.wshard', 'town-hall.wshard'], 'town'), []);
});

test('the server says what was asked for', async () => {
  const at = join(work, String(n)); laid();
  const site = await plain(join(at, 'site'), join(at, 'data'));
  try {
    for (const name of ['data/lean_town.wshard', 'page.html', 'data/nobody.wshard']) await (await fetch(new URL(`/${name}`, site.url))).arrayBuffer();
    const long = await fetch(new URL('/data/town.wshard', site.url), { method: 'HEAD', headers: { Range: 'bytes=0-0' } });
    assert.equal((await long.arrayBuffer()).byteLength, 0);
    assert.deepEqual(site.asked, ['lean_town.wshard', 'nobody.wshard'], 'how long a file is, is no fetching of it');
    await (await fetch(new URL('/data/town.wshard', site.url), { headers: { Range: 'bytes=0-0' } })).arrayBuffer();
    assert.deepEqual(site.asked.slice(2), ['town.wshard'], 'one byte of it is');
    assert.deepEqual(askedWrongly(site.asked, 'town'), ['it asked 1 times for the whole town.wshard'], 'and then a phone got the wrong one');
  } finally { site.close(); }
});
