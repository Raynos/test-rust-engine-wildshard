// Loose leaves with their own detail steps, and haze that lies low.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { leaves } from '../src/index.ts';
import { drawPicture } from '../src/picture.ts';
import { checkPack } from '../src/read.ts';
import { build, refuses } from './helpers.ts';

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

test('mixed boughs keep their geometry and have no card schedule', async () => {
  const g = crown(20), idx = [...g.index!.array].slice(0, -3);
  g.setIndex(idx);
  const open = await build((zone) => { zone.add(new THREE.Mesh(leaves(g, { islands: true }), new THREE.MeshStandardMaterial())); });
  const m = open.pack.meshes[0];
  assert.deepEqual(m.leaves, { each: 0, steps: [] });
  assert.deepEqual([...open.u32(m.idx)], idx);
  assert.throws(() => leaves(g, { islands: true, each: 2 }), /schedule/);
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

test('haze has a second colour towards the sun, and only there', async () => {
  const walls = (sun?: { colour: string; power: number }) => build((zone) => {
    zone.fog({ colour: '#0000ff', density: 1, ...(sun ? { sun } : {}) }); zone.sun({ towards: [0, 0, -1], colour: '#ffffff', intensity: 1 });
    for (const z of [-50, 50]) { const m = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 1), new THREE.MeshStandardMaterial({ color: '#000000' })); m.position.z = z; zone.add(m); }
  });
  const warm = await walls({ colour: '#ff0000', power: 8 }), plain = await walls();
  assert.deepEqual(warm.pack.spaces[0].fog.sun, { color: [1, 0, 0], power: 8 }); assert.deepEqual(checkPack(warm), []);
  assert.equal('sun' in plain.pack.spaces[0].fog, false, 'nothing is written unless asked');
  const { decodePng } = await import('../src/png.ts'), look = (o: typeof warm, z: number): number[] => { const { data, width, height } = decodePng(drawPicture(o, { from: [0, 0, 0], to: [0, 0, z], width: 32, height: 18, shadows: false })), at = ((height / 2) * width + width / 2) * 4; return [data[at], data[at + 2]]; };
  const [red, blue] = look(warm, -50); assert.ok(red > blue + 100, `${red} red and ${blue} blue towards the sun`);
  assert.deepEqual(look(warm, 50), look(plain, 50), 'the same as ever away from it');
  warm.pack.spaces[0].fog.sun!.power = 0; assert.match(checkPack(warm).join('\n'), /needs a power over 0/);
  warm.pack.spaces[0].fog.sun!.power = 8; warm.pack.spaces[0].sun = null; assert.match(checkPack(warm).join('\n'), /needs a sun/);
});

test('a zone says how high its fog stands', async () => {
  const air = (height?: number) => build((zone) => { zone.fog({ colour: '#ffffff', density: 0.02, ...(height === undefined ? {} : { height }) }); zone.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())); });
  const high = await air(120), plain = await air();
  assert.equal(high.pack.spaces[0].fog.height, 120); assert.deepEqual(checkPack(high), []);
  assert.equal('height' in plain.pack.spaces[0].fog, false, 'nothing is written unless asked');
  high.pack.spaces[0].fog.height = 0; assert.match(checkPack(high).join('\n'), /fog 0 m high, not above 0/);
  const night = await build((zone) => { zone.fog({ colour: '#000000', density: 0.02, beyond: 1 }); zone.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())); });
  assert.equal(night.pack.spaces[0].fog.beyond, 1); assert.deepEqual(checkPack(night), []); assert.equal('beyond' in plain.pack.spaces[0].fog, false);
  night.pack.spaces[0].fog.beyond = 2; assert.match(checkPack(night).join('\n'), /fog\.beyond 2, not 0 to 1/);
  await refuses((zone) => { zone.fog({ colour: '#000000', density: 1, beyond: -1 }); }, /./, /fog beyond is -1/);
});

test('a veil lies over what is painted, and not beside a colour towards the sun', async () => {
  const wet = await build((zone) => { zone.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())); zone.fog({ colour: '#fff', density: .01, veil: { colour: '#0f0', density: .03 } }); });
  assert.deepEqual(wet.pack.spaces[0].fog.veil, { color: [0, 1, 0], density: .03 }); assert.deepEqual(checkPack(wet), []);
  wet.pack.spaces[0].fog.veil!.density = 0; assert.match(checkPack(wet).join('\n'), /needs a density over 0/);
  wet.pack.spaces[0].fog.veil!.density = .03; wet.pack.spaces[0].fog.sun = { color: [1, 0, 0], power: 8 }; assert.match(checkPack(wet).join('\n'), /without a colour towards the sun/);
});

test('fog can stop short of hiding things, and each space has its own glow', async () => {
  const wall = (most?: number) => build((zone) => {
    zone.fog({ colour: '#ffffff', density: 1, ...(most === undefined ? {} : { most }) }); zone.sun(null); zone.glow(0.8);
    zone.space('cave', { glow: 0.25 }, (cave) => { cave.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())); });
    const m = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 1), new THREE.MeshStandardMaterial({ color: '#000000' })); m.position.z = -50; zone.add(m);
  });
  const half = await wall(0.3), all = await wall();
  assert.equal(half.pack.spaces[0].fog.most, 0.3); assert.deepEqual(half.pack.spaces.map((s) => s.glow), [0.8, 0.25]);
  assert.equal('most' in all.pack.spaces[0].fog, false, 'nothing is written unless asked');
  const { decodePng } = await import('../src/png.ts'), grey = (o: typeof all): number => { const { data, width, height } = decodePng(drawPicture(o, { from: [0, 0, 0], to: [0, 0, -50], width: 32, height: 18, shadows: false })); return data[((height / 2) * width + width / 2) * 4]; };
  assert.ok(grey(half) < grey(all) - 40, `${grey(half)} held back, ${grey(all)} full`);
  half.pack.spaces[0].glow = 2; assert.match(checkPack(half).join('\n'), /glow 2, not 0 to 1/);
  await refuses((zone) => { zone.fog({ colour: '#ffffff', density: 1, most: 1.2 }); }, /./, /fog most is 1\.2/);
  await refuses((zone) => { zone.glow(-1); }, /./, /glow is -1/);
});
