// Rectangles on walls, on whole steps: they reach the pack as their author said them, also around their own middle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { far, PANEL_STEPS, panelPoint, panels, panelWall, type Panel, type PanelWall } from '../src/index.ts';
import { WALL_STEPS, WALL_TURN } from '../src/panels.ts';
import { build } from './helpers.ts';

const WALLS = [panelWall(40, 10, -7, .3), panelWall(52.5, 11, -3, -2)];
/** A pane of `wide` by `high` steps, `out` steps before its wall. */
const pane = (wall: number, x: number, y: number, wide: number, high: number, out: number): Panel => ({ wall, corners: [x, y, out, x + wide, y, out, x + wide, y + high, out, x, y + high, out] });
const LIST = [pane(0, 0, 0, 256, 300, 3), pane(0, 400, -50, 90, 41, 20), pane(1, -700, 5, 128, 512, 0)];
function geometry(list: readonly Panel[] = LIST): THREE.BufferGeometry {
  const at = list.flatMap((q) => [0, 1, 2, 3].flatMap((c) => panelPoint(WALLS[q.wall]!, q.corners[c * 3]!, q.corners[c * 3 + 1]!, q.corners[c * 3 + 2]!))), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(list.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex(list.flatMap((_, n) => [0, 1, 2, 0, 2, 3].map((k) => n * 4 + k))); g.computeVertexNormals(); g.name = 'panes'; return g;
}

test('rectangles on walls keep their whole steps, and stand where their points do', async () => {
  for (const own of [false, true]) {
    const open = await build((zone) => {
      const m = new THREE.Mesh(panels(geometry(), { walls: WALLS, list: LIST, laws: [40, 40, 100] }), new THREE.MeshStandardMaterial()); m.name = 'panes';
      far(m, 'none', { thin: 48, gone: 60, ...(own ? { from: 'own middle' as const } : {}) }); zone.add(m);
    });
    const it = open.pack.instances[0]!, mesh = open.pack.meshes[it.mesh]!, said = mesh.panels!, walls = open.f32(said.walls, 5), rows = open.f32(said.rows, 13), pos = open.f32(mesh.pos, 3), xf = open.f32(it.xf, 12);
    assert.deepEqual(said.laws, [40, 40, 100]); assert.equal(rows.length, LIST.length * 13);
    assert.equal(Math.hypot(xf[3]!, xf[7]!, xf[11]!) > 1, own, 'its own middle is where it stands');
    LIST.forEach((q, n) => {
      const row = [...rows.subarray(n * 13, n * 13 + 13)]; assert.deepEqual(row, [q.wall, ...q.corners]);
      const w = [...walls.subarray(row[0]! * 5, row[0]! * 5 + 5)] as [number, number, number, number, number], wall: PanelWall = { at: [w[0], w[1], w[2]], turn: [w[3], w[4]] };
      for (let c = 0; c < 4; c++) panelPoint(wall, row[1 + c * 3]!, row[2 + c * 3]!, row[3 + c * 3]!).forEach((v, k) => {
        assert.ok(Math.abs(v - pos[(n * 4 + c) * 3 + k]!) < 1e-3, `corner ${c} of ${n}, ${own ? 'around its middle' : 'in the zone'}`);
        assert.ok(Math.abs(v + xf[k * 4 + 3]! - panelPoint(WALLS[q.wall]!, q.corners[c * 3]!, q.corners[c * 3 + 1]!, q.corners[c * 3 + 2]!)[k]!) < 1e-3, 'and in the zone where it was put');
      });
    });
  }
});

test('steps are whole and small enough for a 32-bit float', () => {
  assert.equal(PANEL_STEPS, 256); assert.equal(WALL_STEPS, 4096);
  const [c, s] = panelWall(0, 0, 0, 1).turn; assert.ok(Math.abs(Math.hypot(c, s) - WALL_TURN) < 1);
});

test('what is no list of rectangles on whole steps is refused with a reason', () => {
  const bad = (list: readonly Panel[], g = geometry()): (() => unknown) => () => panels(g, { walls: WALLS, list });
  assert.throws(bad(LIST.slice(1)), /points, triangles or places/);
  assert.throws(bad([LIST[0]!, LIST[1]!, { ...LIST[2]!, wall: 7 }]), /rectangle 2 has no wall/);
  assert.throws(bad([{ wall: 0, corners: LIST[0]!.corners.map((v) => v + .5) }, LIST[1]!, LIST[2]!]), /no whole steps/);
  assert.throws(bad([pane(0, 9, 0, 256, 300, 3), LIST[1]!, LIST[2]!]), /corner 0 of rectangle 0 is somewhere else/);
  const mixed = [LIST[0]!, LIST[2]!, LIST[1]!]; assert.throws(bad(mixed, geometry(mixed)), /do not follow one another/);
  const turned = geometry(); turned.setIndex([...turned.index!.array].reverse()); assert.throws(bad(LIST, turned), /other triangles/);
  const flipped = geometry(); (flipped.getAttribute('uv') as THREE.BufferAttribute).setXY(0, 1, 1); assert.throws(bad(LIST, flipped), /another place on its picture/);
});
