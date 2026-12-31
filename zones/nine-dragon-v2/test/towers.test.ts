import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Group, MeshBasicMaterial, type Mesh } from 'three';
import { blocks, towers } from '../src/towers.ts';
import { die, openings } from '../shaders/tower.ts';
const TEXT = readFileSync(new URL('../shaders/tower.ts', import.meta.url), 'utf8');

test('every window of a house has a face of its own just before its wall, turned outwards, with the numbers its wall has', () => {
  const m = new MeshBasicMaterial(), world = new Group(), told = towers(world, { awake: m, asleep: m, round: m }, () => true); console.log(told);
  assert.ok(told.windows! > 6000 && told.triangles! < 90_000, JSON.stringify(told)); let seen = 0;
  for (const mesh of world.children as Mesh[]) {
    const g = mesh.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), W = g.getAttribute('aWhat'), H = g.getAttribute('aWide'), idx = g.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => idx.getX(i + k)) as [number, number, number], what = W.getX(a) + 2048; if (!(what & 512)) continue; seen++;
      assert.ok(W.getX(b) === W.getX(a) && W.getX(c) === W.getX(a) && H.getX(b) === H.getX(a)); assert.equal(what & 15, 1);
      const u = [0, 1, 2].map((k) => P.getComponent(b, k) - P.getComponent(a, k)) as [number, number, number], v = [0, 1, 2].map((k) => P.getComponent(c, k) - P.getComponent(a, k)) as [number, number, number];
      assert.ok((u[1] * v[2] - u[2] * v[1]) * N.getX(a) + (u[2] * v[0] - u[0] * v[2]) * N.getY(a) + (u[0] * v[1] - u[1] * v[0]) * N.getZ(a) > 0, `a window of ${mesh.name} looks into its house`);
    }
  }
  assert.equal(seen, told.windows! * 2);
});
test('a window lies in its own cell and on its wall, and the shader has the same dice and measures', () => {
  let some = 0; for (const b of blocks().filter((q) => q.kind === 1).slice(0, 300)) for (const face of [0, 1, 4, 5]) {
    const along = face < 2 ? b.half[2] : b.half[0], broad = die(b.house + 5) * 1.6 + 1.8, seed = Math.fround(b.house / 9173);
    for (const [x0, y0, x1, y1] of openings(b.house, face, b.at[1], along, b.half[1])) {
      some++; assert.ok(x0 >= -along && x1 <= along && y0 >= -b.half[1] && y1 <= b.half[1]);
      const cell = (x: number, y: number): string => `${Math.floor(x / broad + seed * 17)} ${Math.floor((y + b.at[1]) / 3)}`; assert.equal(cell(x0 + 1e-3, y0 + 1e-3), cell(x1 - 1e-3, y1 - 1e-3), 'a window reaches into the next room');
    }
  }
  assert.ok(some > 1000, `${some} windows`);
  // (whoever changes one of these in the shader has to change `openings` too)
  for (const line of ['let broad = @die(house + 5.0) * 1.6 + 1.8;', 'let room = broad * .5 - .16;', 'mix(mix(mix(w3 * .12 + .48, room * (w3 * .2 + .76), large), .42, tall), .25, small), room), mix(mix(w2 * .16 + .6, .98, tall), .27, small)', '(w2 - .5) * max(room - half.x, 0.0) * 1.5, g.y * 3.0 - mix(mix(1.62, 1.16, tall), 2.02, small)']) assert.ok(TEXT.includes(line), line);
});
