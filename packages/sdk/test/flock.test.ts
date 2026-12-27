import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Mesh, Vector3, type Object3D } from 'three';
import { Zone, type FlockOptions } from '../src/index.ts';
import { flock } from '../src/flock.ts';
import type { Motion } from '../src/movers.ts';
import { build } from './helpers.ts';

const fish = new Mesh(new PlaneGeometry(1, 1).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: 0x224466 }));
const school = (more: Partial<FlockOptions> = {}): FlockOptions => ({ shape: fish, count: 40, at: [10, -80, 20], radius: 34, speed: 3.2, spread: [19, 10, 1.6], size: [2.4, 3.9], ...more });

test('each of a flock looks where it goes, on either way round, and stays with the others', () => {
  for (const speed of [3.2, -3.2]) {
    const zone = new Zone('sea', 1); flock(zone, 'herring', zone.random('fish'), school({ speed }));
    const all = zone.scene.getObjectByProperty('isInstancedMesh', true) as InstancedMesh, m = new Matrix4(), turn = speed > 0 ? .01 : -.01;
    for (let i = 0; i < all.count; i++) {
      all.getMatrixAt(i, m);
      const at = new Vector3().setFromMatrixPosition(m), front = new Vector3(0, 0, -1).transformDirection(m), size = new Vector3().setFromMatrixScale(m).x;
      const goes = at.clone().applyAxisAngle(new Vector3(0, 1, 0), turn).sub(at).normalize();
      assert.ok(front.dot(goes) > .999 && Math.abs(Math.hypot(at.x, at.z) - 34) <= 10 && Math.abs(at.y) <= 1.6 && size >= 2.4 && size <= 3.9);
    }
  }
});

test('a flock is one mover, the same in every build', async () => {
  const once = () => build((zone) => flock(zone, 'herring', zone.random('fish'), school({ strays: 14 })));
  const [a, b] = [await once(), await once()];
  assert.equal(a.pack.movers.length, 1); assert.ok(Math.abs(a.pack.movers[0].period - Math.PI * 2 * 34 / 3.2) < .01);
  assert.equal(a.pack.instances.length, 1); assert.equal(a.pack.instances[0].xf.n, 40); assert.deepEqual(a.pack, b.pack);
});

test('a flock keeps to what is over or under it, and leans with it', () => {
  const high = (x: number, z: number): number => .2 * x + 6 * Math.sin(z * .02), zone = new Zone('sea', 1), seen: Motion[] = [];
  const space = { mover: (_: string, object: Object3D, motion: Motion) => { zone.scene.add(object); seen.push(motion); } } as unknown as Zone;
  for (const speed of [3.2, -3.2]) {
    flock(space, 'herring', zone.random('fish'), school({ speed, height: high, strays: 14, spread: [6, 4, 0] }));
    const { pose } = seen.pop() as { pose: (t: number, o: Object3D) => void }, o = zone.scene.children.at(-1)!, all = o.getObjectByProperty('isInstancedMesh', true) as InstancedMesh, m = new Matrix4(), m2 = new Matrix4();
    for (const t of [0, .2, .55, .9]) for (let i = 0; i < all.count; i++) {
      pose(t, o); o.updateMatrixWorld(true); all.getMatrixAt(i, m); m.premultiply(o.matrixWorld);
      pose(t + 1e-4, o); o.updateMatrixWorld(true); all.getMatrixAt(i, m2); m2.premultiply(o.matrixWorld);
      const at = new Vector3().setFromMatrixPosition(m), goes = new Vector3().setFromMatrixPosition(m2).sub(at).normalize(), front = new Vector3(0, 0, -1).transformDirection(m);
      assert.ok(Math.abs(at.y - (-80 + high(at.x, at.z))) < .2, `${at.y}`); assert.ok(front.dot(goes) > .9, `${front.dot(goes)}`);
    }
  }
});

test('each of a flock with places is where it was put', () => {
  for (const speed of [3, -3]) {
    const zone = new Zone('sea', 1); flock(zone, 'whale', zone.random('whale'), { shape: fish, at: [0, 0, 0], radius: 80, speed, places: [[0, 0, 0, 17], [-15, 9, -1, 7]] });
    const all = zone.scene.getObjectByProperty('isInstancedMesh', true) as InstancedMesh, [a, b] = [new Matrix4(), new Matrix4()]; all.getMatrixAt(0, a); all.getMatrixAt(1, b);
    const seen = new Vector3().setFromMatrixPosition(b).applyMatrix4(a.clone().invert()).multiplyScalar(17);
    assert.equal(all.count, 2); assert.ok(seen.z > 14 && seen.z < 18 && Math.abs(Math.abs(seen.x) - 7.4) < .6 && Math.abs(seen.y + 1) < .01, `${seen.toArray()}`); assert.ok(Math.abs(new Vector3().setFromMatrixScale(b).x - 7) < 1e-4);
  }
});

test('a flock that cannot be is refused with a way out', () => {
  const zone = new Zone('sea', 1), bad = (more: Partial<FlockOptions>, why: RegExp): void => { assert.throws(() => flock(zone, 'x', zone.random('x'), school(more)), why); };
  bad({ count: 0 }, /count is 0/); bad({ speed: 0 }, /speed 0/); bad({ spread: [1, 40, 0] }, /wider than its round/);
});
