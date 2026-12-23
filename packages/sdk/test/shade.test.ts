// A copy has one light for all of it. Those that a shadow's edge crosses go back to being shapes of their own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { keepShade, kind, lightOn, takesShade, type Zone } from '../src/index.ts';
import { build } from './helpers.ts';

/** Flat land, a wall 4 m high along z at x 0, and the sun low in the west: its shadow ends 8 m east of it at the ground. Posts stand in a row to the east. */
function row(zone: Zone, at: readonly number[], tint = false): THREE.InstancedMesh {
  zone.sun({ towards: [-2, 1, 0], intensity: 3 }); zone.ambient('#ffffff', '#ffffff', .6);
  const plain = new THREE.MeshStandardMaterial(), land = new THREE.Mesh(new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2), plain), wall = new THREE.Mesh(new THREE.BoxGeometry(.2, 4, 80).translate(0, 2, 0), plain);
  const posts = new THREE.InstancedMesh(new THREE.SphereGeometry(.4, 12, 8).scale(1, 2.5, 1).translate(0, 1.1, 0), plain, at.length); posts.name = 'posts';
  at.forEach((x, i) => { posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0)); if (tint) posts.setColorAt(i, new THREE.Color(.1 * (i + 1), .5, .5)); });
  zone.add(land, wall, posts); return posts;
}

test('only copies with the edge of a shadow across them are welded, and they stay where they were', async () => {
  // At 2 m a post is wholly in the shade, at 6 m its foot is in the shade and its top in the sun, and at 14 m it is in the open.
  let posts!: THREE.InstancedMesh, scene!: THREE.Scene, told!: ReturnType<typeof keepShade>;
  await build((zone) => { posts = row(zone, [2, 6, 14, 20], true); scene = zone.scene; told = keepShade(zone, { carries: () => true }); });
  assert.deepEqual([told.copies, told.welded, posts.count], [4, 1, 3]); assert.equal(told.of.posts.welded, 1);
  const m = new THREE.Matrix4(), left = [0, 1, 2].map((i) => { posts.getMatrixAt(i, m); return m.elements[12]; }); assert.deepEqual(left, [2, 14, 20]);
  const welded = scene.children.find((o) => o.name === 'posts welded') as THREE.Mesh, box = new THREE.Box3().setFromObject(welded);
  assert.ok(Math.abs(box.min.x - 5.6) < .02 && Math.abs(box.max.x - 6.4) < .02); assert.ok(Math.abs(welded.geometry.getAttribute('color').getX(0) - .2) < 1e-6, 'its tint went with it');
  const c = new THREE.Color(); posts.getColorAt(1, c); assert.ok(Math.abs(c.r - .3) < 1e-6);
});

test('what stands in the ground does not count', async () => {
  let posts!: THREE.InstancedMesh, told!: ReturnType<typeof keepShade>;
  await build((zone) => { posts = row(zone, [14, 20]); posts.position.y = -.9; told = keepShade(zone, { carries: () => true }); });
  assert.equal(posts.count, 2); assert.deepEqual(told.of.posts.off, [0, 0]);
});

test('plants are left alone, and a copy that throws shade on itself is judged by that too', async () => {
  let plants!: THREE.InstancedMesh, tables!: THREE.InstancedMesh;
  await build((zone) => { plants = kind(row(zone, [6, 6.5]), 'plant'); keepShade(zone); });
  assert.equal(plants.count, 2);
  // Tables in the open: all that is under the board is in its shade, which one light over the top can't say.
  await build((zone) => {
    zone.sun({ towards: [0, 1, 0], intensity: 3 }); zone.ambient('#ffffff', '#ffffff', .6); const plain = new THREE.MeshStandardMaterial(), g = new THREE.BoxGeometry(2, .1, 2).translate(0, 1, 0), low = new THREE.BoxGeometry(1.9, .5, 1.9).translate(0, .3, 0);
    const both = new THREE.BufferGeometry(); for (const k of ['position', 'normal'] as const) both.setAttribute(k, new THREE.Float32BufferAttribute([...g.attributes[k].array, ...low.attributes[k].array], 3)); both.setIndex([...g.index!.array, ...[...low.index!.array].map((i) => i + 24)]);
    tables = new THREE.InstancedMesh(both, plain, 3); [0, 9, 18].forEach((x, i) => tables.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0))); zone.add(tables); keepShade(zone);
  });
  assert.equal(tables.count, 0);
});

test('what takes no shade has the whole sun behind a wall, and the sky it had', async () => {
  const lit: ReturnType<typeof lightOn>[] = []; let told!: ReturnType<typeof keepShade>;
  await build((zone) => {
    row(zone, []); const block = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(2, .6, 0), new THREE.MeshStandardMaterial()), group = new THREE.Group(); group.add(block); zone.add(group);
    lit.push(lightOn(zone, block)); takesShade(group, false); lit.push(lightOn(zone, block));
  });
  await build((zone) => { takesShade(row(zone, [2, 6, 14, 20]), false); told = keepShade(zone, { carries: () => true }); });
  assert.ok(Math.max(...lit[0].sun) < .05 && Math.max(...lit[1].sun) > .5, `${Math.max(...lit[0].sun)} ${Math.max(...lit[1].sun)}`); assert.deepEqual(lit[0].sky, lit[1].sky);
  assert.equal(told.welded, 0, 'the edge of a shadow is not on them');
});
