// A server doesn't open its door for a world whose zones are others: `fits.ts`.
//   node --test tools/pages/fits.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import { inCode, leanOf, misfits, strangeKinds, sums, withoutTables } from './fits.ts';

const work = mkdtempSync(join(tmpdir(), 'fits-')), page = join(import.meta.dirname, '../../web');
after(() => rmSync(work, { recursive: true, force: true }));
const zone = (sum: number) => { const b = Buffer.alloc(300); b.write('WSHARD2\n', 'latin1'); b.fill(sum, 224, 256); return b; };
const world = (zones: Record<string, number>) => {
  const names = Object.keys(zones), head = Buffer.alloc(160), rows = Buffer.alloc(80 * names.length);
  head.write('WSWORLD1', 'latin1'); head.writeUInt32LE(160, 12); head.write('SHRD', 128, 'latin1');
  [80, 160, names.length].forEach((n, i) => head.writeUInt32LE(n, 132 + 4 * i));
  names.forEach((n, i) => { rows.fill(zones[n]!, i * 80, i * 80 + 32); rows.write(`${n}.wshard`, i * 80 + 40); });
  return Buffer.concat([head, rows]);
};
let n = 0;
const folder = (files: Record<string, Buffer>) => { const at = join(work, String(n++)); mkdirSync(at); for (const [name, b] of Object.entries(files)) writeFileSync(join(at, name), b); return at; };
const OLD = world({ village: 1, glowfen: 7 }), NEW = world({ village: 2, glowfen: 7 });

test('a world file is read plain and packed', () => {
  for (const file of [NEW, zstdCompressSync(NEW)]) assert.deepEqual([...sums(file)].map(([z, s]) => [z, s[0]]), [['village', 2], ['glowfen', 7]]);
});

test('what belongs together is taken, also beside the world of the release before', () => {
  const zones = { 'village.wshard': zone(2), 'glowfen.wshard': zone(7) };
  assert.deepEqual(misfits(folder({ 'world.wsworld': NEW, ...zones }), '-45'), []);
  assert.deepEqual(misfits(folder({ 'world-45.wsworld': NEW, 'world-441.wsworld': OLD, ...zones }), '-45'), []);
  // One that isn't there, and an empty one as tests lay them out.
  assert.deepEqual(misfits(folder({ 'world.wsworld': NEW, 'glowfen.wshard': Buffer.alloc(1000) }), '-45'), []);
  assert.deepEqual(misfits(folder({ 'village.wshard': zone(1) }), '-45'), []);
});

test('red: a zone of another release, also when only the names of the page are old', () => {
  const zones = { 'village.wshard': zone(2), 'glowfen.wshard': zone(7) };
  assert.deepEqual(misfits(folder({ 'world.wsworld': OLD, ...zones }), '-45'), ['village.wshard is 02020202, and world.wsworld was made with 01010101']);
  assert.deepEqual(misfits(folder({ 'world-45.wsworld': NEW, 'world-441.wsworld': OLD, ...zones }), '-441'), ['village.wshard is 02020202, and world-441.wsworld was made with 01010101']);
  assert.match(misfits(folder({ 'world-45.wsworld': NEW, ...zones }), '-46')[0]!, /has only world-45.wsworld, and this page asks for world-46.wsworld/);
});

test('red: like.ts ends with the zone in its words, and never listens', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'like.ts'), '0', page, folder({ 'world.wsworld': OLD, 'village.wshard': zone(2) })], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the page would refuse them:\n {2}village.wshard is 02020202/);
  assert.doesNotMatch(r.stdout, /serves/);
});

test('a list of kinds is only for a page that was built with its number', () => {
  const kinds = (by: bigint) => { const b = Buffer.alloc(32); b.writeBigUInt64LE(by, 8); return b; };
  // The two lists between which a page was weighed wrongly on 26 December 2026. The second is below zero in wasm.
  const [was, is] = [8714351552216239483n, 15244618815021549379n], built = folder({ 'client_bg.wasm': Buffer.concat([Buffer.from([1, 0x42]), inCode(is), Buffer.from([2])]) });
  assert.equal(strangeKinds(built, folder({ 'world.kinds': kinds(is) })), '');
  assert.match(strangeKinds(built, folder({ 'world.kinds': kinds(was) })), /made by other code/);
  assert.match(strangeKinds(built, folder({})), /isn't there/);
});

test('zones without their tables are named, and a page looks for them under its own names', () => {
  const zones = { 'village.wshard': zone(2), 'glowfen.wshard': zone(7) }, none = Buffer.alloc(0), at = folder({ 'page.html': Buffer.from('<meta name="made" content="-45">') });
  const names = (files: Record<string, Buffer>) => withoutTables(at, folder(files)).map((w) => w.split(' ')[0]);
  assert.deepEqual(names({ 'world.wsworld': NEW, ...zones, 'village.tables': none, 'glowfen.tables': none }), []);
  // As 47 was weighed beside 48: its world and its zones, and of one zone only the tables of the next release.
  const both = { 'world-45.wsworld': NEW, 'world-48.wsworld': NEW, ...zones, 'glowfen-45.tables': none, 'glowfen-48.tables': none, 'village-48.tables': none };
  assert.deepEqual(names(both), ['village']);
  assert.deepEqual(names({ ...both, 'village-45.tables': none }), []);
});

test('plainer files for phones go out with a world of their own, and only whole', () => {
  const none = Buffer.alloc(0), zones = { 'village.wshard': zone(2), 'glowfen.wshard': zone(7) }, LEAN = world({ village: 5, glowfen: 7 });
  const laid = (files: Record<string, Buffer>) => { const at = folder(zones), lean = join(at, 'lean'); mkdirSync(lean); for (const [name, b] of Object.entries(files)) writeFileSync(join(lean, name), b); return at; };
  const all = { 'world.wsworld': LEAN, 'world.kinds': none, 'village.wshard': zone(5), 'village.tables': none };
  assert.deepEqual(leanOf(folder(zones)), []);
  assert.deepEqual(leanOf(laid(all)), Object.keys(all));
  assert.deepEqual(leanOf(laid({ ...all, 'village.floor': none })), [...Object.keys(all), 'village.floor']);
  assert.throws(() => leanOf(laid({ ...all, 'village.wshard': zone(6) })), /village.wshard is 06060606/);
  assert.throws(() => leanOf(laid({ ...all, 'world.wsworld': world({ village: 5, glowfen: 8 }) })), /glowfen.wshard is 07070707/);
  const { 'village.tables': _, ...cut } = all;
  assert.throws(() => leanOf(laid(cut)), /lacks village.tables/);
  // Online they lie beside the others.
  // Where somebody lives, phones need ways of their own: those of the whole zone aren't taken for the plainer one.
  const lived = laid(all); writeFileSync(join(lived, 'world.ways'), none);
  assert.throws(() => leanOf(lived), /lacks world.ways/);
  writeFileSync(join(lived, 'lean/world.ways'), none);
  assert.deepEqual(leanOf(lived), [...Object.keys(all), 'world.ways']);
  const online = { 'world-45.wsworld': NEW, 'lean_world-45.wsworld': LEAN, ...zones };
  assert.deepEqual(misfits(folder({ ...online, 'lean_village.wshard': zone(5) }), 'world-45.wsworld lean_world-45.wsworld'), []);
  assert.deepEqual(misfits(folder({ ...online, 'lean_village.wshard': zone(6) }), 'world-45.wsworld lean_world-45.wsworld'), ['lean_village.wshard is 06060606, and lean_world-45.wsworld was made with 05050505']);
});

test('the file of a phone that packs is looked for as params.rs does it: its own, the plainer one, the one for everybody', () => {
  const none = Buffer.alloc(0), all = { 'village.wshard': zone(2), 'glowfen.wshard': zone(7), 'moor.wshard': zone(9) };
  const PLAIN = world({ village: 5, glowfen: 6, moor: 9 }), PACKED = world({ village: 4, glowfen: 6, moor: 9 });
  const plain = { 'world.wsworld': PLAIN, 'world.kinds': none, 'village.wshard': zone(5), 'village.tables': none, 'glowfen.wshard': zone(6), 'glowfen.tables': none };
  const packed = { 'world.wsworld': PACKED, 'world.kinds': none, 'village.wshard': zone(4), 'village.tables': none };
  const laid = (phone: Record<string, Buffer>, lean: Record<string, Buffer> = plain) => {
    const at = folder(all);
    for (const [name, files] of Object.entries({ lean, phone })) { mkdirSync(join(at, name)); for (const [n, b] of Object.entries(files)) writeFileSync(join(at, name, n), b); }
    return at;
  };
  // The village has a file of its own for such a phone, Glowfen only a plainer one, and the moor one for everybody.
  assert.deepEqual(leanOf(laid(packed), 'world', 'phone'), Object.keys(packed));
  assert.throws(() => leanOf(laid({ ...packed, 'village.wshard': zone(3) }), 'world', 'phone'), /phone\/village.wshard is 03030303/);
  // Neither another plainer file nor the one for everybody passes for it, and the plainer world takes nothing from here.
  assert.throws(() => leanOf(laid(packed, { ...plain, 'glowfen.wshard': zone(8) }), 'world', 'phone'), /lean\/glowfen.wshard is 08080808/);
  assert.throws(() => leanOf(laid({ ...packed, 'world.wsworld': world({ village: 4, glowfen: 7, moor: 9 }) }), 'world', 'phone'), /lean\/glowfen.wshard is 06060606/);
  assert.deepEqual(leanOf(laid(packed)).sort(), Object.keys(plain).sort());
  // The same once they lie beside each other, as they go online.
  const names = 'world-45.wsworld lean_world-45.wsworld phone_world-45.wsworld', online = { 'world-45.wsworld': world({ village: 2, glowfen: 7, moor: 9 }), 'lean_world-45.wsworld': PLAIN,
    'phone_world-45.wsworld': PACKED, ...all, 'lean_village.wshard': zone(5), 'lean_glowfen.wshard': zone(6), 'phone_village.wshard': zone(4) };
  assert.deepEqual(misfits(folder(online), names), []);
  assert.deepEqual(misfits(folder({ ...online, 'phone_village.wshard': zone(3) }), names), ['phone_village.wshard is 03030303, and phone_world-45.wsworld was made with 04040404']);
  assert.deepEqual(misfits(folder({ ...online, 'lean_glowfen.wshard': zone(8) }), names).length, 2);
});
