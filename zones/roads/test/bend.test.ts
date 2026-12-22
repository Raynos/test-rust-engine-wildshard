import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, Mesh, Vector3 } from 'three';
import { defineZone } from '@engine2/sdk';
import { checkPack } from '@engine2/sdk/read';
import { reopen, runZone } from '@engine2/sdk/run';
import { BANK, bendCliff, bendRound, bendStrip, cornerOf, FLAT, GAP, needsCliff, readEdge, SIDE, vergeAt, VOID, type Beside, type Edge } from '../bend.ts';
import { cliff, fit, round, strip } from '../parts/pieces.ts';

const wavy: Edge = readEdge((x, z) => 6 * Math.sin(x * 0.03 + z * 0.02) + 2, 'east'), high: Edge = readEdge(() => 60, 'west'), none: Edge = readEdge(() => null, 'west');
/** Every ground point of a piece after bending, by what it belongs to. */
async function points(make: (part: Group) => void, bend: (x: number, y: number, z: number) => number): Promise<{ name: string; p: Vector3 }[]> {
  const part = new Group(), out: { name: string; p: Vector3 }[] = [];
  const open = reopen(await runZone(defineZone({ slug: 'test', seed: 1 }, (zone) => { strips = zone; make(part); fit(part, bend); zone.scene.add(part); })));
  assert.deepEqual(checkPack(open), []);
  part.traverse((o) => { const m = o as InstancedMesh; if (!m.isMesh || (m.isInstancedMesh && m.count > 1)) return; const a = (m as Mesh).geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) out.push({ name: m.name, p: new Vector3().fromBufferAttribute(a, i) }); });
  return out;
}
let strips: Parameters<typeof strip>[0];
const corners = (a: Edge): [number, number] => [cornerOf(a, -1, wavy, 1), cornerOf(a, 1, wavy, -1)];

test('an edge is read past posts, and has no height where there is no land', () => {
  assert.equal(readEdge((x) => (Math.abs(x - 100) < 0.5 ? 9 : 2), 'north')[140], 2);
  assert.equal(none[50], null); assert.equal(high.length, 201);
});
test('a verge is level at the gate, climbs at most what a bank can, and ends at the shared corner', () => {
  for (const e of [wavy, high, none]) { const c = corners(e); assert.ok(vergeAt(e, c, 0) === 0); assert.ok(vergeAt(e, c, 5) === 0); assert.ok(Math.abs(vergeAt(e, c, -SIDE) - c[0]) < 1e-9); assert.ok(Math.abs(vergeAt(e, c, SIDE) - c[1]) < 1e-9); for (let s = -SIDE; s <= SIDE; s++) assert.ok(Math.abs(vergeAt(e, c, s)) <= BANK); }
});
test('a strip meets the land where it can, stays level by the road, and needs a cliff only where the land is too high or missing', async () => {
  const low: Beside = { edge: wavy, corners: corners(wavy) }, up: Beside = { edge: high, corners: corners(high) };
  const all = await points((part) => strip(strips, part), bendStrip(low, up));
  for (const { name, p } of all) { if (Math.abs(p.x) <= FLAT) assert.ok(Math.abs(p.y) < 0.01, name); if (Math.abs(Math.abs(p.x) - GAP) < 1e-4) { const b = p.x < 0 ? low : up; assert.ok(Math.abs(p.y - vergeAt(b.edge, b.corners, p.z)) < 1e-4, `${name} at ${p.z}`); } }
  assert.ok(needsCliff(up.edge, up.corners)); assert.ok(needsCliff(none, corners(none)));
  const gentle: Edge = readEdge(() => 0, 'east'); assert.equal(needsCliff(gentle, [0, 0]), false);
});
test('a strip and a roundabout share their seam point for point', async () => {
  const low: Beside = { edge: wavy, corners: corners(wavy) }, up: Beside = { edge: high, corners: corners(high) };
  const seam = (l: { p: Vector3 }[], z: number): Map<string, number> => new Map(l.filter(({ p }) => Math.abs(p.z - z) < 1e-4).map(({ p }) => [String(Math.round(p.x * 1000) + 0), p.y]));
  const a = seam(await points((part) => strip(strips, part), bendStrip(low, up)), SIDE), b = seam(await points((part) => round(strips, part), bendRound((x) => (x < 0 ? low : up).corners[1])), -GAP);
  assert.ok(a.size > 20); assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort());
  for (const [k, y] of a) assert.ok(Math.abs(y - b.get(k)!) < 1e-4, `gap at ${k}: ${y} and ${b.get(k)}`);
});
test('a cliff stands on the verge and ends at the land, up or down', async () => {
  for (const e of [high, none]) { const b: Beside = { edge: e, corners: corners(e) }, all = await points((part) => cliff(part), bendCliff(b)); const at = all.filter(({ p }) => Math.abs(p.z) < 1).map(({ p }) => p.y); assert.ok(Math.abs(Math.min(...at) - Math.min(0, e === high ? 60 : VOID)) < 1e-3); assert.ok(Math.abs(Math.max(...at) - Math.max(0, e === high ? 60 : VOID)) < 1e-3); }
});
