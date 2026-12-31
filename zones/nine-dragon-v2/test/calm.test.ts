import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, CylinderGeometry, PlaneGeometry, type BufferGeometry } from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Group, Mesh, MeshBasicMaterial } from 'three'; import { far } from '@engine2/sdk';
const { marksOf } = await import(new URL('author.ts', import.meta.resolve('@engine2/sdk')).href) as typeof import('../../../packages/sdk/src/author.ts');
import { calm, calmly, plainOf, sift } from '../src/calm.ts';
import { blockGoes } from '../src/leaves.ts';
import { LEAVES } from '../src/convert.ts';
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
test('the cables a house hangs on are thicker from afar, and whole; its wall and its beam stay where they are', () => {
  const tube = (r: number, long: number, x: number): BufferGeometry => { const g = new CylinderGeometry(r, r, long, 7, 8, true); g.translate(x, 20 + long / 2, 0); const n = g.getAttribute('position').count; g.setAttribute('aCode', new BufferAttribute(new Float32Array(n).fill(5), 1)); g.setAttribute('color', new BufferAttribute(new Float32Array(n * 4).fill(.5), 4)); return g; };
  const house = box(20, 20, 20, [0, 10, 0], 3), beam = box(24, .3, .3, [0, 30, 6], 4), cable = tube(.14, 24, 8), pipe = tube(.05, 24, -8), g = sift(mergeGeometries([house, beam, cable, pipe])!, 2, .2, true), P = g.getAttribute('position'), k = g.getAttribute('aCode');
  assert.equal(g.index!.count, house.index!.count + beam.index!.count - 12 + cable.index!.count); /* (the beam's two ends are too small for a far shape) */ let some = 0;
  for (let i = 0; i < P.count; i++) if (k.getX(i) === 5) { some++; assert.ok(Math.abs(Math.hypot(P.getX(i) - 8, P.getZ(i)) - .21) < 1e-5); } else assert.ok([10, 12, .15, 5.85, 6.15].some((v) => Math.abs(Math.abs(P.getX(i)) - v) < 1e-5 || Math.abs(Math.abs(P.getZ(i)) - v) < 1e-5)); assert.ok(some > 0);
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
test('no house with painted lit windows gets a blank far shape, and one whose windows are faces keeps every one of them', () => {
  const world = new Group(), look = Object.assign(new MeshBasicMaterial(), { shader: { module: { name: 'tower' } } }), house = new Mesh(box(20, 30, 16, [40, 15, -7], 3), look); house.name = 'towers awake 0 0 0'; world.add(house);
  assert.throws(() => calmly(world, ['towers awake 0 0 0']), /blank wall/); assert.equal(world.children.length, 1);
  const what = (v: number) => { const g = box(20, 30, 16, [40, 15, -7], 3); g.setAttribute('aWhat', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(v - 2048), 1)); return g; };
  world.remove(house); const own = new Mesh(mergeGeometries([what(1), what(1 + 512)])!, look); own.name = house.name; world.add(own); assert.equal(calmly(world, [own.name]).things, 1); assert.equal((world.children[1] as Mesh).geometry.index!.count, own.geometry.index!.count);
});
test('large faces stay as they are, with their openings; small things and what is shut in go', () => {
  // (a wall of 10 x 6 m with a window of 2 x 2 in it, made of the four stretches round it; beside it a cup, and a crate in a closed house)
  const wall = mergeGeometries([box(4, 6, .4, [-3, 3, 0], 3), box(4, 6, .4, [3, 3, 0], 3), box(2, 2, .4, [0, 1, 0], 3), box(2, 2, .4, [0, 5, 0], 3)])!, q = sift(mergeGeometries([wall, box(.3, .3, .3, [8, .2, 0], 5)])!, 1), k = q.getAttribute('aCode');
  assert.ok(!Array.from({ length: k.count }, (_, i) => k.getX(i)).includes(5)); const p = q.getAttribute('position'), x = q.index!; let front = 0; assert.deepEqual(size(q), size(wall));
  for (let t = 0; t < x.count; t += 3) { const v = [0, 1, 2].map((c) => [0, 1, 2].map((a) => p.getComponent(x.getX(t + c), a))) as number[][]; if (v.every((c) => Math.abs(c[2]! - .2) < 1e-6)) front += Math.abs((v[1]![0]! - v[0]![0]!) * (v[2]![1]! - v[0]![1]!) - (v[1]![1]! - v[0]![1]!) * (v[2]![0]! - v[0]![0]!)) / 2; } assert.ok(Math.abs(front - 56) < .01, `${front} m2 in front, the window is open`);
  const house = box(20, 20, 20, [0, 10, 0], 3); assert.equal(sift(mergeGeometries([house, box(3, 3, 3, [0, 10, 0], 5)])!, 1).index!.count, house.index!.count);
});

test('a pack that is weighed has a plainer form beside each far shape, and only if somebody asks', () => {
  const look = new MeshBasicMaterial(), make = (): { world: Group; house: Mesh } => { const world = new Group(), parts = [box(20, 30, 16, [.1, 0, 0], 3), ...Array.from({ length: 6 }, (_, i) => box(2, 2, 2, [.1, 0, 0], 1).translate(12, i * 4 - 10, 0))], house = new Mesh(mergeGeometries(parts)!, look); house.name = 'once stuff 9 9 9'; world.add(house); return { world, house }; };
  const one = make(); calmly(one.world, ['once stuff 9 9 9']); assert.deepEqual(one.world.children.map((o) => o.name), ['once stuff 9 9 9', 'calm once stuff 9 9 9']);
  const two = make(); calmly(two.world, ['once stuff 9 9 9'], true, new Set(), true); const [, a, b] = two.world.children as Mesh[]; assert.equal(b?.name, 'plainer once stuff 9 9 9'); assert.ok(b!.geometry.index!.count < a!.geometry.index!.count * .85); assert.deepEqual(b!.position.toArray(), a!.position.toArray());
});

test('of two things in one place both far shapes begin with the earlier one, or the cook refuses them', () => {
  const look = new MeshBasicMaterial(), world = new Group(), put = (name: string, w: number, at: number): void => { const m = new Mesh(box(w, 10, 10, [at, 0, 0], 3), look); m.name = name; world.add(m); };
  put('once stuff/1 0 0 0', 8, 30); put('once stuff/2 0 0 0', 14, 30); put('once stuff/3 0 0 0', 14, 60); calmly(world, ['once stuff/2 0 0 0', 'once stuff/3 0 0 0']);
  const from = (name: string): number => marksOf(world.children.find((o) => o.name === name)!)!.leaving!.starts!, small = blockGoes(Math.hypot(8, 10, 10) / 2, LEAVES.block).thin; assert.equal(from('calm once stuff/2 0 0 0'), small); assert.ok(from('calm once stuff/3 0 0 0') > small);
});
