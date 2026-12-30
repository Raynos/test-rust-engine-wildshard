// The large pieces of a bundle don't leave with its stools. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three';
import { far } from '@engine2/sdk';
import { convert, LEAVES } from '../src/convert.ts';
import { dress } from '../src/dressed.ts';
import { COPIES_OF, copyStays, LARGE, LARGE_OF, largeGoes, noticed } from '../src/large.ts';
import { leafPicture } from '../src/leaf-picture.ts';
import { bySide } from '../src/little.ts';

const { marksOf } = await import(new URL('author.ts', import.meta.resolve('@engine2/sdk')).href) as typeof import('../../../packages/sdk/src/author.ts');
const widths = (g: BufferGeometry): number[] => { const all: number[] = []; bySide(g, (w) => { all.push(w); return true; }); return all; };

test('a large piece of a bundle on the list leaves no hole: it stays until it is too small to miss', { timeout: 600000 }, async () => {
  const m = new MeshBasicMaterial(), world = new Group(), materials = { stuff: m, paved: m, glow: m, leaf: m, cloth: m, awning: m, goods: m, rock: m } as unknown as Parameters<typeof convert>[2];
  const dressed = dress((id) => TWO.includes(id)); convert({ ...dressed, pieces: dressed.pieces.filter((p) => !p.city) }, world, materials, await leafPicture());
  const bundles = world.children.filter((o): o is Mesh => o instanceof Mesh && LARGE_OF.has(o.name.replace('once large ', 'once '))); let seen = 0, stay = 0;
  assert.ok(bundles.length >= 4, `only ${bundles.length} bundles of the list are in these two districts: take others`);
  for (const o of bundles) {
    const { gone } = marksOf(o)!.leaving!; o.geometry.computeBoundingBox(); const reach = o.geometry.boundingBox!.getSize(o.position.clone()).length() / 2;
    for (const w of widths(o.geometry)) { seen++; if (noticed(w) <= LEAVES.block[1]) continue; stay++; assert.ok(gone! >= Math.min(LARGE.last, noticed(w)), `${o.name}: a piece ${w.toFixed(1)} m wide goes at ${gone} m, ${Math.round(w * LARGE.rows / gone!)} dots large (its block reaches ${reach.toFixed(0)} m)`); }
  }
  assert.ok(seen > stay && stay > 20, `${stay} of ${seen} pieces are large`);
});
/** Most of the list's worst bundles stand in these */
const TWO = ['night-market', 'red-door'];

test('the end goes by the widest piece, and no further than across the city', () => {
  assert.deepEqual(largeGoes(2, 10), { thin: 280, gone: 351 }); assert.equal(largeGoes(40, 30).gone, LARGE.last + 30);
});

test('copies on the list stay until the largest of them is too small to miss, and the others leave as before', () => {
  const make = (name: string, wide: number, scale = 1): InstancedMesh => { const o = new InstancedMesh(new BoxGeometry(wide * 2, wide, .1), new MeshBasicMaterial(), 2); o.name = name; o.setMatrixAt(0, new Matrix4()); o.setMatrixAt(1, new Matrix4().makeScale(scale, scale, scale)); far(o, 'none', { thin: 137, gone: 176, rounder: 4 }); copyStays(o); return o; };
  const [one] = [...COPIES_OF] as [string], end = (o: InstancedMesh): object => marksOf(o).leaving!;
  assert.deepEqual(end(make(one, 1.5, 1.2)), { thin: 245, gone: 307, rounder: 4 }); assert.deepEqual(end(make(one, .5)), { thin: 137, gone: 176, rounder: 4 }); assert.deepEqual(end(make('thing 47 stuff', 3.4)), { thin: 137, gone: 176, rounder: 4 }); assert.equal((end(make(one, 30)) as { gone: number }).gone, LARGE.last);
});
