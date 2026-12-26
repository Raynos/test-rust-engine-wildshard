// Roads that the ground is cut to, and fields of plants.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { apart } from '../src/index.ts';
import { checkPack, closeSheets, plantsIn } from '../src/read.ts';
import { build, refuses, soup } from './helpers.ts';

const plain = (name: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ name, vertexColors: true });
const hills = (x: number, z: number): number => 6 + 3 * Math.sin(x / 9) * Math.cos(z / 13);
const area = (c: { p: THREE.Vector3 }[]): number => ((c[1].p.x - c[0].p.x) * (c[2].p.z - c[0].p.z) - (c[2].p.x - c[0].p.x) * (c[1].p.z - c[0].p.z)) / -2;

test('the ground is cut to a curved road: smooth edges, level road, no holes', async () => {
  const open = await build((zone) => {
    const road = zone.road('bend', { points: [[-60, 0, -20], [0, 1, 10], [60, 0, -20]], width: 10, verge: 2, slope: 8, surface: 'gravel', colour: '#808080' });
    zone.ground(hills, { size: 120, step: 2, material: plain('land') });
    assert.ok(Math.abs(zone.heightAt(0, 10) - 1) < 1e-6 && zone.heightAt(0, -50) === hills(0, -50));
    // Every cut point that borders the road lies on its edge.
    zone.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.name !== 'bend') return;
      const p = m.geometry.getAttribute('position'), idx = m.geometry.index!, uses = new Map<string, number>();
      const key = (i: number): string => `${p.getX(i)},${p.getZ(i)}`;
      for (let t = 0; t < idx.count; t += 3) for (let k = 0; k < 3; k++) { const e = [key(idx.getX(t + k)), key(idx.getX(t + ((k + 1) % 3)))].sort().join('|'); uses.set(e, (uses.get(e) ?? 0) + 1); }
      let rim = 0;
      for (const [e, n] of uses) if (n === 1) for (const end of e.split('|')) { const [x, z] = end.split(',').map(Number); if (Math.abs(x) > 59.9) continue; rim++; assert.ok(Math.abs(road.outside(x, z)) < 2e-3, `${end} is ${road.outside(x, z)} m off the edge`); }
      assert.ok(rim > 100);
    });
  });
  const all = soup(open).map((t) => area(t.corners));
  assert.ok(all.every((a) => a > 0), 'no triangle is flipped');
  assert.ok(Math.abs(all.reduce((s, a) => s + a, 0) - 120 * 120) < 0.01, 'the pieces fill the square exactly');
  assert.deepEqual(open.pack.colliders.map((c) => c.surface).sort(), ['gravel', 'ground']);
});

test('where two roads cross, the corner is rounded and heights agree', async () => {
  await build((zone) => {
    const a = zone.road('a', { points: [[-50, 0, 0], [50, 0, 0]], width: 10 });
    zone.road('b', { points: [[0, 0, -50], [0, 0, 50]], width: 10 });
    zone.ground(hills, { size: 100, step: 2, material: plain('land') });
    assert.equal(zone.heightAt(3, 2), 0);
    assert.ok(Math.abs(zone.heightAt(6.9, 6.9)) < 1e-9, 'the verge is level round the corner');
    assert.deepEqual([a.length, a.place(25, 5).z, a.beside(10, 1).length], [100, 5, 20]);
  });
});

test('under a bridge the land stays, and a slab can carry the road', async () => {
  const open = await build((zone) => {
    const road = zone.road('over', { points: [[-50, 6, 0], [50, 6, 0]], width: 10, bridges: [[40, 60]] });
    zone.ground(() => -3, { size: 100, step: 2, material: plain('land') });
    assert.equal(zone.heightAt(0, 0), -3); assert.equal(zone.heightAt(-30, 0), 6);
    zone.add(road.slab(new THREE.MeshStandardMaterial({ name: 'deck', color: '#808080' }), { from: 38, to: 62, thick: 0.5 }));
  });
  const deck = soup(open).filter((t) => t.material === 'deck'), box = new THREE.Box3().setFromPoints(deck.flatMap((t) => t.corners.map((c) => c.p)));
  assert.deepEqual([...box.min.toArray(), ...box.max.toArray()].map((v) => Math.round(v * 1e4) / 1e4), [-12, 5.5, -5, 12, 6, 5]);
  // A closed box seen from outside: its volume is positive.
  const volume = deck.reduce((s, { corners: [a, b, c] }) => s + a.p.dot(new THREE.Vector3().crossVectors(b.p, c.p)) / 6, 0);
  assert.ok(Math.abs(volume - 24 * 10 * 0.5) < 0.01, `volume ${volume}`);
});

test('a painted road is apart from the land, and they share every point along the border', async () => {
  const open = await build((zone) => {
    zone.road('painted', { points: [[-60, 0, -20], [0, 1, 10], [60, 0, -20]], width: 10, verge: 2, slope: 8, colour: '#808080', vergeColour: '#404030' });
    zone.ground(hills, { size: 120, step: 2, material: plain('land') });
  });
  const all = soup(open), points = (name: string): Set<string> => new Set(all.filter((t) => t.material === name).flatMap((t) => t.corners.map((c) => c.p.toArray().join(','))));
  assert.deepEqual([...new Set(all.map((t) => t.material))].sort(), ['land', 'land road', 'land verge']);
  assert.ok(Math.abs(all.reduce((s, t) => s + area(t.corners), 0) - 120 * 120) < 0.01, 'the pieces fill the square exactly');
  // An edge that only one material uses is on the square's rim or is used by its neighbour too.
  const [land, road, verge] = [points('land'), points('land road'), points('land verge')], shared = (a: Set<string>, b: Set<string>): number => [...a].filter((p) => b.has(p)).length;
  assert.ok(shared(road, verge) > 100 && shared(verge, land) > 100 && shared(road, land) === 0);
  const edges = new Map<string, number>();
  for (const { corners: c } of all) for (let k = 0; k < 3; k++) { const e = [c[k], c[(k + 1) % 3]].map((v) => v.p.toArray().join(',')).sort().join('|'); edges.set(e, (edges.get(e) ?? 0) + 1); }
  for (const [e, n] of edges) if (n === 1) assert.ok(e.split('|').every((v) => { const [x, , z] = v.split(',').map(Number); return Math.max(Math.abs(x), Math.abs(z)) > 59.99; }), `a hole at ${e}`);
  assert.deepEqual(closeSheets(open), []);
});

test('equal materials are one row unless they are set apart', async () => {
  const open = await build((zone) => {
    const one = plain('one'), box = new THREE.BoxGeometry();
    for (const [i, m] of [one, plain('two'), apart(one, 'three'), apart(one, 'three')].entries()) { const mesh = new THREE.Mesh(box, m); mesh.position.x = i * 3; zone.add(mesh); }
  });
  assert.deepEqual(open.pack.materials.map((m) => m.name), ['one', 'three']);
});

test('a sheet laid just over the ground is noticed; one well above, or see-through, is not', async () => {
  const lay = (y: number, more: object = {}) => build((zone) => {
    zone.ground(() => 0, { size: 100, step: 5, material: plain('land') });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ name: 'plaza', ...more }));
    plaza.position.y = y; zone.add(plaza);
  });
  const [text, ...rest] = closeSheets(await lay(0.1));
  assert.match(text, /'plaza' lies 10 to 10 cm over 'land' on 1,\d+ m2/); assert.equal(rest.length, 0);
  assert.deepEqual(closeSheets(await lay(2)), []);
  assert.deepEqual(closeSheets(await lay(0.1, { transparent: true, opacity: 0.5 })), []);
});

test('road mistakes are explained', async () => {
  await refuses((z) => { z.ground(hills, { material: plain('land') }); z.road('late', { points: [[0, 0, 0], [9, 0, 0]], width: 9 }); }, /late/, /before it/);
  await refuses((z) => z.road('dot', { points: [[0, 0, 0], [0, 4, 0]], width: 9 }) && undefined, /dot/, /same place/);
});

const blade = (): THREE.Mesh => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.02, 1, 3).translate(0, 0.5, 0), plain('grass')); m.name = 'blade'; return m; };

test('a field is stored as a map, cut to where plants grow', async () => {
  const open = await build((zone) => {
    zone.ground(hills, { size: 100, step: 2, material: plain('land') });
    zone.field('meadow', blade(), { perM2: 100, size: [0.2, 0.6], reach: 80, step: 1, density: (x, z) => (x >= 10 && x <= 20 && z >= -5 && z <= 5 ? 1 : 0), tall: (x) => (x - 10) / 10, tint: () => [1, 0.5, 0] });
  });
  const f = open.pack.fields[0], at = (12 + 1 - 10) + (0 + 5 + 1) * f.w;
  assert.deepEqual([f.origin, f.w, f.h, f.upright, f.meshes.length], [[9, -6], 13, 13, 1, 1]);
  assert.ok(Math.abs(open.f32(f.height, 1)[at] - hills(12, 0)) < 1e-6);
  assert.deepEqual([open.u8(f.density, 1)[at], open.u8(f.tall!, 1)[at], [...open.u8(f.tint!, 4).subarray(at * 4, at * 4 + 4)]], [255, 51, [255, 128, 0, 255]]);
  assert.equal(plantsIn(open, f), 12100);        // full squares, plus half of the squares round the rim
  open.pack.fields[0].w = 12;
  assert.match(checkPack(open)[0], /fields\[0\] meadow height has 169 entries and should have 156/);
});

test('how far a field stands whole is the author\'s word, and without it nothing is written', async () => {
  const make = (more: object) => build((z) => { z.field('meadow', blade(), { perM2: 10, size: [1, 1], reach: 50, height: () => 0, density: () => 1, area: { centre: [0, 0], size: [20, 20] }, ...more }); });
  assert.equal((await make({ whole: 40 })).pack.fields[0].whole, 40);
  const without = await make({}); assert.ok(!('whole' in without.pack.fields[0])); assert.deepEqual(checkPack(without), []);
  without.pack.fields[0].whole = 45; assert.match(checkPack(without)[0], /meadow has a setting out of range/);
});

test('every pack has a list of fields, and field mistakes are explained', async () => {
  assert.deepEqual((await build((z) => { z.add(blade()); })).pack.fields, []);
  const some = { perM2: 10, size: [1, 1] as const, reach: 50 };
  await refuses((z) => { z.field('none', blade(), { ...some, height: () => 0, density: () => 0 }); }, /none/, /nothing grows/);
  await refuses((z) => { z.field('two', [blade(), blade()], { ...some, density: () => 1 }); }, /two/, /different materials/);
  await refuses((z) => { z.field('wide', blade(), { ...some, height: () => 0, density: () => 1, whole: 41 }); }, /wide/, /stands whole to 41 m with a reach of 50 m/);
  await refuses((z) => { z.field('early', blade(), { ...some, density: () => 1 }); }, /outside/, /before there is a ground/);
});
