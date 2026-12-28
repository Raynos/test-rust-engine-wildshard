// Leaves that a zone draws from numbers, and says so.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { far, foliage, stems, type LeafForm, type LeafRow, type StemRow } from '../src/index.ts';
import { build, refuses } from './helpers.ts';

const form: LeafForm = { points: 4, corners: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, .5, -.2, -1, 0, .5, 2, .5, .2, 1, 1, .5, 3], triangles: [0, 1, 2, 0, 3, 1] };
const row = (x: number, kind = 0): LeafRow => ({ at: [x, 1, 0], yaw: 1, rise: .5, droop: .4, roll: 0, fold: .2, long: .1, wide: 1, kind, color: [.1, .4, .05], fourth: .5, out: [0, 1, 0], round: 0, fine: x > 1 });
const plant = (rows: LeafRow[]): THREE.Mesh => { const g = new THREE.PlaneGeometry(1, 1); g.name = 'plant'; return new THREE.Mesh(foliage(g, { fine: form, plain: form, rows }), new THREE.MeshStandardMaterial()); };

test('the numbers of leaves go into the pack beside their triangles', async () => {
  const open = await build((zone) => { const m = plant([row(0), row(2)]); m.position.set(3, 0, 4); far(m, 'none', { thin: 40, gone: 60 }); zone.add(m); });
  const f = open.pack.meshes[0]!.foliage!, rows = open.f32(f.rows, 20);
  assert.equal(rows.length, 40);
  assert.deepEqual([...rows.slice(20, 24)].map((v) => Math.round(v * 100) / 100), [2, 1, 0, 1]);
  assert.deepEqual([rows[19], rows[39]], [0, 1]);
  assert.deepEqual([f.fine.points, f.fine.triangles], [4, [...form.triangles]]);
});
test('stems go into the pack as three points each', async () => {
  const stem: StemRow = { at: [1, 2, 3], mid: [.1, .2, 0], end: [.3, .3, .1], thick: .006, turn: .25, color: [.1, .4, .05], fourth: .7 };
  const of = (rows: StemRow[]): THREE.Mesh => { const g = new THREE.PlaneGeometry(1, 1); g.name = 'stem'; return new THREE.Mesh(stems(g, { sides: 3, uv: [.5, .5], rows }), new THREE.MeshStandardMaterial()); };
  const open = await build((zone) => { const m = of([stem]); far(m, 'none', { thin: 40, gone: 60 }); zone.add(m); });
  const f = open.pack.meshes[0]!.foliage!, rows = open.f32(f.rows, 20);
  assert.deepEqual([f.tubes, f.fine.points, f.fine.triangles.length, f.plain.points, f.plain.triangles.length], [true, 9, 36, 6, 18]);
  assert.deepEqual([...rows].map((v) => Math.round(v * 1000) / 1000), [1, 2, 3, .1, .2, 0, .3, .3, .1, .006, 0, .1, .4, .05, .7, .25, 0, 0, 0, 1]);
  assert.throws(() => of([{ ...stem, end: [0, 2.5, 0] }]), /2 m long/);
});
test('leaves with numbers are refused where these would get lost or make no sense', async () => {
  await refuses((zone) => { const m = plant([row(0)]); far(m, 'none', { thin: 40, gone: 60, from: 'own middle' }); zone.add(m); }, /plant|Mesh/, /leaves as numbers/);
  assert.throws(() => plant([row(0, 3)]), /kind that there is not/);
  assert.throws(() => plant([]), /no leaves/);
});
