// What closes the cell from within looks inwards everywhere, and the gates stay open.
import assert from 'node:assert/strict';
import test from 'node:test';
import { GATES, inside } from '../src/edges.ts';
import { Group, MeshStandardMaterial, type Mesh } from 'three';
import { deep } from '../src/plain.ts';
import { MIDDLE } from '../shaders/common.ts';
test('the walls of the deep look inwards, by their corners and by their normals', () => {
  const g = new Group(), m = new MeshStandardMaterial(); deep(g, new Proxy({}, { get: () => m }) as never);
  const { position: p, normal: n } = (g.children[0] as Mesh).geometry.attributes as never as Record<string, { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }>; let walls = 0;
  const ix = (g.children[0] as Mesh).geometry.index, at = (i: number): number => (ix ? ix.getX(i) : i), v = (i: number): number[] => [p!.getX(at(i)), p!.getY(at(i)), p!.getZ(at(i))];
  for (let i = 0; i < (ix ? ix.count : p!.count); i += 3) {
    const [a, b, c] = [v(i), v(i + 1), v(i + 2)] as [number[], number[], number[]], u = b.map((x, k) => x - a[k]!), t = c.map((x, k) => x - a[k]!), w = [u[1]! * t[2]! - u[2]! * t[1]!, u[2]! * t[0]! - u[0]! * t[2]!, u[0]! * t[1]! - u[1]! * t[0]!];
    const j = at(i), N = [n!.getX(j), n!.getY(j), n!.getZ(j)]; assert.ok(w[0]! * N[0]! + w[1]! * N[1]! + w[2]! * N[2]! > 0, `corners and normal differ at ${a}`);
    if (Math.abs(N[1]!) > .5) continue; walls++; assert.ok(N[0]! * a[0]! + N[2]! * a[2]! < -200, `a wall looks out at ${a}`);
  }
  assert.ok(walls > 300); void MIDDLE;
});
test('no piece stands in a gate', () => {
  for (const g of GATES) for (const [s, a, b, low, , high] of inside(-.6)) if (s === g.side && Math.min(a, b) < 3 && Math.max(a, b) > -3) assert.ok(low >= 28 || high < 0);
});
