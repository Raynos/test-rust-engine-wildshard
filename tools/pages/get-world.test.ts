import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plain } from './get-world.ts';

const MADE = 'pine-hollow-50.tables world-304118726.wsworld world-50.kinds';
test('what goes online under a name that says what is in it comes back under its plain name', () => {
  for (const [n, is] of [['world-304118726.wsworld', 'world.wsworld'], ['world-50.kinds', 'world.kinds'], ['pine-hollow-50.tables', 'pine-hollow.tables'], ['village.wshard', 'village.wshard'], ['spirit.wshero', 'spirit.wshero'], ['music-sky-reach.m4a', 'music-sky-reach.m4a']] as const) assert.equal(plain(n, MADE), is);
});

test('the files of the release before are left out', () => {
  assert.equal(plain('world-50.wsworld', MADE), null);
  assert.equal(plain('world-520917355.kinds', MADE), null);
  assert.equal(plain('world-441.wsworld', '-45'), null);
  assert.equal(plain('village-441.tables', '-45'), null);
  assert.equal(plain('village-45.tables', '-441'), null);
});
