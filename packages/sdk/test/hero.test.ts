import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { decodeHero, encodeHero, fold, poseHero, skin, unfold, type Hero } from '../src/hero.ts';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, Recorder, tidy, type Shot } from '../src/hero-kit.ts';

const X = new Vector3(1, 0, 0), about = (angle: number): Quaternion => new Quaternion().setFromAxisAngle(X, angle);

/** A post of two bones, a metre each, with `rings` rings of four corners. */
function post(rings = 9): { hero: Hero; low: Object3D; high: Object3D; root: Object3D } {
  const root = new Object3D(), low = new Object3D(), high = new Object3D(), surface = blank(rings * 4), index: number[] = [];
  root.add(low); low.add(high); high.position.y = 1; root.updateMatrixWorld(true);
  for (let i = 0; i < rings * 4; i++) {
    const r = Math.floor(i / 4), a = (i % 4) * Math.PI / 2, y = (r / (rings - 1)) * 2;
    surface.position.set([Math.cos(a) * 0.1, y, Math.sin(a) * 0.1], i * 3); surface.normal.set([Math.cos(a), 0, Math.sin(a)], i * 3);
    surface.uv.set([(i % 4) / 4, y / 2], i * 2); surface.bones[i * 4] = y > 1 ? 1 : 0; surface.weights[i * 4] = 1; surface.finish.set([0, 0.5, 0], i * 3);
    if (r < rings - 1) { const n = r * 4 + ((i + 1) % 4); index.push(i, i + 4, n, n, i + 4, n + 4); }
  }
  const recorder = new Recorder(root, [{ name: 'low', at: low, joint: 'hips' }, { name: 'high', at: high, under: 'low' }]);
  const bones = recorder.rest((b) => b.at.matrixWorld.clone().invert());
  return { root, low, high, hero: { name: 'Post', tall: 2, bones, paints: [{ name: 'grey', colour: [0.5, 0.5, 0.5] }], surface, levels: [{ index: Uint32Array.from(index), error: 0 }], clips: [], picture: { bytes: new Uint8Array([1, 2, 3]), width: 4, height: 8 } } };
}

test('a hero comes back from its file as it went in', () => {
  const { hero, root, low, high } = post(), recorder = new Recorder(root, [{ name: 'low', at: low }, { name: 'high', at: high, under: 'low' }]), shots: Shot[] = [];
  for (let i = 0; i < 8; i++) { high.quaternion.copy(about(i * 0.1)); low.position.y = i * 0.01; root.position.z += 1; shots.push(recorder.take()); }
  hero.clips.push(clipOf({ name: 'nod', drive: 'stride', seconds: 2, speed: 3, from: 0, strides: 2, stride: 1.5, feet: [0, 0.5, 0.25, 0.75] }, shots, hero.bones));
  const back = decodeHero(encodeHero(hero)), clip = back.clips[0]!;
  assert.equal(back.name, 'Post');
  assert.deepEqual(back.bones.map((b) => [b.name, b.parent, b.joint]), [['low', -1, 'hips'], ['high', 0, undefined]]);
  assert.deepEqual([...back.levels[0]!.index], [...hero.levels[0]!.index]);
  assert.deepEqual({ ...back.picture, bytes: [...back.picture.bytes] }, { bytes: [1, 2, 3], width: 4, height: 8 });
  assert.deepEqual([clip.name, clip.drive, clip.samples, clip.from, clip.seconds, clip.speed, clip.strides, clip.stride, clip.feet], ['nod', 'stride', 8, 0, 2, 3, 2, 1.5, [0, 0.5, 0.25, 0.75]]);
  // The body travelled 8 m, and none of that is in the clip.
  assert.equal(clip.tracks.length, 2);
  for (const s of [0, 3, 7]) {
    const a = skin(hero.surface, poseHero(hero, hero.clips[0], s)).position, b = skin(back.surface, poseHero(back, clip, s)).position;
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]!) < 2e-4, `sample ${s}, number ${i}: ${v} and ${b[i]}`));
  }
});

test('weights add up to 255 and directions survive folding', () => {
  const { hero } = post(), n = 3;
  hero.surface.weights.set([1 / 3, 1 / 3, 1 / 3, 0], n * 4);
  const w = decodeHero(encodeHero(hero)).surface.weights.subarray(n * 4, n * 4 + 4);
  assert.equal(Math.round(w.reduce((a, b) => a + b, 0) * 255), 255);
  for (const v of [[0, 0, 1], [0, 0, -1], [0.6, -0.8, 0], [-0.48, 0.6, -0.64]] as const) unfold(...fold(v[0], v[1], v[2])).forEach((c, i) => assert.ok(Math.abs(c - v[i]!) < 1e-6));
});

test('a file that is damaged or too large is refused', () => {
  const { hero } = post(), file = encodeHero(hero);
  assert.throws(() => decodeHero(file.subarray(0, file.length - 16)), /cut short/);
  assert.throws(() => decodeHero(Buffer.concat([Buffer.from('nope'), file.subarray(4)])), /not a hero/);
  const other = Buffer.from(file); other.writeUInt32LE(9, 4);
  assert.throws(() => decodeHero(other), /version 9/);
  hero.bones[0]!.parent = 1;
  assert.throws(() => encodeHero(hero), /before its parent/);
});

test('a loop ends where it begins, and only in the bones that are asked for', () => {
  const shot = (v: number): Shot => [{ move: new Vector3(v, 0, 0), turn: about(v / 10) }, { move: new Vector3(v, 0, 0), turn: new Quaternion() }];
  const shots = [0, 1, 2, 3, 4, 5, 6, 7].map(shot), out = loop(shots, [-3, -2, -1].map(shot), (b) => b === 0);
  assert.deepEqual(out.slice(0, 5), shots.slice(0, 5));
  assert.ok(Math.abs(out[7]![0]!.move.x - -1) < 1.5, 'the last shot lies near the one before the first');
  assert.equal(out[7]![1]!.move.x, 7);
});

test('an added clip does the same on top of another pose', () => {
  const plain: Shot = [{ move: new Vector3(0, 1, 0), turn: about(0.2) }], bent: Shot = [{ move: new Vector3(0, 0.8, 0), turn: about(0.5) }], [more] = beyond([bent], [plain]);
  assert.ok(Math.abs(more![0]!.move.y + 0.2) < 1e-9 && more![0]!.turn.angleTo(about(0.3)) < 1e-6);
  const bones = [{ name: 'a', parent: -1, move: new Vector3(0, 1, 0), turn: about(0.2), scale: new Vector3(1, 1, 1), inverse: new Matrix4() }];
  const clip = clipOf({ name: 'dip', drive: 'time', seconds: 1, speed: 0, added: true }, [more!], bones), [m] = poseHero({ bones }, clip, 0);
  assert.ok(Math.abs(m!.elements[13]! - 0.8) < 1e-6 && new Quaternion().setFromRotationMatrix(m!).angleTo(about(0.5)) < 1e-6);
});

test('fewer triangles keep the joint, and corners nobody uses go', async () => {
  const { hero } = post(41), full = hero.levels[0]!.index, less = await lighter(hero.surface, full, hero.bones, 100);
  assert.ok(less.index.length / 3 <= 100 && less.index.length > 0 && less.error < 0.02);
  const t = tidy(hero.surface, [less]);
  assert.equal(t.surface.paint.length, new Set(less.index).size);
  // Each triangle's corners are where they were.
  less.index.forEach((v, i) => assert.equal(t.surface.position[t.levels[0]!.index[i]! * 3 + 1], hero.surface.position[v * 3 + 1]));
  const two = joinSurfaces([{ surface: hero.surface, index: full }, { surface: hero.surface, index: full }]);
  assert.equal(two.index[full.length], full[0]! + hero.surface.paint.length);
});
