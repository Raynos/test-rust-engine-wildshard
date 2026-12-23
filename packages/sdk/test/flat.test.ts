// Flat faces and rounded ones of a shape are kept apart, so that the cook can store the flat ones with joined corners.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { far, kind, splitFlat } from '../src/index.ts';
import { build } from './helpers.ts';

/** 20 boxes in a row, 240 flat triangles. */
const box = (): THREE.BufferGeometry => mergeGeometries(Array.from({ length: 20 }, (_, i) => new THREE.BoxGeometry(1, 1, 1).translate(0, 0, i * 2)))!, ball = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 12, 8).translate(3, 0, 0);
const plain = new THREE.MeshStandardMaterial();
/** Every triangle by its points and normals, in an order that doesn't depend on the shape's own. */
const faces = (g: THREE.BufferGeometry): string[] => { const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.index!.array, out: string[] = []; for (let t = 0; t < I.length; t += 3) out.push([0, 1, 2].map((k) => [P, N].map((a) => [a.getX(I[t + k]), a.getY(I[t + k]), a.getZ(I[t + k])].join()).join('/')).join(' ')); return out.sort(); };

test('a shape with both kinds of faces becomes two groups, and no face changes', async () => {
  const g = mergeGeometries([ball(), box()])!, before = faces(g), root = new THREE.Group(), mesh = new THREE.Mesh(g, plain); root.add(mesh);
  const told = splitFlat(root);
  assert.deepEqual([told.meshes, told.flat], [1, 240]); assert.equal(told.triangles, before.length);
  assert.deepEqual(faces(g), before); assert.deepEqual(g.groups.map((q) => q.count / 3), [240, before.length - 240]);
  // In the pack they are two shapes with one material.
  const open = await build((zone) => { zone.add(root); });
  assert.equal(open.pack.meshes.length, 2); assert.equal(open.pack.materials.length, 1); assert.deepEqual(open.pack.meshes.map((m) => m.idx.n / 3).sort((a, b) => b - a), [240, before.length - 240]);
});

test('shapes of one kind, copies and shapes with groups of their own stay as they are', () => {
  const root = new THREE.Group(), both = mergeGeometries([ball(), box()])!, copies = new THREE.InstancedMesh(both, plain, 4), own = new THREE.Mesh(mergeGeometries([ball(), box()], true)!, [plain, plain]);
  root.add(new THREE.Mesh(box(), plain), new THREE.Mesh(ball(), plain), copies, own);
  assert.equal(splitFlat(root).meshes, 0); assert.equal(copies.material, plain); assert.equal(both.groups.length, 0); assert.equal(own.geometry.groups.length, 2);
});

test('two meshes with one shape are both split, and it is counted once', () => {
  const root = new THREE.Group(), g = mergeGeometries([ball(), box()])!, a = new THREE.Mesh(g, plain), b = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); root.add(a, b);
  assert.equal(splitFlat(root).meshes, 1); assert.ok(Array.isArray(a.material) && Array.isArray(b.material)); assert.equal(splitFlat(root).meshes, 0);
});

test('land with a few level faces in it stays whole', () => {
  const g = new THREE.PlaneGeometry(40, 40, 40, 40).rotateX(-Math.PI / 2), P = g.getAttribute('position'), root = new THREE.Group();
  for (let i = 0; i < P.count; i++) P.setY(i, Math.max(0, Math.sin(P.getX(i) * .3) + Math.cos(P.getZ(i) * .4))); g.computeVertexNormals(); root.add(new THREE.Mesh(g, plain));
  assert.equal(splitFlat(root).meshes, 0); assert.equal(g.groups.length, 0);
});

test('what leaves or is a plant stays in one piece, also when only its group is marked', () => {
  const root = new THREE.Group(), leaving = far(new THREE.Group(), 'none'), both = (): THREE.Mesh => new THREE.Mesh(mergeGeometries([ball(), box()])!, plain); leaving.add(both()); root.add(leaving, kind(both(), 'plant'));
  assert.equal(splitFlat(root).meshes, 0); root.add(both(), far(both(), 'keep')); assert.equal(splitFlat(root).meshes, 2);
});
