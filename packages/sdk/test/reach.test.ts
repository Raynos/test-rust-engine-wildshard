import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { far, surface, wgsl } from '../src/index.ts';
import { tooNear, tooNearFaults, twins } from '../src/reach.ts';
import { box, build, close, refuses, soup } from './helpers.ts';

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

test('own middle: the origin moves, the shape does not, and a shared shape goes back for each copy', async () => {
  const make = (own: boolean) => build((zone) => {
    const copies = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2, 3).translate(100, 0, 0), plain, 3), how = own ? { gone: 80, from: 'own middle' as const } : { gone: 80 };
    copies.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 0)); copies.setMatrixAt(1, new THREE.Matrix4().makeRotationY(1)); copies.setMatrixAt(2, new THREE.Matrix4().makeScale(-1, 1, 1));
    zone.scene.add(low(far(pot(40, 251), 'none', how)), far(copies, 'none', how));
  });
  const open = await make(true), before = await make(false);
  const sorted = (o: typeof open): number[] => soup(o).map((t) => t.corners.reduce((n, c) => n.add(c.p), new THREE.Vector3()).toArray()).sort((a, b) => Math.round((a[0] - b[0]) * 100) || Math.round((a[1] - b[1]) * 100) || a[2] - b[2]).flat();
  close(sorted(open), sorted(before), 1e-3); assert.deepEqual(tooNear(open), []); assert.equal(tooNear(before).length, before.pack.instances.length);
  assert.match(tooNearFaults(tooNear(before))[0], /Its origin is not at its shape.*from: 'own middle'/);
  await build((zone) => { zone.scene.add(far(pot(40, 0), 'none', { from: 'own middle' })); }).then((o) => assert.equal(o.pack.instances[0].gone, undefined, 'no distance is needed for it'));
  const sways = wgsl({ name: 'sways', code: 'fn surface_sways(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(p.origin.x), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }' });
  await refuses((zone) => { const m = pot(3, 0); m.material = surface(sways); zone.scene.add(far(m, 'none', { from: 'own middle' })); }, /pot 3/, /reads the origin/);
});

test('one that has a twin at the same place is named, because the cook knows stand-ins by it', () => {
  const at = new THREE.Matrix4(), stand = (who: string, geometry: THREE.BufferGeometry, own: boolean, shade = true) => ({ who, space: 0, matrix: at, geometry, own, shade }), b = (w: number, x: number) => new THREE.BoxGeometry(w, w, w).translate(x, 0, 0);
  assert.deepEqual(twins([stand('full', b(4, 50), true), stand('elsewhere', b(4, 60), false, false), stand('large', b(40, 50), false, false), stand('of another material', b(3.6, 50.2), true)]), []);
  const said = twins([stand('full', b(4, 50), true), stand('plain', b(3.6, 50.2), false, false)]); assert.equal(said.length, 1); assert.match(said[0], /'full' gets an origin of its own, but 'plain'/);
});

test('things that share an origin on purpose are measured as one', async () => {
  const tile = (x: number, w: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, 1).translate(x, 0, 0), plain); m.name = `tile ${x}`; return m; };
  const room = (gone: number, thin: number, shares?: string) => build((zone) => { zone.scene.add(far(tile(300, 40), 'none', { gone: 500, thin: 400, shares }), far(tile(20, 40), 'none', { gone, thin, shares })); });
  assert.deepEqual(tooNear(await room(200, 150)), [], 'by themselves both are fine');
  const [fault, ...more] = tooNearFaults(tooNear(await room(200, 150, 'the tiles of the room'))); assert.equal(more.length, 0);
  assert.match(fault, /^2 things that share an origin \(the tiles of the room, \w+\) reach 321 m from it, but "tile 20" is gone at 200 m/);
  assert.deepEqual(tooNear(await room(500, 400, 'the tiles of the room')), []);
  assert.throws(() => far(box('x'), 'none', { shares: 'all', from: 'own middle' }), /leave one of the two out/);
});

test('a wide block without a distance of its own stays whole until just before it goes', async () => {
  const wide = (x: number, w: number) => build((zone) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, w).translate(x, 0, 0), plain); m.name = 'tile'; zone.scene.add(far(m, 'none')); });
  assert.deepEqual(tooNear(await wide(330, 64)), [], '45 m in radius: whole until about 470 m');
  assert.equal(tooNear(await wide(0, 600)).length, 1, '424 m in radius: it shrinks early');
});
