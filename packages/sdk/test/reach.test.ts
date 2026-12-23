import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { far, surface, wgsl } from '../src/index.ts';
import { tooNear, tooNearFaults } from '../src/reach.ts';
import { box, build, close, soup } from './helpers.ts';

const plain = new THREE.MeshStandardMaterial({ name: 'm' });
/** A pot modelled in the zone's own coordinates, under a room that lies 250 m down. */
const pot = (x: number, y: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(x, y, 0), plain); m.name = `pot ${x}`; return m; };
const low = (...things: THREE.Object3D[]): THREE.Group => { const g = new THREE.Group(); g.position.y = -250; g.add(...things); return g; };

test('what leaves has its origin in its own middle, and stands where it stood', async () => {
  const make = (leaves: boolean) => build((zone) => { const a = pot(40, 251), b = pot(-90, 252); if (leaves) { far(a, 'none', { gone: 80 }); far(b, 'none'); } zone.scene.add(low(a, b)); });
  const open = await make(true), before = await make(false);
  assert.deepEqual(tooNear(open), []);
  const places = open.pack.instances.map((g) => { const x = open.f32(g.xf, 12); return [x[3], x[7], x[11]]; });
  close(places.flat(), [40, 1, 0, -90, 2, 0]);
  const at = (o: typeof open): number[] => soup(o).flatMap((t) => t.corners.flatMap((c) => c.p.toArray()));
  close(at(open), at(before), 1e-4);
  close(before.pack.instances.flatMap((g) => open.f32 && [...before.f32(g.xf, 12)].filter((_, i) => i % 12 === 7)), [-250, -250]);
});

test('copies that share a shape are all moved back, turned and mirrored ones too, and a foot stays a foot', async () => {
  const shape = new THREE.BoxGeometry(1, 2, 3).translate(100, 0, 0), copies = new THREE.InstancedMesh(shape, plain, 3), tree = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 1).translate(0, 4, 0), plain);
  copies.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 0)); copies.setMatrixAt(1, new THREE.Matrix4().makeRotationY(1)); copies.setMatrixAt(2, new THREE.Matrix4().makeScale(-1, 1, 1));
  const make = (leaves: boolean) => build((zone) => { const g = new THREE.Group(), c = copies.clone(), t = tree.clone(); c.name = 'c'; t.name = 't'; t.position.x = 9; g.add(c, t); zone.scene.add(leaves ? far(g, 'none', { gone: 90, thin: 60 }) : g); });
  const open = await make(true), before = await make(false), sorted = (o: typeof open): number[] => soup(o).map((t) => t.corners.reduce((n, c) => n.add(c.p), new THREE.Vector3()).toArray()).sort((a, b) => Math.round((a[0] - b[0]) * 100) || Math.round((a[1] - b[1]) * 100) || a[2] - b[2]).flat();
  assert.deepEqual(tooNear(open), []); close(sorted(open), sorted(before), 1e-3);
  const foot = open.pack.instances.map((g) => [...open.f32(g.xf, 12)]).find((x) => x[3] === 9); assert.ok(foot && foot[7] === 0, 'the tree still grows from its foot');
});

test('a shader that reads the origin keeps it, and the check names what never shows', async () => {
  const sways = wgsl({ name: 'sways', code: 'fn surface_sways(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(p.origin.x), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }' });
  const open = await build((zone) => { const m = pot(0, 250); m.material = surface(sways); zone.scene.add(low(far(m, 'none', { gone: 80 }))); });
  const [t, ...more] = tooNear(open);
  assert.equal(more.length, 0); assert.ok(t.never); assert.ok(t.reach > 250);
  assert.match(tooNearFaults([t])[0], /it never shows, not even from beside it/);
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
