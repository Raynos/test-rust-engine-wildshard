import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { decodeHero, encodeHero, fold, poseHero, skin, unfold, type Drive, type Hero } from '../src/hero.ts';
import { fromAfar } from '../src/hero-far.ts';
import { Plain } from '../src/hero-plain.ts';
import { teacher } from '../src/hero-moves.ts';
import { beyond, blank, clipOf, joinSurfaces, lighter, loop, Recorder, tidy, tidyBehind, usedPaints, type Shot } from '../src/hero-kit.ts';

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
  const two = decodeHero(encodeHero({ ...hero, levels: [...hero.levels, { index: hero.levels[0]!.index.slice(0, 3), error: 0, board: true }] }));
  assert.deepEqual(two.levels.map((l) => [l.index.length, !!l.board]), [[hero.levels[0]!.index.length, false], [3, true]]);
  const light = decodeHero(encodeHero({ ...hero, paints: [{ name: '', colour: [1, 1, 1], cut: true, spirit: 'hair' }, { name: '', colour: [1, 1, 1], spirit: 'skin' }, ...hero.paints] }));
  assert.deepEqual(light.paints.map((p) => [p.cut, p.spirit]), [[true, 'hair'], [false, 'skin'], [false, undefined]]);
  const lined = decodeHero(encodeHero({ ...hero, paints: [{ ...hero.paints[0]!, outline: true }] }));
  assert.deepEqual([lined.paints[0]!.outline, back.paints[0]!.outline], [true, undefined]);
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

test('paints that nobody has go, and a page gets no more than it takes', () => {
  const { hero } = post(), [grey] = hero.paints, many = Array.from({ length: 65 }, (_, i) => ({ ...grey!, name: `${i}`, colour: [i / 65, 0, 0] as const }));
  assert.throws(() => encodeHero({ ...hero, paints: many }), /65 paints, and the page takes 64/);
  hero.surface.paint.forEach((_, i) => { hero.surface.paint[i] = i % 2 ? 60 : 3; });
  const left = usedPaints(hero.surface, many);
  assert.deepEqual([left.map((p) => p.name), [...hero.surface.paint.slice(0, 3)]], [['3', '60'], [0, 1, 0]]);
  assert.equal(decodeHero(encodeHero({ ...hero, paints: left })).paints.length, 2);
});

test('far steps come behind the near ones, and no byte of those changes', () => {
  const { hero } = post(), near = hero.levels.filter((l) => !l.board).slice(0, 1), far = { surface: { ...hero.surface, position: hero.surface.position.map((v) => v * 1.01) }, index: near[0]!.index.slice(0, 12) };
  const all = joinSurfaces([{ surface: hero.surface, index: near[0]!.index }, far]), own = near[0]!.index.length;
  const old = tidy(hero.surface, near), now = tidyBehind(all.surface, [{ ...near[0]!, index: all.index.slice(0, own) }], [{ index: all.index.slice(own), error: 0.01 }]);
  const [a, b] = [encodeHero({ ...hero, ...old }), encodeHero({ ...hero, ...now })], end = 128 + old.surface.paint.length * 28;
  assert.equal(now.levels.length, 2);
  assert.ok(now.surface.paint.length > old.surface.paint.length);
  // The box in which places are rounded, and then all near corners.
  assert.deepEqual([b.subarray(32, 60), b.subarray(128, end)], [a.subarray(32, 60), a.subarray(128, end)]);
  assert.deepEqual(now.levels[0]!.index, old.levels[0]!.index);
});

test('a last step built by hand takes looks and bones from the body, and no byte of the near ones changes', () => {
  const { hero } = post(), own = hero.levels[0]!.index, plain = new Plain({ surface: hero.surface, index: own, kind: (v) => hero.surface.paint[v]! });
  plain.post([0, 0, 0], [0, 2, 0], 0.2);
  plain.face([[0, 1.2, 0], [0.5, 1.2, 0], [0, 1.9, 0]], { both: 0.02 });
  plain.hull([{ z: -0.1, out: [[0, 0], [0.1, 0.5]] }, { z: 0.1, out: [[0, 0], [0.1, 0.5]] }], { y: 0.4, in: 0.02, looks: [0.1, 0.4, 0] });
  const far = plain.behind([{ index: own, error: 0.1 }]), now = tidy(far.surface, far.levels), old = tidy(hero.surface, [{ index: own, error: 0 }]), { surface: s, levels } = now, last = levels[1]!.index;
  const [a, b] = [encodeHero({ ...hero, ...old }), encodeHero({ ...hero, ...now })], end = 128 + old.surface.paint.length * 28;
  assert.deepEqual([b.subarray(32, 60), b.subarray(128, end), levels[0]!.index], [a.subarray(32, 60), a.subarray(128, end), old.levels[0]!.index]);
  // Four sides, a cloth with two, and of the hull two sides with their rail inside, a deck and a stern.
  assert.equal(last.length / 3, 4 * 2 + 2 + (2 * 4 + 2 + 1));
  for (let i = 0; i < last.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => new Vector3().fromArray(s.position, last[i + k]! * 3)) as [Vector3, Vector3, Vector3], face = q.clone().sub(p).cross(r.clone().sub(p)), n = new Vector3().fromArray(s.normal, last[i]! * 3);
    assert.ok(i >= 24 || face.dot(n) > 0, 'a post is seen from outside');
    // Nothing stands out of the post, or its near corners would be rounded in another way.
    for (const v of [p, q, r]) { assert.ok(Math.abs(v.x) < 0.1001 && Math.abs(v.z) < 0.1001); if (Math.abs(v.y - 1) > 0.2) assert.equal(s.bones[last[i + [p, q, r].indexOf(v)]! * 4], v.y > 1 ? 1 : 0); }
  }
  assert.ok(Math.abs(levels[1]!.error - 0.15) < 1e-6);
});

test('from afar a body is one closed skin, though it is made of open parts', async () => {
  const { hero } = post(41), full = hero.levels[0]!.index, white = [0.5, 0.5] as const, picture = { data: new Uint8Array(4 * 4 * 4).fill(255), width: 4, height: 4 };
  // The post is open at both ends, and one triangle in five is missing.
  const torn = full.filter((_, i) => Math.floor(i / 3) % 5 > 0), { levels, paints } = await fromAfar(hero.surface, torn, hero.bones, [200, 40], { picture, paints: hero.paints, white }, 7, 3);
  assert.deepEqual(levels.map((l) => l.index.length / 3 <= 200 && l.index.length > 0), [true, true]);
  assert.ok(levels[1]!.index.length / 3 <= 40);
  for (const { surface: s, index } of levels) {
    // Corners in one place are one: each has as many edges to its left as to its right, or there is a hole.
    const at = (i: number): string => [0, 1, 2].map((k) => s.position[index[i]! * 3 + k]!.toFixed(5)).join(), edges = new Map<string, number>();
    for (let i = 0; i < index.length; i++) { const a = at(i), b = at(i - (i % 3) + ((i + 1) % 3)), [key, way] = a < b ? [`${a} ${b}`, 1] : [`${b} ${a}`, -1]; edges.set(key, (edges.get(key) ?? 0) + way); }
    assert.ok([...edges.values()].every((v) => v === 0));
    for (let i = 0; i < s.paint.length; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => s.position[i * 3 + k]!) as [number, number, number];
      assert.ok(Math.hypot(x, z) < 0.12 && y > -0.02 && y < 2.02);
      assert.equal(s.bones[i * 4], y > 1.03 ? 1 : y < 0.97 ? 0 : s.bones[i * 4]);
      assert.ok(s.paint[i]! >= 7 && s.paint[i]! < 7 + paints.length);
    }
  }
  assert.ok(paints.length <= 3 && paints.every((p) => p.colour.every((c) => Math.abs(c - 0.5) < 0.01)));
});

/**
 * The post with a clip of every kind, and where its bones go in each. crates/hero reads the same two files, so the
 * writer here and the reader there can't drift apart. After a wanted change: HERO_FIXTURE=write node --test test/hero.test.ts
 */
test('crates/hero has the file that this writes', () => {
  const { hero, root, low, high } = post(), recorder = new Recorder(root, [{ name: 'low', at: low }, { name: 'high', at: high, under: 'low' }]);
  const add = (name: string, drive: Drive, speed: number, tilt: (i: number) => number, more: object): void => {
    const shots: Shot[] = [];
    for (let i = 0; i < 8; i++) { high.quaternion.copy(about(tilt(i))); low.position.y = tilt(i) / 10; shots.push(recorder.take()); }
    high.quaternion.identity(); low.position.y = 0;
    const added = (more as { added?: boolean }).added, plain = recorder.take();
    hero.clips.push(clipOf({ name, drive, seconds: 1, speed, ...more }, added ? beyond(shots, shots.map(() => plain)) : shots, hero.bones));
  };
  const wave = (i: number): number => Math.sin((i / 8) * 2 * Math.PI);
  add('idle', 'time', 0, (i) => wave(i) * 0.05, { from: 0 });
  add('walk', 'stride', 2, (i) => wave(i) * 0.3, { from: 0, strides: 1, stride: 1.5, feet: [0, 0.5, 0.6, 0.1] });
  add('run', 'stride', 6, (i) => wave(i) * 0.9, { from: 0, strides: 1, stride: 3, feet: [0, 0.5, 0.3, 0.8] });
  add('jump', 'rise', 8, (i) => i * 0.1, {});
  add('fall', 'fall', 10, (i) => 0.7 + Math.min(i, 4) * 0.1, { from: 4 });
  add('land', 'time', 0, (i) => i * 0.02, { added: true });
  const file = encodeHero(hero), back = decodeHero(file), poses: number[] = [];
  for (const [i, clip] of back.clips.entries()) for (const sample of [0, 2.25, 6.5, 7.5]) {
    poses.push(i, sample);
    for (const m of poseHero(back, clip, sample)) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) poses.push(m.elements[c * 4 + r]!);
  }
  const at = new URL('../../../crates/hero/tests/', import.meta.url), want = Buffer.from(Float32Array.from(poses).buffer);
  if (process.env.HERO_FIXTURE === 'write') { writeFileSync(new URL('post.wshero', at), file); writeFileSync(new URL('post.poses', at), want); }
  assert.ok(existsSync(at), 'crates/hero is there');
  assert.ok(readFileSync(new URL('post.wshero', at)).equals(file), 'post.wshero is another file. If that is meant, raise VERSION and write it again');
  assert.ok(readFileSync(new URL('post.poses', at)).equals(want), 'post.poses differs');
});

test('what a hero teaches is the joints that all share, where they are in the clip', () => {
  const { hero, root, low, high } = post(), recorder = new Recorder(root, [{ name: 'low', at: low }, { name: 'high', at: high, under: 'low' }]), shots: Shot[] = [];
  for (let i = 0; i < 8; i++) { low.quaternion.copy(about(i * 0.1)); low.position.y = i * 0.01; shots.push(recorder.take()); }
  hero.clips.push(clipOf({ name: 'nod', drive: 'time', seconds: 2, speed: 0, from: 0 }, shots, hero.bones));
  const back = decodeHero(encodeHero(teacher(hero, ['nod']))), clip = hero.clips[0]!;
  assert.deepEqual(back.bones.map((b) => b.joint), ['hips']);
  for (let s = 0; s < clip.samples; s++) {
    const [there, here] = [poseHero(hero, clip, s)[0]!, poseHero(back, back.clips[0], s)[0]!];
    there.elements.forEach((v, i) => assert.ok(Math.abs(v - here.elements[i]!) < 1e-3, `${s}: ${v} and ${here.elements[i]}`));
  }
  assert.throws(() => teacher(hero, ['flies']), /no clip 'flies'.*\n {2}Fix/);
});
