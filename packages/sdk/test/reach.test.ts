import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { far } from '../src/index.ts';
import { tooNear, tooNearFaults } from '../src/reach.ts';
import { box, build, close } from './helpers.ts';

const plain = new THREE.MeshStandardMaterial({ name: 'm' });
/** A pot modelled in the zone's own coordinates, under a room that lies 250 m down. */
const pot = (x: number, y: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(x, y, 0), plain); m.name = `pot ${x}`; return m; };
const low = (...things: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.position.y = -250; g.add(...things); return g; };

test('no origin moves, and the check names what never shows', async () => {
  const open = await build((zone) => { zone.scene.add(low(far(pot(40, 251), 'none', { gone: 80 }))); });
  close([...open.f32(open.pack.instances[0].xf, 12)].filter((_, i) => i % 4 === 3), [0, -250, 0]);
  const [t, ...more] = tooNear(open);
  assert.equal(more.length, 0); assert.ok(t.never); assert.match(tooNearFaults([t])[0], /it never shows, not even from beside it/);
});

test('wide things that go too near are faults, unless their author says why', async () => {
  const floor = (leaving: Parameters<typeof far>[2]) => build((zone) => { const m = box('floor'); m.scale.set(400, 1, 400); zone.scene.add(far(m, 'none', leaving)); });
  const [gone] = tooNearFaults(tooNear(await floor({ gone: 88 })));
  assert.match(gone, /^"floor" \(\w+\) reaches 283 m from its origin, but is gone at 88 m, while someone may still stand at it\. .*thin at least 283 m, gone at least 354 m/);
  const [thin] = tooNearFaults(tooNear(await floor({ gone: 400, thin: 150 }))); assert.match(thin, /begins to go at 150 m/);
  assert.deepEqual(tooNear(await floor({ gone: 400, thin: 300 })), []);
  const said = await floor({ gone: 88, indoors: 'one room, seen only from inside' });
  assert.deepEqual(tooNear(said), []); assert.ok(said.pack.losses.some((l) => l.includes('one room, seen only from inside')));
  assert.throws(() => far(box('x'), 'none', { gone: 5, indoors: ' ' }), /indoors is empty/);
});
