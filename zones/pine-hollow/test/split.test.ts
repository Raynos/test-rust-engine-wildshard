// What leaves by distance shrinks towards its own origin, so that has to lie in the middle of its shape. On 27 December it lay in the
// middle of the zone, 80 m off, and the market's awnings flew apart.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { marksOf } from '../../../packages/sdk/src/author.ts';
import { split } from '../src/split.ts';
import { stays } from '../src/town.ts';

test('every piece has its origin in its own middle, and stays where it was', () => {
  const material = new MeshStandardMaterial(), thin = new Mesh(new BoxGeometry(0.1, 3, 0.1).translate(58, -54, -14), material), wide = new Mesh(new BoxGeometry(4, 4, 4).translate(70, -50, -30), material);
  const pieces = split([thin, wide], { cell: 40, fine: [{ wide: 0.3, gone: 105, thin: 75 }], name: 'trial' });
  assert.ok(pieces.length >= 2);
  const all = { low: new Vector3(Infinity, Infinity, Infinity), high: new Vector3(-Infinity, -Infinity, -Infinity) };
  for (const m of pieces) {
    m.geometry.computeBoundingBox(); m.updateMatrixWorld(true); const box = m.geometry.boundingBox!;
    assert.ok(box.getCenter(new Vector3()).length() < 0.05, `${m.name} has its origin ${box.getCenter(new Vector3()).length().toFixed(1)} m from its middle`);
    const there = box.clone().applyMatrix4(m.matrixWorld); all.low.min(there.min); all.high.max(there.max);
  }
  assert.ok(all.low.distanceTo(new Vector3(57.95, -55.5, -32)) < 0.05 && all.high.distanceTo(new Vector3(72, -48, -13.95)) < 0.05);
});

test('a heap begins to shrink so far from its outermost piece, and is no higher than it is wide', () => {
  const material = new MeshStandardMaterial(), post = (x: number, y: number): Mesh => new Mesh(new BoxGeometry(0.1, 3, 0.1).translate(x, y, 5), material);
  const pieces = split([post(2, -54), post(38, -54), post(20, -190)], { cell: 40, fine: [{ wide: 0.3, gone: 100, thin: 70 }], name: 'trial' });
  assert.equal(pieces.length, 2, 'the deep one lies in a heap of its own');
  for (const m of pieces) {
    const box = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!), reach = box.max.length(), { gone, thin } = marksOf(m).leaving as { gone: number; thin: number };
    assert.ok(thin >= 70 + reach - 0.1 && gone >= 100 + reach - 0.1 && thin <= gone * 0.8 + 1, `${m.name} reaches ${reach.toFixed(1)} m and leaves from ${thin} to ${gone} m`);
  }
});

test('what a phone lacked from the plaza and the pond stays longer, and only that', () => {
  const at = (name: string, x: number, z: number, fits: number): number => stays(name, new Vector3(x - 1, 134, z - 1), new Vector3(x + 1, 136, z + 1), fits);
  assert.equal(at('wood_pale in all tints', 90, 30, 1), 5); assert.equal(at('wood_pale in all tints', -80, -30, 1), 2); assert.equal(at('wood_pale in all tints', -30, -90, 1), 2);
  assert.equal(at('wood_pale in all tints', 30, -30, 1), 0); assert.equal(at('wood_pale in all tints', 90, 30, 0), 0); assert.equal(at('wood_pale in all tints', 90, 30, 3), 0);
  assert.equal(at('wood_pale in all tints', -50, -50, 3), 4); assert.equal(at('wood_pale in all tints', 80, 80, 0), 6); assert.equal(at('wood_pale in all tints', 80, 80, 1), 6); assert.equal(at('wood_pale in all tints', 80, 80, 3), 2); assert.equal(at('kitrope 80705c', 80, 80, 1), 2);
  assert.equal(at('kitrope 80705c', 30, -90, 1), 2); assert.equal(at('spar in all tints', -90, 30, 1), 4); assert.equal(at('kitrope 80705c', 30, -90, 0), 0); assert.equal(at('metal_plate in all tints', 90, 30, 1), 0);
});
