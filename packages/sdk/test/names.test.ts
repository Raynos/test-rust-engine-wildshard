// What a zone, its hero and its mounts may be called, and how those find the name who only have the folder.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { defineZone } from '../src/index.ts';
import { heroPlaces, sayCalled, slugOf } from '../src/run.ts';
import { TAKEN, Traits } from '../src/traits.ts';
import { MOUNTS } from '../src/winds.ts';

const top = mkdtempSync(join(tmpdir(), 'names-')), here = import.meta.dirname;
after(() => rmSync(top, { recursive: true, force: true }));
const none = (): void => {};

test('no name that the page has for itself, and none that is too long', () => {
  for (const name of TAKEN) assert.throws(() => new Traits().hero(name), /spirit is on the roads|every zone uses/, name);
  assert.throws(() => new Traits().mount('moves', { like: 'horse' }), /every zone uses/);
  new Traits().hero('miller');
  for (const slug of ['world', 'roads']) assert.throws(() => defineZone({ slug }, none), /belong to no zone/);
  assert.throws(() => defineZone({ slug: 'm'.repeat(33) }, none), /33 letters, and 32 is the most/);
  defineZone({ slug: 'm'.repeat(32) }, none);
  const rust = readFileSync(join(here, '../../../crates/client/src/steeds.rs'), 'utf8'), known = [...rust.matchAll(/url: "\.\/data\/([\w-]+)\.wshero"/g)].map((m) => m[1]!);
  assert.deepEqual(known.sort(), [...MOUNTS].sort(), 'the same mounts as the engine');
});

test('a zone is called as its code says, whatever stands in a comment or on its folder', async () => {
  const folder = join(top, 'my project'); mkdirSync(join(folder, 'menu'), { recursive: true });
  writeFileSync(join(folder, 'zone.ts'), "// once it was slug: 'old-name'\nconst name = ['har', 'bour'].join('');\nexport default { identity: { slug: name }, build() {} };\n");
  assert.equal(await slugOf(join(folder, 'zone.ts')), 'harbour');

  // The page only has the folder. The build leaves the name in it, and only where the two differ.
  sayCalled(folder, 'harbour');
  assert.equal(readFileSync(join(folder, '.slug'), 'utf8'), 'harbour\n');
  const mill = join(top, 'mill'), page = join(top, 'a page'); mkdirSync(join(mill, 'menu'), { recursive: true }); mkdirSync(page);
  writeFileSync(join(mill, '.slug'), 'older\n'); sayCalled(mill, 'mill'); assert.ok(!existsSync(join(mill, '.slug')));
  for (const [at, what] of [[folder, 'harbour'], [mill, 'mill']] as const) for (const one of ['card', 'wide', 'above']) writeFileSync(join(at, 'menu', `${one}.webp`), `${what} ${one}`);
  writeFileSync(join(page, 'credits.txt'), 'CREDITS\n\nthe page\n');
  const zones = join(here, '../../../web/zones.sh');
  execFileSync(zones, [page, `${folder}/`, `${mill}/`]);
  const has = (file: string): string => readFileSync(join(page, 'menu', file), 'utf8');
  assert.deepEqual(['harbour.webp', 'harbour-wide.webp', 'above-harbour.webp', 'mill.webp'].map(has), ['harbour card', 'harbour wide', 'harbour above', 'mill card']);

  // Two that are called the same would take each other's pictures. An older state of one zone, which goes over it, has its folder's name.
  const other = join(top, 'old/mill'); mkdirSync(join(other, 'menu'), { recursive: true }); writeFileSync(join(other, 'menu/card.webp'), 'older card');
  execFileSync(zones, [page, mill, other]); assert.equal(has('mill.webp'), 'older card');
  writeFileSync(join(folder, '.slug'), 'mill\n');
  const both = spawnSync(zones, [page, folder, mill], { encoding: 'utf8' });
  assert.notEqual(both.status, 0); assert.match(both.stderr, /two zones are called mill/);
});

test('a hero is looked for in the same places by the preview and the hand-in', () => {
  assert.deepEqual(heroPlaces('miller', '/out', '/mill'), ['/out/heroes/miller.wshero', '/out/miller.wshero', '/mill/heroes/miller.wshero']);
  for (const file of ['look.ts', 'send.ts']) { const code = readFileSync(join(here, '../src', file), 'utf8'); assert.match(code, /heroPlaces\(/); assert.doesNotMatch(code, /'heroes', `/); }
});
