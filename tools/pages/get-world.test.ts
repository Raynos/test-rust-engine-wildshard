import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plain } from './get-world.ts';
import { named } from './names.ts';

test('what goes online as named() calls it comes back under its plain name', () => {
  for (const n of ['world.wsworld', 'world.kinds', 'pine-hollow.tables', 'village.wshard', 'spirit.wshero', 'music-sky-reach.m4a']) assert.equal(plain(named(n, '-45'), '-45'), n);
});

test('the files of the release before are left out', () => {
  assert.equal(plain('world-441.wsworld', '-45'), null);
  assert.equal(plain('village-441.tables', '-45'), null);
  assert.equal(plain('village-45.tables', '-441'), null);
});
