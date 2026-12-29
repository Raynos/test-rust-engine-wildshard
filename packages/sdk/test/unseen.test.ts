// The unseen walls of a room come back where people would fall, and nowhere else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { type RoomShape, unseenWalls, type UnseenOptions } from '../src/index.ts';
import { build } from './helpers.ts';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, turn = 0): RoomShape => {
  const g = new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z); return { points: g.attributes.position.array, index: g.index!.array };
};
/** A deck of 10 by 10 m whose floor lies at 0, 20 m over a yard. Its rim to the north is at z = -5. */
const deck = box(10, .4, 10, 0, -.2, 0), yard = box(80, 1, 80, 0, -20.5, 0), rail = box(10, 1.1, .1, 0, .55, -4.9);
const find = (shapes: RoomShape[], more: Partial<UnseenOptions> = {}) => unseenWalls(shapes, { name: 'walls', ...more });
/** Middle and front of every wall. */
function walls(mesh: THREE.Mesh): { min: THREE.Vector3; max: THREE.Vector3; front: THREE.Vector3 }[] {
  const p = mesh.geometry.attributes.position, I = mesh.geometry.index!, out = [], at = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(p, I.getX(i));
  for (let t = 0; t < I.count; t += 3) { const [a, b, c] = [at(t), at(t + 1), at(t + 2)], all = new THREE.Box3().setFromPoints([a, b, c]); out.push({ min: all.min, max: all.max, front: b.clone().sub(a).cross(c.clone().sub(a)).normalize() }); }
  return out;
}

test('a wall at a deep fall comes back once, as long as it was, front to the floor and too high to climb', () => {
  const { mesh, metres, places } = find([deck, yard, rail]);
  assert.ok(Math.abs(metres - 10) < .11, `${metres} m`); assert.equal(places.length, 1); assert.ok(Math.abs(places[0].fall - 20) < .01 && Math.abs(places[0].metres - metres) < 1e-9);
  assert.equal(mesh!.visible, false);
  for (const { min, max, front } of walls(mesh!)) { assert.ok(front.z > .999, 'it holds those who stand on the deck'); assert.ok(max.y >= 1.4 - 1e-6 && min.y < 0); assert.ok(min.z > -4.9 && max.z < -4.8, 'on the side of the floor'); }
});

test('it stands turned as the room has it, and a ribbon without thickness counts too, whichever way it is wound', () => {
  const turn = .7, spin = (s: RoomShape): RoomShape => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(s.points), 3)).rotateY(turn); return { points: g.attributes.position.array, index: s.index }; };
  const points = [-5, 0, -4.9, -5, 1.3, -4.9, 5, 0, -4.9, 5, 1.3, -4.9], front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  for (const index of [[0, 1, 2, 1, 3, 2], [0, 2, 1, 1, 2, 3]]) {
    const got = find([deck, yard, { points, index }].map(spin)); assert.ok(Math.abs(got.metres - 10) < .01, `${got.metres} m`);
    for (const w of walls(got.mesh!)) assert.ok(w.front.dot(front) > .999);
  }
});

test('no wall where the room has none, where the fall is short, where there is floor on both sides, for a kerb, or for something thick', () => {
  const none = (why: string, shapes: RoomShape[], more?: Partial<UnseenOptions>): void => { const got = find(shapes, more); assert.equal(got.mesh, null, why); assert.deepEqual([got.metres, got.places], [0, []], why); };
  none('an open rim', [deck, yard]);
  none('a fall of 4 m', [deck, box(80, 1, 80, 0, -4.5, 0), rail]);
  none('in the middle of the deck', [deck, yard, box(10, 1.1, .1, 0, .55, 0)]);
  none('a kerb', [deck, yard, box(10, .5, .1, 0, .25, -4.9)]);
  none('a house wall two metres thick', [deck, yard, box(10, 3, 2, 0, 1.5, -5)]);
  const post = new THREE.CylinderGeometry(.6, .6, 3, 8).translate(0, 1.5, -4.6); none('a post, which people walk round', [deck, yard, { points: post.attributes.position.array, index: post.index!.array }]);
  none('the land lies close under it', [deck, rail], { ground: () => -3 });
  none('a hill behind it', [deck, yard, rail], { ground: (_x, z) => (z < -4.95 ? 3 : -25) }); none('the edge of the zone', [deck, yard, rail].map(({ points, index }) => ({ points: Array.from(points, (v, i) => (i % 3 === 0 ? v + 252 : v)), index })));
  none('nothing at all behind it: the inside of a rock', [deck, rail]); none('nor any land', [deck, rail], { ground: () => [] });
  assert.ok(Math.abs(find([deck, rail], { ground: () => -9 }).places[0].fall - 9) < .01);
  none('a cave under the land', [deck, rail], { ground: () => [30, -3] }); assert.ok(find([deck, rail], { ground: () => [30, -9] }).metres > 9, 'a cave with a deep fall');
  assert.ok(find([deck, box(80, 1, 80, 0, -4.5, 0), rail], { fall: 2.5 }).metres > 9);
});

test('a wall along stairs goes with them, and one for two floors stands on both', () => {
  const steps = Array.from({ length: 20 }, (_, i) => box(2, .2, .4, 0, i * .2 - .1, i * .4)), ribbon = { points: [1, 0, 0, 1, 1.2, 0, 1, 4, 8, 1, 5.2, 8], index: [0, 1, 2, 1, 3, 2] };
  const got = find([...steps, yard, ribbon]); assert.ok(got.metres > 7, `${got.metres} m`);
  for (const w of walls(got.mesh!)) { assert.ok(w.front.x < -.999); const floor = Math.floor((w.min.z + w.max.z) / 2 / .4 + .5) * .2; assert.ok(w.min.y < floor && w.max.y > floor + 1.1, `at z ${w.min.z} from ${w.min.y} to ${w.max.y}, floor ${floor}`); }
  const upper = box(10, .4, 10, 0, 3.8, 0), high = find([deck, upper, yard, box(10, 6, .1, 0, 3, -4.9)]); assert.ok(Math.abs(high.metres - 20) < .3, `${high.metres} m on two floors`);
});

test('walls can be asked for at some places only, or left out at some, and a place without a wall is a mistake', () => {
  const got = find([deck, yard, rail], { leaveOut: [{ at: [4, 0, -4.9], radius: 1.5 }] }); assert.ok(got.metres > 6 && got.metres < 8.1, `${got.metres} m`);
  for (const w of walls(got.mesh!)) assert.ok(Math.min(w.max.x, 5) < 3.1);
  const some = find([deck, yard, rail], { only: [{ at: [4, 0, -4.9], radius: 1.5 }] }); assert.ok(Math.abs(some.metres + got.metres - 10) < .11); for (const w of walls(some.mesh!)) assert.ok(w.min.x > 1.9);
  for (const word of ['only', 'leaveOut']) assert.throws(() => find([deck, yard, rail], { [word]: [{ at: [40, 0, 0], radius: 1 }] }), new RegExp(`no wall within 1 m of 40, 0, 0, a place of .${word}`));
  assert.throws(() => find([]), /no solid shapes/); assert.throws(() => find([{ points: [0, 0, 0, 1, 1, 1] }]), /whole number of triangles/); assert.throws(() => find([deck], { tall: .5 }), /tall is 0.5/);
});

test('in the pack it is solid for whoever is on foot, and nothing is drawn', async () => {
  const drawn = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(10, .4, 10), new THREE.MeshStandardMaterial()), bare = await build((zone) => { zone.add(drawn()); });
  const open = await build((zone) => { zone.add(drawn(), find([deck, yard, rail], { surface: 'wood' }).mesh!); });
  assert.deepEqual(open.pack.colliders.map((c) => [c.surface, c.always, c.onFoot]), [['wood', true, true]]); assert.equal(open.pack.instances.length, bare.pack.instances.length);
});
