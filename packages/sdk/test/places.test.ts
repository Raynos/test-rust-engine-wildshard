import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { kind, leaves, solid, type Zone } from '../src/index.ts';
import { comparePlaces, compareThings, type Place } from '../src/places.ts';
import { box, build } from './helpers.ts';

/** 60 m of flat ground, and a hill of 10 m that begins at x = `hill`. */
const land = (hill: number) => (zone: Zone): void => {
  const g = new PlaneGeometry(60, 60, 60, 60).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) >= hill) p.setY(i, 10);
  const m = new Mesh(g, new MeshStandardMaterial({ name: 'grass' })); m.name = 'land'; zone.scene.add(solid(m));
};
const banner = (zone: Zone, x: number): void => { const b = box(`banner at ${x}`); b.position.set(x, 1, 0); zone.scene.add(b); };
const PLACES: Place[] = [{ name: 'arena', x: 10, z: 0, r: 8 }, { name: 'ford', x: -15, z: 0, r: 8 }];

test('a hill moved over a place is told there, and nothing is told of the place beside it', async () => {
  const [arena, ford] = comparePlaces(await build(land(25)), await build(land(12)), PLACES);
  assert.ok(arena.solid.columns > 180 && arena.solid.higher > 50 && arena.solid.higher < 100, `${arena.solid.higher} of ${arena.solid.columns}`);
  assert.ok(Math.abs(arena.most.by - 10) < .01); assert.match(arena.solid.fresh[0].mesh, /land/);
  for (const l of [ford.drawn, ford.solid]) { assert.ok(l.columns > 180); assert.equal(l.higher + l.fresh.length + l.gone.length, 0); }
});

test('a floor under a place counts only where its heights reach', async () => {
  const cellar = (y: number) => (zone: Zone): void => { land(25)(zone); const f = new Mesh(new PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new MeshStandardMaterial({ name: 'stone' })); f.name = 'cellar'; f.position.set(-15, y, 0); zone.scene.add(solid(f)); };
  const [up, down] = comparePlaces(await build(cellar(-20)), await build(cellar(-22)), [{ ...PLACES[1], lo: -5 }, { ...PLACES[1], name: 'cellar', hi: -5 }]);
  assert.equal(up.solid.fresh.length + up.solid.gone.length, 0); assert.match(down.solid.gone[0].mesh, /cellar/); assert.ok(Math.abs(down.most.by + 2) < .01);
});

test('a banner that is gone is told with its square, and at the place where it stood', async () => {
  const old = await build((z) => { land(25)(z); banner(z, 10); banner(z, -20); }), now = await build((z) => { land(25)(z); banner(z, 10); }), all = compareThings(old, now), t = all.find((q) => q.triangles[1] === 0 || q.copies[1] < q.copies[0]);
  assert.equal(all.length, 1); assert.deepEqual(t?.empty, [[-20, 0]]); assert.equal(t.fresh.length, 0); assert.equal(compareThings(old, old).length, 0);
  const [pole] = comparePlaces(old, now, [{ name: 'pole', x: -20, z: 0, r: 3 }]); assert.match(pole.drawn.gone[0].mesh, /banner/); assert.equal(pole.most.by, 0);
});

test('land that sinks under a roof shows in the ground, not in the highest solid thing', async () => {
  const roofed = (y: number) => (zone: Zone): void => { const g = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new MeshStandardMaterial({ name: 'grass' })), b = box('roof'); g.name = 'land'; g.position.y = y; b.scale.setScalar(30); b.position.y = 30; zone.scene.add(solid(g), solid(b)); };
  const [t] = comparePlaces(await build(roofed(0)), await build(roofed(-3)), [{ name: 'hall', x: 0, z: 0, r: 5 }]);
  assert.equal(t.most.columns, 0); assert.ok(t.ground.most.columns > 70); assert.ok(Math.abs(t.ground.most.by + 3) < .01 && Math.abs(t.ground.old) < .01 && Math.abs(t.ground.now + 3) < .01);
});

test('a crown that is only marked as leaves or as a plant now is as it was, and one that is gone is told', async () => {
  const crown = (mark?: 'leaves' | 'plant') => (zone: Zone): void => { land(25)(zone); const b = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new MeshStandardMaterial({ name: 'leaf' })); b.name = 'crown'; b.position.set(-15, 6, 0); if (mark === 'leaves') leaves(b.geometry); if (mark === 'plant') kind(b, 'plant'); zone.scene.add(b); };
  const [bare, leafy, plant, felled] = [await build(crown()), await build(crown('leaves')), await build(crown('plant')), await build(land(25))], ford = (a: typeof bare, b: typeof bare) => comparePlaces(a, b, [PLACES[1]])[0].drawn;
  for (const [a, b] of [[bare, leafy], [leafy, bare], [bare, plant], [leafy, plant]]) assert.equal(ford(a, b).gone.length + ford(a, b).fresh.length, 0);
  assert.match(ford(leafy, felled).gone[0].mesh, /crown/);
});

test('a space that the pack does not have is refused', async () => {
  const pack = await build(land(25)); assert.throws(() => comparePlaces(pack, pack, [{ ...PLACES[0], space: 'no such' }]), /no space 'no such'/);
});
