// The one file that an author sends, and what is refused when it comes from somebody one doesn't know.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { bareWebp, foldersIn, LIST, openHandIn, refusedName, writeHandIn, type HandIn } from '../src/hand-in.ts';

const about = { slug: 'mill', sdk: '0.1.0', node: '24.18.1', pack: 'WSPACK1', cook: { by: 'cooked by 01234567', sha256: 'a'.repeat(64), options: [] as string[] } };
const files = (): Map<string, Uint8Array> => new Map(Object.entries({ 'mill.wspack': 'pack', 'mill.traits': 'traits 1\n', 'mill.wshard': 'zone', 'mill.map': 'map 1\n', 'menu/card.webp': 'x'.repeat(700), 'credits.txt': 'All mine.\n' }).map(([n, t]) => [n, Buffer.from(t)]));
const good = (): Buffer => writeHandIn(about, files());

/** One file of a plain tar, as anybody could write it. */
function entry(name: string, body: string | Uint8Array, kind = '0', link = ''): Buffer {
  const b = Buffer.from(body), h = Buffer.alloc(512); h.write(name, 0); h.write('0000644\0', 100); h.write(`${b.length.toString(8).padStart(11, '0')}\0`, 124); h.write('        ', 148); h.write(kind, 156); h.write(link, 157); h.write('ustar\x0000', 257, 'latin1');
  h.write(`${h.reduce((s, v) => s + v, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return Buffer.concat([h, b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
}
const tar = (...parts: Buffer[]): Buffer => gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
/** The good one with its list or its files changed, put together by hand. */
function forged(change: (list: HandIn, all: Map<string, Uint8Array>) => void, more: Buffer[] = []): Buffer {
  const all = files(), { list } = openHandIn(good()); change(list, all);
  return tar(entry(LIST, JSON.stringify(list)), ...[...all].map(([n, b]) => entry(n, b)), ...more);
}
const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

test('what goes in comes out, the list first, and the same twice', () => {
  const { list, files: out } = openHandIn(good());
  assert.deepEqual([...out].map(([n, b]) => [n, Buffer.from(b).toString()]), [...files()].map(([n, b]) => [n, Buffer.from(b).toString()]));
  assert.equal(list.form, 1); assert.deepEqual(list.files.map((f) => f.path), [...files().keys()]);
  assert.deepEqual(list.files.filter((f) => f.from === 'made from the pack').map((f) => f.path), ['mill.wshard']);
  assert.equal(list.files[0]!.sha256, sha(Buffer.from('pack')));
  assert.ok(good().equals(good())); assert.equal(gunzipSync(good()).toString('latin1', 0, LIST.length), LIST);
});

test('nothing in the archive says whose computer it was', () => {
  const head = gunzipSync(good()).subarray(0, 512);
  assert.equal(head.toString('latin1', 108, 124), '0000000\x000000000\0');         // numbers of owner and group
  assert.equal(head.toString('latin1', 136, 148), '00000000000\0');                    // the time
  assert.ok(head.subarray(265, 329).every((v) => v === 0));                            // their names
});

test('the files that the cook was told of go in, by their place in it', () => {
  const all = files().set('cook/held', Buffer.from('1 2 3\n'));
  assert.deepEqual(openHandIn(writeHandIn({ ...about, cook: { ...about.cook, options: ['rounded', 'held=cook/held'] } }, all)).list.cook.options, ['rounded', 'held=cook/held']);
  assert.throws(() => writeHandIn({ ...about, cook: { ...about.cook, options: ['held=cook/held'] } }, files()), /its file isn't here/);
  assert.throws(() => writeHandIn({ ...about, cook: { ...about.cook, options: ['held=/somewhere/else'] } }, all), /isn't known/);
});

test('a file that this form does not know is refused in plain words, on both sides', () => {
  assert.match(refusedName('mill.wslife', 'mill')!, /form 1 knows no file that ends in \.wslife/);
  assert.throws(() => writeHandIn(about, files().set('mill.wslife', Buffer.from('x'))), /knows no file that ends in \.wslife/);
  for (const name of ['menu/other.webp', 'pier.wspack', 'run.sh', 'cook/other', 'credits.txt/x']) assert.match(refusedName(name, 'mill')!, /no file of that name/);
  const extra = Buffer.from('x');
  assert.throws(() => openHandIn(forged((l, all) => { l.files.push({ path: 'mill.tables', bytes: 1, sha256: sha(extra), from: "the author's" }); all.set('mill.tables', extra); })), /knows no file that ends in \.tables/);
});

test('an archive that was changed on its way, or made to do harm, is refused', () => {
  assert.throws(() => openHandIn(Buffer.from('no archive')), /no \.tgz/);
  assert.throws(() => openHandIn(tar(entry('mill.wspack', 'pack'))), /has to come first/);
  assert.throws(() => openHandIn(forged((l) => { l.form = 2; })), /form 2, and this reads form 1/);
  assert.throws(() => openHandIn(forged((_, all) => { all.set('mill.wspack', Buffer.from('kcap')); })), /mill\.wspack isn't what the list says/);
  assert.throws(() => openHandIn(forged((_, all) => { all.delete('credits.txt'); })), /credits\.txt is in the list and not in the archive/);
  assert.throws(() => openHandIn(forged(() => {}, [entry('run.sh', 'x')])), /run\.sh isn't in the list/);
  assert.throws(() => openHandIn(forged(() => {}, [entry('mill.winds', '', '2', '/etc/passwd')])), /only plain files/);
  assert.throws(() => openHandIn(forged(() => {}, [entry('menu', '', '5')])), /only plain files/);
  for (const name of ['../out.txt', '/tmp/x', 'menu/../../x', 'a/b/c.txt', '.hidden']) assert.throws(() => openHandIn(forged(() => {}, [entry(name, 'x')])), /is no name for a file/, name);
  assert.throws(() => openHandIn(forged((l) => { l.files.push(l.files[0]!); })), /names a file twice/);
  const cut = gunzipSync(good()); assert.throws(() => openHandIn(gzipSync(cut.subarray(0, 1100))), /cut off/);
  cut[3]! ^= 1; assert.throws(() => openHandIn(gzipSync(cut)), /damaged/);
  assert.throws(() => openHandIn(gzipSync(Buffer.concat([gunzipSync(good()), Buffer.from('more')]))), /behind its last file/);
});

test('folders of a computer are found in texts and in the names of a pack', () => {
  assert.deepEqual(foldersIn(Buffer.from('{"name":"/Users/ann/zones/mill/bark.png"}')), ['/Users/ann/zones']);
  assert.deepEqual(foldersIn(Buffer.from('from /home/ann/zones')), ['/home/ann/zones']);
  assert.equal(foldersIn(Buffer.from(JSON.stringify({ name: 'C:\\Users\\ann\\bark.png' }))).length, 1);
  assert.deepEqual(foldersIn(Buffer.from('kept in /srv/mine/mill'), ['/srv/mine']), ['/srv/mine']);
  assert.deepEqual(foldersIn(Buffer.from('the road /home/ and textures/bark.png'), ['/srv/mine']), []);
});

test('a picture loses what cameras write beside it, and nothing else', () => {
  const chunk = (tag: string, body: Buffer): Buffer => { const h = Buffer.alloc(8); h.write(tag); h.writeUInt32LE(body.length, 4); return Buffer.concat([h, body, Buffer.alloc(body.length & 1)]); };
  const webp = (...parts: Buffer[]): Buffer => { const body = Buffer.concat(parts), h = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); h.writeUInt32LE(body.length + 4, 4); return Buffer.concat([h, body]); };
  const picture = chunk('VP8 ', Buffer.from('pixels!')), flags = (n: number): Buffer => chunk('VP8X', Buffer.from([n, 0, 0, 0, 1, 0, 0, 1, 0, 0]));
  assert.ok(webp(flags(0), picture).equals(Buffer.from(bareWebp(webp(flags(0x0c), picture, chunk('EXIF', Buffer.from('where it was')), chunk('XMP ', Buffer.from('who took it')))))));
  assert.ok(webp(picture).equals(Buffer.from(bareWebp(webp(picture)))));
  assert.throws(() => bareWebp(Buffer.from('\x89PNG')), /no WebP/);
});
