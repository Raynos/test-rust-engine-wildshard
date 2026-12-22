import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { solid } from '../src/index.ts';
import { moverMatrix } from '../src/movers.ts';
import type { OpenPack } from '../src/read.ts';
import { box, build, close, refuses } from './helpers.ts';

/** Where copy 0 of a group is at a time, in zone metres. */
function where(open: OpenPack, group: number, seconds: number): number[] {
  const g = open.pack.instances[group], x = open.f32(g.xf, 12), movers = open.pack.movers.map((m) => ({ ...m, keys: open.f32(m.keys, 8) }));
  return new THREE.Vector3(x[3], x[7], x[11]).applyMatrix4(moverMatrix(movers, g.mover!, seconds)).toArray();
}

test('a path runs at an even speed, waits at both ends and closes its loop', async () => {
  const open = await build((zone) => { zone.mover('lift', solid(box('b')), { seconds: 26, wait: 3, back: true, path: [[0, 0, 0], [0, 2, 0], [0, 10, 0]] }); });
  for (const [t, y] of [[0, 0], [5, 5], [10, 10], [12.9, 10], [18, 5], [23, 0], [25.9, 0], [31, 5]]) close(where(open, 0, t), [0, y, 0], 1e-4);
  assert.equal(open.pack.colliders[0].instances, 0);
  close(open.pack.zone.bounds, [-0.5, -0.5, -0.5, 0.5, 10.5, 0.5], 0.15);      // the whole sweep counts
});

test('movers keep to the group they sit in, and one can ride another', async () => {
  const open = await build((zone) => {
    const group = new THREE.Group(), deck = new THREE.Group(), arm = box('arm');
    group.position.set(100, 0, 0); group.rotation.y = Math.PI / 2; group.scale.setScalar(2);
    zone.add(group); group.add(deck);
    arm.position.set(1, 0, 0); arm.scale.setScalar(3);
    const lamp = new THREE.PointLight('white', 1, 5); lamp.position.set(0, 1, 0);
    const rail = box('rail'); rail.visible = false; solid(rail);
    deck.add(new THREE.Group().add(arm), lamp, rail);
    zone.mover('deck', deck, { seconds: 10, path: [[0, 0, 0], [5, 0, 0]], back: true });
    zone.mover('arm', arm, { seconds: 10, spin: { axis: [0, 1, 0], turns: 1 }, wave: { axis: [1, 0, 0], metres: 1, times: 1 } });
  });
  assert.equal(open.pack.movers[1].parent, 0);
  close(where(open, 0, 0), [100, 0, -2], 1e-4);          // +x in the group is -z in the zone, twice as far
  close(where(open, 0, 2.5), [100, 0, -9], 1e-4);        // 5 along the path's half, 1 for the arm, 1 for the wave
  const x = open.f32(open.pack.instances[0].xf, 12);
  close([x[0], x[5], x[10]], [6, 6, 6], 1e-4);
  close(open.pack.lights[0].pos, [0, 2, 0]); assert.equal(open.pack.lights[0].mover, 0);
  assert.equal(open.pack.colliders[0].mover, 0); assert.equal(open.pack.colliders[0].instances, undefined);
});

test('poses worked out by code are sampled, and turns take the short way', async () => {
  const open = await build((zone) => {
    zone.mover('whale', box('b'), { seconds: 100, samples: 200, pose: (t, o) => { const a = t * 2 * Math.PI; o.position.set(50 * Math.cos(a), 0, 50 * Math.sin(a)); o.rotation.y = -a; } });
  });
  close(where(open, 0, 37.5), [50 * Math.cos(0.75 * Math.PI), 0, 50 * Math.sin(0.75 * Math.PI)], 0.01);
  const k = open.f32(open.pack.movers[0].keys, 8);
  for (let i = 8; i < k.length; i += 8) assert.ok(k[i + 4] * k[i - 4] + k[i + 5] * k[i - 3] + k[i + 6] * k[i - 2] + k[i + 7] * k[i - 1] > 0.99);
});

test('switches wait at their first stop and rides park their craft', async () => {
  const open = await build((zone) => {
    zone.mover('gate', box('b'), { kind: 'switch', seconds: 3, stops: [{ position: [0, 1, 0] }, { position: [0, 6, 0] }] });
    zone.ride('skiff', { kind: 'flyer', at: [4, 5, 6], facing: 1, craft: box('c') });
  });
  close(where(open, 0, 2), [0, 1, 0]); close(where(open, 1, 2), [4, 5, 6]);
  assert.equal(open.pack.rides[0].mover, 1); assert.equal(open.pack.movers[1].kind, 'craft');
});

test('loops that would jump, and paths that would bend, are refused', async () => {
  await refuses((z) => { z.mover('ship', box('b'), { seconds: 5, path: [[0, 0, 0], [9, 0, 0]] }); }, /ship/, /does not end its loop where it starts/);
  await refuses((z) => { z.mover('fan', box('b'), { seconds: 5, spin: { axis: [0, 1, 0], turns: 1.5 } }); }, /fan/, /would jump/);
  await refuses((z) => { z.mover('late', box('b'), { seconds: 5, wait: 3, back: true, path: [[0, 0, 0], [9, 0, 0]] }); }, /late/, /waits 6 s in a 5 s loop/);
  await refuses((z) => { const g = z.part('squash'); g.scale.y = 2; g.add(z.mover('cart', box('b'), { seconds: 5, wave: { axis: [1, 0, 0], metres: 1, times: 1 } })); }, /squash\/cart/, /stretched or mirrored/);
});
