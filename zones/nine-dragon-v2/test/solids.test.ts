// What people bump into stands as the room has it: turned, whichever way the room says so, and never the coarse boxes of its light.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type Mesh } from 'three';
import { dress } from '../src/dressed.ts';
import { besides } from '../src/plain.ts';
import { plainCity, room } from '../src/room.ts';
import { buried } from '../src/buried.ts';
import { boxed, solids, type Box } from '../src/solids.ts';

const size = (o: object): number[] => { const g = boxed([{ x: 0, y: 0, z: 0, hx: 6, hy: 1, hz: .5, ...o }]); g.computeBoundingBox(); const b = g.boundingBox!; return [b.max.x, b.max.z].map((v) => +v.toFixed(3)); };
test('a box is turned by its yaw as by its rot', () => {
  const a = Math.PI / 2; assert.deepEqual(size({}), [6, .5]); assert.deepEqual(size({ yaw: a }), [.5, 6]); assert.deepEqual(size({ rot: { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) } }), [.5, 6]);
});
test('a floor given by its outline is whole, in whichever order its corners come', () => {
  const round = [[-6, 5], [2, 4], [6, -3], [-3, -5]].flatMap(([x, z]) => [x!, -.1, z!, x!, .1, z!]), area = (hull: number[]): number => { const g = boxed([{ x: 0, y: 0, z: 0, hx: 6, hy: .1, hz: 5, hull }]), a = g.getAttribute('position').array, ix = g.index!.array; let up = 0; for (let i = 0; i < ix.length; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => ix[i + k]! * 3) as [number, number, number], n = (a[B + 2]! - a[A + 2]!) * (a[C]! - a[A]!) - (a[B]! - a[A]!) * (a[C + 2]! - a[A + 2]!); if ([A, B, C].every((o) => a[o + 1]! > 0) && n > 0) up += n / 2; } return +up.toFixed(3); };
  const shuffled = [3, 0, 6, 1, 7, 4, 2, 5].flatMap((i) => round.slice(i * 3, i * 3 + 3)); assert.equal(area(round), 74); assert.equal(area(shuffled), 74);
});
test('people walk on the ground of The Well, not on the boxes of its light', () => {
  const [, open] = Object.entries(room.districts as Record<string, (o: object) => any>).find(([k]) => k.includes('/the-well/'))!, d = open({ phone: false }), is = dress((id) => id === 'the-well').solids;
  assert.ok(d.solids.length > 0); assert.equal(is.length, d.ground.solids.length);
});
test('rails and posts of the plain city are solid, whichever way they are drawn; its washing and the steps of its flights are not', async () => {
  const city = await plainCity(), held = new Set(besides(city)), of = (kind: string) => city.solids.filter((b) => b.nth !== undefined && !b.hull && city.kind(b) === kind), share = (kind: string): number => of(kind).filter((b) => held.has(b)).length / of(kind).length;
  assert.ok(of('rail').length > 9000 && of('rail post').length > 5000); assert.ok(share('rail') > .95, `rails ${share('rail')}`); assert.ok(share('rail post') > .95, `posts ${share('rail post')}`);
  assert.equal(of('washing').filter((b) => held.has(b)).length, 0); assert.equal(share('bicycle'), 0); assert.ok(share('stair side') === 1 && share('tin roof') === 1 && besides(city, true).length > held.size * 1.5); assert.ok(share('step') < .2, `steps ${share('step')}`);
});
test('a side inside another box goes, and what anybody can touch stays', () => {
  const b = (o: object): Box => ({ x: 0, y: 0, z: 0, hx: 1, hy: 1, hz: 1, ...o }), floor = b({ hx: 5, hz: 5, hy: .1 }), post = b({ y: .6, hx: .05, hz: .05, hy: .5 });
  assert.deepEqual([...buried([floor, post])], [[post, 4]]);                                              // the post's foot
  const twin = b({}), other = b({}); assert.deepEqual([...buried([twin, other])], [[other, 63]]);         // one of two alike stays whole
  assert.deepEqual([...buried([b({}), b({ x: 1.5 })]).values()], [2, 1]);                                  // half in: only the two ends inside go
  assert.deepEqual([...buried([b({}), b({ y: 2 })]).values()], [8, 4]);                                    // one on the other, as wide
  const lean = b({ hx: .1, hy: .1, hz: .1, yaw: .7 }); assert.deepEqual([...buried([lean, b({})])], [[lean, 63]]);
  assert.equal(buried([b({ hollow: true, hx: 3, hy: 3, hz: 3 }), b({})]).size, 0); assert.equal(buried([b({ x: 249.5, hx: 3, hy: 3, hz: 3 }), b({ x: 248 })]).size, 0);
  assert.equal(boxed([floor, post], buried([floor, post])).index!.count, 72 - 6);
});
test('no point on the skin of a heap of boxes loses its face', () => {
  let s = 7; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647, all: Box[] = Array.from({ length: 160 }, () => ({ x: Math.round(r() * 8) / 2, y: Math.round(r() * 8) / 2, z: Math.round(r() * 8) / 2, hx: .25 * (1 + Math.floor(r() * 4)), hy: .25 * (1 + Math.floor(r() * 4)), hz: .25 * (1 + Math.floor(r() * 4)) })), gone = buried(all); assert.ok(gone.size > 20);
  const at = (b: Box, k: number): number => [b.x, b.y, b.z][k]!, half = (b: Box, k: number): number => [b.hx, b.hy, b.hz][k]!, has = (p: number[]): boolean => all.some((b) => p.every((v, k) => Math.abs(v - at(b, k)) < half(b, k))); let bare = 0;
  for (const b of all) for (let f = 0; f < 6; f++) for (let n = 0; n < 12; n++) {
    const k = f >> 1, sign = f & 1 ? 1 : -1, p = [0, 1, 2].map((e) => (e === k ? at(b, k) + sign * half(b, k) : at(b, e) + (r() * 2 - 1) * half(b, e) * .99)), out = p.map((v, e) => (e === k ? v + sign * .003 : v)); if (has(out)) continue; bare++;   // (open air before it)
    assert.ok(all.some((o) => Math.abs(at(o, k) + sign * half(o, k) - p[k]!) < 1e-9 && p.every((v, e) => e === k || Math.abs(v - at(o, e)) <= half(o, e)) && !((gone.get(o) ?? 0) >> f & 1)));
  }
  assert.ok(bare > 500);
});
test('rails have shapes of their own, and without them no other box misses a side', () => {
  const floor: Box = { x: 3, y: 250, z: 3, hx: 2, hy: .1, hz: 2 }, block: Box = { x: 3, y: 250, z: 3, hx: 3, hy: 1, hz: 3 }, post: Box = { x: 3, y: 250.6, z: 3, hx: .05, hy: .5, hz: .05 }, sides = (list: Box[], rails: Box[]): Record<string, number> => { const w = new Group(); solids([], list, [], w, rails); return Object.fromEntries(w.children.map((o) => [o.name, (o as Mesh).geometry.index!.count / 6])); };
  assert.deepEqual(sides([floor], [post]), { 'solid 0 0 0': 6, 'solid rails 0 0 0': 5 }); assert.deepEqual(sides([floor], [block]), { 'solid 0 0 0': 6, 'solid rails 0 0 0': 6 });
});
