// What people bump into stands as the room has it: turned, whichever way the room says so, and never the coarse boxes of its light.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dress } from '../src/dressed.ts';
import { besides } from '../src/plain.ts';
import { plainCity, room } from '../src/room.ts';
import { boxed } from '../src/solids.ts';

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
  assert.equal(of('washing').filter((b) => held.has(b)).length, 0); assert.ok(share('step') < .2, `steps ${share('step')}`);
});
