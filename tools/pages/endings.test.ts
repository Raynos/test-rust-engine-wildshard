// Files of a world and of its zones by their endings: five tools have a list each, and one that is missing in a single list is a file
// that isn't sent, gets no release's name, or is asked for by nobody. So all lists are held against this one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inEngine, inPage } from './asked.ts';
import { plain } from './get-world.ts';
import { named } from './names.ts';

const WORLD = ['wsworld', 'kinds', 'traits', 'map', 'winds', 'water', 'carries', 'ways', 'folk'], ZONE = ['tables', 'floor', 'wslife', 'wsvoice'];

test("a release's name goes onto every file that has one, and comes off again", () => {
  for (const e of [...WORLD, ...ZONE]) {
    assert.equal(named(`dunes.${e}`, '-52'), `dunes-52.${e}`, e);
    assert.equal(plain(`dunes-52.${e}`, '-52'), `dunes.${e}`, e); assert.equal(plain(`dunes-51.${e}`, '-52'), null, e);
  }
  assert.equal(named('dunes.wshard', '-52'), 'dunes.wshard');
});

test('every file that is asked for is found, in the text of the page or of the engine', () => {
  // Only the engine asks for a floor, and it has its own way to put the names of a zone's files together.
  for (const e of ZONE) assert.deepEqual(inEngine(`let url = p.beside(name, "${e}");`), [`data/**.${e}`], e);
  for (const e of [...WORLD, ...ZONE]) if (e !== 'floor') assert.deepEqual(inPage(`fetch("./data/dunes.${e}")`), [`data/dunes.${e}`], e);
});

test('the two servers for trying a page give out all of them', () => {
  // Nobody asks `line.ts` for a floor: what it measures is a page without a server of its own.
  for (const [file, less] of [['like.ts', []], ['line.ts', ['floor']]] as const) {
    const list = /readdirSync\(data\)\) if \(\/\\\.\(([\w|]+)\)\$\//.exec(readFileSync(join(import.meta.dirname, file), 'utf8'))![1]!.split('|');
    for (const e of [...WORLD, ...ZONE, 'wshard', 'wshero', 'm4a']) if (!(less as readonly string[]).includes(e)) assert.ok(list.includes(e), `${file} doesn't give out .${e}`);
  }
});
