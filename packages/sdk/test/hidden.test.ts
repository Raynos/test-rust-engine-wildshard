import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hiddenFaults, readHidden } from '../src/hidden.ts';

test('a mesh hidden by its distance is named with where it goes wrong and what to do', () => {
  const list = readHidden(JSON.stringify([
    { mesh: 'far crowns', material: 'bough', copies: 12, kind: 'back', from: { 'least detail': [34, 228], '720 rows': [75, 228], '1330 rows': [139, 228], '1964 rows': [204, 228] } },
    { mesh: 'beams', material: 'light', copies: 1, kind: 'lost', from: { 'least detail': [420, 966], '720 rows': [420, 966], '1330 rows': [420, 966], '1964 rows': null } },
    { mesh: 'sparks', material: 'spark', copies: 1, kind: 'back', from: { 'least detail': [35, 50], '720 rows': null, '1330 rows': null, '1964 rows': null } },
  ]));
  const [crowns, beams, sparks] = hiddenFaults(list);
  assert.match(crowns, /^"far crowns" \(material "bough"\) .*from 75 to 228 m on 720 rows, from 139 to 228 m on 1,330 rows, from 204 to 228 m on 1,964 rows\./);
  assert.match(crowns, /far\(object, 'none', \{ gone/);
  assert.match(beams, /^"beams" .*is gone from 420 m on 720 rows, from 420 m on 1,330 rows\. .*Don't fade it by p\.dist/);
  assert.match(sparks, /from 35 to 50 m, but only with the least detail/);
});

test('a broken answer of the tool is not taken for a clean zone', () => {
  assert.throws(() => readHidden(''));
  assert.throws(() => readHidden('{"mesh":"x"}'));
  assert.deepEqual(hiddenFaults(readHidden('[]')), []);
});
