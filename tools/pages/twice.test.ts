// The browsers' second try: only the screens that went wrong, and what then still stops an upload.
//   node --test tools/pages/twice.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sizesOf, stops, wrongs } from './twice.ts';

const said = 'ok    firefox, computer: menu\nWRONG firefox, phone upright: service worker refused\n        nothing is said within 5 s\nWRONG firefox, computer: pause\n        no button\n';
test('only the screens where something was wrong are looked at again', () => {
  assert.equal(sizesOf(wrongs(said)), '402x714,1496x752');
  assert.equal(sizesOf([{ where: 'firefox, a new screen', check: 'menu', says: [] }]), '');
});
test('what is wrong in both tries stops the upload, and a try that broke off', () => {
  assert.deepEqual(stops(wrongs(said), wrongs(said)), ['service worker refused', 'pause']);
  assert.deepEqual(stops(wrongs(said), []), []);
  assert.equal(stops(wrongs(said), null).length, 1);
});
