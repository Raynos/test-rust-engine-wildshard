import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, MeshBasicMaterial, type Mesh } from 'three';
import { plainCity } from '../src/room.ts';
const { marksOf } = await import(new URL('author.ts', import.meta.resolve('@engine2/sdk')).href) as typeof import('../../../packages/sdk/src/author.ts');
import { PANES, TOWER, litAt, panes, pcg } from '../src/panes.ts';

test('the round tower keeps some hundred lit windows from afar, before its wall and in the cells that are lit', async () => {
  const world = new Group(), told = panes(await plainCity(), world, new MeshBasicMaterial()), [inner, lit] = world.children as [Mesh, Mesh];
  console.log(told); assert.ok(told.windows > 250 && told.triangles <= 2000, JSON.stringify(told)); assert.ok(inner!.position.equals(lit!.position)); for (const m of [inner, lit]) assert.equal(marksOf(m!).solid, false, `people walk into ${m!.name}`);
  const at = lit!.geometry.getAttribute('position'), n = lit!.geometry.getAttribute('normal'), idx = lit!.geometry.index!; const sides = new Set<number>();
  for (let i = 0; i < at.count; i++) { const r = at.getX(i) * n.getX(i) + at.getZ(i) * n.getZ(i); assert.ok(Math.abs(r - TOWER.wall - PANES.out) < 1, `${r} m from the middle`); }
  for (let i = 0; i < idx.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => idx.getX(i + k)) as [number, number, number], u = [at.getX(b) - at.getX(a), at.getY(b) - at.getY(a), at.getZ(b) - at.getZ(a)] as const, v = [at.getX(c) - at.getX(a), at.getY(c) - at.getY(a), at.getZ(c) - at.getZ(a)] as const;
    assert.ok((u[1] * v[2] - u[2] * v[1]) * n.getX(a) + (u[0] * v[1] - u[1] * v[0]) * n.getZ(a) > 0, 'a window looks into the tower'); sides.add(Math.round(Math.atan2(n.getZ(a), n.getX(a)) / Math.PI * 2 + 4) % 4);
  }
  assert.equal(sides.size, 4, 'a side of the tower has none');
  assert.ok(PANES.from < 187, 'the cook takes what stands once into the land\'s shape from 187 m on, and refuses what starts later');
});
test('the dice are those of the shader', () => { assert.ok([0, 1, 7, 58000, -12].every((v) => { const p = pcg(v); return p >= 0 && p <= 1; })); let lit = 0; for (let i = 0; i < 4000; i++) if (litAt(i % 40, Math.floor(i / 40), false, [i % 40 * 2.9, 95], [0, -1])) lit++; assert.ok(lit > 700 && lit < 1700, `${lit} of 4000`); });
