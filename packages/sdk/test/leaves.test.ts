// Loose leaves with their own detail steps, and haze that lies low.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { leaves } from '../src/index.ts';
import { drawPicture } from '../src/picture.ts';
import { checkPack } from '../src/read.ts';
import { build } from './helpers.ts';

/** n diamonds of two triangles in a ball, in a plain order that runs from the bottom up. */
function crown(n: number): THREE.BufferGeometry {
  const p: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const y = (i / n) * 2 - 1, a = i * 2.4, r = Math.sqrt(1 - y * y), [x, z] = [Math.cos(a) * r * 3, Math.sin(a) * r * 3], s = 0.05 + 0.02 * ((i * 7) % 5) / 5;
    p.push(x - s, y * 3, z, x, y * 3, z + s, x, y * 3, z - s, x + s, y * 3, z);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); g.name = 'crown';
  return g;
}

test('a crown keeps every leaf, and any first part of it covers it evenly', async () => {
  const open = await build((zone) => { zone.add(new THREE.Mesh(leaves(crown(2000)), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }))); });
  assert.deepEqual(checkPack(open), []);
  const mesh = open.pack.meshes[0], { each, steps } = mesh.leaves!, pos = open.f32(mesh.pos, 3), idx = open.u32(mesh.idx);
  assert.equal(each, 2);
  assert.deepEqual(steps[0], [2000, 1]);
  assert.ok(steps.at(-1)![0] >= 120 && steps.at(-1)![0] < 260, 'it goes down to a few hundred triangles');
  for (let k = 1; k < steps.length; k++) assert.ok(steps[k][0] < steps[k - 1][0] && steps[k][1] >= steps[k - 1][1]);
  for (const [keep, scale] of steps) {
    assert.ok(Math.abs((keep * scale * scale) / 2000 - 1) < 0.15, 'the leaf area stays');
    const eighth = new Array(8).fill(0);
    for (let l = 0; l < keep; l++) { const v = idx[l * 6] * 3; eighth[(pos[v] > 0 ? 1 : 0) + (pos[v + 1] > 0 ? 2 : 0) + (pos[v + 2] > 0 ? 4 : 0)]++; }
    assert.ok(Math.min(...eighth) > (keep / 8) * 0.6, `each eighth of the crown has its share of ${keep}: ${eighth}`);
  }
  assert.equal(new Set(Array.from({ length: 2000 }, (_, l) => idx[l * 6])).size, 2000, 'no leaf is lost or doubled');
});

test('leaves that are not alike, or have several materials, are refused with a reason', () => {
  const odd = crown(20); odd.setIndex([...odd.index!.array].slice(0, -3));
  assert.throws(() => leaves(odd), /leaves 'crown'.*same number of triangles/s);
  const two = crown(20); two.addGroup(0, 60, 0); two.addGroup(60, 60, 1);
  assert.throws(() => leaves(two), /several material groups/);
});

test('a pack whose leaf steps are wrong does not pass', async () => {
  const open = await build((zone) => { zone.add(new THREE.Mesh(leaves(crown(600)), new THREE.MeshStandardMaterial())); });
  open.pack.meshes[0].leaves!.steps[1][1] = 0.5;
  assert.match(checkPack(open).join('\n'), /leaf step 1/);
});

test('low haze is stored, and is thicker low down', async () => {
  const open = await build((zone) => {
    zone.fog({ colour: '#ffffff', density: 0, low: { density: 0.01, height: 20 } });
    zone.sun(null); zone.sky({ zenith: '#000000', horizon: '#000000', ground: '#000000' });
    for (const y of [0, 80]) { const m = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 1), new THREE.MeshStandardMaterial({ color: '#000000' })); m.position.set(0, y, -100); zone.add(m); }
  });
  assert.deepEqual(open.pack.spaces[0].fog.low, { density: 0.01, height: 20 });
  assert.deepEqual(checkPack(open), []);
  const [{ decodePng }] = [await import('../src/png.ts')], grey = (y: number): number => { const { data, width, height } = decodePng(drawPicture(open, { from: [0, y, 0], to: [0, y, -100], width: 32, height: 18, shadows: false })); return data[((height / 2) * width + width / 2) * 4]; };
  assert.ok(grey(0) > grey(80) + 60, `${grey(0)} low, ${grey(80)} high`);
});
