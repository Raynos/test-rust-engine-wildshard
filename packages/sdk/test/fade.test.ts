import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { fadesOut, far } from '../src/index.ts';
import { box, build } from './helpers.ts';

test('what fades out has no opacity in its painted look, and its neighbours keep theirs', async () => {
  const { pack, f32 } = await build((zone) => { const m = new THREE.MeshStandardMaterial({ transparent: true }); zone.add(far(fadesOut(box('flame', m)), 'none', { gone: 250, thin: 200 })); zone.add(box('glass', m)); });
  const flame = pack.instances.find((i) => i.gone === 250)!, glass = pack.instances.find((i) => i.gone === undefined)!;
  assert.deepEqual([...f32(flame.tint!, 4)], [1, 1, 1, 0]); assert.equal(glass.tint, undefined);
  assert.throws(() => fadesOut(new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 2)), /single mesh/);
});

test('a thing may load further than it is drawn, and a pack that says nothing of it is as before', async () => {
  const at = (z: number, x = 0) => { const b = box('tree', new THREE.MeshStandardMaterial()); b.position.set(x, 0, z); return b; };
  const { pack } = await build((zone) => { zone.add(far(at(0), 'none', { gone: 128, thin: 95, loads: 430 })); zone.add(far(at(5), 'none', { gone: 128, thin: 95 })); });
  assert.deepEqual(pack.instances.map((i) => [i.gone, i.thin, i.loads]), [[128, 95, 430], [128, 95, undefined]]); assert.equal('loads' in pack.instances[1], false);
  assert.throws(() => far(at(0), 'none', { gone: 128, loads: 100 }), /loads is 100 with gone at 128/); assert.throws(() => far(at(0), 'none', { loads: 100 }), /loads is 100/);
});
