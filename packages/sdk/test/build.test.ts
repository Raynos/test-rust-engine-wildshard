// Same bytes, helpful refusals, textures, travel rules and the reader.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { image, paint, pixels, solid, type Zone } from '../src/index.ts';
import { installGuards } from '../src/guard.ts';
import { fixedMath } from '../src/math.ts';
import { decodePng, encodePng } from '../src/png.ts';
import { encodePack } from '../src/pack.ts';
import { checkPack, checkTravel, overRoads } from '../src/read.ts';
import { reopen, runZone } from '../src/run.ts';
import { defineZone } from '../src/index.ts';
import { drawPicture } from '../src/picture.ts';
import { toGlb } from '../src/view.ts';
import { box, build, refuses } from './helpers.ts';

test('the fixed maths gives the bits the live SDK recorded on three kinds of machine', () => {
  // The same inputs and hash as sharddev's deterministicMath.test.ts.
  const special = [0, -0, 1, -1, 0.5, -0.5, Infinity, -Infinity, Number.NaN, Math.PI, -Math.PI, Math.PI / 2, 709.78, -745.1, 5e-324, 1e-310, 22, 710, 2 ** 52, 2 ** 1023];
  const rows: [number, number][] = [];
  for (const x of special) for (const y of special) rows.push([x, y]);
  let seed = 0x2545f491;
  const random = (): number => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
  for (const range of [1e-9, 1e-3, 0.5, 1, 1.5, 4, 20, 100, 700, 1e5, 1e9, 1e300]) for (let i = 0; i < 500; i++) rows.push([(random() * 2 - 1) * range, (random() * 2 - 1) * range]);
  for (let k = -64; k <= 64; k++) for (const d of [2, 3, 4, 6, 8, 12, 180]) rows.push([(k * Math.PI) / d, (k + 0.5) / d]);
  const hash = createHash('sha256'), f = new Float64Array(1);
  for (const [name, fn] of Object.entries(fixedMath)) for (const [x, y] of rows) {
    const v = name === 'atan2' ? (fn as Math['atan2'])(x, y) : (fn as Math['sin'])(name === 'acosh' ? Math.abs(x) + 1 : x);
    f[0] = Number.isNaN(v) ? 0.123 : v;
    hash.update(new Uint8Array(f.buffer));
  }
  assert.equal(hash.digest('hex'), 'e97b5db21b7ecaa4a55dd0ea15ee5b17ab0034c64b81c0673c43894979e13601');
});

test('two builds give the same bytes, and another seed does not', async () => {
  const make = (zone: Zone): void => {
    const r = zone.random('trees'), n = zone.noise('hills');
    zone.ground((x, z) => n.fbm(x * 0.1, z * 0.1) * 4, { size: 40, material: new THREE.MeshStandardMaterial(), colour: (x) => (x > 0 ? 'red' : 'blue') });
    zone.scatter('trees', box('t'), 50, (at) => { at.position.set(r.range(-20, 20), 0, r.range(-20, 20)); at.rotation.y = Math.sin(r.next()); });
    zone.add(new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.3), new THREE.MeshStandardMaterial({ map: paint(8, 8, (u, v) => [u * 255, v * 255, 0]) })));
  };
  const hash = async (seed: number): Promise<string> => { const b = await runZone(defineZone({ slug: 'same', seed }, make)); return createHash('sha256').update(Buffer.concat(encodePack(b.pack, b.data))).digest('hex'); };
  const first = await hash(1);
  assert.equal(await hash(1), first); assert.notEqual(await hash(2), first);
});

test('chance, clocks and the network throw during a build, and work again after it', async () => {
  const inside = async (what: () => unknown): Promise<string> => { const undo = installGuards(); try { await what(); return 'nothing thrown'; } catch (e) { return (e as Error).message; } finally { undo(); } };
  assert.match(await inside(() => Math.random()), /Math\.random\(\) is not allowed[\s\S]*zone\.random/);
  assert.match(await inside(() => THREE.MathUtils.randFloat(0, 1)), /Math\.random/);
  assert.match(await inside(() => Date.now()), /Date\.now/); assert.match(await inside(() => new Date()), /current date/);
  assert.match(await inside(() => fetch('http://localhost')), /fetch/); assert.match(await inside(() => crypto.randomUUID()), /randomUUID/);
  assert.match(await inside(async () => { const { connect } = await import('node:net'); connect(9, 'localhost'); }), /network/);
  // Fixed dates and three.js's own object names are fine.
  assert.equal(await inside(() => { assert.equal(new Date(0).getUTCFullYear(), 1970); assert.ok(new Date(0) instanceof Date); new THREE.Mesh(); }), 'nothing thrown');
  assert.ok(Math.random() < 1); assert.ok(Date.now() > 1e12);
});

test('mistakes are refused with the name, the reason and the fix', async () => {
  const shape = (positions: number[], index?: number[]): THREE.Mesh => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); if (index) g.setIndex(index); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); m.name = 'rock'; return m; };
  await refuses((z) => { z.part('cliff', (p) => { p.add(shape([0, 0, 0, 1, Number.NaN, 0, 0, 1, 0])); }); }, /^cliff\/rock$/, /position data holds NaN/);
  await refuses((z) => z.add(shape([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 7])), /rock/, /point 7, and there are only 3/);
  await refuses((z) => z.add(shape([0, 0, 0, 1, 0, 0])), /rock/, /not a whole number of triangles/);
  await refuses((z) => { const b = box('b'); b.position.x = Number.NaN; z.add(b); }, /^b$/, /its place is not made of ordinary numbers/);
  await refuses((z) => z.add(box('b', [])), /^b$/, /asks for material 0, and it has 0/);
  await refuses((z) => z.add(box('b', new THREE.MeshStandardMaterial({ name: 'bark', map: new THREE.Texture() }))), /b: material 'bark': texture/, /no pixels/);
  await refuses((z) => { z.ground(() => Number.NaN, { material: new THREE.MeshStandardMaterial() }); }, /ground/, /height at x -250/);
  await refuses((z) => { z.opening({ from: 'outside', to: 'attic', at: [0, 0, 0], size: [1, 1] }); }, /opening/, /no space called 'attic'/);
  await refuses(() => { image('no/such.png'); }, /such\.png/, /there is no file/);
});

test('textures: files, painted pixels and data arrive with row 0 at v = 0', async () => {
  const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
  assert.deepEqual([...decodePng(encodePng({ data, width: 2, height: 3 })).data], [...data]);
  const open = await build((zone) => {
    const flipped = pixels(data, 2, 3, { name: 'picture' }), raw = new THREE.DataTexture(data, 2, 3), red = new THREE.DataTexture(new Uint8Array([7, 9]), 2, 1, THREE.RedFormat);
    [flipped, raw, red].forEach((map, i) => zone.add(box(`b${i}`, new THREE.MeshStandardMaterial({ map }))));
  });
  assert.deepEqual([...open.u8(open.pack.textures[0].rgba, 4)], [17, 18, 19, 20, 21, 22, 23, 24, 9, 10, 11, 12, 13, 14, 15, 16, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...open.u8(open.pack.textures[1].rgba, 4)], [...data]); assert.deepEqual([...open.u8(open.pack.textures[2].rgba, 4)], [7, 0, 0, 255, 9, 0, 0, 255]);
  assert.deepEqual(open.pack.textures.map((t) => [t.srgb, t.wrap]), [[true, 'repeat'], [false, 'clamp'], [false, 'clamp']]);
});

test('PNG files with a palette and every row filter are read', () => {
  // 3 x 5, one byte a pixel, rows filtered with 0 to 4 in turn; every pixel is palette entry (x + y) % 3.
  const want = (x: number, y: number): number => (x < 0 || y < 0 ? 0 : (x + y) % 3), rows: number[] = [];
  for (let y = 0; y < 5; y++) {
    rows.push(y);
    for (let x = 0; x < 3; x++) {
      const a = want(x - 1, y), b = want(x, y - 1), c = x > 0 ? want(x - 1, y - 1) : 0, p = a + b - c, d = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const guess = [0, a, b, (a + b) >> 1, d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? b : c][y];
      rows.push((want(x, y) - guess + 256) & 255);
    }
  }
  const chunk = (name: string, body: Uint8Array): Buffer => { const out = Buffer.alloc(12 + body.length); out.writeUInt32BE(body.length, 0); out.write(name, 4, 'latin1'); out.set(body, 8); return out; };
  const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', new Uint8Array([0, 0, 0, 3, 0, 0, 0, 5, 8, 3, 0, 0, 0])), chunk('PLTE', new Uint8Array([10, 0, 0, 20, 0, 0, 30, 0, 0])), chunk('tRNS', new Uint8Array([99])), chunk('IDAT', deflateSync(new Uint8Array(rows))), chunk('IEND', new Uint8Array(0))]);
  const { data } = decodePng(file);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) { assert.equal(data[(y * 3 + x) * 4], 10 + 10 * want(x, y)); assert.equal(data[(y * 3 + x) * 4 + 3], want(x, y) === 0 ? 99 : 255); }
});

/** A flat zone that keeps every travel rule, before `spoil` breaks one. */
const travel = (spoil: { height?: (x: number, z: number) => number; width?: number; skip?: string; wall?: boolean } = {}) => async (): Promise<string> => {
  const built = await runZone(defineZone({ slug: 'cross' }, (zone) => {
    assert.ok(zone.travel);
    zone.ground(spoil.height ?? (() => 0), { material: new THREE.MeshStandardMaterial(), step: 5 });
    const width = spoil.width ?? 12, y = spoil.height ?? (() => 0), line = (across: boolean): [number, number, number][] => Array.from({ length: 101 }, (_, i) => (across ? [-250 + i * 5, y(-250 + i * 5, 0), 0] : [0, y(0, -250 + i * 5), -250 + i * 5]));
    zone.route('across', { from: 'west', to: 'east', width, points: line(true) });
    if (spoil.skip !== 'route') zone.route('down', { from: 'north', to: 'south', width, points: line(false) });
    for (const [name, x, z] of [['n', 0, -240], ['s', 0, 240], ['e', 240, 0], ['w', -240, 0], ['m', 0, 0]] as const) if (spoil.skip !== name) zone.ride(name, { kind: 'board', at: [x, 0, z] });
    if (spoil.wall) { const w = solid(box('wall')); w.position.set(100, 1, 4); w.scale.y = 2; zone.add(w); }
  }), { variant: 'travel' });
  return checkTravel(reopen(built)).join('\n');
};
test('the road listing finds what is drawn on a road, solid or not, and leaves the road itself alone', async () => {
  const hill = (x: number): number => Math.max(0, 20 - Math.abs(x) * 0.2);
  const built = await runZone(defineZone({ slug: 'drawn' }, (zone) => {
    zone.ground(hill, { material: new THREE.MeshStandardMaterial(), step: 5 });
    zone.route('across', { from: 'west', to: 'east', width: 12, points: Array.from({ length: 101 }, (_, i) => [-250 + i * 5, hill(-250 + i * 5), 0]) });
    const put = (name: string, x: number, up: number, z: number, size: [number, number, number]): void => { const m = box(name); m.geometry = new THREE.BoxGeometry(...size); m.position.set(x, hill(x) + up, z); zone.add(m); };
    put('tent', 40, 1, 3, [2, 2, 2]);
    put('awning', -200, 2, 0, [90, 0.1, 90]);   // no corner is near the road
    put('gate beam', 150, 6, 0, [1, 1, 14]);
    put('hut', -60, 1, 12, [4, 2, 4]);
    const trees = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial(), 2);
    trees.name = 'trees'; trees.setMatrixAt(0, new THREE.Matrix4().makeTranslation(90, hill(90) + 1, -2)); trees.setMatrixAt(1, new THREE.Matrix4().makeTranslation(90, hill(90) + 1, 40)); zone.add(trees);
  }), { variant: 'travel' });
  const list = overRoads(reopen(built)), all = list.join('\n');
  assert.equal(list.length, 3, all);
  assert.match(all, /'tent' .*stands on a road.*up to 2\.\d m/);
  assert.match(all, /'awning' .*stands on a road/);
  assert.match(all, /'trees' .*stands on a road.*: x (89|90|91) z -\d/);
});
test('the travel check passes a good crossing and finds each kind of fault', async () => {
  assert.equal(await travel()(), '');
  assert.match(await travel({ width: 8 })(), /across is 8 m wide/);
  assert.match(await travel({ height: (x) => Math.max(0, 20 - Math.abs(x - 100) * 0.5) })(), /across is steeper than 20 degrees: \d+ places, first at x 60/);
  assert.match(await travel({ wall: true })(), /across has something solid in the way below 3 m/);
  assert.match(await travel({ skip: 'route' })(), /no route reaches the north gate[\s\S]*no route reaches the south gate/);
  assert.match(await travel({ skip: 'e' })(), /no ride waits within 30 m of the east gate/);
  assert.match(await travel({ skip: 'm' })(), /no ride waits within 60 m of the middle/);
  const hole = await runZone(defineZone({ slug: 'hole' }, (zone) => {
    for (const x of [-140, 140]) { const slab = solid(box('slab')); slab.scale.set(230, 1, 20); slab.position.set(x, -0.5, 0); zone.add(slab); }
    zone.route('across', { from: 'west', to: 'east', width: 12, points: [[-250, 0, 0], [250, 0, 0]] });
  }), { variant: 'travel' });
  assert.match(checkTravel(reopen(hole)).join('\n'), /across has no solid ground within 0\.6 m of its line: \d+ places, first at x -2[45]\d?/);
});

test('a solid shape can hold people whatever is drawn there', async () => {
  const open = await build((zone) => {
    for (const [name, always] of [['wall', false], ['light', true]] as const) { const hidden = box(name); hidden.visible = false; zone.add(solid(hidden, { always }), solid(box(`${name} drawn`), { always })); }
  });
  assert.deepEqual(open.pack.colliders.map((c) => [open.pack.meshes[c.mesh].name.includes('light'), c.always]).filter(([, always]) => always).length, 2);
  assert.deepEqual(checkPack(open), []);
});

test('the reader catches fields and numbers the contract does not allow', async () => {
  const open = await build((zone) => zone.add(box('b')));
  const spoilt = (change: (p: typeof open.pack) => void): string => { const pack = structuredClone(open.pack); change(pack); return checkPack({ ...open, pack }).join('\n'); };
  assert.match(spoilt((p) => { (p.meshes[0] as unknown as Record<string, number>).extraField = 1; }), /meshes\[0\]\.extraField is not in the contract/);
  assert.match(spoilt((p) => { delete (p as Partial<typeof p>).rides; }), /rides is missing/);
  assert.match(spoilt((p) => { p.instances[0].material = 9; }), /material is 9, and there are 1/);
  assert.match(spoilt((p) => { p.meshes[0].pos.n = 5; }), /index past its 5 points/);
  assert.match(spoilt((p) => { p.meshes[0].pos.at = 8; }), /does not fit/);
  assert.match(spoilt((p) => { p.instances[0].kind = 'bush' as 'tree'; }), /"bush", not one of/);
});

test('the picture and the GLB hold the scene', async () => {
  const open = await build((zone) => {
    zone.sun({ towards: [0, 1, 1], intensity: 3 }); zone.ambient('white', 'white', 1);
    zone.scatter('row', box('red', new THREE.MeshStandardMaterial({ color: 'red' })), 3, (at, i) => { at.position.set(i * 3 - 3, 0, 0); at.rotation.y = i; at.scale.y = 2; });
  });
  const { data, width, height } = decodePng(drawPicture(open, { from: [0, 0, 10], to: [0, 0, 0], width: 90, height: 60 })), mid = ((height / 2) * width + width / 2) * 4;
  assert.ok(data[mid] > 100 && data[mid + 1] < 60, 'a red box is in the middle'); assert.ok(data[0] < 60, 'and not in the corner');
  const glb = toGlb(open), size = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + size)), copies = json.nodes[0].extensions.EXT_mesh_gpu_instancing.attributes;
  assert.equal(glb.readUInt32LE(8), glb.length); assert.equal(json.accessors[copies.TRANSLATION].count, 3);
  const read = (a: number, n: number): number[] => { const v = json.bufferViews[json.accessors[a].bufferView]; return Array.from({ length: n }, (_, i) => glb.readFloatLE(28 + size + v.byteOffset + i * 4)); };
  const q = new THREE.Quaternion(...(read(copies.ROTATION, 12).slice(8) as [number, number, number, number])), want = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 2, 0));
  assert.ok(Math.abs(q.dot(want)) > 0.99999); assert.ok(Math.abs(read(copies.SCALE, 3)[1] - 2) < 1e-6);
});
