import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { far, type Zone } from '../src/index.ts';
import { standInFaults, standIns, startFaults } from '../src/standins.ts';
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

test('a stand-in may start where its thing begins to thin out, or up to a tenth before, and nowhere else', async () => {
  const pair = (starts: number | undefined, leaving: { gone: number; thin?: number }) => (zone: Zone): void => {
    const put = (name: string, r: number): InstancedMesh => { const m = new InstancedMesh(new IcosahedronGeometry(r, 3), new MeshStandardMaterial({ name }), 3); m.name = name; for (let i = 0; i < 3; i++) m.setMatrixAt(i, new Matrix4().makeTranslation(i * 20, 5, 0)); zone.scene.add(m); return m; };
    far(put('crown', 3), 'none', leaving); const plain = put('far crown', 2.5); if (starts !== undefined) far(plain, 'auto', { starts });
  };
  const at = async (starts: number | undefined, thin?: number) => { const open = await build(pair(starts, { gone: 128, ...(thin ? { thin } : {}) })); return { open, faults: startFaults(open) }; };
  const { open, faults } = await at(95, 95); assert.deepEqual(faults, []);
  assert.deepEqual(open.pack.instances.map((i) => [i.gone, i.starts]).sort(), [[undefined, 95], [128, undefined]]);
  assert.deepEqual((await at(86, 95)).faults, []); assert.equal((await at(undefined, 95)).open.pack.instances.some((i) => 'starts' in i), false);
  for (const wrong of [85, 96]) assert.match((await at(wrong, 95)).faults[0]!, /far crown starts at .* crown in its place thins out from 95 m/);
  assert.match((await at(95)).faults[0]!, /thins out from 44.8 m/);
  const one = () => new InstancedMesh(new IcosahedronGeometry(1), new MeshStandardMaterial(), 1);
  assert.throws(() => far(one(), 'none', { starts: 95 }), /starts, and leaves too/); assert.throws(() => far(one(), 'auto', { starts: 95, gone: 100 }), /leaves too/);
  assert.throws(() => far(one(), 'auto', { starts: 0 }), /starts is 0/); assert.throws(() => far(one(), 'auto', { starts: 501 }), /starts is 501/);
});
