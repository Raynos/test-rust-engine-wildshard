// The zone that `wshard new` makes is handed in and taken in, and then the layout of a world finds it, with no other file touched.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { type Files, writeHandIn } from '../../../packages/sdk/src/hand-in.ts';
import { writePack } from '../../../packages/sdk/src/pack.ts';
import { buildZone } from '../../../packages/sdk/src/run.ts';
import { layDown, named, takeIn, type Places } from '../take-in.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
/** WSHARD_COOK=<a built cook> cooks for real. Without it a stand-in copies the pack and says yes. */
const COOK = process.env.WSHARD_COOK;
const STAND_IN = '#!/bin/bash\ncase $1 in check|lite) ;; *) { echo cooked; cat "$1"; } > "$2" ;; esac\n';

async function mill(): Promise<{ top: string; places: Places; files: Map<string, Uint8Array>; pack: (files: Files, slug?: string) => Uint8Array }> {
  // In the repo, so that the zone finds the SDK as a new one does.
  const top = mkdtempSync(join(ROOT, 'packages/sdk/test/.taken-')), zones = join(top, 'zones'), out = join(top, 'out'), head = join(top, 'world.head'), cook = COOK ?? join(top, 'cook');
  for (const f of [zones, out, join(top, 'mill')]) mkdirSync(f);
  if (!COOK) { writeFileSync(cook, STAND_IN); chmodSync(cook, 0o755); }
  writeFileSync(head, 'world 1\nhome village\nmusic roads 109\nhero spirit\nhero rook\n');
  const source = readFileSync(join(ROOT, 'packages/sdk/template/zone.ts.txt'), 'utf8').replaceAll("'@engine2/sdk'", "'../../../src/index.ts'").replaceAll('SLUG', 'mill');
  writeFileSync(join(top, 'mill/zone.ts'), source);
  const built = await buildZone(join(top, 'mill/zone.ts')), at = join(top, 'mill.wspack'), slug = built.pack.zone.slug;
  writePack(at, built.pack, built.data);
  const files = new Map<string, Uint8Array>([[`${slug}.wspack`, readFileSync(at)], [`${slug}.traits`, Buffer.from(built.traits!)], [`${slug}.map`, Buffer.from('map 1\n')], ['credits.txt', Buffer.from('All of it is my own.\n')]]);
  execFileSync(cook, [at, join(top, 'mill.wshard')]); files.set(`${slug}.wshard`, readFileSync(join(top, 'mill.wshard')));
  for (const p of ['card', 'wide', 'above']) files.set(`menu/${p}.webp`, readFileSync(join(ROOT, 'zones/village/menu', `${p}.webp`)));
  const pack = (files: Files, name = slug): Uint8Array => writeHandIn({ slug: name, sdk: '0.1.0', node: '24', pack: 'WSPACK1', cook: { by: 'cooked by a test', sha256: '0'.repeat(64), options: [] } }, files);
  return { top, places: { zones, out, head, cook }, files, pack };
}

test('a parcel is taken in, and a layout finds the zone', async () => {
  const { top, places, files, pack } = await mill();
  try {
    const slug = [...files.keys()][0]!.replace('.wspack', '');
    files.set(`${slug}.traits`, Buffer.from(`${Buffer.from(files.get(`${slug}.traits`)!).toString()}hero miller The Miller\nmount dragon like ship\n`));
    files.set('miller.wshero', Buffer.from('a body')); files.set('dragon.wshero', Buffer.from('another'));
    const taken = takeIn(pack(files), places);
    assert.deepEqual([readdirSync(places.out), readdirSync(places.zones)], [[], []], 'checking writes nothing');
    layDown(taken, places);
    assert.deepEqual(readdirSync(places.out).sort(), ['dragon.wshero', 'miller.wshero', ...['map', 'traits', 'wshard', 'wspack'].map((e) => `${slug}.${e}`)].sort());
    assert.deepEqual(readdirSync(join(places.zones, slug), { recursive: true }).sort(), ['credits.txt', 'hand-in.json', 'menu', 'menu/above.webp', 'menu/card.webp', 'menu/wide.webp']);
    assert.equal(readFileSync(places.head, 'utf8'), 'world 1\nhome village\nmusic roads 109\nhero spirit\nhero rook\nhero miller\nmount dragon\n');
    // The next version of the same zone may take the place of this one, and changes no number.
    const head = readFileSync(places.head, 'utf8');
    layDown(takeIn(pack(files), places), places); assert.equal(readFileSync(places.head, 'utf8'), head);

    // Five kinds that differ only by name are a world, and this is one of them.
    const kinds = [slug, 'a', 'b', 'c', 'd'];
    for (const k of kinds.slice(1)) cpSync(join(places.out, `${slug}.wspack`), join(places.out, `${k}.wspack`));
    execFileSync(process.execPath, [join(ROOT, 'tools/world/world.ts'), 'layout', join(top, 'layout.json'), '--size', '5', '--kinds', kinds.join(), '--middle', slug, '--packs', places.out, '--ending', '', '--no-trailer'], { stdio: 'pipe' });
    assert.ok(readFileSync(join(top, 'layout.json'), 'utf8').includes(`${slug}.wshard`));
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('what is wrong or belongs to somebody else is refused, and nothing is written', async () => {
  const { top, places, files, pack } = await mill();
  try {
    const slug = [...files.keys()][0]!.replace('.wspack', ''), traits = Buffer.from(files.get(`${slug}.traits`)!).toString();
    const refused = (change: Record<string, string | null>, why: RegExp): void => {
      const own = new Map(files);
      for (const [path, text] of Object.entries(change)) if (text === null) own.delete(path); else own.set(path, Buffer.from(text));
      assert.throws(() => takeIn(pack(own), places), why);
      assert.deepEqual([readdirSync(places.out), readdirSync(places.zones).filter((z) => z !== slug)], [[], []]);
    };
    refused({ [`${slug}.traits`]: `${traits}hero rook Rook\n`, 'rook.wshero': 'x' }, /there is a rook in the world already/);
    refused({ [`${slug}.traits`]: `${traits}hero miller Miller\n` }, /miller\.wshero is missing/);
    refused({ 'miller.wshero': 'x' }, /the zone says nothing of it/);
    refused({ [`${slug}.traits`]: `${traits}zone village\n` }, /words of another zone/);
    refused({ 'menu/card.webp': null }, /menu\/card\.webp is missing/);
    assert.throws(() => pack(new Map([...files, [`${slug}.wslite`, Buffer.from('x')]])), /knows no file that ends in \.wslite/);     // it is made here
    mkdirSync(join(places.zones, slug)); writeFileSync(join(places.zones, slug, 'zone.ts'), '');
    refused({}, /has the source of a zone of this name/);
    assert.ok(!existsSync(join(places.zones, slug, 'hand-in.json')));
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('a new name comes behind the others of its kind', () => {
  assert.equal(named('world 1\nhero spirit\nmusic roads 1\n', ['elf'], ['dragon', 'cat']), 'world 1\nhero spirit\nhero elf\nmount dragon\nmount cat\nmusic roads 1\n');
  assert.equal(named('world 1\nhero spirit\nmount cat\n', ['elf', 'spirit'], ['cat', 'dragon']), 'world 1\nhero spirit\nhero elf\nmount cat\nmount dragon\n');
});
