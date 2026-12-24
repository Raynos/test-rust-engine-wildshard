// Loose leaves with their own detail steps, and haze that lies low.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { leaves } from '../src/index.ts';
import { sizeCrowns } from '../src/cut.ts';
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
    assert.ok(scale === 1 || (keep * scale * scale) / 2000 < 1.15, 'the leaf area never grows');
    const eighth = new Array(8).fill(0);
    for (let l = 0; l < keep; l++) { const v = idx[l * 6] * 3; eighth[(pos[v] > 0 ? 1 : 0) + (pos[v + 1] > 0 ? 2 : 0) + (pos[v + 2] > 0 ? 4 : 0)]++; }
    assert.ok(Math.min(...eighth) > (keep / 8) * 0.6, `each eighth of the crown has its share of ${keep}: ${eighth}`);
  }
  assert.equal(new Set(Array.from({ length: 2000 }, (_, l) => idx[l * 6])).size, 2000, 'no leaf is lost or doubled');
});

test('far crowns stay as dense as the whole one, and cost less than all of the leaf area', async () => {
  // In a ball a third as wide, leaves hide each other.
  const g = crown(2000).scale(1 / 3, 1 / 3, 1 / 3), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 4) {
    const m = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 3, k)) / 2), tilt = i * 0.7, r = ((i * 37) % 101) / 101;
    for (let c = 0; c < 4; c++) { const x = (p.getX(i + c) - m[0]) * 6, z = (p.getZ(i + c) - m[2]) * 6; p.setXYZ(i + c, m[0] * r + x, m[1] + z * Math.sin(tilt), m[2] * r + z * Math.cos(tilt)); }
  }
  const open = await build((zone) => { zone.add(new THREE.Mesh(leaves(g), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }))); });
  const mesh = open.pack.meshes[0], pos = open.f32(mesh.pos, 3), idx = open.u32(mesh.idx), { steps } = mesh.leaves!;
  // How many of 80 x 80 rays along an axis the first leaves stop, if half of each is holes.
  const shade = (keep: number, scale: number, axis: number): number => {
    const hit = new Set<number>(), side = [0, 1, 2].filter((k) => k !== axis);
    for (let l = 0; l < keep; l++) {
      const c = Array.from({ length: 6 }, (_, k) => side.map((a) => pos[idx[l * 6 + k] * 3 + a])), m = [0, 1].map((a) => c.reduce((q, v) => q + v[a] / 6, 0)), t = c.map((q) => q.map((v, a) => ((m[a] + (v - m[a]) * scale) / 1.6 + 1) * 40));
      for (const [a, b, d] of [t.slice(0, 3), t.slice(3)]) {
        const e = (q: number[], r: number[], x: number, y: number): number => (r[0] - q[0]) * (y - q[1]) - (r[1] - q[1]) * (x - q[0]);
        for (let y = Math.ceil(Math.min(a[1], b[1], d[1])); y <= Math.max(a[1], b[1], d[1]); y++) for (let x = Math.ceil(Math.min(a[0], b[0], d[0])); x <= Math.max(a[0], b[0], d[0]); x++) {
          const k = [e(a, b, x, y), e(b, d, x, y), e(d, a, x, y)], hole = (Math.imul(l * 7919 + x * 131 + y * 37, 0x45d9f3b) >>> 0) / 2 ** 32 < 0.5;
          if (!hole && (k.every((v) => v >= 0) || k.every((v) => v <= 0))) hit.add(y * 100 + x);
        }
      }
    }
    return hit.size;
  };
  for (const [keep, scale] of steps) {
    const of = (s: number, k: number): number => (shade(k, s, 0) + shade(k, s, 2)) / 2, part = of(scale, keep) / of(1, 2000), before = of(Math.sqrt(2000 / keep), keep) / of(1, 2000);
    assert.ok(Math.abs(part - 1) < 0.12, `${keep} leaves x${scale.toFixed(2)} cover ${part.toFixed(2)} of what all do, and with all of the area ${before.toFixed(2)}`);
  }
  const [keep, scale] = steps.at(-1)!;
  assert.ok((keep * scale * scale) / 2000 < 0.85, `the last step still has ${((keep * scale * scale) / 2000).toFixed(2)} of the leaf area`);
});

test('how much of a leaf shows comes from its material, and emptier leaves grow more', async () => {
  // A picture of which one column in four is leaf.
  const picture = new THREE.DataTexture(Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => (i % 4 < 3 || ((i >> 2) % 64) < 16 ? 255 : 0)), 64, 64);
  picture.needsUpdate = true; picture.magFilter = picture.minFilter = THREE.NearestFilter;
  const make = async (material: THREE.Material) => {
    const g = crown(800).scale(0.3, 0.3, 0.3), uv = Array.from({ length: 800 }, () => [0, 0, 0, 1, 1, 0, 1, 1]).flat();
    for (let i = 0, p = g.getAttribute('position'); i < p.count; i += 4) { const m = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 3, k)) / 2); for (let c = 0; c < 4; c++) p.setXYZ(i + c, m[0] + (p.getX(i + c) - m[0]) * 8, m[1] + (p.getZ(i + c) - m[2]) * 8 * Math.sin(i), m[2] + (p.getZ(i + c) - m[2]) * 8 * Math.cos(i)); }
    g.scale(20, 20, 20).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const open = await build((zone) => { zone.add(new THREE.Mesh(leaves(g, { last: 100 }), material)); });
    return { steps: open.pack.meshes[0].leaves!.steps, ...sizeCrowns(open.pack, open)[0] };
  };
  const thin = await make(new THREE.MeshStandardMaterial({ map: picture, alphaTest: 0.5, side: THREE.DoubleSide })), solid = await make(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
  assert.ok(thin.known && Math.abs(thin.full - 0.25) < 0.04, `a quarter is leaf, it says ${thin.full}`);
  assert.deepEqual([solid.known, solid.full], [true, 1]);
  assert.deepEqual(thin.steps.map(([keep]) => keep), solid.steps.map(([keep]) => keep));
  assert.ok(thin.steps.at(-1)![1] > solid.steps.at(-1)![1] * 1.1, `${thin.steps.at(-1)} against ${solid.steps.at(-1)}`);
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
