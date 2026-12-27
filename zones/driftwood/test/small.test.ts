// Small things far from the zone's middle: they leave by the distance from their origin, so that has to be at the thing itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepShade, shareRepeats } from '@engine2/sdk';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { build } from '../../../packages/sdk/test/helpers.ts';
import { roundOwn } from '../src/small.ts';

const STILTWICK = -240;
/** A post with an arm and a lamp, as the room merges its things: in the zone's own metres. */
function post(x: number): THREE.BufferGeometry[] {
  return [new THREE.CylinderGeometry(.15, .2, 4, 16).translate(0, 2, 0), new THREE.BoxGeometry(1.2, .1, .1).translate(.5, 3.9, 0), new THREE.SphereGeometry(.3, 14, 10).translate(1, 3.5, 0)].map((g) => {
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(.5), 3)); return g.translate(x, 0, 20);
  });
}

// The names come from the kit, not from this file: a check before looked for a name that nothing had, and changed nothing.
test('what is welded at Stiltwick has its origin at itself, by name, and stands where it stood', async () => {
  let went: string[] = []; const welded: THREE.Mesh[] = [], before = new THREE.Box3(), after = new THREE.Box3();
  await build((zone) => {
    // The sun is low in the west, and a wall throws a shadow whose edge crosses the first post.
    zone.sun({ towards: [-2, 1, 0], intensity: 3 }); zone.ambient('#ffffff', '#ffffff', .6);
    const plain = new THREE.MeshStandardMaterial(), wall = new THREE.Mesh(new THREE.BoxGeometry(.2, 4, 80).translate(STILTWICK - 3, 2, 20), plain), built = new THREE.Group(); built.name = 'built';
    built.add(new THREE.Mesh(mergeGeometries([0, 12, 18, 24].flatMap((x) => post(STILTWICK + x))), new THREE.MeshStandardMaterial({ vertexColors: true }))); zone.add(wall, built);
    assert.equal(shareRepeats(built).copies, 4); assert.equal(keepShade(zone, { only: (m) => /copies$/.test(m.name), carries: () => true }).welded, 1);
    zone.scene.traverse((o) => { if (/welded$/.test(o.name)) welded.push(o as THREE.Mesh); }); before.setFromObject(welded[0], true);
    went = roundOwn(zone.scene); zone.scene.updateMatrixWorld(true); after.setFromObject(welded[0], true);
  });
  assert.equal(welded.length, 1); assert.equal(went.length, 1, 'the welded post was passed over'); assert.match(went[0], /^thing \d+ welded at -239 2 20$/);
  assert.ok(welded[0].position.distanceTo(new THREE.Vector3(STILTWICK + .5, 2, 20)) < 1, `its origin is at ${welded[0].position.toArray()}`);
  welded[0].geometry.computeBoundingBox(); assert.ok(welded[0].geometry.boundingBox!.getCenter(new THREE.Vector3()).length() < .01);
  assert.ok(before.min.distanceTo(after.min) < 1e-3 && before.max.distanceTo(after.max) < 1e-3, 'it moved');
});
