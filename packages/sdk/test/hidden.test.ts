import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hiddenFaults, readHidden } from '../src/hidden.ts';

test('a mesh hidden by its distance is named with where it goes wrong and what to do', () => {
  const list = readHidden(JSON.stringify([
    { mesh: 'far crowns', material: 'bough', copies: 12, kind: 'back', from: { 'least detail': [34, 228], 'phones and low graphics': [75, 228], '720 rows': [139, 228], '1080 rows': [204, 228] } },
    { mesh: 'beams', material: 'light', copies: 1, kind: 'lost', from: { 'least detail': [420, 966], 'phones and low graphics': [420, 966], '720 rows': [420, 966], '1080 rows': null } },
    { mesh: 'sparks', material: 'spark', copies: 1, kind: 'back', from: { 'least detail': [35, 50], 'phones and low graphics': null, '720 rows': null, '1080 rows': null } },
  ]));
  const [crowns, beams, sparks] = hiddenFaults(list);
  assert.match(crowns, /^"far crowns" \(material "bough"\) .*from 75 to 228 m on phones and low graphics, from 139 to 228 m on 720 rows, from 204 to 228 m on 1,080 rows\./);
  assert.match(crowns, /far\(object, 'none', \{ gone/);
  assert.match(beams, /^"beams" .*is gone from 420 m on phones and low graphics, from 420 m on 720 rows\. .*Don't fade it by p\.dist/);
  assert.match(sparks, /from 35 to 50 m, but only with the least detail/);
});

test('a material with haze of its own is named with the lines that make it', () => {
  const [fault] = hiddenFaults(readHidden(JSON.stringify([{ material: 'rock', shader: 'stone', kind: 'haze', shift: { 88: 21.4, 163: 12, 240: 6.6 }, lines: ['let far = exp(-p.air * 0.002);'] }])));
  assert.match(fault, /material "rock" \(shader "stone"\).* by 21 at 88 m, 12 at 163 m, 7 at 240 m/);
  assert.match(fault, /zone\.fog/);
  assert.match(fault, /\n    let far = exp\(-p\.air \* 0\.002\);$/);
});

test('a broken answer of the tool is not taken for a clean zone', () => {
  assert.throws(() => readHidden(''));
  assert.throws(() => readHidden('{"mesh":"x"}'));
  assert.throws(() => readHidden('[{"kind":"haze","material":"x"}]'));
  assert.throws(() => readHidden('[{"mesh":"x","from":null}]'));
  assert.deepEqual(hiddenFaults(readHidden('[]')), []);
});
