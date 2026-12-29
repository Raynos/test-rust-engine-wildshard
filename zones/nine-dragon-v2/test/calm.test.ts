import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, CylinderGeometry, PlaneGeometry, type BufferGeometry } from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Group, Mesh, MeshBasicMaterial } from 'three'; import { far } from '@engine2/sdk';
const { marksOf } = await import(new URL('author.ts', import.meta.resolve('@engine2/sdk')).href) as typeof import('../../../packages/sdk/src/author.ts');
import { calm, calmly, plainOf, sift } from '../src/calm.ts';
const box = (w: number, h: number, d: number, at: [number, number, number], code: number): BufferGeometry => { const g = new BoxGeometry(w, h, d).translate(...at), n = g.getAttribute('position').count; g.setAttribute('aCode', new BufferAttribute(new Float32Array(n).fill(code), 1)); g.setAttribute('color', new BufferAttribute(new Float32Array(n * 4).fill(.5), 4)); return g; };
const size = (g: BufferGeometry): number[] => { g.computeBoundingBox(); const b = g.boundingBox!; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => +v.toFixed(3)); };
const area = (g: BufferGeometry): number => { const p = g.getAttribute('position'), x = g.index!; let s = 0; for (let t = 0; t < x.count; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => p.getComponent(x.getX(t + k), q))) as [number[], number[], number[]], e = b.map((v, k) => v - a[k]!), f = c.map((v, k) => v - a[k]!); s += Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!) / 2; } return s; };

test('a house keeps its outline to the centimetre, wherever it stands on the cells', () => {
  const g = box(11.3, 9.6, 7.2, [.37, 4.8, -.21], 3), c = calm(g); assert.deepEqual(size(c), size(g)); assert.ok(Math.abs(area(c) / area(g) - 1) < .01, `${area(c)} for ${area(g)}`);
});
test('it faces outwards, and no two rectangles share a corner', () => {
  const c = calm(box(8, 8, 8, [0, 4, 0], 3)), p = c.getAttribute('position'), n = c.getAttribute('normal'), x = c.index!; assert.equal(p.count, x.count / 6 * 4);
  for (let t = 0; t < x.count; t += 3) { const [a, b, d] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => p.getComponent(x.getX(t + k), q))) as [number[], number[], number[]], e = b.map((v, k) => v - a[k]!), f = d.map((v, k) => v - a[k]!), m = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]; assert.ok(m.reduce((s, v, k) => s + v * n.getComponent(x.getX(t), k), 0) > 0); assert.ok(a.reduce((s, v, k) => s + (v - (k === 1 ? 4 : 0)) * m[k]!, 0) > 0); }
});
test('a lit window before a wall stays its own rectangle, with its own number', () => {
  const c = calm(mergeGeometries([box(10, 10, 10, [0, 5, 0], 3), box(1.4, 1.1, .1, [1.2, 5.3, 5.03], 9)])!), k = c.getAttribute('aCode'), codes = new Set(Array.from({ length: k.count }, (_, i) => k.getX(i))); assert.deepEqual([...codes].sort(), [3, 9]);
});
test('what stands inside a closed house is left out', () => { const a = calm(box(10, 10, 10, [0, 5, 0], 3)), b = calm(mergeGeometries([box(10, 10, 10, [0, 5, 0], 3), box(2, 2, 2, [0, 5, 0], 9)])!); assert.equal(b.index!.count, a.index!.count); });
test('a house keeps its own triangles to the last bit, a floor gets rectangles that end where it ends', () => {
  const g = box(20.3, 30, 16, [.1, 0, 0], 3), q = plainOf(g, false)!, of = (h: BufferGeometry): string[] => Array.from({ length: h.index!.count }, (_, k) => [0, 1, 2].map((a) => h.getAttribute('position').getComponent(h.index!.getX(k), a)).join()); assert.deepEqual(of(q), of(g));
  const floor = box(20.6, .1, 16, [.1, 0, 0], 3), r = plainOf(floor, false)!; assert.deepEqual(size(r), size(floor)); assert.ok(r.index!.count > floor.index!.count);
});
test('a pipe goes, though all of it is larger than the smallest face that stays', () => {
  const pipe = new CylinderGeometry(.08, .08, 12, 10, 12, true); pipe.translate(12, 6, 0); const n = pipe.getAttribute('position').count; pipe.setAttribute('aCode', new BufferAttribute(new Float32Array(n).fill(5), 1)); pipe.setAttribute('color', new BufferAttribute(new Float32Array(n * 4).fill(.5), 4));
  const house = box(20, 20, 20, [0, 10, 0], 3), both = mergeGeometries([house, pipe])!; assert.ok(area(pipe) > 2); assert.equal(sift(both, 2, .2).index!.count, house.index!.count); assert.ok(sift(both, 2).index!.count > house.index!.count);
});
test('a wall stays, however many small things hang on it by a corner', () => {
  // (a hundred little plates in a fan from the wall's corner, each turned a little: together with the wall they were one face of tiny triangles, and the whole front went)
  const wall = box(10, 10, .4, [0, 5, 0], 3), fan = new CylinderGeometry(.3, .02, .4, 400, 1, true, 0, 1.2); fan.translate(-5 - fan.getAttribute('position').getX(0), 10 - fan.getAttribute('position').getY(0), .2 - fan.getAttribute('position').getZ(0)); const n = fan.getAttribute('position').count; fan.setAttribute('aCode', new BufferAttribute(new Float32Array(n).fill(5), 1)); fan.setAttribute('color', new BufferAttribute(new Float32Array(n * 4).fill(.5), 4));
  const q = sift(mergeGeometries([wall, fan])!, 2, .2); assert.ok(area(q) >= 200, `${area(q)} m2`);
});
test('a wall of rock that bends is one face, though each of its pieces is small', () => {
  const g = new PlaneGeometry(10, 10, 20, 20), p = g.getAttribute('position'), n = p.count; for (let i = 0; i < n; i++) p.setZ(i, Math.sin(i * 12.9898) * .06); g.setAttribute('aCode', new BufferAttribute(new Float32Array(n), 1)); assert.equal(sift(g, 2).index!.count, g.index!.count);
});
test('it begins where the house begins to leave, at the same place, and a wrong name stops the build', () => {
  const world = new Group(), house = new Mesh(box(20, 30, 16, [40, 15, -7], 3), new MeshBasicMaterial()); house.name = 'towers awake 0 0 0'; far(house, 'none', { thin: 176, gone: 220, from: 'own middle' }); world.add(house);
  const told = calmly(world, ['towers awake 0 0 0']), m = world.children[1] as Mesh; assert.equal(told.things, 1); assert.deepEqual(m.position.toArray(), [40, 15, -7]); assert.deepEqual(house.position.toArray(), [40, 15, -7]); assert.equal(m.name, 'calm towers awake 0 0 0'); assert.equal(marksOf(m).solid, false); // (nobody walks into what is meant for far away)
  assert.throws(() => calmly(world, ['once stuff 9 9 9'])); assert.equal(calmly(world, ['once stuff 9 9 9'], false).things, 0);
});
test('no house with painted lit windows gets a blank far shape, and none on the list is one', () => {
  const world = new Group(), look = Object.assign(new MeshBasicMaterial(), { shader: { module: { name: 'tower' } } }), house = new Mesh(box(20, 30, 16, [40, 15, -7], 3), look); house.name = 'towers awake 0 0 0'; world.add(house);
  assert.throws(() => calmly(world, ['towers awake 0 0 0']), /blank wall/); assert.equal(world.children.length, 1);
  const list = JSON.parse(readFileSync(new URL('../assets/calm.json', import.meta.url), 'utf8')) as { things: string[] }[]; assert.deepEqual(list.flatMap((h) => h.things).filter((n) => n.startsWith('towers ')), []);
});
test('large faces stay as they are, with their openings; small things and what is shut in go', () => {
  // (a wall of 10 x 6 m with a window of 2 x 2 in it, made of the four stretches round it; beside it a cup, and a crate in a closed house)
  const wall = mergeGeometries([box(4, 6, .4, [-3, 3, 0], 3), box(4, 6, .4, [3, 3, 0], 3), box(2, 2, .4, [0, 1, 0], 3), box(2, 2, .4, [0, 5, 0], 3)])!, q = sift(mergeGeometries([wall, box(.3, .3, .3, [8, .2, 0], 5)])!, 1), k = q.getAttribute('aCode');
  assert.ok(!Array.from({ length: k.count }, (_, i) => k.getX(i)).includes(5)); const p = q.getAttribute('position'), x = q.index!; let front = 0; assert.deepEqual(size(q), size(wall));
  for (let t = 0; t < x.count; t += 3) { const v = [0, 1, 2].map((c) => [0, 1, 2].map((a) => p.getComponent(x.getX(t + c), a))) as number[][]; if (v.every((c) => Math.abs(c[2]! - .2) < 1e-6)) front += Math.abs((v[1]![0]! - v[0]![0]!) * (v[2]![1]! - v[0]![1]!) - (v[1]![1]! - v[0]![1]!) * (v[2]![0]! - v[0]![0]!)) / 2; } assert.ok(Math.abs(front - 56) < .01, `${front} m2 in front, the window is open`);
  const house = box(20, 20, 20, [0, 10, 0], 3); assert.equal(sift(mergeGeometries([house, box(3, 3, 3, [0, 10, 0], 5)])!, 1).index!.count, house.index!.count);
});
