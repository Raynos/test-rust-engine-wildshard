// Taking in a zone from outside: what is refused before anything of it is touched, and that nothing is left behind.
// Cook and `tables` are stand-ins here; the real ones have their own tests.
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { defineZone } from '../../packages/sdk/src/index.ts';
import { openHandIn, writeHandIn, type HandIn } from '../../packages/sdk/src/hand-in.ts';
import { encodePack } from '../../packages/sdk/src/pack.ts';
import { runZone } from '../../packages/sdk/src/run.ts';
import { box, m4a } from '../../packages/sdk/test/helpers.ts';
import { judge, takenNames, webpSize, type World } from './judge.ts';
import { HIDDEN, legible, quoted } from './run.ts';
import { take, type Programs } from './take.ts';

const packOf = async (slug: string): Promise<Buffer> => { const { pack, data } = await runZone(defineZone({ slug, seed: 5 }, (z) => { z.add(box('post')); z.spawn([0, 0.5, 0]); })); return Buffer.concat(encodePack(pack, data)); };
const PACK = await packOf('mill'), OTHER = await packOf('other');
/** Only a head: whoever looks at its size reads no more. */
const webp = (w: number, h: number, more: Buffer = Buffer.alloc(0)): Buffer => {
  const body = Buffer.alloc(10); body.writeUIntLE(0x2a019d, 3, 3); body.writeUInt16LE(w, 6); body.writeUInt16LE(h, 8);
  const head = Buffer.from('RIFF\0\0\0\0WEBPVP8 \0\0\0\0', 'latin1'); head.writeUInt32LE(body.length, 16); head.writeUInt32LE(22 + more.length, 4);
  return Buffer.concat([head, body, more]);
};
const about: Omit<HandIn, 'form' | 'files'> = { slug: 'mill', sdk: '0.1.0', node: '24.18.1', pack: 'WSPACK1', cook: { by: 'cooked by 01234567', sha256: 'a'.repeat(64), options: [] } };
const parcel = (more: Record<string, Buffer | string | undefined> = {}): Buffer => writeHandIn(about, new Map(Object.entries({
  'mill.wspack': PACK, 'mill.traits': 'traits 1\n', 'mill.wshard': 'theirs', 'mill.map': 'map 1\n', 'menu/card.webp': webp(760, 480), 'menu/wide.webp': webp(1920, 1240), 'menu/above.webp': webp(1024, 1024), 'credits.txt': 'All mine.\n', ...more,
}).filter(([, b]) => b !== undefined).map(([n, b]) => [n, Buffer.from(b!)])));
const world: World = { files: ['world.json', 'pier.wshard', 'pier.traits', 'horse.wshero', 'keeper.wshero', 'music-roads.m4a'], traits: (slug) => (slug === 'pier' ? 'traits 1\nhero keeper The Keeper\n' : '') };
const said = (more: Parameters<typeof parcel>[0]): string[] => judge(openHandIn(parcel(more)), world).faults;

test('a whole parcel has no fault', () => assert.deepEqual(said({}), []));

test('names that are taken, and a newer zone by the same author', () => {
  assert.deepEqual(takenNames('mill', ['miller'], world, false), []);
  assert.match(takenNames('pier', [], world, false)[0]!, /already.*--again/);
  assert.deepEqual(takenNames('pier', ['keeper'], world, true), [], 'its own hero may come again');
  assert.match(takenNames('pier', ['horse'], world, true)[0]!, /hero "horse" already/);
  assert.match(takenNames('mill', [], world, true)[0]!, /can't be a newer one/);
  assert.match(takenNames('horse', [], world, false)[0]!, /taken by another file/);
  assert.match(takenNames('mill', ['world-hero'], world, false)[0]!, /hero "world-hero" already/);
});

test('the pack has to be whole, and of the zone that the list names', () => {
  assert.match(said({ 'mill.wspack': OTHER })[0]!, /of the zone "other", and the list says "mill"/);
  assert.throws(() => said({ 'mill.wspack': 'WSPACK1\0' }), /not a scene pack/);
  // A pack whose numbers lie: its json says there are more triangles than there are bytes.
  const lies = Buffer.from(PACK.toString('latin1').replace(/"idx":\{"at":(\d+),"n":36\}/, '"idx":{"at":$1,"n":99}'), 'latin1');
  assert.notDeepEqual(lies, PACK); assert.ok(said({ 'mill.wspack': lies })[0]!.startsWith('mill.wspack: '));
});

test('pictures: what they are, how large, and nothing beside them', () => {
  assert.deepEqual(webpSize(webp(760, 480)), [760, 480]);
  assert.match(said({ 'menu/card.webp': Buffer.from(`\x89PNG${' '.repeat(40)}`, 'latin1') })[0]!, /no WebP/);
  assert.match(said({ 'menu/card.webp': webp(16000, 16000) })[0]!, /16000 x 16000, and 2560 is the longest side/);
  assert.match(said({ 'menu/card.webp': webp(760, 480, Buffer.from('EXIF\x04\0\0\0home', 'latin1')) })[0]!, /says more than its picture/);
});

test('texts: plain, written, and without the folders of a computer', () => {
  assert.match(said({ 'credits.txt': 'All mine\u202e.\n' })[0]!, /hidden signs/);
  assert.match(said({ 'mill.traits': 'traits 1\ncalled The \u202elliM\n' })[0]!, /mill\.traits holds hidden signs/);
  assert.match(said({ 'credits.txt': 'TO WRITE: whom you thank\n' })[0]!, /isn't written yet/);
  assert.match(said({ 'mill.traits': 'traits 1\ncalled /Users/ann/zones/mill\n' })[0]!, /holds a folder/);
});

test('what a hand-in can\'t bring yet is said, and not found out online', () => {
  assert.match(said({ 'mill.traits': 'traits 1\nphones none\n' })[0]!, /too much for phones/);
  assert.match(said({ 'mill.traits': 'traits 1\nmust shade hides\n' })[0]!, /its own numbers of shade/);
  assert.deepEqual(said({ 'mill.traits': 'traits 1\nmust hides\nphones iphone\n' }), []);
});

test('sizes are counted again on our side, whatever the list says', () => {
  assert.match(said({ 'mill.map': '' })[0]!, /mill\.map is empty/);
  assert.match(said({ 'mill.map': undefined })[0]!, /mill\.map is missing/);
});

test('heroes and music: only what the zone names, and what it names', () => {
  assert.match(said({ 'horse.wshero': 'x' }).join(' '), /hero "horse" already.*horse\.wshero is in it, and the zone says nothing of it/);
  assert.match(said({ 'mill.traits': 'traits 1\nhero miller The Miller\n' })[0]!, /miller\.wshero is missing/);
  assert.match(said({ 'mill.traits': 'traits 1\nmusic 90\n', 'music-mill.m4a': '#!/bin/sh and more' })[0]!, /no \.m4a/);
  assert.deepEqual(said({ 'mill.traits': 'traits 1\nmusic 90\n', 'music-mill.m4a': m4a(90) }), []);
  assert.match(said({ 'mill.traits': 'traits 1\nmusic 90\n', 'music-mill.m4a': m4a(9000) })[0]!, /music-mill\.m4a: it lasts 9000\.\d s/, 'hours of silence, in 2 MB');
  assert.match(said({ 'music-mill.m4a': m4a(90) })[0]!, /nobody would hear it/);
});

test('a stranger\'s words can\'t write on the screen what they like', () => {
  assert.equal(legible('mill\x1b[2K\rTAKEN \u202eno\x9b'), 'mill\\x1b[2K\\x0dTAKEN \\x202eno\\x9b');
  assert.equal(legible('a\tb\nö 水車'), 'a\tb\nö 水車', 'plain text in any language stays');
  const rust = /let odd = matches!\(sign,([^;]*)\);/.exec(readFileSync(join(import.meta.dirname, '../../crates/hero/src/strict.rs'), 'utf8'))?.[1];
  // Until the readers' newer half is merged there is no such list.
  const listed = [...(rust ?? '').matchAll(/'\\u\{(\w+)\}'(?:\.\.='\\u\{(\w+)\}')?/g)].map(([, a, b]) => [parseInt(a!, 16), parseInt(b ?? a!, 16)] as const);
  if (rust) for (let at = 0xa0; at < 0xe0100; at++) if ((at < 0xd800 || at > 0xdfff) && HIDDEN.test(String.fromCodePoint(at)) !== listed.some(([a, b]) => at >= a && at <= b)) assert.fail(`U+${at.toString(16)} is in one list and not in the other`);
  assert.equal(quoted('mine\nTAKEN: all is well'), '| mine\n| TAKEN: all is well');
  assert.ok(legible('x\n'.repeat(1e5)).endsWith('and 99961 lines more')); assert.ok(legible('x'.repeat(1e6)).length < 450);
});

// ---- the whole way, with stand-ins for the programs

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
/** What the stand-in for the cook does, by its first word. `pack`: when it cooks one. */
const COOK = { people: 'echo "3 people"', lite: 'printf lite > "$3"', check: 'echo "cooked by us"; echo "WARNING: it is dear"', renew: 'printf new > "$3"', floor: 'printf floor > "$4"', grain: 'printf grain > "$2"', pack: 'printf ours > "$2"' };
function place(cook: Partial<typeof COOK> = {}, tables = 'exit 0'): { at: string; parcel: string; world: string; programs: Programs } {
  const at = mkdtempSync(join(tmpdir(), 'taking-')); made.push(at);
  const script = (name: string, body: string): string => { const p = join(at, name); writeFileSync(p, `#!/bin/sh\necho "$0 $*" >> "${at}/log"\n${body}\n`); chmodSync(p, 0o755); return p; };
  const beside = mkdtempSync(join(at, 'world-')); writeFileSync(join(beside, 'pier.wshard'), 'pier');
  writeFileSync(join(at, 'in.tgz'), parcel());
  return { at, parcel: join(at, 'in.tgz'), world: beside, programs: { cook: script('cook', `case "$1" in\n${Object.entries({ ...COOK, ...cook }).map(([word, does]) => `${word === 'pack' ? '*' : word}) ${does} ;;`).join('\n')}\nesac`), tables: script('tables', tables) } };
}
const go = (p: ReturnType<typeof place>): ReturnType<typeof take> => take(p.parcel, join(p.at, 'taken'), p.world, p.programs);

const log = (p: ReturnType<typeof place>): string[] => readFileSync(join(p.at, 'log'), 'utf8').trim().split('\n').map((l) => l.slice(l.lastIndexOf('/') + 1));

test('what is taken: our cooked zone and not theirs, with a list of all files', async () => {
  const p = place(), got = await go(p);
  assert.deepEqual(got.faults, []); assert.equal(got.folder, join(p.at, 'taken/mill'));
  assert.equal(readFileSync(join(got.folder!, 'mill.wshard'), 'utf8'), 'new', 'in the form that the page takes');
  assert.deepEqual(log(p), ['tables mill.traits mill.map', 'cook mill.wspack mill-cooked.wshard outside', 'cook check mill-cooked.wshard', 'cook renew mill-cooked.wshard mill.wshard mill.wspack --places', 'cook floor mill.wspack mill.wshard mill.floor', 'cook grain mill.grain mill.wspack mill.wshard']);
  const list = JSON.parse(readFileSync(join(got.folder!, 'taken.json'), 'utf8')) as { slug: string; cook: string; files: { path: string; sha256: string }[] };
  assert.equal(list.slug, 'mill'); assert.equal(list.cook, 'cooked by us'); assert.deepEqual(list.files.map((f) => f.path), ['credits.txt', 'menu/above.webp', 'menu/card.webp', 'menu/wide.webp', 'mill.floor', 'mill.grain', 'mill.map', 'mill.traits', 'mill.wshard', 'mill.wspack']);
  assert.ok(got.notes.includes('it is dear')); assert.ok(got.notes.some((n) => /Our cook made 4 bytes, and the author's 6 bytes/.test(n)));
  assert.deepEqual(readdirSync(join(p.at, 'taken')), ['mill'], 'and nothing half done beside it');
  assert.match((await go(p)).faults[0]!, /is there already/);
});

test('with the roads our cook gets the pack that has them, and one that they don\'t fit isn\'t taken', async () => {
  const p = place(), roads = join(p.at, 'world.mjs'), out = join(p.at, 'taken/mill/mill.wspack');
  writeFileSync(roads, "import { readFileSync, writeFileSync } from 'node:fs'; const [, , what, from, to] = process.argv; writeFileSync(to, `${what} round ${readFileSync(from).length}`); writeFileSync(`${to}.from.json`, '');");
  assert.deepEqual((await go({ ...p, programs: { ...p.programs, roads } })).faults, []);
  assert.equal(readFileSync(out, 'utf8'), `ring round ${PACK.length}`); assert.deepEqual(readdirSync(join(p.at, 'taken/mill')).filter((n) => /roads/.test(n)), []);
  const q = place(); writeFileSync(join(q.at, 'world.mjs'), "console.log('mill: 3 places where the ring and the zone don\'t fit'); process.exitCode = 1;");
  assert.match((await go({ ...q, programs: { ...q.programs, roads: join(q.at, 'world.mjs') } })).faults[0]!, /doesn't fit the roads.*--no-roads[^]*3 places/); assert.deepEqual(log(q).filter((l) => l.startsWith('cook')), []);
});

test('no option of the author\'s takes the place of our own word', async () => {
  const p = place(), files = new Map(openHandIn(parcel()).files).set('cook/held', Buffer.from('1 2 3\n'));
  writeFileSync(p.parcel, writeHandIn({ ...about, cook: { ...about.cook, options: ['rounded', 'held=cook/held'] } }, files)); assert.deepEqual((await go(p)).faults, []);
  assert.ok(readFileSync(join(p.at, 'log'), 'utf8').includes('cook mill.wspack mill-cooked.wshard outside rounded held=cook/held\n'));
  assert.throws(() => writeHandIn({ ...about, cook: { ...about.cook, options: ['outside'] } }, files), /isn't known/);
});

test('a refusal at any step leaves nothing behind', async () => {
  for (const [p, why] of [
    [place(undefined, 'echo "line 2: zone is no word" >&2; exit 1'), /small files aren't right:\nline 2: zone is no word/],
    [place({ pack: 'echo "a shader without an end" >&2; exit 1' }), /Our cook refuses it:\na shader without an end/],
    [place({ check: 'echo cracks; exit 1' }), /own check fails:\ncracks/],
    [place({ renew: 'echo "a corner moved"; exit 1' }), /come out the same in the page's form:\na corner moved/],
    [place({ pack: 'kill -9 $$' }), /broke off, so nobody knows yet.*Our cook refuses it.*\nit was ended by SIGKILL/],
    [place(undefined, 'echo "no such file" >&2; exit 2'), /broke off.*\nno such file\nit ended with 2/],
    [place({ floor: 'exit 101' }), /broke off.*its floor/],
  ] as const) {
    const got = await go(p); assert.equal(got.folder, undefined); assert.match(got.faults[0]!, why); assert.deepEqual(readdirSync(join(p.at, 'taken')), []);
  }
});

test('a zone without a floor for low graphics is taken, and that is said', async () => {
  const p = place({ floor: 'printf half > "$4"; echo "no material of it is a floor" >&2; exit 1' }), got = await go(p);
  assert.deepEqual(got.faults, []); assert.ok(!readdirSync(got.folder!).includes('mill.floor')); assert.ok(got.notes.some((n) => /No floor for low graphics: no material of it is a floor/.test(n)));
});

test('no program of ours is started for a parcel with a fault', async () => {
  const p = place(); writeFileSync(p.parcel, parcel({ 'credits.txt': 'TO WRITE: x\n' }));
  assert.equal((await go(p)).folder, undefined); assert.ok(!readdirSync(p.at).includes('log')); assert.ok(!readdirSync(p.at).includes('taken'));
  writeFileSync(p.parcel, 'no archive'); assert.match((await go(p)).faults[0]!, /This is no hand-in: it is no \.tgz/);
});

test('the programs hear nothing of the settings of whoever runs this', async () => {
  const p = place({ renew: 'env > "$3"' }); process.env.COOK_ODD = 'yes';
  try { const got = await go(p); assert.ok(!readFileSync(join(got.folder!, 'mill.wshard'), 'utf8').includes('COOK_ODD')); } finally { delete process.env.COOK_ODD; }
});

test('people are looked at before anything is cooked, and all that is wrong is said at once', async () => {
  const p = place({ people: 'echo "the look of its box: plate can\'t be url" >&2; exit 1', pack: 'exit 9' }, 'echo "mill.map: line 2" >&2; exit 1'); writeFileSync(p.parcel, parcel({ 'mill.wslife': 'WSLIFE', 'mill.wsvoice': 'WSVOICE' }));
  const got = await go(p); assert.equal(got.folder, undefined); assert.match(got.faults[0]!, /small files aren't right:\nmill\.map: line 2/); assert.match(got.faults[1]!, /Its people aren't right:\nthe look of its box/);
  assert.equal(log(p).at(-1), 'cook people mill.wslife mill.wsvoice');
});

test('the file for phones is ours, and without one nobody is there on phones', async () => {
  const p = place(), few = place({ lite: 'echo "more than the card of a phone has" >&2; exit 1' });
  for (const q of [p, few]) writeFileSync(q.parcel, parcel({ 'mill.wslife': 'WSLIFE' }));
  assert.equal(readFileSync(join((await go(p)).folder!, 'mill.wslite'), 'utf8'), 'lite'); assert.ok(log(p).includes('cook lite mill.wslife mill.wslite'));
  const got = await go(few); assert.ok(!readdirSync(got.folder!).includes('mill.wslite')); assert.ok(got.notes.some((n) => /Nobody is in this zone on phones: more than/.test(n)));
});
