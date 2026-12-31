// A lantern that is drawn and lights nothing: Black Streets' twenty-eight did so until 28 December 2026.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { dress } from '../src/dressed.ts';
import { own } from '../src/own.ts';

test('every lantern that is drawn in Black Streets has its lamp', () => {
  const lamps = dress((id) => id === 'black-streets').lamps, glass: Vector3[] = [];
  for (const p of own((id) => id === 'black-streets')) {
    // (its glass is a tube of ten sides, open at both ends: 20 triangles. The tin round it has hundreds)
    if (p.geometry.index!.count !== 28 * 20 * 3) continue; const at = p.geometry.getAttribute('position'), ix = p.geometry.index!;
    for (let l = 0; l < 28; l++) { const sum = new Vector3(), v = new Vector3(); for (let i = 0; i < 60; i++) sum.add(v.fromBufferAttribute(at, ix.getX(l * 60 + i))); glass.push(sum.divideScalar(60)); }
  }
  assert.equal(glass.length, 28, 'the glass of the lanterns is drawn in another way now'); assert.equal(lamps.length, 28);
  for (const g of glass) assert.ok(lamps.some((l) => g.distanceTo(new Vector3(...l.at)) < .5), `no lamp at the lantern ${g.toArray().map((v) => v.toFixed(2))}`);
  for (const l of lamps) assert.ok(glass.some((g) => g.distanceTo(new Vector3(...l.at)) < .5), `no lantern at the lamp ${l.at}`);
});
test('before every room one can go into burns its lamp, and First Station has three beside whoever stands in its hall', () => {
  const lamps = dress((id) => id === 'the-city').lamps; assert.equal(lamps.length, 124); assert.equal(lamps.filter((l) => l.power === 20).length, 114); assert.equal(lamps.filter((l) => l.power === 6).length, 10);
  const here = lamps.filter((l) => new Vector3(-58.5, 8.85, -4).distanceTo(new Vector3(...l.at)) < l.reach); assert.equal(here.length, 3); assert.ok(lamps.every((l) => l.reach === 8 && l.kind === 'lamp'));
});
