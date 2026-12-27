import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, Mesh, Vector3 } from 'three';
import { defineZone } from '@engine2/sdk';
import { checkPack } from '@engine2/sdk/read';
import { reopen, runZone } from '@engine2/sdk/run';
import { ashore, BANK, bendCliff, bendRound, bendStrip, cornerOf, edgeAt, FLAT, GAP, needsCliff, readEdge, SIDE, vergeAt, VOID, type Beside, type Edge } from '../bend.ts';
import { cliff, fit, round, strip } from '../parts/pieces.ts';
import { FOOT, HIGH, Kerb, type Spot } from '../parts/shape.ts';

const wavy: Edge = readEdge((x, z) => 6 * Math.sin(x * 0.03 + z * 0.02) + 2, 'east'), high: Edge = readEdge(() => 60, 'west'), none: Edge = readEdge(() => null, 'west');
/** Every ground point of a piece after bending, by what it belongs to. */
async function points(make: (part: Group) => void, bend: (x: number, y: number, z: number) => number): Promise<{ name: string; p: Vector3 }[]> {
  const part = new Group(), out: { name: string; p: Vector3 }[] = [];
  const open = reopen(await runZone(defineZone({ slug: 'test', seed: 1 }, (zone) => { make(part); fit(part, bend); zone.scene.add(part); })));
  assert.deepEqual(checkPack(open), []);
  part.traverse((o) => { const m = o as InstancedMesh; if (!m.isMesh || (m.isInstancedMesh && m.count > 1)) return; const a = (m as Mesh).geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) out.push({ name: m.name, p: new Vector3().fromBufferAttribute(a, i) }); });
  return out;
}
const corners = (a: Edge): [number, number] => [cornerOf(a, -1, wavy, 1), cornerOf(a, 1, wavy, -1)];

test('an edge is read past posts, and has no height where there is no land', () => {
  assert.equal(readEdge((x) => (Math.abs(x - 100) < 0.5 ? 9 : 2), 'north')[140], 2);
  assert.equal(none[50], null); assert.equal(high.length, 201);
});
test('a verge meets the land at the gate too, climbs at most what a bank can, and ends at the shared corner', () => {
  for (const e of [wavy, high, none]) { const c = corners(e); for (const s of [0, 5]) assert.equal(vergeAt(e, c, s), Math.min(BANK, Math.max(-BANK, edgeAt(e, s)))); assert.ok(Math.abs(vergeAt(e, c, -SIDE) - c[0]) < 1e-9); assert.ok(Math.abs(vergeAt(e, c, SIDE) - c[1]) < 1e-9); for (let s = -SIDE; s <= SIDE; s++) assert.ok(Math.abs(vergeAt(e, c, s)) <= BANK); }
});
test('a zone that ends in water gets a beach: its verge stops just under the water, and the rest is a cliff', () => {
  const beach = ashore(none, -1.6); assert.ok(beach.every((y) => y === -1.6)); assert.equal(vergeAt(beach, [-1.6, -1.6], 100), -1.6);
  assert.ok(needsCliff(none, [-1.6, -1.6], beach)); assert.deepEqual(ashore(wavy, undefined), wavy);
});
test('a strip meets the land where it can, stays level by the road, and needs a cliff only where the land is too high or missing', async () => {
  const low: Beside = { edge: wavy, corners: corners(wavy) }, up: Beside = { edge: high, corners: corners(high) };
  const all = await points((part) => strip(part), bendStrip(low, up));
  for (const { name, p } of all) { if (Math.abs(p.x) <= FLAT) assert.ok(Math.abs(p.y - (name !== 'kerb' ? 0 : p.y > 0.1 ? HIGH : -FOOT)) < 0.01, name); if (Math.abs(Math.abs(p.x) - GAP) < 1e-4) { const b = p.x < 0 ? low : up; assert.ok(Math.abs(p.y - vergeAt(b.edge, b.corners, p.z)) < 1e-4, `${name} at ${p.z}`); } }
  assert.ok(needsCliff(up.edge, up.corners)); assert.ok(needsCliff(none, corners(none)));
  const gentle: Edge = readEdge(() => 0, 'east'); assert.equal(needsCliff(gentle, [0, 0]), false);
});
test('a strip and a roundabout share their seam point for point', async () => {
  const low: Beside = { edge: wavy, corners: corners(wavy) }, up: Beside = { edge: high, corners: corners(high) };
  const seam = (l: { p: Vector3 }[], z: number): string[] => [...new Set(l.filter(({ p }) => Math.abs(p.z - z) < 1e-4).map(({ p }) => `${Math.round(p.x * 1000) + 0} ${Math.round(p.y * 1000) + 0}`))].sort();
  const a = seam(await points((part) => strip(part), bendStrip(low, up)), SIDE), b = seam(await points((part) => round(part), bendRound((x) => (x < 0 ? low : up).corners[1])), -GAP);
  assert.ok(a.length > 24); assert.deepEqual(a, b);
});
test('road and verge are one surface, and so is every kerb: every inner edge has a triangle on both sides', async () => {
  for (const make of [strip, round]) {
    const part = new Group(); make(part); const edges = new Map<string, number[][]>(), key = (v: Vector3): string => [v.x, v.y, v.z].map((n) => Math.round(n * 1000) + 0).join();
    part.traverse((o) => {
      const m = o as InstancedMesh; if (!m.isMesh || (m.isInstancedMesh && m.count > 1)) return;
      const p = m.geometry.getAttribute('position'), idx = m.geometry.getIndex()!;
      for (let t = 0; t < idx.count; t += 3) {
        const v = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, idx.getX(t + k))), up = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).y;
        assert.ok(m.name === 'kerb' ? up < 1e-9 || v[0].y > 0.1 : up > -1e-9, `${m.name} faces down`);
        for (let k = 0; k < 3; k++) { const [a, b] = [v[k], v[(k + 1) % 3]], [i, j] = [key(a), key(b)]; if (i === j) continue; const e = i < j ? `${i} ${j}` : `${j} ${i}`; edges.set(e, [...(edges.get(e) ?? []), [i < j ? 1 : -1, (a.x + b.x) / 2, (a.z + b.z) / 2]]); }
      }
    });
    const end = make === strip ? [GAP, SIDE] : [GAP, GAP];
    for (const [e, uses] of edges) { const [, x, z] = uses[0]; if (Math.abs(x) > end[0] - 1e-3 || Math.abs(z) > end[1] - 1e-3) continue; assert.equal(uses.length % 2, 0, `${make.name}: ${e}`); assert.equal(uses.reduce((s, u) => s + u[0], 0), 0, `${make.name}: ${e} turns over`); }
  }
});
test('a kerb shows its outside: every face points away from the block, whichever side the land is on', () => {
  for (const land of [0.3, -0.3]) for (const back of [false, true]) {
    const road: Spot[] = [[0, 0], [0, 5], [0, 10]], other: Spot[] = road.map(([, z]) => [land, z]); if (back) { road.reverse(); other.reverse(); }
    const kerb = new Kerb(); kerb.block(road, other); const g = kerb.geometry(), p = g.getAttribute('position'), n = g.getAttribute('normal'), idx = g.getIndex()!, middle = new Vector3(land / 2, 0.083, 5); let faces = 0;
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, idx.getX(t + k))), turn = b.clone().sub(a).cross(c.clone().sub(a)), out = a.clone().add(b).add(c).divideScalar(3).sub(middle);
      assert.ok(turn.dot(out) > 0, `${land} ${back}: a face points inwards`); assert.ok(new Vector3().fromBufferAttribute(n, idx.getX(t)).dot(out) > 0); if (turn.y > 1e-6) { faces++; assert.ok(a.y > 0.1); }
    }
    assert.equal(faces, 4);
  }
});
test('a cliff stands on the verge and ends at the land, up or down', async () => {
  for (const e of [high, none]) { const b: Beside = { edge: e, corners: corners(e) }, all = await points((part) => cliff(part), bendCliff(b)); const at = all.filter(({ p }) => Math.abs(p.z) < 1).map(({ p }) => p.y); assert.ok(Math.abs(Math.min(...at) - (e === high ? BANK : VOID)) < 1e-3); assert.ok(Math.abs(Math.max(...at) - (e === high ? 60 : -BANK)) < 1e-3); }
});
