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
