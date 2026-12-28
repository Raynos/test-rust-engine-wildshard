// Files of a world and of its zones by their endings: five tools have a list each, and one that is missing in a single list is a file
// that isn't sent, gets no release's name, or is asked for by nobody. So all lists are held against this one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inEngine, inPage } from './asked.ts';
import { plain } from './get-world.ts';
import { asked, called } from './names.ts';

const WORLD = ['wsworld', 'kinds', 'traits', 'map', 'winds', 'water', 'carries', 'ways', 'folk'], ZONE = ['tables', 'floor', 'wslife', 'wslite', 'wsvoice'];

test('every file but a zone itself is called after what is in it, and gets its plain name back', () => {
  const sum = 'ab'.repeat(32), none = { release: 51, page: '', files: {}, zones: {} };
  for (const e of [...WORLD, ...ZONE]) {
    const online = called(`dunes.${e}`, sum, none); assert.match(online, new RegExp(`^dunes-\\d{9}\\.${e}$`), e);
    assert.equal(asked(`world-123456789.ways ${online}`, `dunes.${e}`), online, e); assert.equal(plain(online, online), `dunes.${e}`, e); assert.equal(plain(`dunes-000000001.${e}`, online), null, e);
  }
  assert.equal(called('dunes.wshard', sum, none), 'dunes.wshard');
});

test('every file that is asked for is found, in the text of the page or of the engine', () => {
  // Only the engine asks for a floor, and it has its own way to put the names of a zone's files together.
  for (const e of ZONE) assert.deepEqual(inEngine(`let url = p.beside(name, "${e}");`), [`data/**.${e}`], e);
  for (const e of [...WORLD, ...ZONE]) if (e !== 'floor') assert.deepEqual(inPage(`fetch("./data/dunes.${e}")`), [`data/dunes.${e}`], e);
});

test('the two servers for trying a page give out all of them', () => {
  for (const file of ['like.ts', 'line.ts']) {
    const list = /readdirSync\(data\)\) if \(\/\\\.\(([\w|]+)\)\$\//.exec(readFileSync(join(import.meta.dirname, file), 'utf8'))![1]!.split('|');
    for (const e of [...WORLD, ...ZONE, 'wshard', 'wshero', 'm4a']) assert.ok(list.includes(e), `${file} doesn't give out .${e}`);
  }
});
