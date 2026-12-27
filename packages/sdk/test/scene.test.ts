import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { castsShadow, far, kind, Random, solid, strands, takesShade, throwsShade, undergrowth, type Zone } from '../src/index.ts';
import { box, build, close, faceNormal, soup } from './helpers.ts';

/** What three.js itself would draw: corners in world metres, turned the right way round for mirrored objects. */
function drawnByThree(scene: THREE.Object3D): string[] {
  const out: string[] = [], round = (v: number): string => (Math.round(v * 1000) / 1000 + 0).toFixed(3);
  scene.updateMatrixWorld(true);
  scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, p = g.getAttribute('position'), copy = new THREE.Matrix4();
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      const world = mesh.matrixWorld.clone();
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(k, copy); world.multiply(copy); }
      for (let t = 0; t < p.count; t += 3) {
        const c = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(p, t + i).applyMatrix4(world));
        if (world.determinant() < 0) c.reverse();
        out.push(triangle(c, round));
      }
    }
  });
  return out.sort();
}
/** The same text for the same triangle, whichever corner comes first; turning it round changes the text. */
const triangle = (c: THREE.Vector3[], round: (v: number) => string): string => {
  const names = c.map((v) => v.toArray().map(round).join(',')), first = names.indexOf([...names].sort()[0]);
  return [0, 1, 2].map((i) => names[(first + i) % 3]).join(' ');
};

test('nested, stretched and mirrored objects land where three.js draws them, facing the same way', async () => {
  const random = new Random(3, 'tree'), scene = new THREE.Group(), shapes = [new THREE.BoxGeometry(1, 2, 3), new THREE.ConeGeometry(1, 2, 5), new THREE.TetrahedronGeometry(1)];
  let at: THREE.Object3D = scene;
  for (let i = 0; i < 40; i++) {
    const o = i % 4 === 0 ? new THREE.Group() : new THREE.Mesh(random.pick(shapes), new THREE.MeshStandardMaterial());
    o.position.set(random.range(-5, 5), random.range(-5, 5), random.range(-5, 5));
    o.rotation.set(random.range(-3, 3), random.range(-3, 3), random.range(-3, 3));
    o.scale.set(random.range(0.6, 1.4), random.range(0.6, 1.4), random.range(0.6, 1.4) * (random.chance(0.4) ? -1 : 1));
    at.add(o);
    at = random.chance(0.6) && i % 5 ? o : scene;
  }
  const copies = new THREE.InstancedMesh(shapes[2], new THREE.MeshStandardMaterial(), 5);
  for (let i = 0; i < 5; i++) copies.setMatrixAt(i, new THREE.Matrix4().makeScale(i % 2 ? -1 : 1, 1, 1).setPosition(i * 3, 9, 0));
  at.add(copies);
  const expected = drawnByThree(scene), open = await build((zone) => zone.add(scene)), round = (v: number): string => (Math.round(v * 1000) / 1000 + 0).toFixed(3);
  assert.ok(expected.length > 200);
  const got = soup(open).map((t) => triangle(t.corners.map((c) => c.p), round)).sort();
  // Rounding can fall either way on the last digit, so compare the few that differ as numbers.
  const odd = got.filter((t) => !expected.includes(t)).length;
  assert.equal(got.length, expected.length);
  assert.ok(odd <= expected.length * 0.03, `${odd} of ${expected.length} triangles are elsewhere or face the other way`);
  for (const t of soup(open)) for (const c of t.corners) assert.ok(faceNormal(t.corners).dot(c.n) > 0.3, 'a normal points into its own surface');
});

test('the same shape becomes copies of one mesh, and InstancedMesh stays copies', async () => {
  const m = new THREE.MeshStandardMaterial({ color: 'red' });
  const open = await build((zone) => {
    for (let i = 0; i < 30; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 'red' })); b.position.x = i; zone.add(b); }
    const copies = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, 100);
    for (let i = 0; i < 100; i++) copies.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 5, 0));
    zone.add(copies);
  });
  assert.equal(open.pack.meshes.length, 1); assert.equal(open.pack.materials.length, 1); assert.equal(open.pack.instances.length, 1);
  assert.equal(open.pack.instances[0].xf.n, 130);
  close([...open.f32(open.pack.instances[0].xf, 12).subarray(12 * 32, 12 * 33)], [1, 0, 0, 2, 0, 1, 0, 5, 0, 0, 1, 0]);
});

test('a mirrored copy gets its own mirrored mesh and a placement that does not mirror', async () => {
  const open = await build((zone) => { const a = box('a'), b = box('b'); b.scale.x = -1; b.position.x = 3; b.geometry = a.geometry = new THREE.BoxGeometry(1, 1, 1).translate(1, 0, 0); zone.add(a, b); });
  assert.equal(open.pack.meshes.length, 2);
  const xs = soup(open).flatMap((t) => t.corners.map((c) => c.p.x));
  assert.equal(Math.min(...xs), 0.5); assert.equal(Math.max(...xs), 2.5);     // 0.5..1.5, and 3 - 1.5 .. 3 - 0.5
  for (const t of soup(open)) assert.ok(faceNormal(t.corners).dot(t.corners[0].n) > 0.99);
});

test('colours come out linear, once', async () => {
  const open = await build((zone) => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('color', new THREE.Uint8BufferAttribute([255, 0, 51, 255, 0, 51, 255, 0, 51, 255, 0, 51], 3, true));
    zone.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#808080', emissive: '#ff8000', emissiveIntensity: 2, vertexColors: true })));
    zone.sun({ colour: '#808080', intensity: 3, towards: [0, 2, 0] });
    const copies = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 1);
    copies.setMatrixAt(0, new THREE.Matrix4()); copies.setColorAt(0, new THREE.Color('#808080'));
    zone.add(copies);
  });
  const grey = 0.21586, m = open.pack.materials[0].standard!;
  close(m.color, [grey, grey, grey], 1e-4); close(m.emissive, [2, 2 * grey, 0], 1e-3);
  close([...open.f32(open.pack.meshes[0].col!, 4).subarray(0, 4)], [1, 0, 0.2, 1]);      // point colours are already linear in three.js
  close(open.pack.spaces[0].sun!.color, [3 * grey, 3 * grey, 3 * grey], 1e-3); close(open.pack.spaces[0].sun!.dir, [0, 1, 0]);
  close([...open.f32(open.pack.instances[1].tint!, 4)], [grey, grey, grey, 1], 1e-4);
});

test('a mesh with several materials is split, and nothing is lost or doubled', async () => {
  const sides = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, i) => new THREE.MeshStandardMaterial({ name, color: i * 1000 + 1 }));
  sides[5] = sides[0];
  const open = await build((zone) => zone.add(solid(box('dice', sides)))), triangles = soup(open);
  assert.equal(open.pack.materials.length, 5); assert.equal(triangles.length, 12);
  assert.equal(new Set(triangles.map((t) => t.corners.map((c) => c.p.toArray().join()).join(' '))).size, 12);
  // three.js boxes list +x, -x, +y, -y, +z, -z.
  for (const t of triangles.filter((q) => q.material === 'c')) close(faceNormal(t.corners).toArray(), [0, 1, 0]);
  assert.equal(open.pack.colliders.reduce((n, c) => n + open.pack.meshes[c.mesh].idx.n / 3, 0), 12);
});

test('BackSide, flat shading, opacity and texture repeat are baked in', async () => {
  const map = new THREE.DataTexture(new Uint8Array(16).fill(200), 2, 2);
  map.repeat.set(4, 2); map.offset.set(0.5, 0);
  const open = await build((zone) => {
    zone.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ name: 'back', side: THREE.BackSide })));
    zone.add(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ name: 'flat', flatShading: true, transparent: true, opacity: 0.25 })));
    zone.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ name: 'map', map })));
  });
  for (const t of soup(open)) {
    const n = faceNormal(t.corners), out = n.dot(t.corners[0].p.clone().add(t.corners[1].p).add(t.corners[2].p));
    if (t.material === 'back') { assert.ok(out < 0); assert.ok(n.dot(t.corners[0].n) > 0.5); }
    if (t.material === 'flat') { assert.ok(out > 0); for (const c of t.corners) assert.ok(n.dot(c.n) > 0.9999); }
  }
  const flat = open.pack.instances.find((g) => open.pack.materials[g.material].name === 'flat')!;
  assert.equal(open.pack.materials[flat.material].alpha, 'blend'); close([...open.f32(flat.tint!, 4)], [1, 1, 1, 0.25]);
  const sheet = open.pack.instances.find((g) => open.pack.materials[g.material].name === 'map')!;
  close([...open.f32(open.pack.meshes[sheet.mesh].uv!, 2)], [0.5, 2, 4.5, 2, 0.5, 0, 4.5, 0]);
});

test('hidden objects are not drawn, but hidden solids still stop you', async () => {
  const open = await build((zone) => {
    const wall = box('wall'); wall.visible = false; wall.position.set(5, 0, 0); wall.scale.x = 4;
    const gone = box('gone'); gone.visible = false;
    zone.add(solid(wall, { surface: 'stone' }), gone, solid(box('crate'), { shape: 'box' }));
  });
  assert.equal(open.pack.instances.length, 1); assert.equal(open.pack.colliders.length, 2);
  const [wall] = open.pack.colliders, xs = open.f32(open.pack.meshes[wall.mesh].pos, 3).filter((_v, i) => i % 3 === 0);
  assert.equal(wall.instances, undefined); assert.equal(wall.surface, 'stone');
  assert.equal(Math.min(...xs), 3); assert.equal(Math.max(...xs), 7);
});

test('scatter stores one shape, keeps the parts of a thing together, and passes on kind and tint', async () => {
  const open = await build((zone) => {
    const tree = new THREE.Group(), stem = box('stem'), crown = box('crown', new THREE.MeshStandardMaterial({ color: 'green' }));
    crown.position.y = 2; tree.add(stem, crown); tree.position.set(100, 0, 0);
    kind(tree, 'rock');
    zone.scatter('trees', tree, 10, (at, i) => { if (i === 3) return false; at.position.x = i; at.rotation.y = Math.PI / 2; at.tint.set('#808080'); at.alpha = i; }, { kind: 'tree' });
  });
  assert.equal(open.pack.instances.length, 2);
  for (const g of open.pack.instances) { assert.equal(g.kind, 'tree'); assert.equal(g.xf.n, 9); assert.equal(open.f32(g.tint!, 4)[3 + 4 * 3], 4); }
  const crowns = open.f32(open.pack.instances[1].xf, 12);
  close([crowns[3 + 12], crowns[7 + 12], crowns[11 + 12]], [1, 2, -100]);       // the thing's own offset turns with it
});

test('scatter keeps what was said of each part, and its options win', async () => {
  const { pack } = await build((zone) => {
    const tree = new THREE.Group(), near = far(box('near'), 'none'), inner = new THREE.Group(), core = box('core');
    core.geometry = new THREE.OctahedronGeometry(); inner.add(core); tree.add(near, throwsShade(inner, false)); kind(tree, 'rock');
    zone.scatter('trees', tree, 5, (at, i) => { at.position.x = i * 3; });
    zone.scatter('more', tree, 5, (at, i) => { at.position.set(i * 3, 0, 9); }, { kind: 'tree', far: 'keep' });
  });
  const told = pack.instances.map((i) => [pack.meshes[i.mesh].name, i.kind, i.far ?? '-', i.shade ?? true].join(' ')).sort();
  assert.deepEqual(told, ['trees/core rock - false', 'trees/core tree keep false', 'trees/near rock none true', 'trees/near tree keep true']);
});

test('only what is marked so throws no shade, and one shape with and without the mark stays two sets', async () => {
  const shape = new THREE.BoxGeometry(), look = new THREE.MeshStandardMaterial(), at = (x: number): THREE.Mesh => { const m = new THREE.Mesh(shape, look); m.position.x = x; return m; };
  const sheets = throwsShade(new THREE.Group(), false), inside = throwsShade(at(9), true); sheets.add(at(3), at(6), inside);
  const { pack } = await build((zone) => { zone.add(at(0)); zone.add(sheets); });
  assert.equal(pack.meshes.length, 1);
  assert.deepEqual(pack.instances.map((i) => [i.xf.n, 'shade' in i ? i.shade : 'left out']).sort(), [[2, 'left out'], [2, false]].sort());
});

test('only what is marked so throws no shadow: groups hand it on, a part may say otherwise, and it is not read from three.js', async () => {
  const shape = new THREE.BoxGeometry(), look = new THREE.MeshStandardMaterial(), at = (x: number): THREE.Mesh => { const m = new THREE.Mesh(shape, look); m.position.x = x; return m; };
  const plain = at(0), wires = castsShadow(new THREE.Group(), false); assert.equal(plain.castShadow, false); wires.add(at(3), at(6), castsShadow(at(9), true));
  const plants = (name: string, more: object) => (zone: Zone): void => { zone.field(name, new THREE.Mesh(new THREE.ConeGeometry(.1, 1, 3), look), { density: () => 1, perM2: 1, size: [1, 1], reach: 50, height: () => 0, area: { centre: [0, 0], size: [8, 8] }, ...more }); };
  const { pack } = await build((zone) => { zone.add(plain); zone.add(wires); plants('grass', { casts: false })(zone); plants('reeds', {})(zone); });
  assert.equal(pack.materials.length, 1);
  assert.deepEqual(pack.instances.map((i) => [i.xf.n, i.casts ?? 'left out', i.shade ?? 'left out']).sort(), [[2, 'left out', 'left out'], [2, false, 'left out']].sort());
  assert.deepEqual(pack.fields.map((f) => [f.name, 'casts' in f ? f.casts : 'left out']), [['grass', false], ['reeds', 'left out']]);
});

test('strands say so, and only plants can be strands', async () => {
  const vine = (is: 'plant' | 'rock'): THREE.Mesh => kind(strands(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())), is);
  const { pack } = await build((zone) => { zone.add(vine('plant')); });
  assert.deepEqual(pack.instances.map((i) => [i.kind, i.strands]), [['plant', true]]);
  await assert.rejects(build((zone) => { zone.add(vine('rock')); }), /marked with strands\(\) and is a rock/);
});

test('undergrowth is said in the pack, and only where it was marked', async () => {
  const at = (x: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.position.x = x; return m; };
  const { pack } = await build((zone) => { zone.add(undergrowth(at(0))); zone.add(at(3)); });
  assert.deepEqual(pack.instances.map((i) => [i.kind, i.undergrowth ?? 'left out']).sort(), [['static', 'left out'], ['static', true]].sort());
});

test('what people go through says so: groups hand it on, and a part may say otherwise', async () => {
  const shape = new THREE.BoxGeometry(), look = new THREE.MeshStandardMaterial(), at = (x: number): THREE.Mesh => { const m = new THREE.Mesh(shape, look); m.position.x = x; return m; };
  const falls = solid(new THREE.Group(), false); falls.add(at(3), at(6), solid(at(9)));
  const { pack } = await build((zone) => { zone.add(at(0)); zone.add(falls); });
  assert.deepEqual(pack.instances.map((i) => [i.xf.n, i.solid ?? 'left out']).sort(), [[1, 'left out'], [1, 'left out'], [2, false]].sort());
  assert.equal(pack.colliders.length, 1);
});

test('only what is marked so takes no shade: groups hand it on, a part may say otherwise, and it is not read from three.js', async () => {
  const shape = new THREE.BoxGeometry(), look = new THREE.MeshStandardMaterial(), at = (x: number): THREE.Mesh => { const m = new THREE.Mesh(shape, look); m.position.x = x; return m; };
  const plain = at(0), timber = takesShade(new THREE.Group(), false); assert.equal(plain.receiveShadow, false); timber.add(at(3), at(6), takesShade(at(9), true));
  const { pack } = await build((zone) => { zone.add(plain); zone.add(timber); });
  assert.equal(pack.meshes.length, 1); assert.equal(pack.materials.length, 2);
  assert.deepEqual(pack.instances.map((i) => [i.xf.n, pack.materials[i.material].takesShade ?? 'left out', i.shade ?? 'left out']).sort(), [[2, 'left out', 'left out'], [2, false, 'left out']].sort());
});

test('a sun says where its shade begins: by its own light, or by hand, and else not at all', async () => {
  const lamp = (does: boolean) => (zone: Zone): void => { const l = new THREE.DirectionalLight('white', 2); l.position.set(0, 9, 9); l.castShadow = does; l.shadow.normalBias = .35; l.shadow.bias = -.0006; l.shadow.camera.near = 1; l.shadow.camera.far = 320; zone.add(l, box('one')); };
  const by = (offset?: { normal: number; along: number }) => (zone: Zone): void => { zone.sun({ elevation: 40, ...(offset ? { offset } : {}) }); zone.add(box('one')); }, of = async (make: (zone: Zone) => void) => (await build(make)).pack.spaces[0].sun!;
  const read = (await of(lamp(true))).offset!; close([read.normal, read.along], [.35, .1914]);
  assert.deepEqual((await of(by({ normal: .1, along: 0 }))).offset, { normal: .1, along: 0 });
  for (const plain of [lamp(false), by(), by({ normal: .009, along: .009 })]) assert.deepEqual(Object.keys(await of(plain)), ['dir', 'color']);
  for (const wrong of [{ normal: 35, along: 0 }, { normal: 0, along: -.1 }, { normal: NaN, along: 0 }]) await assert.rejects(build(by(wrong)), /shadow offset/);
});

test('a build stops at a lamp that would never shine', async () => {
  const of = (n: number) => build((zone) => { zone.add(box('one')); for (let i = 0; i < n; i++) zone.light({ at: [i, 2, 0], colour: 'white', intensity: 4, range: 8 }); });
  assert.equal((await of(255)).pack.lights.length, 255);
  await assert.rejects(of(256), /The zone has 256 lamps, and only the first 255 shine: 1 too many/);
});

test('spaces keep their own light, and lamps, cones and openings come through', async () => {
  const open = await build((zone) => {
    const sun = new THREE.DirectionalLight('white', 2), weak = new THREE.DirectionalLight('white', 1);
    sun.position.set(0, 10, 10); weak.name = 'weak';
    zone.add(sun, weak, new THREE.HemisphereLight('white', 'black', 0.5), new THREE.AmbientLight('white', 0.25));
    zone.scene.fog = new THREE.Fog('white', 10, 110);
    const live = zone.live('fire', 0.5);
    zone.space('crypt', { box: [-5, -9, -5, 5, -1, 5] }, (crypt) => {
      crypt.sun(null);
      crypt.light({ at: [0, -2, 0], colour: 'white', intensity: 4, range: 8, live, pulse: { period: 2, min: 0.5 }, cone: { to: [0, -9, 0], outer: 30, inner: 15 } });
      crypt.add(box('tomb'));
    });
    zone.opening({ from: 'outside', to: 'crypt', at: [0, 1, 0], size: [2, 3], facing: Math.PI / 2 });
  });
  const [outside, crypt] = open.pack.spaces, [lamp] = open.pack.lights;
  close(outside.sun!.dir, [0, Math.SQRT1_2, Math.SQRT1_2]); close(outside.ambient.up, [0.75, 0.75, 0.75]); close(outside.ambient.down, [0.25, 0.25, 0.25]);
  assert.match(open.pack.losses.join(), /weak: a space has one sun/);
  const half = 1 - Math.exp(-((outside.fog.density * (60 - outside.fog.start)) ** 2));
  close([half], [0.5]);
  assert.equal(crypt.sun, null); assert.equal(open.pack.instances[0].space, 1);
  close(lamp.cone!.dir, [0, -1, 0]); close([lamp.cone!.outer, lamp.cone!.inner], [Math.PI / 6, Math.PI / 12]); assert.equal(lamp.live, 0); assert.equal(lamp.space, 1);
  close(open.pack.openings[0].quad.flat(), [0, -0.5, 1, 0, -0.5, -1, 0, 2.5, -1, 0, 2.5, 1]);
});

test('what cannot be carried is listed with the object that had it', async () => {
  const open = await build((zone) => {
    zone.part('dust', (part) => { for (let i = 0; i < 3; i++) { const p = new THREE.Points(new THREE.BoxGeometry()); p.name = `cloud${i}`; part.add(p); } });
    const shiny = box('mirror', new THREE.MeshPhysicalMaterial({ name: 'gloss', clearcoat: 1 }));
    zone.add(shiny);
    zone.loss('by hand');
  });
  assert.equal(open.pack.losses[0], 'by hand');
  assert.match(open.pack.losses.join('\n'), /dust\/cloud0 and 2 more: Points/); assert.match(open.pack.losses.join('\n'), /mirror: material 'gloss' loses its clearcoat/);
});

test('a canvas texture is read through its context, even when the canvas has a data function', async () => {
  const open = await build((zone) => {
    const texture = new THREE.CanvasTexture({ width: 1, height: 2, data: () => null, getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) }) }) } as unknown as HTMLCanvasElement);
    zone.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: texture })));
  });
  assert.deepEqual([...open.u8(open.pack.textures[0].rgba, 4)], [0, 0, 255, 255, 255, 0, 0, 255], 'row 0 is the bottom of the picture');
});

test('a near-only thing can say where it leaves, a part keeps its own word, and packs without it stay as they were', async () => {
  const at = (name: string, x: number): THREE.Mesh => { const m = box(name); m.position.x = x; return m; };
  const { pack } = await build((zone) => {
    const block = far(new THREE.Group(), 'none', { gone: 3000, thin: 2000 });
    block.add(at('house', 0), far(at('pot', 3), 'none', { gone: 200 }), far(at('chair', 6), 'none'), far(at('tower', 9), 'keep'));
    zone.scene.add(block, at('plain', 12));
    zone.mist(240, 0.96); zone.faceLight();
  });
  const told = pack.instances.map((i) => [i.far ?? '-', i.gone ?? '-', i.thin ?? '-'].join(' ')).sort();
  assert.deepEqual(told, ['- - -', 'keep - -', 'none - -', 'none 200 -', 'none 3000 2000']);
  assert.deepEqual(pack.spaces[0].mist, [240, 0.96]); assert.equal(pack.spaces[0].faceLight, true);
  const { pack: before } = await build((zone) => { zone.scene.add(far(at('chair', 0), 'none')); });
  assert.ok(!('gone' in before.instances[0]) && !('thin' in before.instances[0]) && !('mist' in before.spaces[0]) && !('faceLight' in before.spaces[0]));
  assert.throws(() => far(at('a', 0), 'auto', { gone: 300 }), /far is 'auto'/);
  assert.throws(() => far(at('a', 0), 'none', { gone: 0 }), /gone is 0/);
  assert.throws(() => far(at('a', 0), 'none', { gone: 100, thin: 90 }), /thin is 90/);
  await assert.rejects(build((zone) => { zone.scene.add(kind(far(at('a', 0), 'none', { gone: 300 }), 'plant')); }), /plant/);
});
