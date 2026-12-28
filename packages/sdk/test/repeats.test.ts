// Things merged into one shape many times become copies again, and nothing in the picture moves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shareRepeats } from '../src/index.ts';
import { build } from './helpers.ts';

/** A lamp: post, arm and glass, 3 pieces and more. Its colours are multiplied by `tint`. */
function lamp(at: THREE.Matrix4, tint = [1, 1, 1]): THREE.BufferGeometry[] {
  return [[new THREE.CylinderGeometry(.1, .2, 4, 8).translate(0, 2, 0), .4], [new THREE.BoxGeometry(1.2, .1, .1).translate(.5, 3.9, 0), .3], [new THREE.IcosahedronGeometry(.3, 1).translate(1, 3.5, 0), .9]].map(([g, c]) => {
    const s = (g as THREE.BufferGeometry).index ? (g as THREE.BufferGeometry) : withIndex(g as THREE.BufferGeometry), n = s.attributes.position.count;
    s.deleteAttribute('uv'); s.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (c as number) * tint[i % 3]), 3));
    return s.applyMatrix4(at);
  });
}
function withIndex(g: THREE.BufferGeometry): THREE.BufferGeometry { g.setIndex([...Array(g.attributes.position.count).keys()]); return g; }
/** Something there is only one of. */
function rock(seed: number, x: number): THREE.BufferGeometry {
  const g = withIndex(new THREE.IcosahedronGeometry(1, 1)), p = g.attributes.position; g.deleteAttribute('uv');
  for (let i = 0; i < p.count; i++) { const k = 1 + .3 * Math.sin(p.getX(i) * 7 * seed + p.getY(i) * 11 + p.getZ(i) * 5 * seed); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(.5), 3));
  return g.translate(x, 0, -9);
}
const place = (x: number, z: number, turn = 0, size = 1): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(turn)).multiply(new THREE.Matrix4().makeScale(size, size, size));
/** The middle and colour of every triangle in a scene, sorted. */
function triangles(root: THREE.Object3D): number[][] {
  const out: number[][] = [], v = new THREE.Vector3(), m = new THREE.Matrix4(), c = new THREE.Color(); root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh; if (!mesh.isMesh) return; const { position: p, color } = mesh.geometry.attributes, idx = mesh.geometry.index!;
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      m.identity(); c.setRGB(1, 1, 1); if (mesh.isInstancedMesh) { mesh.getMatrixAt(k, m); if (mesh.instanceColor) mesh.getColorAt(k, c); } m.premultiply(mesh.matrixWorld);
      for (let t = 0; t < idx.count; t += 3) { const s = [0, 0, 0, color.getX(idx.getX(t)) * c.r, color.getY(idx.getX(t)) * c.g, color.getZ(idx.getX(t)) * c.b]; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(p, idx.getX(t + j)).applyMatrix4(m); s[0] += v.x / 3; s[1] += v.y / 3; s[2] += v.z / 3; } out.push(s); }
    }
  });
  const key = (s: number[]): number => Math.round(s[0] * 50) * 1e8 + Math.round(s[1] * 50) * 1e4 + Math.round(s[2] * 50);
  return out.sort((a, b) => key(a) - key(b));
}
const material = new THREE.MeshStandardMaterial({ vertexColors: true });
const spots: [THREE.Matrix4, number[]?][] = [[place(0, 0), [.5, .7, 1]], [place(6, 1, .7)], [place(12, 0, 2.1, 1.3)], [place(18, 2, 4), [1, .8, .9]], [place(24, 0, 5.5, .8)]];

test('a lamp merged five times is stored once, and every triangle stays where it was', () => {
  const pieces = spots.flatMap(([m, t], i) => [...lamp(m, t), rock(i + 1, i * 5)]), one = mergeGeometries(pieces.slice(0, 12)), two = mergeGeometries(pieces.slice(12));
  const root = new THREE.Group(), hold = new THREE.Group(); hold.position.set(3, 1, 2); hold.rotation.y = 1; root.add(new THREE.Mesh(one, material), hold); hold.add(new THREE.Mesh(two, material));
  const before = triangles(root), report = shareRepeats(root), after = triangles(root), lampSize = lamp(place(0, 0)).reduce((s, g) => s + g.index!.count / 3, 0);
  assert.equal(report.things, 1); assert.equal(report.copies, 5);
  assert.equal(report.before - report.after, lampSize * 4, 'four lamps fewer are stored');
  assert.equal(after.length, before.length);
  for (let i = 0; i < before.length; i++) for (let k = 0; k < 6; k++) assert.ok(Math.abs(before[i][k] - after[i][k]) < .012, `triangle ${i}: ${before[i]} became ${after[i]}`);
});

test('what differs in shape, colour or named data stays merged', () => {
  const run = (pieces: THREE.BufferGeometry[], options = {}): number => { const root = new THREE.Group(); root.add(new THREE.Mesh(mergeGeometries(pieces), material)); return shareRepeats(root, options).copies; };
  assert.equal(run([1, 2, 3, 4].map((s) => rock(s, s * 4))), 0, 'rocks that are all different');
  assert.equal(run(spots.slice(0, 2).flatMap(([m]) => lamp(m))), 0, 'only two of them');
  const blue = lamp(place(40, 0)); (blue[2].attributes.color.array as Float32Array).set([.1, .1, .9]);
  assert.equal(run([...spots.slice(0, 3).flatMap(([m]) => lamp(m)), ...blue]), 3, 'one with an odd spot is no copy');
  const marked = spots.map(([m], i) => lamp(m).map((g) => g.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(i % 2), 1)))).flat();
  assert.equal(run(marked), 3, 'other data must agree');
  assert.equal(run(marked, { ignore: ['kind'] }), 5, 'unless it may differ');
});

test('the pack holds the thing once, with its places and tints', async () => {
  const open = await build((zone) => { zone.add(new THREE.Mesh(mergeGeometries(spots.flatMap(([m, t]) => lamp(m, t))), material)); shareRepeats(zone.scene); });
  assert.equal(open.pack.meshes.length, 1); assert.equal(open.pack.instances.length, 1); assert.equal(open.pack.instances[0].xf.n, 5);
  const tints = [...open.f32(open.pack.instances[0].tint!, 4)];
  assert.ok(Math.max(...tints) <= 1.0001 && Math.min(...tints) < .6, 'the brightest copy has tint 1, since the engine keeps no more');
});

test('with a limit the single thing is found, not the row it stands in', () => {
  // Three rows of four lamps each, all rows alike.
  const row = (x: number): THREE.BufferGeometry[] => [0, 4, 8, 12].flatMap((z) => lamp(place(x, z))), size = lamp(place(0, 0)).reduce((s, g) => s + g.index!.count / 3, 0);
  const made = (most?: number): ReturnType<typeof shareRepeats> => { const root = new THREE.Group(); root.add(new THREE.Mesh(mergeGeometries([...row(0), ...row(20), ...row(40)]), material)); return shareRepeats(root, most ? { most } : {}); };
  assert.equal(made().copies, 3, 'the longest run is the row'); assert.equal(made(size).copies, 12); assert.equal(made(size).after, size);
});
