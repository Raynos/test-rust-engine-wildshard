import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { exact, paint, placed, surface, wgsl } from '../src/index.ts';
import { build, refuses } from './helpers.ts';

const code = 'fn surface_reads(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { let h = ws_tex(m, $heights, p.pos.xz, p.ddx_pos.xz, p.ddy_pos.xz).g; return Surface(vec3f(h), 1.0, p.nrm, 0.9, vec3f(0.0), 0.0, 1.0); }';
const reads = wgsl({ name: 'reads', textures: ['heights'], code });
const heights = (more: Record<string, unknown> = {}) => paint(8, 8, (_u, _v, x, y) => { const v = x * 30 + y; return [v, v, v]; }, { name: 'heights', srgb: false, ...more });
const ground = (map: THREE.Texture) => new THREE.Mesh(new THREE.PlaneGeometry(4, 4), surface(reads, { heights: map }));

test('a picture of numbers says so in the pack, and no other says anything', async () => {
  const pack = async (map: THREE.Texture) => (await build((zone) => { zone.scene.add(ground(map)); })).pack.textures[0];
  assert.equal((await pack(exact(heights()))).exact, true);
  assert.ok(!('exact' in await pack(heights())));
});

test('one number in one channel is spread to the others', async () => {
  const one = new THREE.DataTexture(new Uint8Array([7, 8, 9, 10]), 2, 2, THREE.RedFormat); one.name = 'one';
  const open = await build((zone) => { zone.scene.add(ground(exact(one))); });
  assert.deepEqual([...open.u8(open.pack.textures[0].rgba, 4)].slice(0, 8), [7, 7, 7, 255, 8, 8, 8, 255]);
});

test('colours can not be exact', async () => {
  await refuses((zone) => { zone.scene.add(ground(exact(heights({ srgb: true })))); }, /heights/, /sRGB/);
  const two = paint(4, 4, (_u, _v, x) => [x, x + 1, x], { name: 'two', srgb: false });
  await refuses((zone) => { zone.scene.add(ground(exact(two))); }, /two/, /more than one channel/);
});

const light = (more: Record<string, unknown> = {}) => paint(8, 8, (_u, _v, x, y) => [x, y, 3, 200], { name: 'light', srgb: false, wrap: 'clamp', ...more });
test('a picture read by place takes its squares into the pack', async () => {
  const squares = new Float32Array([0, 0, 4, 8, -1, 0, -1, 1, 3, 1, 4, 0, 4, 8, 9, 0, 9, 11, 3, 11]);
  const open = await build((zone) => { zone.scene.add(ground(placed(light(), { reach: 2, squares, missing: [0, 0, 0, 0] }))); });
  const [t] = open.pack.textures;
  assert.deepEqual([t.placed?.reach, t.placed?.missing], [2, [0, 0, 0, 0]]);
  assert.deepEqual([...open.f32(t.placed!.squares, 10)], [...squares]);
  assert.ok(!('placed' in (await build((zone) => { zone.scene.add(ground(light())); })).pack.textures[0]));
});

test('what cannot be read by place is refused', async () => {
  const by = (squares: number[], more = {}) => (zone: { scene: THREE.Scene }) => { zone.scene.add(ground(placed(light(more), { reach: 2, squares: new Float32Array(squares) }))); };
  await refuses(by([0, 0, 9, 8, 0, 0, 0, 1, 1, 1]), /light/, /square 0/);
  await refuses(by([0, 0, 8, 8, 2, 0, 0, 1, 1, 1]), /light/, /square 0/);
  await refuses(by([0, 0, 8]), /light/, /3 numbers/);
  await refuses(by([0, 0, 8, 8, 0, 0, 0, 1, 1, 1], { srgb: true }), /light/, /sRGB/);
});
