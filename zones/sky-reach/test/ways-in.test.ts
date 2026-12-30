import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh } from 'three';
import { rimOf, TONGUE } from '../../../tools/world/src/tongue.ts';
import { SIDE } from '../../roads/bend.ts';
import { buildRoom } from '../src/build-room.ts';
import { groundOf, lipOf, PATH, southLip, type Isle } from '../src/lip.ts';
import { ROAD } from '../shaders/common.ts';

const room = buildRoom(0), isles = room.world.islands as unknown as Isle[], lawn = isles.map((i) => i.geometry.getAttribute('position').count).reduce((a, b) => a + b);
const stands = southLip(room.scene, isles) as Mesh, lip = { colliderVerts: stands.geometry.getAttribute('position').array as Float32Array, colliderIndices: Uint32Array.from(stands.geometry.index!.array) } as Isle, WITHOUT = process.env.NO_LIP === '1';
const highest = (parts: Isle[], x: number, z: number): number | null => parts.reduce<number | null>((y, p) => { const h = groundOf(p, x, z); return h === null ? y : y === null ? h - ROAD : Math.max(y, h - ROAD); }, null);

test('at every gate the island reaches over the border, so the ring\'s path runs into it and nobody has to jump', () => {
  assert.deepEqual([PATH.s, PATH.half], [TONGUE.s, TONGUE.half]); assert.ok(lawn > 0);
  for (const [name, at] of [['west', (u: number, s: number) => [-u, s]], ['east', (u: number, s: number) => [u, s]], ['north', (u: number, s: number) => [s, -u]], ['south', (u: number, s: number) => [s, u]]] as const) {
    const isle = isles.find((i) => i.def.id === `${name}gate`)!; assert.ok(isle, name); const land = name === 'south' && !WITHOUT ? [isle, lip] : [isle];
    // The ring's own measure of where the land ends. `jump` is what its log calls "one jumps".
    const rim = rimOf((u, s) => { const [x, z] = at(u, s) as [number, number]; return highest(land, x, z); }); assert.equal(rim.jump, false, `${name}: the land ends at ${rim.u.toFixed(2)} m, the border is at ${SIDE}`);
    let y = rim.y; for (let u = rim.u; u > SIDE - 9; u -= .05) { const [x, z] = at(u, PATH.s) as [number, number], h = highest(land, x, z); assert.ok(h !== null, `${name}: no ground at ${u.toFixed(2)} m`); assert.ok(Math.abs(h - y) < .12, `${name}: a step of ${(h - y).toFixed(2)} m at ${u.toFixed(2)} m`); y = h; }
  }
});
test('the lip of Southgate looks up where one walks, down and to the sides elsewhere, and wears what its island wears', () => {
  const isle = isles.find((i) => i.def.id === 'southgate')!, g = lipOf(isle), p = g.getAttribute('position').array, t = g.index!.array; let up = 0;
  assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(isle.geometry.attributes).sort());
  for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3], ny = (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!); if (i < 7 * 4 * 6) { assert.ok(ny > 0, `triangle ${i / 3} of the lawn looks down`); up += ny / 2; } }
  assert.ok(up > 6 && up < 9, `${up} m2 to walk on`);
  // Closed all round, but for its beginning, which lies under the lawn.
  let sum = 0; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3], o = [-5, 249, 249]; const q = [a, b, c].map((k) => [0, 1, 2].map((d) => p[k + d]! - o[d]!)) as number[][]; sum += q[0]![0]! * (q[1]![1]! * q[2]![2]! - q[1]![2]! * q[2]![1]!) - q[0]![1]! * (q[1]![0]! * q[2]![2]! - q[1]![2]! * q[2]![0]!) + q[0]![2]! * (q[1]![0]! * q[2]![1]! - q[1]![1]! * q[2]![0]!); }
  assert.ok(sum / 6 > 6, `${sum / 6} m3: its sides look inwards`);
});
test('the ways from the lawns onto the three piers of the ferry have ground all along', () => {
  const walks = { Kitewick: [[-71, 2.8, 20], [-38.3, 2.9, 20.3]], Eastgate: [[238, 1.02, 0], [191, .2, .2]], Anchorhold: [[-20, -.4, 37], [-32.9, -.5, 37]] };
  const parts = room.solids.solids.filter((s: any) => !s.gone && !s.mover).map((s: any) => ({ colliderVerts: s.verts, colliderIndices: s.index }) as Isle);
  for (const [name, q] of Object.entries(walks)) { let gap = 0;
    for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1]!, q[i]!], n = Math.ceil(Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!) / .1); for (let k = 0; k < n; k++) { const [x, y, z] = [0, 1, 2].map((d) => a[d]! + (b[d]! - a[d]!) * k / n) as [number, number, number], near = parts.some((s) => { const h = groundOf(s, x, z); return h !== null && Math.abs(h - ROAD - y) < 1.5; }); gap = near ? 0 : gap + .1; assert.ok(gap < .45, `${name}: ${gap.toFixed(1)} m without ground at ${x.toFixed(1)}, ${z.toFixed(1)}`); } } }
});
