import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LAMPS, FIELDS, FILES, limits, SHADERS, SPACES, TABLES, TEXTURE, THINGS, unfitSlug, warnings, type HandedIn } from '../src/limits.ts';
import { SLUG } from '../src/author.ts';
import { BESIDE } from '../src/hand-in.ts';
import type { OpenPack } from '../src/read.ts';

/** Only what `limits` looks at. */
const zone = (more: object = {}, slug = 'mill'): OpenPack => ({ pack: { zone: { slug }, materials: [], lights: [], live: [], spaces: [{}], textures: [], meshes: [], fields: [], ...more } }) as unknown as OpenPack;
const parcel = (more: Record<string, number> = {}): HandedIn[] => Object.entries({
  'hand-in.json': 900, 'mill.wspack': 5e6, 'mill.wshard': 1e6, 'mill.traits': 40, 'mill.map': 3000, 'menu/card.webp': 4e4, 'menu/wide.webp': 1e5, 'menu/above.webp': 5e4, ...more,
}).filter(([, bytes]) => bytes >= 0).map(([path, bytes]) => ({ path, bytes }));
const field = (more: object = {}): object => ({ name: 'grass', w: 501, h: 501, step: 1, perM2: 45, ...more });

test('a zone that brings all and costs little hears nothing', () => {
  assert.deepEqual(limits(parcel(), zone()), []);
  assert.deepEqual(limits(parcel({ 'credits.txt': 300, 'mill.winds': 700, 'heroes/miller.wshero': 2e6, 'mill.m4a': 1.4e6, 'cook/held.txt': 50 }), zone({ fields: Array(8).fill(field()) }), 'traits 1\nhero miller Miller\nmusic 96.5\n'), []);
});

test('what is too big says by how much, and what to do', () => {
  assert.deepEqual(limits(parcel({ 'mill.wshard': 84.2e6 }), zone()), ['mill.wshard has 84.2 MB, and 80.0 MB is the most, so it has to lose 4.2 MB. `wshard inspect` lists what the pack holds. Triangles and points cost the most: place copies, and give fine detail to shaders.']);
  assert.deepEqual(limits(parcel({ 'mill.wshard': FILES.wshard }), zone()), [], 'exactly the most is allowed');
  assert.deepEqual(limits(parcel(), zone({ materials: Array(900).fill({}) })), ['Materials: 900, and 834 is the most, so 66 too many. Let things share a material, and put what differs into their colours.']);
});

test('from 40 MB on a zone is warned of, with its largest things, and not refused', () => {
  const mesh = (name: string, triangles: number): object => ({ name, idx: { at: 0, n: triangles * 3 } });
  const open = zone({ meshes: [mesh('wall', 2000), mesh('roof', 5000), mesh('cup', 10), mesh('oak', 1990), mesh('wall', 1000)] }), at = (mb: number): HandedIn[] => parcel({ 'mill.wshard': mb * 1e6 });
  assert.deepEqual(warnings(at(52), open), ['Players load 52 MB for this zone. 24 is what we aim for. Most of its triangles are in: roof (5,000, 50%), wall (3,000, 30%), oak (1,990, 20%).']);
  assert.deepEqual(limits(at(52), open), []); assert.deepEqual(warnings(at(39.9), open), []); assert.equal(warnings(at(40), open).length, 1);
});

test('only the world\'s layout gives a zone more than 80 MB, and never more than 150', () => {
  const said = (mb: number, wshard?: number): string[] => limits(parcel({ 'mill.wshard': mb * 1e6 }), zone(), '', wshard);
  assert.equal(said(120).length, 1); assert.deepEqual(said(120, 150e6), []);
  assert.match(said(120, 100e6)[0]!, /100\.0 MB is the most, so it has to lose 20\.0 MB/);
  assert.match(said(160, 900e6)[0]!, /150\.0 MB is the most/);
  assert.deepEqual(said(79, 10e6), [], 'a small number takes nothing away');
});

test('what is missing is named, also what the zone itself speaks of', () => {
  assert.deepEqual(limits(parcel({ 'mill.map': -1, 'menu/card.webp': -1 }), zone()).map((s) => s.split('. ')[0]), ['mill.map is missing', 'menu/card.webp is missing']);
  // Without a card in the menu it needs no picture for one.
  assert.deepEqual(limits(parcel({ 'menu/card.webp': -1 }), zone(), 'traits 1\nmenu none\n'), []);
  const said = limits(parcel(), zone(), 'traits 1\nhero miller Miller\nmusic 96.5\n');
  assert.equal(said.length, 2); assert.match(said[0]!, /^miller\.wshero is missing, and the zone says that miller lives there/); assert.match(said[1]!, /^The music is missing/);
});

test('words that would speak for another zone are refused', () => {
  const said = (traits: string): string[] => limits(parcel(), zone(), traits);
  assert.deepEqual(said('traits 1\ncalled The Zone Mill\nzones 3\n'), []);
  for (const line of ['zone village', ' zone village', 'zone']) assert.match(said(`traits 1\ncalled Mill\n${line}\ntraits 1\nshade 2\n`)[0]!, /^mill\.traits has a line that begins with "zone"/);
});

test('music and heroes need a line in credits.txt', () => {
  const said = (more: Record<string, number>): string[] => limits(parcel(more), zone());
  const both = said({ 'mill.m4a': 1e6, 'heroes/miller.wshero': 2e6 });
  assert.equal(both.length, 1); assert.match(both[0]!, /^credits\.txt is missing, and mill\.m4a, heroes\/miller\.wshero need a source and a licence there\. .* such as: mill\.m4a: "Name of the work" by its maker, https:.*CC BY 4\.0\.$/);
  const empty = said({ 'heroes/miller.wshero': 2e6, 'credits.txt': 0 });
  assert.equal(empty.length, 1); assert.match(empty[0]!, /^credits\.txt is empty, and heroes\/miller\.wshero needs a source/);
  assert.deepEqual(said({ 'mill.m4a': 1e6, 'credits.txt': 80 }), []);
  assert.deepEqual(said({ 'credits.txt': 0 }), ['credits.txt is empty. Write whom the zone thanks, or leave the file out.']);
});

test('what no zone brings is refused, and so is another zone\'s file, an empty one and one that is there twice', () => {
  const first = (more: Record<string, number>): string => limits(parcel(more), zone())[0]!;
  assert.match(first({ 'zone.ts': 10 }), /^zone\.ts is no file that a zone brings/);
  assert.match(first({ 'barn.winds': 10 }), /own files are called mill/);
  assert.match(first({ 'mill.tables': 10 }), /^mill\.tables is no file/);
  assert.equal(first({ wspack: 10 }), 'wspack is no file that a zone brings. Leave it out.');
  assert.match(first({ 'mill.winds': 0 }), /^mill\.winds is empty/);
  assert.match(limits([...parcel(), { path: 'mill.map', bytes: 5 }], zone())[0]!, /^mill\.map is there twice/);
  assert.match(limits(parcel(), zone({}, 'm'.repeat(33)))[0]!, /has 33 letters, and 32 is the most/);
});

test('meadows: how many, how fine, how dense, and all of their maps together', () => {
  const of = (...fields: object[]): string[] => limits(parcel(), zone({ fields }));
  assert.match(of(field({ w: 4096, h: 100, step: .5 }))[0]!, /is 4096 x 100 samples, and 2,048 is the longest side\. Set its samples 1\.00 m apart instead of 0\.5 m/);
  assert.match(of(field({ perM2: 300 }))[0]!, /300 plants in a square metre, and 256/);
  assert.deepEqual(of(...Array(11).fill(field())), [], '32 blocks each');
  assert.match(of(...Array(12).fill(field()))[0]!, /384, and 381 is the most, so 3 too many/);
  assert.match(of(...Array(33).fill(field({ w: 2, h: 2 })))[0]!, /^Fields of plants: 33/);
  assert.match(limits(parcel(), zone({ textures: [{ name: 'bark', w: 9000, h: 10 }] }))[0]!, /"bark" is 9000 x 10/);
});

test('who lives in the zone comes along, with their voices', () => {
  const all = { 'mill.wslife': FILES.wslife, 'mill.wslite': FILES.wslite, 'mill.wsvoice': FILES.wsvoice, 'credits.txt': 300 };
  assert.deepEqual(limits(parcel(all), zone()), []);
  for (const e of ['wslife', 'wslite', 'wsvoice'] as const) assert.match(limits(parcel({ ...all, [`mill.${e}`]: FILES[e] + 1 }), zone()).join('\n'), new RegExp(`^mill\\.${e} has [\\d.]+ MB, and ${FILES[e] / 1e6}\\.0 MB is the most[^\n]*$`));
  assert.match(limits(parcel({ 'mill.wslite': 9 }), zone()).join('\n'), /^mill\.wslite is there, and mill\.wslife isn't/);
  assert.match(limits(parcel({ 'mill.wslife': 9, 'mill.wsvoice': 9, 'credits.txt': 0 }), zone()).join('\n'), /credits\.txt is empty, and mill\.wsvoice needs a source and a licence/);
});

test('every file that an archive can hold has a size, and the other way round', () => {
  const [own, others] = [Object.keys(FILES).filter((k) => !k.includes('.')), ['m4a', 'wshero']];
  // The people's file for phones lies there too, and whoever takes a zone in makes it.
  assert.deepEqual(own.filter((k) => !others.includes(k)).sort(), [...BESIDE, 'wslite'].sort());
});

test('a zone has no more loose things than the server keeps in step', () => {
  const said = (many: number): string[] => limits(parcel({ 'mill.loose': 3000 }), zone(), '', 0, `loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 40\n${'at 1 0 1 0 0 0 1 1\n'.repeat(many)}`);
  assert.deepEqual(said(THINGS), []);
  assert.match(said(THINGS + 1)[0]!, /^Things that can be pushed over: 65, and 64 is the most, so 1 too many/);
  assert.equal(THINGS, Number(/MOST_THINGS: usize = (\d+)/.exec(readFileSync(join(import.meta.dirname, '../../../crates/net/src/things.rs'), 'utf8'))?.[1]));
});

test('a zone has no more lamps than its share of the table, and the picture looks at all of them', () => {
  assert.deepEqual(limits(parcel(), zone({ lights: Array(LAMPS).fill({}) })), []);
  assert.match(limits(parcel(), zone({ lights: Array(LAMPS + 44).fill({}) }))[0]!, /^The zone has 878 lamps, and 834 is the most: 44 too many\. Join lamps/);
  const shader = (name: string): string => readFileSync(join(import.meta.dirname, '../../../crates/gpu/src/wgsl', name), 'utf8');
  assert.doesNotMatch(shader('cull.wgsl'), /min\(lamps, \d+u\)/, 'cull.wgsl has no limit of its own');
  assert.ok(LAMPS <= Number(/const LAMPS_AHEAD = (\d+)u;/.exec(shader('world.wgsl'))?.[1]), 'and the last lamp of a zone can stand behind the first');
});

test('the numbers are the engine\'s own', () => {
  const rust = (path: string): string => readFileSync(join(import.meta.dirname, '../../../crates', path), 'utf8'), number = (text: string, what: RegExp): number => Number(what.exec(text)?.[1]?.replaceAll('_', ''));
  const list = rust('format/src/limits.rs'), field = rust('format/src/field.rs'), free = number(list, /const FREE: u32 = (\d+)/), usable = (n: number): number => n - Math.floor(n / free);
  const most = (name: string): number => number(list, new RegExp(`pub const ${name}: Limit = \\w+\\("[^"]+", ([\\d_]+)\\);`));
  const share = (name: string): number => Math.floor(usable(most(name)) / 9);
  assert.deepEqual(TABLES, { materials: share('MATERIALS'), live: share('LIVE') });
  assert.equal(SHADERS, Math.floor(usable(number(list, /SHADERS: Limit = four\("[^"]+", (\d+)\)/)) / 4));
  assert.equal(FIELDS.blocks, Math.floor(usable(most('MAP_BLOCKS')) / 2));
  assert.equal(LAMPS, share('LAMPS'));
  assert.ok(FIELDS.many <= most('FIELDS') / 4 && SPACES <= share('SPACES'), 'what an author may have always fits');
  // Nobody has a list of their own: the page and the cook take theirs from there.
  assert.doesNotMatch(/BUDGETS: Needs = \[([\s\S]*?)\n\];/.exec(rust('client/src/needs.rs'))![1]!, /\d{2}/);
  assert.match(rust('cook/src/needs.rs'), /use format::limits::LIMITS;/);
  assert.equal(FIELDS.many, number(field, /MAX_FIELDS: usize = (\d+)/)); assert.equal(FIELDS.side, number(field, /MAX_SIDE: u32 = (\d+)/));
  assert.equal(FIELDS.perM2, number(field, /MAX_PLANTS: u32 = ([\d_]+)/) / number(field, /TILE: f32 = ([\d.]+)/) ** 2);
  assert.deepEqual([...FIELDS.block], /FIELD_BLOCK: \[u32; 2\] = \[(\d+), (\d+)\]/.exec(rust('gpu/src/rows.rs'))!.slice(1).map(Number));
  const pack = rust('cook/src/wspack.rs'); assert.equal(TEXTURE, number(pack, /t\.w > (\d+)/)); assert.equal(SPACES, number(pack, /of them; 1 to (\d+) allowed/));
  assert.equal(SLUG, number(rust('format/src/world.rs'), /name: \[u8; (\d+)\]/) - 1 - '.wshard'.length);
});

test('no zone is called what a file of another zone, or of the world, may be called online', async () => {
  for (const [slug, why] of [['mill-50', /such as "mill50"/], ['mill-441', /with -441/], ['mill-123456789', /such as "mill123456789"/], ['mill-wide', /another zone/], ['mill-missing', /another zone/], ['above-mill', /another zone/], ['world', /world's own names/], ['music-roads', /world's own names/], ['client', /world's own names/], ['begin', /world's own names/], ['names', /world's own names/], ['lean', /world's own names/], ['m'.repeat(SLUG + 1), /33 letters/]] as const) { assert.match(unfitSlug(slug) ?? '', why, slug); assert.match(limits(parcel(), zone({}, slug))[0]!, why, slug); }
  for (const slug of ['mill', 'mill50', 'mill-5', 'mill-2024', 'mill-v2', 'worldly-mill', 'wide-mill', 'the-mill-above']) assert.equal(unfitSlug(slug), undefined, slug);
  // What tools/pages takes apart stays whole for every name that is let through.
  const { plain } = await import('../../../tools/pages/names.ts'), files = (slug: string): string[] => ['tables', 'floor', 'wslife', 'wslite', 'wsvoice'].map((e) => `${slug}.${e}`);
  for (const f of ['mill5', 'mill-5', 'mill-2024', 'mill-v2'].flatMap(files)) assert.equal(plain(f), f); for (const f of ['mill-50', 'mill-441', 'mill-123456789'].flatMap(files)) assert.notEqual(plain(f), f);
});

test('people and their voices: how large, together, and whose they are', () => {
  assert.deepEqual(limits(parcel({ 'mill.wslife': 5e6, 'mill.wsvoice': 3e6, 'credits.txt': 90 }), zone()), []);
  assert.match(limits(parcel({ 'mill.wslife': 5.4e6 }), zone())[0]!, /^mill\.wslife has 5\.4 MB, and 5\.0 MB is the most/);
  assert.match(limits(parcel({ 'mill.wslife': 1e6, 'mill.wsvoice': 1e6 }), zone())[0]!, /^credits\.txt is missing, and mill\.wsvoice needs a source and a licence/);
  assert.match(limits(parcel({ 'mill.wsvoice': 1e6, 'credits.txt': 90 }), zone())[0]!, /^mill\.wsvoice is there, and mill\.wslife isn't/);
});
