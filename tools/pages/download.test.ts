import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { temporary } from '../flight/src/temp.ts';
import { load, own } from './download.ts';

const K = 1_000_000, files = [['city.wshard', 200], ['lean_city.wshard', 50], ['city-111222333.floor', 9], ['village.wshard', 30], ['village-111222333.tables', 10], ['village-12.wslife', 5], ['village-12.wslite', 2], ['rook.wshero', 3], ['tune.m4a', 30]].map(([name, mb]) => ({ name: String(name), bytes: Number(mb) * K }));

test('a phone gets the plainer file, a computer never does, and music counts only in the whole', () => {
  assert.deepEqual(load(files, 2 * K), { computer: 200 + 40 + 5 + 3 + 2, phone: 50 + 9 + 40 + 2 + 3 + 2, total: 339 + 2 });
});

test('a file for phones that pack takes the place of the plainer one there, and no computer loads it', () => {
  const one = (name: string, bytes: number) => ({ name, bytes: bytes * K }), was = load(files, 2 * K);
  const now = load([...files, one('phone_city.wshard', 51), one('phone_city-444555666.floor', 9)], 2 * K);
  assert.deepEqual(now, { computer: was.computer, phone: was.phone + 1 , total: was.total + 60 });
  // A lighter one for phones that pack changes nothing for the others, and those are still counted.
  assert.equal(load([...files, one('phone_city.wshard', 20), one('phone_city-444555666.floor', 9)], 2 * K).phone, was.phone);
});

test('what only stays for open tabs of the release before is not its own', () => {
  const made = 'city.wshard village-111222333.tables', kept = own([{ name: 'village-999999999.tables', bytes: 1 }, files[0]!, files[4]!], made);
  assert.deepEqual(kept.map((f) => f.name), ['city.wshard', 'village-111222333.tables']);
});

/** A page with its files, and what the program says of it beside another. */
function page(name: string, sizes: Record<string, number>): string[] {
  const top = temporary('download-'), site = join(top, 'site'), data = join(top, 'data'); mkdirSync(site); mkdirSync(data);
  writeFileSync(join(site, 'page.html'), `<meta name="made" content="${Object.keys(sizes).join(' ')}">${name}`); writeFileSync(join(site, 'index.html'), `<meta name="made" content="${Object.keys(sizes).join(' ')}">`);
  for (const [file, bytes] of Object.entries(sizes)) writeFileSync(join(data, file), Buffer.alloc(bytes));
  return [site, data];
}

test('a larger zone is seen, and a file that is missing is no smaller download but an error', () => {
  const old = page('old', { 'village.wshard': 2 * K }), now = page('new', { 'village.wshard': 5 * K }), out = join(temporary('download-'), 'd.json');
  const run = (...words: string[]) => spawnSync(process.execPath, ['--no-warnings', join(import.meta.dirname, 'download.ts'), ...words], { encoding: 'utf8' });
  const r = run(...old, ...now, out); assert.equal(r.status, 0, r.stderr);
  const both = JSON.parse(readFileSync(out, 'utf8')); assert.ok(Math.abs(both.new.computer - both.old.computer - 3) < 0.01, JSON.stringify(both));
  const lacks = page('lacks', { 'village.wshard': 5 * K }); writeFileSync(join(lacks[0]!, 'page.html'), '<meta name="made" content="village.wshard city.wshard">'); writeFileSync(join(lacks[0]!, 'index.html'), '<meta name="made" content="village.wshard city.wshard">');
  const bad = run(...old, ...lacks); assert.notEqual(bad.status, 0); assert.match(bad.stderr, /lacks city/);
});
