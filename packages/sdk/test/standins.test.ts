import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { far, type Zone } from '../src/index.ts';
import { standInFaults, standIns } from '../src/standins.ts';
import { build } from './helpers.ts';

/** Three crowns that leave at 100 m, and at the same places what stays: a ball of `size` times theirs. */
const trees = (size: number) => (zone: Zone): void => {
  const put = (name: string, r: number): InstancedMesh => { const m = new InstancedMesh(new IcosahedronGeometry(r, 3), new MeshStandardMaterial({ name }), 3); m.name = name; for (let i = 0; i < 3; i++) m.setMatrixAt(i, new Matrix4().makeTranslation(i * 20, 5, 0)); zone.scene.add(m); return m; };
  far(put('crown', 3), 'none', { gone: 100 }); put('far crown', 3 * size);
};

test('a stand-in that hides inside its thing is fine', async () => {
  const [s, ...more] = standIns(await build(trees(.85)));
  assert.equal(more.length, 0); assert.equal(s!.name.endsWith('far crown'), true); assert.equal(s!.copies, 3); assert.equal(s!.shows, 0); assert.ok(Math.abs(s!.size - .85) < .01, `${s!.size}`);
  assert.deepEqual(standInFaults([s!]), []);
});

test('one that is larger shows, and is a fault', async () => {
  const list = standIns(await build(trees(1.1))); assert.equal(list[0]!.shows, 1); assert.match(standInFaults(list)[0]!, /100 % of it lies outside .*crown \(3 copies\)/);
});

test('a small part at the same places is no stand-in', async () => { assert.deepEqual(standIns(await build(trees(.2))), []); });
