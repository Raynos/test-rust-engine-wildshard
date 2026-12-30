// What wears words is a shape of its own that goes somewhere. What stays for good is part of the city's own shape, whose coarser steps have no pictures. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, MeshBasicMaterial, type Mesh } from 'three';
import prints from '../assets/prints.json' with { type: 'json' };
import type { Dressed } from '../src/dressed.ts';
import { flat, TALL } from '../src/flat.ts';
const { marksOf } = await import(new URL('author.ts', import.meta.resolve('@engine2/sdk')).href) as typeof import('../../../packages/sdk/src/author.ts');

const any = new MeshBasicMaterial(), looks = { pane: any, room: any, board: any, print: any, market: any, more: any };
const bare = { panes: [], boards: [], prints: [], bills: [] } as unknown as Dressed;
const lay = (wanted: boolean): Mesh[] => { const into = new Group(); flat(bare, [], into, looks, () => wanted); return into.children as Mesh[]; };

test('every sign from the sheets is a shape of its own and leaves', () => {
  const all = lay(true); assert.ok(all.length > 10, `${all.length} shapes`);
  assert.deepEqual(all.filter((m) => marksOf(m).far !== 'none' || !marksOf(m).leaving?.gone).map((m) => m.name), []);
});

test("the theatre's name is there from all over the city, with an eighth of the detail too", () => {
  const tall = lay(false), leaving = marksOf(tall[0]!).leaving; assert.equal(tall.length, prints.filter((q) => q.district === 'skyline').length); assert.equal(tall.length, 1);
  assert.deepEqual([leaving?.gone, leaving?.loads], [TALL.gone, TALL.loads]);
  // (from corner to corner of the city's 500 m, at its height)
  const across = Math.hypot(500, 500); assert.ok(leaving!.thin! > across, `it begins to go ${leaving!.thin} m off`); assert.ok(TALL.loads / 8 > 500, `with an eighth of the detail it is there up to ${TALL.loads / 8} m`);
});
