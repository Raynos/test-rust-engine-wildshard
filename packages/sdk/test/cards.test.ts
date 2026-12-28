import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { defineZone, far, leaves, paint, surface, wgsl } from '../src/index.ts';
import { cutCards, wholeCards } from '../src/materials.ts';
import { areaOf, clip, ears, fit, trace, type P2 } from '../src/outline.ts';
import type { OpenPack } from '../src/read.ts';
import { runZone } from '../src/run.ts';
import { build, refuses } from './helpers.ts';

process.env.WSHARD_CARDS = 'cut';
// A fir: a triangle of green on a clear ground, half of the picture.
const fir = () => paint(64, 64, (u, v) => (Math.abs(u - 0.5) < v * 0.5 ? [40, 90, 30, 255] : [0, 0, 0, 0]), { name: 'fir', wrap: 'clamp' });
const cutout = (map = fir()) => new THREE.MeshStandardMaterial({ name: 'fir', map, alphaTest: 0.5, side: THREE.DoubleSide });
const card = (size = 6, material: THREE.Material = cutout()) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material); m.name = 'card'; return m; };

interface Drawn { area: number; tris: number; uv: Float32Array; idx: Uint32Array; pos: Float32Array }
const drawn = (open: OpenPack, at = 0): Drawn => {
  const m = open.pack.meshes[open.pack.instances[at].mesh], pos = open.f32(m.pos, 3), idx = open.u32(m.idx), uv = open.f32(m.uv!, 2), v = (i: number) => new THREE.Vector3().fromArray(pos, i * 3);
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) area += new THREE.Triangle(v(idx[t]), v(idx[t + 1]), v(idx[t + 2])).getArea();
  return { area, tris: idx.length / 3, uv, idx, pos };
};
/** Every place of the picture that shows must lie in some triangle. */
const holds = (d: Drawn, shows: (u: number, v: number) => boolean): void => {
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const u = (x + 0.5) / 64, v = (y + 0.5) / 64;
    if (!shows(u, v)) continue;
    let hit = false;
    for (let t = 0; t < d.idx.length && !hit; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k): P2 => [d.uv[d.idx[t + k] * 2], d.uv[d.idx[t + k] * 2 + 1]]), s = Math.sign(areaOf([a, b, c])), f = (p: P2, q: P2) => s * ((q[0] - p[0]) * (v - p[1]) - (q[1] - p[1]) * (u - p[0]));
      hit = f(a, b) >= -1e-6 && f(b, c) >= -1e-6 && f(c, a) >= -1e-6;
    }
    assert.ok(hit, `the place ${u}, ${v} shows and was cut away`);
  }
};

test('a card is cut along its picture, and nothing that shows is lost', async () => {
  const d = drawn(await build((zone) => { zone.scene.add(card()); }));
  assert.ok(d.area < 36 * 0.62 && d.area > 18, `${d.area} m2 of 36`);
  assert.ok(d.tris <= 12, `${d.tris} triangles`);
  holds(d, (u, v) => Math.abs(u - 0.5) < (1 - v) * 0.5);
  // The picture stays where it was: on a plane of 6 m, x = (u - 0.5) * 6.
  for (let i = 0; i < d.uv.length / 2; i++) { assert.ok(Math.abs(d.pos[i * 3] - (d.uv[i * 2] - 0.5) * 6) < 1e-4); assert.ok(Math.abs(d.pos[i * 3 + 1] - (d.uv[i * 2 + 1] - 0.5) * 6) < 1e-4); }
});

test('what is round and bright may keep its finer shapes for longer', async () => {
  const ball = (leaving: Parameters<typeof far>[2]): THREE.Object3D => far(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial()), 'none', leaving);
  const pack = await build((zone) => { const other = ball({ gone: 160, thin: 120 }); other.position.x = 5; zone.scene.add(ball({ gone: 160, thin: 120, rounder: 4 }), other); });
  assert.deepEqual(pack.pack.instances.map((i) => i.rounder).sort(), [4, undefined], 'two sorts, so two groups');
  // @ts-expect-error: only 2, 4 and 8, and it is told so while it runs as well
  assert.throws(() => ball({ gone: 160, rounder: 3 }), /rounder is 3/);
  assert.throws(() => ball({ rounder: 2 }), /rounder is 2 without gone/);
});

test('cards that would not stand there as boards stay whole', async () => {
  const count = async (make: () => THREE.Object3D) => drawn(await build((zone) => { zone.scene.add(make()); })).tris;
  assert.equal(await count(() => card(0.2)), 2, 'too small');
  assert.equal(await count(() => far(card(), 'none', { gone: 50, thin: 20 })), 2, 'gone before its picture is');
  assert.equal(await count(() => card(6, wholeCards(cutout()))), 2, 'the author said so');
  assert.equal(await count(() => card(6, cutout(paint(32, 32, () => [9, 9, 9, 255])))), 2, 'a full picture');
  assert.equal(await count(() => card(6, new THREE.MeshStandardMaterial({ map: fir() }))), 2, 'not cut out');
});

test('cutCards has a material cut in a build that leaves the others whole', async () => {
  const pair = (mark: (m: THREE.Material) => THREE.Material) => build((zone) => { const other = card(); other.position.x = 9; zone.scene.add(card(6, mark(cutout())), other); });
  const sizes = (open: OpenPack) => open.pack.instances.map((g) => open.pack.meshes[g.mesh].idx.n / 3).sort((a, b) => a - b);
  delete process.env.WSHARD_CARDS;
  try {
    const plain = await pair((m) => m), marked = await pair(cutCards);
    assert.ok(sizes(plain).every((n) => n === 2), 'nobody asked for a cut');
    assert.equal(sizes(marked)[0], 2, 'unmarked stays whole'); assert.ok(sizes(marked)[1] > 2, 'marked is cut');
    assert.equal(marked.pack.materials.length, plain.pack.materials.length + 1, 'the two are not merged');
    // One that can't be cut says so: it would stand there as a board.
    const notes = (await runZone(defineZone({ slug: 'test', seed: 5 }, (zone) => { zone.scene.add(card(6, cutCards(cutout(paint(32, 32, () => [9, 9, 9, 255]))))); }))).notes;
    assert.ok(notes.some((n) => /cutCards\(\) asked for these, but they stay whole: 'card'/.test(n)), notes.join('\n'));
    await refuses((zone) => { zone.scene.add(card(6, cutCards(wholeCards(cutout())))); }, /fir/, /cutCards and with wholeCards/);
  } finally { process.env.WSHARD_CARDS = 'cut'; }
});

test('a shader that reads its picture only in places is asked, not guessed', async () => {
  const shader = wgsl({ name: 'half', textures: ['base'], extra: ['aLeaf'], code: `fn surface_half(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
    var s: Surface; let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
    s.color = t.rgb; s.nrm = p.nrm; s.rough = 1.0; s.alpha = 1.0;
    if (p.extra.x > 0.5) { s.alpha = t.a; }
    return s;
  }` });
  const open = await build((zone) => {
    const material = surface(shader, { base: fir() }, { alpha: 'mask', cutoff: 0.5, side: 'double' });
    for (const leaf of [0, 1]) { const m = card(6, material); m.geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(4).fill(leaf), 1)); m.position.x = leaf * 10; zone.scene.add(m); }
  });
  const [trunk, leaf] = [drawn(open, 0), drawn(open, 1)];
  assert.equal(trunk.tris, 2); assert.ok(leaf.area < 24, `${leaf.area}`);
});

test('a bent card stays bent, a mirrored one keeps its front', async () => {
  const bent = await build((zone) => { const m = card(); const g = new THREE.PlaneGeometry(6, 6, 2, 2), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, -0.2 * p.getX(i) ** 2); g.computeVertexNormals(); m.geometry = g; zone.scene.add(m); });
  const d = drawn(bent);
  assert.ok(d.tris > 2);
  for (let i = 0; i < d.pos.length; i += 3) assert.ok(Math.abs(d.pos[i + 2] + 0.6 * Math.abs(d.pos[i])) < 1e-3, 'every point lies on the old card');
  const flat = await build((zone) => { const m = card(); m.geometry.getAttribute('uv').array.forEach((v, i, a) => { if (i % 2 === 0) a[i] = 1 - v; }); zone.scene.add(m); });
  const f = drawn(flat);
  assert.ok(f.tris > 2);
  for (let t = 0; t < f.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k): P2 => [f.pos[f.idx[t + k] * 3], f.pos[f.idx[t + k] * 3 + 1]]); assert.ok(areaOf([a, b, c]) > 0); }
});

test('loose leaves keep one number of triangles each, and the pack drops what it replaced', async () => {
  const crown = () => {
    const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [], one = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 40; i++) {
      const p = one.clone().rotateY(i).translate(Math.cos(i * 2.4) * 3, 4 + (i % 7), Math.sin(i * 2.4) * 3);
      // Two kinds of leaf from one picture: the whole fir, and its lower left quarter.
      pos.push(...p.getAttribute('position').array); uv.push(...[...p.getAttribute('uv').array].map((v) => (i % 2 ? v : v / 2))); idx.push(...[...p.index!.array].map((k) => k + i * 4));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return leaves(g, { each: 2, last: 10 });
  };
  const make = (whole: boolean) => build((zone) => { const m = cutout(); zone.scene.add(new THREE.Mesh(crown(), whole ? wholeCards(m) : m)); });
  const open = await make(false), m = open.pack.meshes[0], old = (await make(true)).pack.meshes[0];
  assert.ok(m.leaves!.each > 2 && m.leaves!.each <= 4);
  assert.equal(m.idx.n / 3, 40 * m.leaves!.each); assert.deepEqual(m.leaves!.steps, old.leaves!.steps);
  // Each leaf owns its points, so its triangles are still together.
  const idx = open.u32(m.idx), size = m.leaves!.each * 3, owner = new Map<number, number>();
  idx.forEach((v, i) => { const l = Math.floor(i / size); assert.equal(owner.get(v) ?? l, l); owner.set(v, l); });
  const named = new Set<number>(), arrays = [m.pos, m.idx, m.nrm!, m.uv!, open.pack.instances[0].xf, open.pack.textures[0].rgba]; arrays.forEach((r) => named.add(r.at));
  const end = Math.max(...[[m.pos, 12], [m.idx, 4], [m.nrm, 12], [m.uv, 8], [open.pack.instances[0].xf, 48], [open.pack.textures[0].rgba, 4]].map(([r, b]) => Math.ceil(((r as { at: number; n: number }).at + (r as { n: number }).n * (b as number)) / 16) * 16));
  assert.equal(open.bytes, Math.ceil((16 + open.json) / 16) * 16 + end, 'nothing lies behind the last array');
});

test('a crown of loose cards gets leaf steps by itself, marks on a wall do not', async () => {
  const cards = (place: (i: number) => THREE.Matrix4) => {
    const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [], one = new THREE.PlaneGeometry(1.5, 1.5);
    for (let i = 0; i < 300; i++) { const p = one.clone().applyMatrix4(place(i)); pos.push(...p.getAttribute('position').array); uv.push(...p.getAttribute('uv').array); idx.push(...[...p.index!.array].map((k) => k + i * 4)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const turn = new THREE.Euler(), crown = cards((i) => new THREE.Matrix4().makeRotationFromEuler(turn.set(i, i * 1.7, 0)).setPosition(Math.sin(i * 2.4) * 2.5, 4 + Math.cos(i * 3.1) * 2, Math.cos(i * 2.4) * 2.5));
  const wall = cards((i) => new THREE.Matrix4().setPosition((i % 20) * 1.2, Math.floor(i / 20) * 1.2, 0));
  const steps = async (g: THREE.BufferGeometry, thing = (m: THREE.Mesh): THREE.Object3D => m) => (await build((zone) => { zone.scene.add(thing(new THREE.Mesh(g, cutout()))); })).pack.meshes[0].leaves;
  const found = await steps(crown);
  assert.ok(found && found.steps.length > 1 && found.each <= 4, JSON.stringify(found));
  assert.equal(await steps(wall), undefined);
  assert.equal(await steps(crown, (m) => far(m, 'none', { gone: 200, thin: 100 })), undefined, 'one that leaves needs none');
});

test('outlines hold their mask and never cross themselves', () => {
  let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 60; n++) {
    const w = 40, h = 30, mask = new Uint8Array(w * h);
    for (let k = 0; k < 6; k++) { const cx = rnd() * w, cy = rnd() * h, r = 2 + rnd() * 7; for (let i = 0; i < w * h; i++) if (Math.hypot((i % w) - cx, (Math.floor(i / w) - cy) * 2) < r) mask[i] = 1; }
    const tris = trace(mask, w, h).flatMap((l) => { const p = clip(fit(l, mask, w, h, 3, 9), [[0, 0], [w, 0], [w, h], [0, h]]), e = ears(p); assert.ok(Math.abs(e.reduce((s, t) => s + areaOf(t.map((k) => p[k])), 0) - areaOf(p)) < 1e-6); return e.map((t) => t.map((k) => p[k])); });
    mask.forEach((on, i) => { if (on) assert.ok(tris.some((t) => t.every((a, k) => { const b = t[(k + 1) % 3]; return (b[0] - a[0]) * (Math.floor(i / w) + 0.5 - a[1]) - (b[1] - a[1]) * ((i % w) + 0.5 - a[0]) >= -1e-9; }))); });
  }
});
