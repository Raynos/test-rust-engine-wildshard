import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, FrontSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { comparePacks, touching } from '../src/compare.ts';
import { solid, type Zone } from '../src/index.ts';
import { box, build } from './helpers.ts';

const area = (l: { area: number }[]): number => l.reduce((s, o) => s + o.area, 0), near = (a: number, b: number, by = .1): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
/** A flat sheet of 4 m2 with a front and a back, both seen from their front only. */
const sheet = (back = true): Mesh => {
  const front = new PlaneGeometry(2, 2), other = new PlaneGeometry(2, 2).rotateY(Math.PI), g = back ? mergeGeometries([front, other])! : front;
  const m = new Mesh(g, new MeshStandardMaterial({ name: 'cloth', side: FrontSide })); m.name = 'sail'; m.position.set(10, 5, -3); return m;
};
const hut = (zone: Zone): void => { const b = box('hut'); b.scale.setScalar(4); zone.scene.add(solid(b)); };

test('a two-sided sheet that was folded up to nothing is named with its place, drawn and solid', async () => {
  const old = await build((z) => { hut(z); z.scene.add(solid(sheet())); }), now = await build(hut), { drawn, solid: hard } = comparePacks(old, now);
  for (const l of [drawn, hard]) {
    assert.equal(l.gone.length, 1); near(l.gone[0].area, 8); assert.match(l.gone[0].mesh, /sail/); l.gone[0].at.forEach((v, k) => near(v, [10, 5, -3][k], .3));
    assert.equal(l.fresh.length + l.moved.length, 0);
  }
  const back = comparePacks(now, old).drawn; assert.equal(back.gone.length, 0); near(area(back.fresh), 8);
});

test('one side of a sheet alone is missed too, where it is seen from its front only', async () => {
  const old = await build((z) => { hut(z); z.scene.add(sheet()); }), now = await build((z) => { hut(z); z.scene.add(sheet(false)); });
  near(area(comparePacks(old, now).drawn.gone), 4); assert.equal(comparePacks(old, old).drawn.gone.length, 0);
});

test('the same surface in other triangles, or as copies, is clean', async () => {
  const fine = (n: number, at: number): BufferGeometry => new PlaneGeometry(6, 6, n, n).rotateX(-Math.PI / 2).translate(at, 0, 0), cloth = new MeshStandardMaterial({ name: 'floor' });
  const old = await build((z) => { for (const x of [0, 20]) z.scene.add(new Mesh(fine(12, x), cloth)); });
  const now = await build((z) => { const m = new InstancedMesh(fine(1, 0), cloth, 2); m.setMatrixAt(0, new Matrix4()); m.setMatrixAt(1, new Matrix4().makeTranslation(20, .05, 0)); z.scene.add(m); });
  const { drawn } = comparePacks(old, now); near(drawn.old, 72); near(drawn.now, 72); assert.equal(drawn.gone.length + drawn.fresh.length + drawn.moved.length, 0);
  assert.ok(area(comparePacks(old, now, { within: .02 }).drawn.moved) > 30);
});

test('a piece in the wrong place is moved, not gone', async () => {
  const at = (x: number) => (z: Zone): void => { hut(z); const b = box('barrel'); b.position.set(x, 1, 0); z.scene.add(b); };
  const { moved, gone, fresh } = comparePacks(await build(at(12)), await build(at(40))).drawn;
  assert.equal(gone.length + fresh.length, 0); assert.equal(moved.length, 1); near(moved[0].at[0], 12); near(moved[0].to[0], 40);
});

test('a hole in a large triangle is found, and its area is about right', async () => {
  const wide = (hole: boolean): Mesh => {
    const right = hole ? [0, 0, 20, -20, 0, -20, 0, 0, 20, 0, 0, -20] : [20, 0, 20, -20, 0, -20, 20, 0, 20, 20, 0, -20], g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-20, 0, -20, -20, 0, 20, ...right]), 3)); g.setIndex([0, 1, 2, 3, 4, 5]); g.computeVertexNormals(); return new Mesh(g, new MeshStandardMaterial({ name: 'land' }));
  };
  near(area(comparePacks(await build((z) => { z.scene.add(wide(false)); }), await build((z) => { z.scene.add(wide(true)); })).drawn.gone), 800, 25);
});

test('a wall inside a closed box may go: nobody can look at it', async () => {
  const inside = (z: Zone): void => { const b = box('beam'); b.position.set(0, 0, 0); b.scale.setScalar(1.5); z.scene.add(b); };
  const old = await build((z) => { const b = box('hut'); b.scale.setScalar(2.5); z.scene.add(b); inside(z); }), now = await build((z) => { const b = box('hut'); b.scale.setScalar(2.5); z.scene.add(b); });
  const { drawn } = comparePacks(old, now); assert.equal(drawn.gone.length, 0); near(drawn.hidden[0], 13.5);
  assert.equal(comparePacks(old, await build(inside), { only: /beam/ }).drawn.gone.length, 0);
  near(area(comparePacks(old, await build(inside), { only: /hut/ }).drawn.gone), 37.5);
});

test('two materials in one plane are named once, unless one is see-through, under the other or facing away', async () => {
  const flat = (name: string, high: number, more: object = {}, turn = -1): Mesh => { const m = new Mesh(new PlaneGeometry(2, 2).rotateX(turn * Math.PI / 2), new MeshStandardMaterial({ name, side: FrontSide, color: name === 'lava' ? 0xff4400 : 0x444444, ...more })); m.name = `${name} sheet`; m.position.set(3, high, 3); return m; };
  const spots = async (...all: Mesh[]) => touching(await build((z) => { for (const m of all) z.scene.add(m); }));
  const [one, ...rest] = await spots(flat('rock', 1), flat('lava', 1.003)); assert.equal(rest.length, 0); near(one.area, 4); assert.equal(one.material, 'lava'); assert.match(one.other, /, rock$/);
  assert.equal((await spots(flat('rock', 1), flat('lava', 1.02))).length, 0);
  assert.equal((await spots(flat('rock', 1), flat('lava', 1, { transparent: true }))).length, 0);
  assert.equal((await spots(flat('rock', 1), flat('lava', 1, {}, 1))).length, 0);
});
