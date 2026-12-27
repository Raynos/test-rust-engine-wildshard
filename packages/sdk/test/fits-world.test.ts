// What a world needs of a zone: each fault by a small zone that has it, beside one that hasn't.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CELL, fitsWorld, PAST } from '../src/fits-world.ts';
import { solid, type Zone } from '../src/index.ts';
import { build } from './helpers.ts';

const plain = new THREE.MeshStandardMaterial({ color: '#777777' });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, name = 'box'): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plain); m.position.set(x, y, z); m.name = name; return m; };
/** A floor at height 0, and whatever else. */
const zone = (more: (zone: Zone) => void) => build((z) => { z.scene.add(solid(box(400, 1, 400, 0, -.5, 0, 'floor'))); more(z); });
const faults = async (more: (zone: Zone) => void, past?: number): Promise<string[]> => fitsWorld(await zone(more), past).faults;
const spawn = (z: Zone): void => z.spawn([0, .1, 0]);

test('a zone that stays in its square, with ground under who arrives, is fine', async () => {
  assert.deepEqual(fitsWorld(await zone(spawn)), { faults: [], notes: [] });
});

test('a zone ends at its cell, and further out only where a world lets it', async () => {
  const to = (east: number) => (z: Zone): void => { spawn(z); z.scene.add(box(2, 2, 2, east - 1, 1, 0, 'long pier')); };
  assert.deepEqual(await faults(to(CELL)), []);
  const [over, ...none] = await faults(to(CELL + .5)); assert.deepEqual(none, []);
  assert.match(over!, /in the east it reaches 281\.8 m.* 0\.5 m too far.*long pier \(281\.8 m\).*write to whoever/);
  assert.deepEqual(await faults(to(CELL + PAST), PAST), []);
  assert.equal((await faults(to(CELL + PAST + .5), PAST)).length, 1);
  // Between its square and the end of its cell the roads run: it is told, and no more.
  const near = fitsWorld(await zone(to(260))); assert.deepEqual(near.faults, []); assert.match(near.notes[0]!, /east.*long pier/);
});

test('each side is looked at by itself, turned things too', async () => {
  const turned = (z: Zone): void => { spawn(z); const m = box(80, 1, 1, 0, 1, -250, 'fallen mast'); m.rotation.y = Math.PI / 2; z.scene.add(m); z.scene.add(box(2, 2, 2, -299, 1, 0, 'far rock')); };
  const said = await faults(turned);
  assert.equal(said.length, 2); assert.match(said[0]!, /in the west.*far rock/); assert.match(said[1]!, /in the north it reaches 290\.0.*fallen mast/);
});

test('what a world may allow is 0 to 24 m', async () => {
  const open = await zone(spawn);
  for (const wrong of [25, -1, NaN, Infinity]) assert.throws(() => fitsWorld(open, wrong), /0 to 24 m/);
});

test('somebody has to be able to arrive, and to stand there', async () => {
  assert.match((await faults(() => {}))[0]!, /nobody can arrive/);
  assert.match((await faults((z) => z.spawn([0, 9, 0])))[0]!, /hangs in the air: the ground is 9\.0 m lower/);
  assert.match((await faults((z) => z.spawn([220, 0, 0])))[0]!, /hangs in the air: nothing is under it/);
  assert.match((await faults((z) => z.spawn([0, 0, 255])))[0]!, /outside the zone's 500 m square/);
  assert.match((await faults((z) => { spawn(z); z.scene.add(box(4, .2, 4, 0, 1.3, 0)); }))[0]!, /no place to stand: something is 1\.2 m over/);
  // A roof that is high enough, and a step, are no fault.
  assert.deepEqual(await faults((z) => { spawn(z); z.scene.add(box(4, .2, 4, 0, 2.2, 0), box(1, .2, 1, 0, .1, 0)); }), []);
});

test('only the first spawn can be a fault, since the engine takes no other', async () => {
  const said = fitsWorld(await zone((z) => { spawn(z); z.spawn([0, 30, 0]); }));
  assert.deepEqual(said.faults, []); assert.match(said.notes[0]!, /spawn 2 .* hangs in the air/);
});
